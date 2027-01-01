// Start strony: podpięcie przycisków, service worker, wykrywanie nowej wersji, parametry z adresu.
// Tego pliku nie importuj z innych modułów (bez mapy importów wczytałby się drugi raz).
import { uiIcon, isNarrow, $, store, state, toast, bottomNav } from "./ui.js";
import { renderTab, applyTheme, initShades, savedTheme, renderResults, switchTab } from "./shell.js";
import { initBackup } from "./backup-ui.js";
import { openLayer } from "./layers.js";
import { openSfPanel } from "./analysis.js";
import { openGuide } from "./guide.js";
import { resetTips, showTips } from "./tips.js";
import { decodeShare, decodeFilm, parseShort, SHARE_PREFIX, SHORT_PREFIX, FILM_PREFIX } from "./share.js";
import { resultOf } from "./replay-data.js";
import { watchGame } from "./viewer.js";
import { Chess } from "../vendor/chess.js";
import { setScope, startAnalysis, sync, refreshNow, changePlayer, loadRival, readFilters, resetFilters, pickChip, setPreset, markPreset, renderRecent, getRecent, lastSync, lastTouch } from "./session.js";
import { cachedPlayer, fetchShared } from "./api.js";
import { initSwipeTabs, initToTop } from "./polish.js";
import { initInstallPrompt } from "./install.js";
import { disablePageZoom } from "./nozoom.js";
import { initShow } from "./show.js";
import { initAccess } from "./access-view.js";

let wasNarrow = isNarrow();
window.addEventListener("resize", () => {
  if (isNarrow() !== wasNarrow) { wasNarrow = isNarrow(); renderTab(); }
});

const sharedLink = () => [SHARE_PREFIX, SHORT_PREFIX, FILM_PREFIX].some((p) => location.hash.startsWith(p));
// Link do jednej partii (#g=…, #partia=… albo #film=…): otwiera się sama analiza, bez wczytywania czyjegokolwiek konta.
async function openShared() {
  if (!sharedLink()) return false;
  // Link do filmu: oceny są w środku, więc film leci od razu, a analiza liczy się dopiero na życzenie.
  if (location.hash.startsWith(FILM_PREFIX)) {
    try {
      const { game, moves, film } = await decodeFilm(location.hash.slice(FILM_PREFIX.length));
      let analyze = false;
      watchGame(game, { ...resultOf(moves, film, Chess), opening: film.opening }, {
        cta: "Sprawdź swoje partie",
        onAnalyze: () => { analyze = true; state.nextSfPly = 0; openSfPanel(null, game, true); },
        done: () => setTimeout(() => { if (!analyze) document.dispatchEvent(new Event("zamknieta-partia")); }),
      });
    } catch {
      toast("Ten link do filmu jest uszkodzony.");
      history.replaceState(null, "", location.pathname + location.search);
    }
    return true;
  }
  if (location.hash.startsWith(SHORT_PREFIX)) {
    const spec = parseShort(location.hash), hash = location.hash;
    toast("Wczytuję partię…");
    try {
      const game = await fetchShared(spec);
      if (location.hash !== hash) return true;
      state.nextSfPly = spec.ply;
      openSfPanel(null, game, true);
    } catch {
      toast("Nie udało się wczytać tej partii. Spróbuj jeszcze raz za chwilę.");
    }
    return true;
  }
  try {
    const { game, ply } = await decodeShare(location.hash.slice(SHARE_PREFIX.length));
    state.nextSfPly = ply;
    openSfPanel(null, game, true);
  } catch {
    toast("Ten link do partii jest uszkodzony.");
    history.replaceState(null, "", location.pathname + location.search);
  }
  return true;
}
// Po zamknięciu partii z linku adres wraca do zwykłego (odświeżenie nie otwiera jej znowu).
document.addEventListener("zamknieta-partia", () => setTimeout(() => {
  if (sharedLink()) history.replaceState(null, "", location.pathname + location.search);
}, 300));
window.addEventListener("hashchange", openShared);

async function init() {
  initBackup();
  $("#theme").value = savedTheme();
  initShades();
  applyTheme($("#theme").value);
  initShow();
  initAccess();
  $("#op-lang").value = state.opLang;
  $("#theme").addEventListener("change", (e) => applyTheme(e.target.value));
  $("#op-lang").addEventListener("change", (e) => { state.opLang = e.target.value; store.set("opLang", state.opLang); renderTab(); });

  document.querySelectorAll("#scope button").forEach((b) => b.addEventListener("click", () => setScope(b.dataset.scope)));
  $("#start-form").addEventListener("submit", startAnalysis);
  $("#refresh-btn").addEventListener("click", () => refreshNow());
  $("#change-btn").addEventListener("click", changePlayer);
  $("#rival-form").addEventListener("submit", loadRival);
  document.querySelectorAll("#view [data-view]").forEach((b) => b.addEventListener("click", () => { state.view = b.dataset.view; state.tab = null; renderResults(); }));
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    switchTab(b.dataset.tab);
  });
  $("#rival-change").addEventListener("click", () => { state.rival = null; renderResults(); });
  ["#f-from", "#f-to"].forEach((s) => $(s).addEventListener("change", () => readFilters()));
  ["f-mode", "f-color", "f-hours"].forEach((g) => $(`#${g}`).addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { pickChip(g, b.dataset.v); readFilters(); }
  }));
  $("#f-reset").addEventListener("click", () => { resetFilters(); renderTab(); });
  // Telefon: otwarte filtry to arkusz od dołu; strona pod nim się nie przewija.
  const filters = $("#filters"), closeFilters = () => { filters.open = false; };
  let leaveSheet = null;
  filters.addEventListener("toggle", () => {
    const sheet = filters.open && bottomNav();
    document.body.classList.toggle("sheet-open", sheet);
    if (sheet) leaveSheet ||= openLayer(closeFilters);
    else if (leaveSheet) { const leave = leaveSheet; leaveSheet = null; leave(); }
  });
  $("#f-done").addEventListener("click", closeFilters);
  filters.querySelector(".filters-back").addEventListener("click", closeFilters);
  document.querySelectorAll("#presets button").forEach((b) => b.addEventListener("click", () => { if (b.dataset.days === "own") markPreset("own"); else setPreset(Number(b.dataset.days)); readFilters(); }));
  // Ustawienia: arkusz od dołu (telefon) albo okno na środku; „wstecz” je zamyka.
  const settings = $("#settings");
  let leaveSettings = null;
  const closeSettings = () => leaveSettings?.();
  settings.querySelector(".os-close").innerHTML = uiIcon("zamknij");
  $("#settings-btn").addEventListener("click", () => {
    settings.classList.remove("hidden");
    leaveSettings = openLayer(() => { settings.classList.add("hidden"); leaveSettings = null; $("#settings-btn").focus({ preventScroll: true }); });
    settings.querySelector(".os").focus({ preventScroll: true });
  });
  settings.addEventListener("click", (e) => { if (e.target === settings || e.target.closest(".os-close")) closeSettings(); });
  settings.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeSettings(); } });
  $("#set-share").addEventListener("click", () => { closeSettings(); $("#share-btn").click(); });
  $("#set-change").addEventListener("click", () => { closeSettings(); changePlayer(); });
  $("#share-btn").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); toast("Link skopiowany"); }
    catch { toast("Nie udało się skopiować. Skopiuj adres z paska przeglądarki."); }
  });
  renderRecent();
  if ("serviceWorker" in navigator) {
    const controlled = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // Pierwsza wizyta na komputerze: gdy service worker przejmie stronę, przeładowujemy ją raz, żeby dostała
    // nagłówki izolacji (wielowątkowy silnik). Pomijamy, gdy analiza już trwa albo to telefon.
    const desktop = (navigator.hardwareConcurrency || 0) >= 4 && !/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    if (!controlled && desktop && !self.crossOriginIsolated) {
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        let done = false;
        try { done = sessionStorage.getItem("coi-reload") === "1"; sessionStorage.setItem("coi-reload", "1"); } catch { done = true; }
        if (!done && $("#results").classList.contains("hidden")) location.reload();
      });
    }
  }
  // Nowa wersja strony: po powrocie do karty/aplikacji (np. z ekranu głównego telefonu) sprawdzamy, czy wyszła nowsza,
  // i przeładowujemy ją (poza otwartą analizą, wtedy podpowiadamy przeładowanie), żeby nie działać na starych plikach.
  const loadedVer = (document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) || [])[1];
  $("#app-ver").textContent = loadedVer ? `Wersja ${loadedVer}` : "";
  let verChecking = false;
  async function checkVersion() {
    if (!loadedVer || verChecking) return;
    verChecking = true;
    try {
      const html = await (await fetch("index.html", { cache: "no-store" })).text();
      const v = (html.match(/app\.js\?v=(\d+)/) || [])[1];
      if (v && v !== loadedVer) {
        // Ostatnia partia otwiera się sama: dopóki nikt niczego nie dotknął, można przeładować. Raz na wersję, żeby się nie zapętlić.
        let again = true;
        try { again = sessionStorage.getItem("ver-reload") === v; sessionStorage.setItem("ver-reload", v); } catch { /* bez sessionStorage */ }
        if (document.querySelector(".sf-panel.full, .tr-full") && (lastTouch || again)) toast("Jest nowa wersja aplikacji. Zamknij to okno i odśwież stronę.");
        else location.reload();
      }
    } catch { /* offline */ }
    verChecking = false;
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkVersion(); });
  setTimeout(checkVersion, 4000);

  if (await openShared()) return;

  // Link z nickiem (?user=...&platform=...) od razu uruchamia analizę i działa jako zakładka.
  const q = new URLSearchParams(location.search);
  const scope = ["merge", "compare"].includes(q.get("mode")) && q.get("user2") ? q.get("mode") : "single";
  if (q.get("platform")) $("#p1-plat").value = q.get("platform") === "Lichess" ? "Lichess" : "Chess.com";
  setScope(scope);
  if (q.get("platform2")) $("#p2-plat").value = q.get("platform2") === "Lichess" ? "Lichess" : "Chess.com";
  if (q.get("user2")) $("#p2-nick").value = q.get("user2");
  $("#show-guide").addEventListener("click", () => { closeSettings(); openGuide(); });
  $("#reset-tips").addEventListener("click", () => { resetTips(); closeSettings(); toast("Wskazówki pojawią się znowu"); if (state.data) showTips(state.tab); });
  const auto = $("#auto-latest");
  auto.checked = store.get("autoLatest", "1") !== "0";
  auto.addEventListener("change", () => { store.set("autoLatest", auto.checked ? "1" : "0"); state.latestSession = null; });
  state.skipLatest = q.get("latest") === "0";
  state.wantLatest = q.get("latest") === "1";
  // Bez ?user= bierzemy ostatnio oglądanego gracza, ale tylko gdy jest już w pamięci (wtedy wczytuje się od razu).
  let lastUser = q.get("user");
  // Klik w logo wraca do logowania: wtedy jednorazowo nie wchodzimy sami na zapamiętanego gracza.
  let fromLogo = false;
  try { fromLogo = sessionStorage.getItem("noAutoStart") === "1"; sessionStorage.removeItem("noAutoStart"); } catch { /* bez sessionStorage */ }
  if (!lastUser) {
    const rec = getRecent().find((r) => r.scope === "single");
    if (rec && fromLogo) {
      $("#p1-plat").value = rec.plat === "Lichess" ? "Lichess" : "Chess.com";
      $("#p1-nick").value = rec.user;
    } else if (rec && (await cachedPlayer(rec.user, rec.plat, true).catch(() => null))) {
      lastUser = rec.user;
      $("#p1-plat").value = rec.plat === "Lichess" ? "Lichess" : "Chess.com";
    }
  }
  if (lastUser) {
    $("#p1-nick").value = lastUser;
    startAnalysis(null, true);
  } else {
    state.wantLatest = false;
    if (!$("#p1-nick").value) $("#p1-nick").value = store.get("lastNick", "");
  }
  document.querySelector(".brand")?.addEventListener("click", () => { try { sessionStorage.setItem("noAutoStart", "1"); } catch { /* bez sessionStorage */ } });
  $("#p1-nick").addEventListener("change", (e) => store.set("lastNick", e.target.value.trim()));
}

// Powrót do aplikacji po dłuższej przerwie (np. po partii na Chess.com): nowe partie dociągają się same.
const RESYNC_MS = 5 * 1000;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !state.data || $("#results").classList.contains("hidden")) return;
  if (Date.now() - lastSync > RESYNC_MS) sync({ silent: true });
});

// Strona przywrócona z pamięci przeglądarki (iOS) albo okno znów aktywne.
const resumeSync = () => {
  if (!state.data || $("#results").classList.contains("hidden")) return;
  if (Date.now() - lastSync > RESYNC_MS) sync({ silent: true });
};
window.addEventListener("pageshow", (e) => { if (e.persisted) resumeSync(); });
window.addEventListener("focus", resumeSync);

initSwipeTabs();
initToTop();
init();
initInstallPrompt();
disablePageZoom();
