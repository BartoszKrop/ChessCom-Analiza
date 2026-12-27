// Żywa partia na ekranie startowym: plansza sama rozgrywa partię Lasker – Thomas (Londyn, 1912) z naszymi znaczkami i oceną.
// Oceny ruchów, pozycji i celność policzył silnik strony (głębokość 14). Obliczenia są w show-data.js.
import { $ } from "./ui.js";
import { KIND, badge } from "./analysis.js";
import { winChance } from "./math.js";
import { MOVES, KINDS, EVALS, ACC, piecesAt, square, moveName } from "./show-data.js";

const at = ([f, r]) => `translate(${f * 100}%, ${(7 - r) * 100}%)`;
// Zwykłe ruchy lecą szybciej, przy ważnych animacja się zatrzymuje.
const WAIT = { book: 700, best: 850, good: 850, excellent: 850, great: 1700, blunder: 1700, brilliant: 3000 };

export function initShow() {
  const root = $("#start"), bd = $("#show-bd"), name = $("#show-move"), score = $("#show-eval"), fill = $("#show-fill");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let n = 0, timer = 0, mark = 0, visible = false;

  bd.innerHTML = Array.from({ length: 64 }, (_, i) => `<div class="sq ${(i + (i >> 3)) % 2 ? "d" : "l"}"></div>`).join("")
    + `<div class="show-hl"></div><div class="show-hl"></div>${piecesAt(0).map((p) => `<div class="pc ${p.kind}"></div>`).join("")}<div class="show-bdg"></div>`;
  const hl = bd.querySelectorAll(".show-hl"), pcs = bd.querySelectorAll(".pc"), pin = bd.querySelector(".show-bdg");

  const rate = () => {
    const kind = KINDS[n - 1], end = n === MOVES.length, cp = EVALS[n];
    pin.innerHTML = badge(kind, "board");
    pin.classList.toggle("flash", kind === "brilliant");
    if (end) { name.textContent = "Mat. Celność"; score.textContent = ACC.map((a) => a.toFixed(1).replace(".", ",")).join("   "); return; }
    name.textContent = `${moveName(n)} ${KIND[kind].name}${cp > 9900 ? `, mat w ${(10000 - cp) / 10}` : ""}`;
  };
  const draw = () => {
    piecesAt(n).forEach((p, i) => { pcs[i].style.transform = at([p.f, p.r]); pcs[i].classList.toggle("off", !p.on); });
    const mv = MOVES[n - 1], cp = EVALS[n];
    pcs.forEach((p) => p.classList.remove("top"));
    hl.forEach((h, i) => {
      h.hidden = !mv;
      if (mv) { h.style.transform = at(square(mv.slice(i * 2))); h.style.background = KIND[KINDS[n - 1]].color; }
    });
    pin.innerHTML = ""; pin.classList.remove("flash");
    if (mv) {
      const to = square(mv.slice(2));
      pin.style.transform = at(to);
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
    if (n) mark = setTimeout(rate, 380);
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
