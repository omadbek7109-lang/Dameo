/**
 * The place in the header where the Arena chat puts its name, the online count and "… yozmoqda".
 * The header and the page are not always drawn in the same moment (coming from the Arena the page is first),
 * so the page waits for the place instead of looking for it once.
 */
import { useSyncExternalStore } from 'react';

let el: HTMLElement | null = null;
const listeners = new Set<() => void>();
/** the header's ref */
export const setChatTop = (x: HTMLElement | null): void => {
  el = x;
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useChatTop = (): HTMLElement | null => useSyncExternalStore(subscribe, () => el, () => null);
