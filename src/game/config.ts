export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';
export type MutationType = 'Golden' | 'Giant' | 'Rainbow' | 'Shocked';
export type PetType = 'Bee' | 'Fox' | 'Dragonfly' | 'Turtle' | 'Owl' | 'Unicorn';
export type EggType = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';
export const EGG_TYPES: { type: EggType; price: number; emoji: string; color: string; chances: string; pets: PetType[]; weights: number[] }[] = [
  { type: 'Common', price: 100, emoji: '🥚', color: '#9ca3af', chances: 'Bee 100%', pets: ['Bee'], weights: [100] },
  { type: 'Uncommon', price: 250, emoji: '🟢', color: '#4ade80', chances: 'Bee 60% · Fox 40%', pets: ['Bee', 'Fox'], weights: [60, 40] },
  { type: 'Rare', price: 500, emoji: '🔵', color: '#60a5fa', chances: 'Fox 55% · Dragonfly 45%', pets: ['Fox', 'Dragonfly'], weights: [55, 45] },
  { type: 'Epic', price: 1000, emoji: '🟣', color: '#c084fc', chances: 'Dragonfly 55% · Turtle 45%', pets: ['Dragonfly', 'Turtle'], weights: [55, 45] },
  { type: 'Legendary', price: 2500, emoji: '🟡', color: '#fbbf24', chances: 'Turtle 60% · Owl 40%', pets: ['Turtle', 'Owl'], weights: [60, 40] },
  { type: 'Mythic', price: 6000, emoji: '💖', color: '#f472b6', chances: 'Owl 50% · Unicorn 50%', pets: ['Owl', 'Unicorn'], weights: [50, 50] },
];

export interface SeedDef {
  id: string;
  name: string;
  rarity: Rarity;
  price: number;
  currency: 'coins' | 'gems';
  growSec: number;
  sellValue: number;
  color: number;
  leafColor: number;
  emoji: string;
}

export const RARITY_ORDER: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'];

export const RARITY_COLORS: Record<Rarity, string> = {
  Common: '#9ca3af',
  Uncommon: '#4ade80',
  Rare: '#60a5fa',
  Epic: '#c084fc',
  Legendary: '#fbbf24',
  Mythic: '#f472b6',
};

export const SEEDS: SeedDef[] = [
  { id: 'carrot', name: 'Carrot', rarity: 'Common', price: 10, currency: 'coins', growSec: 20, sellValue: 22, color: 0xf97316, leafColor: 0x4ade80, emoji: '🥕' },
  { id: 'radish', name: 'Radish', rarity: 'Common', price: 18, currency: 'coins', growSec: 25, sellValue: 38, color: 0xfb7185, leafColor: 0x22c55e, emoji: '🌰' },
  { id: 'potato', name: 'Potato', rarity: 'Common', price: 28, currency: 'coins', growSec: 32, sellValue: 60, color: 0xd2b48c, leafColor: 0x4d7c0f, emoji: '🥔' },
  { id: 'strawberry', name: 'Strawberry', rarity: 'Uncommon', price: 45, currency: 'coins', growSec: 30, sellValue: 80, color: 0xef4444, leafColor: 0x22c55e, emoji: '🍓' },
  { id: 'blueberry', name: 'Blueberry', rarity: 'Uncommon', price: 80, currency: 'coins', growSec: 45, sellValue: 150, color: 0x3b82f6, leafColor: 0x16a34a, emoji: '🫐' },
  { id: 'tomato', name: 'Tomato', rarity: 'Uncommon', price: 120, currency: 'coins', growSec: 50, sellValue: 230, color: 0xdc2626, leafColor: 0x15803d, emoji: '🍅' },
  { id: 'corn', name: 'Corn', rarity: 'Rare', price: 220, currency: 'coins', growSec: 70, sellValue: 430, color: 0xfacc15, leafColor: 0x65a30d, emoji: '🌽' },
  { id: 'pumpkin', name: 'Pumpkin', rarity: 'Rare', price: 480, currency: 'coins', growSec: 100, sellValue: 980, color: 0xf97316, leafColor: 0x4d7c0f, emoji: '🎃' },
  { id: 'watermelon', name: 'Watermelon', rarity: 'Rare', price: 700, currency: 'coins', growSec: 120, sellValue: 1450, color: 0x33a852, leafColor: 0x14532d, emoji: '🍉' },
  { id: 'goldenpineapple', name: 'Golden Pineapple', rarity: 'Epic', price: 900, currency: 'coins', growSec: 150, sellValue: 1900, color: 0xfbbf24, leafColor: 0x65a30d, emoji: '🍍' },
  { id: 'dragonfruit', name: 'Dragonfruit', rarity: 'Epic', price: 60, currency: 'coins', growSec: 160, sellValue: 2400, color: 0xec4899, leafColor: 0x059669, emoji: '🐉' },
  { id: 'starfruit', name: 'Starfruit', rarity: 'Legendary', price: 120, currency: 'coins', growSec: 200, sellValue: 4200, color: 0xfacc15, leafColor: 0x34d399, emoji: '⭐' },
  { id: 'crystalberry', name: 'Crystal Berry', rarity: 'Legendary', price: 180, currency: 'coins', growSec: 240, sellValue: 6800, color: 0x7dd3fc, leafColor: 0x0ea5e9, emoji: '🫧' },
  { id: 'voidblossom', name: 'Void Blossom', rarity: 'Mythic', price: 300, currency: 'coins', growSec: 280, sellValue: 10500, color: 0x4c1d95, leafColor: 0x7c3aed, emoji: '🌑' },
  { id: 'cosmiclotus', name: 'Cosmic Lotus', rarity: 'Mythic', price: 500, currency: 'coins', growSec: 320, sellValue: 16000, color: 0xf0abfc, leafColor: 0xc084fc, emoji: '🪷' },
  { id: 'chichifruit', name: 'Limited Chi Chi Fruit', rarity: 'Mythic', price: 0, currency: 'coins', growSec: 360, sellValue: 25000, color: 0xf472b6, leafColor: 0x7c3aed, emoji: '🍈' },
];

export const SEED_BY_ID: Record<string, SeedDef> = Object.fromEntries(SEEDS.map((s) => [s.id, s]));

export const MUTATION_MULT: Record<MutationType, number> = {
  Golden: 5,
  Giant: 4,
  Rainbow: 20,
  Shocked: 8,
};

export const MUTATION_COLORS: Record<MutationType, number> = {
  Golden: 0xffd700,
  Giant: 0x86efac,
  Rainbow: 0xffffff,
  Shocked: 0x67e8f9,
};

export interface PetDef {
  type: PetType;
  name: string;
  bodyColor: number;
  accentColor: number;
  boostLabel: string;
}

export const PETS: Record<PetType, PetDef> = {
  Bee: { type: 'Bee', name: 'Buzzy Bee', bodyColor: 0xfacc15, accentColor: 0x1f2937, boostLabel: '+10% Golden odds' },
  Fox: { type: 'Fox', name: 'Sly Fox', bodyColor: 0xfb923c, accentColor: 0xffffff, boostLabel: '+15% Giant odds' },
  Dragonfly: { type: 'Dragonfly', name: 'Zap Dragonfly', bodyColor: 0x22d3ee, accentColor: 0x0ea5e9, boostLabel: '+10% Shocked/Rainbow odds' },
  Turtle: { type: 'Turtle', name: 'Shelly Turtle', bodyColor: 0x22c55e, accentColor: 0x854d0e, boostLabel: '+10% crop growth speed' },
  Owl: { type: 'Owl', name: 'Moon Owl', bodyColor: 0xa78bfa, accentColor: 0xfef3c7, boostLabel: '+10% rare seed luck' },
  Unicorn: { type: 'Unicorn', name: 'Starlight Unicorn', bodyColor: 0xf0abfc, accentColor: 0xffffff, boostLabel: '+15% mutation odds' },
};

export interface MissionDef {
  id: string;
  desc: string;
  target: number;
  rewardCoins: number;
  rewardGems: number;
  event: 'buy' | 'harvest' | 'sell' | 'water' | 'hatch';
}

export const MISSIONS: MissionDef[] = [
  { id: 'buy-carrots', desc: 'Buy 2 Carrot Seeds', target: 2, rewardCoins: 150, rewardGems: 5, event: 'buy' },
  { id: 'harvest-3', desc: 'Harvest 3 Crops', target: 3, rewardCoins: 200, rewardGems: 5, event: 'harvest' },
  { id: 'water-4', desc: 'Water 4 Plots', target: 4, rewardCoins: 180, rewardGems: 5, event: 'water' },
  { id: 'sell-5', desc: 'Sell 5 Crops', target: 5, rewardCoins: 300, rewardGems: 10, event: 'sell' },
  { id: 'hatch-1', desc: 'Hatch 1 Pet', target: 1, rewardCoins: 400, rewardGems: 15, event: 'hatch' },
];

export const RESTOCK_INTERVAL_SEC = 300;
export const EGG_COOLDOWN_SEC = 120;
export const EVENT_DURATION_SEC = 60;
export const AD_REWARD_GEMS = 15;
export const AD_TIMER_SEC = 15;
export const SHOVEL_PRICE = 350;
export const PLOT_UNLOCK_COSTS: { coins: number; gems: number }[] = [];
export const MAX_PLOTS = 4;
export const ROOM_CODE = 'RC4GT0';
export const ADMIN_PASSWORD = 'Migi2619';
export const ADMIN_LOCK_MINUTES = 10;
export const ADMIN_MAX_ATTEMPTS = 3;

export const BOT_NAMES = ['VoxelKid', 'FarmKing_77', 'PetalPanda', 'Sprout_99', 'MrGrowALot'];

const PROFANITY = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'cunt', 'damn hell', 'crap', 'whore', 'slut',
  'nigger', 'nigga', 'faggot', 'retard', 'damn', 'hell no', 'piss', 'bollocks', 'wanker', 'prick',
];

export function filterProfanity(text: string): string {
  let out = text;
  for (const word of PROFANITY) {
    const rx = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(rx, '***');
  }
  return out;
}
