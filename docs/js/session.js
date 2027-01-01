// Dane gracza na ekranie: wczytanie, dociąganie nowych partii, rywal, ostatnio wyszukiwani i filtry.
import { isGameOpen } from "./access-view.js";
import { knightLoader } from "./loader.js";
import { eloRun, eloValues } from "./polish.js";
import { store, $, esc, state, toast, plGames } from "./ui.js";
import { fetchPlayer, fetchLatest, checkNow, ApiError, PlayerNotFound, cachedPlayer } from "./api.js";
import { addLocalTime } from "./parse.js";
import { filterGames } from "./stats.js";
import { nextWait } from "./watch.js";
import { showResults, switchTab, renderResults, renderTab, renderSub } from "./shell.js";

export function getRecent() {
  try { return JSON.parse(store.get("recent", "[]")) || []; } catch { return []; }
}

function saveRecent(entry) {
  const id = (e) => [e.scope, e.user, e.plat, e.user2 || "", e.plat2 || ""].join("|").toLowerCase();
  const list = [entry, ...getRecent().filter((e) => id(e) !== id(entry))].slice(0, 6);
  store.set("recent", JSON.stringify(list));
}

export function renderRecent() {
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

function progressUI(el) {
  const bar = el.querySelector(".bar"), label = el.querySelector("span");
  el.classList.remove("hidden");
  return {
    update(done, total, text) { bar.style.width = `${total ? Math.min(100, (done / total) * 100) : 0}%`; label.textContent = text; },
    hide() { el.classList.add("hidden"); bar.style.width = "0"; },
  };
}

async function load(user, plat, progressEl, { onLatest, onFirst, stop } = {}) {
  let p = progressEl === "skoczek" ? knightLoader() : progressEl ? progressUI(progressEl) : { update() {}, hide() {} };
  p.update(0, 0, `Pobieranie ${user} (${plat})...`);
  try {
    const out = await fetchPlayer(user, plat, (d, t, txt) => p.update(d, t, txt), {
      stop,
      onLatest: onLatest && ((games) => { games.forEach(addLocalTime); onLatest(games); }),
      // Najnowsze partie już są: okno pobierania znika, a reszta historii dociąga się pod paskiem nad wynikami.
      onFirst: onFirst && ((part) => { part.games.forEach(addLocalTime); p.hide(); p = progressUI($("#progress2")); onFirst(part); }),
    });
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

export const mergeGames = (...lists) => lists.flat().sort((a, b) => a.endTs - b.endTs);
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
  state.checked = "";
  showResults();
  lastSync = Date.now();
}

// ?latest=1 w adresie: po wczytaniu od razu otwiera analizę ostatniej partii (karta w zakładce Analiza).
function openLatest() {
  if (!state.data?.games.length || state.view !== "my") return;
  state.latestSession = null;
  switchTab("ana");
  const btn = document.querySelector("#a-list .gc-sf");
  if (!btn || !isGameOpen(state.data.games.find((g) => g.link === btn.dataset.link))) return;
  state.nextSfDepth = 12; // płytki poziom („Szybka”) tylko dla tego otwarcia; zapisany w przeglądarce poziom się nie zmienia
  btn.click();
  state.latestSession = btn.dataset.link || "x";
}

// Zamknięcie ostatniej partii albo przejście do innej zakładki = następnym razem zwykły widok (zapamiętane w przeglądarce).
export function endLatestSession() {
  if (!state.latestSession) return;
  state.latestSession = null;
  store.set("autoLatest", "0");
  const c = document.querySelector("#auto-latest");
  if (c) c.checked = false;
}

export async function startAnalysis(e, auto = false) {
  e?.preventDefault();
  const btn = $("#start-btn");
  const n1 = $("#p1-nick").value.trim(), p1 = $("#p1-plat").value;
  const n2 = $("#p2-nick").value.trim(), p2 = $("#p2-plat").value;
  if (!n1 || (state.scope !== "single" && !n2)) return;
  // Domyślnie przy wejściu do aplikacji od razu otwieramy ostatnią partię; można to wyłączyć (pole w ustawieniach albo ?latest=0).
  const latest = auto && (state.wantLatest || ($("#auto-latest").checked && !state.skipLatest)); // tylko przy wejściu do aplikacji, nie po ręcznym kliknięciu
  state.wantLatest = false; state.skipLatest = false;
  btn.disabled = true;
  showError($("#start-error"), null);
  const srcs = state.scope === "single" ? [[n1, p1]] : [[n1, p1], [n2, p2]];
  try {
    // Gracz był już oglądany: od razu pokazujemy dane z pamięci, a nowe partie dociągamy w tle.
    const snaps = await Promise.all(srcs.map(([u, p]) => cachedPlayer(u, p)));
    if (snaps.every(Boolean)) {
      snaps.forEach((x) => x.games.forEach(addLocalTime));
      applyLoaded(snaps[0], snaps[1], [n1, p1], [n2, p2]);
      // Ostatnia partia otwiera się od razu z pamięci; gdy sieć dowiezie jeszcze nowszą, przeskakujemy na nią.
      if (latest) openLatest();
      // Nowsza partia zastępuje otwartą tylko, dopóki nikt nie zaczął jej oglądać.
      const before = state.latestSession, opened = Date.now();
      jumpToNew = latest ? () => { if (state.latestSession === before && lastTouch < opened && state.data?.games.at(-1)?.link !== before) { jumpToNew = null; openLatest(); } } : null;
      await sync({ silent: true });
      return;
    }
    if (state.scope === "single") {
      let data = null, full;
      const first = await new Promise((resolve, reject) => {
        full = load(n1, p1, "skoczek", { onFirst: resolve, stop: () => data && state.data !== data });
        full.then(resolve, reject);
      });
      applyLoaded(first, null, [n1, p1], [n2, p2]);
      data = state.data;
      if (latest) openLatest();
      jumpToNew = null;
      backfill(data, full);
      return;
    }
    const a = await load(n1, p1, "skoczek");
    const b = state.scope === "single" ? null : await load(n2, p2, "skoczek");
    applyLoaded(a, b, [n1, p1], [n2, p2]);
    if (latest) openLatest();
    jumpToNew = null;
    watchNew(state.data);
  } catch (err) {
    showError($("#start-error"), err);
  } finally {
    btn.disabled = false;
  }
}

// Nowy gracz: najnowsze partie są już na ekranie, a tu czekamy na całą historię. Do tego czasu sync() nie rusza drugi raz.
function backfill(data, full) {
  const btn = $("#refresh-btn");
  btn.disabled = true;
  const promise = full.then((all) => {
    if (state.data !== data) return;
    if (all.games.length !== data.games.length) {
      const oldMax = dataRange()[1];
      data.games = all.games;
      redraw(oldMax);
    }
    lastSync = Date.now();
    markChecked();
    watchNew(data);
  }, () => {
    if (state.data === data) showError($("#results-error"), "Nie udało się pobrać starszych partii. Odśwież, żeby dociągnąć resztę.");
  }).finally(() => { if (syncing?.promise === promise) { syncing = null; btn.disabled = false; } });
  syncing = { data, promise };
}

// Dokłada nowe partie do tych na ekranie; zwraca, ile ich było.
function addFresh(data, games) {
  if (state.data !== data) return 0;
  const had = new Set(data.games.map((g) => g.link)), fresh = games.filter((g) => g.link && !had.has(g.link));
  if (!fresh.length) return 0;
  const oldMax = dataRange()[1];
  data.games = mergeGames(data.games, fresh);
  markFresh(fresh);
  applyNewGames(fresh.length, oldMax);
  jumpToNew?.();
  return fresh.length;
}

// Pobiera nowe partie i odświeża widok. silent: w tle, bez paska postępu i bez komunikatu „brak nowych”.
let syncing = null; // { data, promise }: trwające pobieranie dla danego gracza
export function sync({ silent = false } = {}) {
  if (!state.data) return null;
  if (syncing?.data === state.data) return syncing.promise;
  if (!silent) showError($("#results-error"), null);
  const data = state.data, rival = state.rival;
  const prog = silent ? null : $("#progress2");
  const promise = (async () => {
    try {
      // Nowa partia trafia na ekran, gdy tylko przyjdzie bieżący miesiąc, bez czekania na resztę.
      let early = 0;
      const jobs = [...data.sources.map(([u, p]) => () => load(u, p, prog, { onLatest: (games) => { early += addFresh(data, games); if (state.data === data) markChecked(); } })),
        ...(rival ? [() => load(rival.user, rival.plat, prog)] : [])];
      const parts = [];
      if (silent) parts.push(...await Promise.all(jobs.map((job) => job()))); // konta naraz; z paskiem postępu po kolei
      else for (const job of jobs) parts.push(await job());
      const r = rival ? parts.pop().games : null;
      if (state.data !== data) return; // w międzyczasie wybrano innego gracza
      const before = data.games.length + (state.rival?.games.length || 0), oldMax = dataRange()[1];
      const had = new Set(data.games.map((g) => g.link));
      const all = mergeGames(...parts.map((x) => x.games)), links = new Set(all.map((g) => g.link));
      data.games = mergeGames(all, data.games.filter((g) => g.link && !links.has(g.link))); // partia, która już była na liście, nie znika
      markFresh(data.games.filter((g) => g.link && !had.has(g.link)));
      if (r && state.rival === rival) rival.games = r;
      const added = data.games.length + (state.rival?.games.length || 0) - before;
      if (added > 0 || (!silent && !early)) applyNewGames(added, oldMax);
      if (added > 0) jumpToNew?.();
      lastSync = Date.now();
      markChecked();
      watchNew(data);
    } catch (err) {
      if (state.data !== data) return;
      if (silent) toast("Słabe połączenie: próbuję dalej");
      else showError($("#results-error"), err);
      watchNew(data); // jedna nieudana próba nie kończy czekania na nową partię
    } finally {
      if (syncing?.promise === promise) syncing = null;
    }
  })();
  syncing = { data, promise };
  return promise;
}

export let lastSync = 0;

const hhmm = (d = new Date()) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
function markChecked() { state.checked = hhmm(); renderSub(); }

// Przycisk „Odśwież”: pyta Chess.com od razu i niezależnie od tego, co dzieje się w tle, a na końcu mówi, co znalazł.
let checking = null;
export function refreshNow() {
  const data = state.data;
  if (!data || checking?.data === data) return checking?.promise;
  const btn = $("#refresh-btn"), users = watched(data);
  btn.classList.add("busy"); btn.setAttribute("aria-busy", "true");
  state.checking = true; renderSub();
  showError($("#results-error"), null);
  const promise = (async () => {
    try {
      if (!users.length) { await sync(); return; } // samo Lichess: oddaje partie od razu
      const got = await Promise.all(users.map(([u]) => checkNow(u)));
      if (state.data !== data) return;
      const games = got.flatMap((x) => x.games);
      games.forEach(addLocalTime);
      const added = addFresh(data, games);
      markChecked();
      if (!added) {
        const newest = data.games.findLast?.((g) => g.platform === "Chess.com") || data.games.at(-1);
        const last = Math.max(...got.map((x) => x.last));
        toast(last > newest.endTs + 60 ? `Partii z ${hhmm(new Date(last * 1000))} Chess.com jeszcze nie udostępnił. Sprawdzam dalej` : `Nic nowego. Ostatnia: ${newest.opp}, ${hhmm(newest.date)}`, 5000);
      }
      sync({ silent: true }); // reszta w tle: drugie konto, rywal, zapis w pamięci
    } catch (err) {
      if (state.data === data) { showError($("#results-error"), err); watchNew(data); }
    } finally {
      if (checking?.promise === promise) checking = null;
      state.checking = false;
      btn.classList.remove("busy"); btn.removeAttribute("aria-busy");
      renderSub();
    }
  })();
  checking = { data, promise };
  return promise;
}

// Chess.com publikuje partię z opóźnieniem (od kilku sekund do kilku minut), więc po każdym pobraniu pytamy jeszcze
// jakiś czas o sam bieżący miesiąc. Lichess oddaje partie od razu. Ukryta aplikacja nie pyta; powrót zaczyna od nowa.
export let lastTouch = 0;
let watchTimer = 0, jumpToNew = null;
for (const t of ["pointerdown", "keydown"]) document.addEventListener(t, () => { lastTouch = Date.now(); }, { capture: true, passive: true });
const watched = (data) => data.sources.filter(([, p]) => p !== "Lichess");
function watchNew(data, tries = 0) {
  clearTimeout(watchTimer);
  const wait = nextWait(tries);
  if (wait == null || !watched(data).length) return;
  watchTimer = setTimeout(async () => {
    if (state.data !== data || document.visibilityState !== "visible") return;
    if (!syncing) {
      try {
        const games = (await Promise.all(watched(data).map(([u]) => fetchLatest(u)))).flat();
        if (state.data !== data) return;
        games.forEach(addLocalTime);
        addFresh(data, games);
        markChecked();
      } catch { /* słaby zasięg: następna próba za chwilę */ }
    }
    if (state.data === data) watchNew(data, tries + 1);
  }, wait);
}

// Świeżo dociągnięte partie mają przez chwilę ramkę i podpis „nowa”.
let freshTimer = 0;
function markFresh(games) {
  if (!games.length) return;
  state.freshLinks = new Set(games.map((g) => g.link));
  state.freshIn = new Set(state.freshLinks); // wejście na listę odgrywa się raz
  clearTimeout(freshTimer);
  freshTimer = setTimeout(() => {
    state.freshLinks = new Set();
    document.querySelectorAll(".game-card.fresh").forEach((c) => { c.classList.remove("fresh"); c.querySelector(".gc-new")?.remove(); });
  }, 6000);
}

// Po dociągnięciu partii: przesuwamy zakres dat (gdy wybrany jest gotowy okres) i rysujemy widok od nowa.
// Otwarta analiza leży nad stroną, więc przerysowanie jej nie rusza.
function redraw(oldMax, elo = null) {
  const preset = document.querySelector("#presets button.on");
  if (preset.dataset.days !== "own") setPreset(Number(preset.dataset.days));
  else if (oldMax && $("#f-to").value === oldMax) $("#f-to").value = dataRange()[1]; // własny zakres kończył się na ostatnim dniu: nowa partia ma się w nim zmieścić
  readFilters(false);
  const y = scrollY;
  renderResults();
  if (elo) eloRun(elo);
  scrollTo(0, y); // przerysowanie nie może przenosić w inne miejsce listy
}

function applyNewGames(added, oldMax) {
  redraw(oldMax, added > 0 ? eloValues() : null);
  if (added > 0) toast(added === 1 ? `Nowa partia${state.freshLinks.size === 1 ? `: ${{ W: "wygrana", D: "remis", L: "porażka" }[state.data.games.find((g) => state.freshLinks.has(g.link))?.result] || ""}` : ""}` : `Nowe partie: ${added}`);
  else toast(watched(state.data).length ? "Brak nowych partii. Sprawdzam dalej" : "Brak nowych partii");
}

export async function loadRival(e) {
  e.preventDefault();
  const user = $("#rival-nick").value.trim(), plat = $("#rival-plat").value;
  if (!user) return;
  showError($("#results-error"), null);
  try {
    const r = await load(user, plat, "skoczek");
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

export function changePlayer() {
  state.data = null; state.rival = null; state.tab = null;
  history.replaceState(null, "", location.pathname);
  $("#results").classList.add("hidden");
  $("#start").classList.remove("hidden");
  renderRecent();
}

function dataRange() {
  const all = [...state.data.games, ...(state.rival?.games || [])];
  let min = "", max = "";
  for (const g of all) { if (!min || g.day < min) min = g.day; if (!max || g.day > max) max = g.day; }
  return [min, max];
}

// Zaznaczony okres; pola dat widać tylko przy własnym zakresie („own”).
export function markPreset(days) {
  document.querySelectorAll("#presets button").forEach((b) => { const on = b.dataset.days === String(days); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  $("#f-dates").classList.toggle("hidden", days !== "own");
}

export function setPreset(days) {
  const [min, max] = dataRange();
  let from = min;
  if (days > 0) {
    const d = new Date(`${max}T12:00:00`); d.setDate(d.getDate() - days + 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    from = k > min ? k : min;
  }
  $("#f-from").value = from; $("#f-to").value = max;
  markPreset(days);
}

// Grupy przycisków w filtrach: w każdej zaznaczony jest dokładnie jeden.
export const pickChip = (group, v) => document.querySelectorAll(`#${group} button`).forEach((b) => { b.classList.toggle("on", b.dataset.v === v); b.setAttribute("aria-pressed", b.dataset.v === v); });
const chip = (group) => document.querySelector(`#${group} button.on`);

export function resetFilters() {
  setPreset(0);
  for (const g of ["f-mode", "f-color", "f-hours"]) pickChip(g, "");
  readFilters(false);
}

export function readFilters(render = true) {
  const f = state.filters;
  f.from = $("#f-from").value; f.to = $("#f-to").value; f.mode = chip("f-mode").dataset.v;
  const color = chip("f-color").dataset.v, hours = chip("f-hours").dataset.v;
  f.colors = color ? [color] : ["w", "b"];
  [f.hourMin, f.hourMax] = hours ? hours.split("-").map(Number) : [0, 23];

  // Krótkie podsumowanie widoczne przy zwiniętym panelu.
  const [min, max] = dataRange();
  const parts = [];
  const preset = document.querySelector("#presets button.on");
  const day = (d) => d.replace(/^\d\d(\d\d)-(\d\d)-(\d\d)$/, "$3.$2.$1");
  if (Number(preset.dataset.days)) parts.push(preset.textContent);
  else if (f.from !== min || f.to !== max) parts.push([f.from !== min && f.from && `od ${day(f.from)}`, f.to !== max && f.to && `do ${day(f.to)}`].filter(Boolean).join(" ") || "bez dat");
  if (f.mode) parts.push(f.mode);
  if (color) parts.push(color === "w" ? "białe" : "czarne");
  if (hours) parts.push(chip("f-hours").querySelector("span").textContent.toLowerCase());
  $("#filter-summary").textContent = parts.length ? `· ${parts.join(" · ")}` : "";
  $("#filters").classList.toggle("active", parts.length > 0);
  $("#f-reset").classList.toggle("hidden", !parts.length);
  const n = filterGames(state.data.games, f).length;
  $("#f-done").textContent = n ? `Pokaż ${plGames(n)}` : "Brak partii dla tych filtrów";
  if (render) renderTab();
}

export function setScope(scope) {
  state.scope = scope;
  document.querySelectorAll("#scope button").forEach((b) => b.classList.toggle("on", b.dataset.scope === scope));
  $("#p2-row").classList.toggle("hidden", scope === "single");
  $("#p2-nick").required = scope !== "single";
  $("#start-btn").textContent = { single: "Pokaż moje partie", merge: "Połącz konta", compare: "Porównaj" }[scope];
  $("#p2-nick").placeholder = scope === "compare" ? "Nick rywala" : "Nick drugiego konta";
  if (scope === "merge") $("#p2-plat").value = $("#p1-plat").value === "Lichess" ? "Chess.com" : "Lichess";
}
