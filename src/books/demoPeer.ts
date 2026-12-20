// Co-writing in the browser preview: "Sam" on another PC. When you share,
// Sam asks to join and, once let in, writes a few lines at the end of the
// chapter with a live cursor. When you join, Sam is the one sharing. Sam
// uses the same sync code as a real PC; only the network is pretend.
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import type { ShareEvent, ShareNearby, ShareRole, ShareStatus } from "../types";
import { GuestLink, Hub } from "./cowrite";
import { docFrom } from "./Editor";
import { colourFor, fromB64, toB64 } from "./sync";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LATENCY = 25;
const SAM = { name: "Sam", color: colourFor("Sam") };
const SAM_ADDRESS = "192.168.1.34";
const MY_ADDRESS = "192.168.1.20:53211";
const SAM_PC = "192.168.1.34:53212";
const SAM_PEER = 1;

const HOST_LINES = ["Down on the quay, the ferry\u2019s lights went out one by one, ", "as if somebody were walking through it and turning them off."];
const GUEST_LINES = ["Mara looked out of the window. ", "The streetlights were going past in the wrong order."];

const OFF: ShareStatus = { mode: "off", code: null, addresses: [], peers: [], host: null, role: null, title: null };
let status: ShareStatus = { ...OFF };
let listeners: ((e: ShareEvent) => void)[] = [];
let timers: ReturnType<typeof setTimeout>[] = [];
// Sam joining your chapter, or Sam sharing theirs.
let samGuest: GuestLink | null = null;
let samHub: Hub | null = null;
let samHubDoc: Y.Doc | null = null;

const later = (ms: number, f: () => void) => {
  timers.push(setTimeout(f, ms));
};

function emit(e: ShareEvent) {
  for (const l of listeners) l(e);
}

function reset() {
  for (const t of timers) clearTimeout(t);
  timers = [];
  samGuest?.destroy();
  samGuest = null;
  samHub?.destroy();
  samHub?.awareness.destroy();
  samHub = null;
  samHubDoc?.destroy();
  samHubDoc = null;
  status = { ...OFF };
}

export function onShareDemo(f: (e: ShareEvent) => void): () => void {
  listeners.push(f);
  return () => {
    listeners = listeners.filter((l) => l !== f);
  };
}

export async function shareStatus(): Promise<ShareStatus> {
  return structuredClone(status);
}

/** Sam types `lines` into a new paragraph at the end, a letter at a time. */
function typeInto(doc: Y.Doc, aw: { setLocalStateField: (k: string, v: unknown) => void }, lines: string[], from = 0) {
  const frag = doc.getXmlFragment("default");
  const p = new Y.XmlElement("paragraph");
  const t = new Y.XmlText();
  p.insert(0, [t]);
  doc.transact(() => frag.insert(frag.length, [p]));
  const text = lines.join("");
  let k = 0;
  const step = () => {
    if (!t.doc) return;
    if (k < text.length) {
      t.insert(k, text[k]);
      k += 1;
    }
    const at = Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(t, k));
    aw.setLocalStateField("cursor", { anchor: at, head: at });
    if (k < text.length) later(text[k - 1] === " " ? 140 : 70, step);
  };
  later(from, step);
}

// ---------------------------------------------------------------- you share

export async function shareHost(name: string, title: string): Promise<ShareStatus> {
  await wait(300);
  if (status.mode !== "off") throw "You're already co-writing. Stop first.";
  if (!name.trim()) throw "Type the name others will see.";
  status = { mode: "host", code: "7KQ2M-X9TDP", addresses: [MY_ADDRESS], peers: [], host: name.trim(), role: null, title };
  later(2200, () => {
    status.peers = [{ id: SAM_PEER, name: SAM.name, address: SAM_ADDRESS, role: null }];
    emit({ kind: "request", peer: SAM_PEER, name: SAM.name, address: SAM_ADDRESS });
  });
  return shareStatus();
}

export async function shareSetRole(peer: number, role: ShareRole): Promise<ShareStatus> {
  await wait(80);
  const p = status.peers.find((x) => x.id === peer);
  if (!p) throw "They've already left.";
  const first = p.role === null;
  p.role = role;
  if (first) {
    emit({ kind: "joined", peer, name: p.name, role });
    // Sam's PC: a guest that writes when allowed.
    samGuest = new GuestLink(
      () => {
        samGuest?.awareness.setLocalStateField("user", SAM);
        if (status.peers.find((x) => x.id === SAM_PEER)?.role === "write" && samGuest) typeInto(samGuest.doc, samGuest.awareness, HOST_LINES, 1400);
      },
      (data) => later(LATENCY, () => emit({ kind: "data", peer: SAM_PEER, data: toB64(data) })),
    );
    later(60, () => samGuest?.welcome());
  }
  return shareStatus();
}

export async function shareRemove(peer: number): Promise<ShareStatus> {
  await wait(80);
  const p = status.peers.find((x) => x.id === peer);
  if (!p) throw "They've already left.";
  status.peers = status.peers.filter((x) => x.id !== peer);
  for (const t of timers) clearTimeout(t);
  timers = [];
  samGuest?.destroy();
  samGuest = null;
  if (p.role) emit({ kind: "left", peer, name: p.name });
  return shareStatus();
}

// ---------------------------------------------------------------- you join

export async function shareNearby(): Promise<ShareNearby[]> {
  await wait(900);
  return status.mode === "off" ? [{ name: "Sam", address: SAM_PC }] : [];
}

export async function shareJoin(address: string, code: string, name: string): Promise<ShareStatus> {
  await wait(500);
  if (status.mode !== "off") throw "You're already co-writing. Stop first.";
  const c = code.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (c.length !== 10) throw "The code is 10 letters and numbers, like 7KQ2M-X9TDP.";
  if (!/^\d{1,3}(\.\d{1,3}){3}:\d{2,5}$/.test(address.trim())) throw "Type the address as shown on the sharing PC, like 192.168.1.20:53211.";
  if (address.trim() !== SAM_PC) throw "Couldn't reach that PC. Check you're on the same network, and that Windows Firewall lets Kakusei in on the sharing PC.";
  if (!name.trim()) throw "Type the name others will see.";
  const title = "Night Bus";
  status = { mode: "guest", code: null, addresses: [], peers: [], host: SAM.name, role: null, title: null };
  // Sam's PC: sharing a chapter of their own.
  samHubDoc = docFrom({
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: title }] },
      { type: "paragraph", content: [{ type: "text", text: "The night bus had no number on the front, only a word nobody could read. Mara caught it anyway, because it was raining." }] },
    ],
  });
  const aw = new Awareness(samHubDoc);
  aw.setLocalStateField("user", SAM);
  samHub = new Hub(samHubDoc, aw, (data) => later(LATENCY, () => emit({ kind: "data", peer: 0, data: toB64(data) })));
  later(1500, () => {
    status.role = "write";
    status.title = title;
    emit({ kind: "welcome", host: SAM.name, role: "write", title });
    later(60, () => {
      samHub?.joinedPeer(SAM_PEER);
      if (samHubDoc) typeInto(samHubDoc, aw, GUEST_LINES, 2500);
    });
  });
  return shareStatus();
}

// ---------------------------------------------------------------- both

export async function shareSend(data: string, to: number | null): Promise<void> {
  if (status.mode === "host" && samGuest && (to === null || to === SAM_PEER)) {
    later(LATENCY, () => samGuest?.data(data));
  } else if (status.mode === "guest" && samHub) {
    if (status.role === null) throw "Waiting for the sharer to let you in.";
    const bytes = fromB64(data);
    later(LATENCY, () => samHub?.data(SAM_PEER, toB64(bytes)));
  }
}

export async function shareStop(): Promise<ShareStatus> {
  await wait(120);
  reset();
  return shareStatus();
}
