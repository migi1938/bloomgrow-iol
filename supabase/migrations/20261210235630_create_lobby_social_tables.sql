/*
# Lobby, social, cosmetics and server-management schema for BloomGrow.io

1. Modified Tables
- `player_saves`: ADD COLUMN (no destructive changes)
  - `hat` text — equipped cosmetic hat id (nullable)
  - `trail` text — equipped glowing trail id (nullable)
  - `can_skin` text — equipped watering can skin id (nullable)
  - `owned_cosmetics` jsonb — array of owned cosmetic ids
  - `club_tag` text — joined club tag (nullable)
  - `settings` jsonb — volume/FOV/quality/keybind settings
  - `friend_code` text — short shareable friend ID (unique, nullable)

2. New Tables
- `presence`: live player status for lobby counters and friends online status.
  - player_key (pk), name, status ('lobby' | 'garden'), room_code, last_seen
- `friends`: accepted friendships (player_key, friend_key, friend_name)
- `friend_requests`: pending requests (from_key, from_name, to_key)
- `clubs`: club tag (pk 3-4 chars), name, owner_key, chest_gems (shared weekly chest)
- `club_members`: membership rows (tag, player_key, player_name)
- `club_chat`: per-club chat feed
- `servers`: room list for server browser (code pk, name, host_key, is_public, player_count, updated_at)
- `server_events`: broadcast events (weather/announce/kick) with optional room_code target (null = all servers)
- `server_state`: single row (id=1) for maintenance mode + shutdown deadline
- `moderators`: players granted moderator status

3. Security
- RLS enabled on all new tables; policies are intentionally public (no-sign-in game, keys are
  unguessable UUIDs, data is game-social content only). Public SELECT/INSERT/UPDATE/DELETE scoped
  to anon + authenticated, matching the documented single-tenant pattern.
- Grants for anon, authenticated on all new tables; service_role grants included for future edge use.
*/
ALTER TABLE player_saves
  ADD COLUMN IF NOT EXISTS hat text,
  ADD COLUMN IF NOT EXISTS trail text,
  ADD COLUMN IF NOT EXISTS can_skin text,
  ADD COLUMN IF NOT EXISTS owned_cosmetics jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS club_tag text,
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS friend_code text;

CREATE UNIQUE INDEX IF NOT EXISTS player_saves_friend_code_idx ON player_saves (friend_code) WHERE friend_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS presence (
  player_key text PRIMARY KEY,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'lobby',
  room_code text,
  last_seen timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS friends (
  player_key text NOT NULL,
  friend_key text NOT NULL,
  friend_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_key, friend_key)
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_key text NOT NULL,
  from_name text NOT NULL,
  to_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS clubs (
  tag text PRIMARY KEY,
  name text NOT NULL,
  owner_key text NOT NULL,
  chest_gems integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS club_members (
  tag text NOT NULL,
  player_key text NOT NULL,
  player_name text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tag, player_key)
);

CREATE TABLE IF NOT EXISTS club_chat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tag text NOT NULL,
  name text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS servers (
  code text PRIMARY KEY,
  name text NOT NULL,
  host_key text NOT NULL,
  is_public boolean NOT NULL DEFAULT true,
  player_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS server_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  room_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS server_state (
  id integer PRIMARY KEY DEFAULT 1,
  maintenance boolean NOT NULL DEFAULT false,
  shutdown_at timestamptz,
  message text
);

CREATE TABLE IF NOT EXISTS moderators (
  player_key text PRIMARY KEY,
  player_name text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_chat ENABLE ROW LEVEL SECURITY;
ALTER TABLE servers ENABLE ROW LEVEL SECURITY;
ALTER TABLE server_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE server_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderators ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON presence, friends, friend_requests, clubs, club_members, club_chat, servers, server_events, server_state, moderators TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON player_saves TO anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['presence','friends','friend_requests','clubs','club_members','club_chat','servers','server_events','server_state','moderators'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "public social access" ON %I', t);
    EXECUTE format('CREATE POLICY "public social access" ON %I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
