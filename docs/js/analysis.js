// Analiza jednej partii: uruchomienie silnika, poziomy, pełnoekranowe okno oraz znaczki i opisy ruchów. Sam podgląd rysuje viewer.js.
import { isGameOpen, useSample, claimSample, openAccess } from "./access-view.js";
import { cacheGet, cacheSet, cacheDel, keepStorage } from "./api.js";
import { analysisKey, isStale } from "./rules.js";
import { marksFor } from "./marks.js";
import { state, esc, uiIcon } from "./ui.js";
import { keepAwake } from "./awake.js";
import { sfViewer } from "./viewer.js";
import { recapDue } from "./recap.js";
import { bigErrors } from "./batch.js";
import { renderBoard } from "./board.js";
import { openLayer } from "./layers.js";
import { guideClosed, guideDue, legendHtml, openGuide } from "./guide.js";
import { showTips } from "./tips.js";

export let engineMod = null;
export async function engine() {
  if (!engineMod) {
    engineMod = await import("./engine.js");
    engineMod.useCache(cacheGet, cacheSet, cacheDel);
  }
  return engineMod;
}

const sfKey = (g) => analysisKey(g.link);
// Zapisana analiza partii; zapis ze starszymi zasadami oceny przelicza engine.js (ładowany tylko wtedy).
// Po zmianie zasad czekają na to dziesiątki partii: idą po jednej, z przerwą na resztę strony, żeby nie blokować startu silnika.
let relabel = Promise.resolve();
export async function savedAnalysis(g) {
  const r = await cacheGet(sfKey(g));
  if (!isStale(r, g)) return r;
  const eng = await engine();
  const job = relabel.then(() => new Promise((next) => setTimeout(next, 0))).then(() => eng.cachedAnalysis(g));
  relabel = job.catch(() => {});
  return job;
}
// Sama celność z zapisu, bez przeliczania etykiet.
export const savedAccuracy = async (g) => (await cacheGet(sfKey(g)))?.accuracy;

// Znaczki, nazwy i kolory ocen: zestaw zależy od motywu (marks.js), podmienia go applyTheme.
export let { kind: KIND, icon: KIND_ICON } = marksFor("");
export function setMarks(theme) { ({ kind: KIND, icon: KIND_ICON } = marksFor(theme)); }
export const badge = (kind, cls = "") => `<span class="bdg k-${kind} ${cls}${KIND_ICON[kind] ? " ico" : ""}${KIND[kind].err ? " err" : ""}" style="--bc:${KIND[kind].color}" title="${KIND[kind].name}">${KIND_ICON[kind] || KIND[kind].mark}</span>`;
// Skrót oceny w tekście i nagłówkach: zwykle zapis szachowy (??), w motywach Autorski i Drewno ten sam znaczek co na planszy.
export const ownMarks = () => KIND_ICON !== marksFor("").icon;
export const markHtml = (kind) => (ownMarks() ? badge(kind, "sm") : KIND[kind].mark);
// Powód błędu (z engine.explainMove) po polsku.
const PIECE_PL = { 1: "pion", 2: "dwa pionki", 3: "figurę", 4: "figurę i pionka", 5: "wieżę", 6: "wieżę i pionka", 8: "wieżę i figurę", 9: "hetmana" };
export function whyText(w) {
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
export const whyFull = (p) => (p.mine === false
  ? [whyText(p.why).replace("Dopuszczony mat rywala", "Rywal dopuścił mata"), p.motif ? MOTIF_OPP[p.motif.side]?.[p.motif.pawn ? "pawn" : p.motif.code] : ""]
  : [whyText(p.why), motifText(p.motif)]).filter(Boolean).join(" · ");
export const isBadMove = (p) => p.mine && ["blunder", "mistake", "miss", "mate"].includes(p.kind);
export const moveLabel = (p, i) => `${p.no}.${i % 2 ? ".." : ""} ${p.san}`;

// Analiza to zawsze pełny ekran: karta (`anchor`) rośnie w okno, a po zamknięciu okno zwija się w to samo miejsce listy.
// shared: partia z cudzego linku, dostępna w każdej wersji.
export async function openSfPanel(anchor, g, shared = false) {
  if (!shared && !isGameOpen(g)) { state.nextSfDepth = null; state.nextSfPly = 0; return openAccess("Ta partia jest w pełnym dostępie"); }
  if (!shared) {
    const taken = await claimSample(g.link);
    if (taken && taken !== g.link && !isGameOpen(g)) return openAccess("Próbką dla tego nicku jest inna partia");
    useSample(g);
  }
  document.querySelectorAll(".sf-panel").forEach((p) => { if (p.classList.contains("closing")) removePanel(p); else p._dismiss?.(true); });
  const panel = document.createElement("div");
  panel.className = "sf-panel card full";
  panel.dataset.link = g.link;
  panel.tabIndex = -1;
  panel._anchor = anchor;
  const depth = state.nextSfDepth; state.nextSfDepth = null;
  if (state.nextSfPly) panel.dataset.ply = state.nextSfPly;
  state.nextSfPly = 0;
  document.body.appendChild(panel);
  document.body.classList.add("noscroll");
  // Okno pojawia się od razu (szkielet z planszą startową), silnik wczytuje się już w środku.
  panel.innerHTML = waitHtml(g);
  panel.focus({ preventScroll: true });
  panel.addEventListener("click", (e) => { if (e.target.closest(".sf-wait-close")) closePanel(panel); });
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel.querySelector(".sf-wait, .error")) closePanel(panel); });
  // _dismiss(true): od razu, bez animacji (otwiera się inne okno). „Wstecz”, ✕ i Escape zwijają okno w kartę.
  let instant = false;
  const dismiss = openLayer(() => (instant ? removePanel(panel) : collapse(panel)));
  panel._dismiss = (now = false) => { instant = now; dismiss(); };
  grow(panel, anchor);
  if (guideDue()) setTimeout(() => { if (panel.isConnected && !panel.classList.contains("closing")) openGuide(); }, 350); // pierwsza analiza: poradnik wypełnia czas liczenia
  // Przerwana wcześniej głębsza analiza ma pierwszeństwo przed szybką: kończymy ją, zamiast liczyć od nowa płycej.
  const part = depth ? await engine().then((e) => e.partialDepth(g)).catch(() => 0) : 0;
  if (!panel.isConnected) return;
  await runSf(panel, g, part > depth ? part : depth);
}

// Prostokąt karty jako przekształcenie całego ekranu; null, gdy karty nie widać.
function cardTransform(anchor) {
  const r = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
  if (!r || !r.width || r.bottom < 0 || r.top > innerHeight) return null;
  return `translate(${r.left}px, ${r.top}px) scale(${r.width / innerWidth}, ${r.height / innerHeight})`;
}
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const GROW = { duration: 250, easing: "cubic-bezier(.2, .7, .2, 1)" };
function grow(panel, anchor) {
  const from = cardTransform(anchor);
  if (!from || reducedMotion() || !panel.animate) return;
  panel.animate([{ transformOrigin: "0 0", transform: from, opacity: 0.4 }, { transformOrigin: "0 0", transform: "none", opacity: 1 }], GROW);
}

// Usunięcie okna bez animacji (także przerwanie trwającego liczenia).
function removePanel(panel) {
  if (panel.dataset.link.startsWith("share:")) document.dispatchEvent(new Event("zamknieta-partia"));
  panel._dismiss = null;
  panel._run = (panel._run || 0) + 1;
  if (panel.querySelector(".progress")) engineMod?.cancelAnalysis();
  panel._ctl?.abort();
  if (document.fullscreenElement === panel) document.exitFullscreen().catch(() => {});
  panel.remove();
  if (!document.querySelector(".sf-panel.full:not(.closing), .tr-full")) document.body.classList.remove("noscroll");
}

// Zamknięcie przez użytkownika: okno zwija się w kartę, z której się otworzyło.
export const closePanel = (panel) => panel._dismiss?.();
function collapse(panel) {
  if (!panel.isConnected || panel.classList.contains("closing")) return;
  panel.classList.add("closing");
  document.body.classList.remove("noscroll");
  const to = cardTransform(panel._anchor);
  if (!to || reducedMotion() || !panel.animate) return removePanel(panel);
  panel._run = (panel._run || 0) + 1;
  if (panel.querySelector(".progress")) engineMod?.cancelAnalysis();
  panel.animate([{ transformOrigin: "0 0", transform: "none", opacity: 1 }, { transformOrigin: "0 0", transform: to, opacity: 0.2 }], GROW).finished
    .catch(() => {}).then(() => removePanel(panel));
}

// Wybrany poziom analizy (Szybka / Standard / Głęboka) zapamiętujemy w przeglądarce.
const SF_LEVEL_KEY = "sfLevel2"; // nowy klucz: Szybka stała się domyślna, dawny wybór nie obowiązuje
export function sfLevel(eng) {
  let id = "fast";
  try { id = localStorage.getItem(SF_LEVEL_KEY) || id; } catch { /* bez pamięci przeglądarki */ }
  return eng.LEVELS.find((l) => l.id === id) || eng.LEVELS[0];
}

export function setSfLevel(id) { try { localStorage.setItem(SF_LEVEL_KEY, id); } catch { /* bez pamięci przeglądarki */ } }
export const levelPicker = (eng, depth) => `<div class="sf-levels" role="group" aria-label="Poziom analizy">${eng.LEVELS.map((l) =>
  `<button data-level="${l.id}" class="${l.depth === depth ? "on" : ""}" title="Głębokość ${l.depth}">${l.name}<small>gł. ${l.depth}</small></button>`).join("")}</div>`;

// depth: null = pokaż zapisaną analizę albo licz na wybranym poziomie; liczba = licz na tej głębokości.
// fresh: licz od nowa mimo zapisu; po anulowaniu wraca poprzednia analiza.
async function runSf(panel, g, depth = null, fresh = false) {
  const run = (panel._run = (panel._run || 0) + 1);
  const eng = await engine().catch(() => null);
  const target = depth || (eng ? sfLevel(eng).depth : 16);
  if (panel._run !== run || !panel.isConnected) return; // zamknięto, zanim silnik się wczytał
  const bar = `<div class="progress"><div class="bar"></div><span>Uruchamiam silnik…</span></div>
    <div class="sf-runbar">${eng ? levelPicker(eng, target) : ""}<button class="link-btn sf-cancel">Anuluj</button></div>`;
  panel.innerHTML = waitHtml(g, bar);
  panel.querySelector(".sf-cancel").addEventListener("click", () => eng?.cancelAnalysis());
  panel.querySelectorAll(".sf-levels [data-level]").forEach((b) => b.addEventListener("click", () => {
    const l = eng.LEVELS.find((x) => x.id === b.dataset.level);
    setSfLevel(l.id);
    if (l.depth !== target) runSf(panel, g, l.depth, fresh);
  }));
  let release = null;
  try {
    if (!eng) throw new Error("Nie udało się pobrać plików silnika. Sprawdź internet.");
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
    const counted = !saved && !!res; // policzona teraz, nie z zapisu
    if (!res) res = await eng.cachedAnalysis(g); // anulowano: wracamy do wcześniejszej analizy, jeśli jest
    if (panel._run !== run) return;
    if (!res) return closePanel(panel);
    const view = sfViewer(panel, g, res, eng, (d, again) => runSf(panel, g, d, again), () => closePanel(panel));
    if (!saved) { state.analysisRev++; document.dispatchEvent(new Event("do-powtorki")); }
    markSf(g.link, res);
    // Link albo lista błędów prowadzi do konkretnego ruchu: wtedy podsumowanie go nie zasłania.
    // Podsumowanie czeka, aż zamknie się poradnik.
    const due = !panel.dataset.ply && recapDue(g, res, counted);
    if (due) guideClosed().then(() => view.recap()).catch(() => {}); else guideClosed().then(() => showTips("viewer"));
  } catch (err) {
    panel.innerHTML = `${headHtml()}<div class="error">${esc(err.message || "Analiza się nie udała.")} <button class="link-btn sf-retry">Spróbuj ponownie</button></div>`;
    // Nieudanego pobrania modułu przeglądarka nie ponawia, więc bez silnika pomaga dopiero przeładowanie strony.
    panel.querySelector(".sf-retry").addEventListener("click", () => (eng ? runSf(panel, g, depth, fresh) : location.reload()));
  } finally { release?.(); }
}

// Szkielet pełnej analizy na czas liczenia: nagłówek, plansza z pozycji startowej, pasek postępu i nieaktywne strzałki.
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const headHtml = () => `<div class="sf-fullhead"><b class="ttl">Pełna analiza</b><div class="sf-headclk"></div><button type="button" class="sf-close sf-wait-close" aria-label="Zamknij pełną analizę">${uiIcon("zamknij")}</button></div>`;
function waitHtml(g, under = `<div class="progress"><div class="bar"></div><span>Uruchamiam silnik…</span></div>`) {
  const board = document.createElement("div");
  renderBoard(board, { fen: START_FEN, flip: g.color === "b" });
  return `${headHtml()}
    <div class="sf-wait"><div class="board">${board.innerHTML}</div>${under}
      <div class="sf-nav">${["poczatek", "wstecz", "dalej", "koniec"].map((x) => `<button type="button" disabled aria-hidden="true">${uiIcon(x)}</button>`).join("")}</div>${legendHtml()}</div>`;
}

// Przycisk analizy na karcie partii: po analizie pokazuje celność.
export function markSf(link, res) {
  document.querySelectorAll(`.gc-sf[data-link="${CSS.escape(link)}"]`).forEach((b) => {
    const acc = Math.round(res.accuracy), n = bigErrors(res); // poważne błędy razem z przeoczonymi matami
    b.classList.add("done");
    b.innerHTML = n ? `<b>${acc}%</b><b class="gc-err">${markHtml("blunder")}${n}</b>` : `<b>${acc}%</b>`;
    b.title = `Celność ${acc}%, poważne błędy: ${n}`;
    b.setAttribute("aria-label", b.title);
  });
}
