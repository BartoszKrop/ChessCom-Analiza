// Odtwarzacz: jedna plansza, na której figury jadą po polach, a znaczki, bicia, szach i mat są animowane.
// Używają go ekran startowy (show.js) i „Obejrzyj partię” (replay.js). Kiedy leci który ruch, decydują tamte pliki.
import { KIND, badge } from "./analysis.js";
import { winChance } from "./math.js";
import { piecesAt, square, moveName, flipped } from "./show-data.js";

// Jak wchodzi znaczek: zysk wyrasta od dołu, błąd spada z góry, klucz się przekręca, poświęcenie strzela iskrami.
const MOVE_IN = { best: "gain", excellent: "gain", good: "gain", book: "book", great: "great", brilliant: "brilliant" };
const SPARKS = Array.from({ length: 12 }, (_, i) => `<i class="spark${i % 2 ? " far" : ""}" style="rotate:${i * 30}deg"><b></b></i>`).join("");
const HEAVY = ["blunder", "mate", "miss"]; // po takich ruchach plansza drga
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

// name i score (wyświetlacz pod planszą) oraz bar (ocena na pasku) są opcjonalne.
export function createPlayer({ bd, fill, name, score, bar }) {
  let g = null, n = 0, mark = 0, pcs = [], pin = null, glow = null;
  bd.innerHTML = Array.from({ length: 64 }, (_, i) => `<div class="sq ${(i + (i >> 3)) % 2 ? "d" : "l"}"></div>`).join("") + `<div class="show-hl"></div><div class="show-hl"></div>`;
  const hl = bd.querySelectorAll(".show-hl");
  const at = (f, r) => `translate(${(flipped(g) ? 7 - f : f) * 100}%, ${(flipped(g) ? r : 7 - r) * 100}%)`;
  const FALLEN = "rotate(84deg) scale(.94)";
  const slideIn = (el) => { if (!calm.matches) el.animate({ transform: ["translateY(35%)", "none"], opacity: [.2, 1] }, { duration: 260, easing: "ease-out" }); };

  function load(clip) {
    clearTimeout(mark);
    const old = pcs;
    g = clip; n = 0;
    pcs = piecesAt(g, 0).map(() => document.createElement("div"));
    fill.classList.toggle("flip", flipped(g));
    // Stare figury gasną, nowe się pojawiają.
    old.forEach((e) => { e.getAnimations().forEach((x) => x.finish()); e.classList.add("off"); setTimeout(() => e.remove(), 450); });
    bd.append(...pcs);
    draw(false);
    if (!calm.matches) pcs.forEach((e) => e.animate({ opacity: [0, 1] }, { duration: 420, delay: old.length ? 260 : 0, fill: "backwards" }));
  }

  // Zbita figura kurczy się i rozsypuje na kilka klocków.
  function smash(el, p) {
    const pos = at(p.f, p.r);
    el.animate({ transform: [`${pos} rotate(0deg) scale(1)`, `${pos} rotate(${p.f % 2 ? 50 : -50}deg) scale(.1)`], opacity: [1, 1, 0] }, { duration: 300, delay: 170, fill: "backwards", easing: "ease-in" });
    for (let i = 0; i < 7; i++) {
      const chip = document.createElement("i"), a = (i / 7) * 2 * Math.PI + p.r, d = 55 + (i % 3) * 28;
      chip.className = `show-chip ${p.kind[0]}`;
      bd.append(chip);
      chip.animate({ transform: [`${pos} translate(0, 0) scale(.4)`, `${pos} translate(${Math.cos(a) * d}%, ${Math.sin(a) * d}%) scale(1)`, `${pos} translate(${Math.cos(a) * d * 1.25}%, ${Math.sin(a) * d + 30}%) scale(.2)`], opacity: [0, 1, 0] },
        { duration: 520, delay: 230, easing: "ease-out", fill: "both" }).finished.catch(() => {}).then(() => chip.remove());
    }
  }

  function draw(forward) {
    const now = piecesAt(g, n), before = forward ? piecesAt(g, n - 1) : now, mv = g.moves[n - 1], cp = g.evals[n], live = forward && !calm.matches;
    const mated = g.mate && n === g.moves.length ? (n + g.from) % 2 ? "bK" : "wK" : "";
    if (glow) { glow.remove(); glow = null; }
    now.forEach((p, i) => {
      const el = pcs[i], was = before[i], moved = p.f !== was.f || p.r !== was.r;
      el.className = `pc ${p.kind}${p.on ? "" : " off"}${p.on && mv && p.f === square(mv.slice(2))[0] && p.r === square(mv.slice(2))[1] ? " top" : ""}`;
      el.style.transform = at(p.f, p.r) + (p.kind === mated && !forward ? ` ${FALLEN}` : "");
      if (!live) { if (!forward) el.getAnimations().forEach((x) => x.finish()); return; }
      if (was.on && !p.on) smash(el, was);
      else if (moved && p.on) { // ruszana figura unosi się nad planszę, skoczek najwyżej
        const a = at(was.f, was.r), b = at(p.f, p.r), up = p.kind[1] === "N" ? 1.34 : 1.16;
        el.animate([{ transform: `${a} scale(1)`, easing: "ease-in" }, { transform: `${at((was.f + p.f) / 2, (was.r + p.r) / 2)} scale(${up})`, easing: "ease-out" }, { transform: `${b} scale(1)` }], { duration: 400 });
      }
    });
    // Szach: pole króla pulsuje na czerwono.
    if (mv && /[+#]$/.test(g.sans[n - 1])) {
      const k = now.find((p) => p.on && p.kind === ((n + g.from) % 2 ? "bK" : "wK"));
      glow = document.createElement("div");
      glow.className = "show-check"; glow.style.transform = at(k.f, k.r);
      bd.append(glow);
    }
    hl.forEach((h, i) => {
      h.hidden = !mv;
      if (mv) { h.style.transform = at(...square(mv.slice(i * 2))); h.style.background = KIND[g.kinds[n - 1]].color; if (live) h.animate({ opacity: [0, .5] }, 260); }
    });
    if (pin) { const old = pin; pin = null; old.classList.add("out"); setTimeout(() => old.remove(), 200); }
    fill.style.height = `${winChance(cp)}%`;
    if (bar) {
      const mate = Math.abs(cp) > 9900;
      bar.textContent = mate ? (Math.abs(cp) < 10000 ? `${cp < 0 ? "−" : ""}M${(10000 - Math.abs(cp)) / 10}` : cp < 0 ? "0-1" : "1-0") : `${cp < 0 ? "−" : "+"}${Math.abs(cp / 100).toFixed(1)}`;
      bar.className = `${cp < 0 ? "b" : "w"} ${(cp < 0) === flipped(g) ? "low" : "high"}`; // liczba stoi po stronie tego, kto ma przewagę
    }
    if (!name) return;
    name.textContent = mv ? moveName(g, n) : g.title;
    score.textContent = Math.abs(cp) > 9900 ? "" : `${cp < 0 ? "–" : "+"}${Math.abs(cp / 100).toFixed(1).replace(".", ",")}`;
  }

  function rate() {
    const kind = g.kinds[n - 1], end = n === g.moves.length, cp = g.evals[n];
    pin = document.createElement("div");
    pin.className = `show-bdg ${MOVE_IN[kind] || "err"}`;
    pin.style.transform = at(...square(g.moves[n - 1].slice(2)));
    pin.style.setProperty("--bc", KIND[kind].color);
    pin.innerHTML = `<i class="ring"></i>${kind === "brilliant" ? SPARKS : ""}${badge(kind, "board")}`;
    bd.append(pin);
    if (name) slideIn(name);
    if (!calm.matches && kind === "brilliant") bd.animate({ transform: ["scale(1)", "scale(1.04)", "scale(1)"] }, { duration: 700, easing: "ease-out" });
    if (!calm.matches && HEAVY.includes(kind)) bd.animate({ transform: ["none", "translateX(-5px)", "translateX(4px)", "translateX(-3px)", "none"] }, { duration: 340, delay: 120 });
    if (!name) return;
    if (end && g.end) { name.textContent = g.end; score.textContent = g.acc.map((a) => a.toFixed(1).replace(".", ",")).join("   "); return; }
    name.textContent = `${moveName(g, n)} ${KIND[kind].name}${Math.abs(cp) > 9900 && Math.abs(cp) < 10000 ? `, mat w ${(10000 - Math.abs(cp)) / 10}` : ""}`;
  }

  // Mat: król pada na pole.
  function fell() {
    const i = piecesAt(g, n).findIndex((p) => p.on && p.kind === ((n + g.from) % 2 ? "bK" : "wK")), p = piecesAt(g, n)[i], pos = at(p.f, p.r);
    pcs[i].style.transform = `${pos} ${FALLEN}`;
    if (!calm.matches) pcs[i].animate({ transform: [`${pos} rotate(0deg) scale(1)`, `${pos} rotate(96deg) scale(.94)`, `${pos} rotate(78deg) scale(.94)`, `${pos} ${FALLEN}`] }, { duration: 750, easing: "ease-in" });
  }

  // Pokazuje pozycję po n ruchach. Następny ruch jest animowany, skok w inne miejsce nie. marked: czy pokazać znaczek oceny.
  function show(to, marked = true, delay = 330) {
    const forward = to === n + 1;
    clearTimeout(mark);
    n = to;
    draw(forward);
    if (!n) return;
    const after = () => { if (marked) rate(); if (forward && g.mate && n === g.moves.length) fell(); };
    if (forward && !calm.matches) mark = setTimeout(after, delay); else after();
  }
  return { load, show, stop: () => clearTimeout(mark), get n() { return n; }, get clip() { return g; } };
}
