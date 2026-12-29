// Okno „Premium” z Ustawień, tryb testowy i pilnowanie limitu przy uruchamianiu analiz.
import { store, uiIcon } from "./ui.js";
import { openLayer } from "./layers.js";
import { FREE_DAILY, dayOf, usedToday, leftOf, addUse, trimGames, priceFor } from "./premium.js";

const MODE = "premTest", USE = "premUse";
// "": test wyłączony, wszystko bez limitu; "free": jak konto darmowe; "premium": jak konto płatne.
const mode = () => store.get(MODE, "");
const used = () => usedToday(store.get(USE, ""), dayOf());
const limited = () => mode() === "free";

// Czy wolno policzyć nową analizę tej partii. Partie z linku od kogoś (share:) nie wchodzą do limitu.
export const mayAnalyze = (link) => !limited() || !link || link.startsWith("share:") || used().includes(link) || leftOf(used()) > 0;
export function countAnalysis(link) {
  if (limited() && link && !link.startsWith("share:")) store.set(USE, addUse(used(), link, dayOf()));
}
// Lista do analizy zbiorczej przycięta do limitu; isSaved(g): czy partia ma już analizę.
export async function allowedGames(games, isSaved) {
  if (!limited()) return { list: games, cut: 0, saved: null };
  const has = await Promise.all(games.map(isSaved)), saved = new Set(games.filter((_, i) => has[i]).map((g) => g.link));
  return { ...trimGames(games, saved, used()), saved };
}

const ROWS = [
  ["Analiza partii", `${FREE_DAILY} nowych dziennie`, "bez limitu"],
  ["Cały miesiąc naraz", "w ramach limitu", "tak"],
  ["Zadania z Twoich błędów", "z partii w limicie", "ze wszystkich partii"],
  ["Statystyki i debiuty", "tak", "tak"],
];
const SOON = ["Analizy i powtórki na każdym urządzeniu", "Powiadomienie po partii z najważniejszym błędem", "Plan treningu na każdy tydzień"];
const status = () => {
  const m = mode();
  if (m === "premium") return "Testujesz <b>Premium</b>: analizy bez limitu.";
  if (m === "free") { const n = leftOf(used()); return n ? `Testujesz <b>darmową</b>: zostało <b>${n} z ${FREE_DAILY}</b> analiz na dziś.` : `Testujesz <b>darmową</b>: dzisiejszy limit ${FREE_DAILY} analiz jest wykorzystany.`; }
  return "Test wyłączony: wszystko działa bez limitu.";
};

// limit: okno otwarte dlatego, że skończyły się analizy na dziś.
export function openPremium({ limit = false } = {}) {
  document.querySelector(".prem-back")?._close?.();
  let zone = "";
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* stara przeglądarka */ }
  const root = document.createElement("div"), back = document.activeElement;
  root.className = "os-back prem-back";
  root.innerHTML = `<div class="os prem" role="dialog" aria-modal="true" aria-label="ChessStats Premium" tabindex="-1">
    <header><h3>${limit ? "To już 10 analiz na dziś" : "ChessStats Premium"}</h3><button type="button" class="os-close" aria-label="Zamknij">${uiIcon("zamknij")}</button></header>
    ${limit ? `<p class="prem-lead">Kolejne ${FREE_DAILY} dostaniesz jutro. Gotowe analizy, zadania i statystyki działają dalej.</p>` : ""}
    <div class="prem-price"><b>${priceFor(zone, navigator.language)}</b><span>miesięcznie</span></div>
    <table class="prem-t"><thead><tr><th></th><th>Darmowe</th><th>Premium</th></tr></thead>
      <tbody>${ROWS.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody></table>
    <h4>W planach dla Premium</h4>
    <ul class="prem-soon">${SOON.map((x) => `<li>${x}</li>`).join("")}</ul>
    <div class="prem-test"><h4>Wersja testowa</h4>
      <p>Płatności jeszcze nie działają, nic nie zapłacisz. Wybierz, jak ma się zachowywać aplikacja w tej przeglądarce.</p>
      <div class="seg small" role="group" aria-label="Wersja testowa">${[["", "Wyłączona"], ["free", "Darmowa"], ["premium", "Premium"]].map(([v, l]) => `<button type="button" data-prem="${v}">${l}</button>`).join("")}</div>
      <p class="prem-state" aria-live="polite"></p></div>
  </div>`;
  const draw = () => {
    root.querySelectorAll("[data-prem]").forEach((b) => { const on = b.dataset.prem === mode(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    root.querySelector(".prem-state").innerHTML = status();
  };
  draw();
  document.body.appendChild(root);
  const was = document.body.classList.contains("noscroll");
  document.body.classList.add("noscroll");
  const close = root._close = openLayer(() => { root.remove(); if (!was) document.body.classList.remove("noscroll"); back?.focus?.({ preventScroll: true }); });
  root.querySelector(".os").focus({ preventScroll: true });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  root.addEventListener("click", (e) => {
    if (e.target === root || e.target.closest(".os-close")) return close();
    const b = e.target.closest("[data-prem]");
    if (b) { store.set(MODE, b.dataset.prem); draw(); }
  });
}
