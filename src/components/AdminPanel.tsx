import { useEffect, useRef, useState } from 'react';
import { store } from '../game/store';
import { ADMIN_LOCK_MINUTES, ADMIN_MAX_ATTEMPTS, SEEDS, PETS, RARITY_COLORS, type PetType } from '../game/config';
import { sfx } from '../game/audio';
import {
  listServers, pushServerEvent, addModerator, removeModerator, listModerators,
  setMaintenance, setShutdown, getShutdown,
  type ServerRow, verifyAdminSecret,
} from '../game/social';

export interface AdminActions {
  triggerWeather: (kind: 'meteor' | 'storm' | 'admin' | 'acid' | 'rainbow', label: string, durSec: number) => void;
  grantCoins: (n: number) => void;
  grantGems: (n: number) => void;
  grantShovel: () => void;
  grantSuperCan: () => void;
  grantSeed: (id: string) => void;
  grantMythic: () => void;
  grantPet: (p: PetType) => void;
  grantChiChi: (playerName: string) => Promise<void>;
  spawnEgg: () => void;
  instantGrow: () => void;
  forceRestock: () => void;
  announce: (msg: string) => void;
  kick: (name: string) => void;
  ban: (name: string) => void;
  unban: (name: string) => void;
}

const LOCK_KEY = 'bloomgrow_admin_lock';

type Tab = 'main' | 'servers' | 'mods' | 'update';

export function AdminPanel({ actions, onClose, initialTab = 'main' }: { actions: AdminActions; onClose: () => void; initialTab?: Tab }) {
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>(initialTab);
  const [lockedUntil, setLockedUntil] = useState<number | null>(() => {
    const v = Number(localStorage.getItem(LOCK_KEY) || 0);
    return v > Date.now() ? v : null;
  });
  const [now, setNow] = useState(Date.now());
  const [announceMsg, setAnnounceMsg] = useState('');
  const [kickName, setKickName] = useState('');
  const [banName, setBanName] = useState('');
  const [unbanName, setUnbanName] = useState('');
  const [target, setTarget] = useState<'current' | 'all' | string>('current');
  const [abuseKind, setAbuseKind] = useState<'admin' | 'meteor' | 'storm' | 'acid' | 'rainbow'>('admin');
  const [abuseDur, setAbuseDur] = useState(45);
  const [abuseEndsAt, setAbuseEndsAt] = useState<number | null>(null);
  const [activeEventScope, setActiveEventScope] = useState<string | null>(store.state.room);
  const [chiChiPlayer, setChiChiPlayer] = useState('');
  const [servers, setServers] = useState<ServerRow[]>([]);
  const [mods, setMods] = useState<string[]>([]);
  const [newMod, setNewMod] = useState('');
  const [shutCountdown, setShutCountdown] = useState<number | null>(null);
  const [maintMsg, setMaintMsg] = useState('');
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    void listServers().then(setServers);
    void listModerators().then(setMods);
    void getShutdown().then((at) => {
      if (at) {
        const remain = Math.ceil((new Date(at).getTime() - Date.now()) / 1000);
        if (remain > 0) setShutCountdown(remain);
      }
    });
  }, []);

  const addLog = (s: string) => setLog((l) => [s, ...l].slice(0, 8));
  const scopeRoom = (): string | null => {
    if (target === 'all') return null;
    if (target === 'current') return store.state.room;
    return target;
  };

  const eventLabels: Record<'admin' | 'meteor' | 'storm' | 'acid' | 'rainbow', string> = {
    admin: 'ADMIN ABUSE',
    meteor: 'METEOR SHOWER',
    storm: 'SUPERCELL THUNDERSTORM',
    acid: 'ACID RAIN',
    rainbow: 'RAINBOW BLOOM',
  };

  const startEvent = async (kind: 'admin' | 'meteor' | 'storm' | 'acid' | 'rainbow') => {
    const duration = Math.max(10, Math.min(300, abuseDur || 60));
    const label = `${eventLabels[kind]} EVENT HAPPENING NOW!`;
    actions.triggerWeather(kind, label, duration);
    setAbuseKind(kind);
    setAbuseEndsAt(Date.now() + duration * 1000);
    const destination = scopeRoom();
    setActiveEventScope(destination);
    await pushServerEvent('weather', { kind, label, dur: duration }, destination);
    addLog(`${eventLabels[kind]} started · ${duration}s · ${target === 'all' ? 'ALL SERVERS' : target === 'current' ? 'current server' : target}`);
  };

  const stopEvent = async () => {
    actions.triggerWeather('meteor', '', 0);
    setAbuseEndsAt(null);
    await pushServerEvent('weather', { kind: 'meteor', label: '', dur: 0 }, activeEventScope);
    addLog('Live event stopped');
  };

  useEffect(() => {
    if (!abuseEndsAt || now < abuseEndsAt) return;
    actions.triggerWeather('meteor', '', 0);
    setAbuseEndsAt(null);
    void pushServerEvent('weather', { kind: 'meteor', label: '', dur: 0 }, activeEventScope);
    addLog('Event timer finished · weather cleared');
  }, [now, abuseEndsAt, activeEventScope]);

  const tryUnlock = async () => {
    if (lockedUntil && lockedUntil > now) return;
    const accepted = await verifyAdminSecret(pw);
    if (accepted) {
      setAuthed(true);
      setError('');
      localStorage.removeItem(LOCK_KEY);
      sessionStorage.removeItem('admin_fails');
      sfx.reward();
    } else {
      const fails = Number(sessionStorage.getItem('admin_fails') || 0) + 1;
      sessionStorage.setItem('admin_fails', String(fails));
      if (fails >= ADMIN_MAX_ATTEMPTS) {
        const until = Date.now() + ADMIN_LOCK_MINUTES * 60 * 1000;
        localStorage.setItem(LOCK_KEY, String(until));
        setLockedUntil(until);
        sessionStorage.removeItem('admin_fails');
        setError(`Too many attempts. Locked for ${ADMIN_LOCK_MINUTES} minutes.`);
      } else {
        setError(`Owner key not accepted. ${ADMIN_MAX_ATTEMPTS - fails} attempts left.`);
      }
      sfx.error();
    }
    setPw('');
  };

  if (!authed) {
    const locked = lockedUntil && lockedUntil > now;
    return (
      <div className="absolute inset-0 z-[60] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3" onClick={onClose}>
        <div className="bg-slate-900 border-2 border-red-500/60 rounded-2xl p-6 w-80 shadow-2xl" onClick={(e) => e.stopPropagation()}>
          <div className="text-red-400 font-extrabold text-lg mb-2">🔒 Owner Access</div>
          {locked ? (
            <div className="text-white/80 text-sm">Locked. Try again in {Math.ceil((lockedUntil! - now) / 1000)}s</div>
          ) : (
            <>
              <input
                autoFocus
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') tryUnlock(); }}
                placeholder="Password"
                className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-sm outline-none focus:border-red-400"
              />
              {error && <div className="text-red-400 text-xs mt-2 font-bold">{error}</div>}
              <button onClick={tryUnlock} className="mt-3 w-full py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-sm cursor-pointer">Unlock</button>
            </>
          )}
          <button onClick={onClose} className="mt-2 w-full py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-xs cursor-pointer">Close</button>
        </div>
      </div>
    );
  }

  const btn = 'px-3 py-2.5 rounded-xl font-extrabold text-xs cursor-pointer transition-all hover:brightness-110 hover:-translate-y-0.5 active:translate-y-0 text-white shadow-lg shadow-black/20';
  const tabBtn = (t: Tab, label: string) => (
    <button onClick={() => setTab(t)} className={`px-3 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer border transition-all ${tab === t ? 'bg-cyan-400/15 border-cyan-300/50 text-cyan-100 shadow-lg shadow-cyan-950/40' : 'bg-white/[0.04] border-white/10 text-white/55 hover:bg-white/10 hover:text-white'}`}>{label}</button>
  );

  return (
    <div className="absolute inset-0 z-[60] bg-slate-950/85 backdrop-blur-xl flex items-center justify-center p-2 sm:p-4" onClick={onClose}>
      <div className="bg-gradient-to-br from-[#101a2c] via-[#0b1220] to-[#111827] border border-cyan-300/20 rounded-3xl p-4 sm:p-6 w-[980px] max-w-[98vw] max-h-[94vh] overflow-y-auto shadow-[0_30px_120px_rgba(0,0,0,0.8)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4 rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:p-4">
          <div><div className="text-cyan-100 font-black text-xl sm:text-2xl tracking-tight">🌱 BLOOMGROW · ADMIN HQ</div><div className="text-white/45 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Owner operations console · {store.state.name} · Room {store.state.room}</div><div className="flex items-center gap-2 mt-2"><span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" /><span className="text-emerald-200/80 text-[9px] font-black uppercase tracking-widest">Secure owner session active</span></div></div>
          <button onClick={onClose} className="text-white/50 hover:text-white text-xl cursor-pointer">✕</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {tabBtn('main', '⚡ Controls')}
          {tabBtn('servers', '🌐 Servers')}
          {tabBtn('mods', '🛡️ Team')}
          {tabBtn('update', '🚧 System')}
        </div>

        <div className="grid grid-cols-3 gap-2 mb-5">
          <div className="rounded-2xl border border-yellow-300/20 bg-gradient-to-br from-yellow-400/[0.12] to-transparent p-3 shadow-inner"><div className="text-[9px] uppercase tracking-widest text-yellow-200/60 font-black">Your Coins</div><div className="text-yellow-100 text-xl font-black">{store.state.coins.toLocaleString()} 🪙</div></div>
          <div className="rounded-2xl border border-fuchsia-300/20 bg-gradient-to-br from-fuchsia-400/[0.12] to-transparent p-3 shadow-inner"><div className="text-[9px] uppercase tracking-widest text-fuchsia-200/60 font-black">Your Gems</div><div className="text-fuchsia-100 text-xl font-black">{store.state.gems.toLocaleString()} 💎</div></div>
          <div className="rounded-2xl border border-emerald-300/20 bg-gradient-to-br from-emerald-400/[0.12] to-transparent p-3 shadow-inner"><div className="text-[9px] uppercase tracking-widest text-emerald-200/60 font-black">Farm Plots</div><div className="text-emerald-100 text-xl font-black">{store.state.plotsUnlocked}/12 🌱</div></div>
        </div>

        {tab === 'main' && (
          <>
            <Section title="LIVE EVENT CONTROL · OWNER LAUNCH ONLY">
              <div className="col-span-2 sm:col-span-3 rounded-2xl border border-cyan-300/20 bg-gradient-to-r from-slate-950 via-indigo-950/80 to-slate-950 p-4 relative overflow-hidden">
                <div className="absolute -right-8 -top-10 w-36 h-36 rounded-full bg-fuchsia-500/10 blur-2xl" />
                <div className="relative flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-200/70 font-black">BloomGrow live operations</div>
                    <div className="text-white text-lg sm:text-xl font-black mt-1">🌎 World Event Director</div>
                    <div className="text-white/50 text-[11px] mt-1">Events stay OFF until you press launch. Choose the server and duration below.</div>
                  </div>
                  <div className="shrink-0 rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-3 py-2 text-center">
                    <div className="text-[9px] uppercase tracking-widest text-emerald-200/70 font-black">Control</div>
                    <div className="text-emerald-300 text-xs font-black">OWNER ONLY</div>
                  </div>
                </div>
              </div>
              <div className="col-span-2 sm:col-span-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {([
                  ['meteor', '☄️', 'Meteor Shower', 'Fiery meteors streak across the island', 'from-orange-500/20 to-red-950/70', 'border-orange-300/40'],
                  ['storm', '⛈️', 'Supercell Storm', 'Heavy rain and dramatic lightning', 'from-sky-500/20 to-indigo-950/70', 'border-sky-300/40'],
                  ['acid', '🧪', 'Toxic Acid Rain', 'Lime-green toxic rain takes over', 'from-lime-500/20 to-emerald-950/70', 'border-lime-300/40'],
                  ['rainbow', '🌈', 'Rainbow Bloom', 'A colorful shower fills the sky', 'from-pink-500/20 to-violet-950/70', 'border-pink-300/40'],
                  ['admin', '😈', 'ADMIN ABUSE', 'The rare owner-started chaos event', 'from-fuchsia-500/25 to-purple-950/80', 'border-fuchsia-300/50'],
                ] as const).map(([kind, emoji, name, desc, gradient, border]) => (
                  <button key={kind} onClick={() => void startEvent(kind)} className={`min-h-[112px] text-left rounded-xl border ${border} bg-gradient-to-br ${gradient} p-3 text-white hover:brightness-125 hover:-translate-y-0.5 transition-all cursor-pointer shadow-lg shadow-black/20`}>
                    <div className="text-2xl">{emoji}</div>
                    <div className="font-black text-xs mt-1">{name}</div>
                    <div className="text-[10px] leading-snug text-white/55 mt-1">{desc}</div>
                    <div className="text-[9px] uppercase tracking-widest font-black text-white/70 mt-2">Launch event →</div>
                  </button>
                ))}
              </div>
              <div className="col-span-2 sm:col-span-3 rounded-xl border border-white/10 bg-black/25 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-white/80 text-xs font-black uppercase tracking-widest">Event duration</div>
                  <div className="text-cyan-200 text-sm font-black tabular-nums">{Math.max(10, Math.min(300, abuseDur || 60))} seconds</div>
                </div>
                <input type="range" min={10} max={300} step={5} value={Math.max(10, Math.min(300, abuseDur || 60))} onChange={(e) => setAbuseDur(Number(e.target.value))} className="w-full accent-cyan-400 cursor-pointer" />
                <div className="flex justify-between text-[9px] text-white/35 font-bold"><span>10 SEC</span><span>5 MIN MAX</span></div>
              </div>
              <div className="col-span-2 sm:col-span-3 rounded-xl border border-white/10 bg-black/25 p-3">
                <div className="text-white/70 text-[10px] uppercase tracking-widest font-black mb-2">Launch destination</div>
                <div className="flex flex-wrap gap-2">
                  {(['current', 'all'] as const).map((t) => (
                    <button key={t} onClick={() => setTarget(t)} className={`px-3 py-2 rounded-lg text-[11px] font-black cursor-pointer ${target === t ? 'bg-cyan-500 text-slate-950' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>
                      {t === 'current' ? 'This server' : 'All active servers'}
                    </button>
                  ))}
                  <input value={target === 'current' || target === 'all' ? '' : target} onChange={(e) => setTarget(e.target.value.toUpperCase().slice(0, 6))} placeholder="Room code" className="flex-1 min-w-24 px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-white text-xs font-mono outline-none focus:border-cyan-300" />
                </div>
              </div>
              <div className="col-span-2 sm:col-span-3 rounded-xl border border-fuchsia-300/25 bg-fuchsia-500/[0.07] p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[9px] uppercase tracking-widest text-fuchsia-200/70 font-black">Event status</div>
                  {abuseEndsAt && abuseEndsAt > now ? (
                    <>
                      <div className="text-white font-black text-sm mt-1">{eventLabels[abuseKind]} · LIVE</div>
                      <div className="text-fuchsia-200 text-2xl font-black tabular-nums">{Math.floor((abuseEndsAt - now) / 60000)}:{String(Math.ceil((abuseEndsAt - now) / 1000) % 60).padStart(2, '0')}</div>
                    </>
                  ) : (
                    <div className="text-white/55 text-sm font-bold mt-1">No event running · World is peaceful 🌱</div>
                  )}
                </div>
                <button disabled={!abuseEndsAt || abuseEndsAt <= now} onClick={() => void stopEvent()} className={`px-4 py-2.5 rounded-xl text-xs font-black ${abuseEndsAt && abuseEndsAt > now ? 'bg-red-600 hover:bg-red-500 text-white cursor-pointer' : 'bg-white/5 text-white/25 cursor-not-allowed'}`}>⏹ STOP EVENT</button>
              </div>
            </Section>

            <Section title="Farm Controls">
              <button className={`${btn} bg-green-600`} onClick={() => { actions.instantGrow(); addLog('Instant grow all crops'); }}>⚡ Instant Grow All Crops</button>
              <button className={`${btn} bg-fuchsia-700`} onClick={() => { actions.forceRestock(); addLog('Force restocked Mythic seeds'); }}>🔄 Force Restock Mythic Seeds</button>
            </Section>

            <Section title="Item & Currency Spawner">
              <button className={`${btn} bg-yellow-600`} onClick={() => { actions.grantCoins(10000); addLog('+10,000 coins'); }}>+10,000 Coins</button>
              <button className={`${btn} bg-pink-600`} onClick={() => { actions.grantGems(500); addLog('+500 gems'); }}>+500 Gems</button>
              <button className={`${btn} bg-amber-700`} onClick={() => { actions.grantShovel(); addLog('Granted Shovel'); }}>🪏 Shovel</button>
              <button className={`${btn} bg-sky-700`} onClick={() => { actions.grantSuperCan(); addLog('Granted Super Watering Can'); }}>🪣 Super Watering Can</button>
            </Section>

            <Section title="Limited Edition Rewards">
              <div className="col-span-2 text-pink-200 text-xs">🍈 Chi Chi Fruit · Limited Edition · Admin-only gift</div>
              <input value={chiChiPlayer} onChange={(e) => setChiChiPlayer(e.target.value)} placeholder="Exact player name to receive Chi Chi Fruit" className="col-span-2 px-3 py-2 rounded-lg bg-black/50 border border-pink-300/30 text-white text-xs outline-none" />
              <button className={`${btn} bg-pink-700 col-span-2`} onClick={async () => { if (!chiChiPlayer.trim()) return; await actions.grantChiChi(chiChiPlayer.trim()); addLog(`Granted Limited Chi Chi Fruit to ${chiChiPlayer.trim()}`); setChiChiPlayer(''); }}>🍈 Give Chi Chi Fruit to Player</button>
            </Section>

            <Section title="Spawn Any Seed (all 14)">
              {SEEDS.map((sd) => (
                <button key={sd.id} className={`${btn} bg-slate-600`} style={{ boxShadow: `inset 0 0 0 1px ${RARITY_COLORS[sd.rarity]}` }} onClick={() => { actions.grantSeed(sd.id); addLog(`Granted ${sd.name}`); }}>
                  {sd.emoji} {sd.name}
                </button>
              ))}
            </Section>

            <Section title="Mutation Pets">
              {(Object.keys(PETS) as PetType[]).map((p) => (
                <button key={p} className={`${btn} bg-emerald-700`} onClick={() => { actions.grantPet(p); addLog(`Granted ${PETS[p].name}`); }}>{PETS[p].name}</button>
              ))}
            </Section>

            <Section title="Pet Hatchery">
              <button className={`${btn} bg-fuchsia-600`} onClick={async () => { actions.spawnEgg(); await pushServerEvent('egg', {}, scopeRoom()); addLog('Pet hatchery cooldown reset'); }}>🥚 Reset Pet Egg Cooldown</button>
            </Section>

            <Section title="Global Announcement">
              <div className="flex gap-2 col-span-2">
                <input
                  value={announceMsg}
                  onChange={(e) => setAnnounceMsg(e.target.value)}
                  placeholder="Message to broadcast..."
                  className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-red-400"
                />
                <button className={`${btn} bg-red-600`} onClick={async () => { if (announceMsg.trim()) { actions.announce(announceMsg.trim()); await pushServerEvent('announce', { msg: announceMsg.trim() }, scopeRoom()); addLog(`Announced: ${announceMsg.slice(0, 30)}`); setAnnounceMsg(''); } }}>Broadcast</button>
              </div>
            </Section>

            <Section title="Moderation">
              <div className="flex gap-2 col-span-2">
                <input value={kickName} onChange={(e) => setKickName(e.target.value)} placeholder="Player name to kick" className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-red-400" />
                <button className={`${btn} bg-orange-600`} onClick={async () => { if (kickName.trim()) { actions.kick(kickName.trim()); await pushServerEvent('kick', { name: kickName.trim() }, scopeRoom()); addLog(`Kicked ${kickName}`); setKickName(''); } }}>Kick</button>
              </div>
              <div className="flex gap-2 col-span-2">
                <input value={banName} onChange={(e) => setBanName(e.target.value)} placeholder="Player name to ban" className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-red-400" />
                <button className={`${btn} bg-red-700`} onClick={async () => { if (banName.trim()) { actions.ban(banName.trim()); await pushServerEvent('ban', { name: banName.trim() }, scopeRoom()); addLog(`Banned ${banName}`); setBanName(''); } }}>Ban</button>
              </div>
              <div className="flex gap-2 col-span-2">
                <input value={unbanName} onChange={(e) => setUnbanName(e.target.value)} placeholder="Player name to unban" className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-green-400" />
                <button className={`${btn} bg-green-600`} onClick={async () => { if (unbanName.trim()) { actions.unban(unbanName.trim()); await pushServerEvent('unban', { name: unbanName.trim() }, scopeRoom()); addLog(`Unbanned ${unbanName}`); setUnbanName(''); } }}>Unban</button>
              </div>
            </Section>
          </>
        )}

        {tab === 'servers' && (
          <div className="flex flex-col gap-2">
            <div className="text-white/60 text-xs font-bold uppercase">Live Server Browser / Hopper</div>
            {servers.length === 0 && <div className="text-white/40 italic text-sm text-center py-4">No active servers.</div>}
            {servers.map((srv) => (
              <div key={srv.code} className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/15">
                <span className="text-lg">🌐</span>
                <div className="flex-1">
                  <div className="text-white font-bold text-sm">{srv.name} {srv.code === store.state.room && <span className="text-green-400 text-[10px]">(YOU ARE HERE)</span>}</div>
                  <div className="text-white/50 text-xs font-mono">{srv.code} · {srv.player_count}/6</div>
                </div>
                <button
                  onClick={() => { window.dispatchEvent(new CustomEvent('bloomgrow-join-room', { detail: { code: srv.code } })); onClose(); }}
                  disabled={srv.code === store.state.room}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${srv.code === store.state.room ? 'bg-white/10 text-white/40 cursor-not-allowed' : 'bg-green-500 hover:bg-green-400 text-white cursor-pointer'}`}
                >
                  {srv.code === store.state.room ? 'CURRENT' : 'HOP'}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'mods' && (
          <div className="flex flex-col gap-2">
            <div className="text-white/60 text-xs font-bold uppercase">Manage Moderators (also Ctrl + Shift + M)</div>
            <div className="flex gap-2">
              <input value={newMod} onChange={(e) => setNewMod(e.target.value)} placeholder="Player name to grant moderator" className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-red-400" />
              <button className={`${btn} bg-emerald-600`} onClick={async () => { if (newMod.trim()) { await addModerator(newMod.trim()); setMods(await listModerators()); addLog(`Moderator: ${newMod}`); setNewMod(''); } }}>Add</button>
            </div>
            {mods.map((m) => (
              <div key={m} className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/15">
                <span>🛡️</span>
                <span className="flex-1 text-white text-sm font-bold">{m}</span>
                <button onClick={async () => { await removeModerator(m); setMods(await listModerators()); }} className="text-white/40 hover:text-red-400 text-xs cursor-pointer">Remove</button>
              </div>
            ))}
            {mods.length === 0 && <div className="text-white/40 italic text-sm text-center py-3">No moderators yet.</div>}
          </div>
        )}

        {tab === 'update' && (
          <div className="flex flex-col gap-3">
            <div className="text-white/60 text-xs font-bold uppercase">60-Second Update Shutdown</div>
            {shutCountdown != null && shutCountdown > 0 ? (
              <div className="rounded-xl bg-orange-500/20 border border-orange-400/50 p-4 text-center">
                <div className="text-orange-300 font-extrabold text-2xl">SHUTDOWN IN {shutCountdown}s</div>
                <div className="text-white/60 text-xs mt-1">All players see this countdown.</div>
              </div>
            ) : (
              <button
                className={`${btn} bg-orange-600`}
                onClick={async () => {
                  const at = new Date(Date.now() + 60000).toISOString();
                  await setShutdown(at);
                  await pushServerEvent('shutdown', { at }, null);
                  setShutCountdown(60);
                  addLog('60s shutdown started');
                }}
              >
                ⏳ Start 60-Second Shutdown Countdown
              </button>
            )}
            <div className="text-white/60 text-xs font-bold uppercase mt-2">Maintenance Mode</div>
            <div className="flex gap-2">
              <button className={`${btn} bg-yellow-600`} onClick={async () => { await setMaintenance(true, maintMsg || 'Maintenance in progress — back soon!'); await pushServerEvent('maintenance', { on: true, msg: maintMsg }, null); addLog('Maintenance ON'); }}>Enable</button>
              <button className={`${btn} bg-slate-600`} onClick={async () => { await setMaintenance(false, ''); await pushServerEvent('maintenance', { on: false }, null); addLog('Maintenance OFF'); }}>Disable</button>
              <input value={maintMsg} onChange={(e) => setMaintMsg(e.target.value)} placeholder="Maintenance message" className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-xs outline-none" />
            </div>
          </div>
        )}

        {log.length > 0 && (
          <div className="mt-4 rounded-lg bg-black/50 border border-white/10 p-2">
            <div className="text-[10px] text-white/40 uppercase font-bold mb-1">Action Log</div>
            {log.map((l, i) => <div key={i} className="text-[11px] text-green-300/80">› {l}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4 rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:p-4">
      <div className="text-[10px] uppercase tracking-[0.18em] text-white/55 font-black mb-3">{title}</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{children}</div>
    </div>
  );
}

export function WatchAdModal({ onReward, onClose }: { onReward: () => void; onClose: () => void }) {
  const [count, setCount] = useState(15);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) return;
    if (count <= 0) { setDone(true); sfx.reward(); return; }
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [count, done]);
  return (
    <div className="absolute inset-0 z-40 bg-black/70 flex items-center justify-center pointer-events-auto" onClick={onClose}>
      <div className="bg-slate-900 border-2 border-pink-400/50 rounded-2xl p-6 w-80 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-pink-300 font-extrabold text-lg mb-2">📺 Watch Ad</div>
        {!done ? (
          <>
            <div className="text-6xl my-4 animate-pulse">🎬</div>
            <div className="text-white font-bold">Reward in {count}s...</div>
            <div className="h-2 bg-black/50 rounded-full mt-3 overflow-hidden">
              <div className="h-full bg-pink-400 transition-all duration-1000" style={{ width: `${((15 - count) / 15) * 100}%` }} />
            </div>
          </>
        ) : (
          <>
            <div className="text-6xl my-4">💎</div>
            <div className="text-green-400 font-extrabold">+15 Gems earned!</div>
            <button onClick={() => { onReward(); onClose(); }} className="mt-4 w-full py-2 rounded-xl bg-green-500 hover:bg-green-400 text-white font-bold cursor-pointer">Claim</button>
          </>
        )}
        <button onClick={onClose} className="mt-2 w-full py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/60 text-xs cursor-pointer">Cancel</button>
      </div>
    </div>
  );
}

export function MissionsPanel({ onWatchAd, onClose }: { onWatchAd: () => void; onClose: () => void }) {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  return (
    <div className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center pointer-events-auto" onClick={onClose}>
      <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-2 border-yellow-400/50 rounded-2xl p-5 w-[440px] max-w-[92vw] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-2xl font-extrabold text-yellow-300 mb-1">🎯 Daily Missions</h2>
        <p className="text-white/50 text-xs mb-4">New missions every day. Complete them for Coins and Gems!</p>
        <div className="rounded-xl bg-black/40 border border-yellow-400/30 p-4">
          <div className="text-white font-bold">{s.activeMission.desc}</div>
          <div className="text-white/60 text-xs mt-1">Reward: {s.activeMission.rewardCoins}$ + {s.activeMission.rewardGems}💎</div>
          <div className="h-2 bg-black/50 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-yellow-400 to-green-400" style={{ width: `${Math.min(100, (s.missionCount / s.activeMission.target) * 100)}%` }} />
          </div>
          <div className="text-white/50 text-[10px] mt-1">{s.missionCount} / {s.activeMission.target}</div>
        </div>
        <button onClick={onWatchAd} className="mt-4 w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-500 hover:brightness-110 text-white font-extrabold cursor-pointer">
          📺 Watch Ad for +15 Gems
        </button>
        <button onClick={onClose} className="mt-2 w-full py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-xs cursor-pointer">Close</button>
      </div>
    </div>
  );
}

export function PauseMenu({ onSettings, onLobby, onClose }: { onSettings: () => void; onLobby: () => void; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-40 bg-black/60 flex items-center justify-center pointer-events-auto" onClick={onClose}>
      <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-2 border-white/30 rounded-2xl p-6 w-72 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-3xl mb-2">🌱</div>
        <div className="text-white font-extrabold text-xl mb-1">BloomGrow.io</div>
        <div className="text-white/50 text-xs mb-4">Server {store.roomCode()}</div>
        <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-green-500 hover:bg-green-400 text-white font-extrabold cursor-pointer">Return to Game</button>
        <button onClick={() => { onSettings(); }} className="mt-2 w-full py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 text-sm font-bold cursor-pointer">⚙️ Settings</button>
        <button onClick={() => { onLobby(); }} className="mt-2 w-full py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-xs cursor-pointer">Leave to Lobby</button>
      </div>
    </div>
  );
}
