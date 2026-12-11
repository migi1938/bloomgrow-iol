/*
# Create chat_messages table for server chat

1. New Tables
- `chat_messages`: public server chat feed.
  - `id` (uuid, primary key)
  - `name` (text): sender display name.
  - `text` (text): message body (already profanity-filtered client-side).
  - `created_at` (timestamptz): sent time.
2. Security
- Enable RLS.
- Grant SELECT/INSERT to anon + authenticated (no-auth public chat, matching the leaderboard nature
  of the game; messages are profanity-filtered before insert).
*/
CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON chat_messages TO anon, authenticated;

DROP POLICY IF EXISTS "public read chat" ON chat_messages;
CREATE POLICY "public read chat" ON chat_messages FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public insert chat" ON chat_messages;
CREATE POLICY "public insert chat" ON chat_messages FOR INSERT TO anon, authenticated WITH CHECK (true);
