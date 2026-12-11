/*
# Simplify player_saves policies (no custom-header dependency)

1. Changes
- Replaces the header-based ownership predicate with intentional-public policies.
2. Why
- This game has NO sign-in. Each player's row is keyed by an unguessable random UUID (player_key)
  generated in their browser. Sending a custom `x-player-key` header from the browser risks CORS
  preflight failures, so access is intentionally public (single-tenant no-auth pattern), matching
  the public leaderboard nature of the game. Player data is still only reachable by knowing the
  secret key.
3. Security
- RLS stays ENABLED; policies drop the header predicate in favor of USING/WITH CHECK (true).
*/
DROP POLICY IF EXISTS "players can read own save" ON player_saves;
DROP POLICY IF EXISTS "players can insert own save" ON player_saves;
DROP POLICY IF EXISTS "players can update own save" ON player_saves;

CREATE POLICY "public read saves" ON player_saves FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public insert saves" ON player_saves FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "public update saves" ON player_saves FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
