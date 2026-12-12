import { supabase, getPlayerKey } from './db';
import { filterProfanity } from './config';

export interface FriendRow { friend_key: string; friend_name: string }
export interface FriendRequestRow { id: string; from_key: string; from_name: string }
export interface ClubRow { tag: string; name: string; chest_gems: number }
export interface ClubMemberRow { player_key: string; player_name: string }
export interface ClubChatRow { name: string; text: string; created_at: string }
export interface ServerRow { code: string; name: string; is_public: boolean; player_count: number }

function shortCode(len = 5): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function makeRoomCode(): string {
  return shortCode(5);
}

export function getFriendCode(): string {
  const KEY = 'bloomgrow_friend_code';
  let c = localStorage.getItem(KEY);
  if (!c) {
    c = shortCode(6);
    localStorage.setItem(KEY, c);
  }
  return c;
}

export async function setPresence(name: string, status: 'lobby' | 'garden', roomCode: string | null) {
  const { error } = await supabase.from('presence').upsert({
    player_key: getPlayerKey(),
    name,
    status,
    room_code: roomCode,
    last_seen: new Date().toISOString(),
  }, { onConflict: 'player_key' });
  return !error;
}

export async function countOnline(): Promise<number> {
  const since = new Date(Date.now() - 60000).toISOString();
  const { count, error } = await supabase
    .from('presence')
    .select('*', { count: 'exact', head: true })
    .gte('last_seen', since);
  if (error) return 0;
  return count ?? 0;
}

export async function getFriends(): Promise<FriendRow[]> {
  const { data } = await supabase
    .from('friends')
    .select('friend_key, friend_name')
    .eq('player_key', getPlayerKey());
  return data ?? [];
}

export async function getFriendStatuses(): Promise<Record<string, { status: string; room_code: string | null }>> {
  const since = new Date(Date.now() - 60000).toISOString();
  const { data } = await supabase
    .from('presence')
    .select('player_key, status, room_code')
    .gte('last_seen', since);
  const out: Record<string, { status: string; room_code: string | null }> = {};
  for (const r of data ?? []) out[r.player_key] = { status: r.status, room_code: r.room_code };
  return out;
}

export async function sendFriendRequest(toCode: string): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase
    .from('player_saves')
    .select('player_key, name')
    .eq('friend_code', toCode.trim().toUpperCase())
    .maybeSingle();
  if (error || !data) return { ok: false, error: 'No player found with that Friend ID' };
  if (data.player_key === getPlayerKey()) return { ok: false, error: "That's your own Friend ID" };
  const { error: insertError } = await supabase.from('friend_requests').insert({
    from_key: getPlayerKey(),
    from_name: filterProfanity(localStorage.getItem('bloomgrow_name') || 'Farmer'),
    to_key: data.player_key,
  });
  if (insertError) return { ok: false, error: 'Request already sent' };
  return { ok: true };
}

export async function getFriendRequests(): Promise<FriendRequestRow[]> {
  const { data } = await supabase
    .from('friend_requests')
    .select('id, from_key, from_name')
    .eq('to_key', getPlayerKey());
  return data ?? [];
}

export async function acceptFriendRequest(req: FriendRequestRow): Promise<boolean> {
  const myKey = getPlayerKey();
  const myName = localStorage.getItem('bloomgrow_name') || 'Farmer';
  const { error: e1 } = await supabase.from('friends').upsert({
    player_key: myKey, friend_key: req.from_key, friend_name: req.from_name,
  });
  const { error: e2 } = await supabase.from('friends').upsert({
    player_key: req.from_key, friend_key: myKey, friend_name: myName,
  });
  await supabase.from('friend_requests').delete().eq('id', req.id);
  return !e1 && !e2;
}

export async function declineFriendRequest(req: FriendRequestRow): Promise<boolean> {
  const { error } = await supabase.from('friend_requests').delete().eq('id', req.id);
  return !error;
}

export async function removeFriend(friendKey: string): Promise<boolean> {
  const myKey = getPlayerKey();
  const { error: e1 } = await supabase.from('friends').delete().eq('player_key', myKey).eq('friend_key', friendKey);
  const { error: e2 } = await supabase.from('friends').delete().eq('player_key', friendKey).eq('friend_key', myKey);
  return !e1 && !e2;
}

export async function createClub(name: string, tag: string): Promise<{ ok: boolean; error?: string }> {
  const t = tag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (t.length < 3) return { ok: false, error: 'Tag must be 3-4 letters' };
  const myKey = getPlayerKey();
  const myName = localStorage.getItem('bloomgrow_name') || 'Farmer';
  const { error } = await supabase.from('clubs').upsert({
    tag: t, name: filterProfanity(name.trim().slice(0, 20)), owner_key: myKey, chest_gems: 0,
  }, { onConflict: 'tag' });
  if (error) return { ok: false, error: 'That tag is taken' };
  await supabase.from('club_members').upsert({ tag: t, player_key: myKey, player_name: myName });
  await supabase.from('player_saves').update({ club_tag: t }).eq('player_key', myKey);
  return { ok: true };
}

export async function joinClub(tag: string): Promise<{ ok: boolean; error?: string }> {
  const t = tag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const { data: club } = await supabase.from('clubs').select('tag').eq('tag', t).maybeSingle();
  if (!club) return { ok: false, error: 'No club with that tag' };
  const myKey = getPlayerKey();
  const myName = localStorage.getItem('bloomgrow_name') || 'Farmer';
  const { error } = await supabase.from('club_members').upsert({ tag: t, player_key: myKey, player_name: myName });
  if (error) return { ok: false, error: 'Could not join club' };
  await supabase.from('player_saves').update({ club_tag: t }).eq('player_key', myKey);
  return { ok: true };
}

export async function leaveClub(): Promise<boolean> {
  const t = localStorage.getItem('bloomgrow_club_tag');
  if (!t) return false;
  const { error } = await supabase.from('club_members').delete()
    .eq('tag', t).eq('player_key', getPlayerKey());
  await supabase.from('player_saves').update({ club_tag: null }).eq('player_key', getPlayerKey());
  return !error;
}

export async function getMyClub(): Promise<ClubRow | null> {
  const { data: save } = await supabase
    .from('player_saves').select('club_tag').eq('player_key', getPlayerKey()).maybeSingle();
  const t = save?.club_tag || localStorage.getItem('bloomgrow_club_tag');
  if (!t) return null;
  localStorage.setItem('bloomgrow_club_tag', t);
  const { data: club } = await supabase.from('clubs').select('tag, name, chest_gems').eq('tag', t).maybeSingle();
  return club ?? null;
}

export async function getClubMembers(tag: string): Promise<ClubMemberRow[]> {
  const { data } = await supabase.from('club_members').select('player_key, player_name').eq('tag', tag);
  return data ?? [];
}

export async function getClubChat(tag: string): Promise<ClubChatRow[]> {
  const { data } = await supabase
    .from('club_chat').select('name, text, created_at').eq('tag', tag)
    .order('created_at', { ascending: false }).limit(30);
  return (data ?? []).reverse();
}

export async function sendClubChat(tag: string, name: string, text: string): Promise<boolean> {
  const { error } = await supabase.from('club_chat').insert({
    tag, name: filterProfanity(name), text: filterProfanity(text),
  });
  return !error;
}

export async function claimClubChest(tag: string): Promise<number> {
  const { data } = await supabase.from('clubs').select('chest_gems').eq('tag', tag).maybeSingle();
  const gems = data?.chest_gems ?? 0;
  if (gems > 0) await supabase.from('clubs').update({ chest_gems: 0 }).eq('tag', tag);
  return gems;
}

export async function contributeClubChest(tag: string, gems: number): Promise<boolean> {
  const { data } = await supabase.from('clubs').select('chest_gems').eq('tag', tag).maybeSingle();
  if (!data) return false;
  const { error } = await supabase.from('clubs').update({ chest_gems: data.chest_gems + gems }).eq('tag', tag);
  return !error;
}

export async function listServers(): Promise<ServerRow[]> {
  const since = new Date(Date.now() - 120000).toISOString();
  const presenceSince = new Date(Date.now() - 60000).toISOString();
  const [{ data: servers }, { data: players }] = await Promise.all([
    supabase.from('servers').select('code, name, is_public, player_count').eq('is_public', true).gte('updated_at', since).limit(20),
    supabase.from('presence').select('room_code').eq('status', 'garden').gte('last_seen', presenceSince),
  ]);
  const counts = new Map<string, number>();
  for (const player of players ?? []) {
    if (player.room_code) counts.set(player.room_code, (counts.get(player.room_code) ?? 0) + 1);
  }
  return (servers ?? []).map((server) => ({ ...server, player_count: counts.get(server.code) ?? 0 }))
    .sort((a, b) => b.player_count - a.player_count);
}

export async function upsertServer(code: string, name: string, isPublic: boolean, _playerCount: number, hostKey: string): Promise<boolean> {
  const since = new Date(Date.now() - 60000).toISOString();
  const { count } = await supabase.from('presence').select('*', { count: 'exact', head: true })
    .eq('status', 'garden').eq('room_code', code).gte('last_seen', since);
  const { error } = await supabase.from('servers').upsert({
    code, name, is_public: isPublic, player_count: count ?? 0, host_key: hostKey,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'code' });
  return !error;
}

export async function getServer(code: string): Promise<ServerRow | null> {
  const { data } = await supabase
    .from('servers').select('code, name, is_public, player_count').eq('code', code.trim().toUpperCase()).maybeSingle();
  return data ?? null;
}

export async function removeServer(code: string): Promise<boolean> {
  const { error } = await supabase.from('servers').delete().eq('code', code);
  return !error;
}

// --- Global server events (admin) ---

const ADMIN_SECRET_KEY = 'bloomgrow_admin_secret';

async function callAdminFunction(secret: string, body: Record<string, unknown>): Promise<boolean> {
  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  try {
    const response = await fetch(`${url}/functions/v1/bloomgrow-admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'x-bloomgrow-admin-key': secret,
      },
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function verifyAdminSecret(secret: string): Promise<boolean> {
  const ok = await callAdminFunction(secret, { type: 'verify' });
  if (ok) sessionStorage.setItem(ADMIN_SECRET_KEY, secret);
  return ok;
}

export async function pushServerEvent(type: string, payload: Record<string, unknown>, roomCode: string | null): Promise<boolean> {
  const secret = sessionStorage.getItem(ADMIN_SECRET_KEY);
  if (!secret) return false;
  return callAdminFunction(secret, { type, payload, room_code: roomCode });
}

export async function pollServerEvents(sinceISO: string): Promise<{ type: string; payload: Record<string, unknown>; room_code: string | null }[]> {
  const { data } = await supabase
    .from('server_events')
    .select('type, payload, room_code, created_at')
    .gt('created_at', sinceISO)
    .order('created_at', { ascending: true })
    .limit(10);
  return data ?? [];
}

export async function setMaintenance(on: boolean, message: string): Promise<boolean> {
  const { error } = await supabase
    .from('server_state')
    .upsert({ id: 1, maintenance: on, message }, { onConflict: 'id' });
  return !error;
}

export async function getMaintenance(): Promise<{ maintenance: boolean; message: string | null }> {
  const { data } = await supabase.from('server_state').select('maintenance, message').eq('id', 1).maybeSingle();
  return { maintenance: data?.maintenance ?? false, message: data?.message ?? null };
}

export async function setShutdown(at: string | null): Promise<boolean> {
  const { error } = await supabase
    .from('server_state')
    .upsert({ id: 1, shutdown_at: at }, { onConflict: 'id' });
  return !error;
}

export async function getShutdown(): Promise<string | null> {
  const { data } = await supabase.from('server_state').select('shutdown_at').eq('id', 1).maybeSingle();
  return data?.shutdown_at ?? null;
}

export async function addModerator(name: string): Promise<boolean> {
  const { error } = await supabase.from('moderators').upsert({
    player_key: `mod:${name.toLowerCase()}`, player_name: name,
  }, { onConflict: 'player_key' });
  return !error;
}

export async function removeModerator(name: string): Promise<boolean> {
  const { error } = await supabase.from('moderators').delete().eq('player_key', `mod:${name.toLowerCase()}`);
  return !error;
}

export async function listModerators(): Promise<string[]> {
  const { data } = await supabase.from('moderators').select('player_name');
  return (data ?? []).map((m) => m.player_name);
}


export interface GardenPlotOwner { plot_index: number; player_key: string; player_name: string; expires_in_sec?: number }

export async function claimGardenPlot(roomCode: string, playerName: string): Promise<number> {
  const { data, error } = await supabase.rpc('claim_garden_plot', {
    p_room_code: roomCode,
    p_player_key: getPlayerKey(),
    p_player_name: playerName,
  });
  if (error) {
    console.error('[BloomGrow] Plot claim RPC failed:', error);
    throw new Error(error.message || 'Supabase rejected the plot claim.');
  }
  const plotIndex = typeof data === 'number' ? data
    : typeof data === 'string' && data.trim() !== '' ? Number(data) : NaN;
  if (!Number.isInteger(plotIndex)) {
    console.error('[BloomGrow] Unexpected plot claim response:', data);
    throw new Error('Unexpected response from the plot-claim function. Check the browser console.');
  }
  return plotIndex;
}

export async function touchGardenPlot(roomCode: string): Promise<void> {
  await supabase.rpc('touch_garden_plot', {
    p_room_code: roomCode,
    p_player_key: getPlayerKey(),
  });
}

export async function releaseGardenPlot(roomCode: string): Promise<void> {
  await supabase.rpc('release_garden_plot', {
    p_room_code: roomCode,
    p_player_key: getPlayerKey(),
  });
}

export async function getGardenPlotOwners(roomCode: string): Promise<GardenPlotOwner[]> {
  const { data, error } = await supabase.rpc('get_garden_plot_owners', {
    p_room_code: roomCode,
  });
  if (error || !Array.isArray(data)) return [];
  return data as GardenPlotOwner[];
}
