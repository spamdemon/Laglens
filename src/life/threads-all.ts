// Kakusei Life 0.32: every thread in one list.
import { threadEvents, type Thread } from "./threads.ts";
import { THREADS_CAST } from "./threads-cast.ts";
import { THREADS_BONDS, THREADS_BREAKS, THREADS_PEOPLES, THREADS_STAGES } from "./threads-life.ts";
import { THREADS_GREY, THREADS_SANDS, THREADS_SHORE, THREADS_TENKA, THREADS_VALLEYS } from "./threads-worlds-a.ts";
import { THREADS_CAPITAL, THREADS_GRIMOIRE, THREADS_HEROES, THREADS_LANTERN, THREADS_WILDS } from "./threads-worlds-b.ts";

export const THREADS: Thread[] = [
  ...THREADS_VALLEYS,
  ...THREADS_SHORE,
  ...THREADS_SANDS,
  ...THREADS_TENKA,
  ...THREADS_GREY,
  ...THREADS_LANTERN,
  ...THREADS_CAPITAL,
  ...THREADS_WILDS,
  ...THREADS_GRIMOIRE,
  ...THREADS_HEROES,
  ...THREADS_STAGES,
  ...THREADS_PEOPLES,
  ...THREADS_BREAKS,
  ...THREADS_BONDS,
  ...THREADS_CAST,
];
export const THREAD_EVENTS = threadEvents(THREADS);
