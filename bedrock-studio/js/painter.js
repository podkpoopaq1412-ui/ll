// Texture painting shared by the Model Studio (3D and 2D views): brush, eraser, fill, eyedropper,
// plus the starting paint for new cubes (flat shaded colours, see-through fur strands, a copy of the face).
import { KIND_COLOR, FACE_REGIONS, copyFaceRegion } from "./parts.js";

const ceil = (x) => Math.max(0, Math.ceil(x - 1e-6));

export function newBrush() { return { tool: "brush", color: "#e8e8e8", size: 1, layer: "inner", recent: [] }; }

export function floodFill(g, x, y, hex, [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0 || x < x0 || y < y0 || x >= x1 || y >= y1) return false;
  const img = g.getImageData(x0, y0, w, h), d = img.data;
  const at = (px, py) => ((py - y0) * w + (px - x0)) * 4;
  const s0 = at(x, y), ref = [d[s0], d[s0 + 1], d[s0 + 2], d[s0 + 3]];
  const col = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
  if (ref.every((v, i) => v === col[i])) return false;
  const same = (i) => d[i] === ref[0] && d[i + 1] === ref[1] && d[i + 2] === ref[2] && d[i + 3] === ref[3];
  const stack = [[x, y]];
  while (stack.length) {
    const [px, py] = stack.pop();
    if (px < x0 || py < y0 || px >= x1 || py >= y1) continue;
    const i = at(px, py);
    if (!same(i)) continue;
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = col[3];
    stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
  }
  g.putImageData(img, x0, y0);
  return true;
}

// One dab at texel (x, y). clip = [x0, y0, x1, y1] keeps it inside one face. Returns a colour for the eyedropper.
export function dab(canvas, brush, x, y, clip, first) {
  const g = canvas.getContext("2d", { willReadFrequently: true });
  x = Math.max(0, Math.min(canvas.width - 1, x)); y = Math.max(0, Math.min(canvas.height - 1, y));
  if (brush.tool === "pick") {
    const d = g.getImageData(x, y, 1, 1).data;
    return d[3] ? { color: `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}` } : null;
  }
  const [cx0, cy0, cx1, cy1] = clip || [0, 0, canvas.width, canvas.height];
  if (brush.tool === "fill") return first && floodFill(g, x, y, brush.color, [cx0, cy0, cx1, cy1]) ? { painted: true } : null;
  const s = brush.size, h0 = Math.floor((s - 1) / 2);
  const X0 = Math.max(cx0, x - h0), Y0 = Math.max(cy0, y - h0), X1 = Math.min(cx1, x - h0 + s), Y1 = Math.min(cy1, y - h0 + s);
  if (X1 <= X0 || Y1 <= Y0) return null;
  if (brush.tool === "erase") g.clearRect(X0, Y0, X1 - X0, Y1 - Y0);
  else { g.fillStyle = brush.color; g.fillRect(X0, Y0, X1 - X0, Y1 - Y0); }
  return { painted: true };
}

// Box-UV face rectangles of a cube (texture units).
export function boxRects(uv, s) {
  const [u, v] = uv, [w, h, d] = s.map(ceil);
  return { up: [u + d, v, w, d], down: [u + d + w, v, w, d], east: [u, v + d, d, h], north: [u + d, v + d, w, h], west: [u + d + w, v + d, d, h], south: [u + 2 * d + w, v + d, w, h] };
}

function shaded(g, k, rects, col) {
  const R = (r, f) => { if (r[2] > 0 && r[3] > 0) { g.fillStyle = f; g.fillRect(Math.round(r[0] * k), Math.round(r[1] * k), Math.round(r[2] * k), Math.round(r[3] * k)); } };
  R(rects.up, col[0]); R(rects.down, col[2]);
  for (const f of ["east", "north", "west", "south"]) {
    R(rects[f], col[1]);
    const r = rects[f], rim = Math.min(1, r[3] * 0.25);
    if (r[3] >= 2) R([r[0], r[1] + r[3] - rim, r[2], rim], col[2]);
  }
}

// See-through strands: each column of texels gets a strand from the root edge of random length.
function furStrands(g, k, rects, seed, base = ["#4a4f5c", "#5d6372", "#353944"]) {
  let s = seed >>> 0 || 7;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (const r of Object.values(rects)) {
    const X0 = Math.round(r[0] * k), Y0 = Math.round(r[1] * k), W = Math.round(r[2] * k), H = Math.round(r[3] * k);
    if (W <= 0 || H <= 0) continue;
    const step = Math.max(1, Math.round(k / 2));
    for (let x = 0; x < W; x += step) {
      if (rnd() < 0.18) continue;
      const len = Math.max(1, Math.round(H * (0.45 + rnd() * 0.55)));
      for (let y = 0; y < len; y++) {
        g.fillStyle = y < len * 0.35 ? base[2] : y < len * 0.8 ? base[0] : base[1];
        g.fillRect(X0 + x, Y0 + y, step, 1);
      }
    }
  }
}

// light / mid / dark versions of one colour
function ramp(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (k) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, "0")).join("")}`;
  return [f(1.15), f(1), f(0.72)];
}

// Paint every cube whose texture area is still empty, according to its kind.
export function paintNewCubes(canvas, m) {
  const k = canvas.width / m.texW;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  for (const b of m.bones) for (const c of b.cubes) {
    if (c.faces || c.kind === "skin") continue;
    const rects = boxRects(c.uv, c.s);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of Object.values(rects)) if (r[2] > 0 && r[3] > 0) { x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[0] + r[2]); y1 = Math.max(y1, r[1] + r[3]); }
    if (!(x1 > x0)) continue;
    const X = Math.round(x0 * k), Y = Math.round(y0 * k), W = Math.max(1, Math.round((x1 - x0) * k)), H = Math.max(1, Math.round((y1 - y0) * k));
    if (X + W > canvas.width || Y + H > canvas.height) continue;
    const d = g.getImageData(X, Y, W, H).data;
    let any = false;
    for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; }
    if (any) continue;
    if (c.kind === "fur") furStrands(g, k, rects, Number.parseInt(c.id.slice(-6), 36));
    else if (c.kind === "face") { const reg = FACE_REGIONS.find((r) => r.id === (c.face || "eyes")); copyFaceRegion(g, k, reg.box, rects.north); }
    else shaded(g, k, rects, c.tint ? ramp(c.tint) : KIND_COLOR[c.kind] || KIND_COLOR.box);
  }
  // smooth meshes: one flat colour (the game shades them by their normals)
  for (const b of m.bones) {
    if (!b.mesh) continue;
    const r = b.mesh.region, X = Math.round(r[0] * k), Y = Math.round(r[1] * k), W = Math.max(1, Math.round(r[2] * k)), H = Math.max(1, Math.round(r[3] * k));
    if (X + W > canvas.width || Y + H > canvas.height) continue;
    const d = g.getImageData(X, Y, W, H).data;
    let any = false;
    for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; }
    if (any) continue;
    g.fillStyle = b.mesh.tint ? ramp(b.mesh.tint)[1] : KIND_COLOR.box[0];
    g.fillRect(X, Y, W, H);
  }
}
// copy one mesh's paint to another spot (duplicate / mirror of a mesh bone)
export function copyRegion(canvas, texW, { region, to }) {
  const k = canvas.width / texW, g = canvas.getContext("2d");
  const tmp = document.createElement("canvas"); tmp.width = canvas.width; tmp.height = canvas.height;
  tmp.getContext("2d").drawImage(canvas, 0, 0);
  g.imageSmoothingEnabled = false;
  const W = Math.round(region[2] * k), H = Math.round(region[3] * k);
  g.clearRect(Math.round(to[0] * k), Math.round(to[1] * k), W, H);
  g.drawImage(tmp, Math.round(region[0] * k), Math.round(region[1] * k), W, H, Math.round(to[0] * k), Math.round(to[1] * k), W, H);
}

// Copy a cube's painted texture to a new UV spot (duplicate, scatter); mirrored copies flip each face.
export function copyFoot(canvas, texW, [from, to, s, mirror]) {
  const k = canvas.width / texW;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  const A = boxRects(from, s), B = boxRects(to, s);
  const pairs = mirror ? [["up", "up"], ["down", "down"], ["north", "north"], ["south", "south"], ["east", "west"], ["west", "east"]] : Object.keys(A).map((f) => [f, f]);
  const tmp = document.createElement("canvas"); tmp.width = canvas.width; tmp.height = canvas.height;
  tmp.getContext("2d").drawImage(canvas, 0, 0);
  g.imageSmoothingEnabled = false;
  for (const [fa, fb] of pairs) {
    const a = A[fa], b = B[fb];
    if (!(a[2] > 0 && a[3] > 0)) continue;
    const sx = a[0] * k, sy = a[1] * k, w = a[2] * k, h = a[3] * k;
    g.clearRect(b[0] * k, b[1] * k, w, h);
    if (mirror) { g.save(); g.translate(b[0] * k + w, b[1] * k); g.scale(-1, 1); g.drawImage(tmp, sx, sy, w, h, 0, 0, w, h); g.restore(); }
    else g.drawImage(tmp, sx, sy, w, h, b[0] * k, b[1] * k, w, h);
  }
}

// grow a texture canvas to the model's size (pixels kept, new area transparent)
export function fitCanvas(src, texW, texH) {
  const k = src.width / texW, H = Math.round(texH * k);
  if (src.height >= H) return src;
  const c = document.createElement("canvas"); c.width = src.width; c.height = H;
  c.getContext("2d").drawImage(src, 0, 0);
  return c;
}

// ------------------------------------------------------------------ resizing keeps the paint
// Box UV puts every face at a spot that depends on the cube's size, so a resized cube must have its paint moved and
// scaled with it, or the old pixels sit in one corner of the new faces and the rest is see-through.
const exactRects = (uv, s) => {
  const [u, v] = uv, [w, h, d] = s.map((x) => Math.max(0, Math.round(x * 1e4) / 1e4));
  return { up: [u + d, v, w, d], down: [u + d + w, v, w, d], east: [u, v + d, d, h], north: [u + d, v + d, w, h], west: [u + d + w, v + d, d, h], south: [u + 2 * d + w, v + d, w, h] };
};
const footOf = (uv, s) => [uv[0], uv[1], 2 * (ceil(s[0]) + ceil(s[2])), ceil(s[2]) + ceil(s[1])];
const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const area = (r) => r[2] > 0 && r[3] > 0;
// where a face takes its paint from when it had no area before (a thin card made thick): an edge strip of a neighbour
const FALLBACK = {
  north: [["south"], ["east", "right"], ["west", "left"], ["up", "bottom"]],
  south: [["north"], ["west", "right"], ["east", "left"], ["up", "top"]],
  east: [["north", "left"], ["south", "right"], ["up", "left"], ["down", "left"]],
  west: [["north", "right"], ["south", "left"], ["up", "right"], ["down", "right"]],
  up: [["north", "top"], ["east", "top"], ["south", "top"], ["down"]],
  down: [["north", "bottom"], ["east", "bottom"], ["south", "bottom"], ["up"]],
};
function strip(r, side) {
  const t = 1;
  if (side === "left") return [r[0], r[1], Math.min(t, r[2]), r[3]];
  if (side === "right") return [r[0] + r[2] - Math.min(t, r[2]), r[1], Math.min(t, r[2]), r[3]];
  if (side === "top") return [r[0], r[1], r[2], Math.min(t, r[3])];
  if (side === "bottom") return [r[0], r[1] + r[3] - Math.min(t, r[3]), r[2], Math.min(t, r[3])];
  return r;
}
function cubeFoot(c) {
  if (c.faces) return Object.values(c.faces).filter(Boolean).map((r) => [Math.min(r[0], r[0] + r[2]), Math.min(r[1], r[1] + r[3]), Math.abs(r[2]), Math.abs(r[3])]);
  return [footOf(c.uv, c.s)];
}

// true when the cube still wears exactly the starting paint (then it is repainted fresh at the new size: crisp edges)
export function isDefaultPaint(src, m, c) {
  if (c.faces || c.kind === "skin" || c.kind === "face") return false;
  const k = src.width / m.texW, f = footOf(c.uv, c.s);
  const X = Math.round(f[0] * k), Y = Math.round(f[1] * k), W = Math.round(f[2] * k), H = Math.round(f[3] * k);
  if (W <= 0 || H <= 0 || X + W > src.width || Y + H > src.height) return false;
  const tmp = document.createElement("canvas"); tmp.width = W; tmp.height = H;
  paintNewCubes(tmp, { texW: f[2], bones: [{ cubes: [{ ...c, uv: [0, 0] }] }] });
  const a = tmp.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const b = src.getContext("2d", { willReadFrequently: true }).getImageData(X, Y, W, H).data;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 3) return false;
  return true;
}

// items: [{ before: {uv, s}, cube }] (cube already has its new size and UV spot). fresh: ids to repaint from scratch.
// Returns a new canvas; src is never changed (undo keeps it).
export function remapCubes(src, m, items, fresh = new Set()) {
  const k = src.width / m.texW;
  const out = document.createElement("canvas");
  out.width = src.width; out.height = Math.max(src.height, Math.round(m.texH * k));
  const g = out.getContext("2d", { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  g.imageSmoothingEnabled = false;
  const changed = new Set(items.map((it) => it.cube.id));
  const keep = [];
  for (const b of m.bones) { for (const c of b.cubes) if (!changed.has(c.id)) keep.push(...cubeFoot(c)); if (b.mesh) keep.push([...b.mesh.region]); }
  const px = (r) => { const x0 = Math.floor(r[0] * k + 1e-6), y0 = Math.floor(r[1] * k + 1e-6); return [x0, y0, Math.ceil((r[0] + r[2]) * k - 1e-6) - x0, Math.ceil((r[1] + r[3]) * k - 1e-6) - y0]; };
  const clear = (r) => { if (!keep.some((u) => overlaps(u, r))) { const p = px(r); g.clearRect(p[0], p[1], p[2], p[3]); } };
  const boxItems = items.filter((it) => !it.cube.faces && !it.before.faces);
  // 1) lift the old paint off, 2) clear the new spots, 3) lay each face down at its new size
  for (const it of boxItems) clear(footOf(it.before.uv, it.before.s));
  for (const it of boxItems) clear(footOf(it.cube.uv, it.cube.s));
  for (const it of boxItems) {
    if (fresh.has(it.cube.id)) continue;
    const A = exactRects(it.before.uv, it.before.s), B = exactRects(it.cube.uv, it.cube.s);
    for (const f of Object.keys(B)) {
      const b = B[f];
      if (!area(b)) continue;
      let a = area(A[f]) ? A[f] : null;
      if (!a) for (const [ff, side] of FALLBACK[f]) if (area(A[ff])) { a = strip(A[ff], side); break; }
      if (!a) continue;
      const d = [Math.round(b[0] * k), Math.round(b[1] * k)];
      const dw = Math.round((b[0] + b[2]) * k) - d[0], dh = Math.round((b[1] + b[3]) * k) - d[1];
      if (dw > 0 && dh > 0) g.drawImage(src, a[0] * k, a[1] * k, a[2] * k, a[3] * k, d[0], d[1], dw, dh);
    }
  }
  paintNewCubes(out, m);
  return out;
}
