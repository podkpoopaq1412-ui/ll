// Speed curves between two keys: cubic-bezier (x1, y1, x2, y2), like CSS. y may overshoot for back/anticipation.

export const PRESETS = [
  { n: "linear", label: "คงที่", p: [0, 0, 1, 1] },
  { n: "easeIn", label: "ช้าไปเร็ว", p: [0.55, 0, 1, 0.45] },
  { n: "easeOut", label: "เร็วไปช้า", p: [0, 0.55, 0.45, 1] },
  { n: "easeInOut", label: "ช้า-เร็ว-ช้า", p: [0.65, 0, 0.35, 1] },
  { n: "snap", label: "สะบัด", p: [0.05, 0.9, 0.1, 1] },
  { n: "backOut", label: "เกินแล้วกลับ", p: [0.3, 1.6, 0.6, 1] },
  { n: "anticipate", label: "ง้างก่อน", p: [0.5, -0.6, 0.7, 0.5] },
  { n: "hit", label: "กระแทก", p: [0.9, 0, 0.95, 0.4] },
];

// x(t) is monotonic because x1, x2 are clamped to [0, 1]: Newton first, bisection fallback.
export function bezierY(p, x) {
  const [x1, y1, x2, y2] = p;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x1 === 0 && y1 === 0 && x2 === 1 && y2 === 1) return x;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = X(t) - x;
    if (Math.abs(err) < 1e-6) break;
    const d = dX(t);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  if (!(t >= 0 && t <= 1) || Math.abs(X(t) - x) > 1e-4) {
    let lo = 0, hi = 1; t = x;
    for (let i = 0; i < 40; i++) { const v = X(t); if (Math.abs(v - x) < 1e-7) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
  }
  return ((ay * t + by) * t + cy) * t;
}

export const ease = (e, u) => bezierY(e && e.p ? e.p : [0, 0, 1, 1], u);

export function presetByName(n) { return PRESETS.find((x) => x.n === n) || null; }
export function easeLabel(e, saved = []) {
  if (!e) return "คงที่";
  const pr = presetByName(e.n);
  if (pr && pr.p.every((v, i) => Math.abs(v - e.p[i]) < 1e-6)) return pr.label;
  const s = saved.find((c) => c.p.every((v, i) => Math.abs(v - e.p[i]) < 1e-6));
  return s ? s.label : "โค้งเอง";
}

// Small SVG path of a curve for buttons and lists.
export function curvePath(p, w, h, pad = 3) {
  const pts = [];
  const lo = Math.min(0, p[1], p[3]), hi = Math.max(1, p[1], p[3]);
  for (let i = 0; i <= 24; i++) {
    const x = i / 24, y = bezierY(p, x);
    pts.push(`${(pad + x * (w - 2 * pad)).toFixed(1)},${(h - pad - ((y - lo) / (hi - lo)) * (h - 2 * pad)).toFixed(1)}`);
  }
  return "M" + pts.join("L");
}
