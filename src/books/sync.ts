// Keeping a shared chapter in step between PCs: the editor's own sync and
// "who's here" messages, framed the usual way (0 = sync, 1 = awareness).
// Kakusei's Rust side only carries these bytes; it drops sync changes from
// people who can only read, and lets their requests and cursors through.
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";

export const MSG_SYNC = 0;
export const MSG_AWARENESS = 1;

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function step1(doc: Y.Doc): Uint8Array {
  const e = encoding.createEncoder();
  encoding.writeVarUint(e, MSG_SYNC);
  syncProtocol.writeSyncStep1(e, doc);
  return encoding.toUint8Array(e);
}

export function update(u: Uint8Array): Uint8Array {
  const e = encoding.createEncoder();
  encoding.writeVarUint(e, MSG_SYNC);
  syncProtocol.writeUpdate(e, u);
  return encoding.toUint8Array(e);
}

export function awarenessMsg(a: awarenessProtocol.Awareness, clients: number[]): Uint8Array {
  const e = encoding.createEncoder();
  encoding.writeVarUint(e, MSG_AWARENESS);
  encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(a, clients));
  return encoding.toUint8Array(e);
}

export interface Handled {
  /** What to send back to whoever sent it, if anything. */
  reply: Uint8Array | null;
  /** It was the full state ("step 2"): the doc is now in step with the sender. */
  synced: boolean;
}

/** Applies a message from a peer to the doc or awareness. */
export function handle(msg: Uint8Array, doc: Y.Doc, aw: awarenessProtocol.Awareness, origin: unknown): Handled {
  const d = decoding.createDecoder(msg);
  const kind = decoding.readVarUint(d);
  if (kind === MSG_SYNC) {
    const e = encoding.createEncoder();
    encoding.writeVarUint(e, MSG_SYNC);
    const t = syncProtocol.readSyncMessage(d, e, doc, origin);
    return { reply: encoding.length(e) > 1 ? encoding.toUint8Array(e) : null, synced: t === syncProtocol.messageYjsSyncStep2 };
  }
  if (kind === MSG_AWARENESS) {
    awarenessProtocol.applyAwarenessUpdate(aw, decoding.readVarUint8Array(d), origin);
  }
  return { reply: null, synced: false };
}

/** A colour for a writer's cursor, the same for the same name. */
export function colourFor(name: string): string {
  const colours = ["#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#8b5cf6", "#ef4444", "#14b8a6", "#f97316"];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return colours[h % colours.length];
}
