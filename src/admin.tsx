import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/** The admin password stays unlocked this long without a click or key press. */
export const IDLE_LOCK_MS = 10 * 60 * 1000;

/**
 * The owner's admin password while it's unlocked (admin mode): one unlock for
 * the whole app (the built-in emulator, cheats, mods, creatures, the save
 * editor), so an admin isn't asked again on every page. It locks after
 * `IDLE_LOCK_MS` without a click or key press, or with Lock in the sidebar.
 * The password is only ever held in memory. Family controls use a session of
 * their own for the family password (`useAdminSession` on that page).
 */
export interface AdminSession {
  password: string | null;
  /** Call only with a password the app has just checked. */
  unlock: (password: string) => void;
  lock: () => void;
}

const AdminContext = createContext<AdminSession>({ password: null, unlock: () => {}, lock: () => {} });

export const AdminProvider = AdminContext.Provider;

export const useAdmin = () => useContext(AdminContext);

/** The app's admin session, for `AdminProvider`. */
export function useAdminSession(idleMs = IDLE_LOCK_MS): AdminSession {
  const [password, setPassword] = useState<string | null>(null);
  const unlock = useCallback((pw: string) => setPassword(pw), []);
  const lock = useCallback(() => setPassword(null), []);

  useEffect(() => {
    if (!password) return;
    let t = window.setTimeout(lock, idleMs);
    const poke = () => {
      window.clearTimeout(t);
      t = window.setTimeout(lock, idleMs);
    };
    window.addEventListener("pointerdown", poke);
    window.addEventListener("keydown", poke);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", poke);
      window.removeEventListener("keydown", poke);
    };
  }, [password, idleMs, lock]);

  return useMemo(() => ({ password, unlock, lock }), [password, unlock, lock]);
}
