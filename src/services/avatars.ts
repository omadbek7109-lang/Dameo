/**
 * 🖼 Ready-made profile pictures (the owner's art, public/ava): sold for Telegram Stars or DAMEO Coins, worn at once.
 * A worn one is stored in profile.avatar as "ava:<id>". The couple set sells two pictures together, cheaper than apart.
 * Prices, purchases and ownership are on the server (0103_avatars.sql): it refuses "ava:<id>" for a player who does not own
 * it, and keeps the look he had before, so he can put it back. The prices here are shown only until the server answers.
 */
import { useEffect, useState } from 'react';
import { backendConfigured } from './config.ts';
import { db, getSession } from './supabase.ts';

export interface AvatarPic {
  id: string;
  uz: string;
  en: string;
}
export interface AvatarOffer {
  /** what is bought: one picture, or both of a couple set */
  id: string;
  pics: string[];
  uz: string;
  en: string;
  stars: number;
  coins: number;
}

/** the same prices as a fair board or frame (owner, 19 Dec 2026) */
const ONE = { stars: 20, coins: 6000 };

export const AVATAR_PICS: AvatarPic[] = [
  { id: 'boss', uz: 'Qizil damka', en: 'Red King' },
  { id: 'shade', uz: "Ko'k nigoh", en: 'Blue Gaze' },
  { id: 'snow', uz: 'Qor malikasi', en: 'Snow Queen' },
  { id: 'fire', uz: 'Olov shahzodasi', en: 'Prince of Fire' },
  { id: 'ice', uz: 'Muz malikasi', en: 'Princess of Ice' },
];
export const COUPLES: AvatarOffer[] = [{ id: 'pair-ice-fire', pics: ['fire', 'ice'], uz: 'Muz va Olov', en: 'Ice and Fire', stars: 35, coins: 10000 }];
export const SINGLES: AvatarOffer[] = AVATAR_PICS.map((p) => ({ id: p.id, pics: [p.id], uz: p.uz, en: p.en, ...ONE }));

const PREFIX = 'ava:';
export const avatarSeed = (id: string) => PREFIX + id;
/** "ava:<id>" → id, if it is a picture we have */
export function avatarIdOf(seed: string | undefined | null): string | null {
  if (!seed?.startsWith(PREFIX)) return null;
  const id = seed.slice(PREFIX.length);
  return AVATAR_PICS.some((p) => p.id === id) ? id : null;
}
/** the picture's file; small places (lists, chat) get the 7 KB copy */
export const avatarImg = (id: string, small = false) => `ava/${id}${small ? '-s' : ''}.webp`;

export interface AvatarState {
  /** what is on sale, with the server's prices */
  offers: Array<{ id: string; stars: number; coins: number }>;
  owned: string[];
  /** the player's own look (a colour or a photo) */
  own: string | null;
}
export const loadAvatars = () => db.rpc<AvatarState>('avatar_state');
/** the offers that are on sale, with the prices of the server */
export const onSale = (list: AvatarOffer[], s: AvatarState): AvatarOffer[] =>
  list.flatMap((o) => {
    const p = s.offers.find((x) => x.id === o.id);
    return p ? [{ ...o, stars: p.stars, coins: p.coins }] : [];
  });

let ready: Promise<boolean> | null = null;
/** false until the server knows the pictures (the site may be newer than the server): then no button leads to them */
export function useAvatarsOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!backendConfigured || !getSession()?.access_token) return;
    let alive = true;
    ready ??= loadAvatars().then((s) => s.offers.length > 0);
    ready.then((v) => alive && setOn(v), () => (ready = null));
    return () => void (alive = false);
  }, []);
  return on;
}
