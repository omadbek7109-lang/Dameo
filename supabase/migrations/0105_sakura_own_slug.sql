-- DAMEO 0105 (Jan 2, 2027): the new Sakura board is 'sakura-gold-board'. 0102 first used 'sakura-board', the name of a drawn board
-- of 0012 that left the shop in 0020: the edition and the Stars offer were tied to that old, hidden item and the new board was
-- not on sale. Takes them off the old item again; its owners keep it as it was. Nobody could buy the wrong one (it is inactive).
-- Run after the corrected 0102 and 0104. Safe to run twice.
do $$
begin
  if exists (select 1 from public.user_board_collections where board_slug = 'sakura-board')
     or exists (select 1 from public.fair_orders where kind = 'board' and item_id = 'sakura-board') then
    raise exception 'sakura-board: somebody has already ordered it, look at it by hand';
  end if;
  delete from public.fair_offers where kind = 'board' and id = 'sakura-board';
  delete from public.board_inventory where slug = 'sakura-board';
  delete from public.board_catalog where slug = 'sakura-board';
  -- the four boards must really be on sale
  if (select count(*) from public.fair_offers o join public.board_inventory s on s.slug = o.id where public._is_limited(o.kind, o.id)
       and o.id in ('qoplon-board', 'ormon-board', 'ametist-board', 'sakura-gold-board')) <> 4 then
    raise exception 'the four new boards are not all on sale';
  end if;
end $$;
