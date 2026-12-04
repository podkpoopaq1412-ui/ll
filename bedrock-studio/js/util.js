// Small shared helpers: DOM, numbers, ids, dialogs (alert/confirm/prompt are blocked in the viewer frame).

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const round = (v, n = 3) => { const k = 10 ** n; return Math.round(v * k) / k; };
export const isNum = (v) => typeof v === "number" && Number.isFinite(v);
export const uid = (p = "") => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const deepClone = (o) => JSON.parse(JSON.stringify(o));

export function uuid4() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = (...a) => { if (t) { clearTimeout(t); t = null; fn(...a); } };
  return d;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Identifier-safe slug for pack ids and file names (ASCII only, never empty).
// Identifiers must start with a letter; names with few Latin letters (e.g. Thai) fall back to "skill".
export function slugify(s, fallback = "skill") {
  const t = String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  if ((t.match(/[a-z]/g) || []).length < 2 || !/^[a-z]/.test(t)) return fallback;
  return t;
}

export function fmtTime(frames, fps) {
  const s = frames / fps;
  return `${s.toFixed(2)} วิ`;
}

export function timeAgo(ms) {
  const d = (Date.now() - ms) / 1000;
  if (d < 60) return "เมื่อสักครู่";
  if (d < 3600) return `${Math.floor(d / 60)} นาทีที่แล้ว`;
  if (d < 86400) return `${Math.floor(d / 3600)} ชม.ที่แล้ว`;
  return new Date(ms).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
}

// ------------------------------------------------------------------ toast + dialogs
let toastBox = null;
export function toast(msg, kind = "info", ms = 2600) {
  if (!toastBox) { toastBox = h("div", { class: "toasts", role: "status", "aria-live": "polite" }); document.body.append(toastBox); }
  const t = h("div", { class: `toast ${kind}` }, msg);
  toastBox.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, ms);
}

export function dialog({ title, body, buttons = [{ label: "ตกลง", value: true, primary: true }], input = null, wide = false }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const field = input ? h("input", { class: "field", type: "text", value: input.value || "", maxlength: input.max || 60, "aria-label": title }) : null;
    const close = (v) => { wrap.remove(); document.removeEventListener("keydown", onKey); if (prev && prev.focus) prev.focus(); resolve(v); };
    const btns = buttons.map((b) => h("button", {
      class: `btn ${b.primary ? "primary" : ""} ${b.danger ? "danger" : ""}`,
      onclick: () => close(field && b.value === true ? field.value.trim() : b.value),
    }, b.label));
    const box = h("div", { class: `dialog ${wide ? "wide" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": title },
      h("h2", {}, title), body ? (body instanceof Node ? body : h("p", {}, body)) : null, field, h("div", { class: "dialog-btns" }, btns));
    const wrap = h("div", { class: "scrim", onpointerdown: (e) => { if (e.target === wrap) close(null); } }, box);
    const onKey = (e) => {
      if (e.key === "Escape") close(null);
      if (e.key === "Enter" && field) { e.preventDefault(); close(field.value.trim()); }
    };
    document.addEventListener("keydown", onKey);
    document.body.append(wrap);
    (field || btns[btns.length - 1]).focus();
    if (field) field.select();
  });
}

export const confirmBox = (title, body, okLabel = "ตกลง", danger = false) =>
  dialog({ title, body, buttons: [{ label: "ยกเลิก", value: false }, { label: okLabel, value: true, primary: !danger, danger }] });

// ------------------------------------------------------------------ files
export function pickFile(accept) {
  return new Promise((resolve) => {
    const inp = h("input", { type: "file", accept, style: { position: "fixed", left: "-9999px" } });
    inp.addEventListener("change", () => { resolve(inp.files && inp.files[0] ? inp.files[0] : null); inp.remove(); }, { once: true });
    document.body.append(inp);
    inp.click();
  });
}

export const readAsArrayBuffer = (file) => file.arrayBuffer();
export const readAsDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

export function b64FromBytes(bytes) {
  let s = "";
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function bytesFromB64(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

// Save a generated file. Inside the Claude viewer the `downloads` capability asks the viewer; elsewhere a plain link.
let dl = undefined;
async function downloadsNs() {
  if (dl !== undefined) return dl;
  try { dl = (window.claude && typeof window.claude.use === "function") ? await window.claude.use("downloads") : null; }
  catch (e) { dl = null; }
  return dl;
}
export async function saveFile(filename, data) {
  // inside the Android app: hand the bytes to the app (saves to Downloads, can open in Minecraft)
  if (window.AndroidBridge && window.AndroidBridge.saveFile) {
    try {
      const blob = data instanceof Blob ? data : new Blob([data]);
      window.AndroidBridge.saveFile(filename, b64FromBytes(new Uint8Array(await blob.arrayBuffer())));
      return "saved";
    } catch (e) { toast("บันทึกไฟล์ไม่สำเร็จ", "error", 4000); return "failed"; }
  }
  const ns = await downloadsNs();
  if (ns) {
    try { await ns.save({ filename, data }); return "saved"; }
    catch (e) {
      const code = e && e.code;
      if (code === "declined") return "declined";
      if (code === "rate_limited") { toast("มีหน้าต่างบันทึกเปิดค้างอยู่ ลองอีกครั้ง", "warn"); return "busy"; }
      if (code === "host_unavailable") { toast("แอปนี้บันทึกไฟล์ไม่ได้ ลองเปิดในเบราว์เซอร์", "error", 4500); return "failed"; }
      toast(`บันทึกไฟล์ไม่สำเร็จ (${code || "error"})`, "error", 4000);
      return "failed";
    }
  }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename, style: { display: "none" } });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  return "saved";
}
export const inViewer = () => !!(window.claude && typeof window.claude.use === "function");
// Ask for the downloads capability early so the first save does not wait on it.
export const warmDownloads = () => { if (inViewer()) downloadsNs(); };

// Rebuild a panel without losing where it was scrolled to: the panel body and any scrolling list inside it.
// Pieces drawn a frame later (the texture view, thumbnails) get their position back on the next frame too.
const SCROLLERS = ".pbody, .outliner, .tex2dwrap, .modelpick, .bonegrid";
export function keepScroll(root, rebuild, restoreTo = null) {
  const key = (e) => e.classList[0];
  const snap = restoreTo || [...root.querySelectorAll(SCROLLERS)].map((e) => [key(e), e.scrollTop, e.scrollLeft]);
  rebuild();
  const put = () => {
    const els = [...root.querySelectorAll(SCROLLERS)], seen = {};
    for (const [k, t, l] of snap) {
      const i = (seen[k] = (seen[k] ?? -1) + 1);
      const e = els.filter((x) => key(x) === k)[i];
      if (e) { if (Math.abs(e.scrollTop - t) > 1) e.scrollTop = t; if (Math.abs(e.scrollLeft - l) > 1) e.scrollLeft = l; }
    }
  };
  put();
  requestAnimationFrame(put);
  return snap;
}
export const scrollSnap = (root) => [...root.querySelectorAll(SCROLLERS)].map((e) => [e.classList[0], e.scrollTop, e.scrollLeft]);

// Android back button: close the top window (menu, dialog, painter); false when nothing was open
window.__androidBack = () => {
  const esc = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const menu = [...document.querySelectorAll(".menuscrim")].pop();
  if (menu) { menu.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); if (menu.isConnected) menu.click(); return true; }
  if (document.querySelector(".scrim") || document.querySelector("#fxdraw")) { esc(); return true; }
  return false;
};
