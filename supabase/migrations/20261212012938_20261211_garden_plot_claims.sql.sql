-- One garden plot per player in each BloomGrow server.
-- Fixes "schema cache: function not found" for claim_garden_plot by actually creating the functions.

/*
1. New table
- `garden_plot_claims`: one row per (server, plot slot 0-3) claim.
  - room_code, plot_index, player_key, player_name, updated_at
  - PK (room_code, plot_index); unique (room_code, player_key) — one plot per player per server.
2. New functions (SECURITY DEFINER, search_path pinned to public)
  - claim_garden_plot(p_room_code, p_player_key, p_player_name) -> integer: claims a free plot slot, refreshes an existing claim, or reclaims after expiry; returns plot index or -1.
  - touch_garden_plot / release_garden_plot: keep/abandon a claim (heartbeat / leave).
  - get_garden_plot_owners: lists live claims (last 45s) for a server.
3. Security
- RLS enabled on garden_plot_claims (reads go through the SECURITY DEFINER function, so no public policies needed).
- EXECUTE granted to anon + authenticated for all four functions (no-sign-in app).
4. Notes
- Idempotent: CREATE TABLE IF NOT EXISTS + CREATE OR REPLACE FUNCTION, safe to re-run.
*/

create table if not exists public.garden_plot_claims (
  room_code text not null,
  plot_index integer not null check (plot_index between 0 and 3),
  player_key text not null,
  player_name text not null,
  updated_at timestamptz not null default now(),
  primary key (room_code, plot_index),
  unique (room_code, player_key)
);

alter table public.garden_plot_claims enable row level security;

create or replace function public.claim_garden_plot(
  p_room_code text, p_player_key text, p_player_name text
) returns integer
language plpgsql security definer set search_path = public
as $$
declare existing_index integer; candidate integer; inserted_count integer;
begin
  delete from public.garden_plot_claims
  where room_code = p_room_code and updated_at < now() - interval '45 seconds';
  update public.garden_plot_claims
  set player_name = p_player_name, updated_at = now()
  where room_code = p_room_code and player_key = p_player_key
  returning plot_index into existing_index;
  if existing_index is not null then return existing_index; end if;
  for candidate in 0..3 loop
    insert into public.garden_plot_claims(room_code, plot_index, player_key, player_name, updated_at)
    values (p_room_code, candidate, p_player_key, p_player_name, now())
    on conflict do nothing;
    get diagnostics inserted_count = row_count;
    if inserted_count = 1 then return candidate; end if;
  end loop;
  select plot_index into existing_index
    from public.garden_plot_claims
   where room_code = p_room_code and player_key = p_player_key;
  return coalesce(existing_index, -1);
end;
$$;

create or replace function public.touch_garden_plot(p_room_code text, p_player_key text)
returns void language sql security definer set search_path = public
as $$
  update public.garden_plot_claims set updated_at = now()
  where room_code = p_room_code and player_key = p_player_key;
$$;

create or replace function public.release_garden_plot(p_room_code text, p_player_key text)
returns void language sql security definer set search_path = public
as $$
  delete from public.garden_plot_claims
  where room_code = p_room_code and player_key = p_player_key;
$$;

create or replace function public.get_garden_plot_owners(p_room_code text)
returns table(plot_index integer, player_key text, player_name text)
language sql security definer set search_path = public
as $$
  select c.plot_index, c.player_key, c.player_name
  from public.garden_plot_claims c
  where c.room_code = p_room_code
    and c.updated_at >= now() - interval '45 seconds'
  order by c.plot_index;
$$;

grant execute on function public.claim_garden_plot(text, text, text) to anon, authenticated;
grant execute on function public.touch_garden_plot(text, text) to anon, authenticated;
grant execute on function public.release_garden_plot(text, text) to anon, authenticated;
grant execute on function public.get_garden_plot_owners(text) to anon, authenticated;
