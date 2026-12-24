/**
 * DAMEO moderator accounts (server: chat_long_users, migration 0092). Their online state, level and rating are not shown.
 * The short list is loaded once per start; the last known one is used until it arrives.
 */
import { useEffect, useState } from 'react';
import { backendConfigured } from './config.ts';
import { readJSON, writeJSON } from './localStore.ts';
import { db } from './supabase.ts';

const KEY = 'dameo.moderators';
const EVENT = 'dameo:moderators';
let ids: Set<string> | null = null;
let asked = false;

const known = () => (ids ??= new Set(readJSON<string[]>(KEY, [])));
export const isModerator = (id: string | null | undefined) => !!id && known().has(id);

function load() {
  if (asked || !backendConfigured) return;
  asked = true;
  db.rpc<string[]>('chat_moderators').then(
    (list) => {
      if (!Array.isArray(list)) return;
      ids = new Set(list);
      writeJSON(KEY, list);
      window.dispatchEvent(new Event(EVENT));
    },
    () => (asked = false),
  );
}

/** re-render when the list arrives; loads it on first use */
export function useModerators(): typeof isModerator {
  const [, set] = useState(0);
  useEffect(() => {
    const on = () => set((n) => n + 1);
    window.addEventListener(EVENT, on);
    load();
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return isModerator;
}
