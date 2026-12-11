/*
# Add shovel ownership and plot expansion to player saves

1. Modified Tables
- `player_saves`
  - `has_shovel` (boolean, not null, default false) — whether the player owns the Shovel tool for removing/moving planted crops.
  - `plots_unlocked` (integer, not null, default 6) — how many of the 12 farm plots the player has unlocked (starts at 6, expandable up to 12 via the Plot Expansion Board).
2. Security
- No RLS changes: `player_saves` already has its intentional-public RLS policies (single-tenant, no sign-in; saves keyed by an unguessable UUID).
- Existing column-level grants already cover `*` for the roles that write saves, so no new GRANT is needed; the new columns ride the existing grants.
3. Notes
- Defaults keep existing saves valid: everyone keeps 6 plots (the previous total) and no shovel until they buy/unlock more.
- Idempotent: uses `IF NOT EXISTS` column additions.
*/

ALTER TABLE player_saves ADD COLUMN IF NOT EXISTS has_shovel boolean NOT NULL DEFAULT false;
ALTER TABLE player_saves ADD COLUMN IF NOT EXISTS plots_unlocked integer NOT NULL DEFAULT 6;
