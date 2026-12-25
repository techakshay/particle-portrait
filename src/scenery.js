import * as THREE from 'three';
import { simpleVertex, spriteFragment, auraFragment, quadVertex } from './shaders.js';

const additive = (uniforms, vertexShader = simpleVertex, fragmentShader = spriteFragment) =>
  new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending,
  });

// ── Stars ─────────────────────────────────────────────────────
export function createStars(count, shared) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 220;
    pos[i * 3 + 1] = -20 + Math.random() * 110;
    pos[i * 3 + 2] = -70 - Math.random() * 50;
    const k = 0.25 + Math.pow(Math.random(), 3) * 0.9;
    const cool = Math.random();
    col.set([k * (0.75 + 0.25 * cool), k * 0.82, k * (1.0 - 0.15 * cool)], i * 3);
    size[i] = 0.16 + Math.random() * 0.3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const m = additive({ uScale: shared.uScale, uTime: shared.uTime, uTwinkle: { value: 0.55 } });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 0;
  return pts;
}

// ── Soft aura behind the portrait ─────────────────────────────
export function createAura(shared) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 }, uTime: shared.uTime },
    vertexShader: quadVertex, fragmentShader: auraFragment,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  mesh.renderOrder = 2;
  return mesh;
}

// ── City skyline + horizon haze (canvas texture) ─────────────
export function createSkyline() {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.renderOrder = 1;
  mesh.userData.build = (wWorld, hWorld, visFrac = 0.5) => {
    const W = 2048, H = Math.max(256, Math.min(2048, Math.round((W * hWorld) / wWorld)));
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    // V = on-screen part of the strip; below it is just ground filler.
    const V = H * visFrac;
    const horizon = V * 0.62;
    const g = c.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, 'rgba(40,10,70,0)');
    g.addColorStop(0.6, 'rgba(55,18,90,0.12)');
    g.addColorStop(1, 'rgba(105,45,140,0.38)');
    c.fillStyle = g; c.fillRect(0, 0, W, horizon);
    // a warmer glow pooled at the horizon, squashed so it never reaches the top edge
    c.save();
    c.translate(W * 0.5, horizon);
    c.scale(1, (horizon * 0.9) / (W * 0.5));
    const g2 = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.5);
    g2.addColorStop(0, 'rgba(160,70,150,0.35)');
    g2.addColorStop(1, 'rgba(160,70,150,0)');
    c.fillStyle = g2; c.fillRect(-W, -W * 0.5, W * 2, W * 0.5);
    c.restore();

    // two layers of buildings
    const layer = (base, hMin, hMax, shade, lights) => {
      let x = -20;
      while (x < W + 20) {
        const bw = 18 + Math.random() * 70;
        const bh = hMin + Math.random() * (hMax - hMin);
        const top = base - bh;
        c.fillStyle = shade;
        c.fillRect(x, top, bw, H - top);
        if (Math.random() < 0.18) c.fillRect(x + bw * 0.45, top - bh * 0.25, 2, bh * 0.25); // antenna
        if (lights) {
          for (let wy = top + 6; wy < base - 4; wy += 7) for (let wx = x + 4; wx < x + bw - 4; wx += 6) {
            if (Math.random() < 0.06) {
              const warm = Math.random() < 0.75;
              c.fillStyle = warm ? `rgba(255,${170 + Math.random() * 60},110,${0.35 + Math.random() * 0.5})`
                                 : `rgba(150,180,255,${0.3 + Math.random() * 0.4})`;
              c.fillRect(wx, wy, 2, 3);
            }
          }
        }
        x += bw + Math.random() * 6;
      }
    };
    layer(horizon + V * 0.06, V * 0.06, V * 0.26, '#0b0716', false);
    layer(horizon + V * 0.2, V * 0.08, V * 0.36, '#030207', true);
    c.fillStyle = '#020104';
    c.fillRect(0, horizon + V * 0.2, W, H);

    if (mat.map) mat.map.dispose();
    mat.map = new THREE.CanvasTexture(cv);
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.needsUpdate = true;
  };
  return mesh;
}

// ── Fireworks (small CPU particle pool) ──────────────────────
const PALETTES = [
  [[1.0, 0.3, 0.85], [0.75, 0.35, 1.0]],
  [[1.0, 0.78, 0.35], [1.0, 0.55, 0.25]],
  [[0.55, 1.0, 0.45], [0.95, 1.0, 0.4]],
  [[0.35, 0.8, 1.0], [0.7, 0.5, 1.0]],
  [[1.0, 0.45, 0.55], [1.0, 0.85, 0.6]],
];

export function createFireworks(pool, shared) {
  const pos = new Float32Array(pool * 3), col = new Float32Array(pool * 3), size = new Float32Array(pool);
  const vel = new Float32Array(pool * 3), base = new Float32Array(pool * 3);
  const age = new Float32Array(pool).fill(1e9), life = new Float32Array(pool).fill(1), sz0 = new Float32Array(pool);
  let cursor = 0;

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const m = additive({ uScale: shared.uScale, uTime: shared.uTime, uTwinkle: { value: 0 } });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 3;

  function spawn(x, y, z, vx, vy, vz, c, s, l) {
    const i = cursor; cursor = (cursor + 1) % pool;
    pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); base.set(c, i * 3);
    age[i] = 0; life[i] = l; sz0[i] = s;
  }

  function burst(x, y, z, scale = 1) {
    const pal = PALETTES[(Math.random() * PALETTES.length) | 0];
    const ring = Math.random() < 0.35;
    const n = ring ? 110 : 170;
    const speed = (2.6 + Math.random() * 1.6) * scale;
    for (let k = 0; k < n; k++) {
      let dx, dy, dz;
      if (ring) {
        const a = (k / n) * Math.PI * 2;
        dx = Math.cos(a); dy = Math.sin(a); dz = (Math.random() - 0.5) * 0.15;
      } else {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        dx = r * Math.cos(a); dy = u; dz = r * Math.sin(a);
      }
      const sp = speed * (ring ? 0.95 + Math.random() * 0.1 : 0.55 + Math.random() * 0.45);
      const c = pal[Math.random() < 0.7 ? 0 : 1];
      spawn(x, y, z, dx * sp, dy * sp, dz * sp, c, 0.16 + Math.random() * 0.1, 1.5 + Math.random() * 1.1);
    }
    spawn(x, y, z, 0, 0, 0, [1, 0.95, 0.9], 1.6, 0.18); // flash
  }

  function update(dt) {
    const drag = Math.pow(0.28, dt);
    for (let i = 0; i < pool; i++) {
      const a = (age[i] += dt);
      if (a > life[i]) { size[i] = 0; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
      vel[i * 3] *= drag; vel[i * 3 + 1] = vel[i * 3 + 1] * drag - 1.1 * dt; vel[i * 3 + 2] *= drag;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const t = a / life[i];
      let k = Math.pow(1 - t, 1.6) * 1.4;
      if (t > 0.6) k *= 0.55 + 0.45 * Math.random(); // crackle as it dies
      col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
      size[i] = sz0[i] * (1 - t * 0.5);
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
  }

  return { points: pts, burst, update };
}
