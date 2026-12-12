import { SEED_BY_ID, SEEDS, PETS, MISSIONS, type MissionDef, type PetType, type Rarity, type SeedDef, type MutationType, ROOM_CODE, filterProfanity } from './config';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, type GameSettings } from './cosmetics';

export interface PlotCrop {
  seedId: string;
  plantedAt: number;
  growSec: number;
  watered: boolean;
  mutation: MutationType | null;
  ready: boolean;
}

export interface GameStateData {
  name: string;
  coins: number;
  gems: number;
  inventory: Record<string, number>;
  hotbar: (string | null)[];
  hotbarSelected: number;
  pets: PetType[];
  sprinklers: number;
  wateringCanLevel: number;
  hasShovel: boolean;
  plotsUnlocked: number;
  ownedPlotIndex: number;
  missionsDone: string[];
  activeMission: MissionDef;
  missionCount: number;
  seedStock: Record<string, number>;
  restockAt: number;
  eggReadyAt: number;
  friendBoost: number;
  weatherActive: boolean;
  weatherKind: 'meteor' | 'storm' | 'admin' | null;
  hat: string | null;
  trail: string | null;
  canSkin: string | null;
  ownedCosmetics: string[];
  settings: GameSettings;
  clubTag: string | null;
  room: string;
  inLobby: boolean;
}

type Listener = () => void;

const SAVE_INTERVAL = 8000;

class Store {
  state: GameStateData;
  plots: (PlotCrop | null)[] = Array.from({ length: 4 }, () => null);
  chatOpen = false;
  chatMessages: { name: string; text: string; admin?: boolean }[] = [];
  banner: { text: string; color: string; until: number } | null = null;
  announcement: string | null = null;
  chatListeners = new Set<Listener>();
  banned = false;
  kicked = false;
  leaderboard: { name: string; coins: number; gems: number; you?: boolean }[] = [];
  leaderboardError = '';

  constructor() {
    const name = this.loadName();
    const inv: Record<string, number> = { carrot: 2 };
    this.state = {
      name,
      coins: 20,
      gems: 0,
      inventory: inv,
      hotbar: [null, null, null, null, null],
      hotbarSelected: 0,
      pets: [],
      sprinklers: 0,
      wateringCanLevel: 1,
      hasShovel: false,
      plotsUnlocked: 4,
      ownedPlotIndex: -1,
      missionsDone: [],
      activeMission: MISSIONS[0],
      missionCount: 0,
      seedStock: Object.fromEntries(SEEDS.map((s) => [s.id, this.initialStock(s.rarity)])),
      restockAt: Date.now() + 120000,
      eggReadyAt: Date.now(),
      friendBoost: 0,
      weatherActive: false,
      weatherKind: null,
      hat: null,
      trail: null,
      canSkin: null,
      ownedCosmetics: [],
      settings: loadSettings(),
      clubTag: localStorage.getItem('bloomgrow_club_tag'),
      room: ROOM_CODE,
      inLobby: true,
    };
    this.leaderboard = [{ name, coins: 20, gems: 0, you: true }];
    try {
      const savedPlots = localStorage.getItem('bloomgrow_plots');
      if (savedPlots) {
        const parsed = JSON.parse(savedPlots);
        if (Array.isArray(parsed)) {
          this.plots = Array.from({ length: 4 }, (_, i) => {
            const crop = parsed[i];
            if (!crop || typeof crop.seedId !== 'string' || !SEED_BY_ID[crop.seedId]) return null;
            const growSec = Math.max(1, Number(crop.growSec) || SEED_BY_ID[crop.seedId].growSec);
            const plantedAt = Number(crop.plantedAt) || Date.now();
            return { ...crop, growSec, plantedAt, ready: Date.now() >= plantedAt + growSec * 1000 };
          });
        }
      }
    } catch { /* ignore invalid local farm save */ }
  }

  savePlots() {
    try {
      localStorage.setItem('bloomgrow_plots', JSON.stringify(this.plots));
    } catch { /* storage may be unavailable or full */ }
    this.scheduleSave();
  }

  setOwnedPlot(index: number) {
    if (!Number.isInteger(index) || index < 0 || index > 3) return;
    const savedCrop = this.plots[index] ?? this.plots.find((crop) => crop !== null) ?? null;
    this.plots = Array.from({ length: 4 }, (_, i) => i === index ? savedCrop : null);
    this.state.ownedPlotIndex = index;
    this.savePlots();
    this.notify();
  }

  clearOwnedPlot() {
    this.state.ownedPlotIndex = -1;
    this.notify();
  }

  private initialStock(r: Rarity): number {
    switch (r) {
      case 'Common': return 25;
      case 'Uncommon': return 15;
      case 'Rare': return 8;
      case 'Epic': return 4;
      case 'Legendary': return 2;
      case 'Mythic': return 1;
    }
  }

  private loadName(): string {
    const stored = localStorage.getItem('bloomgrow_name');
    if (stored) return stored;
    const n = `Farmer${Math.floor(Math.random() * 9000 + 1000)}`;
    localStorage.setItem('bloomgrow_name', n);
    return n;
  }

  private listeners = new Set<Listener>();
  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  private notify() {
    this.listeners.forEach((l) => l());
  }
  notifyPublic() {
    this.notify();
  }
  private saveTimer: number | null = null;
  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.persist();
    }, 1500);
  }
  async persist() {
    const s = this.state;
    const { saveGame } = await import('./db');
    await saveGame({
      name: s.name,
      coins: s.coins,
      gems: s.gems,
      inventory: s.inventory,
      hotbar: s.hotbar,
      pets: s.pets,
      sprinklers: s.sprinklers,
      watering_can_level: s.wateringCanLevel,
      has_shovel: s.hasShovel,
      plots_unlocked: s.plotsUnlocked,
      mission_progress: s.missionsDone,
      hat: s.hat,
      trail: s.trail,
      can_skin: s.canSkin,
      owned_cosmetics: s.ownedCosmetics,
      club_tag: s.clubTag,
      settings: s.settings,
      plots: this.plots,
    });
  }
  async hydrate() {
    const { loadSave } = await import('./db');
    const d = await loadSave();
    if (!d) {
      await this.persist();
      return;
    }
    const s = this.state;
    s.name = filterProfanity(d.name || s.name);
    s.coins = d.coins;
    s.gems = d.gems;
    s.inventory = d.inventory ?? {};
    s.hotbar = (d.hotbar?.length === 5 ? d.hotbar : [null, null, null, null, null]) as (string | null)[];
    s.pets = (d.pets ?? []) as PetType[];
    s.sprinklers = d.sprinklers ?? 0;
    s.wateringCanLevel = d.watering_can_level ?? 1;
    s.hasShovel = d.has_shovel ?? false;
    s.plotsUnlocked = Math.min(4, Math.max(4, d.plots_unlocked ?? 4));
    s.missionsDone = d.mission_progress ?? [];
    s.hat = d.hat ?? null;
    s.trail = d.trail ?? null;
    s.canSkin = d.can_skin ?? null;
    s.ownedCosmetics = d.owned_cosmetics ?? [];
    s.clubTag = d.club_tag ?? localStorage.getItem('bloomgrow_club_tag');
    if (Array.isArray(d.plots)) {
      this.plots = Array.from({ length: 4 }, (_, i) => {
        const crop = d.plots[i];
        if (!crop || typeof crop.seedId !== 'string' || !SEED_BY_ID[crop.seedId]) return null;
        const growSec = Math.max(1, Number(crop.growSec) || SEED_BY_ID[crop.seedId].growSec);
        const plantedAt = Number(crop.plantedAt) || Date.now();
        return { ...crop, growSec, plantedAt, ready: Date.now() >= plantedAt + growSec * 1000 };
      });
      this.savePlots();
    }
    const nextMission = MISSIONS.find((m) => !s.missionsDone.includes(m.id));
    if (nextMission) s.activeMission = nextMission;
    this.refreshLeaderboard();
    this.notify();
  }

  refreshLeaderboard() {
    const current = { name: this.state.name, coins: this.state.coins, gems: this.state.gems, you: true };
    this.leaderboard = [current];
    this.leaderboardError = '';
    this.notify();
    void import('./db').then(({ getTopPlayers }) => getTopPlayers()).then((players) => {
      const rows = players.filter((p) => p.name && p.name !== current.name).map((p) => ({ name: p.name, coins: p.coins, gems: p.gems }));
      const merged = [...rows, current].sort((a, b) => b.coins - a.coins);
      this.leaderboard = merged.map((p) => ({ ...p, you: p.name === current.name }));
      this.leaderboardError = '';
      this.notify();
    }).catch((error) => {
      this.leaderboardError = error instanceof Error ? error.message : 'Could not load leaderboard.';
      this.notify();
    });
  }

  addCoins(n: number) {
    this.state.coins = Math.max(0, this.state.coins + n);
    this.refreshLeaderboard();
    this.notify();
    this.scheduleSave();
  }
  addGems(n: number) {
    this.state.gems = Math.max(0, this.state.gems + n);
    this.refreshLeaderboard();
    this.notify();
    this.scheduleSave();
  }

  addMission(event: MissionDef['event'], amount = 1) {
    const m = this.state.activeMission;
    if (!m || m.event !== event || this.state.missionsDone.includes(m.id)) return;
    this.state.missionCount += amount;
    if (this.state.missionCount >= m.target) {
      this.state.missionsDone.push(m.id);
      this.state.coins += m.rewardCoins;
      this.state.gems += m.rewardGems;
      this.state.missionCount = 0;
      const next = MISSIONS.find((x) => !this.state.missionsDone.includes(x.id));
      if (next) this.state.activeMission = next;
      this.banner = { text: `MISSION COMPLETE! +${m.rewardCoins}$ +${m.rewardGems}💎`, color: '#22c55e', until: Date.now() + 4000 };
      this.refreshLeaderboard();
    }
    this.notify();
    this.scheduleSave();
  }

  addToInventory(seedId: string, n = 1) {
    this.state.inventory[seedId] = (this.state.inventory[seedId] || 0) + n;
    this.notify();
  }

  selectSlot(i: number) {
    this.state.hotbarSelected = i;
    this.notify();
  }

  assignSlot(slot: number, seedId: string | null) {
    this.state.hotbar[slot] = seedId;
    this.notify();
    this.scheduleSave();
  }

  useHotbarItem(): SeedDef | null {
    const s = this.state;
    const id = s.hotbar[s.hotbarSelected];
    if (!id) return null;
    const count = s.inventory[id] || 0;
    if (count <= 0) {
      s.hotbar[s.hotbarSelected] = null;
      this.notify();
      return null;
    }
    s.inventory[id] = count - 1;
    if (s.inventory[id] <= 0) delete s.inventory[id];
    this.notify();
    this.scheduleSave();
    return SEED_BY_ID[id] ?? null;
  }

  pushChat(name: string, text: string, admin = false) {
    this.chatMessages.push({ name, text, admin });
    if (this.chatMessages.length > 60) this.chatMessages.shift();
    this.chatListeners.forEach((l) => l());
  }
  onChat(fn: Listener) {
    this.chatListeners.add(fn);
    return () => {
      this.chatListeners.delete(fn);
    };
  }

  setBanner(text: string, color: string, durSec: number) {
    this.banner = { text, color, until: Date.now() + durSec * 1000 };
    this.notify();
  }

  sellAll() {
    const inv = this.state.inventory;
    let total = 0;
    for (const [id, n] of Object.entries(inv)) {
      const def = SEED_BY_ID[id];
      if (!def) continue;
      total += def.sellValue * n;
      delete inv[id];
    }
    this.state.hotbar = this.state.hotbar.map((x) => (x && !inv[x] ? null : x));
    if (total > 0) this.addCoins(total);
    this.addMission('sell', 1);
    return total;
  }

  roomCode() {
    return this.state.room;
  }

  updateSettings(patch: Partial<GameSettings>) {
    this.state.settings = { ...this.state.settings, ...patch };
    saveSettings(this.state.settings);
    this.notify();
  }

  buyCosmetic(c: { id: string; price: number; currency: 'coins' | 'gems' }): boolean {
    if (this.state.ownedCosmetics.includes(c.id)) return false;
    if (c.currency === 'coins') {
      if (this.state.coins < c.price) return false;
      this.addCoins(-c.price);
    } else {
      if (this.state.gems < c.price) return false;
      this.addGems(-c.price);
    }
    this.state.ownedCosmetics.push(c.id);
    this.notify();
    this.scheduleSave();
    return true;
  }

  equipCosmetic(kind: 'hat' | 'trail' | 'canSkin', id: string | null) {
    if (kind === 'hat') this.state.hat = id;
    else if (kind === 'trail') this.state.trail = id;
    else this.state.canSkin = id;
    this.notify();
    this.scheduleSave();
  }

  setClub(tag: string | null) {
    this.state.clubTag = tag;
    if (tag) localStorage.setItem('bloomgrow_club_tag', tag);
    else localStorage.removeItem('bloomgrow_club_tag');
    this.notify();
  }
}

export const store = new Store();
export type { PetType };
export { PETS, MISSIONS };
