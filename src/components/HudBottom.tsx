import { useEffect, useState } from 'react';
import { store } from '../game/store';
import { SEED_BY_ID, filterProfanity, type PetType } from '../game/config';
import { supabase } from '../game/db';

export function Hotbar({ onBackpack }: { onBackpack: () => void }) {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-end gap-1.5">
      {s.hotbar.map((id, i) => {
        const def = id ? SEED_BY_ID[id] : null;
        const count = id ? s.inventory[id] || 0 : 0;
        const selected = s.hotbarSelected === i;
        return (
          <button
            key={i}
            onClick={() => store.selectSlot(i)}
            className={`relative w-14 h-14 rounded-lg border-2 flex flex-col items-center justify-center cursor-pointer transition-all ${
              selected ? 'border-yellow-300 bg-yellow-400/30 -translate-y-1 shadow-[0_0_12px_rgba(253,224,71,0.6)]' : 'border-white/40 bg-black/50 hover:bg-black/70'
            }`}
          >
            <span className="absolute top-0 left-1 text-[9px] text-white/60 font-bold">{i + 1}</span>
            {def ? <span className="text-2xl">{def.emoji}</span> : <span className="text-white/30 text-xl">·</span>}
            {def && <span className="absolute bottom-0 right-1 text-[10px] text-white font-bold">[x{count}]</span>}
          </button>
        );
      })}
      <button
        onClick={onBackpack}
        className="w-14 h-14 rounded-lg border-2 border-sky-300/70 bg-sky-500/30 hover:bg-sky-500/50 flex flex-col items-center justify-center cursor-pointer transition-all hover:-translate-y-1"
      >
        <span className="text-2xl">🎒</span>
        <span className="text-[9px] text-sky-200 font-bold">B</span>
      </button>
    </div>
  );
}

export function ChatBox() {
  const [open, setOpen] = useState(store.chatOpen);
  const [msgs, setMsgs] = useState(store.chatMessages);
  const [text, setText] = useState('');
  useEffect(() => store.subscribe(() => setOpen(store.chatOpen)), []);
  useEffect(() => store.onChat(() => setMsgs([...store.chatMessages])), []);
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const { data, error } = await supabase
          .from('chat_messages')
          .select('name, text, created_at')
          .order('created_at', { ascending: false })
          .limit(20);
        if (error || !alive || !data) return;
        const server = data.reverse().filter((m) => !msgs.some((x) => x.name === m.name && x.text === m.text));
        for (const m of server) {
          if (m.name !== store.state.name) store.pushChat(m.name, m.text);
        }
      } catch { /* offline: local chat only */ }
    };
    void poll();
    const t = setInterval(() => void poll(), 5000);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && store.chatOpen) {
        store.chatOpen = false;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!open) return null;
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    const filtered = filterProfanity(t);
    store.pushChat(store.state.name, filtered);
    setText('');
    try {
      await supabase.from('chat_messages').insert({ name: store.state.name, text: filtered });
    } catch { /* local-only fallback */ }
  };
  return (
    <div className="absolute bottom-24 left-3 z-30 w-80 pointer-events-auto">
      <div className="rounded-lg bg-black/60 border border-white/20 p-2 h-56 flex flex-col">
        <div className="text-[10px] text-white/50 font-bold uppercase mb-1">Server Chat</div>
        <div className="flex-1 overflow-y-auto flex flex-col gap-1 text-xs pr-1">
          {msgs.length === 0 && <div className="text-white/40 italic">No messages yet. Say hi!</div>}
          {msgs.map((m, i) => (
            <div key={i} className="text-white/90">
              <span className={m.admin ? 'text-red-400 font-bold' : 'text-sky-300 font-bold'}>{m.name}: </span>
              <span>{m.text}</span>
            </div>
          ))}
        </div>
        <div className="flex gap-1 mt-1">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void send(); e.stopPropagation(); }}
            placeholder="Type a message..."
            maxLength={120}
            className="flex-1 rounded bg-black/50 border border-white/20 px-2 py-1 text-xs text-white placeholder-white/30 outline-none focus:border-sky-400"
          />
          <button onClick={() => void send()} className="px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold cursor-pointer">Send</button>
        </div>
      </div>
    </div>
  );
}

export function InteractionPrompt({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
      <div className="px-4 py-1.5 rounded-full bg-black/70 border border-white/30 text-white text-sm font-bold animate-pulse">
        {label}
      </div>
    </div>
  );
}

export function MissionToast() {
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => {
      if (store.banner?.text.includes('MISSION')) {
        setToast(store.banner.text);
        setTimeout(() => setToast(null), 3500);
      }
    }, 1000);
    return () => clearInterval(t);
  }, []);
  if (!toast) return null;
  return (
    <div className="absolute top-1/3 left-1/2 -translate-x-1/2 z-40 px-6 py-3 rounded-xl bg-green-500 border-2 border-green-300 text-white font-extrabold shadow-2xl animate-bounce">
      {toast}
    </div>
  );
}

export function AnnouncementBanner() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => setMsg(store.announcement), 500);
    return () => clearInterval(t);
  }, []);
  if (!msg) return null;
  return (
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-40 px-8 py-4 rounded-2xl bg-red-600/95 border-4 border-red-300 text-white font-extrabold text-xl text-center shadow-2xl max-w-md">
      📢 {msg}
    </div>
  );
}

export function KickedOverlay() {
  const [banned, setBanned] = useState(store.banned || store.kicked);
  useEffect(() => {
    const t = setInterval(() => setBanned(store.banned || store.kicked), 500);
    return () => clearInterval(t);
  }, []);
  if (!banned) return null;
  return (
    <div className="absolute inset-0 z-50 bg-black/90 flex flex-col items-center justify-center gap-4">
      <div className="text-6xl">🚫</div>
      <div className="text-white font-extrabold text-2xl">{store.banned ? 'You were banned from this server' : 'You were kicked from this server'}</div>
      <button
        onClick={() => window.location.reload()}
        className="px-6 py-2 rounded-xl bg-white text-black font-bold cursor-pointer hover:bg-gray-200"
      >
        Rejoin
      </button>
    </div>
  );
}

export function NamePrompt({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState(store.state.name);
  return (
    <div className="absolute inset-0 z-50 bg-gradient-to-b from-green-600 to-emerald-900 flex flex-col items-center justify-center gap-6">
      <div className="text-center">
        <h1 className="text-6xl font-extrabold text-white" style={{ textShadow: '0 4px 0 #166534, 0 0 30px rgba(255,255,255,0.4)' }}>🌱 BloomGrow.io</h1>
        <p className="text-green-200 font-semibold mt-2">Grow · Mutate · Hatch · Trade</p>
      </div>
      <div className="flex flex-col gap-3 items-center bg-black/30 p-6 rounded-2xl border border-white/20">
        <label className="text-white font-bold text-sm">Choose your farmer name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 14))}
          className="px-4 py-2 rounded-xl bg-black/40 border-2 border-white/30 text-white text-center font-bold outline-none focus:border-yellow-300"
        />
        <button
          onClick={() => {
            if (!name.trim()) return;
            store.state.name = name.trim();
            localStorage.setItem('bloomgrow_name', name.trim());
            store.refreshLeaderboard();
            onDone();
          }}
          className="px-8 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-green-900 font-extrabold text-lg shadow-lg border-b-4 border-yellow-600 active:translate-y-0.5 cursor-pointer"
        >
          PLAY
        </button>
        <div className="text-white/60 text-xs text-center max-w-xs">
          WASD move · Space jump · E or click to interact · Right-drag to orbit camera
        </div>
      </div>
    </div>
  );
}
