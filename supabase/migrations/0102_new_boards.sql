-- DAMEO 0102 (Jan 2, 2027): four new boards drawn by the owner, in very small numbered editions (owner, 30 Dec 2026):
-- Snow Leopard 10, Enchanted Forest 10, Amethyst 15, Sakura 15 copies; 9 000 DAMEO Coins each, one copy per player.
-- They use the Limited Collection of 0020: the server counts the copies and gives the serial number; an edition's size is
-- final and a sold-out board never comes back. Run AFTER the site update (the pictures are part of the site).
-- Additive: balances, inventories and the other boards are not touched. Safe to run twice (prices changed later by the
-- admin stay as they are).
insert into public.shop_items (slug, category_id, slot, collection, name_uz, name_en, desc_uz, desc_en, rarity, price, style, image_url, sort) values
  ('qoplon-board', 'boards', 'board', 'limited', 'Qor qoploni', 'Snow Leopard', 'Qorli tog''lar, ko''k yoqutlar va doskani qo''riqlayotgan to''rtta qor qoploni.', 'Snowy peaks, blue sapphires and four snow leopards guarding the board.', 'legendary', 9000, '{"light":"#dfcbb9","dark":"#3c628e","edge":"#1c2b45","edge2":"#dfcbb9","hl":"#ffd36b","coord":"#ffffff","lt":"qoplon-l","dt":"qoplon-d","gi":"qoplon-g","fr":"qoplon-cut","ba":"qoplon-base","fi":[0.1376,0.1257,0.8632,0.8655]}'::jsonb, 'boards/qoplon.webp', -10),
  ('ormon-board', 'boards', 'board', 'limited', 'Sehrli o''rmon', 'Enchanted Forest', 'Qadimiy daraxt, ichida barg qotib qolgan qahrabo, mox va qo''ziqorinlar.', 'Ancient wood, leaves frozen in glowing amber, moss and mushrooms.', 'legendary', 9000, '{"light":"#e2bd85","dark":"#4e2a18","edge":"#2c1a10","edge2":"#e2bd85","hl":"#ffd36b","coord":"#fff1d6","lt":"ormon-l","dt":"ormon-d","gi":"ormon-g","fr":"ormon-cut","ba":"ormon-base","fi":[0.1459,0.1204,0.8573,0.8389]}'::jsonb, 'boards/ormon.webp', -9),
  ('ametist-board', 'boards', 'board', 'limited', 'Ametist', 'Amethyst', 'Yorilgan tosh ichidagi binafsha kristallar, agat to''lqinlari va pushti tilla.', 'Violet crystals inside a split geode, agate waves and rose gold.', 'legendary', 9000, '{"light":"#e8ccb5","dark":"#64226f","edge":"#2a1038","edge2":"#e8ccb5","hl":"#ffd36b","coord":"#ffffff","lt":"ametist-l","dt":"ametist-d","gi":"ametist-g","fr":"ametist-cut","ba":"ametist-base","fi":[0.1443,0.1305,0.8581,0.8383]}'::jsonb, 'boards/ametist.webp', -8),
  ('sakura-gold-board', 'boards', 'board', 'limited', 'Sakura', 'Sakura', 'Sadaf va pushti kvars kataklar, tilla novdalarda ochilgan sakura gullari.', 'Mother-of-pearl and rose quartz squares with cherry blossom on rose gold branches.', 'epic', 9000, '{"light":"#e8e0df","dark":"#da878d","edge":"#8a4a3c","edge2":"#e8e0df","hl":"#7be0c0","coord":"#5a2531","lt":"sakura-l","dt":"sakura-d","gi":"sakura-g","fr":"sakura-cut","ba":"sakura-base","fi":[0.1172,0.1144,0.8828,0.8905]}'::jsonb, 'boards/sakura.webp', -7)
on conflict (slug) do nothing;
insert into public.board_catalog (slug, tier, icon, sort) values
  ('qoplon-board', 8, '🐆', -10),
  ('ormon-board', 8, '🌳', -9),
  ('ametist-board', 8, '🔮', -8),
  ('sakura-gold-board', 8, '🌸', -7)
on conflict (slug) do nothing;
insert into public.board_inventory (slug, supply) values
  ('qoplon-board', 10),
  ('ormon-board', 10),
  ('ametist-board', 15),
  ('sakura-gold-board', 15)
on conflict (slug) do nothing;
notify pgrst, 'reload schema';
