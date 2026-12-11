# Project memory

## Product intent & audience

- BloomGrow.io: browser-based 3D voxel farming .io game (PC-only, mouse + keyboard), Grow-a-Garden-inspired mechanics.
- Core loop: buy seeds → plant/harvest → sell crops → upgrade watering tools → hatch pets that boost mutation odds.
- Vite + React SPA; Three.js world engine with React HUD overlays; central reactive store shared between HUD and engine.
- Persistence via Supabase (no sign-in; saves keyed by unguessable UUID). Social state — presence, friends, friend requests, clubs, club chest, servers, events, moderation — DB-backed across browsers. Chat uses polled `chat_messages` table; leaderboard beyond the user is simulated.
- Flow starts in a Main Lobby hub (rotating 3D garden camera + spinning character preview) before spawning into the 3D world.
- Hidden owner admin panel: Ctrl+Shift+L, password `Migi2619` (updated from `Migi0312`), locks 10 min after 3 wrong guesses; never expose a visible button. Moderators panel at Ctrl+Shift+M.

## Brand personality & voice

- Playful, chunky, energetic .io tone: chunky buttons, emoji/gem iconography (💎🟢🟡), event-driven excitement (Secret Creator Egg pedestal, Mythic tier, invite links).
- Growden.io restyle: clean, bright, snappy, zero-clutter — "cute and sunny" over dense/glowy UI.

## Visual design & UX direction

- **World (Growden.io style)**: bright circular voxel island in glowing blue water, sandy shore, soft sunlight, low-poly clouds, central stone plaza; fenced dirt plots with lanterns; glowing floating "YOUR FARM" / "[Username]'s Farm" sign.
- **Characters**: cute colorful blocky avatars with smooth walk swings; floating white usernames; held item rendered in hand.
- **HUD (Growden.io layout)**: top-center event banner + SEEDS/GARDEN/SELL teleport buttons; top-left Menu/Chat/Mute icons + room code + quest line; bottom-left Friend Boost pill + Coins; top-right Gems (+) + transparent 6-player leaderboard; bottom-center 5-slot hotbar + Backpack (B).
- **Feel**: right-click drag orbits third-person camera; click/E plants/waters/harvests; splash particles on watering, floating "+20$" popups; 3-stage crop growth with Golden/Giant/Rainbow/Shocked mutations; spinning auto-sprinklers spraying water particles.
- Lobby hub: logo, 🟢 X Players Online, spinning character preview, profanity-filtered username input, chunky play buttons + Server Browser; Friends/Clubs/Item Shop/Settings as modals.
- UI: lucide-react icons, Tailwind, modal panels, countdown timers on banners/restocks/cooldowns; shutdown countdown and maintenance screens.

## Decisions, constraints & rationale

- Controls: WASD walk, Space jump, E/left-click interact (Shift+E water), right-click drag orbit camera, hotbar 1–5, B backpack, M missions — click-to-rebind in Settings.
- **Seed roster: 15 seeds across 6 rarity tiers**: Common Carrot/Radish/Potato, Uncommon Strawberry/Blueberry/Tomato, Rare Corn/Pumpkin/Watermelon, Epic Golden Pineapple/Dragonfruit (Coins/Gems), Legendary Starfruit/Crystal Berry (Gems), Mythic Void Blossom/Cosmic Lotus (Gems). 5-minute rotating restock in Seed Shop.
- **Shovel tool**: buy in Water & Gear Shop or grant via admin; equips in hotbar; on planted crop offers Move Crop (preserves growth + mutation) or Dig Up.
- **Farm upgrades**: Plot Expansion Board unlocks extra plots (plot-count model, up to 6 extra) with Coins/Gems; expansion saved to profile.
- Mutations Golden ×5, Giant ×4, Shocked ×8, Rainbow ×20; watering can upgrades + Super Watering Can; Egg Incubators; Bee/Fox/Dragonfly pets; daily missions; 15s "Watch Ad for +15 Gems"; profanity-masked polled chat; weather/admin events (Thunderstorm, Meteor Shower, Acid Rain, Rainbow Rain).
- **Admin panel**: Item & Currency Spawner; Farm & Weather Abuse (current vs all servers, Instant Grow All, Force Restock Mythic Seeds, Secret Creator Egg spawn + cooldown reset); Global Announcement, Server Hopper, Kick/Ban/Unban, 60-Second Update Shutdown, Maintenance Mode.
- Lobby/play paths: Quick Play, Create Friend Server (5-letter code, Public/Private, Copy Invite Link), Join with Code, Server Browser; invite links pre-fill code.
- Social: Friends (🟢/🟡 status, Friend ID, join friend's server); Clubs ([TAG] nametag, club chat, Weekly Club Chest → bonus Gems).
- Cosmetics: Item Shop — hats, glowing cube trails, watering can skins; hats render in lobby + in-game.
- Settings (lobby + pause, live-applied): music/SFX sliders, FOV 60–110°, Graphics Low/Medium/High, Hide Other Pets.
- Simplifications: no sockets — presence pings drive counts, room capacity enforced in browser UI; chat polled; leaderboard simulated; only lucide-react for UI/icons.
- **Latest turn: requested farm redesign was NOT started** (ran out of tokens; app verified building unchanged). Pending: free-planting fenced dirt yard (no rigid grid) with green placement preview ring; rarity-based growth — Common/Uncommon as leafy voxel plants, Rare+ as regrowing fruit trees/crystal bushes; mutations Giant 2.5–3x scale, shiny metallic Golden, Rainbow color-cycling with sparkles, Shocked blue lightning; gate-side interactive "Expand & Upgrade Farm" sign (yard widening + auto-sprinklers); shovel Move/Dig anywhere in the yard.

## Open questions & assumptions

- Real multiplayer (live avatars, chat, leaderboard) unimplemented — needs sockets; "rooms" are logical groupings, one 3D world per browser. Kick/ban/shutdown via polled state, no authoritative enforcement.
- Server capacity/counts rely on presence pings, not server-side enforcement.
- Ad reward is a 15s test timer; no real ad network.
- Tuning likely needed after farm redesign + playtesting: Secret Egg spawn timing, restock cadence, Mythic seed natural-restock rate, club chest fill rates, cosmetic/expansion pricing, Growden-style HUD spacing.
- Prior pre-restyle saves may lose old crops when the free-planting yard replaces the plot grid.