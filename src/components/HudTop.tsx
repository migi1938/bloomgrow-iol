import { useEffect, useState } from 'react';
import { store } from '../game/store';
import { ROOM_CODE } from '../game/config';

export function EventBanner() {
  const [banner, setBanner] = useState(store.banner);
  useEffect(() => store.subscribe(() => setBanner(store.banner ? { ...store.banner } : null)), []);
  useEffect(() => {
    const t = setInterval(() => {
      if (store.banner) setBanner(store.banner ? { ...store.banner } : null);
    }, 500);
    return () => clearInterval(t);
  }, []);
  if (!banner) return null;
  const remain = Math.max(0, Math.ceil((banner.until - Date.now()) / 1000));
  if (remain <= 0 && banner.until < Date.now()) return null;
  const mm = Math.floor(remain / 60);
  const ss = String(remain % 60).padStart(2, '0');
  return (
    <div
      className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-30 px-6 py-2 rounded-lg font-extrabold text-white text-center shadow-2xl"
      style={{
        background: `linear-gradient(90deg, ${banner.color}, ${banner.color}cc, ${banner.color})`,
        textShadow: '0 0 10px rgba(255,255,255,0.8), 0 2px 4px rgba(0,0,0,0.6)',
        boxShadow: `0 0 24px ${banner.color}, inset 0 0 12px rgba(255,255,255,0.3)`,
        border: '3px solid rgba(255,255,255,0.7)',
        fontSize: '15px',
        letterSpacing: '0.5px',
      }}
    >
      {banner.text} {remain > 0 ? `ENDING IN ${mm}:${ss}` : ''}
    </div>
  );
}

interface TeleportProps {
  onTeleport: (dest: 'seeds' | 'garden' | 'sell' | 'pets' | 'water') => void;
}

export function QuickTeleports({ onTeleport }: TeleportProps) {
  const btn = 'px-6 py-2.5 rounded-xl font-extrabold text-white text-sm tracking-wider shadow-lg border-b-4 active:translate-y-0.5 active:border-b-2 transition-all hover:brightness-110 cursor-pointer';
  return (
    <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 flex flex-wrap justify-center gap-2 px-2 max-w-full">
      <button onClick={() => onTeleport('seeds')} className={`${btn}`} style={{ background: '#8b5cf6', borderColor: '#6d28d9' }}>SEEDS</button>
      <button onClick={() => onTeleport('garden')} className={`${btn}`} style={{ background: '#ec4899', borderColor: '#be185d' }}>GARDEN</button>
      <button onClick={() => onTeleport('sell')} className={`${btn}`} style={{ background: '#f97316', borderColor: '#c2410c' }}>SELL</button>
      <button onClick={() => onTeleport('pets')} className={`${btn}`} style={{ background: '#db2777', borderColor: '#9d174d' }}>PETS</button>
      <button onClick={() => onTeleport('water')} className={`${btn}`} style={{ background: '#0891b2', borderColor: '#155e75' }}>WATER</button>
    </div>
  );
}

export function TopLeft({ onMenu, onChatToggle, onMute, muted, mission }: {
  onMenu: () => void; onChatToggle: () => void; onMute: () => void; muted: boolean;
  mission: { desc: string; count: number; target: number };
}) {
  const [copied, setCopied] = useState(false);
  const iconBtn = 'w-9 h-9 rounded-lg bg-black/50 hover:bg-black/70 border border-white/20 flex items-center justify-center text-white cursor-pointer transition-all hover:scale-105';
  return (
    <div className="absolute top-3 left-3 z-30 flex flex-col gap-2 items-start">
      <div className="flex gap-2">
        <button onClick={onMenu} className={iconBtn} title="Menu">☰</button>
        <button onClick={onChatToggle} className={iconBtn} title="Chat">💬</button>
        <button onClick={onMute} className={iconBtn} title="Mute">{muted ? '🔇' : '🔊'}</button>
      </div>
      <button
        onClick={() => {
          navigator.clipboard?.writeText(ROOM_CODE).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="px-3 py-1.5 rounded-lg bg-black/55 hover:bg-black/75 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
      >
        🏠 Your Room: <span className="text-yellow-300">{ROOM_CODE}</span>
        <span className="text-[10px] opacity-70">{copied ? 'COPIED!' : '📋'}</span>
      </button>
      <div className="px-3 py-1.5 rounded-lg bg-black/55 hover:bg-black/75 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all">
        🎯 {mission.desc} ({mission.count}/{mission.target})
      </div>
    </div>
  );
}

export function BottomLeft({ coins, boost }: { coins: number; boost: number }) {
  return (
    <div className="absolute bottom-3 left-3 z-30 flex flex-col items-start gap-1.5">
      <div className="px-3 py-1 rounded-lg bg-black/50 border border-white/20 text-sm">
        <span className="text-white/80 font-semibold">👥 Friend Boost </span>
        <span className="text-green-400 font-extrabold">+{boost}%</span>
      </div>
      <div className="flex items-center gap-2" style={{ textShadow: '0 2px 6px rgba(0,0,0,0.8)' }}>
        <span className="text-3xl">🪙</span>
        <span className="text-white font-extrabold text-3xl">{coins}$</span>
      </div>
    </div>
  );
}

export function TopRight({ gems, leaderboard }: { gems: number; leaderboard: { name: string; coins: number; you?: boolean }[] }) {
  return (
    <div className="absolute top-3 right-3 z-30 flex flex-col items-end gap-2">
      <div className="px-3 py-1.5 rounded-xl bg-black/55 border border-pink-400/50 flex items-center gap-2">
        <span className="text-lg">💎</span>
        <span className="text-pink-300 font-extrabold text-lg">{gems}</span>
        <span className="text-white/70 font-bold">+</span>
      </div>
      <div className="rounded-xl bg-black/40 border border-white/15 overflow-hidden w-52">
        <table className="w-full text-xs">
          <tbody>
            {leaderboard.map((p, i) => (
              <tr key={p.name + i} className={p.you ? 'bg-yellow-400/20' : ''}>
                <td className={`px-3 py-0.5 font-semibold truncate ${p.you ? 'text-yellow-300' : 'text-white/90'}`}>
                  {i === 0 ? '👑 ' : ''}{p.name}{p.you ? ' (You)' : ''}
                </td>
                <td className="px-3 py-0.5 text-right text-green-300 font-bold">{p.coins}$</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
