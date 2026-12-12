import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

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
  };
}

export async function saveGame(data: SaveData): Promise<boolean> {
  const { error } = await supabase
    .from('player_saves')
    .upsert({
      player_key: getPlayerKey(),
      name: data.name,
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
      updated_at: new Date().toISOString(),
    }, { onConflict: 'player_key' });
  return !error;
}

export async function getTopPlayers(): Promise<{ name: string; coins: number }[]> {
  const { data, error } = await supabase
    .from('player_saves')
    .select('name, coins')
    .order('coins', { ascending: false })
    .limit(6);
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({ name: String(row.name || ''), coins: Number(row.coins) || 0 }));
}
