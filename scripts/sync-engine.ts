/** Copies the pure game engine into the Edge Function so client and server validate moves with the SAME code. */
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('supabase/functions/_shared/engine', { recursive: true });
for (const f of ['types.ts', 'rules.ts', 'index.ts']) copyFileSync(`src/engine/${f}`, `supabase/functions/_shared/engine/${f}`);
mkdirSync('supabase/functions/_shared/bot', { recursive: true });
for (const f of ['ai.ts', 'virtual.ts', 'book.ts']) copyFileSync(`src/bot/${f}`, `supabase/functions/_shared/bot/${f}`);
console.log('engine synced to supabase/functions/_shared/engine');
