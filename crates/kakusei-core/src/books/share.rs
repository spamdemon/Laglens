//! Live co-writing on the same network: one PC shares a chapter, others on
//! the same Wi-Fi or wired network join with a code and write in it at the
//! same time, each with their own cursor.
//!
//! How it's kept to the people the writer chooses:
//! - Only addresses on the local network are used (private, link-local and
//!   this PC). Nothing goes through the internet or any server.
//! - Joining needs the 10-character code shown on the sharing PC, and the
//!   writer says yes to each person, who can write or only read.
//! - Everything after the first hello is encrypted (ChaCha20-Poly1305) with a
//!   key made from the code (Argon2id) and fresh random numbers from both
//!   PCs, so a recorded session can't be replayed into another one.
//! - Announcements on the network carry the sharer's chosen name and a port,
//!   never the book's title or text.
//! - Only the sharing PC saves; people who join see it live and can keep a
//!   copy of their own when it ends.
//!
//! Kakusei here only carries messages: the page keeps the shared text in
//! step (the editor's own sync messages, passed through as bytes). Messages
//! that would change the text are dropped when they come from someone who
//! can only read.

use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, Shutdown, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use base64::Engine;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, CHACHA20_POLY1305};
use ring::hkdf;
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use zeroize::Zeroize;

pub const DISCOVERY_PORT: u16 = 47120;
pub const MAX_PEERS: usize = 8;
const MAX_FRAME: usize = 8 * 1024 * 1024;
const MAX_WRONG_CODES: u32 = 10;
const BEACON_EVERY: Duration = Duration::from_secs(2);
const PING_EVERY: Duration = Duration::from_secs(15);
const SILENT_FOR: Duration = Duration::from_secs(45);
const HANDSHAKE_TIME: Duration = Duration::from_secs(10);
const CODE_ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

/// What the page hears about.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ShareEvent {
    /// Someone with the right code asks to join (sharing PC).
    #[serde(rename_all = "camelCase")]
    Request { peer: u32, name: String, address: String },
    /// Someone joined (sharing PC).
    #[serde(rename_all = "camelCase")]
    Joined { peer: u32, name: String, role: Role },
    /// The sharer let us in (joining PC). `peer` is always 0, the sharer.
    #[serde(rename_all = "camelCase")]
    Welcome { host: String, role: Role, title: String },
    /// The sharer changed what we can do (joining PC).
    #[serde(rename_all = "camelCase")]
    Role { role: Role },
    #[serde(rename_all = "camelCase")]
    Left { peer: u32, name: String },
    /// Editor sync bytes from a peer, base64.
    #[serde(rename_all = "camelCase")]
    Data { peer: u32, data: String },
    #[serde(rename_all = "camelCase")]
    Ended { reason: String },
}

pub type Sink = Arc<dyn Fn(ShareEvent) + Send + Sync>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Write,
    Read,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeerInfo {
    pub id: u32,
    pub name: String,
    pub address: String,
    /// `None` while waiting for a yes or no.
    pub role: Option<Role>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareStatus {
    /// "off", "host" or "guest".
    pub mode: String,
    pub code: Option<String>,
    /// Where others can join by hand (`192.168.1.20:53211`).
    pub addresses: Vec<String>,
    pub peers: Vec<PeerInfo>,
    /// Joining PC: the sharer's name, our role and what's shared.
    pub host: Option<String>,
    pub role: Option<Role>,
    pub title: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Nearby {
    pub name: String,
    pub address: String,
}

// ---------------------------------------------------------------- the code and the key

pub fn new_code() -> String {
    let mut b = [0u8; 10];
    let _ = SystemRandom::new().fill(&mut b);
    let s: String = b.iter().map(|x| CODE_ALPHABET[(x & 31) as usize] as char).collect();
    format!("{}-{}", &s[..5], &s[5..])
}

/// The code as typed, made exact: case, spaces and dashes don't matter, and
/// O, I and L read as 0, 1 and 1.
pub fn normalize_code(code: &str) -> Result<String, String> {
    let s: String = code
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| match c.to_ascii_uppercase() {
            'O' => '0',
            'I' | 'L' => '1',
            c => c,
        })
        .collect();
    if s.len() == 10 && s.bytes().all(|b| CODE_ALPHABET.contains(&b)) {
        Ok(s)
    } else {
        Err("The code is 10 letters and numbers, like 7KQ2M-XW9PD.".into())
    }
}

fn argon(code: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    #[cfg(not(test))]
    let params = argon2::Params::new(19 * 1024, 2, 1, Some(32));
    #[cfg(test)]
    let params = argon2::Params::new(64, 1, 1, Some(32));
    let a = argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params.map_err(|e| e.to_string())?);
    let mut out = [0u8; 32];
    a.hash_password_into(code.as_bytes(), salt, &mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

struct Len32;
impl hkdf::KeyType for Len32 {
    fn len(&self) -> usize {
        32
    }
}

/// The connection's key: the code's key mixed with both PCs' random numbers.
fn session_key(base: &[u8; 32], guest_nonce: &[u8], host_nonce: &[u8]) -> Result<[u8; 32], String> {
    let mut salt = guest_nonce.to_vec();
    salt.extend_from_slice(host_nonce);
    let prk = hkdf::Salt::new(hkdf::HKDF_SHA256, &salt).extract(base);
    let info: [&[u8]; 1] = [b"kakusei co-writing v1"];
    let okm = prk.expand(&info, Len32).map_err(|_| "Internal error: key.".to_string())?;
    let mut out = [0u8; 32];
    okm.fill(&mut out).map_err(|_| "Internal error: key.".to_string())?;
    Ok(out)
}

fn aead(key: &[u8; 32]) -> Result<LessSafeKey, String> {
    UnboundKey::new(&CHACHA20_POLY1305, key).map(LessSafeKey::new).map_err(|_| "Internal error: key.".to_string())
}

const GUEST_TO_HOST: u32 = 1;
const HOST_TO_GUEST: u32 = 2;

fn nonce(dir: u32, n: u64) -> Nonce {
    let mut b = [0u8; 12];
    b[..4].copy_from_slice(&dir.to_be_bytes());
    b[4..].copy_from_slice(&n.to_be_bytes());
    Nonce::assume_unique_for_key(b)
}

/// Writes encrypted frames. Numbers each one, so none can be repeated or dropped unnoticed.
struct Sender {
    stream: TcpStream,
    key: LessSafeKey,
    dir: u32,
    n: u64,
}

impl Sender {
    fn send(&mut self, kind: u8, body: &[u8]) -> std::io::Result<()> {
        let mut buf = Vec::with_capacity(body.len() + 17);
        buf.push(kind);
        buf.extend_from_slice(body);
        self.key.seal_in_place_append_tag(nonce(self.dir, self.n), Aad::empty(), &mut buf).map_err(|_| std::io::Error::other("seal"))?;
        self.n += 1;
        write_frame(&mut self.stream, &buf)
    }

    fn control(&mut self, v: &Value) -> std::io::Result<()> {
        self.send(CONTROL, v.to_string().as_bytes())
    }
}

struct Receiver {
    stream: TcpStream,
    key: LessSafeKey,
    dir: u32,
    n: u64,
}

impl Receiver {
    /// The next frame, opened. `Err` when the connection ends or a frame fails its check.
    fn recv(&mut self) -> std::io::Result<(u8, Vec<u8>)> {
        let mut buf = read_frame(&mut self.stream)?;
        let plain = self.key.open_in_place(nonce(self.dir, self.n), Aad::empty(), &mut buf).map_err(|_| std::io::Error::other("check failed"))?;
        self.n += 1;
        let (&kind, body) = plain.split_first().ok_or_else(|| std::io::Error::other("empty"))?;
        Ok((kind, body.to_vec()))
    }
}

const DATA: u8 = 1;
const CONTROL: u8 = 2;

fn write_frame(s: &mut TcpStream, data: &[u8]) -> std::io::Result<()> {
    let mut out = Vec::with_capacity(data.len() + 4);
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    out.extend_from_slice(data);
    s.write_all(&out)
}

fn read_frame(s: &mut TcpStream) -> std::io::Result<Vec<u8>> {
    let mut len = [0u8; 4];
    s.read_exact(&mut len)?;
    let len = u32::from_be_bytes(len) as usize;
    if len > MAX_FRAME {
        return Err(std::io::Error::other("too big"));
    }
    let mut buf = vec![0u8; len];
    s.read_exact(&mut buf)?;
    Ok(buf)
}

fn random(n: usize) -> Vec<u8> {
    let mut b = vec![0u8; n];
    let _ = SystemRandom::new().fill(&mut b);
    b
}

/// Addresses on this network only: private ranges, link-local and this PC.
pub fn is_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => v.is_private() || v.is_link_local() || v.is_loopback(),
        IpAddr::V6(v) => {
            if let Some(v4) = v.to_ipv4_mapped() {
                return is_local(IpAddr::V4(v4));
            }
            let first = v.segments()[0];
            v.is_loopback() || (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80
        }
    }
}

fn clean_name(s: &str) -> String {
    let t: String = s.chars().filter(|c| !c.is_control()).take(40).collect();
    let t = t.trim().to_string();
    if t.is_empty() {
        "Someone".into()
    } else {
        t
    }
}

/// Whether a sync message from someone who can only read may pass: asking
/// for the text and cursor positions can, changes to the text can't.
pub fn allowed_from_reader(msg: &[u8]) -> bool {
    match msg {
        // Sync step 1 (a request for what they're missing).
        [0, 0, ..] => true,
        // Who's here and where their cursors are.
        [1, ..] => true,
        _ => false,
    }
}

// ---------------------------------------------------------------- sharing (host)

struct HostPeer {
    id: u32,
    name: String,
    address: String,
    role: Option<Role>,
    sender: Arc<Mutex<Sender>>,
    stream: TcpStream,
}

pub struct Host {
    code: String,
    port: u16,
    stop: Arc<AtomicBool>,
    peers: Arc<Mutex<Vec<HostPeer>>>,
    sink: Sink,
    name: String,
    title: String,
}

impl Host {
    /// Starts sharing: listens for people joining and announces itself on the network.
    pub fn start(name: &str, title: &str, bind: IpAddr, announce: bool, sink: Sink) -> Result<Host, String> {
        let name = clean_name(name);
        let title: String = title.chars().filter(|c| !c.is_control()).take(200).collect();
        let code = new_code();
        let salt = random(16);
        let base = argon(&normalize_code(&code)?, &salt)?;
        let listener = TcpListener::bind(SocketAddr::new(bind, 0)).map_err(|e| format!("Couldn't start sharing: {e}"))?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let stop = Arc::new(AtomicBool::new(false));
        let peers: Arc<Mutex<Vec<HostPeer>>> = Arc::new(Mutex::new(Vec::new()));
        let wrong = Arc::new(AtomicU32::new(0));
        let next_id = Arc::new(AtomicU32::new(1));

        {
            let (stop, peers, sink, name) = (stop.clone(), peers.clone(), sink.clone(), name.clone());
            thread::spawn(move || {
                let mut base = base;
                while !stop.load(Ordering::Relaxed) {
                    match listener.accept() {
                        Ok((stream, addr)) => {
                            if !is_local(addr.ip()) {
                                let _ = stream.shutdown(Shutdown::Both);
                                continue;
                            }
                            let ctx = Ctx { stop: stop.clone(), peers: peers.clone(), sink: sink.clone(), wrong: wrong.clone(), next_id: next_id.clone(), host_name: name.clone() };
                            let salt = salt.clone();
                            thread::spawn(move || ctx.welcome(stream, addr, &base, &salt));
                        }
                        Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => thread::sleep(Duration::from_millis(100)),
                        Err(_) => thread::sleep(Duration::from_millis(250)),
                    }
                }
                base.zeroize();
            });
        }
        if announce {
            let (stop, name) = (stop.clone(), name.clone());
            let session = hex(&random(4));
            thread::spawn(move || {
                let Ok(sock) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) else { return };
                let _ = sock.set_broadcast(true);
                let beacon = json!({"k": "kakusei-cowrite", "v": 1, "name": name, "port": port, "session": session}).to_string();
                while !stop.load(Ordering::Relaxed) {
                    let _ = sock.send_to(beacon.as_bytes(), (Ipv4Addr::BROADCAST, DISCOVERY_PORT));
                    sleep_unless(&stop, BEACON_EVERY);
                }
            });
        }
        // Keep quiet connections alive.
        {
            let (stop, peers) = (stop.clone(), peers.clone());
            thread::spawn(move || {
                while !stop.load(Ordering::Relaxed) {
                    sleep_unless(&stop, PING_EVERY);
                    let senders: Vec<_> = peers.lock().map(|p| p.iter().map(|p| p.sender.clone()).collect()).unwrap_or_default();
                    for s in senders {
                        if let Ok(mut s) = s.lock() {
                            let _ = s.control(&json!({"t": "ping"}));
                        }
                    }
                }
            });
        }
        Ok(Host { code, port, stop, peers, sink, name, title })
    }

    pub fn code(&self) -> &str {
        &self.code
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn peers(&self) -> Vec<PeerInfo> {
        self.peers.lock().map(|p| p.iter().map(|p| PeerInfo { id: p.id, name: p.name.clone(), address: p.address.clone(), role: p.role }).collect()).unwrap_or_default()
    }

    /// Lets someone in (to write or only read), or changes what they can do.
    pub fn set_role(&self, peer: u32, role: Role) -> Result<(), String> {
        let (sender, joined, name) = {
            let mut list = self.peers.lock().map_err(|_| "Internal error.")?;
            let p = list.iter_mut().find(|p| p.id == peer).ok_or("They've already left.")?;
            let joined = p.role.is_none();
            p.role = Some(role);
            (p.sender.clone(), joined, p.name.clone())
        };
        // The first yes also says what's shared; the title goes only to people let in.
        let msg = if joined { json!({"t": "accept", "role": role, "title": self.title}) } else { json!({"t": "role", "role": role}) };
        sender.lock().map_err(|_| "Internal error.")?.control(&msg).map_err(|_| "They've already left.".to_string())?;
        if joined {
            (self.sink)(ShareEvent::Joined { peer, name, role });
        }
        Ok(())
    }

    /// Says no to someone waiting, or removes someone who joined.
    pub fn remove(&self, peer: u32, reason: &str) -> Result<(), String> {
        let p = {
            let mut list = self.peers.lock().map_err(|_| "Internal error.")?;
            let at = list.iter().position(|p| p.id == peer).ok_or("They've already left.")?;
            list.remove(at)
        };
        if let Ok(mut s) = p.sender.lock() {
            let _ = s.control(&json!({"t": "bye", "reason": reason}));
        }
        let _ = p.stream.shutdown(Shutdown::Both);
        if p.role.is_some() {
            (self.sink)(ShareEvent::Left { peer, name: p.name });
        }
        Ok(())
    }

    /// Sends editor sync bytes to one person, or to everyone who joined.
    pub fn send(&self, data: &[u8], to: Option<u32>) {
        let targets: Vec<(u32, Arc<Mutex<Sender>>)> = self
            .peers
            .lock()
            .map(|p| p.iter().filter(|p| p.role.is_some() && to.is_none_or(|t| t == p.id)).map(|p| (p.id, p.sender.clone())).collect())
            .unwrap_or_default();
        for (id, s) in targets {
            let failed = s.lock().map(|mut s| s.send(DATA, data).is_err()).unwrap_or(true);
            if failed {
                let _ = self.remove(id, "Connection lost.");
            }
        }
    }

    pub fn stop(&self, reason: &str) {
        self.stop.store(true, Ordering::Relaxed);
        let list: Vec<HostPeer> = self.peers.lock().map(|mut p| p.drain(..).collect()).unwrap_or_default();
        for p in list {
            if let Ok(mut s) = p.sender.lock() {
                let _ = s.control(&json!({"t": "bye", "reason": reason}));
            }
            let _ = p.stream.shutdown(Shutdown::Both);
        }
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

fn sleep_unless(stop: &AtomicBool, d: Duration) {
    let until = Instant::now() + d;
    while Instant::now() < until && !stop.load(Ordering::Relaxed) {
        thread::sleep(Duration::from_millis(100));
    }
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

struct Ctx {
    stop: Arc<AtomicBool>,
    peers: Arc<Mutex<Vec<HostPeer>>>,
    sink: Sink,
    wrong: Arc<AtomicU32>,
    next_id: Arc<AtomicU32>,
    host_name: String,
}

impl Ctx {
    /// The first hello with someone joining: checks their code, then asks the writer.
    fn welcome(self, mut stream: TcpStream, addr: SocketAddr, base: &[u8; 32], salt: &[u8]) {
        // On Windows a connection takes the listener's non-blocking mode, and every read
        // before the other PC's message arrives fails (it looked like a wrong code). Wait instead.
        if stream.set_nonblocking(false).is_err() {
            return;
        }
        let _ = stream.set_nodelay(true);
        let _ = stream.set_read_timeout(Some(HANDSHAKE_TIME));
        let _ = stream.set_write_timeout(Some(HANDSHAKE_TIME));
        let refuse = |stream: &mut TcpStream, why: &str| {
            let _ = write_frame(stream, json!({"error": why}).to_string().as_bytes());
            let _ = stream.shutdown(Shutdown::Both);
        };
        let Ok(hello) = read_frame(&mut stream) else { return };
        let Some(guest_nonce) = serde_json::from_slice::<Value>(&hello).ok().filter(|v| v["kakusei"] == "cowrite" && v["v"] == 1).and_then(|v| v["nonce"].as_str().and_then(|n| B64.decode(n).ok())).filter(|n| n.len() == 32) else {
            return refuse(&mut stream, "version");
        };
        let full = self.peers.lock().map(|p| p.len() >= MAX_PEERS).unwrap_or(true);
        if full {
            return refuse(&mut stream, "full");
        }
        let host_nonce = random(32);
        if write_frame(&mut stream, json!({"kakusei": "cowrite", "v": 1, "nonce": B64.encode(&host_nonce), "salt": B64.encode(salt)}).to_string().as_bytes()).is_err() {
            return;
        }
        let Ok(mut key) = session_key(base, &guest_nonce, &host_nonce) else { return };
        let (Ok(k1), Ok(k2), Ok(write_half)) = (aead(&key), aead(&key), stream.try_clone()) else { return };
        key.zeroize();
        let mut rx = Receiver { stream, key: k1, dir: GUEST_TO_HOST, n: 0 };
        let mut tx = Sender { stream: write_half, key: k2, dir: HOST_TO_GUEST, n: 0 };
        let name = match rx.recv() {
            Ok((CONTROL, body)) => match serde_json::from_slice::<Value>(&body) {
                Ok(v) if v["t"] == "join" => clean_name(v["name"].as_str().unwrap_or("")),
                _ => return,
            },
            _ => {
                // A wrong code. Too many and sharing stops.
                refuse(&mut tx.stream, "code");
                if self.wrong.fetch_add(1, Ordering::Relaxed) + 1 >= MAX_WRONG_CODES && !self.stop.swap(true, Ordering::Relaxed) {
                    (self.sink)(ShareEvent::Ended { reason: "Sharing stopped: someone on the network tried too many wrong codes.".into() });
                }
                return;
            }
        };
        if tx.control(&json!({"t": "wait", "host": self.host_name})).is_err() {
            return;
        }
        let _ = rx.stream.set_read_timeout(Some(SILENT_FOR));
        let _ = tx.stream.set_write_timeout(Some(Duration::from_secs(10)));
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let address = addr.ip().to_string();
        let Ok(shut) = rx.stream.try_clone() else { return };
        let sender = Arc::new(Mutex::new(tx));
        {
            let Ok(mut list) = self.peers.lock() else { return };
            if list.len() >= MAX_PEERS || self.stop.load(Ordering::Relaxed) {
                return;
            }
            list.push(HostPeer { id, name: name.clone(), address: address.clone(), role: None, sender: sender.clone(), stream: shut });
        }
        (self.sink)(ShareEvent::Request { peer: id, name: name.clone(), address });

        loop {
            let frame = rx.recv();
            if self.stop.load(Ordering::Relaxed) {
                break;
            }
            let Ok((kind, body)) = frame else { break };
            let role = self.peers.lock().ok().and_then(|p| p.iter().find(|p| p.id == id).map(|p| p.role));
            let Some(role) = role else { break };
            match kind {
                DATA => match role {
                    Some(Role::Write) => (self.sink)(ShareEvent::Data { peer: id, data: B64.encode(&body) }),
                    Some(Role::Read) if allowed_from_reader(&body) => (self.sink)(ShareEvent::Data { peer: id, data: B64.encode(&body) }),
                    _ => {}
                },
                CONTROL if serde_json::from_slice::<Value>(&body).is_ok_and(|v| v["t"] == "bye") => break,
                _ => {}
            }
        }
        let gone = self.peers.lock().ok().and_then(|mut list| list.iter().position(|p| p.id == id).map(|at| list.remove(at)));
        if let Some(p) = gone {
            let _ = p.stream.shutdown(Shutdown::Both);
            if p.role.is_some() {
                (self.sink)(ShareEvent::Left { peer: id, name: p.name });
            }
        }
    }
}

// ---------------------------------------------------------------- joining (guest)

pub struct Guest {
    stop: Arc<AtomicBool>,
    sender: Arc<Mutex<Sender>>,
    stream: TcpStream,
    host: String,
    state: Arc<Mutex<(Option<Role>, Option<String>)>>,
}

impl Guest {
    /// Connects with the code. Returns once the sharer has the request; their
    /// answer comes as a `Welcome` (or `Ended`) event.
    pub fn join(address: &str, code: &str, name: &str, sink: Sink) -> Result<Guest, String> {
        let code = normalize_code(code)?;
        let addr: SocketAddr = address.trim().parse().map_err(|_| "Type the address as shown on the sharing PC, like 192.168.1.20:53211.".to_string())?;
        if !is_local(addr.ip()) {
            return Err("Co-writing only works with PCs on the same network.".into());
        }
        let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(5)).map_err(|_| "Couldn't reach that PC. Check you're on the same network, and that Windows Firewall lets Kakusei in on the sharing PC.".to_string())?;
        let _ = stream.set_nodelay(true);
        let _ = stream.set_read_timeout(Some(HANDSHAKE_TIME));
        let _ = stream.set_write_timeout(Some(HANDSHAKE_TIME));
        let guest_nonce = random(32);
        write_frame(&mut stream, json!({"kakusei": "cowrite", "v": 1, "nonce": B64.encode(&guest_nonce)}).to_string().as_bytes()).map_err(|_| "The connection dropped.".to_string())?;
        let reply: Value = read_frame(&mut stream).ok().and_then(|f| serde_json::from_slice(&f).ok()).ok_or("The sharing PC didn't answer.")?;
        if let Some(e) = reply["error"].as_str() {
            return Err(refusal(e));
        }
        let host_nonce = reply["nonce"].as_str().and_then(|n| B64.decode(n).ok()).filter(|n| n.len() == 32).ok_or("That PC isn't sharing with Kakusei.")?;
        let salt = reply["salt"].as_str().and_then(|n| B64.decode(n).ok()).filter(|n| n.len() >= 8).ok_or("That PC isn't sharing with Kakusei.")?;
        let mut base = argon(&code, &salt)?;
        let mut key = session_key(&base, &guest_nonce, &host_nonce)?;
        base.zeroize();
        let (k1, k2) = (aead(&key)?, aead(&key)?);
        key.zeroize();
        let write_half = stream.try_clone().map_err(|e| e.to_string())?;
        let shut = stream.try_clone().map_err(|e| e.to_string())?;
        let mut tx = Sender { stream: write_half, key: k1, dir: GUEST_TO_HOST, n: 0 };
        let mut rx = Receiver { stream, key: k2, dir: HOST_TO_GUEST, n: 0 };
        tx.control(&json!({"t": "join", "name": clean_name(name)})).map_err(|_| "The connection dropped.".to_string())?;
        let host = match rx.recv() {
            Ok((CONTROL, body)) => {
                let v: Value = serde_json::from_slice(&body).map_err(|_| "That PC isn't sharing with Kakusei.")?;
                if v["t"] != "wait" {
                    return Err("That PC isn't sharing with Kakusei.".into());
                }
                clean_name(v["host"].as_str().unwrap_or(""))
            }
            _ => return Err(refusal("code")),
        };
        let _ = rx.stream.set_read_timeout(Some(SILENT_FOR));
        let _ = tx.stream.set_write_timeout(Some(Duration::from_secs(10)));
        let stop = Arc::new(AtomicBool::new(false));
        let sender = Arc::new(Mutex::new(tx));
        let state = Arc::new(Mutex::new((None, None)));
        {
            let (stop, host, state, sink) = (stop.clone(), host.clone(), state.clone(), sink.clone());
            thread::spawn(move || {
                let mut reason = "The sharing PC stopped sharing.".to_string();
                loop {
                    let frame = rx.recv();
                    if stop.load(Ordering::Relaxed) {
                        return;
                    }
                    let Ok((kind, body)) = frame else {
                        reason = "Lost the connection to the sharing PC.".into();
                        break;
                    };
                    match kind {
                        DATA => sink(ShareEvent::Data { peer: 0, data: B64.encode(&body) }),
                        CONTROL => {
                            let Ok(v) = serde_json::from_slice::<Value>(&body) else { continue };
                            let role = || serde_json::from_value::<Role>(v["role"].clone()).unwrap_or(Role::Read);
                            match v["t"].as_str() {
                                Some("accept") => {
                                    let title: String = v["title"].as_str().unwrap_or("").chars().filter(|c| !c.is_control()).take(200).collect();
                                    if let Ok(mut s) = state.lock() {
                                        *s = (Some(role()), Some(title.clone()));
                                    }
                                    sink(ShareEvent::Welcome { host: host.clone(), role: role(), title });
                                }
                                Some("role") => {
                                    if let Ok(mut s) = state.lock() {
                                        s.0 = Some(role());
                                    }
                                    sink(ShareEvent::Role { role: role() });
                                }
                                Some("bye") => {
                                    let r = v["reason"].as_str().unwrap_or("");
                                    if !r.is_empty() {
                                        reason = r.chars().take(200).collect();
                                    }
                                    break;
                                }
                                _ => {}
                            }
                        }
                        _ => {}
                    }
                }
                stop.store(true, Ordering::Relaxed);
                sink(ShareEvent::Ended { reason });
            });
        }
        {
            let (stop, sender) = (stop.clone(), sender.clone());
            thread::spawn(move || {
                while !stop.load(Ordering::Relaxed) {
                    sleep_unless(&stop, PING_EVERY);
                    if let Ok(mut s) = sender.lock() {
                        let _ = s.control(&json!({"t": "ping"}));
                    }
                }
            });
        }
        Ok(Guest { stop, sender, stream: shut, host, state })
    }

    pub fn send(&self, data: &[u8]) -> Result<(), String> {
        if self.stop.load(Ordering::Relaxed) {
            return Err("You're not connected.".into());
        }
        if self.state.lock().map(|s| s.0.is_none()).unwrap_or(true) {
            return Err("Waiting for the sharer to let you in.".into());
        }
        self.sender.lock().map_err(|_| "Internal error.")?.send(DATA, data).map_err(|_| "Lost the connection to the sharing PC.".to_string())
    }

    pub fn leave(&self) {
        if !self.stop.swap(true, Ordering::Relaxed) {
            if let Ok(mut s) = self.sender.lock() {
                let _ = s.control(&json!({"t": "bye"}));
            }
        }
        let _ = self.stream.shutdown(Shutdown::Both);
    }

    pub fn ended(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }
}

fn refusal(why: &str) -> String {
    match why {
        "code" => "That code isn't right. Check it on the sharing PC.".into(),
        "full" => format!("That session is full ({MAX_PEERS} people)."),
        _ => "That PC is sharing with a different version of Kakusei. Update both to the same version.".into(),
    }
}

/// Listens for PCs sharing on this network for a moment.
pub fn nearby(listen: Duration) -> Result<Vec<Nearby>, String> {
    let sock = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, DISCOVERY_PORT)).map_err(|_| "Couldn't look for PCs sharing nearby. Type the address shown on the sharing PC instead.".to_string())?;
    let until = Instant::now() + listen;
    let mut found: Vec<(String, Nearby)> = Vec::new();
    let mut buf = [0u8; 1024];
    while Instant::now() < until {
        let left = until.saturating_duration_since(Instant::now()).max(Duration::from_millis(10));
        let _ = sock.set_read_timeout(Some(left));
        let Ok((n, from)) = sock.recv_from(&mut buf) else { continue };
        if !is_local(from.ip()) {
            continue;
        }
        let Ok(v) = serde_json::from_slice::<Value>(&buf[..n]) else { continue };
        if v["k"] != "kakusei-cowrite" || v["v"] != 1 {
            continue;
        }
        let (Some(port), Some(session)) = (v["port"].as_u64().filter(|p| (1..=65535).contains(p)), v["session"].as_str()) else { continue };
        if found.iter().any(|(s, _)| s == session) {
            continue;
        }
        found.push((session.chars().take(16).collect(), Nearby { name: clean_name(v["name"].as_str().unwrap_or("")), address: SocketAddr::new(from.ip(), port as u16).to_string() }));
    }
    Ok(found.into_iter().map(|(_, n)| n).collect())
}

/// This PC's address on the network (the one its default route uses).
pub fn local_addresses() -> Vec<IpAddr> {
    let mut out = Vec::new();
    if let Ok(s) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) {
        // Connecting a UDP socket sends nothing; it only picks the route.
        if s.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).is_ok() {
            if let Ok(a) = s.local_addr() {
                if is_local(a.ip()) && !a.ip().is_unspecified() {
                    out.push(a.ip());
                }
            }
        }
    }
    out
}

// ---------------------------------------------------------------- one session at a time

enum Session {
    Host(Host),
    Guest(Guest),
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

fn session() -> std::sync::MutexGuard<'static, Option<Session>> {
    SESSION.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn status() -> ShareStatus {
    let mut s = session();
    if matches!(&*s, Some(Session::Guest(g)) if g.ended()) {
        *s = None;
    }
    match &*s {
        None => ShareStatus { mode: "off".into(), code: None, addresses: vec![], peers: vec![], host: None, role: None, title: None },
        Some(Session::Host(h)) => ShareStatus {
            mode: "host".into(),
            code: Some(h.code().to_string()),
            addresses: local_addresses().into_iter().map(|ip| SocketAddr::new(ip, h.port()).to_string()).collect(),
            peers: h.peers(),
            host: Some(h.name().to_string()),
            role: None,
            title: None,
        },
        Some(Session::Guest(g)) => {
            let (role, title) = g.state.lock().map(|s| s.clone()).unwrap_or((None, None));
            ShareStatus { mode: "guest".into(), code: None, addresses: vec![], peers: vec![], host: Some(g.host.clone()), role, title }
        }
    }
}

const BUSY: &str = "Kakusei is already in a co-writing session. Stop it first.";

pub fn host(name: &str, title: &str, sink: Sink) -> Result<ShareStatus, String> {
    {
        let mut s = session();
        if s.is_some() {
            return Err(BUSY.into());
        }
        let h = Host::start(name, title, IpAddr::V4(Ipv4Addr::UNSPECIFIED), true, sink)?;
        *s = Some(Session::Host(h));
    }
    Ok(status())
}

pub fn join(address: &str, code: &str, name: &str, sink: Sink) -> Result<ShareStatus, String> {
    if session().is_some() {
        return Err(BUSY.into());
    }
    let g = Guest::join(address, code, name, sink)?;
    {
        let mut s = session();
        if s.is_some() {
            g.leave();
            return Err(BUSY.into());
        }
        *s = Some(Session::Guest(g));
    }
    Ok(status())
}

fn with_host<T>(f: impl FnOnce(&Host) -> Result<T, String>) -> Result<T, String> {
    match &*session() {
        Some(Session::Host(h)) => f(h),
        _ => Err("You're not sharing right now.".into()),
    }
}

pub fn set_role(peer: u32, role: Role) -> Result<ShareStatus, String> {
    with_host(|h| h.set_role(peer, role))?;
    Ok(status())
}

pub fn remove(peer: u32) -> Result<ShareStatus, String> {
    with_host(|h| h.remove(peer, "The sharer ended your place in the session."))?;
    Ok(status())
}

pub fn send(data_b64: &str, to: Option<u32>) -> Result<(), String> {
    let data = B64.decode(data_b64).map_err(|_| "Internal error: bad data.".to_string())?;
    if data.len() > MAX_FRAME - 64 {
        return Err("That change is too big to send. Split the chapter.".into());
    }
    match &*session() {
        Some(Session::Host(h)) => {
            h.send(&data, to);
            Ok(())
        }
        Some(Session::Guest(g)) => g.send(&data),
        None => Err("You're not in a co-writing session.".into()),
    }
}

pub fn stop() -> ShareStatus {
    if let Some(s) = session().take() {
        match s {
            Session::Host(h) => h.stop("The sharer stopped sharing."),
            Session::Guest(g) => g.leave(),
        }
    }
    status()
}

/// For Ask Kakusei: whether a session is on and how many are in it. No names or addresses.
pub fn for_claude() -> Value {
    let s = status();
    json!({"mode": s.mode, "people": s.peers.iter().filter(|p| p.role.is_some()).count()})
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn sink() -> (Sink, mpsc::Receiver<ShareEvent>) {
        let (tx, rx) = mpsc::channel();
        let tx = Mutex::new(tx);
        (Arc::new(move |e| {
            let _ = tx.lock().unwrap().send(e);
        }), rx)
    }

    fn next(rx: &mpsc::Receiver<ShareEvent>) -> ShareEvent {
        rx.recv_timeout(Duration::from_secs(10)).expect("an event")
    }

    #[test]
    fn codes() {
        let c = new_code();
        assert_eq!(c.len(), 11);
        assert_eq!(normalize_code(&c).unwrap().len(), 10);
        assert_eq!(normalize_code(" 7kq2m - xw9pd ").unwrap(), "7KQ2MXW9PD");
        assert_eq!(normalize_code("OIL00-11111").unwrap(), "0110011111");
        assert!(normalize_code("UUUUU-UUUUU").is_err());
        assert!(normalize_code("short").is_err());
        assert_ne!(new_code(), new_code());
    }

    #[test]
    fn local_addresses_only() {
        for ok in ["192.168.1.5", "10.0.0.1", "172.16.4.4", "169.254.1.1", "127.0.0.1", "::1", "fe80::1", "fd00::1", "::ffff:192.168.0.2"] {
            assert!(is_local(ok.parse().unwrap()), "{ok}");
        }
        for bad in ["8.8.8.8", "172.32.0.1", "2001:4860::8888", "::ffff:8.8.8.8"] {
            assert!(!is_local(bad.parse().unwrap()), "{bad}");
        }
    }

    #[test]
    fn readers_can_only_ask_and_point() {
        assert!(allowed_from_reader(&[0, 0, 5, 1, 2]));
        assert!(allowed_from_reader(&[1, 9, 9]));
        assert!(!allowed_from_reader(&[0, 1, 3]));
        assert!(!allowed_from_reader(&[0, 2, 3]));
        assert!(!allowed_from_reader(&[2]));
        assert!(!allowed_from_reader(&[]));
    }

    #[test]
    fn frames_are_numbered_and_checked() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let a = TcpStream::connect(l.local_addr().unwrap()).unwrap();
        let (b, _) = l.accept().unwrap();
        let key = [7u8; 32];
        let mut tx = Sender { stream: a, key: aead(&key).unwrap(), dir: HOST_TO_GUEST, n: 0 };
        let mut rx = Receiver { stream: b.try_clone().unwrap(), key: aead(&key).unwrap(), dir: HOST_TO_GUEST, n: 0 };
        tx.send(DATA, b"one").unwrap();
        tx.send(DATA, b"two").unwrap();
        assert_eq!(rx.recv().unwrap(), (DATA, b"one".to_vec()));
        assert_eq!(rx.recv().unwrap(), (DATA, b"two".to_vec()));
        // A frame from the other direction (or replayed out of order) fails.
        let mut wrong_dir = Sender { stream: tx.stream.try_clone().unwrap(), key: aead(&key).unwrap(), dir: GUEST_TO_HOST, n: 2 };
        wrong_dir.send(DATA, b"three").unwrap();
        assert!(rx.recv().is_err());
        // Different random numbers give different keys.
        let base = [1u8; 32];
        assert_ne!(session_key(&base, &[1; 32], &[2; 32]).unwrap(), session_key(&base, &[1; 32], &[3; 32]).unwrap());
    }

    #[test]
    fn share_join_write_read_and_leave() {
        let (host_sink, host_rx) = sink();
        let h = Host::start("Alex", "The Lantern — Chapter 1", "127.0.0.1".parse().unwrap(), false, host_sink).unwrap();
        let addr = format!("127.0.0.1:{}", h.port());

        // A wrong code is refused.
        let (g_sink, _g_rx) = sink();
        let wrong = if h.code().starts_with('0') { "11111-11111" } else { "00000-00000" };
        assert!(Guest::join(&addr, wrong, "Mallory", g_sink).err().unwrap().contains("code isn't right"));
        assert!(h.peers().is_empty());

        // The right code: the sharer is asked.
        let (g_sink, g_rx) = sink();
        let g = Guest::join(&addr, &h.code().to_lowercase(), "Sam", g_sink).unwrap();
        let ShareEvent::Request { peer, name, address } = next(&host_rx) else { panic!() };
        assert_eq!((name.as_str(), address.as_str()), ("Sam", "127.0.0.1"));
        assert_eq!(h.peers()[0].role, None);
        // Nothing passes before the yes.
        assert!(g.send(&[0, 2, 1, 2, 3]).is_err());
        h.send(b"not yet", None);

        h.set_role(peer, Role::Write).unwrap();
        assert!(matches!(next(&host_rx), ShareEvent::Joined { role: Role::Write, .. }));
        let ShareEvent::Welcome { host, role, title } = next(&g_rx) else { panic!() };
        assert_eq!((host.as_str(), role, title.as_str()), ("Alex", Role::Write, "The Lantern — Chapter 1"));

        // Both ways.
        g.send(&[0, 2, 9, 9]).unwrap();
        let ShareEvent::Data { peer: from, data } = next(&host_rx) else { panic!() };
        assert_eq!((from, B64.decode(data).unwrap()), (peer, vec![0, 2, 9, 9]));
        h.send(&[0, 1, 4], Some(peer));
        let ShareEvent::Data { peer: 0, data } = next(&g_rx) else { panic!() };
        assert_eq!(B64.decode(data).unwrap(), vec![0, 1, 4]);

        // Read only: changes are dropped, cursors and requests pass.
        h.set_role(peer, Role::Read).unwrap();
        assert!(matches!(next(&g_rx), ShareEvent::Role { role: Role::Read }));
        g.send(&[0, 2, 7]).unwrap();
        g.send(&[1, 5]).unwrap();
        let ShareEvent::Data { data, .. } = next(&host_rx) else { panic!() };
        assert_eq!(B64.decode(data).unwrap(), vec![1, 5]);

        // Leaving.
        g.leave();
        let ShareEvent::Left { name, .. } = next(&host_rx) else { panic!() };
        assert_eq!(name, "Sam");
        assert!(h.peers().is_empty());

        // A second guest, then the sharer stops.
        let (g_sink, g_rx) = sink();
        let g2 = Guest::join(&addr, h.code(), "Kai", g_sink).unwrap();
        let ShareEvent::Request { peer, .. } = next(&host_rx) else { panic!() };
        h.set_role(peer, Role::Read).unwrap();
        let _ = next(&host_rx);
        assert!(matches!(next(&g_rx), ShareEvent::Welcome { role: Role::Read, .. }));
        h.stop("The sharer stopped sharing.");
        let ShareEvent::Ended { reason } = next(&g_rx) else { panic!() };
        assert_eq!(reason, "The sharer stopped sharing.");
        assert!(g2.ended());
        assert!(g2.send(b"x").is_err());
    }

    #[test]
    fn refuses_a_no_and_far_addresses() {
        let (host_sink, host_rx) = sink();
        let h = Host::start("Alex", "x", "127.0.0.1".parse().unwrap(), false, host_sink).unwrap();
        let (g_sink, g_rx) = sink();
        let _g = Guest::join(&format!("127.0.0.1:{}", h.port()), h.code(), "Sam", g_sink).unwrap();
        let ShareEvent::Request { peer, .. } = next(&host_rx) else { panic!() };
        h.remove(peer, "No thanks.").unwrap();
        let ShareEvent::Ended { reason } = next(&g_rx) else { panic!() };
        assert_eq!(reason, "No thanks.");
        h.stop("done");
        let (g_sink, _) = sink();
        assert!(Guest::join("8.8.8.8:4000", "00000-00000", "x", g_sink).err().unwrap().contains("same network"));
        let (g_sink, _) = sink();
        assert!(Guest::join("not an address", "00000-00000", "x", g_sink).is_err());
    }
}
