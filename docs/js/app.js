import { Chess } from "../vendor/chess.js";
import { fetchPlayer, cachedPlayer, importToLichess, PlayerNotFound, ApiError, cacheGet, cacheSet, cacheDel, cacheEntries, cacheCount, keepStorage } from "./api.js?v=149";
import { pickPromotion, renderBoard } from "./board.js?v=149";
import { patterns } from "./insights.js?v=149";
import { focusItems, MIN_GAMES } from "./focus.js?v=149";
import { sharedLines, pickLines, habit } from "./plan.js?v=149";
import { blindSpots, thinking, ratingBill, versusRivals } from "./deep.js?v=149";
import { tabDuel } from "./duelview.js?v=149";
import { sessionDrop } from "./noise.js?v=149";
import { keepAwake } from "./awake.js?v=149";
import { analysisKey, isStale } from "./rules.js?v=149";
import { makeBackup, mergeBackup } from "./backup.js?v=149";
import { punishLine, startTrainer, trainingItems, motifGroups } from "./trainer.js?v=149";
import { PROGRESS_KEY, posKey, record, progressStats, pickSeries } from "./progress.js?v=149";
import { initInstallPrompt } from "./install.js?v=149";
import { disablePageZoom } from "./nozoom.js?v=149";
import { countUp, enter, initSwipeTabs, initToTop } from "./polish.js?v=149";
import { addLocalTime, DAYS, MODES, sanMoves } from "./parse.js?v=149";
import { tOpening, tReason } from "./i18n.js?v=149";
import {
  LENGTH_BINS, lengthBin, pct, filterGames, counts, groupWin, eloSummary, eloChange, totalHours,
  mostCommon, movePace, streakEffect, openingTable, reasonShares, dayHourGrid, monthGrid,
  sessionIndexWin, SESSION_ORDER, SESSION_GAP, ratingDiffWin, DIFF_ORDER, timeResults, quickResigns, opponents, monthSummary, prevMonth, openingTree,
} from "./stats.js?v=149";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Ikony interfejsu: jeden liniowy styl, kolor z otoczenia (currentColor).
const UI_ICONS = {
  ana: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16M4 12h16"/><path d="M12 4h8v8h-8zM4 12h8v8H4z" fill="currentColor" fill-opacity=".35" stroke="none"/>',
  stats: '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9"/>',
  ins: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.6.6-1 1.2-1 2v1.5h-5V16.5c0-.8-.4-1.4-1-2z"/>',
  open: '<path d="M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5zM12 6v14.5"/>',
  h2h: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 19c0-3 2.5-5 5.5-5 1.6 0 3 .5 4 1.5M21.5 19c0-3-2.5-5-5.5-5-1.6 0-3 .5-4 1.5"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  pawn: '<circle cx="12" cy="7" r="3.5"/><path d="M9 10.5h6M10.5 10.5c0 3-1 5-3 7h9c-2-2-3-4-3-7M6 20.5h12"/>',
  knight: '<path d="M7 21h11M9 21c0-5 1-7 3-9-3 0-5-2-5-4l4-5 1 2 4 2v5c0 4 2 5 2 9"/>',
};
const uiIcon = (k, size = 20) => `<svg class="ui" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICONS[k]}</svg>`;

// Plotly (duży plik) ładujemy dopiero przy pierwszym wykresie, żeby strona startowa była lekka.
// Najpierw własna kopia (docs/vendor/plotly), bo CDN bywa blokowany na komputerach (adblock, firmowa sieć);
// CDN jest tylko zapasem.
const PLOTLY_URLS = ["vendor/plotly/plotly.min.js", "https://cdn.jsdelivr.net/npm/plotly.js-dist-min@2.35.2/plotly.min.js"];
let plotlyPromise = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = src;
    sc.onload = () => (window.Plotly ? resolve(window.Plotly) : reject(new Error("Plotly: pusty skrypt")));
    sc.onerror = () => { sc.remove(); reject(new Error("Nie wczytano " + src)); };
    document.head.appendChild(sc);
  });
}
function ensurePlotly() {
  if (window.Plotly) return Promise.resolve(window.Plotly);
  plotlyPromise ||= (async () => {
    for (const url of PLOTLY_URLS) {
      try { return await loadScript(url); } catch { /* następne źródło */ }
    }
    plotlyPromise = null;
    throw new Error("Nie udało się wczytać biblioteki wykresów. Odśwież stronę (Ctrl+F5) lub wyłącz blokadę reklam dla tej strony.");
  })();
  return plotlyPromise;
}

// ---------------------------------------------------------------- ustawienia
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* brak dostępu */ } },
};

// Ulubione partie (gwiazdka): lista linków w localStorage.
const FAV_KEY = "favGames";
const favSet = () => { try { return new Set(JSON.parse(store.get(FAV_KEY, "[]"))); } catch { return new Set(); } };
const isFav = (g) => !!g?.link && favSet().has(g.link);
function toggleFav(g) {
  const f = favSet();
  const on = !f.has(g.link);
  if (on) f.add(g.link); else f.delete(g.link);
  store.set(FAV_KEY, JSON.stringify([...f]));
  document.querySelectorAll(`.fav-btn[data-link="${CSS.escape(g.link)}"]`).forEach((b) => {
    b.textContent = on ? "★" : "☆"; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
  });
  return on;
}
const favBtn = (g, cls = "") => g.link ? `<button class="fav-btn ${cls} ${isFav(g) ? "on" : ""}" data-link="${esc(g.link)}" aria-pressed="${isFav(g)}" aria-label="Ulubiona partia" title="Ulubiona partia">${isFav(g) ? "★" : "☆"}</button>` : "";

const state = {
  scope: "single",
  data: null,     // { name, profile, games, platforms, sources: [[user, plat], ...] }
  rival: null,    // { name, plat, user, games }
  view: "my",
  tab: null,
  opLang: store.get("opLang", "pl"),
  filters: { from: "", to: "", mode: "", colors: ["w", "b"], hourMin: 0, hourMax: 23 },
  insMonth: null, // miesiąc pokazywany w „Wnioski”
  anaPreset: null, // np. { group } po kliknięciu debiutu
};

function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 2200);
}

// ---------------------------------------------------------------- ostatnio wyszukiwani
function getRecent() {
  try { return JSON.parse(store.get("recent", "[]")) || []; } catch { return []; }
}

function saveRecent(entry) {
  const id = (e) => [e.scope, e.user, e.plat, e.user2 || "", e.plat2 || ""].join("|").toLowerCase();
  const list = [entry, ...getRecent().filter((e) => id(e) !== id(entry))].slice(0, 6);
  store.set("recent", JSON.stringify(list));
}

function renderRecent() {
  const list = getRecent();
  const el = $("#recent");
  el.classList.toggle("hidden", !list.length);
  if (!list.length) return;
  const label = (e) => e.scope === "single" ? `${e.user} · ${e.plat === "Lichess" ? "Lichess" : "Chess.com"}`
    : `${e.user} ${e.scope === "merge" ? "+" : "vs"} ${e.user2}`;
  el.innerHTML = `<span class="recent-title">Ostatnio:</span>` + list.map((e, i) => `<button type="button" data-i="${i}">${esc(label(e))}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const e = list[Number(b.dataset.i)];
    setScope(e.scope);
    $("#p1-nick").value = e.user; $("#p1-plat").value = e.plat;
    if (e.user2) { $("#p2-nick").value = e.user2; $("#p2-plat").value = e.plat2; }
    startAnalysis();
  }));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  store.set("theme", theme);
  if (state.data) renderTab();
}

// ---------------------------------------------------------------- wykresy
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// Wykresy rysujemy dopiero, gdy są blisko ekranu: zakładka z kilkoma wykresami otwiera się od razu,
// a te niżej powstają w trakcie przewijania.
const chartObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    chartObserver.unobserve(e.target);
    e.target._show?.();
  }), { rootMargin: "500px 0px" })
  : null;
const whenVisible = (el) => (chartObserver ? new Promise((resolve) => { el._show = resolve; chartObserver.observe(el); }) : Promise.resolve());

function plot(el, traces, layout = {}) {
  const base = {
    paper_bgcolor: css("--card"), plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: css("--muted"), size: isNarrow() ? 11 : 12 }, margin: { l: 50, r: 10, t: 36, b: 50 },
    legend: { orientation: "h", y: 1.02, yanchor: "bottom", x: 0, xanchor: "left" },
    xaxis: { gridcolor: css("--grid"), zerolinecolor: css("--grid"), showgrid: false },
    yaxis: { gridcolor: css("--grid"), zerolinecolor: css("--grid") },
    hoverlabel: { namelength: -1 }, dragmode: false,
  };
  // Wykresy są nieruchome: bez przesuwania, przybliżania i zmiany zakresu.
  const merged = { ...base, ...layout, dragmode: false, xaxis: { ...base.xaxis, ...layout.xaxis, fixedrange: true }, yaxis: { ...base.yaxis, ...layout.yaxis, fixedrange: true } };
  // Rysujemy w następnej klatce, gdy siatka (np. dwa wykresy obok siebie) ma już docelowe szerokości.
  ensurePlotly().catch(() => {});
  return whenVisible(el).then(ensurePlotly).then((P) => new Promise((resolve) => requestAnimationFrame(() => resolve(P.react(el, traces, merged, { displayModeBar: false, displaylogo: false, scrollZoom: false, doubleClick: false, responsive: true }))))).catch((e) => { el.innerHTML = `<div class="info">${esc(e.message)}</div>`; });
}

const isNarrow = () => window.innerWidth < 640;
const shortName = (n, max = 12) => (n.length > max ? n.slice(0, max - 1) + "…" : n);

// Przy długim zakresie dzienne słupki są nieczytelne: grupujemy po tygodniach albo miesiącach.
function activityBucket(games) {
  if (!games.length) return { key: (g) => g.day, label: "dzień" };
  const spanDays = (games[games.length - 1].endTs - games[0].endTs) / 86400;
  if (spanDays > 540) return { key: (g) => `${g.month}-01`, label: "miesiąc" };
  if (spanDays > 120) {
    return {
      key: (g) => {
        const d = new Date(g.date); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - g.dow);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      },
      label: "tydzień",
    };
  }
  return { key: (g) => g.day, label: "dzień" };
}

function chartBox(parent, title) {
  if (title) parent.insertAdjacentHTML("beforeend", `<h3>${esc(title)}</h3>`);
  const div = document.createElement("div");
  div.className = "chart";
  parent.appendChild(div);
  return div;
}

// Małe poziome paski zamiast wykresu, gdy kategorii jest niewiele. rows: [{label, value (0–100), text, color, dim}].
function hbars(parent, title, rows, { mid = false } = {}) {
  parent.insertAdjacentHTML("beforeend", `${title ? `<h3>${esc(title)}</h3>` : ""}<div class="hbars${mid ? " mid" : ""}">${rows.map((r) =>
    `<div class="hb${r.dim ? " dim" : ""}"><span class="hb-l">${esc(r.label)}</span><span class="hb-t"><u style="width:${Math.max(1, Math.min(100, r.value))}%;background:${r.color}"></u></span><b>${r.value}%</b><span class="hb-n">${esc(r.text)}</span></div>`).join("")}</div>`);
}
// Win% w kategoriach (Map z groupWin): kolor względem 50%, małe próbki przygaszone.
const plGames = (n) => `${n} ${n === 1 ? "partia" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "partie" : "partii"}`;
const winRows = (m, order) => order.filter((k) => m.has(k)).map((k) => {
  const { n, winPct } = m.get(k);
  return { label: k, value: winPct, text: plGames(n), dim: n < SMALL_SAMPLE, color: `var(${winPct > 50 ? "--win" : winPct < 50 ? "--loss" : "--draw"})` };
});

function info(parent, text) {
  parent.insertAdjacentHTML("beforeend", `<div class="info">${esc(text)}</div>`);
}

// Wyjaśnienie liczb schowane pod „Jak to liczymy”, żeby nie zasłaniało samych wniosków.
const how = (text, title = "Jak to liczymy") => `<details class="how"><summary>${esc(title)}</summary><div>${esc(text)}</div></details>`;

function table(parent, cols, rows, { scroll = false, onRow = null } = {}) {
  // cols: [{key, label, num, fmt, html}]; scroll: ogranicza wysokość długich tabel; onRow: klik w wiersz
  const wrap = document.createElement("div");
  wrap.className = scroll ? "table-wrap scroll" : "table-wrap";
  let sortKey = null, asc = false;
  const draw = () => {
    const data = sortKey ? [...rows].sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : -1) * (asc ? 1 : -1)) : rows;
    wrap.innerHTML = `<table><thead><tr>${cols.map((c) => `<th class="${c.num ? "num" : ""} ${c.nowrap ? "nowrap" : ""}" data-k="${c.key}">${esc(c.label)}</th>`).join("")}</tr></thead>
      <tbody>${data.map((r, i) => `<tr data-i="${i}" class="${onRow ? "clickable" : ""}">${cols.map((c) => `<td class="${c.num ? "num" : ""} ${c.nowrap ? "nowrap" : ""}">${c.html ? c.html(r) : esc(c.fmt ? c.fmt(r[c.key]) : r[c.key])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    if (onRow) wrap.querySelectorAll("tbody tr").forEach((tr) => tr.addEventListener("click", () => onRow(data[Number(tr.dataset.i)])));
    wrap.querySelectorAll("th").forEach((th) => th.addEventListener("click", () => {
      asc = sortKey === th.dataset.k ? !asc : false;
      sortKey = th.dataset.k;
      draw();
    }));
  };
  draw();
  parent.appendChild(wrap);
}

function metric(label, value, sub = "", subHtml = "") {
  return `<div class="metric"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>${sub || subHtml ? `<div class="sub">${subHtml || esc(sub)}</div>` : ""}</div>`;
}

// Słupki Win%: bez koloru gracza kolorujemy względem 50%, a małe próbki (< 10 partii) przygaszamy.
const SMALL_SAMPLE = 10;
const winBar = (m, order, name, color) => {
  const keys = order.filter((k) => m.has(k));
  const y = keys.map((k) => m.get(k).winPct);
  const n = keys.map((k) => m.get(k).n);
  return {
    type: "bar", name, x: keys, y,
    text: n.map((v) => `${v} partii${v < SMALL_SAMPLE ? ", mała próbka" : ""}`), hovertemplate: "%{x}: %{y}% (%{text})<extra></extra>",
    textposition: "none",
    marker: color
      ? { color, opacity: n.map((v) => (v < SMALL_SAMPLE ? 0.35 : 1)) }
      : { color: y, cmin: 35, cmax: 65, colorscale: [[0, css("--loss")], [0.5, css("--draw")], [1, css("--win")]], opacity: n.map((v) => (v < SMALL_SAMPLE ? 0.35 : 1)) },
  };
};
const LINE50 = { shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 50, y1: 50, line: { dash: "dot", width: 1, color: "rgba(160,160,160,.7)" } }] };

// Przyciski zakresu i znacznik aktualnego rankingu na wykresach ELO.
function eloLayout() {
  return {
    xaxis: {
      rangeselector: {
        buttons: [
          { count: 1, step: "month", stepmode: "backward", label: "1M" },
          { count: 6, step: "month", stepmode: "backward", label: "6M" },
          { count: 1, step: "year", stepmode: "backward", label: "1R" },
          { step: "all", label: "Całość" },
        ],
        bgcolor: css("--bg"), activecolor: css("--accent"), font: { color: css("--text") }, x: 0, y: 1.02, yanchor: "bottom",
      },
      type: "date", tickformat: "%m.%Y",
    },
    // Legenda pod wykresem, żeby nie nachodziła na przyciski zakresu (góra) ani ikonę resetu.
    legend: { orientation: "h", y: -0.16, yanchor: "top", x: 0.5, xanchor: "center" },
    margin: { l: 50, r: 50, t: 44, b: 70 },
  };
}

function eloTraces(list, name, color) {
  const last = list[list.length - 1];
  return [
    { type: "scatter", mode: "lines", name, x: list.map((g) => g.date), y: list.map((g) => g.elo), line: { color, width: 1.6 }, hovertemplate: "%{x|%d.%m.%Y}: %{y}<extra>" + esc(name) + "</extra>" },
    { type: "scatter", mode: "markers+text", showlegend: false, x: [last.date], y: [last.elo], text: [String(last.elo)], textposition: "middle right", textfont: { color, size: 12 }, marker: { color, size: 8 }, hoverinfo: "skip", cliponaxis: false },
  ];
}

// ---------------------------------------------------------------- pobieranie
function progressUI(el) {
  const bar = el.querySelector(".bar"), label = el.querySelector("span");
  el.classList.remove("hidden");
  return {
    update(done, total, text) { bar.style.width = `${total ? Math.min(100, (done / total) * 100) : 0}%`; label.textContent = text; },
    hide() { el.classList.add("hidden"); bar.style.width = "0"; },
  };
}

async function load(user, plat, progressEl) {
  const p = progressEl ? progressUI(progressEl) : { update() {}, hide() {} };
  p.update(0, 0, `Pobieranie ${user} (${plat})...`);
  try {
    const out = await fetchPlayer(user, plat, (d, t, txt) => p.update(d, t, txt));
    if (!out.games.length) throw new ApiError(`Gracz ${user} nie ma partii bullet/blitz/rapid na ${plat}.`);
    out.games.forEach(addLocalTime);
    return out;
  } catch (e) {
    if (e instanceof PlayerNotFound) throw new Error(`Nie znaleziono gracza ${user} na ${plat}.`);
    throw e;
  } finally {
    p.hide();
  }
}

const mergeGames = (...lists) => lists.flat().sort((a, b) => a.endTs - b.endTs);

function showError(el, err) {
  el.textContent = err ? (err.message || String(err)) : "";
  el.classList.toggle("hidden", !err);
}

// Ustawia stan po wczytaniu gracza (a) i ewentualnie drugiego konta / rywala (b).
function applyLoaded(a, b, [n1, p1], [n2, p2]) {
  if (state.scope === "single") {
    state.data = { name: a.profile.name, profile: a.profile, games: a.games, platforms: [p1], sources: [[n1, p1]] };
    state.rival = null;
    state.view = "my";
  } else if (state.scope === "merge") {
    state.data = { name: `${a.profile.name} + ${b.profile.name}`, profile: a.profile, games: mergeGames(a.games, b.games), platforms: [...new Set([p1, p2])], sources: [[n1, p1], [n2, p2]] };
    state.rival = null;
    state.view = "my";
  } else {
    state.data = { name: a.profile.name, profile: a.profile, games: a.games, platforms: [p1], sources: [[n1, p1]] };
    state.rival = { name: b.profile.name, avatar: b.profile.avatar, user: n2, plat: p2, games: b.games };
    state.view = "compare";
    store.set("tab:cmp", "duel");
  }
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("user", n1);
  url.searchParams.set("platform", p1);
  if (state.scope !== "single") { url.searchParams.set("user2", n2); url.searchParams.set("platform2", p2); url.searchParams.set("mode", state.scope); }
  history.replaceState(null, "", url);
  saveRecent({ scope: state.scope, user: n1, plat: p1, user2: state.scope === "single" ? "" : n2, plat2: p2 });
  resetFilters();
  showResults();
  lastSync = Date.now();
}

// ?latest=1 w adresie: po wczytaniu od razu otwiera analizę ostatniej partii (karta w zakładce Analiza).
let wantLatest = false;
let skipLatest = false;
let nextSfDepth = null;
let nextSfPly = 0; // przykład przy wzorcu: otwórz analizę od razu na tym ruchu
let nextSfFull = false; // „od razu ostatni mecz”: po analizie otwórz też pełną analizę
let latestSession = null; // link ostatniej partii otwartej trybem „od razu ostatni mecz”
function openLatest() {
  if (!state.data?.games.length || state.view !== "my") return;
  latestSession = null;
  switchTab("ana");
  const btn = document.querySelector("#a-list .gc-sf");
  if (!btn) return;
  nextSfFull = true;
  nextSfDepth = 12; // płytki poziom („Szybka”) tylko dla tego otwarcia; zapisany w przeglądarce poziom się nie zmienia
  btn.click();
  latestSession = btn.dataset.link || "x";
}
// Zamknięcie ostatniej partii albo przejście do innej zakładki = następnym razem zwykły widok (zapamiętane w przeglądarce).
function endLatestSession() {
  if (!latestSession) return;
  latestSession = null;
  store.set("autoLatest", "0");
  const c = document.querySelector("#auto-latest");
  if (c) c.checked = false;
}

async function startAnalysis(e, auto = false) {
  e?.preventDefault();
  const btn = $("#start-btn");
  const n1 = $("#p1-nick").value.trim(), p1 = $("#p1-plat").value;
  const n2 = $("#p2-nick").value.trim(), p2 = $("#p2-plat").value;
  if (!n1 || (state.scope !== "single" && !n2)) return;
  // Domyślnie przy wejściu do aplikacji od razu otwieramy ostatnią partię; można to wyłączyć (pole na ekranie startowym albo ?latest=0).
  const latest = auto && (wantLatest || ($("#auto-latest").checked && !skipLatest)); // tylko przy wejściu do aplikacji, nie po ręcznym kliknięciu wantLatest = false; skipLatest = false;
  btn.disabled = true;
  showError($("#start-error"), null);
  ensurePlotly().catch(() => {}); // biblioteka wykresów ładuje się równolegle z partiami
  const srcs = state.scope === "single" ? [[n1, p1]] : [[n1, p1], [n2, p2]];
  try {
    // Gracz był już oglądany: od razu pokazujemy dane z pamięci, a nowe partie dociągamy w tle.
    const snaps = await Promise.all(srcs.map(([u, p]) => cachedPlayer(u, p)));
    if (snaps.every(Boolean)) {
      snaps.forEach((x) => x.games.forEach(addLocalTime));
      applyLoaded(snaps[0], snaps[1], [n1, p1], [n2, p2]);
      // Ostatnia partia otwiera się od razu z pamięci; gdy sieć dowiezie jeszcze nowszą, przeskakujemy na nią.
      if (latest) openLatest();
      const before = latestSession;
      await sync({ silent: true });
      if (latest && latestSession === before && state.data.games.at(-1)?.link !== before) openLatest();
      return;
    }
    const a = await load(n1, p1, $("#progress"));
    const b = state.scope === "single" ? null : await load(n2, p2, $("#progress"));
    applyLoaded(a, b, [n1, p1], [n2, p2]);
    if (latest) openLatest();
  } catch (err) {
    showError($("#start-error"), err);
  } finally {
    btn.disabled = false;
  }
}

// Pobiera nowe partie i odświeża widok. silent: w tle, bez paska postępu i bez komunikatu „brak nowych”.
let syncing = null; // { data, promise }: trwające pobieranie dla danego gracza
function sync({ silent = false } = {}) {
  if (!state.data) return null;
  if (syncing?.data === state.data) return syncing.promise;
  const btn = $("#refresh-btn");
  btn.disabled = true;
  if (!silent) showError($("#results-error"), null);
  const data = state.data, rival = state.rival;
  const before = data.games.length + (rival?.games.length || 0);
  const oldMax = dataRange()[1];
  const prog = silent ? null : $("#progress2");
  const promise = (async () => {
    try {
      const parts = [];
      for (const [u, p] of data.sources) parts.push(await load(u, p, prog));
      const r = rival ? (await load(rival.user, rival.plat, prog)).games : null;
      if (state.data !== data) return; // w międzyczasie wybrano innego gracza
      data.games = mergeGames(...parts.map((x) => x.games));
      if (r && state.rival === rival) rival.games = r;
      const added = data.games.length + (state.rival?.games.length || 0) - before;
      if (added > 0 || !silent) applyNewGames(added, oldMax);
      lastSync = Date.now();
    } catch (err) {
      if (state.data !== data) return;
      if (silent) toast("Brak połączenia: pokazuję zapisane partie");
      else showError($("#results-error"), err);
    } finally {
      if (syncing?.promise === promise) { syncing = null; btn.disabled = false; }
    }
  })();
  syncing = { data, promise };
  return promise;
}
let lastSync = 0;

// Po dociągnięciu partii: przesuwamy zakres dat (gdy wybrany jest gotowy okres) i rysujemy widok od nowa.
// Gdy ktoś właśnie ogląda partię na szachownicy albo listę partii, nie ruszamy zakładki (nowe dane pokażą się przy jej zmianie).
function applyNewGames(added, oldMax) {
  const preset = document.querySelector("#presets button.on");
  if (preset) setPreset(Number(preset.dataset.days));
  else if (oldMax && $("#f-to").value === oldMax) $("#f-to").value = dataRange()[1]; // własny zakres kończył się na ostatnim dniu: nowa partia ma się w nim zmieścić
  readFilters(false);
  const busy = $("#tab-content .sf-panel");
  if (busy) renderHeader();
  else renderResults();
  if (added > 0) toast(added === 1 ? "1 nowa partia" : `Nowe partie: ${added}`);
  else toast("Brak nowych partii");
}

async function loadRival(e) {
  e.preventDefault();
  const user = $("#rival-nick").value.trim(), plat = $("#rival-plat").value;
  if (!user) return;
  showError($("#results-error"), null);
  try {
    const r = await load(user, plat, $("#progress2"));
    state.rival = { name: r.profile.name, avatar: r.profile.avatar, user, plat, games: r.games };
    const url = new URL(location.href);
    url.searchParams.set("user2", user); url.searchParams.set("platform2", plat); url.searchParams.set("mode", "compare");
    history.replaceState(null, "", url);
    resetFilters();
    state.tab = "duel"; // nowy rywal: zaczynamy od pojedynku
    renderResults();
  } catch (err) {
    showError($("#results-error"), err);
  }
}

function changePlayer() {
  state.data = null; state.rival = null; state.tab = null;
  history.replaceState(null, "", location.pathname);
  $("#results").classList.add("hidden");
  $("#start").classList.remove("hidden");
  renderRecent();
}

// ---------------------------------------------------------------- filtry
function dataRange() {
  const all = [...state.data.games, ...(state.rival?.games || [])];
  let min = "", max = "";
  for (const g of all) { if (!min || g.day < min) min = g.day; if (!max || g.day > max) max = g.day; }
  return [min, max];
}

function setPreset(days) {
  const [min, max] = dataRange();
  let from = min;
  if (days > 0) {
    const d = new Date(`${max}T12:00:00`); d.setDate(d.getDate() - days + 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    from = k > min ? k : min;
  }
  $("#f-from").value = from; $("#f-to").value = max;
  document.querySelectorAll("#presets button").forEach((b) => b.classList.toggle("on", Number(b.dataset.days) === days));
}

function resetFilters() {
  setPreset(0);
  $("#f-mode").value = ""; $("#f-h1").value = 0; $("#f-h2").value = 23;
  $("#f-white").classList.add("on"); $("#f-black").classList.add("on");
  readFilters(false);
}

function readFilters(render = true) {
  const f = state.filters;
  f.from = $("#f-from").value; f.to = $("#f-to").value; f.mode = $("#f-mode").value;
  f.colors = [$("#f-white").classList.contains("on") && "w", $("#f-black").classList.contains("on") && "b"].filter(Boolean);
  const h1 = Number($("#f-h1").value), h2 = Number($("#f-h2").value);
  f.hourMin = Math.min(h1, h2); f.hourMax = Math.max(h1, h2);
  $("#f-hours-label").textContent = `${f.hourMin}:00 – ${f.hourMax}:59`;

  // Krótkie podsumowanie widoczne przy zwiniętym panelu.
  const [min, max] = dataRange();
  const parts = [];
  const preset = document.querySelector("#presets button.on");
  if (preset && preset.dataset.days !== "0") parts.push(preset.textContent);
  else if (f.from !== min || f.to !== max) parts.push(`${f.from} – ${f.to}`);
  if (f.mode) parts.push(f.mode);
  if (f.colors.length === 1) parts.push(f.colors[0] === "w" ? "tylko białe" : "tylko czarne");
  if (!f.colors.length) parts.push("brak koloru!");
  if (f.hourMin > 0 || f.hourMax < 23) parts.push(`${f.hourMin}:00–${f.hourMax}:59`);
  $("#filter-summary").textContent = parts.length ? `· ${parts.join(" · ")}` : "";
  if (render) renderTab();
}


// ---------------------------------------------------------------- widoki
function showResults() {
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
function renderHeader() {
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

function renderResults() {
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

function renderTab() {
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

function switchTab(tab) {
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
// Na wąskich ekranach zakładki są paskiem na dole (ten sam próg co w style.css).
const bottomNav = () => matchMedia("(max-width: 760px)").matches;

// Wykresy w siatce rysowane są zanim siatka ułoży kolumny, więc po renderze dopasowujemy szerokość.
function fitCharts() {
  enter($("#tab-content"));
  countUp($("#tab-content"));
  requestAnimationFrame(() => window.Plotly && document.querySelectorAll("#tab-content .js-plotly-plot").forEach((c) => c.offsetParent && window.Plotly.Plots.resize(c)));
}

// ----- Moja analiza
const MONTHS_FULL = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const monthName = (ym) => `${MONTHS_FULL[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const signed = (v) => (v > 0 ? `+${v}` : String(v));
const wdlBar = (r) => `<div class="wdl" title="W ${r.w} / R ${r.d} / P ${r.l}"><i style="width:${(r.w / r.n) * 100}%;background:var(--win)"></i><i style="width:${(r.d / r.n) * 100}%;background:var(--draw)"></i><i style="width:${(r.l / r.n) * 100}%;background:var(--loss)"></i></div>`;

// ----- Wnioski: trzy widoki zamiast jednej długiej strony. Skrót = co zrobić, Twoja gra = analiza Stockfisha, Wyniki = statystyka miesiąca.
const INS_SUBS = [["top", "Skrót"], ["game", "Twoja gra"], ["score", "Wyniki"]];
function tabInsights(el, allGames) {
  // Wnioski dotyczą jednego wybranego miesiąca; dane ogólne (all-time) są w zakładkach Statystyki i Czas.
  const months = [...new Set(allGames.map((g) => g.month))].sort();
  if (!months.includes(state.insMonth)) state.insMonth = months[months.length - 1];
  const idx = months.indexOf(state.insMonth);
  const bar = document.createElement("div");
  bar.className = "month-pick";
  bar.innerHTML = `<button data-d="-1" title="Poprzedni miesiąc" ${idx <= 0 ? "disabled" : ""}>‹</button>
    <select title="Miesiąc">${months.slice().reverse().map((m) => `<option value="${m}" ${m === state.insMonth ? "selected" : ""}>${monthName(m)}</option>`).join("")}</select>
    <button data-d="1" title="Następny miesiąc" ${idx >= months.length - 1 ? "disabled" : ""}>›</button>`;
  el.appendChild(bar);
  bar.querySelector("select").addEventListener("change", (e) => { state.insMonth = e.target.value; renderTab(); });
  bar.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { state.insMonth = months[idx + Number(b.dataset.d)]; renderTab(); }));

  const month = state.insMonth;
  const games = allGames.filter((g) => g.month === month);
  const analyzable = games.filter((g) => g.link);
  // Wszystkie widoki są w dokumencie naraz, więc przełączanie nie przerywa analizy ani nie zamyka otwartej partii.
  const sub = INS_SUBS.some(([k]) => k === store.get("insSub", "top")) ? store.get("insSub", "top") : "top";
  el.insertAdjacentHTML("beforeend", `<div class="seg small sub-seg">${INS_SUBS.map(([k, l]) => `<button type="button" data-ins="${k}">${l}</button>`).join("")}</div>
    <div class="ins-run hidden"><span></span><button type="button" class="primary"></button></div><div class="ins-prog"></div>
    ${INS_SUBS.map(([k]) => `<div data-pane="${k}"></div>`).join("")}`);
  const seg = el.querySelector(".sub-seg"), pane = (k) => el.querySelector(`[data-pane="${k}"]`);
  const showSub = (k) => {
    store.set("insSub", k);
    seg.querySelectorAll("button").forEach((b) => { const on = b.dataset.ins === k; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    INS_SUBS.forEach(([x]) => pane(x).classList.toggle("hidden", x !== k));
    if (window.Plotly) pane(k).querySelectorAll(".js-plotly-plot").forEach((c) => window.Plotly.Plots.resize(c));
  };
  seg.addEventListener("click", (e) => { const k = e.target.closest("[data-ins]")?.dataset.ins; if (k) showSub(k); });
  showSub(sub);

  // Miesiąc w liczbach, jeden zwarty pasek nad wnioskami.
  const cur = monthSummary(allGames, month), prev = monthSummary(allGames, prevMonth(month));
  const delta = (a, b, unit = "") => (prev.n ? `${signed(a - b)}${unit} vs ${monthName(prev.month).split(" ")[0]}` : "");
  const top = pane("top"), out = pane("game"), score = pane("score");
  top.insertAdjacentHTML("beforeend", `<div class="metrics strip">${metric("Partie", cur.n, delta(cur.n, prev.n))}${metric("Wygrane", `${cur.winPct}%`, delta(cur.winPct, prev.winPct, " pp"))}${
    Object.entries(cur.elo).map(([m, e]) => metric(m, signed(e.change), `ranking ${e.end}`)).join("")}</div>`);
  const [focusBox, trainBox, billBox, remind] = Array.from({ length: 4 }, () => top.appendChild(document.createElement("div")));
  // Debiuty, kolory i sesje oceniamy na 3 miesiącach (wybrany i dwa poprzednie), żeby nie brać przypadku za słabość.
  const since = prevMonth(prevMonth(month));
  const wide = allGames.filter((g) => g.month >= since && g.month <= month);
  const drawFocus = (pats) => {
    const items = focusItems(games, pats, wide);
    if (games.length < MIN_GAMES) { focusBox.innerHTML = `<div class="info">Wskazówki pokażę od ${MIN_GAMES} partii w miesiącu.</div>`; return; }
    focusBox.innerHTML = `<section class="card focus"><h3>Co teraz poprawić</h3>${items.length
      ? items.map((x, i) => `<${x.opening ? `button type="button" data-f="${i}"` : "div"} class="fc"><span class="ii">${insIcon(x.icon)}</span><span><b>${esc(x.title || `${tOpening(x.opening, state.opLang)} ${x.color === "w" ? "białymi" : "czarnymi"}`)}</b><small>${esc(x.text)}</small></span>${x.opening ? `<span class="chev" aria-hidden="true">›</span>` : ""}</${x.opening ? "button" : "div"}>`).join("")
      : `<div class="muted">W tym miesiącu nic wyraźnie nie odstaje.</div>`}</section>`;
    focusBox.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => {
      const x = items[Number(b.dataset.f)];
      state.anaPreset = { games: new Set(wide.filter((g) => g.group === x.opening && g.color === x.color)), label: `· ${tOpening(x.opening, state.opLang)} ${x.color === "w" ? "białymi" : "czarnymi"}, 3 miesiące do: ${monthName(month)}` };
      switchTab("ana");
    }));
  };
  // Wzorce tylko z partii już przeanalizowanych (zapis w przeglądarce).
  // Od razu po wejściu pokazujemy z nich wnioski; `fresh`: wyniki właśnie skończonej analizy (gdyby zapis się nie udał).
  let showTok = 0;
  const showSaved = async (fresh = []) => {
    const tok = ++showTok, by = new Map(fresh.map((x) => [x.game.link, x.res]));
    const rs = (await Promise.all(analyzable.map(async (game) => ({ game, res: by.get(game.link) || await savedAnalysis(game).catch(() => null) })))).filter((x) => x.res?.plies);
    if (tok !== showTok || !focusBox.isConnected) return;
    const full = rs.filter(enoughMoves), missing = analyzable.length - rs.length;
    if (full.length >= 5) drawFocus(patterns(full));
    drawBill(new Map(rs.map((x) => [x.game.link, x.res])));
    // Pasek analizy widać tylko wtedy, gdy jest co analizować.
    runBox.classList.toggle("hidden", !missing && !goBtn.dataset.running);
    runBox.firstElementChild.textContent = rs.length ? `Przeanalizowane: ${rs.length} z ${plGames(analyzable.length).replace("partie", "partii")}` : "Po analizie Stockfishem zobaczysz też swoje błędy, wzorce i ćwiczenia.";
    goLabel = `Przeanalizuj ${plGames(missing).replace("partia", "partię")}`;
    if (!goBtn.dataset.running) goBtn.textContent = goLabel;
    if (!rs.length) { out.innerHTML = `<div class="info">Ten widok wypełni się po analizie partii. Uruchomisz ją przyciskiem powyżej.</div>`; return; }
    const [eng, prev, older] = await Promise.all([engine().catch(() => null), getPrev().catch(() => []), getOlder().catch(() => [])]);
    if (!eng || tok !== showTok || !out.isConnected) return;
    const paint = () => {
      renderBatch(out, rs, eng, prev, [...older, ...rs], true);
      trainBox.innerHTML = "";
      trainAllBox(trainBox, full, "Ćwicz swoje błędy");
    };
    // Otwarta partia albo ćwiczenia: nie podmieniamy ich pod ręką.
    if (!el.querySelector(".sf-panel")) return paint();
    prog.innerHTML = `<button type="button" class="link-btn">Pokaż nowe wnioski (${rs.length} partii)</button>`;
    prog.firstElementChild.addEventListener("click", () => { prog.innerHTML = ""; paint(); });
  };
  drawFocus([]);
  const drawBill = (by) => {
    const b = ratingBill(games, (g) => by.get(g.link));
    if (games.length < MIN_GAMES || !b.rows.length) { billBox.innerHTML = ""; return; }
    billBox.innerHTML = `<details class="card focus bill"><summary><span><b>Rachunek za ranking</b><small>Ile punktów kosztowały powtarzające się powody</small></span><span class="bill-sum">ok. −${b.total} pkt</span></summary>${b.rows.map((r, i) =>
      `<button type="button" data-b="${i}" class="fc"><span class="ii">${insIcon(r.icon)}</span><span><b>${esc(r.title)}</b><small>${plGames(r.n)}, ok. −${r.cost} pkt</small></span><span class="chev" aria-hidden="true">›</span></button>`).join("")}
      <div class="muted fc-hint">Szacunek, nie dokładny wynik: wygrana daje Ci zwykle ${b.win} pkt, porażka zabiera ${b.loss}, a każda partia liczy się z szansą, jaką w niej miałeś.${b.analyzed < b.n ? ` Wypuszczone wygrane i poddania widać tylko w przeanalizowanych partiach (${b.analyzed} z ${b.n}).` : ""}</div></details>`;
    billBox.querySelectorAll("[data-b]").forEach((x) => x.addEventListener("click", () => {
      const r = b.rows[Number(x.dataset.b)];
      state.anaPreset = { games: new Set(r.games), label: `· ${r.title.toLowerCase()}, ${monthName(month)}` };
      switchTab("ana");
    }));
  };
  drawBill(new Map());
  backupReminder(remind);
  // Poprzedni miesiąc: tylko partie już przeanalizowane (z zapisu w przeglądarce), do porównania trendu.
  const getPrev = async () => {
    const pm = prevMonth(month), out = [];
    for (const g of allGames) if (g.month === pm && g.link) { const res = await savedAnalysis(g); if (res?.plies) out.push({ game: g, res }); }
    return out;
  };
  // Ślepe plamy: do tego także zapisane analizy z 5 wcześniejszych miesięcy.
  const getOlder = async () => {
    let from = month;
    for (let i = 0; i < 5; i++) from = prevMonth(from);
    const list = allGames.filter((g) => g.month >= from && g.month < month && g.link);
    return (await Promise.all(list.map(async (game) => ({ game, res: await savedAnalysis(game).catch(() => null) })))).filter((x) => x.res?.plies);
  };
  const runBox = el.querySelector(".ins-run"), goBtn = runBox.querySelector("button"), prog = el.querySelector(".ins-prog");
  let goLabel = "";
  const runMonth = batchRunner(goBtn, prog, out, () => goLabel, showSaved);
  goBtn.addEventListener("click", () => runMonth(() => analyzable.slice().sort((a, b) => b.endTs - a.endTs)));
  showSaved();

  // Wyniki: przy każdej części najpierw wniosek, pod nim paski.
  const part = (title, text) => score.insertAdjacentHTML("beforeend", `<h3>${esc(title)}</h3>${text ? `<p class="lead">${text}</p>` : ""}`);
  const op = (o) => `<b>${esc(tOpening(o.name, state.opLang))}</b> (${o.winPct}% z ${o.n})`;
  if (cur.best) part("Debiuty", `Najlepszy: ${op(cur.best)}${cur.worst ? `<br>Najsłabszy: ${op(cur.worst)}` : ""}`);

  const drop = sessionDrop(wide, SESSION_GAP);
  part("Kolejne partie w sesji", drop
    ? `Od ${drop.k}. partii wygrywasz wyraźnie rzadziej: ${drop.winPct}%, wcześniej ${drop.beforePct}% (ostatnie 3 miesiące). Dobry moment na przerwę.`
    : "Nie widać, żeby kolejne partie szły Ci gorzej.");
  hbars(score, "", winRows(sessionIndexWin(games), SESSION_ORDER).map((x) => ({ ...x, label: `${x.label}. partia`.replace("+.", "+") })), { mid: true });

  const diff = ratingDiffWin(games);
  const weak = [DIFF_ORDER[0], DIFF_ORDER[1]].map((k) => diff.get(k)).filter(Boolean);
  const wn = weak.reduce((s, e) => s + e.n, 0), ww = weak.reduce((s, e) => s + e.w, 0);
  part("Siła rywala", `${wn >= SMALL_SAMPLE ? `Z rywalami słabszymi o ponad 100 pkt wygrywasz ${pct(ww, wn)}% (${plGames(wn)}).` : "Ranking rywala minus Twój."}`);
  hbars(score, "", winRows(diff, DIFF_ORDER), { mid: true });

  const qr = quickResigns(games);
  part("Szybkie poddania", qr.n
    ? `Przed 20. ruchem: ${qr.n}, czyli ${qr.pct}% porażek. Najczęściej: ${qr.byGroup.map((o) => `<b>${esc(tOpening(o.name, state.opLang))}</b> (${o.n})`).join(", ")}.`
    : "Brak w tym miesiącu. Walczysz do końca 💪");
  score.insertAdjacentHTML("beforeend", how(`Paski pokazują procent wygranych, a kreska w środku to 50%. Przygaszone paski to mniej niż ${SMALL_SAMPLE} partii, więc mogą być przypadkowe. Nowa sesja zaczyna się po przerwie dłuższej niż 2 godziny. Szybkie poddanie to także porzucona partia.`));
}

// Partie rozstrzygnięte na czas i najczęstsi rywale (all-time): dane ogólne, nie wnioski miesięczne.
function timeResultsBox(el, games) {
  el.insertAdjacentHTML("beforeend", "<h3>Partie rozstrzygnięte na czas</h3>");
  table(el, [
    { key: "mode", label: "Tryb" },
    { key: "lossPct", label: "Porażki na czas", num: true, nowrap: true, html: (r) => `${r.lossPct}% <span class="muted">(${r.lostOnTime}/${r.losses})</span>` },
    { key: "winPct", label: "Wygrane na czas", num: true, nowrap: true, html: (r) => `${r.winPct}% <span class="muted">(${r.wonOnTime}/${r.wins})</span>` },
  ], timeResults(games));
}

function opponentsBox(el, games) {
  const opps = opponents(games);
  el.insertAdjacentHTML("beforeend", "<h3>Najczęstsi rywale</h3>");
  if (!opps.length) return info(el, "Brak rywali z co najmniej 3 partiami.");
  const nem = opps.filter((o) => o.n >= 5).sort((a, b) => a.score - b.score || b.n - a.n)[0];
  if (nem && nem.score < 0) el.insertAdjacentHTML("beforeend", `<div class="callout">Nemezis: <b>${esc(nem.opp)}</b> · ${nem.n} partii · W ${nem.w} / R ${nem.d} / P ${nem.l} · ${nem.winPct}% wygranych</div>`);
  table(el, [
    { key: "opp", label: "Rywal" }, { key: "n", label: "Gry", num: true }, { key: "winPct", label: "Win%", num: true, fmt: (v) => `${v}%` },
    { key: "bar", label: "W / R / P", html: wdlBar }, { key: "last", label: "Ostatnio", nowrap: true, fmt: (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}` },
  ], opps.slice(0, 20), { onRow: (r) => { state.anaPreset = { opp: r.opp }; switchTab("ana"); } });
  el.insertAdjacentHTML("beforeend", `<div class="info small">Kliknij rywala, żeby zobaczyć wasze partie.</div>`);
}

// Drzewko debiutów: szachownica i kolejne ruchy z Win%. Klik w ruch (albo ruch na planszy) schodzi głębiej.
const TREE_PLIES = 24;
const movesCache = new WeakMap();
const movesOf = (g) => {
  let m = movesCache.get(g);
  if (!m) { m = sanMoves(g.pgn, TREE_PLIES); movesCache.set(g, m); }
  return m;
};
const fmtPath = (p) => p.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(" ");
// Ocena pozycji w drzewku (białe na plusie), płytka i zapamiętana: ta sama pozycja nie liczy się drugi raz.
const TREE_DEPTH = 14;
async function treeEval(eng, fen) {
  const key = `tree|${fen.split(" ").slice(0, 4).join(" ")}`;
  const hit = await cacheGet(key).catch(() => null);
  if (hit?.depth >= TREE_DEPTH) return hit;
  const e = await eng.evalFen(fen, TREE_DEPTH), r = { white: e.white, san: e.pv?.[0] || null, depth: TREE_DEPTH };
  cacheSet(key, r);
  return r;
}
function openingTreeBox(el, games) {
  el.insertAdjacentHTML("beforeend", `
    <div class="tree">
      <div class="seg small tree-color"><button data-c="w">⚪ Białe</button><button data-c="b">⚫ Czarne</button></div>
      <div class="tree-side"><div class="board"></div>
        <div class="tree-nav"><button data-nav="start" aria-label="Pozycja początkowa">Od początku</button><button data-nav="back">Cofnij ruch</button></div></div>
      <div class="tree-main"></div>
    </div>`);
  const box = el.lastElementChild, main = box.querySelector(".tree-main"), board = box.querySelector(".board");
  const t = (state.tree ||= { color: "w", path: [] }); // pozycja zostaje po przejściu do innej zakładki
  let evTok = 0; // zmiana pozycji unieważnia liczone właśnie oceny
  let sel = null, eng = null, chess = new Chess(), moves = [], last = null;

  const go = (path) => { t.path = path; sel = null; draw(); };
  const step = (san) => { if (t.path.length < TREE_PLIES - 1) go([...t.path, san]); };

  const drawBoard = (rows, still = false) => {
    // Strzałki: najczęściej grane ruchy, im częstszy, tym mocniejsza.
    const top = rows.slice(0, 4).map((r) => ({ r, m: moves.find((m) => m.san === r.move) })).filter((x) => x.m);
    renderBoard(board, {
      fen: chess.fen(), flip: t.color === "b", last: last ? [last.from, last.to] : null, anim: sel === null && !still ? last : null,
      arrows: sel ? [] : top.map(({ r, m }) => ({ from: m.from, to: m.to, color: "#4a90d9", opacity: 0.25 + 0.6 * (r.n / rows[0].n) })).reverse(),
    });
    if (!sel) return;
    board.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
    rows.forEach((r) => { const m = moves.find((x) => x.san === r.move && x.from === sel); if (m) board.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt"); });
  };

  // Oceny silnika z Twojej perspektywy: bieżąca pozycja, moment wyjścia z teorii i ruchy z tabeli. Zapamiętane w przeglądarce.
  const evalText = (v) => `<b class="tev ${v >= 50 ? "good" : v <= -50 ? "bad" : ""}">${esc(fmtEval(v))}</b>`;
  const rate = async (path, theory, list) => {
    const tok = ++evTok, sg = t.color === "w" ? 1 : -1;
    const live = () => tok === evTok && box.isConnected;
    const head = main.querySelector(".tree-eval");
    if (!eng || !path.length || !head) return;
    const at = (p) => { const c = new Chess(); for (const m of p) c.move(m); return treeEval(eng, c.fen()); };
    try {
      head.innerHTML = `<span class="muted">Oceniam pozycję…</span>`;
      const now = await at(path);
      if (!live()) return;
      const whiteTurn = path.length % 2 === 0, myTurn = whiteTurn === (t.color === "w");
      head.innerHTML = `Ocena dla Ciebie: ${evalText(sg * now.white)}${now.san ? ` · najlepszy ruch${myTurn ? "" : " rywala"}: <b>${esc(now.san)}</b>` : ""}`;
      if (theory !== -1 && theory + 1 < path.length) {
        const then = await at(path.slice(0, theory + 1));
        if (!live()) return;
        head.insertAdjacentHTML("beforeend", `<div class="muted">Zaraz po wyjściu z teorii: ${evalText(sg * then.white)}</div>`);
      }
      for (const r of list) {
        const e = await at([...path, r.move]);
        if (!live()) return;
        const cell = [...main.querySelectorAll("[data-ev]")].find((x) => x.dataset.ev === r.move);
        // Strata względem najlepszego ruchu liczona w szansie wygranej tego, kto się rusza.
        const mover = whiteTurn ? 1 : -1, lossPts = r.move === now.san ? 0 : eng.winChance(mover * now.white) - eng.winChance(mover * e.white);
        const mark = lossPts >= 20 ? "??" : lossPts >= 10 ? "?" : lossPts >= 5 ? "?!" : "";
        if (cell) cell.innerHTML = `${evalText(sg * e.white)}${mark ? ` <span class="${myTurn ? "bad" : "good"}">${mark}</span>` : ""}`;
      }
    } catch { if (live()) head.innerHTML = ""; }
  };

  let rows = [];
  const draw = (still = false) => {
    evTok++;
    const { color, path } = t;
    const sub = games.filter((g) => g.color === color);
    // Przy zmianie filtrów ścieżka może nie mieć już partii: wracamy do ostatniej pozycji, która je ma.
    const here = sub.filter((g) => { const m = movesOf(g); return path.every((x, i) => m[i] === x); });
    if (!here.length && path.length) return go(path.slice(0, -1));
    rows = openingTree(sub, path, movesOf);

    chess = new Chess(); last = null;
    const fens = [chess.fen()];
    // Partia od nietypowej pozycji startowej może mieć ruch, którego tu nie da się wykonać.
    try { for (const san of path) { last = chess.move(san); fens.push(chess.fen()); } } catch { return go(path.slice(0, fens.length - 1)); }
    moves = chess.moves({ verbose: true });
    const theory = !eng ? 0 : fens.slice(1).findIndex((f) => !eng.inBook(f)); // -1: cała ścieżka w teorii
    const leaves = (san) => { if (!eng || (path.length && theory !== -1) || !moves.some((m) => m.san === san)) return false; const c = new Chess(chess.fen()); c.move(san); return !eng.inBook(c.fen()); };
    const name = eng && path.length ? eng.openingName(fens) : null;
    const c = counts(here), mine = (path.length % 2 === 0) === (color === "w");

    box.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c === color));
    main.innerHTML = `<div class="tree-pos"><b>${path.length ? esc(name || fmtPath(path)) : "Pozycja początkowa"}</b>
        ${path.length ? `<div class="crumbs">${path.map((m, i) => `<button data-d="${i + 1}">${esc(i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)}</button>`).join("")}</div>` : ""}
        <div class="tree-sum">${wdlBar({ w: c.W, d: c.D, l: c.L, n: c.n })}<span>${pct(c.W, c.n)}% wygranych</span></div>
        ${eng && path.length && theory !== -1 ? `<div class="muted">Poza teorią od ruchu ${esc(`${Math.floor(theory / 2) + 1}.${theory % 2 ? ".." : ""} ${path[theory]}`)}</div>` : ""}
        <div class="tree-eval"></div>
      </div>`;
    const gamesBtn = `<button type="button" class="tree-games">Pokaż ${c.n === 1 ? "tę partię" : `partie z tej pozycji (${c.n})`}</button>`;
    board.closest(".tree-side").querySelectorAll("button").forEach((b) => (b.disabled = !path.length));
    drawBoard(rows, still);
    if (!rows.length) { info(main, "W Twoich partiach nie ma tu dalszych ruchów."); main.insertAdjacentHTML("beforeend", gamesBtn); rate(path, theory, []); return; }
    main.insertAdjacentHTML("beforeend", `<div class="tree-turn muted">${mine ? "Twój ruch" : "Ruch rywala"}</div>`);
    table(main, [
      { key: "move", label: "Ruch", nowrap: true, html: (r) => `<b>${esc(r.move)}</b>${leaves(r.move) ? ` <span class="off-book" title="Tego ruchu nie ma w bazie debiutów">poza teorią</span>` : ""}` },
      { key: "n", label: "Gry", num: true }, { key: "winPct", label: "Win%", num: true, fmt: (v) => `${v}%` }, { key: "bar", label: "W / R / P", html: wdlBar },
      ...(path.length ? [{ key: "ev", label: "Ocena", num: true, nowrap: true, html: (r) => `<span data-ev="${esc(r.move)}">·</span>` }] : []),
    ], rows.slice(0, 12), { onRow: (r) => step(r.move) });
    main.insertAdjacentHTML("beforeend", gamesBtn);
    rate(path, theory, rows.slice(0, 5));
  };

  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.c) { t.color = b.dataset.c; return go([]); }
    if (b?.dataset.d) return go(t.path.slice(0, Number(b.dataset.d)));
    if (b?.dataset.nav) return go(b.dataset.nav === "back" ? t.path.slice(0, -1) : []);
    if (b?.classList.contains("tree-games")) {
      const links = new Set(games.filter((g) => g.color === t.color && t.path.every((x, i) => movesOf(g)[i] === x)));
      state.anaPreset = { games: links, label: t.path.length ? `po ${fmtPath(t.path)}` : t.color === "w" ? "białymi" : "czarnymi" };
      return switchTab("ana");
    }
    const sq = e.target.closest(".sq")?.dataset.sq;
    if (!sq) return;
    const hit = rows.find((r) => moves.some((m) => m.san === r.move && m.from === sel && m.to === sq));
    if (sel && hit) return step(hit.move);
    sel = sel !== sq && rows.some((r) => moves.some((m) => m.san === r.move && m.from === sq)) ? sq : null;
    drawBoard(rows, true);
  });
  draw();
  // Nazwy debiutów i granica teorii są w bazie, którą doczytujemy osobno (duży plik).
  engine().then((m) => { eng = m; if (box.isConnected) draw(true); }).catch(() => { /* bez nazw też działa */ });
}

// Nauka debiutu: wybierasz debiut i idziesz po kolei. Przy Twoim ruchu widać możliwości i warianty, przy ruchu rywala
// to, co gra najczęściej. Popularność ruchów jest z bazy partii (lines.js), oceny liczy Stockfish w przeglądarce.
const LEARN_PLIES = 40;
function learnBox(el, games) {
  el.insertAdjacentHTML("beforeend", `
    <div class="tree learn">
      <div class="learn-head"></div>
      <div class="tree-side"><div class="board"></div>
        <div class="learn-nav"></div>
      </div>
      <div class="tree-main"></div>
    </div>`);
  const box = el.lastElementChild, head = box.querySelector(".learn-head"), main = box.querySelector(".tree-main"), board = box.querySelector(".board");
  let t = state.learn; // { name, color, path }
  if (!t) try { t = JSON.parse(store.get("learn", "null")); } catch { /* zepsuty zapis: zaczynamy od wyboru */ }
  let L = null, eng = null, chess = new Chess(), legal = [], last = null, rows = [], pick = null, sel = null, tok = 0;
  let out = null; // wyjście z debiutu: { at: numer ruchu na ścieżce, end: teoria i tak się tu kończyła, prev: pozycja przed wyjściem }
  const live = (k) => k === tok && box.isConnected;
  const trName = (n) => { const a = tOpening(n, state.opLang); return a !== n ? a : tOpening(n.replace(/^(\S+) /, "$1's "), state.opLang).replace(/^(\S+)'s /, "$1 "); };
  const save = () => { state.learn = t; store.set("learn", JSON.stringify(t)); };
  let tr = null; // trening: { path, errs, moves, wrong, msg, hint, done }; null: przeglądanie
  const nav = box.querySelector(".learn-nav");
  const go = (path) => { tr = null; t.path = path; sel = null; save(); draw(); };
  const step = (san) => { if (tr) return play(san); if (t.path.length < LEARN_PLIES) go([...t.path, san]); };
  const follow = (path) => L.follow({ opening: L.get(t.name), variant: t.variant || null, path, namedAt: eng.namedAt });

  const phone = () => matchMedia("(max-width: 760px)").matches;
  const toTop = () => { if (phone()) box.scrollIntoView({ block: "start" }); }; // cała nauka mieści się wtedy na ekranie

  // ----- wybór debiutu: kafelki z pozycją, od najczęściej granych
  const fens = new Map(); // „e4 e5 Nf3” -> FEN do miniatury
  const fenOf = (path) => {
    const key = path.join(" ");
    if (!fens.has(key)) { const c = new Chess(); for (const m of path) c.move(m); fens.set(key, c.fen()); }
    return fens.get(key);
  };
  // n: ile razy grasz ten debiut, top: najczęstszy, resume: powrót do przerwanej nauki
  const tile = (o, { v = null, color = o.side, n = 0, top = false, resume = false } = {}) => {
    const path = resume ? t.path : v ? v.path : o.path;
    return `<button type="button" class="ot${top ? " top" : ""}" ${resume ? "data-resume" : `data-o="${esc(o.name)}"`} data-side="${color}"${v ? ` data-v="${esc(v.path.join(" "))}"` : ""} title="${esc(fmtPath(path))}">
      <span class="ot-bd" data-fen="${esc(fenOf(path))}" data-flip="${color}">${n ? `<em>${top ? "★ " : ""}${n}×</em>` : ""}</span>
      <b>${esc(v ? v.name : trName(o.name))}</b></button>`;
  };
  const minis = (el) => el.querySelectorAll(".ot-bd").forEach((x) => {
    const d = document.createElement("span");
    renderBoard(d, { fen: x.dataset.fen, flip: x.dataset.flip === "b" });
    x.prepend(d.firstElementChild);
  });
  const picker = () => {
    tok++; tr = null;
    box.classList.remove("off", "training");
    box.classList.add("picking");
    // Debiut może być Twój albo rywala: kolor bierzemy ten, którym częściej go grasz.
    const counted = new Map();
    for (const g of games) { const o = L.byGroup(g.group); if (!o) continue; const c = counted.get(o) || { w: 0, b: 0 }; c[g.color]++; counted.set(o, c); }
    const own = [...counted].map(([o, c]) => ({ o, n: c.w + c.b, color: c.w === c.b ? o.side : c.w > c.b ? "w" : "b" })).sort((a, b) => b.n - a.n).slice(0, 6);
    const saved = t && L.get(t.name) && Array.isArray(t.path) ? L.get(t.name) : null;
    let more = false;
    head.innerHTML = `<input type="search" class="learn-q" placeholder="Szukaj, np. Caro-Kann albo London" aria-label="Szukaj debiutu" autocomplete="off"><div class="learn-list"></div>`;
    const list = head.querySelector(".learn-list"), q = head.querySelector("input");
    const fill = () => {
      const text = q.value.trim();
      if (text) {
        const r = L.search(text, trName);
        list.innerHTML = r.length ? `<div class="ot-grid">${r.map((x) => tile(x.opening, { v: x.variant })).join("")}</div>` : `<div class="info">Nie znam takiego debiutu. Spróbuj angielskiej nazwy.</div>`;
      } else {
        const pop = L.popular(more ? 24 : 6, own.map((x) => x.o));
        list.innerHTML = `${saved ? `<button type="button" class="learn-resume" data-resume>Wróć do: <b>${esc(trName(saved.name))}</b> <span aria-hidden="true">›</span></button>` : ""}
          ${own.length ? `<h4>Grasz najczęściej</h4><div class="ot-grid">${own.map((x, i) => tile(x.o, { n: x.n, top: !i, color: x.color })).join("")}</div>` : ""}
          <h4>Popularne</h4><div class="ot-grid">${pop.map((o) => tile(o)).join("")}</div>
          ${more ? "" : `<button type="button" class="learn-more" data-act="more">Pokaż więcej debiutów</button>`}`;
      }
      minis(list);
    };
    q.addEventListener("input", fill);
    list.addEventListener("click", (e) => { if (e.target.closest('[data-act="more"]')) { more = true; fill(); } });
    fill();
  };

  // ----- pozycja
  const evalText = (v) => `<b class="tev ${v >= 50 ? "good" : v <= -50 ? "bad" : ""}">${esc(fmtEval(v))}</b>`;
  const mine = () => (t.path.length % 2 === 0) === (t.color === "w");
  const drawBoard = (still = false) => {
    const max = Math.max(1, ...rows.map((r) => r.n));
    const arrows = rows.slice(0, 4).map((r) => ({ r, m: legal.find((m) => m.san === r.move) })).filter((x) => x.m)
      .map(({ r, m }) => ({ from: m.from, to: m.to, color: out ? ALT_ARROW : r.move === pick ? "#81b64c" : "#4a90d9", opacity: r.move === pick ? 0.9 : 0.25 + 0.4 * (r.n / max) })).reverse();
    renderBoard(board, { fen: chess.fen(), flip: t.color === "b", last: last ? [last.from, last.to] : null, lastColor: tr?.wrong ? "#e0483d" : out ? ALT_ARROW : "", anim: sel || still ? null : last, arrows: sel ? [] : arrows });
    board.firstElementChild.classList.toggle("hypo", !!out); // fioletowa plansza jak w „Zagraj inaczej”
    if (!sel) return;
    board.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
    legal.filter((m) => m.from === sel).forEach((m) => board.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt"));
  };
  const setPick = (san) => {
    pick = san;
    main.querySelectorAll("[data-mv]").forEach((x) => x.classList.toggle("pick", x.dataset.mv === san));
  };
  const drawRows = () => {
    const my = mine();
    const most = rows.reduce((a, r) => (r.n > (a?.n || 0) ? r : a), null)?.move;
    main.querySelector(".learn-moves").innerHTML = rows.map((r) => `<button type="button" class="lm${r.move === most ? " most" : ""}" data-mv="${esc(r.move)}"${r.own ? ` title="Twoje partie: ${r.own.n}, wygrane ${r.own.winPct}%"` : ""}>
        <i class="lm-tag">${r.move === most ? "najczęstszy" : r.engine ? "najlepszy" : my ? "polecany" : ""}</i>
        <b>${esc(r.move)}</b>
        <span class="lm-p">${r.share == null ? "" : `${r.share < 1 ? "&lt;1" : r.share}% gra`}</span>
        <span class="lm-e" data-ev="${esc(r.move)}">${r.white == null ? "" : evalText((t.color === "w" ? 1 : -1) * r.white)}</span>
        <small>${r.name ? esc(r.name) : r.theory || r.engine ? "" : "poza teorią"}</small>
      </button>`).join("");
    setPick(pick);
  };

  // Oceny: ruchy z listy po kolei. Gdy polecany ruch wyraźnie traci, polecamy najlepszy z ocenionych.
  const rate = async () => {
    const k = tok, path = t.path, my = mine(), mover = path.length % 2 === 0 ? 1 : -1, sg = t.color === "w" ? 1 : -1, fen = chess.fen();
    const evalEl = main.querySelector(".tree-eval"), note = main.querySelector(".learn-moves");
    try {
      // Ile kosztowało samo wyjście z debiutu (oceniamy tylko ruch, który z niego wyprowadził).
      const cost = main.querySelector(".out-cost");
      if (cost) {
        const white = out.at % 2 === 0, was = await treeEval(eng, out.prev), is = await treeEval(eng, out.next);
        if (!live(k)) return;
        const loss = eng.winChance((white ? 1 : -1) * was.white) - eng.winChance((white ? 1 : -1) * is.white);
        cost.textContent = loss >= 5 ? ` · ${loss >= 20 ? "poważny błąd" : loss >= 10 ? "błąd" : "niedokładność"} (−${Math.round(loss)}%)` : " · ruch grywalny";
      }
      if (!rows.length) {
        if (chess.isGameOver()) return;
        note.innerHTML = `<span class="muted">Szukam ruchów silnikiem…</span>`;
        const top = await eng.evalTop(fen, TREE_DEPTH, 3);
        if (!live(k)) return;
        rows = top.map((x) => ({ move: x.san, n: 0, share: null, engine: true, white: x.white }));
        if (rows[0]) evalEl.innerHTML = evalText(sg * rows[0].white);
        pick = rows[0]?.move || null;
        drawRows(); drawBoard(true);
        return;
      }
      const now = await treeEval(eng, fen);
      if (!live(k)) return;
      evalEl.innerHTML = evalText(sg * now.white);
      for (const r of rows.slice(0, 6)) {
        const c = new Chess(fen); c.move(r.move);
        const e = await treeEval(eng, c.fen());
        if (!live(k)) return;
        r.white = e.white;
        r.loss = r.move === now.san ? 0 : eng.winChance(mover * now.white) - eng.winChance(mover * e.white);
        const mark = r.loss >= 20 ? "??" : r.loss >= 10 ? "?" : r.loss >= 5 ? "?!" : "";
        const cell = [...main.querySelectorAll("[data-ev]")].find((x) => x.dataset.ev === r.move);
        if (cell) cell.innerHTML = `${evalText(sg * e.white)}${mark ? ` <span class="${my ? "bad" : "good"}">${mark}</span>` : ""}`;
      }
      const cur = rows.find((r) => r.move === pick);
      if (my && cur?.loss >= 5) {
        const best = rows.filter((r) => r.loss != null).sort((a, b) => a.loss - b.loss)[0];
        if (best.move !== pick && best.loss < 5) { setPick(best.move); if (!sel) drawBoard(true); }
      }
    } catch { if (live(k)) { evalEl.innerHTML = ""; if (!rows.length) note.innerHTML = ""; } }
  };

  const draw = () => {
    tok++;
    const o = L.get(t.name), my = mine();
    box.classList.remove("picking");
    chess = new Chess(); last = null;
    const fens = [chess.fen()];
    try { for (const san of t.path) { last = chess.move(san); fens.push(chess.fen()); } } catch { t.path = o.path; return draw(); }
    legal = chess.moves({ verbose: true });
    const own = new Map(openingTree(games.filter((g) => g.color === t.color), t.path, movesOf).map((r) => [r.move, r]));
    const here = eng.openingName(fens)?.replace(/^[A-E]\d\d /, "") || "";
    rows = L.options({ fen: chess.fen(), legal: legal.map((m) => m.san), after: (san) => { const c = new Chess(chess.fen()); c.move(san); return c.fen(); }, inBook: eng.inBook, namedAt: eng.namedAt, here, mine: my })
      .map((r) => ({ ...r, own: own.get(r.move) }));
    pick = L.recommend(rows, my);
    // Z debiutu wychodzi pierwszy ruch, po którym pozycji nie ma już w teorii (powrót do teorii inną kolejnością to nie wyjście).
    out = null;
    const at = fens.findLastIndex((f, i) => !i || eng.inBook(f));
    if (at < t.path.length) {
      const c = new Chess(fens[at]);
      const end = !c.moves().some((san) => { const x = new Chess(fens[at]); x.move(san); return eng.inBook(x.fen()); });
      out = { at, end, prev: fens[at], next: fens[at + 1] };
    }
    box.classList.toggle("off", !!out);
    box.classList.remove("training");
    // Ruch książkowy, ale z innego debiutu: też mówimy o tym wprost. okAt: ile pierwszych ruchów należy jeszcze do wybranego.
    let okAt = t.path.length;
    if (!out) while (okAt && !L.follow({ opening: o, path: t.path.slice(0, okAt), namedAt: eng.namedAt }).ok) okAt--;

    const num = (i) => `${Math.floor(i / 2) + 1}${i % 2 ? "…" : "."} ${t.path[i]}`;
    const side = t.color === "w" ? "białymi" : "czarnymi";
    head.innerHTML = `<div class="learn-top"><b>${esc(trName(o.name))}</b><button type="button" data-c="${t.color === "w" ? "b" : "w"}" title="Zmień kolor">${t.color === "w" ? "⚪" : "⚫"} Grasz ${side}</button></div>`;
    main.innerHTML = `<div class="tree-pos">
        <div class="learn-here"><b>${esc(here.startsWith(`${o.name}: `) ? here.slice(o.name.length + 2) : here || trName(o.name))}</b><span class="tree-eval" title="Ocena pozycji z Twojej strony"></span></div>
        ${out ? `<div class="learn-out"><span><b>${out.end ? "Koniec teorii" : "Wyjście z debiutu"}</b>: ${esc(num(out.at))}${out.end ? "" : `<span class="out-cost"></span>`}</span><button type="button" data-d="${out.at}">Wróć</button></div>` : ""}
        ${okAt < t.path.length ? `<div class="learn-out other"><span><b>To nie ${esc(trName(o.name))}</b>: ${esc(num(okAt))}${here ? ` to ${esc(trName(here.split(":")[0]))}` : ""}</span><button type="button" data-d="${okAt}">Wróć</button></div>` : ""}
        <div class="crumbs"><button data-d="0">Start</button>${t.path.map((m, i) => `<button data-d="${i + 1}"${out && i >= out.at ? ` class="off"` : ""}>${esc(i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)}</button>`).join("")}</div></div>
      <div class="tree-turn"><b>${chess.isGameOver() ? "Koniec partii" : my ? "Twój ruch" : "Ruch rywala"}</b>${chess.isGameOver() ? "" : ` <span class="muted">wybierz kafelek albo zagraj na planszy</span>`}</div>
      <div class="learn-moves"></div>
      ${o.variants.length ? `<details class="learn-vars"><summary>Warianty tego debiutu (${o.variants.length})</summary></details>` : ""}
      <details class="learn-how"><summary>Skąd te liczby?</summary>Procent mówi, jak często gra się ten ruch (${Math.round(L.games / 1000)} tys. partii graczy z Lichess, styczeń 2013). Ocena jest z Twojej strony.</details>`;
    const crumbs = main.querySelector(".crumbs");
    nav.innerHTML = `<button type="button" data-nav="back"${t.path.length ? "" : " disabled"}><span aria-hidden="true">◀</span> Cofnij</button><button type="button" class="primary" data-act="train">Trenuj</button><button type="button" data-act="list">Inny debiut</button>`;
    main.querySelector(".learn-vars")?.addEventListener("toggle", (e) => {
      if (e.target.querySelector(".ot-grid")) return;
      e.target.insertAdjacentHTML("beforeend", `<div class="ot-grid">${o.variants.map((v) => tile(o, { v, color: t.color })).join("")}</div>`);
      minis(e.target);
    });
    crumbs.scrollLeft = crumbs.scrollWidth; // na telefonie ruchy są w jednym wierszu: widać ostatni
    drawRows(); drawBoard(); rate();
  };

  // ----- trening: grasz swoje ruchy z pamięci, rywal odpowiada sam. Ruch spoza debiutu cofamy i mówimy dlaczego.
  const fenAt = (path) => { const c = new Chess(); let m = null; for (const san of path) m = c.move(san); return { c, m, fen: c.fen() }; };
  const nameAt = (path) => eng.namedAt(fenAt(path).fen)?.replace(/^[A-E]\d\d /, "") || "";
  // Ruchy, po których wciąż jesteśmy w debiucie: po drodze do niego albo, gdy już jest na planszy, każdy ruch z teorii.
  const allowed = (path) => {
    const { reached } = follow(path);
    return fenAt(path).c.moves().filter((san) => (reached ? eng.inBook(fenAt([...path, san]).fen) : follow([...path, san]).ok));
  };
  const optionsAt = (path, only) => {
    const { c, fen } = fenAt(path), n = new Map((L.movesAt(fen)?.moves || []).map((m) => [m.san, m.n]));
    const list = L.options({ fen, legal: c.moves(), after: (san) => fenAt([...path, san]).fen, inBook: eng.inBook, namedAt: eng.namedAt, here: nameAt(path), mine: true });
    return only.map((san) => list.find((r) => r.move === san) || { move: san, n: n.get(san) || 0, share: null, theory: true, name: null }).sort((a, b) => b.n - a.n).slice(0, 8);
  };
  const myTurn = () => (tr.path.length % 2 === 0) === (t.color === "w");
  const startTrain = () => { tr = { path: [], errs: 0, moves: 0, msg: "", hint: false, wrong: null, done: false }; sel = null; drawTrain(); reply(); };
  // Ruch rywala: najpierw taki, który prowadzi do debiutu, potem losowo z teorii, częste częściej.
  const reply = () => {
    const my = tr, can = my.path.length < LEARN_PLIES ? allowed(my.path) : [];
    if (!can.length) { my.done = true; return drawTrain(); }
    if (myTurn()) return;
    setTimeout(() => {
      if (tr !== my || !box.isConnected) return;
      let san = follow(my.path).next;
      if (!san) {
        // Najpierw odpowiedzi, po których jest co grać dalej: inaczej linia urywałaby się po rzadkim ruchu.
        const goes = can.filter((m) => allowed([...my.path, m]).length);
        const opts = optionsAt(my.path, goes.length ? goes : can);
        let x = Math.random() * opts.reduce((a, r) => a + r.n + 1, 0);
        san = (opts.find((r) => (x -= r.n + 1) < 0) || opts[0]).move;
      }
      my.path = [...my.path, san];
      drawTrain(true); reply();
    }, 550);
  };
  const play = (san) => {
    const my = tr;
    if (my.done || my.wrong || !myTurn()) return;
    sel = null;
    const bad = [...my.path, san];
    if (allowed(my.path).includes(san)) {
      const name = follow(bad).reached ? nameAt(bad) : "";
      my.msg = `<div class="tr-msg good"><b>Dobrze: ${esc(san)}</b>${name && name !== nameAt(my.path) ? ` · ${esc(name)}` : ""}</div>`;
      my.path = bad; my.moves++; my.hint = false;
      drawTrain(true);
      return reply();
    }
    // Zły ruch pokazujemy przez chwilę na czerwono, potem wraca pozycja sprzed niego.
    const { reached } = follow(my.path), other = nameAt(bad).split(":")[0];
    my.errs++; my.wrong = san;
    my.msg = `<div class="tr-msg bad"><b>${reached ? "Tego ruchu nie ma w tym debiucie" : "To nie ten debiut"}: ${esc(san)}</b><span>${!reached && other && other !== t.name ? `Tak gra się: ${esc(trName(other))}. ` : ""}Ćwiczysz: ${esc(trName(t.name))}${t.variant ? `, ${esc(t.variant)}` : ""}. Spróbuj jeszcze raz.</span></div>`;
    drawTrain(true);
    setTimeout(() => { if (tr === my && box.isConnected) { my.wrong = null; drawTrain(); } }, 1100);
  };
  const drawTrain = (anim = false) => {
    tok++;
    const at = fenAt(tr.wrong ? [...tr.path, tr.wrong] : tr.path), turn = myTurn() && !tr.done && !tr.wrong;
    box.classList.remove("picking", "off");
    box.classList.add("training");
    chess = at.c; last = at.m; out = null;
    legal = turn ? chess.moves({ verbose: true }) : [];
    rows = turn && tr.hint ? optionsAt(tr.path, allowed(tr.path)) : [];
    pick = rows.length ? follow(tr.path).next || rows[0].move : null;
    head.innerHTML = `<div class="learn-top"><b>Trening: ${esc(t.variant || trName(t.name))}</b><button type="button" data-c="${t.color === "w" ? "b" : "w"}" title="Zmień kolor i zacznij od nowa">${t.color === "w" ? "⚪ Grasz białymi" : "⚫ Grasz czarnymi"}</button></div>`;
    main.innerHTML = `${tr.done
      ? `<div class="tr-msg good"><b>${tr.errs ? "Koniec teorii w tej linii" : "Brawo, bez żadnej pomyłki!"}</b><span>Dobre ruchy: ${tr.moves}, pomyłki: ${tr.errs}. Następnym razem rywal może zagrać inaczej.</span><button type="button" class="primary" data-act="train">Jeszcze raz</button></div>`
      : tr.msg || `<div class="tr-msg"><b>Zagraj ten debiut z pamięci</b><span>Przesuwaj swoje figury, rywal odpowiada sam. Gdy ruch nie pasuje do debiutu, od razu się dowiesz.</span></div>`}
      <div class="crumbs tr-path">${tr.path.map((m, i) => `<span>${esc(i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)}</span>`).join("")}</div>
      ${tr.done || tr.wrong ? "" : `<div class="tree-turn"><b>${turn ? "Twój ruch" : "Rywal gra…"}</b></div>`}
      <div class="learn-moves"></div>`;
    nav.innerHTML = `<button type="button" data-act="hint"${turn && !tr.hint ? "" : " disabled"}>Podpowiedź</button><button type="button" data-act="train">Od nowa</button><button type="button" data-act="stop">Zakończ</button>`;
    if (rows.length) drawRows();
    drawBoard(!anim);
    const p = main.querySelector(".tr-path");
    p.scrollLeft = p.scrollWidth;
  };

  box.addEventListener("click", (e) => {
    if (!L) return;
    const b = e.target.closest("button");
    if (b?.dataset.o) {
      const o = L.get(b.dataset.o), variant = o.variants.find((v) => v.path.join(" ") === b.dataset.v)?.name || null;
      t = { variant, name: o.name, color: b.dataset.side, path: b.dataset.v ? b.dataset.v.split(" ") : o.path };
      go(t.path);
      return toTop();
    }
    if (b && "resume" in b.dataset) { go(t.path); return toTop(); }
    if (b?.dataset.act === "list") { picker(); return toTop(); }
    if (b?.dataset.act === "train") { startTrain(); return toTop(); }
    if (b?.dataset.act === "hint" && tr) { tr.hint = true; return drawTrain(); }
    if (b?.dataset.act === "stop" && tr) return go(tr.path.length ? tr.path : t.path);
    if (b?.dataset.act) return;
    if (b?.dataset.c) { t.color = b.dataset.c; if (!tr) return go(t.path); save(); return startTrain(); }
    if (b?.dataset.d) return go(t.path.slice(0, Number(b.dataset.d)));
    if (b?.dataset.mv) return step(b.dataset.mv);
    if (b?.dataset.nav) return go(t.path.slice(0, -1));
    const sq = e.target.closest(".board .sq")?.dataset.sq;
    if (!sq || dragged || box.classList.contains("picking")) return;
    const hit = sel && legal.find((m) => m.from === sel && m.to === sq && (!m.promotion || m.promotion === "q"));
    if (hit) return step(hit.san);
    sel = sel !== sq && legal.some((m) => m.from === sq) ? sq : null;
    drawBoard(true);
  });
  // Figurę można też przeciągnąć, tak jak w analizie.
  let grab = null, dragged = false;
  board.addEventListener("pointerdown", (e) => {
    dragged = false;
    const pc = e.target.closest(".pc"), from = pc?.closest(".sq").dataset.sq;
    if (e.isPrimary && from && legal.some((m) => m.from === from)) grab = { pc, from, x: e.clientX, y: e.clientY };
  });
  board.addEventListener("pointermove", (e) => {
    if (!grab || (!dragged && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6)) return;
    if (!dragged) { dragged = true; board.setPointerCapture(e.pointerId); }
    grab.pc.style.cssText = `animation:none;z-index:30;transform:translate(${e.clientX - grab.x}px,${e.clientY - grab.y}px) scale(1.15)`;
  });
  const drop = (e) => {
    const g = grab;
    grab = null;
    if (!g || !dragged) return;
    const to = e.type === "pointerup" && document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.matches(".learn .board .sq"))?.dataset.sq;
    const hit = legal.find((m) => m.from === g.from && m.to === to && (!m.promotion || m.promotion === "q"));
    if (hit) return step(hit.san);
    sel = null;
    drawBoard(true);
  };
  board.addEventListener("pointerup", drop);
  board.addEventListener("pointercancel", drop);

  box.classList.add("picking");
  head.innerHTML = `<div class="muted">Wczytuję bazę debiutów…</div>`;
  Promise.all([import("./learn.js?v=149"), engine()]).then(([l, e]) => {
    if (!box.isConnected) return;
    L = l; eng = e;
    picker();
  }).catch(() => { head.innerHTML = ""; info(head, "Nie udało się wczytać bazy debiutów. Odśwież stronę i spróbuj ponownie."); });
}

function tabStats(el, games) {
  const c = counts(games);
  el.insertAdjacentHTML("beforeend", `<div class="metrics">
    ${metric("Partie", c.n)}${metric("W / R / P", `${c.W} / ${c.D} / ${c.L}`)}
    ${metric("Win%", `${pct(c.W, c.n)}%`)}${metric("Czas gry", `${totalHours(games)} h`)}</div>`);
  const favW = mostCommon(games.filter((g) => g.color === "w").map((g) => g.group));
  const favB = mostCommon(games.filter((g) => g.color === "b").map((g) => g.group));
  el.insertAdjacentHTML("beforeend", `<div class="callout"><b>Ulubione debiuty:</b><div class="fav"><span>⚪ <b>${esc(favW ? tOpening(favW, state.opLang) : "Brak")}</b></span><span>⚫ <b>${esc(favB ? tOpening(favB, state.opLang) : "Brak")}</b></span></div></div>`);

  const byMode = MODES.map((m) => [m, games.filter((g) => g.mode === m)]).filter(([, l]) => l.length).sort((a, b) => b[1].length - a[1].length);
  for (const [m, list] of byMode) {
    const accounts = [...new Set(list.map((g) => g.account))];
    plot(chartBox(el, `Ranking ${m}`), accounts.flatMap((acc, i) => eloTraces(list.filter((g) => g.account === acc), acc, i ? css("--draw") : css("--accent"))), eloLayout());
  }

  const grid = document.createElement("div");
  grid.className = "grid2";
  el.appendChild(grid);
  for (const [res, title, color] of [["W", "Sposób wygranej", "var(--win)"], ["L", "Sposób porażki", "var(--loss)"]]) {
    const r = reasonShares(games, res);
    if (!r.total) continue;
    const box = document.createElement("div");
    grid.appendChild(box);
    // Różne kody z obu serwisów mogą znaczyć to samo (np. „timeout” i „outoftime”).
    const by = new Map();
    for (const [k, v] of r.items) by.set(tReason(k), (by.get(tReason(k)) || 0) + v);
    hbars(box, title, [...by].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, value: pct(n, r.total), text: plGames(n), color })));
  }
  opponentsBox(el, games);
}

const MONTHS_PL = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

function tabHist(el, games) {
  const cal = monthGrid(games);
  const calBox = chartBox(el, "Kalendarz aktywności (partie w miesiącu)");
  calBox.style.height = `${Math.max(cal.years.length * 34 + 40, 110)}px`;
  plot(calBox, [{
    type: "heatmap", x: MONTHS_PL, y: cal.years.map(String), z: cal.z, xgap: 3, ygap: 3,
    text: cal.z.map((row) => row.map((v) => (v ? String(v) : ""))), texttemplate: "%{text}",
    textfont: { color: css("--text"), size: isNarrow() ? 9 : 11 },
    colorscale: [[0, css("--bg")], [0.0001, css("--grid")], [1, css("--accent")]], zmin: 0,
    hovertemplate: "%{x} %{y}: %{z} partii<extra></extra>", hoverongaps: false, showscale: false,
  }], {
    yaxis: { type: "category", autorange: "reversed", showgrid: false, fixedrange: true },
    xaxis: { type: "category", showgrid: false, fixedrange: true, side: "top" },
    margin: { l: 44, r: 10, t: 24, b: 10 },
  });

  const b = activityBucket(games);
  const days = [...new Set(games.map(b.key))].sort();
  const by = (res) => { const m = new Map(); games.forEach((g) => g.result === res && m.set(b.key(g), (m.get(b.key(g)) || 0) + 1)); return days.map((d) => m.get(d) || 0); };
  plot(chartBox(el, `Aktywność i wyniki (partie na ${b.label})`), [
    { type: "bar", name: "Przegrane", x: days, y: by("L"), marker: { color: css("--loss") } },
    { type: "bar", name: "Remisy", x: days, y: by("D"), marker: { color: css("--draw") } },
    { type: "bar", name: "Wygrane", x: days, y: by("W"), marker: { color: css("--win") } },
  ], { barmode: "stack", xaxis: { type: "date", tickformat: b.label === "dzień" ? "%d.%m" : "%m.%Y" } });

  el.insertAdjacentHTML("beforeend", "<h3>Wyniki miesięczne</h3>");
  const months = [...groupWin(games, (g) => g.month)].sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([month, e]) => ({ month, n: e.n, w: e.w, d: e.d, l: e.l, winPct: e.winPct }));
  table(el, [
    { key: "month", label: "Miesiąc", nowrap: true, fmt: (m) => `${MONTHS_PL[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` }, { key: "n", label: "Gry", num: true }, { key: "w", label: "W", num: true },
    { key: "d", label: "R", num: true }, { key: "l", label: "P", num: true }, { key: "winPct", label: "Win%", num: true, fmt: (v) => `${v}%` },
  ], months, { scroll: true });
}

function tabTime(el, games) {
  timeResultsBox(el, games);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  el.insertAdjacentHTML("beforeend", `<div class="info small">Zielone słupki: powyżej 50% wygranych, czerwone: poniżej. Przygaszone: mniej niż ${SMALL_SAMPLE} partii, więc wynik jest mało wiarygodny.</div>`);
  plot(chartBox(el, "Skuteczność wg godzin"), [winBar(groupWin(games, (g) => g.hour), hours, "Win%")], { ...LINE50, yaxis: { range: [0, 100], title: { text: "Win %" } }, xaxis: { dtick: isNarrow() ? 3 : 1, title: { text: "Godzina" } } });
  const dayBar = winBar(groupWin(games, (g) => g.dow), [0, 1, 2, 3, 4, 5, 6], "Win%");
  plot(chartBox(el, "Skuteczność wg dni"), [{ ...dayBar, x: dayBar.x.map((d) => DAYS[d]) }], { ...LINE50, yaxis: { range: [0, 100], title: { text: "Win %" } } });

  const hm = dayHourGrid(games);
  const hmBox = chartBox(el, "Kiedy grasz najlepiej (dzień × godzina)");
  hmBox.classList.add("tall");
  plot(hmBox, [{
    type: "heatmap", x: hours, y: DAYS, z: hm.z, customdata: hm.n, zmin: 30, zmax: 70, xgap: 2, ygap: 2,
    colorscale: [[0, css("--loss")], [0.5, css("--grid")], [1, css("--win")]],
    hovertemplate: "%{y}, %{x}:00 · win %{z}% (%{customdata} partii)<extra></extra>", hoverongaps: false,
    colorbar: { title: { text: "Win %" }, thickness: 10, outlinewidth: 0 },
  }], { yaxis: { autorange: "reversed", showgrid: false }, xaxis: { dtick: isNarrow() ? 3 : 1, showgrid: false }, margin: { l: 40, r: 10, t: 10, b: 30 } });
  el.insertAdjacentHTML("beforeend", `<div class="info small">Puste pola: mniej niż 3 partie w danej godzinie i dniu.</div>`);

  hbars(el, "Skuteczność wg długości partii (ruchy)", winRows(groupWin(games, (g) => lengthBin(g.moves)), LENGTH_BINS), { mid: true });

  const pace = movePace(games);
  if (pace.length) plot(chartBox(el, "Tempo ruchu w trakcie partii"), [{ type: "scatter", mode: "lines+markers", x: pace.map((p) => p.label), y: pace.map((p) => p.avg), line: { color: css("--accent") }, name: "s / ruch" }], { yaxis: { title: { text: "Śr. sekundy / ruch" } }, xaxis: { type: "category", title: { text: "Segment partii (%)" } } });
  else { el.insertAdjacentHTML("beforeend", "<h3>Tempo ruchu w trakcie partii</h3>"); info(el, "Brak danych zegara dla wybranych partii."); }

  const st = streakEffect(games);
  el.insertAdjacentHTML("beforeend", `<h3>Wpływ serii na wyniki</h3><div class="info small">Wynik kolejnej partii po serii, w obrębie jednej sesji (przerwa do 2 godzin).</div>`);
  if (!st.length) return info(el, "Za mało partii w sesjach.");
  const box = chartBox(el);
  plot(box, ["Po serii wygranych", "Po serii porażek"].map((type, i) => {
    const r = st.filter((x) => x.type === type);
    return { type: "bar", name: type, x: r.map((x) => x.streak), y: r.map((x) => x.winPct), text: r.map((x) => `${x.winPct}%`), customdata: r.map((x) => x.n), hovertemplate: "%{x}: %{y}% (%{customdata} partii)<extra></extra>", textposition: "outside", marker: { color: i ? css("--loss") : css("--win") } };
  }), { barmode: "group", yaxis: { range: [0, 118], title: { text: "Win % następnej partii" } } });
}

function tabOpen(el, games) {
  // Trening na górze, pod nim listy debiutów. Dwa widoki: nauka wybranego debiutu i drzewko z własnych partii.
  el.insertAdjacentHTML("beforeend", `<h3>Trening debiutów</h3><div class="seg small sub-seg"><button data-v="learn">Nauka debiutu</button><button data-v="mine">Moje partie</button></div><div class="open-train"></div>`);
  const body = el.lastElementChild, seg = body.previousElementSibling;
  const show = (v) => {
    state.treeView = v;
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    body.innerHTML = "";
    (v === "learn" ? learnBox : openingTreeBox)(body, games);
  };
  seg.addEventListener("click", (e) => { const v = e.target.closest("button")?.dataset.v; if (v && v !== state.treeView) show(v); });
  show(state.treeView || "learn");
  const grid = document.createElement("div");
  grid.className = "grid2";
  el.appendChild(grid);
  const cols = [{ key: "name", label: "Debiut" }, { key: "n", label: "Gry", num: true }, { key: "winPct", label: "Win%", num: true, fmt: (v) => `${v}%` }, { key: "bar", label: "W / R / P", html: wdlBar }];
  const openGames = (group, color) => { state.anaPreset = { group, color }; switchTab("ana"); };
  for (const [c, label] of [["w", "⚪ Białe"], ["b", "⚫ Czarne"]]) {
    const box = document.createElement("div");
    grid.appendChild(box);
    box.insertAdjacentHTML("beforeend", `<h3>${label}</h3>`);
    const sub = games.filter((g) => g.color === c);
    if (!sub.length) { info(box, "Brak partii"); continue; }
    const rows = openingTable(sub, (g) => g.group, 15).map((r) => ({ ...r, group: r.name, name: tOpening(r.name, state.opLang) }));
    table(box, cols, rows, { onRow: (r) => openGames(r.group, c) });
    const det = document.createElement("details");
    det.innerHTML = `<summary style="cursor:pointer;margin:10px 0">Szczegółowe warianty</summary>`;
    box.appendChild(det);
    table(det, cols, openingTable(sub, (g) => g.opening, 20));
    box.insertAdjacentHTML("beforeend", `<div class="info small">Kliknij debiut, żeby zobaczyć jego partie.</div>`);
  }
}

// ----- Analiza silnikiem
let engineMod = null;
async function engine() {
  if (!engineMod) {
    engineMod = await import("./engine.js?v=149");
    engineMod.useCache(cacheGet, cacheSet, cacheDel);
  }
  return engineMod;
}
const sfKey = (g) => analysisKey(g.link);
// Zapisana analiza partii; zapis ze starszymi zasadami oceny przelicza engine.js (ładowany tylko wtedy).
async function savedAnalysis(g) {
  const r = await cacheGet(sfKey(g));
  return isStale(r, g) ? (await engine()).cachedAnalysis(g) : r;
}
// Kategorie ruchów jak na Chess.com: znaczek, nazwa i kolor.
const KIND = {
  brilliant: { mark: "!!", name: "Genialny ruch", short: "Genialne", color: "#1baca6", list: true },
  great: { mark: "!", name: "Świetny ruch", short: "Świetne", color: "#5c8bb0", list: true },
  best: { mark: "★", name: "Najlepszy ruch", short: "Najlepsze", color: "#81b64c", list: true },
  excellent: { mark: "✓✓", name: "Znakomity ruch", short: "Znakomite", color: "#96bc4b", list: true },
  good: { mark: "✓", name: "Dobry ruch", short: "Dobre", color: "#97af8b", list: true },
  book: { mark: "📖", name: "Ruch książkowy", short: "Książkowe", color: "#a88865", list: true },
  inaccuracy: { mark: "?!", name: "Niedokładność", short: "Niedokładności", color: "#e6b800", list: true, err: true },
  mistake: { mark: "?", name: "Błąd", short: "Błędy", color: "#e58f2a", list: true, err: true },
  miss: { mark: "✕", name: "Przeoczenie", short: "Przeoczenia", color: "#ff7769", list: true, err: true },
  blunder: { mark: "??", name: "Błąd rażący", short: "Błędy rażące", color: "#ca3431", list: true, err: true },
  mate: { mark: "♚", name: "Przeoczony mat", short: "Przeoczone maty", color: "#b0003a", list: true, err: true },
};
// Własne ikony SVG zamiast emoji (te same na każdym systemie).
const SVG = (d, fill) => `<svg viewBox="0 0 16 16" aria-hidden="true" ${fill ? 'fill="#fff"' : 'fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
const KIND_ICON = {
  best: SVG('<path d="M8 1.4l1.9 4.1 4.5.5-3.3 3.1.9 4.4L8 11.2 4 13.5l.9-4.4L1.6 6l4.5-.5z"/>', true),
  excellent: SVG('<path d="M2.5 7h2.6v6.5H2.5zM6.2 7l2-4.1c1-.2 1.9.7 1.6 1.7L9.3 7h3.5c.9 0 1.5.8 1.3 1.6l-1.1 3.9c-.2.7-.8 1-1.4 1H6.2z"/>', true),
  good: SVG('<path d="M3 8.5l3.2 3.2L13 4.8"/>'),
  mate: SVG('<path d="M7.2.6h1.6v1.7h1.7v1.6H8.8v1.7H7.2V3.9H5.5V2.3h1.7z"/><path d="M2 7.2c1.5-1.2 3.7-.8 6 1.1 2.3-1.9 4.5-2.3 6-1.1l-1.4 6.2H3.4z"/><path d="M3 14h10v1.4H3z"/>', true),
  miss: SVG('<path d="M4 4l8 8M12 4l-8 8"/>'),
  book: SVG('<path d="M8 4C6.6 3 4.6 2.7 2.5 3v9.5c2.1-.3 4.1 0 5.5 1 1.4-1 3.4-1.3 5.5-1V3C11.4 2.7 9.4 3 8 4zM8 4v9.5"/>'),
};
const badge = (kind, cls = "") => `<span class="bdg ${cls}${KIND_ICON[kind] ? " ico" : ""}" style="--bc:${KIND[kind].color}" title="${KIND[kind].name}">${KIND_ICON[kind] || KIND[kind].mark}</span>`;
// Własne pomysły (tryb „co by było, gdyby”): ta sama skala ocen, ale w fioletach i różach, żeby nie mylić ich z ruchami z partii.
const ALT_COLOR = {
  brilliant: "#8f6bf5", great: "#a07cf6", best: "#b08cf7", excellent: "#c09df5", good: "#cdb0f2", book: "#cdb0f2",
  inaccuracy: "#f2a6d4", mistake: "#ee86c2", miss: "#e864ac", blunder: "#d93d92",
};
const altBadge = (kind, cls = "") => `<span class="bdg alt ${cls}${KIND_ICON[kind] ? " ico" : ""}" style="--bc:${ALT_COLOR[kind]}" title="Twój pomysł: ${KIND[kind].name.toLowerCase()}">${KIND_ICON[kind] || KIND[kind].mark}</span>`;
const SUG_ARROW = "#e0903a"; // strzałka podpowiedzianego ruchu rywala
const ALT_ARROW = "#a07cf6";
// Powód błędu (z engine.explainMove) po polsku.
const PIECE_PL = { 1: "pion", 2: "dwa pionki", 3: "figurę", 4: "figurę i pionka", 5: "wieżę", 6: "wieżę i pionka", 8: "wieżę i figurę", 9: "hetmana" };
function whyText(w) {
  if (!w) return "";
  if (w.code === "missedMate") return `Przeoczony mat w ${w.n}`;
  if (w.code === "allowedMate") return `Dopuszczony mat rywala w ${w.n}`;
  if (w.code === "material") return `Strata materiału: ${PIECE_PL[w.pts] || `${w.pts} pkt`}`;
  if (w.code === "wasted") return "Zmarnowana przewaga";
  return "";
}
// Motyw taktyczny błędu (engine.tacticOf): co rywal zyskał albo co przeoczyłeś.
const MOTIF_PL = {
  allowed: { mate: "Rywal daje mat", double: "Rywal daje podwójny szach", discovered: "Rywal zyskuje atak z odsłony", fork: "Rywal zyskuje widły", pin: "Rywal zyskuje związanie", capture: "Rywal zbija niebronioną bierkę" },
  missed: { mate: "Przeoczony mat", double: "Przeoczony podwójny szach", discovered: "Przeoczony atak z odsłony", fork: "Przeoczone widły", pin: "Przeoczone związanie", capture: "Przeoczone zbicie niebronionej bierki" },
};
const motifText = (m) => (m?.pawn ? { allowed: "Rywal zbija pionka", missed: "Przeoczone zbicie pionka" }[m.side] : m ? MOTIF_PL[m.side]?.[m.code] || "" : "");
// Błędy rywala: te same motywy, ale opisane z Twojej strony.
const MOTIF_OPP = {
  allowed: { mate: "Możesz dać mata", double: "Możesz dać podwójny szach", discovered: "Zyskujesz atak z odsłony", fork: "Zyskujesz widły", pin: "Zyskujesz związanie", capture: "Możesz zbić niebronioną bierkę", pawn: "Możesz zbić pionka" },
  missed: { mate: "Rywal przeoczył mata", double: "Rywal przeoczył podwójny szach", discovered: "Rywal przeoczył atak z odsłony", fork: "Rywal przeoczył widły", pin: "Rywal przeoczył związanie", capture: "Rywal przeoczył niebronioną bierkę", pawn: "Rywal przeoczył zbicie pionka" },
};
const whyFull = (p) => (p.mine === false
  ? [whyText(p.why).replace("Dopuszczony mat rywala", "Rywal dopuścił mata"), p.motif ? MOTIF_OPP[p.motif.side]?.[p.motif.pawn ? "pawn" : p.motif.code] : ""]
  : [whyText(p.why), motifText(p.motif)]).filter(Boolean).join(" · ");
// Zegar: m:ss (od godziny h:mm:ss), poniżej 10 s z dziesiątą części.
const fmtClock = (s) => {
  if (s == null) return "";
  if (s < 10) return `${s.toFixed(1)} s`;
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
// Koniec partii: wynik z Twojej perspektywy i sposób (mat, poddanie, czas...).
const END_ICON = { W: "🏆", D: "🤝", L: "🏳️" };
const endText = (g) => {
  const res = { W: "Wygrana", D: "Remis", L: "Porażka" }[g.result] || "Koniec";
  const how = g.reason ? tReason(g.reason).toLowerCase() : "";
  return how && how !== res.toLowerCase() ? `${res} · ${how}` : res;
};
const isBadMove = (p) => p.mine && ["blunder", "mistake", "miss", "mate"].includes(p.kind);
const PHASES = [["open", "Debiut"], ["middle", "Gra środkowa"], ["end", "Końcówka"]];
const fmtEval = (v) => {
  if (Math.abs(v) > 9000) return `${v < 0 ? "−" : ""}M${Math.max(1, Math.round((10000 - Math.abs(v)) / 10))}`;
  const x = Math.abs(v / 100).toFixed(1);
  return v > 0 ? `+${x}` : v < 0 ? `−${x}` : "0.0";
};
const moveLabel = (p, i) => `${p.no}.${i % 2 ? ".." : ""} ${p.san}`;

// Otwiera (albo zamyka) panel analizy zaraz pod `anchor`.
async function openSfPanel(anchor, g) {
  const next = anchor.nextElementSibling;
  if (next?.classList.contains("sf-panel")) {
    const same = next.dataset.link === g.link;
    next.remove();
    if (same) { endLatestSession(); return; }
  }
  const panel = document.createElement("div");
  panel.className = "sf-panel card";
  panel.dataset.link = g.link;
  anchor.after(panel);
  const depth = nextSfDepth, full = nextSfFull; nextSfDepth = null; nextSfFull = false;
  if (nextSfPly) panel.dataset.ply = nextSfPly;
  nextSfPly = 0;
  // Przerwana wcześniej głębsza analiza ma pierwszeństwo przed szybką: kończymy ją, zamiast liczyć od nowa płycej.
  const part = depth ? await engine().then((e) => e.partialDepth(g)).catch(() => 0) : 0;
  if (!panel.isConnected) return;
  // Od razu widać planszę: przewijamy przy otwarciu i jeszcze raz po analizie, chyba że w międzyczasie ktoś sam przewinął stronę.
  let moved = false;
  const onMove = () => { moved = true; };
  const evs = ["touchmove", "wheel"];
  evs.forEach((t) => addEventListener(t, onMove, { passive: true }));
  const show = () => panel.isConnected && !moved && !panel.classList.contains("full") && panel.scrollIntoView({ behavior: "smooth", block: "start" });
  show();
  await runSf(panel, g, part > depth ? part : depth, full);
  show();
  evs.forEach((t) => removeEventListener(t, onMove));
}

// Wybrany poziom analizy (Szybka / Standard / Głęboka) zapamiętujemy w przeglądarce.
const SF_LEVEL_KEY = "sfLevel";
function sfLevel(eng) {
  let id = "std";
  try { id = localStorage.getItem(SF_LEVEL_KEY) || id; } catch { /* bez pamięci przeglądarki */ }
  return eng.LEVELS.find((l) => l.id === id) || eng.LEVELS[1];
}
function setSfLevel(id) { try { localStorage.setItem(SF_LEVEL_KEY, id); } catch { /* bez pamięci przeglądarki */ } }
const levelPicker = (eng, depth) => `<div class="sf-levels" role="group" aria-label="Poziom analizy">${eng.LEVELS.map((l) =>
  `<button data-level="${l.id}" class="${l.depth === depth ? "on" : ""}" title="Głębokość ${l.depth}">${l.name}<small>gł. ${l.depth}</small></button>`).join("")}</div>`;

// depth: null = pokaż zapisaną analizę albo licz na wybranym poziomie; liczba = licz na tej głębokości.
// fresh: licz od nowa mimo zapisu; po anulowaniu wraca poprzednia analiza.
async function runSf(panel, g, depth = null, reopenFull = false, fresh = false) {
  const run = (panel._run = (panel._run || 0) + 1);
  const eng = await engine().catch(() => null);
  const target = depth || (eng ? sfLevel(eng).depth : 16);
  panel.innerHTML = `<div class="progress"><div class="bar"></div><span>Uruchamiam silnik…</span></div>
    <div class="sf-runbar">${eng ? levelPicker(eng, target) : ""}<button class="link-btn sf-cancel">Anuluj</button></div>`;
  panel.querySelector(".sf-cancel").addEventListener("click", () => eng?.cancelAnalysis());
  panel.querySelectorAll(".sf-levels [data-level]").forEach((b) => b.addEventListener("click", () => {
    const l = eng.LEVELS.find((x) => x.id === b.dataset.level);
    setSfLevel(l.id);
    if (l.depth !== target) runSf(panel, g, l.depth, reopenFull, fresh);
  }));
  let release = null;
  try {
    if (!eng) throw new Error("Nie udało się uruchomić silnika.");
    // Zapisana analiza (np. głębsza albo zbiorcza) pokazuje się od razu; inny poziom można wybrać w pełnej analizie.
    const saved = fresh ? null : await eng.cachedAnalysis(g, depth || 0);
    if (!saved) { release = keepAwake(); keepStorage(); }
    let res = saved || await eng.analyzeGame(g, {
      depth: target, fresh,
      onProgress: (d, t) => {
        if (panel._run !== run) return;
        panel.querySelector(".bar").style.width = `${(d / t) * 100}%`;
        panel.querySelector(".progress span").textContent = `Analiza (gł. ${target}): pozycja ${d} z ${t}`;
      },
    });
    if (panel._run !== run) return; // w międzyczasie wybrano inny poziom
    if (!res) res = await eng.cachedAnalysis(g); // anulowano: wracamy do wcześniejszej analizy, jeśli jest
    if (panel._run !== run) return;
    if (!res) return panel.remove();
    sfViewer(panel, g, res, eng, (d, full, again) => runSf(panel, g, d, full, again));
    if (reopenFull) panel._openFull?.();
    markSf(g.link, res);
  } catch (err) {
    panel.innerHTML = `<div class="error">${esc(err.message || "Analiza się nie udała.")}</div>`;
  } finally { release?.(); }
}

// Tabela ocen ruchów: Ty kontra rywal, jak podsumowanie partii na Chess.com.
// Co oznacza każda ocena ruchu (pokazywane po kliknięciu w wiersz podsumowania).
const KIND_HELP = {
  brilliant: "Poświęcenie materiału z wyboru, które daje wyraźną przewagę. Silnik uznaje je za najlepszy lub prawie najlepszy ruch, a figura nie była i tak stracona.",
  great: "Jedyny dobry ruch w pozycji, wyraźne wykorzystanie błędu rywala albo skuteczne widełki, wyraźnie lepsze od innych ruchów. Inne ruchy byłyby wyraźnie słabsze.",
  best: "Ruch, który wybrał silnik (nie tracisz nic).",
  excellent: "Prawie tak dobry jak najlepszy: strata poniżej 2% szans na wygraną.",
  good: "Solidny ruch, który traci mniej niż 5% szans na wygraną.",
  book: "Ruch z teorii debiutowej (baza debiutów Lichess). Nie liczy się do błędów ani do pochwał, chyba że to wyraźny błąd, np. znana pułapka.",
  inaccuracy: "Ruch słabszy od najlepszego: strata 5–10% szans na wygraną.",
  mistake: "Wyraźnie pogarsza pozycję: strata 10–20% szans na wygraną.",
  miss: "Błąd zagrany tuż po błędzie rywala, czyli przegapiona okazja na wykorzystanie jego pomyłki.",
  blunder: "Ciężki błąd: strata co najmniej 20% szans na wygraną, często materiał albo mat.",
  mate: "Przeoczony mat: miałeś mata (w kilku ruchach), a zagrany ruch go odpuścił. Liczony osobno, nawet gdy przewaga i tak zostaje.",
};

function summaryTable(r) {
  const rows = KIND_LIST.filter((k) => r.counts[k] || r.countsOpp[k]).map((k) =>
    `<tr class="kr" data-kind="${k}" tabindex="0" title="Kliknij, żeby zobaczyć, co to znaczy i gdzie te ruchy są w partii"><td>${badge(k, "sm")} ${KIND[k].short}</td><td class="num${r.counts[k] ? "" : " zero"}">${r.counts[k]}</td><td class="num${r.countsOpp[k] ? "" : " zero"}">${r.countsOpp[k]}</td></tr>`).join("");
  const me = engineMod.situationStats(r, true), op = engineMod.situationStats(r, false, true); // engineMod jest już załadowany po analizie
  const v = (x, suf = "") => (x === null ? "–" : `${x}${suf}`);
  const sit = [["ahead", "Prowadzisz", "⬆"], ["even", "Wyrównana", "＝"], ["behind", "Przegrywasz", "⬇"]].filter(([k]) => me[k].n || op[k].n)
    .map(([k, label, ic]) => `<tr><td>${ic} ${label}</td><td class="num">${v(me[k].acc, "%")} <span class="muted">· ${v(me[k].acpl)}</span></td><td class="num">${v(op[k].acc, "%")} <span class="muted">· ${v(op[k].acpl)}</span></td></tr>`).join("");
  return `<table class="sf-sum"><thead><tr><th></th><th class="num">Ty</th><th class="num">Rywal</th></tr></thead>
    <tbody><tr class="acc"><td>Celność</td><td class="num">${r.accuracy}%</td><td class="num">${r.accuracyOpp}%</td></tr>
    <tr class="acc2" title="Średnia strata na ruch w setnych piona (ACPL). Im mniej, tym lepiej."><td>Strata na ruch</td><td class="num">${v(me.all.acpl)}</td><td class="num">${v(op.all.acpl)}</td></tr>${rows}</tbody></table>
    <table class="sf-sum sf-sit" title="Celność · strata na ruch (ACPL) wg oceny silnika przed ruchem, z Twojej perspektywy: prowadzisz od +1,0, przegrywasz od −1,0"><thead><tr><th>Celność · ACPL</th><th class="num">Ty</th><th class="num">Rywal</th></tr></thead><tbody>${sit}</tbody></table>
    <div class="info small">Sytuacja z Twojej perspektywy (ocena silnika przed ruchem): „Prowadzisz” = Ty od +1,0, a rywal gra wtedy w gorszej pozycji; „Przegrywasz” odwrotnie. Obie kolumny opisują te same pozycje. ACPL w setnych piona, mniej = lepiej.</div><div class="sf-kindhelp hidden"></div>`;
}
const KIND_LIST = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder", "mate"];

function sfViewer(panel, g, r, eng, onDeeper) {
  const N = r.plies.length;
  let flip = g.color === "b";
  const bad = r.plies.map((p, i) => ({ p, i })).filter(({ p }) => isBadMove(p));
  let cur = Math.min(Number(panel.dataset.ply) || 0, N);
  let drag = null; // trwające przeciąganie figury (patrz niżej)

  panel.innerHTML = `
    <div class="sf-fullhead"><b>📊 Pełna analiza</b>${favBtn(g, "fav-head")}<button data-nav="flip" class="sf-flip" aria-label="Obróć planszę">⇅</button><button data-nav="full" class="sf-close" aria-label="Zamknij pełną analizę (Esc)">✕</button></div>
    <div class="sf-main">
      <div class="sf-boardcol">
        <div class="sf-boardwrap"><div class="evalbar"><div class="fill"></div><span></span></div><div class="board"></div></div>
        <div class="sf-ptabs" role="tablist" aria-label="Widok analizy">${[["move", "Ruch"], ["chart", "Wykres"], ["list", "Lista ruchów"], ["sum", "Podsumowanie"]].map(([k, l]) => `<button type="button" role="tab" data-ptab="${k}">${l}</button>`).join("")}</div>
        <div class="sf-brief" aria-live="polite"></div>
        <div class="sf-nav">
          <button data-nav="first" aria-label="Początek">⏮</button><button data-nav="prev" class="big" aria-label="Poprzedni ruch">◀</button>
          <button data-nav="next" class="big" aria-label="Następny ruch">▶</button><button data-nav="last" aria-label="Koniec">⏭</button>
        </div>
        <button data-nav="full" class="sf-fullbtn" title="Pełna analiza (F)">
          <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 17l5-6 4 3 4-7 5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 21h18" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".5"/></svg></span>
          <span class="txt"><b>Pełna analiza</b><small>Wykres · ruchy · ćwiczenia</small></span>
          <span class="chev" aria-hidden="true">›</span>
        </button>
        <div class="sf-tools">
          <button data-nav="train" class="train-btn" title="Znajdź właściwy ruch w swoich błędach">🎯 Ćwicz błędy</button><button data-nav="err" class="err-btn">Następny błąd ›</button><button data-nav="flip" aria-label="Obróć planszę (R)" title="Obróć planszę (R)">⇅</button><button data-nav="full" aria-label="Pełna analiza z wykresem (F)" title="Pełna analiza z wykresem (F)">⛶</button>
        </div>
      </div>
      <div class="sf-side">
        <div class="sf-info"></div>
        <div class="sf-acc">Celność: <b>Ty ${r.accuracy}%</b> · rywal ${r.accuracyOpp}%</div>
        ${summaryTable(r)}
        <div class="sf-movelist"></div>
      </div>
    </div>`;
  const boardEl = panel.querySelector(".board"), info = panel.querySelector(".sf-info"), listEl = panel.querySelector(".sf-movelist");

  // Lista ruchów: numer, ruch białych, ruch czarnych.
  let rows = "";
  for (let i = 0; i < N; i += 2) {
    const cell = (j) => {
      const p = r.plies[j];
      if (!p) return "<span></span>";
      const k = KIND[p.kind];
      return `<button class="mv${p.mine ? "" : " opp"}" data-p="${j + 1}">${esc(p.san)}${k.list ? badge(p.kind, "sm") : ""}</button>`;
    };
    rows += `<span class="no">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}`;
  }
  listEl.innerHTML = `<div class="mvgrid">${rows}<button class="sf-endchip ${g.result}" data-p="${N}">${END_ICON[g.result] || "🏁"} ${esc(endText(g))}</button></div>`;

  // Wykres oceny.
  const chart = chartBox(panel, "Ocena pozycji · stuknij wykres, żeby przejść do ruchu");
  chart.classList.add("short", "sf-evalchart");
  chart.previousElementSibling.classList.add("sf-evaltitle");
  const mySign = g.color === "b" ? -1 : 1; // oś pokazuje przewagę Twojej strony
  const y = r.evals.map((v) => Math.max(-6, Math.min(6, (mySign * v) / 100)));
  const marks = r.plies.map((p, i) => ({ p, i })).filter(({ p }) => p.mine && ["brilliant", "great", "best", "mistake", "miss", "blunder", "mate"].includes(p.kind));
  const cursor = () => [{ type: "line", x0: cur / 2, x1: cur / 2, yref: "paper", y0: 0, y1: 1, line: { color: css("--muted"), width: 1, dash: "dot" } }];
  plot(chart, [
    { type: "scatter", mode: "lines", x: y.map((_, i) => i / 2), y, fill: "tozeroy", line: { color: css("--accent"), width: 1.5 }, fillcolor: "rgba(129,182,76,.22)", hovertemplate: "ruch %{x:.1f}: %{y:+.1f}<extra></extra>" },
    { type: "scatter", mode: "markers", x: marks.map(({ i }) => (i + 1) / 2), y: marks.map(({ i }) => y[i + 1]), cliponaxis: false, marker: { color: marks.map(({ p }) => KIND[p.kind].color), size: marks.map(({ p }) => (p.kind === "best" ? 8 : 11)), line: { color: "#fff", width: 1 } }, text: marks.map(({ p, i }) => moveLabel(p, i) + KIND[p.kind].mark), hovertemplate: "%{text}<extra></extra>" },
    { type: "scatter", mode: "lines+markers", x: [], y: [], line: { color: "#b08cf7", width: 2.5, dash: "dot" }, marker: { size: 6, color: "#b08cf7" }, hovertemplate: "hipoteza, ruch %{x:.1f}: %{y:+.1f}<extra></extra>" },
  ], { showlegend: false, hovermode: "x", dragmode: false, shapes: cursor(), font: { size: 10 }, yaxis: { range: [-7, 7], zeroline: true, fixedrange: true, dtick: 3, ticksuffix: " " }, xaxis: { fixedrange: true, ticks: "", nticks: 8 }, margin: { l: 26, r: 8, t: 8, b: 20 } })
    .then(() => {
      chart.on?.("plotly_click", (ev) => go(Math.round(ev.points[0].x * 2)));
      if (chart.layout) window.Plotly.relayout(chart, { shapes: cursor() }); // wykres rysuje się dopiero, gdy jest widoczny: ruch mógł się już zmienić
    });
  panel.insertAdjacentHTML("beforeend", `<div class="sf-source"><span>Poziom analizy</span>${levelPicker(eng, r.depth || 12)}<button class="link-btn sf-redo"></button><div class="info small">Źródło: Stockfish 18 lite · głębokość ${r.depth || 12}</div></div>`);

  const bestSanAt = (i) => (i < N ? r.plies[i].bestSan || r.plies[i].san : null);

  // Podgląd linii silnika: kolejne ruchy wariantu odtwarzane na planszy (◀ ▶), wyjście ✕ albo dowolna nawigacja po partii.
  let vr = null;
  const ev4me = (v) => fmtEval(mySign * v); // oceny z Twojej strony: plus zawsze oznacza Twoją przewagę
  const barEv = (v) => (Math.abs(v) >= 1000 ? ev4me(v).replace(/\.\d$/, "") : ev4me(v)); // na wąskim pasku od 10 bez części dziesiętnej
  // Skrót opisu tuż pod planszą (telefon, pełna analiza): ruch, ocena i powód bez przewijania.
  const briefEl = panel.querySelector(".sf-brief");
  // Zakładki pod planszą (telefon, pełna analiza): plansza i strzałki zostają na miejscu, zmienia się tylko treść pod nimi.
  function setTab(k) {
    if (panel.dataset.ptab === k) return;
    panel.dataset.ptab = k;
    panel.querySelectorAll("[data-ptab]").forEach((b) => { b.classList.toggle("on", b.dataset.ptab === k); b.setAttribute("aria-selected", String(b.dataset.ptab === k)); });
    if (!panel.classList.contains("full")) return;
    panel.scrollTop = 0;
    if (k === "chart" && chart.layout && chart.offsetWidth) window.Plotly.Plots.resize(chart);
    if (k === "list") showCurrent();
  }
  // Lista ruchów przewija się sama do bieżącego ruchu.
  function showCurrent() {
    const on = listEl.querySelector(`.mv[data-p="${cur}"]`);
    if (!on) { listEl.scrollTop = 0; return; }
    const top = on.offsetTop; // listEl ma position: relative
    if (top < listEl.scrollTop || top > listEl.scrollTop + listEl.clientHeight - 30) listEl.scrollTop = top - listEl.clientHeight / 2;
  }
  function setInfo(html) {
    info.innerHTML = html;
    const q = (s) => [...info.querySelectorAll(`:scope > ${s}`)];
    const heads = q(".sf-move"), head = heads.pop(), why = q(".sf-why")[0];
    const extra = why || heads.length ? null : q("div.muted:not(.sf-now)")[0];
    extra?.classList.add("in-brief"); // to zdanie jest już w skrócie, na telefonie nie powtarzamy go niżej
    const more = [...heads.map((x) => x.innerHTML), why ? why.innerHTML : extra?.innerHTML].filter(Boolean);
    briefEl.innerHTML = `<div class="b1">${head?.innerHTML || ""}${q(".sf-verdict")[0]?.outerHTML || ""}</div><div class="b2">${more.join(" · ")}</div>`;
  }
  const lineAt = (i) => (i < N ? r.plies[i].line : []) || [];
  function openVar(base, own = false) {
    const sans = own ? [] : lineAt(base).length ? lineAt(base) : bestSanAt(base) ? [bestSanAt(base)] : [];
    const c = new Chess(r.fens[base]), steps = [];
    for (const san of sans) { try { const m = c.move(san); steps.push({ san: m.san, from: m.from, to: m.to, fen: c.fen() }); } catch { break; } }
    if (steps.length && !own) steps[0].engineBest = true; // pierwszy ruch linii to najlepszy ruch silnika
    vr = { base, steps, n: steps.length ? 1 : 0 };
    sel = null;
    animate = true; update(); animate = false;
  }
  // Własny ruch zamiast zagranego (tryb „co by było, gdyby”): zaczynamy z pozycji przed ostatnim ruchem.
  const openTry = (base) => openVar(base, true);
  // „Co grozi?”: najlepsza odpowiedź rywala na błąd odgrywa się na planszy. Każda własna akcja zatrzymuje odgrywanie.
  function openPunish(base) {
    vr = { base, steps: [], n: 0, punish: true };
    const c = new Chess(r.fens[base]);
    for (const san of punishLine(r, base - 1)) { try { const m = c.move(san); vr.steps.push({ san: m.san, from: m.from, to: m.to, fen: c.fen() }); } catch { break; } }
    const my = vr, len = vr.steps.length;
    stepVar(1);
    const tick = (n) => setTimeout(() => {
      if (vr !== my || my.n !== n || n >= len || my.steps.length !== len || sel || drag || my.hints || !panel.isConnected) return;
      stepVar(n + 1); tick(n + 1);
    }, 1100);
    tick(1);
  }
  function stepVar(n) {
    if (!vr) return;
    if (n < 0 || n > vr.steps.length) return;
    animate = n === vr.n + 1; vr.n = n; sel = null; update(); animate = false;
  }
  // W hipotezie dolne przyciski zmieniają znaczenie: ⏮ → powrót do partii, ⏭ → podpowiedź, ◀ ▶ krokują po hipotetycznej linii.
  function setNavMode(on) {
    if (on && !panel.classList.contains("hypo-mode")) setTab("move"); // opis pomysłu jest w zakładce „Ruch”
    const first = panel.querySelector('[data-nav="first"]'), last = panel.querySelector('[data-nav="last"]');
    first.textContent = on ? "↩️" : "⏮"; first.title = on ? "Powrót do prawdziwej partii (Esc)" : "";
    first.setAttribute("aria-label", on ? "Powrót do prawdziwej partii" : "Początek");
    last.textContent = on ? "💡" : "⏭"; last.title = on ? "Podpowiedź: 3 najlepsze ruchy (P)" : "";
    last.setAttribute("aria-label", on ? "Podpowiedź" : "Koniec");
    first.classList.remove("dim"); last.classList.remove("dim");
    panel.classList.toggle("hypo-mode", on);
  }
  async function showHint() {
    if (!vr) return;
    const my = vr, n = vr.n, fen = posFen(n);
    if (vr.hints?.fen === fen) return;
    vr.hints = { fen, list: null };
    update();
    let list = [];
    try { list = await eng.evalTop(fen, ALT_DEPTH, 3); } catch { /* bez podpowiedzi */ }
    if (vr === my && my.hints?.fen === fen) { my.hints.list = list; update(); }
  }
  // Linia hipotezy na wykresie oceny (trzecia seria): ocena po kolejnych własnych ruchach.
  function syncHypoChart() {
    if (!chart.layout || !window.Plotly?.restyle) return;
    let xs = [], ys = [];
    if (vr) {
      const pts = [[vr.base, r.evals[vr.base]]];
      for (let j = 0; j < vr.steps.length; j++) { if (!vr.steps[j].ev) break; pts.push([vr.base + j + 1, vr.steps[j].ev.white]); }
      if (pts.length > 1) { xs = pts.map(([i]) => i / 2); ys = pts.map(([, v]) => Math.max(-6, Math.min(6, (mySign * v) / 100))); }
    }
    try { window.Plotly.restyle(chart, { x: [xs], y: [ys] }, [2]); } catch { /* wykres opcjonalny */ }
  }
  // Tryb „co by było, gdyby”: w hipotezie można samemu zagrać ruch (kliknięcie figury i pola albo przeciągnięcie).
  // Silnik ocenia go jak ruchy z partii i porównuje z najlepszym ruchem w tej pozycji.
  const ALT_DEPTH = Math.min(18, r.depth || 16);
  let sel = null;
  const posFen = (k) => (k ? vr.steps[k - 1].fen : r.fens[vr.base]);
  const whiteToMove = (k) => (vr.base + k) % 2 === 0;
  const baseEv = () => {
    const base = vr.base, ply = r.plies[base];
    const pv = ply?.line?.length ? ply.line : bestSanAt(base) ? [bestSanAt(base)] : [];
    return { fen: r.fens[base], white: r.evals[base], best: r.best?.[base] || null, pv, second: null };
  };
  async function ensureEv(k) {
    // Po ostatnim ruchu partii nie ma zapisanej analizy. Zapis nie ma też drugiego ruchu silnika (potrzebny do „!”), więc
    // dociągamy go jednym przeliczeniem, a ocenę i najlepszy ruch zostawiamy z analizy partii (te same co na liście ruchów).
    if (!k) {
      const b0 = (vr.b0 ||= await eng.evalFen(r.fens[vr.base], ALT_DEPTH).catch(() => null));
      return vr.base >= N ? b0 : { ...baseEv(), second: b0?.second ?? null };
    }
    const st = vr.steps[k - 1];
    st.ev ||= await eng.evalFen(st.fen, ALT_DEPTH);
    return st.ev;
  }
  // Ustawienie „Rywal gra sam” (domyślnie wyłączone, pamiętane w przeglądarce).
  const autoReply = () => { try { return localStorage.getItem("sfAutoReply") === "1"; } catch { return false; } };
  function setAutoReply(on) {
    try { localStorage.setItem("sfAutoReply", on ? "1" : "0"); } catch { /* bez zapisu też działa */ }
    // Włączone w trakcie: zagraj od razu już podpowiedziany ruch rywala.
    if (on && vr) { const st = vr.steps[vr.n - 1]; if (st?.own && st.suggest && vr.n === vr.steps.length) playSuggest(vr, st); else update(); } else update();
  }
  // Zagrywa podpowiedziany ruch rywala (step.suggest) jako krok hipotezy.
  async function playSuggest(my, step) {
    const n = my.steps.indexOf(step) + 1;
    if (vr !== my || !step.suggest || my.steps.length !== n || my.n !== n) return;
    const c2 = new Chess(step.fen);
    let m2;
    try { m2 = c2.move(step.suggest.san); } catch { return; }
    const reply = { san: m2.san, from: m2.from, to: m2.to, fen: c2.fen(), auto: true };
    my.steps.push(reply); my.n = n + 1; sel = null;
    animate = true; update(); animate = false;
    try { reply.ev = await eng.evalFen(reply.fen, ALT_DEPTH); } catch { /* zostaje ocena sprzed odpowiedzi */ }
    if (vr === my && my.steps.includes(reply)) update();
  }
  async function playOwn(from, to, promotion) {
    const my = vr, n = vr.n, c = new Chess(posFen(n));
    let mv;
    try { mv = c.move({ from, to, promotion }); } catch { return; }
    if (!mv) return;
    my.steps = my.steps.slice(0, n);
    const step = { san: mv.san, from: mv.from, to: mv.to, fen: c.fen(), own: true, pending: true };
    my.steps.push(step);
    my.n = n + 1; sel = null;
    animate = true; update(); animate = false;
    // Rywal: szybki ruch silnika (płytkie przeliczenie). Domyślnie tylko go zaznaczamy (strzałka + przycisk), żeby można było
    // zagrać inny ruch rywala; z włączoną opcją „Rywal gra sam” jest od razu grany.
    eng.quickMove(step.fen).catch(() => null).then(async (q) => {
      if (!q) return;
      if (vr !== my || my.steps[n] !== step || my.steps.length !== n + 1 || my.n !== n + 1) return;
      step.suggest = q;
      if (!autoReply()) { update(); return; }
      await new Promise((res) => setTimeout(res, 450));
      playSuggest(my, step);
    });
    try {
      const before = await ensureEv(n);
      const after = step.ev = await eng.evalFen(step.fen, ALT_DEPTH);
      step.before = before;
      // Kontekst jak w partii: poprzedni ruch rywala (odbicie, „Przeoczenie” po jego błędzie) i czy wciąż jesteśmy w teorii.
      const prevStep = n ? my.steps[n - 1] : null, prevPly = n ? null : r.plies[vr.base - 1];
      const prevKind = prevStep ? prevStep.judge?.kind : prevPly?.kind;
      const bookLine = r.plies.slice(0, vr.base).every((p) => p.kind === "book") && my.steps.slice(0, n).every((s) => eng.inBook(s.fen));
      step.judge = eng.judgeAlt({
        before, after, move: mv, moverWhite: whiteToMove(n), bookLine,
        prevFen: n ? posFen(n - 1) : vr.base ? r.fens[vr.base - 1] : null, prevSan: prevStep ? prevStep.san : prevPly?.san || null,
        prevOppError: ["mistake", "miss", "blunder", "mate"].includes(prevKind),
      });
    } catch { step.failed = true; }
    step.pending = false;
    if (vr === my && my.steps.includes(step)) update();
  }
  function updateVar() {
    if (drag?.active) { drag.pending = true; return; } // nie wymieniamy planszy pod trzymaną figurą
    const { base, steps, n } = vr, st = n ? steps[n - 1] : null;
    const fen = posFen(n), mover = whiteToMove(n);
    const own = st?.own ? st : st?.auto && steps[n - 2]?.own ? steps[n - 2] : null; // własny ruch, którego ocenę pokazujemy (też po automatycznej odpowiedzi rywala)
    const bk = st?.own ? st.judge?.kind : st?.engineBest ? "best" : null; // kategoria znaczka na planszy (paleta hipotezy)
    const arrows = [];
    if (st?.own && st.judge) {
      arrows.push({ from: st.from, to: st.to, color: ALT_ARROW });
      const bst = st.before.best;
      if (bst && !st.judge.isBest) arrows.push({ from: bst.slice(0, 2), to: bst.slice(2, 4), color: "#4a90d9" });
    }
    if (vr.punish && st && !st.own && !st.auto) arrows.push({ from: st.from, to: st.to, color: SUG_ARROW });
    const sug = st?.own && st.suggest && n === steps.length ? st.suggest : null; // podpowiedziany ruch rywala (jeszcze niezagrany)
    if (sug) arrows.push({ from: sug.uci.slice(0, 2), to: sug.uci.slice(2, 4), color: SUG_ARROW });
    const hints = vr.hints?.fen === fen ? vr.hints.list : null;
    if (hints && !(st?.own && st.judge)) hints.forEach((h, k) => arrows.push({ from: h.uci.slice(0, 2), to: h.uci.slice(2, 4), color: "#4a90d9", opacity: k ? 0.5 : 1 }));
    renderBoard(boardEl, {
      fen, flip, last: st ? [st.from, st.to] : null, lastColor: bk ? ALT_COLOR[bk] : "",
      anim: animate && st ? { from: st.from, to: st.to } : null, arrows,
      badge: bk ? { sq: st.to, html: altBadge(bk, "board") } : null,
    });
    boardEl.firstElementChild.classList.add("hypo");
    if (sel) {
      boardEl.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
      for (const m of new Chess(fen).moves({ square: sel, verbose: true })) boardEl.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt");
    }
    setNavMode(true);
    panel.querySelector('[data-nav="prev"].big').classList.toggle("dim", n === 0);
    panel.querySelector('[data-nav="next"]').classList.toggle("dim", n === steps.length);
    // Pasek oceny: ocena pozycji, w której jesteśmy (dla ruchów silnika bez własnej oceny zostaje ocena pozycji wyjściowej).
    const evNow = st?.ev ? st.ev.white : st?.auto ? steps[n - 2]?.ev?.white ?? r.evals[base] : r.evals[base];
    const fill = panel.querySelector(".evalbar .fill");
    fill.style.height = `${eng.winChance(evNow)}%`; fill.style.top = flip ? "0" : "auto"; fill.style.bottom = flip ? "auto" : "0";
    panel.querySelector(".evalbar span").textContent = barEv(evNow);
    panel.querySelector(".evalbar span").className = `${(evNow >= 0) !== flip ? "low" : "high"} ${evNow >= 0 ? "w" : "b"}`;

    let no = Math.floor(base / 2) + 1, w = base % 2 === 0, txt = "";
    steps.forEach((m, j) => {
      const num = w ? `${no}. ` : j === 0 ? `${no}… ` : "";
      txt += `<button class="var-mv${m.own ? " own" : ""}${j + 1 === n ? " on" : ""}" data-var="${j + 1}">${num}${esc(m.san)}${m.own && m.judge ? altBadge(m.judge.kind, "sm") : m.engineBest ? altBadge("best", "sm") : ""}</button> `;
      if (!w) no++;
      w = !w;
    });
    let html = "";
    if (own) {
      const jd = own.judge;
      if (own.pending) html = `<div class="sf-move alt-head">Twój pomysł: <b>${esc(own.san)}</b></div><div class="muted">Silnik liczy… (głębokość ${ALT_DEPTH})</div>`;
      else if (own.failed || !jd) html = `<div class="sf-move alt-head">Twój pomysł: <b>${esc(own.san)}</b></div><div class="muted">Nie udało się ocenić tego ruchu.</div>`;
      else {
        const k = KIND[jd.kind], bestSan = own.before.pv?.[0];
        const diff = jd.diffCp, dtxt = Math.abs(diff) < 10 ? "tak samo dobry jak najlepszy ruch" : `${diff > 0 ? "lepszy" : "gorszy"} o ${(Math.abs(diff) / 100).toFixed(1)} piona od najlepszego`;
        html = `<div class="sf-move alt-head">${altBadge(jd.kind)} <b>${esc(own.san)}</b> <span class="muted">twój pomysł</span></div>
          <div class="sf-verdict" style="--k:${ALT_COLOR[jd.kind]}"><b>${k.name}</b>${jd.drop >= 1 ? ` · −${Math.round(jd.drop)}% szans na wygraną` : ""}</div>
          ${whyText(jd.why) ? `<div class="sf-why">${esc(whyText(jd.why))}</div>` : ""}
          <div class="alt-cmp">Ocena po Twoim ruchu: <b>${ev4me(own.ev.white)}</b>${bestSan ? ` · najlepszy ruch: <b>${esc(bestSan)}</b> (${ev4me(own.before.white)})` : ""}</div>
          <div class="alt-cmp">Twój pomysł jest ${dtxt}.</div>`;
        const cont = own.ev.pv?.slice(0, 4);
        if (cont?.length) html += `<div class="muted">Najlepsza kontynuacja: <b>${esc(cont.join(" "))}</b></div>`;
        html += `<div class="legend"><span><i style="background:${ALT_ARROW}"></i>Twój pomysł</span>${own === st && st.suggest && n === steps.length ? `<span><i style="background:${SUG_ARROW}"></i>ruch rywala</span>` : ""}${jd.isBest ? "" : `<span><i style="background:#4a90d9"></i>najlepszy ruch silnika</span>`}</div>`;
      }
    } else if (vr.punish) {
      const err = r.plies[base - 1];
      html = `<div class="sf-move alt-head"><span>⚡ ${err.mine ? "Rywal karze" : "Możesz ukarać"} ${esc(err.san)}: <b>${esc(steps[0].san)}</b></span></div>${whyFull(err) ? `<div class="sf-why">${esc(whyFull(err))}</div>` : ""}`;
    } else {
      html = st?.engineBest
        ? `<div class="sf-move alt-head">${altBadge("best")} <b>${esc(st.san)}</b> <span class="muted">najlepszy ruch silnika</span></div><div class="sf-verdict" style="--k:${ALT_COLOR.best}"><b>Najlepszy ruch</b></div>`
        : `<div class="sf-move">${steps.length ? "Hipotetyczna linia silnika" : "Zagraj inaczej"}</div>`;
    }
    if (sug) html += `<div class="sug-row"><span class="sug-dot"></span>Rywal zagrałby: <button class="hint-mv sug" data-sug="1">${esc(sug.san)} ▶</button><span class="muted">albo zagraj inny ruch rywala</span></div>`;
    if (st?.auto) html = `<div class="sf-move alt-head auto">Rywal odpowiada: <b>${esc(st.san)}</b> <span class="muted">szybka odpowiedź silnika</span></div>` + html;
    if (vr.hints?.fen === fen) {
      const hl = vr.hints.list;
      html += `<div class="hint-box"><b>💡 Najlepsze ruchy w tej pozycji</b>${hl ? (hl.length ? hl.map((h) => `<button class="hint-mv" data-hint="${h.uci}">${esc(h.san)} <b>${ev4me(h.white)}</b></button>`).join("") : " brak ruchów") : ` <span class="muted">liczę…</span>`}</div>`;
    }
    html += `<label class="auto-toggle"><input type="checkbox" data-autoreply${autoReply() ? " checked" : ""}> 🤖 Rywal odpowiada sam</label>`;
    html += `<div class="var-line">${txt}</div><div class="muted">${st ? "Przesuń figurę, żeby grać dalej." : "Przesuń figurę, żeby sprawdzić swój ruch."} ↩️ partia, 💡 podpowiedź<span class="keys"> (skróty: Esc, P, ← →)</span>.</div>`;
    syncHypoChart();
    setInfo(html);
  }

  // Zegary obu stron w aktualnej pozycji (z komentarzy [%clk] albo zegarów Lichess) i czas ostatniego ruchu.
  const hasClocks = r.plies.some((p) => p.clk != null);
  function clockHtml(k) {
    if (!hasClocks) return "";
    let w = null, b = null;
    for (let j = 0; j < k; j++) { const c = r.plies[j].clk; if (c == null) continue; if (j % 2 === 0) w = c; else b = c; }
    const base = r.tcBase || Math.max(...r.plies.map((p) => p.clk ?? 0), 1);
    const mineW = g.color !== "b", mine = mineW ? w ?? r.tcBase : b ?? r.tcBase, opp = mineW ? b ?? r.tcBase : w ?? r.tcBase;
    const last = k > 0 ? r.plies[k - 1] : null;
    const row = (label, v, cls, mover) => {
      if (v == null) return "";
      const frac = Math.max(0, Math.min(1, v / base)), low = v < 15 || frac < 0.1;
      const sp = mover && last?.sp != null ? `<em title="Czas ostatniego ruchu">−${last.sp < 10 ? last.sp.toFixed(1) : Math.round(last.sp)} s</em>` : "";
      return `<div class="clk ${cls}${low ? " low" : ""}" title="${label}: ${fmtClock(v)} na zegarze"><span>${label}</span><b>${fmtClock(v)}</b>${sp}<i><u style="width:${Math.round(frac * 100)}%"></u></i></div>`;
    };
    return `<div class="sf-clk">${row("⏱ Ty", mine, "me", last?.mine)}${row("Rywal", opp, "opp", last && !last.mine)}</div>`;
  }

  function update() {
    if (drag?.active) { drag.pending = true; return; }
    if (vr) return updateVar();
    setNavMode(false); syncHypoChart();
    const last = cur ? r.plies[cur - 1] : null;
    // Zielona strzałka: ruch właśnie zagrany. Niebieska: ruch, który należało zagrać zamiast niego (z pozycji przed nim).
    const arrows = [];
    const instead = last && last.bestSan ? r.best?.[cur - 1] : null;
    if (last) arrows.push({ from: last.from, to: last.to, color: "#3aa655" });
    if (instead) arrows.push({ from: instead.slice(0, 2), to: instead.slice(2, 4), color: "#4a90d9" });

    renderBoard(boardEl, { fen: r.fens[cur], flip, anim: animate && last ? { from: last.from, to: last.to } : null, last: last ? [last.from, last.to] : null, lastColor: last && KIND[last.kind].list ? KIND[last.kind].color : "", arrows, badge: last ? { sq: last.to, html: badge(last.kind, "board") } : null });
    if (sel) {
      boardEl.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
      for (const m of new Chess(r.fens[cur]).moves({ square: sel, verbose: true })) boardEl.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt");
    }
    // Koniec partii widać na samej planszy (zwykły widok nie ma już opisu pod planszą).
    if (cur === N) boardEl.insertAdjacentHTML("beforeend", `<div class="sf-boardend ${g.result}">${END_ICON[g.result] || "🏁"} ${esc(endText(g))}</div>`);

    const ev = r.evals[cur];
    const white = eng.winChance(ev);
    const fill = panel.querySelector(".evalbar .fill");
    fill.style.height = `${white}%`;
    fill.style.top = flip ? "0" : "auto";
    fill.style.bottom = flip ? "auto" : "0";
    panel.querySelector(".evalbar span").textContent = barEv(ev);
    // Liczba stoi na końcu paska po stronie, która wygrywa; ciemna na białym, jasna na czarnym.
    panel.querySelector(".evalbar span").className = `${(ev >= 0) !== flip ? "low" : "high"} ${ev >= 0 ? "w" : "b"}`;

    let html = "";
    if (!last) html = `<div class="sf-move">Pozycja początkowa</div>`;
    else if (last.kind === "book") html = `<div class="sf-move">${badge("book")} <b>${esc(moveLabel(last, cur - 1))}</b> <span class="muted">${last.mine ? "Twój ruch" : "ruch rywala"}</span></div>
        <div class="sf-verdict" style="--k:${KIND.book.color}"><b>${KIND.book.name}</b>${r.opening ? ` · ${esc(r.opening.replace(/^[A-E]\d\d /, ""))}` : ""}</div>`;
    else {
      const k = KIND[last.kind];
      html = `<div class="sf-move">${badge(last.kind)} <b>${esc(moveLabel(last, cur - 1))}</b> <span class="muted">${last.mine ? "Twój ruch" : "ruch rywala"}</span></div>
        <div class="sf-verdict" style="--k:${k.color}"><b>${k.name}</b>${last.drop >= 1 ? ` · −${Math.round(last.drop)}% szans na wygraną` : ""}</div>
        ${last.kind === "mate" ? `<div class="sf-mate">♚ ${esc(whyText(last.why) || "Przeoczony mat")}${last.mine ? "" : " (rywal)"}</div>` : ""}
        ${whyFull(last) ? `<div class="sf-why">${esc(whyFull(last))}</div>` : ""}`;
      if (instead) html += `<div class="legend"><span><i style="background:#3aa655"></i>zagrany ruch</span><span><i style="background:#4a90d9"></i>${k.err ? "ruch, który należało zagrać" : "najlepszy ruch silnika"}</span></div>`;
    }
    if (cur === N) html = `<div class="sf-end ${g.result}">${END_ICON[g.result] || "🏁"} Koniec partii: <b>${esc(endText(g))}</b></div>` + html;
    html += `<div class="muted sf-now">Ocena: <b>${ev4me(ev)}</b>${bestSanAt(cur) ? ` · najlepsze teraz: <b>${esc(bestSanAt(cur))}</b>` : ""}</div>`;
    html += `<div class="sf-tryrow">${last && KIND[last.kind].err && punishLine(r, cur - 1).length ? `<button class="best-mini threat" data-nav="punish" data-base="${cur}" title="Odegraj na planszy najlepszą odpowiedź na ten błąd">⚡ ${last.mine ? "Co grozi?" : "Jak ukarać?"}</button>` : ""}${cur > 0 && r.plies[cur - 1].bestSan ? `<button class="best-mini" data-nav="var" data-base="${cur - 1}" title="Pokaż najlepszy ruch (niebieska strzałka) zamiast zagranego i kilka kolejnych">★ najlepszy ruch</button>` : ""}<button class="best-mini alt" data-nav="try" data-base="${Math.max(0, cur - 1)}" title="Zagraj własny ruch zamiast zagranego i zobacz, co na to silnik (H)">🧪 Zagraj inaczej</button>${clockHtml(cur)}</div>`;
    setInfo(html);

    listEl.querySelectorAll(".mv.on").forEach((b) => b.classList.remove("on"));
    const on = listEl.querySelector(`.mv[data-p="${cur}"]`);
    if (on) on.classList.add("on");
    showCurrent();
    if (chart.layout) window.Plotly.relayout(chart, { shapes: cursor() });
    const errBtn = panel.querySelector('[data-nav="err"]'), errNo = bad.findIndex(({ i }) => i + 1 === cur) + 1;
    errBtn.disabled = !bad.length;
    errBtn.textContent = !bad.length ? "Brak błędów" : errNo ? `Błąd ${errNo} z ${bad.length} ›` : "Następny błąd ›";
    // Na początku i na końcu partii strzałki w tę stronę są wyszarzone, żeby było widać, że dalej nic nie ma.
    panel.querySelectorAll('[data-nav="next"], [data-nav="last"]').forEach((b) => b.classList.toggle("dim", cur === N));
    panel.querySelectorAll('[data-nav="prev"].big, [data-nav="first"]').forEach((b) => b.classList.toggle("dim", cur === 0));
  }
  let selKind = null;
  function toggleKind(k) {
    selKind = selKind === k ? null : k;
    panel.querySelectorAll("tr.kr").forEach((tr) => tr.classList.toggle("on", tr.dataset.kind === selKind));
    panel.querySelectorAll(".mv").forEach((b) => b.classList.toggle("kh", !!selKind && r.plies[Number(b.dataset.p) - 1]?.kind === selKind));
    const box = panel.querySelector(".sf-kindhelp");
    box.classList.toggle("hidden", !selKind);
    if (selKind) box.innerHTML = `<div>${badge(selKind)} <b>${KIND[selKind].name}</b></div><div>${KIND_HELP[selKind]}</div><div class="muted">Ty: ${r.counts[selKind]} · rywal: ${r.countsOpp[selKind]}. Te ruchy są podświetlone na liście. Kliknij wiersz jeszcze raz, żeby wyłączyć.</div>`;
  }
  let animate = false;
  function go(i) { vr = null; sel = null; const n = Math.max(0, Math.min(N, i)); animate = n === cur + 1; cur = n; update(); animate = false; }
  function toggleFull(on = !panel.classList.contains("full")) {
    panel.classList.toggle("full", on);
    document.body.classList.toggle("noscroll", on);
    // Prawdziwy pełny ekran przeglądarki (jeśli dostępny; iPhone go nie ma dla zwykłych elementów, wtedy zostaje nakładka).
    try {
      if (on && !document.fullscreenElement) panel.requestFullscreen?.()?.catch(() => {});
      else if (!on && document.fullscreenElement) document.exitFullscreen();
    } catch { /* bez API pełnego ekranu */ }
    panel.querySelectorAll('.sf-tools [data-nav="full"]').forEach((b) => b.classList.toggle("on", on));
    if (on) panel.scrollTop = 0;
    if (chart.layout && on && chart.offsetWidth) window.Plotly.Plots.resize(chart);
  }
  panel._closeFull = () => toggleFull(false);
  panel._openFull = () => toggleFull(true);
  panel.onfullscreenchange = () => { if (!document.fullscreenElement && panel.classList.contains("full")) toggleFull(false); };

  // Własne ruchy w hipotezie: kliknięcie figury i pola albo przeciągnięcie figury na pole.
  let downSq = null;
  const sqOf = (x, y) => document.elementFromPoint(x, y)?.closest?.(".sq")?.dataset.sq || null;
  // Działa też w zwykłej analizie: przesunięcie figury od razu włącza hipotezę z tej pozycji.
  // Figurę można „podnieść” i przeciągnąć (podąża za kursorem lub palcem) albo kliknąć ją i kliknąć pole docelowe.
  const curFen = () => (vr ? posFen(vr.n) : r.fens[cur]);
  function endDrag() {
    if (!drag) return;
    drag.ghost?.remove();
    drag.pcEl?.classList.remove("lifted");
    boardEl.querySelector(".sq.drag-over")?.classList.remove("drag-over");
    const pend = drag.pending;
    drag = null;
    if (pend) update(); // odłożone odświeżenie planszy (np. po zakończeniu liczenia silnika w trakcie przeciągania)
  }
  function moveGhost(x, y) {
    const bd = boardEl.querySelector(".bd");
    if (!bd || !drag?.ghost) return;
    const rc = bd.getBoundingClientRect(), sz = rc.width / 8;
    drag.ghost.style.left = `${x - rc.left - sz / 2}px`;
    drag.ghost.style.top = `${y - rc.top - sz / 2}px`;
    const over = sqOf(x, y);
    boardEl.querySelector(".sq.drag-over")?.classList.remove("drag-over");
    if (over) boardEl.querySelector(`[data-sq="${over}"]`)?.classList.add("drag-over");
  }
  const playFrom = async (a, b) => {
    const fen = curFen(), c = new Chess(fen);
    let promo;
    if (c.moves({ square: a, verbose: true }).some((m) => m.to === b && m.promotion)) {
      sel = null; update();
      promo = await pickPromotion(boardEl, c.turn());
      if (!promo || curFen() !== fen) return;
    }
    if (!vr) openVar(cur, true);
    playOwn(a, b, promo);
  };
  // Figura jest „podniesiona” już w chwili wciśnięcia (jak na chess.com): idzie za kursorem lub palcem, a pola docelowe są zaznaczone.
  function liftPiece(x, y) {
    const sqEl = boardEl.querySelector(`[data-sq="${drag.from}"]`), pcEl = sqEl?.querySelector(".pc");
    if (!pcEl) { drag = null; return; }
    drag.active = true; drag.pcEl = pcEl;
    try { boardEl.setPointerCapture(drag.id); } catch { /* bez przechwytywania też działa */ }
    const ghost = document.createElement("div");
    ghost.className = pcEl.className + " drag-ghost";
    boardEl.querySelector(".bd").appendChild(ghost);
    drag.ghost = ghost;
    pcEl.classList.add("lifted");
    sqEl.classList.add("drag-from");
    for (const m of new Chess(curFen()).moves({ square: drag.from, verbose: true })) boardEl.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt");
    moveGhost(x, y);
  }
  boardEl.addEventListener("pointerdown", (e) => {
    endDrag();
    if (panel.classList.contains("training") || e.button > 0) { downSq = null; return; }
    downSq = sqOf(e.clientX, e.clientY);
    if (!downSq) return;
    const c = new Chess(curFen()), pc = c.get(downSq);
    if (pc && pc.color === c.turn()) { drag = { from: downSq, x: e.clientX, y: e.clientY, active: false, moved: false, id: e.pointerId }; liftPiece(e.clientX, e.clientY); }
  });
  boardEl.addEventListener("pointermove", (e) => {
    if (!drag?.active || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 5) drag.moved = true;
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
  });
  boardEl.addEventListener("pointercancel", () => { endDrag(); downSq = null; });
  boardEl.addEventListener("pointerup", (e) => {
    const wasDrag = drag?.moved ? drag : null; // bez przesunięcia to zwykłe kliknięcie (zaznaczenie figury)
    endDrag();
    if (!downSq || panel.classList.contains("training")) return;
    const from = downSq, to = sqOf(e.clientX, e.clientY);
    downSq = null;
    const c = new Chess(curFen());
    const legal = (a, b) => c.moves({ square: a, verbose: true }).some((m) => m.to === b);
    if (wasDrag) {
      if (to && to !== from && legal(from, to)) playFrom(from, to);
      else { sel = null; update(); }
      return;
    }
    if (!to || from !== to) return;
    if (sel && sel !== to && legal(sel, to)) return playFrom(sel, to);
    sel = c.get(to)?.color === c.turn() && sel !== to ? to : null;
    update();
  });
  panel.addEventListener("change", (e) => { if (e.target.matches?.("[data-autoreply]")) setAutoReply(e.target.checked); });
  panel.addEventListener("click", (e) => {
    const pt = e.target.closest("button[data-ptab]");
    if (pt) return setTab(pt.dataset.ptab);
    const kr = e.target.closest("tr[data-kind]");
    if (kr) return toggleKind(kr.dataset.kind);
    if (e.target.closest("[data-sug]") && vr) { const st = vr.steps[vr.n - 1]; if (st?.suggest) playSuggest(vr, st); return; }
    const hint = e.target.closest("[data-hint]")?.dataset.hint;
    if (hint && vr) return playOwn(hint.slice(0, 2), hint.slice(2, 4), hint[4]);
    const v = e.target.closest("[data-var]")?.dataset.var;
    if (v && vr) {
      if (v === "close") { vr = null; update(); }
      else if (v === "first") stepVar(0);
      else if (v === "prev") stepVar(vr.n - 1);
      else if (v === "next") stepVar(vr.n + 1);
      else stepVar(Number(v));
      return;
    }
    const b = e.target.closest("[data-nav], [data-p]");
    if (!b) return;
    if (b.dataset.nav === "var") return openVar(Number(b.dataset.base));
    if (b.dataset.nav === "punish") return openPunish(Number(b.dataset.base));
    if (b.dataset.nav === "try") return openTry(Number(b.dataset.base));
    if (b.dataset.p) return go(Number(b.dataset.p));
    const nav = b.dataset.nav;
    if (vr && ["first", "prev", "next", "last"].includes(nav)) {
      if (nav === "first") { vr = null; update(); } else if (nav === "last") showHint(); else stepVar(vr.n + (nav === "next" ? 1 : -1));
      return;
    }
    if (nav === "first") go(0);
    else if (nav === "prev") go(cur - 1);
    else if (nav === "next") go(cur + 1);
    else if (nav === "last") go(N);
    else if (nav === "flip") { flip = !flip; update(); }
    else if (nav === "full") toggleFull();
    else if (nav === "train") { vr = null; startTrainer(panel, trainingItems(r).map((x) => ({ ...x, r, g, flip })), { onExit: () => update(), check: checkAlt, onResult: saveResult, explain: whyFull }); panel.scrollTop = 0; }
    else if (nav === "err" && bad.length) { setTab("move"); go((bad.find(({ i }) => i + 1 > cur) || bad[0]).i + 1); }
  });
  panel.querySelectorAll(".sf-source [data-level]").forEach((b) => b.addEventListener("click", () => {
    const l = eng.LEVELS.find((x) => x.id === b.dataset.level);
    setSfLevel(l.id);
    // Słabszy poziom niż już policzony nic nie zmienia: zostawiamy dokładniejszą analizę, a wybór działa dla kolejnych partii.
    if (l.depth <= (r.depth || 12)) {
      panel.querySelectorAll(".sf-source [data-level]").forEach((x) => x.classList.toggle("pick", x === b && l.depth < (r.depth || 12)));
      updateRedo();
      if (l.depth < (r.depth || 12)) toast(`${l.name}: wybór dotyczy kolejnych partii. Żeby policzyć tę partię od nowa na tym poziomie, kliknij „Przeanalizuj ponownie”.`);
      return;
    }
    const wasFull = panel.classList.contains("full");
    if (wasFull) toggleFull(false);
    onDeeper(l.depth, wasFull);
  }));
  // „Przeanalizuj ponownie”: liczy tę partię od nowa i zastępuje zapis na wybranym poziomie (także niższym niż poprzedni).
  const redoBtn = panel.querySelector(".sf-redo");
  const updateRedo = () => { const l = sfLevel(eng); if (redoBtn) redoBtn.textContent = `↻ Przeanalizuj ponownie · ${l.name} (gł. ${l.depth})`; };
  updateRedo();
  redoBtn?.addEventListener("click", () => {
    const l = sfLevel(eng);
    const wasFull = panel.classList.contains("full");
    if (wasFull) toggleFull(false);
    onDeeper(l.depth, wasFull, true);
  });
  panel.tabIndex = 0;
  panel.addEventListener("keydown", (e) => {
    if (panel.classList.contains("training")) return;
    if (vr) {
      if (e.key === "p" || e.key === "P") showHint();
      else if (e.key === "h" || e.key === "H") { vr = null; update(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stepVar(vr.n - 1); } else if (e.key === "ArrowRight") { e.preventDefault(); stepVar(vr.n + 1); } else if (e.key === "Escape") { vr = null; update(); }
      return;
    }
    const map = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: N };
    if (e.key in map) { e.preventDefault(); go(map[e.key]); }
    else if (e.key === "h" || e.key === "H") openTry(Math.max(0, cur - 1));
    else if (e.key === "f" || e.key === "F") toggleFull();
    else if (e.key === "r" || e.key === "R") { flip = !flip; update(); }
    else if (e.key === "Escape" && panel.classList.contains("full")) toggleFull(false);
    else if (e.key === "j" || e.key === "J") { if (bad.length) go((bad.find(({ i }) => i + 1 > cur) || bad[0]).i + 1); }
    else if (e.key === "k" || e.key === "K") { const b = [...bad].reverse().find(({ i }) => i + 1 < cur) || bad[bad.length - 1]; if (b) go(b.i + 1); }
  });
  // Przesunięcie palcem po planszy zmienia ruch tylko w zwykłym podglądzie (nie w ćwiczeniach, hipotezie ani przy ciągnięciu figury).
  let tx = null;
  boardEl.addEventListener("touchstart", (e) => { tx = drag || vr || panel.classList.contains("training") ? null : e.touches[0].clientX; }, { passive: true });
  boardEl.addEventListener("touchend", (e) => {
    if (tx === null) return;
    const dx = e.changedTouches[0].clientX - tx;
    if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1));
    tx = null;
  });
  setTab("move");
  update();
  panel.focus({ preventScroll: true });
}

// ----- Kopia zapasowa (stopka strony)
const BACKUP_KEY = "backupState"; // { n: liczba analiz w ostatniej kopii, at: kiedy ją zrobiono albo odłożono }
const BACKUP_NEW = 20, BACKUP_DAYS = 14;
async function saveBackup() {
    const count = await cacheCount(analysisKey(""));
    const done = () => { store.set(BACKUP_KEY, JSON.stringify({ n: count, at: Date.now() })); document.querySelectorAll(".bk-remind").forEach((x) => x.remove()); };
    const data = makeBackup([...favSet()], await cacheEntries(analysisKey("")), (await cacheGet(PROGRESS_KEY)) || {});
    const n = Object.keys(data.analyses).length;
    const file = new File([JSON.stringify(data)], `chessstats-kopia-${new Date().toISOString().slice(0, 10)}.json`, { type: "application/json" });
    // Na telefonie (zwłaszcza w aplikacji z ekranu głównego) okno udostępniania działa pewniej niż pobieranie.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); done(); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    done();
    toast(`Zapisano kopię: analizy ${n}, ulubione ${data.favorites.length}.`);
}
// Przypomnienie we Wnioskach: gdy od ostatniej kopii przybyło sporo analiz.
async function backupReminder(el) {
  let last = {};
  try { last = JSON.parse(store.get(BACKUP_KEY, "{}")) || {}; } catch { /* uszkodzony zapis */ }
  const n = await cacheCount(analysisKey(""));
  if (n - (last.n || 0) < BACKUP_NEW || Date.now() - (last.at || 0) < BACKUP_DAYS * 86400000 || !el.isConnected) return;
  el.innerHTML = `<div class="info bk-remind">Analizy bez kopii zapasowej: ${n - (last.n || 0)}. Przeglądarka może kiedyś usunąć zapisane dane.
    <div class="tr-btns"><button type="button" data-bk="save">Zapisz kopię</button><button type="button" data-bk="later" class="link-btn">Nie teraz</button></div></div>`;
  el.querySelector("[data-bk=save]").addEventListener("click", saveBackup);
  el.querySelector("[data-bk=later]").addEventListener("click", () => { store.set(BACKUP_KEY, JSON.stringify({ n: last.n || 0, at: Date.now() })); el.innerHTML = ""; });
}
function initBackup() {
  $("#bk-save").addEventListener("click", saveBackup);
  $("#bk-load").addEventListener("click", () => $("#bk-file").click());
  $("#bk-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const r = await mergeBackup(JSON.parse(await f.text()), { favorites: [...favSet()], get: cacheGet, set: cacheSet });
      progressCache = null;
      store.set(FAV_KEY, JSON.stringify(r.favorites));
      toast(`Wczytano kopię: nowe analizy ${r.added}, nowe ulubione ${r.newFavorites}.`);
      if (state.data) renderTab();
    } catch (err) {
      toast(err instanceof SyntaxError ? "Nie udało się odczytać pliku." : err.message);
    }
  });
}

// ----- Analiza wielu partii
function batchBox(el, getList) {
  el.insertAdjacentHTML("beforeend", `<details class="card sf-batch">
    <summary>Analiza wielu partii naraz</summary>
    <div class="sf-batch-head">
      <div class="sf-batch-ctl"><label>Ostatnie <select id="b-n"><option>10</option><option selected>20</option><option>50</option><option>100</option></select> partii</label>
      <button id="b-go" class="primary">Analizuj</button></div></div>
    <div class="info small">Bierze partie z listy poniżej (z jej filtrami), od najnowszej.</div>
    <div id="b-prog"></div><div id="b-out"></div>
    <div class="info small">Partie już przeanalizowane są zapamiętane w przeglądarce, więc liczą się tylko nowe. Na telefonie jedna partia to kilka–kilkanaście sekund.</div>
  </details>`);
  const run = batchRunner($("#b-go"), $("#b-prog"), $("#b-out"), () => "Analizuj");
  $("#b-go").addEventListener("click", () => run(() => getList().slice(0, Number($("#b-n").value))));
}

// Wspólny przebieg analizy wielu partii: przycisk (start/przerwij), pasek postępu i wnioski w `out`.
// show(results): własny sposób pokazania wyników (bez niego: wnioski z samych tych partii).
function batchRunner(btn, prog, out, idleLabel, show) {
  let running = false;
  return async (getGames) => {
    const eng = await engine();
    if (running) { eng.cancelAnalysis(); return; }
    const games = getGames();
    if (!games.length) return;
    running = true;
    btn.dataset.running = "1";
    btn.textContent = "Przerwij";
    prog.innerHTML = `<div class="progress"><div class="bar"></div><span>Start…</span></div><div class="info small">Ekran nie zgaśnie do końca analizy. Możesz przerwać w każdej chwili, gotowe partie zostają zapisane.</div>`;
    const release = keepAwake();
    keepStorage();
    const bar = prog.querySelector(".bar"), lbl = prog.querySelector("span");
    const { results, cancelled } = await eng.analyzeMany(games, {
      onProgress: (gi, gt, d, t) => {
        bar.style.width = `${((gi + (t ? d / t : 0)) / gt) * 100}%`;
        lbl.textContent = t ? `Partia ${gi + 1} z ${gt} · pozycja ${d}/${t}` : `Gotowe ${gi} z ${gt}`;
      },
      onResult: (g, r) => markSf(g.link, r),
    }).finally(release);
    running = false;
    delete btn.dataset.running;
    btn.textContent = idleLabel();
    prog.innerHTML = cancelled ? `<div class="info small">Przerwano.${show ? "" : ` Pokazuję ${results.length} przeanalizowanych partii.`}</div>` : "";
    if (!results.length) return;
    if (show) await show(results);
    else renderBatch(out, results, eng);
  };
}

// Jednolity zestaw ikon liniowych (24 px, currentColor) zamiast emoji o różnych rozmiarach.
const C = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}"${fill ? ' fill="currentColor"' : ""}/>`;
const P = (d) => `<path d="${d}"/>`;
const INS_ICONS = {
  "🎯": C(12, 12, 9) + C(12, 12, 5) + C(12, 12, 1, 1),
  "⏱": C(12, 13, 8) + P("M12 9v4l2.5 2M10 2h4M12 2v3"),
  "♞": P("M7 21h11M9 21c0-5 1-7 3-9-3 0-5-2-5-4l4-5 1 2 4 2v5c0 4 2 5 2 9"),
  "⚪": C(12, 12, 8), "⚫": C(12, 12, 8, 1),
  "♚": P("M12 3v5M9.5 5.5h5M5 21h14l-1.5-9c-.3-2.5-2.5-4-5.5-4s-5.2 1.5-5.5 4z"),
  "🎁": '<rect x="3" y="8" width="18" height="4"/><rect x="5" y="12" width="14" height="9"/>' + P("M12 8v13M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0"),
  "⚡": P("M13 2 4 14h7l-1 8 9-12h-7z"),
  "⚖️": P("M12 3v18M5 21h14M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"),
  "🔄": P("M21 12a9 9 0 0 1-15 6.7L3 16M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M3 21v-5h5"),
  "🏁": P("M5 21V4M5 4h13l-2 4 2 4H5"),
  "📉": P("M22 17l-8.5-8.5-5 5L2 7M16 17h6v-6"),
  "🌀": P("M2 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0"),
  "🧊": P("M12 2v20M4 7l16 10M20 7 4 17"),
  "🎣": C(12, 12, 8) + P("M12 2v4M12 18v4M2 12h4M18 12h4"),
  "🧩": P("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 14l4 4M19 14l-4 4"),
  "💸": P("M3 17l6-6 4 4 8-8M15 7h6v6"),
  "👁": P("M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z") + C(12, 12, 2.8),
  "🚪": P("M5 21V4h10v17M3 21h18M12 12.5v.5M15 8h4v13"),
  "📖": P("M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5zM12 6v14.5"),
};
const insIcon = (e) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${INS_ICONS[e] || C(12, 12, 4, 1)}</svg>`;

// Wzorce jako zwarta lista wierszy w grupach: ikona, nazwa, liczba i mini-paski; opis po rozwinięciu.
function insightRows(pats, prev = []) {
  const prevBy = new Map(prev.map((x) => [x.label, x]));
  const trend = (x) => {
    const o = prevBy.get(x.label);
    if (x.m == null || o?.m == null) return "";
    const d = Math.round((x.m - o.m) * 100) / 100, big = Math.abs(d) >= (x.unit ? 0.1 : 3);
    if (!big) return "";
    return `<small class="trend ${d * x.up > 0 ? "good" : "bad"}" title="Zmiana względem poprzedniego miesiąca (${o.m}${x.unit ? "" : "%"} → ${x.m}${x.unit ? "" : "%"})">${d > 0 ? "▲" : "▼"} ${d > 0 ? "+" : ""}${d}${x.unit ? "" : " pp"}</small>`;
  };
  const bar = (b) => `<span class="ib"><i>${esc(b.l)}</i><span><u style="width:${Math.max(2, Math.min(100, b.v))}%"></u></span><b>${b.v}%</b></span>`;
  const stack = (st) => `<span class="istack" title="prowadzisz / równo / gorzej"><u style="width:${st[0]}%;background:var(--win)"></u><u style="width:${st[1]}%;background:var(--draw)"></u><u style="width:${st[2]}%;background:var(--loss)"></u></span>`;
  // W wierszu tylko nazwa i liczba. Paski są w opisie i tylko wtedy, gdy jest co porównać (jeden pasek powtarzałby liczbę).
  const row = (x) => `<details class="ins-row"><summary><span class="ii">${insIcon(x.icon)}</span><span class="il">${esc(x.label)}</span><span class="iv">${esc(x.val)}${trend(x)}</span>${x.stack ? stack(x.stack) : ""}</summary><div class="small">${x.bars?.length > 1 ? `<div class="ibs">${x.bars.map(bar).join("")}</div>` : ""}${esc(x.text)}${x.ex?.length ? `<div class="ins-ex">${x.ex.map((e) => `<button type="button" data-ex="${esc(e.game.link)}" data-ply="${e.i + 1}">vs ${esc(shortName(e.game.opp, 14))} · ${e.no}. ${esc(e.san)}</button>`).join("")}</div>` : ""}</div></details>`;
  return ["Błędy", "Ślepe plamy", "Czas do namysłu", "Przebieg", "Reakcje", "Debiuty"].map((g) => {
    const rows = pats.filter((x) => x.g === g);
    if (!rows.length) return "";
    // Ślepe plamy: od razu widać tylko pewne, reszta (różnice, które mogą być przypadkiem) jest zwinięta.
    const main = g === "Ślepe plamy" ? rows.filter((x) => x.spot) : rows, rest = rows.filter((x) => !main.includes(x));
    return `<div class="ins-group card"><h4>${g === "Debiuty" ? "Celność w debiutach" : g}</h4>${main.map(row).join("")}${rest.length
      ? `<details class="ins-rest"><summary>${main.length ? "Pozostałe rodzaje ruchów" : "Żadnej wyraźnej. Zobacz wszystkie rodzaje ruchów"}</summary>${rest.map(row).join("")}</details>` : ""}</div>`;
  }).join("");
}

// Błędy rażące razem z przeoczonymi matami (tak samo jak w tabeli faz).
const bigErrors = (res) => (res.blunders || 0) + (res.counts?.mate || 0);

// Celność wg debiutu (z analizy silnika): debiuty z co najmniej 3 partiami, od najsłabszego, najwyżej 6.
function openingRows(rs) {
  const by = new Map();
  for (const x of rs) {
    const k = x.game.group || "?";
    const e = by.get(k) || { n: 0, acc: 0, bl: 0, mi: 0, w: 0, d: 0, l: 0 };
    e.n++; e.acc += x.res.accuracy; e.bl += bigErrors(x.res); e.mi += x.res.mistakes || 0;
    e[{ W: "w", D: "d", L: "l" }[x.game.result]]++;
    by.set(k, e);
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  return [...by].filter(([, e]) => e.n >= 3).map(([k, e]) => ({ k, e, acc: r1(e.acc / e.n) }))
    .sort((a, b) => a.acc - b.acc).slice(0, 6)
    .map(({ k, e, acc }) => ({ icon: "📖", g: "Debiuty", label: tOpening(k, state.opLang), m: acc, up: 1, val: `${Math.round(acc)}%`, bars: [{ l: "celność", v: Math.round(acc) }],
      text: `${e.n} partii (W ${e.w} / R ${e.d} / P ${e.l}). Średnio na partię: ${r1(e.bl / e.n)} błędów rażących, ${r1(e.mi / e.n)} błędów. Debiuty z co najmniej 3 partiami, od najsłabszej celności.` }));
}

// Minimalna liczba Twoich ruchów, żeby partia liczyła się do analiz zbiorczych, i minimalna liczba partii poprzedniego miesiąca do trendu.
const MIN_OWN = 5, MIN_PREV = 5;
const MIN_STATS = 5; // od tylu partii pokazujemy średnie i wzorce
const enoughMoves = (x) => x.res.plies.filter((p) => p.mine).length >= MIN_OWN;

// Filtry analiz zbiorczych (zwarte chipy): partie z ruchem !! / ??, wynik, kolor, tempo. Puste grupy = bez ograniczeń.
const bFilter = { brilliant: false, blunder: false, res: new Set(), color: new Set(), mode: new Set() };
const bMine = (x, kind) => x.res.plies.some((p) => p.mine && p.kind === kind);
function bPass(x) {
  const f = bFilter, g = x.game;
  return (!f.brilliant || bMine(x, "brilliant")) && (!f.blunder || bMine(x, "blunder")) &&
    (!f.res.size || f.res.has(g.result)) && (!f.color.size || f.color.has(g.color)) && (!f.mode.size || f.mode.has(g.mode));
}
// month: widok „Twoja gra” we Wnioskach (liczba partii i ćwiczenia są tam w Skrócie, więc tu ich nie powtarzamy).
// spotResults: partie z dłuższego okresu, tylko do ślepych plam (w jednym miesiącu jest na nie za mało pozycji).
function renderBatch(out, results, eng, prevResults = [], spotResults = results, month = false) {
  out.innerHTML = "";
  const modes = [...new Set(results.map((x) => x.game.mode).filter(Boolean))];
  const chips = [["b:brilliant", "!!", "Tylko partie z Twoim genialnym ruchem (!!)"], ["b:blunder", "??", "Tylko partie z Twoim błędem rażącym (??)"],
    ["r:W", "W", "Wygrane"], ["r:D", "R", "Remisy"], ["r:L", "P", "Porażki"], ["c:w", "⚪", "Grane białymi"], ["c:b", "⚫", "Grane czarnymi"],
    ...(modes.length > 1 ? modes.map((m) => [`m:${m}`, m, `Tempo: ${m}`]) : [])];
  const isOn = (k) => { const [t, v] = k.split(":"); return t === "b" ? bFilter[v] : bFilter[{ r: "res", c: "color", m: "mode" }[t]].has(v); };
  const bar = document.createElement("details"), body = document.createElement("div");
  bar.className = "bf";
  bar.innerHTML = `<summary>${uiIcon("filter", 18)}<span></span></summary><div class="recent bf-bar"></div>`;
  bar.open = chips.some(([k]) => isOn(k));
  const draw = () => {
    const on = chips.filter(([k]) => isOn(k)).length;
    bar.querySelector("summary span").textContent = on ? `Filtr partii (${on})` : "Filtr partii";
    bar.lastElementChild.innerHTML = chips.map(([k, l, t]) => `<button type="button" data-k="${esc(k)}" title="${esc(t)}" class="${isOn(k) ? "on" : ""}" aria-pressed="${isOn(k)}">${esc(l)}</button>`).join("");
  };
  const paint = () => {
    const keep = results.filter(bPass), n = results.length;
    const prevF = prevResults.filter(bPass);
    renderBatchBody(body, keep, eng, prevF, spotResults.filter(bPass), month);
    if (keep.length < n) body.insertAdjacentHTML("afterbegin", `<div class="info small">Filtr: ${keep.length} z ${n} partii.</div>`);
  };
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    const [t, v] = b.dataset.k.split(":");
    if (t === "b") bFilter[v] = !bFilter[v];
    else { const set = bFilter[{ r: "res", c: "color", m: "mode" }[t]]; set.has(v) ? set.delete(v) : set.add(v); }
    draw(); paint();
  });
  out.append(bar, body);
  draw(); paint();
}
function renderBatchBody(out, results, eng, prevResults = [], spotResults = results, month = false) {
  out.innerHTML = "";
  // Przeanalizowane partie od razu pokazują celność na przyciskach i otwierają się z zapamiętanym wynikiem.
  results.forEach(({ game, res }) => game.link && markSf(game.link, res));
  // Partie, w których zrobiłeś mniej niż MIN_OWN ruchów (porzucone, szybkie poddania), nie mają sensownej celności: pomijamy je.
  const rs = results.filter(enoughMoves).sort((a, b) => a.game.endTs - b.game.endTs);
  const skipped = results.length - rs.length, n = rs.length;
  if (!n) { info(out, results.length ? `Brak partii z co najmniej ${MIN_OWN} Twoimi ruchami.` : "Żadna partia nie spełnia filtrów."); return; }
  if (n < MIN_STATS) {
    info(out, `Średnie, wykres i wzorce pokażę od ${MIN_STATS} przeanalizowanych partii (teraz: ${n}). Z mniejszej liczby wychodzą przypadkowe liczby.`);
    if (!month) trainAllBox(out, rs);
    out.insertAdjacentHTML("beforeend", "<h3>Przeanalizowane partie</h3>");
    return gamesTable(out, rs);
  }
  const avg = (f) => Math.round((rs.reduce((s, x) => s + f(x), 0) / n) * 10) / 10;
  out.insertAdjacentHTML("beforeend", `<div class="metrics${month ? " strip" : ""}">
    ${month ? "" : metric("Partie", n)}${metric("Średnia celność", `${avg((x) => x.res.accuracy)}%`, `rywale ${avg((x) => x.res.accuracyOpp)}%`)}
    ${metric(month ? "Rażące / partię" : "Błędy rażące / partię", avg((x) => bigErrors(x.res)), `rywale ${avg((x) => (x.res.countsOpp?.blunder || 0) + (x.res.countsOpp?.mate || 0))}`)}${metric("Błędy / partię", avg((x) => x.res.mistakes), `rywale ${avg((x) => (x.res.countsOpp?.mistake || 0) + (x.res.countsOpp?.miss || 0))}`)}</div>`);
  if (skipped) info(out, `Pominięto ${skipped} ${skipped === 1 ? "partię" : skipped < 5 ? "partie" : "partii"} z mniej niż ${MIN_OWN} Twoimi ruchami (porzucone lub szybko zakończone).`);

  // Celność w kolejnych partiach + średnia krocząca z 5.
  const acc = rs.map((x) => x.res.accuracy);
  const roll = acc.map((_, i) => { const w = acc.slice(Math.max(0, i - 4), i + 1); return Math.round((w.reduce((s, v) => s + v, 0) / w.length) * 10) / 10; });
  const resColor = { W: css("--win"), D: css("--draw"), L: css("--loss") };
  plot(chartBox(out, "Celność w kolejnych partiach"), [
    { type: "scatter", mode: "markers", name: "partia", x: rs.map((_, i) => i + 1), y: acc, marker: { color: rs.map((x) => resColor[x.game.result]), size: 8 }, text: rs.map((x) => `${x.game.day} vs ${x.game.opp}`), hovertemplate: "%{text}: %{y}%<extra></extra>" },
    { type: "scatter", mode: "lines", name: "średnia z 5", x: rs.map((_, i) => i + 1), y: roll, line: { color: css("--accent"), width: 2 } },
  ], { yaxis: { range: [Math.max(0, Math.floor((Math.min(...acc) - 5) / 10) * 10), 102], ticksuffix: "%" }, xaxis: { dtick: n > 20 ? 5 : 1 }, margin: { l: 44, r: 10, t: 36, b: 28 } });
  out.querySelector(".chart").classList.add("low");

  // Celność i błędy wg fazy.
  const ph = Object.fromEntries(PHASES.map(([k]) => [k, { acc: 0, moves: 0, blunder: 0, mistake: 0, inaccuracy: 0 }]));
  for (const { res } of rs) for (const p of res.plies) {
    if (!p.mine || !ph[p.phase]) continue;
    const e = ph[p.phase];
    e.moves++; e.acc += eng.plyAccuracy(p.drop);
    if (KIND[p.kind].err) e[p.kind === "miss" ? "mistake" : p.kind === "mate" ? "blunder" : p.kind]++;
  }
  const phases = PHASES.filter(([k]) => ph[k].moves);
  const phAcc = phases.map(([k]) => Math.round((ph[k].acc / ph[k].moves) * 10) / 10);
  const per100 = (k, kind) => Math.round((ph[k][kind] / ph[k].moves) * 1000) / 10;
  const vs = versusRivals(rs);
  // Rywale z tych samych partii mają podobny ranking, więc są naturalną normą dla Twojego poziomu.
  const gaps = phases.filter(([k]) => vs[k]?.real).map(([k]) => `${{ open: "w debiucie", middle: "w grze środkowej", end: "w końcówce" }[k]} grasz ${vs[k].diff > 0 ? "celniej" : "mniej celnie"} niż rywale (o ${String(Math.abs(Math.round(vs[k].diff * 10) / 10)).replace(".", ",")} pp)`);
  out.insertAdjacentHTML("beforeend", `<h3>Fazy partii: Ty i rywale</h3><p class="lead">${gaps.length ? `W tych samych partiach ${gaps.join(", ")}.` : "W żadnej fazie nie odstajesz wyraźnie od rywali z tych samych partii."}</p>`);
  table(out, [
    { key: "f", label: "Faza" }, { key: "a", label: "Ty", num: true, fmt: (v) => `${v}%` }, { key: "o", label: "Rywale", num: true, fmt: (v) => (v == null ? "–" : `${v}%`) },
    ...["blunder", "mistake", "inaccuracy"].map((kind) => ({ key: kind, label: KIND[kind].mark, num: true, fmt: (v) => String(v).replace(".", ",") })),
  ], phases.map(([k, l], i) => ({ f: l, a: phAcc[i], o: vs[k] ? Math.round(vs[k].opp * 10) / 10 : null, blunder: per100(k, "blunder"), mistake: per100(k, "mistake"), inaccuracy: per100(k, "inaccuracy") })));
  out.insertAdjacentHTML("beforeend", how(`${KIND.blunder.mark} ${KIND.mistake.mark} ${KIND.inaccuracy.mark} to błędy rażące, błędy i niedokładności na 100 Twoich ruchów w danej fazie. Debiut to ruchy 1–12, a końcówka: najwyżej 6 figur na planszy.`, "Co znaczą kolumny"));

  const allPats = (l) => [...patterns(l), ...thinking(l), ...openingRows(l)];
  const spots = blindSpots(spotResults.filter(enoughMoves));
  const pats = [...allPats(rs), ...spots];
  const prevSorted = prevResults.filter(enoughMoves).sort((a, b) => a.game.endTs - b.game.endTs);
  const prevPats = prevSorted.length >= MIN_PREV ? allPats(prevSorted) : [];
  if (pats.length) out.insertAdjacentHTML("beforeend", `<h3>Wzorce w Twojej grze</h3><p class="lead">Dotknij wiersza, żeby zobaczyć opis i przykłady.${prevPats.length ? " ▲▼ to zmiana od poprzedniego miesiąca, na zielono poprawa." : ""}</p>${insightRows(pats, prevPats)}`);

  out.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => {
    const g = [...rs, ...spotResults].find((x) => x.game.link === b.dataset.ex)?.game, group = b.closest(".ins-group");
    if (!g) return;
    if (group.nextElementSibling?.classList.contains("sf-panel")) group.nextElementSibling.remove();
    nextSfPly = Number(b.dataset.ply);
    nextSfFull = true; // opis ruchu i lepsza propozycja są widoczne w pełnej analizie
    openSfPanel(group, g);
    group.nextElementSibling.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  if (!month) trainAllBox(out, rs);

  out.insertAdjacentHTML("beforeend", `<h3>Najsłabsze partie</h3><p class="lead">Dotknij partii, żeby otworzyć ją na szachownicy.</p>`);
  gamesTable(out, rs);
}
// Najsłabsze partie (do 5) z celnością; klik otwiera szachownicę pod tabelą.
function gamesTable(out, rs) {
  const resName = RESULT_ICON;
  const worstGames = rs.slice().sort((a, b) => a.res.accuracy - b.res.accuracy).slice(0, 5);
  const wrap = document.createElement("div");
  out.appendChild(wrap);
  table(wrap, [
    { key: "day", label: "Data", nowrap: true, fmt: (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}` }, { key: "opp", label: "Rywal", fmt: (v) => shortName(v, 14) }, { key: "res", label: "Wynik" },
    { key: "acc", label: "Celność", num: true, fmt: (v) => `${v}%` }, { key: "bl", label: "??", num: true },
  ], worstGames.map((x) => ({ day: x.game.day, opp: x.game.opp, res: resName[x.game.result], acc: x.res.accuracy, bl: bigErrors(x.res), g: x.game })),
  { onRow: (row) => openSfPanel(wrap, row.g) });
}

// Ćwiczenie błędów: ocena ruchu innego niż wskazany przez silnik i zapis postępów.
async function checkAlt(x, fenAfter) {
  const eng = await engine(), sign = x.i % 2 === 0 ? 1 : -1;
  const e = await eng.evalFen(fenAfter, Math.max(12, Math.min(16, x.r.depth || 12)));
  return { ok: eng.isGoodAlt(sign * x.r.evals[x.i], sign * e.white), reply: e.pv[0] || null };
}
let progressCache = null; // zapis trzymamy też w pamięci: działa bez IndexedDB i nie gubi szybkich zapisów
const loadProgress = async () => (progressCache ||= (await cacheGet(PROGRESS_KEY).catch(() => null)) || {});
async function saveResult(x, clean) {
  const prog = await loadProgress(), k = posKey(x);
  prog[k] = record(prog[k], clean);
  await cacheSet(PROGRESS_KEY, prog);
}

// Ćwiczenie błędów ze wszystkich partii naraz (np. z miesiąca), seriami.
async function trainAllBox(out, rs, title = "") {
  const every = rs.flatMap(({ game, res }) => trainingItems(res).map((x) => ({ ...x, r: res, g: game, flip: game.color === "b" })));
  if (!every.length) return;
  const groups = motifGroups(every);
  let items = every, motif = "";
  const box = document.createElement("div");
  box.className = title ? "train-box card" : "train-box";
  const head = title ? `<h3>${esc(title)}</h3>` : "";
  out.appendChild(box);
  const prog = await loadProgress();
  const idle = () => {
    const { todo, known } = progressStats(items, prog);
    const chips = groups.length ? `<div class="recent bf-bar">${title ? "" : `<span class="recent-title">Ćwicz:</span>`}${[{ key: "", label: "Wszystko", items: every }, ...groups].map((x) => `<button type="button" data-m="${x.key}" class="${x.key === motif ? "on" : ""}" aria-pressed="${x.key === motif}">${esc(x.label)} ${x.items.length}</button>`).join("")}</div>` : "";
    box.innerHTML = `${head}${chips}<button type="button" class="primary train-all">🎯 ${todo ? motif ? "Ćwicz ten motyw" : title ? "Zacznij serię" : "Ćwicz błędy z tych partii" : "Ćwicz jeszcze raz"}</button>
      <div class="info small">${todo ? `Do przećwiczenia: ${todo}` : "Na dziś wszystko przećwiczone"} · umiesz: ${known} z ${items.length}. Rozwiązane pozycje wracają po kilku dniach.</div>`;
    box.querySelector(".train-all").addEventListener("click", series);
    box.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
      motif = b.dataset.m;
      items = groups.find((x) => x.key === motif)?.items || every;
      idle();
    }));
  };
  const series = () => {
    box.innerHTML = `<div class="sf-panel card"><div class="sf-main"><div class="sf-boardcol"><div class="sf-boardwrap"><div class="board"></div></div></div><div class="sf-side"><div class="sf-info"></div></div></div></div>`;
    startTrainer(box.firstElementChild, pickSeries(items, prog), {
      many: true, explain: whyFull, check: checkAlt, onResult: saveResult, onExit: idle, onNext: series, hasNext: () => progressStats(items, prog).todo > 0,
    });
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  idle();
}

const RESULT_ICON = { W: "🟢", L: "🔴", D: "⚪️" };
// Przycisk analizy na karcie partii: po analizie pokazuje celność.
function markSf(link, res) {
  document.querySelectorAll(`.gc-sf[data-link="${CSS.escape(link)}"]`).forEach((b) => {
    const acc = Math.round(res.accuracy), n = bigErrors(res); // błędy rażące razem z przeoczonymi matami
    b.classList.add("done");
    b.innerHTML = n ? `<b>${acc}%</b> · <b class="gc-err">${n} ??</b>` : `Celność <b>${acc}%</b>`;
    b.title = `Celność ${acc}%, błędy rażące: ${n}`;
    b.setAttribute("aria-label", b.title);
  });
}
const MODE_ICON = { Blitz: "⚡️", Rapid: "😴", Bullet: "💨" };

function tabAnalysis(el, games) {
  const preset = state.anaPreset || {};
  state.anaPreset = null;
  const groups = [...new Set(games.map((g) => g.group))].sort((a, b) => tOpening(a, state.opLang).localeCompare(tOpening(b, state.opLang)));
  el.insertAdjacentHTML("beforeend", `<div class="game-pick">
    <label class="gp-opp"><span>Rywal</span> <input id="a-opp" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Szukaj rywala"></label>
    <button type="button" id="a-filt" class="gp-toggle" aria-expanded="false" aria-controls="a-more-filters" aria-label="Filtry partii" title="Filtry partii">${uiIcon("filter")}<b class="hidden"></b></button>
    <div class="gp-more" id="a-more-filters">
    <label>Debiut <select id="a-group"><option value="">Wszystkie</option>${groups.map((g) => `<option value="${esc(g)}">${esc(tOpening(g, state.opLang))}</option>`).join("")}</select></label>
    <label>Wynik <select id="a-res"><option value="">Wszystkie</option><option value="W">Wygrane</option><option value="D">Remisy</option><option value="L">Przegrane</option></select></label>
    <label>Dzień <input type="date" id="a-day"></label>
    <label title="Filtr działa na partiach już przeanalizowanych Stockfishem (zapisanych w przeglądarce)">Analiza <select id="a-an"><option value="">Wszystkie</option><option value="fav">★ Ulubione</option><option value="any">Przeanalizowane</option><option value="brilliant">Z ruchem !!</option><option value="great">Z ruchem !</option><option value="blunder">Z błędem rażącym ??</option></select></label>
  </div></div>
  <div class="gp-count"><span id="a-count" class="muted"></span><button type="button" id="a-clear" class="link-btn hidden">Wyczyść filtry</button></div>
  <div id="a-list" class="game-list"></div>
  <button id="a-more" class="more hidden">Pokaż więcej</button>`);
  batchBox(el, () => list);
  if (preset.group) $("#a-group").value = preset.group;
  if (preset.opp) $("#a-opp").value = preset.opp;

  const PAGE = 25;
  let list = [], shown = 0;
  let only = preset.games || null; // partie z wybranej pozycji w drzewku debiutów
  const card = (g, i) => {
    const res = { W: ["Wygrana", "win"], D: ["Remis", "draw"], L: ["Porażka", "loss"] }[g.result];
    const year = g.day.slice(0, 4) === String(new Date().getFullYear()) ? "" : `.${g.day.slice(0, 4)}`; // rok tylko przy starszych partiach
    const time = `${g.day.slice(8, 10)}.${g.day.slice(5, 7)}${year}, ${String(g.hour).padStart(2, "0")}:${String(g.date.getMinutes()).padStart(2, "0")}`;
    return `<div class="game-card ${res[1]}">
      <div class="gc-main">
        <div class="gc-top">${favBtn(g)}<b class="gc-res">${res[0]}</b> <span class="gc-meta">${MODE_ICON[g.mode] || ""} ${g.mode} · ${g.color === "w" ? "⚪" : "⚫"} · ${g.moves} ruchów</span></div>
        <div class="gc-opp">vs <b>${esc(g.opp)}</b> (${g.oppElo}) · Ty: ${g.elo}</div>
        <div class="gc-open">${esc(tOpening(g.group, state.opLang))}${g.opening && g.opening !== g.group ? ` · <span class="muted">${esc(g.opening)}</span>` : ""}</div>
      </div>
      <div class="gc-actions">
        <span class="gc-when">${time}</span>
        ${g.link ? `<a class="gc-ico" href="${esc(g.link)}" target="_blank" rel="noopener" title="Otwórz na ${g.platform}" aria-label="Otwórz na ${g.platform}">${uiIcon(g.platform === "Lichess" ? "knight" : "pawn", 22)}</a>` : ""}
        ${g.platform === "Lichess" ? "" : `<button data-i="${i}" class="gc-ico gc-ana" title="Analiza na Lichess" aria-label="Analiza na Lichess">${uiIcon("knight", 22)}</button>`}
        ${g.link ? `<button data-i="${i}" data-link="${esc(g.link)}" class="gc-sf">Stockfish</button>` : ""}
      </div>
    </div>`;
  };
  const draw = () => {
    const page = list.slice(shown, shown + PAGE);
    $("#a-list").insertAdjacentHTML("beforeend", page.map((g, j) => card(g, shown + j)).join(""));
    // Partie przeanalizowane wcześniej: pokazujemy celność na przycisku.
    page.forEach(async (g) => {
      if (!g.link) return;
      const r = await savedAnalysis(g);
      if (r) markSf(g.link, r);
    });
    shown = Math.min(shown + PAGE, list.length);
    $("#a-more").classList.toggle("hidden", shown >= list.length);
  };
  let refillTok = 0;
  const refill = async () => {
    const tok = ++refillTok;
    const opp = $("#a-opp").value.trim().toLowerCase(), grp = $("#a-group").value, r = $("#a-res").value, day = $("#a-day").value, an = $("#a-an").value;
    let next = games.filter((g) => (!only || only.has(g)) && (!opp || g.opp.toLowerCase().includes(opp)) && (!grp || g.group === grp) && (!r || g.result === r)
      && (!day || g.day === day) && (!preset.color || !grp || g.color === preset.color)).slice().reverse();
    if (an === "fav") { const f = favSet(); next = next.filter((g) => g.link && f.has(g.link)); }
    else if (an) {
      // Tylko partie z zapisaną analizą; „!!”, „!” i „??” liczą się tylko dla Twoich ruchów.
      const saved = await Promise.all(next.map((g) => (g.link ? savedAnalysis(g).catch(() => null) : null)));
      if (tok !== refillTok) return;
      next = next.filter((_, i) => saved[i]?.plies && (an === "any" || saved[i].plies.some((p) => p.mine && p.kind === an)));
    }
    list = next;
    const active = [grp, r, day, an].filter(Boolean).length;
    $("#a-filt").classList.toggle("on", active > 0);
    $("#a-filt b").textContent = active; $("#a-filt b").classList.toggle("hidden", !active);
    $("#a-clear").classList.toggle("hidden", !active && !opp && !only);
    const noun = an === "fav" ? " ulubionych partii" : an ? " przeanalizowanych partii" : " partii";
    $("#a-count").textContent = list.length ? `${list.length}${noun}${only ? ` ${preset.label}` : ", od najnowszej"}.` : an === "fav" ? "Brak ulubionych partii. Kliknij ☆ przy partii, żeby ją zapisać." : an ? "Brak przeanalizowanych partii spełniających filtr. Przeanalizuj więcej partii." : "Brak partii dla podanych kryteriów.";
    $("#a-list").innerHTML = ""; shown = 0;
    draw();
  };
  ["#a-opp", "#a-group", "#a-res", "#a-day", "#a-an"].forEach((sel) => $(sel).addEventListener("input", () => { preset.color = null; refill(); }));
  $("#a-filt").addEventListener("click", () => {
    const open = $("#a-more-filters").classList.toggle("open");
    $("#a-filt").setAttribute("aria-expanded", String(open));
  });
  $("#a-clear").addEventListener("click", () => {
    ["#a-opp", "#a-group", "#a-res", "#a-day", "#a-an"].forEach((sel) => ($(sel).value = ""));
    preset.color = null; only = null;
    refill();
  });
  $("#a-more").addEventListener("click", draw);
  $("#a-list").addEventListener("click", async (e) => {
    const fav = e.target.closest(".fav-btn");
    if (fav) { const g = list.find((x) => x.link === fav.dataset.link); if (g) { toggleFav(g); if ($("#a-an").value === "fav" && !isFav(g)) fav.closest(".game-card")?.classList.add("unfav"); } return; }
    const sf = e.target.closest(".gc-sf");
    if (sf) return openSfPanel(sf.closest(".game-card"), list[Number(sf.dataset.i)]);
    const btn = e.target.closest(".gc-ana");
    if (!btn) return;
    const g = list[Number(btn.dataset.i)];
    btn.disabled = true; toast("Wysyłam partię na Lichess…");
    const url = await importToLichess(g.pgn);
    if (url) {
      btn.outerHTML = `<a href="${esc(url)}" target="_blank" rel="noopener" class="gc-ico ready" title="Otwórz analizę na Lichess" aria-label="Otwórz analizę na Lichess">${uiIcon("knight")}</a>`;
      window.open(url, "_blank", "noopener");
    } else {
      try { await navigator.clipboard.writeText(g.pgn); } catch { /* brak uprawnień */ }
      btn.outerHTML = `<a href="https://lichess.org/paste" target="_blank" rel="noopener" class="gc-ico ready" title="Wklej partię na Lichess" aria-label="Wklej partię na Lichess">${uiIcon("knight")}</a>`;
      toast("Zapis partii jest w schowku. Stuknij ikonę Lichess jeszcze raz i wklej go.");
    }
  });
  refill();
}

// ----- Porównanie
const names = () => [state.data.name, state.rival.name];

// Wnioski obu graczy obok siebie: sesje, siła rywala, wyniki na czas, szybkie poddania.
function tabCompareIns(el, g1, g2) {
  const [u1, u2] = names();
  const pair = (fn, order) => [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => winBar(fn(l), order, n, css(c)));
  plot(chartBox(el, "Win% wg numeru partii w sesji"), pair(sessionIndexWin, SESSION_ORDER), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "Win %" } }, xaxis: { type: "category", title: { text: "Która partia w sesji (przerwa > 2 h = nowa sesja)" } } });
  plot(chartBox(el, "Win% wg siły rywala"), pair(ratingDiffWin, DIFF_ORDER), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "Win %" } }, xaxis: { type: "category", title: { text: "Ranking rywala minus własny" } } });

  el.insertAdjacentHTML("beforeend", "<h3>Partie rozstrzygnięte na czas</h3>");
  const tr = (l) => timeResults(l);
  const rows = [];
  for (const [name, l] of [[u1, g1], [u2, g2]]) for (const r of tr(l)) rows.push({ ...r, who: name });
  table(el, [
    { key: "who", label: "Gracz", fmt: (v) => shortName(v, 14) }, { key: "mode", label: "Tryb" },
    { key: "lossPct", label: "Porażki na czas", num: true, nowrap: true, html: (r) => `${r.lossPct}% <span class="muted">(${r.lostOnTime}/${r.losses})</span>` },
    { key: "winPct", label: "Wygrane na czas", num: true, nowrap: true, html: (r) => `${r.winPct}% <span class="muted">(${r.wonOnTime}/${r.wins})</span>` },
  ], rows, { scroll: true });

  el.insertAdjacentHTML("beforeend", `<h3 title="Porażki przez poddanie albo porzucenie partii przed 20. ruchem">Szybkie poddania (przed 20. ruchem)</h3>`);
  const q1 = quickResigns(g1), q2 = quickResigns(g2);
  el.insertAdjacentHTML("beforeend", `<div class="metrics">${metric(u1, q1.n, `${q1.pct}% porażek`)}${metric(u2, q2.n, `${q2.pct}% porażek`)}</div>`);

  const o1 = new Map(opponents(g1).map((o) => [o.opp.toLowerCase(), o]));
  const common = opponents(g2).filter((o) => o1.has(o.opp.toLowerCase())).slice(0, 10);
  el.insertAdjacentHTML("beforeend", "<h3>Wspólni rywale</h3>");
  if (!common.length) return info(el, "Brak wspólnych rywali z co najmniej 3 partiami u obu graczy.");
  table(el, [
    { key: "opp", label: "Rywal" }, { key: "an", label: `Gry ${shortName(u1, 8)}`, num: true }, { key: "aw", label: "Win%", num: true, fmt: (v) => `${v}%` },
    { key: "bn", label: `Gry ${shortName(u2, 8)}`, num: true }, { key: "bw", label: "Win%", num: true, fmt: (v) => `${v}%` },
  ], common.map((o) => { const a = o1.get(o.opp.toLowerCase()); return { opp: o.opp, an: a.n, aw: a.winPct, bn: o.n, bw: o.winPct }; }), { scroll: true });
}

// Analiza partii wybranego gracza z porównania (Stockfish, Lichess).
function tabCompareAna(el, g1, g2) {
  const [u1, u2] = names();
  let who = state.cmpAnaWho === 2 ? 2 : 1;
  el.insertAdjacentHTML("beforeend", `<div class="seg" id="cana-who"><button data-w="1">${esc(shortName(u1, 18))}</button><button data-w="2">${esc(shortName(u2, 18))}</button></div><div id="cana-box"></div>`);
  const box = el.querySelector("#cana-box");
  const draw = () => {
    el.querySelectorAll("#cana-who button").forEach((b) => b.classList.toggle("on", Number(b.dataset.w) === who));
    box.innerHTML = "";
    const l = who === 1 ? g1 : g2;
    if (!l.length) return info(box, "Brak partii dla wybranych filtrów.");
    tabAnalysis(box, l);
  };
  el.querySelector("#cana-who").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    who = Number(b.dataset.w); state.cmpAnaWho = who; draw();
  });
  draw();
}

function tabCompareStats(el, g1, g2) {
  const [u1, u2] = names();
  const c1 = counts(g1), c2 = counts(g2);
  el.insertAdjacentHTML("beforeend", `<div class="metrics">
    ${metric("Partie", `${c1.n} / ${c2.n}`)}
    ${metric("Win%", `${pct(c1.W, c1.n)}% / ${pct(c2.W, c2.n)}%`)}
    ${metric("Remisy", `${pct(c1.D, c1.n)}% / ${pct(c2.D, c2.n)}%`)}
    ${metric("Porażki", `${pct(c1.L, c1.n)}% / ${pct(c2.L, c2.n)}%`)}
    ${metric("Czas gry", `${totalHours(g1)} h / ${totalHours(g2)} h`)}</div>`);

  const grid = document.createElement("div");
  grid.className = "grid3";
  el.appendChild(grid);
  for (const m of MODES.slice().reverse()) {
    const a = g1.filter((g) => g.mode === m), b = g2.filter((g) => g.mode === m);
    if (!a.length && !b.length) continue;
    const box = document.createElement("div");
    grid.appendChild(box);
    plot(chartBox(box, `ELO ${m}`), [[a, u1, "--p1"], [b, u2, "--p2"]].filter(([l]) => l.length).flatMap(([l, n, c]) => eloTraces(l, n, css(c))), eloLayout());
  }

  const grid2 = document.createElement("div");
  grid2.className = "grid2";
  el.appendChild(grid2);
  for (const [res, title] of [["W", "Jak wygrywają?"]]) {
    const box = document.createElement("div");
    grid2.appendChild(box);
    const traces = [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => {
      const r = reasonShares(l, res);
      return { type: "bar", name: n, x: r.items.map(([k]) => tReason(k)), y: r.items.map(([, v]) => Math.round((v / r.total) * 1000) / 10), text: r.items.map(([, v]) => `${Math.round((v / r.total) * 100)}%`), customdata: r.items.map(([, v]) => v), textposition: isNarrow() ? "none" : "outside", cliponaxis: false, hovertemplate: "%{x}: %{customdata} partii (%{y}%)<extra>%{fullData.name}</extra>", marker: { color: css(c) } };
    });
    plot(chartBox(box, title), traces, { barmode: "group", yaxis: { title: { text: "%" } } });
  }
}

function tabCompareHist(el, g1, g2) {
  const [u1, u2] = names();
  const b = activityBucket(mergeGames(g1, g2));
  const perDay = (l) => { const m = new Map(); l.forEach((g) => m.set(b.key(g), (m.get(b.key(g)) || 0) + 1)); return [...m].sort(); };
  plot(chartBox(el, `Porównanie aktywności (partie na ${b.label})`), [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => {
    const d = perDay(l);
    return { type: "bar", name: n, x: d.map(([k]) => k), y: d.map(([, v]) => v), marker: { color: css(c) } };
  }), { barmode: "group", xaxis: { type: "date", tickformat: b.label === "dzień" ? "%d.%m" : "%m.%Y" } });
  const per = (l) => { const m = new Map(); l.forEach((g) => m.set(g.month, (m.get(g.month) || 0) + 1)); return m; };
  const m1 = per(g1), m2 = per(g2);
  const months = [...new Set([...m1.keys(), ...m2.keys()])].sort().reverse();
  el.insertAdjacentHTML("beforeend", "<h3>Partie miesięcznie</h3>");
  table(el, [{ key: "month", label: "Miesiąc", nowrap: true, fmt: (m) => `${MONTHS_PL[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` }, { key: "a", label: shortName(u1), num: true }, { key: "b", label: shortName(u2), num: true }],
    months.map((month) => ({ month, a: m1.get(month) || 0, b: m2.get(month) || 0 })), { scroll: true });
}

function tabCompareTime(el, g1, g2) {
  const [u1, u2] = names();
  const pair = (keyFn, order, labelFn = (x) => x) => [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => {
    const t = winBar(groupWin(l, keyFn), order, n, css(c));
    return { ...t, x: t.x.map(labelFn) };
  });
  plot(chartBox(el, "Skuteczność wg godzin"), pair((g) => g.hour, Array.from({ length: 24 }, (_, i) => i)), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "Win %" } }, xaxis: { dtick: isNarrow() ? 3 : 1 } });
  plot(chartBox(el, "Skuteczność wg dni"), pair((g) => g.dow, [0, 1, 2, 3, 4, 5, 6], (d) => DAYS[d]), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "Win %" } }, xaxis: { categoryorder: "array", categoryarray: DAYS } });
  plot(chartBox(el, "Skuteczność wg długości partii"), pair((g) => lengthBin(g.moves), LENGTH_BINS), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "Win %" } }, xaxis: { type: "category", categoryorder: "array", categoryarray: LENGTH_BINS } });
  const p = [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => { const r = movePace(l); return { type: "scatter", mode: "lines+markers", name: n, x: r.map((x) => x.label), y: r.map((x) => x.avg), line: { color: css(c) } }; });
  if (p.some((t) => t.x.length)) plot(chartBox(el, "Tempo ruchu w trakcie partii"), p, { yaxis: { title: { text: "Śr. sekundy / ruch" } }, xaxis: { type: "category" } });
}

// Plan na rywala: w które wspólne linie wchodzić, czego unikać i co rywal gra najczęściej.
function rivalPlanBox(el, g1, g2) {
  const [, u2] = names();
  const box = document.createElement("section");
  box.className = "card focus plan";
  el.appendChild(box);
  const plans = ["w", "b"].map((c) => {
    const mine = habit(g1, c, [], movesOf);
    const facts = c === "w"
      ? [mine && habit(g2, "b", [mine.move], movesOf)].filter(Boolean).map((h) => `Na 1. ${mine.move} odpowiada najczęściej <b>${esc(h.move)}</b> (${h.pct}% z ${h.n}).`)
      : [habit(g2, "w", [], movesOf)].filter(Boolean).map((h) => `Białymi zaczyna najczęściej od <b>1. ${esc(h.move)}</b> (${h.pct}% z ${h.n}).`);
    return { c, facts, ...pickLines(sharedLines(g1, g2, c, movesOf)) };
  });
  const t = timeResults(g2)[0], q = quickResigns(g2), drop = sessionDrop(g2, SESSION_GAP), tips = [];
  if (t?.losses >= 10 && t.lossPct >= 25) tips.push(`${t.lossPct}% porażek ma na czas: komplikuj i pilnuj zegara.`);
  if (q.losses >= 10 && q.pct >= 25) tips.push(`${q.pct}% porażek to poddania przed 20. ruchem: warto cisnąć od początku.`);
  if (drop) tips.push(`Od ${drop.k}. partii z rzędu gra słabiej (${drop.winPct}% zamiast ${drop.beforePct}%): proś o rewanż.`);
  const draw = (eng) => {
    const name = (path) => { if (!eng) return null; const c = new Chess(), fens = [c.fen()]; try { for (const m of path) { c.move(m); fens.push(c.fen()); } } catch { return null; } return eng.openingName(fens); };
    const row = (x, good) => { const nm = name(x.path); return `<div class="fc"><span class="ii ${good ? "good" : "bad"}">${good ? "▲\uFE0E" : "▼\uFE0E"}</span><span><b>${esc(nm || fmtPath(x.path))}</b>${nm ? `<small>${esc(fmtPath(x.path))}</small>` : ""}<small>Ty ${x.me.score}% punktów (${plGames(x.me.n)}), ${esc(shortName(u2, 14))} ${x.opp.score}% (${plGames(x.opp.n)})</small></span></div>`; };
    box.innerHTML = `<h3>Plan na rywala: ${esc(shortName(u2, 18))}</h3>${plans.map((p) => `<h4>${p.c === "w" ? "⚪ Gdy grasz białymi" : "⚫ Gdy grasz czarnymi"}</h4>${p.facts.map((f) => `<div class="muted">${f}</div>`).join("")}${
      p.play.map((x) => row(x, true)).join("")}${p.avoid.map((x) => row(x, false)).join("")}${p.play.length || p.avoid.length ? "" : `<div class="muted">Za mało wspólnych linii z wyraźną różnicą.</div>`}`).join("")}
      ${tips.length ? `<h4>Słabości rywala</h4>${tips.map((x) => `<div>${esc(x)}</div>`).join("")}` : ""}
      <div class="muted fc-hint">▲ wypadasz tu lepiej niż zwykle, a rywal gorzej. ▼ odwrotnie, więc lepiej unikać. Liczą się linie, które obaj graliście co najmniej 4 razy: przy kilku partiach to tylko wskazówka.</div>`;
  };
  draw(null);
  engine().then((m) => { if (box.isConnected) draw(m); }).catch(() => { /* bez nazw też działa */ });
}

function tabCompareOpen(el, g1, g2) {
  const [u1, u2] = names();
  rivalPlanBox(el, g1, g2);
  el.insertAdjacentHTML("beforeend", `<div class="info">1 = <b style="color:var(--p1)">${esc(u1)}</b> · 2 = <b style="color:var(--p2)">${esc(u2)}</b> · % = skuteczność (win%)</div>`);
  const grid = document.createElement("div");
  grid.className = "grid2";
  el.appendChild(grid);
  for (const [c, label] of [["w", "⚪ Białe"], ["b", "⚫ Czarne"]]) {
    const box = document.createElement("div");
    grid.appendChild(box);
    box.insertAdjacentHTML("beforeend", `<h3>${label}</h3>`);
    const key = (g) => tOpening(g.group, state.opLang);
    const a = groupWin(g1.filter((g) => g.color === c), key), b = groupWin(g2.filter((g) => g.color === c), key);
    const rows = [...new Set([...a.keys(), ...b.keys()])].map((name) => ({
      name, an: a.get(name)?.n || 0, aw: a.get(name)?.winPct || 0, bn: b.get(name)?.n || 0, bw: b.get(name)?.winPct || 0,
    })).sort((x, y) => y.an + y.bn - (x.an + x.bn)).slice(0, 20);
    if (!rows.length) { info(box, "Brak partii"); continue; }
    table(box, [
      { key: "name", label: "Debiut" }, { key: "an", label: "Gry 1", num: true }, { key: "aw", label: "% 1", num: true, fmt: (v) => `${v}%` },
      { key: "bn", label: "Gry 2", num: true }, { key: "bw", label: "% 2", num: true, fmt: (v) => `${v}%` },
    ], rows);
  }
}

// Pojedynek (duelview.js): 1 na 1, kto lepszy i zmiany w czasie.
function tabCompareDuel(el, g1, g2) {
  const d = state.data, r = state.rival, f = state.filters;
  tabDuel(el, g1, g2, {
    me: { name: d.name, short: shortName(d.name), avatar: d.profile.avatar, games: d.games, platforms: d.platforms },
    opp: { name: r.name, short: shortName(r.name), avatar: r.avatar, games: r.games, user: r.user, plat: r.plat },
    filtered: g1.length !== d.games.length || !f.colors.length,
    esc, store, toast, plot, chartBox, css, isNarrow, plGames, insIcon, tReason, line50: LINE50,
    tOpening: (n) => tOpening(n, state.opLang), rerender: renderTab,
    openGames: (games, label) => { state.cmpAnaWho = 1; state.anaPreset = { games: new Set(games), label }; switchTab("cana"); },
  });
}

// ---------------------------------------------------------------- start
function setScope(scope) {
  state.scope = scope;
  document.querySelectorAll("#scope button").forEach((b) => b.classList.toggle("on", b.dataset.scope === scope));
  $("#p2-row").classList.toggle("hidden", scope === "single");
  $("#p2-nick").required = scope !== "single";
  $("#start-btn").textContent = { single: "Analizuj", merge: "Połącz i analizuj", compare: "Uruchom porównanie" }[scope];
  if (scope === "merge") $("#p2-plat").value = $("#p1-plat").value === "Lichess" ? "Chess.com" : "Lichess";
}

let wasNarrow = isNarrow();
window.addEventListener("resize", () => {
  if (isNarrow() !== wasNarrow) { wasNarrow = isNarrow(); renderTab(); }
});

async function init() {
  initBackup();
  $("#theme").value = store.get("theme", "chesscom");
  applyTheme($("#theme").value);
  $("#op-lang").value = state.opLang;
  $("#theme").addEventListener("change", (e) => applyTheme(e.target.value));
  $("#op-lang").addEventListener("change", (e) => { state.opLang = e.target.value; store.set("opLang", state.opLang); renderTab(); });

  document.querySelectorAll("#scope button").forEach((b) => b.addEventListener("click", () => setScope(b.dataset.scope)));
  $("#start-form").addEventListener("submit", startAnalysis);
  $("#refresh-btn").addEventListener("click", () => sync());
  $("#change-btn").addEventListener("click", changePlayer);
  $("#rival-form").addEventListener("submit", loadRival);
  document.querySelectorAll("#view [data-view]").forEach((b) => b.addEventListener("click", () => { state.view = b.dataset.view; state.tab = null; renderResults(); }));
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    switchTab(b.dataset.tab);
  });
  $("#rival-change").addEventListener("click", () => { state.rival = null; renderResults(); });
  ["#f-from", "#f-to"].forEach((s) => $(s).addEventListener("change", () => {
    document.querySelectorAll("#presets button").forEach((b) => b.classList.remove("on"));
    readFilters();
  }));
  $("#f-mode").addEventListener("change", () => readFilters());
  ["#f-h1", "#f-h2"].forEach((s) => {
    $(s).addEventListener("input", () => { $("#f-hours-label").textContent = `${Math.min($("#f-h1").value, $("#f-h2").value)}:00 – ${Math.max($("#f-h1").value, $("#f-h2").value)}:59`; });
    $(s).addEventListener("change", () => readFilters());
  });
  document.querySelectorAll("#presets button").forEach((b) => b.addEventListener("click", () => { setPreset(Number(b.dataset.days)); readFilters(); }));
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
  let verChecking = false;
  async function checkVersion() {
    if (!loadedVer || verChecking) return;
    verChecking = true;
    try {
      const html = await (await fetch("index.html", { cache: "no-store" })).text();
      const v = (html.match(/app\.js\?v=(\d+)/) || [])[1];
      if (v && v !== loadedVer) {
        if (document.querySelector(".sf-panel.full")) toast("Jest nowa wersja aplikacji. Zamknij analizę i odśwież stronę.");
        else location.reload();
      }
    } catch { /* offline */ }
    verChecking = false;
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkVersion(); });
  setTimeout(checkVersion, 4000);
  ["#f-white", "#f-black"].forEach((s) => $(s).addEventListener("click", () => { $(s).classList.toggle("on"); readFilters(); }));

  // Link z nickiem (?user=...&platform=...) od razu uruchamia analizę i działa jako zakładka.
  const q = new URLSearchParams(location.search);
  const scope = ["merge", "compare"].includes(q.get("mode")) && q.get("user2") ? q.get("mode") : "single";
  if (q.get("platform")) $("#p1-plat").value = q.get("platform") === "Lichess" ? "Lichess" : "Chess.com";
  setScope(scope);
  if (q.get("platform2")) $("#p2-plat").value = q.get("platform2") === "Lichess" ? "Lichess" : "Chess.com";
  if (q.get("user2")) $("#p2-nick").value = q.get("user2");
  const auto = $("#auto-latest");
  auto.checked = store.get("autoLatest", "1") !== "0";
  auto.addEventListener("change", () => { store.set("autoLatest", auto.checked ? "1" : "0"); latestSession = null; });
  skipLatest = q.get("latest") === "0";
  wantLatest = q.get("latest") === "1";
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
    } else if (rec && (await cachedPlayer(rec.user, rec.plat).catch(() => null))) {
      lastUser = rec.user;
      $("#p1-plat").value = rec.plat === "Lichess" ? "Lichess" : "Chess.com";
    }
  }
  if (lastUser) {
    $("#p1-nick").value = lastUser;
    startAnalysis(null, true);
  } else {
    wantLatest = false;
    if (!$("#p1-nick").value) $("#p1-nick").value = store.get("lastNick", "");
  }
  document.querySelector(".brand")?.addEventListener("click", () => { try { sessionStorage.setItem("noAutoStart", "1"); } catch { /* bez sessionStorage */ } });
  $("#p1-nick").addEventListener("change", (e) => store.set("lastNick", e.target.value.trim()));
}

// Powrót do aplikacji po dłuższej przerwie (np. po partii na Chess.com): nowe partie dociągają się same.
const RESYNC_MS = 20 * 1000;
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

// Ktoś już coś oglądał: bibliotekę wykresów wczytujemy w wolnej chwili, żeby pierwsze wykresy były od razu.
if (getRecent().length || new URLSearchParams(location.search).get("user")) {
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => ensurePlotly().catch(() => {}));
}

initSwipeTabs();
initToTop();
init();
initInstallPrompt();
disablePageZoom();
