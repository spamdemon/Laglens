//! The zip files Word (.docx) and e-book (.epub) files are made of. Writing
//! stores files as they are (no compression, which both formats allow);
//! reading also unpacks the usual "deflate" compression, for importing a
//! Word file made elsewhere.

/// The most one file inside a zip may unpack to, and the most files read.
const MAX_ENTRY: usize = 64 * 1024 * 1024;
const MAX_ENTRIES: usize = 10_000;

pub struct Writer {
    out: Vec<u8>,
    central: Vec<u8>,
    count: u16,
}

impl Writer {
    pub fn new() -> Writer {
        Writer { out: Vec::new(), central: Vec::new(), count: 0 }
    }

    /// Adds a file, stored as is. Names are plain ASCII paths with `/`.
    pub fn add(&mut self, name: &str, data: &[u8]) {
        let crc = crc32fast::hash(data);
        let offset = self.out.len() as u32;
        let size = data.len() as u32;
        let name = name.as_bytes();
        // 1980-01-01 00:00, the earliest time a zip can hold: the files carry no time.
        let (time, date) = (0u16, 0x21u16);

        self.out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        self.out.extend_from_slice(&20u16.to_le_bytes()); // version needed
        self.out.extend_from_slice(&0u16.to_le_bytes()); // flags
        self.out.extend_from_slice(&0u16.to_le_bytes()); // stored
        self.out.extend_from_slice(&time.to_le_bytes());
        self.out.extend_from_slice(&date.to_le_bytes());
        self.out.extend_from_slice(&crc.to_le_bytes());
        self.out.extend_from_slice(&size.to_le_bytes());
        self.out.extend_from_slice(&size.to_le_bytes());
        self.out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        self.out.extend_from_slice(&0u16.to_le_bytes()); // no extra field
        self.out.extend_from_slice(name);
        self.out.extend_from_slice(data);

        self.central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        self.central.extend_from_slice(&20u16.to_le_bytes()); // made by
        self.central.extend_from_slice(&20u16.to_le_bytes()); // version needed
        self.central.extend_from_slice(&0u16.to_le_bytes());
        self.central.extend_from_slice(&0u16.to_le_bytes());
        self.central.extend_from_slice(&time.to_le_bytes());
        self.central.extend_from_slice(&date.to_le_bytes());
        self.central.extend_from_slice(&crc.to_le_bytes());
        self.central.extend_from_slice(&size.to_le_bytes());
        self.central.extend_from_slice(&size.to_le_bytes());
        self.central.extend_from_slice(&(name.len() as u16).to_le_bytes());
        self.central.extend_from_slice(&[0; 8]); // extra, comment, disk, internal attributes
        self.central.extend_from_slice(&0u32.to_le_bytes()); // external attributes
        self.central.extend_from_slice(&offset.to_le_bytes());
        self.central.extend_from_slice(name);
        self.count += 1;
    }

    pub fn finish(mut self) -> Vec<u8> {
        let at = self.out.len() as u32;
        let size = self.central.len() as u32;
        self.out.extend_from_slice(&self.central);
        self.out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
        self.out.extend_from_slice(&[0; 4]); // disk numbers
        self.out.extend_from_slice(&self.count.to_le_bytes());
        self.out.extend_from_slice(&self.count.to_le_bytes());
        self.out.extend_from_slice(&size.to_le_bytes());
        self.out.extend_from_slice(&at.to_le_bytes());
        self.out.extend_from_slice(&0u16.to_le_bytes()); // no comment
        self.out
    }
}

fn u16_at(b: &[u8], at: usize) -> Option<u16> {
    b.get(at..at + 2).map(|s| u16::from_le_bytes([s[0], s[1]]))
}

fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    b.get(at..at + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

const BROKEN: &str = "That file is damaged or isn't a Word file.";

/// Reads one file out of a zip, by name. `Ok(None)` when it isn't there.
pub fn read(zip: &[u8], wanted: &str) -> Result<Option<Vec<u8>>, String> {
    // The directory's end record is in the last 64 KiB (after an optional comment).
    let from = zip.len().saturating_sub(22 + 65_535);
    let end = (from..zip.len().saturating_sub(21)).rev().find(|&i| u32_at(zip, i) == Some(0x0605_4b50)).ok_or(BROKEN)?;
    let entries = u16_at(zip, end + 10).ok_or(BROKEN)? as usize;
    let mut at = u32_at(zip, end + 16).ok_or(BROKEN)? as usize;
    for _ in 0..entries.min(MAX_ENTRIES) {
        if u32_at(zip, at) != Some(0x0201_4b50) {
            return Err(BROKEN.into());
        }
        let method = u16_at(zip, at + 10).ok_or(BROKEN)?;
        let crc = u32_at(zip, at + 16).ok_or(BROKEN)?;
        let packed = u32_at(zip, at + 20).ok_or(BROKEN)? as usize;
        let size = u32_at(zip, at + 24).ok_or(BROKEN)? as usize;
        let name_len = u16_at(zip, at + 28).ok_or(BROKEN)? as usize;
        let extra = u16_at(zip, at + 30).ok_or(BROKEN)? as usize;
        let comment = u16_at(zip, at + 32).ok_or(BROKEN)? as usize;
        let local = u32_at(zip, at + 42).ok_or(BROKEN)? as usize;
        let name = zip.get(at + 46..at + 46 + name_len).ok_or(BROKEN)?;
        at += 46 + name_len + extra + comment;
        if name != wanted.as_bytes() {
            continue;
        }
        if size > MAX_ENTRY {
            return Err("That file is too big to import.".into());
        }
        if u32_at(zip, local) != Some(0x0403_4b50) {
            return Err(BROKEN.into());
        }
        let start = local + 30 + u16_at(zip, local + 26).ok_or(BROKEN)? as usize + u16_at(zip, local + 28).ok_or(BROKEN)? as usize;
        let data = zip.get(start..start.checked_add(packed).ok_or(BROKEN)?).ok_or(BROKEN)?;
        let out = match method {
            0 => data.to_vec(),
            8 => miniz_oxide::inflate::decompress_to_vec_with_limit(data, MAX_ENTRY).map_err(|_| BROKEN.to_string())?,
            _ => return Err("That file uses a kind of compression Kakusei can't read.".into()),
        };
        if out.len() != size || crc32fast::hash(&out) != crc {
            return Err(BROKEN.into());
        }
        return Ok(Some(out));
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_and_reads_back() {
        let mut w = Writer::new();
        w.add("mimetype", b"application/epub+zip");
        w.add("a/b.xml", "<x>caf\u{e9}</x>".as_bytes());
        w.add("empty", b"");
        let zip = w.finish();
        assert_eq!(&zip[0..4], b"PK\x03\x04");
        // The first file's name and data come straight after its header, as EPUB needs.
        assert_eq!(&zip[30..38], b"mimetype");
        assert_eq!(&zip[38..58], b"application/epub+zip");
        assert_eq!(read(&zip, "a/b.xml").unwrap().unwrap(), "<x>caf\u{e9}</x>".as_bytes());
        assert_eq!(read(&zip, "empty").unwrap().unwrap(), b"");
        assert_eq!(read(&zip, "missing").unwrap(), None);
    }

    #[test]
    fn reads_deflated_files_and_refuses_damaged_ones() {
        let text = "Hello hello hello hello, deflate.".repeat(20);
        let packed = miniz_oxide::deflate::compress_to_vec(text.as_bytes(), 6);
        // A one-file zip with a deflated entry, put together by hand.
        let mut w = Writer::new();
        w.add("x", &packed);
        let mut zip = w.finish();
        // Mark it deflated (local and central headers) and give the real size and CRC.
        let crc = crc32fast::hash(text.as_bytes()).to_le_bytes();
        let size = (text.len() as u32).to_le_bytes();
        zip[8] = 8;
        zip[14..18].copy_from_slice(&crc);
        zip[22..26].copy_from_slice(&size);
        let c = zip.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
        zip[c + 10] = 8;
        zip[c + 16..c + 20].copy_from_slice(&crc);
        zip[c + 24..c + 28].copy_from_slice(&size);
        assert_eq!(read(&zip, "x").unwrap().unwrap(), text.as_bytes());
        // A flipped byte fails the check.
        zip[40] ^= 0xff;
        assert!(read(&zip, "x").is_err());
        assert!(read(b"not a zip at all", "x").is_err());
        assert!(read(b"", "x").is_err());
    }
}
