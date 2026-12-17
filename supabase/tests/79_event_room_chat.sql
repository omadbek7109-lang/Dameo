\set ON_ERROR_STOP 1
begin;
create function pg_temp.say(u uuid, c text, k text, b text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, true); perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  if auth.uid() is distinct from u then raise exception 'stub uid'; end if;
  perform public.event_room_chat(c, k, b); return 'ok';
exception when others then return sqlerrm; end $$;
create function pg_temp.want(got text, exp text, what text) returns void language plpgsql as $$
begin if got !~ exp then raise exception '%: got %, expected %', what, got, exp; end if; end $$;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); x uuid := gen_random_uuid(); n int;
begin
  insert into auth.users (id, email, raw_user_meta_data) values (a, 'a@t', '{"username":"ec_a"}'), (b, 'b@t', '{"username":"ec_b"}'), (x, 'x@t', '{"username":"ec_x"}');
  insert into public.event_rooms (code, host_id, guest_id, mode, status) values ('ABCDE', a, b, 'quiz', 'accepted');
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'text', 'salom'), 'closed', 'before the start');
  update public.event_rooms set status = 'started';
  perform pg_temp.want(pg_temp.say(a, 'abcde', 'text', 'salom'), '^ok', 'host');
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'text', 'yana'), 'slow', 'too fast');
  perform pg_temp.want(pg_temp.say(b, 'ABCDE', 'emoji', '🔥'), '^ok', 'guest');
  perform pg_temp.want(pg_temp.say(x, 'ABCDE', 'text', 'men ham'), 'closed', 'stranger');
  update public.event_room_msgs set created_at = now() - interval '5 seconds';
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'text', 'salom'), 'duplicate', 'repeat');
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'text', '8600 1234 5678 9012'), 'card', 'card');
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'mv', 'x'), 'bad kind', 'kind');
  perform set_config('request.jwt.claim.sub', b::text, true); perform set_config('request.jwt.claims', json_build_object('sub', b)::text, true);
  if public.event_room_relay_send('ABCDE', 'zz', 'chat', '{"uid":"x","b":"hack"}') is not null then raise exception 'relay took chat'; end if;
  if public.event_room_relay_send('ABCDE', 'zz', 'ping', '{}') is null then raise exception 'relay broken'; end if;
  select json_array_length(public.event_room_relay_poll('ABCDE', 0)) into n; if n <> 3 then raise exception 'poll %', n; end if;
  update public.profiles set muted_until = now() + interval '1 hour' where id = a;
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'text', 'hey'), 'muted', 'muted');
  update public.profiles set muted_until = null where id = a;
  insert into public.user_blocks (blocker_id, blocked_id) values (b, a);
  perform pg_temp.want(pg_temp.say(a, 'ABCDE', 'text', 'hey'), 'closed', 'blocked');
  raise notice 'ALL OK';
end $$;
rollback;
