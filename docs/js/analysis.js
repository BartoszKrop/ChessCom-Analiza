// Analiza jednej partii: uruchomienie silnika, poziomy, panel pod kartą partii oraz znaczki i opisy ruchów. Sam podgląd rysuje viewer.js.
import { cacheGet, cacheSet, cacheDel, keepStorage } from "./api.js";
import { analysisKey, isStale } from "./rules.js";
import { marksFor } from "./marks.js";
import { endLatestSession } from "./session.js";
import { state, esc } from "./ui.js";
import { keepAwake } from "./awake.js";
import { sfViewer } from "./viewer.js";
import { bigErrors } from "./batch.js";
import { renderBoard } from "./board.js";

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
export async function savedAnalysis(g) {
  const r = await cacheGet(sfKey(g));
  return isStale(r, g) ? (await engine()).cachedAnalysis(g) : r;
}

// Znaczki, nazwy i kolory ocen: zestaw zależy od motywu (marks.js), podmienia go applyTheme.
export let { kind: KIND, icon: KIND_ICON } = marksFor("");
export function setMarks(theme) { ({ kind: KIND, icon: KIND_ICON } = marksFor(theme)); }
export const badge = (kind, cls = "") => `<span class="bdg ${cls}${KIND_ICON[kind] ? " ico" : ""}${KIND[kind].err ? " err" : ""}" style="--bc:${KIND[kind].color}" title="${KIND[kind].name}">${KIND_ICON[kind] || KIND[kind].mark}</span>`;
// Skrót oceny w tekście i nagłówkach: zwykle zapis szachowy (??), w motywie Autorski ten sam znaczek co na planszy.
export const ownMarks = () => KIND_ICON === marksFor("own").icon;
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

// Otwiera (albo zamyka) panel analizy zaraz pod `anchor`.
export async function openSfPanel(anchor, g) {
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
  const depth = state.nextSfDepth, full = state.nextSfFull; state.nextSfDepth = null; state.nextSfFull = false;
  if (state.nextSfPly) panel.dataset.ply = state.nextSfPly;
  state.nextSfPly = 0;
  // Pełny ekran pojawia się od razu (szkielet z planszą startową), silnik wczytuje się już w środku.
  if (full) { panel.classList.add("full"); document.body.classList.add("noscroll"); panel.innerHTML = waitHtml(g, panel); bindClose(panel); }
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
export function sfLevel(eng) {
  let id = "std";
  try { id = localStorage.getItem(SF_LEVEL_KEY) || id; } catch { /* bez pamięci przeglądarki */ }
  return eng.LEVELS.find((l) => l.id === id) || eng.LEVELS[1];
}

export function setSfLevel(id) { try { localStorage.setItem(SF_LEVEL_KEY, id); } catch { /* bez pamięci przeglądarki */ } }
export const levelPicker = (eng, depth) => `<div class="sf-levels" role="group" aria-label="Poziom analizy">${eng.LEVELS.map((l) =>
  `<button data-level="${l.id}" class="${l.depth === depth ? "on" : ""}" title="Głębokość ${l.depth}">${l.name}<small>gł. ${l.depth}</small></button>`).join("")}</div>`;

// depth: null = pokaż zapisaną analizę albo licz na wybranym poziomie; liczba = licz na tej głębokości.
// fresh: licz od nowa mimo zapisu; po anulowaniu wraca poprzednia analiza.
async function runSf(panel, g, depth = null, reopenFull = false, fresh = false) {
  const run = (panel._run = (panel._run || 0) + 1);
  const eng = await engine().catch(() => null);
  const target = depth || (eng ? sfLevel(eng).depth : 16);
  if (panel._run !== run || !panel.isConnected) return; // zamknięto, zanim silnik się wczytał
  const bar = `<div class="progress"><div class="bar"></div><span>Uruchamiam silnik…</span></div>
    <div class="sf-runbar">${eng ? levelPicker(eng, target) : ""}<button class="link-btn sf-cancel">Anuluj</button></div>`;
  if (panel.classList.contains("full")) { panel.innerHTML = waitHtml(g, panel, bar); bindClose(panel); } else panel.innerHTML = bar;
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
    if (!res) return dropPanel(panel);
    sfViewer(panel, g, res, eng, (d, full, again) => runSf(panel, g, d, full, again));
    if (reopenFull) panel._openFull?.();
    if (!saved) state.analysisRev++;
    markSf(g.link, res);
  } catch (err) {
    panel.classList.remove("full");
    document.body.classList.remove("noscroll");
    panel.innerHTML = `<div class="error">${esc(err.message || "Analiza się nie udała.")}</div>`;
  } finally { release?.(); }
}

// Szkielet pełnej analizy na czas liczenia: nagłówek, plansza z pozycji startowej, pasek postępu i nieaktywne strzałki.
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
function waitHtml(g, panel, under = `<div class="progress"><div class="bar"></div><span>Uruchamiam silnik…</span></div>`) {
  const board = document.createElement("div");
  renderBoard(board, { fen: START_FEN, flip: g.color === "b" });
  return `<div class="sf-fullhead"><b class="ttl">📊 Pełna analiza</b><div class="sf-headclk"></div><button type="button" class="sf-close sf-wait-close" aria-label="Zamknij pełną analizę">✕</button></div>
    <div class="sf-wait"><div class="board">${board.innerHTML}</div>${under}
      <div class="sf-nav">${["⏮", "◀", "▶", "⏭"].map((x) => `<button type="button" disabled>${x}</button>`).join("")}</div></div>`;
}
function dropPanel(panel) {
  panel._run = (panel._run || 0) + 1;
  panel.remove();
  document.body.classList.remove("noscroll");
}
function bindClose(panel) {
  panel.querySelector(".sf-wait-close")?.addEventListener("click", () => { engineMod?.cancelAnalysis(); dropPanel(panel); endLatestSession(); });
}

// Przycisk analizy na karcie partii: po analizie pokazuje celność.
export function markSf(link, res) {
  document.querySelectorAll(`.gc-sf[data-link="${CSS.escape(link)}"]`).forEach((b) => {
    const acc = Math.round(res.accuracy), n = bigErrors(res); // błędy rażące razem z przeoczonymi matami
    b.classList.add("done");
    b.innerHTML = n ? `<b>${acc}%</b> · <b class="gc-err">${n} ${markHtml("blunder")}</b>` : `Celność <b>${acc}%</b>`;
    b.title = `Celność ${acc}%, błędy rażące: ${n}`;
    b.setAttribute("aria-label", b.title);
  });
}
