// Particle sprites, drawn in code (white with alpha, so any colour can tint them). Flipbooks are laid out in a row.
// The same canvases feed the in-app preview and the exported add-on, so what you see is what the game gets.

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// smooth 2D value noise, tileable over `per` cells
export function noise2(seed, per = 8) {
  const R = rng(seed), g = [];
  for (let i = 0; i < per * per; i++) g.push(R());
  const at = (x, y) => g[(((y % per) + per) % per) * per + (((x % per) + per) % per)];
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = sm(x - X), fy = sm(y - Y);
    const a = at(X, Y), b = at(X + 1, Y), c = at(X, Y + 1), d = at(X + 1, Y + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
export function fbm(seed, per = 4, oct = 4) {
  const N = []; for (let i = 0; i < oct; i++) N.push(noise2(seed + i * 101, per << i));
  return (x, y) => { let v = 0, a = 0.5, s = 0; for (let i = 0; i < oct; i++) { v += N[i](x * (1 << i), y * (1 << i)) * a; s += a; a *= 0.5; } return v / s; };
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// draw a frame by a per-pixel function returning alpha 0..1 (and optional brightness 0..1)
function pixels(g, ox, w, h, fn) {
  const im = g.getImageData(ox, 0, w, h), d = im.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w * 2 - 1, v = (y + 0.5) / h * 2 - 1;
    const r = fn(u, v, x, y);
    const a = Array.isArray(r) ? r[0] : r, b = Array.isArray(r) ? r[1] : 1;
    const i = (y * w + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.round(255 * clamp(b));
    d[i + 3] = Math.round(255 * clamp(a));
  }
  g.putImageData(im, ox, 0);
}

// id -> { label, w, h, frames, draw(g, ox, w, h, frame, frames) }
export const SPRITES = {
  glow: { label: "แสงฟุ้ง", w: 64, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); return Math.exp(-r * r * 4.2) * (1 - sstep(0.85, 1, r)); }) },
  orb: { label: "ลูกแก้ว", w: 64, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); return [1 - sstep(0.42, 0.95, r), 1 - 0.25 * sstep(0.2, 0.6, r)]; }) },
  dot: { label: "จุดเล็ก", w: 16, h: 16, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => 1 - sstep(0.35, 1, Math.hypot(u, v))) },
  star4: { label: "ดาวประกาย", w: 64, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const r = Math.hypot(u, v), ax = Math.abs(u), ay = Math.abs(v);
    const spike = Math.max(Math.exp(-ay * 26) * (1 - ax), Math.exp(-ax * 26) * (1 - ay));
    return clamp(spike * 1.15 + Math.exp(-r * r * 30)); }) },
  star8: { label: "ดาวแปดแฉก", w: 64, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const r = Math.hypot(u, v), a = Math.atan2(v, u), k = Math.abs(Math.cos(a * 2)), d = Math.abs(Math.cos(a * 2 + Math.PI / 2));
    const long = Math.pow(k, 60) * (1 - r), short = Math.pow(d, 60) * Math.max(0, 1 - r * 2.2);
    return clamp(long * 1.3 + short + Math.exp(-r * r * 26)); }) },
  flare: { label: "แสงแฟลร์", w: 64, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const r = Math.hypot(u, v), ax = Math.abs(u), ay = Math.abs(v);
    return clamp(Math.exp(-r * r * 9) * 0.9 + Math.exp(-ay * 40) * (1 - ax) * 0.8 + Math.exp(-r * r * 60)); }) },
  spark: { label: "เส้นประกาย", w: 8, h: 32, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const along = (v + 1) / 2; return clamp((1 - Math.abs(u) * 1.1) * Math.pow(1 - along, 0.6) * sstep(0, 0.12, along)); }) },
  streak: { label: "เส้นความเร็ว", w: 8, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => clamp((1 - Math.abs(u)) * (1 - Math.abs(v)) * 1.4)) },
  ring: { label: "วงแหวนบาง", w: 128, h: 128, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); return clamp(Math.exp(-Math.pow((r - 0.86) / 0.045, 2)) + Math.exp(-Math.pow((r - 0.86) / 0.12, 2)) * 0.35); }) },
  shock: { label: "คลื่นกระแทก", w: 128, h: 128, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); return clamp(sstep(0.45, 0.88, r) * (1 - sstep(0.88, 0.99, r)) * (0.5 + 0.5 * sstep(0.7, 0.9, r))); }) },
  disc: { label: "แผ่นแสงพื้น", w: 128, h: 128, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); return clamp((1 - sstep(0.1, 1, r)) * 0.9 + Math.exp(-r * r * 12) * 0.3); }) },
  shard: { label: "เศษคริสตัล", w: 32, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const k = Math.abs(u) + Math.abs(v) * 0.5; const edge = 1 - sstep(0.42, 0.5, k);
    return [edge, 0.65 + 0.35 * (u < 0 ? 1 : 0) - 0.2 * (v > 0 ? 1 : 0)]; }) },
  petal: { label: "กลีบดอก", w: 32, h: 32, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const e = Math.pow(u / 0.55, 2) + Math.pow((v + 0.1) / 0.9, 2) + 0.35 * v; return [1 - sstep(0.75, 1, e), 1 - 0.25 * (v + 1) / 2]; }) },
  square: { label: "พิกเซล", w: 8, h: 8, frames: 1, draw: (g, ox, w, h) => { g.fillStyle = "#fff"; g.fillRect(ox + 1, 1, w - 2, h - 2); } },
  ember: { label: "ถ่านไฟ", w: 16, h: 16, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); return clamp(Math.exp(-r * r * 3) * 0.55 + (1 - sstep(0.15, 0.4, r))); }) },
  smoke: { label: "ควัน", w: 64, h: 64, frames: 8, draw: (g, ox, w, h, f, n) => { const F = fbm(17 + f * 3, 4, 4), t = f / (n - 1);
    pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v); const q = F((u + 1) * 2 + t * 0.6, (v + 1) * 2 - t * 0.9);
      const body = 1 - sstep(0.35 + 0.35 * t, 0.95, r + (q - 0.5) * 0.55); return [clamp(body * (0.85 - 0.45 * t) * (0.6 + q * 0.6)), 0.75 + 0.25 * q - 0.2 * (v + 1) / 2]; }); } },
  burst: { label: "ระเบิด", w: 64, h: 64, frames: 8, draw: (g, ox, w, h, f, n) => { const F = fbm(41 + f, 4, 4), t = f / (n - 1);
    pixels(g, ox, w, h, (u, v) => { const r = Math.hypot(u, v) / (0.45 + 0.55 * Math.sqrt(t)); const q = F((u + 1) * 2.5, (v + 1) * 2.5);
      const body = 1 - sstep(0.55, 1, r + (q - 0.5) * 0.5); const hole = t > 0.45 ? sstep(0.2, 0.75, r - (t - 0.45) * 1.2 + q * 0.3) : 1;
      return [clamp(body * hole * (1 - t * 0.6)), clamp(1.15 - r * 0.6 - t * 0.5)]; }); } },
  bolt: { label: "สายฟ้า", w: 32, h: 64, frames: 4, draw: (g, ox, w, h, f) => { const R = rng(91 + f * 7);
    g.save(); g.translate(ox, 0); g.strokeStyle = "#fff"; g.lineCap = "round"; g.shadowColor = "#fff";
    const path = (x0, y0, len, wid, depth) => { let x = x0, y = y0; g.lineWidth = wid; g.beginPath(); g.moveTo(x, y);
      const steps = 6 + Math.floor(R() * 3); for (let i = 0; i < steps; i++) { y += len / steps; x += (R() - 0.5) * w * 0.45; x = clamp(x, 3, w - 3); g.lineTo(x, y);
        if (depth < 1 && R() < 0.35) { g.stroke(); path(x, y, len * 0.4, wid * 0.55, depth + 1); g.lineWidth = wid; g.beginPath(); g.moveTo(x, y); } } g.stroke(); };
    g.shadowBlur = 6; path(w / 2, 1, h - 2, 3, 0); g.shadowBlur = 0; path(w / 2, 1, 0, 0, 2); g.restore(); } },
  slash: { label: "รอยฟัน", w: 128, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const cx = 0, cy = 1.5, r = Math.hypot(u - cx, (v - cy) * 0.9), ang = Math.atan2(u - cx, -(v - cy));
    const along = clamp((ang + 0.9) / 1.8), thick = 0.16 * Math.sin(along * Math.PI);
    const d = Math.abs(r - 1.55); return [clamp((1 - sstep(thick * 0.4, thick, d)) * sstep(0, 0.06, along) * sstep(1, 0.9, along)), 0.7 + 0.3 * (1 - d / Math.max(0.01, thick))]; }) },
  rune: { label: "วงเวท", w: 128, h: 128, frames: 1, draw: (g, ox, w, h) => {
    g.save(); g.translate(ox + w / 2, h / 2); g.strokeStyle = "#fff"; g.fillStyle = "#fff"; const R = w / 2 - 2;
    const circle = (r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    circle(R * 0.97, 2.5); circle(R * 0.86, 1.2); circle(R * 0.5, 1.6); circle(R * 0.42, 1);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; g.lineWidth = i % 3 ? 1 : 2; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86); g.lineTo(Math.cos(a) * R * 0.97, Math.sin(a) * R * 0.97); g.stroke(); }
    g.lineWidth = 1.6; for (const off of [0, Math.PI / 3]) { g.beginPath(); for (let i = 0; i <= 3; i++) { const a = off + (i / 3) * Math.PI * 2 - Math.PI / 2; const x = Math.cos(a) * R * 0.86, y = Math.sin(a) * R * 0.86; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * R * 0.68, Math.sin(a) * R * 0.68, 3, 0, Math.PI * 2); g.fill(); }
    g.restore(); } },
  flame: { label: "เปลวไฟ", w: 32, h: 64, frames: 8, draw: (g, ox, w, h, f, n) => { const F = fbm(7, 4, 3), t = f / n;
    pixels(g, ox, w, h, (u, v) => { const y = (v + 1) / 2; const q = F((u + 1) * 1.5, y * 3 + t * 4);
      const width = 0.85 * Math.pow(y, 0.7) * (1 - y * 0.15); const edge = Math.abs(u) / Math.max(0.02, width) + (q - 0.5) * 0.9;
      return [clamp((1 - sstep(0.55, 1, edge)) * sstep(0.02, 0.25, y)), clamp(1.2 - edge * 0.6 - (1 - y) * 0.2)]; }); } },
  swirl: { label: "เกลียว", w: 64, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const r = Math.hypot(u, v), a = Math.atan2(v, u); const s = Math.sin(a * 2 + r * 9); return clamp(sstep(0.6, 1, s) * (1 - sstep(0.75, 1, r)) * sstep(0.1, 0.3, r)); }) },
  feather: { label: "ขนนก", w: 32, h: 64, frames: 1, draw: (g, ox, w, h) => pixels(g, ox, w, h, (u, v) => {
    const y = (v + 1) / 2, wd = 0.75 * Math.sin(y * Math.PI) * (1 - y * 0.3); const vane = 1 - sstep(wd * 0.8, wd, Math.abs(u));
    const barbs = 0.75 + 0.25 * Math.sin((y * 40 + Math.abs(u) * 18)); return [clamp(vane * sstep(0.02, 0.1, y)), clamp(barbs - (Math.abs(u) < 0.06 ? -0.3 : 0))]; }) },
};
export const SPRITE_IDS = Object.keys(SPRITES);

const cache = new Map();
// the sprite as a canvas (frames side by side); works in the page and in a worker-less test page
export function spriteCanvas(id) {
  if (cache.has(id)) return cache.get(id);
  const S = SPRITES[id] || SPRITES.glow;
  const c = document.createElement("canvas");
  c.width = S.w * S.frames; c.height = S.h;
  const g = c.getContext("2d", { willReadFrequently: true });
  for (let f = 0; f < S.frames; f++) S.draw(g, f * S.w, S.w, S.h, f, S.frames);
  cache.set(id, c);
  return c;
}
