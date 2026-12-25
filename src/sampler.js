// Turns an image (and a word) into particle target positions by
// reading canvas pixels. Every dot of the final portrait comes from here.

export async function loadImage(src) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  await img.decode();
  return img;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Separable box blur, run twice (≈ gaussian).
function blur(src, w, h, r) {
  if (r < 1) return src.slice();
  let a = src.slice();
  const b = new Float32Array(src.length);
  const inv = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += a[row + Math.min(w - 1, Math.max(0, k))];
      for (let x = 0; x < w; x++) {
        b[row + x] = acc * inv;
        acc += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += b[Math.min(h - 1, Math.max(0, k)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc * inv;
        acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

/**
 * Sample a portrait into a hex grid of glowing dots.
 * Returns { points: Float32Array [x,y,z,r,g,b,bright]*, count, width, height, spacing }
 * in world units, where the portrait is `worldHeight` tall and centered on 0,0.
 */
export function samplePortrait(img, target, worldHeight = 10) {
  const W = 440;
  const H = Math.round((W * img.naturalHeight) / img.naturalWidth);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;

  const L = new Float32Array(N), A = new Float32Array(N);
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  let transparent = 0;
  for (let i = 0; i < N; i++) {
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    R[i] = r; G[i] = g; B[i] = b;
    L[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    A[i] = data[i * 4 + 3] / 255;
    if (A[i] < 0.5) transparent++;
  }
  // No transparency → fall back to a soft oval mask.
  if (transparent < N * 0.02) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x / W - 0.5) / 0.46, dy = (y / H - 0.47) / 0.5;
      A[y * W + x] = 1 - smooth(0.85, 1.0, Math.hypot(dx, dy));
    }
  }

  const Lf = blur(L, W, H, 1);      // fine detail
  const Lm = blur(L, W, H, 3);      // for line (DoG) detection
  const Lbig = blur(L, W, H, 22);   // for local contrast
  const Aedge = blur(A, W, H, 3);   // rim detection
  const Abig = blur(A, W, H, 26);   // relief / depth

  // Local-contrast luminance and percentile normalisation inside the mask.
  const Lc = new Float32Array(N);
  const inside = [];
  for (let i = 0; i < N; i++) {
    Lc[i] = Lf[i] + (Lf[i] - Lbig[i]) * 0.9;
    if (A[i] > 0.5) inside.push(Lc[i]);
  }
  inside.sort((a, b) => a - b);
  const lo = inside[Math.floor(inside.length * 0.03)] ?? 0;
  const hi = inside[Math.floor(inside.length * 0.985)] ?? 1;

  // Hex grid spacing to land near the requested particle count.
  const area = inside.length;
  const s = Math.sqrt((2 * area) / (Math.sqrt(3) * target));
  const rowH = (s * Math.sqrt(3)) / 2;
  const scale = worldHeight / H;

  const out = [];
  let row = 0;
  for (let y = s * 0.5; y < H; y += rowH, row++) {
    const off = row % 2 ? s * 0.5 : 0;
    for (let x = s * 0.5 + off; x < W; x += s) {
      const jx = x + (Math.random() - 0.5) * s * 0.12;
      const jy = y + (Math.random() - 0.5) * s * 0.12;
      const ix = Math.min(W - 1, Math.round(jx)), iy = Math.min(H - 1, Math.round(jy));
      const i = iy * W + ix;
      if (A[i] < 0.5) continue;

      // Dissolve the bottom edge instead of a hard crop line.
      const fy = iy / H;
      const fade = 1 - smooth(0.74, 1.0, fy);
      if (Math.random() > Math.pow(fade, 0.8)) continue;

      let ln = Math.min(1, Math.max(0, (Lc[i] - lo) / (hi - lo)));
      // Dark strokes (eyes, brows, lips, beard edges) → carve them out.
      const dog = Lf[i] - Lm[i];
      const line = smooth(-0.012, -0.07, dog);
      const ridge = smooth(0.01, 0.06, dog);
      ln = ln * (1 - line * 0.75) + ridge * 0.12;
      let bright = 0.06 + 0.94 * Math.pow(Math.min(1, ln), 1.3);

      // Silhouette rim so dark hair / clothes still read against the sky.
      const rim = smooth(0.97, 0.55, Aedge[i]) * A[i];
      bright = Math.max(bright, rim * 0.6);
      bright *= 0.35 + 0.65 * fade;
      bright *= 1 - 0.28 * smooth(0.3, 0.85, fy); // keep the face the focal point

      // Colour: the photo's hue, nudged toward warm drone-light white.
      let r = R[i], g = G[i], b = B[i];
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = l + (r - l) * 1.35; g = l + (g - l) * 1.35; b = l + (b - l) * 1.35;
      const m = Math.max(r, g, b, 0.001);
      r = Math.max(0, r / m); g = Math.max(0, g / m); b = Math.max(0, b / m);
      const mixAmt = 0.5;
      r = 1.0 * (1 - mixAmt) + r * mixAmt;
      g = 0.86 * (1 - mixAmt) + g * mixAmt;
      b = 0.76 * (1 - mixAmt) + b * mixAmt;

      const z = Math.pow(Abig[i], 0.8) * 1.5 + ln * 0.25 - 0.6;
      out.push((jx - W / 2) * scale, (H / 2 - jy) * scale, z, r, g, b, bright);
    }
  }
  return {
    points: new Float32Array(out),
    count: out.length / 7,
    width: W * scale,
    height: worldHeight,
    spacing: s * scale,
  };
}

/**
 * Print a word with a canvas font and sample its strokes into dots.
 * Returns { points: [x,y,z,r,g,b,bright,order]*, count, width, height }
 * where `order` is 0..1 left→right (used for letter-by-letter ignition).
 */
export function sampleName(text, { font, weight, tracking }, worldWidth, spacing) {
  const fs = 200;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.font = `${weight} ${fs}px ${font}`;
  const letters = [...text];
  const track = fs * tracking;
  const widths = letters.map((c) => ctx.measureText(c).width);
  const textW = widths.reduce((a, b) => a + b, 0) + track * (letters.length - 1);
  cv.width = Math.ceil(textW + fs * 0.4);
  cv.height = Math.ceil(fs * 1.3);
  ctx.font = `${weight} ${fs}px ${font}`;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  let x = fs * 0.2;
  letters.forEach((c, k) => { ctx.fillText(c, x, cv.height / 2); x += widths[k] + track; });

  const { width: W, height: H } = cv;
  const data = ctx.getImageData(0, 0, W, H).data;
  const scale = worldWidth / textW;
  // Grid step in canvas px so name dots match the portrait density.
  const step = Math.max(3, (spacing * 0.95) / scale);
  const rowH = (step * Math.sqrt(3)) / 2;
  const out = [];
  let row = 0;
  for (let y = 0; y < H; y += rowH, row++) {
    const off = row % 2 ? step * 0.5 : 0;
    for (let xx = off; xx < W; xx += step) {
      const a = data[(Math.round(y) * W + Math.round(xx)) * 4 + 3];
      if (a < 128) continue;
      const order = (xx - fs * 0.2) / textW;
      out.push((xx - W / 2) * scale, (H / 2 - y) * scale, 0.4, 1.0, 0.86, 0.66, 1.0, order);
    }
  }
  return { points: new Float32Array(out), count: out.length / 8, width: worldWidth, height: H * scale * 0.6 };
}
