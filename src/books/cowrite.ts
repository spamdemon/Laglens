// Live co-writing, page side. The sharing PC is the hub: every change made
// there, or sent by someone who joined, goes on to everyone else. People who
// join keep their copy in step with the hub. Kakusei's Rust side carries the
// bytes, encrypted, between PCs on the same network.
import { Awareness, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import { shareSend } from "../api";
import { awarenessMsg, fromB64, handle, step1, toB64, update } from "./sync";

type Send = (data: Uint8Array, to: number | null) => void;

const defaultSend: Send = (data, to) => {
  shareSend(toB64(data), to).catch(() => {});
};

/** The sharing PC's side. */
export class Hub {
  /** Each joined person's cursors (awareness clients), to clear when they leave. */
  private clients = new Map<number, Set<number>>();
  private joined = new Set<number>();
  private off: (() => void)[] = [];

  constructor(
    readonly doc: Y.Doc,
    readonly awareness: Awareness,
    private send: Send = defaultSend,
  ) {
    const onUpdate = (u: Uint8Array, origin: unknown) => this.broadcast(update(u), typeof origin === "number" ? origin : null);
    doc.on("update", onUpdate);
    this.off.push(() => doc.off("update", onUpdate));
    const onAware = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = [...added, ...updated, ...removed];
      if (typeof origin === "number") {
        const mine = this.clients.get(origin) ?? new Set<number>();
        for (const c of [...added, ...updated]) mine.add(c);
        for (const c of removed) mine.delete(c);
        this.clients.set(origin, mine);
      }
      this.broadcast(awarenessMsg(this.awareness, changed), typeof origin === "number" ? origin : null);
    };
    this.awareness.on("update", onAware);
    this.off.push(() => this.awareness.off("update", onAware));
  }

  private broadcast(msg: Uint8Array, except: number | null) {
    for (const p of this.joined) if (p !== except) this.send(msg, p);
  }

  /** Someone was let in: send them the text and who's here. */
  joinedPeer(peer: number) {
    this.joined.add(peer);
    this.send(step1(this.doc), peer);
    const all = [...this.awareness.getStates().keys()];
    if (all.length) this.send(awarenessMsg(this.awareness, all), peer);
  }

  data(peer: number, b64: string) {
    // Kakusei passes on data only from people who were let in, and their
    // first message can arrive before the "joined" event is handled.
    if (!this.joined.has(peer)) this.joinedPeer(peer);
    try {
      const { reply } = handle(fromB64(b64), this.doc, this.awareness, peer);
      if (reply) this.send(reply, peer);
    } catch {
      /* a broken message is dropped */
    }
  }

  left(peer: number) {
    this.joined.delete(peer);
    const mine = this.clients.get(peer);
    if (mine?.size) removeAwarenessStates(this.awareness, [...mine], "left");
    this.clients.delete(peer);
  }

  get people(): number {
    return this.joined.size;
  }

  /** Stops sharing; the editor keeps its doc. Others' cursors go. */
  destroy() {
    for (const f of this.off) f();
    this.off = [];
    const others = [...this.awareness.getStates().keys()].filter((c) => c !== this.doc.clientID);
    if (others.length) removeAwarenessStates(this.awareness, others, "left");
  }
}

const REMOTE = "remote";

/** The joining PC's side. Starts empty and fills from the hub. */
export class GuestLink {
  readonly doc = new Y.Doc();
  readonly awareness: Awareness;
  synced = false;
  private off: (() => void)[] = [];
  private retry: ReturnType<typeof setInterval> | undefined;

  constructor(
    private onSynced: () => void,
    private send: Send = defaultSend,
  ) {
    this.awareness = new Awareness(this.doc);
    const onUpdate = (u: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE) this.send(update(u), null);
    };
    this.doc.on("update", onUpdate);
    this.off.push(() => this.doc.off("update", onUpdate));
    const onAware = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin !== REMOTE) this.send(awarenessMsg(this.awareness, [...added, ...updated, ...removed]), null);
    };
    this.awareness.on("update", onAware);
    this.off.push(() => this.awareness.off("update", onAware));
  }

  /** The sharer said yes: ask for the text, again every 2 s until it comes. */
  welcome() {
    this.send(step1(this.doc), null);
    clearInterval(this.retry);
    let tries = 0;
    this.retry = setInterval(() => {
      if (this.synced || ++tries > 15) clearInterval(this.retry);
      else this.send(step1(this.doc), null);
    }, 2000);
  }

  data(b64: string) {
    try {
      const { reply, synced } = handle(fromB64(b64), this.doc, this.awareness, REMOTE);
      if (reply) this.send(reply, null);
      if (synced && !this.synced) {
        this.synced = true;
        clearInterval(this.retry);
        this.onSynced();
      }
    } catch {
      /* a broken message is dropped */
    }
  }

  destroy() {
    clearInterval(this.retry);
    for (const f of this.off) f();
    this.off = [];
    this.awareness.destroy();
    this.doc.destroy();
  }
}
