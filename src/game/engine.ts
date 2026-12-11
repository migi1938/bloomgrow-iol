import * as THREE from 'three';
import { SEED_BY_ID, SEEDS, PETS, type PetType, type SeedDef, EGG_COOLDOWN_SEC } from './config';
import { store, type PlotCrop } from './store';
import { sfx } from './audio';
import { COSMETICS } from './cosmetics';

const TRAIL_COLORS: Record<string, number> = {
  trail_gold: 0xffd700,
  trail_rainbow: 0xec4899,
};

const ISLAND_RADIUS = 54;
export const PLOT_POS: [number, number][] = [
  [-28, -31], [-35, -25], [0, -40], [8, -40],
  [28, -31], [35, -25], [35, 25], [28, 31],
  [8, 40], [0, 40], [-35, 25], [-28, 31],
];

interface ShopDef {
  id: 'seed' | 'sell' | 'utility' | 'egg';
  name: string;
  pos: [number, number];
  color: number;
  emoji: string;
}

const SHOPS: ShopDef[] = [
  { id: 'seed', name: 'SEED STALL', pos: [-18, -9], color: 0x8b5cf6, emoji: '🌱' },
  { id: 'sell', name: 'SELL STALL', pos: [-18, 9], color: 0xf97316, emoji: '💰' },
  { id: 'egg', name: 'PET HATCHERY', pos: [18, -9], color: 0xec4899, emoji: '🐾' },
  { id: 'utility', name: 'WATER & GEAR', pos: [18, 9], color: 0x38bdf8, emoji: '💧' },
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
  eggGroup: THREE.Group | null = null;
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

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x9edcff, 95, 190);

    const w = container.clientWidth;
    const h = container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.buildLights();
    this.buildGround();
    this.buildFarm();
    this.buildShops();
    this.buildPlayer();
    this.buildEgg();
    this.buildSkyDecor();

    this.bindEvents();
    this.animate();
  }

  private buildLights() {
    const sun = new THREE.DirectionalLight(0xfff4d6, 1.35);
    sun.position.set(25, 35, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -75;
    sun.shadow.camera.right = 75;
    sun.shadow.camera.top = 75;
    sun.shadow.camera.bottom = -75;
    this.scene.add(sun);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    this.scene.add(new THREE.HemisphereLight(0xd4f0ff, 0x6fb567, 0.7));
  }

  private buildGround() {
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(320, 1, 320),
      new THREE.MeshPhongMaterial({ color: 0x3fb6e8, shininess: 120, specular: 0x88ddff })
    );
    water.position.y = -0.75;
    water.receiveShadow = true;
    this.scene.add(water);

    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS + 1.6, ISLAND_RADIUS + 2.4, 0.7, 28),
      new THREE.MeshLambertMaterial({ color: 0xeedfa0 })
    );
    sand.position.y = -0.35;
    sand.receiveShadow = true;
    this.scene.add(sand);

    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS + 0.5, 0.9, 24),
      new THREE.MeshLambertMaterial({ color: 0x6fce58 })
    );
    grass.position.y = 0.45;
    grass.receiveShadow = true;
    this.scene.add(grass);

    const dirt = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS - 1, ISLAND_RADIUS - 4, 4, 24),
      new THREE.MeshLambertMaterial({ color: 0x8a5a33 })
    );
    dirt.position.y = -1.9;
    this.scene.add(dirt);

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(12.5, 12.5, 0.25, 32),
      new THREE.MeshLambertMaterial({ color: 0xd9d4c5 })
    );
    plaza.position.y = 1.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0xb9b3a3 });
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
    for (let i = 0; i < 22; i++) {
      const bush = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.5 + Math.random() * 0.5, 0),
        new THREE.MeshLambertMaterial({ color: i % 2 ? 0x4fae46 : 0x64c257 })
      );
      const ang = Math.random() * Math.PI * 2;
      const r = 22 + Math.random() * 23;
      bush.position.set(Math.cos(ang) * r, 1.1, Math.sin(ang) * r);
      bush.castShadow = true;
      this.scene.add(bush);
    }
  }

  private makeTree(): THREE.Group {
    const grp = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3, 0.8), new THREE.MeshLambertMaterial({ color: 0x8b5a2b }));
    trunk.position.y = 1.5;
    trunk.castShadow = true;
    grp.add(trunk);
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x3fae3f });
    for (const [sx, sy, sz, y] of [[3, 3, 3, 3.6], [2.2, 2.2, 2.2, 5.6], [1.4, 1.4, 1.4, 7]] as const) {
      const lm = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), leafMat);
      lm.position.y = y;
      lm.castShadow = true;
      grp.add(lm);
    }
    return grp;
  }

  private buildFarm() {
    const dirtMat = new THREE.MeshLambertMaterial({ color: 0x77502e });
    const wetMat = new THREE.MeshLambertMaterial({ color: 0x503620 });
    const postMat = new THREE.MeshLambertMaterial({ color: 0xa5713d });
    const railMat = new THREE.MeshLambertMaterial({ color: 0xc48a4e });

    PLOT_POS.forEach(([px, pz], i) => {
      const plot = new THREE.Group();
      const soil = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.5, 4.3), dirtMat);
      soil.position.y = 1.15;
      soil.castShadow = true;
      soil.receiveShadow = true;
      plot.add(soil);
      const wet = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.44, 4.2), wetMat);
      wet.position.y = 1.14;
      wet.visible = false;
      plot.add(wet);
      this.plotMeshes[i] = wet;
      for (let x = -2.1; x <= 2.1; x += 2.1) {
        for (const z of [-2.2, 2.2]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.3, 0.2), postMat);
          post.position.set(x, 1.55, z);
          post.castShadow = true;
          plot.add(post);
        }
      }
      for (const z of [-2.2, 2.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.18, 0.18), railMat);
        rail.position.set(0, 1.85, z);
        plot.add(rail);
      }
      for (const x of [-2.2, 2.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 4.4), railMat);
        rail.position.set(x, 1.85, 0);
        plot.add(rail);
      }
      // corner posts with glowing lanterns
      for (const [lx, lz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) {
        const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), new THREE.MeshLambertMaterial({ color: 0xffe9a3, emissive: 0xffb020, emissiveIntensity: 0.9 }));
        lantern.position.set(lx * 1.12, 2.35, lz * 1.12);
        plot.add(lantern);
      }
      plot.position.set(px, 0, pz);
      this.scene.add(plot);
      this.plots[i] = plot;
      this.cropVisuals[i] = null;
    });

    const signMat = new THREE.MeshLambertMaterial({ color: 0xffd54f, emissive: 0xa8791a, emissiveIntensity: 0.8 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(7.5, 1.3, 0.3), signMat);
    sign.position.set(0, 5.4, -12.5);
    this.scene.add(sign);
    const glow = new THREE.PointLight(0xffd94d, 1.4, 12);
    glow.position.set(0, 5.6, -11.8);
    this.scene.add(glow);
    this.makeTextSprite('YOUR FARM', '#fff8c9', 110, '#6b4300').then((sp) => {
      sp.position.set(0, 5.5, -12.2);
      this.scene.add(sp);
    });
    this.refreshFarmSign();

    // Plot Expansion Board at the corner of the farm (next to first plot)
    const board = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 0.14), new THREE.MeshLambertMaterial({ color: 0x8a5a33 }));
    panel.position.y = 2.1;
    panel.castShadow = true;
    board.add(panel);
    const boardPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 0.16), postMat);
    boardPost.position.y = 0.8;
    board.add(boardPost);
    board.position.set(-9, 0, 14);
    this.scene.add(board);
    this.expansionBoard = board;
    this.makeTextSprite('🏗️ PLOT EXPANSION', '#ffd9a0', 52, '#3b2100').then((sp) => {
      sp.position.set(-9, 3.4, 14);
      this.scene.add(sp);
    });
  }

  private expansionBoard: THREE.Group | null = null;

  refreshFarmSign() {
    this.makeTextSprite(`${store.state.name}'s Farm`, '#ffffff', 72, '#1f2937').then((sp) => {
      sp.position.set(0, 4.4, -12.2);
      this.scene.add(sp);
    });
  }

  isPlotUnlocked(index: number): boolean {
    return index < store.state.plotsUnlocked;
  }

  isNearExpansionBoard(): boolean {
    return Math.hypot(this.playerPos.x + 9, this.playerPos.z - 14) < 4;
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
    for (const shop of SHOPS) {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 2.4), new THREE.MeshLambertMaterial({ color: 0x9a6a3f }));
      base.position.y = 1.7;
      base.castShadow = true;
      grp.add(base);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 3.2), new THREE.MeshLambertMaterial({ color: shop.color }));
      roof.position.y = 3.6;
      grp.add(roof);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.3, 1.2), new THREE.MeshLambertMaterial({ color: shop.color }));
      awning.position.set(0, 3.2, 1.9);
      grp.add(awning);
      const glow = new THREE.PointLight(shop.color, 2, 12);
      glow.position.set(0, 3, 1.5);
      grp.add(glow);
      grp.position.set(shop.pos[0], 0, shop.pos[1]);
      grp.rotation.y = shop.pos[0] < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(grp);
      this.buildShopkeeper(shop);
      this.makeTextSprite(`${shop.emoji} ${shop.name}`, '#ffffff', 72, '#1f2937').then((sp) => {
        sp.position.set(shop.pos[0], 5.4, shop.pos[1]);
        this.scene.add(sp);
      });
    }
  }


  private buildShopkeeper(shop: ShopDef) {
    const npc = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xffd0a1 });
    const shirt = new THREE.MeshLambertMaterial({ color: shop.color });
    const pants = new THREE.MeshLambertMaterial({ color: 0x26364a });
    const shoes = new THREE.MeshLambertMaterial({ color: 0x171717 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 0.55), shirt);
    torso.position.y = 1.55;
    torso.castShadow = true;
    npc.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.82, 0.82), skin);
    head.position.y = 2.55;
    head.castShadow = true;
    npc.add(head);

    const eyeMat = new THREE.MeshLambertMaterial({ color: 0x172033 });
    for (const x of [-0.18, 0.18]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.05), eyeMat);
      eye.position.set(x, 0.04, 0.42);
      head.add(eye);
    }
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.04), new THREE.MeshLambertMaterial({ color: 0x9b4545 }));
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

    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.95), new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
    hat.position.y = 3.05;
    npc.add(hat);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 1.25), new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
    brim.position.y = 2.94;
    npc.add(brim);

    const towardCenter = shop.pos[0] < 0 ? 1 : -1;
    npc.position.set(shop.pos[0] + towardCenter * 3.5, 1.0, shop.pos[1] + 2.1);
    npc.rotation.y = shop.pos[0] < 0 ? Math.PI / 2 : -Math.PI / 2;
    npc.name = 'shopkeeper-' + shop.id;
    this.scene.add(npc);

    const marker = new THREE.PointLight(shop.color, 0.7, 5);
    marker.position.set(npc.position.x, 3.2, npc.position.z);
    this.scene.add(marker);
  }

  private buildEgg() {
    const grp = new THREE.Group();
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.5, 0.8, 8),
      new THREE.MeshLambertMaterial({ color: 0xd4d4d8 })
    );
    pedestal.position.y = 0.4;
    grp.add(pedestal);
    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 12, 12),
      new THREE.MeshLambertMaterial({ color: 0xf0abfc, emissive: 0x701a75, emissiveIntensity: 0.6 })
    );
    egg.position.y = 1.6;
    egg.scale.y = 1.35;
    grp.add(egg);
    const light = new THREE.PointLight(0xe879f9, 3, 14);
    light.position.y = 2;
    grp.add(light);
    grp.position.set(0, 0, 0);
    this.scene.add(grp);
    this.eggGroup = grp;
    this.eggReadyAt = store.state.eggReadyAt;
    this.makeTextSprite('🥚 SECRET CREATOR EGG', '#f0abfc', 64, '#3b0764').then((sp) => {
      sp.position.set(0, 4.2, 0);
      this.scene.add(sp);
    });
  }

  private buildSkyDecor() {
    for (let i = 0; i < 8; i++) {
      const cloud = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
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
    const skin = new THREE.MeshLambertMaterial({ color: 0xffcc80 });
    const shirt = new THREE.MeshLambertMaterial({ color: 0x22d3ee });
    const pants = new THREE.MeshLambertMaterial({ color: 0x1e3a5f });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 0.6), shirt);
    body.position.y = 1.4;
    body.castShadow = true;
    grp.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), skin);
    head.position.y = 2.5;
    head.castShadow = true;
    grp.add(head);
    const eyeMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.05), eyeMat);
    e1.position.set(-0.2, 0.08, 0.46);
    head.add(e1);
    const e2 = e1.clone();
    e2.position.x = 0.2;
    head.add(e2);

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
    this.legR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), pants);
    this.legR.position.set(0.25, 0.9, 0);
    this.legR.geometry.translate(0, -0.35, 0);
    grp.add(this.legR);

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
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 1.0), new THREE.MeshLambertMaterial({ color: hat.color }));
    grp.add(top);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.4), new THREE.MeshLambertMaterial({ color: hat.color }));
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
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), new THREE.MeshLambertMaterial({ color: 0x9a6a3f }));
      handle.position.y = 0.1;
      held.add(handle);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.06), new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
      blade.position.y = -0.32;
      held.add(blade);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.08), new THREE.MeshLambertMaterial({ color: 0x7c4a21 }));
      grip.position.y = 0.46;
      held.add(grip);
      return;
    }
    if (seedId === 'secret-egg') {
      const egg = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 10, 8),
        new THREE.MeshLambertMaterial({ color: 0xf0abfc, emissive: 0x7e22ce, emissiveIntensity: 0.8 })
      );
      egg.scale.y = 1.25;
      held.add(egg);
      return;
    }
    if (!seedId) {
      // watering can
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.22), new THREE.MeshLambertMaterial({ color: 0x38bdf8 }));
      can.rotation.z = -0.15;
      held.add(can);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 12, Math.PI), new THREE.MeshLambertMaterial({ color: 0x0ea5e9 }));
      handle.rotation.z = Math.PI / 2;
      handle.position.y = 0.22;
      held.add(handle);
      return;
    }
    const def = SEED_BY_ID[seedId];
    if (!def) return;
    const packet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.08), new THREE.MeshLambertMaterial({ color: def.color }));
    packet.rotation.set(0.15, 0, 0.15);
    held.add(packet);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.1), new THREE.MeshLambertMaterial({ color: def.leafColor }));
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
      const n = 300;
      const posArr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        posArr[i * 3] = Math.random() * 70 - 35;
        posArr[i * 3 + 1] = 10 + Math.random() * 25;
        posArr[i * 3 + 2] = Math.random() * 70 - 35;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff5533, size: 0.6 }));
      grp.add(pts);
      this.rainMat = null;
    } else if (kind === 'rainbow') {
      const geo = new THREE.BufferGeometry();
      const n = 600;
      const posArr = new Float32Array(n * 3);
      const colArr = new Float32Array(n * 3);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        posArr[i * 3] = Math.random() * 70 - 35;
        posArr[i * 3 + 1] = 5 + Math.random() * 25;
        posArr[i * 3 + 2] = Math.random() * 70 - 35;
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
      const n = 800;
      const posArr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        posArr[i * 3] = Math.random() * 70 - 35;
        posArr[i * 3 + 1] = 5 + Math.random() * 25;
        posArr[i * 3 + 2] = Math.random() * 70 - 35;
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
    const mat = new THREE.MeshLambertMaterial({ color: def.bodyColor });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.6), mat);
    grp.add(body);
    const accent = new THREE.MeshLambertMaterial({ color: def.accentColor });
    if (type === 'Bee') {
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.12), accent);
      s1.position.y = 0.1;
      grp.add(s1);
      const s2 = s1.clone();
      s2.position.z = -0.2;
      grp.add(s2);
      const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.2), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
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
      const w1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.25), new THREE.MeshLambertMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.8 }));
      w1.position.y = 0.2;
      grp.add(w1);
    }
    const eyeMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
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
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.8, 8), new THREE.MeshLambertMaterial({ color: 0x38bdf8 }));
    body.position.y = 0.4;
    grp.add(body);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshLambertMaterial({ color: 0x7dd3fc }));
    top.position.y = 0.9;
    grp.add(top);
    const rand = PLOT_POS[Math.floor(Math.random() * PLOT_POS.length)];
    grp.position.set(rand[0] + 1.5, 0, rand[1]);
    this.scene.add(grp);
    this.sprinklerGroups.push(grp);
  }

  plantCrop(plotIndex: number, seed: SeedDef) {
    const grp = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), new THREE.MeshLambertMaterial({ color: seed.leafColor }));
    stem.position.y = 1.7;
    grp.add(stem);
    const leaves = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.5), new THREE.MeshLambertMaterial({ color: seed.leafColor }));
    leaves.position.y = 2.05;
    grp.add(leaves);
    const fruit = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshLambertMaterial({ color: seed.color }));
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
      if (crop.mutation === 'Golden') (fruit.material as THREE.MeshLambertMaterial).color.setHex(0xffd700);
      else if (crop.mutation === 'Shocked') (fruit.material as THREE.MeshLambertMaterial).color.setHex(0x67e8f9);
      else if (crop.mutation === 'Rainbow') {
        const hue = (Date.now() / 10) % 360 / 360;
        (fruit.material as THREE.MeshLambertMaterial).color.setHSL(hue, 0.9, 0.6);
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
    if (this.eggReadyAt <= Date.now()) {
      const d = Math.hypot(px, pz);
      if (d < 4 && (!best || d < best.distance)) best = { kind: 'egg', label: 'SECRET CREATOR EGG', distance: d };
    }
    if (this.isNearExpansionBoard()) {
      const d = Math.hypot(this.playerPos.x + 9, this.playerPos.z - 14);
      if (!best || d < best.distance) best = { kind: 'board', label: 'PLOT EXPANSION', distance: d };
    }
    for (let i = 0; i < PLOT_POS.length; i++) {
      if (i >= store.state.plotsUnlocked) continue;
      const [x, z] = PLOT_POS[i];
      const d = Math.hypot(px - x, pz - z);
      if (d < 3.4 && (!best || d < best.distance)) {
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

  private updateEgg() {
    if (!this.eggGroup) return;
    const ready = this.eggReadyAt <= Date.now();
    const egg = this.eggGroup.children[1] as THREE.Mesh;
    const light = this.eggGroup.children[2] as THREE.PointLight;
    if (ready) {
      egg.visible = true;
      egg.rotation.y += 0.02;
      light.intensity = 3 + Math.sin(Date.now() / 200) * 1.5;
    } else {
      egg.visible = false;
      light.intensity = 0.3;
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

  private animate = () => {
    if (this.disposed) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.applySettings();
    this.movePlayer(dt);
    this.updateTrail(dt);
    this.updateTrailFade(dt);
    this.updateSplash(dt);
    this.updatePopups(dt);
    this.updatePets(dt);
    this.updateWeather(dt);
    this.updateEgg();
    this.updateSprinklers(dt);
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
