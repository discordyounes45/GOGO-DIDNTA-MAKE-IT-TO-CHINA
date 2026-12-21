import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { updateCry } from './cry.js';

/* =====================================================================
   CONFIG — tweak the game here
   ===================================================================== */
const CFG = {
  MODEL_URL: 'assets/model.fbx',
  GOGO_HEIGHT: 1.95,        // metres, the model is auto-scaled to this
  GOGO_YAW_OFFSET: 0,       // if Gogo walks sideways/backwards, try Math.PI or Math.PI/2
  KEYS_TOTAL: 1,
  DAYS: 3,                  // you get this many days; each time Gogo catches you costs one. At 0 the whole game restarts
  FLASH_DRAIN: 1.1, FLASH_RECHARGE: 8, BATTERY_GAIN: 35, BATTERIES: 6,   // flashlight battery per second / per pickup
  GEN_TIME: 9,                                         // seconds holding E to start the generator
  HINT_AFTER: 70,                                      // seconds stuck on a mission step before a hint appears

  WALK: 3.0, SPRINT: 5.2, CROUCH: 1.5,       // player speeds (m/s)
  GOGO_PATROL: 2.0,
  GOGO_INVESTIGATE: 2.8,
  GOGO_CHASE_BASE: 3.3,                      // chase speed, +PER_KEY once you hold the final key
  GOGO_CHASE_PER_KEY: 0.9,
  SIGHT: 20,                                 // how far he can see you (flashlight on)
  CATCH: 1.1,                                // distance at which he grabs you
};

const CELL = 4, WALL_H = 3.2, EYE = 1.65;
const BASE_Y = -4.0;
const STAIR_TOP = { cx: 12, cy: 2 }, STAIR_BOT = { cx: 13, cy: 2 };
const STAIR_X0 = STAIR_TOP.cx * CELL, STAIR_X1 = (STAIR_BOT.cx + 1) * CELL;
const STAIR_Z0 = STAIR_TOP.cy * CELL, STAIR_Z1 = (STAIR_TOP.cy + 1) * CELL;
const isStairCell = (cx, cy) => cy === STAIR_TOP.cy && (cx === STAIR_TOP.cx || cx === STAIR_BOT.cx);
const inStairXZ = (x, z) => x >= STAIR_X0 && x <= STAIR_X1 && z >= STAIR_Z0 && z <= STAIR_Z1;
const stairYAt = (x) => BASE_Y * Math.max(0, Math.min(1, (x - STAIR_X0) / (STAIR_X1 - STAIR_X0)));
const $ = (s) => document.querySelector(s);
const V3 = THREE.Vector3;

/* =====================================================================
   RENDERER / SCENE
   ===================================================================== */
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !matchMedia('(pointer: coarse)').matches, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020203);
scene.fog = new THREE.FogExp2(0x020203, 0.085);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 60);
camera.rotation.order = 'YXZ';
scene.add(camera);

const hemi = new THREE.HemisphereLight(0x303050, 0x100808, 0.45); scene.add(hemi);
const ambL = new THREE.AmbientLight(0x1a1a24, 0.5); scene.add(ambL);
// Menu-only lighting: one warm light from the side (half face lit), one faint red rim from behind
const menuKey = new THREE.PointLight(0xffa070, 6, 5, 2), menuRim = new THREE.PointLight(0xff1a1a, 2.2, 4, 2);
menuKey.visible = menuRim.visible = false; scene.add(menuKey, menuRim);

// Flashlight
const flash = { on: true, base: 150, flick: 0, light: new THREE.SpotLight(0xffe9c4, 150, 34, 0.95, 0.6, 2) };
flash.light.castShadow = true;
flash.light.shadow.mapSize.set(1024, 1024);
flash.light.shadow.camera.near = 0.1;
flash.light.shadow.camera.far = 30;
flash.light.shadow.bias = -0.0005;
flash.light.position.set(0.15, -0.12, 0);
flash.light.target.position.set(0, 0, -5);
camera.add(flash.light);
camera.add(flash.light.target);
const glow = new THREE.PointLight(0xffd9a0, 0.5, 4.5, 2);
camera.add(glow);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* =====================================================================
   PROCEDURAL TEXTURES
   ===================================================================== */
function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
function speckle(g, s, n, a) {
  for (let i = 0; i < n; i++) {
    const v = Math.random() * 255 | 0;
    g.fillStyle = `rgba(${v},${v},${v},${a})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
const wallTex = canvasTex(512, (g, s) => {
  g.fillStyle = '#4a3b32'; g.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 32) { g.fillStyle = x % 64 ? 'rgba(0,0,0,.18)' : 'rgba(255,230,200,.05)'; g.fillRect(x, 0, 32, s * 0.68); }
  g.fillStyle = '#2b1e17'; g.fillRect(0, s * 0.68, s, s * 0.32);                  // wood panel
  g.fillStyle = '#1a110c'; g.fillRect(0, s * 0.675, s, 6);
  for (let x = 0; x < s; x += 128) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, s * 0.7, 3, s * 0.3); }
  for (let i = 0; i < 7; i++) {                                                    // stains
    const x = Math.random() * s, y = Math.random() * s * 0.7, r = 30 + Math.random() * 90;
    const gr = g.createRadialGradient(x, y, 2, x, y, r);
    gr.addColorStop(0, 'rgba(10,6,2,.45)'); gr.addColorStop(1, 'rgba(10,6,2,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(g, s, 9000, 0.08);
});
const floorTex = canvasTex(512, (g, s) => {
  for (let y = 0; y < s; y += 64) {
    for (let x = 0; x < s; x += 256) {
      const l = 22 + Math.random() * 16;
      g.fillStyle = `hsl(25,35%,${l}%)`;
      g.fillRect(x + (y / 64 % 2) * 128 - 128, y, 256, 64);
    }
    g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(0, y, s, 3);
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(Math.random() * s, Math.random() * s, 2, 20 + Math.random() * 60); }
  speckle(g, s, 12000, 0.1);
}, [24, 17]);
const ceilTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#2c2c2e'; g.fillRect(0, 0, s, s); speckle(g, s, 5000, 0.1);
}, [24, 17]);
const woodTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#2a1a10'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .3})`; g.fillRect(Math.random() * s, 0, 1 + Math.random() * 3, s); }
  speckle(g, s, 3000, 0.08);
});
const wardTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#35200f'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#150b04'; g.lineWidth = 6; g.strokeRect(10, 10, s / 2 - 12, s - 20); g.strokeRect(s / 2 + 2, 10, s / 2 - 12, s - 20);
  g.fillStyle = '#c9ad5a'; g.fillRect(s / 2 - 14, s / 2 - 12, 6, 24); g.fillRect(s / 2 + 8, s / 2 - 12, 6, 24);
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(s / 4 - 20, 36 + i * 9, 40, 3); }
  speckle(g, s, 2500, 0.08);
});
const doorTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#3a2412'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#1b0f07'; g.lineWidth = 6;
  g.strokeRect(24, 20, s - 48, s * 0.4); g.strokeRect(24, s * 0.5, s - 48, s * 0.42);
  g.fillStyle = '#d9c26a'; g.beginPath(); g.arc(s - 40, s / 2, 7, 0, 7); g.fill();
  speckle(g, s, 2500, 0.08);
});

/* =====================================================================
   HOUSE LAYOUT  (grid: # wall, . floor, f furniture, E exit)
   ===================================================================== */
const W = 24, H = 17;
const grid = Array.from({ length: H }, () => Array(W).fill('#'));
const carve = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) grid[j][i] = '.'; };
[[1, 1, 6, 5], [8, 1, 7, 5], [16, 1, 7, 5], [1, 7, 22, 2], [1, 10, 6, 6], [8, 10, 7, 6], [16, 10, 7, 6]].forEach((r) => carve(...r));
[[7, 3], [15, 3], [3, 6], [11, 6], [19, 6], [3, 9], [11, 9], [19, 9], [7, 12], [15, 12]].forEach(([x, y]) => (grid[y][x] = '.'));
const EXIT = { cx: 11, cy: 16 };
grid[EXIT.cy][EXIT.cx] = 'E';

const furnCells = [
  [1, 1], [2, 1], [6, 1], [1, 4], [1, 5], [8, 1], [9, 1], [14, 1], [14, 5], [11, 3], [16, 1], [22, 1], [22, 5], [19, 3], [17, 5],
  [5, 8], [17, 7], [1, 10], [1, 11], [6, 15], [3, 13], [4, 13], [8, 10], [14, 10], [8, 15], [14, 15], [11, 13],
  [16, 10], [22, 10], [22, 15], [19, 13], [16, 15],
];
furnCells.push([4,1],[5,5],[6,5],[6,2],[4,3],[10,1],[11,1],[12,1],[13,1],[8,5],[9,5],[13,5],[18,1],[19,1],[20,5],[21,5],[22,3],[7,7],[9,8],[13,7],[14,8],[21,8],[1,8],[6,10],[4,11],[1,13],[6,14],[1,15],[2,15],[9,10],[13,10],[9,15],[13,15],[8,13],[14,13],[17,10],[18,10],[20,10],[21,10],[22,12],[17,15],[20,15],[21,15]);
const furnH = new Map();
const wardList = [];
const FT = { '1,1': 'wardrobe', '2,1': 'nightstand', '6,1': 'wardrobe', '1,4': 'bed', '1,5': 'bed',
  '8,1': 'fridge', '9,1': 'sink', '14,1': 'stove', '14,5': 'pantry', '11,3': 'table',
  '16,1': 'closet', '22,1': 'tub', '22,5': 'toilet', '19,3': 'pedestal', '17,5': 'closet',
  '5,8': 'hallTable', '17,7': 'closet',
  '1,10': 'closet', '1,11': 'bookshelf', '6,15': 'armchair', '3,13': 'sofa', '4,13': 'sofa',
  '8,10': 'china', '14,10': 'sideboard', '8,15': 'sideboard', '14,15': 'plant', '11,13': 'dtable',
  '16,10': 'bookshelf', '22,10': 'bookshelf', '22,15': 'closet', '19,13': 'desk', '16,15': 'armchair' };
Object.assign(FT, {'4,1': 'sideboard', '5,5': 'sideboard', '6,5': 'plant', '6,2': 'bookshelf', '4,3': 'armchair', '10,1': 'counter', '11,1': 'counter', '12,1': 'counter', '13,1': 'counter', '8,5': 'sideboard', '9,5': 'sideboard', '13,5': 'plant', '18,1': 'sink', '19,1': 'sink', '20,5': 'plant', '21,5': 'sideboard', '22,3': 'sideboard', '7,7': 'plant', '9,8': 'hallTable', '13,7': 'plant', '14,8': 'hallTable', '21,8': 'plant', '1,8': 'plant', '6,10': 'plant', '4,11': 'tv', '1,13': 'sideboard', '6,14': 'plant', '1,15': 'plant', '2,15': 'sideboard', '9,10': 'sideboard', '13,10': 'sideboard', '9,15': 'plant', '13,15': 'sideboard', '8,13': 'sideboard', '14,13': 'plant', '17,10': 'bookshelf', '18,10': 'bookshelf', '20,10': 'bookshelf', '21,10': 'bookshelf', '22,12': 'sideboard', '17,15': 'plant', '20,15': 'bookshelf', '21,15': 'bookshelf'});
const HIDE_T = new Set(['wardrobe', 'closet', 'pantry', 'china']);
const FH = { wardrobe: 2.3, closet: 2.3, pantry: 2.3, china: 2.3, nightstand: 0.6, bed: 0.6, fridge: 1.9, sink: 0.9, stove: 0.9, table: 0.8, tub: 0.6, toilet: 0.8, pedestal: 0.9, hallTable: 0.9, bookshelf: 2.0, armchair: 0.9, sofa: 0.9, sideboard: 0.9, plant: 1.0, counter: 0.9, tv: 0.9, dtable: 0.8, desk: 0.8 };
furnCells.forEach(([x, y]) => { const t = FT[x + ',' + y]; grid[y][x] = 'f'; furnH.set(x + ',' + y, FH[t]); if (HIDE_T.has(t)) wardList.push([x, y]); });

const CROWBAR_SPOTS = [[2, 3], [3, 14], [12, 14], [20, 14], [18, 8]];
const PLAYER_START = [2, 7];
const GOGO_START = [21, 14];

/* Basement grid (level 1, y = BASE_Y) */
const bgrid = Array.from({ length: H }, () => Array(W).fill('#'));
const bcarve = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) bgrid[j][i] = '.'; };
bcarve(12, 2, 2, 1);  // stairwell (12,2) top -> (13,2) bottom
bcarve(14, 1, 7, 6);  // East storage room
bcarve(6, 3, 8, 2);   // Boiler corridor
bcarve(2, 1, 4, 6);   // West cellar vault room
bgrid[3][14] = '.'; bgrid[4][14] = '.';
bgrid[3][5] = '.';  bgrid[4][5] = '.';
// Basement metal hiding locker tucked on south wall of storage room
const B_LOCKER = [18, 6];
bgrid[B_LOCKER[1]][B_LOCKER[0]] = 'f';

const cellCenter = (cx, cy, lvl = 0) => new V3((cx + 0.5) * CELL, lvl === 1 ? BASE_Y : 0, (cy + 0.5) * CELL);
const cellOf = (p) => ({ cx: Math.floor(p.x / CELL), cy: Math.floor(p.z / CELL) });
const inB = (cx, cy) => cx >= 0 && cy >= 0 && cx < W && cy < H;
const gridAt = (lvl = 0) => (lvl === 1 ? bgrid : grid);
const isSolid = (cx, cy, lvl = 0) => !inB(cx, cy) || gridAt(lvl)[cy][cx] !== '.';
// Hiding places: wardrobes upstairs + metal locker in basement
const hides = [];
wardList.forEach(([x, y]) => {
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    if (inB(x + dx, y + dz) && grid[y + dz][x + dx] === '.') {
      const c = cellCenter(x, y, 0), f = new V3(dx, 0, dz);
      hides.push({ level: 0, cx: x, cy: y, c, f, front: c.clone().addScaledVector(f, CELL / 2 + 0.9) }); break;
    }
  }
});
{
  const [x, y] = B_LOCKER, c = cellCenter(x, y, 1), f = new V3(0, 0, -1);
  hides.push({ level: 1, cx: x, cy: y, c, f, front: c.clone().addScaledVector(f, CELL / 2 + 0.9) });
}

/* ---- geometry ---- */
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.95 });
const wallCells = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (grid[y][x] !== '#' && grid[y][x] !== 'E') continue;
  let near = false;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (inB(x + i, y + j) && grid[y + j][x + i] !== '#' && grid[y + j][x + i] !== 'E') near = true;
  if (near) wallCells.push([x, y]);
}
const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), wallMat, wallCells.length);
const m4 = new THREE.Matrix4();
wallCells.forEach(([x, y], i) => { m4.setPosition((x + 0.5) * CELL, WALL_H / 2, (y + 0.5) * CELL); walls.setMatrixAt(i, m4); });
walls.castShadow = walls.receiveShadow = true;
scene.add(walls);

{
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex.clone(), roughness: 0.8 });
  floorMat.map.repeat.set(1, 1); floorMat.map.needsUpdate = true;
  const fCells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (isStairCell(x, y)) continue;
    if (grid[y][x] === '.' || grid[y][x] === 'f') fCells.push([x, y]);
  }
  const floorIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL, CELL), floorMat, fCells.length);
  const fd = new THREE.Object3D(); fd.rotation.x = -Math.PI / 2;
  fCells.forEach(([x, y], i) => { fd.position.set((x + 0.5) * CELL, 0, (y + 0.5) * CELL); fd.updateMatrix(); floorIM.setMatrixAt(i, fd.matrix); });
  floorIM.receiveShadow = true;
  scene.add(floorIM);
}
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * CELL, H * CELL), new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 1 }));
ceil.rotation.x = Math.PI / 2; ceil.position.set(W * CELL / 2, WALL_H, H * CELL / 2);
scene.add(ceil);

const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7 });
const MATS = {};
const FM = (c, r = 0.7, e = 0) => MATS[c + '_' + r + '_' + e] || (MATS[c + '_' + r + '_' + e] = new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: e, emissiveIntensity: 1 }));
const bookTex = canvasTex(256, (g, sz) => { g.fillStyle = '#1a0f08'; g.fillRect(0, 0, sz, sz); for (let r = 0; r < 5; r++) { let x = 6; while (x < sz - 10) { const w = 8 + Math.random() * 12; g.fillStyle = `hsl(${Math.random() * 360 | 0},35%,${18 + Math.random() * 20 | 0}%)`; g.fillRect(x, r * 50 + 8 + Math.random() * 8, w, 38); x += w + 1; } g.fillStyle = '#0d0703'; g.fillRect(0, r * 50 + 48, sz, 4); } }, null);
const ROOMR = [[1, 1, 6, 5], [8, 1, 7, 5], [16, 1, 7, 5], [1, 7, 22, 2], [1, 10, 6, 6], [8, 10, 7, 6], [16, 10, 7, 6]];
furnH.forEach((h, k) => {
  const [x, y] = k.split(',').map(Number), type = FT[k];
  const g = new THREE.Group(); g.position.set((x + 0.5) * CELL, 0, (y + 0.5) * CELL);
  const B = (w, hh, d, px, py, pz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const C = (rt, rb, hh, px, py, pz, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, hh, 14), mat); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
  const rm = ROOMR.find(([a, b, w, hh]) => x >= a && x < a + w && y >= b && y < b + hh) || [x, y, 1, 1];
  const dx = rm[0] + rm[2] / 2 - (x + 0.5), dz = rm[1] + rm[3] / 2 - (y + 0.5);
  const rot = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : (dz > 0 ? 0 : Math.PI);
  g.rotation.y = rot;
  const wood = FM(0x4a2f1c, 0.6), white = FM(0xe4e4e0, 0.25), dark = FM(0x161616, 0.4), glow = FM(0xffe0a0, 0.5, 0x806030), cloth = FM(0x5a2d2d, 0.95);
  const chair = (px, pz, f) => { B(0.55, 0.06, 0.55, px, 0.45, pz, wood); B(0.5, 0.4, 0.06, px, 0.2, pz, wood); B(0.55, 0.5, 0.06, px, 0.75, pz + f * 0.27, wood); };
  const legs = (w, d, hh) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => B(0.1, hh, 0.1, a * w, hh / 2, b * d, wood));
  if (HIDE_T.has(type)) { B(CELL * 0.82, h, CELL * 0.82, 0, h / 2, 0, new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7 })); B(CELL * 0.88, 0.08, CELL * 0.88, 0, h + 0.04, 0, FM(0x1d1008, 0.5)); }
  else if (type === 'bed') {
    g.rotation.y = 0; B(3.2, 0.3, 4, 0, 0.15, 0, wood); B(3.0, 0.3, 3.95, 0, 0.45, 0, FM(0xcfd0d6, 0.9));
    if (y === 5) { B(3.05, 0.12, 2.2, 0, 0.64, -0.8, FM(0x5a1a1a, 0.95)); B(3.2, 1.2, 0.15, 0, 0.8, 1.95, wood); B(1.1, 0.18, 0.6, -0.75, 0.68, 1.3, FM(0xf0efe8, 0.9)); B(1.1, 0.18, 0.6, 0.75, 0.68, 1.3, FM(0xf0efe8, 0.9)); }
    else { B(3.05, 0.12, 3.9, 0, 0.64, 0, FM(0x5a1a1a, 0.95)); B(3.2, 0.5, 0.12, 0, 0.55, -1.98, wood); }
  }
  else if (type === 'nightstand') { B(1.4, 0.6, 1.2, 0, 0.3, -1, wood); C(0.12, 0.2, 0.35, 0, 0.78, -1, glow); }
  else if (type === 'fridge') { B(1.7, 1.9, 1.5, 0, 0.95, -0.8, FM(0xcfd2d0, 0.35)); B(1.7, 0.03, 0.02, 0, 1.25, -0.04, dark); B(0.06, 0.6, 0.06, 0.65, 1.55, 0, dark); B(0.06, 0.5, 0.06, 0.65, 0.8, 0, dark); }
  else if (type === 'sink' || type === 'stove' || type === 'counter') {
    B(3.4, 0.9, 1.5, 0, 0.45, -0.9, type === 'stove' ? white : FM(0x6e5a44)); B(3.4, 0.06, 1.6, 0, 0.93, -0.9, FM(0xb8b4aa, 0.3));
    if (type === 'sink') { B(1.2, 0.04, 0.8, 0, 0.97, -0.9, dark); C(0.04, 0.04, 0.4, 0, 1.15, -1.5, FM(0xaaaaaa, 0.2)); B(0.5, 0.5, 0.03, -1.1, 0.45, -0.14, FM(0x4a3a2a)); }
    else { [[-0.6, -0.6], [0.6, -0.6], [-0.6, -1.2], [0.6, -1.2]].forEach(([a, b]) => C(0.28, 0.28, 0.03, a, 0.97, b, dark)); B(1.8, 0.5, 0.03, 0, 0.45, -0.14, dark); }
  }
  else if (type === 'table') { B(2.8, 0.08, 2.0, 0, 0.8, 0, wood); legs(1.25, 0.85, 0.8); chair(-0.7, -1.35, 1); chair(0.7, -1.35, 1); chair(-0.7, 1.35, -1); chair(0.7, 1.35, -1); B(0.5, 0.01, 0.5, 0, 0.85, 0, FM(0xd8d0c0)); }
  else if (type === 'dtable') { B(3.6, 0.08, 2.4, 0, 0.8, 0, FM(0x3a2414, 0.4)); legs(1.6, 1.0, 0.8); [-1, 0, 1].forEach((a) => { chair(a, -1.6, 1); chair(a, 1.6, -1); }); C(0.04, 0.04, 0.3, 0, 1.0, 0, glow); }
  else if (type === 'tub') { B(1.8, 0.6, 3.6, 0, 0.3, 0, white); B(1.4, 0.05, 3.2, 0, 0.62, 0, FM(0x9fb0b8, 0.2)); C(0.05, 0.05, 0.3, 0, 0.8, -1.6, FM(0xaaaaaa, 0.2)); }
  else if (type === 'toilet') { C(0.3, 0.22, 0.4, 0, 0.25, 0.15, white); C(0.33, 0.33, 0.05, 0, 0.47, 0.15, white); B(0.65, 0.45, 0.28, 0, 0.62, -0.35, white); }
  else if (type === 'pedestal') { C(0.15, 0.2, 0.7, 0, 0.35, 0, white); C(0.5, 0.3, 0.2, 0, 0.8, 0, white); C(0.03, 0.03, 0.2, 0, 1.0, -0.2, FM(0xaaaaaa, 0.2)); }
  else if (type === 'hallTable') { B(2.6, 0.85, 0.8, 0, 0.42, -1.3, wood); C(0.1, 0.18, 0.3, -0.8, 1.0, -1.3, glow); }
  else if (type === 'bookshelf') { B(3.6, 2.0, 0.6, 0, 1, -1.6, FM(0x2a1a10)); const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.9), new THREE.MeshStandardMaterial({ map: bookTex, roughness: 0.9 })); p.position.set(0, 1, -1.29); g.add(p); }
  else if (type === 'armchair') { B(1.5, 0.45, 1.5, 0, 0.4, 0, cloth); B(1.5, 0.9, 0.3, 0, 0.9, -0.6, cloth); B(0.25, 0.7, 1.5, -0.65, 0.55, 0, cloth); B(0.25, 0.7, 1.5, 0.65, 0.55, 0, cloth); }
  else if (type === 'sofa') { const side = (x === 3 ? -1 : 1) * Math.round(Math.cos(rot)), fab = FM(0x3c3328, 0.95); B(4.0, 0.45, 1.5, 0, 0.4, -0.2, fab); B(4.0, 0.9, 0.4, 0, 0.85, -0.8, fab); B(0.3, 0.75, 1.5, side * 1.85, 0.55, -0.2, fab); B(1.6, 0.2, 1.1, 0, 0.7, -0.1, FM(0x4a3f33, 0.95)); }
  else if (type === 'sideboard') { B(3.4, 0.9, 1.2, 0, 0.45, -1.2, wood); B(3.5, 0.06, 1.3, 0, 0.93, -1.2, FM(0x5a3a20, 0.4)); C(0.12, 0.18, 0.4, 1.0, 1.15, -1.2, FM(0x3a5a6a, 0.3)); }
  else if (type === 'tv') { B(2.4, 0.6, 0.9, 0, 0.3, -1.3, wood); B(1.9, 1.0, 0.1, 0, 1.1, -1.3, dark); B(1.75, 0.88, 0.02, 0, 1.1, -1.24, FM(0x0a1218, 0.1, 0x143347)); }
  else if (type === 'plant') { C(0.35, 0.28, 0.5, 0, 0.25, 0, FM(0x6a3a22)); const f = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), FM(0x1f4a22, 0.9)); f.position.y = 1.05; f.castShadow = true; g.add(f); }
  else if (type === 'desk') { B(3, 0.08, 1.4, 0, 0.76, -1.0, wood); B(0.1, 0.76, 1.3, -1.4, 0.38, -1.0, wood); B(0.1, 0.76, 1.3, 1.4, 0.38, -1.0, wood); chair(0, 0.1, 1); C(0.1, 0.15, 0.3, 1.1, 1.0, -1.0, glow); B(0.7, 0.03, 0.5, -0.5, 0.82, -1.0, dark); B(0.7, 0.5, 0.03, -0.5, 1.07, -1.25, FM(0x112233, 0.2, 0x1a3a5a)); }
  scene.add(g);
});

hides.forEach((h) => {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 0.76, 2.15), new THREE.MeshStandardMaterial({ map: wardTex, roughness: 0.7 }));
  p.position.set(h.c.x + h.f.x * (CELL * 0.41 + 0.02), 1.15, h.c.z + h.f.z * (CELL * 0.41 + 0.02)); p.rotation.y = Math.atan2(h.f.x, h.f.z);
  scene.add(p);
});
// Exit door (front door)
const exitMat = new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.6, emissive: 0x330000, emissiveIntensity: 1 });
const exitDoor = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), exitMat);
const exitPos = new V3((EXIT.cx + 0.5) * CELL, 1.4, EXIT.cy * CELL - 0.03);
exitDoor.position.copy(exitPos); exitDoor.rotation.y = Math.PI;
scene.add(exitDoor);
const exitLight = new THREE.PointLight(0xff2200, 2.2, 9, 2);
exitLight.position.set(exitPos.x, 2.4, exitPos.z - 0.6);
scene.add(exitLight);
let exitUnlocked = false;

/* ---- Make it a real house: room floors, trim, door frames, pictures, furniture tops ---- */
[[1,1,6,5,'#4a2326','c'],[8,1,7,5,'#c9c4b8','t'],[16,1,7,5,'#9fb4b8','t'],[1,7,22,2,'#4a1818','r'],[1,10,6,6,'#3b2a1c','w'],[8,10,7,6,'#2d2a22','w'],[16,10,7,6,'#1f3a2c','c']].forEach(([x,y,w,h,col,k]) => {
  const t = canvasTex(256, (g, sz) => {
    g.fillStyle = col; g.fillRect(0, 0, sz, sz);
    if (k === 't') { g.fillStyle = 'rgba(0,0,0,.3)'; for (let i = 0; i < sz; i += 64) { g.fillRect(i, 0, 2, sz); g.fillRect(0, i, sz, 2); } g.fillStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < sz; i += 128) for (let j = 0; j < sz; j += 128) { g.fillRect(i, j, 64, 64); g.fillRect(i + 64, j + 64, 64, 64); } }
    if (k === 'r') { g.strokeStyle = '#b8923f'; g.lineWidth = 6; g.strokeRect(10, 40, sz - 20, sz - 80); g.strokeStyle = '#220808'; g.strokeRect(26, 58, sz - 52, sz - 116); }
    if (k === 'w') for (let j = 0; j < sz; j += 32) { g.fillStyle = `rgba(0,0,0,${0.1 + Math.random() * 0.25})`; g.fillRect(0, j, sz, 2); }
    speckle(g, sz, 6000, 0.08);
  }, [w * CELL / 4, h * CELL / 4]);
  const rmMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  if (x === 8 && y === 1) {
    t.repeat.set(1, 1);
    const kCells = [];
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!isStairCell(i, j)) kCells.push([i, j]);
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL, CELL), rmMat, kCells.length);
    const d0 = new THREE.Object3D(); d0.rotation.x = -Math.PI / 2;
    kCells.forEach(([i, j], idx) => { d0.position.set((i + 0.5) * CELL, 0.012, (j + 0.5) * CELL); d0.updateMatrix(); im.setMatrixAt(idx, d0.matrix); });
    im.receiveShadow = true; scene.add(im);
  } else {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w * CELL, h * CELL), rmMat);
    p.rotation.x = -Math.PI / 2; p.position.set((x + w / 2) * CELL, 0.012, (y + h / 2) * CELL); p.receiveShadow = true; scene.add(p);
  }
});
{
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1a110c, roughness: 0.6 }), crownMat = new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.7 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b5222, roughness: 0.5, metalness: 0.4 });
  const paintMat = new THREE.MeshStandardMaterial({ map: canvasTex(128, (g, sz) => { const gr = g.createLinearGradient(0, 0, sz, sz); gr.addColorStop(0, '#2c3a2a'); gr.addColorStop(1, '#141018'); g.fillStyle = gr; g.fillRect(0, 0, sz, sz); g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.ellipse(sz / 2, sz * 0.62, 22, 34, 0, 0, 7); g.fill(); g.beginPath(); g.arc(sz / 2, sz * 0.3, 15, 0, 7); g.fill(); speckle(g, sz, 800, 0.1); }), roughness: 0.8 });
  const spots = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y][x] !== '.' && grid[y][x] !== 'f') continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = inB(x + dx, y + dz) ? grid[y + dz][x + dx] : '#';
      if (n === '#' || n === 'E') spots.push({ x: (x + 0.5) * CELL + dx * (CELL / 2 - 0.05), z: (y + 0.5) * CELL + dz * (CELL / 2 - 0.05), r: Math.atan2(-dx, -dz), pic: grid[y][x] === '.' && (x * 7 + y * 3 + dx) % 5 === 0 });
    }
  }
  const pics = spots.filter((q) => q.pic);
  const base = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, 0.3, 0.1), trimMat, spots.length);
  const crown = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, 0.2, 0.14), crownMat, spots.length);
  const pic = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.75, 0.06), [frameMat, frameMat, frameMat, frameMat, paintMat, frameMat], pics.length);
  const d = new THREE.Object3D();
  const put = (im, i, q, y) => { d.position.set(q.x, y, q.z); d.rotation.set(0, q.r, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); };
  spots.forEach((q, i) => { put(base, i, q, 0.15); put(crown, i, q, WALL_H - 0.1); });
  pics.forEach((q, i) => put(pic, i, q, 1.9));
  scene.add(base, crown, pic);
  // door frames in every doorway
  [[7, 3], [15, 3], [3, 6], [11, 6], [19, 6], [3, 9], [11, 9], [19, 9], [7, 12], [15, 12]].forEach(([x, y]) => {
    const alongZ = grid[y][x - 1] === '#' || grid[y][x + 1] === '#', cx = (x + 0.5) * CELL, cz = (y + 0.5) * CELL;
    const mk = (w, h, dd, px, py, pz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), crownMat); m.position.set(px, py, pz); m.castShadow = true; scene.add(m); };
    if (alongZ) { mk(0.25, WALL_H, 0.3, cx - CELL / 2 + 0.12, WALL_H / 2, cz); mk(0.25, WALL_H, 0.3, cx + CELL / 2 - 0.12, WALL_H / 2, cz); mk(CELL, 0.7, 0.3, cx, WALL_H - 0.35, cz); }
    else { mk(0.3, WALL_H, 0.25, cx, WALL_H / 2, cz - CELL / 2 + 0.12); mk(0.3, WALL_H, 0.25, cx, WALL_H / 2, cz + CELL / 2 - 0.12); mk(0.3, 0.7, CELL, cx, WALL_H - 0.35, cz); }
  });
}

/* ---- Basement & Stairwell ---- */
const concWallTex = canvasTex(512, (g, s) => {
  g.fillStyle = '#333638'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 64) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y, s, 2); }
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 25 + Math.random() * 85;
    const gr = g.createRadialGradient(x, y, 2, x, y, r);
    gr.addColorStop(0, 'rgba(8,10,12,0.52)'); gr.addColorStop(1, 'rgba(8,10,12,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * s;
    g.fillStyle = 'rgba(20,30,28,0.28)'; g.fillRect(x, 0, 6 + Math.random() * 14, s * (0.4 + Math.random() * 0.6));
  }
  speckle(g, s, 11000, 0.1);
});
const concFloorTex = canvasTex(512, (g, s) => {
  g.fillStyle = '#252728'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 20 + Math.random() * 90;
    const gr = g.createRadialGradient(x, y, 2, x, y, r);
    gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let x = 0; x < s; x += 256) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, 0, 3, s); g.fillRect(0, x, s, 3); }
  speckle(g, s, 10000, 0.12);
});
const signTex = (text, bg = '#1c0c0c', fg = '#e8c4b0') => canvasTex(256, (g, s) => {
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#5a2222'; g.lineWidth = 10; g.strokeRect(10, 10, s - 20, s - 20);
  g.fillStyle = fg; g.font = 'bold 42px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, s / 2, s / 2);
  speckle(g, s, 1500, 0.08);
});

const basementGroup = new THREE.Group();
scene.add(basementGroup);
const bWallMat = new THREE.MeshStandardMaterial({ map: concWallTex, roughness: 0.95 });
const bFloorMat = new THREE.MeshStandardMaterial({ map: concFloorTex, roughness: 0.9 });
const bCeilMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 1 });
const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, metalness: 0.7, roughness: 0.5 });

// Basement walls
const bWallCells = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (bgrid[y][x] !== '#') continue;
  let near = false;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (inB(x + i, y + j) && bgrid[y + j][x + i] !== '#') near = true;
  if (near) bWallCells.push([x, y]);
}
const bWalls = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), bWallMat, bWallCells.length);
bWallCells.forEach(([x, y], i) => { m4.setPosition((x + 0.5) * CELL, BASE_Y + WALL_H / 2, (y + 0.5) * CELL); bWalls.setMatrixAt(i, m4); });
bWalls.receiveShadow = bWalls.castShadow = true;
basementGroup.add(bWalls);

// Basement floor & ceiling tiles (ceiling open directly over stairwell (12,2)-(13,2))
const bFloorCells = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bgrid[y][x] !== '#') bFloorCells.push([x, y]);
const bFloors = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL, CELL), bFloorMat, bFloorCells.length);
const bCeilCells = bFloorCells.filter(([x, y]) => !isStairCell(x, y));
const bCeils = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL, CELL), bCeilMat, bCeilCells.length);
{
  const d0 = new THREE.Object3D(); d0.rotation.x = -Math.PI / 2;
  bFloorCells.forEach(([x, y], i) => { d0.position.set((x + 0.5) * CELL, BASE_Y, (y + 0.5) * CELL); d0.updateMatrix(); bFloors.setMatrixAt(i, d0.matrix); });
  d0.rotation.x = Math.PI / 2;
  bCeilCells.forEach(([x, y], i) => { d0.position.set((x + 0.5) * CELL, BASE_Y + WALL_H, (y + 0.5) * CELL); d0.updateMatrix(); bCeils.setMatrixAt(i, d0.matrix); });
}
bFloors.receiveShadow = true;
basementGroup.add(bFloors, bCeils);

// Overhead rusty pipes in the boiler corridor
for (let p = 0; p < 2; p++) {
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 10 * CELL, 10), pipeMat);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(10.5 * CELL, BASE_Y + WALL_H - 0.35, (3.25 + p * 1.45) * CELL);
  basementGroup.add(pipe);
}

// Basement storage room props (workbench + metal hiding locker)
{
  const wb = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.0), new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.8 }));
  wb.position.set(16.5 * CELL, BASE_Y + 0.425, 1.5 * CELL); wb.castShadow = wb.receiveShadow = true; basementGroup.add(wb);
  const [lx, ly] = B_LOCKER;
  const lkMat = new THREE.MeshStandardMaterial({ color: 0x2a3335, metalness: 0.55, roughness: 0.45 });
  const lk = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.65, 2.25, CELL * 0.65), lkMat);
  lk.position.set((lx + 0.5) * CELL, BASE_Y + 1.125, (ly + 0.5) * CELL); lk.castShadow = lk.receiveShadow = true; basementGroup.add(lk);
  const lkDoor = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 0.58, 2.05), new THREE.MeshStandardMaterial({ color: 0x344042, metalness: 0.5, roughness: 0.5 }));
  lkDoor.position.set((lx + 0.5) * CELL, BASE_Y + 1.1, (ly + 0.5) * CELL - CELL * 0.33); lkDoor.rotation.y = Math.PI; basementGroup.add(lkDoor);
  for (let i = 0; i < 4; i++) {
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.02), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    sl.position.set((lx + 0.5) * CELL, BASE_Y + 1.78 - i * 0.1, (ly + 0.5) * CELL - CELL * 0.34); basementGroup.add(sl);
  }
}

// Stairwell: 14 solid wooden steps descending east from (12,2) to (13,2) + railings + BASEMENT sign
{
  const stepMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85, color: 0x776252 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x22150c, roughness: 0.7 });
  const N = 14, dx = (STAIR_X1 - STAIR_X0) / N, dy = Math.abs(BASE_Y) / N;
  for (let i = 0; i < N; i++) {
    const topY = -i * dy;
    const h = Math.max(0.28, topY - BASE_Y + 0.05);
    const step = new THREE.Mesh(new THREE.BoxGeometry(dx + 0.04, h, CELL - 0.12), stepMat);
    step.position.set(STAIR_X0 + (i + 0.5) * dx, BASE_Y + h / 2 - 0.05, (STAIR_Z0 + STAIR_Z1) / 2);
    step.castShadow = step.receiveShadow = true;
    scene.add(step);
  }
  const shaftMat = new THREE.MeshStandardMaterial({ map: concWallTex, roughness: 0.95 });
  const nShaft = new THREE.Mesh(new THREE.BoxGeometry(STAIR_X1 - STAIR_X0, Math.abs(BASE_Y) + 0.1, 0.18), shaftMat);
  nShaft.position.set((STAIR_X0 + STAIR_X1) / 2, BASE_Y / 2, STAIR_Z0 - 0.09); scene.add(nShaft);
  const sShaft = nShaft.clone(); sShaft.position.z = STAIR_Z1 + 0.09; scene.add(sShaft);
  const wShaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, Math.abs(BASE_Y) + 0.1, CELL + 0.2), shaftMat);
  wShaft.position.set(STAIR_X0 - 0.09, BASE_Y / 2, (STAIR_Z0 + STAIR_Z1) / 2); scene.add(wShaft);
  const mkR = (w, h, d, px, py, pz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat); m.position.set(px, py, pz); m.castShadow = true; scene.add(m); };
  const sLen = STAIR_X1 - STAIR_X0;
  mkR(sLen + 0.2, 0.12, 0.16, (STAIR_X0 + STAIR_X1) / 2, 1.05, STAIR_Z0);
  mkR(sLen + 0.2, 0.12, 0.16, (STAIR_X0 + STAIR_X1) / 2, 1.05, STAIR_Z1);
  mkR(0.16, 0.12, CELL + 0.16, STAIR_X1, 1.05, (STAIR_Z0 + STAIR_Z1) / 2);
  for (let px = STAIR_X0; px <= STAIR_X1 + 0.01; px += sLen / 4) { mkR(0.14, 1.08, 0.14, px, 0.54, STAIR_Z0); mkR(0.14, 1.08, 0.14, px, 0.54, STAIR_Z1); }
  mkR(0.14, 1.08, 0.14, STAIR_X1, 0.54, (STAIR_Z0 + STAIR_Z1) / 2);
  // Entrance doorframe & red BASEMENT plaque at west top landing
  mkR(0.24, WALL_H, 0.24, STAIR_X0, WALL_H / 2, STAIR_Z0 + 0.12);
  mkR(0.24, WALL_H, 0.24, STAIR_X0, WALL_H / 2, STAIR_Z1 - 0.12);
  mkR(0.24, 0.5, CELL, STAIR_X0, WALL_H - 0.25, (STAIR_Z0 + STAIR_Z1) / 2);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42), new THREE.MeshStandardMaterial({ map: signTex('BASEMENT'), emissive: 0x3a0c0c, emissiveIntensity: 0.9 }));
  plaque.position.set(STAIR_X0 - 0.14, 2.55, (STAIR_Z0 + STAIR_Z1) / 2); plaque.rotation.y = -Math.PI / 2; scene.add(plaque);
  const topBulb = new THREE.PointLight(0xff4422, 2.8, 9, 2);
  topBulb.position.set(STAIR_X0 - 0.4, 2.4, (STAIR_Z0 + STAIR_Z1) / 2); scene.add(topBulb);
}

// Basement utility lights
const bLights = [];
[
  [14.5, 2.5, 0xffc070, 5.5, 13],
  [18.5, 3.0, 0x99bbcc, 4.5, 12],
  [10.0, 4.0, 0xff9944, 4.0, 11],
  [3.5, 3.0, 0x77aaff, 4.2, 11],
].forEach(([cx, cy, col, inten, dist]) => {
  const pl = new THREE.PointLight(col, inten, dist, 2);
  pl.position.set(cx * CELL, BASE_Y + WALL_H - 0.45, cy * CELL);
  basementGroup.add(pl);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
  bulb.position.copy(pl.position); basementGroup.add(bulb);
  bLights.push({ light: pl, base: inten, seed: Math.random() * 10 });
});

/* =====================================================================
   COLLISION / PATHFINDING
   ===================================================================== */
function cellBox(cx, cy, lvl = 0) {
  const x0 = cx * CELL, z0 = cy * CELL;
  if (gridAt(lvl)[cy][cx] === 'f') { const i = CELL * 0.09; return [x0 + i, z0 + i, x0 + CELL - i, z0 + CELL - i]; }
  return [x0, z0, x0 + CELL, z0 + CELL];
}
function resolve(pos, r, lvl = 0) {
  const c = cellOf(pos);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = c.cx + i, cy = c.cy + j;
      if (!isSolid(cx, cy, lvl)) continue;
      if (!inB(cx, cy)) continue;
      const [a, b, c2, d] = cellBox(cx, cy, lvl);
      const nx = Math.max(a, Math.min(pos.x, c2)), nz = Math.max(b, Math.min(pos.z, d));
      let dx = pos.x - nx, dz = pos.z - nz;
      const dist = Math.hypot(dx, dz);
      if (dist < r) {
        if (dist < 1e-5) { pos.x += r; continue; }
        pos.x += (dx / dist) * (r - dist);
        pos.z += (dz / dist) * (r - dist);
      }
    }
    if (lvl === 0) {
      const inX = pos.x > STAIR_X0 - r && pos.x < STAIR_X1 + r;
      const inZ = pos.z > STAIR_Z0 && pos.z < STAIR_Z1;
      if (inX && inZ) {
        if (pos.z < STAIR_Z0 + r) pos.z = STAIR_Z0 + r;
        if (pos.z > STAIR_Z1 - r) pos.z = STAIR_Z1 - r;
      } else if (pos.x > STAIR_X0 + 0.05 && pos.x < STAIR_X1 - 0.05) {
        if (pos.z <= STAIR_Z0 && pos.z > STAIR_Z0 - r) pos.z = STAIR_Z0 - r;
        if (pos.z >= STAIR_Z1 && pos.z < STAIR_Z1 + r) pos.z = STAIR_Z1 + r;
      }
      if (pos.z > STAIR_Z0 - r * 0.5 && pos.z < STAIR_Z1 + r * 0.5 && pos.x >= STAIR_X1 && pos.x < STAIR_X1 + r) pos.x = STAIR_X1 + r;
    }
  }
}
// Line of sight: walls and tall furniture block; low furniture doesn't
function blocksSight(cx, cy, lvl = 0) {
  if (!inB(cx, cy)) return true;
  const g = gridAt(lvl)[cy][cx];
  if (g === '#' || g === 'E') return true;
  if (g === 'f') return lvl === 0 ? furnH.get(cx + ',' + cy) > 1.8 : true;
  return false;
}
function hasLOS(a, b, lvlA = 0, lvlB = 0) {
  if (lvlA !== lvlB) {
    const ca = cellOf(a), cb = cellOf(b);
    const nearStairs = (c) => c.cy === STAIR_TOP.cy && c.cx >= 11 && c.cx <= 14;
    if (!(nearStairs(ca) && nearStairs(cb))) return false;
  }
  const lvl = lvlA === lvlB ? lvlA : 0;
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.ceil(d / 0.5);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (blocksSight(Math.floor((a.x + (b.x - a.x) * t) / CELL), Math.floor((a.z + (b.z - a.z) * t) / CELL), lvl)) return false;
  }
  return true;
}
function bfs(s, e, lvl = 0) {
  if (isSolid(e.cx, e.cy, lvl) || isSolid(s.cx, s.cy, lvl)) return null;
  const prev = new Map(), key = (c) => c.cx + ',' + c.cy;
  const q = [s]; prev.set(key(s), null);
  while (q.length) {
    const c = q.shift();
    if (c.cx === e.cx && c.cy === e.cy) {
      const path = []; let k = c;
      while (k) { path.unshift(k); k = prev.get(key(k)); }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { cx: c.cx + dx, cy: c.cy + dy };
      if (isSolid(n.cx, n.cy, lvl) || prev.has(key(n))) continue;
      if (lvl === 0 && c.cx === STAIR_BOT.cx && c.cy === STAIR_BOT.cy && dx === 1) continue;
      if (lvl === 0 && c.cx === 14 && c.cy === STAIR_BOT.cy && dx === -1) continue;
      prev.set(key(n), c); q.push(n);
    }
  }
  return null;
}
function randomFloorCell(from, minDist, lvl = 0) {
  for (let i = 0; i < 120; i++) {
    const cx = Math.random() * W | 0, cy = Math.random() * H | 0;
    if (isSolid(cx, cy, lvl)) continue;
    if (lvl === 0 && isStairCell(cx, cy)) continue;
    if (from && Math.hypot(cx - from.cx, cy - from.cy) < minDist) continue;
    return { cx, cy };
  }
  return lvl === 1 ? { cx: 16, cy: 3 } : { cx: 2, cy: 7 };
}

/* =====================================================================
   AUDIO (all synthesised — no audio files needed)
   ===================================================================== */
const A = { ctx: null };
function initAudio() {
  if (A.ctx) { A.ctx.resume(); return; }
  const ctx = (A.ctx = new (window.AudioContext || window.webkitAudioContext)());
  A.master = ctx.createGain(); A.master.gain.value = 0.85; A.master.connect(ctx.destination);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  A.noise = nb;
  A.amb = ctx.createGain(); A.amb.gain.value = 0; A.amb.connect(A.master);   // gameplay-only ambience
  const mkOsc = (type, f, dest) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); o.start(); return o; };

  // low drone
  const droneG = ctx.createGain(); droneG.gain.value = 0.17;
  const droneF = ctx.createBiquadFilter(); droneF.type = 'lowpass'; droneF.frequency.value = 160;
  droneF.connect(droneG); droneG.connect(A.amb);
  mkOsc('sine', 48, droneF); mkOsc('sine', 50.6, droneF); mkOsc('triangle', 24, droneF);

  // wind
  const wind = ctx.createBufferSource(); wind.buffer = nb; wind.loop = true;
  const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.7;
  const wg = ctx.createGain(); wg.gain.value = 0.075;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
  const lfoG = ctx.createGain(); lfoG.gain.value = 220; lfo.connect(lfoG); lfoG.connect(wf.frequency); lfo.start();
  wind.connect(wf); wf.connect(wg); wg.connect(A.amb); wind.start();

  // chase tension layer (gain driven by game)
  A.tension = ctx.createGain(); A.tension.gain.value = 0;
  const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 900;
  tf.connect(A.tension); A.tension.connect(A.master);
  mkOsc('sawtooth', 98, tf); mkOsc('sawtooth', 103.8, tf); mkOsc('sawtooth', 146.8, tf);
  const shriek = mkOsc('sine', 1318, tf); shriek.detune.value = 30;
}
function hit({ dur = 0.15, type = 'lowpass', freq = 300, q = 1, vol = 0.5, pan = 0, sweepTo = null }) {
  if (!A.ctx) return;
  const ctx = A.ctx, s = ctx.createBufferSource(); s.buffer = A.noise;
  s.loopStart = 0; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, ctx.currentTime + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
  s.connect(f); f.connect(g); g.connect(p); p.connect(A.master);
  s.start(ctx.currentTime, Math.random() * 1.5, dur + 0.05);
}
function tone({ type = 'sine', f0 = 100, f1 = null, dur = 0.3, vol = 0.3, delay = 0, pan = 0 }) {
  if (!A.ctx) return;
  const ctx = A.ctx, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  p.pan.value = pan; o.connect(g); g.connect(p); p.connect(A.master); o.start(t); o.stop(t + dur + 0.05);
}
const sfx = {
  step: (v = 0.35) => hit({ dur: 0.11, freq: 260 + Math.random() * 90, vol: v }),
  gogoStep: (dist, pan) => { const v = Math.max(0, 1 - dist / 28) * 0.9; if (v > 0.02) { hit({ dur: 0.22, freq: 150, vol: v, pan }); tone({ f0: 70, f1: 38, dur: 0.2, vol: v * 0.8, pan }); } },
  heart: (v) => { tone({ f0: 62, f1: 36, dur: 0.14, vol: v }); tone({ f0: 58, f1: 34, dur: 0.14, vol: v * 0.7, delay: 0.17 }); },
  click: () => hit({ dur: 0.04, type: 'highpass', freq: 2500, vol: 0.4 }),
  pickup: () => { tone({ f0: 880, dur: 0.5, vol: 0.18 }); tone({ f0: 1320, dur: 0.6, vol: 0.14, delay: 0.08 }); },
  unlock: () => { [330, 415, 494, 660].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 1.2, vol: 0.18, delay: i * 0.12 })); },
  stinger: () => { [220, 233, 311, 330].forEach((f) => tone({ type: 'sawtooth', f0: f, f1: f * 1.04, dur: 1.1, vol: 0.12 })); hit({ dur: 0.8, type: 'bandpass', freq: 3000, q: 4, vol: 0.18 }); },
  bang: () => { hit({ dur: 0.7, freq: 140, vol: 0.9 }); tone({ f0: 60, f1: 25, dur: 0.6, vol: 0.6 }); },
  creak: () => tone({ type: 'sawtooth', f0: 90 + Math.random() * 60, f1: 220, dur: 1.4, vol: 0.05 }),
  scream: () => {
    hit({ dur: 1.8, type: 'bandpass', freq: 800, q: 1.5, vol: 1, sweepTo: 4500 });
    tone({ type: 'sawtooth', f0: 400, f1: 2400, dur: 1.6, vol: 0.5 });
    tone({ type: 'square', f0: 311, f1: 1900, dur: 1.5, vol: 0.3 });
    tone({ f0: 50, f1: 30, dur: 1.2, vol: 0.9 });
  },
  win: () => { [262, 330, 392, 523].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 2.5, vol: 0.2, delay: i * 0.25 })); },
  pry: () => { hit({ dur: 0.55, type: 'bandpass', freq: 520, q: 2, vol: 0.9, sweepTo: 180 }); tone({ type: 'sawtooth', f0: 190, f1: 75, dur: 0.5, vol: 0.35 }); },
  zap: () => { hit({ dur: 0.35, type: 'highpass', freq: 1800, vol: 0.7 }); [120, 180, 240, 360].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.14, vol: 0.16, delay: i * 0.06 })); },
  beep: () => tone({ type: 'sine', f0: 980, dur: 0.07, vol: 0.15 }),
  mission: () => { [392, 494, 587].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.9, vol: 0.12, delay: i * 0.1 })); },
  err: () => { tone({ type: 'sawtooth', f0: 170, f1: 120, dur: 0.35, vol: 0.25 }); tone({ type: 'square', f0: 150, f1: 100, dur: 0.35, vol: 0.18, delay: 0.05 }); },
};

/* ---- Menu music: slow, sad, music-box melody over dying strings ---- */
const music = { on: false, timer: null, bus: null, beat: 0 };
const CHORDS = [[110, 130.8, 164.8], [87.3, 110, 130.8], [73.4, 87.3, 110], [82.4, 103.8, 123.5]];   // Am F Dm E
const MEL = [659.3, 587.3, 523.3, 493.9, 440, 0, 523.3, 493.9, 440, 392, 329.6, 0, 440, 493.9, 523.3, 0, 493.9, 440, 415.3, 0, 329.6, 0, 0, 0];
function mNode(o, g, t0, t1, peak, atk) {
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + atk); g.gain.exponentialRampToValueAtTime(0.0001, t1);
  o.connect(g); g.connect(music.bus); if (o.start) { o.start(t0); o.stop(t1 + 0.1); }
}
function mPad(f, dur) {
  const ctx = A.ctx, t = ctx.currentTime;
  [-7, 7].forEach((c) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = c; lp.type = 'lowpass'; lp.frequency.value = 520;
    lfo.frequency.value = 4.5; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.detune); lfo.start(t); lfo.stop(t + dur + 1);   // trembling strings
    o.connect(lp); mNode(lp, g, t, t + dur, 0.03, dur * 0.4); o.start(t); o.stop(t + dur + 0.2);
  });
}
function mBell(f, vol) {
  const ctx = A.ctx, t = ctx.currentTime;
  [[1, 1], [2.01, 0.25], [3.99, 0.1]].forEach(([m, v]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * m; mNode(o, g, t, t + 3.2, vol * v, 0.01);
  });
}
music.tick = () => {
  if (!A.ctx || !music.on) return;
  const ctx = A.ctx, b = music.beat++;
  if (b % 8 === 0) CHORDS[(b / 8 | 0) % 4].forEach((f) => { mPad(f, 9.5); mPad(f * 2, 9.5); });
  const n = MEL[b % MEL.length];
  if (n && Math.random() < 0.88) mBell(n * (Math.random() < 0.12 ? Math.pow(2, -0.45 / 12) : 1), 0.17);   // sometimes slightly out of tune
  if (b % 4 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.setValueAtTime(58, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.4); mNode(o, g, t, t + 0.5, 0.35, 0.02); }
  if (Math.random() < 0.07) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.value = 1180 + Math.random() * 60; mNode(o, g, t, t + 4, 0.02, 2.5); }
};
music.start = () => {
  if (!A.ctx || music.on) return;
  const ctx = A.ctx; music.on = true;
  if (!music.bus) {
    music.bus = ctx.createGain(); music.bus.gain.value = 0; music.bus.connect(A.master);
    const conv = ctx.createConvolver(), len = ctx.sampleRate * 3.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
    conv.buffer = buf; const wet = ctx.createGain(); wet.gain.value = 0.8; music.bus.connect(conv); conv.connect(wet); wet.connect(A.master);
  }
  music.bus.gain.cancelScheduledValues(ctx.currentTime); music.bus.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 3);
  music.beat = 0; music.tick(); music.timer = setInterval(music.tick, 1250);
};
music.stop = () => {
  if (!music.on) return; music.on = false; clearInterval(music.timer);
  const g = music.bus.gain, t = A.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 1.5);
};
// browsers only allow sound after a click/key, so start the music on the first interaction
function ambience(on) {
  if (!A.amb) return; const g = A.amb.gain, t = A.ctx.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? 1 : 0, t + (on ? 2 : 1));
}
const firstGesture = () => { initAudio(); if (state === 'menu') music.start(); if (A.ctx && A.ctx.state === 'running') $('#soundHint').classList.add('hidden'); };
['pointerdown', 'mousedown', 'click', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, firstGesture, { capture: true }));
try {   // try to start the music right away; browsers that block autoplay will start it on the first click / key
  initAudio(); music.start();
  const hideHint = () => { if (A.ctx.state === 'running') $('#soundHint').classList.add('hidden'); };
  A.ctx.onstatechange = hideHint; hideHint();
} catch (e) {}

/* =====================================================================
   GOGO (FBX model + AI)
   ===================================================================== */
const gogo = {
  root: new THREE.Group(), pos: new V3(), level: 0, yaw: 0, state: 'patrol', lastKnown: new V3(), target: null,
  path: [], pi: 1, repath: 0, lose: 0, wait: 0, stateT: 0, phase: 0, stepSide: 0,
  alert: 0, stim: new V3(), lastVel: new V3(), lungeCD: 5, lunge: 0, queue: [], knownHide: null, hideCount: 0, mixer: null, bones: null, base: {}, ready: false, eyeLight: null,
};
scene.add(gogo.root);
gogo.eyeLight = new THREE.PointLight(0xff1a1a, 2.5, 7, 2);
gogo.eyeLight.position.set(0, 1.7, 0.3);
gogo.root.add(gogo.eyeLight);

function fallbackGogo() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 4, 10), mat); body.position.y = 1.0; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), mat); head.position.y = 1.75; g.add(head);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  [-0.07, 0.07].forEach((x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat); e.position.set(x, 1.78, 0.17); g.add(e); });
  return g;
}

function findBones(root) {
  const b = {};
  // Some FBX exports nest a second bone with the same name inside a joint. Keep the outer
  // (first) one: it moves every mesh bound to either copy, so skin and shirt stay together.
  root.traverse((o) => { if (o.isBone) { const n = o.name.replace(/^.*[:|]/, '').replace(/^mixamorig/i, '').toLowerCase(); if (!b[n]) b[n] = o; } });
  return b;
}
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
// Point a bone at a world-space direction (axis-independent, works for any rig orientation)
function aimBone(root, bone, child, dir) {
  root.updateMatrixWorld(true);
  const p = new V3().setFromMatrixPosition(bone.matrixWorld);
  const c = new V3().setFromMatrixPosition(child.matrixWorld);
  const cur = c.sub(p).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
  const bq = bone.getWorldQuaternion(new THREE.Quaternion());
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(q).multiply(bq));
  root.updateMatrixWorld(true);
}
// Rotate a bone around an axis that is fixed relative to Gogo's body
function rotBone(bone, base, list) {
  const wq = gogo.root.getWorldQuaternion(_q1);
  const d = new THREE.Quaternion();
  for (const [axis, ang] of list) d.premultiply(_q2.setFromAxisAngle(axis.clone().applyQuaternion(wq), ang));
  const pq = bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(pq.clone().invert().multiply(d).multiply(pq).multiply(base));
}

function setupGogoModel(fbx) {
  const wrapper = new THREE.Group();
  wrapper.add(fbx);
  fbx.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      const nm = ((o.name || '') + ' ' + (m.name || '')).toLowerCase();
      if (/eye/.test(nm) && !/lash|brow|occl|tear/.test(nm)) { if (m.emissive) m.emissive.setHex(0x4a0707); }   // dull glowing red eyes
      else if (m.transparent && m.map) { m.alphaTest = 0.45; m.transparent = false; m.depthWrite = true; m.side = THREE.DoubleSide; }   // clean lashes, brows and hair
      if (m.specular) m.specular.setScalar(0.08);
      if (m.shininess !== undefined) m.shininess = 10;
    });
  });
  // Auto scale + put feet on the ground
  fbx.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(fbx, true);
  const h = box.max.y - box.min.y;
  if (h > 0.0001) fbx.scale.multiplyScalar(CFG.GOGO_HEIGHT / h);
  fbx.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(fbx, true);
  const c = box.getCenter(new V3());
  fbx.position.x -= c.x; fbx.position.z -= c.z; fbx.position.y -= box.min.y;
  fbx.updateMatrixWorld(true);

  fbx.traverse((o) => { if (o.isMesh && /eyelash/i.test(o.name)) o.visible = false; });   // no eyelashes
  gogo.root.add(wrapper);
  gogo.wrapper = wrapper;

  if (fbx.animations && fbx.animations.length) {
    gogo.mixer = new THREE.AnimationMixer(fbx);
    const clip = fbx.animations.find((a) => /walk|run|chase/i.test(a.name)) || fbx.animations[0];
    gogo.mixer.clipAction(clip).play();
    console.log('[Gogo] playing animation:', clip.name);
  } else {
    // No animation in the file: pose him like a creepy shambler and animate procedurally
    const b = (gogo.bones = findBones(fbx));
    const hips = b.hips;
    const side = (arm) => (hips ? Math.sign(new V3().setFromMatrixPosition(arm.matrixWorld).x - new V3().setFromMatrixPosition(hips.matrixWorld).x) || 1 : 1);
    ['left', 'right'].forEach((s) => {
      const arm = b[s + 'arm'], fore = b[s + 'forearm'], hand = b[s + 'hand'];
      if (arm && fore) {
        const o = side(arm);
        aimBone(fbx, arm, fore, new V3(o * 0.12, -1, 0.08));
        if (hand) aimBone(fbx, fore, hand, new V3(o * 0.05, -0.95, 0.25));
      }
    });
    gogo.base = {};
    Object.entries(b).forEach(([n, bone]) => (gogo.base[n] = bone.quaternion.clone()));
    console.log('[Gogo] no animations in FBX — using procedural walk. Bones found:', Object.keys(b).length);
  }
  gogo.ready = true;
}

const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
function animateGogo(dt, moving, speed) {
  if (gogo.mixer) { gogo.mixer.timeScale = moving ? Math.max(0.6, speed / 2) : 0.2; gogo.mixer.update(dt); return; }
  const b = gogo.bones; if (!b) return;
  const t = performance.now() / 1000, G = gogo.gait || (gogo.gait = { w: 0, r: 0 });
  const chase = gogo.state === 'chase', k = 1 - Math.exp(-6 * dt);
  G.w += ((moving && !chase ? 1 : 0) - G.w) * k; G.r += ((moving && chase ? 1 : 0) - G.r) * k;
  const m = Math.max(G.w, G.r), idle = 1 - m;
  if (moving) gogo.phase += dt * speed * (2.0 + G.r * 0.8);
  const p = gogo.phase, s = Math.sin(p), c = Math.cos(p);
  const R = (n, l) => { if (b[n] && gogo.base[n]) rotBone(b[n], gogo.base[n], l); };
  const leg = 0.5 * G.w + 0.85 * G.r, L = gogo.menu ? 0 : 1;
  R('hips', [[AY, s * 0.16 * m], [AZ, c * 0.05 * m]]);
  R('spine', [[AX, 0.18 * L + 0.28 * G.r + Math.sin(t * 1.1) * 0.02 * idle], [AY, -s * 0.12 * m]]);
  R('spine1', [[AX, 0.1 * L + 0.15 * G.r], [AY, -s * 0.08 * m]]);
  R('spine2', [[AX, 0.05 * L + 0.1 * G.r]]);
  R('neck', [[AX, (gogo.menu ? 0.07 : 0.15) + 0.12 * G.r]]);
  R('head', [[AZ, Math.sin(t * 1.3) * (gogo.menu ? 0.03 : 0.2) * idle + s * 0.05 * m], [AY, Math.sin(t * 0.8) * (gogo.menu ? 0.07 : 0.55) * (1 - G.r)]]);
  R('leftupleg', [[AX, -s * leg]]); R('rightupleg', [[AX, s * leg]]);
  R('leftleg', [[AX, Math.max(0, Math.sin(p + 1.5)) * leg * 1.4]]);
  R('rightleg', [[AX, Math.max(0, Math.sin(p + 1.5 + Math.PI)) * leg * 1.4]]);
  const arm = 0.35 * G.w + 0.5 * G.r;
  R('leftarm', [[AX, s * arm - 0.9 * G.r - 0.1 * idle]]); R('rightarm', [[AX, -s * arm - 0.9 * G.r - 0.1 * idle]]);
  R('leftforearm', [[AX, -(0.25 + 0.9 * G.r * (0.6 + 0.4 * s))]]); R('rightforearm', [[AX, -(0.25 + 0.9 * G.r * (0.6 - 0.4 * s))]]);
  gogo.wrapper.position.y = Math.abs(s) * (0.05 * G.w + 0.09 * G.r);
  gogo.wrapper.position.x = s * 0.03 * m;
}

/* ---- Load the FBX ---- */
const ui = {
  bar: $('#loadBar'), text: $('#loadText'), btn: $('#startBtn'), overlay: $('#overlay'),
  title: $('#title'), sub: $('#subtitle'), details: $('#details'), loadWrap: $('#loadWrap'),
};
function loadFBX(url, ok, progress, fail) {
  const el = document.getElementById('fbxdata');
  if (!el) return new FBXLoader().load(url, ok, progress, fail);
  setTimeout(() => {
    try {
      const bin = atob(el.textContent.trim()), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      ok(new FBXLoader().parse(u8.buffer, ''));
    } catch (e) { fail(e); }
  }, 30);
}
loadFBX(
  CFG.MODEL_URL,
  (fbx) => { setupGogoModel(fbx); ui.bar.style.width = '100%'; ui.text.textContent = ''; ui.btn.disabled = false; },
  (e) => {
    if (e.lengthComputable) { ui.bar.style.width = (e.loaded / e.total * 100).toFixed(0) + '%'; ui.text.textContent = 'Loading Gogo… ' + (e.loaded / e.total * 100).toFixed(0) + '%'; }
    else ui.text.textContent = 'Loading Gogo… ' + (e.loaded / 1048576).toFixed(1) + ' MB';
  },
  (err) => {
    console.error('[Gogo] could not load model:', err);
    gogo.root.add(fallbackGogo()); gogo.ready = true;
    ui.text.textContent = 'Model failed to load (use a web server, not file://). Using placeholder Gogo.';
    ui.bar.style.width = '100%'; ui.btn.disabled = false;
  }
);

/* =====================================================================
   PUZZLE CHAIN (Crowbar -> Locked Cabinet -> Fuse -> Power -> Wall Code -> Final Key)
   ===================================================================== */
const batObjs = [];
const GEN = { cx: 21, cy: 2, p: 0, done: false, ring: 0 };
const genPos = cellCenter(GEN.cx, GEN.cy, 0);
const gen = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.9), new THREE.MeshStandardMaterial({ color: 0x2c3a2a, roughness: 0.6, metalness: 0.5 })); body.position.y = 0.5; body.castShadow = true;
  const lamp = new THREE.PointLight(0xff2200, 1.6, 7, 2); lamp.position.y = 1.5; gen.userData.lamp = lamp; gen.add(body, lamp);
  gen.position.copy(genPos); gen.position.y = 0; scene.add(gen);
}
function placeBatteries() {
  batObjs.forEach((b) => scene.remove(b.mesh)); batObjs.length = 0;
  for (let i = 0; i < CFG.BATTERIES; i++) {
    const lvl = i >= 4 ? 1 : 0;
    const c = randomFloorCell(lvl === 0 ? { cx: 2, cy: 7 } : null, lvl === 0 ? 3 : 0, lvl);
    const p = cellCenter(c.cx, c.cy, lvl);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 10), new THREE.MeshStandardMaterial({ color: 0xe0c030, emissive: 0x806000, emissiveIntensity: 1 }));
    m.rotation.z = Math.PI / 2; m.position.set(p.x + (Math.random() - 0.5) * 1.4, p.y + 0.12, p.z + (Math.random() - 0.5) * 1.4);
    scene.add(m); batObjs.push({ mesh: m, taken: false, level: lvl });
  }
}

function makeKey() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xe5c352, metalness: 0.92, roughness: 0.25, emissive: 0x8a5d00, emissiveIntensity: 0.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 8, 16), mat); ring.position.y = 0.2; g.add(ring);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.34, 8), mat); g.add(shaft);
  [0.0, -0.08].forEach((y) => { const t = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), mat); t.position.set(0.07, y - 0.08, 0); g.add(t); });
  const l = new THREE.PointLight(0xffd066, 1.8, 5, 2); l.position.y = 0.2; g.add(l);
  return g;
}
function makeCrowbar() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0x992222, metalness: 0.65, roughness: 0.35, emissive: 0x330707, emissiveIntensity: 0.8 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.82, 8), red); shaft.rotation.z = Math.PI / 5; g.add(shaft);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.026, 6, 12, Math.PI * 1.2), red); hook.position.set(0.24, 0.31, 0); hook.rotation.z = 0.3; g.add(hook);
  const l = new THREE.PointLight(0xff6644, 1.1, 4.5, 2); l.position.y = 0.2; g.add(l);
  return g;
}
function makeFuse() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 12), new THREE.MeshStandardMaterial({ color: 0x77eeff, emissive: 0x2288bb, emissiveIntensity: 1.2, roughness: 0.2 }));
  const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xc0c4c0, metalness: 0.9, roughness: 0.25 }));
  cap1.position.y = 0.14;
  const cap2 = cap1.clone(); cap2.position.y = -0.14;
  const l = new THREE.PointLight(0x55ddff, 1.6, 4.5, 2);
  g.add(body, cap1, cap2, l);
  return g;
}

const puzzle = {
  hasCrowbar: false,
  cabinetOpen: false,
  hasFuse: false,
  fuseTaken: false,
  fusePlaced: false,
  vaultOpen: false,
  seenBasement: false,
  crowbarSpot: [0, 0],
  code: '0000',
  foundDigits: [false, false, false, false],
};

// 1) Crowbar (upstairs)
const crowbarMesh = makeCrowbar();
scene.add(crowbarMesh);

// 2) Locked Cabinet (basement storage room, north wall at (19, 1))
const CAB_POS = new V3(19.5 * CELL, BASE_Y, 1.0 * CELL + 0.42);
const cabinet = new THREE.Group(); cabinet.position.copy(CAB_POS); scene.add(cabinet);
{
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f3532, metalness: 0.6, roughness: 0.5 });
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.0, 0.72), bodyMat); cabBody.position.y = 1.0; cabBody.castShadow = cabBody.receiveShadow = true; cabinet.add(cabBody);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.82, 0.6), new THREE.MeshStandardMaterial({ color: 0x0c0e0d, roughness: 0.95 })); inner.position.set(0, 1.0, 0.08); cabinet.add(inner);
  const doorPivot = new THREE.Group(); doorPivot.position.set(-0.68, 1.0, 0.37);
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.88, 0.06), new THREE.MeshStandardMaterial({ color: 0x3b4440, metalness: 0.55, roughness: 0.45 }));
  doorMesh.position.x = 0.68; doorPivot.add(doorMesh);
  const boardMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6b4b2a, roughness: 0.9 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 0.07), boardMat); b1.position.set(0.68, 0.35, 0.06); b1.rotation.z = 0.14;
  const b2 = b1.clone(); b2.position.set(0.68, -0.25, 0.06); b2.rotation.z = -0.18;
  doorPivot.add(b1, b2);
  cabinet.userData.door = doorPivot;
  cabinet.userData.boards = [b1, b2];
  cabinet.add(doorPivot);
  const cabLamp = new THREE.PointLight(0xffaa33, 1.4, 5.5, 2); cabLamp.position.set(0, 2.25, 0.6); cabinet.add(cabLamp);
}

// 3) Fuse inside the cabinet
const fuseMesh = makeFuse();
fuseMesh.position.set(CAB_POS.x, BASE_Y + 1.05, CAB_POS.z + 0.18);
fuseMesh.visible = false;
scene.add(fuseMesh);

// 4) Fuse Box (basement vault room, west wall at (2, 3))
const FUSEBOX_POS = new V3(2.0 * CELL + 0.12, BASE_Y + 1.45, 3.5 * CELL);
const fuseBox = new THREE.Group(); fuseBox.position.copy(FUSEBOX_POS); scene.add(fuseBox);
{
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.52), new THREE.MeshStandardMaterial({ color: 0x2f3133, metalness: 0.7, roughness: 0.4 }));
  fuseBox.add(box);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), ledMat); led.position.set(0.14, 0.22, 0); fuseBox.add(led);
  const ledL = new THREE.PointLight(0xff2222, 1.6, 4.5, 2); ledL.position.set(0.35, 0.15, 0); fuseBox.add(ledL);
  fuseBox.userData.led = ledMat;
  fuseBox.userData.light = ledL;
}

// 5) Vault Strongbox + Keypad (basement vault room, west wall at (2, 2))
const VAULT_POS = new V3(2.0 * CELL + 0.45, BASE_Y, 2.5 * CELL);
const vault = new THREE.Group(); vault.position.copy(VAULT_POS); scene.add(vault);
{
  const vMat = new THREE.MeshStandardMaterial({ color: 0x222628, metalness: 0.85, roughness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 1.35), vMat); body.position.y = 0.75; body.castShadow = body.receiveShadow = true; vault.add(body);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.32, 1.18), new THREE.MeshStandardMaterial({ color: 0x0a0b0c })); inner.position.set(0.09, 0.75, 0); vault.add(inner);
  const vDoorPivot = new THREE.Group(); vDoorPivot.position.set(0.46, 0.75, -0.64);
  const vDoor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 1.28), new THREE.MeshStandardMaterial({ color: 0x353b3e, metalness: 0.85, roughness: 0.3 }));
  vDoor.position.z = 0.64; vDoorPivot.add(vDoor);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 18), new THREE.MeshStandardMaterial({ color: 0xc9a84a, metalness: 0.9, roughness: 0.25 }));
  wheel.rotation.y = Math.PI / 2; wheel.position.set(0.06, 0, 0.64); vDoorPivot.add(wheel);
  vault.add(vDoorPivot);
  vault.userData.door = vDoorPivot;
  const kpMat = new THREE.MeshStandardMaterial({ color: 0x161a18, emissive: 0x180000, emissiveIntensity: 1 });
  const kp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.38, 0.26), kpMat); kp.position.set(0.46, 1.15, 0.88); vault.add(kp);
  vault.userData.kpMat = kpMat;
  const kpLight = new THREE.PointLight(0xff2222, 1.2, 4, 2); kpLight.position.set(0.75, 1.2, 0.88); vault.add(kpLight);
  vault.userData.kpLight = kpLight;
}

// 6) Final Key inside the Vault
const finalKeyMesh = makeKey();
finalKeyMesh.position.set(VAULT_POS.x + 0.12, BASE_Y + 0.85, VAULT_POS.z);
finalKeyMesh.visible = false;
scene.add(finalKeyMesh);

// 7) 4 Painted Wall Code Clues (2 in Basement, 2 Upstairs)
const CLUE_DEFS = [
  { room: 'the basement storage room', label: 'I',   level: 1, x: 21 * CELL - 0.03, y: BASE_Y + 1.85, z: 4.5 * CELL, rotY: -Math.PI / 2 },
  { room: 'the basement boiler corridor', label: 'II',  level: 1, x: 9.5 * CELL,       y: BASE_Y + 1.85, z: 3.0 * CELL + 0.03, rotY: 0 },
  { room: 'the upstairs hallway', label: 'III', level: 0, x: 10.5 * CELL,      y: 1.9,           z: 7.0 * CELL + 0.03, rotY: 0 },
  { room: 'the bedroom', label: 'IV',  level: 0, x: 1.0 * CELL + 0.03, y: 1.9,           z: 3.5 * CELL, rotY: Math.PI / 2 },
];
const clueMeshes = [];
function makeClueTex(roman, digit) {
  return canvasTex(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.fillStyle = 'rgba(195, 22, 22, 0.92)';
    g.font = 'bold 50px Georgia'; g.textAlign = 'center';
    g.fillText(roman + ' —', s / 2, 74);
    g.font = 'bold 124px Georgia';
    g.fillText(String(digit), s / 2, 198);
    for (let i = 0; i < 6; i++) {
      const dx = 44 + Math.random() * 168, h = 18 + Math.random() * 48;
      g.fillRect(dx, 200, 3 + Math.random() * 4, h);
    }
  });
}
function buildClues() {
  clueMeshes.forEach((m) => scene.remove(m)); clueMeshes.length = 0;
  CLUE_DEFS.forEach((d, i) => {
    const tex = makeClueTex(d.label, puzzle.code[i]);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.1, emissive: 0x3b0808, emissiveIntensity: 0.85, roughness: 0.9 })
    );
    m.position.set(d.x, d.y, d.z); m.rotation.y = d.rotY;
    scene.add(m);
    clueMeshes.push(m);
  });
}

function resetPuzzle() {
  puzzle.hasCrowbar = false; puzzle.cabinetOpen = false; puzzle.hasFuse = false;
  puzzle.fuseTaken = false; puzzle.fusePlaced = false; puzzle.vaultOpen = false; puzzle.seenBasement = false;
  puzzle.foundDigits = [false, false, false, false];
  puzzle.code = String(1000 + Math.floor(Math.random() * 9000));
  const spot = CROWBAR_SPOTS[Math.floor(Math.random() * CROWBAR_SPOTS.length)];
  puzzle.crowbarSpot = spot;
  const cp = cellCenter(spot[0], spot[1], 0);
  crowbarMesh.position.set(cp.x, 0.72, cp.z); crowbarMesh.visible = true;
  cabinet.userData.door.rotation.y = 0;
  cabinet.userData.boards.forEach((b) => (b.visible = true));
  fuseMesh.visible = false;
  fuseBox.userData.led.color.setHex(0xff2222);
  fuseBox.userData.light.color.setHex(0xff2222);
  vault.userData.door.rotation.y = 0;
  vault.userData.kpMat.emissive.setHex(0x180000);
  vault.userData.kpLight.color.setHex(0xff2222);
  finalKeyMesh.visible = false;
  buildClues();
  updatePuzzleHud();
}

function updatePuzzleHud() {
  const items = [];
  if (puzzle.hasCrowbar && !puzzle.cabinetOpen) items.push('CROWBAR');
  if (puzzle.hasFuse && !puzzle.fusePlaced) items.push('FUSE');
  if (player.keys >= 1) items.push('FINAL KEY');
  $('#inv').textContent = items.length ? 'INV: ' + items.join(' · ') : '';
  const anyDigit = puzzle.foundDigits.some(Boolean);
  $('#codeHud').textContent = anyDigit ? 'CODE: ' + puzzle.foundDigits.map((ok, i) => (ok ? puzzle.code[i] : '_')).join(' ') : '';
}

/* =====================================================================
   MISSION SYSTEM
   Ordered steps; the current one is the first not yet done. Each step has a title,
   description, optional progress meter, optional waypoint target and a stuck-hint.
   ===================================================================== */
const ROOM_NAMES = [[1, 1, 6, 5, 'bedroom'], [8, 1, 7, 5, 'kitchen'], [16, 1, 7, 5, 'bathroom'], [1, 7, 22, 2, 'hallway'], [1, 10, 6, 6, 'living room'], [8, 10, 7, 6, 'dining room'], [16, 10, 7, 6, 'study']];
const roomNameAt = (cx, cy) => { const r = ROOM_NAMES.find(([a, b, w, h]) => cx >= a && cx < a + w && cy >= b && cy < b + h); return r ? r[4] : 'house'; };
const marksFound = () => puzzle.foundDigits.filter(Boolean).length;
const T = (x, y, z, level, label) => ({ pos: new V3(x, y, z), level, label });
const MISSIONS = [
  { id: 'crowbar', title: 'Find the crowbar', desc: 'Search the rooms upstairs for something heavy and red.',
    done: () => puzzle.hasCrowbar,
    hint: () => `Try the ${roomNameAt(puzzle.crowbarSpot[0], puzzle.crowbarSpot[1])}.` },
  { id: 'basement', title: 'Go down to the basement', desc: 'The kitchen stairs, marked BASEMENT.',
    done: () => puzzle.seenBasement || player.level === 1 || puzzle.cabinetOpen,
    target: () => T((STAIR_TOP.cx + 0.5) * CELL, 1.2, (STAIR_TOP.cy + 0.5) * CELL, 0, 'BASEMENT'),
    hint: () => 'The stairs are in the kitchen, in the north of the house.' },
  { id: 'cabinet', title: 'Pry open the locked cabinet', desc: 'East end of the basement. Prying it open is loud.',
    done: () => puzzle.cabinetOpen,
    target: () => T(CAB_POS.x, BASE_Y + 1.3, CAB_POS.z + 0.6, 1, 'CABINET'),
    hint: () => 'Storage room, on the north wall. Bring the crowbar.' },
  { id: 'fuse', title: 'Take the fuse', desc: 'It is inside the cabinet.',
    done: () => puzzle.hasFuse,
    target: () => T(fuseMesh.position.x, fuseMesh.position.y, fuseMesh.position.z, 1, 'FUSE') },
  { id: 'power', title: 'Power the vault lock', desc: 'Insert the fuse into the fuse box beside the cellar vault.',
    done: () => puzzle.fusePlaced,
    target: () => T(FUSEBOX_POS.x + 0.3, FUSEBOX_POS.y, FUSEBOX_POS.z, 1, 'FUSE BOX'),
    hint: () => 'West end of the basement, past the boiler corridor.' },
  { id: 'marks', title: 'Find the 4 wall marks', desc: 'Red numerals I – IV are painted on walls. Shine your flashlight on them.',
    done: () => marksFound() >= 4 || puzzle.vaultOpen,
    progress: () => ({ text: marksFound() + ' / 4 marks', frac: marksFound() / 4 }),
    hint: () => { const left = CLUE_DEFS.filter((d, i) => !puzzle.foundDigits[i]).map((d) => `${d.label}: ${d.room}`); return left.length ? 'Still missing — ' + left.join(', ') + '.' : ''; } },
  { id: 'vault', title: 'Unlock the vault', desc: 'Enter the 4 digits on the keypad, in order I → IV.',
    done: () => puzzle.vaultOpen,
    target: () => T(VAULT_POS.x + 0.5, BASE_Y + 1.3, VAULT_POS.z + 0.8, 1, 'VAULT') },
  { id: 'key', title: 'Take the final key', desc: 'Inside the vault. Taking it will be noticed.',
    done: () => player.keys >= 1,
    target: () => T(finalKeyMesh.position.x, finalKeyMesh.position.y, finalKeyMesh.position.z, 1, 'KEY') },
  { id: 'gen', title: 'Restart the generator', desc: 'North-east room upstairs. Hold E — it is very loud.',
    done: () => GEN.done,
    progress: () => ({ text: 'Generator ' + (GEN.p * 100 | 0) + '%', frac: GEN.p }),
    target: () => T(genPos.x, 1.6, genPos.z, 0, 'GENERATOR'),
    hint: () => 'The bathroom in the north-east corner. Expect company.' },
  { id: 'escape', title: 'Escape through the front door', desc: 'RUN.',
    done: () => state === 'won',
    target: () => T(exitPos.x, 1.6, exitPos.z, 0, 'FRONT DOOR') },
];
const M = { idx: 0, t: 0, hint: false, key: '', jkey: '', run: 0, wp: true, toastTimer: 0 };
const currentMission = () => { const i = MISSIONS.findIndex((m) => !m.done()); return i < 0 ? MISSIONS.length - 1 : i; };
const fmtTime = (s) => (s / 60 | 0) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function toast(top, main) {
  const el = $('#toast'); el.querySelector('.t-top').textContent = top; el.querySelector('.t-main').textContent = main;
  el.classList.add('show'); clearTimeout(M.toastTimer); M.toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
function resetMissions() {
  M.idx = currentMission(); M.t = 0; M.hint = false; M.key = ''; M.jkey = ''; M.run = 0;
  $('#toast').classList.remove('show'); $('#journal').classList.add('hidden'); $('#waypoint').classList.add('hidden');
}
function showHint() {
  const m = MISSIONS[M.idx]; M.hint = true;
  const h = m.hint ? m.hint() : '';
  say(h ? 'Hint — ' + h : m.desc, 5000);
}
const _wp = new V3();
function updateWaypoint(m) {
  const el = $('#waypoint');
  const tg = M.wp && !player.hidden && !kpOpen && m.target ? m.target() : null;
  if (!tg) { el.classList.add('hidden'); return; }
  let pos = tg.pos, label = tg.label;
  if (tg.level !== player.level) {   // wrong floor: point at the stairs instead
    pos = player.level === 0 ? new V3((STAIR_TOP.cx + 0.5) * CELL, 1.2, (STAIR_TOP.cy + 0.5) * CELL)
                             : new V3((STAIR_BOT.cx + 0.5) * CELL, BASE_Y + 1.2, (STAIR_BOT.cy + 0.5) * CELL);
    label = player.level === 0 ? 'BASEMENT' : 'STAIRS UP';
  }
  const dist = Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z);
  if (dist < 2.2 && tg.level === player.level) { el.classList.add('hidden'); return; }
  camera.updateMatrixWorld();
  _wp.copy(pos).project(camera);
  let x = _wp.x, y = _wp.y;
  const behind = _wp.z > 1;
  if (behind) { x = -x; y = -y; }
  const s = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.82, behind ? 1e-3 : 1);
  if (behind || s > 1) { x /= s; y /= s; }
  el.style.left = ((x * 0.5 + 0.5) * 100).toFixed(1) + '%';
  el.style.top = ((0.5 - y * 0.5) * 100).toFixed(1) + '%';
  el.querySelector('.wp-txt').textContent = label + ' · ' + (dist | 0) + 'm';
  el.classList.remove('hidden');
}
function renderJournal(i) {
  const k = i + '|' + marksFound() + '|' + (GEN.p * 100 | 0);
  if (k === M.jkey) return; M.jkey = k;
  $('#jList').innerHTML = MISSIONS.map((m, n) => {
    const cls = n < i ? 'done' : n === i ? 'cur' : '';
    const pr = n === i && m.progress ? ' — ' + m.progress().text : '';
    return `<li class="${cls}">${m.title}${pr}${n === i ? '<small>' + m.desc + '</small>' : ''}</li>`;
  }).join('');
}
function updateMissions(dt) {
  M.run += dt;
  const i = currentMission();
  if (i !== M.idx) {
    if (i > M.idx) { toast('MISSION COMPLETE', MISSIONS[i - 1].title); sfx.mission(); const el = $('#missions'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    M.idx = i; M.t = 0; M.hint = false; M.key = '';
  }
  M.t += dt;
  const m = MISSIONS[i];
  if (!M.hint && m.hint && M.t > CFG.HINT_AFTER) M.hint = true;
  const pr = m.progress ? m.progress() : null;
  const hint = M.hint && m.hint ? m.hint() : '';
  const key = i + '|' + (pr ? pr.text : '') + '|' + hint;
  if (key !== M.key) {
    M.key = key;
    $('#mCount').textContent = (i + 1) + '/' + MISSIONS.length;
    $('#mTitle').textContent = m.title;
    $('#mDesc').textContent = pr ? m.desc + ' (' + pr.text + ')' : m.desc;
    $('#mBar').classList.toggle('hidden', !pr);
    $('#mHint').textContent = hint ? 'HINT: ' + hint : '';
  }
  if (pr) $('#mBar div').style.width = (pr.frac * 100).toFixed(0) + '%';
  if (!$('#journal').classList.contains('hidden')) renderJournal(i);
  updateWaypoint(m);
}

/* ---- Keypad UI ---- */
let kpOpen = false, kpInput = '', kpBusy = false;
const kpOverlay = $('#keypadOverlay'), kpScreen = $('#kpScreen');
function renderKp() {
  kpScreen.textContent = (kpInput + '----').slice(0, 4);
}
function openKeypad() {
  if (kpOpen || puzzle.vaultOpen) return;
  kpOpen = true; kpInput = ''; kpBusy = false;
  kpScreen.className = 'kp-screen'; renderKp();
  kpOverlay.classList.remove('hidden');
  Object.keys(input).forEach((k) => (input[k] = false));
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
function closeKeypad(relock = true) {
  if (!kpOpen) return;
  kpOpen = false; kpOverlay.classList.add('hidden');
  if (relock && state === 'playing' && !noLock) {
    // if the browser refuses to re-lock the mouse (no fresh user gesture), pause so RESUME can lock it
    const fail = () => { if (state === 'playing' && !kpOpen && document.pointerLockElement !== canvas) { state = 'paused'; showOverlay('paused'); } };
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(fail); } catch (e) { fail(); }
  }
}
function kpPress(k) {
  if (!kpOpen || kpBusy) return;
  if (k === 'C') { kpInput = ''; sfx.click(); renderKp(); return; }
  if (k === 'E') {
    if (kpInput.length < 4) return;
    if (kpInput === puzzle.code) {
      kpBusy = true; kpScreen.className = 'kp-screen ok'; sfx.unlock();
      puzzle.vaultOpen = true; finalKeyMesh.visible = true;
      setTimeout(() => { closeKeypad(true); say('The vault opens. Take the final key!', 4500); }, 550);
    } else {
      kpBusy = true; kpScreen.className = 'kp-screen err'; sfx.err();
      gogo.lastKnown.copy(VAULT_POS);
      if (gogo.state === 'patrol') setGogoState('investigate');
      setTimeout(() => { kpInput = ''; kpScreen.className = 'kp-screen'; renderKp(); kpBusy = false; }, 600);
    }
    return;
  }
  if (kpInput.length < 4 && /^[0-9]$/.test(k)) {
    kpInput += k; sfx.beep(); renderKp();
  }
}
document.querySelectorAll('.kp-grid button').forEach((btn) => btn.addEventListener('click', () => kpPress(btn.dataset.k)));
$('#kpClose').addEventListener('click', () => closeKeypad(true));

/* =====================================================================
   GAME STATE
   ===================================================================== */
let state = 'menu';                // menu | playing | paused | dead | won
const player = { hidden: null, hadLight: true, level: 0, pos: new V3(), yaw: 0, pitch: 0, vel: new V3(), stamina: 100, exhausted: false, keys: 0, bob: 0, lastStep: 0, crouch: false, noise: 0, eye: EYE };
const input = {};
let daysLeft = CFG.DAYS;
const dayNum = () => CFG.DAYS - daysLeft + 1;
function updateDaysHud() {
  let pips = '';
  for (let i = 1; i <= CFG.DAYS; i++) pips += `<span class="${i < dayNum() ? 'lost' : i === dayNum() ? 'cur' : ''}"></span>`;
  $('#days').innerHTML = `<b>DAY ${Math.min(dayNum(), CFG.DAYS)} / ${CFG.DAYS}</b><i>${pips}</i>`;
}
let deadT = 0, hbT = 0, eventT = 20, gogoStepT = 0, msgTimer = 0, danger = 0;

addEventListener('keydown', (e) => {
  if (kpOpen) {
    if (e.key >= '0' && e.key <= '9') kpPress(e.key);
    else if (e.code === 'Backspace') { kpInput = kpInput.slice(0, -1); sfx.click(); renderKp(); }
    else if (e.code === 'Enter') kpPress('E');
    else if (e.code === 'Escape') closeKeypad(true);
    e.preventDefault(); return;
  }
  input[e.code] = true;
  if (state === 'playing' && !e.repeat) {
    if (e.code === 'KeyJ') { M.jkey = ''; renderJournal(M.idx); $('#journal').classList.remove('hidden'); }
    else if (e.code === 'KeyH') showHint();
    else if (e.code === 'KeyG') { M.wp = !M.wp; say(M.wp ? 'Waypoint on.' : 'Waypoint off.', 1500); }
  }
  if (e.code === 'KeyE' && !e.repeat) { if (!tryInteract()) toggleHide(); }
  if (e.code === 'KeyF' && !player.hidden && state === 'playing' && !e.repeat) { if (player.battery <= 0) { say('The batteries are dead.', 2000); return; } flash.on = !flash.on; sfx.click(); $('#flashState').classList.toggle('off', !flash.on); }
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => { input[e.code] = false; if (e.code === 'KeyJ') $('#journal').classList.add('hidden'); });
addEventListener('blur', () => { Object.keys(input).forEach((k) => (input[k] = false)); $('#journal').classList.add('hidden'); });
document.addEventListener('mousemove', (e) => {
  if (noLock && dragging && state === 'playing') {   // fallback: hold mouse button and drag to look
    player.yaw -= e.movementX * 0.0035;
    if (!player.hidden) player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0035));
    return;
  }
  if (player.hidden && document.pointerLockElement === canvas) { player.yaw -= e.movementX * 0.0022; player.pitch -= e.movementY * 0.0022; return; }
  if (document.pointerLockElement !== canvas || state !== 'playing') return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});

function say(text, ms = 3500) {
  const m = $('#msg'); m.textContent = text; m.classList.add('show');
  clearTimeout(msgTimer); msgTimer = setTimeout(() => m.classList.remove('show'), ms);
}

// Put the player and Gogo back at their starting spots (shared by a full reset and by the next day)
function respawnActors() {
  closeKeypad(false);
  const s = cellCenter(...PLAYER_START, 0);
  player.level = 0; player.pos.copy(s); player.yaw = -Math.PI / 2; player.pitch = 0; player.vel.set(0, 0, 0);
  player.stamina = 100; player.exhausted = false; player.eye = EYE; player.hidden = null;
  const g = cellCenter(...GOGO_START, 0);
  gogo.level = 0; gogo.pos.copy(g); gogo.root.position.copy(g); gogo.state = 'patrol'; gogo.path = []; gogo.target = null; gogo.lose = 0; gogo.wait = 0;
  gogo.alert = 0; gogo.queue = []; gogo.knownHide = null; gogo.lungeCD = 6; gogo.lunge = 0; gogo.root.visible = true; flash.on = true; $('#flashState').classList.remove('off');
  GEN.p = 0; GEN.ring = 0;
  eventT = 20; danger = 0; deadT = 0; camera.fov = 72; camera.updateProjectionMatrix();
  $('#flashFx').style.opacity = 0; $('#vignette').style.setProperty('--danger', 0); $('#prompt').textContent = '';
}

function resetGame() {
  gogo.menu = false; scene.fog.density = 0.085;
  daysLeft = CFG.DAYS; updateDaysHud();
  respawnActors();
  player.keys = 0; gogo.hideCount = 0;
  $('#keyCount').textContent = '0';
  $('#keys').firstChild.textContent = 'FINAL KEY ';
  resetPuzzle(); resetMissions(); placeBatteries(); player.battery = 100; GEN.done = false; gen.userData.lamp.color.setHex(0xff2200);
  exitUnlocked = false; exitMat.emissive.setHex(0x330000); exitLight.color.setHex(0xff2200);
}

// Caught with days to spare: a new day begins. Puzzle progress, items and battery are kept.
function startNextDay() {
  respawnActors();
  updateDaysHud();
}

function showOverlay(kind) {
  if (kind === 'dead' || kind === 'won' || kind === 'menu') stopIntroVoice();
  ui.overlay.classList.remove('hidden');
  ui.overlay.classList.toggle('menu', kind === 'menu');
  if (kind === 'dead' || kind === 'won') { music.start(); ambience(false); }
  ui.title.className = '';
  ui.loadWrap.classList.add('hidden'); ui.text.classList.add('hidden');
  ui.details.classList.toggle('hidden', kind !== 'menu');
  if (kind === 'menu') { ui.title.innerHTML = 'GOGO DIDN’T GO TO <span class="blood">CHINA<i style="left:6%;animation-delay:0s"></i><i style="left:27%;animation-delay:1.3s"></i><i style="left:50%;animation-delay:.6s"></i><i style="left:72%;animation-delay:2.1s"></i><i style="left:92%;animation-delay:.2s"></i></span>'; ui.sub.textContent = 'He wanted to go to China. You didn’t help him.'; ui.btn.textContent = 'ENTER THE HOUSE'; ui.loadWrap.classList.remove('hidden'); ui.text.classList.remove('hidden'); }
  if (kind === 'paused') { ui.title.textContent = 'PAUSED'; ui.sub.textContent = 'He is still out there.'; ui.btn.textContent = 'RESUME'; }
  if (kind === 'dead') {
    ui.title.className = 'dead';
    if (daysLeft > 0) {
      ui.title.textContent = 'CAUGHT';
      ui.sub.textContent = `“Where is my money?”  Day ${dayNum()} begins — ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left. Your progress is kept.`;
      ui.btn.textContent = 'BEGIN DAY ' + dayNum();
    } else {
      ui.title.textContent = 'YOU DIED';
      ui.sub.textContent = `Your ${CFG.DAYS} days are over. The house starts again from the beginning.`;
      ui.btn.textContent = 'RESTART THE GAME';
    }
  }
  if (kind === 'won') { ui.title.textContent = 'ESCAPED'; ui.sub.textContent = 'You made it out… but he is still waiting for his money.'; ui.btn.textContent = 'PLAY AGAIN'; }
  $('#hud').classList.add('hidden');
}

ui.btn.addEventListener('click', () => {
  initAudio(); music.stop(); ambience(true);
  const nextDay = state === 'dead' && daysLeft > 0;
  const freshStart = state === 'menu' || state === 'won' || (state === 'dead' && !nextDay);
  if (freshStart) resetGame(); else if (nextDay) startNextDay();
  state = 'playing';
  if (freshStart) playIntroVoice();
  ui.overlay.classList.add('hidden'); $('#hud').classList.remove('hidden');
  noLock = phone;   // phones have no mouse to lock
  if (!phone) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => (noLock = true)); } catch (e) { noLock = true; } }
  if (nextDay) { toast('DAY ' + dayNum() + ' OF ' + CFG.DAYS, daysLeft === 1 ? 'Last day. Escape or start over.' : 'He is waiting.'); say(daysLeft === 1 ? 'This is your last day.' : daysLeft + ' days left.', 4000); }
  else if (player.keys === 0 && !puzzle.hasCrowbar) say('You have ' + CFG.DAYS + ' days. Every time he catches you costs one. Find the crowbar, then take the kitchen stairs down.', 6500);
});
document.addEventListener('pointerlockerror', () => { noLock = true; });
let noLock = false, dragging = false;
canvas.addEventListener('mousedown', () => (dragging = true));
addEventListener('mouseup', () => (dragging = false));
addEventListener('keydown', (e) => { if (e.code === 'Escape' && noLock && state === 'playing') { state = 'paused'; showOverlay('paused'); } });
document.addEventListener('pointerlockchange', () => {
  if (!noLock && !kpOpen && document.pointerLockElement !== canvas && state === 'playing') { state = 'paused'; showOverlay('paused'); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') document.exitPointerLock(); });

/* =====================================================================
   UPDATE
   ===================================================================== */
const fwd = new V3(), rgt = new V3(), mv = new V3();
function nearestHide() {
  let best = null, bd = 3;
  for (const h of hides) {
    if (h.level !== player.level) continue;
    const d = Math.hypot(h.front.x - player.pos.x, h.front.z - player.pos.z);
    const tx = h.c.x - player.pos.x, tz = h.c.z - player.pos.z, l = Math.hypot(tx, tz) || 1;
    if (d < bd && (tx * -Math.sin(player.yaw) + tz * -Math.cos(player.yaw)) / l > 0.4) { bd = d; best = h; }
  }
  return best;
}
function toggleHide() {
  if (state !== 'playing') return;
  if (player.hidden) { const h = player.hidden; player.hidden = null; player.level = h.level; player.pos.copy(h.front); resolve(player.pos, 0.32, player.level); flash.on = player.hadLight; sfx.creak(); return; }
  const h = nearestHide(); if (!h) return;
  player.hidden = h; player.hadLight = flash.on; flash.on = false; player.vel.set(0, 0, 0);
  player.yaw = Math.atan2(-h.f.x, -h.f.z); player.pitch = 0;
  player.pos.set(h.c.x + h.f.x * 0.9, h.c.y, h.c.z + h.f.z * 0.9);
  if (gogo.level === h.level && gogo.state === 'chase' && gogo.lose < 1.5 && Math.hypot(gogo.pos.x - h.c.x, gogo.pos.z - h.c.z) < 6) gogo.knownHide = h; else { gogo.knownHide = null; gogo.hideCount = Math.min(gogo.hideCount + 1, 4); }
  sfx.creak(); say('Stay still. Don’t breathe. [E] to leave.', 3500);
}

/* ---- Interactive puzzle prompt & action ---- */
function getInteract() {
  if (player.hidden || kpOpen) return null;
  const px = player.pos.x, pz = player.pos.z;
  if (!puzzle.hasCrowbar && player.level === 0 && Math.hypot(crowbarMesh.position.x - px, crowbarMesh.position.z - pz) < 2.1)
    return { id: 'crowbar', prompt: '[E] TAKE CROWBAR' };
  if (player.level === 1) {
    if (!puzzle.cabinetOpen && Math.hypot(CAB_POS.x - px, CAB_POS.z + 0.5 - pz) < 2.4)
      return { id: 'cabinet', prompt: puzzle.hasCrowbar ? '[E] PRY OPEN CABINET' : '[E] LOCKED CABINET (NEED CROWBAR)' };
    if (puzzle.cabinetOpen && !puzzle.fuseTaken && Math.hypot(fuseMesh.position.x - px, fuseMesh.position.z - pz) < 2.2)
      return { id: 'fuse', prompt: '[E] TAKE FUSE' };
    if (!puzzle.fusePlaced && Math.hypot(FUSEBOX_POS.x + 0.5 - px, FUSEBOX_POS.z - pz) < 2.3)
      return { id: 'fusebox', prompt: puzzle.hasFuse ? '[E] INSERT FUSE' : '[E] EMPTY FUSE BOX (NO POWER)' };
    if (!puzzle.vaultOpen && Math.hypot(VAULT_POS.x + 0.8 - px, VAULT_POS.z + 0.8 - pz) < 2.5)
      return { id: 'keypad', prompt: puzzle.fusePlaced ? '[E] ENTER VAULT CODE' : '[E] KEYPAD (NO POWER)' };
    if (puzzle.vaultOpen && player.keys === 0 && Math.hypot(finalKeyMesh.position.x - px, finalKeyMesh.position.z - pz) < 2.2)
      return { id: 'finalkey', prompt: '[E] TAKE FINAL KEY' };
  }
  if (player.level === 0 && !GEN.done && Math.hypot(genPos.x - px, genPos.z - pz) < 2.6) {
    if (player.keys < CFG.KEYS_TOTAL) return { id: 'gen', prompt: 'GENERATOR — NEEDS THE FINAL KEY' };
    return { id: 'gen', prompt: GEN.p > 0 ? `HOLDING… ${GEN.p * 100 | 0}%  (KEEP HOLDING E)` : '[HOLD E] START GENERATOR (LOUD)' };
  }
  return null;
}
function tryInteract() {
  if (state !== 'playing' || player.hidden || kpOpen) return false;
  const it = getInteract(); if (!it) return false;
  if (it.id === 'crowbar') {
    puzzle.hasCrowbar = true; crowbarMesh.visible = false; sfx.pickup(); updatePuzzleHud();
    say('Crowbar — now go down the kitchen stairs into the basement.', 4500);
  } else if (it.id === 'cabinet') {
    if (!puzzle.hasCrowbar) { sfx.bang(); say('The cabinet is nailed shut. Find a crowbar upstairs.', 3500); return true; }
    puzzle.cabinetOpen = true; fuseMesh.visible = true;
    cabinet.userData.boards.forEach((b) => (b.visible = false));
    sfx.pry(); updatePuzzleHud();
    say('You pry the boards off! There is a fuse inside. (That was loud.)', 4500);
    gogo.lastKnown.copy(CAB_POS); if (gogo.state === 'patrol') setGogoState('investigate');
  } else if (it.id === 'fuse') {
    puzzle.fuseTaken = true; puzzle.hasFuse = true; fuseMesh.visible = false; sfx.pickup(); updatePuzzleHud();
    say('Fuse — bring it to the fuse box beside the cellar vault.', 4500);
  } else if (it.id === 'fusebox') {
    if (!puzzle.hasFuse) { sfx.click(); say('The fuse box is empty. Pry open the basement cabinet for a fuse.', 4000); return true; }
    puzzle.fusePlaced = true;
    fuseBox.userData.led.color.setHex(0x22ff66); fuseBox.userData.light.color.setHex(0x22ff66);
    vault.userData.kpMat.emissive.setHex(0x0b4422); vault.userData.kpLight.color.setHex(0x22ff66);
    sfx.zap(); updatePuzzleHud();
    say('Power restored to the vault lock! Find the 4-digit code painted on the walls.', 5500);
  } else if (it.id === 'keypad') {
    if (!puzzle.fusePlaced) { sfx.click(); say('The keypad is dead. Insert a fuse in the box beside it.', 3500); return true; }
    openKeypad();
  } else if (it.id === 'gen') {
    if (player.keys < CFG.KEYS_TOTAL) { sfx.click(); say('The generator is dead. Find the final key in the basement first.', 3500); }
  } else if (it.id === 'finalkey') {
    player.keys = 1; finalKeyMesh.visible = false; sfx.unlock(); sfx.bang();
    $('#keyCount').textContent = '1'; updatePuzzleHud();
    say('Final key — “You finally came back for me.” Start the generator upstairs (NE room)!', 6000);
    gogo.lastKnown.copy(VAULT_POS); if (gogo.state === 'patrol') setGogoState('investigate');
  }
  return true;
}

function updatePlayer(dt) {
  const fx = (input.KeyW || input.ArrowUp ? 1 : 0) - (input.KeyS || input.ArrowDown ? 1 : 0);
  const sx = (input.KeyD || input.ArrowRight ? 1 : 0) - (input.KeyA || input.ArrowLeft ? 1 : 0);
  const moving = fx !== 0 || sx !== 0;
  if (player.hidden) {
    const h = player.hidden, base = Math.atan2(-h.f.x, -h.f.z);
    let d = Math.atan2(Math.sin(player.yaw - base), Math.cos(player.yaw - base)); d = Math.max(-0.7, Math.min(0.7, d));
    player.yaw = base + d; player.pitch = Math.max(-0.35, Math.min(0.35, player.pitch)); player.noise = 0;
    camera.position.set(player.pos.x, (h.level === 1 ? BASE_Y : 0) + 1.5, player.pos.z); camera.rotation.set(player.pitch, player.yaw, 0);
    $('#slits').classList.remove('hidden'); $('#prompt').textContent = '[E] LEAVE'; return;
  }
  $('#slits').classList.add('hidden');
  const ia = getInteract(), nh = ia ? null : nearestHide();
  $('#prompt').textContent = ia ? ia.prompt : nh ? '[E] HIDE' : '';
  player.crouch = !!input.KeyC;
  const wantSprint = (input.ShiftLeft || input.ShiftRight) && moving && !player.crouch && !player.exhausted;
  if (wantSprint) player.stamina -= 30 * dt; else player.stamina += (moving ? 7 : 14) * dt;
  player.stamina = Math.max(0, Math.min(100, player.stamina));
  if (player.stamina <= 0) player.exhausted = true;
  if (player.exhausted && player.stamina > 28) player.exhausted = false;
  const sprinting = wantSprint && player.stamina > 0;
  const speed = player.crouch ? CFG.CROUCH : sprinting ? CFG.SPRINT : CFG.WALK;

  if (!kpOpen) {
    fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    rgt.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    mv.set(0, 0, 0).addScaledVector(fwd, fx).addScaledVector(rgt, sx);
    if (mv.lengthSq() > 0) mv.normalize().multiplyScalar(speed);
    player.vel.lerp(mv, 1 - Math.exp(-12 * dt));
    player.pos.addScaledVector(player.vel, dt);
  } else {
    player.vel.set(0, 0, 0);
  }
  resolve(player.pos, 0.32, player.level);

  // Smooth stairs slope & level transition between Ground Floor (0) and Basement (1)
  if (inStairXZ(player.pos.x, player.pos.z)) {
    player.pos.y = stairYAt(player.pos.x);
    if (player.level === 0 && player.pos.x > STAIR_X1 - 0.35) { player.level = 1; player.pos.y = BASE_Y; puzzle.seenBasement = true; say('The basement…', 2500); }
    else if (player.level === 1 && player.pos.x < STAIR_X0 + 0.35) { player.level = 0; player.pos.y = 0; }
  } else {
    player.pos.y = player.level === 1 ? BASE_Y : 0;
  }

  const spd = player.vel.length();
  player.noise = spd < 0.3 ? 0 : sprinting ? 1 : player.crouch ? 0.1 : 0.38;

  // eye height + head bob + footsteps
  const eyeT = player.crouch ? 1.0 : EYE;
  player.eye += (eyeT - player.eye) * (1 - Math.exp(-10 * dt));
  if (spd > 0.3) player.bob += dt * spd * 2.3;
  const bobY = Math.sin(player.bob) * 0.035 * Math.min(1, spd / CFG.WALK);
  const stepIdx = Math.floor(player.bob / Math.PI);
  if (spd > 0.3 && stepIdx !== player.lastStep) { player.lastStep = stepIdx; sfx.step(sprinting ? 0.55 : player.crouch ? 0.1 : 0.3); }

  camera.position.set(player.pos.x, player.pos.y + player.eye + bobY, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0);

  const st = $('#stamina'); st.style.width = player.stamina + '%'; st.classList.toggle('low', player.exhausted);
}

function updateKeys(dt, t) {
  if (crowbarMesh.visible) { crowbarMesh.rotation.y = t * 1.1; crowbarMesh.position.y = 0.72 + Math.sin(t * 2.2) * 0.05; }
  if (fuseMesh.visible) { fuseMesh.rotation.y = t * 1.8; fuseMesh.position.y = BASE_Y + 1.05 + Math.sin(t * 2.5) * 0.04; }
  if (finalKeyMesh.visible) { finalKeyMesh.rotation.y = t * 1.9; finalKeyMesh.position.y = BASE_Y + 0.85 + Math.sin(t * 2.4) * 0.05; }
  if (puzzle.cabinetOpen && cabinet.userData.door.rotation.y > -2.0) cabinet.userData.door.rotation.y = Math.max(-2.0, cabinet.userData.door.rotation.y - dt * 3.8);
  if (puzzle.vaultOpen && vault.userData.door.rotation.y < 1.9) vault.userData.door.rotation.y = Math.min(1.9, vault.userData.door.rotation.y + dt * 2.4);
  bLights.forEach((b) => { b.light.intensity = b.base * (0.92 + Math.sin(t * 7 + b.seed) * 0.08) * (Math.random() < 0.01 ? 0.35 : 1); });

  // Discover wall code digits when close and looking toward them with flashlight on
  CLUE_DEFS.forEach((d, i) => {
    if (puzzle.foundDigits[i] || player.hidden || player.level !== d.level || !flash.on) return;
    const dist = Math.hypot(d.x - player.pos.x, d.z - player.pos.z);
    if (dist < 4.5) {
      const tx = d.x - player.pos.x, tz = d.z - player.pos.z, l = Math.hypot(tx, tz) || 1;
      const dot = (tx * -Math.sin(player.yaw) + tz * -Math.cos(player.yaw)) / l;
      if (dot > 0.65 && hasLOS(player.pos, { x: d.x, z: d.z }, player.level, d.level)) {
        puzzle.foundDigits[i] = true; updatePuzzleHud(); sfx.click();
        say(`Wall mark ${d.label} — digit ${puzzle.code[i]}  (${marksFound()}/4)`, 3500);
      }
    }
  });

  batObjs.forEach((b) => {
    if (b.taken || b.level !== player.level || Math.hypot(b.mesh.position.x - player.pos.x, b.mesh.position.z - player.pos.z) > 1.2) return;
    b.taken = true; scene.remove(b.mesh); player.battery = Math.min(100, player.battery + CFG.BATTERY_GAIN); sfx.pickup(); say('Batteries.', 1500);
  });

  if (player.keys >= CFG.KEYS_TOTAL && !GEN.done) {
    const near = !player.hidden && player.level === 0 && Math.hypot(genPos.x - player.pos.x, genPos.z - player.pos.z) < 2.6;
    if (near && input.KeyE) {
      GEN.p += dt / CFG.GEN_TIME; GEN.ring -= dt;
      if (GEN.ring <= 0) { GEN.ring = 2.2; sfx.bang(); gogo.lastKnown.copy(genPos); if (gogo.state === 'patrol' || gogo.state === 'investigate') { gogo.state = 'patrol'; setGogoState('investigate'); } }
      if (GEN.p >= 1) { GEN.done = true; exitUnlocked = true; gen.userData.lamp.color.setHex(0x22ff66); exitMat.emissive.setHex(0x0a5a1c); exitLight.color.setHex(0x22ff66); sfx.unlock(); say('Power is on. The front door is open. RUN.', 5000); }
    } else GEN.p = Math.max(0, GEN.p - dt * 0.25);
  }

  updateMissions(dt);
  $('#bat').style.width = player.battery + '%'; $('#bat').classList.toggle('low', player.battery < 25);

  if (player.level === 0) {
    const dEx = Math.hypot(exitPos.x - player.pos.x, exitPos.z - player.pos.z);
    if (dEx < 2.3) {
      if (exitUnlocked) { state = 'won'; document.exitPointerLock(); sfx.win(); showOverlay('won'); ui.sub.textContent = 'You escaped in ' + fmtTime(M.run) + '… but he is still waiting for his money.'; }
      else if (!updateKeys.warned || performance.now() - updateKeys.warned > 4000) { updateKeys.warned = performance.now(); say(player.keys < CFG.KEYS_TOTAL ? 'The front door is locked. Find the final key in the basement.' : 'No power. Start the generator first.'); }
    }
  }
}

function setGogoState(s) {
  if (gogo.state === s) return;
  gogo.state = s; gogo.stateT = 0; gogo.path = []; gogo.repath = 0; gogo.wait = 0;
  if (s === 'chase') { sfx.stinger(); say('He noticed you. RUN.', 2500); }
  if (s === 'patrol') gogo.target = null;
}
function startSearch(short) {
  const g = gogo, lk = g.lastKnown, lc = cellOf(lk), q = [];
  if (!short) { const pr = lk.clone().addScaledVector(g.lastVel, 1.5), c = cellOf(pr); if (!isSolid(c.cx, c.cy)) q.push({ pos: pr, hide: null }); }
  const pHide = Math.min(0.4, 0.1 + 0.07 * g.hideCount);   // FIX: he checks far fewer wardrobes   // he learns: the more you hide, the more he checks wardrobes
  hides.filter((h) => h.level === g.level && Math.hypot(h.cx - lc.cx, h.cy - lc.cy) < 9 && Math.random() < pHide)
    .sort((a, b) => Math.hypot(a.cx - lc.cx, a.cy - lc.cy) - Math.hypot(b.cx - lc.cx, b.cy - lc.cy))
    .forEach((h) => q.push({ pos: h.front, hide: h }));
  for (let i = 0; i < 2; i++) { const c = randomFloorCell(lc, 0, g.level); if (Math.hypot(c.cx - lc.cx, c.cy - lc.cy) < 9) q.push({ pos: cellCenter(c.cx, c.cy, g.level), hide: null }); }
  g.queue = q; setGogoState('search');
}

function steer(target, speed, dt, targetLvl = gogo.level) {
  let goal = target, lvl = gogo.level;
  if (targetLvl !== gogo.level) {
    if (gogo.level === 0) {
      goal = !inStairXZ(gogo.pos.x, gogo.pos.z) ? cellCenter(12, 2, 0) : cellCenter(14, 2, 1);
    } else {
      goal = !inStairXZ(gogo.pos.x, gogo.pos.z) ? cellCenter(13, 2, 1) : cellCenter(11, 2, 0);
    }
  }
  gogo.repath -= dt;
  const gc = cellOf(gogo.pos), tc = cellOf(goal);
  if (gogo.repath <= 0) { gogo.path = bfs(gc, tc, lvl) || []; gogo.repath = 0.3; gogo.pi = 1; }
  let wp = goal;
  if (gogo.path.length > 1 && gogo.pi < gogo.path.length) {
    const c = gogo.path[gogo.pi]; wp = cellCenter(c.cx, c.cy, lvl);
    if (Math.hypot(wp.x - gogo.pos.x, wp.z - gogo.pos.z) < 0.35) { gogo.pi++; wp = gogo.pi < gogo.path.length ? cellCenter(gogo.path[gogo.pi].cx, gogo.path[gogo.pi].cy, lvl) : goal; }
  }
  const dx = wp.x - gogo.pos.x, dz = wp.z - gogo.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return false;
  const step = Math.min(d, speed * dt);
  gogo.pos.x += (dx / d) * step; gogo.pos.z += (dz / d) * step;
  resolve(gogo.pos, 0.45, gogo.level);
  if (inStairXZ(gogo.pos.x, gogo.pos.z)) {
    gogo.pos.y = stairYAt(gogo.pos.x);
    if (gogo.level === 0 && gogo.pos.x > STAIR_X1 - 0.3) { gogo.level = 1; gogo.pos.y = BASE_Y; gogo.repath = 0; }
    else if (gogo.level === 1 && gogo.pos.x < STAIR_X0 + 0.3) { gogo.level = 0; gogo.pos.y = 0; gogo.repath = 0; }
  } else {
    gogo.pos.y = gogo.level === 1 ? BASE_Y : 0;
  }
  let diff = Math.atan2(dx, dz) + CFG.GOGO_YAW_OFFSET - gogo.yaw;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  gogo.yaw += diff * Math.min(1, dt * 8);
  return true;
}

function updateGogo(dt) {
  const g = gogo, p = player.pos, hid = player.hidden;
  g.stateT += dt; g.lungeCD -= dt; g.lunge -= dt;
  const dx = p.x - g.pos.x, dz = p.z - g.pos.z, dist = Math.hypot(dx, dz);
  const sameLvl = g.level === player.level;
  const los = !hid && hasLOS(g.pos, p, g.level, player.level);
  // vision cone: he only sees what is in front of him
  const hx = Math.sin(g.yaw - CFG.GOGO_YAW_OFFSET), hz = Math.cos(g.yaw - CFG.GOGO_YAW_OFFSET);
  const ang = Math.acos(Math.max(-1, Math.min(1, (hx * dx + hz * dz) / (dist || 1))));
  const half = { patrol: 1.0, investigate: 1.3, search: 1.3, chase: 1.8 }[g.state] || 1;
  const range = (flash.on ? CFG.SIGHT * 1.5 : CFG.SIGHT * 0.5) * (player.crouch ? 0.7 : 1);
  const sees = los && dist < range && (ang < half || dist < 2.5);
  let gain = 0;
  if (sees) gain += (1 - dist / range) * 2.4 * (flash.on ? 1.5 : 1) * (player.noise > 0 ? 1.2 : 0.7);
  else if (los && flash.on && dist < 30 && ang < half + 0.6) gain += 0.35;       // he spots your light
  const hr = player.noise * (sameLvl ? 16 : 9) * (los ? 1 : 0.55), heard = !hid && dist < hr;
  if (heard) gain += (1 - dist / hr) * 1.2;
  if (gain > 0) { g.alert = Math.min(1, g.alert + gain * dt); g.stim.set(p.x + (Math.random() - 0.5) * (sees ? 0 : 3), p.y, p.z + (Math.random() - 0.5) * (sees ? 0 : 3)); }
  else g.alert = Math.max(0, g.alert - (g.state === 'chase' ? 0.08 : 0.25) * dt);

  if (g.alert >= 1 && g.state !== 'chase') { g.lastKnown.copy(g.stim); g.lose = 0; setGogoState('chase'); }
  else if (g.alert > 0.35 && g.state === 'patrol') { g.lastKnown.copy(g.stim); setGogoState('investigate'); }
  else if (g.alert > 0.35 && g.state !== 'chase' && gain > 0) g.lastKnown.copy(g.stim);

  let moving = false, speed = 0;
  if (g.state === 'chase') {
    if (sees || dist < 2.2) { g.lastKnown.copy(p); g.lose = 0; g.alert = 1; g.lastVel.copy(player.vel); } else g.lose += dt;
    speed = CFG.GOGO_CHASE_BASE + CFG.GOGO_CHASE_PER_KEY * player.keys;
    if (sees && dist < 9 && g.lungeCD <= 0) { g.lunge = 1.2; g.lungeCD = 9; sfx.stinger(); }
    if (g.lunge > 0) speed *= 1.45;
    if (hid && g.knownHide) {
      const f = g.knownHide.front;
      if (g.level === g.knownHide.level && Math.hypot(f.x - g.pos.x, f.z - g.pos.z) < 1.4) { g.wait += dt; if (g.wait > 2.5) { pullOut(g.knownHide); return; } }
      else moving = steer(f, speed, dt, g.knownHide.level);
    } else {
      const tgt = sees || (sameLvl && dist < 2.2) ? p : g.lastKnown;
      const tLvl = tgt.y < BASE_Y + 1.5 ? 1 : 0;
      moving = steer(tgt, speed, dt, tLvl);
      if (g.lose > (hid ? 2 : 3.5)) { startSearch(false); say('You lost him… but he is searching.', 3000); }
    }
  } else if (g.state === 'investigate') {
    speed = CFG.GOGO_INVESTIGATE;
    const tLvl = g.lastKnown.y < BASE_Y + 1.5 ? 1 : 0;
    if ((g.level === tLvl && Math.hypot(g.lastKnown.x - g.pos.x, g.lastKnown.z - g.pos.z) < 1.2) || g.stateT > 12) startSearch(true);
    else moving = steer(g.lastKnown, speed, dt, tLvl);
  } else if (g.state === 'search') {
    speed = CFG.GOGO_INVESTIGATE;
    const cur = g.queue[0];
    if (!cur) setGogoState('patrol');
    else if (Math.hypot(cur.pos.x - g.pos.x, cur.pos.z - g.pos.z) < 1.2 || g.stateT > 40) {
      g.wait += dt; g.yaw += Math.sin(g.wait * 3) * dt * 1.5;
      if (g.wait > 1.8) { if (cur.hide && player.hidden === cur.hide && Math.random() < 0.2) { pullOut(cur.hide); return; } g.queue.shift(); g.wait = 0; g.stateT = 0; }
    } else moving = steer(cur.pos, speed, dt, g.level);
  } else {
    speed = CFG.GOGO_PATROL;
    if (g.wait > 0) { g.wait -= dt; g.yaw += Math.sin(g.wait * 2.5) * dt; }
    else {
      if (!g.target || (g.level === (g.targetLvl || 0) && Math.hypot(g.target.x - g.pos.x, g.target.z - g.pos.z) < 1.0) || g.stateT > 25) {
        const pLvl = Math.random() < 0.18 ? player.level : 0;
        let c = randomFloorCell(cellOf(g.pos), pLvl === 1 ? 0 : 6, pLvl);
        if (pLvl === player.level && Math.random() < 0.45) { const pc = cellOf(p); for (let i = 0; i < 30; i++) { const n = randomFloorCell(null, 0, pLvl); if (Math.hypot(n.cx - pc.cx, n.cy - pc.cy) < 9) { c = n; break; } } }
        g.targetLvl = pLvl;
        g.target = cellCenter(c.cx, c.cy, pLvl); g.wait = Math.random() < 0.5 ? 1.5 : 0; g.stateT = 0;
      }
      moving = steer(g.target, speed, dt, g.targetLvl || 0);
    }
  }

  g.root.position.copy(g.pos); g.root.rotation.y = g.yaw;
  animateGogo(dt, moving, speed || 1);
  g.eyeLight.intensity = (g.state === 'chase' ? 4 : 2) + Math.random() * 0.8;
  $('#alertBar').style.width = (g.alert * 100).toFixed(0) + '%';

  if (moving) {
    gogoStepT -= dt * speed;
    if (gogoStepT <= 0) { gogoStepT = 1.6; const toG = new V3(g.pos.x - p.x, 0, g.pos.z - p.z); sfx.gogoStep(dist, toG.normalize().dot(rgt)); }
  }
  const prox = Math.max(0, 1 - dist / 24);
  const target = g.state === 'chase' ? 0.45 + prox * 0.55 : prox * (los ? 0.7 : 0.35) + g.alert * 0.3;
  danger += (target - danger) * (1 - Math.exp(-3 * dt));
  if (!hid && sameLvl && dist < CFG.CATCH && (los || dist < 0.8)) jumpscare();
}
function pullOut(h) {
  player.hidden = null; player.level = h.level; player.pos.copy(h.front); gogo.level = h.level; gogo.pos.copy(h.front).addScaledVector(h.f, 1.3); gogo.pos.y = h.front.y; jumpscare();
}

function jumpscare() {
  closeKeypad(false);
  daysLeft = Math.max(0, daysLeft - 1);
  state = 'dead'; deadT = 0; gogo.state = 'dead'; $('#slits').classList.add('hidden'); $('#prompt').textContent = '';
  const dir = new V3(player.pos.x - gogo.pos.x, 0, player.pos.z - gogo.pos.z).normalize();
  gogo.pos.set(player.pos.x - dir.x * 1.1, player.pos.y, player.pos.z - dir.z * 1.1);
  gogo.root.position.copy(gogo.pos);
  gogo.yaw = Math.atan2(dir.x, dir.z) + CFG.GOGO_YAW_OFFSET; gogo.root.rotation.y = gogo.yaw;
  flash.on = true; flash.light.intensity = 200;
  A.tension && (A.tension.gain.value = 0);
  sfx.scream();
  const fx = $('#flashFx'); fx.style.transition = 'none'; fx.style.opacity = 1;
  requestAnimationFrame(() => { fx.style.transition = 'opacity .9s'; fx.style.opacity = 0; });
  $('#vignette').style.setProperty('--danger', 1);
}

function updateDead(dt) {
  deadT += dt;
  const py = player.pos.y;
  const head = new V3(gogo.pos.x, py + 1.7, gogo.pos.z);
  const d = Math.hypot(head.x - player.pos.x, head.z - player.pos.z);
  const nd = Math.max(0.5, d - dt * 0.7);
  const dir = new V3(gogo.pos.x - player.pos.x, 0, gogo.pos.z - player.pos.z).normalize();
  gogo.pos.set(player.pos.x + dir.x * nd, py, player.pos.z + dir.z * nd); gogo.root.position.copy(gogo.pos);
  head.set(gogo.pos.x, py + 1.7, gogo.pos.z);
  const sh = Math.max(0, 0.05 - deadT * 0.02);
  camera.position.set(player.pos.x + (Math.random() - .5) * sh, py + player.eye + (Math.random() - .5) * sh, player.pos.z + (Math.random() - .5) * sh);
  camera.lookAt(head);
  camera.fov = 72 + Math.min(deadT, 1) * 18; camera.updateProjectionMatrix();
  flash.light.intensity = 100 + Math.random() * 120;
  if (deadT > 2.0 && state === 'dead' && ui.overlay.classList.contains('hidden')) { document.exitPointerLock(); showOverlay('dead'); }
}

function updateAtmosphere(dt, t) {
  // flashlight flicker grows with danger
  if (flash.on) { player.battery = Math.max(0, player.battery - dt * CFG.FLASH_DRAIN); if (player.battery <= 0) { flash.on = false; sfx.click(); $('#flashState').classList.add('off'); say('The flashlight dies…', 3000); } }
  else player.battery = Math.min(100, player.battery + dt * CFG.FLASH_RECHARGE);   // recharges while off
  let k = 1;
  if (!flash.on) k = 0;
  else {
    if (player.battery < 25) k *= (0.35 + player.battery / 40) * (Math.random() < 0.08 ? 0.2 : 1);
    if (flash.flick > 0) { flash.flick -= dt; k = Math.random() < 0.5 ? 0.05 : 0.7; }
    else if (Math.random() < danger * 0.02) flash.flick = 0.08 + Math.random() * 0.25;
    k *= 1 - Math.random() * danger * 0.18;
  }
  flash.light.intensity = flash.base * k;
  glow.intensity = flash.on ? 0.5 * k : 0.12;

  // heartbeat
  if (danger > 0.12) {
    hbT -= dt;
    if (hbT <= 0) { sfx.heart(0.25 + danger * 0.6); hbT = 1.15 - danger * 0.7; }
  }
  if (A.tension) A.tension.gain.value += ((gogo.state === 'chase' ? 0.11 : 0) - A.tension.gain.value) * (1 - Math.exp(-2 * dt));
  $('#vignette').style.setProperty('--danger', Math.min(1, danger * 1.1).toFixed(3));

  // random house noises
  eventT -= dt;
  if (eventT <= 0) {
    eventT = 18 + Math.random() * 30;
    Math.random() < 0.5 ? sfx.bang() : sfx.creak();
  }
  // slow fog breathing
  scene.fog.density = 0.085 + Math.sin(t * 0.4) * 0.006 + danger * 0.02;
}

/* Intro voice: assets/intro.wav — "Gogo wanted to go to China, you didn't help him, and now he's chasing you!"
   Plays once at the start of every new run (not when resuming from pause). */
const introVoice = { buf: null, src: null, loading: null, want: false };
function playIntroVoice() {
  const ctx = A.ctx; if (!ctx) return;
  stopIntroVoice();
  introVoice.want = true;
  if (!introVoice.loading) {
    const inline = document.getElementById('introdata');   // used by the single-file preview
    introVoice.loading = (inline ? Promise.resolve(Uint8Array.from(atob(inline.textContent.trim()), (c) => c.charCodeAt(0)).buffer)
      : fetch('assets/intro.wav').then((r) => r.arrayBuffer()))
      .then((a) => ctx.decodeAudioData(a)).then((b) => (introVoice.buf = b)).catch((e) => console.error('intro voice:', e));
  }
  introVoice.loading.then(() => {
    if (!introVoice.want || !introVoice.buf || state !== 'playing' && state !== 'paused') return;
    introVoice.want = false;
    const src = ctx.createBufferSource(); src.buffer = introVoice.buf;
    src.connect(ctx.destination); src.start(ctx.currentTime + 0.5);
    introVoice.src = src;
    src.onended = () => { if (introVoice.src === src) introVoice.src = null; };
  });
}
function stopIntroVoice() {
  introVoice.want = false;
  if (introVoice.src) { try { introVoice.src.stop(); } catch (e) {} introVoice.src = null; }
}

/* Hiding voice: assets/hide.wav, played once, unedited, each time the player gets into a hiding spot */
const hideVoice = { buf: null, src: null, was: false };
function updateHideVoice() {
  const ctx = A.ctx; if (!ctx) return;
  if (!hideVoice.loading) {
    const inline = document.getElementById('hidedata');   // used by the single-file preview
    hideVoice.loading = (inline ? Promise.resolve(Uint8Array.from(atob(inline.textContent.trim()), (c) => c.charCodeAt(0)).buffer)
      : fetch('assets/hide.wav').then((r) => r.arrayBuffer()))
      .then((a) => ctx.decodeAudioData(a)).then((b) => (hideVoice.buf = b)).catch((e) => console.error('hide voice:', e));
  }
  const hiding = !!player.hidden && (state === 'playing' || state === 'paused');
  if (hiding && !hideVoice.was && hideVoice.buf) {
    hideVoice.src = ctx.createBufferSource(); hideVoice.src.buffer = hideVoice.buf;
    hideVoice.src.connect(ctx.destination); hideVoice.src.start();
  } else if (!hiding && hideVoice.was && hideVoice.src) { hideVoice.src.stop(); hideVoice.src = null; }
  hideVoice.was = hiding;
}

/* Gogo's crying: close on the menu, comes from wherever he is in the house */
function updateGogoCry() {
  let vol = 0, pan = 0, muffle = false;
  if (state === 'menu') vol = 0.4;
  else if (state === 'won' || (state === 'dead' && !ui.overlay.classList.contains('hidden'))) vol = 0.3;
  else if (state === 'playing') {
    const to = new V3(gogo.pos.x - player.pos.x, 0, gogo.pos.z - player.pos.z), dist = to.length();
    const near = Math.max(0, 1 - dist / 32), other = gogo.level !== player.level;
    muffle = other || !hasLOS(gogo.pos, player.pos, gogo.level, player.level);
    vol = (0.04 + 0.6 * near * near) * (other ? 0.5 : 1) * (gogo.state === 'chase' ? 0.6 : 1);
    pan = to.normalize().dot(new V3(1, 0, 0).applyQuaternion(camera.quaternion)) * 0.8;
  }
  updateCry(A.ctx, A.master, vol, pan, muffle);
}

/* =====================================================================
   MAIN LOOP
   ===================================================================== */
const clock = new THREE.Clock();
let time = 0;
function frame() {
  requestAnimationFrame(frame);
  const inMenu = state === 'menu';
  menuKey.visible = menuRim.visible = inMenu;
  hemi.intensity = inMenu ? 0.015 : 0.45; ambL.intensity = inMenu ? 0.01 : 0.5;
  const dt = Math.min(clock.getDelta(), 0.05);
  time += dt;
  if (state === 'playing') {
    updatePlayer(dt);
    updateKeys(dt, time);
    if (gogo.ready) updateGogo(dt);
    updateAtmosphere(dt, time);
  } else if (state === 'dead') {
    updateDead(dt);
  } else {
    // menu / pause backdrop
    if (state === 'menu') {
      // God-of-War style: tight crop on the face, left of screen, lit from one side only
      const asp = innerWidth / innerHeight, dist = 0.85 - Math.sin(time * 0.12) * 0.04, FOV = 30;
      if (camera.fov !== FOV) { camera.fov = FOV; camera.updateProjectionMatrix(); }
      const halfW = dist * Math.tan(FOV * Math.PI / 360) * asp, off = asp > 1.3 ? halfW * 0.5 : 0;
      camera.position.set(2 * CELL, 1.79, 7.5 * CELL);
      camera.rotation.set(0, -Math.PI / 2, 0);
      if (gogo.ready) {
        gogo.menu = true; gogo.state = 'patrol'; gogo.pos.set(camera.position.x + dist, 0, camera.position.z - off); gogo.root.position.copy(gogo.pos);
        gogo.yaw = -Math.PI / 2 + CFG.GOGO_YAW_OFFSET; gogo.root.rotation.y = gogo.yaw;
        animateGogo(dt, false, 1); gogo.eyeLight.intensity = 0;
      }
      flash.light.intensity = 0; glow.intensity = 0;
      const fx = camera.position.x + dist, fz = camera.position.z - off;
      menuKey.position.set(fx - 0.2, 1.88, fz + 0.75); menuKey.intensity = 3.2 * (Math.random() < 0.03 ? 0.3 : 1);
      menuRim.position.set(fx + 0.5, 1.92, fz - 0.6); menuRim.intensity = 1.1;
      scene.fog.density = 0.22;
    }
  }
  updateTouchUi();
  updateGogoCry();
  updateHideVoice();
  renderer.render(scene, camera);
}

/* =====================================================================
   PHONE MODE (touch controls)
   ===================================================================== */
var phone = false, touchShown = false;
if (!document.exitPointerLock) document.exitPointerLock = () => {};   // iPhone has no pointer lock
const touchUi = $('#touch'), stick = $('#stick'), knob = $('#knob');
const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
let stickId = null, lookId = null, sx0 = 0, sy0 = 0, lx = 0, ly = 0;

function releaseTouch() {
  stickId = lookId = null; stick.classList.add('hidden');
  ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyC', 'ShiftLeft'].forEach((c) => (input[c] = false));
  touchUi.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
  $('#journal').classList.add('hidden');
}
// Phones: only the 4 nearest lamps are lit (each extra light costs speed on every pixel)
let lamps = null;
const lampPos = new V3();
function lightBudget() {
  if (!lamps) { lamps = []; scene.traverse((o) => { if (o.isPointLight && o !== glow && o !== menuKey && o !== menuRim) lamps.push(o); }); }
  if (!phone) { lamps.forEach((l) => (l.visible = true)); return; }
  lamps.map((l) => [l.getWorldPosition(lampPos).distanceToSquared(camera.position), l])
    .sort((a, b) => a[0] - b[0]).forEach(([, l], i) => (l.visible = i < 4));
}

// full screen + sideways, where the browser allows it
function goFullScreen() {
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  const no = () => say('Full screen is blocked here. Use your browser menu: Add to Home Screen.', 4500);
  if (!req) return no();
  Promise.resolve(req.call(el)).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(no);
}
$('#fullBtn').addEventListener('click', goFullScreen);
ui.btn.addEventListener('click', () => { if (phone && !document.fullscreenElement) goFullScreen(); });

function updateTouchUi() {
  lightBudget();
  const zoom = phone && state !== 'menu' && innerWidth < innerHeight ? 0.72 : 1;   // wider view when held upright
  if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
  const show = phone && state === 'playing' && !kpOpen;
  if (show === touchShown) return;
  touchShown = show; touchUi.classList.toggle('hidden', !show);
  if (!show) releaseTouch();
}

// left half = movement stick, right half = look
const zone = $('#touchZone');
zone.addEventListener('pointerdown', (e) => {
  e.preventDefault(); zone.setPointerCapture(e.pointerId);
  if (e.clientX < innerWidth / 2 && stickId === null) {
    stickId = e.pointerId; sx0 = e.clientX; sy0 = e.clientY;
    stick.style.left = sx0 + 'px'; stick.style.top = sy0 + 'px'; knob.style.transform = ''; stick.classList.remove('hidden');
  } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
});
zone.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - sx0, dy = e.clientY - sy0;
    const l = Math.hypot(dx, dy), m = 50;
    if (l > m) { dx *= m / l; dy *= m / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.KeyW = dy < -18; input.KeyS = dy > 18; input.KeyA = dx < -18; input.KeyD = dx > 18;
  } else if (e.pointerId === lookId) {
    player.yaw -= (e.clientX - lx) * 0.006;
    player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - (e.clientY - ly) * 0.005));
    lx = e.clientX; ly = e.clientY;
  }
});
const endTouch = (e) => {
  if (e.pointerId === stickId) { stickId = null; stick.classList.add('hidden'); input.KeyW = input.KeyA = input.KeyS = input.KeyD = false; }
  if (e.pointerId === lookId) lookId = null;
};
zone.addEventListener('pointerup', endTouch); zone.addEventListener('pointercancel', endTouch);

touchUi.querySelectorAll('button[data-key]').forEach((b) => {
  const code = b.dataset.key, toggle = b.hasAttribute('data-toggle');
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); b.setPointerCapture(e.pointerId);
    if (toggle) input[code] = b.classList.toggle('on');
    else { b.classList.add('on'); key('keydown', code); }
  });
  const up = () => { if (!toggle) { b.classList.remove('on'); key('keyup', code); } };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
});

// show button names instead of keyboard keys in on-screen text
const NAMES = { E: 'USE', F: 'LIGHT', H: 'HINT', J: 'LOG', G: 'MAP' };
['#prompt', '#msg', '#mHint', '#mDesc', '#flashState'].forEach((sel) => {
  const el = $(sel);
  const fix = () => {
    if (!phone) return;
    const t = el.textContent, n = t.replace(/\[([EFHJG])\]/g, (_, k) => NAMES[k]).replace(/\b([Hh]old) E\b/g, '$1 USE');
    if (n !== t) el.textContent = n;
  };
  new MutationObserver(fix).observe(el, { childList: true, characterData: true, subtree: true });
});

document.addEventListener('visibilitychange', () => { if (phone && document.hidden && state === 'playing') { state = 'paused'; showOverlay('paused'); } });

function chooseDevice(isPhone) {
  phone = isPhone;
  document.body.classList.toggle('phone', phone);
  ui.overlay.classList.add('chosen');
  $('#pickPc').classList.toggle('on', !phone); $('#pickPhone').classList.toggle('on', phone);
  renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 0.8 : 1.5));
  renderer.shadowMap.enabled = flash.light.castShadow = !phone;
  scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
  renderer.setSize(innerWidth, innerHeight);
}
$('#pickPc').addEventListener('click', () => chooseDevice(false));
$('#pickPhone').addEventListener('click', () => chooseDevice(true));

resetGame();
showOverlay('menu');
frame();
