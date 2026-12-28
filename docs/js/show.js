// Żywa partia na ekranie startowym: plansza sama rozgrywa fragmenty słynnych partii, za każdym razem w innej kolejności.
// Fragmenty z ocenami silnika są w show-games.js (dopisuje je tools/partie-start.mjs), obliczenia w show-data.js.
import { $, store } from "./ui.js";
import { KIND, badge } from "./analysis.js";
import { winChance } from "./math.js";
import { GAMES } from "./show-games.js";
import { piecesAt, square, moveName, playOrder } from "./show-data.js";

// Zwykłe ruchy lecą szybciej, przy ważnych animacja się zatrzymuje.
const WAIT = { book: 850, best: 1050, good: 1050, excellent: 1050, great: 1800, blunder: 1800, brilliant: 3000 };

// Jak wchodzi znaczek: zysk wyrasta od dołu, błąd spada z góry, klucz się przekręca, poświęcenie strzela iskrami.
const MOVE_IN = { best: "gain", excellent: "gain", good: "gain", book: "book", great: "great", brilliant: "brilliant" };
const SPARKS = Array.from({ length: 12 }, (_, i) => `<i class="spark${i % 2 ? " far" : ""}" style="rotate:${i * 30}deg"><b></b></i>`).join("");

export function initShow() {
  const root = $("#start"), bd = $("#show-bd"), name = $("#show-move"), score = $("#show-eval"), fill = $("#show-fill");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let n = 0, timer = 0, mark = 0, visible = false, g = null, queue = [];
  // Zwycięzca siedzi na dole, więc przy wygranej czarnych plansza jest odwrócona.
  const at = ([f, r]) => `translate(${(g.win === "b" ? 7 - f : f) * 100}%, ${(g.win === "b" ? r : 7 - r) * 100}%)`;

  bd.innerHTML = Array.from({ length: 64 }, (_, i) => `<div class="sq ${(i + (i >> 3)) % 2 ? "d" : "l"}"></div>`).join("") + `<div class="show-hl"></div><div class="show-hl"></div>`;
  const hl = bd.querySelectorAll(".show-hl");
  let pcs = [];
  const load = () => {
    if (!queue.length) queue = playOrder(GAMES.map((x) => x.id), g?.id ?? store.get("showLast", ""));
    const id = queue.shift(), old = pcs;
    g = GAMES.find((x) => x.id === id); n = 0;
    store.set("showLast", id);
    pcs = piecesAt(g, 0).map((p) => { const e = document.createElement("div"); e.className = `pc ${p.kind}`; return e; });
    fill.classList.toggle("flip", g.win === "b");
    // Stare figury gasną, nowe się pojawiają.
    old.forEach((e) => { e.getAnimations().forEach((x) => x.finish()); e.classList.add("off"); setTimeout(() => e.remove(), 450); });
    bd.append(...pcs);
    if (!calm.matches) pcs.forEach((e) => e.animate({ opacity: [0, 1] }, { duration: 420, delay: old.length ? 260 : 0, fill: "backwards" }));
  };
  let pin = null; // znaczek na planszy; poprzedni gaśnie, gdy figura już rusza dalej

  const slideIn = (el) => { if (!calm.matches) el.animate({ transform: ["translateY(35%)", "none"], opacity: [.2, 1] }, { duration: 260, easing: "ease-out" }); };
  const rate = () => {
    const kind = g.kinds[n - 1], end = n === g.moves.length, cp = g.evals[n];
    const to = square(g.moves[n - 1].slice(2));
    pin = document.createElement("div");
    pin.className = `show-bdg ${MOVE_IN[kind] || "err"}`;
    pin.style.transform = at(to);
    pin.style.setProperty("--bc", KIND[kind].color);
    pin.innerHTML = `<i class="ring"></i>${kind === "brilliant" ? SPARKS : ""}${badge(kind, "board")}`;
    bd.append(pin);
    slideIn(name);
    if (end) { name.textContent = `${g.mate ? "Mat" : g.win === "w" ? "Białe wygrały" : "Czarne wygrały"}. Celność`; score.textContent = g.acc.map((a) => a.toFixed(1).replace(".", ",")).join("   "); return; }
    name.textContent = `${moveName(g, n)} ${KIND[kind].name}${Math.abs(cp) > 9900 ? `, mat w ${(10000 - Math.abs(cp)) / 10}` : ""}`;
  };
  const draw = () => {
    piecesAt(g, n).forEach((p, i) => { pcs[i].style.transform = at([p.f, p.r]); pcs[i].classList.toggle("off", !p.on); });
    const mv = g.moves[n - 1], cp = g.evals[n];
    pcs.forEach((p) => p.classList.remove("top"));
    hl.forEach((h, i) => {
      h.hidden = !mv;
      if (mv) { h.style.transform = at(square(mv.slice(i * 2))); h.style.background = KIND[g.kinds[n - 1]].color; if (!calm.matches) h.animate({ opacity: [0, .5] }, 260); }
    });
    if (pin) { const old = pin; pin = null; old.classList.add("out"); setTimeout(() => old.remove(), 200); }
    if (mv) {
      const to = square(mv.slice(2));
      piecesAt(g, n).forEach((p, i) => pcs[i].classList.toggle("top", p.on && p.f === to[0] && p.r === to[1]));
    }
    fill.style.height = `${winChance(cp)}%`;
    name.textContent = mv ? moveName(g, n) : g.title;
    score.textContent = Math.abs(cp) > 9900 ? "" : `${cp < 0 ? "–" : "+"}${Math.abs(cp / 100).toFixed(1).replace(".", ",")}`;
  };
  const next = () => {
    const last = n === g.moves.length;
    if (last) load(); else n++;
    draw();
    clearTimeout(mark);
    if (n) mark = setTimeout(rate, 330);
    timer = setTimeout(next, last ? 2300 : n === g.moves.length ? 4600 : WAIT[g.kinds[n - 1]] || 1150);
  };
  // Gra tylko, gdy ekran startowy widać. Przy ograniczonym ruchu stoi na pozycji z poświęceniem.
  const run = () => {
    clearTimeout(timer); clearTimeout(mark);
    if (calm.matches) { while (!g.kinds.includes("brilliant")) load(); n = g.kinds.indexOf("brilliant") + 1; draw(); rate(); return; }
    if (visible && document.visibilityState === "visible") timer = setTimeout(next, n ? 1150 : 1700);
  };
  load(); draw();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(root);
  document.addEventListener("visibilitychange", run);
  calm.addEventListener("change", run);
}
