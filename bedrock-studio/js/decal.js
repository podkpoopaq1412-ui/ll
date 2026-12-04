// Put a picture on the model (Model Studio). Pick an image, cut out the part you want, then it floats over the 3D
// view as a see-through stencil: move it, turn it, size it, turn the model behind it, and press apply. The picture is
// projected straight into the model's texture, only on surfaces that face the camera and are not hidden behind
// something, so what you see is what the game shows (it is ordinary texture paint).
import * as THREE from "./three.module.js";
import { h, dialog } from "./util.js";
import { icon } from "./icons.js";

const MAX_SIDE = 2048;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ reading the picture
export async function loadImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
const copyCanvas = (src, w = src.width, h = src.height, sx = 0, sy = 0) => {
  const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h);
  c.getContext("2d").drawImage(src, sx, sy, w, h, 0, 0, w, h);
  return c;
};
// cut away fully see-through margins
export function trimCanvas(src) {
  const g = src.getContext("2d", { willReadFrequently: true }), d = g.getImageData(0, 0, src.width, src.height).data;
  let x0 = src.width, y0 = src.height, x1 = -1, y1 = -1;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (d[(y * src.width + x) * 4 + 3] > 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  if (x0 === 0 && y0 === 0 && x1 === src.width - 1 && y1 === src.height - 1) return src;
  return copyCanvas(src, x1 - x0 + 1, y1 - y0 + 1, x0, y0);
}
// make the touching area of similar colour see-through (plain backgrounds)
function eraseRegion(src, sx, sy, tol) {
  const W = src.width, H = src.height, g = src.getContext("2d", { willReadFrequently: true });
  const im = g.getImageData(0, 0, W, H), d = im.data;
  const i0 = (sy * W + sx) * 4;
  if (d[i0 + 3] < 8) return false;
  const r = d[i0], gg = d[i0 + 1], b = d[i0 + 2];
  const seen = new Uint8Array(W * H), st = [sy * W + sx];
  seen[sy * W + sx] = 1;
  while (st.length) {
    const p = st.pop(), i = p * 4;
    d[i + 3] = 0;
    const x = p % W, y = (p - x) / W;
    for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
      if (q < 0 || seen[q]) continue;
      const j = q * 4;
      if (d[j + 3] > 8 && Math.max(Math.abs(d[j] - r), Math.abs(d[j + 1] - gg), Math.abs(d[j + 2] - b)) <= tol) { seen[q] = 1; st.push(q); }
    }
  }
  g.putImageData(im, 0, 0);
  return true;
}

// ------------------------------------------------------------------ cutting out the part you want
// Square frame, free drawing round the part to keep, or tap a plain background to clear it. Returns a canvas or null.
export function cropDialog(src) {
  let cur = copyCanvas(src), mode = "rect", tol = 40;
  const hist = [];
  const view = h("canvas", { class: "cropcv", "aria-label": "ภาพที่จะวาง" });
  const info = h("span", { class: "cropinfo" });
  const tolRow = h("label", { class: "croptol" }, h("span", {}, "ความใกล้ของสี"),
    h("input", { class: "slide", type: "range", min: 4, max: 120, step: 2, value: tol, "aria-label": "ความใกล้ของสี", oninput: (e) => { tol = +e.target.value; } }));
  const modes = [["rect", "crop", "กรอบ"], ["lasso", "lasso", "วาดรอบ"], ["erase", "wand", "ลบพื้นหลัง"]];
  const modeBtns = modes.map(([id, ic, label]) => h("button", { class: `chip ${id === mode ? "on" : ""}`, "aria-pressed": String(id === mode), onclick: () => setMode(id) }, h("span", { class: "plus", html: icon(ic) }), label));
  const hint = h("p", { class: "hint" });
  const undoBtn = h("button", { class: "chip", onclick: () => { if (hist.length) { cur = hist.pop(); draw(); } } }, h("span", { class: "plus", html: icon("undo") }), "ย้อน");
  const resetBtn = h("button", { class: "chip", onclick: () => { hist.push(cur); cur = copyCanvas(src); draw(); } }, "เริ่มใหม่");
  const HINT = { rect: "ลากเป็นกรอบรอบส่วนที่ต้องการ", lasso: "วาดเส้นรอบส่วนที่ต้องการ ปล่อยนิ้วแล้วตัดเลย", erase: "แตะพื้นหลังสีเรียบเพื่อลบ ทำซ้ำได้" };
  function setMode(id) {
    mode = id;
    modeBtns.forEach((b, i) => { const on = modes[i][0] === id; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    tolRow.hidden = id !== "erase";
    hint.textContent = HINT[id];
  }
  setMode("rect");
  let drag = null;
  const toImg = (e) => { const r = view.getBoundingClientRect(); return [clamp(((e.clientX - r.left) / r.width) * cur.width, 0, cur.width), clamp(((e.clientY - r.top) / r.height) * cur.height, 0, cur.height)]; };
  function draw() {
    const maxW = Math.min(window.innerWidth - 72, 640), maxH = Math.max(160, window.innerHeight * 0.5);
    const k = Math.min(maxW / cur.width, maxH / cur.height);
    const cw = Math.max(40, Math.round(cur.width * k)), ch = Math.max(40, Math.round(cur.height * k)), pr = Math.min(2, window.devicePixelRatio || 1);
    view.style.width = `${cw}px`; view.style.height = `${ch}px`;
    view.width = Math.round(cw * pr); view.height = Math.round(ch * pr);
    const g = view.getContext("2d");
    g.clearRect(0, 0, view.width, view.height);
    g.imageSmoothingEnabled = true;
    g.drawImage(cur, 0, 0, view.width, view.height);
    const s = view.width / cur.width;
    if (drag && drag.kind === "rect") {
      const [a, b] = [drag.a, drag.b];
      g.fillStyle = "rgba(10,12,16,.55)";
      const x0 = Math.min(a[0], b[0]) * s, y0 = Math.min(a[1], b[1]) * s, x1 = Math.max(a[0], b[0]) * s, y1 = Math.max(a[1], b[1]) * s;
      g.fillRect(0, 0, view.width, y0); g.fillRect(0, y1, view.width, view.height - y1); g.fillRect(0, y0, x0, y1 - y0); g.fillRect(x1, y0, view.width - x1, y1 - y0);
      g.strokeStyle = "#38d1c0"; g.lineWidth = 2 * pr; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    if (drag && drag.kind === "lasso" && drag.pts.length > 1) {
      g.strokeStyle = "#38d1c0"; g.lineWidth = 2 * pr; g.setLineDash([6 * pr, 4 * pr]);
      g.beginPath(); drag.pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s))); g.stroke(); g.setLineDash([]);
    }
    info.textContent = `${cur.width}×${cur.height}`;
    undoBtn.disabled = !hist.length;
  }
  view.addEventListener("pointerdown", (e) => {
    e.preventDefault(); view.setPointerCapture(e.pointerId);
    const p = toImg(e);
    if (mode === "erase") {
      const before = copyCanvas(cur);
      if (eraseRegion(cur, Math.min(cur.width - 1, Math.floor(p[0])), Math.min(cur.height - 1, Math.floor(p[1])), tol)) {
        hist.push(before);
        const t = trimCanvas(cur);
        if (t) cur = t === cur ? cur : t; else { cur = hist.pop(); }
      }
      draw(); return;
    }
    drag = mode === "rect" ? { kind: "rect", a: p, b: p } : { kind: "lasso", pts: [p] };
    draw();
  });
  view.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const p = toImg(e);
    if (drag.kind === "rect") drag.b = p;
    else { const q = drag.pts[drag.pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > cur.width / 300) drag.pts.push(p); }
    draw();
  });
  const finish = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === "rect") {
      const x0 = Math.floor(Math.min(d.a[0], d.b[0])), y0 = Math.floor(Math.min(d.a[1], d.b[1]));
      const x1 = Math.ceil(Math.max(d.a[0], d.b[0])), y1 = Math.ceil(Math.max(d.a[1], d.b[1]));
      if (x1 - x0 >= 3 && y1 - y0 >= 3) { hist.push(cur); cur = copyCanvas(cur, x1 - x0, y1 - y0, x0, y0); }
    } else if (d.pts.length > 4) {
      const out = copyCanvas(cur), g = out.getContext("2d");
      g.globalCompositeOperation = "destination-in";
      g.beginPath(); d.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
      const t = trimCanvas(out);
      if (t) { hist.push(cur); cur = t; }
    }
    draw();
  };
  view.addEventListener("pointerup", finish);
  view.addEventListener("pointercancel", () => { drag = null; draw(); });
  const body = h("div", { class: "cropbox" },
    h("div", { class: "partadd" }, modeBtns), hint, tolRow,
    h("div", { class: "cropstage" }, view),
    h("div", { class: "croprow" }, undoBtn, resetBtn, info));
  requestAnimationFrame(draw);
  return dialog({ title: "เลือกส่วนของภาพ", body, wide: true, buttons: [{ label: "ยกเลิก", value: null }, { label: "ใช้ภาพนี้", value: true, primary: true }] })
    .then((v) => (v ? cur : null));
}

// ------------------------------------------------------------------ the floating stencil
// Lives over the 3D view in its own layer. Drag the picture to move it, pinch it (or drag the corner dot) to size and
// turn it; touches outside the picture still turn the camera. "Lock" lets every touch go to the camera.
export class Stencil {
  constructor(host, { onApply, onClose }) {
    this.host = host; this.onApply = onApply; this.onClose = onClose;
    this.layer = null; this.locked = false; this.flip = false; this.opacity = 0.75;
  }
  get isOpen() { return !!this.layer; }
  open(canvas) {
    this.close(true);
    this.src = canvas;
    const r = this.host.getBoundingClientRect();
    const fit = Math.min(r.width, r.height) * 0.55, k = fit / Math.max(canvas.width, canvas.height);
    Object.assign(this, { cx: r.width / 2, cy: r.height / 2, w: canvas.width * k, h: canvas.height * k, rot: 0, flip: false });
    const img = canvas; img.className = "stencil-img"; img.setAttribute("aria-label", "ภาพที่กำลังวาง");
    const handle = h("div", { class: "stencil-handle", role: "button", "aria-label": "ย่อขยายและหมุนภาพ" });
    const lockBtn = h("button", { class: "iconbtn", "aria-label": "ล็อกภาพ", title: "ล็อกภาพ (แตะไหนก็หมุนมุมมอง)", onclick: () => this.setLocked(!this.locked) });
    const flipBtn = h("button", { class: "iconbtn", "aria-label": "กลับซ้ายขวา", title: "กลับซ้ายขวา", html: icon("mirror"), onclick: () => { this.flip = !this.flip; this.layout(); } });
    const op = h("input", { class: "slide stencil-op", type: "range", min: 0.15, max: 1, step: 0.05, value: this.opacity, "aria-label": "ความทึบตอนวาง",
      oninput: (e) => { this.opacity = +e.target.value; this.layout(); } });
    const apply = h("button", { class: "pill primary", onclick: () => this.onApply(this.state()) });
    apply.innerHTML = `${icon("check")}<span>วางลงผิว</span>`;
    const close = h("button", { class: "iconbtn", "aria-label": "เลิกวางภาพ", title: "เลิกวางภาพ", html: icon("close"), onclick: () => this.close() });
    const bar = h("div", { class: "stencil-bar" }, lockBtn, flipBtn, h("label", { class: "stencil-oplab" }, h("span", {}, "ทึบ"), op), apply, close);
    this.layer = h("div", { class: "stencil-layer" }, img, handle, bar);
    this.img = img; this.handle = handle; this.lockBtn = lockBtn;
    this.host.append(this.layer);
    this.bindImage(); this.bindHandle();
    this.setLocked(false);
    this.layout();
  }
  close(silent = false) {
    if (!this.layer) return;
    this.layer.remove(); this.layer = null;
    if (!silent && this.onClose) this.onClose();
  }
  setLocked(on) {
    this.locked = on;
    this.layer.classList.toggle("locked", on);
    this.lockBtn.innerHTML = icon(on ? "lock" : "unlock");
    this.lockBtn.classList.toggle("on", on);
    this.lockBtn.setAttribute("aria-pressed", String(on));
  }
  state() { return { canvas: this.src, cx: this.cx, cy: this.cy, w: this.w, h: this.h, rot: this.rot, flip: this.flip }; }
  layout() {
    const s = this.img.style;
    s.width = `${this.w}px`; s.height = `${this.h}px`;
    s.transform = `translate(${this.cx - this.w / 2}px, ${this.cy - this.h / 2}px) rotate(${this.rot}rad) scaleX(${this.flip ? -1 : 1})`;
    s.opacity = String(this.opacity);
    const c = Math.cos(this.rot), sn = Math.sin(this.rot), ox = this.w / 2, oy = this.h / 2;
    this.handle.style.transform = `translate(${this.cx + ox * c - oy * sn}px, ${this.cy + ox * sn + oy * c}px) translate(-50%, -50%)`;
  }
  local(e) { const r = this.host.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  bindImage() {
    const P = new Map();
    let g = null;
    const start = () => {
      const pts = [...P.values()];
      if (pts.length === 1) g = { kind: "move", p0: pts[0], c0: [this.cx, this.cy] };
      else if (pts.length >= 2) {
        const [a, b] = pts;
        g = { kind: "pinch", d0: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, a0: Math.atan2(b[1] - a[1], b[0] - a[0]), m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
          c0: [this.cx, this.cy], w0: this.w, h0: this.h, r0: this.rot };
      }
    };
    this.img.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); this.img.setPointerCapture(e.pointerId); P.set(e.pointerId, this.local(e)); start(); });
    this.img.addEventListener("pointermove", (e) => {
      if (!P.has(e.pointerId) || !g) return;
      P.set(e.pointerId, this.local(e));
      const pts = [...P.values()];
      if (g.kind === "move" && pts.length === 1) { this.cx = g.c0[0] + pts[0][0] - g.p0[0]; this.cy = g.c0[1] + pts[0][1] - g.p0[1]; }
      else if (g.kind === "pinch" && pts.length >= 2) {
        const [a, b] = pts, k = clamp(Math.hypot(b[0] - a[0], b[1] - a[1]) / g.d0, 0.05, 40);
        this.w = Math.max(12, g.w0 * k); this.h = Math.max(12, g.h0 * k);
        this.rot = g.r0 + Math.atan2(b[1] - a[1], b[0] - a[0]) - g.a0;
        this.cx = g.c0[0] + (a[0] + b[0]) / 2 - g.m0[0]; this.cy = g.c0[1] + (a[1] + b[1]) / 2 - g.m0[1];
      }
      this.layout();
    });
    const up = (e) => { P.delete(e.pointerId); g = null; if (P.size) start(); };
    this.img.addEventListener("pointerup", up);
    this.img.addEventListener("pointercancel", up);
    this.img.addEventListener("wheel", (e) => { e.preventDefault(); const k = Math.exp(-e.deltaY * 0.0015); this.w *= k; this.h *= k; this.layout(); }, { passive: false });
  }
  bindHandle() {
    let g = null;
    this.handle.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation(); this.handle.setPointerCapture(e.pointerId);
      const [x, y] = this.local(e), v = [x - this.cx, y - this.cy];
      g = { d0: Math.hypot(v[0], v[1]) || 1, a0: Math.atan2(v[1], v[0]), w0: this.w, h0: this.h, r0: this.rot };
    });
    this.handle.addEventListener("pointermove", (e) => {
      if (!g) return;
      const [x, y] = this.local(e), v = [x - this.cx, y - this.cy], k = clamp(Math.hypot(v[0], v[1]) / g.d0, 0.05, 40);
      this.w = Math.max(12, g.w0 * k); this.h = Math.max(12, g.h0 * k); this.rot = g.r0 + Math.atan2(v[1], v[0]) - g.a0;
      this.layout();
    });
    const up = () => { g = null; };
    this.handle.addEventListener("pointerup", up);
    this.handle.addEventListener("pointercancel", up);
  }
}

// ------------------------------------------------------------------ projecting into the texture
const DEPTH_VS = `varying vec2 vUv; varying float vD;
void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`;
const DEPTH_FS = `uniform sampler2D map; uniform float far; varying vec2 vUv; varying float vD;
void main() {
  if (texture2D(map, vUv).a < 0.5) discard;
  float d = clamp(vD / far, 0.0, 0.99999);
  vec3 enc = fract(d * vec3(1.0, 255.0, 65025.0));
  enc -= enc.yzz * vec3(1.0 / 255.0, 1.0 / 255.0, 0.0);
  gl_FragColor = vec4(enc, 1.0);
}`;

// distance from the camera of the nearest solid surface under every screen pixel
export function depthPass(vp, rig, objs) {
  const r = vp.renderer, cam = vp.camera, pr = r.getPixelRatio();
  const Wp = Math.max(1, Math.round(vp.size.w * pr)), Hp = Math.max(1, Math.round(vp.size.h * pr));
  const rt = new THREE.WebGLRenderTarget(Wp, Hp);
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: rig.texture }, far: { value: cam.far } }, vertexShader: DEPTH_VS, fragmentShader: DEPTH_FS, side: THREE.DoubleSide });
  const keep = new Set(objs), saved = [];
  for (const o of vp.scene.children) saved.push([o, "visible", o.visible]);
  for (const o of vp.scene.children) o.visible = o === rig.group;
  rig.group.traverse((o) => {
    if (o === rig.group) return;
    if (o.isMesh && keep.has(o)) { saved.push([o, "material", o.material]); o.material = mat; }
    else if (o.isMesh || o.isLine || o.isPoints || o.isSprite) { saved.push([o, "visible", o.visible]); o.visible = false; }
  });
  const bg = vp.scene.background, prevRT = r.getRenderTarget(), prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
  vp.scene.background = null;
  r.setRenderTarget(rt); r.setClearColor(0xffffff, 1); r.clear(); r.render(vp.scene, cam);
  const buf = new Uint8Array(Wp * Hp * 4);
  r.readRenderTargetPixels(rt, 0, 0, Wp, Hp, buf);
  r.setRenderTarget(prevRT); r.setClearColor(prevClear, prevAlpha);
  vp.scene.background = bg;
  for (let i = saved.length - 1; i >= 0; i--) { const [o, key, v] = saved[i]; o[key] = v; }
  rt.dispose(); mat.dispose();
  return { buf, Wp, Hp, pr, far: cam.far };
}

// the picture at shrinking sizes, so a big image projected small stays smooth instead of grainy
function mips(canvas) {
  const out = [];
  let c = canvas;
  for (;;) {
    out.push({ w: c.width, h: c.height, d: c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data });
    if (c.width <= 1 && c.height <= 1) break;
    const n = document.createElement("canvas"); n.width = Math.max(1, c.width >> 1); n.height = Math.max(1, c.height >> 1);
    const g = n.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, n.width, n.height);
    c = n;
  }
  return out;
}
// bilinear sample (straight alpha in, straight alpha out, filtered premultiplied)
function sample(L, u, v, out) {
  const x = u * L.w - 0.5, y = v * L.h - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const xx = clamp(x0 + i, 0, L.w - 1), yy = clamp(y0 + j, 0, L.h - 1), w = (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
    const k = (yy * L.w + xx) * 4, al = (L.d[k + 3] / 255) * w;
    r += L.d[k] * al; g += L.d[k + 1] * al; b += L.d[k + 2] * al; a += al;
  }
  if (a > 1e-6) { out[0] = r / a; out[1] = g / a; out[2] = b / a; } else { out[0] = out[1] = out[2] = 0; }
  out[3] = a;
  return out;
}

// Returns a new texture canvas with the picture laid on, and how many texels it changed.
// It paints whatever surface you actually see: a solid outer layer (hat / jacket) where it covers the skin, the skin
// where the outer layer is see-through. See-through texels stay see-through, so layers and cut-outs keep their shape.
export function projectDecal({ vp, rig, texCanvas, stencil, opacity = 1 }) {
  vp.applyCamera();
  const cam = vp.camera;
  cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  vp.scene.updateMatrixWorld(true);
  const all = [...Object.values(rig.cubeMeshes || {}), ...Object.values(rig.polyMeshes || {})].filter((o) => o.visible);
  const objs = all;
  const D = depthPass(vp, rig, all);
  const W = vp.size.w, H = vp.size.h;
  const Wt = texCanvas.width, Ht = texCanvas.height;
  const out = document.createElement("canvas"); out.width = Wt; out.height = Ht;
  const og = out.getContext("2d", { willReadFrequently: true });
  og.drawImage(texCanvas, 0, 0);
  const im = og.getImageData(0, 0, Wt, Ht), px = im.data;
  const covered = new Uint8Array(Wt * Ht), written = new Uint8Array(Wt * Ht);
  const L = mips(stencil.canvas), imgPerScreen = stencil.canvas.width / Math.max(1, stencil.w);
  const cr = Math.cos(-stencil.rot), sr = Math.sin(-stencil.rot);
  const PV = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
  const VI = cam.matrixWorldInverse.elements, camPos = cam.position.clone();
  const col = [0, 0, 0, 0];
  let changed = 0;
  const stat = { tris: 0, tested: 0, offscreen: 0, outside: 0, hidden: 0, clear: 0 };

  // world point -> paint one texel (returns true when it painted)
  const paint = (t, X, Y, Z, fade, lvl) => {
    stat.tested++;
    const w4 = PV[3] * X + PV[7] * Y + PV[11] * Z + PV[15];
    if (w4 <= 1e-6) { stat.offscreen++; return false; }
    const nx = (PV[0] * X + PV[4] * Y + PV[8] * Z + PV[12]) / w4, ny = (PV[1] * X + PV[5] * Y + PV[9] * Z + PV[13]) / w4;
    if (nx < -1 || nx > 1 || ny < -1 || ny > 1) { stat.offscreen++; return false; }
    const sx = ((nx + 1) / 2) * W, sy = ((1 - ny) / 2) * H;
    const dx = sx - stencil.cx, dy = sy - stencil.cy;
    let su = (dx * cr - dy * sr) / stencil.w + 0.5;
    const sv = (dx * sr + dy * cr) / stencil.h + 0.5;
    if (su < 0 || su > 1 || sv < 0 || sv > 1) { stat.outside++; return false; }
    if (stencil.flip) su = 1 - su;
    if (px[t * 4 + 3] < 128) { stat.clear++; return false; }   // see-through here: the surface behind gets it
    // hidden behind something?
    const vz = -(VI[2] * X + VI[6] * Y + VI[10] * Z + VI[14]);
    const bx = clamp(Math.floor(sx * D.pr), 0, D.Wp - 1), by = clamp(D.Hp - 1 - Math.floor(sy * D.pr), 0, D.Hp - 1), k = (by * D.Wp + bx) * 4;
    const dz = (D.buf[k] / 255 + D.buf[k + 1] / 65025 + D.buf[k + 2] / 16581375) * D.far;
    if (vz > dz * 1.001 + 0.002) { stat.hidden++; return false; }   // tight: thin parts (umbrella tops, cloth) have a back side right behind
    sample(L[lvl], su, sv, col);
    const a = col[3] * opacity * fade;
    if (a <= 0.002) { stat.clear++; return false; }
    const i = t * 4, da = px[i + 3] / 255, oa = a + da * (1 - a);
    px[i] = (col[0] * a + px[i] * da * (1 - a)) / oa;
    px[i + 1] = (col[1] * a + px[i + 1] * da * (1 - a)) / oa;
    px[i + 2] = (col[2] * a + px[i + 2] * da * (1 - a)) / oa;
    px[i + 3] = Math.round(oa * 255);
    written[t] = 1; changed++;
    return true;
  };

  const tris = [];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const o of objs) {
    const g = o.geometry, P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal;
    if (!P || !U) continue;
    nm.getNormalMatrix(o.matrixWorld);
    const idx = g.index ? g.index.array : null, n = idx ? idx.length : P.count;
    const wp = [], wn = [];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); wp.push([v.x, v.y, v.z]);
      if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); wn.push([v.x, v.y, v.z]); }
    }
    for (let f = 0; f + 2 < n; f += 3) {
      const ia = idx ? idx[f] : f, ib = idx ? idx[f + 1] : f + 1, ic = idx ? idx[f + 2] : f + 2;
      const T = [ia, ib, ic].map((i) => [U.getX(i) * Wt, (1 - U.getY(i)) * Ht]);
      const area = (T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) - (T[2][0] - T[0][0]) * (T[1][1] - T[0][1]);
      if (Math.abs(area) < 1e-6) continue;
      const A = wp[ia], B = wp[ib], C = wp[ic];
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      let fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const fl = Math.hypot(fn[0], fn[1], fn[2]); if (fl < 1e-12) continue;
      // which way the face looks: meshes carry real normals; a block's corner order winds inward (x is mirrored)
      fn = fn.map((x) => x / fl);
      if (o.userData.mesh && N) { const s = [0, 1, 2].map((k) => wn[ia][k] + wn[ib][k] + wn[ic][k]); if (fn[0] * s[0] + fn[1] * s[1] + fn[2] * s[2] < 0) fn = fn.map((x) => -x); }
      else if (!o.userData.mesh) fn = fn.map((x) => -x);
      const ctr = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
      const vd = [camPos.x - ctr[0], camPos.y - ctr[1], camPos.z - ctr[2]], vl = Math.hypot(vd[0], vd[1], vd[2]) || 1;
      const cosv = (fn[0] * vd[0] + fn[1] * vd[1] + fn[2] * vd[2]) / vl;
      if (cosv <= 0.03) continue;                       // facing away (or edge-on)
      // how many picture pixels land on one texel here -> which size of the picture to read
      const S = [A, B, C].map((p) => { const w4 = PV[3] * p[0] + PV[7] * p[1] + PV[11] * p[2] + PV[15]; return [((PV[0] * p[0] + PV[4] * p[1] + PV[8] * p[2] + PV[12]) / w4 + 1) * W / 2, ((PV[1] * p[0] + PV[5] * p[1] + PV[9] * p[2] + PV[13]) / w4 + 1) * H / 2]; });
      const sArea = Math.abs((S[1][0] - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (S[1][1] - S[0][1]));
      const foot = imgPerScreen * Math.sqrt(sArea / Math.abs(area));
      const lvl = clamp(Math.floor(Math.log2(Math.max(1, foot))), 0, L.length - 1);
      const fade = clamp((cosv - 0.03) / 0.22, 0, 1);
      tris.push({ T, A, B, C, area, fade, lvl, foot }); stat.tris++;
    }
  }
  // two passes: texels whose centre is inside a triangle, then texels on seams that no centre covered
  for (let pass = 0; pass < 2; pass++) {
    for (const t of tris) {
      const [[x0, y0], [x1, y1], [x2, y2]] = t.T;
      const pad = pass ? 0.75 : 0;
      const minX = clamp(Math.floor(Math.min(x0, x1, x2) - pad), 0, Wt - 1), maxX = clamp(Math.ceil(Math.max(x0, x1, x2) + pad), 0, Wt - 1);
      const minY = clamp(Math.floor(Math.min(y0, y1, y2) - pad), 0, Ht - 1), maxY = clamp(Math.ceil(Math.max(y0, y1, y2) + pad), 0, Ht - 1);
      const inv = 1 / t.area;
      // edge lengths for the seam tolerance (in texels)
      const l0 = Math.hypot(x2 - x1, y2 - y1), l1 = Math.hypot(x0 - x2, y0 - y2), l2 = Math.hypot(x1 - x0, y1 - y0);
      const tol = pass ? [0.75 * l0 / Math.abs(t.area), 0.75 * l1 / Math.abs(t.area), 0.75 * l2 / Math.abs(t.area)] : [0, 0, 0];
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
        const ti = y * Wt + x;
        if (pass ? covered[ti] || written[ti] : written[ti]) continue;
        const cx = x + 0.5, cy = y + 0.5;
        let b0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * inv;
        let b1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * inv;
        let b2 = 1 - b0 - b1;
        if (b0 < -tol[0] || b1 < -tol[1] || b2 < -tol[2]) continue;
        if (!pass) covered[ti] = 1;
        else { b0 = Math.max(0, b0); b1 = Math.max(0, b1); b2 = Math.max(0, b2); const s = b0 + b1 + b2; b0 /= s; b1 /= s; b2 /= s; }
        const X = t.A[0] * b0 + t.B[0] * b1 + t.C[0] * b2, Y = t.A[1] * b0 + t.B[1] * b1 + t.C[1] * b2, Z = t.A[2] * b0 + t.B[2] * b1 + t.C[2] * b2;
        paint(ti, X, Y, Z, t.fade, t.lvl);
      }
    }
  }
  og.putImageData(im, 0, 0);
  // how many picture pixels fell on one texel (middle value): above ~2.5 the texture is the thing holding detail back
  const feet = tris.map((t) => t.foot).sort((a, b) => a - b);
  return { canvas: out, changed, stat, sharper: feet.length ? feet[feet.length >> 1] : 1 };
}
