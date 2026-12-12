import { useEffect, useState } from 'react';
import { store } from '../game/store';
import { SEEDS, RARITY_COLORS, PETS, EGG_TYPES, type EggType, type PetType, type Rarity, RESTOCK_INTERVAL_SEC, SHOVEL_PRICE, PLOT_UNLOCK_COSTS, MAX_PLOTS } from '../game/config';
import { sfx } from '../game/audio';
import { COSMETICS } from '../game/cosmetics';

export interface ShopView {
  kind: 'seed' | 'sell' | 'utility' | 'egg' | 'backpack' | 'plots' | null;
  hatchedPet?: PetType | null;
}

export function ShopModal({ view, onClose, onHatch }: { view: ShopView; onClose: () => void; onHatch: (p: PetType | null, eggType?: EggType) => void }) {
  if (!view.kind) return null;
  return (
    <div className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center pointer-events-auto" onClick={onClose}>
      <div
        className="rounded-2xl border-2 border-white/30 bg-gradient-to-b from-slate-800 to-slate-900 p-5 w-[640px] max-w-[92vw] max-h-[80vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {view.kind === 'seed' && <SeedShop />}
        {view.kind === 'sell' && <SellShop />}
        {view.kind === 'utility' && <UtilityShop />}
        {view.kind === 'backpack' && <Backpack />}
        {view.kind === 'plots' && <PlotBoard />}
        {view.kind === 'egg' && <EggView onHatch={onHatch} />}
        <button onClick={onClose} className="mt-4 w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer">Close</button>
      </div>
    </div>
  );
}

function Title({ children, color }: { children: React.ReactNode; color: string }) {
  return <h2 className="text-2xl font-extrabold mb-3" style={{ color, textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>{children}</h2>;
}

function SeedShop() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const restockIn = Math.max(0, Math.ceil((s.restockAt - now) / 1000));
  const restock = () => {
    store.state.seedStock = Object.fromEntries(
      SEEDS.map((sd) => [sd.id, ({ Common: 25, Uncommon: 15, Rare: 8, Epic: 4, Legendary: 2, Mythic: 1 } as Record<Rarity, number>)[sd.rarity]])
    );
    s.restockAt = Date.now() + RESTOCK_INTERVAL_SEC * 1000;
    store.notifyPublic();
    force((n) => n + 1);
  };
  const buy = (id: string) => {
    const def = SEEDS.find((x) => x.id === id)!;
    const stock = store.state.seedStock[id] || 0;
    if (stock <= 0) { sfx.error(); return; }
    if (def.currency === 'gems') {
      if (s.gems < def.price) { sfx.error(); return; }
      store.addGems(-def.price);
    } else {
      if (s.coins < def.price) { sfx.error(); return; }
      store.addCoins(-def.price);
    }
    store.state.seedStock[id] = stock - 1;
    store.addToInventory(id, 1);
    const slot = store.state.hotbar.indexOf(id);
    if (slot < 0) {
      const free = store.state.hotbar.findIndex((x) => !x);
      if (free >= 0) store.assignSlot(free, id);
    }
    store.addMission('buy', 1);
    sfx.buy();
  };
  return (
    <div className="text-white">
      <div className="rounded-2xl overflow-hidden border border-green-300/30 bg-gradient-to-r from-green-800 via-emerald-700 to-lime-800 p-4 mb-3 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] tracking-[0.25em] font-black text-green-100/80">BLOOMGROW MARKET</div>
            <div className="text-2xl font-black text-white drop-shadow">🌱 SEED SHOP</div>
            <div className="text-xs text-green-50/80 font-semibold">Pick a seed, plant it, and grow your garden!</div>
          </div>
          <div className="rounded-xl bg-black/20 border border-white/15 px-3 py-2 text-right shrink-0">
            <div className="text-[10px] font-bold text-white/70">YOUR BALANCE</div>
            <div className="text-sm font-black text-yellow-200">🪙 {s.coins.toLocaleString()}</div>
            <div className="text-sm font-black text-cyan-200">💎 {s.gems.toLocaleString()}</div>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="text-xs font-black uppercase tracking-wider text-white/75">🌾 Seeds in stock</div>
        <div className="text-xs font-bold text-yellow-200">
          Restock {Math.floor(restockIn / 60)}:{String(restockIn % 60).padStart(2, '0')}
          {restockIn <= 0 && <button onClick={restock} className="ml-2 px-2 py-1 rounded-lg bg-green-500 text-white text-[10px] cursor-pointer">RESTOCK</button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {SEEDS.filter((seed) => seed.id !== 'chichifruit').map((seed) => {
          const stock = store.state.seedStock[seed.id] || 0;
          const afford = (seed.currency === 'gems' ? s.gems >= seed.price : s.coins >= seed.price) && stock > 0;
          const rarity = RARITY_COLORS[seed.rarity];
          const cropColor = `#${seed.color.toString(16).padStart(6, '0')}`;
          return (
            <button
              key={seed.id}
              onClick={() => buy(seed.id)}
              disabled={!afford}
              className={`relative flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all overflow-hidden ${afford ? 'border-white/20 bg-slate-800 hover:bg-slate-700 hover:scale-[1.015] cursor-pointer shadow-md' : 'border-white/10 bg-slate-950/60 opacity-55 cursor-not-allowed'}`}
            >
              <div className="w-[58px] h-[72px] shrink-0 rounded-lg border-2 flex flex-col items-center justify-center shadow-inner relative overflow-hidden" style={{ borderColor: rarity, background: `linear-gradient(155deg, ${cropColor} 0%, #182b25 100%)` }}>
                <div className="absolute inset-x-0 top-0 h-2" style={{ backgroundColor: rarity }} />
                <span className="text-[9px] font-black text-white/90 tracking-wider mt-1">SEED</span>
                <span className="text-3xl drop-shadow">{seed.emoji}</span>
                <span className="text-[8px] font-black text-white/90">PACK</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-white font-extrabold text-sm leading-tight truncate">{seed.name}</div>
                <div className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase" style={{ color: rarity, backgroundColor: `${rarity}22`, border: `1px solid ${rarity}66` }}>{seed.rarity}</div>
                <div className="text-[10px] text-white/65 mt-1">{seed.growSec}s grow · sells {seed.sellValue.toLocaleString()}🪙</div>
                <div className="text-[10px] text-white/55 font-bold mt-1">{stock > 0 ? `${stock} in stock` : 'SOLD OUT'}</div>
                <div className={`font-black text-sm mt-0.5 ${seed.currency === 'gems' ? 'text-pink-300' : 'text-yellow-300'}`}>{seed.price.toLocaleString()}{seed.currency === 'gems' ? ' 💎' : ' 🪙'}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PlotBoard() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  const cost = PLOT_UNLOCK_COSTS[s.plotsUnlocked - 6];
  const unlock = () => {
    if (!cost) { sfx.error(); return; }
    if (cost.coins > 0 && s.coins < cost.coins) { sfx.error(); return; }
    if (cost.gems > 0 && s.gems < cost.gems) { sfx.error(); return; }
    if (cost.coins > 0) store.addCoins(-cost.coins);
    if (cost.gems > 0) store.addGems(-cost.gems);
    store.state.plotsUnlocked += 1;
    if (store.plots.length < store.state.plotsUnlocked) store.plots.push(null);
    store.scheduleSave();
    store.notifyPublic();
    sfx.reward();
    force((n) => n + 1);
  };
  return (
    <div>
      <Title color="#fbbf24">🏞️ Buy More Land</Title>
      <div className="p-3 rounded-xl bg-white/5 border border-white/20 text-white text-sm">
        Land unlocked: <span className="font-extrabold text-yellow-300">{s.plotsUnlocked}</span> of {MAX_PLOTS} garden plots. Coins buy land; gems are saved for skins.
      </div>
      {s.plotsUnlocked >= MAX_PLOTS ? (
        <div className="mt-3 text-green-400 font-bold text-center py-3">All plots unlocked!</div>
      ) : cost ? (
        <button
          onClick={unlock}
          className={`mt-3 w-full py-2.5 rounded-xl font-extrabold ${s.coins >= cost.coins && s.gems >= cost.gems ? 'bg-green-500 hover:bg-green-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}
        >
          Buy Land · Plot {s.plotsUnlocked + 1} — {cost.coins}$
        </button>
      ) : null}
    </div>
  );
}

function SellShop() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  const entries = Object.entries(s.inventory).filter(([id]) => SEEDS.some((sd) => sd.id === id));
  const total = entries.reduce((acc, [id, n]) => acc + (SEEDS.find((sd) => sd.id === id)?.sellValue || 0) * n, 0);
  const sellOne = (id: string) => {
    const def = SEEDS.find((sd) => sd.id === id)!;
    if (!s.inventory[id]) return;
    store.state.inventory[id] -= 1;
    if (store.state.inventory[id] <= 0) {
      delete store.state.inventory[id];
      const hIdx = store.state.hotbar.indexOf(id);
      if (hIdx >= 0 && !s.inventory[id]) store.state.hotbar[hIdx] = null;
    }
    store.addCoins(def.sellValue);
    store.addMission('sell', 1);
    sfx.buy();
    store.refreshLeaderboard();
  };
  return (
    <div>
      <Title color="#fb923c">💰 Sell Crops</Title>
      {entries.length === 0 && <div className="text-white/60 italic py-6 text-center">No crops to sell. Harvest some first!</div>}
      <div className="flex flex-col gap-2">
        {entries.map(([id, n]) => {
          const def = SEEDS.find((sd) => sd.id === id)!;
          return (
            <div key={id} className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/20">
              <span className="text-2xl">{def.emoji}</span>
              <div className="flex-1 text-white font-bold text-sm">{def.name} <span className="text-white/50">x{n}</span></div>
              <div className="text-green-300 font-bold text-sm">{def.sellValue}$ each</div>
              <button onClick={() => sellOne(id)} className="px-3 py-1 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer">SELL 1</button>
            </div>
          );
        })}
      </div>
      <button
        onClick={() => { const t = store.sellAll(); if (t > 0) sfx.reward(); force((n) => n + 1); }}
        disabled={total === 0}
        className={`mt-3 w-full py-2.5 rounded-xl font-extrabold ${total > 0 ? 'bg-green-500 hover:bg-green-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}
      >
        SELL ALL ({total}$)
      </button>
    </div>
  );
}

const WATER_COST = [0, 250, 800];
const SPRINKLER_COST = 1200;

function UtilityShop() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  const upgradeCan = () => {
    const cost = WATER_COST[s.wateringCanLevel];
    if (!cost || s.coins < cost) { sfx.error(); return; }
    store.addCoins(-cost);
    store.state.wateringCanLevel += 1;
    sfx.buy();
    force((n) => n + 1);
  };
  const buySprinkler = () => {
    if (s.coins < SPRINKLER_COST) { sfx.error(); return; }
    store.addCoins(-SPRINKLER_COST);
    store.state.sprinklers += 1;
    window.dispatchEvent(new CustomEvent('bloomgrow-sprinkler'));
    sfx.buy();
    force((n) => n + 1);
  };
  const buyEgg = () => {
    if (s.coins < 750) { sfx.error(); return; }
    store.addCoins(-750);
    window.dispatchEvent(new CustomEvent('bloomgrow-hatch'));
    force((n) => n + 1);
  };
  const buyOrEquipSkin = (item: (typeof COSMETICS)[number]) => {
    const owned = s.ownedCosmetics.includes(item.id);
    if (!owned && !store.buyCosmetic(item)) { sfx.error(); return; }
    const kind = item.kind === 'can_skin' ? 'canSkin' : item.kind;
    const current = item.kind === 'hat' ? s.hat : item.kind === 'trail' ? s.trail : s.canSkin;
    store.equipCosmetic(kind, current === item.id ? null : item.id);
    window.dispatchEvent(new CustomEvent('bloomgrow-cosmetic'));
    sfx.reward();
    force((n) => n + 1);
  };
  const buyShovel = () => {
    if (s.hasShovel) return;
    if (s.coins < SHOVEL_PRICE) { sfx.error(); return; }
    store.addCoins(-SHOVEL_PRICE);
    store.state.hasShovel = true;
    const free = store.state.hotbar.findIndex((x) => !x);
    if (free >= 0) store.assignSlot(free, 'shovel');
    store.scheduleSave();
    store.notifyPublic();
    sfx.reward();
    force((n) => n + 1);
  };
  return (
    <div>
      <Title color="#38bdf8">💧 Water & Gear Shop</Title>
      <div className="flex flex-col gap-3">
        <div className="p-3 rounded-xl bg-white/5 border border-amber-400/40 flex items-center gap-3">
          <span className="text-3xl">🪏</span>
          <div className="flex-1">
            <div className="text-white font-bold">Shovel</div>
            <div className="text-white/60 text-xs">Equip in hotbar, use on a planted crop to Move it (keeps growth + mutation) or Dig it up</div>
          </div>
          {s.hasShovel ? <span className="text-green-400 font-bold text-sm">OWNED</span> : (
            <button onClick={buyShovel} className={`px-3 py-1.5 rounded-lg font-bold text-sm ${s.coins >= SHOVEL_PRICE ? 'bg-amber-500 hover:bg-amber-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}>
              {SHOVEL_PRICE}$
            </button>
          )}
        </div>
        <div className="p-3 rounded-xl bg-white/5 border border-white/20 flex items-center gap-3">
          <span className="text-3xl">🪣</span>
          <div className="flex-1">
            <div className="text-white font-bold">Watering Can · Level {s.wateringCanLevel}</div>
            <div className="text-white/60 text-xs">{['', 'Waters 1 plot', 'Waters 3 plots at once', 'Waters ALL plots at once'][s.wateringCanLevel]}</div>
          </div>
          {s.wateringCanLevel < 3 ? (
            <button onClick={upgradeCan} className={`px-3 py-1.5 rounded-lg font-bold text-sm ${s.coins >= WATER_COST[s.wateringCanLevel] ? 'bg-sky-500 hover:bg-sky-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}>
              {WATER_COST[s.wateringCanLevel]}$
            </button>
          ) : <span className="text-green-400 font-bold text-sm">MAX</span>}
        </div>
        <div className="p-3 rounded-xl bg-white/5 border border-white/20 flex items-center gap-3">
          <span className="text-3xl">⛲</span>
          <div className="flex-1">
            <div className="text-white font-bold">Auto-Sprinkler</div>
            <div className="text-white/60 text-xs">Spins and sprays water particles over nearby crops (owned: {s.sprinklers})</div>
          </div>
          <button onClick={buySprinkler} className={`px-3 py-1.5 rounded-lg font-bold text-sm ${s.coins >= SPRINKLER_COST ? 'bg-sky-500 hover:bg-sky-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}>
            {SPRINKLER_COST}$
          </button>
        </div>
        <div className="p-3 rounded-xl bg-white/5 border border-pink-400/40 flex items-center gap-3">
          <span className="text-3xl">🥚</span>
          <div className="flex-1">
            <div className="text-white font-bold">Egg Incubator</div>
            <div className="text-white/60 text-xs">Hatch a random mutation pet (Bee, Fox, or Dragonfly)</div>
          </div>
          <button onClick={buyEgg} className={`px-3 py-1.5 rounded-lg font-bold text-sm ${s.coins >= 750 ? 'bg-pink-500 hover:bg-pink-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}>
            750$
          </button>
        </div>
        <div className="p-3 rounded-xl bg-white/5 border border-white/20">
          <div className="text-white font-bold text-sm mb-1">Your Pets</div>
          {s.pets.length === 0 ? <div className="text-white/50 text-xs italic">No pets yet — hatch an egg!</div> : (
            <div className="flex flex-wrap gap-2">
              {s.pets.map((p, i) => (
                <span key={i} className="px-2 py-1 rounded-lg bg-pink-500/30 border border-pink-300/40 text-pink-200 text-xs font-bold">
                  {PETS[p].name} · {PETS[p].boostLabel}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="p-3 rounded-xl bg-white/5 border border-pink-400/40">
          <div className="text-pink-200 font-extrabold text-sm mb-2">✨ Skin Shop · Gems Only</div>
          <div className="grid grid-cols-2 gap-2">
            {COSMETICS.map((item) => {
              const owned = s.ownedCosmetics.includes(item.id);
              const equipped = item.kind === 'hat' ? s.hat === item.id : item.kind === 'trail' ? s.trail === item.id : s.canSkin === item.id;
              return (
                <button key={item.id} onClick={() => buyOrEquipSkin(item)} className="p-2 rounded-lg bg-black/25 border border-white/10 text-left">
                  <div className="text-white font-bold text-xs">{item.emoji} {item.name}</div>
                  <div className="text-pink-200 text-xs font-bold">{equipped ? 'EQUIPPED · click to unequip' : owned ? 'OWNED · click to equip' : item.price + ' 💎'}</div>
                </button>
              );
            })}
          </div>
          <div className="text-white/50 text-[10px] mt-2">Coins are for seeds, gear and land. Gems are only for cosmetic skins.</div>
        </div>
      </div>
    </div>
  );
}

function Backpack() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  const entries = Object.entries(s.inventory);
  const assign = (id: string) => {
    const existing = store.state.hotbar.indexOf(id);
    if (existing >= 0) { store.selectSlot(existing); return; }
    const preferred = store.state.hotbarSelected;
    if (!store.state.hotbar[preferred]) store.assignSlot(preferred, id);
    else {
      const free = store.state.hotbar.findIndex((x) => !x);
      store.assignSlot(free >= 0 ? free : preferred, id);
    }
    force((n) => n + 1);
  };
  return (
    <div>
      <Title color="#7dd3fc">🎒 Backpack</Title>
      {entries.length === 0 ? <div className="text-white/60 italic text-center py-6">Empty. Buy seeds and harvest crops!</div> : (
        <div className="grid grid-cols-2 gap-2">
          {entries.map(([id, n]) => {
            const def = SEEDS.find((sd) => sd.id === id);
            if (!def) return null;
            const inSlot = store.state.hotbar.indexOf(id);
            return (
              <button key={id} onClick={() => assign(id)} className="flex items-center gap-2 p-2.5 rounded-xl bg-white/5 border border-white/20 hover:bg-white/15 cursor-pointer text-left">
                <span className="text-2xl">{def.emoji}</span>
                <div className="flex-1">
                  <div className="text-white font-bold text-sm">{def.name} x{n}</div>
                  <div className="text-white/50 text-[10px]">{inSlot >= 0 ? `Hotbar slot ${inSlot + 1}` : 'Click to equip'}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EggView({ onHatch }: { onHatch: (p: PetType | null, eggType?: EggType) => void }) {
  const [selected, setSelected] = useState<EggType>('Common');
  const egg = EGG_TYPES.find((e) => e.type === selected)!;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const readyAt = store.state.eggReadyAt;
  const ready = readyAt <= now;
  const remain = Math.max(0, Math.ceil((readyAt - now) / 1000));
  return (
    <div className="text-center">
      <Title color="#f0abfc">🥚 Pet Egg Hatchery</Title>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 my-4">{EGG_TYPES.map((item) => <button key={item.type} onClick={() => setSelected(item.type)} className={`rounded-xl p-3 border-2 text-left ${selected === item.type ? 'border-white bg-white/15' : 'border-white/10 bg-black/20'}`}><div className="text-2xl">{item.emoji}</div><div className="font-extrabold text-sm" style={{ color: item.color }}>{item.type}</div><div className="text-white/70 text-xs">{item.price.toLocaleString()} coins</div><div className="text-white/50 text-[10px] mt-1">{item.chances}</div></button>)}</div>
      <div className="text-6xl my-3" style={{ filter: ready ? `drop-shadow(0 0 20px ${egg.color})` : 'grayscale(1) opacity(0.4)' }}>{egg.emoji}</div>
      <div className="text-white/70 text-xs mb-3">Possible pets: {egg.pets.map((p) => PETS[p].name).join(' / ')}</div>
      {ready ? (
        <button
          onClick={() => onHatch(null, selected)}
          className="px-8 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-500 text-white font-extrabold text-lg cursor-pointer hover:brightness-110 shadow-lg"
        >
          HATCH {egg.type.toUpperCase()} · {egg.price.toLocaleString()} COINS
        </button>
      ) : (
        <div className="text-white/70 font-bold">
          Recharging... {Math.floor(remain / 60)}:{String(remain % 60).padStart(2, '0')}
        </div>
      )}
      <p className="text-white/50 text-xs mt-4">Choose an egg tier to see its pets and hatch chances. Higher tiers cost more and unlock rarer pets.</p>
    </div>
  );
}
