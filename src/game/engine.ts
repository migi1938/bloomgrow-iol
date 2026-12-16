import * as THREE from 'three';
import { SEED_BY_ID, SEEDS, PETS, type PetType, type SeedDef, EGG_COOLDOWN_SEC } from './config';
import { store, type PlotCrop } from './store';
import { sfx } from './audio';
import { COSMETICS } from './cosmetics';

const TRAIL_COLORS: Record<string, number> = {
  trail_gold: 0xffd700,
  trail_rainbow: 0xec4899,
};

const ISLAND_RADIUS = 60;
const YARD_POS: [number, number][] = [
  [-30, 18], [-30, -18], [30, 18], [30, -18],
];
// Crop interaction points sit on the planting rows nearest each yard entrance.
export const PLOT_POS: [number, number][] = [
  [-22, 18], [-22, -18], [22, 18], [22, -18],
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


function makeStudTexture(baseColor: string, studColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const cx = x * 32 + 16;
        const cy = y * 32 + 16;
        ctx.fillStyle = 'rgba(20,55,25,0.18)';
        ctx.fillRect(x * 32, y * 32, 32, 32);
        ctx.fillStyle = studColor;
        ctx.beginPath();
        ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.arc(cx - 1.5, cy - 1.8, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(25,65,35,0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 128; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(30, 30);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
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
  { id: 'seed', name: 'SEED SHOP', pos: [-26, -49], color: 0x8b5cf6, emoji: '🌱' },
  { id: 'sell', name: 'SELL CROPS', pos: [-15, -49], color: 0xf97316, emoji: '💰' },
  { id: 'egg', name: 'PET SHOP', pos: [15, -49], color: 0xfacc15, emoji: '🐾' },
  { id: 'utility', name: 'GEAR SHOP', pos: [26, -49], color: 0x38bdf8, emoji: '🛠️' },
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
  playerPos = new THREE.Vector3(0, 1.09, 6);
  velY = 0;
  onGround = true;
  dragging = false;
  lastX = 0;
  lastY = 0;
  plots: (THREE.Group | null)[] = [];
  plotMeshes: (THREE.Mesh | null)[] = [];
  cropVisuals: (THREE.Group | null)[] = [];
  petGroups: THREE.Group[] = [];
  private petMutationCheckAt = Date.now() + 15000;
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
  private petalPoints: THREE.Points | null = null;
  private plotOwnerSprites: (THREE.Sprite | null)[] = [null, null, null, null];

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
    // Procedural natural surfaces: mottled grass, worn stone paving, and fine beach sand.
    const grassTexture = makeNoiseTexture('#55a83f', '#b9dc79', 10);
    const pathTexture = makeNoiseTexture('#c8c7bb', '#8e9388', 8);
    const sandTexture = makeNoiseTexture('#d9c58f', '#927b55', 9);
    this.oceanMaterial = new THREE.MeshStandardMaterial({
      color: 0x2796c7, roughness: 0.3, metalness: 0.05,
      emissive: 0x062b3a, emissiveIntensity: 0.08,
    });

    const water = new THREE.Mesh(new THREE.BoxGeometry(260, 1, 260), this.oceanMaterial);
    water.position.y = -0.75;
    water.receiveShadow = true;
    this.scene.add(water);

    // A clean, square 120 x 120 Roblox-style grass island.
    const grass = new THREE.Mesh(
      new THREE.BoxGeometry(120, 1, 120),
      new THREE.MeshStandardMaterial({ color: 0xc0d9a0, map: grassTexture, roughness: 1 })
    );
    grass.position.y = 0.4;
    grass.receiveShadow = true;
    grass.castShadow = false;
    this.scene.add(grass);

    // Thin sandy edge gives the square island a finished, toy-like platform profile.
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(121.2, 0.5, 121.2),
      new THREE.MeshStandardMaterial({ color: 0xd9c18a, map: sandTexture, roughness: 1 })
    );
    edge.position.y = -0.32;
    edge.receiveShadow = true;
    this.scene.add(edge);

    // One straight, continuous blue-tiled boulevard from the south entrance to the shops.
    const walkway = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.18, 112),
      new THREE.MeshStandardMaterial({ color: 0xc0bdb2, map: pathTexture, roughness: 0.96 })
    );
    walkway.position.set(0, 1.0, 0);
    walkway.receiveShadow = true;
    walkway.castShadow = true;
    this.scene.add(walkway);

    // Blue curb strips frame the path without narrowing or obstructing it.
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x77766e, roughness: 0.96 });
    for (const x of [-10.15, 10.15]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 112), curbMat);
      curb.position.set(x, 1.02, 0);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }

    // Grand BloomGrow entrance arch frames the market boulevard.
    const archWood = new THREE.MeshStandardMaterial({ color: 0x754321, roughness: 0.88 });
    const archTrim = new THREE.MeshStandardMaterial({ color: 0xe5b96f, roughness: 0.72 });
    for (const x of [-11.4, 11.4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 8.2, 0.9), archWood);
      post.position.set(x, 4.9, -34);
      post.castShadow = true;
      post.receiveShadow = true;
      this.scene.add(post);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.38, 1.35), archTrim);
      cap.position.set(x, 9.05, -34);
      cap.castShadow = true;
      this.scene.add(cap);
      const lantern = new THREE.Group();
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.55), new THREE.MeshStandardMaterial({ color: 0xffe6a3, emissive: 0xffb43b, emissiveIntensity: 0.7 }));
      glow.position.y = 0.15;
      lantern.add(glow);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.42, 4), archWood);
      roof.position.y = 0.72;
      roof.rotation.y = Math.PI / 4;
      lantern.add(roof);
      lantern.position.set(x, 7.3, -33.3);
      this.scene.add(lantern);
      const light = new THREE.PointLight(0xffc76b, 0.55, 8);
      light.position.set(x, 7.5, -32.8);
      this.scene.add(light);
    }
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(24.0, 1.0, 1.1), archWood);
    archBeam.position.set(0, 9.0, -34);
    archBeam.castShadow = true;
    this.scene.add(archBeam);
    const archFace = new THREE.Mesh(new THREE.BoxGeometry(17.5, 2.25, 0.22), archTrim);
    archFace.position.set(0, 9.0, -33.38);
    this.scene.add(archFace);
    this.makeTextSprite('BloomGrow', '#754321', 64, '#fff7df').then((sign) => {
      sign.position.set(0, 9.0, -33.2);
      sign.scale.set(8.2, 1.15, 1);
      this.scene.add(sign);
    });

    // Colorful flower borders and warm path lanterns make the central route feel alive.
    const flowerColors = [0xff6fae, 0xffd45e, 0xffffff, 0xb99aff];
    for (let side of [-1, 1]) {
      for (let n = 0; n < 7; n++) {
        const x = side * 13.1;
        const z = -26 + n * 8.2;
        const bed = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 5.2), new THREE.MeshStandardMaterial({ color: 0x65452b, roughness: 1 }));
        bed.position.set(x, 1.0, z);
        bed.castShadow = true;
        bed.receiveShadow = true;
        this.scene.add(bed);
        for (let f = 0; f < 9; f++) {
          const flower = new THREE.Group();
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.55, 5), new THREE.MeshStandardMaterial({ color: 0x397b3b }));
          stem.position.y = 0.35;
          flower.add(stem);
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), new THREE.MeshStandardMaterial({ color: flowerColors[(f + n) % flowerColors.length], roughness: 0.75 }));
          bloom.position.y = 0.68;
          flower.add(bloom);
          flower.position.set(x + (Math.random() - 0.5) * 1.8, 1.15, z + (Math.random() - 0.5) * 4.2);
          this.scene.add(flower);
        }
      }
    }
    for (let z = -25; z <= 25; z += 12.5) {
      for (const x of [-9.2, 9.2]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 8), archWood);
        pole.position.set(x, 2.7, z);
        pole.castShadow = true;
        this.scene.add(pole);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffedbd, emissive: 0xffc45a, emissiveIntensity: 0.8 }));
        lamp.position.set(x, 4.45, z);
        this.scene.add(lamp);
        const light = new THREE.PointLight(0xffd28a, 0.28, 7);
        light.position.set(x, 4.4, z);
        this.scene.add(light);
      }
    }

    // Border trees and simple low-poly landscaping stay clear of the four yards and center lane.
    for (let i = 0; i < 20; i++) {
      const tree = this.makeTree();
      const side = i % 4;
      const offset = -48 + Math.floor(i / 4) * 24;
      const x = side === 0 ? -53 : side === 1 ? 53 : offset;
      const z = side === 2 ? -53 : side === 3 ? 53 : offset;
      tree.position.set(x, 0.9, z);
      tree.scale.setScalar(0.85 + (i % 3) * 0.12);
      this.scene.add(tree);
    }

    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x3f9d43, roughness: 1, flatShading: true });
    for (let i = 0; i < 32; i++) {
      const side = i % 4;
      const along = -48 + Math.floor(i / 4) * 13;
      const x = side < 2 ? (side === 0 ? -53 : 53) : along;
      const z = side >= 2 ? (side === 2 ? -53 : 53) : along;
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + (i % 3) * 0.2, 1), shrubMat);
      bush.position.set(x, 1.1, z);
      bush.scale.set(1.25, 0.85, 1);
      bush.castShadow = true;
      this.scene.add(bush);
    }

    // Natural stone outcrops and small flower beds soften the island's hard square edges.
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x777b70, roughness: 1, flatShading: true });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x587d43, roughness: 1 });
    for (let i = 0; i < 24; i++) {
      const side = i % 4;
      const along = -43 + Math.floor(i / 4) * 17;
      const x = side < 2 ? (side === 0 ? -46 : 46) : along;
      const z = side >= 2 ? (side === 2 ? -46 : 46) : along;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65 + (i % 3) * 0.28, 1), rockMat);
      rock.position.set(x, 0.95, z);
      rock.scale.set(1.25, 0.72 + (i % 2) * 0.2, 0.9);
      rock.rotation.set(i * 0.31, i * 0.7, i * 0.19);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.scene.add(rock);
      const moss = new THREE.Mesh(new THREE.SphereGeometry(0.42, 7, 6), mossMat);
      moss.position.set(x + 0.45, 1.02, z + 0.35);
      moss.scale.set(1.2, 0.45, 0.9);
      this.scene.add(moss);
    }

    const grassBladeMat = new THREE.MeshStandardMaterial({ color: 0x477c39, roughness: 1, side: THREE.DoubleSide });
    const flowerMats = [0xffe6a6, 0xffb8c9, 0xffffff, 0xd9c3ff].map((color) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.82, side: THREE.DoubleSide })
    );
    for (let i = 0; i < 52; i++) {
      const side = i % 4;
      const along = -43 + Math.floor(i / 4) * 6.6;
      const x = side < 2 ? (side === 0 ? -42 : 42) : along;
      const z = side >= 2 ? (side === 2 ? -42 : 42) : along;
      const patch = new THREE.Group();
      for (let blade = 0; blade < 4; blade++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65 + Math.random() * 0.35, 4), grassBladeMat);
        tuft.position.set((Math.random() - 0.5) * 0.55, 0.28, (Math.random() - 0.5) * 0.55);
        tuft.rotation.z = (Math.random() - 0.5) * 0.55;
        patch.add(tuft);
      }
      if (i % 2 === 0) {
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), flowerMats[i % flowerMats.length]);
        flower.position.set(0.22, 0.52, 0.12);
        patch.add(flower);
      }
      patch.position.set(x + (Math.random() - 0.5) * 2, 0.93, z + (Math.random() - 0.5) * 2);
      this.scene.add(patch);
    }

    // Decorative lamps along the outer edges, never in the center walkway.
    const metal = new THREE.MeshStandardMaterial({ color: 0x34465b, metalness: 0.45, roughness: 0.55 });
    const lampGlass = new THREE.MeshStandardMaterial({ color: 0xffe29a, emissive: 0xffb13b, emissiveIntensity: 0.8 });
    for (const x of [-55, 55]) {
      for (const z of [-38, -12, 14, 40]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 3, 8), metal);
        post.position.set(x, 1.9, z);
        post.castShadow = true;
        this.scene.add(post);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), lampGlass);
        lamp.position.set(x, 3.5, z);
        this.scene.add(lamp);
      }
    }

    // Soft animated shoreline rings retain the surrounding-water detail.
    for (let i = 0; i < 5; i++) {
      const waveMat = new THREE.MeshBasicMaterial({
        color: 0x8ce7f4, transparent: true, opacity: 0.12 - i * 0.014,
        depthWrite: false, side: THREE.DoubleSide,
      });
      const wave = new THREE.Mesh(new THREE.TorusGeometry(62 + i * 1.8, 0.055, 5, 128), waveMat);
      wave.rotation.x = -Math.PI / 2;
      wave.position.y = -0.18 + i * 0.012;
      wave.userData.phase = i * 1.25;
      this.scene.add(wave);
      this.shorelineWaves.push(wave);
    }

    // A light breeze carries cherry-blossom petals across the whole island.
    const petalGeometry = new THREE.BufferGeometry();
    const petalCount = 180;
    const petalPositions = new Float32Array(petalCount * 3);
    for (let i = 0; i < petalCount; i++) {
      petalPositions[i * 3] = (Math.random() - 0.5) * 112;
      petalPositions[i * 3 + 1] = 1.5 + Math.random() * 10;
      petalPositions[i * 3 + 2] = (Math.random() - 0.5) * 112;
    }
    petalGeometry.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
    const petalMaterial = new THREE.PointsMaterial({
      color: 0xffc5df, size: 0.24, transparent: true, opacity: 0.88,
      depthWrite: false, sizeAttenuation: true,
    });
    this.petalPoints = new THREE.Points(petalGeometry, petalMaterial);
    this.petalPoints.frustumCulled = false;
    this.scene.add(this.petalPoints);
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
    // Layered pink blossom crowns give the island its springtime cherry-grove look.
    const blossoms = [0xffb7d5, 0xffc9e0, 0xf59ac5, 0xffd9e9, 0xec86b8].map((color) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true })
    );
    const canopy = new THREE.Group();
    const clusters: [number, number, number, number][] = [
      [0, 4.15, 0, 2.15], [-1.15, 4.45, 0.1, 1.7], [1.08, 4.55, -0.12, 1.75],
      [0.05, 5.35, 0.85, 1.8], [-0.28, 5.55, -0.8, 1.72], [0.05, 6.35, 0, 1.48],
      [-1.45, 5.1, -0.75, 1.15], [1.42, 5.15, 0.72, 1.2],
    ];
    clusters.forEach(([x, y, z, size], i) => {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), blossoms[i % blossoms.length]);
      crown.position.set(x, y, z);
      crown.scale.set(1, 0.88 + (i % 3) * 0.08, 1);
      crown.castShadow = true;
      crown.receiveShadow = true;
      canopy.add(crown);
    });
    // Tiny bright blossom clusters add detail and keep the canopy from looking like one solid blob.
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xffe5f0, roughness: 0.8, emissive: 0x5c1838, emissiveIntensity: 0.08 });
    for (let i = 0; i < 18; i++) {
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.17 + Math.random() * 0.12, 7, 6), petalMat);
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.8 + Math.random() * 1.45;
      bloom.position.set(Math.cos(angle) * radius, 4.2 + Math.random() * 2.0, Math.sin(angle) * radius);
      bloom.castShadow = true;
      canopy.add(bloom);
    }
    canopy.userData.windPhase = Math.random() * Math.PI * 2;
    grp.add(canopy);
    this.foliageGroups.push(canopy);
    return grp;
  }

  private buildFarm() {
    const dirtMat = new THREE.MeshStandardMaterial({
      color: 0x80502d, map: makeNoiseTexture('#80502d', '#3a2416', 3), roughness: 1,
    });
    const wetMat = new THREE.MeshStandardMaterial({ color: 0x39291e, roughness: 0.42, metalness: 0.02 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a32, roughness: 0.92 });
    const rail = new THREE.MeshStandardMaterial({ color: 0xc28a4d, roughness: 0.9 });
    const signBoard = new THREE.MeshStandardMaterial({ color: 0x754522, roughness: 0.92 });
    const signTrim = new THREE.MeshStandardMaterial({ color: 0xe1b36d, roughness: 0.82 });

    const yardGrassMat = new THREE.MeshStandardMaterial({
      color: 0xb6ce98, map: makeNoiseTexture('#668c4e', '#b8cf91', 8), roughness: 1,
    });
    YARD_POS.forEach(([cx, cz], i) => {
      const plot = new THREE.Group();
      const isLeft = cx < 0;
      const inward = isLeft ? 1 : -1;

      // Bright lawn yard pad.
      const lawn = new THREE.Mesh(
        new THREE.BoxGeometry(34, 0.16, 26),
        yardGrassMat
      );
      lawn.position.y = 0.98;
      lawn.receiveShadow = true;
      plot.add(lawn);

      // Three raised, rich-soil beds with timber edging and visible planting furrows.
      const bedWood = new THREE.MeshStandardMaterial({ color: 0x9a6538, roughness: 0.94 });
      const furrowMat = new THREE.MeshStandardMaterial({ color: 0x57351f, roughness: 1 });
      for (const x of [-8, 0, 8]) {
        const bed = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, 18), dirtMat);
        bed.position.set(x, 1.12, 0);
        bed.castShadow = true;
        bed.receiveShadow = true;
        plot.add(bed);
        // Four subtle furrows make each bed read as a real planted garden row.
        for (const fx of [-1.35, -0.45, 0.45, 1.35]) {
          const furrow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 16.9), furrowMat);
          furrow.position.set(x + fx, 1.28, 0);
          plot.add(furrow);
        }
        // Raised wooden borders around the soil.
        for (const z of [-9.15, 9.15]) {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.22, 0.22), bedWood);
          rim.position.set(x, 1.3, z);
          rim.castShadow = true;
          plot.add(rim);
        }
        for (const side of [-1, 1]) {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 18.2), bedWood);
          rim.position.set(x + side * 2.42, 1.3, 0);
          rim.castShadow = true;
          plot.add(rim);
        }
      }
      // Flat stepping stones create a tidy path from the gate into the garden.
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb8b6a5, roughness: 1 });
      for (let n = 0; n < 5; n++) {
        const stone = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.15), stoneMat);
        stone.position.set(inward * (n % 2 ? 4.4 : 5.8), 1.13, -5 + n * 2.5);
        stone.rotation.y = (n % 2 ? 0.12 : -0.1);
        stone.receiveShadow = true;
        plot.add(stone);
      }

      // Watered soil overlay follows the bed nearest the entrance.
      const wet = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.3, 17.8), wetMat);
      wet.position.set(inward * 8, 1.13, 0);
      wet.visible = false;
      plot.add(wet);
      this.plotMeshes[i] = wet;

      // Perimeter fence: the side facing the blue boulevard has a wide, open gate.
      const post = (x: number, z: number, h = 1.65) => {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.34), wood);
        p.position.set(x, 1.0 + h / 2, z);
        p.castShadow = true;
        plot.add(p);
      };
      const railSegment = (x: number, z: number, w: number, d: number) => {
        for (const y of [1.55, 2.12]) {
          const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), rail);
          r.position.set(x, y, z);
          r.castShadow = true;
          plot.add(r);
        }
        // Closely spaced wooden pickets give the fence a classic garden look.
        const horizontal = w >= d;
        const length = horizontal ? w : d;
        const count = Math.max(2, Math.floor(length / 2.35));
        for (let n = 1; n < count; n++) {
          const offset = -length / 2 + (length * n) / count;
          const picket = new THREE.Mesh(
            new THREE.BoxGeometry(horizontal ? 0.16 : 0.2, 0.82, horizontal ? 0.2 : 0.16),
            rail
          );
          picket.position.set(x + (horizontal ? offset : 0), 1.82, z + (horizontal ? 0 : offset));
          picket.castShadow = true;
          plot.add(picket);
        }
      };
      for (const x of [-17, 17]) {
        post(x, -13); post(x, 13);
      }
      for (const z of [-13, 13]) {
        post(-17, z); post(17, z);
        railSegment(0, z, 34, 0.2);
      }
      // Back and outer side are continuous; the inner side is split around the entrance.
      const outerX = isLeft ? -17 : 17;
      railSegment(outerX, 0, 0.2, 26);
      const innerX = isLeft ? 17 : -17;
      railSegment(innerX, -8.1, 0.2, 9.8);
      railSegment(innerX, 8.1, 0.2, 9.8);
      post(innerX, -3.1); post(innerX, 3.1);

      // A little open gate frame and a readable player sign beside the entrance.
      const gateTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 6.2), rail);
      gateTop.position.set(innerX, 2.55, 0);
      gateTop.castShadow = true;
      plot.add(gateTop);
      const signX = innerX + inward * 2.4;
      const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.75, 0.22), wood);
      signPost.position.set(signX, 1.85, 3.8);
      signPost.castShadow = true;
      plot.add(signPost);
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.05, 0.18), signBoard);
      board.position.set(signX, 2.25, 3.8);
      board.castShadow = true;
      plot.add(board);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.12, 0.22), signTrim);
      trim.position.set(signX, 2.82, 3.8);
      plot.add(trim);

      // Warm corner caps make each yard easy to spot from the center path.
      for (const [lx, lz] of [[-17, -13], [17, -13], [-17, 13], [17, 13]] as [number, number][]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.42), signTrim);
        cap.position.set(lx, 2.0, lz);
        plot.add(cap);
      }

      plot.position.set(cx, 0, cz);
      this.scene.add(plot);
      this.plots[i] = plot;
      this.cropVisuals[i] = null;

      this.makeTextSprite('THIS IS YOUR PLOT', '#fff1cf', 22, '#38210f').then((sp) => {
        sp.position.set(cx + signX, 2.28, cz + 3.68);
        sp.scale.set(3.1, 0.62, 1);
        if (!this.disposed) this.scene.add(sp);
        else { sp.material.dispose(); if (sp.material.map) sp.material.map.dispose(); }
      });
    });

    // Farm identity sign sits at the far west edge so the boulevard stays clear.
    const postMat = wood;
    for (const z of [-3.2, 3.2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.2, 0.28), postMat);
      p.position.set(-54, 2.1, z);
      p.castShadow = true;
      this.scene.add(p);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.8, 6.8), signBoard);
    sign.position.set(-54, 4.0, 0);
    sign.castShadow = true;
    this.scene.add(sign);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 7.0), signTrim);
    trim.position.set(-54, 4.92, 0);
    this.scene.add(trim);
    const glow = new THREE.PointLight(0xffd98a, 0.7, 9);
    glow.position.set(-52.5, 5.1, 0);
    this.scene.add(glow);
    this.refreshFarmSign();

    // Plot expansion board is moved to the south-west edge, away from all garden entrances.
    const expansion = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 0.16), signBoard);
    panel.position.y = 2.1;
    panel.castShadow = true;
    expansion.add(panel);
    const boardPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.7, 0.18), wood);
    boardPost.position.y = 0.85;
    expansion.add(boardPost);
    expansion.position.set(-52, 0, 48);
    this.scene.add(expansion);
    this.expansionBoard = expansion;
    this.makeTextSprite('PLOT EXPANSION', '#ffd9a0', 42, '#3b2100').then((sp) => {
      sp.position.set(-52, 3.35, 48);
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
      sp.position.set(-53.78, 4.05, 0);
      sp.rotation.y = Math.PI / 2;
      sp.scale.set(5.5, 1.05, 1);
      this.farmSignSprite = sp;
      this.scene.add(sp);
    });
  }

  isPlotUnlocked(index: number): boolean {
    return index < store.state.plotsUnlocked;
  }

  isNearExpansionBoard(): boolean {
    return Math.hypot(this.playerPos.x + 52, this.playerPos.z - 48) < 4;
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
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a5a2b, roughness: 0.9 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x633718, roughness: 0.95 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xfff0cf, roughness: 0.86 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    const fruitColors = [0xff3d35, 0xffc928, 0x31c96b, 0x8b54df, 0xff7b24, 0x42c8f5];

    for (const shop of SHOPS) {
      const grp = new THREE.Group();
      const colorMat = new THREE.MeshStandardMaterial({ color: shop.color, roughness: 0.82 });
      const darkColor = new THREE.MeshStandardMaterial({ color: new THREE.Color(shop.color).multiplyScalar(0.72), roughness: 0.9 });

      const foundation = new THREE.Mesh(new THREE.BoxGeometry(9.3, 0.42, 8.0), cream);
      foundation.position.y = 1.02;
      foundation.receiveShadow = true;
      grp.add(foundation);

      // Warm wooden market stall with an open front, like the Growden reference.
      const back = new THREE.Mesh(new THREE.BoxGeometry(8.7, 3.7, 0.38), wood);
      back.position.set(0, 2.95, -3.55);
      back.castShadow = true;
      grp.add(back);
      const innerWall = new THREE.Mesh(new THREE.BoxGeometry(8.25, 3.25, 0.08), cream);
      innerWall.position.set(0, 3.0, -3.31);
      grp.add(innerWall);

      for (const x of [-4.25, 4.25]) {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.55, 7.0), darkColor);
        side.position.set(x, 2.85, -0.1);
        side.castShadow = true;
        grp.add(side);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.15, 0.38), wood);
        post.position.set(x, 3.0, 3.25);
        post.castShadow = true;
        grp.add(post);
      }

      // Flat market roof and the bold alternating striped awning.
      const roof = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.48, 8.3), darkColor);
      roof.position.set(0, 5.0, -0.05);
      roof.castShadow = true;
      grp.add(roof);
      for (let n = 0; n < 8; n++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(1.22, 0.22, 2.35),
          n % 2 === 0 ? colorMat : white
        );
        stripe.position.set(-4.27 + n * 1.22, 5.12, 3.0);
        stripe.castShadow = true;
        grp.add(stripe);
        const valance = new THREE.Mesh(
          new THREE.BoxGeometry(1.22, 0.72, 0.18),
          n % 2 === 0 ? colorMat : white
        );
        valance.position.set(-4.27 + n * 1.22, 4.72, 4.12);
        grp.add(valance);
      }
      const canopyTop = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.18, 2.5), colorMat);
      canopyTop.position.set(0, 5.28, 3.0);
      grp.add(canopyTop);

      // Large wooden shop sign mounted above the awning.
      const signFrame = new THREE.Mesh(new THREE.BoxGeometry(7.0, 1.7, 0.42), darkWood);
      signFrame.position.set(0, 6.55, -0.05);
      signFrame.castShadow = true;
      grp.add(signFrame);
      const signFace = new THREE.Mesh(new THREE.BoxGeometry(6.65, 1.38, 0.12), cream);
      signFace.position.set(0, 6.55, 0.19);
      grp.add(signFace);
      const signTop = new THREE.Mesh(new THREE.BoxGeometry(7.15, 0.16, 0.48), wood);
      signTop.position.set(0, 7.42, -0.05);
      grp.add(signTop);

      // Chunky wooden counter, pale stone top, and colorful produce display.
      const counterBody = new THREE.Mesh(new THREE.BoxGeometry(7.7, 1.15, 1.25), wood);
      counterBody.position.set(0, 1.78, 2.6);
      counterBody.castShadow = true;
      grp.add(counterBody);
      const counterTop = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.2, 1.5), cream);
      counterTop.position.set(0, 2.46, 2.55);
      counterTop.castShadow = true;
      grp.add(counterTop);
      for (let n = 0; n < 4; n++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.72, 0.08), darkWood);
        panel.position.set(-2.55 + n * 1.7, 1.78, 3.24);
        grp.add(panel);
      }

      // Shelves and garden tools make each stall feel like a real little shop.
      for (const y of [3.15, 4.0]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.55), wood);
        shelf.position.set(-2.2, y, -2.95);
        grp.add(shelf);
      }
      for (let n = 0; n < 5; n++) {
        const jar = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.5 + (n % 2) * 0.22, 0.38),
          new THREE.MeshStandardMaterial({ color: fruitColors[(n + (shop.id === 'seed' ? 1 : 0)) % fruitColors.length], roughness: 0.55 })
        );
        jar.position.set(-3.3 + n * 0.55, 3.5, -2.78);
        grp.add(jar);
      }

      // Display bins with bright oversized fruit, seeds, or gear.
      for (let n = 0; n < 4; n++) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.62, 1.0), n % 2 ? wood : darkColor);
        crate.position.set(-2.8 + n * 1.85, 2.9, 0.65);
        crate.castShadow = true;
        grp.add(crate);
        for (let f = 0; f < 3; f++) {
          const produce = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 9, 8),
            new THREE.MeshStandardMaterial({ color: fruitColors[(n * 2 + f) % fruitColors.length], roughness: 0.58 })
          );
          produce.position.set(-3.25 + n * 1.85 + f * 0.42, 3.38 + (f % 2) * 0.08, 0.65 + (f % 2) * 0.16);
          produce.castShadow = true;
          grp.add(produce);
        }
      }

      grp.position.set(shop.pos[0], 0, shop.pos[1]);
      this.scene.add(grp);

      const npc = { ...shop, pos: [shop.pos[0], shop.pos[1] + 3.7] as [number, number] };
      this.buildShopkeeper(npc);
      this.makeTextSprite(shop.name, '#8b4b1f', 46, '#fff4d9').then((sp) => {
        sp.position.set(shop.pos[0], 6.55, shop.pos[1] + 0.2);
        sp.scale.set(5.8, 1.05, 1);
        this.scene.add(sp);
      });

      const lamp = new THREE.PointLight(shop.color, 0.35, 9);
      lamp.position.set(shop.pos[0], 5.4, shop.pos[1] + 1.5);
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
    npc.rotation.y = 0;
    npc.name = 'shopkeeper-' + shop.id;
    this.scene.add(npc);

    const marker = new THREE.PointLight(shop.color, 0.7, 5);
    marker.position.set(npc.position.x, 3.2, npc.position.z);
    this.scene.add(marker);
  }



  private buildSkyDecor() {
    for (let i = 0; i < 8; i++) {
      const cloud = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ roughness: 1, color: 0xffffff });
      for (let j = 0; j < 5; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1.25 + Math.random() * 0.85, 12, 9), mat);
        puff.position.set(j * 1.65 - 3.3, Math.random() * 0.45, Math.random() * 1.1 - 0.55);
        puff.scale.set(1.35, 0.72 + Math.random() * 0.2, 1);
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

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.2, 0.64), shirt);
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

    this.armL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1, 0.34), skin);
    this.armL.position.set(-0.72, 1.5, 0);
    this.armL.geometry.translate(0, -0.35, 0);
    grp.add(this.armL);
    this.armR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1, 0.34), skin);
    this.armR.position.set(0.72, 1.5, 0);
    this.armR.geometry.translate(0, -0.35, 0);
    grp.add(this.armR);

    this.legL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 0.38), pants);
    this.legL.position.set(-0.28, 0.9, 0);
    this.legL.geometry.translate(0, -0.35, 0);
    grp.add(this.legL);
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x202b38, roughness: 0.72 });
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.55), shoeMat);
    shoeL.position.set(0, -0.72, 0.09);
    shoeL.castShadow = true;
    this.legL.add(shoeL);
    this.legR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 0.38), pants);
    this.legR.position.set(0.28, 0.9, 0);
    this.legR.geometry.translate(0, -0.35, 0);
    grp.add(this.legR);
    const shoeR = shoeL.clone();
    shoeR.position.x = 0;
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
      const meteorMat = new THREE.MeshStandardMaterial({
        color: kind === 'admin' ? 0xe879f9 : 0xff6b35,
        emissive: kind === 'admin' ? 0x9d174d : 0xc2410c,
        emissiveIntensity: 2.2,
        roughness: 0.25,
        metalness: 0.05,
      });
      const meteorGeo = new THREE.SphereGeometry(0.22, 8, 8);
      const trailMat = new THREE.MeshBasicMaterial({
        color: kind === 'admin' ? 0xf0abfc : 0xffb15c,
        transparent: true,
        opacity: 0.78,
      });
      const trailGeo = new THREE.CylinderGeometry(0.025, 0.12, 2.6, 6);
      for (let i = 0; i < 22; i++) {
        const streak = new THREE.Group();
        const core = new THREE.Mesh(meteorGeo, meteorMat);
        const tail = new THREE.Mesh(trailGeo, trailMat);
        tail.position.y = 1.25;
        streak.add(core, tail);
        streak.position.set((Math.random() - 0.5) * 110, 12 + Math.random() * 28, (Math.random() - 0.5) * 110);
        streak.rotation.z = -0.55;
        streak.userData.fallSpeed = 13 + Math.random() * 12;
        grp.add(streak);
      }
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
    const existing = this.petGroups.find((p) => p.userData.petType === type);
    if (existing?.userData.homePlotIndex === store.state.ownedPlotIndex) return;
    if (existing) this.removePet(type);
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
    // Pets live in the owner's garden instead of following the player.
    const yardIndex = Math.max(0, Math.min(3, store.state.ownedPlotIndex));
    const [yardX, yardZ] = YARD_POS[yardIndex];
    const petIndex = this.petGroups.length;
    const petSide = yardX < 0 ? 1 : -1;
    const home = new THREE.Vector3(yardX + petSide * 12.5, 1.15, yardZ + ((petIndex % 3) - 1) * 3.2);
    grp.userData.homePlotIndex = yardIndex;
    grp.userData.homeX = home.x;
    grp.userData.homeY = home.y;
    grp.userData.homeZ = home.z;
    grp.position.copy(home);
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
    // Oversized fruit trees make each planted crop easy to see across the garden.
    grp.scale.setScalar(1.85);

    // A proper fruit tree: tapered wooden trunk, layered leafy crown, and
    // several round fruits that appear as the tree reaches maturity.
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.22, 1.8, 9),
      new THREE.MeshStandardMaterial({ color: 0x80502b, roughness: 0.95 })
    );
    trunk.position.y = 1.45;
    grp.add(trunk);

    const canopy = new THREE.Group();
    const leafMaterial = new THREE.MeshStandardMaterial({ color: seed.leafColor, roughness: 0.82 });
    const crownParts: [number, number, number, number][] = [
      [0, 2.65, 0, 0.95],
      [-0.52, 2.35, 0.08, 0.68],
      [0.5, 2.35, -0.08, 0.7],
      [0, 2.3, 0.48, 0.66],
      [0, 2.3, -0.48, 0.66],
    ];
    for (const [x, y, z, size] of crownParts) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 10), leafMaterial);
      leaf.position.set(x, y, z);
      leaf.scale.y = 0.82;
      canopy.add(leaf);
    }
    grp.add(canopy);

    const fruitGroup = new THREE.Group();
    const fruitMaterial = new THREE.MeshStandardMaterial({
      color: seed.color, roughness: 0.48, metalness: 0.02,
      emissive: seed.color, emissiveIntensity: 0.08,
    });
    const fruitPositions: [number, number, number][] = [
      [-0.55, 2.55, 0.28], [0.52, 2.58, -0.2], [0.05, 2.88, 0.48],
      [-0.12, 2.35, -0.52], [0.38, 2.3, 0.42],
    ];
    for (const [x, y, z] of fruitPositions) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), fruitMaterial);
      fruit.position.set(x, y, z);
      fruitGroup.add(fruit);
    }
    fruitGroup.visible = false;
    grp.add(fruitGroup);

    const yard = YARD_POS[plotIndex] ?? [0, 0];
    grp.position.set(PLOT_POS[plotIndex][0] - yard[0], 0, PLOT_POS[plotIndex][1] - yard[1]);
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
    const fruitGroup = grp.children[2] as THREE.Group;
    const progress = Math.min(1, (Date.now() - crop.plantedAt) / (crop.growSec * 1000));
    const growth = 0.28 + progress * 0.72;
    const mutationScale = crop.mutation === 'Giant' ? 1.45 : 1;
    // Sapling -> leafy young tree -> mature fruit tree.
    grp.children[0].scale.set(growth, growth, growth);
    grp.children[1].scale.setScalar(growth * mutationScale);
    if (fruitGroup) {
      fruitGroup.visible = progress > 0.55;
      const fruitScale = (0.45 + progress * 0.55) * (crop.mutation === 'Giant' ? 1.6 : 1);
      fruitGroup.scale.setScalar(fruitScale);
      for (const child of fruitGroup.children) {
        const fruit = child as THREE.Mesh;
        const material = fruit.material as THREE.MeshStandardMaterial;
        if (crop.mutation === 'Golden') material.color.setHex(0xffd700);
        else if (crop.mutation === 'Shocked') material.color.setHex(0x67e8f9);
        else if (crop.mutation === 'Rainbow') {
          const hue = (Date.now() / 10) % 360 / 360;
          material.color.setHSL(hue, 0.9, 0.6);
        } else if (crop.mutation === 'ChiChi') material.color.setHex(0xff4fd8);
        else material.color.setHex(SEED_BY_ID[crop.seedId]?.color ?? 0xef4444);
      }
    }
  }

  setPlotOwners(owners: (string | null)[], claimTimes?: (number | null)[]) {
    this.plotOwnerClaims = owners.map((name, i) => ({
      name,
      expiresAt: claimTimes && claimTimes[i] ? claimTimes[i]! : null,
    }));
    for (let i = 0; i < owners.length && i < 4; i++) {
      this.refreshPlotOwnerSprite(i);
    }
  }

  private plotOwnerClaims: { name: string | null; expiresAt: number | null }[] = [
    { name: null, expiresAt: null }, { name: null, expiresAt: null },
    { name: null, expiresAt: null }, { name: null, expiresAt: null },
  ];

  private plotOwnerSpriteTimer = 0;

  // Rebuild one yard sign with the current owner + countdown text.
  private refreshPlotOwnerSprite(i: number) {
    const old = this.plotOwnerSprites[i];
    if (old) {
      this.scene.remove(old);
      old.material.dispose();
      old.material.map?.dispose();
    }
    this.plotOwnerSprites[i] = null;
    const claim = this.plotOwnerClaims[i] ?? { name: null, expiresAt: null };
    const name = claim.name;
    const isMine = !!name && name.toLowerCase() === store.state.name.toLowerCase();
    let label: string;
    if (isMine) {
      label = 'YOUR PLOT';
    } else if (name) {
      const remain = claim.expiresAt ? Math.max(0, Math.ceil((claim.expiresAt - Date.now()) / 1000)) : null;
      label = `OWNED BY ${name.toUpperCase().slice(0, 11)}${remain != null ? ` · ${remain}s` : ''}`;
    } else {
      label = 'AVAILABLE';
    }
    this.makeTextSprite(label, name ? '#ffffff' : '#c8f5c2', 18, '#24351f').then((sp) => {
      if (this.disposed) {
        sp.material.dispose();
        sp.material.map?.dispose();
        return;
      }
      const [cx, cz] = YARD_POS[i];
      const signX = (cx < 0 ? 17 : -17) + (cx < 0 ? 2.4 : -2.4);
      sp.position.set(cx + signX, 1.53, cz + 3.68);
      sp.scale.set(2.7, 0.34, 1);
      this.scene.add(sp);
      this.plotOwnerSprites[i] = sp;
    });
  }

  // Called each frame; re-renders countdown signs once per second so they tick live.
  private updatePlotOwnerSprites(dt: number) {
    this.plotOwnerSpriteTimer -= dt;
    if (this.plotOwnerSpriteTimer > 0) return;
    this.plotOwnerSpriteTimer = 1;
    for (let i = 0; i < 4; i++) {
      const claim = this.plotOwnerClaims[i];
      if (!claim?.name || claim.name.toLowerCase() === store.state.name.toLowerCase()) continue;
      if (claim.expiresAt == null) continue;
      const remain = Math.ceil((claim.expiresAt - Date.now()) / 1000);
      if (remain <= 0) {
        this.plotOwnerClaims[i] = { name: null, expiresAt: null };
      }
      this.refreshPlotOwnerSprite(i);
    }
  }

  getInteractTarget(): InteractTarget | null {
    const px = this.playerPos.x, pz = this.playerPos.z;
    let best: InteractTarget | null = null;
    for (const shop of SHOPS) {
      const d = Math.hypot(px - shop.pos[0], pz - (shop.pos[1] + 3.5));
      if (d < 4.5 && (!best || d < best.distance)) best = { kind: 'shop', shop, label: shop.name, distance: d };
    }
    if (this.isNearExpansionBoard()) {
      const d = Math.hypot(this.playerPos.x + 52, this.playerPos.z - 48);
      if (!best || d < best.distance) best = { kind: 'board', label: 'PLOT EXPANSION', distance: d };
    }
    for (let i = 0; i < PLOT_POS.length; i++) {
      if (i !== store.state.ownedPlotIndex) continue;
      if (i >= store.state.plotsUnlocked) continue;
      const [x, z] = PLOT_POS[i];
      const d = Math.hypot(px - x, pz - z);
      if (d < 11.5 && (!best || d < best.distance)) {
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
    this.playerPos.set(x, this.getGroundHeight(x, z), z);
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

  // Return the top surface height for the island, center path, and raised garden lawns.
  private getGroundHeight(x: number, z: number): number {
    if (Math.abs(x) <= 10.2 && Math.abs(z) <= 56) return 1.09;
    for (const [cx, cz] of YARD_POS) {
      if (Math.abs(x - cx) <= 17 && Math.abs(z - cz) <= 13) return 1.06;
    }
    return 0.9;
  }

  // Fence collision uses the same dimensions as the visible yard rails.
  private hitsGardenFence(x: number, z: number): boolean {
    const radius = 0.72;
    for (const [cx, cz] of YARD_POS) {
      const lx = x - cx;
      const lz = z - cz;
      const withinZ = Math.abs(lz) <= 13 + radius;
      const withinX = Math.abs(lx) <= 17 + radius;
      if (!withinX || !withinZ) continue;

      // Front/back rails run the full width of each yard.
      if (Math.abs(Math.abs(lz) - 13) < radius && Math.abs(lx) <= 17) return true;

      // Outer side is fully fenced.
      const outerX = cx < 0 ? -17 : 17;
      if (Math.abs(lx - outerX) < radius && Math.abs(lz) <= 13) return true;

      // Inner fence has a real opening for the gate; rails stop on either side.
      const innerX = cx < 0 ? 17 : -17;
      if (Math.abs(lx - innerX) < radius && Math.abs(lz) <= 13) {
        const yardIndex = YARD_POS.findIndex(([gx, gz]) => gx === cx && gz === cz);
        if (Math.abs(lz) > 3.1 || yardIndex !== store.state.ownedPlotIndex) return true;
      }
    }
    return false;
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
      const nextX = THREE.MathUtils.clamp(this.playerPos.x + wx * speed * dt, -58, 58);
      const nextZ = THREE.MathUtils.clamp(this.playerPos.z + wz * speed * dt, -58, 58);

      // Resolve each axis separately so players slide along fences instead of getting stuck.
      const canMoveX = !this.hitsGardenFence(nextX, this.playerPos.z);
      const canMoveZ = !this.hitsGardenFence(this.playerPos.x, nextZ);
      if (canMoveX) this.playerPos.x = nextX;
      if (canMoveZ) this.playerPos.z = nextZ;
      this.bobTime += dt * 10;
    }
    if (k.has(this.kb('jump')) && this.onGround) {
      this.velY = 8;
      this.onGround = false;
    }
    this.velY -= 22 * dt;
    this.playerPos.y += this.velY * dt;
    const floorY = this.getGroundHeight(this.playerPos.x, this.playerPos.z);
    if (this.playerPos.y <= floorY) {
      this.playerPos.y = floorY;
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

  private remotePlayers = new Map<string, { group: THREE.Group; target: THREE.Vector3; yaw: number; lastSeen: number }>();

  updateRemotePlayer(key: string, name: string, x: number, y: number, z: number, yaw: number) {
    if (!key || ![x, y, z, yaw].every(Number.isFinite)) return;
    let remote = this.remotePlayers.get(key);
    if (!remote) {
      const group = this.player.clone(true);
      group.position.set(x, y, z);
      group.rotation.y = yaw + Math.PI;
      // Give each visitor a visible name above their character.
      const oldTag = group.children.find((child) => child instanceof THREE.Sprite && child.position.y > 3);
      if (oldTag) group.remove(oldTag);
      group.add(this.makeNametag(name.slice(0, 18)));
      this.scene.add(group);
      remote = { group, target: new THREE.Vector3(x, y, z), yaw, lastSeen: Date.now() };
      this.remotePlayers.set(key, remote);
    }
    remote.target.set(x, y, z);
    remote.yaw = yaw;
    remote.lastSeen = Date.now();
  }

  private updateRemotePlayers() {
    const now = Date.now();
    for (const [key, remote] of this.remotePlayers) {
      if (now - remote.lastSeen > 8000) {
        this.scene.remove(remote.group);
        this.remotePlayers.delete(key);
        continue;
      }
      remote.group.position.lerp(remote.target, 0.32);
      remote.group.rotation.y = remote.yaw + Math.PI;
    }
  }

  private updatePets(dt: number) {
    const now = Date.now();
    const yardIndex = Math.max(0, Math.min(3, store.state.ownedPlotIndex));
    const [yardX, yardZ] = YARD_POS[yardIndex];
    for (const pet of this.petGroups) {
      // Pets are anchored inside the currently owned garden and never follow the player away.
      if (pet.userData.homePlotIndex !== yardIndex) {
        const petIndex = this.petGroups.indexOf(pet);
        const petSide = yardX < 0 ? 1 : -1;
        pet.userData.homePlotIndex = yardIndex;
        pet.userData.homeX = yardX + petSide * 12.5;
        pet.userData.homeY = 1.15;
        pet.userData.homeZ = yardZ + ((petIndex % 3) - 1) * 3.2;
      }
      pet.position.x = pet.userData.homeX ?? pet.position.x;
      pet.position.z = pet.userData.homeZ ?? pet.position.z;
      pet.position.y = (pet.userData.homeY ?? 1.15) + Math.sin(now / 420 + this.petGroups.indexOf(pet)) * 0.09;
      pet.rotation.y = Math.sin(now / 1800 + this.petGroups.indexOf(pet)) * 0.18;
    }
    // Each garden pet has a small chance to bless one crop with the limited Chi Chi mutation.
    if (this.petGroups.length > 0 && now >= this.petMutationCheckAt) {
      this.petMutationCheckAt = now + 15000;
      const candidates = store.plots.map((crop, index) => ({ crop, index })).filter(({ crop }) => crop && !crop.mutation);
      const chance = Math.min(0.18, this.petGroups.length * 0.02);
      if (candidates.length > 0 && Math.random() < chance) {
        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        if (chosen.crop) {
          chosen.crop.mutation = 'ChiChi';
          store.savePlots();
          store.setBanner('✨ A GARDEN PET GAVE YOUR CROP THE LIMITED CHI CHI MUTATION! SELL IT FOR 100,000 COINS!', '#ff4fd8', 5);
        }
      }
    }
  }

  private updateWeather(dt: number) {
    if (!this.weatherGroup) return;
    const pts = this.weatherGroup.children[0] as THREE.Points;
    const pos = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const kind = this.weatherGroup.name;
    const fall = kind === 'storm' ? 25 : 6;
    if (kind === 'meteor' || kind === 'admin') {
      for (const streak of this.weatherGroup.children.slice(1)) {
        streak.position.y -= (streak.userData.fallSpeed ?? 16) * dt;
        streak.position.x += 5 * dt;
        streak.position.z += 2.5 * dt;
        if (streak.position.y < -1) {
          streak.position.set((Math.random() - 0.5) * 110, 18 + Math.random() * 25, (Math.random() - 0.5) * 110);
        }
      }
    }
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
        const previousSky = this.scene.background instanceof THREE.Color ? this.scene.background.clone() : this.blendedSky.clone();
        const previousSunIntensity = this.sunLight.intensity;
        const previousAmbientIntensity = this.ambientLight.intensity;
        this.scene.background = new THREE.Color(0xe8f3ff);
        this.sunLight.intensity = previousSunIntensity + 1.4;
        this.ambientLight.intensity = previousAmbientIntensity + 0.35;
        setTimeout(() => {
          if (!this.disposed) {
            this.scene.background = previousSky;
            this.sunLight.intensity = previousSunIntensity;
            this.ambientLight.intensity = previousAmbientIntensity;
          }
        }, 110);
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

  private nextFrameAt = 0;
  private fpsSampleTime = 0;
  private fpsFrameCount = 0;
  onFps?: (fps: number) => void;

  private animate = (timestamp = performance.now()) => {
    if (this.disposed) return;
    const fpsLimit = store.state.settings.fpsLimit ?? 0;
    const frameInterval = fpsLimit > 0 ? 1000 / fpsLimit : 0;
    if (frameInterval > 0 && timestamp < this.nextFrameAt) {
      this.raf = requestAnimationFrame(this.animate);
      return;
    }
    this.nextFrameAt = frameInterval > 0 ? timestamp + frameInterval : timestamp;
    this.fpsFrameCount++;
    if (this.fpsSampleTime === 0) this.fpsSampleTime = timestamp;
    if (timestamp - this.fpsSampleTime >= 500) {
      this.onFps?.(Math.round(this.fpsFrameCount * 1000 / (timestamp - this.fpsSampleTime)));
      this.fpsFrameCount = 0;
      this.fpsSampleTime = timestamp;
    }
    const dt = Math.min(0.05, this.clock.getDelta());
    this.updateWorldLighting();
    this.applySettings();
    this.movePlayer(dt);
    this.updateRemotePlayers();
    this.updateTrail(dt);
    this.updateTrailFade(dt);
    this.updateSplash(dt);
    this.updatePopups(dt);
    this.updatePets(dt);
    this.updatePlotOwnerSprites(dt);
    this.updateWeather(dt);
    this.updateSprinklers(dt);
    const windTime = this.clock.elapsedTime;
    if (this.petalPoints) {
      const petals = this.petalPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < petals.count; i++) {
        const x = petals.getX(i) + Math.sin(windTime * 0.8 + i * 1.7) * dt * 1.7 + dt * 0.45;
        const y = petals.getY(i) - dt * (0.8 + (i % 5) * 0.12);
        const z = petals.getZ(i) + Math.cos(windTime * 0.65 + i) * dt * 0.8;
        if (y < 0.9 || x > 58 || x < -58 || z > 58 || z < -58) {
          petals.setXYZ(i, (Math.random() - 0.5) * 108, 7 + Math.random() * 7, (Math.random() - 0.5) * 108);
        } else {
          petals.setXYZ(i, x, y, z);
        }
      }
      petals.needsUpdate = true;
    }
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
    for (const remote of this.remotePlayers.values()) this.scene.remove(remote.group);
    this.remotePlayers.clear();
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    if (this.petalPoints) {
      this.scene.remove(this.petalPoints);
      this.petalPoints.geometry.dispose();
      (this.petalPoints.material as THREE.Material).dispose();
      this.petalPoints = null;
    }
    const el = this.renderer.domElement;
    el.removeEventListener('mousedown', this.onMouseDown);
    el.removeEventListener('wheel', this.onCameraWheel);
    this.renderer.dispose();
    if (el.parentElement) el.parentElement.removeChild(el);
  }
}

export { SHOPS, SEEDS };
