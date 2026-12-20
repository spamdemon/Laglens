// What the writer chose for the editor and the check, kept on this PC, and
// the co-writing events, passed on to whichever screen is open.
import { useEffect, useRef, useState } from "react";
import { onShare } from "../api";
import type { ShareEvent } from "../types";
import { BOOK_DEFAULTS, type Category } from "../writing/check";
import { DEFAULT_PREFS, type EditorPrefs } from "./Editor";

export interface CheckPrefs {
  on: boolean;
  categories: Record<Category, boolean>;
  /** Issue keys and rules the writer chose to ignore. */
  ignore: string[];
}

const DEFAULT_CHECK: CheckPrefs = { on: true, categories: { ...BOOK_DEFAULTS }, ignore: [] };

function load<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? { ...fallback, ...v } : fallback;
  } catch {
    return fallback;
  }
}

function useStored<T extends object>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => load(key, fallback));
  const set = (next: T) => {
    setV(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private mode: kept for this visit */
    }
  };
  return [v, set];
}

export const useEditorPrefs = () => useStored<EditorPrefs>("kakusei.books.editor", DEFAULT_PREFS);
export function useCheckPrefs() {
  const [v, set] = useStored<CheckPrefs>("kakusei.books.check", DEFAULT_CHECK);
  return [{ ...v, categories: { ...BOOK_DEFAULTS, ...v.categories }, ignore: Array.isArray(v.ignore) ? v.ignore : [] }, set] as const;
}

/** The name others see when co-writing. */
export function writerName(): string {
  try {
    return localStorage.getItem("kakusei.books.name") ?? "";
  } catch {
    return "";
  }
}

export function setWriterName(name: string) {
  try {
    localStorage.setItem("kakusei.books.name", name.trim().slice(0, 40));
  } catch {
    /* kept for this visit */
  }
}

const subs = new Set<(e: ShareEvent) => void>();
let listening: Promise<() => void> | null = null;

/** Calls `f` for each co-writing event while the component is shown. */
export function useShareEvents(f: (e: ShareEvent) => void) {
  const latest = useRef(f);
  latest.current = f;
  useEffect(() => {
    const g = (e: ShareEvent) => latest.current(e);
    subs.add(g);
    listening ??= onShare((e) => {
      for (const s of [...subs]) s(e);
    });
    return () => {
      subs.delete(g);
    };
  }, []);
}
