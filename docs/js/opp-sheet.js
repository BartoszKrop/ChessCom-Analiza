// Arkusz z bilansem przeciw jednemu rywalowi: wynik, kolory, debiuty i ostatnie spotkania.
import { state, esc, $, plGames, wdlBar, colorDot, uiIcon } from "./ui.js";
import { openLayer } from "./layers.js";
import { directGames } from "./duel.js";
import { counts, groupWin } from "./stats.js";
import { tOpening } from "./i18n.js";
import { openSfPanel } from "./analysis.js";
import { renderResults } from "./shell.js";

const row = (c) => ({ n: c.W + c.D + c.L, w: c.W, d: c.D, l: c.L });
const line = (label, l) => (l.length ? `<div class="os-row"><span>${label}</span>${wdlBar(row(counts(l)))}<b>${counts(l).W} : ${counts(l).L}</b></div>` : "");

export function openOppSheet(opp, platform) {
  const games = directGames(state.data.games, opp, platform), c = counts(games);
  if (!games.length) return;
  const last = games.slice(-6).reverse();
  const openings = [...groupWin(games, (g) => g.group)].sort((a, b) => b[1].n - a[1].n).slice(0, 4).map(([k]) => k);
  const root = document.createElement("div");
  root.className = "os-back";
  root.innerHTML = `<div class="os" role="dialog" aria-modal="true" aria-label="Bilans z graczem" tabindex="-1">
    <header><h3>${esc(opp)}</h3><button type="button" class="os-close" aria-label="Zamknij">${uiIcon("zamknij")}</button></header>
    <div class="os-score"><b class="win">${c.W}</b><span>wygrane</span><b>${c.D}</b><span>remisy</span><b class="loss">${c.L}</b><span>porażki</span></div>
    ${line(`${colorDot("w")} Białymi`, games.filter((g) => g.color === "w"))}${line(`${colorDot("b")} Czarnymi`, games.filter((g) => g.color === "b"))}
    <h4>Debiuty</h4>${openings.map((k) => line(esc(tOpening(k, state.opLang)), games.filter((g) => g.group === k))).join("")}
    <h4>Ostatnie spotkania (${plGames(games.length)})</h4>
    <div class="os-list">${last.map((g, i) => `<button type="button" data-i="${i}"${g.link ? "" : " disabled"}><b class="${g.result}">${{ W: "✓", D: "=", L: "✕" }[g.result]}</b><span>${esc(tOpening(g.group, state.opLang))}</span><small>${g.day.slice(8, 10)}.${g.day.slice(5, 7)}.${g.day.slice(2, 4)}</small></button>`).join("")}</div>
    ${opp === "Anonim" ? "" : `<button type="button" class="primary os-full">Pełne porównanie</button>`}
  </div>`;
  document.body.appendChild(root);
  document.body.classList.add("noscroll");
  const close = openLayer(() => { root.remove(); document.body.classList.remove("noscroll"); });
  root.querySelector(".os").focus({ preventScroll: true });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  root.addEventListener("click", (e) => {
    if (e.target === root || e.target.closest(".os-close")) return close();
    const b = e.target.closest("[data-i]");
    if (b) { const g = last[Number(b.dataset.i)]; close(); return openSfPanel(null, g); }
    if (e.target.closest(".os-full")) {
      close();
      state.view = "compare"; state.tab = null; state.rival = null;
      renderResults();
      $("#rival-plat").value = platform;
      $("#rival-nick").value = opp;
      $("#rival-form").requestSubmit();
    }
  });
}
