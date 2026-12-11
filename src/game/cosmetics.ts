export interface CosmeticDef {
  id: string;
  name: string;
  kind: 'hat' | 'trail' | 'can_skin';
  price: number;
  currency: 'coins' | 'gems';
  emoji: string;
  color?: number;
}

export const COSMETICS: CosmeticDef[] = [
  { id: 'hat_straw', name: 'Straw Hat', kind: 'hat', price: 500, currency: 'coins', emoji: '👒', color: 0xf5deb3 },
  { id: 'hat_crown', name: 'Royal Crown', kind: 'hat', price: 120, currency: 'gems', emoji: '👑', color: 0xffd700 },
  { id: 'hat_tophat', name: 'Top Hat', kind: 'hat', price: 1500, currency: 'coins', emoji: '🎩', color: 0x1f2937 },
  { id: 'trail_gold', name: 'Golden Trail', kind: 'trail', price: 80, currency: 'gems', emoji: '✨', color: 0xffd700 },
  { id: 'trail_rainbow', name: 'Rainbow Trail', kind: 'trail', price: 150, currency: 'gems', emoji: '🌈', color: 0xec4899 },
  { id: 'can_gold', name: 'Golden Can Skin', kind: 'can_skin', price: 60, currency: 'gems', emoji: '🪣', color: 0xffd700 },
  { id: 'can_neon', name: 'Neon Can Skin', kind: 'can_skin', price: 2000, currency: 'coins', emoji: '🔦', color: 0x22d3ee },
];

export interface GameSettings {
  musicVol: number;
  sfxVol: number;
  muted: boolean;
  fov: number;
  quality: 'low' | 'medium' | 'high';
  hideOtherPets: boolean;
  keybinds: Record<string, string>;
}

export const DEFAULT_SETTINGS: GameSettings = {
  musicVol: 0.6,
  sfxVol: 0.8,
  muted: false,
  fov: 75,
  quality: 'high',
  hideOtherPets: false,
  keybinds: {
    forward: 'KeyW',
    back: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    interact: 'KeyE',
    backpack: 'KeyB',
    missions: 'KeyM',
  },
};

const SETTINGS_KEY = 'bloomgrow_settings';

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* fallthrough */ }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: GameSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export const KEY_LABELS: Record<string, string> = {
  forward: 'Move Forward',
  back: 'Move Back',
  left: 'Move Left',
  right: 'Move Right',
  jump: 'Jump',
  interact: 'Interact / Harvest',
  backpack: 'Backpack',
  missions: 'Missions',
};
