// Żywa partia na ekranie startowym: plansza sama rozgrywa partię Lasker – Thomas (Londyn, 1912) z naszymi znaczkami i oceną.
// Oceny ruchów, pozycji i celność policzył silnik strony (głębokość 14). Obliczenia są w show-data.js.
import { $ } from "./ui.js";
import { KIND, badge } from "./analysis.js";
import { winChance } from "./math.js";
import { MOVES, KINDS, EVALS, ACC, piecesAt, square, moveName } from "./show-data.js";

const at = ([f, r]) => `translate(${f * 100}%, ${(7 - r) * 100}%)`;
// Zwykłe ruchy lecą szybciej, przy ważnych animacja się zatrzymuje.
const WAIT = { book: 850, best: 1050, good: 1050, excellent: 1050, great: 1800, blunder: 1800, brilliant: 3000 };

// Jak wchodzi znaczek: zysk wyrasta od dołu, błąd spada z góry, klucz się przekręca, poświęcenie strzela iskrami.
const MOVE_IN = { best: "gain", excellent: "gain", good: "gain", book: "book", great: "great", brilliant: "brilliant" };
const SPARKS = Array.from({ length: 12 }, (_, i) => `<i class="spark${i % 2 ? " far" : ""}" style="rotate:${i * 30}deg"><b></b></i>`).join("");

export function initShow() {
  const root = $("#start"), bd = $("#show-bd"), name = $("#show-move"), score = $("#show-eval"), fill = $("#show-fill");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let n = 0, timer = 0, mark = 0, visible = false;

  bd.innerHTML = Array.from({ length: 64 }, (_, i) => `<div class="sq ${(i + (i >> 3)) % 2 ? "d" : "l"}"></div>`).join("")
    + `<div class="show-hl"></div><div class="show-hl"></div>${piecesAt(0).map((p) => `<div class="pc ${p.kind}"></div>`).join("")}`;
  const hl = bd.querySelectorAll(".show-hl"), pcs = bd.querySelectorAll(".pc");
  let pin = null; // znaczek na planszy; poprzedni gaśnie, gdy figura już rusza dalej

  const slideIn = (el) => { if (!calm.matches) el.animate({ transform: ["translateY(35%)", "none"], opacity: [.2, 1] }, { duration: 260, easing: "ease-out" }); };
  const rate = () => {
    const kind = KINDS[n - 1], end = n === MOVES.length, cp = EVALS[n];
    const to = square(MOVES[n - 1].slice(2));
    pin = document.createElement("div");
    pin.className = `show-bdg ${MOVE_IN[kind] || "err"}`;
    pin.style.transform = at(to);
    pin.style.setProperty("--bc", KIND[kind].color);
    pin.innerHTML = `<i class="ring"></i>${kind === "brilliant" ? SPARKS : ""}${badge(kind, "board")}`;
    bd.append(pin);
    slideIn(name);
    if (end) { name.textContent = "Mat. Celność"; score.textContent = ACC.map((a) => a.toFixed(1).replace(".", ",")).join("   "); return; }
    name.textContent = `${moveName(n)} ${KIND[kind].name}${cp > 9900 ? `, mat w ${(10000 - cp) / 10}` : ""}`;
  };
  const draw = () => {
    piecesAt(n).forEach((p, i) => { pcs[i].style.transform = at([p.f, p.r]); pcs[i].classList.toggle("off", !p.on); });
    const mv = MOVES[n - 1], cp = EVALS[n];
    pcs.forEach((p) => p.classList.remove("top"));
    hl.forEach((h, i) => {
      h.hidden = !mv;
      if (mv) { h.style.transform = at(square(mv.slice(i * 2))); h.style.background = KIND[KINDS[n - 1]].color; if (!calm.matches) h.animate({ opacity: [0, .5] }, 260); }
    });
    if (pin) { const old = pin; pin = null; old.classList.add("out"); setTimeout(() => old.remove(), 200); }
    if (mv) {
      const to = square(mv.slice(2));
      piecesAt(n).forEach((p, i) => pcs[i].classList.toggle("top", p.on && p.f === to[0] && p.r === to[1]));
    }
    fill.style.height = `${winChance(cp)}%`;
    name.textContent = mv ? moveName(n) : "Lasker – Thomas, 1912";
    score.textContent = cp > 9900 ? "" : `${cp < 0 ? "–" : "+"}${Math.abs(cp / 100).toFixed(1).replace(".", ",")}`;
  };
  const next = () => {
    const last = n === MOVES.length;
    n = last ? 0 : n + 1;
    draw();
    clearTimeout(mark);
    if (n) mark = setTimeout(rate, 330);
    timer = setTimeout(next, last ? 1400 : n === MOVES.length ? 4600 : WAIT[KINDS[n - 1]] || 1150);
  };
  // Gra tylko, gdy ekran startowy widać. Przy ograniczonym ruchu stoi na pozycji z poświęceniem.
  const run = () => {
    clearTimeout(timer); clearTimeout(mark);
    if (calm.matches) { n = KINDS.indexOf("brilliant") + 1; draw(); rate(); return; }
    if (visible && document.visibilityState === "visible") timer = setTimeout(next, n ? 1150 : 900);
  };
  draw();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(root);
  document.addEventListener("visibilitychange", run);
  calm.addEventListener("change", run);
}
