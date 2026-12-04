// Hand-drawn effect frames: sizes, frame rates, and the bake from the two painted layers
// (normal colour + glow) into the RGBA frames the rest of the app uses.
// Stored on a pixel layer as src = { kind: "drawn", w, h, fps, origin: [x, y], glow: { r, k }, frames: [{ c, g }], rev }
// where c and g are PNG data URLs (g may be null when a frame has no glow).

export const DRAW_SIZES = [16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024];
export const DRAW_FPS = [8, 10, 12, 15, 20, 24, 30, 40, 60];
export const ATLAS = 4096;   // the biggest texture side the export packs frames into

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// frames per atlas row, rounded so each row lasts a whole number of game ticks (1/20 s)
export function rowFrames(cw, fps) {
  const fit = Math.max(1, Math.floor(ATLAS / Math.max(1, cw)));
  const q = Math.round(fps) / gcd(Math.round(fps), 20);
  return fit >= q ? Math.floor(fit / q) * q : fit;
}
// how many frames fit in the game texture at this size (before the empty edges are cropped)
export function maxFrames(w, h, fps) { return rowFrames(w, fps) * Math.max(1, Math.floor(ATLAS / Math.max(1, h))); }

// anchor presets: where the effect's origin (the spot placed in the world) sits on the canvas
export const ANCHORS = [
  { id: "ground", label: "ตั้งบนพื้น", at: (w, h) => [Math.floor(w / 2), h - 1], mount: "cross", y: 0 },
  { id: "float", label: "ลอยกลางอากาศ", at: (w, h) => [Math.floor(w / 2), Math.floor(h / 2)], mount: "cross", y: 1.2 },
  { id: "shoot", label: "ยิงไปข้างหน้า", at: (w, h) => [0, Math.floor(h / 2)], mount: "beam", y: 1.3 },
];

export const blankFrame = (w, h) => ({ c: new Uint8ClampedArray(w * h * 4), g: new Uint8ClampedArray(w * h * 4) });

// straight-alpha "over"
function over(dst, src) {
  for (let i = 0; i < dst.length; i += 4) {
    const sa = src[i + 3] / 255;
    if (sa <= 0) continue;
    const da = dst[i + 3] / 255, oa = sa + da * (1 - sa);
    for (let k = 0; k < 3; k++) dst[i + k] = (src[i + k] * sa + dst[i + k] * da * (1 - sa)) / oa;
    dst[i + 3] = oa * 255;
  }
}
// box blur of a premultiplied float image, in place (one horizontal + one vertical pass)
function boxBlur(a, w, h, r) {
  const t = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) for (let k = 0; k < 4; k++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += a[(y * w + Math.min(w - 1, Math.max(0, x))) * 4 + k] * (x >= 0 && x < w ? 1 : 0);
    for (let x = 0; x < w; x++) {
      t[(y * w + x) * 4 + k] = s / n;
      const xo = x - r, xi = x + r + 1;
      if (xo >= 0) s -= a[(y * w + xo) * 4 + k];
      if (xi < w) s += a[(y * w + xi) * 4 + k];
    }
  }
  for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) {
    let s = 0;
    for (let y = 0; y <= r && y < h; y++) s += t[(y * w + x) * 4 + k];
    for (let y = 0; y < h; y++) {
      a[(y * w + x) * 4 + k] = s / n;
      const yo = y - r, yi = y + r + 1;
      if (yo >= 0) s -= t[(yo * w + x) * 4 + k];
      if (yi < h) s += t[(yi * w + x) * 4 + k];
    }
  }
}
// the soft light around glow pixels (straight alpha), or null
export function haloOf(g, w, h, glow = { r: 3, k: 1.4 }) {
  const r = Math.round(glow.r ?? 3);
  if (!g || r <= 0) return null;
  let any = false;
  for (let i = 3; i < g.length; i += 4) if (g[i]) { any = true; break; }
  if (!any) return null;
  const pm = new Float32Array(w * h * 4);
  for (let i = 0; i < g.length; i += 4) { const a = g[i + 3] / 255; pm[i] = g[i] * a; pm[i + 1] = g[i + 1] * a; pm[i + 2] = g[i + 2] * a; pm[i + 3] = a; }
  const r1 = Math.max(1, Math.round(r / 2));
  boxBlur(pm, w, h, r1); boxBlur(pm, w, h, r1); boxBlur(pm, w, h, Math.max(1, r - r1));
  const out = new Uint8ClampedArray(w * h * 4), k = glow.k ?? 1.4;
  for (let i = 0; i < out.length; i += 4) {
    const a = pm[i + 3];
    if (a < 0.004) continue;
    out[i] = pm[i] / a; out[i + 1] = pm[i + 1] / a; out[i + 2] = pm[i + 2] / a; out[i + 3] = Math.min(1, a * k) * 255;
  }
  return out;
}
// halo behind, the normal paint over it, the glow pixels on top
export function bakeFrame(c, g, w, h, glow) {
  const out = haloOf(g, w, h, glow) || new Uint8ClampedArray(w * h * 4);
  over(out, c);
  if (g) over(out, g);
  return out;
}

// ---- PNG data URLs <-> pixels
export function toPNG(d, w, h) {
  let any = false;
  for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; }
  if (!any) return null;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(d), w, h), 0, 0);
  return c.toDataURL("image/png");
}
export async function fromPNG(url, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  if (!url) return out;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
  out.set(g.getImageData(0, 0, w, h).data);
  return out;
}
export async function decodeDrawn(src) {
  const { w, h } = src;
  return Promise.all((src.frames || []).map(async (f) => ({ c: await fromPNG(f.c, w, h), g: await fromPNG(f.g, w, h) })));
}
export function encodeDrawn(frames, w, h) { return frames.map((f) => ({ c: toPNG(f.c, w, h), g: toPNG(f.g, w, h) })); }

// what pixelFrames() returns for a drawn source: every frame at its own frame rate
export async function drawnFrames(src) {
  const raw = await decodeDrawn(src), { w, h } = src, fps = Math.max(1, src.fps || 20);
  const frames = raw.length ? raw.map((f) => bakeFrame(f.c, f.g, w, h, src.glow)) : [new Uint8ClampedArray(w * h * 4)];
  return { w, h, n: frames.length, fps, loop: false, dur: frames.length / fps, origin: src.origin || [Math.floor(w / 2), h - 1], frames };
}
