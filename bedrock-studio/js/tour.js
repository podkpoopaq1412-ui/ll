// First-run tour (five short stops, skippable) and the "?" popovers.
import { h } from "./util.js";

const STEPS = [
  { el: "#vp", text: "แตะชิ้นส่วนตัวละครเพื่อเลือก แล้วลากวงแหวนสีเพื่อหมุนทีละแกน" },
  { el: "#btnKey", text: "หมุนเมื่อไร แอปใส่คีย์ที่เฟรมนั้นให้เอง ปุ่มนี้ใช้ปักท่าทั้งตัว" },
  { el: "#tl", text: "ลากคีย์เพื่อย้ายเวลา แตะเส้นระหว่างคีย์เพื่อตั้งกราฟความเร็ว" },
  { el: "#btnCine", text: "มองผ่านกล้องคัตซีน จัดมุมแล้วกดจำคีย์กล้อง" },
  { el: "#btnExport", text: "เสร็จแล้วส่งออกเป็น add-on เปิดด้วย Minecraft ได้เลย" },
];

const HELP = {
  viewport: ["แตะชิ้นส่วนเพื่อเลือก ลากวงแหวนสีเพื่อหมุน", "ปุ่ม IK มุมซ้ายบน: ลากจุดสีเหลืองที่มือหรือเท้า แขนขางอตามเอง", "ลากที่ว่างเพื่อหมุนมุมมอง ใช้สองนิ้วเลื่อนและซูม", "ลูกศรบนพื้นคือทิศที่ผู้เล่นหันหน้า"],
  timeline: ["แตะไม้บรรทัดเพื่อไปเฟรมนั้น ลากคีย์เพื่อย้าย", "แตะเส้นระหว่างคีย์เพื่อตั้งความเร็ว กดค้างที่คีย์เพื่อดูเมนู", "สองนิ้วซูม ลากที่ว่างเพื่อเลื่อน แถวกระตุกทำให้ท่าค้างทีละเฟรมแบบอนิเมะ"],
  panel: ["แท็บค่า: แก้สิ่งที่เลือกอยู่", "แท็บโปรเจกต์: ความยาว เฟรมเรต สกิน กล้อง และส่งออก"],
};

export function startTour() {
  return new Promise((resolve) => {
    let i = 0;
    const layer = h("div", { class: "tour", role: "dialog", "aria-modal": "true", "aria-label": "ทัวร์แนะนำ" });
    const ring = h("div", { class: "tourring" });
    const card = h("div", { class: "tourcard" });
    layer.append(ring, card);
    document.body.append(layer);
    const done = () => { layer.remove(); window.removeEventListener("resize", show); resolve(); };
    const show = () => {
      const s = STEPS[i];
      const el = document.querySelector(s.el);
      const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 40, top: innerHeight / 2 - 20, width: 80, height: 40 };
      const pad = 6;
      Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      card.innerHTML = "";
      card.append(
        h("p", {}, s.text),
        h("div", { class: "tourbar" },
          h("span", { class: "tourstep" }, `${i + 1} / ${STEPS.length}`),
          h("button", { class: "btn", onclick: done }, "ข้าม"),
          h("button", { class: "btn primary", onclick: () => { i++; if (i >= STEPS.length) done(); else show(); } }, i === STEPS.length - 1 ? "เริ่มเลย" : "ถัดไป")));
      const cw = Math.min(320, innerWidth - 24);
      card.style.width = `${cw}px`;
      const below = r.top + r.height + 14 + 140 < innerHeight;
      const big = r.height > innerHeight * 0.45;
      card.style.left = `${Math.max(12, Math.min(innerWidth - cw - 12, r.left + r.width / 2 - cw / 2))}px`;
      card.style.top = big ? `${r.top + r.height / 2 - 60}px` : below ? `${r.top + r.height + 14}px` : `${Math.max(12, r.top - 14 - card.offsetHeight)}px`;
      card.querySelector(".btn.primary").focus();
    };
    window.addEventListener("resize", show);
    show();
  });
}

export function helpPopover(area, anchor) {
  document.querySelectorAll(".pop").forEach((p) => p.remove());
  const lines = HELP[area] || [];
  const pop = h("div", { class: "pop", role: "dialog", "aria-label": "ช่วยเหลือ" }, lines.map((l) => h("p", {}, l)),
    h("button", { class: "btn", onclick: () => close() }, "เข้าใจแล้ว"));
  const scrim = h("div", { class: "menuscrim", onpointerdown: () => close() });
  const close = () => { pop.remove(); scrim.remove(); };
  document.body.append(scrim, pop);
  const r = anchor.getBoundingClientRect(), pr = pop.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(innerWidth - pr.width - 8, r.right - pr.width))}px`;
  pop.style.top = `${r.bottom + 8 + pr.height < innerHeight ? r.bottom + 8 : Math.max(8, r.top - pr.height - 8)}px`;
  pop.querySelector("button").focus();
}
