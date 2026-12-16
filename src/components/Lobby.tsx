import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { store } from '../game/store';
import { filterProfanity, type PetType } from '../game/config';
import { COSMETICS } from '../game/cosmetics';
import {
  countOnline, getFriendCode, listServers, makeRoomCode,
  type FriendRow, type FriendRequestRow, type ClubRow, type ClubMemberRow, type ClubChatRow, type ServerRow,
} from '../game/social';
import {
  getFriends, getFriendStatuses, sendFriendRequest, getFriendRequests,
  acceptFriendRequest, declineFriendRequest, removeFriend,
  createClub, joinClub, leaveClub, getMyClub, getClubMembers, getClubChat, sendClubChat, claimClubChest,
} from '../game/social';
import { sfx } from '../game/audio';
import { getSignedInUser, signInWithGoogle, watchAuthChanges } from '../game/db';

export interface JoinIntent {
  mode: 'quick' | 'create' | 'join' | 'friend' | 'browser';
  code: string;
  isPublic?: boolean;
}

interface Props {
  onJoin: (intent: JoinIntent) => void;
}

type SocialTab = 'friends' | 'clubs' | 'shop' | 'missions' | 'settings' | 'servers' | 'leaderboard';

export function Lobby({ onJoin }: Props) {
  const [, force] = useState(0);
  const [name, setName] = useState(store.state.name);
  const [online, setOnline] = useState(0);
  const [tab, setTab] = useState<SocialTab | null>(null);
  const [joinCode, setJoinCode] = useState(() => localStorage.getItem('bloomgrow_invite_room') || '');
  const [newRoomCode, setNewRoomCode] = useState(makeRoomCode());
  const [newRoomPublic, setNewRoomPublic] = useState(true);
  const [copied, setCopied] = useState('');
  const [servers, setServers] = useState<ServerRow[]>([]);
  const [nameError, setNameError] = useState('');
  const [googleAccount, setGoogleAccount] = useState('');
  const [googleError, setGoogleError] = useState('');

  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);

  useEffect(() => {
    const applyAccount = (user: Awaited<ReturnType<typeof getSignedInUser>>) => {
      if (!user) {
        setGoogleAccount('');
        return;
      }
      const metadata = user.user_metadata ?? {};
      const accountName = String(metadata.full_name || metadata.name || metadata.user_name || '').trim();
      setGoogleAccount(String(user.email || accountName || 'Google account'));
      if (accountName && /^Farmer\d{4}$/.test(store.state.name)) {
        const safeName = filterProfanity(accountName.slice(0, 14));
        store.state.name = safeName;
        setName(safeName);
        localStorage.setItem('bloomgrow_name', safeName);
      }
    };
    void getSignedInUser().then(applyAccount);
    const subscription = watchAuthChanges(applyAccount);
    return () => subscription.unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    setGoogleError('');
    const result = await signInWithGoogle();
    if (!result.ok) setGoogleError(result.error || 'Google sign-in could not start.');
  };

  useEffect(() => {
    const update = async () => {
      setOnline(await countOnline());
      setServers(await listServers());
    };
    void update();
    const t = setInterval(() => void update(), 5000);
    return () => clearInterval(t);
  }, []);

  const validName = name.trim().length >= 3 && name.trim().length <= 14;
  const copy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(label);
    setTimeout(() => setCopied(''), 1500);
    sfx.click();
  };

  const startPlay = (mode: JoinIntent['mode'], code: string, isPublic = true) => {
    if (!validName) { setNameError('Name must be 3-14 characters'); sfx.error(); return; }
    store.state.name = filterProfanity(name.trim());
    localStorage.setItem('bloomgrow_name', store.state.name);
    sfx.reward();
    onJoin({ mode, code: code.toUpperCase(), isPublic });
  };

  const btn = 'w-full py-3 rounded-xl font-extrabold text-white shadow-lg border-b-4 active:translate-y-0.5 transition-all hover:brightness-110 cursor-pointer';

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-[#87d8f4]">
      <div className="fixed inset-0 pointer-events-none overflow-hidden bg-[radial-gradient(ellipse_at_50%_5%,rgba(255,255,255,.82),transparent_42%),linear-gradient(180deg,#91ddf7_0%,#c7eddb_52%,#7fbd65_100%)]">
        <div className="absolute -top-36 left-[12%] h-96 w-96 rounded-full bg-white/35 blur-3xl" />
        <div className="absolute top-1/3 right-[-8rem] h-[28rem] w-[28rem] rounded-full bg-pink-200/40 blur-3xl" />
        <div className="absolute bottom-[-12rem] left-[-5rem] h-[30rem] w-[30rem] rounded-full bg-lime-200/35 blur-3xl" />
      </div>
      <LobbyCharacter />

      {/* Premium quick-navigation bar: every tile opens the existing working lobby section. */}
      <header className="absolute top-0 left-0 right-0 z-30 px-3 pt-3 md:px-6 md:pt-5 pointer-events-none">
        <div className="mx-auto max-w-7xl flex items-center justify-between gap-3 rounded-[1.4rem] border border-white/50 bg-[#173c35]/80 px-3 py-2.5 md:px-5 shadow-[0_18px_55px_rgba(18,64,45,.28)] backdrop-blur-2xl pointer-events-auto">
          <button onClick={() => setTab(null)} className="group flex items-center gap-2.5 text-left cursor-pointer" title="Back to BloomGrow lobby">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-lime-200/50 bg-gradient-to-br from-lime-300 to-emerald-600 text-2xl shadow-lg transition-transform group-hover:rotate-[-8deg] group-hover:scale-110">🌱</span>
            <span>
              <span className="block text-lg md:text-xl font-black tracking-tight text-white [text-shadow:0_2px_8px_rgba(0,0,0,.5)]">BLOOMGROW.IO</span>
              <span className="block text-[9px] font-extrabold tracking-[.28em] text-lime-200">GROW TOGETHER</span>
            </span>
          </button>
          <nav className="flex flex-wrap items-center justify-end gap-1.5 md:gap-2">
            {([
              ['shop', '🛍️', 'SHOP'],
              ['leaderboard', '🏆', 'RANKS'],
              ['clubs', '🌿', 'CLUBS'],
              ['friends', '👥', 'FRIENDS'],
              ['servers', '🌎', 'SERVERS'],
              ['missions', '🎯', 'MISSIONS'],
              ['settings', '⚙️', 'SETTINGS'],
            ] as [SocialTab, string, string][]).map(([target, icon, label]) => (
              <button key={target} onClick={() => setTab(target)} className="group flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-[10px] md:text-xs font-black tracking-wide text-white shadow-md transition-all hover:-translate-y-0.5 hover:border-lime-200/70 hover:bg-lime-400/25 hover:shadow-[0_5px_22px_rgba(132,204,22,.22)] active:translate-y-0">
                <span className="text-base transition-transform group-hover:scale-125">{icon}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </nav>
        </div>
      </header>

      <div className="relative z-10 min-h-full flex flex-col md:flex-row items-stretch md:items-end justify-between gap-8 py-24 pb-8 px-4 md:px-10 lg:px-16">
      <div className="absolute right-4 top-20 z-20 rounded-2xl border border-white/60 bg-[#173c35]/75 px-4 py-2.5 text-right shadow-[0_12px_35px_rgba(18,64,45,.25)] backdrop-blur-xl">
        <div className="text-[10px] font-black uppercase tracking-widest text-sky-100">Your Farmer</div>
        <div className="text-base font-black text-white">{name || store.state.name}</div>
        <div className="text-[10px] font-bold text-yellow-200">{googleAccount ? 'GOOGLE ACCOUNT CONNECTED' : 'GUEST FARMER'}</div>
      </div>
        <div className="text-left mb-4 max-w-xl rounded-[2rem] border border-white/55 bg-[#174b3b]/65 backdrop-blur-xl px-6 py-5 md:px-8 md:py-7 shadow-[0_24px_70px_rgba(17,65,43,.25)]">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-100/50 bg-amber-50/20 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.28em] text-amber-50 shadow-lg backdrop-blur-md">
            <span>✦</span> Welcome to the Bloom Valley <span>✦</span>
          </div>
          <h1 className="text-5xl md:text-7xl lg:text-8xl font-black text-white tracking-tight drop-shadow-[0_6px_0_rgba(25,91,53,.72)]" style={{ textShadow: '0 5px 0 #166534, 0 0 45px rgba(255,255,255,.35)' }}>
            BloomGrow<span className="text-amber-200">.io</span>
          </h1>
          <p className="mt-2 max-w-lg text-sm md:text-lg font-semibold leading-relaxed text-white/90 drop-shadow-[0_2px_5px_rgba(20,65,42,.8)]">
            Plant a little dream. Grow a legendary garden. Make memories with friends.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-100/40 bg-[#123d31]/65 px-4 py-2 shadow-lg backdrop-blur-md">
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime-300 opacity-70" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-lime-300" /></span>
            <span className="text-lime-100 font-extrabold text-sm">{online.toLocaleString()} FARMERS ONLINE</span>
          </div>
        </div>

        <div className="w-full max-w-[460px] self-center md:self-end bg-[#173b32]/85 backdrop-blur-2xl rounded-[2rem] border border-white/30 p-5 md:p-6 shadow-[0_28px_85px_rgba(12,47,35,.42)] ring-1 ring-black/10">
          <label className="text-white/70 text-xs font-bold uppercase tracking-wider">Username</label>
          <input
            value={name}
            onChange={(e) => { setName(e.target.value.slice(0, 14)); setNameError(''); }}
            placeholder="Enter farmer name..."
            className="w-full mt-1 px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white font-bold text-center outline-none focus:border-lime-300 focus:bg-white/15 placeholder:text-white/45"
          />
          {nameError && <div className="text-red-400 text-xs font-bold mt-1">{nameError}</div>}
          <button onClick={() => void handleGoogleSignIn()} className="w-full mt-2 py-2 rounded-lg bg-white text-slate-800 font-extrabold text-sm hover:bg-slate-100 cursor-pointer">
            {googleAccount ? `✓ Signed in: ${googleAccount}` : 'Continue with Google'}
          </button>
          {googleError && <div className="text-red-300 text-xs font-semibold mt-1">{googleError}</div>}

          <div className="grid grid-cols-1 gap-2 mt-3">
            <button onClick={() => { const code = makeRoomCode(); setNewRoomCode(code); startPlay('quick', code); }} className={`${btn} bg-gradient-to-b from-lime-400 via-green-500 to-emerald-600 border-green-900 text-2xl py-5 rounded-2xl border-b-[5px] shadow-[0_12px_32px_rgba(34,197,94,0.38)] hover:shadow-[0_16px_40px_rgba(74,222,128,0.5)] hover:scale-[1.015]`}>
              ▶ PLAY
              <span className="block text-xs font-bold text-green-50/90 mt-1 tracking-wider">JUMP INTO YOUR GARDEN</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white/10 border border-yellow-200/25 p-2.5 text-center">
                <div className="text-yellow-300 text-xs font-bold uppercase">Coins</div>
                <div className="text-white text-xl font-extrabold">🪙 {store.state.coins}</div>
              </div>
              <div className="rounded-xl bg-white/10 border border-pink-200/25 p-2.5 text-center">
                <div className="text-pink-300 text-xs font-bold uppercase">Gems</div>
                <div className="text-white text-xl font-extrabold">💎 {store.state.gems}</div>
              </div>
            </div>
            <div className="rounded-xl bg-black/20 border border-white/15 p-3 rounded-2xl">
              <div className="text-white/80 font-bold text-sm mb-2">🏡 YOUR PRIVATE GARDEN SERVER</div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-3 py-1.5 rounded-lg bg-yellow-400/20 border border-yellow-400/50 text-yellow-300 font-mono font-extrabold tracking-widest">{newRoomCode}</span>
                <button onClick={() => copy(newRoomCode, 'code')} className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">
                  {copied === 'code' ? 'COPIED!' : '📋 Copy Code'}
                </button>
                <button onClick={() => copy(`${window.location.origin}/?room=${newRoomCode}`, 'link')} className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">
                  {copied === 'link' ? 'COPIED!' : '🔗 Invite'}
                </button>
              </div>
              <label className="flex items-center gap-2 text-white/70 text-xs font-semibold cursor-pointer mb-2.5">
                <input type="checkbox" checked={newRoomPublic} onChange={(e) => setNewRoomPublic(e.target.checked)} className="accent-green-400" />
                Let other farmers discover this server
              </label>
              <button onClick={() => startPlay('create', newRoomCode, newRoomPublic)} className={`${btn} bg-sky-500 border-sky-700 text-sm`}>
                Create & Play
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                placeholder="ROOM CODE"
                className="flex-1 px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white font-mono font-bold text-center tracking-widest outline-none focus:border-pink-400"
              />
              <button onClick={() => joinCode.length === 6 && startPlay('join', joinCode)} className={`${btn} bg-pink-500 border-pink-700 !w-auto px-5 text-sm`}>
                Join
              </button>
            </div>
            <button onClick={() => setTab('servers')} className={`${btn} bg-purple-500 border-purple-700 text-sm`}>
              🌐 Server Browser
            </button>
          </div>

          <div className="mt-3 text-center text-white/50 text-xs font-semibold">
            <span className="text-white/50">Friend ID:</span> <span className="text-yellow-300 font-mono">{getFriendCode()}</span>
            <button onClick={() => copy(getFriendCode(), 'fid')} className="ml-2 text-white/70 hover:text-white cursor-pointer text-[10px] underline">
              {copied === 'fid' ? 'COPIED!' : 'copy'}
            </button>
          </div>
        </div>
      </div>

      {tab === 'friends' && <SocialModal title="👥 Friends" onClose={() => setTab(null)}><FriendsTab /></SocialModal>}
      {tab === 'clubs' && <SocialModal title="🏛️ Clubs" onClose={() => setTab(null)}><ClubsTab /></SocialModal>}
      {tab === 'shop' && <SocialModal title="🛍️ Gem Item Shop" onClose={() => setTab(null)}><ShopTab /></SocialModal>}
      {tab === 'missions' && <SocialModal title="🎯 Missions & Gem Rewards" onClose={() => setTab(null)}><LobbyMissionsTab /></SocialModal>}
      {tab === 'leaderboard' && <SocialModal title="🏆 Global Leaderboards" onClose={() => setTab(null)}><LeaderboardTab /></SocialModal>}
      {tab === 'settings' && <SocialModal title="⚙️ Settings" onClose={() => setTab(null)}><SettingsTab /></SocialModal>}
      {tab === 'servers' && (
        <SocialModal title="🌐 4-Player Server Browser" onClose={() => setTab(null)}>
          <div className="flex flex-col gap-2">
            {servers.length === 0 && <div className="text-white/50 italic text-sm text-center py-4">No public servers right now. Create one!</div>}
            {servers.map((srv) => (
              <div key={srv.code} className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/20">
                <span className="text-xl">🌾</span>
                <div className="flex-1">
                  <div className="text-white font-bold text-sm">{srv.name}</div>
                  <div className="text-white/50 text-xs font-mono">{srv.code} · {srv.player_count}/4 players</div>
                </div>
                <button
                  onClick={() => startPlay('browser', srv.code)}
                  disabled={srv.player_count >= 4}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${srv.player_count >= 4 ? 'bg-white/10 text-white/40 cursor-not-allowed' : 'bg-green-500 hover:bg-green-400 text-white cursor-pointer'}`}
                >
                  {srv.player_count >= 4 ? 'FULL' : 'JOIN'}
                </button>
              </div>
            ))}
          </div>
        </SocialModal>
      )}
    </div>
  );
}

function SocialModal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-gradient-to-b from-slate-800 to-slate-900 border-2 border-white/25 rounded-2xl p-5 w-[460px] max-w-full max-h-[80vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-extrabold text-white">{title}</h2>
          <button onClick={onClose} className="text-white/50 hover:text-white text-xl cursor-pointer">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- 3D spinning lobby character ----------

function LobbyCharacter() {
  const mountRef = useRef<HTMLDivElement>(null);
  const charRef = useRef<THREE.Group | null>(null);
  const [, force] = useState(0);

  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 50);
    camera.position.set(0, 7.5, 17);
    camera.lookAt(0, 0.8, -3);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.background = new THREE.Color(0x55c8f5);
    scene.fog = new THREE.Fog(0x9bdcf5, 35, 85);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.PointLight(0x4ade80, 2, 12);
    rim.position.set(-3, 2, -3);
    scene.add(rim);

    // Bright studded grass baseplate and raised farm beds inspired by classic browser farming lobbies.
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshLambertMaterial({ color: 0x65d84a }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.12;
    scene.add(grass);
    const studs = new THREE.Group();
    const studGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.045, 10);
    const studMat = new THREE.MeshLambertMaterial({ color: 0x4fbd3d });
    for (let x = -18; x <= 18; x += 0.72) {
      for (let z = -25; z <= 22; z += 0.72) {
        const stud = new THREE.Mesh(studGeo, studMat);
        stud.position.set(x, -0.075, z);
        studs.add(stud);
      }
    }
    scene.add(studs);
    const soilMat = new THREE.MeshLambertMaterial({ color: 0x75401f });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x8b512b });
    const capMat = new THREE.MeshLambertMaterial({ color: 0xb77742 });
    const addBed = (x: number, z: number, width: number, depth: number, planted: boolean) => {
      const soil = new THREE.Mesh(new THREE.BoxGeometry(width, 0.28, depth), soilMat);
      soil.position.set(x, 0.12, z);
      scene.add(soil);
      const rail = (px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
        const log = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), woodMat);
        log.position.set(px, py, pz);
        scene.add(log);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(sx * 1.08, 0.12, sz * 1.08), capMat);
        cap.position.set(px, py + sy / 2, pz);
        scene.add(cap);
      };
      rail(x, 0.42, z - depth / 2, width + 0.35, 0.42, 0.34);
      rail(x, 0.42, z + depth / 2, width + 0.35, 0.42, 0.34);
      rail(x - width / 2, 0.42, z, 0.34, 0.42, depth);
      rail(x + width / 2, 0.42, z, 0.34, 0.42, depth);
      if (planted) {
        for (let p = 0; p < 5; p++) {
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.55, 6), new THREE.MeshLambertMaterial({ color: 0x238b38 }));
          stem.position.set(x - width * 0.36 + p * width * 0.18, 0.53, z);
          scene.add(stem);
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 7), new THREE.MeshLambertMaterial({ color: p % 2 ? 0xffcf42 : 0xf28ab5 }));
          bloom.position.set(x - width * 0.36 + p * width * 0.18, 0.86, z);
          scene.add(bloom);
        }
      }
    };
    addBed(-7, -8, 5.2, 4.2, true);
    addBed(0, -10, 5.2, 4.2, false);
    addBed(7, -8, 5.2, 4.2, true);
    addBed(-7, -17, 5.2, 4.2, false);
    addBed(0, -19, 5.2, 4.2, true);
    addBed(7, -17, 5.2, 4.2, false);

    // Mini cherry-blossom grove behind the lobby farmer.
    const barkMat = new THREE.MeshLambertMaterial({ color: 0x76502f });
    const blossomMats = [0xffb7d5, 0xffc9e0, 0xf59ac5, 0xffe4ef].map(
      (color) => new THREE.MeshLambertMaterial({ color })
    );
    for (const [tx, tz, scale] of [[-15, -15, 1.25], [15, -17, 1.15], [-17, 3, 0.92], [17, 4, 0.95]] as const) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 4.6, 8), barkMat);
      trunk.position.y = 2.3;
      trunk.castShadow = true;
      tree.add(trunk);
      for (let c = 0; c < 9; c++) {
        const angle = c * 2.399;
        const radius = c < 5 ? 1.0 : 1.65;
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry(c < 5 ? 1.35 : 1.05, 1),
          blossomMats[c % blossomMats.length]
        );
        crown.position.set(Math.cos(angle) * radius, 4.1 + (c % 3) * 0.62, Math.sin(angle) * radius);
        crown.scale.set(1.15, 0.9, 1.05);
        tree.add(crown);
      }
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(scale);
      scene.add(tree);
    }
    // Soft floating blossom specks add a little springtime sparkle.
    const petalMat = new THREE.MeshLambertMaterial({ color: 0xffe6f0 });
    for (let p = 0; p < 38; p++) {
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.055 + Math.random() * 0.045, 6, 5), petalMat);
      petal.position.set((Math.random() - 0.5) * 34, 1.4 + Math.random() * 5.5, -20 + Math.random() * 28);
      scene.add(petal);
    }
    // Distant rolling hills, soft clouds and a warm sun give the lobby a full world horizon.
    const hillMats = [0x83c879, 0x6db66c, 0x9acb80].map((color) => new THREE.MeshLambertMaterial({ color }));
    for (let h = 0; h < 9; h++) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), hillMats[h % hillMats.length]);
      const side = h % 2 === 0 ? -1 : 1;
      hill.scale.set(5.5 + (h % 3) * 1.8, 2.5 + (h % 2), 2.2);
      hill.position.set(side * (13 + (h % 3) * 3), 0.35, -29 + Math.floor(h / 2) * 2.8);
      scene.add(hill);
    }
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
    const clouds: THREE.Group[] = [];
    for (let c = 0; c < 6; c++) {
      const cloud = new THREE.Group();
      for (let puff = 0; puff < 5; puff++) {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), cloudMat);
        ball.scale.set(1.15 + Math.random() * 0.65, 0.55 + Math.random() * 0.25, 0.48);
        ball.position.set((puff - 2) * 0.85, Math.sin(puff) * 0.2, 0);
        cloud.add(ball);
      }
      cloud.position.set(-22 + c * 8.5, 11 + (c % 3) * 2.2, -25 - (c % 2) * 8);
      clouds.push(cloud);
      scene.add(cloud);
    }
    const sun = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff1b8 }));
    sun.position.set(-17, 15, -34);
    scene.add(sun);
    const sunGlow = new THREE.PointLight(0xffdfa0, 1.15, 42);
    sunGlow.position.copy(sun.position);
    scene.add(sunGlow);

    const path = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 42), new THREE.MeshLambertMaterial({ color: 0xb98a50 }));
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, -0.105, -8);
    scene.add(path);
    const grp = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xffcc80 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 0.6), new THREE.MeshLambertMaterial({ color: 0x22d3ee }));
    body.position.y = 1.4;
    grp.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), skin);
    head.position.y = 2.5;
    grp.add(head);
    const eyeMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
    for (const ex of [-0.2, 0.2]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.05), eyeMat);
      eye.position.set(ex, 0.08, 0.46);
      head.add(eye);
    }
    for (const px of [-0.65, 0.65]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), skin);
      arm.position.set(px, 1.15, 0);
      grp.add(arm);
    }
    for (const px of [-0.25, 0.25]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), new THREE.MeshLambertMaterial({ color: 0x1e3a5f }));
      leg.position.set(px, 0.45, 0);
      grp.add(leg);
    }
    grp.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 0.1, 2)),
      new THREE.LineBasicMaterial({ color: 0x22c55e })
    ));
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.12, 12), new THREE.MeshLambertMaterial({ color: 0xc58b35 }));
    hatBrim.position.y = 2.98;
    grp.add(hatBrim);
    const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.42, 10), new THREE.MeshLambertMaterial({ color: 0xd9a447 }));
    hatCrown.position.y = 3.22;
    grp.add(hatCrown);
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.525, 0.525, 0.08, 10), new THREE.MeshLambertMaterial({ color: 0x704321 }));
    hatBand.position.y = 3.12;
    grp.add(hatBand);
    grp.position.set(0, 0, 3.4);
    scene.add(grp);
    charRef.current = grp;

    let raf = 0;
    let disposed = false;
    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      grp.rotation.y = Math.sin(now * 0.00035) * 0.08;
      grp.position.y = Math.sin(now * 0.0018) * 0.045;
      clouds.forEach((cloud, index) => {
        cloud.position.x += 0.0015 + index * 0.00008;
        if (cloud.position.x > 27) cloud.position.x = -27;
      });
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // keep hat in sync with equipped cosmetics
  useEffect(() => {
    const grp = charRef.current;
    if (!grp) return;
    grp.children.filter((c) => c.userData.isCosmetic).forEach((c) => grp.remove(c));
    const hat = COSMETICS.find((c) => c.id === store.state.hat);
    if (hat?.color != null) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.25, 1.1),
        new THREE.MeshLambertMaterial({ color: hat.color })
      );
      m.position.y = 3.05;
      m.userData.isCosmetic = true;
      grp.add(m);
    }
  }, [store.state.hat]);

  return <div ref={mountRef} className="absolute inset-0 z-0" />;
}


function LeaderboardTab() {
  const [metric, setMetric] = useState<'coins' | 'gems'>('coins');
  const [, force] = useState(0);
  useEffect(() => {
    store.refreshLeaderboard();
    return store.subscribe(() => force((n) => n + 1));
  }, []);
  const rows = [...store.leaderboard].sort((a, b) => metric === 'coins' ? b.coins - a.coins : b.gems - a.gems);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setMetric('coins')} className={metric === 'coins' ? 'rounded-xl py-3 font-extrabold bg-yellow-500 text-slate-950' : 'rounded-xl py-3 font-extrabold bg-white/10 text-white'}>🪙 COINS</button>
        <button onClick={() => setMetric('gems')} className={metric === 'gems' ? 'rounded-xl py-3 font-extrabold bg-pink-500 text-white' : 'rounded-xl py-3 font-extrabold bg-white/10 text-white'}>💎 GEMS</button>
      </div>
      {store.leaderboardError && <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-red-200 text-xs font-semibold">Leaderboard couldn't load: {store.leaderboardError}</div>}
      <button onClick={() => store.refreshLeaderboard()} className="rounded-lg bg-white/10 hover:bg-white/15 text-white/80 py-2 text-xs font-bold">↻ Refresh leaderboard</button>
      <div className="flex flex-col gap-2">
        {rows.map((player, index) => (
          <div key={player.name} className={player.you ? 'flex items-center gap-3 rounded-xl border border-emerald-300/60 bg-emerald-500/15 p-3' : 'flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3'}>
            <span className="w-8 text-center text-lg font-black text-yellow-200">{index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '#' + (index + 1)}</span>
            <span className="flex-1 min-w-0 text-white font-bold truncate">{player.name}{player.you ? ' (YOU)' : ''}</span>
            <span className="text-white font-extrabold tabular-nums">{metric === 'coins' ? '🪙 ' + player.coins.toLocaleString() : '💎 ' + player.gems.toLocaleString()}</span>
          </div>
        ))}
        {rows.length === 0 && <div className="text-center text-white/50 py-5">No player scores available yet.</div>}
      </div>
      <div className="text-center text-white/40 text-[10px]">Rankings use saved player accounts. No bot entries.</div>
    </div>
  );
}

// ---------- Friends ----------

function FriendsTab() {
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [statuses, setStatuses] = useState<Record<string, { status: string; room_code: string | null }>>({});
  const [requests, setRequests] = useState<FriendRequestRow[]>([]);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  const refresh = async () => {
    setFriends(await getFriends());
    setStatuses(await getFriendStatuses());
    setRequests(await getFriendRequests());
  };
  useEffect(() => { void refresh(); }, []);

  const add = async () => {
    const res = await sendFriendRequest(search);
    setMsg(res.ok ? 'Request sent!' : res.error || 'Failed');
    if (res.ok) setSearch('');
    sfx.click();
  };

  const join = (code: string | null) => {
    if (!code) { setMsg('Friend is in the lobby'); return; }
    store.state.name = localStorage.getItem('bloomgrow_name') || store.state.name;
    window.dispatchEvent(new CustomEvent('bloomgrow-join-room', { detail: { code } }));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value.toUpperCase().slice(0, 6))}
          placeholder="Friend ID (e.g. A3B9KZ)"
          className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/20 text-white font-mono text-sm outline-none focus:border-green-400"
        />
        <button onClick={() => void add()} className="px-3 py-2 rounded-lg bg-green-500 hover:bg-green-400 text-white text-xs font-bold cursor-pointer">Add</button>
      </div>
      {msg && <div className="text-xs text-yellow-300 font-semibold">{msg}</div>}

      {requests.length > 0 && (
        <div className="rounded-xl bg-white/5 border border-white/20 p-2.5">
          <div className="text-white/60 text-xs font-bold uppercase mb-1.5">Requests</div>
          {requests.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-1">
              <span className="flex-1 text-white text-sm font-semibold">{r.from_name}</span>
              <button onClick={async () => { await acceptFriendRequest(r); void refresh(); }} className="px-2 py-1 rounded bg-green-500 text-white text-[10px] font-bold cursor-pointer">Accept</button>
              <button onClick={async () => { await declineFriendRequest(r); void refresh(); }} className="px-2 py-1 rounded bg-red-500/70 text-white text-[10px] font-bold cursor-pointer">Decline</button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
        {friends.length === 0 && <div className="text-white/40 italic text-sm text-center py-3">No friends yet. Share your Friend ID!</div>}
        {friends.map((f) => {
          const st = statuses[f.friend_key];
          const online = !!st;
          return (
            <div key={f.friend_key} className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/15">
              <span className={`w-2.5 h-2.5 rounded-full ${online && st.status === 'garden' ? 'bg-green-400' : online ? 'bg-yellow-400' : 'bg-gray-500'}`} />
              <div className="flex-1 min-w-0">
                <div className="text-white text-sm font-bold truncate">{f.friend_name}</div>
                <div className="text-[10px] text-white/50 font-semibold">
                  {online ? (st.status === 'garden' ? `🟢 In Garden ${st.room_code ? `· ${st.room_code}` : ''}` : '🟡 In Lobby') : '⚪ Offline'}
                </div>
              </div>
              {online && st.status === 'garden' && st.room_code && (
                <button onClick={() => join(st.room_code)} className="px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-white text-[10px] font-bold cursor-pointer">Join</button>
              )}
              <button onClick={async () => { await removeFriend(f.friend_key); void refresh(); }} className="text-white/30 hover:text-red-400 text-xs cursor-pointer">✕</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Clubs ----------

function ClubsTab() {
  const [club, setClub] = useState<ClubRow | null>(null);
  const [members, setMembers] = useState<ClubMemberRow[]>([]);
  const [chat, setChat] = useState<ClubChatRow[]>([]);
  const [chatText, setChatText] = useState('');
  const [createName, setCreateName] = useState('');
  const [createTag, setCreateTag] = useState('');
  const [joinTag, setJoinTag] = useState('');
  const [msg, setMsg] = useState('');

  const refresh = async () => {
    const c = await getMyClub();
    setClub(c);
    if (c) {
      setMembers(await getClubMembers(c.tag));
      setChat(await getClubChat(c.tag));
    }
  };
  useEffect(() => { void refresh(); }, []);

  return (
    <div className="flex flex-col gap-3">
      {!club ? (
        <>
          <div className="rounded-xl bg-white/5 border border-white/20 p-3">
            <div className="text-white font-bold text-sm mb-2">Create Club</div>
            <div className="flex gap-2 mb-2">
              <input value={createName} onChange={(e) => setCreateName(e.target.value.slice(0, 20))} placeholder="Club name" className="flex-1 px-2.5 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-sm outline-none focus:border-purple-400" />
              <input value={createTag} onChange={(e) => setCreateTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))} placeholder="[TAG]" className="w-24 px-2.5 py-2 rounded-lg bg-black/50 border border-white/20 text-white font-mono text-sm outline-none focus:border-purple-400" />
            </div>
            <button onClick={async () => { const r = await createClub(createName, createTag); setMsg(r.ok ? `Club [${createTag}] created!` : r.error || 'Failed'); if (r.ok) { void refresh(); } }} className="w-full py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-white text-xs font-bold cursor-pointer">Create</button>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/20 p-3">
            <div className="text-white font-bold text-sm mb-2">Join Club</div>
            <div className="flex gap-2">
              <input value={joinTag} onChange={(e) => setJoinTag(e.target.value.toUpperCase().slice(0, 4))} placeholder="TAG" className="flex-1 px-2.5 py-2 rounded-lg bg-black/50 border border-white/20 text-white font-mono text-sm outline-none focus:border-purple-400" />
              <button onClick={async () => { const r = await joinClub(joinTag); setMsg(r.ok ? 'Joined!' : r.error || 'Failed'); if (r.ok) { store.setClub(joinTag); void refresh(); } }} className="px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-white text-xs font-bold cursor-pointer">Join</button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="rounded-xl bg-purple-500/20 border border-purple-400/40 p-3 flex items-center justify-between">
            <div>
              <div className="text-white font-extrabold">[{club.tag}] {club.name}</div>
              <div className="text-white/60 text-xs">{members.length} members · Chest: {club.chest_gems} 💎</div>
            </div>
            <button onClick={async () => { await claimClubChest(club.tag); store.addGems(club.chest_gems); setMsg(`Claimed ${club.chest_gems} 💎!`); void refresh(); }} disabled={club.chest_gems === 0} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${club.chest_gems > 0 ? 'bg-yellow-500 hover:bg-yellow-400 text-white cursor-pointer' : 'bg-white/10 text-white/40 cursor-not-allowed'}`}>Claim Chest</button>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/20 p-2.5 max-h-40 overflow-y-auto flex flex-col gap-1">
            {chat.length === 0 && <div className="text-white/40 italic text-xs">Club chat is quiet...</div>}
            {chat.map((c, i) => (
              <div key={i} className="text-xs text-white/90"><span className="text-purple-300 font-bold">{c.name}: </span>{c.text}</div>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={chatText} onChange={(e) => setChatText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && chatText.trim()) { void sendClubChat(club.tag, store.state.name, chatText.trim()); setChatText(''); setTimeout(() => void refresh(), 400); } e.stopPropagation(); }} placeholder="Club chat..." className="flex-1 px-2.5 py-2 rounded-lg bg-black/50 border border-white/20 text-white text-sm outline-none focus:border-purple-400" />
            <button onClick={() => { if (chatText.trim()) { void sendClubChat(club.tag, store.state.name, chatText.trim()); setChatText(''); setTimeout(() => void refresh(), 400); } }} className="px-3 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-white text-xs font-bold cursor-pointer">Send</button>
          </div>
          <button onClick={async () => { await leaveClub(); store.setClub(null); setMsg('Left club'); void refresh(); }} className="py-2 rounded-lg bg-red-500/60 hover:bg-red-500 text-white text-xs font-bold cursor-pointer">Leave Club</button>
        </>
      )}
      {msg && <div className="text-xs text-yellow-300 font-semibold">{msg}</div>}
    </div>
  );
}

// ---------- Lobby Missions ----------

function LobbyMissionsTab() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;
  const mission = s.activeMission;
  const progress = mission ? Math.min(s.missionCount, mission.target) : 0;
  const percent = mission ? (progress / mission.target) * 100 : 100;

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-pink-300/30 bg-pink-500/10 p-3 flex items-center justify-between">
        <div>
          <div className="text-white font-extrabold">Your Gem Wallet</div>
          <div className="text-white/55 text-xs">Finish missions to unlock shop items</div>
        </div>
        <div className="text-pink-200 text-xl font-extrabold">💎 {s.gems}</div>
      </div>
      {mission ? (
        <div className="rounded-xl border border-green-300/30 bg-green-500/10 p-3">
          <div className="text-green-300 text-[10px] font-extrabold tracking-widest uppercase">Current Mission</div>
          <div className="text-white font-extrabold text-lg mt-1">{mission.desc}</div>
          <div className="flex justify-between text-xs text-white/65 mt-3">
            <span>Progress: {progress}/{mission.target}</span>
            <span className="text-yellow-200 font-bold">+{mission.rewardGems} 💎 · +{mission.rewardCoins} 🪙</span>
          </div>
          <div className="h-2.5 rounded-full bg-black/40 overflow-hidden mt-2">
            <div className="h-full rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 transition-all" style={{ width: `${percent}%` }} />
          </div>
          <div className="text-white/55 text-[11px] mt-2">Play your garden and complete the task. Your rewards are added automatically!</div>
        </div>
      ) : (
        <div className="rounded-xl border border-yellow-300/30 bg-yellow-500/10 p-4 text-center">
          <div className="text-3xl">🏆</div>
          <div className="text-white font-extrabold mt-1">All missions completed!</div>
          <div className="text-white/60 text-xs mt-1">You finished every available mission.</div>
        </div>
      )}
      <div className="rounded-xl bg-white/5 border border-white/15 p-3">
        <div className="text-white font-extrabold text-sm mb-2">How to earn gems</div>
        <div className="grid grid-cols-1 gap-2 text-xs text-white/75">
          <div>🌱 Buy seeds from the Seed Shop</div>
          <div>🥕 Harvest crops from your plots</div>
          <div>💧 Water your garden plots</div>
          <div>💰 Sell crops at the Sell Shop</div>
          <div>🐝 Hatch a pet at the Pet Shop</div>
        </div>
      </div>
      <div className="text-center text-white/45 text-[10px]">Gem rewards are paid automatically when the active mission is completed. Spend gems on hats, trails, and watering-can skins.</div>
    </div>
  );
}

// ---------- Item Shop ----------

function ShopTab() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  const s = store.state;

  const kindLabel: Record<string, string> = { hat: 'Hats', trail: 'Glowing Trails', can_skin: 'Can Skins' };
  const kinds: ('hat' | 'trail' | 'can_skin')[] = ['hat', 'trail', 'can_skin'];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3 text-sm font-bold justify-center">
        <span className="text-yellow-300">🪙 {s.coins}$</span>
        <span className="text-pink-300">💎 {s.gems}</span>
      </div>
      {kinds.map((k) => (
        <div key={k}>
          <div className="text-white/60 text-xs font-bold uppercase mb-1.5">{kindLabel[k]}</div>
          <div className="flex flex-col gap-1.5">
            {COSMETICS.filter((c) => c.kind === k).map((c) => {
              const owned = s.ownedCosmetics.includes(c.id);
              const equipped = (k === 'hat' ? s.hat : k === 'trail' ? s.trail : s.canSkin) === c.id;
              return (
                <div key={c.id} className={`flex items-center gap-2.5 p-2.5 rounded-xl border ${equipped ? 'border-green-400/60 bg-green-500/10' : 'bg-white/5 border-white/15'}`}>
                  <span className="text-2xl">{c.emoji}</span>
                  <div className="flex-1">
                    <div className="text-white text-sm font-bold">{c.name}</div>
                    <div className="text-xs font-bold">
                      {owned ? <span className="text-green-400">Owned</span> : <span className="text-pink-300">{c.price} 💎</span>}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (owned) store.equipCosmetic(k === 'can_skin' ? 'canSkin' : k, equipped ? null : c.id);
                      else if (store.buyCosmetic(c)) sfx.reward();
                      else sfx.error();
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      equipped ? 'bg-green-500 text-white cursor-pointer' : owned ? 'bg-white/15 hover:bg-white/25 text-white cursor-pointer' : 'bg-yellow-500 hover:bg-yellow-400 text-white cursor-pointer'
                    }`}
                  >
                    {equipped ? 'UNEQUIP' : owned ? 'EQUIP' : 'BUY'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------- Settings ----------

function SettingsTab() {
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

  const slider = 'w-full accent-green-400 cursor-pointer';
  const row = 'flex items-center justify-between gap-3 py-2';

  return (
    <div className="flex flex-col gap-1 text-white">
      <div className={row}>
        <span className="text-sm font-bold">Music Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={st.musicVol} onChange={(e) => store.updateSettings({ musicVol: Number(e.target.value) })} className={`${slider} w-36`} />
      </div>
      <div className={row}>
        <span className="text-sm font-bold">SFX Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={st.sfxVol} onChange={(e) => store.updateSettings({ sfxVol: Number(e.target.value) })} className={`${slider} w-36`} />
      </div>
      <div className={row}>
        <span className="text-sm font-bold">Mute All</span>
        <button onClick={() => store.updateSettings({ muted: !st.muted })} className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${st.muted ? 'bg-red-500' : 'bg-green-500'}`}>
          {st.muted ? 'MUTED' : 'ON'}
        </button>
      </div>
      <div className={row}>
        <span className="text-sm font-bold">Field of View ({st.fov}°)</span>
        <input type="range" min={60} max={110} step={1} value={st.fov} onChange={(e) => store.updateSettings({ fov: Number(e.target.value) })} className={`${slider} w-36`} />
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
        <span className="text-sm font-bold">Hide Other Pets</span>
        <button onClick={() => store.updateSettings({ hideOtherPets: !st.hideOtherPets })} className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${st.hideOtherPets ? 'bg-yellow-500 text-black' : 'bg-white/15 text-white'}`}>
          {st.hideOtherPets ? 'HIDDEN' : 'SHOWN'}
        </button>
      </div>
      <div className="mt-2">
        <div className="text-white/60 text-xs font-bold uppercase mb-1.5">Keybinds (click to rebind)</div>
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(st.keybinds).map(([action, code]) => (
            <button
              key={action}
              onClick={() => setRebinding(action)}
              className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${rebinding === action ? 'bg-yellow-400 text-black animate-pulse' : 'bg-white/10 hover:bg-white/20 text-white'}`}
            >
              <span className="text-white/70">{action}</span>
              <span className="font-mono">{rebinding === action ? 'PRESS KEY...' : code}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export type { PetType };
