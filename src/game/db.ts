import type { MutationType } from './config';
import { createClient } from '@supabase/supabase-js';

// Use the build-time variables when available, with the project's public
// Supabase client settings as a fallback for hosts that omit Vite variables.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://gddnizmzwqwfhjjnblwe.supabase.co';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_rZ_ET4hRkMeK1PbFDb4buA_y3_TS8de';

export const supabase = createClient(url, anonKey);

export function getPlayerKey(): string {
  const KEY = 'bloomgrow_player_key';
  let k = localStorage.getItem(KEY);
  if (!k) {
    k = crypto.randomUUID();
    localStorage.setItem(KEY, k);
  }
  return k;
}

export function getOrCreateFriendCode(): string {
  const KEY = 'bloomgrow_friend_code';
  let code = localStorage.getItem(KEY);
  if (!code) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    localStorage.setItem(KEY, code);
  }
  return code;
}

export async function signInWithGoogle(): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function getSignedInUser() {
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
}

export function watchAuthChanges(callback: (user: Awaited<ReturnType<typeof getSignedInUser>>) => void) {
  return supabase.auth.onAuthStateChange((_event, session) => callback(session?.user ?? null)).data.subscription;
}

export function getPlayerName(): string {
  return localStorage.getItem('bloomgrow_name') || '';
}

export function setPlayerName(name: string) {
  localStorage.setItem('bloomgrow_name', name);
}

export interface SaveData {
  name: string;
  coins: number;
  gems: number;
  inventory: Record<string, number>;
  hotbar: (string | null)[];
  pets: string[];
  sprinklers: number;
  watering_can_level: number;
  has_shovel: boolean;
  plots_unlocked: number;
  mission_progress: string[];
  hat: string | null;
  trail: string | null;
  can_skin: string | null;
  owned_cosmetics: string[];
  club_tag: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  settings: any;
  plots: ({ seedId: string; plantedAt: number; growSec: number; watered: boolean; mutation: MutationType | null; ready: boolean } | null)[];
}

export async function loadSave(): Promise<SaveData | null> {
  const { data, error } = await supabase
    .from('player_saves')
    .select('*')
    .eq('player_key', getPlayerKey())
    .maybeSingle();
  if (error) return null;
  if (!data) return null;
  return {
    name: data.name,
    coins: data.coins,
    gems: data.gems,
    inventory: data.inventory ?? {},
    hotbar: data.hotbar ?? [],
    pets: data.pets ?? [],
    sprinklers: data.sprinklers ?? 0,
    watering_can_level: data.watering_can_level ?? 1,
    has_shovel: data.has_shovel ?? false,
    plots_unlocked: data.plots_unlocked ?? 6,
    mission_progress: data.mission_progress ?? [],
    hat: data.hat ?? null,
    trail: data.trail ?? null,
    can_skin: data.can_skin ?? null,
    owned_cosmetics: data.owned_cosmetics ?? [],
    club_tag: data.club_tag ?? null,
    settings: data.settings ?? {},
    plots: Array.isArray(data.plots) ? data.plots : [],
  };
}

export async function saveGame(data: SaveData): Promise<boolean> {
  const { error } = await supabase
    .from('player_saves')
    .upsert({
      player_key: getPlayerKey(),
      name: data.name,
      friend_code: getOrCreateFriendCode(),
      coins: data.coins,
      gems: data.gems,
      inventory: data.inventory,
      hotbar: data.hotbar,
      pets: data.pets,
      sprinklers: data.sprinklers,
      watering_can_level: data.watering_can_level,
      has_shovel: data.has_shovel,
      plots_unlocked: data.plots_unlocked,
      mission_progress: data.mission_progress,
      hat: data.hat,
      trail: data.trail,
      can_skin: data.can_skin,
      owned_cosmetics: data.owned_cosmetics,
      club_tag: data.club_tag,
      settings: data.settings ?? {},
      plots: data.plots ?? [],
      updated_at: new Date().toISOString(),
    }, { onConflict: 'player_key' });
  return !error;
}

export async function getTopPlayers(): Promise<{ name: string; coins: number; gems: number }[]> {
  const [coinResult, gemResult] = await Promise.all([
    supabase.from('player_saves').select('name, coins, gems').order('coins', { ascending: false }).limit(6),
    supabase.from('player_saves').select('name, coins, gems').order('gems', { ascending: false }).limit(6),
  ]);
  if (coinResult.error) throw new Error(`Coins leaderboard: ${coinResult.error.message}`);
  if (gemResult.error) throw new Error(`Gems leaderboard: ${gemResult.error.message}`);
  const byName = new Map<string, { name: string; coins: number; gems: number }>();
  for (const row of [...(coinResult.data ?? []), ...(gemResult.data ?? [])]) {
    const name = String(row.name || '');
    if (!name) continue;
    byName.set(name, { name, coins: Number(row.coins) || 0, gems: Number(row.gems) || 0 });
  }
  return [...byName.values()];
}
