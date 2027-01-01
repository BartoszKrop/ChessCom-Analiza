// Szkielet strony: motyw, nagłówek, pasek zakładek i rysowanie wybranej zakładki.
import { isTabOpen, lockCard, markAccess, currentSample } from "./access-view.js";
import { showTips } from "./tips.js";
import { esc, store, state, $, plGames, metric, MODE_ICON, uiIcon, info, bottomNav, isNarrow } from "./ui.js";
import { setMarks, savedAnalysis } from "./analysis.js";
import { dueCount } from "./training.js";
import { enoughMoves } from "./batch.js";
import { MODES } from "./parse.js";
import { eloSummary, eloChange, filterGames } from "./stats.js";
import { chartObserver } from "./charts.js";
import { tabCompareStats, tabCompareHist, tabCompareTime, tabCompareIns, tabCompareAna, tabCompareOpen, tabCompareDuel } from "./tab-compare.js";
import { tabStats, tabHist, tabTime } from "./tab-stats.js";
import { tabInsights } from "./tab-insights.js";
import { tabOpen } from "./tab-openings.js";
import { tabAnalysis } from "./tab-analysis.js";
import { endLatestSession, resetFilters } from "./session.js";
import { enter, countUp } from "./polish.js";

// Nowy klucz: stary zapisywał się sam przy każdym wejściu, więc „Chess.com” w nim nie znaczy, że ktoś go wybrał.
const THEME_KEY = "theme2";
export function savedTheme() {
  const old = store.get("theme", "chesscom");
  return store.get(THEME_KEY, old === "chesscom" ? "wood" : old);
}

// Motyw „Drewno”: odcień drewna. Pusty klucz to wersja domyślna (wood.css); kolory próbek: rama, ciemne i jasne pole.
const SHADES = [["", "Karmel", "#7d4b2a", "#96582f", "#e6bf8a"], ["miod", "Miód", "#3a1e0f", "#a3633a", "#e6c28c"], ["dab", "Dąb", "#43342a", "#96744f", "#e9d8b8"], ["brzoza", "Brzoza", "#5a3b26", "#b98a5e", "#f0e3c8"], ["wisnia", "Wiśnia", "#4a1a14", "#92482f", "#ecc7a2"], ["sukno", "Sukno", "#1f3b2d", "#5f7f56", "#ead3a4"]];
const themeColor = () => { document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(); };
export function initShades() {
  const root = document.documentElement, box = $("#wood-shade > div");
  if (!SHADES.some(([v]) => v && v === root.dataset.wood)) delete root.dataset.wood; // nieznany zapis: wersja domyślna
  const mark = () => box.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.wood === (root.dataset.wood || ""))));
  box.innerHTML = SHADES.map(([v, name, a, b, c]) => `<button type="button" data-wood="${v}"><i style="--a:${a};--b:${b};--c:${c}"></i>${name}</button>`).join("");
  mark();
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.wood) root.dataset.wood = b.dataset.wood; else delete root.dataset.wood;
    store.set("wood", b.dataset.wood);
    mark(); themeColor();
    if (state.data) renderTab(); // wykresy biorą kolory przy rysowaniu
  });
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeColor();
  store.set(THEME_KEY, theme);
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
    renderTab({ keep: true });
  });
  el.appendChild(bar);
  filterNote(el, true);
  parts[cur](el, ...args);
}

// Podpis pod nickiem: ile partii i kiedy ostatnio udało się zapytać o nowe.
export function renderSub() {
  const d = state.data;
  if (!d) return;
  const cmp = state.view === "compare" && state.rival;
  $("#player-sub").textContent = cmp ? `kontra ${state.rival.name}` : state.checking ? "Sprawdzam nowe partie…"
    : state.checked ? `${plGames(d.games.length)} · sprawdzono ${state.checked}` : `${d.platforms.join(" + ")} · ${plGames(d.games.length)}`;
}

// Nagłówek wyników: nick, awatar, kafelki rankingu.
export function renderHeader() {
  const d = state.data;
  $("#player-name").textContent = d.name;
  $("#player-name").classList.toggle("long", d.name.length > 14);
  const av = $("#avatar"), ph = $("#avatar-ph");
  // Bez zdjęcia pokazujemy pierwszą literę nicku, żeby układ się nie zmieniał.
  ph.textContent = d.name[0].toUpperCase();
  const pic = (on) => { av.classList.toggle("hidden", !on); ph.classList.toggle("hidden", on); };
  av.onerror = () => pic(false);
  if (d.profile.avatar) av.src = d.profile.avatar;
  pic(!!d.profile.avatar);
  renderSub();
  document.querySelectorAll("#view [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === state.view));

  const cmp = state.view === "compare";
  $("#rival-box").classList.toggle("hidden", !cmp || !!state.rival);

  $("#elo-cards").innerHTML = MODES.slice().reverse().map((m) => {
    const s = eloSummary(d.games, m);
    if (!cmp || !state.rival) {
      if (!s) return metric(m, "–", "brak partii", "", MODE_ICON[m]);
      const ch = eloChange(d.games, m);
      const trend = ch ? `<span class="sep"> · </span><span class="trend ${ch > 0 ? "up" : "down"}" title="Zmiana w ostatnich 30 dniach">${ch > 0 ? "▲\uFE0E" : "▼\uFE0E"}${Math.abs(ch)}</span>` : "";
      return metric(m, s.current, "", `rekord ${s.peak}${trend}`, MODE_ICON[m]);
    }
    const r = eloSummary(state.rival.games, m);
    const row = (who, x, c) => `<div class="vs-row ${c}"><small>${esc(who)}</small><div class="value">${x?.current ?? "–"}</div></div>`;
    return `<div class="metric" title="Rekordy: ${s?.peak ?? "–"} i ${r?.peak ?? "–"}"><div class="label">${MODE_ICON[m]} ${m}</div>${row("Ty", s, "me")}${row(state.rival.name.length > 7 ? "Rywal" : state.rival.name, r, "opp")}</div>`;
  }).join("");
}

// Lista partii i debiuty mają sam profil i przełącznik, bez kafelków rankingu. Filtry ustawia się tylko w Statystykach.
const SLIM_TABS = ["ana", "open"], STATS_TABS = ["stats", "cstats"];
function slimHeader() {
  const slim = SLIM_TABS.includes(state.tab);
  $("#elo-cards").classList.toggle("hidden", slim);
  const noFilters = !STATS_TABS.includes(state.tab);
  $("#filters").classList.toggle("hidden", noFilters);
  if (noFilters) $("#filters").open = false;
}
// Filtry ustawione w Statystykach działają też tutaj, więc nie mogą być niewidoczne.
function filterNote(el, here = false) {
  const text = $("#filter-summary").textContent.replace(/^· /, "");
  if (STATS_TABS.includes(state.tab) !== here || !text) return;
  el.insertAdjacentHTML("beforeend", `<div class="filter-note"><span>${here ? "Filtry" : "Filtry ze Statystyk"}: <b></b></span><button type="button" class="link-btn">Wyczyść</button></div>`);
  el.lastElementChild.querySelector("b").textContent = text;
  el.lastElementChild.querySelector("button").addEventListener("click", () => { resetFilters(); renderResults(); });
}

// Czerwona kropka z liczbą powtórek na zakładce „Wnioski”: ten sam miesiąc co we Wnioskach.
let badgeRun = 0;
export async function updateBadge() {
  const run = ++badgeRun, data = state.data;
  if (!data || state.view !== "my" || !isTabOpen("ins")) return;
  const games = filterGames(data.games, state.filters);
  const month = games.some((g) => g.month === state.insMonth) ? state.insMonth : games.at(-1)?.month;
  const rs = (await Promise.all(games.filter((g) => g.month === month && g.link).map(async (game) => ({ game, res: await savedAnalysis(game).catch(() => null) })))).filter((x) => x.res?.plies && enoughMoves(x));
  const n = await dueCount(rs);
  const btn = document.querySelector('#tabs [data-tab="ins"]');
  if (run !== badgeRun || data !== state.data || !btn) return;
  btn.querySelector(".badge")?.remove();
  if (n) btn.insertAdjacentHTML("beforeend", `<b class="badge" title="Pozycje do powtórki: ${n}">${n > 99 ? "99+" : n}</b>`);
}
document.addEventListener("do-powtorki", () => updateBadge());
// Sprawdzanie w tle dodaje pozycje po jednej: licznik odświeżamy najwyżej raz na kilka sekund.
let badgeLater = 0;
document.addEventListener("zweryfikowane", () => { badgeLater ||= setTimeout(() => { badgeLater = 0; updateBadge(); }, 3000); });

export function renderResults() {
  renderHeader();
  const d = state.data;
  const cmp = state.view === "compare";

  // Darmowa próbka: porównanie z rywalem jest zablokowane, więc nie prosimy nawet o nick.
  const locked = cmp && !isTabOpen("duel");
  if (locked) {
    ["#rival-box", "#tabs", "#filters", "#rival-change"].forEach((s) => $(s).classList.add("hidden"));
    $("#tab-content").classList.remove("hidden");
    dropTabs();
    return drawLock();
  }
  const showContent = !cmp || state.rival;
  $("#tabs").classList.toggle("hidden", !showContent);
  $("#tab-content").classList.toggle("hidden", !showContent);
  if (!showContent) { $("#filters").classList.add("hidden"); $("#rival-change").classList.add("hidden"); return; }

  const tabs = cmp ? CMP_TABS : MY_TABS;
  $("#rival-change").classList.toggle("hidden", !cmp);
  if (!state.tab) state.tab = store.get("tab:" + (cmp ? "cmp" : "my"), null);
  // Zapamiętana dawna zakładka Historia albo Czas: dziś to część Statystyk.
  const old = /^c?(hist|time)$/.exec(state.tab || "");
  if (old) { store.set("statSub", old[1]); state.tab = cmp ? "cstats" : "stats"; store.set("tab:" + (cmp ? "cmp" : "my"), state.tab); }
  if (!tabs.some(([k]) => k === state.tab)) state.tab = tabs[0][0];
  $("#results").dataset.tab = state.tab;
  slimHeader();
  $("#tabs").innerHTML = tabs.map(([k, l, ic]) => `<button data-tab="${k}" class="${k === state.tab ? "on" : ""}"${k === state.tab ? ' aria-current="page"' : ""}>${uiIcon(ic, 22)}<span>${l}</span></button>`).join("");
  markAccess();
  renderTab({ keep: true });
  updateBadge();
}

function drawLock() {
  const el = document.createElement("div");
  el.className = "pane";
  $("#tab-content").appendChild(el);
  panes.set("lock", { el, sig: "" });
  lockCard(el);
}

// Serwer powiedział, która partia jest próbką: lista ma pokazać kłódki przy właściwych.
window.addEventListener("sample", () => { if (state.data) renderResults(); });

// Raz narysowana zakładka zostaje w pamięci (tylko schowana). Buduje się od nowa po zmianie danych, filtrów albo wyglądu.
const panes = new Map(); // „widok|zakładka|część” -> { el, sig, stamp }

// sig: to, co unieważnia wszystkie zakładki. stamp: dodatkowo to, co dotyczy tylko tej jednej.
function paneInfo() {
  const d = state.data, r = state.rival;
  const sig = JSON.stringify([d.name, d.sources, d.games.length, d.games.at(-1)?.link, r?.name, r?.games.length, r?.games.at(-1)?.link,
    state.filters, state.opLang, currentSample(), document.documentElement.dataset.theme, document.documentElement.dataset.wood, isNarrow()]);
  const stats = state.tab === "stats" || state.tab === "cstats", ins = state.tab === "ins" || state.tab === "cins";
  return { key: `${state.view}|${state.tab}|${stats ? statSub() : ""}`, sig, stamp: ins ? `${state.insMonth}|${state.analysisRev}` : "" };
}
function dropPane(key) {
  const p = panes.get(key);
  if (!p) return;
  if (chartObserver) p.el.querySelectorAll(".chart").forEach((c) => chartObserver.unobserve(c));
  p.el.querySelector(".learn:not(.picking)")?.dispatchEvent(new Event("leave")); // nauka na pełnym ekranie: zamykamy porządnie
  p.el.querySelectorAll(".js-plotly-plot").forEach((c) => window.Plotly?.purge(c));
  p.el.remove();
  panes.delete(key);
}
export function dropTabs() { [...panes.keys()].forEach(dropPane); }

// keep: pokaż zapamiętaną zakładkę, jeśli nadal jest aktualna (przełączanie). Bez keep bieżąca rysuje się od nowa.
export function renderTab({ keep = false } = {}) {
  if (!state.data || $("#results").classList.contains("hidden")) return;
  if (state.view === "compare" && !state.rival) return;
  const root = $("#tab-content");
  const { key, sig, stamp } = paneInfo();
  for (const [k, p] of panes) if (p.sig !== sig) dropPane(k);
  if (!isTabOpen()) { for (const p of panes.values()) p.el.hidden = true; return drawLock(); }
  const old = panes.get(key);
  const reuse = keep && old && old.stamp === stamp && !state.anaPreset;
  if (!reuse) dropPane(key);
  for (const p of panes.values()) p.el.hidden = true;
  if (reuse) { old.el.hidden = false; showTips(state.tab); return fitCharts(old.el); }

  const el = document.createElement("div");
  el.className = "pane";
  root.appendChild(el);
  panes.set(key, { el, sig, stamp });
  filterNote(el);
  const f = state.filters;
  const g1 = filterGames(state.data.games, f);
  if (state.view === "compare") {
    const g2 = filterGames(state.rival.games, f);
    ({ cstats: (e, ...a) => tabStatsAll(e, { gen: tabCompareStats, hist: tabCompareHist, time: tabCompareTime }, a), cins: tabCompareIns, cana: tabCompareAna, copen: tabCompareOpen, duel: tabCompareDuel })[state.tab](el, g1, g2);
    fitCharts(el);
    return;
  }
  if (!g1.length) { el.classList.add("no-games"); filterNote(el, true); return info(el, "Brak partii dla wybranych filtrów."); }
  ({ stats: (e, ...a) => tabStatsAll(e, { gen: tabStats, hist: tabHist, time: tabTime }, a), ins: tabInsights, open: tabOpen, ana: tabAnalysis })[state.tab](el, g1);
  fitCharts(el);
  showTips(state.tab);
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
  slimHeader();
  renderTab({ keep: true });
  // Po zmianie zakładki zaczynamy od jej góry; gdy nagłówek jest widoczny, nic nie przewijamy.
  const top = $("#tab-content").getBoundingClientRect().top;
  if (top < 0) scrollTo({ top: scrollY + top - (bottomNav() ? 8 : $("#tabs").offsetHeight + 8) });
}

// Wykresy w siatce rysowane są zanim siatka ułoży kolumny, więc po renderze (i po powrocie do zakładki) dopasowujemy szerokość.
const seen = new Set(); // zakładki już otwarte w tej wizycie: animacja wejścia i liczniki tylko za pierwszym razem
function fitCharts(el) {
  const key = `${state.view}|${state.tab}`;
  if (seen.has(key)) el.classList.remove("tab-enter"); // inaczej animacja CSS ruszyłaby znowu po pokazaniu schowanej zakładki
  else {
    seen.add(key);
    enter(el);
    countUp(el);
  }
  requestAnimationFrame(() => window.Plotly && el.querySelectorAll(".js-plotly-plot").forEach((c) => c.offsetParent && window.Plotly.Plots.resize(c)));
}
