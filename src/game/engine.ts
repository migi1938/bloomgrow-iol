import * as THREE from 'three';
import { SEED_BY_ID, SEEDS, PETS, type PetType, type SeedDef, EGG_COOLDOWN_SEC } from './config';
import { store, type PlotCrop } from './store';
import { sfx } from './audio';
import { COSMETICS } from './cosmetics';

const TRAIL_COLORS: Record<string, number> = {
  trail_gold: 0xffd700,
  trail_rainbow: 0xec4899,
};

const ISLAND_RADIUS = 65;
export const PLOT_POS: [number, number][] = [
  [-14, -12], [14, -12],
  [-14, -30], [14, -30],
];
function makeNoiseTexture(baseColor: string, grainColor: string, repeat = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const size = 0.5 + Math.random() * 2.2;
      ctx.globalAlpha = 0.06 + Math.random() * 0.18;
      ctx.fillStyle = grainColor;
      ctx.beginPath();
      ctx.ellipse(Math.random() * 256, Math.random() * 256, size, size * (0.45 + Math.random()), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}


interface ShopDef {
  id: 'seed' | 'sell' | 'utility' | 'egg';
  name: string;
  pos: [number, number];
  color: number;
  emoji: string;
}

const SHOPS: ShopDef[] = [
  { id: 'seed', name: 'SEED SHOP', pos: [-20, 4], color: 0x8b5cf6, emoji: '🌱' },
  { id: 'sell', name: 'SELL CROPS', pos: [-20, 16], color: 0xf97316, emoji: '💰' },
  { id: 'egg', name: 'PET SHOP', pos: [20, 4], color: 0xec4899, emoji: '🐾' },
  { id: 'utility', name: 'WATER & GEAR', pos: [20, 16], color: 0x38bdf8, emoji: '💧' },
];

export interface InteractTarget {
  kind: 'shop' | 'plot' | 'egg' | 'board';
  shop?: ShopDef;
  plotIndex?: number;
  label: string;
  distance: number;
}

export class GameEngine {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  clock = new THREE.Clock();
  keys = new Set<string>();
  yaw = 0;
  pitch = 0.42;
  cameraDistance = 7.5;
  player!: THREE.Group;
  handGroup!: THREE.Mesh;
  playerPos = new THREE.Vector3(0, 0, 6);
  velY = 0;
  onGround = true;
  dragging = false;
  lastX = 0;
  lastY = 0;
  plots: (THREE.Group | null)[] = [];
  plotMeshes: (THREE.Mesh | null)[] = [];
  cropVisuals: (THREE.Group | null)[] = [];
  petGroups: THREE.Group[] = [];
  eggReadyAt = 0;
  weatherActive = false;
  weatherGroup: THREE.Group | null = null;
  interactTarget: InteractTarget | null = null;
  onInteract: ((t: InteractTarget) => void) | null = null;
  onPrompt: ((label: string | null) => void) | null = null;
  raf = 0;
  disposed = false;
  container!: HTMLElement;
  bobTime = 0;
  rainMat: THREE.PointsMaterial | null = null;
  lightningTimer = 0;
  sprinklerGroups: THREE.Group[] = [];
  splashParticles: THREE.Points[] = [];
  popupSprites: THREE.Sprite[] = [];
  private farmSignSprite: THREE.Sprite | null = null;
  private sunLight!: THREE.DirectionalLight;
  private ambientLight!: THREE.AmbientLight;
  private hemisphereLight!: THREE.HemisphereLight;
  private oceanMaterial!: THREE.MeshStandardMaterial;
  private daySky = new THREE.Color(0xa9d9f5);
  private nightSky = new THREE.Color(0x101b36);
  private dayFog = new THREE.Color(0xbad9e8);
  private nightFog = new THREE.Color(0x26344f);
  private daySun = new THREE.Color(0xfff1d6);
  private nightSun = new THREE.Color(0x8ca8d8);
  private blendedSky = new THREE.Color();
  private blendedFog = new THREE.Color();
  private foliageGroups: THREE.Group[] = [];
  private shorelineWaves: THREE.Mesh[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa9d9f5);
    this.scene.fog = new THREE.Fog(0xbad9e8, 115, 220);

    const w = container.clientWidth;
    const h = container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.buildLights();
    this.buildGround();
    this.buildFarm();
    this.buildShops();
    this.buildPlayer();
    this.buildSkyDecor();

    this.bindEvents();
    this.animate();
  }

  private buildLights() {
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    this.sunLight.position.set(25, 35, 12);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -75;
    this.sunLight.shadow.camera.right = 75;
    this.sunLight.shadow.camera.top = 75;
    this.sunLight.shadow.camera.bottom = -75;
    this.scene.add(this.sunLight);
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.42);
    this.hemisphereLight = new THREE.HemisphereLight(0xd9efff, 0x607b43, 0.95);
    this.scene.add(this.ambientLight);
    this.scene.add(this.hemisphereLight);
  }

  private buildGround() {
    const grassTexture = makeNoiseTexture('#6f9f4f', '#315c2d', 6);
    const soilTexture = makeNoiseTexture('#77502e', '#38251a', 4);
    const sandTexture = makeNoiseTexture('#d7c58f', '#a28c5d', 5);
    this.oceanMaterial = new THREE.MeshStandardMaterial({ color: 0x3f9fbd, roughness: 0.24, metalness: 0.08, emissive: 0x062b3a, emissiveIntensity: 0.08 });
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(320, 1, 320),
      this.oceanMaterial
    );
    water.position.y = -0.75;
    water.receiveShadow = true;
    this.scene.add(water);
    // Soft concentric wave rings make the island feel surrounded by moving water.
    for (let i = 0; i < 5; i++) {
      const waveMat = new THREE.MeshBasicMaterial({ color: 0x8ce7f4, transparent: true, opacity: 0.12 - i * 0.014, depthWrite: false, side: THREE.DoubleSide });
      const wave = new THREE.Mesh(new THREE.TorusGeometry(67.5 + i * 1.8, 0.055, 5, 128), waveMat);
      wave.rotation.x = -Math.PI / 2;
      wave.position.y = -0.18 + i * 0.012;
      wave.userData.phase = i * 1.25;
      this.scene.add(wave);
      this.shorelineWaves.push(wave);
    }

    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS + 1.6, ISLAND_RADIUS + 2.4, 0.7, 28),
      new THREE.MeshStandardMaterial({ color: 0xeedfa0, map: sandTexture, roughness: 1 })
    );
    sand.position.y = -0.35;
    sand.receiveShadow = true;
    this.scene.add(sand);

    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS + 0.5, 0.9, 24),
      new THREE.MeshStandardMaterial({ color: 0x6fce58, map: grassTexture, roughness: 1 })
    );
    grass.position.y = 0.45;
    grass.receiveShadow = true;
    this.scene.add(grass);

    const dirt = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS - 1, ISLAND_RADIUS - 4, 4, 24),
      new THREE.MeshStandardMaterial({ color: 0x8a5a33, map: soilTexture, roughness: 1 })
    );
    dirt.position.y = -1.9;
    this.scene.add(dirt);

    // A second narrow sand shelf gives the island a layered shoreline.
    const lowerBeach = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS + 0.7, ISLAND_RADIUS + 2.8, 0.55, 40),
      new THREE.MeshStandardMaterial({ color: 0xc7ad73, map: sandTexture, roughness: 1 })
    );
    lowerBeach.position.y = -0.02;
    lowerBeach.receiveShadow = true;
    this.scene.add(lowerBeach);

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(12.5, 12.5, 0.25, 32),
      new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xd9d4c5 })
    );
    plaza.position.y = 1.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);
    const stoneMat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xb9b3a3 });
    for (let spoke = 0; spoke < 6; spoke++) {
      const angle = (spoke / 6) * Math.PI * 2;
      const path = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.12, 28),
        stoneMat
      );
      path.position.set(Math.cos(angle) * 20, 1.0, Math.sin(angle) * 20);
      path.rotation.y = -angle;
      path.receiveShadow = true;
      this.scene.add(path);
    }
    // Walkways branch from the central plaza toward the garden and each shop.
    const walkways: [number, number, number, number][] = [
      [-15, 5, 16, 2.8], [15, 5, 16, 2.8],
      [0, -10, 2.8, 18], [-20, 10, 2.8, 12], [20, 10, 2.8, 12],
    ];
    walkways.forEach(([x, z, width, depth]) => {
      const path = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, depth), stoneMat);
      path.position.set(x, 1.08, z);
      path.receiveShadow = true;
      this.scene.add(path);
    });
    for (let i = 0; i < 10; i++) {
      const stone = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.9), stoneMat);
      const ang = (i / 10) * Math.PI * 2;
      stone.position.set(Math.cos(ang) * 10.2, 1.18, Math.sin(ang) * 10.2);
      stone.rotation.y = -ang;
      this.scene.add(stone);
    }

    for (let i = 0; i < 16; i++) {
      const tree = this.makeTree();
      const ang = (i / 16) * Math.PI * 2 + 0.15;
      const r = ISLAND_RADIUS - 7 - (i % 3) * 2.2;
      tree.position.set(Math.cos(ang) * r, 0.9, Math.sin(ang) * r);
      this.scene.add(tree);
    }
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x777c79, roughness: 1 });
    const lanternMetal = new THREE.MeshStandardMaterial({ color: 0x3f4542, metalness: 0.55, roughness: 0.48 });
    const lanternGlass = new THREE.MeshStandardMaterial({ color: 0xffd68a, emissive: 0xffa52e, emissiveIntensity: 1.2, roughness: 0.3 });
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2 + 0.08;
      const radius = ISLAND_RADIUS - 5.2 - (i % 3) * 1.1;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + (i % 4) * 0.22, 1), rockMat);
      rock.position.set(Math.cos(angle) * radius, 0.9, Math.sin(angle) * radius);
      rock.rotation.set(Math.random() * 0.4, Math.random() * Math.PI, Math.random() * 0.4);
      rock.scale.set(1.25, 0.72, 0.9);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.scene.add(rock);
    }
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const radius = ISLAND_RADIUS - 12;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 2.5, 8), lanternMetal);
      post.position.set(x, 2.1, z);
      post.castShadow = true;
      this.scene.add(post);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.75), lanternMetal);
      cap.position.set(x, 3.35, z);
      this.scene.add(cap);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.42), lanternGlass);
      glass.position.set(x, 2.95, z);
      this.scene.add(glass);
      const glow = new THREE.PointLight(0xffbd63, 0.45, 7);
      glow.position.set(x, 3.1, z);
      this.scene.add(glow);
    }
    for (let i = 0; i < 22; i++) {
      const bush = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.5 + Math.random() * 0.5, 1),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0x4fae46 : 0x64c257, roughness: 1 })
      );
      const ang = Math.random() * Math.PI * 2;
      const r = 22 + Math.random() * 23;
      bush.position.set(Math.cos(ang) * r, 1.1, Math.sin(ang) * r);
      bush.castShadow = true;
      this.scene.add(bush);
    }

    // Fine grass tufts add natural detail with a single instanced draw call.
    const bladeGeo = new THREE.ConeGeometry(0.065, 0.34, 4);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x5b963f, roughness: 1 });
    const grassTufts = new THREE.InstancedMesh(bladeGeo, bladeMat, 520);
    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempts = 0;
    while (placed < 520 && attempts < 2400) {
      attempts++;
      const ang = Math.random() * Math.PI * 2;
      const radius = 15 + Math.random() * 48;
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      if (Math.hypot(x, z) > ISLAND_RADIUS - 4 || Math.hypot(x, z) < 14) continue;
      if (PLOT_POS.some(([px, pz]) => Math.hypot(x - px, z - pz) < 7.3)) continue;
      dummy.position.set(x, 1.03, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.18, Math.random() * Math.PI, (Math.random() - 0.5) * 0.18);
      const scale = 0.65 + Math.random() * 0.8;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      grassTufts.setMatrixAt(placed++, dummy.matrix);
    }
    grassTufts.count = placed;
    grassTufts.castShadow = true;
    grassTufts.receiveShadow = true;
    this.scene.add(grassTufts);
  }

  private makeTree(): THREE.Group {
    const grp = new THREE.Group();
    const bark = new THREE.MeshStandardMaterial({ color: 0x76502f, roughness: 1 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.48, 4.8, 9), bark);
    trunk.position.y = 2.4;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    grp.add(trunk);
    for (const [x, y, z, angle] of [[-0.65, 2.5, 0, -0.7], [0.58, 3.1, 0.1, 0.65], [0.1, 3.5, -0.55, -0.35]] as const) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 1.7, 7), bark);
      branch.position.set(x * 0.55, y, z);
      branch.rotation.z = angle;
      branch.castShadow = true;
      grp.add(branch);
    }
    const greens = [0x315f32, 0x3e7138, 0x4c803e, 0x5a8b43].map((color) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.96, flatShading: true })
    );
    const canopy = new THREE.Group();
    canopy.position.y = 0;
    const clusters: [number, number, number, number][] = [
      [0, 4.1, 0, 2.2], [-1.05, 4.5, 0.1, 1.65], [0.95, 4.55, -0.1, 1.75],
      [0.1, 5.35, 0.75, 1.8], [-0.25, 5.6, -0.75, 1.65], [0.05, 6.3, 0, 1.45],
    ];
    clusters.forEach(([x, y, z, size], i) => {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), greens[i % greens.length]);
      crown.position.set(x, y, z);
      crown.scale.set(1, 0.88 + (i % 3) * 0.08, 1);
      crown.castShadow = true;
      crown.receiveShadow = true;
      canopy.add(crown);
    });
    canopy.userData.windPhase = Math.random() * Math.PI * 2;
    grp.add(canopy);
    this.foliageGroups.push(canopy);
    return grp;
  }

  private buildFarm() {
    const dirtMat = new THREE.MeshStandardMaterial({ color: 0x77502e, map: makeNoiseTexture('#77502e', '#352015', 3), roughness: 1 });
    const wetMat = new THREE.MeshStandardMaterial({ color: 0x30251d, roughness: 0.38, metalness: 0.02 });
    const postMat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xa5713d });
    const railMat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xc48a4e });

    PLOT_POS.forEach(([px, pz], i) => {
      const plot = new THREE.Group();
      const soil = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.5, 8.8), dirtMat);
      soil.position.y = 1.15;
      soil.castShadow = true;
      soil.receiveShadow = true;
      plot.add(soil);
      const wet = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.44, 8.6), wetMat);
      wet.position.y = 1.14;
      wet.visible = false;
      plot.add(wet);
      this.plotMeshes[i] = wet;
      for (const x of [-4.4, 4.4]) {
        for (const z of [-4.4, 4.4]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.3, 0.2), postMat);
          post.position.set(x, 1.55, z);
          post.castShadow = true;
          plot.add(post);
        }
      }
      for (const z of [-4.4, 4.4]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.18, 0.18), railMat);
        rail.position.set(0, 1.85, z);
        plot.add(rail);
      }
      for (const x of [-4.4, 4.4]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 8.8), railMat);
        rail.position.set(x, 1.85, 0);
        plot.add(rail);
      }
      // corner posts with glowing lanterns
      for (const [lx, lz] of [[-4.4, -4.4], [4.4, -4.4], [-4.4, 4.4], [4.4, 4.4]]) {
        const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xffe9a3, emissive: 0xffb020, emissiveIntensity: 0.9 }));
        lantern.position.set(lx, 2.35, lz);
        plot.add(lantern);
      }
      plot.position.set(px, 0, pz);
      this.scene.add(plot);
      this.plots[i] = plot;
      this.cropVisuals[i] = null;
    });

    // Small expansion markers identify every usable plot.
    PLOT_POS.forEach(([px, pz], i) => {
      const marker = new THREE.Group();
      const markerPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), postMat);
      markerPost.position.y = 0.75;
      marker.add(markerPost);
      const markerBoard = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.72, 0.16), new THREE.MeshStandardMaterial({ color: 0x80502f, roughness: 0.9 }));
      markerBoard.position.y = 1.45;
      marker.add(markerBoard);
      marker.position.set(px - 5.1, 0, pz + 3.8);
      this.scene.add(marker);
      this.makeTextSprite(`PLOT ${i + 1} • OPEN`, '#fff0c4', 28, '#38210f').then((sp) => {
        sp.position.set(px - 5.1, 1.55, pz + 3.69);
        sp.scale.set(2.2, 0.55, 1);
        if (!this.disposed) this.scene.add(sp);
        else { sp.material.dispose(); if (sp.material.map) sp.material.map.dispose(); }
      });
    });

    // A clear wooden farm sign sits just beyond the north row of plots.
    const signWood = new THREE.MeshStandardMaterial({ color: 0x704322, roughness: 0.92 });
    const signTrim = new THREE.MeshStandardMaterial({ color: 0xd5a45e, roughness: 0.82 });
    for (const x of [-2.8, 2.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.2, 0.28), signWood);
      post.position.set(x, 2.1, -40.2);
      post.castShadow = true;
      this.scene.add(post);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.8, 0.34), signWood);
    sign.position.set(0, 4.0, -40.2);
    sign.castShadow = true;
    this.scene.add(sign);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(6.65, 0.16, 0.42), signTrim);
    trim.position.set(0, 4.92, -40.2);
    this.scene.add(trim);
    const glow = new THREE.PointLight(0xffd98a, 0.9, 10);
    glow.position.set(0, 5.3, -38.8);
    this.scene.add(glow);
    this.refreshFarmSign();

    // Plot Expansion Board at the corner of the farm (next to first plot)
    const board = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 0.14), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x8a5a33 }));
    panel.position.y = 2.1;
    panel.castShadow = true;
    board.add(panel);
    const boardPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 0.16), postMat);
    boardPost.position.y = 0.8;
    board.add(boardPost);
    board.position.set(-29, 0, 26);
    this.scene.add(board);
    this.expansionBoard = board;
    this.makeTextSprite('🏗️ PLOT EXPANSION', '#ffd9a0', 52, '#3b2100').then((sp) => {
      sp.position.set(-29, 3.4, 26);
      this.scene.add(sp);
    });
  }

  private expansionBoard: THREE.Group | null = null;

  refreshFarmSign() {
    this.makeTextSprite(`${store.state.name}'s FARM`, '#fff4cf', 64, '#38210f').then((sp) => {
      if (this.disposed) {
        sp.material.dispose();
        if (sp.material.map) sp.material.map.dispose();
        return;
      }
      if (this.farmSignSprite) {
        this.scene.remove(this.farmSignSprite);
        this.farmSignSprite.material.dispose();
        if (this.farmSignSprite.material.map) this.farmSignSprite.material.map.dispose();
      }
      sp.position.set(0, 4.05, -39.96);
      sp.scale.set(5.5, 1.05, 1);
      this.farmSignSprite = sp;
      this.scene.add(sp);
    });
  }

  isPlotUnlocked(index: number): boolean {
    return index < store.state.plotsUnlocked;
  }

  isNearExpansionBoard(): boolean {
    return Math.hypot(this.playerPos.x + 29, this.playerPos.z - 26) < 4;
  }

  private async makeTextSprite(text: string, color: string, size: number, stroke = '#000000'): Promise<THREE.Sprite> {
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d')!;
    c.font = `bold ${size}px monospace`;
    const w = c.measureText(text).width + 40;
    canvas.width = w;
    canvas.height = size * 1.4;
    const c2 = canvas.getContext('2d')!;
    c2.font = `bold ${size}px monospace`;
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.lineWidth = 8;
    c2.strokeStyle = stroke;
    c2.strokeText(text, w / 2, canvas.height / 2);
    c2.fillStyle = color;
    c2.fillText(text, w / 2, canvas.height / 2);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sp = new THREE.Sprite(mat);
    const worldH = 1.2;
    sp.scale.set((w / (size * 1.4)) * worldH, worldH, 1);
    return sp;
  }

  private buildShops() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a35, roughness: 0.92 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x77766f, roughness: 1 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xe7d3ad, roughness: 0.86 });

    for (const shop of SHOPS) {
      const leftSide = shop.pos[0] < 0;
      const inward = leftSide ? 1 : -1;
      const grp = new THREE.Group();

      const foundation = new THREE.Mesh(new THREE.BoxGeometry(10, 0.55, 8), stone);
      foundation.position.y = 0.9;
      foundation.receiveShadow = true;
      grp.add(foundation);

      const walls = new THREE.Mesh(new THREE.BoxGeometry(9.4, 4.2, 7.4), wood);
      walls.position.y = 3.0;
      walls.castShadow = true;
      walls.receiveShadow = true;
      grp.add(walls);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 3.2, 4), new THREE.MeshStandardMaterial({ color: shop.color, roughness: 0.9 }));
      roof.position.y = 6.7;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, 0.72);
      roof.castShadow = true;
      grp.add(roof);

      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 8.2), new THREE.MeshStandardMaterial({ color: shop.color, roughness: 0.86 }));
      awning.position.set(inward * 5.0, 4.4, 0);
      grp.add(awning);

      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.05, 4.4), trim);
      counter.position.set(inward * 4.1, 1.8, 0);
      counter.castShadow = true;
      grp.add(counter);

      for (const z of [-2.7, 2.7]) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 1.65), new THREE.MeshStandardMaterial({ color: 0x8ed3dc, roughness: 0.25, metalness: 0.1 }));
        window.position.set(inward * 4.78, 3.0, z);
        grp.add(window);
      }

      grp.position.set(shop.pos[0], 0, shop.pos[1]);
      this.scene.add(grp);

      const npc = { ...shop, pos: [shop.pos[0] + inward * 3.0, shop.pos[1]] as [number, number] };
      this.buildShopkeeper(npc);
      const signText = shop.name;
      this.makeTextSprite(`${shop.emoji} ${signText}`, '#ffffff', 58, '#342315').then((sp) => {
        sp.position.set(shop.pos[0], 8.6, shop.pos[1] - 0.2);
        this.scene.add(sp);
      });

      const path = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.12, 3.2), stone);
      path.position.set(shop.pos[0] + inward * 7.4, 1.08, shop.pos[1]);
      path.receiveShadow = true;
      this.scene.add(path);
      const lamp = new THREE.PointLight(shop.color, 0.5, 9);
      lamp.position.set(shop.pos[0] + inward * 4.5, 5.1, shop.pos[1]);
      this.scene.add(lamp);
    }
  }

  private buildShopkeeper(shop: ShopDef) {
    const npc = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xffd0a1 });
    const shirt = new THREE.MeshStandardMaterial({ roughness: 0.88, color: shop.color });
    const pants = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x26364a });
    const shoes = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x171717 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 0.55), shirt);
    torso.position.y = 1.55;
    torso.castShadow = true;
    npc.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.82, 0.82), skin);
    head.position.y = 2.55;
    head.castShadow = true;
    npc.add(head);

    const eyeMat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x172033 });
    for (const x of [-0.18, 0.18]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.05), eyeMat);
      eye.position.set(x, 0.04, 0.42);
      head.add(eye);
    }
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.04), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x9b4545 }));
    smile.position.set(0, -0.18, 0.43);
    head.add(smile);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 0.3), skin);
      arm.position.set(side * 0.64, 1.48, 0);
      arm.castShadow = true;
      npc.add(arm);

      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.85, 0.38), pants);
      leg.position.set(side * 0.23, 0.48, 0);
      leg.castShadow = true;
      npc.add(leg);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.5), shoes);
      shoe.position.set(side * 0.23, 0.12, 0.08);
      npc.add(shoe);
    }

    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.95), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xf8fafc }));
    hat.position.y = 3.05;
    npc.add(hat);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 1.25), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xf8fafc }));
    brim.position.y = 2.94;
    npc.add(brim);

    npc.position.set(shop.pos[0], 1.0, shop.pos[1]);
    npc.rotation.y = shop.pos[0] < 0 ? Math.PI / 2 : -Math.PI / 2;
    npc.name = 'shopkeeper-' + shop.id;
    this.scene.add(npc);

    const marker = new THREE.PointLight(shop.color, 0.7, 5);
    marker.position.set(npc.position.x, 3.2, npc.position.z);
    this.scene.add(marker);
  }



  private buildSkyDecor() {
    for (let i = 0; i < 8; i++) {
      const cloud = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xffffff });
      for (let j = 0; j < 4; j++) {
        const puff = new THREE.Mesh(new THREE.BoxGeometry(2.5 + Math.random() * 2, 1.3 + Math.random() * 0.6, 2 + Math.random()), mat);
        puff.position.set(j * 2 - 3, Math.random() * 0.4, Math.random() * 1.2 - 0.6);
        cloud.add(puff);
      }
      cloud.position.set(Math.random() * 90 - 45, 16 + Math.random() * 8, Math.random() * 90 - 45);
      cloud.scale.setScalar(1 + Math.random() * 0.8);
      this.scene.add(cloud);
    }
  }

  private buildPlayer() {
    const grp = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xffcc80 });
    const shirt = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x22d3ee });
    const pants = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x1e3a5f });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 0.6), shirt);
    body.position.y = 1.4;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.22, 10), skin);
    neck.position.y = 2.05;
    neck.castShadow = true;
    grp.add(neck);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.63), new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.65 }));
    collar.position.set(0, 1.94, 0);
    grp.add(collar);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.23, 0.035), new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.72 }));
    pocket.position.set(0.27, 1.55, 0.315);
    grp.add(pocket);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), skin);
    head.position.y = 2.5;
    head.castShadow = true;
    grp.add(head);
    const eyeMat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x111111 });
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.05), eyeMat);
    e1.position.set(-0.2, 0.08, 0.46);
    head.add(e1);
    const e2 = e1.clone();
    e2.position.x = 0.2;
    head.add(e2);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.035), new THREE.MeshStandardMaterial({ color: 0x8b3d35, roughness: 0.9 }));
    mouth.position.set(0, -0.17, 0.465);
    head.add(mouth);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.2, 0.94), new THREE.MeshStandardMaterial({ color: 0x493323, roughness: 0.94 }));
    hair.position.set(0, 0.47, -0.02);
    hair.castShadow = true;
    head.add(hair);

    this.armL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), skin);
    this.armL.position.set(-0.65, 1.5, 0);
    this.armL.geometry.translate(0, -0.35, 0);
    grp.add(this.armL);
    this.armR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), skin);
    this.armR.position.set(0.65, 1.5, 0);
    this.armR.geometry.translate(0, -0.35, 0);
    grp.add(this.armR);

    this.legL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), pants);
    this.legL.position.set(-0.25, 0.9, 0);
    this.legL.geometry.translate(0, -0.35, 0);
    grp.add(this.legL);
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x202b38, roughness: 0.72 });
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.55), shoeMat);
    shoeL.position.set(-0.25, 0.24, 0.09);
    shoeL.castShadow = true;
    this.legL.add(shoeL);
    this.legR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), pants);
    this.legR.position.set(0.25, 0.9, 0);
    this.legR.geometry.translate(0, -0.35, 0);
    grp.add(this.legR);
    const shoeR = shoeL.clone();
    shoeR.position.x = 0.25;
    this.legR.add(shoeR);

    this.handGroup = this.armR;
    grp.add(this.makeHeldItem());
    const tagSprite = this.makeNametag(`${store.state.clubTag ? `[${store.state.clubTag}] ` : ''}${store.state.name}`);
    grp.add(tagSprite);
    this.nametagSprite = tagSprite;
    this.hatMesh = this.makeHat();
    grp.add(this.hatMesh);

    grp.position.copy(this.playerPos);
    this.scene.add(grp);
    this.player = grp;
  }

  private armL!: THREE.Mesh;
  private armR!: THREE.Mesh;
  private legL!: THREE.Mesh;
  private legR!: THREE.Mesh;

  private makeHeldItem(): THREE.Group {
    const held = new THREE.Group();
    held.name = 'heldItem';
    held.position.set(0, -0.95, 0.28);
    const h = this.handGroup;
    if (h) h.add(held);
    return held;
  }

  private makeNametag(name: string): THREE.Sprite {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true }));
    sp.position.y = 3.9;
    this.updateNametag(sp, name);
    return sp;
  }

  private makeHat(): THREE.Group {
    const grp = new THREE.Group();
    grp.position.y = 2.95;
    grp.name = 'hatMesh';
    this.applyHat(grp);
    return grp;
  }

  applyHat(grp: THREE.Group) {
    grp.clear();
    const hat = COSMETICS.find((c) => c.id === store.state.hat && c.kind === 'hat');
    if (!hat || hat.color == null) return;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 1.0), new THREE.MeshStandardMaterial({ roughness: 0.88, color: hat.color }));
    grp.add(top);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.4), new THREE.MeshStandardMaterial({ roughness: 0.88, color: hat.color }));
    brim.position.y = -0.14;
    grp.add(brim);
  }

  nametagSprite: THREE.Sprite | null = null;
  hatMesh: THREE.Group | null = null;

  refreshCosmetics() {
    if (this.nametagSprite) {
      void this.updateNametag(this.nametagSprite, `${store.state.clubTag ? `[${store.state.clubTag}] ` : ''}${store.state.name}`);
    }
    if (this.hatMesh) this.applyHat(this.hatMesh);
  }

  async updateNametag(sp: THREE.Sprite, name: string) {
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d')!;
    const font = 'bold 48px monospace';
    c.font = font;
    const w = c.measureText(name).width + 30;
    canvas.width = w;
    canvas.height = 70;
    const c2 = canvas.getContext('2d')!;
    c2.font = font;
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.lineWidth = 6;
    c2.strokeStyle = 'rgba(0,0,0,0.85)';
    c2.strokeText(name, w / 2, 36);
    c2.fillStyle = '#ffffff';
    c2.fillText(name, w / 2, 36);
    sp.material.map?.dispose();
    sp.material.map = new THREE.CanvasTexture(canvas);
    sp.material.needsUpdate = true;
    sp.scale.set((w / 70) * 0.8, 0.8, 1);
  }

  updateHeldItem(seedId: string | null) {
    const held = this.player.getObjectByName('heldItem');
    if (!held) return;
    held.clear();
    if (seedId === 'shovel') {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x9a6a3f }));
      handle.position.y = 0.1;
      held.add(handle);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.06), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xcbd5e1 }));
      blade.position.y = -0.32;
      held.add(blade);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.08), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x7c4a21 }));
      grip.position.y = 0.46;
      held.add(grip);
      return;
    }

    if (!seedId) {
      // watering can
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.22), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x38bdf8 }));
      can.rotation.z = -0.15;
      held.add(can);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x0ea5e9 }));
      handle.rotation.z = Math.PI / 2;
      handle.position.y = 0.22;
      held.add(handle);
      return;
    }
    const def = SEED_BY_ID[seedId];
    if (!def) return;
    const packet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.08), new THREE.MeshStandardMaterial({ roughness: 0.88, color: def.color }));
    packet.rotation.set(0.15, 0, 0.15);
    held.add(packet);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.1), new THREE.MeshStandardMaterial({ roughness: 0.88, color: def.leafColor }));
    leaf.position.set(0, 0.32, 0);
    held.add(leaf);
  }

  setWeather(active: boolean, kind: 'meteor' | 'storm' | 'admin' | 'acid' | 'rainbow' | null) {
    if (this.weatherGroup) {
      this.scene.remove(this.weatherGroup);
      this.weatherGroup = null;
    }
    this.weatherActive = active;
    if (!active || !kind) return;
    const grp = new THREE.Group();
    if (kind === 'meteor' || kind === 'admin') {
      const geo = new THREE.BufferGeometry();
      const n = 1600;
      const posArr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.sqrt(Math.random()) * 63;
        posArr[i * 3] = Math.cos(angle) * radius;
        posArr[i * 3 + 1] = 10 + Math.random() * 25;
        posArr[i * 3 + 2] = Math.sin(angle) * radius;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff5533, size: 0.6 }));
      grp.add(pts);
      this.rainMat = null;
    } else if (kind === 'rainbow') {
      const geo = new THREE.BufferGeometry();
      const n = 1600;
      const posArr = new Float32Array(n * 3);
      const colArr = new Float32Array(n * 3);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.sqrt(Math.random()) * 63;
        posArr[i * 3] = Math.cos(angle) * radius;
        posArr[i * 3 + 1] = 5 + Math.random() * 25;
        posArr[i * 3 + 2] = Math.sin(angle) * radius;
        c.setHSL(Math.random(), 0.9, 0.6);
        colArr[i * 3] = c.r; colArr[i * 3 + 1] = c.g; colArr[i * 3 + 2] = c.b;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.3, vertexColors: true, transparent: true, opacity: 0.9 }));
      grp.add(pts);
      this.rainMat = null;
    } else {
      const color = kind === 'acid' ? 0x84cc16 : 0x88ccff;
      const geo = new THREE.BufferGeometry();
      const n = 1600;
      const posArr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.sqrt(Math.random()) * 63;
        posArr[i * 3] = Math.cos(angle) * radius;
        posArr[i * 3 + 1] = 5 + Math.random() * 25;
        posArr[i * 3 + 2] = Math.sin(angle) * radius;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.25, transparent: true, opacity: 0.8 }));
      grp.add(pts);
      this.rainMat = pts.material as THREE.PointsMaterial;
    }
    grp.name = kind;
    this.scene.add(grp);
    this.weatherGroup = grp;
  }

  spawnPet(type: PetType) {
    if (this.petGroups.some((p) => p.userData.petType === type)) return;
    const def = PETS[type];
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: def.bodyColor });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.6), mat);
    grp.add(body);
    const accent = new THREE.MeshStandardMaterial({ roughness: 0.88, color: def.accentColor });
    if (type === 'Bee') {
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.12), accent);
      s1.position.y = 0.1;
      grp.add(s1);
      const s2 = s1.clone();
      s2.position.z = -0.2;
      grp.add(s2);
      const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.2), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0xffffff, transparent: true, opacity: 0.7 }));
      w1.position.set(0, 0.25, 0);
      grp.add(w1);
    } else if (type === 'Fox') {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.5), accent);
      tail.position.set(0, 0.1, 0.5);
      grp.add(tail);
      const ear1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.1), mat);
      ear1.position.set(-0.15, 0.3, -0.2);
      grp.add(ear1);
      const ear2 = ear1.clone();
      ear2.position.x = 0.15;
      grp.add(ear2);
    } else {
      const w1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.25), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x7dd3fc, transparent: true, opacity: 0.8 }));
      w1.position.y = 0.2;
      grp.add(w1);
    }
    const eyeMat = new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x111111 });
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.05), eyeMat);
    e1.position.set(-0.12, 0.05, -0.32);
    grp.add(e1);
    const e2 = e1.clone();
    e2.position.x = 0.12;
    grp.add(e2);
    grp.userData.petType = type;
    grp.position.copy(this.playerPos).add(new THREE.Vector3(1.5, 0.8, 0));
    this.scene.add(grp);
    this.petGroups.push(grp);
  }

  removePet(type: PetType) {
    const i = this.petGroups.findIndex((p) => p.userData.petType === type);
    if (i >= 0) {
      this.scene.remove(this.petGroups[i]);
      this.petGroups.splice(i, 1);
    }
  }

  addSprinkler() {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.8, 8), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x38bdf8 }));
    body.position.y = 0.4;
    grp.add(body);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshStandardMaterial({ roughness: 0.88, color: 0x7dd3fc }));
    top.position.y = 0.9;
    grp.add(top);
    const rand = PLOT_POS[Math.floor(Math.random() * PLOT_POS.length)];
    grp.position.set(rand[0] + 1.5, 0, rand[1]);
    this.scene.add(grp);
    this.sprinklerGroups.push(grp);
  }

  plantCrop(plotIndex: number, seed: SeedDef) {
    const grp = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), new THREE.MeshStandardMaterial({ roughness: 0.88, color: seed.leafColor }));
    stem.position.y = 1.7;
    grp.add(stem);
    const leaves = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.5), new THREE.MeshStandardMaterial({ roughness: 0.88, color: seed.leafColor }));
    leaves.position.y = 2.05;
    grp.add(leaves);
    const fruit = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshStandardMaterial({ roughness: 0.88, color: seed.color }));
    fruit.position.y = 1.6;
    fruit.visible = false;
    grp.add(fruit);
    this.plots[plotIndex]?.add(grp);
    this.cropVisuals[plotIndex] = grp;
  }

  clearCrop(plotIndex: number) {
    const cv = this.cropVisuals[plotIndex];
    if (cv && this.plots[plotIndex]) this.plots[plotIndex]!.remove(cv);
    this.cropVisuals[plotIndex] = null;
  }

  setPlotWet(plotIndex: number, wet: boolean) {
    const m = this.plotMeshes[plotIndex];
    if (m) m.visible = wet;
  }

  updateCropVisual(plotIndex: number, crop: PlotCrop) {
    const grp = this.cropVisuals[plotIndex];
    if (!grp) return;
    const fruit = grp.children[2] as THREE.Mesh;
    const progress = Math.min(1, (Date.now() - crop.plantedAt) / (crop.growSec * 1000));
    const ready = progress >= 1;
    // 3-stage: sprout -> growing -> mature (fruit visible)
    grp.children[0].scale.setScalar(0.3 + progress * 0.7);
    grp.children[1].scale.setScalar(0.3 + progress * 0.7);
    if (fruit) {
      fruit.visible = progress > 0.4;
      const s = ready ? 1 : 0.3 + progress * 0.7;
      fruit.scale.setScalar(s * (crop.mutation === 'Giant' ? 2.2 : 1));
      if (crop.mutation === 'Golden') (fruit.material as THREE.MeshStandardMaterial).color.setHex(0xffd700);
      else if (crop.mutation === 'Shocked') (fruit.material as THREE.MeshStandardMaterial).color.setHex(0x67e8f9);
      else if (crop.mutation === 'Rainbow') {
        const hue = (Date.now() / 10) % 360 / 360;
        (fruit.material as THREE.MeshStandardMaterial).color.setHSL(hue, 0.9, 0.6);
      }
    }
  }

  getInteractTarget(): InteractTarget | null {
    const px = this.playerPos.x, pz = this.playerPos.z;
    let best: InteractTarget | null = null;
    for (const shop of SHOPS) {
      const d = Math.hypot(px - shop.pos[0], pz - shop.pos[1]);
      if (d < 4.5 && (!best || d < best.distance)) best = { kind: 'shop', shop, label: shop.name, distance: d };
    }
    if (this.isNearExpansionBoard()) {
      const d = Math.hypot(this.playerPos.x + 29, this.playerPos.z - 26);
      if (!best || d < best.distance) best = { kind: 'board', label: 'PLOT EXPANSION', distance: d };
    }
    for (let i = 0; i < PLOT_POS.length; i++) {
      if (i >= store.state.plotsUnlocked) continue;
      const [x, z] = PLOT_POS[i];
      const d = Math.hypot(px - x, pz - z);
      if (d < 6.1 && (!best || d < best.distance)) {
        const crop = store.plots[i];
        const label = crop ? (crop.ready ? `HARVEST ${SEED_BY_ID[crop.seedId]?.name ?? ''}` : `${SEED_BY_ID[crop.seedId]?.name ?? ''} ${Math.floor((Date.now() - crop.plantedAt) / (crop.growSec * 1000) * 100)}%`) : 'PLANT';
        best = { kind: 'plot', plotIndex: i, label, distance: d };
      }
    }
    return best;
  }

  triggerEggCooldown() {
    this.eggReadyAt = Date.now() + EGG_COOLDOWN_SEC * 1000;
    store.state.eggReadyAt = this.eggReadyAt;
  }

  resetEggCooldown() {
    this.eggReadyAt = Date.now();
    store.state.eggReadyAt = this.eggReadyAt;
  }

  teleport(x: number, z: number) {
    this.playerPos.set(x, 0, z);
    this.player.position.copy(this.playerPos);
  }

  setQuality(q: 'low' | 'medium' | 'high') {
    this.qualityApplied = null;
    store.state.settings.quality = q;
    this.applySettings();
  }

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', this.onMouseDown);
    el.addEventListener('wheel', this.onCameraWheel, { passive: false });
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onCameraWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance + Math.sign(e.deltaY) * 0.7, 5, 13);
  };

  private onBlur = () => {
    this.keys.clear();
    this.dragging = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };
  private onMouseDown = (e: MouseEvent) => {
    if (e.button === 2) {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      return;
    }
    if (e.button === 0) {
      const target = this.getInteractTarget();
      if (target) this.onInteract?.(target);
    }
  };
  private onMouseUp = () => {
    this.dragging = false;
  };
  private onMouseMove = (e: MouseEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.yaw -= dx * 0.005;
    this.pitch = Math.min(1.3, Math.max(0.05, this.pitch + dy * 0.005));
  };
  private onResize = () => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private static KB_DEFAULTS: Record<string, string> = {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
    jump: 'Space', interact: 'KeyE', backpack: 'KeyB', missions: 'KeyM',
  };

  private kb(action: string): string {
    return store.state.settings.keybinds?.[action] ?? GameEngine.KB_DEFAULTS[action] ?? 'KeyW';
  }

  private applySettings() {
    const st = store.state.settings;
    if (this.camera.fov !== st.fov) {
      this.camera.fov = st.fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.qualityApplied !== st.quality) {
      this.qualityApplied = st.quality;
      const pr = st.quality === 'low' ? 0.75 : st.quality === 'medium' ? 1 : Math.min(window.devicePixelRatio, 2);
      this.renderer.setPixelRatio(pr);
      this.renderer.shadowMap.enabled = st.quality !== 'low';
      this.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          const mat = mesh.material as THREE.Material;
          if (mat) mat.needsUpdate = true;
        }
      });
    }
  }
  private qualityApplied: 'low' | 'medium' | 'high' | null = null;

  private trailTimer = 0;

  private updateTrail(dt: number) {
    const trailId = store.state.trail;
    if (!trailId) return;
    const def = TRAIL_COLORS[trailId];
    if (!def) return;
    this.trailTimer -= dt;
    if (this.trailTimer > 0) return;
    this.trailTimer = 0.08;
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.25, 0.25),
      new THREE.MeshBasicMaterial({ color: def, transparent: true, opacity: 0.85 })
    );
    cube.position.copy(this.playerPos).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.2, (Math.random() - 0.5) * 0.4));
    cube.userData.life = 1;
    this.scene.add(cube);
    this.trailCubes.push(cube);
    if (this.trailCubes.length > 40) {
      const old = this.trailCubes.shift()!;
      this.scene.remove(old);
    }
  }
  private trailCubes: THREE.Mesh[] = [];

  private updateTrailFade(dt: number) {
    for (const c of this.trailCubes) {
      c.userData.life -= dt * 1.5;
      const mat = c.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, c.userData.life) * 0.85;
      c.scale.setScalar(Math.max(0.05, c.userData.life));
    }
    this.trailCubes = this.trailCubes.filter((c) => c.userData.life > 0);
  }

  private movePlayer(dt: number) {
    const speed = 8;
    const k = this.keys;
    const dir = new THREE.Vector3();
    if (k.has(this.kb('forward'))) dir.z -= 1;
    if (k.has(this.kb('back'))) dir.z += 1;
    if (k.has(this.kb('left'))) dir.x -= 1;
    if (k.has(this.kb('right'))) dir.x += 1;
    if (dir.lengthSq() > 0) {
      dir.normalize();
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const wx = dir.x * cos + dir.z * sin;
      const wz = -dir.x * sin + dir.z * cos;
      const nextX = this.playerPos.x + wx * speed * dt;
      const nextZ = this.playerPos.z + wz * speed * dt;
      // stay on the island (circle bound instead of square)
      const dist = Math.hypot(nextX, nextZ);
      const maxR = ISLAND_RADIUS - 2;
      if (dist <= maxR) {
        this.playerPos.x = nextX;
        this.playerPos.z = nextZ;
      } else {
        this.playerPos.x = (nextX / dist) * maxR;
        this.playerPos.z = (nextZ / dist) * maxR;
      }
      this.bobTime += dt * 10;
    }
    if (k.has(this.kb('jump')) && this.onGround) {
      this.velY = 8;
      this.onGround = false;
    }
    this.velY -= 22 * dt;
    this.playerPos.y += this.velY * dt;
    if (this.playerPos.y <= 0) {
      this.playerPos.y = 0;
      this.velY = 0;
      this.onGround = true;
    }
    this.player.position.copy(this.playerPos);
    this.player.rotation.y = this.yaw + Math.PI;

    const walking = dir.lengthSq() > 0;
    const swing = walking ? Math.sin(this.bobTime) * 0.6 : 0;
    const rest = 0.06;
    if (this.armL) this.armL.rotation.x = rest - swing;
    if (this.armR) this.armR.rotation.x = rest + swing;
    if (this.legL) this.legL.rotation.x = swing;
    if (this.legR) this.legR.rotation.x = -swing;

    const camDist = this.cameraDistance;
    const cx = this.playerPos.x + Math.sin(this.yaw) * Math.cos(this.pitch) * camDist;
    const cz = this.playerPos.z + Math.cos(this.yaw) * Math.cos(this.pitch) * camDist;
    const cy = this.playerPos.y + 3 + Math.sin(this.pitch) * camDist;
    this.camera.position.lerp(new THREE.Vector3(cx, cy, cz), 0.16);
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.9, this.playerPos.z);
  }

  private updatePets(dt: number) {
    for (const pet of this.petGroups) {
      const target = this.playerPos.clone().add(new THREE.Vector3(Math.sin(Date.now() / 700 + pet.id) * 1.6, 1.2, Math.cos(Date.now() / 700 + pet.id) * 1.6));
      pet.position.lerp(target, Math.min(1, dt * 3));
      pet.rotation.y = Date.now() / 400;
    }
  }

  private updateWeather(dt: number) {
    if (!this.weatherGroup) return;
    const pts = this.weatherGroup.children[0] as THREE.Points;
    const pos = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const kind = this.weatherGroup.name;
    const fall = kind === 'storm' ? 25 : 6;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - fall * dt;
      if (kind === 'meteor' || kind === 'admin') {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setX(i, x + dt * 3);
        pos.setZ(i, z + dt * 2);
      }
      if (y < 0) y = 20 + Math.random() * 15;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    if (kind === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 1.5 + Math.random() * 3;
        this.scene.background = new THREE.Color(0xdddddd);
        setTimeout(() => { if (!this.disposed) this.scene.background = new THREE.Color(0x555566); }, 120);
      }
    }
  }


  private updateSplash(dt: number) {
    for (const splash of this.splashParticles) {
      splash.userData.life -= dt;
      const mat = splash.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, splash.userData.life * 1.2);
      const pos = splash.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, pos.getY(i) - 3 * dt);
      }
      pos.needsUpdate = true;
      if (splash.userData.life <= 0) this.scene.remove(splash);
    }
    this.splashParticles = this.splashParticles.filter((s) => s.userData.life > 0);
  }

  private sprinklerTimer = 0;

  private updateSprinklers(dt: number) {
    if (this.sprinklerGroups.length === 0) return;
    this.sprinklerTimer -= dt;
    const spin = dt * 2.2;
    for (const sp of this.sprinklerGroups) {
      sp.rotation.y += spin;
    }
    if (this.sprinklerTimer > 0) return;
    this.sprinklerTimer = 0.35;
    for (const sp of this.sprinklerGroups) {
      const n = 14;
      const geo = new THREE.BufferGeometry();
      const posArr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        posArr[i * 3] = sp.position.x + (Math.random() - 0.5) * 4.5;
        posArr[i * 3 + 1] = 2.4 + Math.random() * 0.8;
        posArr[i * 3 + 2] = sp.position.z + (Math.random() - 0.5) * 4.5;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.16, transparent: true, opacity: 0.85 }));
      pts.userData.life = 0.9;
      this.scene.add(pts);
      this.splashParticles.push(pts);
    }
  }

  private updatePopups(dt: number) {
    for (const popup of this.popupSprites) {
      popup.userData.life -= dt;
      popup.position.y += 1.5 * dt;
      (popup.material as THREE.SpriteMaterial).opacity = Math.max(0, Math.min(1, popup.userData.life));
      if (popup.userData.life <= 0) this.scene.remove(popup);
    }
    this.popupSprites = this.popupSprites.filter((p) => p.userData.life > 0);
  }

  spawnWaterSplashAtPlot(plotIndex: number) {
    const [x, z] = PLOT_POS[plotIndex] ?? [0, 0];
    const n = 40;
    const geo = new THREE.BufferGeometry();
    const posArr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      posArr[i * 3] = x + (Math.random() - 0.5) * 3.5;
      posArr[i * 3 + 1] = 2.2 + Math.random() * 1.2;
      posArr[i * 3 + 2] = z + (Math.random() - 0.5) * 3.5;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x4fc3f7, size: 0.22, transparent: true, opacity: 0.95 }));
    pts.userData.life = 0.8;
    this.scene.add(pts);
    this.splashParticles.push(pts);
  }

  spawnCoinPopupAtPlot(plotIndex: number, value: number) {
    const [x, z] = PLOT_POS[plotIndex] ?? [0, 0];
    this.makeTextSprite(`+${value}$`, '#ffe066', 72, '#4a2f00').then((popup) => {
      if (this.disposed) return;
      popup.position.set(x, 2.8, z);
      popup.userData.life = 1.3;
      this.scene.add(popup);
      this.popupSprites.push(popup);
    });
  }

  private updateWorldLighting() {
    // A complete in-game day lasts four minutes; lighting and sky blend smoothly.
    const time = this.clock.elapsedTime;
    const cycle = (time / 240) * Math.PI * 2 + 0.7;
    const daylight = THREE.MathUtils.clamp(0.5 + 0.5 * Math.sin(cycle), 0, 1);
    const sunHeight = Math.sin(cycle);
    this.sunLight.position.set(Math.cos(cycle) * 48, 8 + Math.max(0, sunHeight) * 42, Math.sin(cycle) * 48);
    this.sunLight.intensity = 0.12 + daylight * 1.95;
    this.sunLight.color.copy(this.nightSun).lerp(this.daySun, daylight);
    this.ambientLight.intensity = 0.16 + daylight * 0.38;
    this.hemisphereLight.intensity = 0.22 + daylight * 0.78;
    this.blendedSky.copy(this.nightSky).lerp(this.daySky, daylight);
    this.blendedFog.copy(this.nightFog).lerp(this.dayFog, daylight);
    (this.scene.background as THREE.Color).copy(this.blendedSky);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(this.blendedFog);
    this.renderer.toneMappingExposure = 0.72 + daylight * 0.42;
    this.oceanMaterial.emissiveIntensity = 0.16 - daylight * 0.08;
  }

  private animate = () => {
    if (this.disposed) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.updateWorldLighting();
    this.applySettings();
    this.movePlayer(dt);
    this.updateTrail(dt);
    this.updateTrailFade(dt);
    this.updateSplash(dt);
    this.updatePopups(dt);
    this.updatePets(dt);
    this.updateWeather(dt);
    this.updateSprinklers(dt);
    const windTime = this.clock.elapsedTime;
    for (const foliage of this.foliageGroups) {
      const phase = foliage.userData.windPhase as number;
      foliage.rotation.z = Math.sin(windTime * 0.72 + phase) * 0.025;
      foliage.rotation.x = Math.cos(windTime * 0.58 + phase) * 0.018;
    }
    for (const wave of this.shorelineWaves) {
      const phase = wave.userData.phase as number;
      const pulse = (Math.sin(windTime * 0.55 + phase) + 1) * 0.5;
      const mat = wave.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.035 + pulse * 0.075;
      wave.scale.setScalar(0.985 + pulse * 0.025);
    }
    // animate crop visuals (3 stages + mutations)
    for (let i = 0; i < PLOT_POS.length; i++) {
      const crop = store.plots[i];
      if (crop) this.updateCropVisual(i, crop);
    }
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.animate);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    const el = this.renderer.domElement;
    el.removeEventListener('mousedown', this.onMouseDown);
    el.removeEventListener('wheel', this.onCameraWheel);
    this.renderer.dispose();
    if (el.parentElement) el.parentElement.removeChild(el);
  }
}

export { SHOPS, SEEDS };
