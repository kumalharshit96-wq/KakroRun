import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ActiveMemePopup,
  AudioEventKey,
  BotId,
  BuiltInAudioKey,
  DirectHudRefs,
  EffectiveQuality,
  GAME_CONSTANTS,
  GamePhase,
  GraphicsPreset,
  HudSnapshot,
  LaneIndex,
  ObstacleKind,
  PowerUpKind,
  RunnerMatchStats,
} from './types';
import { AUDIO_BEAT_LABELS, KO_MEME_COPY } from './memeEvents';
import { createTextureLibrary, TextureLibrary } from './textures';
import {
  CharacterRig,
  createAutoRickshawObstacle,
  createBazaarTree,
  createBotCharacter,
  createCrateObstacle,
  createHeroCharacter,
  createHelmetPickup,
  createKakraPickup,
  createParkedScooter,
  createPrayerFlagSpan,
  createRoadblockObstacle,
  createScootyPickup,
  createShopBuilding,
  createSlideGantryObstacle,
  createTrafficConeObstacle,
} from './models';
import { soundEngine } from './audio';
import { buildMatchBreakdown, loadBestScore, saveBestScore } from './storage';
import { createCanvas2DFallback, RunnerController } from './fallback2d';
import { getQualityProfile, loadGraphicsPreset, resolveQuality, saveGraphicsPreset } from './perf';

const LANES: readonly LaneIndex[] = [-1, 0, 1];
const KAKRA_POOL_SIZE = 34;
const PARTICLE_POOL_SIZE = 48;
const POPUP_POOL_SIZE = 4;
const BOT_AI_INTERVAL = 1 / 16; // ~16 Hz throttled AI

interface WorldObstacle {
  active: boolean;
  poolIndex: number;
  spawnGen: number;
  mesh: THREE.Group;
  lane: LaneIndex;
  kind: ObstacleKind;
  z: number;
  hit: boolean;
  smashed: boolean;
  nearMissChecked: boolean;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
}

interface WorldKakra {
  active: boolean;
  poolIndex: number;
  spawnGen: number;
  mesh: THREE.Group;
  lane: LaneIndex;
  z: number;
  baseY: number;
  taken: boolean;
}

interface WorldPowerUp {
  active: boolean;
  poolIndex: number;
  spawnGen: number;
  mesh: THREE.Group;
  lane: LaneIndex;
  kind: PowerUpKind;
  z: number;
  taken: boolean;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface PopupSlot {
  active: boolean;
  life: number;
  maxLife: number;
  yOffset: number;
  laneFrac: number;
}

interface BotState3D {
  id: BotId;
  name: string;
  color: string;
  colorHex: number;
  rig: CharacterRig & { nameTag: THREE.Sprite };
  lane: LaneIndex;
  laneX: number;
  zOffset: number;
  targetZOffset: number;
  y: number;
  vy: number;
  slideTimer: number;
  lives: number;
  invulnTimer: number;
  helmetTimer: number;
  scootyTimer: number;
  meters: number;
  kakra: number;
  smashes: number;
  nearMisses: number;
  thokars: number;
  helmetRuns: number;
  scootyRuns: number;
  status: 'alive' | 'ko';
  koFallTimer: number;
  decisionTimer: number;
  paceMult: number;
  touchedObsGen: Int32Array;
  nearMissedObsGen: Int32Array;
  takenKakraGen: Int32Array;
  takenPowerUpGen: Int32Array;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createGameEngine(container: HTMLElement): RunnerController {
  const isSoftwareGl = detectSoftwareGl();

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
  } catch {
    return createCanvas2DFallback(container);
  }

  let graphicsPreset: GraphicsPreset = loadGraphicsPreset();
  let effectiveQuality: EffectiveQuality = isSoftwareGl ? 'low' : resolveQuality(graphicsPreset);
  let profile = getQualityProfile(effectiveQuality);
  let shadowsEnabled = !isSoftwareGl && profile.dynamicShadows;
  let autoSteppedDown = false;
  let autoSampleFrames = 0;
  let autoSampleTime = 0;
  let showFps = false;
  let fpsFrames = 0;
  let fpsTime = 0;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1.0 : profile.pixelRatio);
  renderer.shadowMap.enabled = shadowsEnabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  container.innerHTML = '';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const textures: TextureLibrary = createTextureLibrary(renderer);
  scene.background = textures.skyGradient;
  const fog = new THREE.Fog(0xdccbb0, profile.fogNear, profile.fogFar);
  scene.fog = fog;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmremGenerator.dispose();

  const initW = Math.max(1, container.clientWidth);
  const initH = Math.max(1, container.clientHeight);
  const camera = new THREE.PerspectiveCamera(58, initW / initH, 0.2, profile.camFar);
  camera.position.set(0, 5.4, 9.2);

  const hemiLight = new THREE.HemisphereLight(0xaad2f0, 0x8d6e4a, 0.85);
  hemiLight.position.set(0, 35, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff0cc, 1.85);
  sunLight.position.set(14, 28, 12);
  sunLight.castShadow = shadowsEnabled;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 90;
  sunLight.shadow.camera.left = -18;
  sunLight.shadow.camera.right = 18;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -38;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.52);
  rimLight.position.set(-10, 14, -22);
  scene.add(rimLight);

  const hillGroup = new THREE.Group();
  const hillMatFar = new THREE.MeshStandardMaterial({ color: 0x7b9877, roughness: 0.95 });
  const hillMatNear = new THREE.MeshStandardMaterial({ color: 0x62805b, roughness: 0.94 });
  for (let i = -3; i <= 3; i++) {
    const mound = new THREE.Mesh(
      new THREE.ConeGeometry(22 + (Math.abs(i) % 2) * 8, 20 + (i % 2) * 5, 7),
      i % 2 === 0 ? hillMatFar : hillMatNear
    );
    mound.position.set(i * 18, 4, -108 - Math.abs(i) * 4);
    hillGroup.add(mound);
  }
  scene.add(hillGroup);

  const chunkLen = GAME_CONSTANTS.CHUNK_LENGTH;
  const chunkCount = GAME_CONSTANTS.CHUNK_COUNT;
  const chunks: THREE.Group[] = [];

  const roadMat = new THREE.MeshStandardMaterial({ map: textures.road, roughness: 0.92, metalness: 0.02 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ map: textures.sidewalk, roughness: 0.88, metalness: 0.02 });
  const outerGroundMat = new THREE.MeshStandardMaterial({ color: 0xbda788, roughness: 0.96, metalness: 0.0 });

  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(160, 220), outerGroundMat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.set(0, -0.06, -55);
  scene.add(skirt);

  const scooterColors = [0xdc2626, 0x0f766e, 0x2563eb, 0xf59e0b];

  for (let c = 0; c < chunkCount; c++) {
    const chunk = new THREE.Group();
    const road = new THREE.Mesh(new THREE.PlaneGeometry(GAME_CONSTANTS.ROAD_WIDTH, chunkLen), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    chunk.add(road);

    for (const side of [-1, 1] as const) {
      const sw = new THREE.Mesh(
        new THREE.BoxGeometry(GAME_CONSTANTS.SIDEWALK_WIDTH, 0.24, chunkLen),
        sidewalkMat
      );
      sw.position.set(side * (GAME_CONSTANTS.ROAD_WIDTH / 2 + GAME_CONSTANTS.SIDEWALK_WIDTH / 2), 0.1, 0);
      sw.receiveShadow = true;
      chunk.add(sw);

      for (let b = 0; b < 2; b++) {
        const shop = createShopBuilding(textures, c * 3 + b * 2 + (side > 0 ? 1 : 0), side);
        shop.position.set(
          side * (GAME_CONSTANTS.ROAD_WIDTH / 2 + GAME_CONSTANTS.SIDEWALK_WIDTH + 2.45),
          0.22,
          b === 0 ? -chunkLen * 0.25 : chunkLen * 0.25
        );
        chunk.add(shop);
      }

      if (c % 2 === (side > 0 ? 0 : 1)) {
        const tree = createBazaarTree();
        tree.position.set(side * (GAME_CONSTANTS.ROAD_WIDTH / 2 + 1.15), 0.22, -4);
        chunk.add(tree);
      } else {
        const scooter = createParkedScooter(scooterColors[(c + (side > 0 ? 1 : 0)) % scooterColors.length]);
        scooter.position.set(side * (GAME_CONSTANTS.ROAD_WIDTH / 2 + 0.9), 0.22, 3.2);
        scooter.rotation.y = side * 0.35;
        chunk.add(scooter);
      }
    }

    if (c % 2 === 0) {
      const flags = createPrayerFlagSpan(GAME_CONSTANTS.ROAD_WIDTH);
      flags.position.z = -2.5;
      chunk.add(flags);
    }

    chunk.position.z = 12 - c * chunkLen;
    scene.add(chunk);
    chunks.push(chunk);
  }

  // Hero rig (unequipped at start!)
  const hero: CharacterRig = createHeroCharacter(textures);
  hero.helmetGroup.visible = false;
  hero.shieldRing.visible = false;
  hero.scootyGroup.visible = false;
  hero.scootyAuraRing.visible = false;
  scene.add(hero.root);

  // ==================== OBJECT POOLS (ZERO ALLOCATION IN RAF!) ====================
  function buildObstacleMesh(kind: ObstacleKind): THREE.Group {
    switch (kind) {
      case 'crate':
        return createCrateObstacle(textures);
      case 'roadblock':
        return createRoadblockObstacle(textures);
      case 'cone':
        return createTrafficConeObstacle(textures);
      case 'gantry':
        return createSlideGantryObstacle(textures);
      case 'rickshaw':
        return createAutoRickshawObstacle(textures);
    }
  }

  const obstaclePool: WorldObstacle[] = [];
  const poolCounts: [ObstacleKind, number][] = [
    ['crate', 6],
    ['roadblock', 6],
    ['cone', 6],
    ['gantry', 5],
    ['rickshaw', 5],
  ];
  for (let p = 0; p < poolCounts.length; p++) {
    const [kind, count] = poolCounts[p];
    for (let i = 0; i < count; i++) {
      const mesh = buildObstacleMesh(kind);
      mesh.visible = false;
      scene.add(mesh);
      obstaclePool.push({
        active: false,
        poolIndex: obstaclePool.length,
        spawnGen: 0,
        mesh,
        lane: 0,
        kind,
        z: 0,
        hit: false,
        smashed: false,
        nearMissChecked: false,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        life: 0,
      });
    }
  }
  const OBS_POOL_SIZE = obstaclePool.length;

  const kakraPool: WorldKakra[] = [];
  for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
    const mesh = createKakraPickup(textures);
    mesh.visible = false;
    scene.add(mesh);
    kakraPool.push({ active: false, poolIndex: i, spawnGen: 0, mesh, lane: 0, z: 0, baseY: 0.85, taken: false });
  }

  const powerUpPool: WorldPowerUp[] = [];
  for (let i = 0; i < 4; i++) {
    const hMesh = createHelmetPickup(textures);
    hMesh.visible = false;
    scene.add(hMesh);
    powerUpPool.push({ active: false, poolIndex: powerUpPool.length, spawnGen: 0, mesh: hMesh, lane: 0, kind: 'helmet', z: 0, taken: false });

    const sMesh = createScootyPickup(textures);
    sMesh.visible = false;
    scene.add(sMesh);
    powerUpPool.push({ active: false, poolIndex: powerUpPool.length, spawnGen: 0, mesh: sMesh, lane: 0, kind: 'scooty', z: 0, taken: false });
  }
  const PU_POOL_SIZE = powerUpPool.length;

  const particlePool: Particle3D[] = [];
  const pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const pMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
    const mesh = new THREE.Mesh(pGeo, pMat);
    mesh.visible = false;
    scene.add(mesh);
    particlePool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5 });
  }

  const popupPool: PopupSlot[] = [];
  for (let i = 0; i < POPUP_POOL_SIZE; i++) {
    popupPool.push({ active: false, life: 0, maxLife: 0.72, yOffset: 0, laneFrac: 0.5 });
  }

  // 2 Competitive Bots ("Kakra King" & "Babu King")
  const makeBot3D = (id: BotId): BotState3D => {
    const isKK = id === 'kakra_king';
    const rig = createBotCharacter(textures, id);
    rig.root.visible = false;
    rig.helmetGroup.visible = false;
    rig.shieldRing.visible = false;
    rig.scootyGroup.visible = false;
    rig.scootyAuraRing.visible = false;
    scene.add(rig.root);
    return {
      id,
      name: isKK ? 'Kakra King' : 'Babu King',
      color: isKK ? '#22c55e' : '#f97316',
      colorHex: isKK ? 0x22c55e : 0xf97316,
      rig,
      lane: isKK ? -1 : 1,
      laneX: (isKK ? -1 : 1) * GAME_CONSTANTS.LANE_WIDTH,
      zOffset: isKK ? -5.8 : -7.6,
      targetZOffset: isKK ? -5.8 : -7.6,
      y: 0,
      vy: 0,
      slideTimer: 0,
      lives: GAME_CONSTANTS.MAX_LIVES,
      invulnTimer: 0,
      helmetTimer: 0,
      scootyTimer: 0,
      meters: 0,
      kakra: 0,
      smashes: 0,
      nearMisses: 0,
      thokars: 0,
      helmetRuns: 0,
      scootyRuns: 0,
      status: 'alive',
      koFallTimer: 0,
      decisionTimer: 0,
      paceMult: isKK ? 1.015 : 0.99,
      touchedObsGen: new Int32Array(OBS_POOL_SIZE),
      nearMissedObsGen: new Int32Array(OBS_POOL_SIZE),
      takenKakraGen: new Int32Array(KAKRA_POOL_SIZE),
      takenPowerUpGen: new Int32Array(PU_POOL_SIZE),
    };
  };

  const bots: BotState3D[] = [makeBot3D('kakra_king'), makeBot3D('babu_king')];

  const resetBot3D = (b: BotState3D) => {
    const isKK = b.id === 'kakra_king';
    b.lane = isKK ? -1 : 1;
    b.laneX = b.lane * GAME_CONSTANTS.LANE_WIDTH;
    b.zOffset = isKK ? -5.8 : -7.6;
    b.targetZOffset = b.zOffset;
    b.y = 0;
    b.vy = 0;
    b.slideTimer = 0;
    b.lives = GAME_CONSTANTS.MAX_LIVES;
    b.invulnTimer = 0;
    b.helmetTimer = 0;
    b.scootyTimer = 0;
    b.meters = 0;
    b.kakra = 0;
    b.smashes = 0;
    b.nearMisses = 0;
    b.thokars = 0;
    b.helmetRuns = 0;
    b.scootyRuns = 0;
    b.status = 'alive';
    b.koFallTimer = 0;
    b.decisionTimer = 0;
    b.touchedObsGen.fill(0);
    b.nearMissedObsGen.fill(0);
    b.takenKakraGen.fill(0);
    b.takenPowerUpGen.fill(0);
    b.rig.root.visible = true;
    b.rig.root.position.set(b.laneX, 0, b.zOffset);
    b.rig.root.rotation.set(0, 0, 0);
    b.rig.bodyPivot.rotation.set(0, 0, 0);
    b.rig.helmetGroup.visible = false;
    b.rig.shieldRing.visible = false;
    b.rig.scootyGroup.visible = false;
    b.rig.scootyAuraRing.visible = false;
  };

  let onHud: (hud: HudSnapshot) => void = () => {};
  let onGameOver: (meters: number, kakra: number, matchResults: RunnerMatchStats[]) => void = () => {};
  let hudRefs: DirectHudRefs | null = null;

  let phase: GamePhase = 'title';
  let lane: LaneIndex = 0;
  let laneX = 0;
  let playerY = 0;
  let playerVy = 0;
  let slideTimer = 0;
  let squashY = 1;
  let speed: number = GAME_CONSTANTS.BASE_SPEED;
  let meters = 0;
  let kakra = 0;
  let lives: number = GAME_CONSTANTS.MAX_LIVES;
  let combo = 0;
  let comboTimer = 0;
  let smashCount = 0;
  let playerNearMisses = 0;
  let playerThokars = 0;
  let playerHelmetRuns = 0;
  let playerScootyRuns = 0;
  let invulnTimer = 0;
  let helmetTimer = 0;
  let scootyTimer = 0;
  let koTimer = 0;
  let slowMoTimer = 0;
  let hitstop = 0;
  let shake = 0;
  let punchFov = 0;
  let hitFlash = 0;
  let damageToken = 0;
  let memeToken = 0;
  let activeMeme: ActiveMemePopup | null = null;
  let spawnTimer = 0.85;
  let powerUpSpawnTimer = 4.5;
  let lastNearMissAt = -Infinity;
  let lastNearMissMeters = -Infinity;
  let elapsed = 0;
  let genCounter = 1;
  let best = loadBestScore();

  // 100ms zero-latency input buffer
  let pendingLaneDir: -1 | 0 | 1 = 0;
  let pendingLaneAt = -Infinity;
  let pendingJumpAt = -Infinity;
  let pendingSlideAt = -Infinity;

  // Cached DOM value trackers
  let lastDomMeters = -1;
  let lastDomKakra = -1;
  let lastDomCombo = -1;
  let lastDomHelmet = -1;
  let lastDomScooty = -1;
  let lastDomKK = '';
  let lastDomBK = '';

  const applyQualityTier = (q: EffectiveQuality, preserveShadowToggle = false) => {
    effectiveQuality = q;
    profile = getQualityProfile(q);
    renderer.setPixelRatio(isSoftwareGl ? 1.0 : profile.pixelRatio);
    fog.near = profile.fogNear;
    fog.far = profile.fogFar;
    camera.far = profile.camFar;
    camera.updateProjectionMatrix();

    if (!preserveShadowToggle) {
      shadowsEnabled = !isSoftwareGl && profile.dynamicShadows;
    } else if (q !== 'high') {
      shadowsEnabled = false;
    }
    renderer.shadowMap.enabled = shadowsEnabled;
    sunLight.castShadow = shadowsEnabled;
    renderer.shadowMap.needsUpdate = true;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
  };

  function spawnParticles(x: number, y: number, z: number, colorHex: number, count: number) {
    const cap = profile.maxParticles;
    let activeCount = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      if (particlePool[i].life > 0) activeCount++;
    }
    let spawned = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE && spawned < count && activeCount < cap; i++) {
      const p = particlePool[i];
      if (p.life > 0) continue;
      p.life = 0.42 + Math.random() * 0.24;
      p.maxLife = p.life;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      (p.mesh.material as THREE.MeshStandardMaterial).color.setHex(colorHex);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.0;
      p.vx = Math.cos(ang) * spd;
      p.vy = 2.8 + Math.random() * 4.8;
      p.vz = Math.sin(ang) * spd;
      spawned++;
      activeCount++;
    }
  }

  function spawnPopup(label: string, color: string, laneIdx: number) {
    const els = hudRefs?.popupEls;
    if (!els) return;
    const cap = Math.min(profile.maxPopups, POPUP_POOL_SIZE, els.length);
    for (let i = 0; i < cap; i++) {
      const slot = popupPool[i];
      if (slot.active) continue;
      const el = els[i];
      if (!el) continue;
      slot.active = true;
      slot.life = 0.74;
      slot.maxLife = 0.74;
      slot.yOffset = 0;
      slot.laneFrac = 0.5 + laneIdx * 0.2;
      el.textContent = label;
      el.style.color = color;
      el.style.display = 'block';
      el.style.left = `${slot.laneFrac * 100}%`;
      el.style.transform = 'translate(-50%, 0px)';
      el.style.opacity = '1';
      return;
    }
  }

  const clearDynamicWorld = () => {
    for (let i = 0; i < OBS_POOL_SIZE; i++) {
      obstaclePool[i].active = false;
      obstaclePool[i].mesh.visible = false;
    }
    for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
      kakraPool[i].active = false;
      kakraPool[i].mesh.visible = false;
    }
    for (let i = 0; i < PU_POOL_SIZE; i++) {
      powerUpPool[i].active = false;
      powerUpPool[i].mesh.visible = false;
    }
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      particlePool[i].life = 0;
      particlePool[i].mesh.visible = false;
    }
    for (let i = 0; i < POPUP_POOL_SIZE; i++) {
      popupPool[i].active = false;
      const el = hudRefs?.popupEls[i];
      if (el) el.style.display = 'none';
    }
  };

  const acquireObstacle = (kind: ObstacleKind, laneIdx: LaneIndex, oz: number) => {
    for (let i = 0; i < OBS_POOL_SIZE; i++) {
      const o = obstaclePool[i];
      if (o.active || o.kind !== kind) continue;
      o.active = true;
      o.spawnGen = ++genCounter;
      o.lane = laneIdx;
      o.z = oz;
      o.hit = false;
      o.smashed = false;
      o.nearMissChecked = false;
      o.vx = 0;
      o.vy = 0;
      o.vz = 0;
      o.rx = 0;
      o.ry = 0;
      o.rz = 0;
      o.life = 0;
      o.mesh.position.set(laneIdx * GAME_CONSTANTS.LANE_WIDTH, 0, oz);
      o.mesh.rotation.set(0, 0, 0);
      o.mesh.visible = true;
      return;
    }
  };

  const acquireKakra = (laneIdx: LaneIndex, kz: number, ky: number) => {
    for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
      const k = kakraPool[i];
      if (k.active) continue;
      k.active = true;
      k.spawnGen = ++genCounter;
      k.lane = laneIdx;
      k.z = kz;
      k.baseY = ky;
      k.taken = false;
      k.mesh.position.set(laneIdx * GAME_CONSTANTS.LANE_WIDTH, ky, kz);
      k.mesh.rotation.set(0, 0, 0.3);
      k.mesh.visible = true;
      return;
    }
  };

  const acquirePowerUp = (kind: PowerUpKind, laneIdx: LaneIndex, pz: number) => {
    for (let i = 0; i < PU_POOL_SIZE; i++) {
      const pu = powerUpPool[i];
      if (pu.active || pu.kind !== kind) continue;
      pu.active = true;
      pu.spawnGen = ++genCounter;
      pu.lane = laneIdx;
      pu.z = pz;
      pu.taken = false;
      pu.mesh.position.set(laneIdx * GAME_CONSTANTS.LANE_WIDTH, 0, pz);
      pu.mesh.visible = true;
      return;
    }
  };

  const getMatchResults = (): RunnerMatchStats[] =>
    buildMatchBreakdown([
      {
        id: 'player',
        name: 'TAPAI',
        color: '#38bdf8',
        meters,
        kakra,
        smashes: smashCount,
        nearMisses: playerNearMisses,
        thokars: playerThokars,
        helmetRuns: playerHelmetRuns,
        scootyRuns: playerScootyRuns,
        status: lives > 0 ? 'alive' : 'ko',
        isPlayer: true,
      },
      {
        id: bots[0].id,
        name: bots[0].name,
        color: bots[0].color,
        meters: bots[0].meters,
        kakra: bots[0].kakra,
        smashes: bots[0].smashes,
        nearMisses: bots[0].nearMisses,
        thokars: bots[0].thokars,
        helmetRuns: bots[0].helmetRuns,
        scootyRuns: bots[0].scootyRuns,
        status: bots[0].status,
        isPlayer: false,
      },
      {
        id: bots[1].id,
        name: bots[1].name,
        color: bots[1].color,
        meters: bots[1].meters,
        kakra: bots[1].kakra,
        smashes: bots[1].smashes,
        nearMisses: bots[1].nearMisses,
        thokars: bots[1].thokars,
        helmetRuns: bots[1].helmetRuns,
        scootyRuns: bots[1].scootyRuns,
        status: bots[1].status,
        isPlayer: false,
      },
    ]);

  const syncDirectHud = () => {
    if (!hudRefs) return;
    const m = Math.floor(meters);
    if (hudRefs.metersEl && m !== lastDomMeters) {
      lastDomMeters = m;
      hudRefs.metersEl.textContent = String(m);
    }
    if (hudRefs.kakraEl && kakra !== lastDomKakra) {
      lastDomKakra = kakra;
      hudRefs.kakraEl.textContent = String(kakra);
    }
    if (hudRefs.comboBadgeEl && hudRefs.comboTextEl && combo !== lastDomCombo) {
      lastDomCombo = combo;
      const show = combo >= 3 && helmetTimer <= 0 && scootyTimer <= 0;
      hudRefs.comboBadgeEl.style.display = show ? 'inline-flex' : 'none';
      if (show) hudRefs.comboTextEl.textContent = `${combo}x COMBO`;
    }
    const hDec = helmetTimer > 0 ? Math.ceil(helmetTimer * 10) : 0;
    if (hudRefs.helmetBadgeEl && hudRefs.helmetTimeEl && hDec !== lastDomHelmet) {
      lastDomHelmet = hDec;
      hudRefs.helmetBadgeEl.style.display = hDec > 0 ? 'flex' : 'none';
      if (hDec > 0) hudRefs.helmetTimeEl.textContent = `HELMET ${(hDec / 10).toFixed(1)}s`;
    }
    const sDec = scootyTimer > 0 ? Math.ceil(scootyTimer * 10) : 0;
    if (hudRefs.scootyBadgeEl && hudRefs.scootyTimeEl && sDec !== lastDomScooty) {
      lastDomScooty = sDec;
      hudRefs.scootyBadgeEl.style.display = sDec > 0 ? 'flex' : 'none';
      if (sDec > 0) hudRefs.scootyTimeEl.textContent = `SCOOTY ${(sDec / 10).toFixed(1)}s`;
    }
    if (hudRefs.hitFlashEl) {
      hudRefs.hitFlashEl.style.opacity = hitFlash > 0.02 ? String(hitFlash) : '0';
    }
    if (hudRefs.kkStatusEl) {
      const b0 = bots[0];
      const txt = b0.status === 'ko' ? 'KO' : `${Math.floor(b0.meters)}m`;
      if (txt !== lastDomKK) {
        lastDomKK = txt;
        hudRefs.kkStatusEl.textContent = txt;
      }
    }
    if (hudRefs.bkStatusEl) {
      const b1 = bots[1];
      const txt = b1.status === 'ko' ? 'KO' : `${Math.floor(b1.meters)}m`;
      if (txt !== lastDomBK) {
        lastDomBK = txt;
        hudRefs.bkStatusEl.textContent = txt;
      }
    }
  };

  const pushHud = (includeResults = false) => {
    onHud({
      phase,
      meters: Math.floor(meters),
      kakra,
      lives,
      maxLives: GAME_CONSTANTS.MAX_LIVES,
      combo,
      speedKmh: Math.round(speed * 2.15),
      helmetActive: helmetTimer > 0,
      helmetRemainingSec: helmetTimer,
      helmetDurationSec: GAME_CONSTANTS.HELMET_DURATION,
      scootyActive: scootyTimer > 0,
      scootyRemainingSec: scootyTimer,
      scootyDurationSec: GAME_CONSTANTS.SCOOTY_DURATION,
      smashCount,
      bestMeters: best.meters,
      bestKakra: best.kakra,
      activeMeme: activeMeme ? { ...activeMeme } : null,
      hitFlash,
      damageToken,
      chaosActive: scootyTimer > 0 || helmetTimer > 0,
      rendererMode: 'webgl',
      shadowsEnabled,
      graphicsPreset,
      effectiveQuality,
      autoSteppedDown,
      showFps,
      muted: soundEngine.isMuted(),
      volume: soundEngine.getVolume(),
      bgmMuted: soundEngine.isBgmMuted(),
      bgmVolume: soundEngine.getBgmVolume(),
      activeAudioKey: soundEngine.getActiveKey(),
      lanePromptDir: 0,
      matchResults: includeResults ? getMatchResults() : [],
    });
  };

  const emitEventVisualAndAudio = (
    eventKey: AudioEventKey,
    opts: {
      headline: string;
      subline: string;
      badge: string;
      accent: string;
      action: ActiveMemePopup['action'];
      crackVariant: 0 | 1 | 2;
      shakePower: number;
      fovPunch: number;
      slowMoSec: number;
      durationSec: number;
      preferHeavyClip?: boolean;
      wasInvulnerable?: boolean;
    }
  ) => {
    const playedClip = soundEngine.playEventAudio(eventKey, {
      phase,
      eventVerified: true,
      preferHeavyClip: opts.preferHeavyClip,
      invulnerable: opts.wasInvulnerable,
    });

    memeToken++;
    activeMeme = {
      id: `evt-${eventKey}-${memeToken}`,
      eventKey,
      audioKey: playedClip ?? undefined,
      headline: opts.headline,
      subline: opts.subline,
      badge: opts.badge,
      accent: opts.accent,
      action: opts.action,
      crackVariant: opts.crackVariant,
      remainingSec: opts.durationSec,
      totalSec: opts.durationSec,
      token: memeToken,
    };
    shake = Math.max(shake, opts.shakePower);
    punchFov = Math.max(punchFov, opts.fovPunch);
    slowMoTimer = Math.max(slowMoTimer, opts.slowMoSec);
    pushHud(false);
  };

  const POOL_EARLY: readonly ObstacleKind[] = ['crate', 'cone', 'roadblock', 'gantry'];
  const POOL_FULL: readonly ObstacleKind[] = ['crate', 'roadblock', 'cone', 'gantry', 'rickshaw'];

  const spawnPattern = () => {
    const openLane = LANES[Math.floor(Math.random() * 3)];
    const pool = meters < 50 ? POOL_EARLY : POOL_FULL;
    const obsCount = meters > 90 && Math.random() > 0.3 ? 2 : 1;
    const baseZ = -84;
    let firstBlocked: LaneIndex = openLane === 0 ? 1 : 0;
    let placed = 0;

    for (let i = 0; i < 3 && placed < obsCount; i++) {
      const l = LANES[i];
      if (l === openLane) continue;
      if (placed === 0) firstBlocked = l;
      const oz = baseZ - placed * (Math.random() > 0.55 ? 0 : 6);
      acquireObstacle(pool[Math.floor(Math.random() * pool.length)], l, oz);
      placed++;
    }

    const arcOver = Math.random() > 0.72 && obsCount === 1;
    const kakraLane = arcOver ? firstBlocked : openLane;
    const count = arcOver ? 3 : 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < count; k++) {
      const kz = baseZ + 6 - k * 3.4;
      const ky = arcOver ? 0.9 + Math.sin((k / Math.max(1, count - 1)) * Math.PI) * 1.45 : 0.85;
      acquireKakra(kakraLane, kz, ky);
    }
  };

  const applyBufferedInputs = (nowMs: number) => {
    if (pendingLaneDir !== 0 && nowMs - pendingLaneAt <= GAME_CONSTANTS.INPUT_BUFFER_MS) {
      lane = Math.max(-1, Math.min(1, lane + pendingLaneDir)) as LaneIndex;
      pendingLaneDir = 0;
    }
    if (nowMs - pendingJumpAt <= GAME_CONSTANTS.INPUT_BUFFER_MS && playerY <= 0.02) {
      pendingJumpAt = -Infinity;
      slideTimer = 0;
      playerVy = GAME_CONSTANTS.JUMP_VELOCITY;
      squashY = 1.24;
    }
    if (nowMs - pendingSlideAt <= GAME_CONSTANTS.INPUT_BUFFER_MS) {
      pendingSlideAt = -Infinity;
      if (playerY > 0.1) playerVy = Math.min(playerVy, -22);
      slideTimer = GAME_CONSTANTS.SLIDE_DURATION;
      squashY = 0.72;
    }
  };

  const resetToMenuState = () => {
    clearDynamicWorld();
    soundEngine.stopCurrent();
    phase = 'title';
    lane = 0;
    laneX = 0;
    playerY = 0;
    playerVy = 0;
    slideTimer = 0;
    squashY = 1;
    helmetTimer = 0;
    scootyTimer = 0;
    koTimer = 0;
    slowMoTimer = 0;
    hitstop = 0;
    shake = 0;
    punchFov = 0;
    hitFlash = 0;
    activeMeme = null;
    hero.root.visible = true;
    hero.root.position.set(0, 0, 0);
    hero.helmetGroup.visible = false;
    hero.shieldRing.visible = false;
    hero.scootyGroup.visible = false;
    hero.scootyAuraRing.visible = false;
    bots[0].rig.root.visible = false;
    bots[1].rig.root.visible = false;
    soundEngine.playEventAudio('menu_taunt', { phase: 'title', eventVerified: true });
    pushHud(false);
  };

  const resetRun = () => {
    clearDynamicWorld();
    phase = 'playing';
    lane = 0;
    laneX = 0;
    playerY = 0;
    playerVy = 0;
    slideTimer = 0;
    squashY = 1;
    speed = GAME_CONSTANTS.BASE_SPEED;
    meters = 0;
    kakra = 0;
    lives = GAME_CONSTANTS.MAX_LIVES;
    combo = 0;
    comboTimer = 0;
    smashCount = 0;
    playerNearMisses = 0;
    playerThokars = 0;
    playerHelmetRuns = 0;
    playerScootyRuns = 0;
    invulnTimer = 0;
    helmetTimer = 0;
    scootyTimer = 0;
    koTimer = 0;
    slowMoTimer = 0;
    hitstop = 0;
    shake = 0;
    punchFov = 0;
    hitFlash = 0;
    activeMeme = null;
    spawnTimer = 0.65;
    powerUpSpawnTimer = 4.2;
    lastNearMissAt = -Infinity;
    lastNearMissMeters = -Infinity;
    autoSampleFrames = 0;
    autoSampleTime = 0;
    accumulator = 0;
    pendingLaneDir = 0;
    pendingJumpAt = -Infinity;
    pendingSlideAt = -Infinity;
    lastDomMeters = -1;
    lastDomKakra = -1;
    lastDomCombo = -1;
    lastDomHelmet = -1;
    lastDomScooty = -1;
    lastDomKK = '';
    lastDomBK = '';
    hero.root.visible = true;
    hero.root.position.set(0, 0, 0);
    hero.root.rotation.set(0, 0, 0);
    hero.helmetGroup.visible = false;
    hero.shieldRing.visible = false;
    hero.scootyGroup.visible = false;
    hero.scootyAuraRing.visible = false;
    resetBot3D(bots[0]);
    resetBot3D(bots[1]);

    emitEventVisualAndAudio('menu_taunt', {
      headline: 'PAGAL HO?!',
      subline: 'AUNXA GAME BANAUNA!',
      badge: 'RUN START',
      accent: '#facc15',
      action: 'menu_beat',
      crackVariant: 0,
      shakePower: 0.34,
      fovPunch: 5.5,
      slowMoSec: 0,
      durationSec: 1.15,
    });
    syncDirectHud();
  };

  const onResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  onResize();
  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(container);
  window.addEventListener('resize', onResize);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let frameId = 0;
  let disposed = false;
  let lastTs = performance.now();
  let accumulator = 0;

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (disposed) return;
      const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync && gl.deleteSync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function animateCharacter(
    rig: CharacterRig,
    runPhase: number,
    airborne: boolean,
    sliding: boolean,
    ridingScooty: boolean
  ) {
    if (ridingScooty) {
      rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, 0.34, 0.25);
      rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, -0.14, 0.25);
      rig.leftArm.rotation.x = -0.82;
      rig.rightArm.rotation.x = -0.82;
      rig.leftLeg.rotation.x = -0.78;
      rig.rightLeg.rotation.x = -0.78;
      return;
    }
    if (sliding) {
      rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, 1.05, 0.28);
      rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, -0.45, 0.28);
      rig.leftLeg.rotation.x = -0.9;
      rig.rightLeg.rotation.x = -0.25;
      rig.leftArm.rotation.x = 0.6;
      rig.rightArm.rotation.x = 0.6;
      return;
    }
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(
      rig.bodyPivot.position.y,
      airborne ? 0.08 : Math.abs(Math.sin(runPhase)) * 0.14,
      0.3
    );
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, airborne ? -0.18 : -0.16, 0.2);
    const swing = airborne ? 0.5 : Math.sin(runPhase) * 0.92;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.95;
    rig.rightArm.rotation.x = swing * 0.95;
  }

  function stepPhysics(dt: number, nowMs: number) {
    applyBufferedInputs(nowMs);
    hero.root.rotation.y = THREE.MathUtils.damp(hero.root.rotation.y, 0, 10, dt);

    const scootyBonus = scootyTimer > 0 ? GAME_CONSTANTS.SCOOTY_SPEED_BONUS : 0;
    const targetSpeed = Math.min(
      GAME_CONSTANTS.MAX_SPEED,
      GAME_CONSTANTS.BASE_SPEED + meters * GAME_CONSTANTS.SPEED_RAMP_PER_METER + scootyBonus
    );
    speed = THREE.MathUtils.damp(speed, targetSpeed, 2.4, dt);
    const dz = speed * dt;
    meters += dz * GAME_CONSTANTS.WORLD_METERS_PER_UNIT;

    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (helmetTimer > 0) helmetTimer = Math.max(0, helmetTimer - dt);
    if (scootyTimer > 0) scootyTimer = Math.max(0, scootyTimer - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    const recycleZ = 18;
    for (let i = 0; i < chunkCount; i++) {
      const ch = chunks[i];
      ch.position.z += dz;
      if (ch.position.z > recycleZ) ch.position.z -= chunkLen * chunkCount;
    }

    const targetX = lane * GAME_CONSTANTS.LANE_WIDTH;
    const prevX = laneX;
    laneX = THREE.MathUtils.damp(laneX, targetX, 15.5, dt);
    const lateralVel = (laneX - prevX) / Math.max(0.001, dt);
    hero.root.position.x = laneX;
    hero.bodyPivot.rotation.z = THREE.MathUtils.damp(
      hero.bodyPivot.rotation.z,
      THREE.MathUtils.clamp(-lateralVel * 0.04, -0.32, 0.32),
      12,
      dt
    );
    hero.scootyGroup.rotation.z = hero.bodyPivot.rotation.z * 0.85;

    if (playerY > 0 || playerVy !== 0) {
      playerVy -= GAME_CONSTANTS.GRAVITY * dt;
      playerY += playerVy * dt;
      if (playerY <= 0) {
        playerY = 0;
        playerVy = 0;
        squashY = 0.78;
        spawnParticles(laneX, 0.15, 0.1, 0xd6c3a5, 4);
      }
    }
    if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);

    squashY = THREE.MathUtils.damp(squashY, 1, 14, dt);
    hero.root.position.y = playerY;
    hero.bodyPivot.scale.set(1 / Math.sqrt(squashY), squashY, 1 / Math.sqrt(squashY));
    hero.contactShadow.position.y = 0.035 - playerY;
    hero.contactShadow.scale.setScalar(Math.max(0.45, 1 - playerY * 0.22));
    hero.root.visible = !(invulnTimer > 0 && Math.floor(invulnTimer * 18) % 2 === 0);

    const isHelmet = helmetTimer > 0;
    const isScooty = scootyTimer > 0;
    hero.helmetGroup.visible = isHelmet;
    hero.shieldRing.visible = isHelmet;
    hero.scootyGroup.visible = isScooty;
    hero.scootyAuraRing.visible = isScooty;
    if (isHelmet) {
      hero.shieldRing.rotation.z += dt * 7;
      const pulse = 1 + Math.sin(elapsed * 16) * 0.08;
      hero.shieldRing.scale.set(pulse, pulse, 1);
    }
    if (isScooty) {
      hero.scootyAuraRing.rotation.z -= dt * 6;
      const pulse = 1 + Math.sin(elapsed * 14) * 0.06;
      hero.scootyAuraRing.scale.set(pulse, pulse, 1);
    }

    animateCharacter(hero, elapsed * (11.5 + speed * 0.15), playerY > 0.08, slideTimer > 0, isScooty && slideTimer <= 0);
    hero.headPivot.rotation.set(0, 0, 0);

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnPattern();
      spawnTimer = Math.max(0.72, 1.38 - meters * 0.00075);
    }

    powerUpSpawnTimer -= dt;
    if (powerUpSpawnTimer <= 0) {
      acquirePowerUp(Math.random() > 0.48 ? 'helmet' : 'scooty', LANES[Math.floor(Math.random() * 3)], -86);
      powerUpSpawnTimer = 8.5 + Math.random() * 5.0;
    }

    // PowerUps (pooled)
    for (let i = 0; i < PU_POOL_SIZE; i++) {
      const pu = powerUpPool[i];
      if (!pu.active) continue;
      pu.z += dz;
      pu.mesh.position.z = pu.z;
      const inner = pu.mesh.children[pu.mesh.children.length - 1];
      if (inner) inner.rotation.y += dt * 2.8;

      const px = pu.lane * GAME_CONSTANTS.LANE_WIDTH;
      if (!pu.taken && pu.z > -1.6 && pu.z < 1.6 && Math.abs(px - laneX) < 1.45) {
        pu.taken = true;
        pu.active = false;
        pu.mesh.visible = false;
        if (pu.kind === 'helmet') {
          helmetTimer = GAME_CONSTANTS.HELMET_DURATION;
          playerHelmetRuns++;
          spawnParticles(px, 1.1, 0, 0xfacc15, 10);
          spawnPopup('HELMET!', '#facc15', pu.lane);
          emitEventVisualAndAudio('helmet_pickup', {
            headline: 'HELMET MILYO!',
            subline: 'SABAI TODNUS!',
            badge: 'HELMET · 6.0S',
            accent: '#facc15',
            action: 'powerup',
            crackVariant: 0,
            shakePower: 0.36,
            fovPunch: 6.0,
            slowMoSec: 0.1,
            durationSec: 1.05,
          });
        } else {
          scootyTimer = GAME_CONSTANTS.SCOOTY_DURATION;
          playerScootyRuns++;
          spawnParticles(px, 1.0, 0, 0x22d3ee, 10);
          spawnPopup('SCOOTY!', '#22d3ee', pu.lane);
          emitEventVisualAndAudio('scooty_pickup', {
            headline: 'SCOOTY MILYO!',
            subline: 'TURBO + SHIELD!',
            badge: 'SCOOTY · 6.5S',
            accent: '#22d3ee',
            action: 'powerup',
            crackVariant: 2,
            shakePower: 0.42,
            fovPunch: 7.5,
            slowMoSec: 0.12,
            durationSec: 1.1,
          });
        }
      } else if (pu.z > 12) {
        pu.active = false;
        pu.mesh.visible = false;
      }
    }

    // Obstacles (pooled)
    for (let i = 0; i < OBS_POOL_SIZE; i++) {
      const o = obstaclePool[i];
      if (!o.active) continue;
      if (o.smashed) {
        o.life -= dt;
        o.mesh.position.x += o.vx * dt;
        o.mesh.position.y += o.vy * dt;
        o.mesh.position.z += o.vz * dt;
        o.vy -= 26 * dt;
        o.mesh.rotation.x += o.rx * dt;
        o.mesh.rotation.y += o.ry * dt;
        o.mesh.rotation.z += o.rz * dt;
        if (o.life <= 0) {
          o.active = false;
          o.mesh.visible = false;
        }
        continue;
      }

      const prevZ = o.z;
      o.z += dz;
      o.mesh.position.z = o.z;
      const zMargin = o.kind === 'rickshaw' ? 1.5 : 0.9;
      const obsX = o.lane * GAME_CONSTANTS.LANE_WIDTH;

      if (!o.hit && o.z > -zMargin && o.z < zMargin && Math.abs(obsX - laneX) < 1.25) {
        const canJumpOver =
          (o.kind === 'crate' || o.kind === 'roadblock' || o.kind === 'cone') &&
          playerY > (o.kind === 'cone' ? 0.72 : 0.96);
        const canSlideUnder = o.kind === 'gantry' && slideTimer > 0.02;

        if (isHelmet) {
          o.smashed = true;
          o.life = 1.0;
          o.vx = (o.lane >= lane ? 1 : -1) * (4 + Math.random() * 5);
          o.vy = 10 + Math.random() * 6;
          o.vz = -16 - Math.random() * 8;
          o.rx = 6 + Math.random() * 6;
          o.ry = 5 + Math.random() * 5;
          o.rz = (Math.random() - 0.5) * 8;
          smashCount++;
          kakra += 2;
          hitstop = 0.04;
          spawnParticles(obsX, 1.1, o.z, 0xfacc15, 10);
          spawnPopup(o.kind === 'rickshaw' ? 'TEMPO +2!' : 'SMASH +2!', '#facc15', o.lane);
          emitEventVisualAndAudio('obstacle_smash', {
            headline: o.kind === 'rickshaw' ? 'TEMPO UDAYO!' : 'SMASHED!',
            subline: '+2 KAKRA!',
            badge: 'OBSTACLE SMASH',
            accent: '#f97316',
            action: 'smash',
            crackVariant: 0,
            shakePower: 0.58,
            fovPunch: 6.5,
            slowMoSec: 0.08,
            durationSec: 0.95,
            preferHeavyClip: o.kind === 'rickshaw',
          });
        } else if (isScooty && !canJumpOver && !canSlideUnder) {
          const wasInvuln = invulnTimer > 0;
          o.smashed = true;
          o.life = 0.95;
          o.vx = (o.lane >= lane ? 1 : -1) * 5.5;
          o.vy = 9;
          o.vz = -14;
          o.rx = 7;
          o.ry = 5;
          o.rz = 4;
          scootyTimer = 0;
          invulnTimer = 1.15;
          hitFlash = 0.65;
          spawnParticles(obsX, 1.0, o.z, 0x22d3ee, 10);
          spawnPopup('SAVED!', '#22d3ee', lane);
          emitEventVisualAndAudio('thokar', {
            headline: 'SCOOTY GAYO!',
            subline: 'BUMPER SAVED YOU!',
            badge: 'HEAVY HIT',
            accent: '#ef4444',
            action: 'hit_warn',
            crackVariant: 1,
            shakePower: 0.68,
            fovPunch: 7.5,
            slowMoSec: 0.16,
            durationSec: 1.1,
            wasInvulnerable: wasInvuln,
          });
        } else if (!canJumpOver && !canSlideUnder && invulnTimer <= 0) {
          o.hit = true;
          lives--;
          playerThokars++;
          combo = 0;
          invulnTimer = GAME_CONSTANTS.INVULN_DURATION;
          hitFlash = 1.0;
          damageToken++;
          hitstop = 0.055;
          spawnParticles(laneX, 1.1, 0, 0xef4444, 10);

          if (lives <= 0) {
            phase = 'ko';
            koTimer = 1.5;
            emitEventVisualAndAudio('game_over', {
              headline: KO_MEME_COPY.headline,
              subline: KO_MEME_COPY.subline,
              badge: KO_MEME_COPY.badge,
              accent: '#a855f7',
              action: 'ko_blast',
              crackVariant: 2,
              shakePower: 0.92,
              fovPunch: 10,
              slowMoSec: 0.65,
              durationSec: 1.5,
            });
          } else {
            emitEventVisualAndAudio('thokar', {
              headline: lives === 1 ? 'LAST LIFE!' : 'THOKIYO!',
              subline: `${lives} ${lives === 1 ? 'HEART' : 'HEARTS'} MATRA BAKI!`,
              badge: 'HEAVY HIT',
              accent: '#ef4444',
              action: 'hit_warn',
              crackVariant: 1,
              shakePower: 0.88,
              fovPunch: 8.5,
              slowMoSec: 0.2,
              durationSec: 1.15,
              wasInvulnerable: false,
            });
          }
        }
      }

      if (!o.hit && !o.smashed && !o.nearMissChecked && prevZ < zMargin && o.z >= zMargin) {
        o.nearMissChecked = true;
        const dx = Math.abs(obsX - laneX);
        if (
          dx >= 1.25 &&
          dx <= GAME_CONSTANTS.LANE_WIDTH + 0.25 &&
          playerY < 0.35 &&
          nowMs - lastNearMissAt >= 7000 &&
          meters - lastNearMissMeters >= 150 &&
          Math.random() < 0.25
        ) {
          playerNearMisses++;
          const played = soundEngine.playEventAudio('near_miss', { phase, eventVerified: true });
          if (played) {
            lastNearMissAt = nowMs;
            lastNearMissMeters = meters;
            memeToken++;
            activeMeme = {
              id: `evt-near_miss-${memeToken}`,
              eventKey: 'near_miss',
              audioKey: played,
              headline: 'HA HA HA!',
              subline: 'BACHYO RE!',
              badge: 'NEAR MISS',
              accent: '#facc15',
              action: 'near_miss',
              crackVariant: 1,
              remainingSec: 0.95,
              totalSec: 0.95,
              token: memeToken,
            };
            shake = Math.max(shake, 0.28);
            punchFov = Math.max(punchFov, 4.2);
            pushHud(false);
          }
        }
      }

      if (o.z > 14) {
        o.active = false;
        o.mesh.visible = false;
      }
    }

    // Kakras (pooled)
    const magnetDist = isScooty ? 3.85 : 1.38;
    for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
      const k = kakraPool[i];
      if (!k.active) continue;
      k.z += dz;
      k.mesh.position.z = k.z;
      k.mesh.position.y = k.baseY + Math.sin(elapsed * 5.2 + k.z * 0.35) * 0.14;
      k.mesh.rotation.y += dt * 3.1;
      const kx = k.lane * GAME_CONSTANTS.LANE_WIDTH;

      if (
        !k.taken &&
        k.z > -1.8 &&
        k.z < 1.8 &&
        Math.abs(kx - laneX) < magnetDist &&
        Math.abs(k.mesh.position.y - (playerY + 0.9)) < (isScooty ? 2.6 : 1.65)
      ) {
        k.taken = true;
        k.active = false;
        k.mesh.visible = false;
        kakra++;
        combo++;
        comboTimer = 2.6;
        spawnParticles(kx, k.mesh.position.y, k.z, 0x4ade80, 5);
        if (kakra % 3 === 0) spawnPopup('+1 KAKRA', '#86efac', k.lane);
      } else if (k.z > 10) {
        k.active = false;
        k.mesh.visible = false;
      }
    }

    // 2 Competitive Bots (AI throttled ~16 Hz, clamped pace near player, ZERO audio spam)
    for (let bi = 0; bi < 2; bi++) {
      const b = bots[bi];
      if (b.status === 'ko') {
        if (b.koFallTimer > 0) {
          b.koFallTimer = Math.max(0, b.koFallTimer - dt);
          b.rig.bodyPivot.rotation.x = THREE.MathUtils.damp(b.rig.bodyPivot.rotation.x, -0.95, 6, dt);
          b.rig.root.position.z += dt * 9.5;
          b.rig.scootyGroup.visible = false;
          b.rig.shieldRing.visible = false;
          b.rig.scootyAuraRing.visible = false;
          if (b.koFallTimer <= 0) b.rig.root.visible = false;
        }
        continue;
      }

      const isKK = b.id === 'kakra_king';
      const pace = Math.max(0.95, Math.min(1.08, b.paceMult + (b.scootyTimer > 0 ? 0.08 : 0)));
      b.meters += dz * pace;

      if (b.invulnTimer > 0) b.invulnTimer = Math.max(0, b.invulnTimer - dt);
      if (b.helmetTimer > 0) b.helmetTimer = Math.max(0, b.helmetTimer - dt);
      if (b.scootyTimer > 0) b.scootyTimer = Math.max(0, b.scootyTimer - dt);
      if (b.slideTimer > 0) b.slideTimer = Math.max(0, b.slideTimer - dt);

      b.targetZOffset =
        (isKK ? -5.8 : -7.6) - (b.scootyTimer > 0 ? 2.2 : 0) + Math.sin(elapsed * 0.7 + bi * 2.2) * 1.4;
      b.zOffset = THREE.MathUtils.damp(b.zOffset, b.targetZOffset, 2.8, dt);

      b.decisionTimer -= dt;
      if (b.decisionTimer <= 0) {
        b.decisionTimer = BOT_AI_INTERVAL;
        const lookAhead = isKK ? 18 : 22;
        let bestLane = b.lane;
        let bestScore = -999;

        for (let li = 0; li < 3; li++) {
          const cand = LANES[li];
          let sc = cand === b.lane ? 1.4 : 0;
          for (let oi = 0; oi < OBS_POOL_SIZE; oi++) {
            const o = obstaclePool[oi];
            if (!o.active || o.smashed || o.lane !== cand) continue;
            const distAhead = b.zOffset - o.z;
            if (distAhead > -1.3 && distAhead < lookAhead) {
              if (b.helmetTimer > 0) {
                sc += 2.2;
              } else {
                const urgency = 1 - Math.max(0, distAhead) / lookAhead;
                sc -= (o.kind === 'rickshaw' ? 20 : 11) * (isKK ? 0.88 : 1.32) * (0.4 + urgency);
              }
            }
          }
          for (let ki = 0; ki < KAKRA_POOL_SIZE; ki++) {
            const k = kakraPool[ki];
            if (!k.active || k.taken || k.lane !== cand || b.takenKakraGen[ki] === k.spawnGen) continue;
            const distAhead = b.zOffset - k.z;
            if (distAhead > -0.5 && distAhead < 24) sc += isKK ? 5.2 : 1.8;
          }
          for (let pi = 0; pi < PU_POOL_SIZE; pi++) {
            const pu = powerUpPool[pi];
            if (!pu.active || pu.taken || pu.lane !== cand || b.takenPowerUpGen[pi] === pu.spawnGen) continue;
            const distAhead = b.zOffset - pu.z;
            if (distAhead > 0 && distAhead < 26) sc += 5.5;
          }
          if (sc > bestScore) {
            bestScore = sc;
            bestLane = cand;
          }
        }
        b.lane = bestLane;

        for (let oi = 0; oi < OBS_POOL_SIZE; oi++) {
          const o = obstaclePool[oi];
          if (!o.active || o.smashed || o.lane !== b.lane) continue;
          const distAhead = b.zOffset - o.z;
          if (distAhead > 0.6 && distAhead < 6.2) {
            if ((o.kind === 'crate' || o.kind === 'roadblock' || o.kind === 'cone') && b.y <= 0.05) {
              b.vy = GAME_CONSTANTS.JUMP_VELOCITY;
              b.slideTimer = 0;
            } else if (o.kind === 'gantry' && b.slideTimer <= 0.02) {
              b.slideTimer = GAME_CONSTANTS.SLIDE_DURATION;
            }
          }
        }
      }

      const prevBX = b.laneX;
      b.laneX = THREE.MathUtils.damp(b.laneX, b.lane * GAME_CONSTANTS.LANE_WIDTH, isKK ? 11.5 : 10.2, dt);
      const bLatVel = (b.laneX - prevBX) / Math.max(0.001, dt);
      if (b.y > 0 || b.vy !== 0) {
        b.vy -= GAME_CONSTANTS.GRAVITY * dt;
        b.y += b.vy * dt;
        if (b.y <= 0) {
          b.y = 0;
          b.vy = 0;
        }
      }

      const botMag = b.scootyTimer > 0 ? 3.4 : isKK ? 2.15 : 1.38;
      for (let ki = 0; ki < KAKRA_POOL_SIZE; ki++) {
        const k = kakraPool[ki];
        if (!k.active || k.taken || b.takenKakraGen[ki] === k.spawnGen) continue;
        const kx = k.lane * GAME_CONSTANTS.LANE_WIDTH;
        if (Math.abs(k.z - b.zOffset) < 1.8 && Math.abs(kx - b.laneX) < botMag) {
          b.takenKakraGen[ki] = k.spawnGen;
          b.kakra++;
        }
      }

      for (let pi = 0; pi < PU_POOL_SIZE; pi++) {
        const pu = powerUpPool[pi];
        if (!pu.active || pu.taken || b.takenPowerUpGen[pi] === pu.spawnGen) continue;
        const px = pu.lane * GAME_CONSTANTS.LANE_WIDTH;
        if (Math.abs(pu.z - b.zOffset) < 1.8 && Math.abs(px - b.laneX) < 1.48) {
          b.takenPowerUpGen[pi] = pu.spawnGen;
          if (pu.kind === 'helmet') {
            b.helmetTimer = GAME_CONSTANTS.HELMET_DURATION;
            b.helmetRuns++;
            spawnParticles(b.laneX, 1.1, b.zOffset, 0xfacc15, 4);
          } else {
            b.scootyTimer = GAME_CONSTANTS.SCOOTY_DURATION;
            b.scootyRuns++;
            spawnParticles(b.laneX, 1.0, b.zOffset, 0x22d3ee, 4);
          }
        }
      }

      for (let oi = 0; oi < OBS_POOL_SIZE; oi++) {
        const o = obstaclePool[oi];
        if (!o.active || o.smashed) continue;
        const obsX = o.lane * GAME_CONSTANTS.LANE_WIDTH;
        const zMargin = o.kind === 'rickshaw' ? 1.45 : 0.9;
        const dzBot = o.z - b.zOffset;
        if (b.touchedObsGen[oi] !== o.spawnGen && Math.abs(dzBot) < zMargin && Math.abs(obsX - b.laneX) < 1.2) {
          b.touchedObsGen[oi] = o.spawnGen;
          const canJump = (o.kind === 'crate' || o.kind === 'roadblock' || o.kind === 'cone') && b.y > 0.72;
          const canSlide = o.kind === 'gantry' && b.slideTimer > 0.02;
          if (b.helmetTimer > 0) {
            b.smashes++;
            b.kakra += 1;
            spawnParticles(b.laneX, 1.1, b.zOffset, 0xfacc15, 5);
          } else if (b.scootyTimer > 0 && !canJump && !canSlide) {
            b.scootyTimer = 0;
            b.invulnTimer = 1.1;
            spawnParticles(b.laneX, 1.0, b.zOffset, 0x22d3ee, 5);
          } else if (!canJump && !canSlide && b.invulnTimer <= 0) {
            b.thokars++;
            b.lives--;
            b.invulnTimer = 1.45;
            spawnParticles(b.laneX, 1.1, b.zOffset, 0xef4444, 5);
            if (b.lives <= 0) {
              b.status = 'ko';
              b.koFallTimer = 1.05;
            }
          }
        } else if (
          b.nearMissedObsGen[oi] !== o.spawnGen &&
          b.touchedObsGen[oi] !== o.spawnGen &&
          dzBot > zMargin &&
          dzBot < zMargin + 1.8 &&
          Math.abs(obsX - b.laneX) >= 1.2 &&
          Math.abs(obsX - b.laneX) <= GAME_CONSTANTS.LANE_WIDTH + 0.25
        ) {
          b.nearMissedObsGen[oi] = o.spawnGen;
          if (Math.random() < 0.35) b.nearMisses++;
        }
      }

      const bHelmet = b.helmetTimer > 0;
      const bScooty = b.scootyTimer > 0;
      b.rig.root.position.set(b.laneX, b.y, b.zOffset);
      b.rig.root.visible = !(b.invulnTimer > 0 && Math.floor(b.invulnTimer * 18) % 2 === 0);
      b.rig.bodyPivot.rotation.z = THREE.MathUtils.damp(
        b.rig.bodyPivot.rotation.z,
        THREE.MathUtils.clamp(-bLatVel * 0.04, -0.3, 0.3),
        11,
        dt
      );
      b.rig.contactShadow.position.y = 0.035 - b.y;
      b.rig.contactShadow.scale.setScalar(Math.max(0.45, 1 - b.y * 0.22));
      b.rig.helmetGroup.visible = bHelmet;
      b.rig.shieldRing.visible = bHelmet;
      b.rig.scootyGroup.visible = bScooty;
      b.rig.scootyAuraRing.visible = bScooty;
      if (bHelmet) b.rig.shieldRing.rotation.z += dt * 7;
      if (bScooty) b.rig.scootyAuraRing.rotation.z -= dt * 6;
      animateCharacter(
        b.rig,
        elapsed * (11.2 + speed * 0.14) + (isKK ? 1.1 : 2.7),
        b.y > 0.08,
        b.slideTimer > 0,
        bScooty && b.slideTimer <= 0
      );
    }
  }

  function tick() {
    if (disposed) return;
    const now = performance.now();
    const rawDt = (now - lastTs) / 1000;
    lastTs = now;
    const clampedDt = Math.min(0.05, Math.max(0.001, rawDt));

    // FPS monitor & Auto 120-frame single step-down
    fpsFrames++;
    fpsTime += clampedDt;
    if (fpsFrames >= 12) {
      if (showFps && hudRefs?.fpsEl) {
        const avgMs = (fpsTime / fpsFrames) * 1000;
        const avgFps = Math.round(1000 / Math.max(1, avgMs));
        hudRefs.fpsEl.textContent = `${avgFps} FPS · ${avgMs.toFixed(1)}ms · ${effectiveQuality.toUpperCase()}`;
      }
      fpsFrames = 0;
      fpsTime = 0;
    }

    if (
      phase === 'playing' &&
      graphicsPreset === 'auto' &&
      !autoSteppedDown &&
      !isSoftwareGl &&
      effectiveQuality !== 'low'
    ) {
      autoSampleFrames++;
      autoSampleTime += clampedDt;
      if (autoSampleFrames >= 120) {
        const avgFps = autoSampleFrames / Math.max(0.001, autoSampleTime);
        autoSteppedDown = true;
        if (avgFps < 48) {
          applyQualityTier(effectiveQuality === 'high' ? 'medium' : 'low');
          pushHud(false);
        }
      }
    }

    const timeScale = slowMoTimer > 0 ? 0.42 : 1.0;
    if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - clampedDt);
    elapsed += clampedDt * timeScale;

    if (hitstop > 0) {
      hitstop -= clampedDt;
    } else if (phase === 'title') {
      hero.root.position.set(0, 0, 0);
      hero.root.rotation.y = Math.PI + Math.sin(elapsed * 0.9) * 0.18;
      hero.bodyPivot.position.y = Math.sin(elapsed * 2.6) * 0.035;
      hero.bodyPivot.rotation.x = 0;
      hero.headPivot.rotation.x = Math.sin(elapsed * 1.4) * 0.06;
      hero.headPivot.rotation.y = Math.sin(elapsed * 1.1) * 0.12;
      hero.leftArm.rotation.x = -0.35 + Math.sin(elapsed * 2.4) * 0.12;
      hero.rightArm.rotation.x = 0.25 + Math.cos(elapsed * 2.4) * 0.15;
      hero.leftLeg.rotation.x = 0;
      hero.rightLeg.rotation.x = 0;
      hero.helmetGroup.visible = false;
      hero.shieldRing.visible = false;
      hero.scootyGroup.visible = false;
      hero.scootyAuraRing.visible = false;
      bots[0].rig.root.visible = false;
      bots[1].rig.root.visible = false;

      camera.position.set(Math.sin(elapsed * 0.55) * 0.26, 2.02 + Math.sin(elapsed * 1.2) * 0.05, 2.55);
      camera.fov = THREE.MathUtils.damp(camera.fov, 46 + punchFov * 0.5, 5, clampedDt);
      camera.updateProjectionMatrix();
      camera.lookAt(0, 1.56, 0);
    } else if (phase === 'playing') {
      accumulator += clampedDt * timeScale;
      let steps = 0;
      while (accumulator >= GAME_CONSTANTS.FIXED_DT && steps < GAME_CONSTANTS.MAX_SUBSTEPS) {
        stepPhysics(GAME_CONSTANTS.FIXED_DT, now);
        accumulator -= GAME_CONSTANTS.FIXED_DT;
        steps++;
        if (phase !== 'playing') break;
      }
      if (steps === GAME_CONSTANTS.MAX_SUBSTEPS) {
        accumulator = Math.min(accumulator, GAME_CONSTANTS.FIXED_DT);
      }

      const isScooty = scootyTimer > 0;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, laneX * 0.56, 8.5, clampedDt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.95 + playerY * 0.36, 7.5, clampedDt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, 7.45 + (isScooty ? 0.4 : 0), 6.5, clampedDt);
      camera.position.x += (Math.random() - 0.5) * shake * 0.55;
      camera.position.y += (Math.random() - 0.5) * shake * 0.4;
      camera.fov = THREE.MathUtils.damp(camera.fov, 58 + (isScooty ? 5 : 0) + punchFov, 10, clampedDt);
      camera.updateProjectionMatrix();
      _vecA.set(laneX * 0.7, 1.5 + playerY * 0.25, -8.5);
      camera.lookAt(_vecA);
    } else if (phase === 'ko') {
      koTimer -= clampedDt;
      hero.root.visible = true;
      hero.scootyGroup.visible = false;
      hero.bodyPivot.rotation.x = THREE.MathUtils.damp(hero.bodyPivot.rotation.x, -0.75, 5, clampedDt);
      hero.root.rotation.y = THREE.MathUtils.damp(hero.root.rotation.y, Math.PI * 0.88, 4.5, clampedDt);
      _vecB.set(laneX + Math.sin(elapsed * 24) * shake * 0.4, 2.35 + Math.cos(elapsed * 28) * shake * 0.25, 3.8);
      camera.position.lerp(_vecB, Math.min(1, clampedDt * 6));
      camera.fov = THREE.MathUtils.damp(camera.fov, 44, 6, clampedDt);
      camera.updateProjectionMatrix();
      _vecA.set(laneX, 1.35, 0);
      camera.lookAt(_vecA);

      if (koTimer <= 0) {
        phase = 'gameover';
        best = saveBestScore(meters, kakra);
        const results = getMatchResults();
        pushHud(true);
        onGameOver(Math.floor(meters), kakra, results);
      }
    }

    // Update particles in pool
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = particlePool[i];
      if (p.life <= 0) continue;
      p.life -= clampedDt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.x += p.vx * clampedDt;
      p.mesh.position.y += p.vy * clampedDt;
      p.mesh.position.z += p.vz * clampedDt;
      p.vy -= 18 * clampedDt;
      p.mesh.rotation.x += clampedDt * 7;
      p.mesh.rotation.y += clampedDt * 6;
      p.mesh.scale.setScalar(p.life / p.maxLife);
    }

    // Update DOM popup pool directly (zero React churn)
    const pEls = hudRefs?.popupEls;
    if (pEls) {
      for (let i = 0; i < POPUP_POOL_SIZE; i++) {
        const slot = popupPool[i];
        if (!slot.active) continue;
        slot.life -= clampedDt;
        const el = pEls[i];
        if (slot.life <= 0) {
          slot.active = false;
          if (el) el.style.display = 'none';
        } else if (el) {
          slot.yOffset -= 44 * clampedDt;
          el.style.transform = `translate(-50%, ${slot.yOffset.toFixed(1)}px)`;
          el.style.opacity = String(Math.min(1, (slot.life / slot.maxLife) * 1.4));
        }
      }
    }

    if (activeMeme) {
      activeMeme.remainingSec -= clampedDt;
      if (activeMeme.remainingSec <= 0) {
        activeMeme = null;
        pushHud(false);
      }
    }
    shake = Math.max(0, shake - clampedDt * 2.25);
    punchFov = THREE.MathUtils.damp(punchFov, 0, 5.5, clampedDt);
    hitFlash = Math.max(0, hitFlash - clampedDt * 2.8);

    sunLight.target.position.set(laneX * 0.4, 0, -14);
    sunLight.target.updateMatrixWorld();

    renderer.render(scene, camera);
    syncDirectHud();

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  }

  frameId = requestAnimationFrame(tick);

  return {
    start: () => {
      soundEngine.unlock();
      resetRun();
    },
    retry: () => {
      soundEngine.unlock();
      resetRun();
    },
    returnToMenu: () => {
      resetToMenuState();
    },
    togglePause: () => {
      if (phase === 'playing') phase = 'paused';
      else if (phase === 'paused') {
        phase = 'playing';
        lastTs = performance.now();
        accumulator = 0;
      }
      pushHud(false);
    },
    shiftLane: (dir: -1 | 1) => {
      if (phase !== 'playing') return;
      pendingLaneDir = dir;
      pendingLaneAt = performance.now();
    },
    jump: () => {
      if (phase !== 'playing') return;
      pendingJumpAt = performance.now();
    },
    slide: () => {
      if (phase !== 'playing') return;
      pendingSlideAt = performance.now();
    },
    toggleShadows: () => {
      if (effectiveQuality === 'low' || effectiveQuality === 'medium') {
        // Promote to high when user explicitly turns dynamic shadows on
        graphicsPreset = 'high';
        saveGraphicsPreset('high');
        applyQualityTier('high', false);
      } else {
        shadowsEnabled = !shadowsEnabled;
        renderer.shadowMap.enabled = shadowsEnabled;
        sunLight.castShadow = shadowsEnabled;
        renderer.shadowMap.needsUpdate = true;
      }
      pushHud(false);
    },
    setGraphicsPreset: (preset: GraphicsPreset) => {
      graphicsPreset = preset;
      saveGraphicsPreset(preset);
      autoSteppedDown = false;
      autoSampleFrames = 0;
      autoSampleTime = 0;
      applyQualityTier(isSoftwareGl ? 'low' : resolveQuality(preset));
      pushHud(false);
    },
    toggleFps: () => {
      showFps = !showFps;
      pushHud(false);
    },
    toggleMute: () => {
      soundEngine.setMuted(!soundEngine.isMuted());
      pushHud(false);
    },
    setVolume: (vol: number) => {
      soundEngine.setVolume(vol);
      pushHud(false);
    },
    toggleBgmMute: () => {
      soundEngine.setBgmMuted(!soundEngine.isBgmMuted());
      pushHud(false);
    },
    setBgmVolume: (vol: number) => {
      soundEngine.setBgmVolume(vol);
      pushHud(false);
    },
    testAudio: () => {
      const key = soundEngine.testNextClip();
      if (key) {
        const meta = AUDIO_BEAT_LABELS[key];
        memeToken++;
        activeMeme = {
          id: `test-${key}-${memeToken}`,
          audioKey: key,
          headline: meta.headline,
          subline: meta.subline,
          badge: meta.badge,
          accent: meta.accent,
          action: 'menu_beat',
          crackVariant: meta.crackVariant,
          remainingSec: 1.15,
          totalSec: 1.15,
          token: memeToken,
        };
        shake = Math.max(shake, 0.25);
        punchFov = Math.max(punchFov, 4.0);
      }
      pushHud(false);
      return key;
    },
    setDirectHudRefs: (refs: DirectHudRefs) => {
      hudRefs = refs;
      lastDomMeters = -1;
      lastDomKakra = -1;
      lastDomCombo = -1;
      lastDomHelmet = -1;
      lastDomScooty = -1;
      lastDomKK = '';
      lastDomBK = '';
      syncDirectHud();
    },
    setCallbacks: (h, g) => {
      onHud = h;
      onGameOver = g;
      pushHud(false);
    },
    dispose: () => {
      disposed = true;
      soundEngine.stopCurrent();
      soundEngine.stopBgm();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      envRT.dispose();
      textures.dispose();
      pGeo.dispose();
      renderer.dispose();
    },
  };
}
