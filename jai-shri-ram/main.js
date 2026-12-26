import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from './config.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const RENDER = q.has('render');
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const k = (a, b, t) => clamp01((t - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, x) => { const t = k(a, b, x); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── Static UI text ────────────────────────────────────────────
$('fname').textContent = CONFIG.fileName;
$('handle').textContent = CONFIG.handle;
$('cap1').textContent = CONFIG.caption.line1;
$('cap2').innerHTML = CONFIG.caption.line2;
$('whisper').textContent = CONFIG.introWhisper;
$('endTitle').textContent = CONFIG.endTitle;
$('endLine').textContent = CONFIG.endLine;
$('edTitle').textContent = `jai_shri_ram.js — ${CONFIG.handle}`;
$('edHandle').textContent = CONFIG.handle;
const railLabels = ['नाम', 'रूप', ...CONFIG.chapters.map((c) => c.label), 'प्रणाम'];
$('rail').innerHTML = railLabels.map((l) => `<span>${l}</span>`).join('');
const railEls = [...$('rail').children];
const marqueeText = 'जय श्री राम · JAI SHRI RAM · जय बजरंगबली · 108 × 100 · MADE WITH CODE · ';
$('marquee').textContent = marqueeText.repeat(3);

// ── Load font + image ─────────────────────────────────────────
await Promise.all(CONFIG.variants.map((v) => document.fonts.load(`700 80px ${CONFIG.font}`, v))).catch(() => {});
await document.fonts.ready;
const img = new Image();
img.src = CONFIG.image;
await img.decode();
const A = img.naturalWidth / img.naturalHeight; // image spans x∈[-A/2,A/2], y∈[-.5,.5]

// ── Text atlas: each phrase variant on its own row ────────────
function buildAtlas(variants) {
  const H = 128, pad = 10;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = `700 ${Math.round(H * 0.64)}px ${CONFIG.font}`;
  ctx.font = font;
  const widths = variants.map((v) => Math.ceil(ctx.measureText(v).width) + pad * 2);
  c.width = Math.max(...widths);
  c.height = H * variants.length;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  variants.forEach((v, i) => ctx.fillText(v, pad, H * i + H * 0.55));
  const rects = variants.map((_, i) => ({
    u0: 0, u1: widths[i] / c.width,
    v0: 1 - ((i + 1) * H) / c.height, v1: 1 - (i * H) / c.height,
    aspect: widths[i] / H,
  }));
  return { canvas: c, rects };
}
const atlas = buildAtlas(CONFIG.variants);

// ── Lay the phrase out in lines until it fills the picture ───
const lumCanvas = document.createElement('canvas');
lumCanvas.width = 200; lumCanvas.height = Math.round(200 / A);
const lctx = lumCanvas.getContext('2d', { willReadFrequently: true });
lctx.drawImage(img, 0, 0, lumCanvas.width, lumCanvas.height);
const lum = lctx.getImageData(0, 0, lumCanvas.width, lumCanvas.height).data;
const lumAt = (x, y) => {
  const px = Math.min(lumCanvas.width - 1, Math.max(0, Math.round((x / A + 0.5) * lumCanvas.width)));
  const py = Math.min(lumCanvas.height - 1, Math.max(0, Math.round((0.5 - y) * lumCanvas.height)));
  const i = (py * lumCanvas.width + px) * 4;
  return (lum[i] * 0.2126 + lum[i + 1] * 0.7152 + lum[i + 2] * 0.0722) / 255;
};

const introPt = { x: (CONFIG.intro.x - 0.5) * A, y: 0.5 - CONFIG.intro.y };
function layout(h, out) {
  const rnd = mulberry32(108);
  const last = atlas.rects.length - 1;
  let count = 0, heroDone = false;
  for (let y = 0.5 - h / 2; y > -0.5; y -= h) {
    let x = -A / 2 - rnd() * atlas.rects[0].aspect * h;
    while (x < A / 2) {
      const r = rnd();
      let v = r < 0.8 ? 0 : r < 0.94 ? 1 : last;
      let hero = 0;
      if (!heroDone && Math.abs(y - introPt.y) <= h / 2 && x + atlas.rects[last].aspect * h >= introPt.x) {
        v = last; hero = 1; heroDone = true;
      }
      const w = atlas.rects[v].aspect * h;
      const cx = x + w / 2;
      const seed = rnd();
      if (cx > -A / 2 && cx < A / 2) {
        count++;
        if (out) out.push({ x: cx, y, w, h, v, hero, seed });
      }
      x += w;
    }
  }
  return count;
}
// Largest line height that still gives at least N words.
let lo = 0.0004, hi = 0.2;
for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (layout(mid) >= CONFIG.words) lo = mid; else hi = mid; }
const rowH = lo;
let words = [];
layout(rowH, words);
// Trim to exactly N by dropping the darkest (least visible) words.
if (words.length > CONFIG.words) {
  const extra = words.length - CONFIG.words;
  const drop = new Set(
    words.map((w, i) => [lumAt(w.x, w.y) + (w.hero ? 9 : 0), i]).sort((a, b) => a[0] - b[0]).slice(0, extra).map((p) => p[1]),
  );
  words = words.filter((_, i) => !drop.has(i));
}
const N = words.length;
const heroWord = words.find((w) => w.hero) || words[Math.floor(N / 2)];

// ── Renderer ──────────────────────────────────────────────────
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: RENDER });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 1);
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
camera.position.z = 5;

const atlasTex = new THREE.CanvasTexture(atlas.canvas);
atlasTex.colorSpace = THREE.SRGBColorSpace;
atlasTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const imageTex = new THREE.Texture(img);
imageTex.colorSpace = THREE.SRGBColorSpace;
imageTex.needsUpdate = true;

const PASTELS = ['#ffe28a', '#ffb3c7', '#c9b6ff', '#ffc89a', '#b8f0d0', '#a9d6ff'].map((c) => new THREE.Color(c));
const iBox = new Float32Array(N * 4), iRect = new Float32Array(N * 4), iPastel = new Float32Array(N * 3), iMeta = new Float32Array(N * 2);
words.forEach((w, i) => {
  const r = atlas.rects[w.v];
  iBox.set([w.x, w.y, w.w, w.h], i * 4);
  iRect.set([r.u0, r.v0, r.u1, r.v1], i * 4);
  const p = PASTELS[Math.floor(w.seed * PASTELS.length)];
  iPastel.set([p.r, p.g, p.b], i * 3);
  iMeta.set([w.hero, w.seed], i * 2);
});
const base = new THREE.PlaneGeometry(1, 1);
const geo = new THREE.InstancedBufferGeometry();
geo.index = base.index;
geo.setAttribute('position', base.attributes.position);
geo.setAttribute('uv', base.attributes.uv);
geo.setAttribute('iBox', new THREE.InstancedBufferAttribute(iBox, 4));
geo.setAttribute('iRect', new THREE.InstancedBufferAttribute(iRect, 4));
geo.setAttribute('iPastel', new THREE.InstancedBufferAttribute(iPastel, 3));
geo.setAttribute('iMeta', new THREE.InstancedBufferAttribute(iMeta, 2));
geo.instanceCount = N;

const U = {
  uAtlas: { value: atlasTex }, uImage: { value: imageTex }, uAspect: { value: A },
  uColorMix: { value: 0 }, uGain: { value: 1 }, uHero: { value: 1 }, uWave: { value: -9 },
  uFade: { value: 0 }, uTime: { value: 0 },
};
const mosaic = new THREE.Mesh(geo, new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    attribute vec4 iBox; attribute vec4 iRect; attribute vec3 iPastel; attribute vec2 iMeta;
    varying vec2 vUv; varying vec2 vWorld; varying vec3 vPastel; varying vec2 vMeta;
    void main(){
      vec2 p = iBox.xy + position.xy * iBox.zw;
      vUv = mix(iRect.xy, iRect.zw, uv);
      vWorld = p; vPastel = iPastel; vMeta = iMeta;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uAtlas; uniform sampler2D uImage;
    uniform float uAspect, uColorMix, uGain, uHero, uWave, uFade, uTime;
    varying vec2 vUv; varying vec2 vWorld; varying vec3 vPastel; varying vec2 vMeta;
    void main(){
      vec4 g = texture2D(uAtlas, vUv);
      if (g.a < 0.004) discard;
      // the picture shows through the letters, pixel by pixel
      vec3 im = texture2D(uImage, vec2(vWorld.x / uAspect + 0.5, vWorld.y + 0.5)).rgb;
      float l = dot(im, vec3(0.2126, 0.7152, 0.0722));
      im = mix(vec3(l), im, 1.18) * uGain;
      vec3 col = mix(vPastel * (0.75 + 0.25 * sin(uTime * 1.3 + vMeta.y * 40.0)), im, uColorMix);
      // the first word, glowing gold
      col = mix(col, vec3(1.0, 0.82, 0.42) * 1.8, vMeta.x * uHero);
      // shimmer of light travelling across the text
      float w = exp(-pow((vWorld.x * 0.55 - vWorld.y - uWave) * 7.0, 2.0));
      col *= 1.0 + w * 0.9;
      gl_FragColor = vec4(col * g.rgb * g.a * uFade, 1.0);
    }`,
}));
mosaic.frustumCulled = false;
scene.add(mosaic);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.35, 0.5);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ── Layout / resize ───────────────────────────────────────────
const artEl = $('art');
let viewW = 1, viewH = 1, cssW = 1, cssH = 1, Z0 = 24;
function resize() {
  cssW = artEl.clientWidth; cssH = artEl.clientHeight;
  renderer.setSize(cssW, cssH, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(cssW, cssH);
  bloom.resolution.set(cssW * 0.5, cssH * 0.5);
  const aspect = cssW / cssH;
  const contain = Math.max(1, A / aspect), cover = Math.min(1, A / aspect);
  viewH = lerp(cover, contain, 0.5);
  viewW = viewH * aspect;
  camera.left = -viewW / 2; camera.right = viewW / 2; camera.top = viewH / 2; camera.bottom = -viewH / 2;
  camera.updateProjectionMatrix();
  // open on a few big lines of text: ~13% of the art height per line
  Z0 = Math.min(80, Math.max(8, (cssH * 0.13) / (rowH * (cssH / viewH))));
}
resize();
addEventListener('resize', resize);

// ── Camera choreography ───────────────────────────────────────
const P = (c) => ({ x: (c.x - 0.5) * A, y: 0.5 - c.y });
const heroPt = { x: heroWord.x, y: heroWord.y };
const T_HOLD = 2.4, T_OUT = 7.0, T_FULL = 8.4, CH = 2.7;
const chapters = CONFIG.chapters.map((c) => ({ ...P(c), z: c.zoom }));
const T_TOUR_END = T_FULL + chapters.length * CH;
const T_BACK = T_TOUR_END + 1.6;
const T_END = T_BACK + 0.4;

function cameraAt(t) {
  if (t < T_HOLD) return { x: heroPt.x, y: heroPt.y, z: Z0 * (1 + 0.025 * t) };
  if (t < T_OUT) {
    const p = ease(k(T_HOLD, T_OUT, t));
    const z0 = Z0 * (1 + 0.025 * T_HOLD);
    const z = Math.exp(lerp(Math.log(z0), 0, p));
    const f = (1 / z - 1 / z0) / (1 - 1 / z0); // keeps the first word anchored, then drifts to centre
    return { x: heroPt.x * (1 - f), y: heroPt.y * (1 - f), z };
  }
  if (t < T_FULL) return { x: 0, y: 0, z: 1 + 0.02 * k(T_OUT, T_FULL, t) };
  if (t < T_TOUR_END) {
    const i = Math.min(chapters.length - 1, Math.floor((t - T_FULL) / CH));
    const local = t - T_FULL - i * CH;
    const a = i === 0 ? { x: 0, y: 0, z: 1.02 } : { ...chapters[i - 1], z: chapters[i - 1].z * 1.06 };
    const b = chapters[i];
    const e = ease(k(0, 1.3, local));
    const dip = 1 + 0.5 * Math.sin(Math.PI * e) * (i === 0 ? 0 : 1);
    const z = Math.exp(lerp(Math.log(a.z), Math.log(b.z), e)) / dip;
    const push = 1 + 0.06 * k(1.3, CH, local);
    return { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), z: z * push };
  }
  const last = chapters[chapters.length - 1];
  const e = ease(k(T_TOUR_END, T_BACK, t));
  const z = Math.exp(lerp(Math.log(last.z * 1.06), 0, e));
  return { x: last.x * (1 - e), y: last.y * (1 - e), z: z * (1 + 0.015 * Math.sin(t * 0.4) * k(T_BACK, T_BACK + 2, t)) };
}

// ── Pills: a few words light up during the tour ──────────────
const pillsEl = $('pills');
const pills = chapters.map((c, i) => {
  const near = words
    .map((w) => ({ w, d: Math.hypot(w.x - c.x, (w.y - c.y) * 1.4) }))
    .filter((o) => o.d > 0.06 && o.d < 0.16)
    .sort((a, b) => a.w.seed - b.w.seed);
  const pick = [near[0]?.w, near.find((o) => Math.abs(o.w.x - (near[0]?.w.x ?? 0)) > 0.12)?.w].filter(Boolean);
  return pick.map((w, j) => {
    const el = document.createElement('div');
    el.className = j === 0 ? 'pill' : 'pill tag';
    el.textContent = j === 0 ? CONFIG.heroText : CONFIG.handle;
    pillsEl.appendChild(el);
    return { el, w, chapter: i };
  });
}).flat();

// ── Code panel typing itself ──────────────────────────────────
const chapterList = CONFIG.chapters.map((c) => `"${c.label}"`);
const visitTokens = [['v', 'camera'], ['p', '.'], ['f', 'visit'], ['p', '([']];
chapterList.forEach((s, i) => { visitTokens.push(['s', s]); if (i < chapterList.length - 1) visitTokens.push(['p', ', ']); });
visitTokens.push(['p', ']);']);
const CODE = [
  { at: 0.3, t: [['c', `// I wrote "${CONFIG.phrase}" ${CONFIG.words.toLocaleString('en-IN')} times 🙏`]] },
  { at: 2.2, t: [['k', 'const '], ['v', 'naam'], ['p', ' = '], ['s', `"${CONFIG.phrase}"`], ['p', ';'], ['c', '  // 108 × 100']] },
  { at: 3.6, t: [['v', 'page'], ['p', '.'], ['f', 'write'], ['p', '(naam, { '], ['v', 'times'], ['p', ': '], ['n', String(CONFIG.words)], ['p', ' });']] },
  { at: 6.4, t: [['v', 'words'], ['p', '.'], ['f', 'traceForm'], ['p', '('], ['s', '"hanuman.jpg"'], ['p', ').'], ['f', 'glow'], ['p', '();']] },
  { at: T_FULL, t: visitTokens },
  { at: T_TOUR_END + 0.2, t: [['v', 'bhakti'], ['p', '.'], ['f', 'amplify'], ['p', '('], ['n', 'Infinity'], ['p', ');'], ['c', ' // जय बजरंगबली']] },
];
const seg = 'Segmenter' in Intl ? new Intl.Segmenter('hi', { granularity: 'grapheme' }) : null;
const graphemes = (s) => (seg ? [...seg.segment(s)].map((x) => x.segment) : Array.from(s));
CODE.forEach((line) => { line.g = line.t.map(([c, s]) => [c, graphemes(s)]); line.len = line.g.reduce((n, [, g]) => n + g.length, 0); });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let lastCodeKey = '';
function renderCode(t) {
  const CPS = 34;
  const shown = CODE.map((l) => Math.max(0, Math.min(l.len, Math.floor((t - l.at) * CPS))));
  const key = shown.join(',');
  if (key === lastCodeKey) return;
  lastCodeKey = key;
  let cur = 0;
  shown.forEach((n, i) => { if (n > 0) cur = i; });
  const html = CODE.map((l, i) => {
    if (shown[i] <= 0 && i > 0) return '';
    let left = shown[i], out = '';
    for (const [c, g] of l.g) {
      if (left <= 0) break;
      out += `<span class="t-${c}">${esc(g.slice(0, left).join(''))}</span>`;
      left -= g.length;
    }
    const caret = i === cur ? '<span class="caret"></span>' : '';
    return `<div class="row${i === cur ? ' cur' : ''}"><span class="ln">${i + 1}</span><span>${out}${caret}</span></div>`;
  }).join('');
  $('code').innerHTML = html;
  $('ln').textContent = `Ln ${cur + 1}, Col ${shown[cur] + 1}`;
}

// ── Main loop ─────────────────────────────────────────────────
const clock = new THREE.Clock();
let T = q.has('t') ? parseFloat(q.get('t')) : 0;
let restartAt = -1;
const replay = () => { if (restartAt < 0) restartAt = clock.elapsedTime; };
$('stage').addEventListener('click', replay);
addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R' || e.key === ' ') replay(); });
const fmtZoom = (z) => `zoom ${z.toFixed(1)}×`;
const v3 = new THREE.Vector3();

function drawFrame(time) {
  U.uTime.value = time;

  let master = RENDER ? 1 : k(0, 0.8, T);
  if (restartAt >= 0) {
    const f = (time - restartAt) / 0.6;
    master *= Math.max(0, 1 - f);
    if (f >= 1) { T = 0; restartAt = -1; lastCodeKey = ''; }
  }
  if (q.has('loop') && T > T_END + 7 && restartAt < 0) replay();
  U.uFade.value = master;

  const cam = cameraAt(T);
  camera.position.set(cam.x, cam.y, 5);
  camera.zoom = cam.z;
  camera.updateProjectionMatrix();

  U.uColorMix.value = T < T_OUT ? smooth(Z0 * 0.55, 2.5, cam.z) : 1;
  U.uGain.value = lerp(1.45, 2.9, smooth(6, 1, cam.z));
  U.uHero.value = 1 - k(3.6, 5.6, T);
  const wavePeriod = 4.2;
  U.uWave.value = T > T_END ? -1.2 + (((T - T_END) % wavePeriod) / wavePeriod) * 2.6 : -9;

  // HUD
  const visible = cam.z < 1.08 ? N : Math.min(N, Math.max(1, Math.round(N / (cam.z * cam.z))));
  $('count').textContent = `words ${visible.toLocaleString('en-IN')} · mala ${Math.floor(visible / 108)}`;
  $('zoom').textContent = fmtZoom(cam.z);
  let rail = 0, mode = 'ZOOM';
  if (T >= T_OUT) { rail = 1; mode = 'FORM'; }
  if (T >= T_FULL) { rail = 2 + Math.min(chapters.length - 1, Math.floor((T - T_FULL) / CH)); mode = 'FOCUS'; }
  if (T >= T_TOUR_END) { rail = railEls.length - 1; mode = 'BHAKTI'; }
  railEls.forEach((el, i) => el.classList.toggle('on', i === rail));
  $('mode').textContent = mode;
  $('whisper').classList.toggle('on', T > 0.9 && T < 5.4);
  $('end').classList.toggle('on', T > T_END);
  $('prog').style.width = `${(Math.min(1, T / (T_END + 3)) * 100).toFixed(2)}%`;

  // pills follow their words
  for (const p of pills) {
    const local = T - T_FULL - p.chapter * CH;
    const on = local > 1.35 && local < CH - 0.15;
    p.el.classList.toggle('on', on);
    v3.set(p.w.x, p.w.y, 0).project(camera);
    p.el.style.left = `${((v3.x + 1) / 2) * 100}%`;
    p.el.style.top = `${((1 - v3.y) / 2) * 100}%`;
  }

  renderCode(T);
  composer.render();
}

if (RENDER) document.body.classList.add('render');
document.body.classList.add('ready');
if (RENDER) {
  // Frame-by-frame export: the recorder calls __frame(t) for each video frame.
  // CSS fades/animations are paused and seeked to the same clock.
  const animStart = new WeakMap();
  window.__frame = (t) => {
    T = t;
    drawFrame(t);
    for (const a of document.getAnimations()) {
      if (!animStart.has(a)) { animStart.set(a, t); a.pause(); }
      a.currentTime = (t - animStart.get(a)) * 1000;
    }
    return true;
  };
  window.__duration = T_END + 4.5;
  window.__ready = true;
} else {
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 1 / 20);
    T += dt;
    drawFrame(clock.elapsedTime);
  });
}
