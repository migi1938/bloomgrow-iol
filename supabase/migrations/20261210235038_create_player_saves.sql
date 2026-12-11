/*
# Create player_saves table for BloomGrow.io

1. New Tables
- `player_saves`: one save row per player, keyed by a random client-generated player key (no auth in this game).
  - `player_key` (text, primary key): random UUID generated in the browser, stored in localStorage.
  - `name` (text): display name shown on the nametag and leaderboard.
  - `coins` (integer): current coin balance, default 20.
  - `gems` (integer): premium gem balance, default 0.
  - `inventory` (jsonb): seed/held-item stack counts, default empty object.
  - `hotbar` (jsonb): 5 hotbar slot assignments, default empty array.
  - `pets` (jsonb): owned pet types, default empty array.
  - `sprinklers` (jsonb): owned auto-sprinkler counts, default 0.
  - `watering_can_level` (integer): watering can upgrade level 1-3, default 1.
  - `mission_progress` (jsonb): completed mission id list, default empty array.
  - `updated_at` (timestamptz): last save time.
2. Security
- Enable RLS on `player_saves`.
- Grant SELECT/INSERT/UPDATE to anon + authenticated (this is a no-sign-in public game; each player only
  touches the row matching their unguessable random player_key).
- 4 separate policies scoped to the matching player_key.
*/
CREATE TABLE IF NOT EXISTS player_saves (
  player_key text PRIMARY KEY,
  name text NOT NULL DEFAULT 'Farmer',
  coins integer NOT NULL DEFAULT 20,
  gems integer NOT NULL DEFAULT 0,
  inventory jsonb NOT NULL DEFAULT '{}'::jsonb,
  hotbar jsonb NOT NULL DEFAULT '[]'::jsonb,
  pets jsonb NOT NULL DEFAULT '[]'::jsonb,
  sprinklers integer NOT NULL DEFAULT 0,
  watering_can_level integer NOT NULL DEFAULT 1,
  mission_progress jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE player_saves ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON player_saves TO anon, authenticated;

DROP POLICY IF EXISTS "players can read own save" ON player_saves;
CREATE POLICY "players can read own save"
ON player_saves FOR SELECT
TO anon, authenticated
USING (player_key = current_setting('request.headers', true)::json->>'x-player-key'::text);

DROP POLICY IF EXISTS "players can insert own save" ON player_saves;
CREATE POLICY "players can insert own save"
ON player_saves FOR INSERT
TO anon, authenticated
WITH CHECK (player_key = current_setting('request.headers', true)::json->>'x-player-key'::text);

DROP POLICY IF EXISTS "players can update own save" ON player_saves;
CREATE POLICY "players can update own save"
ON player_saves FOR UPDATE
TO anon, authenticated
USING (player_key = current_setting('request.headers', true)::json->>'x-player-key'::text)
WITH CHECK (player_key = current_setting('request.headers', true)::json->>'x-player-key'::text);
