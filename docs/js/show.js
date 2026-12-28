// Żywa partia na ekranie startowym: plansza sama rozgrywa fragmenty słynnych partii, za każdym razem w innej kolejności.
// Fragmenty z ocenami silnika są w show-games.js (dopisuje je tools/partie-start.mjs), plansza i animacje w player.js.
import { $, store } from "./ui.js";
import { GAMES } from "./show-games.js";
import { playOrder } from "./show-data.js";
import { createPlayer, calm } from "./player.js";

// Zwykłe ruchy lecą szybciej, przy ważnych animacja się zatrzymuje.
const WAIT = { book: 850, best: 1050, good: 1050, excellent: 1050, great: 1800, blunder: 1800, brilliant: 3000 };

export function initShow() {
  const player = createPlayer({ bd: $("#show-bd"), fill: $("#show-fill"), name: $("#show-move"), score: $("#show-eval") });
  let timer = 0, visible = false, queue = [];
  const load = () => {
    if (!queue.length) queue = playOrder(GAMES.map((x) => x.id), player.clip?.id ?? store.get("showLast", ""));
    const id = queue.shift(), g = GAMES.find((x) => x.id === id);
    store.set("showLast", g.id);
    player.load({ ...g, end: `${g.mate ? "Mat" : g.win === "w" ? "Białe wygrały" : "Czarne wygrały"}. Celność` });
  };
  const next = () => {
    const { n, clip } = player, len = clip.moves.length;
    if (n === len) { load(); timer = setTimeout(next, 2300); return; }
    player.show(n + 1);
    timer = setTimeout(next, n + 1 === len ? 4600 : WAIT[clip.kinds[n]] || 1150);
  };
  // Gra tylko, gdy ekran startowy widać. Przy ograniczonym ruchu stoi na pozycji z poświęceniem.
  const run = () => {
    clearTimeout(timer); player.stop();
    if (calm.matches) { while (!player.clip.kinds.includes("brilliant")) load(); player.show(player.clip.kinds.indexOf("brilliant") + 1); return; }
    if (visible && document.visibilityState === "visible") timer = setTimeout(next, player.n ? 1150 : 1700);
  };
  load();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe($("#start"));
  document.addEventListener("visibilitychange", run);
  calm.addEventListener("change", run);
}
