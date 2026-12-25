// Szkielet strony: motyw, nagłówek, pasek zakładek i rysowanie wybranej zakładki.
import { store, state, $, plGames, metric, MODE_ICON, uiIcon, info, bottomNav } from "./ui.js";
import { setMarks } from "./analysis.js";
import { MODES } from "./parse.js";
import { eloSummary, eloChange, filterGames } from "./stats.js";
import { chartObserver } from "./charts.js";
import { tabCompareStats, tabCompareHist, tabCompareTime, tabCompareIns, tabCompareAna, tabCompareOpen, tabCompareDuel } from "./tab-compare.js";
import { tabStats, tabHist, tabTime } from "./tab-stats.js";
import { tabInsights } from "./tab-insights.js";
import { tabOpen } from "./tab-openings.js";
import { tabAnalysis } from "./tab-analysis.js";
import { endLatestSession } from "./session.js";
import { enter, countUp } from "./polish.js";

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  store.set("theme", theme);
  setMarks(theme);
  if (state.data) renderTab();
}

export function showResults() {
  $("#start").classList.add("hidden");
  $("#results").classList.remove("hidden");
  state.tab = null;
  renderResults();
}

// [klucz, nazwa, ikona]. Historia i Czas są częściami Statystyk (przełącznik na górze zakładki).
const MY_TABS = [["ana", "Analiza", "ana"], ["stats", "Statystyki", "stats"], ["ins", "Wnioski", "ins"], ["open", "Debiuty", "open"]];
const CMP_TABS = [["duel", "Pojedynek", "h2h"], ["cana", "Analiza", "ana"], ["cstats", "Statystyki", "stats"], ["cins", "Wnioski", "ins"], ["copen", "Debiuty", "open"]];
const STAT_SUBS = [["gen", "Ogólne"], ["hist", "Historia"], ["time", "Czas"]];
const statSub = () => { const s = store.get("statSub", "gen"); return STAT_SUBS.some(([k]) => k === s) ? s : "gen"; };
function tabStatsAll(el, parts, args) {
  const cur = statSub();
  const bar = document.createElement("div");
  bar.className = "seg small sub-seg";
  bar.innerHTML = STAT_SUBS.map(([k, l]) => `<button data-sub="${k}" class="${k === cur ? "on" : ""}" aria-pressed="${k === cur}">${l}</button>`).join("");
  bar.addEventListener("click", (e) => {
    const k = e.target.closest("[data-sub]")?.dataset.sub;
    if (!k || k === cur) return;
    store.set("statSub", k);
    renderTab();
  });
  el.appendChild(bar);
  parts[cur](el, ...args);
}

// Nagłówek wyników: nick, awatar, kafelki rankingu.
export function renderHeader() {
  const d = state.data;
  $("#player-name").textContent = d.name;
  const av = $("#avatar"), ph = $("#avatar-ph");
  // Bez zdjęcia pokazujemy pierwszą literę nicku, żeby układ się nie zmieniał.
  ph.textContent = d.name[0].toUpperCase();
  const pic = (on) => { av.classList.toggle("hidden", !on); ph.classList.toggle("hidden", on); };
  av.onerror = () => pic(false);
  if (d.profile.avatar) av.src = d.profile.avatar;
  pic(!!d.profile.avatar);
  $("#player-sub").textContent = state.view === "compare" && state.rival ? `kontra ${state.rival.name}` : `${d.platforms.join(" + ")} · ${plGames(d.games.length)}`;
  document.querySelectorAll("#view [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === state.view));

  const cmp = state.view === "compare";
  $("#rival-box").classList.toggle("hidden", !cmp || !!state.rival);

  $("#elo-cards").innerHTML = MODES.slice().reverse().map((m) => {
    const s = eloSummary(d.games, m);
    if (!cmp || !state.rival) {
      if (!s) return metric(`${MODE_ICON[m]} ${m}`, "–", "brak partii");
      const ch = eloChange(d.games, m);
      const trend = ch ? ` · <span class="trend ${ch > 0 ? "up" : "down"}" title="Zmiana w ostatnich 30 dniach">${ch > 0 ? "▲\uFE0E" : "▼\uFE0E"}${Math.abs(ch)}</span>` : "";
      return metric(`${MODE_ICON[m]} ${m}`, s.current, "", `peak ${s.peak}${trend}`);
    }
    const r = eloSummary(state.rival.games, m);
    return metric(`${m}: obecne`, `${s?.current ?? "–"} / ${r?.current ?? "–"}`, `peak ${s?.peak ?? "–"}/${r?.peak ?? "–"}`);
  }).join("");
}

export function renderResults() {
  renderHeader();
  const d = state.data;
  const cmp = state.view === "compare";

  const showContent = !cmp || state.rival;
  $("#filters").classList.toggle("hidden", !showContent);
  $("#tabs").classList.toggle("hidden", !showContent);
  $("#tab-content").classList.toggle("hidden", !showContent);
  if (!showContent) { $("#rival-change").classList.add("hidden"); return; }

  const tabs = cmp ? CMP_TABS : MY_TABS;
  $("#rival-change").classList.toggle("hidden", !cmp);
  if (!state.tab) state.tab = store.get("tab:" + (cmp ? "cmp" : "my"), null);
  // Zapamiętana dawna zakładka Historia albo Czas: dziś to część Statystyk.
  const old = /^c?(hist|time)$/.exec(state.tab || "");
  if (old) { store.set("statSub", old[1]); state.tab = cmp ? "cstats" : "stats"; store.set("tab:" + (cmp ? "cmp" : "my"), state.tab); }
  if (!tabs.some(([k]) => k === state.tab)) state.tab = tabs[0][0];
  $("#results").dataset.tab = state.tab;
  $("#tabs").innerHTML = tabs.map(([k, l, ic]) => `<button data-tab="${k}" class="${k === state.tab ? "on" : ""}"${k === state.tab ? ' aria-current="page"' : ""}>${uiIcon(ic, 22)}<span>${l}</span></button>`).join("");
  renderTab();
}

export function renderTab() {
  if (!state.data || $("#results").classList.contains("hidden")) return;
  const el = $("#tab-content");
  if (chartObserver) el.querySelectorAll(".chart").forEach((c) => chartObserver.unobserve(c));
  el.innerHTML = "";
  const f = state.filters;
  const g1 = filterGames(state.data.games, f);
  if (state.view === "compare") {
    if (!state.rival) return;
    const g2 = filterGames(state.rival.games, f);
    ({ cstats: (e, ...a) => tabStatsAll(e, { gen: tabCompareStats, hist: tabCompareHist, time: tabCompareTime }, a), cins: tabCompareIns, cana: tabCompareAna, copen: tabCompareOpen, duel: tabCompareDuel })[state.tab](el, g1, g2);
    fitCharts();
    return;
  }
  if (!g1.length) return info(el, "Brak partii dla wybranych filtrów.");
  ({ stats: (e, ...a) => tabStatsAll(e, { gen: tabStats, hist: tabHist, time: tabTime }, a), ins: tabInsights, open: tabOpen, ana: tabAnalysis })[state.tab](el, g1);
  fitCharts();
}

export function switchTab(tab) {
  if (tab !== "ana") endLatestSession();
  state.tab = tab;
  store.set("tab:" + (state.view === "compare" ? "cmp" : "my"), tab);
  document.querySelectorAll("#tabs button").forEach((x) => {
    const on = x.dataset.tab === tab;
    x.classList.toggle("on", on);
    if (on) x.setAttribute("aria-current", "page"); else x.removeAttribute("aria-current");
  });
  $("#results").dataset.tab = tab;
  renderTab();
  // Po zmianie zakładki zaczynamy od jej góry; gdy nagłówek jest widoczny, nic nie przewijamy.
  const top = $("#tab-content").getBoundingClientRect().top;
  if (top < 0) scrollTo({ top: scrollY + top - (bottomNav() ? 8 : $("#tabs").offsetHeight + 8) });
}

// Wykresy w siatce rysowane są zanim siatka ułoży kolumny, więc po renderze dopasowujemy szerokość.
function fitCharts() {
  enter($("#tab-content"));
  countUp($("#tab-content"));
  requestAnimationFrame(() => window.Plotly && document.querySelectorAll("#tab-content .js-plotly-plot").forEach((c) => c.offsetParent && window.Plotly.Plots.resize(c)));
}
