-- Add a live expiry countdown to the garden plot owner listing.

/*
1. Modified functions
- `get_garden_plot_owners(p_room_code)`: now also returns `expires_in_sec` —
  whole seconds remaining before each claim expires (claims live 45 seconds
  from their last heartbeat, refreshed by touch_garden_plot every ~5s).
  Clamped at 0 so an already-expired row reports 0 rather than a negative number.
2. Security
- Recreated as SECURITY DEFINER with pinned search_path, and EXECUTE is
  re-granted to anon + authenticated in this same migration.
3. Notes
- Postgres cannot change a function's return type in place, so the old
  signature is dropped first. No table data is affected; the new column is
  appended so any caller still reading the old shape keeps working.
*/

drop function if exists public.get_garden_plot_owners(text);

create or replace function public.get_garden_plot_owners(p_room_code text)
returns table(plot_index integer, player_key text, player_name text, expires_in_sec integer)
language sql security definer set search_path = public
as $$
  select c.plot_index,
         c.player_key,
         c.player_name,
         greatest(0, floor(extract(epoch from (c.updated_at + interval '45 seconds' - now())))::integer) as expires_in_sec
  from public.garden_plot_claims c
  where c.room_code = p_room_code
    and c.updated_at >= now() - interval '45 seconds'
  order by c.plot_index;
$$;

grant execute on function public.get_garden_plot_owners(text) to anon, authenticated;
