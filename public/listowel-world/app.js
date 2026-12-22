import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ============================================================================
   Listowel, Ontario · High-Detail 3D Town Explorer
   Grounded on real Esri World Imagery aerial orthophotos + OpenStreetMap data
   ============================================================================ */

const GRID_RAD = 29.4 * Math.PI / 180; // Listowel Main St / Wallace Ave grid bearing (~0.513 rad)
const IS_MOBILE = Boolean(window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || window.innerWidth <= 820);
const MAX_ANISO = IS_MOBILE ? 4 : 16;
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const SEASON_META = {
  Spring: {
    aerialTint: 0xf4fff0,
    groundOuter: 0x6f9458,
    foliage: [0x6ea655, 0x86bc63, 0xe8a8bc, 0x5c9648],
    roofSnow: 0,
    water: 0x3b7d8e,
  },
  Summer: {
    aerialTint: 0xffffff,
    groundOuter: 0x5c8048,
    foliage: [0x3d6e35, 0x4f8241, 0x325e2b, 0x5e9148],
    roofSnow: 0,
    water: 0x2e7e99,
  },
  Autumn: {
    aerialTint: 0xf2dfc8,
    groundOuter: 0x847a4c,
    foliage: [0xc95f2c, 0xdda128, 0xa33a28, 0x6c8036],
    roofSnow: 0,
    water: 0x3d6d7c,
  },
  Winter: {
    aerialTint: 0xd9e3ec,
    groundOuter: 0xdce4ec,
    foliage: [0x66706d, 0x7a8380, 0xb8c8d4, 0x4d5d56],
    roofSnow: 1,
    water: 0x68889b,
  },
};

const WEATHERS = ['Sunny', 'Golden hour', 'Overcast', 'Rain', 'Morning mist'];
const WEATHER_META = {
  Sunny:        { top: 0x3f7ec2, mid: 0x89bee8, bot: 0xd8ebf7, fog: 0xc2dced, fogDist: [320, 1450], sun: 0xfff6e3, sunInt: 2.35, hemiSky: 0xc5e3fa, hemiGround: 0x4b5c46, hemiInt: 0.95, sunPos: [280, 320, 210], precip: null, lamps: 0.0, winGlow: 0.05 },
  'Golden hour':{ top: 0x435785, mid: 0xd9875e, bot: 0xf7c58c, fog: 0xe3a87e, fogDist: [210, 1180], sun: 0xffb166, sunInt: 2.25, hemiSky: 0xffd0a6, hemiGround: 0x42352f, hemiInt: 0.78, sunPos: [-340, 88, 210], precip: null, lamps: 1.0, winGlow: 0.65 },
  Overcast:     { top: 0x697a86, mid: 0x9aa8b2, bot: 0xc2ccd2, fog: 0xaab6be, fogDist: [180, 980],  sun: 0xe4ebf0, sunInt: 1.05, hemiSky: 0xbac7d0, hemiGround: 0x4c544e, hemiInt: 1.15, sunPos: [140, 310, 180], precip: null, lamps: 0.35, winGlow: 0.2 },
  Rain:         { top: 0x394a56, mid: 0x5c6e7a, bot: 0x82939e, fog: 0x6d7f8b, fogDist: [115, 680],  sun: 0xc2d4e0, sunInt: 0.85, hemiSky: 0x8da3b2, hemiGround: 0x323b37, hemiInt: 0.95, sunPos: [120, 260, 140], precip: 'rain', lamps: 0.9, winGlow: 0.72 },
  'Morning mist':{ top: 0x87a3b5, mid: 0xc4d4da, bot: 0xe6eceb, fog: 0xd2dddd, fogDist: [65, 520],  sun: 0xfff0dc, sunInt: 1.5,  hemiSky: 0xdceaea, hemiGround: 0x525e54, hemiInt: 1.05, sunPos: [220, 150, -180], precip: null, lamps: 0.55, winGlow: 0.35 },
};

const LANDMARKS = [
  { id: 'downtown', cat: 'Downtown', name: 'Main St & Wallace Ave', x: 0, z: 0, yaw: -0.6, desc: 'The historic crossroads of Listowel, lined with late-19th-century Wallace-brick storefronts, heritage banks, and local cafés.', jumps: ['library', 'capitol', 'park'] },
  { id: 'library', cat: 'Heritage', name: 'Carnegie Library (1907)', x: -198, z: -54, yaw: 0.0, desc: 'Designed by William E. Binning (1907) with a $10,000 Carnegie grant in rusticated stone-block, Romanesque arched entrance, and dark slate hip roof.', jumps: ['christchurch', 'downtown', 'knox'] },
  { id: 'christchurch', cat: 'Heritage', name: 'Christ Church Anglican', x: -145, z: -102, yaw: 0.0, desc: 'Old English Gothic Revival stone church (1896) featuring cruciform transepts, heavy stepped buttresses with stone copings, and a crenelated bell tower.', jumps: ['library', 'knox'] },
  { id: 'capitol', cat: 'Downtown', name: 'Capitol Twin Theatre', x: 15.5, z: 3.8, yaw: 0.0, desc: 'Built c. 1890 in historic red-brown clay brick with cream cornice parapet and glowing marquee canopy at 120 Wallace Avenue North.', jumps: ['downtown', 'townhall'] },
  { id: 'townhall', cat: 'Civic', name: 'North Perth Municipal Office', x: 164, z: -222, yaw: 0.4, desc: 'Civic heart of the Municipality of North Perth, serving Listowel, Elma, and Wallace.', jumps: ['park', 'calvary', 'downtown'] },
  { id: 'park', cat: 'Parks', name: 'Listowel Memorial Park', x: 705, z: -155, yaw: 1.2, desc: 'The crown jewel of Listowel’s green spaces, wrapped by the Middle Maitland River, Rotary Walkway, playgrounds, and shaded lawns.', jumps: ['amphitheatre', 'river', 'fairgrounds'] },
  { id: 'amphitheatre', cat: 'Parks', name: 'Memorial Park Amphitheatre', x: 742, z: -182, yaw: -2.0, desc: 'Scenic outdoor bandshell nestled against the naturalized banks of the Middle Maitland River for summer concerts.', jumps: ['park', 'river'] },
  { id: 'river', cat: 'Nature', name: 'Middle Maitland River', x: 465, z: -115, yaw: 0.9, desc: 'Winding directly through Listowel’s core and historic flood-control conduit into the heart of Memorial Park.', jumps: ['park', 'amphitheatre', 'downtown'] },
  { id: 'knox', cat: 'Heritage', name: 'Knox Presbyterian Church', x: -112, z: -219, yaw: 2.6, desc: 'Historic Perth County brick church rising above the quiet tree-lined residential streets northwest of downtown.', jumps: ['trinity', 'library'] },
  { id: 'trinity', cat: 'Heritage', name: 'Trinity United Church', x: -198, z: -272, yaw: 1.8, desc: 'Landmark neighborhood church near Listowel’s Victorian heritage homes.', jumps: ['knox', 'library'] },
  { id: 'calvary', cat: 'Heritage', name: 'Calvary United Church', x: 135, z: -315, yaw: 0.5, desc: 'Community church just north of the municipal office and downtown core.', jumps: ['townhall', 'downtown'] },
  { id: 'bethel', cat: 'Community', name: 'Bethel Christian Reformed', x: 408, z: -62, yaw: -0.9, desc: 'Prominent church linking the east residential blocks toward Memorial Park.', jumps: ['park', 'river'] },
  { id: 'fairgrounds', cat: 'Parks', name: 'Listowel Fairgrounds', x: 760, z: 590, yaw: -2.5, desc: 'Home of the annual Listowel Fair, agricultural heritage showcases, and community gatherings.', jumps: ['park', 'downtown'] },
  { id: 'chucks', cat: 'Dining', name: "Chuck's Roadhouse", x: -31, z: 17, yaw: 0.8, desc: 'Casual local favourite right off the Main Street & Wallace Ave intersection.', jumps: ['downtown', 'library'] },
  { id: 'vekys', cat: 'Dining', name: "Veky's", x: 161, z: 91, yaw: -1.1, desc: 'Beloved East Main Street dining spot known around North Perth.', jumps: ['downtown', 'bethel'] },
];

const ROUTES = [
  { name: 'Heritage Main Street Walk', dist: '1.1 km', time: '14 min', mode: 'walk', start: 'downtown', desc: 'Stroll from Main & Wallace past the Capitol Twin Theatre, 1907 Carnegie Library, and Christ Church Anglican.' },
  { name: 'Rotary Walkway River Loop', dist: '1.8 km', time: '11 min', mode: 'cycle', start: 'park', desc: 'Pedal the scenic loop wrapping the Middle Maitland River, Memorial Park Amphitheatre, and shaded lawns.' },
  { name: 'Church Spires & Victorian Homes', dist: '1.4 km', time: '18 min', mode: 'walk', start: 'knox', desc: 'Discover Knox Presbyterian, Trinity United, and quiet tree-lined streets northwest of downtown.' },
  { name: 'Cruise North Perth', dist: '3.2 km', time: '6 min', mode: 'drive', start: 'downtown', desc: 'Take the touring car from downtown past Veky’s, Memorial Park, and south toward Listowel Fairgrounds.' },
  { name: 'Aerial Overview of Listowel', dist: '2.5 km', time: 'Open', mode: 'fly', start: 'downtown', desc: 'Soar freely above the real Esri aerial orthophoto, Middle Maitland River, and all four seasons.' },
];

const RADIO_TRACKS = ['Perth County Morning', 'Maitland River Breeze', 'Wallace Brick Drive', 'Memorial Park Sunset'];

const state = {
  entered: false,
  mode: 'walk',
  season: 'Summer',
  weather: 'Sunny',
  firstPerson: false,
  dogEnabled: true,
  audioEnabled: false,
  radioIdx: 0,
  hudHidden: false,
  pos: new THREE.Vector3(0, 0, 14),
  yaw: 0,
  pitch: 0.2,
  camDist: 9.5,
  verticalVel: 0,
  grounded: true,
  speedKmh: 0,
  flyAlt: 105,
  activePlaceFilter: 'All',
  keys: new Set(),
  touchDirs: new Set(),
};

let scene, camera, renderer, composer, bloomPass, sunLight, hemiLight, skyMat, cloudGroup, pmremGen, envRT;
let osmData = null, aerialMeta = null, demData = null;
let outerGroundMat, aerialMat, coreOrthoMat, snowOverlayMat, waterMat, waterTex;
let foliageMats = [], snowRoofMats = [], wallMatsWithEmissive = [], lampGlowMats = [], headlightMats = [];
let roadMat, sidewalkMat;
let playerGroup, playerParts, playerMixer, playerWalkAction, bikeGroup, carGroup, dogGroup, dogParts, dogIsMeshy = false, dogMeshyModel = null, dogBaseY = 0, flyPlaneGroup = null, flyPrevYaw = 0, flyPlaneBank = 0;
let npcList = [], trafficList = [], parkedCarGroups = [], streetLampGroups = [], parkBenchGroups = [], birdList = [], treeGroups = [];
let precipDrops = [];
let waterMeshes = [], livePlaneGroup = null, liveWindSpeed = 6, liveWindRad = 0, liveRiverOffset = 0, liveCameras = [], liveSignalState = null;
let audioCtx = null, audioGain = null;
let miniCtx, bigCtx, precipCtx;
let frameCount = 0, lastFpsTime = performance.now();
let gmapsLoadedKey = null, svPanorama = null, svSyncing = false;

/* ---------------- Procedural PBR Textures ---------------- */
function makeBrickFacade(baseHex, mortarHex, rows = 3, cols = 4, isShopfront = false) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle weathered brick courses
  for (let y = 0; y < 512; y += 12) {
    ctx.fillStyle = mortarHex;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(0, y, 512, 2);
    const off = (Math.floor(y / 12) % 2) * 16;
    for (let x = off; x < 512; x += 32) {
      ctx.fillStyle = Math.random() > 0.5 ? '#000' : '#fff';
      ctx.globalAlpha = 0.055 + Math.random() * 0.06;
      ctx.fillRect(x, y + 2, 30, 10);
    }
  }
  ctx.globalAlpha = 1;

  // Cornice band near top
  ctx.fillStyle = 'rgba(235,228,212,0.82)';
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 18, 512, 7);

  // Subtle vertical Ambient Occlusion gradient (darker near street/ground, brighter under sky!)
  const aoGrad = ctx.createLinearGradient(0, 0, 0, 512);
  aoGrad.addColorStop(0.0, 'rgba(255,255,255,0.06)');
  aoGrad.addColorStop(0.65, 'rgba(0,0,0,0.0)');
  aoGrad.addColorStop(1.0, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(0, 0, 512, 512);

  const startRow = isShopfront ? 0 : 0;
  const winRows = isShopfront ? rows - 1 : rows;
  const padX = 512 / cols;
  const padY = (isShopfront ? 340 : 490) / Math.max(1, winRows);

  const emCanvas = document.createElement('canvas');
  emCanvas.width = 512; emCanvas.height = 512;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 512);

  for (let r = startRow; r < winRows; r++) {
    for (let col = 0; col < cols; col++) {
      const wx = col * padX + padX * 0.22;
      const wy = 28 + r * padY + padY * 0.14;
      const ww = padX * 0.56;
      const wh = padY * 0.62;
      // Stone lintel & sill
      ctx.fillStyle = '#e0d8c6';
      ctx.fillRect(wx - 5, wy - 7, ww + 10, 7);
      ctx.fillRect(wx - 5, wy + wh, ww + 10, 6);
      // Recessed window glass
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      grad.addColorStop(0, '#4f7185');
      grad.addColorStop(0.55, '#22333d');
      grad.addColorStop(1, '#141f26');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = 'rgba(240, 236, 224, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.beginPath();
      ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh);
      ctx.moveTo(wx, wy + wh * 0.52); ctx.lineTo(wx + ww, wy + wh * 0.52);
      ctx.stroke();

      if (Math.random() > 0.35) {
        ectx.fillStyle = '#ffcf86';
        ectx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
      }
    }
  }

  // Ground-floor storefront display windows
  if (isShopfront) {
    ctx.fillStyle = '#253238';
    ctx.fillRect(16, 376, 480, 126);
    for (let i = 0; i < 3; i++) {
      const gx = 28 + i * 160;
      const grad = ctx.createLinearGradient(gx, 388, gx, 492);
      grad.addColorStop(0, '#7294a6');
      grad.addColorStop(0.5, '#2a3d47');
      grad.addColorStop(1, '#172329');
      ctx.fillStyle = grad;
      ctx.fillRect(gx, 388, 134, 102);
      ectx.fillStyle = '#ffd99e';
      ectx.fillRect(gx + 4, 392, 126, 94);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function makeShingleTexture(baseHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, y, 256, 1.5);
    const off = (Math.floor(y / 8) % 2) * 12;
    for (let x = off; x < 256; x += 24) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y + 1.5, 22, 6.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3f4448';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const v = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    ctx.fillStyle = v;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWaterRippleTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d7588';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const len = 14 + Math.random() * 32;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,20,30,0.12)';
    ctx.fillRect(x, y, len, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMarqueeTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff1cf';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#b83227';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = '#261814';
  ctx.font = 'bold 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CAPITOL TWIN', 256, 54);
  ctx.fillStyle = '#b83227';
  ctx.font = 'bold 22px Inter, sans-serif';
  ctx.fillText('EST. 1907 · LISTOWEL', 256, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  g.addColorStop(0, 'rgba(0,0,0,0.45)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/* ---------------- Sky Dome & Clouds ---------------- */
function buildSkyAndClouds() {
  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(WEATHER_META.Sunny.top) },
      midColor: { value: new THREE.Color(WEATHER_META.Sunny.mid) },
      botColor: { value: new THREE.Color(WEATHER_META.Sunny.bot) },
      sunDir: { value: new THREE.Vector3(0.55, 0.62, 0.42).normalize() },
      sunColor: { value: new THREE.Color(0xfff4d6) },
      time: { value: 0.0 },
      cloudAmount: { value: 0.52 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 botColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float time;
      uniform float cloudAmount;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col = h > 0.0
          ? mix(mix(botColor, midColor, smoothstep(0.0, 0.24, h)), topColor, smoothstep(0.18, 0.85, h))
          : botColor;

        // Atmospheric sun glow & crisp sun disc
        vec3 sDir = normalize(sunDir);
        float sunAmt = max(dot(dir, sDir), 0.0);
        col += sunColor * pow(sunAmt, 10.0) * 0.26;
        col += sunColor * pow(sunAmt, 360.0) * 1.15;

        // Feathery procedural FBM clouds projected onto sky plane
        if (h > 0.02) {
          vec2 uv = dir.xz / (h + 0.18) * 1.35 + vec2(time * 0.008, time * 0.003);
          float c = fbm(uv);
          float c2 = fbm(uv * 2.2 + vec2(1.7, -0.9));
          float density = smoothstep(0.46, 0.78, c * 0.72 + c2 * 0.28) * smoothstep(0.02, 0.18, h) * cloudAmount;
          vec3 cloudCol = mix(vec3(0.92, 0.94, 0.96), sunColor, 0.28 + 0.42 * pow(sunAmt, 3.0));
          col = mix(col, cloudCol, density * 0.85);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(3600, 32, 18), skyMat));
  cloudGroup = null; // Replaced by procedural FBM shader clouds!
}

function makeSignTexture(label, bgHex = '#1c3a30', textHex = '#f5eed8') {
  const text = (label || '').trim();
  const c = document.createElement('canvas');
  // Wide high-res canvas sized dynamically to the measured text so NOTHING ever truncates or squishes!
  const measureCtx = c.getContext('2d');
  const fontSize = 84;
  measureCtx.font = `bold ${fontSize}px Inter, Arial, sans-serif`;
  const textW = Math.ceil(measureCtx.measureText(text).width);
  c.width = Math.max(512, Math.min(2048, textW + 140));
  c.height = 160;
  const ctx = c.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);

  let fitSize = fontSize;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  while (fitSize > 24) {
    ctx.font = `bold ${fitSize}px Inter, Arial, sans-serif`;
    if (ctx.measureText(text).width <= c.width - 96) break;
    fitSize -= 2;
  }
  ctx.fillStyle = textHex;
  ctx.fillText(text, c.width / 2, c.height / 2 + 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: c.width / c.height };
}

function updateEnvironmentReflection() {
  if (IS_MOBILE) return; // Skip expensive PMREM shader env lookups on mobile GPUs
  if (!pmremGen) pmremGen = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envGeo = new THREE.SphereGeometry(50, 16, 10);
  const envMesh = new THREE.Mesh(envGeo, skyMat);
  envScene.add(envMesh);
  if (envRT) envRT.dispose();
  envRT = pmremGen.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
}

function getTerrainHeight(x, z) {
  if (!demData) return 0;
  const { gridW, gridH, minX, maxX, minZ, maxZ, heights, refElev } = demData;
  const u = Math.max(0, Math.min(1, (x - minX) / (maxX - minX)));
  const v = Math.max(0, Math.min(1, (z - minZ) / (maxZ - minZ)));
  const fx = u * (gridW - 1);
  const fz = v * (gridH - 1);
  const ix = Math.min(gridW - 2, Math.floor(fx));
  const iz = Math.min(gridH - 2, Math.floor(fz));
  const tx = fx - ix;
  const tz = fz - iz;
  const h00 = heights[iz * gridW + ix];
  const h10 = heights[iz * gridW + ix + 1];
  const h01 = heights[(iz + 1) * gridW + ix];
  const h11 = heights[(iz + 1) * gridW + ix + 1];
  const h = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  return h - refElev;
}

function displaceTerrainGeometry(geom, cxA, czA) {
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + cxA;
    const wz = pos.getY(i) * -1 + czA; // PlaneGeometry is rotated -PI/2 around X later: local Y maps to -Z
    pos.setZ(i, getTerrainHeight(wx, wz));
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
}

/* ---------------- Scene Init ---------------- */
function setLoadProgress(pct, label, stepText) {
  const fill = document.getElementById('load-fill');
  const stage = document.getElementById('load-stage');
  const step = document.getElementById('load-step');
  if (fill) fill.style.width = `${pct}%`;
  if (stage) stage.textContent = label;
  if (step) step.textContent = stepText;
}

async function init() {
  setLoadProgress(15, 'Initializing WebGL town renderer…', 'Stage 1 of 4');

  const canvas = document.getElementById('viewport');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_MOBILE, powerPreference: 'high-performance' });
  renderer.setPixelRatio(IS_MOBILE ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = !IS_MOBILE;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(WEATHER_META.Sunny.fog, 420, 1850);

  camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.35, IS_MOBILE ? 1600 : 4800);

  // Post-processing bloom on desktop only (direct WebGL render on mobile for 2-3x faster FPS!)
  if (!IS_MOBILE) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.18, 0.50, 0.90);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } else {
    composer = null;
    bloomPass = null;
  }

  buildSkyAndClouds();

  hemiLight = new THREE.HemisphereLight(0xd2e8ff, 0x3e4c36, 1.05);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xfff1d6, 2.55);
  sunLight.position.set(280, 320, 210);
  sunLight.castShadow = !IS_MOBILE;
  const smSize = IS_MOBILE ? 1024 : 4096;
  sunLight.shadow.mapSize.set(smSize, smSize);
  const d = IS_MOBILE ? 110 : 220;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 30;
  sunLight.shadow.camera.far = 900;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.045;
  scene.add(sunLight);
  scene.add(sunLight.target);

  setLoadProgress(38, 'Loading official Ontario LIO orthophotos & DEM LiDAR…', 'Stage 2 of 4');
  const texLoader = new THREE.TextureLoader();
  const loadOptTex = (url) => texLoader.loadAsync(url).catch(() => null);
  const [osmRes, aerialRes, coreMetaRes, demRes, aerialTex, coreTex, normTex, roughTex, farmTex, coreAlphaTex, turfTex, turfNormTex, asphaltAlbTex, asphaltNormTex, swAlbTex, swNormTex] = await Promise.all([
    fetch('./data/osm-listowel.json'),
    fetch('./data/aerial-meta.json'),
    fetch('./data/core-ortho-meta.json'),
    fetch('./data/listowel-dem.json'),
    texLoader.loadAsync('./data/listowel-aerial.jpg'),
    texLoader.loadAsync('./data/listowel-core-ortho.jpg'),
    loadOptTex('./textures/terrain-detail-normal.png'),
    loadOptTex('./textures/terrain-detail-roughness.png'),
    loadOptTex('./textures/farmland-horizon.jpg'),
    loadOptTex('./textures/core-edge-alpha.png'),
    loadOptTex('./textures/ground/detail-turf.jpg'),
    loadOptTex('./textures/ground/detail-turf-normal.png'),
    loadOptTex('./textures/ground/asphalt-albedo.jpg'),
    loadOptTex('./textures/ground/asphalt-normal.png'),
    loadOptTex('./textures/ground/sidewalk-albedo.jpg'),
    loadOptTex('./textures/ground/sidewalk-normal.png'),
  ]);
  osmData = await osmRes.json();
  aerialMeta = await aerialRes.json();
  const coreMeta = await coreMetaRes.json();
  demData = await demRes.json();
  // Gently smooth raw 1m LiDAR DTM (2-pass 3x3 kernel) to preserve the real river valley & hills
  // while eliminating jagged micro-spikes, ditch notches, and shadow acne!
  if (demData?.heights?.length) {
    const { gridW: gw, gridH: gh } = demData;
    let cur = demData.heights.slice();
    for (let pass = 0; pass < 2; pass++) {
      const next = cur.slice();
      for (let z = 1; z < gh - 1; z++) {
        for (let x = 1; x < gw - 1; x++) {
          let sum = 0;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const w = (dx === 0 && dz === 0) ? 4 : (dx === 0 || dz === 0) ? 2 : 1;
              sum += cur[(z + dz) * gw + (x + dx)] * w;
            }
          }
          next[z * gw + x] = sum / 16.0;
        }
      }
      cur = next;
    }
    demData.heights = cur;
  }
  aerialTex.colorSpace = THREE.SRGBColorSpace;
  aerialTex.anisotropy = Math.min(MAX_ANISO, renderer.capabilities.getMaxAnisotropy());
  coreTex.colorSpace = THREE.SRGBColorSpace;
  coreTex.anisotropy = Math.min(MAX_ANISO, renderer.capabilities.getMaxAnisotropy());

  setLoadProgress(68, 'Raising heritage buildings, trees & Maitland River…', 'Stage 3 of 4');
  buildBaseWorld(aerialTex, coreTex, coreMeta, { normTex, roughTex, farmTex, coreAlphaTex, turfTex, turfNormTex, asphaltAlbTex, asphaltNormTex, swAlbTex, swNormTex });
  buildHeroLandmarks();
  buildStreetDetails();
  loadOsmExtras();
  loadOvertureAndEnvLayers();
  buildTreesAndProps();
  buildCharactersAndVehicles();
  buildAmbientLife();

  miniCtx = document.getElementById('mini').getContext('2d');
  bigCtx = document.getElementById('bigmap').getContext('2d');
  const precipCanvas = document.getElementById('weather-overlay');
  precipCanvas.width = window.innerWidth;
  precipCanvas.height = window.innerHeight;
  precipCtx = precipCanvas.getContext('2d');

  wireUI();
  // Sync with North Perth Oracle live weather when embedded inside Oracle's Town tab!
  const qp = new URLSearchParams(window.location.search);
  const qTemp = qp.get('temp');
  const qCond = (qp.get('cond') || '').toLowerCase();
  if (qTemp !== null) {
    const t = parseFloat(qTemp);
    if (!Number.isNaN(t)) {
      if (t <= 1) state.season = 'Winter';
      else if (t < 11) state.season = 'Autumn';
      else state.season = 'Summer';
    }
  }
  if (qCond.includes('rain') || qCond.includes('shower') || qCond.includes('drizzle') || qCond.includes('snow')) state.weather = 'Rain';
  else if (qCond.includes('fog') || qCond.includes('mist')) state.weather = 'Morning mist';
  else if (qCond.includes('cloud') || qCond.includes('overcast')) state.weather = 'Overcast';

  applySeasonAndWeather();
  updateLocationCard();
  drawMiniMap();

  setLoadProgress(100, 'Listowel is ready to explore', 'Stage 4 of 4');
  if (qp.get('embedded') === '1') {
    state.entered = true;
    document.getElementById('start-screen').classList.add('fade-out');
    document.getElementById('hud').classList.remove('hidden');
    setMode('walk');
  }

  // Live Oracle telemetry bridge (River #02FE003, OpenSky ADS-B planes, Wind/Clouds, Ontario 511 Roads & Cams)
  livePlaneGroup = new THREE.Group();
  scene.add(livePlaneGroup);
  document.getElementById('btn-oracle-cam')?.addEventListener('click', openOracleCamModal);
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'ORACLE_LIVE_SYNC') applyOracleLiveSync(e.data);
  });
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'TOWN_READY' }, '*');
  }
  requestAnimationFrame(animate);
}

/* ---------------- Ground (Real Aerial Photo!), River, Roads, Buildings ---------------- */
function buildBaseWorld(aerialTex, coreTex, coreMeta, pbr = {}) {
  const { normTex, roughTex, farmTex, coreAlphaTex, turfTex, turfNormTex, asphaltAlbTex, asphaltNormTex, swAlbTex, swNormTex } = pbr;
  const maxAniso = Math.min(MAX_ANISO, renderer.capabilities.getMaxAnisotropy());
  if (normTex) {
    normTex.wrapS = normTex.wrapT = THREE.RepeatWrapping;
    normTex.repeat.set(110, 98);
    normTex.anisotropy = maxAniso;
  }
  if (roughTex) {
    roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.repeat.set(110, 98);
    roughTex.anisotropy = maxAniso;
  }
  if (turfTex) {
    turfTex.colorSpace = THREE.SRGBColorSpace;
    turfTex.wrapS = turfTex.wrapT = THREE.RepeatWrapping;
    turfTex.anisotropy = maxAniso;
  }
  if (turfNormTex) {
    turfNormTex.wrapS = turfNormTex.wrapT = THREE.RepeatWrapping;
    turfNormTex.repeat.set(220, 196);
    turfNormTex.anisotropy = maxAniso;
  }

  // World-space dual-scale detail texture shader: turns blurry aerial ground into crisp tactile grass/soil up close!
  const attachWorldDetailShader = (mat, detailTex, cacheKey) => {
    if (!detailTex) return;
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uDetailMap = { value: detailTex };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDetailWorldPos;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvDetailWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uDetailMap;\nvarying vec3 vDetailWorldPos;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float _dCam = length(cameraPosition - vDetailWorldPos);
          float _dBlend = 1.0 - smoothstep(22.0, 130.0, _dCam);
          vec2 _uvFine = vDetailWorldPos.xz * 0.21;
          vec2 _uvMacro = mat2(0.80, -0.60, 0.60, 0.80) * (vDetailWorldPos.xz * 0.058);
          vec3 _dFine = texture2D(uDetailMap, _uvFine).rgb;
          vec3 _dMacro = texture2D(uDetailMap, _uvMacro).rgb;
          vec3 _dMix = mix(_dMacro, _dFine, 0.68);
          // Luminance-preserving crisp detail modulation (zero color drift!)
          vec3 _dFactor = clamp(_dMix * 1.42 + 0.29, 0.56, 1.38);
          diffuseColor.rgb *= mix(vec3(1.0), _dFactor, _dBlend * 0.82);`
        );
    };
  };

  // Unified cohesive stylized ground (zero blurry satellite cars, baked shadows, or seam mismatch!)
  outerGroundMat = new THREE.MeshStandardMaterial({
    color: 0x5c844a,
    map: turfTex || null,
    normalMap: turfNormTex || normTex || null,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.94,
    metalness: 0.0,
  });
  if (turfTex) {
    turfTex.repeat.set(260, 260);
    turfTex.needsUpdate = true;
  }
  const outerGeo = new THREE.PlaneGeometry(7600, 7600, 96, 96);
  {
    const { minX, maxX, minZ, maxZ } = aerialMeta;
    const pos = outerGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = -pos.getY(i);
      const dxOut = Math.max(0, minX - wx, wx - maxX);
      const dzOut = Math.max(0, minZ - wz, wz - maxZ);
      const dOut = Math.hypot(dxOut, dzOut);
      // Sample closest DEM edge elevation (getTerrainHeight clamps to aerial bounds)
      const edgeH = getTerrainHeight(wx, wz);
      if (dOut <= 1) {
        // Slightly tuck strictly underneath the aerial photo so it never z-fights
        pos.setZ(i, edgeH - 0.45);
      } else {
        // Gentle rolling Perth County farmland fading smoothly from the real LiDAR edge
        const roll = Math.sin(wx * 0.0019) * Math.cos(wz * 0.0017) * 4.5 + Math.sin((wx + wz) * 0.0009) * 3.0;
        const blend = Math.min(1, dOut / 600);
        const drop = Math.min(1, dOut / 80) * 0.15;
        pos.setZ(i, edgeH + roll * blend - drop);
      }
    }
    pos.needsUpdate = true;
    outerGeo.computeVertexNormals();
  }
  const outer = new THREE.Mesh(outerGeo, outerGroundMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0;
  outer.receiveShadow = true;
  scene.add(outer);

  // Real Ontario LIO aerial orthophoto plane (aligned centimeter-accurately to OSM!)
  const aw = aerialMeta.maxX - aerialMeta.minX;
  const ah = aerialMeta.maxZ - aerialMeta.minZ;
  const cxA = (aerialMeta.minX + aerialMeta.maxX) / 2;
  const czA = (aerialMeta.minZ + aerialMeta.maxZ) / 2;
  // Unified cohesive terrain mesh matching the outer meadow seamlessly (zero photo-collage clash!)
  aerialMat = new THREE.MeshStandardMaterial({
    map: null,
    normalMap: turfNormTex || normTex || null,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: roughTex || null,
    bumpMap: (turfNormTex || normTex) ? null : makeMicroGrainBump(),
    bumpScale: 0.035,
    color: 0x628c4e,
    roughness: 0.94,
    metalness: 0.0,
  });
  attachWorldDetailShader(aerialMat, turfTex, 'listowel-aerial-detail-v2');
  const aerialGeo = new THREE.PlaneGeometry(aw, ah, demData.gridW - 1, demData.gridH - 1);
  displaceTerrainGeometry(aerialGeo, cxA, czA);
  const aerialPlane = new THREE.Mesh(aerialGeo, aerialMat);
  aerialPlane.rotation.x = -Math.PI / 2;
  aerialPlane.position.set(cxA, 0.0, czA);
  aerialPlane.receiveShadow = true;
  scene.add(aerialPlane);

  // Core ortho patch intentionally omitted in unified stylized mode so the entire town shares ONE consistent ground!
  coreOrthoMat = null;

  // Translucent snow blanket for Winter (blends over aerial imagery & follows real LiDAR hills!)
  snowOverlayMat = new THREE.MeshStandardMaterial({
    color: 0xecf2f7,
    transparent: true,
    opacity: 0.0,
    roughness: 0.92,
    depthWrite: false,
  });
  const snowGeo = new THREE.PlaneGeometry(aw, ah, 64, 51);
  displaceTerrainGeometry(snowGeo, cxA, czA);
  const snowPlane = new THREE.Mesh(snowGeo, snowOverlayMat);
  snowPlane.rotation.x = -Math.PI / 2;
  snowPlane.position.set(cxA, 0.05, czA);
  snowPlane.receiveShadow = true;
  scene.add(snowPlane);

  // Shimmering Middle Maitland River (tracked in waterMeshes so Oracle Gauge #02FE003 drives real-time height!)
  waterTex = makeWaterRippleTexture();
  waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: SEASON_META.Summer.water,
    roughness: 0.14,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  for (const wp of osmData.waterPolys) {
    const shape = new THREE.Shape();
    wp.pts.forEach(([x, z], i) => i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z));
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), waterMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.08;
    waterMeshes.push(mesh);
    scene.add(mesh);
  }
  for (const w of osmData.waterways) {
    const m = addRibbon(w.pts, w.t === 'river' ? 14 : 4.5, 0.09, waterMat, true);
    if (m) waterMeshes.push(m);
  }

  // Crisp concrete sidewalk texture (expansion joints + warm aggregate grain)
  const makeSidewalkTexture = () => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d6d1c6';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,55,48,0.08)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    ctx.strokeStyle = 'rgba(70,66,58,0.38)';
    ctx.lineWidth = 3;
    for (let y = 0; y < 256; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
    for (let x = 0; x < 256; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };
  // Crisp seamless PBR asphalt roads & brushed concrete sidewalks (albedo + tangent-space normal maps!)
  if (asphaltAlbTex) {
    asphaltAlbTex.colorSpace = THREE.SRGBColorSpace;
    asphaltAlbTex.wrapS = asphaltAlbTex.wrapT = THREE.RepeatWrapping;
    asphaltAlbTex.anisotropy = maxAniso;
  }
  if (asphaltNormTex) {
    asphaltNormTex.wrapS = asphaltNormTex.wrapT = THREE.RepeatWrapping;
    asphaltNormTex.anisotropy = maxAniso;
  }
  if (swAlbTex) {
    swAlbTex.colorSpace = THREE.SRGBColorSpace;
    swAlbTex.wrapS = swAlbTex.wrapT = THREE.RepeatWrapping;
    swAlbTex.anisotropy = maxAniso;
  }
  if (swNormTex) {
    swNormTex.wrapS = swNormTex.wrapT = THREE.RepeatWrapping;
    swNormTex.anisotropy = maxAniso;
  }
  const asphaltTex = asphaltAlbTex || makeAsphaltTexture();
  roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    normalMap: asphaltNormTex || null,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  sidewalkMat = new THREE.MeshStandardMaterial({
    map: swAlbTex || makeSidewalkTexture(),
    normalMap: swNormTex || null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const stripeMat = new THREE.MeshBasicMaterial({
    color: 0xf0da84, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });

  for (const r of osmData.roads) {
    if (r.t === 'primary' || r.t === 'secondary') {
      addRibbon(r.pts, r.t === 'primary' ? 16.8 : 14.4, 0.28, sidewalkMat, false);
      addRibbon(r.pts, r.t === 'primary' ? 10.6 : 9.0, 0.36, roadMat, false);
      addRibbon(r.pts, 0.28, 0.41, stripeMat, false);
    } else if (r.t === 'tertiary') {
      addRibbon(r.pts, 11.4, 0.25, sidewalkMat, false);
      addRibbon(r.pts, 8.2, 0.32, roadMat, false);
    } else if (r.t === 'residential' || r.t === 'unclassified') {
      addRibbon(r.pts, 9.4, 0.23, sidewalkMat, false);
      addRibbon(r.pts, 6.6, 0.29, roadMat, false);
    } else if (r.t === 'service') {
      // Parking-lot aisles, driveways & municipal lots across ALL of Listowel!
      addRibbon(r.pts, 5.4, 0.24, roadMat, false);
    }
  }

  // Painted parking-lot pads with stall stripes around real major Listowel lots (plus any OSM parkingLots polygons!)
  const makeLotStallTex = () => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#44484d';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    ctx.strokeStyle = 'rgba(244, 240, 224, 0.65)';
    ctx.lineWidth = 3;
    for (let x = 24; x < 256; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x, 86); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, 170); ctx.lineTo(x, 244); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const lotMat = new THREE.MeshStandardMaterial({
    map: makeLotStallTex(), roughness: 0.9, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  for (const lot of (osmData.parkingLots || [])) {
    if (lot.pts.length < 3) continue;
    const sh = new THREE.Shape();
    lot.pts.forEach(([x, z], i) => i === 0 ? sh.moveTo(x, -z) : sh.lineTo(x, -z));
    const lg = new THREE.ShapeGeometry(sh);
    lg.rotateX(-Math.PI / 2);
    const lPos = lg.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      lPos.setY(i, getTerrainHeight(lPos.getX(i), lPos.getZ(i)) + 0.11);
    }
    lPos.needsUpdate = true;
    const lm = new THREE.Mesh(lg, lotMat);
    lm.receiveShadow = true;
    scene.add(lm);
  }
  // Note: the official Ontario LIO 28 cm/px & 4096x4096 orthophotos also show every real parking lot
  // stall directly beneath our paved service aisles — adding subtle stall strips at key town lots!
  const GRID_RAD_LOT = 29.4 * Math.PI / 180;
  const lotPads = [
    [130, -142, 42, 26],   // Shoppers Drug Mart lot
    [138, -198, 48, 22],   // North Perth Municipal Office lot
    [-168, -68, 24, 18],   // Carnegie Library lot
    [682, -135, 36, 20],   // Listowel Memorial Park lot
  ];
  for (const [lx, lz, lw, ld] of lotPads) {
    const pg = new THREE.PlaneGeometry(lw, ld);
    pg.rotateX(-Math.PI / 2);
    const pm = new THREE.Mesh(pg, lotMat);
    pm.position.set(lx, getTerrainHeight(lx, lz) + 0.11, lz);
    pm.rotation.y = -GRID_RAD_LOT;
    pm.receiveShadow = true;
    scene.add(pm);
  }

  // PBR Brick & Storefront facade materials (with warm lit windows!)
  const brickSpecs = [
    ['#9e5140', '#cfc2ae', 3, 4, true],
    ['#c9b58e', '#aa9977', 3, 4, true],
    ['#b36847', '#d8ccba', 3, 4, false],
    ['#d5cfc2', '#9e9788', 2, 3, true],
    ['#7f6f61', '#bfb3a4', 2, 4, false],
  ];
  const wallMats = brickSpecs.map(([b, m, r, c, shop]) => {
    const { map, emissiveMap } = makeBrickFacade(b, m, r, c, shop);
    const mat = new THREE.MeshStandardMaterial({
      map, emissiveMap, emissive: new THREE.Color(0xffcc7a), emissiveIntensity: 0.05, roughness: 0.84,
    });
    wallMatsWithEmissive.push(mat);
    return mat;
  });

  // Industrial/warehouse textured wall material (no giant stretched house windows!)
  const makeIndustrialMat = (hex) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = hex; ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = 'rgba(0,0,0,0.07)'; ctx.fillRect(x, 0, 3, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x + 3, 0, 2, 256);
    }
    const ao = ctx.createLinearGradient(0, 0, 0, 256);
    ao.addColorStop(0, 'rgba(255,255,255,0.05)');
    ao.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = ao; ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  };
  const indMats = [makeIndustrialMat('#b7b5ad'), makeIndustrialMat('#c9c4b6'), makeIndustrialMat('#9da3a8')];

  const roofDarkMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture('#43484c'), roughness: 0.88 });
  const roofBrownMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture('#634d41'), roughness: 0.88 });
  const roofSlateMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture('#4b5761'), roughness: 0.82 });
  const roofFlatMat = new THREE.MeshStandardMaterial({ color: 0x8f9294, roughness: 0.92 });
  const roofMats = [roofDarkMat, roofBrownMat, roofSlateMat];
  snowRoofMats.push(roofDarkMat, roofBrownMat, roofSlateMat, roofFlatMat);

  // Crisp shingle & flat roof materials only (removed orthoRoofMat aerial terrain cap!)
  const occupied = [];

  // Extrude real OSM building footprints with matched materials, deep LiDAR skirts & accurate roofs!
  osmData.buildings.forEach((b, idx) => {
    const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length;
    const cz = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length;
    occupied.push({ x: cx, z: cz, r: 15 });

    const name = (b.n || '').toLowerCase();
    if (name.includes('municipal') || name.includes('knox') || name.includes('trinity')) return;
    // Skip OSM extrusions that overlap our custom hero storefronts on Wallace Ave N
    if (
      Math.hypot(cx - 14.5, cz - 2.8) < 16 ||
      Math.hypot(cx - 16.5, cz + 12.0) < 11 ||
      Math.hypot(cx - 27.2, cz + 33.5) < 11 ||
      Math.hypot(cx - 112.7, cz + 112.2) < 18
    ) return;

    const shape = new THREE.Shape();
    b.pts.forEach(([x, z], i) => i === 0 ? shape.moveTo(x - cx, -(z - cz)) : shape.lineTo(x - cx, -(z - cz)));

    const h = Math.max(4.0, b.h || 6.4);
    const skirt = 2.8; // deep foundation skirt so nothing floats on NRCan 1m LiDAR slopes
    const geom = new THREE.ExtrudeGeometry(shape, { depth: h + skirt, bevelEnabled: false });
    geom.rotateX(-Math.PI / 2);
    // Normalize world-meter ExtrudeGeometry UVs cleanly
    const uvAttr = geom.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) / 11.5, uvAttr.getY(i) / 9.5);
    }
    uvAttr.needsUpdate = true;

    const isBigBox = /walmart|zehrs|canadian tire|spinrite|ideal supply|leis feed|bustard|kia|meulensteen|caressant|steve kerr/.test(name)
      || b.t === 'industrial' || b.t === 'warehouse';
    const wMat = isBigBox ? indMats[idx % indMats.length] : wallMats[idx % wallMats.length];
    const rMat = isBigBox || b.rs === 'flat' ? roofFlatMat : roofMats[idx % roofMats.length];
    const gY = getTerrainHeight(cx, cz);
    const mesh = new THREE.Mesh(geom, [rMat, wMat]);
    mesh.position.set(cx, gY - skirt, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Real NRCan 1m LiDAR pitched gable roof ONLY on simple 4-5 corner rectangular buildings
    // (Prevents giant floating rectangular slabs overhanging L-shaped / complex footprints!)
    if (!isBigBox && b.rs === 'pitched' && b.pts.length <= 5 && b.hr && b.hr > h + 0.9) {
      const rise = Math.min(6.2, b.hr - h);
      let bestLen = 0, bestAng = 0;
      for (let i = 0; i < b.pts.length; i++) {
        const [x1, z1] = b.pts[i], [x2, z2] = b.pts[(i + 1) % b.pts.length];
        const l = Math.hypot(x2 - x1, z2 - z1);
        if (l > bestLen) { bestLen = l; bestAng = Math.atan2(z2 - z1, x2 - x1); }
      }
      const ca = Math.cos(-bestAng), sa = Math.sin(-bestAng);
      const us = b.pts.map(([x, z]) => (x - cx) * ca - (z - cz) * sa);
      const vs = b.pts.map(([x, z]) => (x - cx) * sa + (z - cz) * ca);
      const rw = Math.max(4, (Math.max(...us) - Math.min(...us)) * 0.98);
      const rd = Math.max(4, (Math.max(...vs) - Math.min(...vs)) * 0.98);
      const gable = new THREE.Shape();
      gable.moveTo(-rd * 0.5, 0);
      gable.lineTo(0, rise);
      gable.lineTo(rd * 0.5, 0);
      gable.closePath();
      const gGeom = new THREE.ExtrudeGeometry(gable, { depth: rw, bevelEnabled: false });
      gGeom.translate(0, 0, -rw * 0.5);
      gGeom.rotateY(Math.PI / 2);
      const pRoof = new THREE.Mesh(gGeom, roofMats[idx % roofMats.length]);
      pRoof.position.set(cx, gY + h, cz);
      pRoof.rotation.y = -bestAng;
      pRoof.castShadow = true;
      pRoof.receiveShadow = true;
      scene.add(pRoof);
    }
  });

  // Cozy Ontario residential infill houses & Main Street storefronts with overhanging eaves!
  const houseSpecs = [
    ['#9e5241', '#cfc2ae'], ['#cbb994', '#a89a7a'], ['#d7d2c6', '#9e9788'],
    ['#8d9aa0', '#c0c7ca'], ['#b57351', '#d6c8b6'], ['#7d887a', '#b6beb4'],
  ];
  const houseWallMats = houseSpecs.map(([b, m]) => {
    const { map, emissiveMap } = makeBrickFacade(b, m, 2, 3, false);
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffcc7a, emissiveIntensity: 0.05, roughness: 0.85 });
    wallMatsWithEmissive.push(mat);
    return mat;
  });

  const awningMat = new THREE.MeshStandardMaterial({ color: 0x2a5746, roughness: 0.8 });
  const rng = mulberry32(43731);

  for (const r of osmData.roads) {
    if (!['residential', 'primary', 'secondary', 'tertiary'].includes(r.t)) continue;
    const isMain = r.t === 'primary' || r.t === 'secondary';
    const offset = isMain ? 18.5 : 14.5;
    const step = isMain ? 24 : 28;

    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x1, z1] = r.pts[i], [x2, z2] = r.pts[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < step) continue;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      const angle = Math.atan2(dx, dz);

      for (let t = 14; t < len - 14; t += step) {
        for (const side of [-1, 1]) {
          if (rng() > (isMain ? 0.62 : 0.56)) continue;
          const bx = x1 + ux * t + nx * offset * side;
          const bz = z1 + uz * t + nz * offset * side;
          if (Math.abs(bx) > 1820 || Math.abs(bz) > 1650) continue;
          if (isNearOccupied(bx, bz, 15.5, occupied) || isInsideAnyPark(bx, bz) || isNearRiver(bx, bz, 18) || isNearRoad(bx, bz)) continue;
          occupied.push({ x: bx, z: bz, r: 10 });

          const g = new THREE.Group();
          const bw = isMain ? 9.4 + rng() * 3.8 : 8.2 + rng() * 3.2;
          const bd = isMain ? 10.2 + rng() * 2.8 : 9.2 + rng() * 2.8;
          const bh = isMain ? 7.6 + rng() * 2.8 : 5.0 + rng() * 2.0;

          const body = new THREE.Mesh(
            new THREE.BoxGeometry(bw, bh, bd),
            isMain ? wallMats[Math.floor(rng() * wallMats.length)] : houseWallMats[Math.floor(rng() * houseWallMats.length)]
          );
          body.position.y = bh / 2;
          body.castShadow = body.receiveShadow = true;
          g.add(body);

          const rMat = roofMats[Math.floor(rng() * roofMats.length)];
          if (isMain) {
            const parapet = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.9, bd + 0.5), rMat);
            parapet.position.y = bh + 0.45;
            g.add(parapet);
            // Main street fabric awning facing the road
            const awning = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.85, 0.25, 1.8), awningMat);
            awning.position.set(0, 3.1, side > 0 ? -bd / 2 - 0.85 : bd / 2 + 0.85);
            awning.rotation.x = side > 0 ? 0.25 : -0.25;
            g.add(awning);
          } else {
            // Proper gable prism roof with overhanging eaves
            const gable = new THREE.Shape();
            gable.moveTo(-bw * 0.58, 0);
            gable.lineTo(0, 3.2);
            gable.lineTo(bw * 0.58, 0);
            gable.closePath();
            const rGeom = new THREE.ExtrudeGeometry(gable, { depth: bd + 1.0, bevelEnabled: false });
            rGeom.translate(0, 0, -(bd + 1.0) / 2);
            const roof = new THREE.Mesh(rGeom, rMat);
            roof.position.y = bh - 0.05;
            roof.castShadow = true;
            g.add(roof);
          }
          g.position.set(bx, getTerrainHeight(bx, bz) - 0.35, bz);
          g.rotation.y = angle;
          scene.add(g);
        }
      }
    }
  }
}

function addRibbon(pts, width, y, mat, isWater) {
  // Subdivide every segment ~every 8m so ribbons hug the NRCan 1m LiDAR terrain curve smoothly!
  const dense = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(len / 8.0));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      dense.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
    }
  }
  if (pts.length) dense.push(pts[pts.length - 1]);

  const half = width * 0.5;
  const positions = [], uvs = [], indices = [];
  let vIdx = 0;
  for (let i = 0; i < dense.length - 1; i++) {
    const [x1, z1] = dense[i], [x2, z2] = dense[i + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const nx = (-dz / len) * half, nz = (dx / len) * half;
    const y1a = getTerrainHeight(x1 + nx, z1 + nz) + y;
    const y1b = getTerrainHeight(x1 - nx, z1 - nz) + y;
    const y2a = getTerrainHeight(x2 + nx, z2 + nz) + y;
    const y2b = getTerrainHeight(x2 - nx, z2 - nz) + y;
    positions.push(x1 + nx, y1a, z1 + nz, x1 - nx, y1b, z1 - nz, x2 + nx, y2a, z2 + nz, x2 - nx, y2b, z2 - nz);
    uvs.push(0, 0, 1, 0, 0, len / 12, 1, len / 12);
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    vIdx += 4;
  }
  if (!positions.length) return;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = !isWater;
  scene.add(mesh);
  return mesh;
}

/* ---------------- Bespoke Hero Landmarks ---------------- */
function buildHeroLandmarks() {
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xddd4c2, roughness: 0.8 });
  const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0xc8beaa, roughness: 0.78 });
  const redSpec = makeBrickFacade('#8d3d30', '#d0c4b0', 3, 4, false);
  const redBrickMat = new THREE.MeshStandardMaterial({ map: redSpec.map, emissiveMap: redSpec.emissiveMap, emissive: 0xffcc7a, emissiveIntensity: 0.05, roughness: 0.8 });
  const creamSpec = makeBrickFacade('#d9ccb0', '#b8ab92', 2, 4, false);
  const creamBrickMat = new THREE.MeshStandardMaterial({ map: creamSpec.map, emissiveMap: creamSpec.emissiveMap, emissive: 0xffcc7a, emissiveIntensity: 0.05, roughness: 0.8 });
  wallMatsWithEmissive.push(redBrickMat, creamBrickMat);
  const slateMat = new THREE.MeshStandardMaterial({ map: makeShingleTexture('#3d4a54'), roughness: 0.78 });
  const warmWoodMat = new THREE.MeshStandardMaterial({ color: 0x7b5537, roughness: 0.84 });
  snowRoofMats.push(slateMat);

  // Load real Blender 5.2 GLB architectural hero landmarks!
  const gltfLoader = new GLTFLoader();
  const placeHeroGLB = (url, x, z, rotY, scale = 1.0) => {
    gltfLoader.load(url, (gltf) => {
      const root = gltf.scene;
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      root.position.set(x, getTerrainHeight(x, z) - 0.12, z);
      root.rotation.y = rotY;
      root.scale.setScalar(scale);
      scene.add(root);
    }, undefined, (err) => console.warn(`Could not load ${url}:`, err));
  };

  // Listowel's real historic downtown street grid is rotated ~29.4° (measured directly from OSM building footprints!)
  const GRID_RAD = 29.4 * Math.PI / 180; // ~0.513 rad

  // 1. 1907 Listowel Carnegie Library (260 Main St W) — Blender 5.2 GLB, aligned to real 29.4° grid
  placeHeroGLB('./models/carnegie-library.glb', -198, -54, -GRID_RAD, 1.0);
  // Rotary Millennium Garden memorial obelisk & flowerbed in front of Carnegie Library
  {
    const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.85, 4.6, 4), stoneMat);
    obelisk.position.set(-184, getTerrainHeight(-184, -32) + 2.2, -32); obelisk.castShadow = true;
    scene.add(obelisk);
    const flowerBed = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.6, 0.42, 20), new THREE.MeshStandardMaterial({ color: 0xbf5b5e, roughness: 0.9 }));
    flowerBed.position.set(-184, getTerrainHeight(-184, -32) + 0.15, -32);
    scene.add(flowerBed);
  }

  // 2. Christ Church Anglican (1896, 295 Main St W) — Blender 5.2 GLB, aligned to real 29.4° grid
  placeHeroGLB('./models/christ-church.glb', -145, -102, -GRID_RAD, 1.0);

  // 3. Knox Presbyterian (measured OSM: 44.2x32.9m, NRCan 1m LiDAR eave=11.76m ridge=15.80m) — Blender 5.2 GLB
  placeHeroGLB('./models/knox-presbyterian.glb', -112.1, -218.7, -GRID_RAD, 1.0);
  // 4. Trinity United (measured OSM: 28.2x37.7m, NRCan 1m LiDAR eave=8.53m ridge=14.22m) — Blender 5.2 GLB
  placeHeroGLB('./models/trinity-united.glb', -197.9, -272.1, -GRID_RAD, 1.0);

  // 5. North Perth Municipal Office (measured OSM: 57.8x33.8m at 164.1,-221.6) — Blender 5.2 GLB
  placeHeroGLB('./models/municipal-office.glb', 164.1, -221.6, -GRID_RAD, 1.0);

  // 6. Capitol Twin Theatre (1890, 120 Wallace Ave N) — aligned exactly with recessed marquee at -2.033 rad, zero overlap with Royal LePage
  placeHeroGLB('./models/capitol-twin.glb', 15.5, 3.8, -2.033, 1.0);

  // 7. Listowel Park Amphitheatre (742, -182) — Blender 5.2 GLB
  placeHeroGLB('./models/amphitheatre.glb', 742, -182, 2.1, 1.0);

  // 7b. Original 1890s Victorian Main Street storefront block (4 attached heritage units, Blender 5.2 GLB)
  placeHeroGLB('./models/main-street-block.glb', -52.0, 23.4, -GRID_RAD, 1.0);

  // 7c. Real Pixel 10 Pro Listowel storefront facades (your own original photos!)
  buildRealPhotoStorefronts();

  // 7d. Custom octagonal stone-and-timber Park Gazebo (matched to real Listowel Pixel 10 Pro photo!)
  buildListowelGazebo(705, -155);

  // 8. Heritage streetlamps + potted planters along Main St & Wallace Ave
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1c2a24, metalness: 0.65, roughness: 0.38 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd07a, emissiveIntensity: 0.25 });
  lampGlowMats.push(bulbMat);
  for (const [lx, lz] of [
    [-16, -16], [16, -16], [-16, 16], [16, 16],
    [-46, -14], [46, -14], [-46, 14], [46, 14],
    [-12, -52], [12, -52], [-12, 52], [12, 52],
    [-176, -30], [-192, -16], [700, -150], [728, -164],
  ]) {
    const lg = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 5.4, 8), postMat);
    post.position.set(0, 2.7, 0); post.castShadow = true; lg.add(post);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bulbMat);
    globe.position.set(0, 5.6, 0); lg.add(globe);
    lg.position.set(lx, 0, lz);
    scene.add(lg);
    streetLampGroups.push(lg);
  }
}

function buildRealPhotoStorefronts() {
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(MAX_ANISO, renderer.capabilities.getMaxAnisotropy());
  const loadTex = (url) => {
    const tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };
  const makeLitSignMat = (url, em = 0.24) => {
    const tex = loadTex(url);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xfff4e0),
      emissiveIntensity: em,
      roughness: 0.42,
      metalness: 0.05,
    });
  };
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d5c,
    roughness: 0.08,
    metalness: 0.55,
    transparent: true,
    opacity: 0.62,
  });
  const darkIntMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.95 });
  const warmIntMat = new THREE.MeshStandardMaterial({
    color: 0x3b3328,
    emissive: 0xffd292,
    emissiveIntensity: 0.16,
    roughness: 0.9,
  });
  const frameBlack = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.45, metalness: 0.65 });
  const alumMat = new THREE.MeshStandardMaterial({ color: 0xcbd0d4, roughness: 0.3, metalness: 0.8 });
  const roofDark = new THREE.MeshStandardMaterial({ color: 0x45474a, roughness: 0.92 });
  const makeRibbedMat = (hex) => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = hex; ctx.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 8) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 0, 2, 128);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 2, 0, 2, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 2);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.65, metalness: 0.25 });
  };
  const makeNeonMat = (text, bg, fg) => {
    const c = document.createElement('canvas'); c.width = 192; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 192, 96);
    ctx.strokeStyle = '#38c8ff'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 176, 80);
    ctx.fillStyle = fg; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 96, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.85, roughness: 0.2 });
  };
  const makeMarqueeStripMat = (line1, line2) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e9e7e0'; ctx.fillRect(0, 0, 512, 160);
    ctx.fillStyle = '#1f2622'; ctx.fillRect(0, 0, 512, 6); ctx.fillRect(0, 154, 512, 6);
    ctx.fillStyle = '#2d4739'; ctx.fillRect(0, 77, 512, 5);
    ctx.fillStyle = '#222826'; ctx.font = 'bold 48px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(line1, 256, 56);
    ctx.fillStyle = '#2a5d42'; ctx.fillText(line2, 256, 132);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0xfff4d6), emissiveIntensity: 0.35, roughness: 0.45 });
  };

  // =========================================================================
  // 1. CAPITOL TWIN CINEMA (120 Wallace Ave N — true 3D recessed entrance,
  //    protruding backlit marquee canopy & 2 illuminated real poster boxes!)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getTerrainHeight(12.0, 1.8);
    const ribMat = makeRibbedMat('#7a7866');
    const faceZ = 11.24; // exact outer front face of capitol-twin.glb (Z extends to +11.2!)

    // Ribbed aluminum ground-floor surround wall framing the recessed entry bay
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 4.3, 0.55), ribMat);
    leftWall.position.set(-2.9, 2.15, faceZ);
    leftWall.castShadow = true; leftWall.receiveShadow = true;
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.3, 0.55), ribMat);
    rightWall.position.set(4.5, 2.15, faceZ);
    rightWall.castShadow = true; rightWall.receiveShadow = true;
    const headerWall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.0, 0.55), ribMat);
    headerWall.position.set(0, 3.8, faceZ);
    g.add(leftWall, rightWall, headerWall);

    // Deeply recessed double-glass entry vestibule (0.95m deep!)
    const lobbyBack = new THREE.Mesh(new THREE.BoxGeometry(3.3, 3.3, 0.12), warmIntMat);
    lobbyBack.position.set(1.6, 1.65, faceZ - 0.92);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.3, 0.95), ribMat);
    sideL.position.set(0.02, 1.65, faceZ - 0.48);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.3, 0.95), ribMat);
    sideR.position.set(3.18, 1.65, faceZ - 0.48);
    const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 2.7), glassMat);
    doorGlass.position.set(1.6, 1.45, faceZ - 0.65);
    const doorFrameC = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.8, 0.08), alumMat);
    doorFrameC.position.set(1.6, 1.45, faceZ - 0.62);
    const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.8, 0.08), alumMat);
    doorFrameL.position.set(0.15, 1.45, faceZ - 0.62);
    const doorFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.8, 0.08), alumMat);
    doorFrameR.position.set(3.05, 1.45, faceZ - 0.62);
    const barL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), alumMat);
    barL.position.set(0.95, 1.05, faceZ - 0.56);
    const barR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), alumMat);
    barR.position.set(2.25, 1.05, faceZ - 0.56);
    g.add(lobbyBack, sideL, sideR, doorGlass, doorFrameC, doorFrameL, doorFrameR, barL, barR);

    // 2 Real 3D Protruding Backlit Movie Poster Lightboxes (real Pixel 10 Pro posters!)
    const addPosterBox = (url, px) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.68, 2.48, 0.24), frameBlack);
      box.position.set(px, 1.98, faceZ + 0.34);
      box.castShadow = true;
      const art = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 2.22), makeLitSignMat(url, 0.28));
      art.position.set(px, 1.98, faceZ + 0.47);
      g.add(box, art);
    };
    addPosterBox('./textures/facades/capitol-poster-1.jpg', -4.2);
    addPosterBox('./textures/facades/capitol-poster-2.jpg', -1.85);

    // Protruding 3D Backlit Marquee Canopy projecting 2.1m over the sidewalk!
    const marqueeBox = new THREE.Mesh(new THREE.BoxGeometry(11.8, 1.55, 2.15), frameBlack);
    marqueeBox.position.set(0, 4.95, faceZ + 1.05);
    marqueeBox.castShadow = true; marqueeBox.receiveShadow = true;
    const marqueeCap = new THREE.Mesh(new THREE.BoxGeometry(12.1, 0.20, 2.35), alumMat);
    marqueeCap.position.set(0, 5.80, faceZ + 1.08);
    // Centerpiece real CAPITOL TWIN CINEMA sign
    const centerSign = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 1.42), makeLitSignMat('./textures/facades/capitol-sign.jpg', 0.42));
    centerSign.position.set(0, 4.95, faceZ + 2.14);
    // Left & right white letter boards
    const leftBoard = new THREE.Mesh(new THREE.PlaneGeometry(4.35, 1.32), makeMarqueeStripMat('GIFT CARDS', 'FREE PASS'));
    leftBoard.position.set(-3.62, 4.95, faceZ + 2.14);
    const rightBoard = new THREE.Mesh(new THREE.PlaneGeometry(4.35, 1.32), makeMarqueeStripMat('FOCKER IN-LAW', 'HEXED · NOW'));
    rightBoard.position.set(3.62, 4.95, faceZ + 2.14);
    g.add(marqueeBox, marqueeCap, centerSign, leftBoard, rightBoard);

    // Warm recessed soffit downlight pucks under the marquee
    const puckMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffcf78, emissiveIntensity: 0.9 });
    lampGlowMats.push(puckMat);
    for (const px of [-4.2, -1.5, 1.6, 4.2]) {
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10), puckMat);
      puck.position.set(px, 4.16, faceZ + 1.05);
      g.add(puck);
    }

    g.position.set(15.5, gy, 3.8);
    g.rotation.y = -2.033;
    scene.add(g);
  }

  // =========================================================================
  // 2. ROYAL LEPAGE RCR REALTY (132 Wallace Ave N — true 3D recessed window
  //    with glowing property listing cards, heritage left arch & clean sign!)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getTerrainHeight(16.5, -12.0);
    const w = 10.6, h = 6.6, d = 11.2, fz = d * 0.5;
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.80 });
    const charMat = new THREE.MeshStandardMaterial({ color: 0x4b4f54, roughness: 0.85 });
    const core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d - 0.8), whiteMat);
    core.position.set(0, h * 0.5 - 0.5, -0.4);
    core.castShadow = true; core.receiveShadow = true;
    g.add(core);

    // Left dark charcoal bay (adjacent heritage arched entry)
    const leftBay = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.2, 0.85), charMat);
    leftBay.position.set(-3.6, 2.0, fz - 0.42);
    const leftDoorBack = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.45), darkIntMat);
    leftDoorBack.position.set(-4.1, 1.25, fz - 0.12);
    const leftDoorGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.25), glassMat);
    leftDoorGlass.position.set(-4.1, 1.25, fz - 0.04);
    const openBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.24), makeNeonMat('OPEN', '#1f3f88', '#ffffff'));
    openBadge.position.set(-4.1, 1.38, fz + 0.02);
    g.add(leftBay, leftDoorBack, leftDoorGlass, openBadge);

    // Right white pilasters & stepped window bulkhead
    const pilL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.2, 0.72), whiteMat);
    pilL.position.set(-1.6, 2.0, fz - 0.25);
    const pilR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.2, 0.72), whiteMat);
    pilR.position.set(5.02, 2.0, fz - 0.25);
    const bulk = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.92, 0.72), whiteMat);
    bulk.position.set(1.7, 0.32, fz - 0.25);
    g.add(pilL, pilR, bulk);

    // Recessed glass real estate window bay + 12 illuminated listing cards!
    const winBack = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 2.95), warmIntMat);
    winBack.position.set(1.7, 2.25, fz - 0.56);
    const cardMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, emissive: 0xfff0d0, emissiveIntensity: 0.48, roughness: 0.3 });
    g.add(winBack);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.62), cardMat);
        card.position.set(-0.2 + col * 1.15, 1.48 + row * 0.76, fz - 0.48);
        g.add(card);
      }
    }
    const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 2.95), glassMat);
    winGlass.position.set(1.7, 2.25, fz - 0.14);
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.0, 0.12), alumMat);
    mull.position.set(1.7, 2.25, fz - 0.12);
    g.add(winGlass, mull);

    // Protruding real Royal LePage fascia sign box (clean, no SUV hood!)
    const signBack = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.75, 0.48), whiteMat);
    signBack.position.set(1.7, 4.75, fz + 0.18);
    signBack.castShadow = true;
    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 1.58), makeLitSignMat('./textures/facades/royal-lepage-sign.jpg', 0.25));
    signFace.position.set(1.7, 4.75, fz + 0.43);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.5), roofDark);
    cornice.position.set(0, h - 0.25, -0.2);
    cornice.castShadow = true;
    g.add(signBack, signFace, cornice);

    g.position.set(16.5, gy, -12.0);
    g.rotation.y = -2.033;
    scene.add(g);
  }

  // =========================================================================
  // 3. TOWN & COUNTRY DECORATING (148 Wallace Ave N — tan brick pilasters,
  //    1.4m deep recessed doorway, yellow door, neon OPEN sign, TRUE 3D
  //    curved red Benjamin Moore canopy awning & 2nd-floor white balcony!)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getTerrainHeight(27.2, -33.5);
    const w = 10.8, h = 6.9, d = 11.2, fz = d * 0.5;
    const brickMat = new THREE.MeshStandardMaterial({ color: 0xbda788, roughness: 0.90 });
    const yellowDoorMat = new THREE.MeshStandardMaterial({ color: 0xc8b56b, roughness: 0.62 });
    const trimWhite = new THREE.MeshStandardMaterial({ color: 0xefede6, roughness: 0.78 });
    const awningRed = new THREE.MeshStandardMaterial({ color: 0xb64c40, roughness: 0.48, metalness: 0.08 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d - 1.4), brickMat);
    body.position.set(0, h * 0.5 - 0.5, -0.7);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);

    // 4 Protruding 3D Tan Brick Pilasters framing recessed bays & center alcove
    for (const px of [-4.95, -1.65, 1.35, 4.95]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.88, 3.6, 1.42), brickMat);
      pil.position.set(px, 1.65, fz - 0.71);
      pil.castShadow = true; pil.receiveShadow = true;
      g.add(pil);
    }
    // Lower brick bulkheads under display windows
    const bulkL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 1.35), brickMat);
    bulkL.position.set(-3.3, 0.35, fz - 0.68);
    const bulkR = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.95, 1.35), brickMat);
    bulkR.position.set(3.15, 0.35, fz - 0.68);
    g.add(bulkL, bulkR);

    // Deeply recessed center entry alcove (1.4m deep!) with real yellow door & transom glass
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.25, 0.14), yellowDoorMat);
    door.position.set(-0.15, 1.12, fz - 1.32);
    const doorWin1 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.65), glassMat);
    doorWin1.position.set(-0.36, 1.55, fz - 1.24);
    const doorWin2 = doorWin1.clone(); doorWin2.position.x = 0.06;
    const transom = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.42), glassMat);
    transom.position.set(-0.15, 2.52, fz - 1.30);
    g.add(door, doorWin1, doorWin2, transom);

    // Left & right recessed display windows + glowing neon OPEN sign!
    const winLBack = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.05), warmIntMat);
    winLBack.position.set(-3.3, 1.88, fz - 1.12);
    const winLGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.05), glassMat);
    winLGlass.position.set(-3.3, 1.88, fz - 0.36);
    const winRBack = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.05), warmIntMat);
    winRBack.position.set(3.15, 1.88, fz - 1.12);
    const winRGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.05), glassMat);
    winRGlass.position.set(3.15, 1.88, fz - 0.36);
    const neonOpen = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.42), makeNeonMat('OPEN', '#2a1614', '#ff5b3b'));
    neonOpen.position.set(2.45, 2.05, fz - 0.28);
    g.add(winLBack, winLGlass, winRBack, winRGlass, neonOpen);

    // True 3D Curved Bullnose Red Awning Canopy projecting 1.9m over the sidewalk!
    const awningTop = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, w + 0.15, 16, 1, false, 0, Math.PI * 0.5), awningRed);
    awningTop.rotation.z = Math.PI / 2;
    awningTop.position.set(0, 3.05, fz + 0.92);
    awningTop.scale.set(1.0, 1.0, 1.15);
    awningTop.castShadow = true; awningTop.receiveShadow = true;
    const awningSlab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.15, 0.95, 1.05), awningRed);
    awningSlab.position.set(0, 3.52, fz + 0.42);
    awningSlab.castShadow = true;
    const awningFace = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.05, 1.48), makeLitSignMat('./textures/facades/tc-awning-face.jpg', 0.18));
    awningFace.position.set(0, 3.45, fz + 1.95);
    awningFace.rotation.x = -0.14;
    g.add(awningTop, awningSlab, awningFace);

    // Upper 2nd-floor white trim band & balcony railing (matching your real frame_008 photo!)
    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.34, 1.65), trimWhite);
    trimBand.position.set(0, 4.35, fz - 0.45);
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.14), trimWhite);
    railTop.position.set(0, 5.42, fz + 0.22);
    g.add(trimBand, railTop);
    for (let bx = -5.0; bx <= 5.0; bx += 0.55) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.98, 0.08), trimWhite);
      bal.position.set(bx, 4.92, fz + 0.22);
      g.add(bal);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.3), roofDark);
    cornice.position.set(0, h - 0.25, -0.35);
    g.add(cornice);

    g.position.set(27.2, gy, -33.5);
    g.rotation.y = -2.033;
    scene.add(g);
  }

  // =========================================================================
  // 4. SHOPPERS DRUG MART (exact real OSM location 112.7, -112.2 — single location!)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getTerrainHeight(112.7, -112.2);
    const w = 24.0, h = 7.8, d = 16.0, fz = d * 0.5;
    const stuccoMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ae, roughness: 0.88 });
    const maroonMat = new THREE.MeshStandardMaterial({ color: 0x6f3c3e, roughness: 0.72 });
    const capLight = new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.78 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stuccoMat);
    body.position.set(0, h * 0.5 - 0.5, 0);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);

    // Protruding maroon fascia band (0.85m proud) carrying crisp real Shoppers sign
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 2.35, 0.85), maroonMat);
    fascia.position.set(0, 5.75, fz + 0.38);
    fascia.castShadow = true;
    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 2.2), makeLitSignMat('./textures/facades/shoppers-sign.jpg', 0.26));
    signFace.position.set(-2.5, 5.75, fz + 0.82);
    const parapetCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.42, 1.15), capLight);
    parapetCap.position.set(0, 7.12, fz + 0.35);
    g.add(fascia, signFace, parapetCap);

    // Corner architectural tower accent on right wing
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 8.9, 3.8), stuccoMat);
    tower.position.set(w * 0.5 - 1.9, 4.0, fz - 1.2);
    tower.castShadow = true;
    const towerBand = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.48, 4.1), maroonMat);
    towerBand.position.set(w * 0.5 - 1.9, 8.1, fz - 1.2);
    g.add(tower, towerBand);

    // 4 Deeply recessed display window bays + gooseneck canopy lights
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd27a, emissiveIntensity: 0.7 });
    lampGlowMats.push(lampMat);
    for (const wx of [-8.4, -3.2, 2.0, 7.2]) {
      const recess = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.95), warmIntMat);
      recess.position.set(wx, 1.95, fz - 0.02);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.95), glassMat);
      gl.position.set(wx, 1.95, fz + 0.08);
      const mV = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.0, 0.14), alumMat);
      mV.position.set(wx, 1.95, fz + 0.12);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.22, 0.42), capLight);
      sill.position.set(wx, 0.42, fz + 0.16);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.52), alumMat);
      hood.position.set(wx, 3.85, fz + 0.34);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lampMat);
      bulb.position.set(wx, 3.74, fz + 0.42);
      g.add(recess, gl, mV, sill, hood, bulb);
    }

    g.position.set(112.7, gy, -112.2);
    g.rotation.y = -GRID_RAD;
    scene.add(g);
  }

  console.log('[Hero Storefronts 3D] Built 4 true 3D recessed storefronts with real Pixel 10 Pro signage & posters!');
}

function buildListowelGazebo(gx, gz) {
  // Custom octagonal dry-stack stone & heavy-timber gazebo matched to real Listowel Pixel 10 Pro photo
  const g = new THREE.Group();
  const gy = getTerrainHeight(gx, gz);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xbcb19b, roughness: 0.94 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xcfc6b5, roughness: 0.88 });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x6f685f, roughness: 0.90 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: makeShingleTexture('#4e5154'),
    roughness: 0.88,
  });
  const plaqueMat = new THREE.MeshStandardMaterial({ color: 0x6c5e42, metalness: 0.72, roughness: 0.35 });
  const sides = 6;
  const radius = 4.6;

  // Paved octagonal concrete floor with deep foundation skirt so gazebo never floats on Memorial Park slope
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.35, radius + 0.52, 1.55, sides), capMat);
  floor.position.y = -0.52;
  floor.receiveShadow = true;
  g.add(floor);

  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const px = Math.cos(a) * radius;
    const pz = Math.sin(a) * radius;
    // Heavy chamfered timber post
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.0, 0.32), timberMat);
    post.position.set(px, 2.55, pz);
    post.rotation.y = -a;
    post.castShadow = true;
    g.add(post);

    // Leave front & back entrance bays open; build dry-stack limestone knee walls on the other 4 bays
    if (i !== 0 && i !== 3) {
      const aNext = ((i + 1) / sides) * Math.PI * 2;
      const mx = (px + Math.cos(aNext) * radius) * 0.5;
      const mz = (pz + Math.sin(aNext) * radius) * 0.5;
      const bayAngle = Math.atan2(Math.sin(aNext) - Math.sin(a), Math.cos(aNext) - Math.cos(a));
      const bayLen = 2 * radius * Math.sin(Math.PI / sides);

      const wall = new THREE.Mesh(new THREE.BoxGeometry(bayLen + 0.25, 1.15, 0.52), stoneMat);
      wall.position.set(mx, 0.72, mz);
      wall.rotation.y = -bayAngle;
      wall.castShadow = true;
      wall.receiveShadow = true;
      g.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(bayLen + 0.38, 0.14, 0.66), capMat);
      cap.position.set(mx, 1.34, mz);
      cap.rotation.y = -bayAngle;
      cap.castShadow = true;
      g.add(cap);

      // Bronze dedication plaque on one front-facing limestone wall
      if (i === 1) {
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.05), plaqueMat);
        plaque.position.set(mx, 0.82, mz + 0.28);
        plaque.rotation.y = -bayAngle;
        g.add(plaque);
      }
    }
  }

  // Timber ring beam & deep overhanging hexagonal shingle roof
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.28, radius + 0.28, 0.42, sides), timberMat);
  beam.position.y = 4.05;
  beam.castShadow = true;
  g.add(beam);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(radius + 1.15, 2.35, sides), roofMat);
  roof.position.y = 5.42;
  roof.rotation.y = Math.PI / sides;
  roof.castShadow = true;
  roof.receiveShadow = true;
  snowRoofMats.push(roofMat);
  g.add(roof);

  // Warm hanging center lantern
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffc864, emissiveIntensity: 0.45 });
  lampGlowMats.push(lanternMat);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), lanternMat);
  lantern.position.y = 3.65;
  g.add(lantern);

  g.position.set(gx, gy, gz);
  g.rotation.y = -GRID_RAD;
  scene.add(g);
}

function addChurch(x, z, rotY, wallMat, roofMat, spireH) {
  const g = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(14, 9.5, 24), wallMat);
  nave.position.y = 4.75; nave.castShadow = nave.receiveShadow = true;
  g.add(nave);

  const gable = new THREE.Shape();
  gable.moveTo(-7.6, 0); gable.lineTo(0, 5.8); gable.lineTo(7.6, 0); gable.closePath();
  const rGeom = new THREE.ExtrudeGeometry(gable, { depth: 25, bevelEnabled: false });
  rGeom.translate(0, 0, -12.5);
  const roof = new THREE.Mesh(rGeom, roofMat);
  roof.position.y = 9.4; roof.castShadow = true;
  g.add(roof);

  const tower = new THREE.Mesh(new THREE.BoxGeometry(6.2, 13.5, 6.2), wallMat);
  tower.position.set(0, 6.75, 11.2); tower.castShadow = true;
  g.add(tower);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.1, spireH - 12, 4), roofMat);
  spire.rotation.y = Math.PI / 4;
  spire.position.set(0, 13.5 + (spireH - 12) / 2, 11.2); spire.castShadow = true;
  g.add(spire);

  g.position.set(x, getTerrainHeight(x, z) - 0.15, z); g.rotation.y = rotY;
  scene.add(g);
}

/* ---------------- Downtown Street Details (Crosswalks, Parked Cars, Benches, Planters, Signs) ---------------- */
function buildStreetDetails() {
  // Build real 3D concrete & steel bridges everywhere an OSM road crosses the Middle Maitland River (r.br === 1)!
  const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.88, side: THREE.DoubleSide });
  const bridgeRailMat = new THREE.MeshStandardMaterial({ color: 0xc2bcb0, roughness: 0.82 });
  const bridgeSteelMat = new THREE.MeshStandardMaterial({ color: 0x3b4850, metalness: 0.65, roughness: 0.35 });
  let bridgeCount = 0;
  for (const r of osmData.roads) {
    if (!r.br) continue;
    if (!['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'footway', 'path', 'cycleway'].includes(r.t)) continue;
    const bw = r.t === 'primary' ? 14.5 : r.t === 'secondary' ? 12.2 : r.t === 'tertiary' ? 9.6 : r.t === 'residential' ? 7.8 : 4.2;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x1, z1] = r.pts[i], [x2, z2] = r.pts[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 3) continue;
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      const my = Math.max(getTerrainHeight(x1, z1), getTerrainHeight(x2, z2), getTerrainHeight(mx, mz)) + 0.58;
      const ang = Math.atan2(dx, dz);
      const bg = new THREE.Group();
      // Thick concrete bridge deck slab
      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.72, len + 2.0), bridgeDeckMat);
      deck.position.y = -0.18; deck.castShadow = deck.receiveShadow = true;
      bg.add(deck);
      // Left & right raised concrete curbs / parapets + steel guardrails
      for (const sx of [-bw / 2 + 0.35, bw / 2 - 0.35]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, len + 2.0), bridgeRailMat);
        curb.position.set(sx, 0.52, 0); curb.castShadow = true;
        bg.add(curb);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, len + 2.2), bridgeSteelMat);
        rail.position.set(sx, 1.25, 0);
        bg.add(rail);
        for (let p = -len / 2; p <= len / 2 + 0.1; p += Math.max(3.5, len / 4)) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.45, 0.16), bridgeSteelMat);
          post.position.set(sx, 1.05, p);
          bg.add(post);
        }
      }
      // Two concrete bridge piers descending below water level
      for (const sx of [-bw / 2 + 1.1, bw / 2 - 1.1]) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 5.5, 8), bridgeRailMat);
        pier.position.set(sx, -2.9, 0);
        bg.add(pier);
      }
      bg.position.set(mx, my, mz);
      bg.rotation.y = ang;
      scene.add(bg);
      bridgeCount++;
    }
  }
  console.log(`Built ${bridgeCount} real 3D Listowel bridge spans over Middle Maitland River.`);

  // Crisp painted crosswalks aligned to Listowel's REAL 29.4° street grid at Main St & Wallace Ave!
  const GRID_RAD = 29.4 * Math.PI / 180;
  const stripeMat = new THREE.MeshBasicMaterial({
    color: 0xf4f2e8, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
  });
  const cwOffsets = [
    { u: 0, v: -11.5, rot: 0 },
    { u: 0, v: 11.5, rot: 0 },
    { u: -11.5, v: 0, rot: Math.PI / 2 },
    { u: 11.5, v: 0, rot: Math.PI / 2 },
  ];
  const cu = Math.cos(GRID_RAD), su = Math.sin(GRID_RAD);
  for (const cw of cwOffsets) {
    const cx = cw.u * cu - cw.v * su;
    const cz = cw.u * su + cw.v * cu;
    const cg = new THREE.Group();
    for (let i = -3; i <= 3; i++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 3.6), stripeMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(i * 1.25, 0.0, 0);
      cg.add(bar);
    }
    cg.position.set(cx, getTerrainHeight(cx, cz) + 0.29, cz);
    cg.rotation.y = -GRID_RAD + cw.rot;
    scene.add(cg);
  }

  // Park benches & flower planter boxes along Main St, Rotary Millennium Garden & Memorial Park
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4a2d, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1d2622, metalness: 0.72, roughness: 0.35 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.96 });
  const bloomCols = [0xd65b6e, 0xe8a838, 0xd8d0dc, 0xb83c48];
  const shadowTex = makeContactShadowTexture();
  const makeSh = (r) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.09;
    return m;
  };

  const benchCoords = [
    [-19, -15, 0], [19, -15, 0], [-19, 15, Math.PI], [19, 15, Math.PI],
    [-188, -28, 0.4], [-174, -36, 0.4], [715, -162, 1.4], [728, -172, 1.4],
  ];
  for (const [bx, bz, rot] of benchCoords) {
    const bg = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.56), woodMat);
    seat.position.y = 0.48; seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 0.1), woodMat);
    back.position.set(0, 0.82, -0.24); back.rotation.x = -0.15; back.castShadow = true;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.56), ironMat);
    legL.position.set(-0.88, 0.24, 0);
    const legR = legL.clone(); legR.position.x = 0.88;
    bg.add(seat, back, legL, legR);
    bg.position.set(bx, 0.08, bz); bg.rotation.y = rot;
    scene.add(bg);
    parkBenchGroups.push(bg);
  }

  // Flower planters
  const planterCoords = [
    [-14, -14], [14, -14], [-14, 14], [14, 14],
    [-34, -11], [34, -11], [-34, 11], [34, 11],
    [-182, -24], [-196, -34], [696, -156], [732, -168],
  ];
  planterCoords.forEach(([px, pz], idx) => {
    const pg = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 1.4), ironMat);
    box.position.y = 0.36; box.castShadow = true;
    const soil = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 1.22), soilMat);
    soil.position.y = 0.7;
    pg.add(box, soil);
    const bMat = new THREE.MeshStandardMaterial({ color: bloomCols[idx % bloomCols.length], roughness: 0.85 });
    for (let k = 0; k < 5; k++) {
      const f = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24 + (k % 2) * 0.06, 0), bMat);
      f.position.set((k % 3 - 1) * 0.32, 0.92, (Math.floor(k / 3) - 0.5) * 0.32);
      pg.add(f);
    }
    pg.position.set(px, 0.08, pz);
    scene.add(pg);
  });

  // Glossy parked cars snapped directly to REAL Main St & Wallace Ave OSM road segments & curb angles!
  const parkedCols = [0x8b2e2a, 0xd8dce0, 0x264860, 0x3b4d42, 0x5c5e62, 0x9c8256, 0x2b3036];
  const glassM = new THREE.MeshStandardMaterial({ color: 0x19252d, roughness: 0.08, metalness: 0.85 });
  const tireM = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.9 });
  const alloyM = new THREE.MeshStandardMaterial({ color: 0xd0d8de, metalness: 0.88, roughness: 0.18 });
  const curbRoads = osmData.roads.filter(r => (r.t === 'primary' || r.t === 'secondary') && r.pts.length >= 2);
  let pCount = 0;
  for (const r of curbRoads) {
    if (pCount >= 14) break;
    for (let i = 0; i < r.pts.length - 1 && pCount < 14; i++) {
      const [x1, z1] = r.pts[i], [x2, z2] = r.pts[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 28) continue;
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      if (Math.hypot(mx, mz) < 28 || Math.hypot(mx, mz) > 260) continue;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      const side = pCount % 2 === 0 ? 1 : -1;
      const curbOff = r.t === 'primary' ? 3.9 : 3.2;
      const px = mx + nx * curbOff * side, pz = mz + nz * curbOff * side;
      const rot = Math.atan2(dx, dz) + (side > 0 ? 0 : Math.PI);

      const cg = new THREE.Group();
      const paint = new THREE.MeshStandardMaterial({ color: parkedCols[pCount % parkedCols.length], metalness: 0.68, roughness: 0.22 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 4.0), paint);
      body.position.y = 0.72; body.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.62, 2.05), glassM);
      cabin.position.set(0, 1.38, 0.12); cabin.castShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.11, 1.9), paint);
      roof.position.set(0, 1.72, 0.12);
      cg.add(makeSh(2.1), body, cabin, roof);
      for (const [wx, wz] of [[-0.92, -1.22], [0.92, -1.22], [-0.92, 1.22], [0.92, 1.22]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14), tireM);
        w.rotation.z = Math.PI / 2; w.position.set(wx, 0.36, wz);
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.26, 8), alloyM);
        h.rotation.z = Math.PI / 2; h.position.set(wx, 0.36, wz);
        cg.add(w, h);
      }
      cg.position.set(px, getTerrainHeight(px, pz) + 0.22, pz);
      cg.rotation.y = rot;
      scene.add(cg);
      parkedCarGroups.push(cg);
      pCount++;
    }
  }

  // Real 3D Ontario Traffic Lights & Green Street-Name Blades at Main St & Wallace Ave (29.4° grid!)
  // Mast arms span ACROSS the street they are named for; yellow backplates & visors face approaching traffic cleanly.
  const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x262d2b, metalness: 0.72, roughness: 0.35 });
  const sigBoxMat = new THREE.MeshStandardMaterial({ color: 0x1e2122, roughness: 0.6 });
  const backplateMat = new THREE.MeshStandardMaterial({ color: 0xe8b923, roughness: 0.48, metalness: 0.1 });
  const nsRed = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const nsAmb = new THREE.MeshBasicMaterial({ color: 0x222528 });
  const nsGrn = new THREE.MeshBasicMaterial({ color: 0x222528 });
  const ewRed = new THREE.MeshBasicMaterial({ color: 0x222528 });
  const ewAmb = new THREE.MeshBasicMaterial({ color: 0x222528 });
  const ewGrn = new THREE.MeshBasicMaterial({ color: 0x34c759 });
  liveSignalState = { nsRed, nsAmb, nsGrn, ewRed, ewAmb, ewGrn };

  const sigCorners = [
    // NW corner: arm crosses Wallace Ave N (+u), head faces South (+v) toward Northbound Wallace Ave S traffic
    { u: -8.6, v: -8.6, rot: 0, st: 'WALLACE AVE N', phase: 'NS' },
    // NE corner: arm crosses Main St E (+v), head faces West (-u) toward Eastbound Main St W traffic
    { u: 8.6, v: -8.6, rot: -Math.PI / 2, st: 'MAIN ST E', phase: 'EW' },
    // SW corner: arm crosses Main St W (-v), head faces East (+u) toward Westbound Main St E traffic
    { u: -8.6, v: 8.6, rot: Math.PI / 2, st: 'MAIN ST W', phase: 'EW' },
    // SE corner: arm crosses Wallace Ave S (-u), head faces North (-v) toward Southbound Wallace Ave N traffic
    { u: 8.6, v: 8.6, rot: Math.PI, st: 'WALLACE AVE S', phase: 'NS' },
  ];
  for (const sc of sigCorners) {
    const sx = sc.u * cu - sc.v * su;
    const sz = sc.u * su + sc.v * cu;
    const tg = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.21, 6.8, 8), sigPoleMat);
    pole.position.y = 3.4; pole.castShadow = true; tg.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.17, 0.17), sigPoleMat);
    arm.position.set(2.8, 6.5, 0); tg.add(arm);

    const rMat = sc.phase === 'NS' ? nsRed : ewRed;
    const aMat = sc.phase === 'NS' ? nsAmb : ewAmb;
    const gMat = sc.phase === 'NS' ? nsGrn : ewGrn;

    // Yellow-bordered Ontario mast-arm signal head facing +Z (straight at oncoming lane)
    const addSignalHead = (hx, hy, hz, scale = 1.0) => {
      const hg = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.76 * scale, 1.66 * scale, 0.08 * scale), backplateMat);
      plate.position.z = 0.04 * scale;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 1.38 * scale, 0.34 * scale), sigBoxMat);
      box.position.z = -0.05 * scale;
      hg.add(plate, box);
      for (const [ly, lMat] of [[0.38, rMat], [0.0, aMat], [-0.38, gMat]]) {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.125 * scale, 10, 8), lMat);
        lens.position.set(0, ly * scale, 0.11 * scale);
        // Dark sun visor hood projecting forward so facing direction is unmistakable
        const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.14 * scale, 0.22 * scale, 10, 1, true, -Math.PI * 0.6, Math.PI * 1.2), sigBoxMat);
        visor.rotation.x = Math.PI / 2;
        visor.position.set(0, ly * scale + 0.02 * scale, 0.20 * scale);
        hg.add(lens, visor);
      }
      hg.position.set(hx, hy, hz);
      tg.add(hg);
    };
    addSignalHead(4.8, 5.82, 0.16, 1.05);
    addSignalHead(0.0, 4.35, 0.26, 0.72); // secondary lower near-eye pole head

    // Green Ontario street-name blade mounted on mast arm (matches exact road it spans!)
    const { tex: stTex, aspect: stAsp } = makeSignTexture(sc.st, '#006837', '#ffffff');
    const blade = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(3.6, 0.56 * stAsp), 0.56),
      new THREE.MeshBasicMaterial({ map: stTex, side: THREE.DoubleSide })
    );
    blade.position.set(2.3, 6.88, 0.12);
    tg.add(blade);
    tg.position.set(sx, getTerrainHeight(sx, sz) + 0.1, sz);
    tg.rotation.y = -GRID_RAD + sc.rot;
    scene.add(tg);
  }

  // Rooftop HVAC units on large commercial flat roofs for crisp aerial realism
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0xa4a9ad, metalness: 0.45, roughness: 0.55 });
  for (const b of osmData.buildings) {
    if (b.rs !== 'flat' || (b.h || 0) < 4) continue;
    const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length;
    const cz = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length;
    const span = Math.max(...b.pts.map(p => Math.hypot(p[0] - cx, p[1] - cz)));
    if (span < 18) continue;
    const u = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.35, 2.5), hvacMat);
    u.position.set(cx, getTerrainHeight(cx, cz) + (b.h || 6) + 0.7, cz);
    u.castShadow = true;
    scene.add(u);
  }

  // REAL, ACCURATE Listowel signage automatically generated for EVERY named OSM business, bank, church, school & civic building!
  const pickBrandColors = (name, cat) => {
    const n = name.toLowerCase();
    if (n.includes('cibc')) return ['#a81c2e', '#ffffff'];
    if (n.includes('bmo')) return ['#0075be', '#ffffff'];
    if (n.includes('rbc')) return ['#0051a5', '#ffd200'];
    if (n.includes('td')) return ['#008a00', '#ffffff'];
    if (n.includes('scotia')) return ['#ec111a', '#ffffff'];
    if (n.includes('shoppers')) return ['#c8102e', '#ffffff'];
    if (n.includes('dollarama')) return ['#007a33', '#ffd200'];
    if (n.includes('walmart')) return ['#0071ce', '#ffc220'];
    if (n.includes('zehrs')) return ['#c8102e', '#ffffff'];
    if (n.includes('canadian tire')) return ['#c8102e', '#ffffff'];
    if (n.includes('tim hortons')) return ['#8b1e24', '#f5ebd6'];
    if (n.includes('mcdonald')) return ['#b81c1c', '#ffcc00'];
    if (n.includes('kfc')) return ['#a3080c', '#ffffff'];
    if (n.includes('subway')) return ['#008c15', '#ffd200'];
    if (n.includes('municipal')) return ['#1c3a30', '#d9edcd'];
    if (n.includes('library')) return ['#1e352d', '#f3ead2'];
    if (n.includes('hospital')) return ['#1e4d6b', '#ffffff'];
    if (n.includes('ldss') || (cat || '').includes('school')) return ['#2a3b52', '#f2e8d4'];
    if ((cat || '').includes('worship') || n.includes('church')) return ['#2f3236', '#ede4d2'];
    if ((cat || '').includes('restaurant') || (cat || '').includes('cafe') || (cat || '').includes('fast_food')) return ['#3c251c', '#f5e4c2'];
    return ['#1e332b', '#e8f0e2'];
  };

  const placedSignKeys = new Set();
  const findNearestStreetPoint = (sx, sz) => {
    let bestD = Infinity, bestX = sx, bestZ = sz + 1;
    for (const r of osmData.roads) {
      if (!['primary', 'secondary', 'tertiary', 'residential'].includes(r.t)) continue;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [x1, z1] = r.pts[i], [x2, z2] = r.pts[i + 1];
        const dx = x2 - x1, dz = z2 - z1;
        const lenSq = dx * dx + dz * dz;
        const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((sx - x1) * dx + (sz - z1) * dz) / lenSq)) : 0;
        const cx = x1 + t * dx, cz = z1 + t * dz;
        const d = Math.hypot(cx - sx, cz - sz);
        if (d < bestD) { bestD = d; bestX = cx; bestZ = cz; }
      }
    }
    return { x: bestX, z: bestZ };
  };

  const addRealSign = (label, sx, sy, sz, cat = '') => {
    const k = label.toLowerCase();
    if (!label || placedSignKeys.has(k)) return;
    placedSignKeys.add(k);
    const [bg, fg] = pickBrandColors(label, cat);
    const { tex, aspect } = makeSignTexture(label.toUpperCase(), bg, fg);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
    const gy = getTerrainHeight(sx, sz);
    // Sit cleanly above actual NRCan 1m LiDAR ridge height so signs never clip into roofs
    let roofTop = sy;
    for (const b of osmData.buildings) {
      const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length;
      const cz = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length;
      if (Math.hypot(sx - cx, sz - cz) < 22) {
        roofTop = Math.max(roofTop, (b.hr || b.h || 7) + 1.6);
      }
    }
    const height = 3.2;
    const width = Math.min(34.0, height * aspect);
    // Aim the front face straight toward the nearest real OSM street!
    const st = findNearestStreetPoint(sx, sz);
    const faceStreetYaw = Math.atan2(st.x - sx, st.z - sz);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    sm.position.set(sx, gy + roofTop + 1.8, sz);
    sm.rotation.y = faceStreetYaw;
    scene.add(sm);
    const smBack = sm.clone();
    smBack.rotation.y = faceStreetYaw + Math.PI;
    scene.add(smBack);
    // Steel rooftop support post grounding every billboard cleanly to the roof
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 6), ironMat);
    post.position.set(sx, gy + roofTop - 0.3, sz);
    scene.add(post);
  };

  // All original rooftop pole billboards (addRealSign) removed per user request.
  // Load ALL verified real Main St (W/E) & Wallace Ave (N/S) businesses (both odd & even sides!)
  // Clean architectural signage: NO logos, ZERO truncation, stacked neatly for multi-tenant plazas, always facing the street!
  fetch('./data/main-wallace-businesses.json')
    .then(r => (r.ok ? r.json() : []))
    .then(list => {
      if (!Array.isArray(list)) return;
      const catStyle = {
        bank:    ['#183148', '#f6f2e8'],
        food:    ['#4a231b', '#f8ebd0'],
        retail:  ['#1d3d32', '#f0f5ea'],
        grocery: ['#1f4b32', '#f4f7ec'],
        health:  ['#1f4254', '#eef5f8'],
        civic:   ['#24352c', '#e6f0de'],
        worship: ['#32323a', '#f2ead9'],
        auto:    ['#2b2f36', '#f2e8cf'],
        office:  ['#252c36', '#f0f2f5'],
        service: ['#2e3338', '#ecebe4'],
      };
      const makeArchSignTex = (name, num, bg, fg) => {
        const c = document.createElement('canvas');
        const tmp = c.getContext('2d');
        const title = name.toUpperCase();
        const sub = `#${num}`;
        tmp.font = 'bold 54px Inter, sans-serif';
        const tw = Math.ceil(tmp.measureText(title).width);
        c.width = Math.max(420, tw + 110);
        c.height = 128;
        const ctx = c.getContext('2d');
        // Clean heritage matte plate with crisp inner hairline border (NO logos!)
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.strokeStyle = 'rgba(255,248,230,0.65)';
        ctx.lineWidth = 4;
        ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
        // Street number tag pill on left
        ctx.fillStyle = 'rgba(255,248,230,0.16)';
        ctx.fillRect(18, 20, 74, 88);
        ctx.fillStyle = fg;
        ctx.font = '600 26px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sub, 55, 65);
        // Full untruncated business name
        ctx.font = 'bold 50px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(title, 108, 66);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        return { tex, aspect: c.width / c.height };
      };

      const signGroup = new THREE.Group();
      scene.add(signGroup);
      const ironPostMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, metalness: 0.72, roughness: 0.35 });
      const skipDupes = new Set(['capitol twin cinema', 'royal lepage rcr realty', 'town & country decorating', 'shoppers drug mart', 'christ anglican church', 'north perch library', 'municipality of north perth']);

      let placed = 0;
      for (const b of list) {
        const lk = (b.name || '').toLowerCase();
        if (!lk || placedSignKeys.has(lk) || skipDupes.has(lk)) continue;
        // Skip partial duplicate matches against already-placed hero signs
        if (lk.includes('shoppers drug mart') || lk.includes('capitol twin') || lk.includes('carnegie')) continue;
        placedSignKeys.add(lk);

        const [bg, fg] = catStyle[b.cat] || ['#1e332b', '#eef2ea'];
        const { tex, aspect } = makeArchSignTex(b.name, b.n, bg, fg);
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.06, side: THREE.DoubleSide });

        // Use exact street-side normal (fx, fz) so both odd & even sides face cleanly across the road!
        let faceYaw;
        if (typeof b.fx === 'number' && typeof b.fz === 'number') {
          faceYaw = Math.atan2(b.fx, b.fz);
        } else {
          const st = findNearestStreetPoint(b.x, b.z);
          faceYaw = Math.atan2(st.x - b.x, st.z - b.z);
        }
        const gy = getTerrainHeight(b.x, b.z);
        const h = 0.68;
        const w = Math.min(4.8, Math.max(2.1, h * aspect));
        const baseY = (typeof b.wy === 'number' ? b.wy : 3.85);
        const yBase = gy + baseY + (b.slot || 0) * 0.86;

        // Clean flush wall-mounted architectural fascia sign (0.24m proud of real building face!)
        const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), [ironPostMat, ironPostMat, ironPostMat, ironPostMat, mat, mat]);
        panel.position.set(b.x, yBase, b.z);
        panel.rotation.y = faceYaw;
        panel.castShadow = true;
        signGroup.add(panel);

        // Only add a ground stanchion post for the 1 non-wall-snapped sign
        if (!b.wall && (b.slot || 0) === 0) {
          const postH = baseY + 0.2;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, postH, 6), ironPostMat);
          post.position.set(b.x, gy + postH * 0.5, b.z);
          signGroup.add(post);
        }
        placed++;
      }
      console.log(`[Main & Wallace Signage] Placed ${placed} crisp untruncated street-facing signs across both sides (zero logos, old rooftop signs removed)!`);
    })
    .catch(err => {
      console.warn('[Main & Wallace Signage] Failed to load JSON:', err);
    });
}

function makeLeafClusterTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  // Subtle dark twigs radiating from center-bottom
  ctx.strokeStyle = 'rgba(65, 48, 34, 0.9)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 7; i++) {
    const ang = -Math.PI * 0.85 + (i / 6) * Math.PI * 0.7;
    ctx.beginPath();
    ctx.moveTo(256, 420);
    ctx.lineTo(256 + Math.cos(ang) * 190, 320 + Math.sin(ang) * 170);
    ctx.stroke();
  }
  // Hundreds of individual crisp overlapping leaves for dappled canopy silhouette
  for (let i = 0; i < 420; i++) {
    const r = Math.pow(Math.random(), 0.58) * 215;
    const a = Math.random() * Math.PI * 2;
    const lx = 256 + Math.cos(a) * r;
    const ly = 256 + Math.sin(a) * r * 0.92;
    const lw = 14 + Math.random() * 16;
    const lh = 9 + Math.random() * 11;
    const shade = 165 + Math.floor(Math.random() * 88);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(Math.random() * Math.PI);
    ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePineBoughTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(56, 42, 30, 0.95)';
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(256, 495); ctx.lineTo(256, 40); ctx.stroke();
  // Layered conifer needle fans narrowing upward
  for (let row = 0; row < 12; row++) {
    const y = 70 + row * 34;
    const spread = 38 + row * 19;
    for (let k = 0; k < 28; k++) {
      const fx = 256 + (Math.random() - 0.5) * spread * 2;
      const fy = y + (Math.random() - 0.5) * 26;
      const shade = 140 + Math.floor(Math.random() * 110);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate((fx < 256 ? -0.4 : 0.4) + (Math.random() - 0.5) * 0.4);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22 + Math.random() * 14, 6 + Math.random() * 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarkTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#534132';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 3 + Math.random() * 4, 18 + Math.random() * 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMicroGrainBump() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const v = 90 + Math.floor(Math.random() * 90);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(95, 76);
  return tex;
}

/* ---------------- Organic Multi-Tier Trees (Alpha-Cutout Leafy Cards!) ---------------- */
function buildTreesAndProps() {
  const barkTex = makeBarkTexture();
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.12, roughness: 0.96 });
  const leafTex = makeLeafClusterTexture();
  const pineTex = makePineBoughTexture();
  foliageMats = SEASON_META.Summer.foliage.map(c => new THREE.MeshStandardMaterial({
    map: leafTex,
    color: c,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
  }));
  const pineMat = new THREE.MeshStandardMaterial({
    map: pineTex,
    color: 0x3b6637,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  foliageMats.push(pineMat);

  const rng = mulberry32(80952);
  const coords = [];
  const canPlaceTree = (x, z) => {
    if (isNearRoad(x, z)) return false;
    if (isInWater(x, z)) return false;
    if (isInsideAnyBuilding(x, z)) return false;
    return true;
  };
  for (let i = 0; i < 240; i++) {
    const x = 580 + rng() * 290, z = -290 + rng() * 260;
    if (Math.hypot(x - 742, z + 182) < 28) continue;
    if (!canPlaceTree(x, z)) continue;
    coords.push([x, z, 0.95 + rng() * 0.72]);
    if (coords.length >= 165) break;
  }
  let attempts = 0;
  while (coords.length < 560 && attempts < 2200) {
    attempts++;
    const x = -1750 + rng() * 3500, z = -1550 + rng() * 3100;
    if (Math.abs(x) < 38 && Math.abs(z) < 38) continue;
    if (!canPlaceTree(x, z)) continue;
    coords.push([x, z, 0.85 + rng() * 0.72]);
  }
  for (const [x, z] of [[-170, -25], [-168, -44], [-212, -26], [-218, -50], [-14, -22], [18, 22]]) {
    if (canPlaceTree(x, z)) coords.push([x, z, 1.05]);
  }

  for (let i = 0; i < coords.length; i++) {
    const [x, z, s] = coords[i];
    const g = new THREE.Group();
    if (i % 4 === 0) {
      // Crossed alpha-cutout conifer pine cards
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.34 * s, 3.2 * s, 6), trunkMat);
      trunk.position.y = 1.6 * s; trunk.castShadow = true;
      g.add(trunk);
      const pw = 6.2 * s, ph = 9.8 * s;
      for (const ry of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), pineMat);
        card.position.y = ph * 0.48 + 0.6 * s;
        card.rotation.y = ry;
        card.castShadow = true;
        g.add(card);
      }
    } else {
      // Bark trunk + crossed/layered leafy maple/oak branch cluster cards!
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.38 * s, 4.4 * s, 7), trunkMat);
      trunk.position.y = 2.2 * s; trunk.castShadow = true;
      g.add(trunk);
      const mat = foliageMats[i % 4];
      const cw = 6.8 * s, ch = 6.4 * s;
      for (const [ry, oy, tilt] of [
        [0, 5.6, 0.08], [Math.PI / 3, 5.9, -0.06], [(2 * Math.PI) / 3, 5.4, 0.07], [Math.PI / 6, 6.8, 0.35],
      ]) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), mat);
        card.position.y = oy * s;
        card.rotation.set(tilt, ry, 0);
        card.castShadow = true;
        g.add(card);
      }
    }
    g.position.set(x, getTerrainHeight(x, z) - 0.12, z);
    treeGroups.push(g);
    scene.add(g);
  }
}

/* ---------------- Upgraded Characters & Vehicles ---------------- */
function buildCharactersAndVehicles() {
  const shadowTex = makeContactShadowTexture();
  const makeShadow = (rad) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.03;
    return m;
  };

  // Player Walker (smooth rounded capsule/cylinder limbs + backpack!)
  playerGroup = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x22405a, roughness: 0.68 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1b2128, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6be9a, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.85 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.86 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.44, 6, 12), coatMat);
  torso.position.y = 1.24; torso.scale.set(1.05, 1, 0.72); torso.castShadow = true;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.18), packMat);
  pack.position.set(0, 1.28, 0.24);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), skinMat);
  head.position.y = 1.88; head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hair.position.set(0, 1.91, 0.02);
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.52, 4, 8), pantsMat);
  legL.position.set(-0.14, 0.44, 0); legL.castShadow = true;
  const legR = legL.clone(); legR.position.x = 0.14;
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 4, 8), coatMat);
  armL.position.set(-0.36, 1.18, 0);
  const armR = armL.clone(); armR.position.x = 0.36;
  playerGroup.add(makeShadow(0.75), torso, pack, head, hair, legL, legR, armL, armR);
  playerParts = { legL, legR, armL, armR };
  scene.add(playerGroup);

  // Golden Retriever Dog companion
  dogGroup = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0xc9944e, roughness: 0.85 });
  const earMat = new THREE.MeshStandardMaterial({ color: 0xb07c3c, roughness: 0.88 });
  const dBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.46, 5, 10), furMat);
  dBody.rotation.x = Math.PI / 2; dBody.position.y = 0.44; dBody.castShadow = true;
  const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), furMat);
  dHead.position.set(0, 0.62, -0.36);
  const dSnout = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.16), furMat);
  dSnout.position.set(0, 0.58, -0.5);
  const earL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.1), earMat);
  earL.position.set(-0.15, 0.58, -0.34);
  const earR = earL.clone(); earR.position.x = 0.15;
  const dTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.28, 3, 6), furMat);
  dTail.position.set(0, 0.58, 0.44); dTail.rotation.x = 0.7;
  const dLegs = [];
  for (const [lx, lz] of [[-0.11, -0.24], [0.11, -0.24], [-0.11, 0.24], [0.11, 0.24]]) {
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.22, 3, 6), furMat);
    l.position.set(lx, 0.18, lz); dogGroup.add(l); dLegs.push(l);
  }
  dogGroup.add(makeShadow(0.55), dBody, dHead, dSnout, earL, earR, dTail);
  dogParts = { tail: dTail, legs: dLegs };
  scene.add(dogGroup);

  // Bicycle
  bikeGroup = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b7d65, metalness: 0.5, roughness: 0.35 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.85 });
  const wheelF = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 22), wheelMat);
  wheelF.rotation.y = Math.PI / 2; wheelF.position.set(0, 0.45, -0.68);
  const wheelR = wheelF.clone(); wheelR.position.z = 0.68;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.35, 8), frameMat);
  bar.rotation.x = Math.PI / 2; bar.position.set(0, 0.9, 0);
  const steer = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8), frameMat);
  steer.rotation.z = Math.PI / 2; steer.position.set(0, 1.15, -0.58);
  bikeGroup.add(makeShadow(0.95), wheelF, wheelR, bar, steer);
  bikeGroup.visible = false;
  scene.add(bikeGroup);

  // Sleek Touring Car with alloy wheel hubs & metallic paint
  carGroup = new THREE.Group();
  const carPaint = new THREE.MeshStandardMaterial({ color: 0x264c5c, metalness: 0.65, roughness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2832, roughness: 0.08, metalness: 0.78 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.9 });
  const alloyMat = new THREE.MeshStandardMaterial({ color: 0xcad2d8, metalness: 0.85, roughness: 0.2 });
  const headLightMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe49e, emissiveIntensity: 0.45 });
  const tailLightMat = new THREE.MeshStandardMaterial({ color: 0xd93832, emissive: 0xaa221e, emissiveIntensity: 0.6 });
  headlightMats.push(headLightMat);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.78, 4.45), carPaint);
  chassis.position.y = 0.76; chassis.castShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.66, 2.3), glassMat);
  cabin.position.set(0, 1.44, 0.16); cabin.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 2.1), carPaint);
  roof.position.set(0, 1.8, 0.16);
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.1), headLightMat);
  hlL.position.set(-0.68, 0.82, -2.23);
  const hlR = hlL.clone(); hlR.position.x = 0.68;
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.1), tailLightMat);
  tlL.position.set(-0.68, 0.86, 2.23);
  const tlR = tlL.clone(); tlR.position.x = 0.68;
  carGroup.add(makeShadow(2.4), chassis, cabin, roof, hlL, hlR, tlL, tlR);
  for (const [wx, wz] of [[-1.02, -1.35], [1.02, -1.35], [-1.02, 1.35], [1.02, 1.35]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 16), tireMat);
    w.rotation.z = Math.PI / 2; w.position.set(wx, 0.38, wz);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10), alloyMat);
    hub.rotation.z = Math.PI / 2; hub.position.set(wx, 0.38, wz);
    carGroup.add(w, hub);
  }
  carGroup.visible = false;
  scene.add(carGroup);
}

/* ---------------- Ambient Life ---------------- */
function buildAmbientLife() {
  const npcColors = [0xc25444, 0x3b6e8c, 0x5c804e, 0xd4a448, 0x70567d];
  const routes = [
    { x1: -110, z1: -12, x2: 110, z2: -12, speed: 1.8 },
    { x1: -10, z1: -140, x2: -10, z2: 110, speed: 1.6 },
    { x1: -195, z1: -28, x2: -135, z2: -72, speed: 1.5 },
    { x1: 680, z1: -140, x2: 760, z2: -175, speed: 1.7 },
  ];
  for (let i = 0; i < 12; i++) {
    const rt = routes[i % routes.length];
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.65, 4, 8), new THREE.MeshStandardMaterial({ color: npcColors[i % npcColors.length] }));
    b.position.y = 0.85; b.castShadow = true;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe6be9a }));
    h.position.y = 1.62; g.add(b, h);
    scene.add(g);
    npcList.push({ g, rt, t: (i * 0.23) % 1, dir: i % 2 === 0 ? 1 : -1 });
  }

  // Ambient traffic cars STRICTLY on wide primary/secondary OSM road corridors (zero building clipping!)
  const trafficColors = [0x9e3f3b, 0xd6d3c9, 0x45637a, 0x4a574f, 0x7c7b78];
  const drivePaths = osmData.roads
    .filter(r => (r.t === 'primary' || r.t === 'secondary') && r.pts.length >= 2)
    .map(r => {
      const cum = [0];
      for (let i = 0; i < r.pts.length - 1; i++) {
        cum.push(cum[i] + Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]));
      }
      return { pts: r.pts, cum, total: cum[cum.length - 1], w: r.t === 'primary' ? 1.7 : 1.35 };
    })
    .filter(p => p.total >= 140)
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  for (let i = 0; i < Math.min(10, drivePaths.length); i++) {
    const path = drivePaths[i % drivePaths.length];
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.76, 3.9), new THREE.MeshStandardMaterial({ color: trafficColors[i % trafficColors.length], metalness: 0.55, roughness: 0.3 }));
    body.position.y = 0.72; body.castShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.58, 1.9), new THREE.MeshStandardMaterial({ color: 0x202d35, metalness: 0.7, roughness: 0.15 }));
    top.position.set(0, 1.34, 0.14); g.add(body, top);
    scene.add(g);
    trafficList.push({ g, path, dist: (i * 53) % path.total, dir: i % 2 === 0 ? 1 : -1, speed: 9.5 + (i % 3) * 1.8 });
  }

  const birdMat = new THREE.MeshBasicMaterial({ color: 0x242c2a, side: THREE.DoubleSide });
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group();
    const wL = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.34), birdMat);
    wL.position.x = -0.55; wL.rotation.x = Math.PI / 2;
    const wR = wL.clone(); wR.position.x = 0.55;
    g.add(wL, wR); scene.add(g);
    birdList.push({ g, wL, wR, ang: (i / 14) * Math.PI * 2, rad: 95 + (i % 5) * 48, cx: i % 2 === 0 ? 700 : 0, cz: i % 2 === 0 ? -155 : 0, h: 48 + (i % 4) * 14, sp: 0.16 + (i % 3) * 0.05 });
  }
  loadMeshyVehicles();
}

// Upgrade boxy parked & moving traffic cars with real Meshy Pro PBR GLB vehicles once loaded!
function loadMeshyVehicles() {
  const vehicleLoader = new GLTFLoader();
  const urls = [
    './models/pickup-truck.glb',
    './models/sedan.glb',
    './models/suv.glb',
    './models/tractor.glb',
  ];
  const templates = [];
  let loadedCount = 0;

  const swapGroup = (group, template) => {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    const clone = template.clone(true);
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    group.add(clone);
  };

  urls.forEach((url, idx) => {
    vehicleLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
        templates[idx] = root;
        loadedCount++;
        const avail = templates.slice(0, 3).filter(Boolean);
        // Swap player Drive mode vehicle to the real Meshy pickup truck (rotate 180° so nose faces -Z forward!)
        if (idx === 0 && carGroup) {
          swapGroup(carGroup, root);
          const truckChild = carGroup.children[carGroup.children.length - 1];
          if (truckChild) truckChild.rotation.y = Math.PI;
        }
        if (avail.length > 0) {
          parkedCarGroups.forEach((cg, i) => {
            const tpl = templates[i % 3] || avail[i % avail.length];
            swapGroup(cg, tpl);
          });
          trafficList.forEach((item, i) => {
            // Put the green farm tractor cruising on route #0!
            if (i === 0 && templates[3]) {
              swapGroup(item.g, templates[3]);
              item.speed = 5.6;
            } else {
              const tpl = templates[(i + 1) % 3] || avail[i % avail.length];
              swapGroup(item.g, tpl);
            }
          });
        }
        console.log(`[Meshy] Loaded vehicle ${url} (${loadedCount}/${urls.length})`);
      },
      undefined,
      (err) => console.warn(`[Meshy] Could not load ${url}:`, err)
    );
  });

  // Load Meshy Pro PBR streetlamps, park benches, and downtown pedestrians!
  const swapPropSet = (url, groups, keepTopBulb = false) => {
    vehicleLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
        groups.forEach((g) => {
          const target = g.g ? g.g : g;
          const bulb = keepTopBulb ? target.children.find((ch) => ch.geometry?.type === 'SphereGeometry') : null;
          while (target.children.length > 0) target.remove(target.children[0]);
          const clone = root.clone(true);
          clone.traverse((c) => {
            if (c.isMesh) {
              c.castShadow = true;
              c.receiveShadow = true;
            }
          });
          target.add(clone);
          if (bulb) {
            bulb.position.set(0, 3.85, 0);
            bulb.scale.setScalar(0.55);
            target.add(bulb);
          }
        });
        console.log(`[Meshy] Upgraded ${groups.length} instances with ${url}`);
      },
      undefined,
      (err) => console.warn(`[Meshy] Could not load ${url}:`, err)
    );
  };

  swapPropSet('./models/streetlamp.glb', streetLampGroups, true);
  swapPropSet('./models/park-bench.glb', parkBenchGroups, false);

  // Load Meshy auto-rigged walking pedestrian with real skeletal AnimationMixer!
  vehicleLoader.load(
    './models/pedestrian-walk.glb',
    (gltf) => {
      const root = gltf.scene;
      const walkClip = gltf.animations && gltf.animations[0];
      root.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
        }
      });
      npcList.forEach((n, idx) => {
        const target = n.g;
        while (target.children.length > 0) target.remove(target.children[0]);
        const clone = SkeletonUtils.clone(root);
        clone.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
            c.frustumCulled = false;
          }
        });
        target.add(clone);
        clone.updateMatrixWorld(true);
        const npcBox = new THREE.Box3().setFromObject(clone);
        if (isFinite(npcBox.min.y)) clone.position.y -= npcBox.min.y;
        if (walkClip) {
          const mixer = new THREE.AnimationMixer(clone);
          const action = mixer.clipAction(walkClip);
          action.timeScale = 0.85 + (idx % 3) * 0.14;
          action.time = (idx * 0.37) % Math.max(0.1, walkClip.duration);
          action.play();
          n.mixer = mixer;
        }
      });
      // Upgrade the player's own walk avatar with the animated Meshy Pro pedestrian-walk.glb!
      if (playerGroup) {
        const oldShadow = playerGroup.children[0];
        while (playerGroup.children.length > 0) playerGroup.remove(playerGroup.children[0]);
        const pClone = SkeletonUtils.clone(root);
        pClone.rotation.y = Math.PI; // face forward away from the third-person camera
        pClone.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
            c.frustumCulled = false;
          }
        });
        if (oldShadow) playerGroup.add(oldShadow);
        playerGroup.add(pClone);
        pClone.updateMatrixWorld(true);
        const pBox = new THREE.Box3().setFromObject(pClone);
        if (isFinite(pBox.min.y)) pClone.position.y -= pBox.min.y;
        if (walkClip) {
          playerMixer = new THREE.AnimationMixer(pClone);
          playerWalkAction = playerMixer.clipAction(walkClip);
          playerWalkAction.timeScale = 1.0;
          playerWalkAction.play();
        }
        console.log('[Meshy] Upgraded player avatar with animated pedestrian-walk.glb!');
      }
      console.log(`[Meshy] Upgraded ${npcList.length} NPCs with animated pedestrian-walk.glb (clip=${walkClip?.name || 'none'})`);
    },
    undefined,
    (err) => console.warn('[Meshy] Could not load pedestrian-walk.glb:', err)
  );

  // Load Meshy Pro realistic Golden Retriever companion GLB!
  vehicleLoader.load(
    './models/golden-retriever.glb',
    (gltf) => {
      if (!dogGroup) return;
      const oldShadow = dogGroup.children[0];
      while (dogGroup.children.length > 0) dogGroup.remove(dogGroup.children[0]);
      const dogRoot = gltf.scene;
      dogRoot.rotation.y = Math.PI; // align nose forward with player walking direction
      dogRoot.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
        }
      });
      if (oldShadow) dogGroup.add(oldShadow);
      dogGroup.add(dogRoot);
      dogRoot.updateMatrixWorld(true);
      const dBox = new THREE.Box3().setFromObject(dogRoot);
      dogBaseY = isFinite(dBox.min.y) ? -dBox.min.y : 0;
      dogRoot.position.y = dogBaseY;
      dogMeshyModel = dogRoot;
      dogIsMeshy = true;
      console.log('[Meshy] Upgraded Golden Retriever companion with golden-retriever.glb!');
    },
    undefined,
    (err) => console.warn('[Meshy] Could not load golden-retriever.glb:', err)
  );

  // Load Meshy Pro realistic hybrid commuter bicycle GLB!
  vehicleLoader.load(
    './models/bicycle.glb',
    (gltf) => {
      if (!bikeGroup) return;
      const oldShadow = bikeGroup.children[0];
      while (bikeGroup.children.length > 0) bikeGroup.remove(bikeGroup.children[0]);
      const bikeRoot = gltf.scene;
      bikeRoot.rotation.y = Math.PI;
      bikeRoot.traverse((c) => {
        if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; }
      });
      if (oldShadow) bikeGroup.add(oldShadow);
      bikeGroup.add(bikeRoot);
      bikeRoot.updateMatrixWorld(true);
      const bBox = new THREE.Box3().setFromObject(bikeRoot);
      if (isFinite(bBox.min.y)) bikeRoot.position.y -= bBox.min.y;
      console.log('[Meshy] Upgraded bicycle with bicycle.glb!');
    },
    undefined,
    (err) => console.warn('[Meshy] Could not load bicycle.glb:', err)
  );

  // Load Meshy Pro Cessna 172-style airplane GLB for Fly mode!
  vehicleLoader.load(
    './models/cessna-plane.glb',
    (gltf) => {
      flyPlaneGroup = new THREE.Group();
      const planeRoot = gltf.scene;
      planeRoot.rotation.y = -Math.PI / 2; // nose is along -X, tail fin +X -> align nose to -Z forward!
      planeRoot.traverse((c) => {
        if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; }
      });
      flyPlaneGroup.add(planeRoot);
      flyPlaneGroup.visible = state.mode === 'fly';
      scene.add(flyPlaneGroup);
      console.log('[Meshy] Loaded Cessna 172 airplane for Fly mode!');
    },
    undefined,
    (err) => console.warn('[Meshy] Could not load cessna-plane.glb:', err)
  );
}

/* ---------------- Full OpenStreetMap Extras (Parking, Sports Pitches, Landuse, Rail, Stop Signs, Hydrants, Trees) ---------------- */
function loadOsmExtras() {
  fetch('./data/osm-extras.json')
    .then(r => (r.ok ? r.json() : null))
    .then(extras => {
      if (!extras) return;
      const g = new THREE.Group();
      scene.add(g);

      const polyY = (pts) => {
        let sx = 0, sz = 0;
        for (const p of pts) { sx += p[0]; sz += p[1]; }
        return getTerrainHeight(sx / pts.length, sz / pts.length);
      };

      const addFlatPoly = (pts, mat, lift) => {
        if (!pts || pts.length < 3) return;
        const shape = new THREE.Shape();
        shape.moveTo(pts[0][0], -pts[0][1]);
        for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
        shape.closePath();
        const geom = new THREE.ShapeGeometry(shape);
        geom.rotateX(-Math.PI / 2);
        const pos = geom.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), z = pos.getZ(i);
          pos.setY(i, getTerrainHeight(x, z) + lift);
        }
        geom.computeVertexNormals();
        const mesh = new THREE.Mesh(geom, mat);
        mesh.receiveShadow = true;
        g.add(mesh);
      };

      // Restore all 25 real OSM parking lots with world-scaled asphalt & crisp white stall stripes!
      const makeRealLotTex = () => {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#383d42';
        ctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 6500; i++) {
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
          ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
        }
        // Two double-loaded parking stall rows with drive aisle in center
        ctx.strokeStyle = 'rgba(242,240,228,0.78)';
        ctx.lineWidth = 5;
        for (let x = 0; x <= 512; x += 64) {
          ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x, 168); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x, 344); ctx.lineTo(x, 500); ctx.stroke();
        }
        ctx.beginPath(); ctx.moveTo(0, 168); ctx.lineTo(512, 168); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 344); ctx.lineTo(512, 344); ctx.stroke();
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        return tex;
      };
      const parkingMat = new THREE.MeshStandardMaterial({
        map: makeRealLotTex(),
        roughness: 0.88,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      for (const lot of (extras.parking || [])) {
        if (!lot.pts || lot.pts.length < 3) continue;
        const shape = new THREE.Shape();
        shape.moveTo(lot.pts[0][0], -lot.pts[0][1]);
        for (let i = 1; i < lot.pts.length; i++) shape.lineTo(lot.pts[i][0], -lot.pts[i][1]);
        shape.closePath();
        const geom = new THREE.ShapeGeometry(shape);
        geom.rotateX(-Math.PI / 2);
        const pos = geom.attributes.position;
        const uv = new Float32Array(pos.count * 2);
        const cg = Math.cos(GRID_RAD), sg = Math.sin(GRID_RAD);
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), z = pos.getZ(i);
          pos.setY(i, getTerrainHeight(x, z) + 0.22);
          // Rotate UVs by Listowel's 29.4° street grid so stall stripes sit dead square to streets & buildings!
          const rx = x * cg - z * sg;
          const rz = x * sg + z * cg;
          uv[i * 2] = rx / 22;
          uv[i * 2 + 1] = rz / 22;
        }
        geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geom.computeVertexNormals();
        const mesh = new THREE.Mesh(geom, parkingMat);
        mesh.receiveShadow = true;
        g.add(mesh);
      }

      // Raised swimming pool polygon
      const poolMat = new THREE.MeshStandardMaterial({ color: 0x3ea4cf, roughness: 0.12, metalness: 0.25, polygonOffset: true, polygonOffsetFactor: -3 });
      for (const p of (extras.pitches || [])) {
        if (p.t === 'swimming_pool') addFlatPoly(p.pts, poolMat, 0.28);
      }

      // 5. Instanced Real OSM Nodes: 355 Stop Signs, 256 Fire Hydrants, 20 Crossings!
      const nodes = extras.nodes || [];
      const stops = nodes.filter(n => n.t === 'stop');
      const hydrants = nodes.filter(n => n.t === 'fire_hydrant');
      const crossings = nodes.filter(n => n.t === 'crossing');

      const dummy = new THREE.Object3D();

      if (stops.length > 0) {
        const poleGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.2, 6);
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x8d959c, metalness: 0.65, roughness: 0.4 });
        const poleIM = new THREE.InstancedMesh(poleGeo, poleMat, stops.length);
        const sc = document.createElement('canvas'); sc.width = 128; sc.height = 128;
        const ctx = sc.getContext('2d');
        ctx.fillStyle = '#c81e1e';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
          const px = 64 + Math.cos(a) * 58, py = 64 + Math.sin(a) * 58;
          k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
        ctx.lineWidth = 6; ctx.strokeStyle = '#ffffff'; ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('STOP', 64, 65);
        const stopTex = new THREE.CanvasTexture(sc);
        stopTex.colorSpace = THREE.SRGBColorSpace;
        const signGeo = new THREE.PlaneGeometry(0.72, 0.72);
        const signMat = new THREE.MeshStandardMaterial({ map: stopTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
        const signIM = new THREE.InstancedMesh(signGeo, signMat, stops.length);

        // Helper: find nearest OSM road tangent & half-width so STOP signs sit on the curb/sidewalk, NEVER in the lane!
        const getCurbPlacement = (sx, sz) => {
          let bestD = Infinity, bestDx = Math.cos(-GRID_RAD), bestDz = Math.sin(-GRID_RAD), bestHalf = 4.2;
          const roads = (osmData && osmData.roads) ? osmData.roads : [];
          for (let ri = 0; ri < roads.length; ri++) {
            const r = roads[ri];
            const pts = r.pts;
            if (!pts || pts.length < 2) continue;
            const halfW = r.t === 'primary' ? 5.3 : r.t === 'secondary' ? 4.5 : r.t === 'tertiary' ? 4.1 : 3.3;
            for (let pi = 0; pi < pts.length - 1; pi++) {
              const ax = pts[pi][0], az = pts[pi][1];
              const bx = pts[pi + 1][0], bz = pts[pi + 1][1];
              const vx = bx - ax, vz = bz - az;
              const len2 = vx * vx + vz * vz;
              if (len2 < 0.01) continue;
              let t = ((sx - ax) * vx + (sz - az) * vz) / len2;
              t = Math.max(0, Math.min(1, t));
              const px = ax + vx * t, pz = az + vz * t;
              const d = Math.hypot(sx - px, sz - pz);
              if (d < bestD) {
                bestD = d;
                const len = Math.sqrt(len2);
                bestDx = vx / len;
                bestDz = vz / len;
                bestHalf = halfW;
              }
            }
          }
          // Right-hand curb perpendicular vector
          const nx = -bestDz, nz = bestDx;
          const offset = bestHalf + 1.35;
          return {
            x: sx + nx * offset,
            z: sz + nz * offset,
            yaw: Math.atan2(bestDx, bestDz),
          };
        };

        stops.forEach((n, i) => {
          const p = getCurbPlacement(n.x, n.z);
          const y = getTerrainHeight(p.x, p.z);
          dummy.position.set(p.x, y + 1.15, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          poleIM.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.x, y + 2.30, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.updateMatrix();
          signIM.setMatrixAt(i, dummy.matrix);
        });
        g.add(poleIM, signIM);
      }

      if (hydrants.length > 0) {
        const hydGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.85, 8);
        const hydMat = new THREE.MeshStandardMaterial({ color: 0xc82323, metalness: 0.35, roughness: 0.45 });
        const hydIM = new THREE.InstancedMesh(hydGeo, hydMat, hydrants.length);
        const capGeo = new THREE.SphereGeometry(0.17, 8, 6);
        const capMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 0.7, roughness: 0.3 });
        const capIM = new THREE.InstancedMesh(capGeo, capMat, hydrants.length);
        hydrants.forEach((n, i) => {
          const y = getTerrainHeight(n.x, n.z);
          dummy.position.set(n.x, y + 0.42, n.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          hydIM.setMatrixAt(i, dummy.matrix);
          dummy.position.set(n.x, y + 0.86, n.z);
          dummy.updateMatrix();
          capIM.setMatrixAt(i, dummy.matrix);
        });
        g.add(hydIM, capIM);
      }

      if (crossings.length > 0) {
        const cwMat = new THREE.MeshBasicMaterial({ color: 0xeef2f3, transparent: true, opacity: 0.85, depthWrite: false });
        for (const n of crossings) {
          const cg = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2), cwMat);
          cg.rotation.x = -Math.PI / 2;
          cg.rotation.z = -GRID_RAD;
          cg.position.set(n.x, getTerrainHeight(n.x, n.z) + 0.20, n.z);
          g.add(cg);
        }
      }

      // 6. 54 Exact Mapped OSM Trees (bark trunk + volumetric alpha-cutout leafy crown cards!)
      const trees = extras.trees || [];
      if (trees.length > 0) {
        const barkTex = makeBarkTexture();
        const trkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.2, 7);
        const trkMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0xffffff, roughness: 0.95 });
        const trkIM = new THREE.InstancedMesh(trkGeo, trkMat, trees.length);
        const crnGeo = buildLeafyCrownGeometry();
        const crnMat = new THREE.MeshStandardMaterial({
          map: makeLeafClusterTexture(),
          color: 0x4a7d3c,
          alphaTest: 0.34,
          side: THREE.DoubleSide,
          roughness: 0.86,
        });
        foliageMats.push(crnMat);
        const crnIM = new THREE.InstancedMesh(crnGeo, crnMat, trees.length);
        crnIM.castShadow = true;
        crnIM.receiveShadow = true;
        const tCol = new THREE.Color();
        const greens = [0xffffff, 0xe8f5d6, 0xd8ecd0, 0xf2f0cf, 0xcfe8ca];
        trees.forEach((tr, i) => {
          const y = getTerrainHeight(tr.x, tr.z);
          const sc = 0.88 + (i % 5) * 0.14;
          dummy.position.set(tr.x, y + 1.55 * sc, tr.z);
          dummy.rotation.set(0, i * 1.1, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          trkIM.setMatrixAt(i, dummy.matrix);
          dummy.position.set(tr.x, y + 4.4 * sc, tr.z);
          dummy.scale.set(sc * 2.55, sc * 2.65, sc * 2.55);
          dummy.updateMatrix();
          crnIM.setMatrixAt(i, dummy.matrix);
          tCol.setHex(greens[i % greens.length]);
          crnIM.setColorAt(i, tCol);
        });
        if (crnIM.instanceColor) crnIM.instanceColor.needsUpdate = true;
        g.add(trkIM, crnIM);
      }

      console.log(`[OSM Extras] Rendered ${extras.parking.length} parking lots, ${extras.pitches.length} pitches, ${extras.landuse.length} landuse zones, ${extras.rail.length} rail trails, ${stops.length} stop signs, ${hydrants.length} hydrants, ${crossings.length} crossings, ${trees.length} trees`);
    })
    .catch(err => console.warn('[OSM Extras] Failed to load:', err));
}

function buildLeafyCrownGeometry() {
  // 6 angled intersecting cards forming a volumetric alpha-cutout leafy tree crown (zero blob silhouettes!)
  const pos = [];
  const uv = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const addQuad = (rotY, rotX, oy, w, h) => {
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    const cx = Math.cos(rotX), sx = Math.sin(rotX);
    const xform = (lx, ly) => {
      // tilt around X
      const y1 = ly * cx;
      const z1 = ly * sx;
      // rotate around Y
      const x2 = lx * cy + z1 * sy;
      const z2 = -lx * sy + z1 * cy;
      return [x2, y1 + oy, z2];
    };
    const hw = w * 0.5, hh = h * 0.5;
    const p0 = xform(-hw, -hh), p1 = xform(hw, -hh), p2 = xform(hw, hh), p3 = xform(-hw, hh);
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  };
  for (const a of angles) {
    addQuad(a, 0.14, 0.0, 2.2, 2.1);
  }
  addQuad(0.4, -0.55, 0.35, 1.9, 1.75);
  addQuad(2.1, 0.58, 0.25, 1.85, 1.7);
  addQuad(1.2, 1.32, 0.15, 2.0, 1.9);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function makeBuildingFacadeTexture() {
  // Neutral grayscale-tinted Ontario facade atlas (brick/siding courses + reflective windows + eaves shadow)
  // Designed to multiply cleanly with per-building vertexColors!
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eceae4';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal siding / masonry courses
  for (let y = 0; y < 512; y += 12) {
    ctx.fillStyle = (Math.floor(y / 12) % 2 === 0) ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(0, y, 512, 2);
  }
  // Soft brick/stucco grain
  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 2);
  }
  // Eaves shadow at top & plinth foundation band at bottom
  const topGrad = ctx.createLinearGradient(0, 0, 0, 56);
  topGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  topGrad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, 512, 56);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 474, 512, 38);

  // Crisp 4x2 grid of Ontario residential/commercial windows with frames & sills
  const cols = 4, rows = 2;
  const cw = 512 / cols, rh = 420 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const wx = col * cw + 34;
      const wy = 48 + r * rh + 34;
      const ww = 60, wh = 88;
      // Outer trim
      ctx.fillStyle = '#f5f2ea';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 10);
      // Window glass gradient (sky reflection top -> dark interior bottom)
      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#5a6e82');
      g.addColorStop(0.45, '#334252');
      g.addColorStop(1, '#232c36');
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);
      // Mullion crossbars
      ctx.fillStyle = 'rgba(240,236,228,0.85)';
      ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh * 0.48 - 2, ww, 4);
      // Sill shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(wx - 5, wy + wh + 6, ww + 10, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/* ---------------- Overture Maps (3,105 Buildings), NRCan 1m LiDAR Canopy (926 Trees) & Ontario LIO Env ---------------- */
function loadOvertureAndEnvLayers() {
  // 1. 3,105 Real Overture Building Footprints -> 20-Model Cohesive Meshy Pro PBR Kit (20 GPU InstancedMesh draw calls!)
  const KIT_MODELS = [
    'storefront-brick-red', 'storefront-brick-buff', 'storefront-stone-corner', 'storefront-row-pair', 'bank-heritage',
    'house-bungalow-cream', 'house-bungalow-brick', 'house-century-brick', 'house-twostorey-siding', 'house-twostorey-brick',
    'house-victorian-gable', 'house-duplex-modern',
    'plaza-strip-unit', 'retail-bigbox', 'civic-hall', 'church-brick',
    'warehouse-metal', 'barn-ontario', 'garage-detached', 'shed-workshop',
  ];
  const DOWNTOWN_KIT = ['storefront-brick-red', 'storefront-brick-buff', 'storefront-stone-corner', 'storefront-row-pair', 'bank-heritage'];
  const HOUSE_KIT = ['house-bungalow-cream', 'house-bungalow-brick', 'house-century-brick', 'house-twostorey-siding', 'house-twostorey-brick', 'house-victorian-gable', 'house-duplex-modern'];
  const COM_KIT = ['plaza-strip-unit', 'retail-bigbox', 'civic-hall'];
  const HERO_SKIP = [
    [14.5, 2.8, 16], [16.5, -12.0, 12], [27.2, -33.5, 12], [112.7, -112.2, 18],
    [-198, -54, 18], [-145, -102, 20], [-112.1, -218.7, 20], [-197.9, -272.1, 20],
    [164.1, -221.6, 26], [705, -155, 12], [742, -182, 14], [-52.0, 23.4, 22],
  ];

  fetch('./data/overture-buildings.json')
    .then(r => (r.ok ? r.json() : null))
    .then(async (buildings) => {
      if (!Array.isArray(buildings) || buildings.length === 0) return;

      // Classify every real footprint into one of our 20 cohesive archetypes with exact oriented bounds
      const buckets = {};
      for (const nm of KIT_MODELS) buckets[nm] = [];

      for (let bi = 0; bi < buildings.length; bi++) {
        const b = buildings[bi];
        const pts = b.pts;
        if (!pts || pts.length < 3) continue;

        let cx = 0, cz = 0;
        for (let i = 0; i < pts.length; i++) { cx += pts[i][0]; cz += pts[i][1]; }
        cx /= pts.length; cz /= pts.length;

        // Skip footprints colliding with custom hero landmarks
        let skip = false;
        for (const [hx, hz, hr] of HERO_SKIP) {
          if (Math.hypot(cx - hx, cz - hz) < hr) { skip = true; break; }
        }
        if (skip) continue;

        // Compute longest edge bearing as building's natural street alignment
        let bestLen = 0, bestDx = 1, bestDz = 0;
        for (let i = 0; i < pts.length; i++) {
          const [x1, z1] = pts[i];
          const [x2, z2] = pts[(i + 1) % pts.length];
          const l = Math.hypot(x2 - x1, z2 - z1);
          if (l > bestLen) { bestLen = l; bestDx = x2 - x1; bestDz = z2 - z1; }
        }
        if (bestLen < 2.5) continue;
        const yaw = -Math.atan2(bestDz, bestDx);
        const ca = Math.cos(-yaw), sa = Math.sin(-yaw);
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (let i = 0; i < pts.length; i++) {
          const dx = pts[i][0] - cx, dz = pts[i][1] - cz;
          const u = dx * ca - dz * sa;
          const v = dx * sa + dz * ca;
          if (u < minU) minU = u; if (u > maxU) maxU = u;
          if (v < minV) minV = v; if (v > maxV) maxV = v;
        }
        const len = Math.max(3.5, maxU - minU);
        const wid = Math.max(3.2, maxV - minV);
        const area = len * wid;
        const h = Math.max(3.2, Math.min(20, Number(b.h) || 5.4));
        const distCore = Math.hypot(cx, cz);
        const cls = (b.c || '').toLowerCase();

        let pick;
        if (cls.includes('ind') || cls.includes('ware')) {
          pick = area > 420 ? 'warehouse-metal' : 'shed-workshop';
        } else if (cls.includes('ag') || cls.includes('barn') || (distCore > 950 && area > 220)) {
          pick = bi % 3 === 0 ? 'barn-ontario' : 'warehouse-metal';
        } else if (area < 58) {
          pick = bi % 3 === 0 ? 'shed-workshop' : 'garage-detached';
        } else if (h >= 10.5 && area < 460 && bi % 4 === 0) {
          pick = 'church-brick';
        } else if (distCore < 190 && (cls.includes('com') || cls.includes('ret') || area > 140)) {
          pick = DOWNTOWN_KIT[bi % DOWNTOWN_KIT.length];
        } else if (cls.includes('com') || cls.includes('ret') || area > 420) {
          pick = area > 900 ? 'retail-bigbox' : COM_KIT[bi % COM_KIT.length];
        } else {
          pick = HOUSE_KIT[bi % HOUSE_KIT.length];
        }

        buckets[pick].push({ cx, cz, yaw, len, wid, h });
      }

      // Load all 20 cohesive GLBs in parallel and spawn 1 GPU InstancedMesh per archetype!
      const gltfLoader = new GLTFLoader();
      const dummy = new THREE.Object3D();
      let totalInstances = 0;

      await Promise.all(KIT_MODELS.map(async (name) => {
        const list = buckets[name];
        if (!list || list.length === 0) return;
        try {
          const gltf = await gltfLoader.loadAsync(`./models/kit20/${name}.glb`);
          let srcMesh = null;
          gltf.scene.traverse((c) => { if (!srcMesh && c.isMesh) srcMesh = c; });
          if (!srcMesh) return;

          const geo = srcMesh.geometry.clone();
          geo.computeBoundingBox();
          const bb = geo.boundingBox;
          const sx = Math.max(0.05, bb.max.x - bb.min.x);
          const sy = Math.max(0.05, bb.max.y - bb.min.y);
          const sz = Math.max(0.05, bb.max.z - bb.min.z);
          // Re-center base cleanly at y=0
          geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);

          const mat = Array.isArray(srcMesh.material) ? srcMesh.material[0].clone() : srcMesh.material.clone();
          mat.roughness = Math.max(0.68, mat.roughness ?? 0.8);
          mat.metalness = Math.min(0.25, mat.metalness ?? 0.05);
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = 2;
          mat.polygonOffsetUnits = 2;

          const im = new THREE.InstancedMesh(geo, mat, list.length);
          im.castShadow = true;
          im.receiveShadow = true;

          for (let i = 0; i < list.length; i++) {
            const it = list[i];
            const gy = getTerrainHeight(it.cx, it.cz);
            const scaleX = Math.max(0.5, it.len / sx);
            const scaleZ = Math.max(0.5, it.wid / sz);
            // Keep realistic height ratios without pancaking pitched roofs
            const natH = sy * Math.min(scaleX, scaleZ);
            const scaleY = Math.max(natH * 0.72, Math.min(it.h * 1.18, natH * 1.45)) / sy;

            dummy.position.set(it.cx, gy - 0.12, it.cz);
            dummy.rotation.set(0, it.yaw, 0);
            dummy.scale.set(scaleX, scaleY, scaleZ);
            dummy.updateMatrix();
            im.setMatrixAt(i, dummy.matrix);
          }
          im.instanceMatrix.needsUpdate = true;
          scene.add(im);
          totalInstances += list.length;
        } catch (err) {
          console.warn(`[Kit20] Could not load ${name}.glb:`, err);
        }
      }));

      console.log(`[Kit20] Placed ${totalInstances} cohesive Meshy Pro PBR buildings across 20 archetypes!`);
    })
    .catch(err => console.warn('[Overture] Failed to load buildings:', err));

  // 2. 926 Real NRCan 1m LiDAR Tree Crowns (textured bark trunks + alpha-cutout leafy crown cards!)
  fetch('./data/lidar-canopy.json')
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      const trees = data?.trees;
      if (!Array.isArray(trees) || trees.length === 0) return;

      const dummy = new THREE.Object3D();
      const trkGeo = new THREE.CylinderGeometry(0.14, 0.28, 1.0, 7);
      const trkMat = new THREE.MeshStandardMaterial({ map: makeBarkTexture(), color: 0xffffff, roughness: 0.95 });
      const trkIM = new THREE.InstancedMesh(trkGeo, trkMat, trees.length);

      const crnGeo = buildLeafyCrownGeometry();
      const crnMat = new THREE.MeshStandardMaterial({
        map: makeLeafClusterTexture(),
        color: 0x4b7e3c,
        alphaTest: 0.34,
        side: THREE.DoubleSide,
        roughness: 0.86,
      });
      foliageMats.push(crnMat);
      const crnIM = new THREE.InstancedMesh(crnGeo, crnMat, trees.length);
      crnIM.castShadow = !IS_MOBILE;
      crnIM.receiveShadow = !IS_MOBILE;
      const tCol = new THREE.Color();
      const greens = [0xffffff, 0xe6f2d4, 0xd4ebd0, 0xf2efcc, 0xcbe5c6, 0xe0edd8];

      for (let i = 0; i < trees.length; i++) {
        const [tx, tz, th] = trees[i];
        const y = getTerrainHeight(tx, tz);
        const trunkH = th * 0.42;
        const crownR = Math.max(2.0, Math.min(6.4, th * 0.30));

        dummy.position.set(tx, y + trunkH * 0.5, tz);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(1, trunkH, 1);
        dummy.updateMatrix();
        trkIM.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, y + trunkH + crownR * 0.68, tz);
        dummy.rotation.set(0, i * 1.9, 0);
        dummy.scale.set(crownR, crownR * 1.12, crownR);
        dummy.updateMatrix();
        crnIM.setMatrixAt(i, dummy.matrix);
        tCol.setHex(greens[i % greens.length]);
        crnIM.setColorAt(i, tCol);
      }
      if (crnIM.instanceColor) crnIM.instanceColor.needsUpdate = true;
      scene.add(trkIM, crnIM);
      console.log(`[LiDAR Canopy] Rendered ${trees.length} leafy alpha-cutout trees in 2 draw calls!`);
      if (!IS_MOBILE) buildTerrainClutter(trees);
    })
    .catch(err => console.warn('[LiDAR Canopy] Failed to load:', err));

  // 3. LIO env polygons (woods/soils/drains) intentionally omitted from flat 3D tinting:
  // the real Ontario LIO aerial orthophotography already displays crisp true woodlots, fields & soils
  // without z-fighting diagonal triangles across 1m LiDAR slopes!
}

/* ---------------- Instanced 3D Ground Clutter (Grass Tufts, Shrubs & Rocks) ---------------- */
function buildTerrainClutter(lidarTrees) {
  if (!lidarTrees || lidarTrees.length === 0) return;
  const rng = mulberry32(20261221);
  const dummy = new THREE.Object3D();

  // Build 3-blade crossed grass tuft geometry (low-poly, grounded at y=0)
  const gPos = [];
  const gCol = [];
  const bladeSpecs = [
    { a: 0.0, h: 0.44, w: 0.075, lean: 0.14 },
    { a: 1.15, h: 0.36, w: 0.07, lean: 0.18 },
    { a: 2.35, h: 0.48, w: 0.08, lean: 0.12 },
    { a: 3.7, h: 0.32, w: 0.065, lean: 0.2 },
    { a: 4.9, h: 0.40, w: 0.072, lean: 0.15 },
  ];
  for (const b of bladeSpecs) {
    const ca = Math.cos(b.a), sa = Math.sin(b.a);
    const px = -sa * b.w, pz = ca * b.w;
    const tx = ca * b.lean, tz = sa * b.lean;
    // Two triangles tapering to tip
    gPos.push(
      -px, 0, -pz,  px, 0, pz,  tx, b.h, tz
    );
    // Dark grounded base -> bright sunlit tip
    gCol.push(0.24, 0.38, 0.16,  0.24, 0.38, 0.16,  0.48, 0.68, 0.30);
  }
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  grassGeo.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
  grassGeo.computeVertexNormals();
  const grassMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  foliageMats.push(grassMat);

  const grassSpots = [];
  const shrubSpots = [];
  const rockSpots = [];

  for (let i = 0; i < lidarTrees.length; i++) {
    const [tx, tz, th] = lidarTrees[i];
    // Scatter 3-4 grass tufts around each real LiDAR tree crown edge
    const gCount = 2 + (i % 3);
    for (let k = 0; k < gCount; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = 2.2 + rng() * 5.8;
      const gx = tx + Math.cos(ang) * dist;
      const gz = tz + Math.sin(ang) * dist;
      if (isInsideAnyBuilding(gx, gz) || isNearRoad(gx, gz) || isNearRiver(gx, gz, 2.5)) continue;
      grassSpots.push([gx, gz, 0.8 + rng() * 1.1]);
    }
    // Place understory shrubs near ~35% of trees
    if (i % 3 === 0) {
      const ang = rng() * Math.PI * 2;
      const dist = 2.6 + rng() * 4.2;
      const sx = tx + Math.cos(ang) * dist;
      const sz = tz + Math.sin(ang) * dist;
      if (!isInsideAnyBuilding(sx, sz) && !isNearRoad(sx, sz) && !isNearRiver(sx, sz, 3.0)) {
        shrubSpots.push([sx, sz, 0.7 + rng() * 0.85 + Math.min(0.4, th * 0.015)]);
      }
    }
    // Scatter weathered limestone rocks near ~20% of trees / slopes
    if (i % 5 === 0) {
      const ang = rng() * Math.PI * 2;
      const dist = 1.8 + rng() * 5.0;
      const rx = tx + Math.cos(ang) * dist;
      const rz = tz + Math.sin(ang) * dist;
      if (!isInsideAnyBuilding(rx, rz) && !isNearRoad(rx, rz) && !isNearRiver(rx, rz, 2.0)) {
        rockSpots.push([rx, rz, 0.45 + rng() * 0.85]);
      }
    }
  }

  if (grassSpots.length > 0) {
    const grassIM = new THREE.InstancedMesh(grassGeo, grassMat, grassSpots.length);
    for (let i = 0; i < grassSpots.length; i++) {
      const [gx, gz, sc] = grassSpots[i];
      dummy.position.set(gx, getTerrainHeight(gx, gz) - 0.02, gz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc * 1.25, sc, sc * 1.25);
      dummy.updateMatrix();
      grassIM.setMatrixAt(i, dummy.matrix);
    }
    grassIM.receiveShadow = true;
    scene.add(grassIM);
  }

  if (shrubSpots.length > 0) {
    const shrubGeo = new THREE.DodecahedronGeometry(0.95, 1);
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x3f6b32, roughness: 0.90 });
    foliageMats.push(shrubMat);
    const shrubIM = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubSpots.length);
    for (let i = 0; i < shrubSpots.length; i++) {
      const [sx, sz, sc] = shrubSpots[i];
      dummy.position.set(sx, getTerrainHeight(sx, sz) + 0.35 * sc, sz);
      dummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
      dummy.scale.set(sc * (1.1 + rng() * 0.35), sc * 0.68, sc * (1.0 + rng() * 0.35));
      dummy.updateMatrix();
      shrubIM.setMatrixAt(i, dummy.matrix);
    }
    shrubIM.castShadow = !IS_MOBILE;
    shrubIM.receiveShadow = !IS_MOBILE;
    scene.add(shrubIM);
  }

  if (rockSpots.length > 0) {
    const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d7a73, roughness: 0.95, metalness: 0.02 });
    const rockIM = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
    for (let i = 0; i < rockSpots.length; i++) {
      const [rx, rz, sc] = rockSpots[i];
      dummy.position.set(rx, getTerrainHeight(rx, rz) + 0.14 * sc, rz);
      dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      dummy.scale.set(sc * (1.0 + rng() * 0.5), sc * 0.48, sc * (0.9 + rng() * 0.5));
      dummy.updateMatrix();
      rockIM.setMatrixAt(i, dummy.matrix);
    }
    rockIM.receiveShadow = true;
    scene.add(rockIM);
  }

  console.log(`[Terrain Clutter] Scattered ${grassSpots.length} grass tufts, ${shrubSpots.length} shrubs, ${rockSpots.length} rocks in 3 draw calls!`);
}

/* ---------------- Helpers ---------------- */
function mulberry32(a) {
  return function () {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function isNearOccupied(x, z, r, arr) {
  for (const o of arr) if (Math.hypot(x - o.x, z - o.z) < r + o.r * 0.65) return true;
  return false;
}
function isInsideAnyPark(x, z) {
  for (const p of osmData.parks) {
    let inside = false;
    const pts = p.pts;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi + 0.0001) + xi)) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}
function pointToSegDist(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

function pointInPoly2D(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi + 0.0001) + xi)) inside = !inside;
  }
  return inside;
}

function isNearRoad(x, z) {
  for (const r of osmData.roads) {
    const clear = (r.t === 'primary' ? 12.5 : r.t === 'secondary' ? 10.5 : r.t === 'tertiary' ? 8.5 : r.t === 'residential' || r.t === 'unclassified' ? 7.2 : 4.5);
    const pts = r.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pointToSegDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < clear) return true;
    }
  }
  return false;
}

function isInWater(x, z) {
  for (const w of osmData.waterways) {
    const clear = w.t === 'river' ? 14.5 : 7.5;
    const pts = w.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pointToSegDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < clear) return true;
    }
  }
  for (const wp of (osmData.waterPolys || [])) {
    if (pointInPoly2D(x, z, wp.pts)) return true;
  }
  return false;
}

function isInsideAnyBuilding(x, z) {
  for (const b of osmData.buildings) {
    if (pointInPoly2D(x, z, b.pts)) return true;
  }
  return false;
}

function isNearRiver(x, z, dist) {
  for (const w of osmData.waterways) {
    const pts = w.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pointToSegDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < dist) return true;
    }
  }
  return false;
}

/* ---------------- Season & Weather ---------------- */
function applySeasonAndWeather() {
  const s = SEASON_META[state.season];
  const w = WEATHER_META[state.weather];

  aerialMat.color.setHex(s.groundOuter);
  if (coreOrthoMat) coreOrthoMat.color.setHex(s.groundOuter);
  outerGroundMat.color.setHex(s.groundOuter);
  snowOverlayMat.opacity = state.season === 'Winter' ? 0.68 : 0.0;
  waterMat.color.setHex(s.water);
  foliageMats.forEach((m, i) => m.color.setHex(s.foliage[i % s.foliage.length]));

  snowRoofMats.forEach(m => m.color.setHex(s.roofSnow ? 0xeef4f8 : 0xffffff));

  skyMat.uniforms.topColor.value.setHex(w.top);
  skyMat.uniforms.midColor.value.setHex(w.mid);
  skyMat.uniforms.botColor.value.setHex(w.bot);
  skyMat.uniforms.sunDir.value.set(...w.sunPos).normalize();
  skyMat.uniforms.sunColor.value.setHex(w.sun);
  updateEnvironmentReflection();

  // Wet-road & puddle sheen during Rain
  roadMat.roughness = w.precip === 'rain' ? 0.28 : 0.88;
  roadMat.metalness = w.precip === 'rain' ? 0.35 : 0.0;
  scene.fog.color.setHex(w.fog);
  scene.fog.near = w.fogDist[0];
  scene.fog.far = w.fogDist[1];
  sunLight.color.setHex(w.sun);
  sunLight.intensity = w.sunInt;
  hemiLight.color.setHex(w.hemiSky);
  hemiLight.groundColor.setHex(w.hemiGround);
  hemiLight.intensity = w.hemiInt;

  lampGlowMats.forEach(m => m.emissiveIntensity = 0.25 + w.lamps * 1.5);
  wallMatsWithEmissive.forEach(m => m.emissiveIntensity = w.winGlow);
  headlightMats.forEach(m => m.emissiveIntensity = 0.35 + w.lamps * 1.8);
  if (bloomPass) {
    bloomPass.strength = state.weather === 'Golden hour' ? 0.34 : state.weather === 'Rain' ? 0.28 : 0.16;
  }

  const weatherLbl = state.season === 'Winter' && state.weather === 'Rain' ? 'Snowfall' : state.weather;
  document.getElementById('season-label').textContent = state.season;
  document.getElementById('weather-label').textContent = weatherLbl;

  precipDrops = [];
  if (w.precip === 'rain') {
    const isSnow = state.season === 'Winter';
    for (let i = 0; i < (isSnow ? 150 : 190); i++) {
      precipDrops.push({
        x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight,
        sp: isSnow ? 1.2 + Math.random() * 1.6 : 12 + Math.random() * 8,
        len: isSnow ? 2.5 + Math.random() * 3 : 16 + Math.random() * 14, snow: isSnow,
      });
    }
  }
}

/* ---------------- Mode, Teleport, Audio, Maps ---------------- */
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach(b => {
    const active = b.dataset.mode === mode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.getElementById('weather-overlay')?.classList.remove('hidden');
  playerGroup.visible = mode === 'walk' || mode === 'cycle';
  bikeGroup.visible = mode === 'cycle';
  if (flyPlaneGroup) flyPlaneGroup.visible = mode === 'fly';
  carGroup.visible = mode === 'drive';
  dogGroup.visible = state.dogEnabled && mode === 'walk';
  document.getElementById('radio-card').classList.toggle('hidden', mode !== 'drive');

  const hint = document.getElementById('hint-text');
  document.body.classList.remove('mode-walk', 'mode-cycle', 'mode-drive', 'mode-fly');
  document.body.classList.add(`mode-${mode}`);
  const sprintBtn = document.getElementById('tbtn-sprint');
  if (sprintBtn) sprintBtn.textContent = mode === 'drive' ? 'Boost' : mode === 'cycle' ? 'Fast' : mode === 'fly' ? 'Fast' : 'Run';
  if (mode === 'walk') { state.camDist = 9.5; state.pitch = 0.22; hint.innerHTML = '<strong>Mode · Walk</strong> &nbsp;WASD / ↑ move · Drag to look · Shift run · Space jump · V camera'; }
  else if (mode === 'cycle') { state.camDist = 11.5; state.pitch = 0.24; hint.innerHTML = '<strong>Mode · Cycle</strong> &nbsp;WASD / ↑ pedal · Drag to steer · Shift sprint · V camera'; }
  else if (mode === 'drive') { state.camDist = 14.5; state.pitch = 0.22; hint.innerHTML = '<strong>Mode · Drive</strong> &nbsp;W drive · S reverse · A/D steer · Shift turbo · V camera'; }
  else { state.flyAlt = Math.max(state.flyAlt, 96); hint.innerHTML = '<strong>Mode · Fly</strong> &nbsp;WASD fly · R / Q up · F / E down · Drag to look around'; }
  updateLocationCard();
}

function latLngToLocal(lat, lng) {
  const x = (lng - (-80.9529)) * (111320.0 * Math.cos(43.7316 * Math.PI / 180));
  const z = -(lat - 43.7316) * 111320.0;
  return { x, z };
}

function loadGoogleMapsJS(apiKey) {
  if (window.google?.maps?.importLibrary && gmapsLoadedKey === apiKey) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&libraries=streetView`;
    s.onload = () => { gmapsLoadedKey = apiKey; resolve(); };
    s.onerror = () => reject(new Error('Could not load Google Maps JavaScript API'));
    document.head.appendChild(s);
  });
}

async function activateFullStreetView() {
  const setup = document.getElementById('sv-world-setup');
  const keyInput = document.getElementById('sv-world-key');
  const savedKey = localStorage.getItem('GOOGLE_MAPS_API_KEY') || window.__ORACLE_MAPS_KEY || '';
  if (!keyInput.value && savedKey) keyInput.value = savedKey;
  if (!savedKey) {
    setup.classList.remove('hidden');
    return;
  }
  setup.classList.add('hidden');
  const { lat, lng } = localToLatLng(state.pos.x, state.pos.z);
  const heading = Math.round(((-state.yaw * 180 / Math.PI) % 360 + 360) % 360);

  try {
    await loadGoogleMapsJS(savedKey);
    const { StreetViewPanorama } = await google.maps.importLibrary('streetView');
    if (!svPanorama) {
      svPanorama = new StreetViewPanorama(document.getElementById('sv-pano'), {
        position: { lat, lng },
        pov: { heading, pitch: 4 },
        zoom: 1,
        addressControl: false,
        fullscreenControl: false,
        motionTracking: false,
        linksControl: true,
        panControl: false,
        zoomControl: true,
        enableCloseButton: false,
      });
      // Live sync: walking in Google Street View updates our 3D position, Mini-Map, Compass & Location card!
      svPanorama.addListener('position_changed', () => {
        if (svSyncing) return;
        const p = svPanorama.getPosition();
        if (!p) return;
        const loc = latLngToLocal(p.lat(), p.lng());
        state.pos.x = loc.x;
        state.pos.z = loc.z;
        drawMiniMap();
        updateLocationCard();
      });
      svPanorama.addListener('pov_changed', () => {
        const pov = svPanorama.getPov();
        if (!pov) return;
        const deg = Math.round(((pov.heading || 0) % 360 + 360) % 360);
        state.yaw = -deg * Math.PI / 180;
        document.getElementById('compass-deg').textContent = `${deg}°`;
        document.getElementById('compass-needle').style.transform = `rotate(${-deg}deg)`;
        drawMiniMap();
      });
    } else {
      svSyncing = true;
      svPanorama.setPosition({ lat, lng });
      svPanorama.setPov({ heading, pitch: 4 });
      setTimeout(() => { svSyncing = false; }, 120);
    }
  } catch (err) {
    setup.classList.remove('hidden');
    console.error('Street View load error:', err);
  }
}

function teleportTo(idOrX, maybeZ, maybeMode) {
  if (typeof idOrX === 'string') {
    const lm = LANDMARKS.find(l => l.id === idOrX);
    if (!lm) return;
    state.pos.set(lm.x, 0, lm.z + 18);
    state.yaw = lm.yaw ?? 0;
  } else {
    state.pos.set(idOrX, 0, maybeZ);
  }
  state.verticalVel = 0; state.speedKmh = 0;
  if (maybeMode) setMode(maybeMode);
  else if (state.mode === 'street') activateFullStreetView();
  updateLocationCard(); drawMiniMap();
}

function nearestLandmark() {
  let best = LANDMARKS[0], bestD = Infinity;
  for (const lm of LANDMARKS) {
    const d = Math.hypot(state.pos.x - lm.x, state.pos.z - lm.z);
    if (d < bestD) { bestD = d; best = lm; }
  }
  return best;
}

function updateLocationCard() {
  const lm = nearestLandmark();
  document.getElementById('loc-kicker').textContent = lm.cat;
  document.getElementById('loc-title').textContent = lm.name;
  document.getElementById('loc-desc').textContent = lm.desc;
  const jumps = document.getElementById('loc-jumps');
  jumps.innerHTML = '';
  for (const jid of (lm.jumps || []).slice(0, 3)) {
    const target = LANDMARKS.find(l => l.id === jid);
    if (!target) continue;
    const btn = document.createElement('button');
    btn.className = 'jump-chip'; btn.type = 'button';
    btn.textContent = `→ ${target.name.split(' (')[0]}`;
    btn.addEventListener('click', () => teleportTo(target.id));
    jumps.appendChild(btn);
  }
}

function toggleAudio() {
  state.audioEnabled = !state.audioEnabled;
  document.getElementById('audio-icon-off').classList.toggle('hidden', state.audioEnabled);
  document.getElementById('audio-icon-on').classList.toggle('hidden', !state.audioEnabled);
  if (state.audioEnabled) {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioGain = audioCtx.createGain();
      audioGain.gain.value = 0.08; audioGain.connect(audioCtx.destination);
      playWarmChord();
      setInterval(() => { if (state.audioEnabled) playWarmChord(); }, 4200);
    }
    audioCtx.resume(); audioGain.gain.value = 0.08;
  } else if (audioGain) audioGain.gain.value = 0;
}

function playWarmChord() {
  if (!audioCtx || !audioGain) return;
  const chords = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7]];
  const now = audioCtx.currentTime;
  for (const f of chords[Math.floor(Math.random() * chords.length)]) {
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.type = 'sine'; osc.frequency.value = f;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.18, now + 0.9); g.gain.linearRampToValueAtTime(0, now + 4.0);
    osc.connect(g); g.connect(audioGain); osc.start(now); osc.stop(now + 4.1);
  }
}

function drawMapCanvas(ctx, w, h, centerX, centerZ, metersSpan, showPins) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = state.season === 'Winter' ? '#dce5ea' : '#cfd9c6';
  ctx.fillRect(0, 0, w, h);
  const scale = Math.min(w, h) / metersSpan;
  const sx = x => w / 2 + (x - centerX) * scale;
  const sy = z => h / 2 + (z - centerZ) * scale;
  ctx.fillStyle = state.season === 'Winter' ? '#c2d1db' : '#a8c89a';
  for (const p of osmData.parks) { ctx.beginPath(); p.pts.forEach(([x, z], i) => i === 0 ? ctx.moveTo(sx(x), sy(z)) : ctx.lineTo(sx(x), sy(z))); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = state.season === 'Winter' ? '#7d9db0' : '#5aa0b8';
  ctx.lineWidth = Math.max(2, 12 * scale); ctx.lineCap = ctx.lineJoin = 'round';
  for (const rv of osmData.waterways) { ctx.beginPath(); rv.pts.forEach(([x, z], i) => i === 0 ? ctx.moveTo(sx(x), sy(z)) : ctx.lineTo(sx(x), sy(z))); ctx.stroke(); }
  for (const r of osmData.roads) {
    ctx.strokeStyle = r.t === 'primary' || r.t === 'secondary' ? '#fffdf5' : '#e6e4d8';
    ctx.lineWidth = Math.max(1, (r.t === 'primary' ? 9 : r.t === 'secondary' ? 7 : 4.5) * scale);
    ctx.beginPath(); r.pts.forEach(([x, z], i) => i === 0 ? ctx.moveTo(sx(x), sy(z)) : ctx.lineTo(sx(x), sy(z))); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(70, 82, 74, 0.55)';
  for (const b of osmData.buildings) { ctx.beginPath(); b.pts.forEach(([x, z], i) => i === 0 ? ctx.moveTo(sx(x), sy(z)) : ctx.lineTo(sx(x), sy(z))); ctx.closePath(); ctx.fill(); }
  // Real OSM Street Names rendered cleanly along roads (both mini-map and full map!)
  ctx.save();
  ctx.font = showPins ? '700 10.5px Inter, sans-serif' : '700 9.5px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const drawnStreetNames = new Set();
  for (const r of osmData.roads) {
    const name = r.n;
    if (!name || drawnStreetNames.has(name)) continue;
    if (!['primary', 'secondary', 'tertiary', 'residential'].includes(r.t)) continue;
    if (r.pts.length < 2) continue;
    // Find longest segment of this road inside current view
    let bestLen = 0, bestP1 = null, bestP2 = null;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const p1 = r.pts[i], p2 = r.pts[i + 1];
      const mx = sx((p1[0] + p2[0]) / 2), my = sy((p1[1] + p2[1]) / 2);
      if (mx < 16 || mx > w - 16 || my < 14 || my > h - 14) continue;
      const segLen = Math.hypot(sx(p2[0]) - sx(p1[0]), sy(p2[1]) - sy(p1[1]));
      if (segLen > bestLen) { bestLen = segLen; bestP1 = p1; bestP2 = p2; }
    }
    if (!bestP1 || bestLen < (showPins ? 46 : 36)) continue;
    const x1 = sx(bestP1[0]), y1 = sy(bestP1[1]);
    const x2 = sx(bestP2[0]), y2 = sy(bestP2[1]);
    let ang = Math.atan2(y2 - y1, x2 - x1);
    if (ang > Math.PI / 2) ang -= Math.PI;
    if (ang < -Math.PI / 2) ang += Math.PI;
    const label = name
      .replace(' Street ', ' St ')
      .replace(' Avenue ', ' Ave ')
      .replace(' Drive', ' Dr')
      .replace(' Lane', ' Ln')
      .replace(' East', ' E')
      .replace(' West', ' W')
      .replace(' North', ' N')
      .replace(' South', ' S');
    ctx.save();
    ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
    ctx.rotate(ang);
    ctx.lineWidth = 3;
    ctx.strokeStyle = state.season === 'Winter' ? 'rgba(236,243,248,0.92)' : 'rgba(255,253,245,0.92)';
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle = '#18332a';
    ctx.fillText(label, 0, 0);
    ctx.restore();
    drawnStreetNames.add(name);
  }
  ctx.restore();

  if (showPins) {
    for (const lm of LANDMARKS) {
      const px = sx(lm.x), py = sy(lm.z);
      ctx.fillStyle = '#18332a'; ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9edcd'; ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
      ctx.font = '600 11px Inter, sans-serif'; ctx.fillStyle = '#12241d'; ctx.fillText(lm.name.split(' (')[0], px + 8, py + 4);
    }
  }
  ctx.save(); ctx.translate(sx(state.pos.x), sy(state.pos.z)); ctx.rotate(-state.yaw);
  ctx.fillStyle = '#17382e'; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(6.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-6.5, 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9edcd'; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawMiniMap() {
  const span = state.mode === 'fly' ? 920 : state.mode === 'drive' ? 380 : 210;
  drawMapCanvas(miniCtx, 210, 148, state.pos.x, state.pos.z, span, false);
  document.getElementById('minimap-scale').textContent = `${Math.round((span / 4) / 10) * 10 || 20} m`;
}

function drawBigMap() { drawMapCanvas(bigCtx, 900, 580, 0, 0, 3200, true); }

function wireUI() {
  const enter = (mode) => {
    state.entered = true;
    document.getElementById('start-screen').classList.add('fade-out');
    document.getElementById('hud').classList.remove('hidden');
    setMode(mode);
  };
  document.getElementById('btn-enter').addEventListener('click', () => enter('walk'));
  document.getElementById('btn-enter-fly').addEventListener('click', () => enter('fly'));
  document.getElementById('btn-home').addEventListener('click', () => {
    state.entered = false;
    document.getElementById('start-screen').classList.remove('fade-out');
    document.getElementById('hud').classList.add('hidden');
  });
  document.querySelectorAll('.mode-btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.getElementById('btn-camera').addEventListener('click', () => {
    state.firstPerson = !state.firstPerson;
    document.getElementById('cam-label').textContent = state.firstPerson ? '1st person' : 'Camera';
  });
  document.getElementById('btn-dog').addEventListener('click', () => {
    state.dogEnabled = !state.dogEnabled;
    dogGroup.visible = state.dogEnabled && state.mode === 'walk';
    document.getElementById('btn-dog').classList.toggle('active-soft', state.dogEnabled);
  });
  document.getElementById('btn-audio').addEventListener('click', toggleAudio);
  document.getElementById('btn-radio-toggle').addEventListener('click', () => {
    state.radioIdx = (state.radioIdx + 1) % RADIO_TRACKS.length;
    document.getElementById('radio-track').textContent = RADIO_TRACKS[state.radioIdx];
    if (!state.audioEnabled) toggleAudio();
  });
  const setHudHidden = h => {
    state.hudHidden = h;
    document.getElementById('hud').classList.toggle('hidden', h);
    document.getElementById('btn-show-hud').classList.toggle('hidden', !h);
  };
  document.getElementById('btn-hide-hud').addEventListener('click', () => setHudHidden(true));
  document.getElementById('btn-show-hud').addEventListener('click', () => setHudHidden(false));
  document.getElementById('btn-loc-collapse').addEventListener('click', () => document.getElementById('loc-body').classList.toggle('hidden'));
  document.getElementById('compass').addEventListener('click', () => { state.yaw = 0; });
  // Dual-thumb analog touch controls (joystick + action buttons + multi-touch look & pinch zoom)
  const tcEl = document.getElementById('touch-controls');
  const joyEl = document.getElementById('joystick');
  const knobEl = document.getElementById('joystick-knob');
  state.joyX = 0; state.joyY = 0; state.lookJoyX = 0; state.lookJoyY = 0;
  state.touchSprint = false; state.touchUp = false; state.touchDown = false;
  const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || window.innerWidth <= 820;
  if (tcEl && isTouchDevice) tcEl.classList.remove('hidden');

  document.getElementById('btn-touch-move')?.addEventListener('click', () => {
    tcEl?.classList.toggle('hidden');
  });

  if (joyEl && knobEl) {
    let joyTouchId = null;
    const maxR = 38;
    const updateJoy = (clientX, clientY) => {
      const r = joyEl.getBoundingClientRect();
      const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5;
      let dx = clientX - cx, dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / maxR, ny = dy / maxR;
      state.joyX = Math.abs(nx) < 0.12 ? 0 : nx;
      state.joyY = Math.abs(ny) < 0.12 ? 0 : -ny;
    };
    const resetJoy = () => {
      joyTouchId = null;
      state.joyX = 0; state.joyY = 0;
      knobEl.style.transform = 'translate(0px, 0px)';
    };
    joyEl.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      joyTouchId = e.pointerId;
      joyEl.setPointerCapture?.(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });
    joyEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyTouchId) return;
      e.preventDefault();
      updateJoy(e.clientX, e.clientY);
    });
    joyEl.addEventListener('pointerup', (e) => { if (e.pointerId === joyTouchId) resetJoy(); });
    joyEl.addEventListener('pointercancel', (e) => { if (e.pointerId === joyTouchId) resetJoy(); });
  }

  // Right-thumb analog Look / Turn stick (smooth yaw + pitch!)
  const lookJoyEl = document.getElementById('joystick-look');
  const lookKnobEl = document.getElementById('joystick-look-knob');
  if (lookJoyEl && lookKnobEl) {
    let lookTouchId = null;
    const maxR = 38;
    const updateLookJoy = (clientX, clientY) => {
      const r = lookJoyEl.getBoundingClientRect();
      const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5;
      let dx = clientX - cx, dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      lookKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / maxR, ny = dy / maxR;
      state.lookJoyX = Math.abs(nx) < 0.12 ? 0 : nx;
      state.lookJoyY = Math.abs(ny) < 0.12 ? 0 : ny;
    };
    const resetLookJoy = () => {
      lookTouchId = null;
      state.lookJoyX = 0; state.lookJoyY = 0;
      lookKnobEl.style.transform = 'translate(0px, 0px)';
    };
    lookJoyEl.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      lookTouchId = e.pointerId;
      lookJoyEl.setPointerCapture?.(e.pointerId);
      updateLookJoy(e.clientX, e.clientY);
    });
    lookJoyEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookTouchId) return;
      e.preventDefault();
      updateLookJoy(e.clientX, e.clientY);
    });
    lookJoyEl.addEventListener('pointerup', (e) => { if (e.pointerId === lookTouchId) resetLookJoy(); });
    lookJoyEl.addEventListener('pointercancel', (e) => { if (e.pointerId === lookTouchId) resetLookJoy(); });
  }

  document.querySelectorAll('#touch-actions [data-tact]').forEach((btn) => {
    const act = btn.dataset.tact;
    const onDown = (e) => {
      e.preventDefault(); e.stopPropagation();
      btn.classList.add('active');
      if (act === 'sprint') state.touchSprint = true;
      else if (act === 'up') state.touchUp = true;
      else if (act === 'down') state.touchDown = true;
      else if (act === 'jump' && state.mode === 'walk' && state.grounded) {
        state.verticalVel = 8.4; state.grounded = false;
      }
    };
    const onUp = (e) => {
      e.preventDefault();
      btn.classList.remove('active');
      if (act === 'sprint') state.touchSprint = false;
      else if (act === 'up') state.touchUp = false;
      else if (act === 'down') state.touchDown = false;
    };
    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointerup', onUp);
    btn.addEventListener('pointercancel', onUp);
    btn.addEventListener('pointerleave', onUp);
  });

  // Independent multi-touch look-around + two-finger pinch-to-zoom on #viewport
  const vpEl = document.getElementById('viewport');
  if (vpEl) {
    let lookId = null, lastX = 0, lastY = 0, pinchDist = 0;
    const activeTouches = new Map();
    vpEl.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (activeTouches.size === 1) {
        const t = e.changedTouches[0];
        lookId = t.identifier; lastX = t.clientX; lastY = t.clientY;
      } else if (activeTouches.size === 2) {
        const [a, b] = Array.from(activeTouches.values());
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    }, { passive: false });
    vpEl.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (activeTouches.size === 2) {
        const [a, b] = Array.from(activeTouches.values());
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) {
          const delta = (pinchDist - d) * 0.08;
          if (state.mode === 'fly') state.flyAlt = Math.max(18, Math.min(340, state.flyAlt + delta * 2.2));
          else state.camDist = Math.max(4.5, Math.min(34, state.camDist + delta));
        }
        pinchDist = d;
      } else if (activeTouches.size === 1 && lookId !== null && activeTouches.has(lookId)) {
        const p = activeTouches.get(lookId);
        state.yaw -= (p.x - lastX) * 0.0065;
        state.pitch = Math.max(-1.25, Math.min(1.25, state.pitch + (p.y - lastY) * 0.0055));
        lastX = p.x; lastY = p.y;
      }
    }, { passive: false });
    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        activeTouches.delete(t.identifier);
        if (t.identifier === lookId) lookId = null;
      }
      if (activeTouches.size < 2) pinchDist = 0;
    };
    vpEl.addEventListener('touchend', endTouch);
    vpEl.addEventListener('touchcancel', endTouch);
  }
  document.getElementById('btn-places').addEventListener('click', () => { closePopovers(); renderPlaces(); document.getElementById('places-drawer').classList.toggle('hidden'); });
  const openBig = () => { closePopovers(); drawBigMap(); document.getElementById('map-modal').classList.remove('hidden'); };
  document.getElementById('btn-map').addEventListener('click', openBig);
  document.getElementById('btn-expand-map').addEventListener('click', openBig);
  document.getElementById('btn-routes').addEventListener('click', () => { closePopovers(); renderRoutes(); document.getElementById('routes-modal').classList.remove('hidden'); });
  document.getElementById('btn-loc-biz')?.addEventListener('click', openGoogleBusinessInfo);
  document.getElementById('btn-about').addEventListener('click', () => { closePopovers(); document.getElementById('about-modal').classList.remove('hidden'); });
  document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.add('hidden')));
  document.getElementById('bigmap').addEventListener('click', e => {
    const r = e.target.getBoundingClientRect();
    const scale = Math.min(900, 580) / 3200;
    teleportTo(((e.clientX - r.left) * (900 / r.width) - 450) / scale, ((e.clientY - r.top) * (580 / r.height) - 290) / scale);
    document.getElementById('map-modal').classList.add('hidden');
  });
  document.getElementById('place-search').addEventListener('input', renderPlaces);
  document.getElementById('btn-season').addEventListener('click', e => {
    e.stopPropagation();
    togglePopover('season-menu', SEASONS, state.season, v => { state.season = v; applySeasonAndWeather(); drawMiniMap(); });
  });
  document.getElementById('btn-weather').addEventListener('click', e => {
    e.stopPropagation();
    togglePopover('weather-menu', WEATHERS, state.weather, v => { state.weather = v; applySeasonAndWeather(); });
  });
  document.addEventListener('click', closePopovers);
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (document.activeElement?.tagName === 'INPUT') return;
    state.keys.add(k);
    if (k === 'v') { state.firstPerson = !state.firstPerson; document.getElementById('cam-label').textContent = state.firstPerson ? '1st person' : 'Camera'; }
    if (k === 'h' && state.entered) setHudHidden(!state.hudHidden);
    if (k === 'p' && state.entered) { renderPlaces(); document.getElementById('places-drawer').classList.toggle('hidden'); }
    if (k === 'm' && state.entered) openBig();
    if (k === ' ' && state.mode === 'walk' && state.grounded) { state.verticalVel = 7.4; state.grounded = false; }
  });
  window.addEventListener('keyup', e => state.keys.delete(e.key.toLowerCase()));
  const vp = document.getElementById('viewport');
  let dragging = false, lx = 0, ly = 0;
  vp.addEventListener('pointerdown', e => { dragging = true; lx = e.clientX; ly = e.clientY; });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('pointermove', e => {
    if (!dragging || !state.entered) return;
    state.yaw -= (e.clientX - lx) * 0.0055;
    state.pitch = Math.max(-1.25, Math.min(1.25, state.pitch + (e.clientY - ly) * 0.0045));
    lx = e.clientX; ly = e.clientY;
  });
  vp.addEventListener('wheel', e => { if (state.entered) state.camDist = Math.max(4, Math.min(48, state.camDist + e.deltaY * 0.02)); }, { passive: true });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    const pc = document.getElementById('weather-overlay');
    pc.width = window.innerWidth; pc.height = window.innerHeight;
  });
}

function localToLatLng(x, z) {
  const lat = 43.7316 - z / 111320.0;
  const lng = -80.9529 + x / (111320.0 * Math.cos(43.7316 * Math.PI / 180));
  return { lat, lng };
}

function openStreetViewModal() {
  closePopovers();
  const { lat, lng } = localToLatLng(state.pos.x, state.pos.z);
  const heading = Math.round(((-state.yaw * 180 / Math.PI) % 360 + 360) % 360);
  const lm = nearestLandmark();
  document.getElementById('sv-modal-title').textContent = lm.name;
  document.getElementById('sv-coords').textContent = `GOOGLE STREET VIEW · ${lat.toFixed(5)}, ${lng.toFixed(5)} · HDG ${heading}°`;
  document.getElementById('sv-external-link').href =
    `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lng.toFixed(6)}&heading=${heading}`;

  const keyInput = document.getElementById('sv-api-key');
  const savedKey = localStorage.getItem('GOOGLE_MAPS_API_KEY') || window.__ORACLE_MAPS_KEY || '';
  if (!keyInput.value && savedKey) keyInput.value = savedKey;

  const iframe = document.getElementById('sv-iframe');
  const placeholder = document.getElementById('sv-placeholder');
  if (savedKey) {
    // Official Google Maps Embed API (streetview mode) — key supplied by user via localStorage
    const embedUrl =
      `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(savedKey)}` +
      `&location=${lat.toFixed(6)},${lng.toFixed(6)}&heading=${heading}&pitch=0&fov=85`;
    iframe.src = embedUrl;
    iframe.classList.remove('hidden');
    placeholder.classList.add('hidden');
  } else {
    iframe.src = 'about:blank';
    iframe.classList.add('hidden');
    placeholder.classList.remove('hidden');
  }
  document.getElementById('streetview-modal').classList.remove('hidden');
}

function closePopovers() {
  document.getElementById('season-menu').classList.add('hidden');
  document.getElementById('weather-menu').classList.add('hidden');
}
function togglePopover(id, items, current, onPick) {
  const el = document.getElementById(id), willOpen = el.classList.contains('hidden');
  closePopovers(); if (!willOpen) return;
  el.innerHTML = '';
  for (const item of items) {
    const btn = document.createElement('button');
    btn.className = 'pop-item' + (item === current ? ' active' : ''); btn.type = 'button';
    btn.textContent = state.season === 'Winter' && item === 'Rain' ? 'Snowfall' : item;
    btn.addEventListener('click', e => { e.stopPropagation(); onPick(item); el.classList.add('hidden'); });
    el.appendChild(btn);
  }
  el.classList.remove('hidden');
}
function renderPlaces() {
  const cats = ['All', 'Downtown', 'Heritage', 'Parks', 'Civic', 'Dining', 'Nature'];
  const fRow = document.getElementById('place-filters'); fRow.innerHTML = '';
  for (const c of cats) {
    const btn = document.createElement('button');
    btn.className = 'filter-chip' + (state.activePlaceFilter === c ? ' active' : ''); btn.type = 'button'; btn.textContent = c;
    btn.addEventListener('click', () => { state.activePlaceFilter = c; renderPlaces(); });
    fRow.appendChild(btn);
  }
  const q = document.getElementById('place-search').value.trim().toLowerCase();
  const list = document.getElementById('places-list'); list.innerHTML = '';
  for (const lm of LANDMARKS) {
    if (state.activePlaceFilter !== 'All' && lm.cat !== state.activePlaceFilter) continue;
    if (q && !(lm.name + ' ' + lm.cat + ' ' + lm.desc).toLowerCase().includes(q)) continue;
    const item = document.createElement('button'); item.className = 'place-item'; item.type = 'button';
    item.innerHTML = `<div class="place-cat">${lm.cat}</div><div class="place-name">${lm.name}</div><div class="place-note">${lm.desc}</div>`;
    item.addEventListener('click', () => { teleportTo(lm.id); document.getElementById('places-drawer').classList.add('hidden'); });
    list.appendChild(item);
  }
}
function renderRoutes() {
  const list = document.getElementById('routes-list'); list.innerHTML = '';
  for (const rt of ROUTES) {
    const item = document.createElement('button'); item.className = 'place-item'; item.type = 'button';
    item.innerHTML = `<div class="place-cat">${rt.mode.toUpperCase()} · ${rt.dist} · ${rt.time}</div><div class="place-name">${rt.name}</div><div class="place-note">${rt.desc}</div>`;
    item.addEventListener('click', () => { teleportTo(rt.start, undefined, rt.mode); document.getElementById('routes-modal').classList.add('hidden'); });
    list.appendChild(item);
  }
}

/* ---------------- Main Loop ---------------- */
let prevTime = performance.now(), lastMiniUpdate = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;

  // Animate river shimmer & procedural FBM sky clouds
  if (waterTex) waterTex.offset.y -= dt * 0.14;
  if (skyMat && skyMat.uniforms.time) skyMat.uniforms.time.value = now * 0.001;

  // Keep dynamic shadow frustum centered on player for razor-sharp shadows everywhere!
  if (!IS_MOBILE) {
    const wm = WEATHER_META[state.weather];
    sunLight.target.position.set(state.pos.x, 0, state.pos.z);
    sunLight.position.set(state.pos.x + wm.sunPos[0] * 0.65, wm.sunPos[1], state.pos.z + wm.sunPos[2] * 0.65);
  }

  if (!state.entered) {
    const a = now * 0.0001;
    camera.position.set(Math.cos(a) * 260 - 20, 128, Math.sin(a) * 260 - 20);
    camera.lookAt(-20, 6, -40);
    updateAmbientLife(now, dt);
    if (composer) composer.render(); else renderer.render(scene, camera);
    return;
  }

  if (state.mode === 'street') {
    return;
  }

  const kbFwd = (state.keys.has('w') || state.keys.has('arrowup') ? 1 : 0)
              - (state.keys.has('s') || state.keys.has('arrowdown') ? 1 : 0);
  const kbStrafe = (state.keys.has('d') ? 1 : 0) - (state.keys.has('a') ? 1 : 0);
  const fwd = Math.max(-1, Math.min(1, kbFwd + (state.joyY || 0)));
  const strafe = Math.max(-1, Math.min(1, kbStrafe + (state.joyX || 0)));
  const turn = (state.keys.has('arrowleft') ? 1 : 0) - (state.keys.has('arrowright') ? 1 : 0);
  const sprint = state.keys.has('shift') || Boolean(state.touchSprint);
  if (turn) state.yaw += turn * 1.9 * dt;
  if (state.lookJoyX) state.yaw -= state.lookJoyX * 2.35 * dt;
  if (state.lookJoyY) state.pitch = Math.max(-1.25, Math.min(1.25, state.pitch + state.lookJoyY * 1.45 * dt));

  const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
  const moveSpeed = state.mode === 'walk' ? (sprint ? 14 : 7.5) : state.mode === 'cycle' ? (sprint ? 26 : 16) : state.mode === 'drive' ? (sprint ? 48 : 30) : (sprint ? 145 : 78);

  let vx = 0, vz = 0;
  if (state.mode === 'drive' && fwd !== 0) {
    if (strafe !== 0) state.yaw -= strafe * Math.sign(fwd) * 1.55 * dt;
    vx = -Math.sin(state.yaw) * fwd * moveSpeed;
    vz = -Math.cos(state.yaw) * fwd * moveSpeed;
  } else {
    vx = (-sinY * fwd + cosY * strafe) * moveSpeed;
    vz = (-cosY * fwd - sinY * strafe) * moveSpeed;
  }
  state.pos.x = Math.max(-1880, Math.min(1880, state.pos.x + vx * dt));
  state.pos.z = Math.max(-1720, Math.min(1720, state.pos.z + vz * dt));
  state.speedKmh = Math.round(Math.hypot(vx, vz) * 3.6);

  if (state.mode === 'walk') {
    state.verticalVel -= 20 * dt; state.pos.y += state.verticalVel * dt;
    if (state.pos.y <= 0) { state.pos.y = 0; state.verticalVel = 0; state.grounded = true; }
  } else if (state.mode === 'fly') {
    const up = (state.keys.has('r') || state.keys.has('q') || state.touchUp ? 1 : 0) - (state.keys.has('f') || state.keys.has('e') || state.touchDown ? 1 : 0);
    state.flyAlt = Math.max(18, Math.min(340, state.flyAlt + up * 55 * dt));
    state.pos.y = 0;
  } else state.pos.y = 0;

  const groundY = getTerrainHeight(state.pos.x, state.pos.z);
  const surfaceLift = isNearRoad(state.pos.x, state.pos.z) ? 0.26 : 0.04;
  const moving = Math.hypot(vx, vz) > 0.3;
  playerGroup.position.set(state.pos.x, groundY + surfaceLift + state.pos.y + (state.mode === 'cycle' ? 0.55 : 0), state.pos.z);
  playerGroup.rotation.y = state.yaw;
  bikeGroup.position.set(state.pos.x, groundY + 0.08, state.pos.z); bikeGroup.rotation.y = state.yaw;
  carGroup.position.set(state.pos.x, groundY + 0.08, state.pos.z); carGroup.rotation.y = state.yaw;

  if (playerMixer) {
    if (moving && state.mode === 'walk') {
      const spd = Math.hypot(vx, vz);
      playerMixer.update(dt * Math.max(0.65, Math.min(1.6, spd / 4.2)));
    } else if (playerWalkAction) {
      playerWalkAction.time = 0.0;
      playerMixer.update(0.0);
    }
  } else if (moving && state.mode === 'walk') {
    const swing = Math.sin(now * 0.012) * 0.55;
    playerParts.legL.rotation.x = swing; playerParts.legR.rotation.x = -swing;
    playerParts.armL.rotation.x = -swing * 0.8; playerParts.armR.rotation.x = swing * 0.8;
  } else {
    playerParts.legL.rotation.x = playerParts.legR.rotation.x = playerParts.armL.rotation.x = playerParts.armR.rotation.x = 0;
  }

  if (dogGroup.visible) {
    const tx = state.pos.x + cosY * 1.9 + sinY * 1.4, tz = state.pos.z - sinY * 1.9 + cosY * 1.4;
    dogGroup.position.x += (tx - dogGroup.position.x) * Math.min(1, dt * 4.5);
    dogGroup.position.z += (tz - dogGroup.position.z) * Math.min(1, dt * 4.5);
    dogGroup.position.y = getTerrainHeight(dogGroup.position.x, dogGroup.position.z) + (isNearRoad(dogGroup.position.x, dogGroup.position.z) ? 0.26 : 0.04);
    dogGroup.rotation.y = state.yaw;
    if (dogIsMeshy && dogMeshyModel) {
      if (moving) {
        dogMeshyModel.position.y = dogBaseY + Math.abs(Math.sin(now * 0.013)) * 0.075;
        dogMeshyModel.rotation.z = Math.sin(now * 0.013) * 0.045;
      } else {
        dogMeshyModel.position.y = dogBaseY;
        dogMeshyModel.rotation.z = Math.sin(now * 0.0025) * 0.015;
      }
    } else {
      dogParts.tail.rotation.y = Math.sin(now * 0.014) * 0.55;
      const dSwing = moving ? Math.sin(now * 0.018) * 0.45 : 0;
      dogParts.legs.forEach((l, i) => l.rotation.x = i % 2 === 0 ? dSwing : -dSwing);
    }
  }

  if (state.mode === 'fly') {
    const planeY = groundY + state.flyAlt;
    // Chase view showing the Cessna 172 banking gracefully over Listowel!
    const dyaw = ((state.yaw - flyPrevYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    flyPrevYaw = state.yaw;
    const targetBank = Math.max(-0.52, Math.min(0.52, dyaw * 9.0));
    flyPlaneBank += (targetBank - flyPlaneBank) * Math.min(1, dt * 5.0);
    if (flyPlaneGroup) {
      flyPlaneGroup.visible = !state.firstPerson;
      flyPlaneGroup.position.set(state.pos.x, planeY + Math.sin(now * 0.0022) * 0.45, state.pos.z);
      flyPlaneGroup.rotation.set(Math.sin(now * 0.0018) * 0.025, state.yaw, flyPlaneBank);
    }
    if (state.firstPerson) {
      camera.position.set(state.pos.x, planeY, state.pos.z);
      camera.lookAt(state.pos.x - sinY * 145, planeY - Math.sin(Math.max(0.12, state.pitch)) * 115, state.pos.z - cosY * 145);
    } else {
      camera.position.set(state.pos.x + sinY * 17, planeY + 4.8, state.pos.z + cosY * 17);
      camera.lookAt(state.pos.x - sinY * 52, planeY - Math.sin(Math.max(0.08, state.pitch)) * 22, state.pos.z - cosY * 52);
    }
  } else if (state.firstPerson) {
    const eyeH = state.mode === 'drive' ? 1.55 : state.mode === 'cycle' ? 2.1 : 1.88;
    const lookDist = 28;
    camera.position.set(state.pos.x, groundY + state.pos.y + eyeH, state.pos.z);
    camera.lookAt(
      state.pos.x - sinY * lookDist * Math.cos(state.pitch),
      groundY + state.pos.y + eyeH - Math.sin(state.pitch) * lookDist,
      state.pos.z - cosY * lookDist * Math.cos(state.pitch)
    );
  } else {
    const camY = Math.max(
      groundY + state.pos.y + 0.65,
      groundY + state.pos.y + 2.4 + state.camDist * Math.sin(state.pitch)
    );
    const lookLift = Math.max(0, -state.pitch) * 26;
    camera.position.set(
      state.pos.x + sinY * state.camDist * Math.cos(state.pitch),
      camY,
      state.pos.z + cosY * state.camDist * Math.cos(state.pitch)
    );
    camera.lookAt(
      state.pos.x - sinY * (lookLift * 0.35),
      groundY + state.pos.y + 1.6 + lookLift,
      state.pos.z - cosY * (lookLift * 0.35)
    );
  }

  updateAmbientLife(now, dt);
  drawWeatherOverlay();

  const deg = Math.round(((-state.yaw * 180 / Math.PI) % 360 + 360) % 360);
  const realElev = (demData ? demData.refElev : 377) + groundY + (state.mode === 'fly' ? state.flyAlt : state.pos.y);
  document.getElementById('compass-deg').textContent = `${deg}°`;
  document.getElementById('compass-needle').style.transform = `rotate(${-deg}deg)`;
  document.getElementById('tel-speed').textContent = `${state.speedKmh} km/h`;
  document.getElementById('tel-mode').textContent = state.mode === 'fly' ? `${Math.round(state.flyAlt)} m AGL` : state.mode[0].toUpperCase() + state.mode.slice(1);
  document.getElementById('tel-amsl').textContent = `${Math.round(realElev)} m AMSL`;

  if (now - lastMiniUpdate > 140) { drawMiniMap(); updateLocationCard(); lastMiniUpdate = now; }
  frameCount++;
  if (now - lastFpsTime > 1000) { document.getElementById('fps-badge').textContent = `${frameCount} fps`; frameCount = 0; lastFpsTime = now; }

  if (composer) composer.render(); else renderer.render(scene, camera);
}

function makeLiveAircraftMesh() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, metalness: 0.45, roughness: 0.25 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xd8e1ea, metalness: 0.5, roughness: 0.3 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 16, 10), bodyMat);
  fus.rotation.x = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(20, 0.35, 3.6), wingMat);
  wing.position.set(0, 0.1, 1.0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.28, 2.0), wingMat);
  tail.position.set(0, 0.5, 6.8);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 2.6), new THREE.MeshStandardMaterial({ color: 0x2c6e8f }));
  fin.position.set(0, 2.0, 6.8);
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  navRed.position.set(-10, 0.2, 1.0);
  const navGrn = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), new THREE.MeshBasicMaterial({ color: 0x34c759 }));
  navGrn.position.set(10, 0.2, 1.0);
  g.add(fus, wing, tail, fin, navRed, navGrn);
  return g;
}

function applyOracleLiveSync(data) {
  const strip = document.getElementById('oracle-strip');
  if (strip) strip.classList.remove('hidden');

  // #2 Live Middle Maitland River Gauge (#02FE003) -> physically shift water height!
  if (data.river && typeof data.river.waterLevelMeters === 'number') {
    const lvl = data.river.waterLevelMeters;
    // Normal Listowel baseline ~0.95m; rising flood stage visibly lifts river toward bridges
    liveRiverOffset = Math.max(-0.28, Math.min(1.8, (lvl - 0.95) * 0.75));
    for (const wm of waterMeshes) {
      wm.position.y = (wm.isMesh && wm.geometry.type === 'ShapeGeometry' ? 0.08 : 0.0) + liveRiverOffset;
    }
    const rEl = document.getElementById('oracle-river');
    if (rEl) rEl.textContent = `River ${lvl.toFixed(2)}m (${data.river.trend.toLowerCase()})`;
  }

  // #3 Live OpenSky ADS-B aircraft overhead!
  if (Array.isArray(data.flights) && livePlaneGroup) {
    while (livePlaneGroup.children.length) livePlaneGroup.remove(livePlaneGroup.children[0]);
    for (const f of data.flights.slice(0, 10)) {
      const loc = latLngToLocal(f.latitude, f.longitude);
      // Keep distant flights visible near the Listowel sky ring
      const d = Math.hypot(loc.x, loc.z);
      const scaleDist = d > 1900 ? 1900 / d : 1;
      const px = loc.x * scaleDist;
      const pz = loc.z * scaleDist;
      const alt = Math.max(150, Math.min(580, (f.altitudeMeters || 3000) * 0.055 + 140));
      const m = makeLiveAircraftMesh();
      m.position.set(px, alt, pz);
      m.rotation.y = -((f.trackHeading || 0) * Math.PI) / 180;
      livePlaneGroup.add(m);
    }
    const pEl = document.getElementById('oracle-planes');
    if (pEl) pEl.textContent = `${data.flights.length} plane${data.flights.length === 1 ? '' : 's'} overhead`;
  }

  // #4 Live wind sway, GLSL FBM cloud cover & weather mood
  if (data.weather) {
    const w = data.weather;
    liveWindSpeed = Math.max(2, Math.min(65, w.windSpeedKmh || 6));
    liveWindRad = ((w.windDirectionDeg || 0) * Math.PI) / 180;
    if (skyMat?.uniforms?.cloudAmount && typeof w.cloudCoverPercent === 'number') {
      skyMat.uniforms.cloudAmount.value = 0.18 + (w.cloudCoverPercent / 100) * 0.72;
    }
    const wEl = document.getElementById('oracle-wind');
    if (wEl) wEl.textContent = `Wind ${Math.round(w.windSpeedKmh || 0)} km/h`;
  }

  // #5 Ontario 511 road surface condition (physically change asphalt sheen/tint) & live cam button
  if (data.roadCondition && roadMat) {
    const txt = (data.roadCondition.conditions || []).join(', ') || 'Reported';
    const lo = txt.toLowerCase();
    if (lo.includes('snow') || lo.includes('ice')) {
      roadMat.color.setHex(0xcbd6df);
      roadMat.roughness = lo.includes('ice') ? 0.18 : 0.78;
      roadMat.metalness = lo.includes('ice') ? 0.45 : 0.05;
    } else if (lo.includes('wet') || lo.includes('damp') || lo.includes('slush')) {
      roadMat.color.setHex(0xb8c0c6);
      roadMat.roughness = 0.25;
      roadMat.metalness = 0.35;
    } else {
      roadMat.color.setHex(0xffffff);
      roadMat.roughness = 0.88;
      roadMat.metalness = 0.0;
    }
    const rdEl = document.getElementById('oracle-road');
    if (rdEl) rdEl.textContent = `${data.roadCondition.road}: ${txt.slice(0, 26)}`;
  }

  if (Array.isArray(data.cameras) && data.cameras.length) {
    liveCameras = data.cameras;
    document.getElementById('btn-oracle-cam')?.classList.remove('hidden');
  }
  if (data.mapsKey && !localStorage.getItem('GOOGLE_MAPS_API_KEY')) {
    window.__ORACLE_MAPS_KEY = data.mapsKey;
  }
}

async function openGoogleBusinessInfo() {
  const modal = document.getElementById('biz-modal');
  const title = document.getElementById('biz-modal-title');
  const body = document.getElementById('biz-body');
  const lm = nearestLandmark();
  title.textContent = lm.name;
  body.innerHTML = '<p>Loading live Google Places API (New) details…</p>';
  modal.classList.remove('hidden');

  const key = localStorage.getItem('GOOGLE_MAPS_API_KEY') || window.__ORACLE_MAPS_KEY || '';
  if (!key) {
    body.innerHTML =
      `<p><strong>${lm.name}</strong></p>` +
      `<p>${lm.desc}</p>` +
      `<p class="modal-foot-note">To load live Google hours, rating, phone &amp; website right here, paste a Google Maps key (with <strong>Places API (New)</strong> enabled) inside the <strong>Street</strong> tab first — or open directly on <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lm.name + ' Listowel ON')}" target="_blank" rel="noopener">Google Maps ↗</a>.</p>`;
    return;
  }

  try {
    await loadGoogleMapsJS(key);
    const { Place } = await google.maps.importLibrary('places');
    const { places } = await Place.searchByText({
      textQuery: `${lm.name} Listowel Ontario`,
      fields: ['displayName', 'formattedAddress', 'rating', 'userRatingCount', 'nationalPhoneNumber', 'websiteURI', 'regularOpeningHours'],
      maxResultCount: 1,
    });
    const p = places?.[0];
    if (!p) {
      body.innerHTML = `<p>No matching Google listing found for <strong>${lm.name}</strong>.</p>`;
      return;
    }
    const hrs = p.regularOpeningHours?.weekdayDescriptions?.map(d => `<li>${d}</li>`).join('') || '';
    body.innerHTML =
      `<p><strong>${p.displayName || lm.name}</strong></p>` +
      (p.formattedAddress ? `<p>${p.formattedAddress}</p>` : '') +
      (p.rating ? `<p>Rating: <strong>${p.rating} ★</strong> (${p.userRatingCount || 0} reviews)</p>` : '') +
      (p.nationalPhoneNumber ? `<p>Phone: ${p.nationalPhoneNumber}</p>` : '') +
      (p.websiteURI ? `<p><a href="${p.websiteURI}" target="_blank" rel="noopener">Official website ↗</a></p>` : '') +
      (hrs ? `<ul class="about-list">${hrs}</ul>` : '');
  } catch (err) {
    body.innerHTML =
      `<p>Could not load live Places API (New) details (${err.message || 'check key & API enablement'}).</p>` +
      `<p class="modal-foot-note"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lm.name + ' Listowel ON')}" target="_blank" rel="noopener">Open on Google Maps ↗</a></p>`;
  }
}

function openOracleCamModal() {
  if (!liveCameras.length) return;
  const img = document.getElementById('cam-modal-img');
  const title = document.getElementById('cam-modal-title');
  const tabs = document.getElementById('cam-modal-tabs');
  const show = (c) => {
    title.textContent = `${c.highway ? c.highway + ' · ' : ''}${c.name}`;
    img.src = c.imageUrl;
  };
  tabs.innerHTML = '';
  liveCameras.forEach((c, idx) => {
    const b = document.createElement('button');
    b.className = 'filter-chip' + (idx === 0 ? ' active' : '');
    b.type = 'button';
    b.textContent = c.name.slice(0, 22);
    b.addEventListener('click', () => {
      tabs.querySelectorAll('.filter-chip').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      show(c);
    });
    tabs.appendChild(b);
  });
  show(liveCameras[0]);
  document.getElementById('cam-modal').classList.remove('hidden');
}

function updateAmbientLife(now, dt) {
  // Gentle live wind sway on alpha-cutout leafy trees driven by Oracle Open-Meteo wind speed!
  const swayAmp = Math.min(0.065, 0.008 + liveWindSpeed * 0.0008);
  const tSec = now * 0.0014;
  for (let i = 0; i < treeGroups.length; i += 2) {
    const tg = treeGroups[i];
    tg.rotation.z = Math.sin(tSec + i * 0.7) * swayAmp * Math.cos(liveWindRad);
    tg.rotation.x = Math.cos(tSec * 0.8 + i * 0.5) * swayAmp * 0.6;
  }
  // Synchronized dual-phase traffic signal cycling at Main St & Wallace Ave (14s cycle)
  if (liveSignalState) {
    const ph = (now * 0.001) % 14.0;
    const OFF = 0x222528;
    const RED = 0xff3b30, AMB = 0xffcc00, GRN = 0x34c759;
    const { nsRed, nsAmb, nsGrn, ewRed, ewAmb, ewGrn } = liveSignalState;
    if (ph < 5.5) {
      ewGrn.color.setHex(GRN); ewAmb.color.setHex(OFF); ewRed.color.setHex(OFF);
      nsGrn.color.setHex(OFF); nsAmb.color.setHex(OFF); nsRed.color.setHex(RED);
    } else if (ph < 7.0) {
      ewGrn.color.setHex(OFF); ewAmb.color.setHex(AMB); ewRed.color.setHex(OFF);
      nsGrn.color.setHex(OFF); nsAmb.color.setHex(OFF); nsRed.color.setHex(RED);
    } else if (ph < 12.5) {
      ewGrn.color.setHex(OFF); ewAmb.color.setHex(OFF); ewRed.color.setHex(RED);
      nsGrn.color.setHex(GRN); nsAmb.color.setHex(OFF); nsRed.color.setHex(OFF);
    } else {
      ewGrn.color.setHex(OFF); ewAmb.color.setHex(OFF); ewRed.color.setHex(RED);
      nsGrn.color.setHex(OFF); nsAmb.color.setHex(AMB); nsRed.color.setHex(OFF);
    }
  }

  for (const n of npcList) {
    n.t += dt * (n.rt.speed / 120) * n.dir;
    if (n.t > 1) { n.t = 1; n.dir = -1; } if (n.t < 0) { n.t = 0; n.dir = 1; }
    const dx = n.rt.x2 - n.rt.x1, dz = n.rt.z2 - n.rt.z1;
    const nx = n.rt.x1 + dx * n.t, nz = n.rt.z1 + dz * n.t;
    n.g.position.set(nx, getTerrainHeight(nx, nz) + 0.08, nz);
    n.g.rotation.y = Math.atan2(dx * n.dir, dz * n.dir);
    if (n.mixer) n.mixer.update(dt);
  }
  for (const c of trafficList) {
    c.dist += c.dir * c.speed * dt;
    if (c.dist > c.path.total) { c.dist = c.path.total; c.dir = -1; }
    if (c.dist < 0) { c.dist = 0; c.dir = 1; }
    const { pts, cum, w } = c.path;
    let seg = 0;
    while (seg < pts.length - 2 && cum[seg + 1] < c.dist) seg++;
    const segLen = Math.max(0.01, cum[seg + 1] - cum[seg]);
    const t = Math.max(0, Math.min(1, (c.dist - cum[seg]) / segLen));
    const [x1, z1] = pts[seg], [x2, z2] = pts[seg + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const nx = (-dz / len) * c.dir, nz = (dx / len) * c.dir;
    const tx = x1 + dx * t + nx * w;
    const tz = z1 + dz * t + nz * w;
    c.g.visible = !isInsideAnyBuilding(tx, tz);
    c.g.position.set(tx, getTerrainHeight(tx, tz) + 0.22, tz);
    c.g.rotation.y = Math.atan2(dx * c.dir, dz * c.dir);
  }
  for (const b of birdList) {
    b.ang += dt * b.sp;
    b.g.position.set(b.cx + Math.cos(b.ang) * b.rad, b.h + Math.sin(now * 0.002 + b.ang) * 2.5, b.cz + Math.sin(b.ang) * b.rad);
    b.g.rotation.y = -b.ang;
    const flap = Math.sin(now * 0.011 + b.ang * 3) * 0.45;
    b.wL.rotation.z = flap; b.wR.rotation.z = -flap;
  }
}

function drawWeatherOverlay() {
  const w = window.innerWidth, h = window.innerHeight;
  precipCtx.clearRect(0, 0, w, h);
  for (const d of precipDrops) {
    d.y += d.sp; d.x += d.snow ? Math.sin(d.y * 0.02) * 0.8 : -2.2;
    if (d.y > h) { d.y = -15; d.x = Math.random() * w; }
    if (d.x < 0) d.x = w;
    if (d.snow) {
      precipCtx.fillStyle = 'rgba(255,255,255,0.85)';
      precipCtx.beginPath(); precipCtx.arc(d.x, d.y, d.len * 0.55, 0, Math.PI * 2); precipCtx.fill();
    } else {
      precipCtx.strokeStyle = 'rgba(205,225,240,0.44)'; precipCtx.lineWidth = 1.25;
      precipCtx.beginPath(); precipCtx.moveTo(d.x, d.y); precipCtx.lineTo(d.x - 3, d.y + d.len); precipCtx.stroke();
    }
  }
}

init().catch(err => {
  console.error('Listowel World failed to initialize:', err);
  setLoadProgress(100, `Error: ${err.message}`, 'Failed');
});
