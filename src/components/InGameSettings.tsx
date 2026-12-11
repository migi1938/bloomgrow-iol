import { useEffect, useState } from 'react';
import { store } from '../game/store';
import { KEY_LABELS } from '../game/cosmetics';
import { sfx } from '../game/audio';

export function InGameSettings({ onClose }: { onClose: () => void }) {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const st = store.state.settings;
  const [rebinding, setRebinding] = useState<string | null>(null);

  useEffect(() => {
    if (!rebinding) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      store.updateSettings({ keybinds: { ...st.keybinds, [rebinding]: e.code } });
      setRebinding(null);
      sfx.click();
    };
    window.addEventListener('keydown', onKey, { once: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [rebinding, st.keybinds]);

  const slider = 'w-40 accent-green-400 cursor-pointer';
  const row = 'flex items-center justify-between gap-3 py-2';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-gradient-to-b from-slate-800 to-slate-900 border-2 border-white/25 rounded-2xl p-5 w-[420px] max-w-full max-h-[85vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-extrabold text-white">⚙️ Settings</h2>
          <button onClick={onClose} className="text-white/50 hover:text-white text-xl cursor-pointer">✕</button>
        </div>
        <div className="text-white">
          <div className={row}>
            <span className="text-sm font-bold">Music Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={st.musicVol} onChange={(e) => store.updateSettings({ musicVol: Number(e.target.value) })} className={slider} />
          </div>
          <div className={row}>
            <span className="text-sm font-bold">SFX Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={st.sfxVol} onChange={(e) => store.updateSettings({ sfxVol: Number(e.target.value) })} className={slider} />
          </div>
          <div className={row}>
            <span className="text-sm font-bold">Mute All</span>
            <button onClick={() => store.updateSettings({ muted: !st.muted })} className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${st.muted ? 'bg-red-500' : 'bg-green-500'}`}>{st.muted ? 'MUTED' : 'ON'}</button>
          </div>
          <div className={row}>
            <span className="text-sm font-bold">Field of View ({st.fov}°)</span>
            <input type="range" min={60} max={110} step={1} value={st.fov} onChange={(e) => store.updateSettings({ fov: Number(e.target.value) })} className={slider} />
          </div>
          <div className={row}>
            <span className="text-sm font-bold">Graphics Quality</span>
            <div className="flex gap-1">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button key={q} onClick={() => store.updateSettings({ quality: q })} className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase cursor-pointer ${st.quality === q ? 'bg-green-500 text-white' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>{q}</button>
              ))}
            </div>
          </div>
          <div className={row}>
            <div>
              <span className="text-sm font-bold">FPS Limit</span>
              <div className="text-[10px] text-white/40">Unlimited uses as many frames as your device can render</div>
            </div>
            <div className="flex gap-1">
              {([{ value: 30, label: '30' }, { value: 60, label: '60' }, { value: 120, label: '120' }, { value: 0, label: 'MAX' }] as const).map((option) => (
                <button key={option.value} onClick={() => store.updateSettings({ fpsLimit: option.value })} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${(st.fpsLimit ?? 0) === option.value ? 'bg-cyan-500 text-slate-950' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>{option.label}</button>
              ))}
            </div>
          </div>
          <div className={row}>
            <span className="text-sm font-bold">Hide Other Pets</span>
            <button onClick={() => store.updateSettings({ hideOtherPets: !st.hideOtherPets })} className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${st.hideOtherPets ? 'bg-yellow-500 text-black' : 'bg-white/15 text-white'}`}>{st.hideOtherPets ? 'HIDDEN' : 'SHOWN'}</button>
          </div>
          <div className="mt-2">
            <div className="text-white/60 text-xs font-bold uppercase mb-1.5">Keybinds (click to rebind)</div>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(st.keybinds).map(([action, code]) => (
                <button key={action} onClick={() => setRebinding(action)} className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${rebinding === action ? 'bg-yellow-400 text-black animate-pulse' : 'bg-white/10 hover:bg-white/20 text-white'}`}>
                  <span className="text-white/70">{KEY_LABELS[action] ?? action}</span>
                  <span className="font-mono">{rebinding === action ? 'PRESS KEY...' : code}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
