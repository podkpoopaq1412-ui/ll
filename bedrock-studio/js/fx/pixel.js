// Pixel-art pieces: frames drawn by pixelfx (or an imported sprite sheet), shown in 3D on one of six mounts.
import { drawnFrames, rowFrames } from "./drawdata.js";
// The art stays 2D; the mount decides how its plane sits in the world, so it never looks pasted on:
//   billboard  always faces the camera            (round things: orbs, bursts, sparkles)
//   upright    turns only round the vertical       (pillars, fire, anything standing on the ground)
//   beam       turns only round the facing axis    (beams, projectiles, slashes: the art's right = forward)
//   flat       lies on the ground                  (circles, puddles, cracks)
//   wall       fixed, faces forward                (shields, portals in front)
//   side       fixed, the forward/up plane         (an exact side view, seen from the side)
// In game every piece is a Bedrock particle with an animated flipbook, so it costs no entity and needs no rotation sync.

let PFX = null;
export async function loadPfx() {
  if (!PFX) PFX = await import("../vendor/pixelfx.js");
  return PFX;
}
export const pfxReady = () => PFX;

export const MOUNTS = {
  cross: { label: "ไขว้ตั้งตรง", lock: true },                        // 2-4 upright planes crossed round the vertical, fixed in the world
  beam: { label: "ไขว้ตามแนวยิง", lock: true },                       // 2-4 planes crossed round the forward axis, fixed in the world
  flat: { label: "ราบพื้น", mode: "emitter_transform_xz", lock: true },
  wall: { label: "ผนังหน้า", mode: "direction_z", dir: true, lock: true },
  side: { label: "แผ่นข้าง", mode: "direction_x", dir: true, lock: true },
  billboard: { label: "หันหากล้อง", mode: "rotate_xyz" },
  upright: { label: "หันหากล้อง (ตั้งตรง)", mode: "lookat_y" },
};
// the planes of a crossed mount: unit normals as [right, up, forward] weights, never straight up (that plane has no "up" in game)
export function crossPlanes(mount, n = 3) {
  const K = Math.max(1, Math.min(4, n | 0)), out = [];
  for (let k = 0; k < K; k++) {
    if (mount === "beam") { const a = (-90 + (k + 0.5) * 180 / K) * Math.PI / 180; out.push([Math.cos(a), Math.sin(a), 0]); }
    else { const a = (k * 180 / K) * Math.PI / 180; out.push([Math.cos(a), 0, Math.sin(a)]); }
  }
  return out;
}
export const MOUNT_IDS = Object.keys(MOUNTS);

// library categories (pixelfx id prefix -> Thai label); screen effects, acted moves and weather are left out
export const PX_CATS = [["fire", "ไฟ"], ["explosions", "ระเบิด"], ["lightning", "สายฟ้า"], ["ice", "น้ำแข็ง"], ["water", "น้ำ"], ["arcane", "เวทมนตร์"],
  ["holy", "ศักดิ์สิทธิ์"], ["shadow", "เงามืด"], ["melee", "ฟันดาบ"], ["projectiles", "ลำแสง/กระสุน"], ["impacts", "แรงกระแทก"], ["scifi", "ไซไฟ"],
  ["spawn", "เกิด/หาย"], ["status", "สถานะ"], ["nature", "ธรรมชาติ"], ["pickups", "ไอเทม"], ["critters", "สิ่งมีชีวิต"], ["ui", "ป้าย"]];
const CAT_SET = new Set(PX_CATS.map((c) => c[0]));
const SKIP_TAGS = ["screen", "transition", "wipe"];
export function pxList(P) {
  return Object.entries(P.FX).filter(([id, m]) => CAT_SET.has(id.split("/")[0]) && !(m.meta.tags || []).some((t) => SKIP_TAGS.includes(t)) && m.meta.size[0] <= 420)
    .map(([id, m]) => ({ id, cat: id.split("/")[0], name: m.meta.name, desc: m.meta.desc || "", meta: m.meta }));
}
// palettes the user can pick: the effect's own colours, pixelfx ramps and the studio themes
export const PX_PALETTES = ["fire", "ember", "lava", "ice", "water", "electric", "volt", "poison", "holy", "heal", "arcane", "shadow", "blood", "earth", "stone",
  "gold", "leaf", "metal", "bone", "neon", "cyber", "matrix", "candy", "night", "smoke", "dust", "wood"];
export const PAL_TH = { fire: "ไฟ", ember: "ถ่าน", lava: "ลาวา", ice: "น้ำแข็ง", water: "น้ำ", electric: "ไฟฟ้า", volt: "สายฟ้า", poison: "พิษ", holy: "ทอง", heal: "ฟื้นฟู",
  arcane: "เวท", shadow: "เงา", blood: "เลือด", earth: "ดิน", stone: "หิน", gold: "ทองคำ", leaf: "ใบไม้", metal: "เหล็ก", bone: "กระดูก", neon: "นีออน", cyber: "ไซเบอร์",
  matrix: "เมทริกซ์", candy: "ลูกกวาด", night: "ราตรี", smoke: "ควัน", dust: "ฝุ่น", wood: "ไม้" };

// sensible mount, place and size for a library effect
export function pxDefaults(id, meta) {
  const tags = meta.tags || [], cat = id.split("/")[0];
  const directional = tags.includes("directional") || ["projectiles", "melee"].includes(cat);
  const ground = tags.includes("ground");
  const roundish = ["status", "pickups", "spawn"].includes(cat) && !ground;
  const mount = directional ? "beam" : "cross";
  void roundish;
  // things that float (origin mid-frame, not standing on the floor) are lifted to chest height
  const floats = !ground && meta.origin[1] < meta.size[1] * 0.8;
  const y = directional ? (cat === "melee" ? 1.0 : 1.25) : floats ? 1.3 : 0;
  const ahead = !directional && ["explosions", "impacts", "lightning"].includes(cat) && !tags.includes("aura");
  const at = directional ? [0, y, 0.4] : [0, y, ahead ? 5 : 0];
  return { mount, at };
}

// ------------------------------------------------------------------ frames
export const PX_FPS = 20;            // one frame per game tick: flipbook segments line up with the script's timer
const cache = new Map();
const keyOf = (src) => JSON.stringify(src.kind === "drawn" ? [src.kind, src.rev || 0, src.w, src.h, src.fps, (src.frames || []).length, src.glow, src.origin] : src.kind === "image" ? [src.kind, src.png.length, src.png.slice(-40), src.cols, src.rows, src.frames, src.fps] : [src.kind, src.id, src.palette, src.seed, src.light, src.flip]);

// light near the frame's edge fades out, so a glow never ends in a hard line (same as the pixelfx tools)
function edgeFade(f, E = 8) {
  const { w, h, light: L } = f;
  for (let y = 0; y < h; y++) {
    const ey = Math.min(y, h - 1 - y);
    for (let x = 0; x < w; x++) {
      const e = Math.min(ey, x, w - 1 - x);
      if (e >= E) { x = w - 1 - E; continue; }
      const i = y * w + x, l = L[i];
      if (!(l & 0xffffff)) continue;
      const u = (e + 0.5) / E, k = u * u * (3 - 2 * u);
      L[i] = (l & 0xff000000) | Math.round((l & 255) * k) | (Math.round(((l >>> 8) & 255) * k) << 8) | (Math.round(((l >>> 16) & 255) * k) << 16);
    }
  }
}

// every frame of a source at PX_FPS: { w, h, n, fps, loop, dur, origin, frames: [Uint8ClampedArray rgba] }
export async function pixelFrames(src) {
  const key = keyOf(src);
  if (cache.has(key)) return cache.get(key);
  let out;
  if (src.kind === "image") out = await imageFrames(src);
  else if (src.kind === "drawn") out = await drawnFrames(src);
  else {
    const P = await loadPfx(), mod = P.FX[src.id];
    if (!mod) throw new Error(`ไม่พบเอฟเฟค ${src.id}`);
    const m = mod.meta, [W, H] = m.size, [OX, OY] = m.origin, fps = PX_FPS;
    const n = Math.max(1, Math.min(240, Math.round(m.duration * fps) + (m.loop ? 0 : 1)));
    const o = { x: OX, y: OY, actor: false };
    if (src.palette && P.PAL[src.palette]) o.palette = P.PAL[src.palette];
    else if (Array.isArray(src.palette)) o.palette = src.palette;
    if (src.seed) o.seed = src.seed;
    if (src.light !== undefined && src.light !== null) o.light = src.light;
    if (src.flip) o.flip = true;
    const inst = P.createFx(mod, o), f = P.createFrame(W, H), frames = [];
    for (let i = 0; i < n; i++) {
      if (i > 0) inst.update(1 / fps);
      P.clearFrame(f); inst.draw(f); edgeFade(f);
      frames.push(P.composite(f, new Uint8ClampedArray(W * H * 4), null));
      if (i % 12 === 11) await new Promise((r) => setTimeout(r, 0));   // keep the page responsive
    }
    out = { w: W, h: H, n, fps, loop: !!m.loop, dur: n / fps, origin: [OX, OY], frames };
  }
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}
async function imageFrames(src) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src.png; });
  const cols = Math.max(1, src.cols | 0), rows = Math.max(1, src.rows | 0), n = Math.max(1, Math.min(cols * rows, src.frames || cols * rows));
  const w = Math.floor(img.width / cols), h = Math.floor(img.height / rows);
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
  // resample the sheet's own frame rate to PX_FPS
  const sf = Math.max(1, src.fps || 12), dur = n / sf, m = Math.max(1, Math.round(dur * PX_FPS)), frames = [];
  for (let i = 0; i < m; i++) {
    const k = Math.min(n - 1, Math.floor((i / PX_FPS) * sf));
    frames.push(g.getImageData((k % cols) * w, Math.floor(k / cols) * h, w, h).data);
  }
  return { w, h, n: m, fps: PX_FPS, loop: false, dur: m / PX_FPS, origin: [w / 2, h], frames };
}

// what part of the frames to keep, round the point the mount turns about
// returns { x0, y0, cw, ch, ax, ay }: crop box and the turning point inside it (pixels)
export function pixelCrop(F, mount) {
  const { w, h, frames } = F;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, sy = 0, sa = 0;
  for (const d of frames) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = d[(y * w + x) * 4 + 3];
    if (a > 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; sy += y * a; sa += a; }
  }
  if (x1 < 0) return { x0: 0, y0: 0, cw: 1, ch: 1, ax: 0.5, ay: 0.5 };
  const [OX, OY] = F.origin;
  if (mount === "beam") {
    // the art's main line (weighted by opacity) becomes the axis; crop evenly above and below it
    const axisY = Math.round(sy / Math.max(1, sa)), half = Math.max(axisY - y0, y1 - axisY) + 1;
    const top = Math.max(0, axisY - half), bot = Math.min(h - 1, axisY + half);
    return { x0, y0: top, cw: x1 - x0 + 1, ch: bot - top + 1, ax: OX - x0, ay: axisY - top };
  }
  if (mount === "billboard" || mount === "upright" || mount === "cross") {
    // centre on the origin left-right so the art turns about it
    const half = Math.max(OX - x0, x1 - OX) + 1, l = Math.max(0, Math.floor(OX - half)), r = Math.min(w - 1, Math.ceil(OX + half));
    return { x0: l, y0, cw: r - l + 1, ch: y1 - y0 + 1, ax: OX - l, ay: OY - y0 };
  }
  return { x0, y0, cw: x1 - x0 + 1, ch: y1 - y0 + 1, ax: OX - x0, ay: OY - y0 };
}

// frames packed into an atlas of rows; each row is one flipbook segment the game plays as one particle.
// beam art is turned a quarter so its forward (the art's right) runs up the texture: the mount's own axis.
export const ATLAS_MAX = 4096;
export function pixelAtlas(F, mount, { maxFrames = 240 } = {}) {
  const C = pixelCrop(F, mount), turn = false;
  const cw = turn ? C.ch : C.cw, ch = turn ? C.cw : C.ch;
  const step = Math.max(1, Math.ceil(F.n / maxFrames)), idx = [];
  for (let i = 0; i < F.n; i += step) idx.push(i);
  const cap = Math.max(1, Math.min(idx.length, rowFrames(cw, F.fps / step)));
  const rows = Math.ceil(idx.length / cap);
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(ATLAS_MAX, cw * Math.min(cap, idx.length)); canvas.height = Math.min(ATLAS_MAX, ch * rows);
  const g = canvas.getContext("2d");
  const tmp = document.createElement("canvas"); tmp.width = F.w; tmp.height = F.h;
  const tg = tmp.getContext("2d");
  idx.forEach((fi, k) => {
    const im = new ImageData(new Uint8ClampedArray(F.frames[fi]), F.w, F.h);
    tg.clearRect(0, 0, F.w, F.h); tg.putImageData(im, 0, 0);
    const x = (k % cap) * cw, y = Math.floor(k / cap) * ch;
    if (y + ch > ATLAS_MAX) return;
    if (!turn) g.drawImage(tmp, C.x0, C.y0, C.cw, C.ch, x, y, cw, ch);
    else { g.save(); g.translate(x, y + ch); g.rotate(-Math.PI / 2); g.drawImage(tmp, C.x0, C.y0, C.cw, C.ch, 0, 0, C.cw, C.ch); g.restore(); }
  });
  return { canvas, crop: C, turn, cw, ch, cap, rows, frames: idx.length, fps: F.fps / step, dur: idx.length / (F.fps / step), loop: F.loop };
}

// where the quad's centre goes (local blocks: x right, y up, z forward) and its size in blocks
export const PX_PER_BLOCK = 20;
export function pixelPlace(L, A) {
  const k = (L.scale || 1) / PX_PER_BLOCK, C = A.crop, at = L.at;
  const along = (C.cw / 2 - C.ax) * k, upOff = (C.ay - C.ch / 2) * k;
  let c;
  switch (L.mount) {
    case "beam": c = [at[0], at[1], at[2] + along]; break;
    case "side": c = [at[0], at[1] + upOff, at[2] + along]; break;
    case "wall": c = [at[0] + along, at[1] + upOff, at[2]]; break;
    case "flat": c = [at[0] + along, at[1] + 0.03, at[2] + upOff]; break;
    default: c = [at[0], at[1] + upOff, at[2]];
  }
  return { c, w: A.cw * k, h: A.ch * k };
}

// one frame (about a third in) as a small picture, for library cards
const thumbs = new Map();
export async function pixelThumb(id, palette, w = 120, h = 84) {
  const key = id + "|" + (palette || "");
  if (thumbs.has(key)) return thumbs.get(key);
  const P = await loadPfx(), mod = P.FX[id], m = mod.meta, [W, H] = m.size, [OX, OY] = m.origin;
  const o = { x: OX, y: OY, actor: false };
  if (palette && P.PAL[palette]) o.palette = P.PAL[palette];
  const inst = P.createFx(mod, o), f = P.createFrame(W, H), steps = Math.round(m.duration * (m.loop ? 0.5 : 0.3) * 20);
  for (let i = 0; i < steps; i++) inst.update(1 / 20);
  P.clearFrame(f); inst.draw(f); edgeFade(f);
  const d = P.composite(f, new Uint8ClampedArray(W * H * 4), 0xff16121a);
  const src = document.createElement("canvas"); src.width = W; src.height = H;
  src.getContext("2d").putImageData(new ImageData(d, W, H), 0, 0);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); g.fillStyle = "#16121a"; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = false;
  const k = Math.min(w / W, h / H); g.drawImage(src, (w - W * k) / 2, (h - H * k) / 2, W * k, H * k);
  const url = c.toDataURL("image/png");
  if (thumbs.size > 400) thumbs.delete(thumbs.keys().next().value);
  thumbs.set(key, url);
  return url;
}
