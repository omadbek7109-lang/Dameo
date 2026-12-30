/**
 * Telegram Mini App integration (no-op in a normal browser).
 * The official SDK (telegram-web-app.js) is loaded in index.html before the app.
 */
import { readString, writeString } from './localStore.ts';

type TgInsets = { top?: number; bottom?: number; left?: number; right?: number };
interface TgWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; first_name?: string; username?: string; language_code?: string } };
  version: string;
  platform: string;
  isFullscreen?: boolean;
  safeAreaInset?: TgInsets;
  contentSafeAreaInset?: TgInsets;
  ready(): void;
  expand(): void;
  requestFullscreen?: () => void;
  disableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  setBottomBarColor?: (c: string) => void;
  isVersionAtLeast?: (v: string) => boolean;
  onEvent(e: string, cb: () => void): void;
  offEvent?: (e: string, cb: () => void) => void;
  openTelegramLink?: (url: string) => void;
  openInvoice?: (url: string, cb?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void) => void;
  showConfirm?: (message: string, cb: (ok: boolean) => void) => void;
  HapticFeedback?: { impactOccurred(s: 'light' | 'medium' | 'heavy'): void; notificationOccurred(t: 'error' | 'success' | 'warning'): void };
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
}

export const tg: TgWebApp | null = (() => {
  const w = (globalThis as any).Telegram?.WebApp as TgWebApp | undefined;
  return w && typeof w.initData === 'string' && w.initData.length > 0 ? w : null;
})();
export const inTelegram = tg !== null;

/** Call once at startup: fullscreen, colours, safe areas. */
export function initTelegram(theme: 'light' | 'dark') {
  if (!tg) return;
  document.documentElement.classList.add('in-telegram');
  try {
    tg.ready();
    tg.expand();
    if (tg.isVersionAtLeast?.('8.0') && !tg.isFullscreen && /android|ios/.test(tg.platform)) tg.requestFullscreen?.();
    tg.disableVerticalSwipes?.();
  } catch {
    /* older clients */
  }
  const applyInsets = () => {
    const s = tg.safeAreaInset ?? {};
    const c = tg.contentSafeAreaInset ?? {};
    const root = document.documentElement.style;
    root.setProperty('--tg-top', `${(s.top ?? 0) + (c.top ?? 0)}px`);
    root.setProperty('--tg-bottom', `${(s.bottom ?? 0) + (c.bottom ?? 0)}px`);
    // separately: the phone's status bar and Telegram's own button row (the winter logo sits in that row)
    root.setProperty('--tg-safe-top', `${s.top ?? 0}px`);
    root.setProperty('--tg-content-top', `${c.top ?? 0}px`);
  };
  applyInsets();
  tg.onEvent('safeAreaChanged', applyInsets);
  tg.onEvent('contentSafeAreaChanged', applyInsets);
  tg.onEvent('fullscreenChanged', applyInsets);
  setTelegramColors(theme);
}

/* ------------------------------------------------------------------ app activity
 * A Telegram Mini App that is minimised (or the phone screen is off) keeps running: the page stays
 * "visible" while Telegram reports `deactivated`. Everything decorative or periodic checks appActive()
 * so a backgrounded DAMEO costs no CPU/GPU: CSS animations pause via `html.app-paused`, polls skip. */
let tgActive = true;
export const appActive = () => (typeof document === 'undefined' || document.visibilityState === 'visible') && tgActive;
const applyActivity = () => document.documentElement.classList.toggle('app-paused', !appActive());
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', applyActivity);
  try {
    tg?.onEvent('activated', () => ((tgActive = true), applyActivity()));
    tg?.onEvent('deactivated', () => ((tgActive = false), applyActivity()));
  } catch {
    /* older clients have no activity events */
  }
}
/** setInterval that only runs `fn` while the app is in the foreground. */
export function everyActive(fn: () => void, ms: number): () => void {
  const id = setInterval(() => appActive() && fn(), ms);
  return () => clearInterval(id);
}

export function setTelegramColors(theme: 'light' | 'dark') {
  if (!tg) return;
  // winter season: the navy of the winter background, so Telegram's own bar blends in
  const bg = document.documentElement.classList.contains('theme-winter') ? '#0b1024' : theme === 'dark' ? '#08061a' : '#f4f1fc';
  try {
    tg.setHeaderColor?.(bg);
    tg.setBackgroundColor?.(bg);
    tg.setBottomBarColor?.(bg);
  } catch {
    /* unsupported */
  }
}

export function haptic(kind: 'move' | 'capture' | 'error' | 'win') {
  const h = tg?.HapticFeedback;
  if (!h) return;
  try {
    if (kind === 'error') h.notificationOccurred('error');
    else if (kind === 'win') h.notificationOccurred('success');
    else h.impactOccurred(kind === 'capture' ? 'medium' : 'light');
  } catch {
    /* noop */
  }
}

/** `startapp=join_ABC123` → room code */
export function startJoinCode(): string | null {
  const p = tg?.initDataUnsafe?.start_param ?? '';
  const m = /^join_([A-Z0-9]{4,8})$/i.exec(p);
  return m ? m[1].toUpperCase() : null;
}

const BOT_KEY = 'dameo.tg.bot';
/** the DAMEO bot (@Dameo_game); the name Telegram reports at sign-in wins, this is the fallback */
export const DAMEO_BOT = 'Dameo_game';
export const botUsername = () => readString(BOT_KEY);
export const rememberBotUsername = (u: string | null) => u && writeString(BOT_KEY, u);

/** Open a t.me link inside Telegram (stays in the app). Returns false outside Telegram. */
export function openTelegramUrl(url: string): boolean {
  if (!tg?.openTelegramLink) return false;
  try {
    tg.openTelegramLink(url);
    return true;
  } catch {
    return false;
  }
}

/** Room invitation link: the bot's /start deep link — the bot checks the room and opens the Mini App into it. */
export function roomInviteLink(code: string): string {
  return `https://t.me/${botUsername() || DAMEO_BOT}?start=room_${code.toUpperCase()}`;
}

/** Share a room invitation inside Telegram (pick a chat). Returns false outside Telegram. */
export function shareRoomInTelegram(code: string, text: string): boolean {
  if (!tg?.openTelegramLink) return false;
  try {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(roomInviteLink(code))}&text=${encodeURIComponent(text)}`);
    return true;
  } catch {
    return false;
  }
}

export function telegramLanguage(): 'uz' | 'en' | null {
  const l = tg?.initDataUnsafe?.user?.language_code;
  if (!l) return null;
  return l.startsWith('uz') ? 'uz' : l.startsWith('en') ? 'en' : null;
}
