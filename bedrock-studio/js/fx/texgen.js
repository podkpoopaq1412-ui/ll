// Textures for 3D effect shapes, baked from the effect's colour ramp (the game cannot tint entity models reliably).
// u runs round the shape, v along it (v = 0 at the base / start). Brightness also goes into alpha so additive and
// blended materials both read the same picture.
import { rampAt, hex2rgb } from "./themes.js";
import { fbm, rng } from "./sprites.js";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// looks: intensity 0..1 at (u, v)
export const LOOKS = {
  glow: { label: "เรืองแสง", fn: (S) => (u, v) => 0.62 + 0.38 * S.n1(u * 4, v * 2) },
  core: { label: "แกนร้อน", fn: () => () => 1 },
  streaks: { label: "เส้นพลังไหล", fn: (S) => (u, v) => { const col = S.cols[Math.floor(u * S.cols.length) % S.cols.length]; const ph = (v * col.n + col.o) % 1; return clamp(0.28 + col.b * sstep(0.0, 0.25, ph) * (1 - sstep(0.45, 0.95, ph))); } },
  energy: { label: "พลาสมา", fn: (S) => (u, v) => clamp(Math.pow(S.f(u * 3, v * 3), 1.6) * 1.9 - 0.15) },
  rings: { label: "วงพัลส์", fn: () => (u, v) => 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(v * Math.PI * 2 * 6), 3) },
  fade: { label: "จางไปปลาย", fn: (S) => (u, v) => clamp((1 - v) * (0.8 + 0.2 * S.n1(u * 6, v * 3))) },
  rim: { label: "ขอบสว่าง", fn: () => (u, v) => clamp(Math.pow(v, 3) * 1.1) },
  edges: { label: "ขอบบนล่าง", fn: () => (u, v) => clamp(Math.pow(Math.abs(v - 0.5) * 2, 2.5) * 1.1 + 0.08) },
  bolt: { label: "สายฟ้า", fn: (S) => (u, v) => { const x = 0.5 + 0.35 * (S.n1(v * 8, 1) - 0.5); return clamp(Math.exp(-Math.pow((u - x) * 9, 2)) + 0.18); } },
  scales: { label: "เกล็ด", fn: (S) => (u, v) => { const a = (u * 12) % 1, b = (v * 8 + Math.floor(u * 12) * 0.5) % 1; return clamp(0.35 + 0.65 * sstep(0.55, 0.95, Math.hypot(a - 0.5, b - 0.5) * 2) * (0.7 + 0.3 * S.n1(u * 5, v * 5))); } },
};
export const LOOK_IDS = Object.keys(LOOKS);

// lo..hi: which part of the ramp the look's 0..1 maps to (0 = darkest, 1 = white-hot)
export function shapeTexture(look, ramp, { lo = 0.25, hi = 1, seed = 1, w = 64, h = 128, blend = "add" } = {}) {
  const R = rng(seed * 31 + 7);
  const S = { n1: (() => { const F = fbm(seed + 5, 4, 3); return (x, y) => F(x, y); })(), f: fbm(seed + 9, 4, 4),
    cols: Array.from({ length: 16 }, () => ({ n: 1 + Math.floor(R() * 3), o: R(), b: 0.5 + R() * 0.5 })) };
  const fn = (LOOKS[look] || LOOKS.glow).fn(S);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), im = g.createImageData(w, h), d = im.data;
  const lut = Array.from({ length: 64 }, (_, i) => hex2rgb(rampAt(ramp, lo + (hi - lo) * (i / 63))));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = clamp(fn((x + 0.5) / w, (y + 0.5) / h)), col = lut[Math.round(k * 63)], i = (y * w + x) * 4;
    const a = blend === "add" ? Math.pow(k, 0.8) : clamp(k * 1.4);
    // additive: dark = invisible, so colour is pre-darkened by intensity too
    const m = blend === "add" ? 0.35 + 0.65 * k : 1;
    d[i] = col[0] * m; d[i + 1] = col[1] * m; d[i + 2] = col[2] * m; d[i + 3] = Math.round(a * 255);
  }
  g.putImageData(im, 0, 0);
  return c;
}
