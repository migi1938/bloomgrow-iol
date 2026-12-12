import { useEffect, useRef, useState } from 'react';
import { GameEngine, type InteractTarget } from './game/engine';
import { store } from './game/store';
import {
  SEED_BY_ID, SEEDS, PETS, EGG_TYPES, MUTATION_MULT, RARITY_COLORS,
  EGG_COOLDOWN_SEC, AD_REWARD_GEMS,
  type PetType, type EggType, type MutationType,
} from './game/config';
import { sfx, setMuted } from './game/audio';
import { EventBanner, QuickTeleports, TopLeft, BottomLeft, TopRight } from './components/HudTop';
import { Hotbar, ChatBox, InteractionPrompt, AnnouncementBanner, KickedOverlay } from './components/HudBottom';
import { ShopModal, type ShopView } from './components/ShopModals';
import { AdminPanel, WatchAdModal, MissionsPanel, PauseMenu, type AdminActions } from './components/AdminPanel';
import { InGameSettings } from './components/InGameSettings';
import { Lobby, type JoinIntent } from './components/Lobby';
import { setPresence, pollServerEvents, upsertServer, getServer, getMaintenance, claimGardenPlot, touchGardenPlot, releaseGardenPlot, getGardenPlotOwners, pushServerEvent } from './game/social';
import { getPlayerKey, supabase } from './game/db';

type Modal = ShopView | { kind: 'missions' } | { kind: 'pause' } | { kind: 'watchad' } | { kind: 'settings' } | null;

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [inLobby, setInLobby] = useState(true);
  const [, force] = useState(0);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [muted, setMutedUi] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<'main' | 'mods'>('main');
  const [hatchPop, setHatchPop] = useState<PetType | null>(null);
  const [fps, setFps] = useState(60);
  const [shutdownAt, setShutdownAt] = useState<number | null>(null);
  const [maintenanceMsg, setMaintenanceMsg] = useState<string | null>(null);
  const eventCursor = useRef(new Date(0).toISOString());

  const handleJoinIntent = async (intent: JoinIntent) => {
    // Quick Play gets its own generated room code instead of sending everyone into one shared AUTO room.
    const code = intent.code.toUpperCase();
    let plotIndex: number;
    try {
      plotIndex = await claimGardenPlot(code, store.state.name);
    } catch (error) {
      window.alert(`Could not claim a garden plot: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (plotIndex < 0) {
      window.alert('This server already has all 4 garden plots claimed. Join another server!');
      return;
    }
    store.state.room = code;
    store.setOwnedPlot(plotIndex);
    store.state.inLobby = false;
    setInLobby(false);
    void setPresence(store.state.name, 'garden', code);
    void upsertServer(code, `Server ${code}`, intent.isPublic ?? true, 1, getPlayerKey()).catch(() => {});
    void store.hydrate().then(() => {
      for (const pet of store.state.pets) engineRef.current?.spawnPet(pet);
    });
  };

  const joinRoom = async (code: string) => {
    const oldRoom = store.state.room;
    if (!store.state.inLobby && oldRoom !== code) await releaseGardenPlot(oldRoom);
    let plotIndex: number;
    try {
      plotIndex = await claimGardenPlot(code, store.state.name);
    } catch (error) {
      window.alert(`Could not claim a garden plot: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (plotIndex < 0) {
      window.alert('This server already has all 4 garden plots claimed. Join another server!');
      return;
    }
    store.state.room = code;
    store.setOwnedPlot(plotIndex);
    store.state.inLobby = false;
    setInLobby(false);
    void setPresence(store.state.name, 'garden', code);
    void upsertServer(code, `Server ${code}`, true, 1, getPlayerKey()).catch(() => {});
    void store.hydrate().then(() => {
      for (const pet of store.state.pets) engineRef.current?.spawnPet(pet);
    });
    setModal(null);
    store.setBanner(`JOINED FRIEND'S GARDEN — PLOT ${plotIndex + 1}!`, '#22c55e', 3);
  };

  useEffect(() => {
    const onJoinRoom = (e: Event) => {
      const detail = (e as CustomEvent<{ code: string }>).detail;
      if (detail?.code) joinRoom(detail.code);
    };
    window.addEventListener('bloomgrow-join-room', onJoinRoom);
    return () => window.removeEventListener('bloomgrow-join-room', onJoinRoom);
  }, []);

  // URL ?room=CODE auto-join from invite link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room && room.length === 6) {
      localStorage.setItem('bloomgrow_invite_room', room.toUpperCase());
    }
  }, []);

  // presence heartbeat + global event polling + shutdown/maintenance
  useEffect(() => {
    if (inLobby) {
      void setPresence(store.state.name, 'lobby', null);
    }
    const t = setInterval(async () => {
      if (inLobby) {
        void setPresence(store.state.name, 'lobby', null);
      } else {
        void setPresence(store.state.name, 'garden', store.state.room);
        void touchGardenPlot(store.state.room);
        void getGardenPlotOwners(store.state.room).then((rows) => {
          const owners: (string | null)[] = [null, null, null, null];
          const claimTimes: (number | null)[] = [null, null, null, null];
          for (const row of rows) {
            owners[row.plot_index] = row.player_name;
            claimTimes[row.plot_index] = row.expires_in_sec != null
              ? Date.now() + row.expires_in_sec * 1000
              : null;
          }
          engineRef.current?.setPlotOwners(owners, claimTimes);
        });
        void upsertServer(store.state.room, `Server ${store.state.room}`, true, 1, getPlayerKey()).catch(() => {});
      }
      const events = await pollServerEvents(eventCursor.current);
      for (const ev of events) {
        eventCursor.current = new Date().toISOString();
        if (ev.room_code && ev.room_code !== store.state.room && !inLobby) continue;
        if (ev.type === 'weather') {
          const kind = ev.payload.kind as 'meteor' | 'storm' | 'admin' | 'acid' | 'rainbow';
          const label = ev.payload.label as string;
          const dur = ev.payload.dur as number;
          engineRef.current?.setWeather(true, kind);
          applyEventCropMutations(kind);
          const color = kind === 'acid' ? '#84cc16' : kind === 'rainbow' ? '#ec4899' : kind === 'storm' ? '#0ea5e9' : '#f97316';
          store.setBanner(`${label} ENDING IN`, color, dur);
          sfx.event();
        } else if (ev.type === 'announce') {
          store.announcement = ev.payload.msg as string;
          setTimeout(() => { store.announcement = null; }, 6000);
        } else if (ev.type === 'grant_chichi' && (ev.payload.name as string).toLowerCase() === store.state.name.toLowerCase()) {
          store.addToInventory('chichifruit', 1);
          const free = store.state.hotbar.findIndex((x) => !x);
          if (free >= 0) store.assignSlot(free, 'chichifruit');
          store.setBanner('LIMITED CHI CHI FRUIT RECEIVED!', '#f472b6', 6);
          store.pushChat('ADMIN', 'You received the LIMITED EDITION Chi Chi Fruit!', true);
          store.scheduleSave();
        } else if (ev.type === 'egg') {
          engineRef.current?.resetEggCooldown();
          store.setBanner('PET HATCHERY IS READY!', '#e879f9', 4);
        } else if (ev.type === 'kick' && (ev.payload.name as string).toLowerCase() === store.state.name.toLowerCase()) {
          store.kicked = true;
        } else if (ev.type === 'ban' && (ev.payload.name as string).toLowerCase() === store.state.name.toLowerCase()) {
          store.banned = true;
        } else if (ev.type === 'shutdown') {
          const at = new Date(ev.payload.at as string).getTime();
          if (Date.now() < at) setShutdownAt(at);
        } else if (ev.type === 'maintenance') {
          if (ev.payload.on) setMaintenanceMsg((ev.payload.msg as string) || 'Maintenance in progress');
          else setMaintenanceMsg(null);
        }
      }
      const maint = await getMaintenance();
      if (maint.maintenance) setMaintenanceMsg(maint.message || 'Maintenance in progress');
    }, 5000);
    return () => clearInterval(t);
  }, [inLobby]);

  useEffect(() => {
    if (shutdownAt == null) return;
    const t = setInterval(() => {
      const remain = Math.ceil((shutdownAt - Date.now()) / 1000);
      if (remain <= 0) {
        setShutdownAt(null);
        setInLobby(true);
        store.state.inLobby = true;
        engineRef.current?.dispose();
        engineRef.current = null;
      } else {
        force((n) => n + 1);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [shutdownAt]);

  // engine created when leaving lobby
  const interactRef = useRef<(t: InteractTarget) => void>(() => {});
  useEffect(() => {
    if (inLobby || engineRef.current || !mountRef.current) return;
    const eng = new GameEngine(mountRef.current);
    engineRef.current = eng;
    eng.onPrompt = (l) => setPrompt(l);
    eng.onInteract = (t) => interactRef.current(t);
    eng.refreshCosmetics();
    eng.updateHeldItem(store.state.hotbar[store.state.hotbarSelected]);
    void getGardenPlotOwners(store.state.room).then((rows) => {
      if (engineRef.current === eng) {
        const owners: (string | null)[] = [null, null, null, null];
        const claimTimes: (number | null)[] = [null, null, null, null];
        for (const row of rows) {
          owners[row.plot_index] = row.player_name;
          claimTimes[row.plot_index] = row.expires_in_sec != null
            ? Date.now() + row.expires_in_sec * 1000
            : null;
        }
        eng.setPlotOwners(owners, claimTimes);
      }
    });
    for (let i = 0; i < store.plots.length; i++) {
      const crop = store.plots[i];
      if (!crop) continue;
      const seed = SEED_BY_ID[crop.seedId];
      if (!seed) continue;
      crop.ready = Date.now() >= crop.plantedAt + crop.growSec * 1000;
      eng.plantCrop(i, seed);
      eng.setPlotWet(i, crop.watered);
      eng.updateCropVisual(i, crop);
    }
    store.savePlots();
    for (const p of store.state.pets) eng.spawnPet(p);
    if (store.state.sprinklers > 0) {
      for (let i = 0; i < Math.min(store.state.sprinklers, 6); i++) eng.addSprinkler();
    }
    eng.setQuality(store.state.settings.quality);

    eng.onFps = (value) => setFps(value);
    const t = setInterval(() => force((n) => n + 1), 500);

    const onHatchEvt = () => handleHatch();
    const onSprinkle = () => eng.addSprinkler();
    window.addEventListener('bloomgrow-hatch', onHatchEvt);
    window.addEventListener('bloomgrow-sprinkler', onSprinkle);

    return () => {
      clearInterval(t);
      window.removeEventListener('bloomgrow-hatch', onHatchEvt);
      window.removeEventListener('bloomgrow-sprinkler', onSprinkle);
      eng.dispose();
      engineRef.current = null;
    };
  }, [inLobby]);

  // Real-time room presence: broadcast each player's live position to everyone in this room.
  useEffect(() => {
    if (inLobby || !store.state.room) return;
    const roomCode = store.state.room;
    const playerKey = getPlayerKey();
    const channel = supabase.channel(`bloomgrow-room-${roomCode}`, {
      config: { broadcast: { self: false } },
    });
    channel.on('broadcast', { event: 'player' }, ({ payload }) => {
      const data = payload as { key?: string; name?: string; x?: number; y?: number; z?: number; yaw?: number };
      if (!data.key || data.key === playerKey || !data.name) return;
      if ([data.x, data.y, data.z, data.yaw].some((v) => typeof v !== 'number')) return;
      engineRef.current?.updateRemotePlayer(data.key, data.name, data.x!, data.y!, data.z!, data.yaw!);
    });
    void channel.subscribe();
    const sync = window.setInterval(() => {
      const eng = engineRef.current;
      if (!eng) return;
      void channel.send({
        type: 'broadcast',
        event: 'player',
        payload: {
          key: playerKey,
          name: store.state.name,
          x: eng.playerPos.x,
          y: eng.playerPos.y,
          z: eng.playerPos.z,
          yaw: eng.yaw,
        },
      });
    }, 150);
    return () => {
      window.clearInterval(sync);
      void supabase.removeChannel(channel);
    };
  }, [inLobby, store.state.room]);

  const openShopFor = (t: InteractTarget) => {
    if (t.kind === 'shop' && t.shop) {
      if (t.shop.id === 'seed') setModal({ kind: 'seed' });
      else if (t.shop.id === 'sell') setModal({ kind: 'sell' });
      else if (t.shop.id === 'utility') setModal({ kind: 'utility' });
      else if (t.shop.id === 'egg') handleEgg();
    } else if (t.kind === 'egg') {
      setModal({ kind: 'egg' });
    } else if (t.kind === 'board') {
      setModal({ kind: 'plots' });
    }
  };

  const [shovelTarget, setShovelTarget] = useState<number | null>(null);
  const moveRef = useRef<{ seedId: string; plantedAt: number; growSec: number; watered: boolean; mutation: MutationType | null; ready: boolean } | null>(null);

  const shovelUseAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    if (moveRef.current) {
      // currently carrying a crop: replant here
      const crop = moveRef.current;
      if (store.plots[i]) { sfx.error(); return; }
      if (i >= store.state.plotsUnlocked) { sfx.error(); return; }
      store.plots[i] = crop;
      store.savePlots();
      eng.plantCrop(i, SEED_BY_ID[crop.seedId]);
      eng.setPlotWet(i, crop.watered);
      moveRef.current = null;
      sfx.plant();
      store.setBanner('CROP MOVED!', '#22c55e', 2);
      return;
    }
    const crop = store.plots[i];
    if (!crop) { sfx.error(); return; }
    if (i >= store.state.plotsUnlocked) { sfx.error(); return; }
    setShovelTarget(i);
  };

  const shovelDigUp = () => {
    const eng = engineRef.current;
    if (shovelTarget == null || !eng) return;
    eng.clearCrop(shovelTarget);
    eng.setPlotWet(shovelTarget, false);
    store.plots[shovelTarget] = null;
    store.savePlots();
    store.scheduleSave();
    setShovelTarget(null);
    sfx.harvest();
    store.setBanner('SOIL CLEARED — READY TO PLANT', '#a3a3a3', 2);
  };

  const shovelPickUp = () => {
    const eng = engineRef.current;
    if (shovelTarget == null || !eng) return;
    const crop = store.plots[shovelTarget];
    if (!crop) { setShovelTarget(null); return; }
    moveRef.current = { ...crop };
    eng.clearCrop(shovelTarget);
    eng.setPlotWet(shovelTarget, false);
    store.plots[shovelTarget] = null;
    store.savePlots();
    setShovelTarget(null);
    sfx.click();
    store.setBanner('CARRYING CROP — CLICK AN EMPTY PLOT TO REPLANT', '#fbbf24', 3);
  };

  const plantAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    const crop = store.plots[i];
    if (crop) {
      if (!crop.ready) { sfx.error(); return; }
      harvestAt(i);
      return;
    }
    const seedId = store.state.hotbar[store.state.hotbarSelected];
    if (!seedId) {
      const anySeed = Object.entries(store.state.inventory).find(([id, n]) => n > 0 && SEED_BY_ID[id]);
      if (!anySeed) { sfx.error(); return; }
      const slot = store.state.hotbar.findIndex((x) => !x);
      if (slot >= 0) {
        store.assignSlot(slot, anySeed[0]);
        store.selectSlot(slot);
      } else { sfx.error(); return; }
    }
    const seed = store.useHotbarItem();
    if (!seed) return;
    const mutation = rollMutation();
    store.plots[i] = {
      seedId: seed.id,
      plantedAt: Date.now(),
      growSec: seed.growSec,
      watered: false,
      mutation,
      ready: false,
    };
    store.savePlots();
    eng.plantCrop(i, seed);
    eng.setPlotWet(i, false);
    sfx.plant();
    // club chest: members contribute 1 gem per 5 harvests on average
    if (store.state.clubTag && Math.random() < 0.2) {
      void import('./game/social').then(({ contributeClubChest }) => contributeClubChest(store.state.clubTag!, 1));
    }
  };

  const applyEventCropMutations = (kind: 'meteor' | 'storm' | 'admin' | 'acid' | 'rainbow') => {
    const eventMutation: Record<typeof kind, MutationType> = {
      meteor: 'Giant',
      storm: 'Shocked',
      admin: 'ChiChi',
      acid: 'Golden',
      rainbow: 'Rainbow',
    };
    const mutation = eventMutation[kind];
    let changed = 0;
    store.plots.forEach((crop, index) => {
      if (!crop || crop.mutation || Math.random() > 0.35) return;
      crop.mutation = mutation;
      changed++;
      const seed = SEED_BY_ID[crop.seedId];
      if (seed) engineRef.current?.updateCropVisual(index, crop);
    });
    if (changed > 0) {
      store.savePlots();
      store.setBanner(`🌟 EVENT BONUS! ${changed} CROP${changed === 1 ? '' : 'S'} GOT THE ${mutation.toUpperCase()} MUTATION!`, mutation === 'ChiChi' ? '#ff4fd8' : '#fbbf24', 5);
    } else {
      store.setBanner('EVENT STARTED! PLANT CROPS NOW FOR EVENT MUTATION CHANCES!', '#fbbf24', 4);
    }
  };

  const rollMutation = (): MutationType | null => {
    const pets = store.state.pets;
    const goldenBonus = pets.includes('Bee') ? 0.10 : 0;
    const giantBonus = pets.includes('Fox') ? 0.15 : 0;
    const zapBonus = pets.includes('Dragonfly') ? 0.10 : 0;
    const r = Math.random();
    const eventMult = store.banner ? 2 : 1;
    const stormActive = store.state.weatherKind === 'storm';
    if (r < (0.02 + goldenBonus) * eventMult) return 'Golden';
    if (r < 0.04 + goldenBonus + giantBonus) return 'Giant';
    if (r < 0.05 + goldenBonus + giantBonus + zapBonus) return 'Rainbow';
    if (r < 0.07 + goldenBonus + giantBonus + zapBonus + (stormActive ? 0.2 : 0)) return 'Shocked';
    return null;
  };

  const harvestAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    const crop = store.plots[i];
    if (!crop || !crop.ready) return;
    const def = SEED_BY_ID[crop.seedId];
    if (!def) return;
    const mult = crop.mutation && crop.mutation !== 'ChiChi' ? MUTATION_MULT[crop.mutation] : 1;
    const value = crop.mutation === 'ChiChi' ? 100000 : Math.floor(def.sellValue * mult);
    const harvestedSeedId = crop.mutation === 'ChiChi' ? 'chichifruit' : crop.seedId;
    store.addToInventory(harvestedSeedId, 1);
    store.plots[i] = null;
    store.savePlots();
    eng.clearCrop(i);
    eng.setPlotWet(i, false);
    eng.spawnCoinPopupAtPlot(i, value);
    store.addMission('harvest', 1);
    sfx.harvest();
    if (crop.mutation) {
      const bannerColor = crop.mutation === 'Golden' ? '#fbbf24' : crop.mutation === 'Rainbow' ? '#ec4899' : crop.mutation === 'ChiChi' ? '#ff4fd8' : '#22d3ee';
      store.setBanner(crop.mutation === 'ChiChi' ? 'LIMITED CHI CHI FRUIT HARVESTED! SELL FOR 100,000 COINS!' : `${crop.mutation.toUpperCase()} ${def.name.toUpperCase()} HARVESTED! WORTH ${value}import { useEffect, useRef, useState } from 'react';
import { GameEngine, type InteractTarget } from './game/engine';
import { store } from './game/store';
import {
  SEED_BY_ID, SEEDS, PETS, EGG_TYPES, MUTATION_MULT, RARITY_COLORS,
  EGG_COOLDOWN_SEC, AD_REWARD_GEMS,
  type PetType, type EggType, type MutationType,
} from './game/config';
import { sfx, setMuted } from './game/audio';
import { EventBanner, QuickTeleports, TopLeft, BottomLeft, TopRight } from './components/HudTop';
import { Hotbar, ChatBox, InteractionPrompt, AnnouncementBanner, KickedOverlay } from './components/HudBottom';
import { ShopModal, type ShopView } from './components/ShopModals';
import { AdminPanel, WatchAdModal, MissionsPanel, PauseMenu, type AdminActions } from './components/AdminPanel';
import { InGameSettings } from './components/InGameSettings';
import { Lobby, type JoinIntent } from './components/Lobby';
import { setPresence, pollServerEvents, upsertServer, getServer, getMaintenance, claimGardenPlot, touchGardenPlot, releaseGardenPlot, getGardenPlotOwners, pushServerEvent } from './game/social';
import { getPlayerKey } from './game/db';

type Modal = ShopView | { kind: 'missions' } | { kind: 'pause' } | { kind: 'watchad' } | { kind: 'settings' } | null;

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [inLobby, setInLobby] = useState(true);
  const [, force] = useState(0);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [muted, setMutedUi] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<'main' | 'mods'>('main');
  const [hatchPop, setHatchPop] = useState<PetType | null>(null);
  const [fps, setFps] = useState(60);
  const [shutdownAt, setShutdownAt] = useState<number | null>(null);
  const [maintenanceMsg, setMaintenanceMsg] = useState<string | null>(null);
  const eventCursor = useRef(new Date(0).toISOString());

  const handleJoinIntent = async (intent: JoinIntent) => {
    // Quick Play gets its own generated room code instead of sending everyone into one shared AUTO room.
    const code = intent.code.toUpperCase();
    let plotIndex: number;
    try {
      plotIndex = await claimGardenPlot(code, store.state.name);
    } catch (error) {
      window.alert(`Could not claim a garden plot: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (plotIndex < 0) {
      window.alert('This server already has all 4 garden plots claimed. Join another server!');
      return;
    }
    store.state.room = code;
    store.setOwnedPlot(plotIndex);
    store.state.inLobby = false;
    setInLobby(false);
    void setPresence(store.state.name, 'garden', code);
    void upsertServer(code, `Server ${code}`, intent.isPublic ?? true, 1, getPlayerKey()).catch(() => {});
    void store.hydrate();
  };

  const joinRoom = async (code: string) => {
    const oldRoom = store.state.room;
    if (!store.state.inLobby && oldRoom !== code) await releaseGardenPlot(oldRoom);
    let plotIndex: number;
    try {
      plotIndex = await claimGardenPlot(code, store.state.name);
    } catch (error) {
      window.alert(`Could not claim a garden plot: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (plotIndex < 0) {
      window.alert('This server already has all 4 garden plots claimed. Join another server!');
      return;
    }
    store.state.room = code;
    store.setOwnedPlot(plotIndex);
    store.state.inLobby = false;
    setInLobby(false);
    void setPresence(store.state.name, 'garden', code);
    void upsertServer(code, `Server ${code}`, true, 1, getPlayerKey()).catch(() => {});
    setModal(null);
    store.setBanner(`JOINED FRIEND'S GARDEN — PLOT ${plotIndex + 1}!`, '#22c55e', 3);
  };

  useEffect(() => {
    const onJoinRoom = (e: Event) => {
      const detail = (e as CustomEvent<{ code: string }>).detail;
      if (detail?.code) joinRoom(detail.code);
    };
    window.addEventListener('bloomgrow-join-room', onJoinRoom);
    return () => window.removeEventListener('bloomgrow-join-room', onJoinRoom);
  }, []);

  // URL ?room=CODE auto-join from invite link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room && room.length === 6) {
      localStorage.setItem('bloomgrow_invite_room', room.toUpperCase());
    }
  }, []);

  // presence heartbeat + global event polling + shutdown/maintenance
  useEffect(() => {
    if (inLobby) {
      void setPresence(store.state.name, 'lobby', null);
    }
    const t = setInterval(async () => {
      if (inLobby) {
        void setPresence(store.state.name, 'lobby', null);
      } else {
        void setPresence(store.state.name, 'garden', store.state.room);
        void touchGardenPlot(store.state.room);
        void getGardenPlotOwners(store.state.room).then((rows) => {
          const owners: (string | null)[] = [null, null, null, null];
          const claimTimes: (number | null)[] = [null, null, null, null];
          for (const row of rows) {
            owners[row.plot_index] = row.player_name;
            claimTimes[row.plot_index] = row.expires_in_sec != null
              ? Date.now() + row.expires_in_sec * 1000
              : null;
          }
          engineRef.current?.setPlotOwners(owners, claimTimes);
        });
        void upsertServer(store.state.room, `Server ${store.state.room}`, true, 1, getPlayerKey()).catch(() => {});
      }
      const events = await pollServerEvents(eventCursor.current);
      for (const ev of events) {
        eventCursor.current = new Date().toISOString();
        if (ev.room_code && ev.room_code !== store.state.room && !inLobby) continue;
        if (ev.type === 'weather') {
          const kind = ev.payload.kind as 'meteor' | 'storm' | 'admin' | 'acid' | 'rainbow';
          const label = ev.payload.label as string;
          const dur = ev.payload.dur as number;
          engineRef.current?.setWeather(true, kind);
          const color = kind === 'acid' ? '#84cc16' : kind === 'rainbow' ? '#ec4899' : kind === 'storm' ? '#0ea5e9' : '#f97316';
          store.setBanner(`${label} ENDING IN`, color, dur);
          sfx.event();
        } else if (ev.type === 'announce') {
          store.announcement = ev.payload.msg as string;
          setTimeout(() => { store.announcement = null; }, 6000);
        } else if (ev.type === 'grant_chichi' && (ev.payload.name as string).toLowerCase() === store.state.name.toLowerCase()) {
          store.addToInventory('chichifruit', 1);
          const free = store.state.hotbar.findIndex((x) => !x);
          if (free >= 0) store.assignSlot(free, 'chichifruit');
          store.setBanner('LIMITED CHI CHI FRUIT RECEIVED!', '#f472b6', 6);
          store.pushChat('ADMIN', 'You received the LIMITED EDITION Chi Chi Fruit!', true);
          store.scheduleSave();
        } else if (ev.type === 'egg') {
          engineRef.current?.resetEggCooldown();
          store.setBanner('PET HATCHERY IS READY!', '#e879f9', 4);
        } else if (ev.type === 'kick' && (ev.payload.name as string).toLowerCase() === store.state.name.toLowerCase()) {
          store.kicked = true;
        } else if (ev.type === 'ban' && (ev.payload.name as string).toLowerCase() === store.state.name.toLowerCase()) {
          store.banned = true;
        } else if (ev.type === 'shutdown') {
          const at = new Date(ev.payload.at as string).getTime();
          if (Date.now() < at) setShutdownAt(at);
        } else if (ev.type === 'maintenance') {
          if (ev.payload.on) setMaintenanceMsg((ev.payload.msg as string) || 'Maintenance in progress');
          else setMaintenanceMsg(null);
        }
      }
      const maint = await getMaintenance();
      if (maint.maintenance) setMaintenanceMsg(maint.message || 'Maintenance in progress');
    }, 5000);
    return () => clearInterval(t);
  }, [inLobby]);

  useEffect(() => {
    if (shutdownAt == null) return;
    const t = setInterval(() => {
      const remain = Math.ceil((shutdownAt - Date.now()) / 1000);
      if (remain <= 0) {
        setShutdownAt(null);
        setInLobby(true);
        store.state.inLobby = true;
        engineRef.current?.dispose();
        engineRef.current = null;
      } else {
        force((n) => n + 1);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [shutdownAt]);

  // engine created when leaving lobby
  const interactRef = useRef<(t: InteractTarget) => void>(() => {});
  useEffect(() => {
    if (inLobby || engineRef.current || !mountRef.current) return;
    const eng = new GameEngine(mountRef.current);
    engineRef.current = eng;
    eng.onPrompt = (l) => setPrompt(l);
    eng.onInteract = (t) => interactRef.current(t);
    eng.refreshCosmetics();
    eng.updateHeldItem(store.state.hotbar[store.state.hotbarSelected]);
    void getGardenPlotOwners(store.state.room).then((rows) => {
      if (engineRef.current === eng) {
        const owners: (string | null)[] = [null, null, null, null];
        const claimTimes: (number | null)[] = [null, null, null, null];
        for (const row of rows) {
          owners[row.plot_index] = row.player_name;
          claimTimes[row.plot_index] = row.expires_in_sec != null
            ? Date.now() + row.expires_in_sec * 1000
            : null;
        }
        eng.setPlotOwners(owners, claimTimes);
      }
    });
    for (let i = 0; i < store.plots.length; i++) {
      const crop = store.plots[i];
      if (!crop) continue;
      const seed = SEED_BY_ID[crop.seedId];
      if (!seed) continue;
      crop.ready = Date.now() >= crop.plantedAt + crop.growSec * 1000;
      eng.plantCrop(i, seed);
      eng.setPlotWet(i, crop.watered);
      eng.updateCropVisual(i, crop);
    }
    store.savePlots();
    for (const p of store.state.pets) eng.spawnPet(p);
    if (store.state.sprinklers > 0) {
      for (let i = 0; i < Math.min(store.state.sprinklers, 6); i++) eng.addSprinkler();
    }
    eng.setQuality(store.state.settings.quality);

    eng.onFps = (value) => setFps(value);
    const t = setInterval(() => force((n) => n + 1), 500);

    const onHatchEvt = () => handleHatch();
    const onSprinkle = () => eng.addSprinkler();
    window.addEventListener('bloomgrow-hatch', onHatchEvt);
    window.addEventListener('bloomgrow-sprinkler', onSprinkle);

    return () => {
      clearInterval(t);
      window.removeEventListener('bloomgrow-hatch', onHatchEvt);
      window.removeEventListener('bloomgrow-sprinkler', onSprinkle);
      eng.dispose();
      engineRef.current = null;
    };
  }, [inLobby]);

  const openShopFor = (t: InteractTarget) => {
    if (t.kind === 'shop' && t.shop) {
      if (t.shop.id === 'seed') setModal({ kind: 'seed' });
      else if (t.shop.id === 'sell') setModal({ kind: 'sell' });
      else if (t.shop.id === 'utility') setModal({ kind: 'utility' });
      else if (t.shop.id === 'egg') handleEgg();
    } else if (t.kind === 'egg') {
      setModal({ kind: 'egg' });
    } else if (t.kind === 'board') {
      setModal({ kind: 'plots' });
    }
  };

  const [shovelTarget, setShovelTarget] = useState<number | null>(null);
  const moveRef = useRef<{ seedId: string; plantedAt: number; growSec: number; watered: boolean; mutation: MutationType | null; ready: boolean } | null>(null);

  const shovelUseAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    if (moveRef.current) {
      // currently carrying a crop: replant here
      const crop = moveRef.current;
      if (store.plots[i]) { sfx.error(); return; }
      if (i >= store.state.plotsUnlocked) { sfx.error(); return; }
      store.plots[i] = crop;
      store.savePlots();
      eng.plantCrop(i, SEED_BY_ID[crop.seedId]);
      eng.setPlotWet(i, crop.watered);
      moveRef.current = null;
      sfx.plant();
      store.setBanner('CROP MOVED!', '#22c55e', 2);
      return;
    }
    const crop = store.plots[i];
    if (!crop) { sfx.error(); return; }
    if (i >= store.state.plotsUnlocked) { sfx.error(); return; }
    setShovelTarget(i);
  };

  const shovelDigUp = () => {
    const eng = engineRef.current;
    if (shovelTarget == null || !eng) return;
    eng.clearCrop(shovelTarget);
    eng.setPlotWet(shovelTarget, false);
    store.plots[shovelTarget] = null;
    store.savePlots();
    store.scheduleSave();
    setShovelTarget(null);
    sfx.harvest();
    store.setBanner('SOIL CLEARED — READY TO PLANT', '#a3a3a3', 2);
  };

  const shovelPickUp = () => {
    const eng = engineRef.current;
    if (shovelTarget == null || !eng) return;
    const crop = store.plots[shovelTarget];
    if (!crop) { setShovelTarget(null); return; }
    moveRef.current = { ...crop };
    eng.clearCrop(shovelTarget);
    eng.setPlotWet(shovelTarget, false);
    store.plots[shovelTarget] = null;
    store.savePlots();
    setShovelTarget(null);
    sfx.click();
    store.setBanner('CARRYING CROP — CLICK AN EMPTY PLOT TO REPLANT', '#fbbf24', 3);
  };

  const plantAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    const crop = store.plots[i];
    if (crop) {
      if (!crop.ready) { sfx.error(); return; }
      harvestAt(i);
      return;
    }
    const seedId = store.state.hotbar[store.state.hotbarSelected];
    if (!seedId) {
      const anySeed = Object.entries(store.state.inventory).find(([id, n]) => n > 0 && SEED_BY_ID[id]);
      if (!anySeed) { sfx.error(); return; }
      const slot = store.state.hotbar.findIndex((x) => !x);
      if (slot >= 0) {
        store.assignSlot(slot, anySeed[0]);
        store.selectSlot(slot);
      } else { sfx.error(); return; }
    }
    const seed = store.useHotbarItem();
    if (!seed) return;
    const mutation = rollMutation();
    store.plots[i] = {
      seedId: seed.id,
      plantedAt: Date.now(),
      growSec: seed.growSec,
      watered: false,
      mutation,
      ready: false,
    };
    store.savePlots();
    eng.plantCrop(i, seed);
    eng.setPlotWet(i, false);
    sfx.plant();
    // club chest: members contribute 1 gem per 5 harvests on average
    if (store.state.clubTag && Math.random() < 0.2) {
      void import('./game/social').then(({ contributeClubChest }) => contributeClubChest(store.state.clubTag!, 1));
    }
  };

  const rollMutation = (): MutationType | null => {
    const pets = store.state.pets;
    const goldenBonus = pets.includes('Bee') ? 0.10 : 0;
    const giantBonus = pets.includes('Fox') ? 0.15 : 0;
    const zapBonus = pets.includes('Dragonfly') ? 0.10 : 0;
    const r = Math.random();
    const eventMult = store.banner ? 2 : 1;
    const stormActive = store.state.weatherKind === 'storm';
    if (r < (0.02 + goldenBonus) * eventMult) return 'Golden';
    if (r < 0.04 + goldenBonus + giantBonus) return 'Giant';
    if (r < 0.05 + goldenBonus + giantBonus + zapBonus) return 'Rainbow';
    if (r < 0.07 + goldenBonus + giantBonus + zapBonus + (stormActive ? 0.2 : 0)) return 'Shocked';
    return null;
  };

  const harvestAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    const crop = store.plots[i];
    if (!crop || !crop.ready) return;
    const def = SEED_BY_ID[crop.seedId];
    if (!def) return;
    const mult = crop.mutation && crop.mutation !== 'ChiChi' ? MUTATION_MULT[crop.mutation] : 1;
    const value = crop.mutation === 'ChiChi' ? 100000 : Math.floor(def.sellValue * mult);
    const harvestedSeedId = crop.mutation === 'ChiChi' ? 'chichifruit' : crop.seedId;
    store.addToInventory(harvestedSeedId, 1);
    store.plots[i] = null;
    store.savePlots();
    eng.clearCrop(i);
    eng.setPlotWet(i, false);
    eng.spawnCoinPopupAtPlot(i, value);
    store.addMission('harvest', 1);
    sfx.harvest();
, bannerColor, 4);
    }
    const free = store.state.hotbar.findIndex((x) => !x);
    if (free >= 0) store.assignSlot(free, harvestedSeedId);
  };

  const waterAt = (i: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    const crop = store.plots[i];
    if (!crop || crop.watered) { sfx.error(); return; }
    const level = store.state.wateringCanLevel;
    const targets = level >= 3 ? store.plots.map((_, idx) => idx) : level === 2 ? [i - 1, i, i + 1].filter((x) => x >= 0 && x < store.plots.length) : [i];
    for (const idx of targets) {
      const c = store.plots[idx];
      if (c && !c.watered) {
        c.watered = true;
        c.plantedAt -= (c.growSec * 1000) * 0.25;
        eng.setPlotWet(idx, true);
        eng.spawnWaterSplashAtPlot(idx);
      }
    }
    store.savePlots();
    store.addMission('water', 1);
    sfx.plant();
  };

  const handleHatch = (eggType: EggType = 'Common') => {
    const eng = engineRef.current;
    if (!eng) return;
    const egg = EGG_TYPES.find((e) => e.type === eggType)!;
    if (store.state.coins < egg.price) { store.setBanner(`NEED ${egg.price.toLocaleString()} COINS FOR THIS EGG!`, '#f97316', 3); sfx.error(); return; }
    store.addCoins(-egg.price);
    let roll = Math.random() * 100;
    let pick = egg.pets[egg.pets.length - 1];
    for (let i = 0; i < egg.pets.length; i++) { roll -= egg.weights[i]; if (roll < 0) { pick = egg.pets[i]; break; } }
    const owned = store.state.pets;
    if (!owned.includes(pick)) owned.push(pick);
    eng.spawnPet(pick);
    eng.triggerEggCooldown();
    store.setBanner(`${PETS[pick].name.toUpperCase()} HATCHED! ${PETS[pick].boostLabel}`, '#e879f9', 4);
    store.addMission('hatch', 1);
    sfx.reward();
    setHatchPop(pick);
    setTimeout(() => setHatchPop(null), 4000);
    store.scheduleSave();
  };

  const handleEgg = () => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.eggReadyAt > Date.now()) { sfx.error(); return; }
    setModal({ kind: 'egg' });
  };

  const doInteract = (target: InteractTarget) => {
    if (target.kind === 'board') {
      setModal({ kind: 'plots' });
      return;
    }
    if (target.kind === 'plot') {
      const heldId = store.state.hotbar[store.state.hotbarSelected];
      if (heldId === 'shovel' && store.state.hasShovel) {
        shovelUseAt(target.plotIndex!);
        return;
      }
      if (moveRef.current) {
        shovelUseAt(target.plotIndex!);
        return;
      }
      const crop = store.plots[target.plotIndex!];
      if (target.plotIndex! >= store.state.plotsUnlocked) { sfx.error(); return; }
      if (crop && crop.ready) harvestAt(target.plotIndex!);
      else if (crop) waterAt(target.plotIndex!);
      else plantAt(target.plotIndex!);
    } else {
      openShopFor(target);
      if (target.kind === 'egg') handleEgg();
    }
  };
  interactRef.current = doInteract;

  useEffect(() => {
    const refreshSkins = () => engineRef.current?.refreshCosmetics();
    window.addEventListener('bloomgrow-cosmetic', refreshSkins);
    return () => window.removeEventListener('bloomgrow-cosmetic', refreshSkins);
  }, []);

  const useSettings = store.state.settings;
  useEffect(() => {
    setMuted(useSettings.muted || useSettings.sfxVol === 0);
    setMutedUi(useSettings.muted || useSettings.sfxVol === 0);
    engineRef.current?.setQuality(useSettings.quality);
  }, [useSettings.muted, useSettings.sfxVol, useSettings.quality, useSettings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const eng = engineRef.current;
      if (!eng) return;

      if (e.ctrlKey && e.shiftKey && e.code === 'KeyL') {
        e.preventDefault();
        setAdminTab('main');
        setAdminOpen((v) => !v);
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyM') {
        e.preventDefault();
        setAdminTab('mods');
        setAdminOpen(true);
        return;
      }
      if (e.code === 'KeyE' && prompt) {
        const target = eng.getInteractTarget();
        if (target) {
          if (target.kind === 'plot') {
            const heldId = store.state.hotbar[store.state.hotbarSelected];
            if (heldId === 'shovel' && store.state.hasShovel) { shovelUseAt(target.plotIndex!); return; }
            if (moveRef.current) { shovelUseAt(target.plotIndex!); return; }
            const crop = store.plots[target.plotIndex!];
            if (crop && !crop.ready && e.shiftKey) waterAt(target.plotIndex!);
            else if (crop && crop.ready) harvestAt(target.plotIndex!);
            else if (!crop) plantAt(target.plotIndex!);
            else waterAt(target.plotIndex!);
          } else if (target.kind === 'board') {
            setModal({ kind: 'plots' });
          } else {
            openShopFor(target);
            if (target.kind === 'egg') handleEgg();
          }
        }
        return;
      }
      if (e.code === useSettings.keybinds.backpack) {
        setModal((m) => (m?.kind === 'backpack' ? null : { kind: 'backpack' }));
        return;
      }
      if (e.code === useSettings.keybinds.missions) {
        setModal((m) => (m?.kind === 'missions' ? null : { kind: 'missions' }));
        return;
      }
      if (e.code === 'Escape') {
        setModal((m) => (m?.kind === 'pause' ? null : { kind: 'pause' }));
        return;
      }
      if (/^Digit[1-5]$/.test(e.code)) {
        const slot = Number(e.code.slice(5)) - 1;
        store.selectSlot(slot);
        const id = store.state.hotbar[slot];
        if (id) eng.updateHeldItem(id);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prompt, useSettings]);

  useEffect(() => {
    const id = store.state.hotbar[store.state.hotbarSelected];
    engineRef.current?.updateHeldItem(id);
    engineRef.current?.refreshCosmetics();
  }, [force]);

  const teleport = (dest: 'seeds' | 'garden' | 'sell' | 'pets' | 'gear') => {
    const eng = engineRef.current;
    if (!eng) return;
    if (dest === 'seeds') eng.teleport(-26, -41);
    else if (dest === 'sell') eng.teleport(-15, -41);
    else if (dest === 'pets') eng.teleport(15, -41);
    else if (dest === 'gear') eng.teleport(26, -41);
    else eng.teleport(0, 6);
    sfx.click();
  };

  const adminActions: AdminActions = {
    triggerWeather: (kind, label, durSec) => {
      const eng = engineRef.current;
      eng?.setWeather(!!label, kind);
      if (label) {
        applyEventCropMutations(kind);
        const color = kind === 'acid' ? '#84cc16' : kind === 'rainbow' ? '#ec4899' : kind === 'storm' ? '#0ea5e9' : kind === 'admin' ? '#a855f7' : '#f97316';
        store.setBanner(`${label} ENDING IN`, color, durSec);
        sfx.event();
      }
    },
    grantCoins: (n) => store.addCoins(n),
    grantGems: (n) => store.addGems(n),
    grantShovel: () => {
      store.state.hasShovel = true;
      const free = store.state.hotbar.findIndex((x) => !x);
      if (free >= 0) store.assignSlot(free, 'shovel');
      store.scheduleSave();
      store.notifyPublic();
      store.setBanner('SHOVEL GRANTED!', '#fbbf24', 3);
    },
    grantSuperCan: () => {
      store.state.wateringCanLevel = 3;
      store.scheduleSave();
      store.notifyPublic();
      store.setBanner('SUPER WATERING CAN GRANTED — WATERS ALL PLOTS!', '#0ea5e9', 3);
    },
    grantSeed: (id) => {
      const def = SEED_BY_ID[id];
      if (!def) return;
      store.addToInventory(id, 1);
      const free = store.state.hotbar.findIndex((x) => !x);
      if (free >= 0) store.assignSlot(free, id);
      store.setBanner(`${def.name.toUpperCase()} SEED GRANTED!`, RARITY_COLORS[def.rarity], 3);
    },
    instantGrow: () => {
      for (const c of store.plots) {
        if (c && !c.ready) {
          c.plantedAt -= c.growSec * 1000;
          c.ready = true;
        }
      }
      store.notifyPublic();
      store.setBanner('ALL CROPS INSTANTLY GROWN!', '#22c55e', 3);
    },
    forceRestock: () => {
      store.state.seedStock = Object.fromEntries(SEEDS.map((sd) => [sd.id, sd.rarity === 'Mythic' ? 3 : 1]));
      store.state.restockAt = Date.now() + 300000;
      store.notifyPublic();
      store.setBanner('MYTHIC SEEDS RESTOCKED AT THE SEED STALL!', '#f472b6', 3);
    },
    unban: (name) => {
      store.pushChat('SYSTEM', `${name} was unbanned`, true);
    },
    grantMythic: () => {
      const myth = SEEDS.find((s) => s.rarity === 'Mythic')!;
      store.addToInventory(myth.id, 1);
      const free = store.state.hotbar.findIndex((x) => !x);
      if (free >= 0) store.assignSlot(free, myth.id);
      store.setBanner(`MYTHIC ${myth.name.toUpperCase()} GRANTED!`, '#f472b6', 3);
    },
    grantChiChi: async (playerName) => {
      if (playerName.toLowerCase() === store.state.name.toLowerCase()) {
        store.addToInventory('chichifruit', 1);
        const free = store.state.hotbar.findIndex((x) => !x);
        if (free >= 0) store.assignSlot(free, 'chichifruit');
        store.setBanner('LIMITED CHI CHI FRUIT GRANTED!', '#f472b6', 5);
        store.scheduleSave();
      } else {
        await pushServerEvent('grant_chichi', { name: playerName }, null);
      }
      store.pushChat('ADMIN', `Limited Chi Chi Fruit gifted to ${playerName}!`, true);
    },
    grantPet: (p) => {
      const eng = engineRef.current;
      if (!store.state.pets.includes(p)) store.state.pets.push(p);
      eng?.spawnPet(p);
      store.scheduleSave();
    },
    spawnEgg: () => {
      engineRef.current?.resetEggCooldown();
      store.setBanner('PET HATCHERY IS READY!', '#e879f9', 4);
      store.state.eggReadyAt = Date.now();
    },
    announce: (msg) => {
      store.announcement = msg;
      store.pushChat('ADMIN', msg, true);
      setTimeout(() => { store.announcement = null; }, 6000);
    },
    kick: (name) => {
      if (name.toLowerCase() === store.state.name.toLowerCase()) {
        store.kicked = true;
      } else {
        store.pushChat('SYSTEM', `${name} was kicked by an admin`, true);
      }
    },
    ban: (name) => {
      if (name.toLowerCase() === store.state.name.toLowerCase()) {
        store.banned = true;
      } else {
        store.pushChat('SYSTEM', `${name} was banned by an admin`, true);
      }
    },
  };

  const shutdownRemain = shutdownAt ? Math.max(0, Math.ceil((shutdownAt - Date.now()) / 1000)) : 0;

  if (inLobby) {
    return (
      <div className="w-screen h-screen overflow-hidden relative" style={{ background: '#022c22' }}>
        <Lobby onJoin={handleJoinIntent} />
        {maintenanceMsg && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-xl bg-orange-600/95 border-2 border-orange-300 text-white font-extrabold shadow-2xl">
            🚧 {maintenanceMsg}
          </div>
        )}
      </div>
    );
  }

  if (maintenanceMsg) {
    return (
      <div className="w-screen h-screen bg-slate-900 flex flex-col items-center justify-center gap-4">
        <div className="text-6xl">🚧</div>
        <div className="text-white font-extrabold text-2xl">Server Under Maintenance</div>
        <div className="text-white/60 text-sm">{maintenanceMsg}</div>
        <button onClick={() => { setMaintenanceMsg(null); setInLobby(true); }} className="mt-2 px-6 py-2 rounded-xl bg-white text-black font-bold cursor-pointer hover:bg-gray-200">Back to Lobby</button>
      </div>
    );
  }

  const s = store.state;
  return (
    <div className="w-screen h-screen overflow-hidden relative select-none" style={{ background: '#87ceeb' }}>
      <div ref={mountRef} className="absolute inset-0" />

      {shutdownAt != null && shutdownRemain > 0 && (
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 z-50 px-8 py-4 rounded-2xl bg-orange-600/95 border-4 border-orange-300 text-white font-extrabold text-2xl text-center shadow-2xl pointer-events-none">
          ⏳ SERVER UPDATE IN {shutdownRemain}s
          <div className="text-sm font-semibold text-white/80">You will return to the lobby.</div>
        </div>
      )}

      <EventBanner />
      <QuickTeleports onTeleport={teleport} />
      <TopLeft
        onMenu={() => setModal({ kind: 'pause' })}
        onChatToggle={() => { store.chatOpen = !store.chatOpen; force((n) => n + 1); }}
        onMute={() => { const m = !muted; setMutedUi(m); setMuted(m); store.updateSettings({ muted: m }); }}
        muted={muted}
        mission={{ desc: s.activeMission.desc, count: s.missionCount, target: s.activeMission.target }}
      />
      <BottomLeft coins={s.coins} boost={s.friendBoost} />
      <TopRight gems={s.gems} leaderboard={store.leaderboard} />
      <Hotbar onBackpack={() => setModal({ kind: 'backpack' })} />
      <ChatBox />
      <InteractionPrompt label={prompt} />
      <AnnouncementBanner />
      <KickedOverlay />
      {hatchPop && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 z-40 px-6 py-3 rounded-2xl bg-pink-500 border-4 border-pink-300 text-white font-extrabold text-lg shadow-2xl animate-bounce pointer-events-none">
          {PETS[hatchPop].name} hatched! {PETS[hatchPop].boostLabel}
        </div>
      )}

      {(modal?.kind === 'seed' || modal?.kind === 'sell' || modal?.kind === 'utility' || modal?.kind === 'backpack' || modal?.kind === 'egg' || modal?.kind === 'plots') && (
        <ShopModal
          view={modal}
          onClose={() => setModal(null)}
          onHatch={(p, eggType) => { if (p === null) { setModal(null); handleHatch(eggType); } }}
        />
      )}
      {shovelTarget != null && (
        <div className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center pointer-events-auto" onClick={() => setShovelTarget(null)}>
          <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-2 border-amber-400/60 rounded-2xl p-5 w-80 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-4xl mb-2">🪏</div>
            <div className="text-white font-extrabold text-lg mb-1">Shovel · {SEED_BY_ID[store.plots[shovelTarget]?.seedId ?? '']?.name ?? 'Crop'}</div>
            <div className="text-white/60 text-xs mb-4">Growth kept when moved: {store.plots[shovelTarget]?.mutation ? `${store.plots[shovelTarget]?.mutation} · ` : ''}{Math.floor(Math.min(100, ((Date.now() - store.plots[shovelTarget]!.plantedAt) / (store.plots[shovelTarget]!.growSec * 1000)) * 100))}% grown</div>
            <button onClick={shovelPickUp} className="w-full py-2.5 rounded-xl bg-green-500 hover:bg-green-400 text-white font-extrabold cursor-pointer">🚚 Move Crop</button>
            <button onClick={shovelDigUp} className="mt-2 w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold cursor-pointer">⛏️ Dig Up / Remove</button>
            <button onClick={() => setShovelTarget(null)} className="mt-2 w-full py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-xs cursor-pointer">Cancel</button>
          </div>
        </div>
      )}
      {modal?.kind === 'missions' && (
        <MissionsPanel
          onWatchAd={() => setModal({ kind: 'watchad' })}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'watchad' && (
        <WatchAdModal onReward={() => store.addGems(AD_REWARD_GEMS)} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'pause' && (
        <PauseMenu
          onSettings={() => setModal({ kind: 'settings' })}
          onLobby={() => { setModal(null); void releaseGardenPlot(store.state.room); store.clearOwnedPlot(); setInLobby(true); store.state.inLobby = true; void setPresence(store.state.name, 'lobby', null); }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'settings' && (
        <InGameSettings onClose={() => setModal(null)} />
      )}
      {adminOpen && (
        <AdminPanel actions={adminActions} initialTab={adminTab} onClose={() => setAdminOpen(false)} />
      )}

      <div className="absolute bottom-3 right-3 z-30 text-white/60 text-[10px] font-semibold pointer-events-none text-right">
        Server {s.room} · WASD move · SPACE jump · E interact · SHIFT+E water · 1-5 hotbar · B backpack · M missions
        <div>{fps} FPS</div>
      </div>
    </div>
  );
}
