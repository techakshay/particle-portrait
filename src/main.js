import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { CONFIG } from './config.js';
import { loadImage, samplePortrait, sampleName } from './sampler.js';
import { swarmVertex, spriteFragment, gradeShader } from './shaders.js';
import { createStars, createAura, createSkyline, createFireworks } from './scenery.js';

// ── Setup ─────────────────────────────────────────────────────
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
const DPR = Math.min(devicePixelRatio || 1, isMobile ? 1.75 : 2);
const FOV = 35;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const q = new URLSearchParams(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 1);
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.1, 500);
const shared = { uTime: { value: 0 }, uScale: { value: 1 } };

// ── Particle targets from the portrait + name ────────────────
await document.fonts?.ready;
const img = await loadImage(CONFIG.portrait);
const portrait = samplePortrait(img, isMobile ? CONFIG.particlesMobile : CONFIG.particlesDesktop, 10);
const name = sampleName(
  CONFIG.name,
  { font: CONFIG.nameFont, weight: CONFIG.nameWeight, tracking: CONFIG.nameTracking },
  Math.min(portrait.width * 0.58, 1.25 * CONFIG.name.length),
  portrait.spacing,
);

const P = portrait.count, Qn = name.count, N = P + Qn;

// Place the name under the portrait, then center the whole composition.
let nTop = -Infinity, nBot = Infinity;
for (let i = 0; i < Qn; i++) { const y = name.points[i * 8 + 1]; nTop = Math.max(nTop, y); nBot = Math.min(nBot, y); }
const portraitBottom = -portrait.height / 2;
const nameShift = portraitBottom - 0.55 - nTop;
const groupTop = portrait.height / 2, groupBot = nBot + nameShift;
const centerY = (groupTop + groupBot) / 2;
const compH = groupTop - groupBot, compW = portrait.width;

const aTarget = new Float32Array(N * 3), aColor = new Float32Array(N * 3);
const aBright = new Float32Array(N), aKind = new Float32Array(N), aOrder = new Float32Array(N);
for (let i = 0; i < P; i++) {
  const s = portrait.points.subarray(i * 7, i * 7 + 7);
  aTarget.set([s[0], s[1] - centerY, s[2]], i * 3);
  aColor.set([s[3], s[4], s[5]], i * 3);
  aBright[i] = s[6];
  aOrder[i] = (groupTop - s[1]) / portrait.height;
}
for (let j = 0; j < Qn; j++) {
  const s = name.points.subarray(j * 8, j * 8 + 8), i = P + j;
  aTarget.set([s[0], s[1] + nameShift - centerY, s[2]], i * 3);
  aColor.set([s[3], s[4], s[5]], i * 3);
  aBright[i] = s[6];
  aKind[i] = 1;
  aOrder[i] = s[7];
}

// Lattice sphere (Fibonacci) mapped top→bottom onto the targets so the
// sphere "unrolls" into the face rather than scrambling at random.
const sorted = [...Array(N).keys()].sort((a, b) => aTarget[b * 3 + 1] - aTarget[a * 3 + 1]);
const aSphere = new Float32Array(N * 3), aStart = new Float32Array(N * 3), aSeed = new Float32Array(N * 4);
const R = compH * 0.36, GA = Math.PI * (3 - Math.sqrt(5));
for (let k = 0; k < N; k++) {
  const i = sorted[k];
  const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), phi = k * GA;
  aSphere.set([Math.cos(phi) * r * R, y * R, Math.sin(phi) * r * R], i * 3);
}
for (let i = 0; i < N; i++) {
  const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
  const d = R * (1.1 + 2.4 * Math.pow(Math.random(), 0.7));
  aStart.set([Math.cos(a) * rr * d * 1.5, u * d * 0.75 + 1.0, Math.sin(a) * rr * d - 2], i * 3);
  aSeed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
}

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(aTarget, 3));
geo.setAttribute('aTarget', new THREE.BufferAttribute(aTarget, 3));
geo.setAttribute('aSphere', new THREE.BufferAttribute(aSphere, 3));
geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 4));
geo.setAttribute('aBright', new THREE.BufferAttribute(aBright, 1));
geo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
geo.setAttribute('aOrder', new THREE.BufferAttribute(aOrder, 1));

const U = {
  uTime: shared.uTime, uScale: shared.uScale,
  uSize: { value: portrait.spacing * 1.7 },
  uIntro: { value: 0 }, uP1: { value: 0 }, uP2: { value: 0 }, uP3: { value: 0 },
  uSpin: { value: 0 }, uBreath: { value: 0 }, uIdle: { value: 0 },
  uPulseY: { value: 99 }, uPulseAmt: { value: 0 }, uShimmer: { value: -1 },
  uMaster: { value: 1 },
  uPointer: { value: new THREE.Vector3(999, 999, 0) }, uPointerAmt: { value: 0 },
};
const swarm = new THREE.Points(geo, new THREE.ShaderMaterial({
  uniforms: U, vertexShader: swarmVertex, fragmentShader: spriteFragment,
  transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
}));
swarm.frustumCulled = false;
swarm.renderOrder = 4;

// ── Scenery ───────────────────────────────────────────────────
const stars = createStars(isMobile ? 700 : 1400, shared);
const skyline = createSkyline();
const aura = createAura(shared);
aura.position.z = -4;
const fireworks = createFireworks(isMobile ? 1600 : 3000, shared);
scene.add(stars, skyline, aura, fireworks.points, swarm);

// ── Post-processing: trails → bloom → grade ──────────────────
const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
composer.addPass(new RenderPass(scene, camera));
const afterimage = new AfterimagePass(0.88);
composer.addPass(afterimage);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.0, 0.3);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass(gradeShader); // after sRGB conversion so grain stays subtle
composer.addPass(grade);

// ── Layout ────────────────────────────────────────────────────
let baseDist = 30, lookY = 0, viewW = 10, viewH = 10;
function layout() {
  const w = innerWidth, h = innerHeight, aspect = w / h;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w * (isMobile ? 0.5 : 0.75), h * (isMobile ? 0.5 : 0.75));

  const dH = compH / 2 / TAN / 0.74;
  const dW = compW / 2 / (TAN * aspect) / (aspect < 0.8 ? 0.97 : 0.9);
  baseDist = Math.max(dH, dW);
  viewH = 2 * TAN * baseDist; viewW = viewH * aspect;
  lookY = -viewH * 0.06;

  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  shared.uScale.value = size.y / (2 * TAN);

  // skyline strip far behind, glued to the bottom of the frame
  const zS = -40, dist = baseDist - zS;
  const vh = 2 * TAN * dist, vw = vh * aspect;
  const visible = vh * 0.26, below = vh * 0.6;
  const pw = vw * 1.7, ph = visible + below;
  skyline.scale.set(pw, ph, 1);
  skyline.position.set(0, lookY - vh / 2 + visible - ph / 2, zS);
  skyline.userData.build(pw, ph, visible / ph);

  aura.scale.set(compW * 2.4, compH * 1.9, 1);
}
layout();
addEventListener('resize', layout);

// ── Pointer: parallax + ripple ────────────────────────────────
const pointer = { x: 0, y: 0, sx: 0, sy: 0, last: -10, ndc: new THREE.Vector2() };
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / innerHeight) * 2 + 1;
  pointer.ndc.set(pointer.x, pointer.y);
  pointer.last = clock.elapsedTime;
});

// Replay: double-click / double-tap / R / space.
let restartAt = -1, lastTap = 0;
const replay = () => { if (restartAt < 0) restartAt = clock.elapsedTime; };
addEventListener('dblclick', replay);
addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch') return;
  const now = performance.now();
  if (now - lastTap < 320) replay();
  lastTap = now;
});
addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R' || e.key === ' ') replay(); });

// ── Timeline ──────────────────────────────────────────────────
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const k = (a, b, t) => clamp01((t - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const clock = new THREE.Clock();
let T = q.has('t') ? parseFloat(q.get('t')) : reducedMotion ? 15 : 0;
let nextBurst = 4.2;

function timeline(T, time) {
  U.uIntro.value = k(0.2, 2.8, T);
  U.uP1.value = k(1.4, 5.2, T);
  U.uSpin.value = T * 0.42;
  U.uBreath.value = k(4.6, 5.8, T) * (1 - k(7.6, 8.6, T));
  U.uP2.value = k(7.4, 12.2, T);
  U.uP3.value = k(10.8, 14.4, T);
  const pulse = k(12.4, 15.2, T);
  U.uPulseY.value = THREE.MathUtils.lerp(compH / 2 + 1.5, -compH / 2 - 1.5, ease(pulse));
  U.uPulseAmt.value = Math.sin(Math.PI * pulse);
  U.uIdle.value = ease(k(12.8, 15.5, T));
  U.uShimmer.value = T > 14 ? (((T - 14) * 0.16) % 1.8) - 0.4 : -1;

  afterimage.uniforms.damp.value = THREE.MathUtils.lerp(0.9, 0.74, k(12.5, 15.5, T));
  aura.material.uniforms.uAmt.value = 0.02 * k(1, 5, T) + 0.05 * ease(k(11.5, 15.5, T));
  bloom.strength = 0.7 + 0.35 * U.uPulseAmt.value;

  // camera: slow dolly-in, gentle drift, pointer parallax
  pointer.sx += (pointer.x - pointer.sx) * 0.04;
  pointer.sy += (pointer.y - pointer.sy) * 0.04;
  const dolly = 1 + 0.42 * (1 - ease(k(0, 13.5, T)));
  const drift = Math.sin(time * 0.11) * 0.06 * baseDist * 0.1;
  camera.position.set(
    drift + pointer.sx * baseDist * 0.035,
    lookY + pointer.sy * baseDist * 0.022 + Math.sin(time * 0.17) * 0.12,
    baseDist * dolly,
  );
  camera.lookAt(0, lookY, 0);
}

function fireworksTick(T, dt) {
  if (T >= nextBurst) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const z = -16 - Math.random() * 10;
    const dist = baseDist - z, vh = 2 * TAN * dist, vw = vh * camera.aspect;
    const x = side * vw * (0.28 + Math.random() * 0.2);
    const y = lookY + vh * (0.05 + Math.random() * 0.33);
    fireworks.burst(x, y, z, 1 + (dist / baseDist - 1) * 0.6);
    nextBurst = T + (T < 12 ? 3.2 + Math.random() * 2.5 : 1.8 + Math.random() * 3.2);
  }
  fireworks.update(dt);
}

// ── Loop ──────────────────────────────────────────────────────
document.body.classList.add('ready');
const debug = q.has('debug') ? { frames: 0, cpu: 0, t0: 0 } : null;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const time = clock.elapsedTime;
  T += dt;
  shared.uTime.value = time;
  grade.uniforms.uTime.value = time;

  if (restartAt >= 0) {
    const f = (time - restartAt) / 0.8;
    U.uMaster.value = Math.max(0, 1 - f);
    if (f >= 1) { T = 0; nextBurst = 4.2; restartAt = -1; U.uMaster.value = 1; }
  }

  timeline(T, time);

  // ripple where the pointer hovers (only once the portrait holds)
  ray.setFromCamera(pointer.ndc, camera);
  if (ray.ray.intersectPlane(plane, hit)) U.uPointer.value.copy(hit);
  const active = clamp01(1 - (time - pointer.last) / 1.2);
  U.uPointerAmt.value += (active * U.uIdle.value - U.uPointerAmt.value) * 0.08;

  fireworksTick(T, dt);
  const c0 = performance.now();
  composer.render();
  if (debug) {
    debug.frames++; debug.cpu += performance.now() - c0;
    if (time - debug.t0 > 2) {
      Object.assign(window.__stats = {}, { fps: Math.round(debug.frames / (time - debug.t0)), renderCpuMs: +(debug.cpu / debug.frames).toFixed(2), particles: N });
      debug.frames = 0; debug.cpu = 0; debug.t0 = time;
    }
  }
});
