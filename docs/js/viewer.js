// Podgląd przeanalizowanej partii: zwykły widok, pełna analiza, wykres, lista ruchów i hipoteza „Zagraj inaczej”.
import { KIND_ICON, KIND, badge, engineMod, isBadMove, moveLabel, levelPicker, whyText, whyFull, setSfLevel, sfLevel } from "./analysis.js";
import { tReason, tOpening } from "./i18n.js";
import { favBtn, esc, toast, uiIcon, state, num } from "./ui.js";
import { plainNick } from "./share.js";
import { shareCard } from "./share-card.js";
import { chartBox, css, plot } from "./charts.js";
import { Chess } from "../vendor/chess.js";
import { outcome, severe } from "./punish.js";
import { punishLine, trainingItems, startTrainer } from "./trainer.js";
import { renderBoard, pickPromotion } from "./board.js";
import { timeSpent, quizOf } from "./game-story.js";
import { openRecap } from "./recap.js";
import { openGuide } from "./guide.js";
import { showTips } from "./tips.js";
import { openReplay } from "./replay.js";
import { myNick, openShareSheet, send, shareUrl } from "./share-sheet.js";
import { checkAlt, explore, saveResult, trainMark, readyItems, checkingText } from "./training.js";

// Własne pomysły (tryb „co by było, gdyby”): ta sama skala ocen, ale w fioletach i różach, żeby nie mylić ich z ruchami z partii.
const ALT_COLOR = {
  brilliant: "#8f6bf5", great: "#a07cf6", best: "#b08cf7", excellent: "#c09df5", good: "#cdb0f2", book: "#cdb0f2",
  inaccuracy: "#f2a6d4", mistake: "#ee86c2", miss: "#e864ac", blunder: "#d93d92",
};
const altBadge = (kind, cls = "") => `<span class="bdg alt ${cls}${KIND_ICON[kind] ? " ico" : ""}${KIND[kind].err ? " err" : ""}" style="--bc:${ALT_COLOR[kind]}" title="Twój pomysł: ${KIND[kind].name.toLowerCase()}">${KIND_ICON[kind] || KIND[kind].mark}</span>`;
const SUG_ARROW = "#e0903a"; // strzałka podpowiedzianego ruchu rywala
const ALT_ARROW = "#a07cf6";
// Zegar: m:ss (od godziny h:mm:ss), poniżej 10 s z dziesiątą części.
const fmtClock = (s) => {
  if (s == null) return "";
  if (s < 10) return `${s.toFixed(1)} s`;
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
// Koniec partii: wynik z Twojej perspektywy i sposób (mat, poddanie, czas...).
const END_ICON = { W: uiIcon("trofeum", 18), D: uiIcon("remis", 18), L: uiIcon("flaga", 18) };
// W cudzej partii (z linku) zamiast „Ty” i „Rywal” stoją nicki.
const names = (g) => (g.shared ? { me: g.me, opp: g.opp } : { me: "Ty", opp: "Rywal" });
const endText = (g) => {
  const res = g.shared ? (g.result === "D" ? "Remis" : `Wygrał ${g.result === "W" ? g.me : g.opp}`)
    : { W: "Wygrana", D: "Remis", L: "Porażka" }[g.result] || "Koniec";
  const how = g.reason ? tReason(g.reason).toLowerCase() : "";
  return how && how !== res.toLowerCase() ? `${res} · ${how}` : res;
};
export const PHASES = [["open", "Debiut"], ["middle", "Gra środkowa"], ["end", "Końcówka"]];
export const fmtEval = (v) => {
  if (Math.abs(v) > 9000) return `${v < 0 ? "−" : ""}M${Math.max(1, Math.round((10000 - Math.abs(v)) / 10))}`;
  const x = Math.abs(v / 100).toFixed(1);
  return v > 0 ? `+${x}` : v < 0 ? `−${x}` : "0.0";
};

// Tabela ocen ruchów: Ty kontra rywal, jak podsumowanie partii na Chess.com.
// Co oznacza każda ocena ruchu (pokazywane po kliknięciu w wiersz podsumowania).
const KIND_HELP = {
  brilliant: "Materiał oddany z wyboru, po którym masz wyraźną przewagę. To najlepszy albo prawie najlepszy ruch, bez niego partia nie byłaby jeszcze wygrana, a figura nie była i tak stracona.",
  great: "Jedyny dobry ruch w pozycji, wyraźne wykorzystanie błędu rywala albo skuteczne widełki, wyraźnie lepsze od innych ruchów. Inne ruchy byłyby wyraźnie słabsze.",
  best: "Ruch, który wybrał silnik (nie tracisz nic).",
  excellent: "Prawie tak dobry jak najlepszy: strata poniżej 2% szans na wygraną.",
  good: "Ruch w porządku, który traci mniej niż 5% szans na wygraną.",
  book: "Ruch z teorii debiutowej (baza debiutów Lichess). Nie liczy się do błędów ani do pochwał, chyba że to wyraźny błąd, np. znana pułapka.",
  inaccuracy: "Ruch słabszy od najlepszego: strata 5–10% szans na wygraną.",
  mistake: "Wyraźnie pogarsza pozycję: strata 10–20% szans na wygraną.",
  miss: "Błąd zagrany tuż po błędzie rywala, czyli przegapiona okazja na wykorzystanie jego pomyłki.",
  blunder: "Ciężki błąd: strata co najmniej 20% szans na wygraną, często materiał albo mat.",
  mate: "Miałeś mata (w kilku ruchach), a zagrany ruch go odpuścił. Liczony osobno, nawet gdy przewaga i tak zostaje.",
};
// Gdzie uciekł czas: słupek na każdy Twój ruch, czerwony to długi namysł bez stawki.
export function timeBox(r, g) {
  const t = g.shared ? null : timeSpent(r);
  if (!t) return "";
  const max = Math.max(...t.items.map((x) => x.sp), 1);
  return `<div class="tm-box"><h4>Gdzie uciekł czas</h4><p>${esc(t.text)}</p>
    <div class="tm-bars">${t.items.map((x) => `<button type="button" data-tm="${x.i + 1}" class="${x.free ? "free" : x.long ? "long" : ""}" title="${x.no}. ${esc(x.san)}: ${Math.round(x.sp)} s" aria-label="${x.no}. ${esc(x.san)}, ${Math.round(x.sp)} s"><i style="height:${Math.max(3, (x.sp / max) * 100)}%"></i></button>`).join("")}</div>
    <div class="tm-leg"><span>${t.items.some((x) => x.free) ? '<i class="free"></i>zbędny namysł' : ""}${t.items.some((x) => x.long && !x.free) ? '<i class="long"></i>trudna decyzja' : ""}</span><span>najdłużej ${Math.round(max)} s</span></div></div>`;
}
// Podsumowanie: celność i liczniki ocen, pod nimi lista ruchów, a na końcu czas.
function summaryTable(r, g) {
  const who = names(g);
  const rows = KIND_LIST.filter((k) => r.counts[k] || r.countsOpp[k]).map((k) =>
    `<tr class="kr" data-kind="${k}" tabindex="0" title="Kliknij, żeby zobaczyć, co to znaczy i gdzie te ruchy są w partii"><td>${badge(k, "sm")} ${KIND[k].short}</td><td class="num${r.counts[k] ? "" : " zero"}">${r.counts[k]}</td><td class="num${r.countsOpp[k] ? "" : " zero"}">${r.countsOpp[k]}</td></tr>`).join("");
  const me = engineMod.situationStats(r, true), op = engineMod.situationStats(r, false, true); // engineMod jest już załadowany po analizie
  const v = (x) => (x === null ? "–" : num(x));
  return `<table class="sf-sum"><thead><tr><th></th><th class="num">${esc(who.me)}</th><th class="num">${esc(who.opp)}</th></tr></thead>
    <tbody><tr class="acc"><td>Celność</td><td class="num">${num(r.accuracy)}%</td><td class="num">${num(r.accuracyOpp)}%</td></tr>
    <tr class="acc2" title="Ile punktów szansy na wygraną łącznie wypuściły błędy w tej partii (straty do 2 pkt na ruch się nie liczą). Im mniej, tym lepiej."><td>Oddane szanse<br><small>suma z błędów</small></td><td class="num">${engineMod.lostChance(r.plies, true)} pkt</td><td class="num">${engineMod.lostChance(r.plies, false)} pkt</td></tr>
    <tr class="acc2" title="Średnia strata na ruch w setnych piona (ACPL). Im mniej, tym lepiej."><td>Strata na ruch</td><td class="num">${v(me.all.acpl)}</td><td class="num">${v(op.all.acpl)}</td></tr>${rows}</tbody></table>
    <h4 class="sf-h">Ruchy</h4><div class="sf-movelist"></div>
    ${timeBox(r, g)}<div class="info small"><button type="button" class="link-btn" data-nav="guide">Co znaczą te znaczki?</button></div>`;
}

const KIND_LIST = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder", "mate"];
// Obrazek z wynikiem i link. Przygotowany z góry, bo iPhone pozwala udostępniać tylko tuż po stuknięciu.
async function prepareShare(g, r, ply) {
  const url = await shareUrl(g, 0), pct = (v) => (typeof v === "number" ? `${num(v)}%` : "–");
  const res = { W: "Wygrana", D: "Remis", L: "Porażka" }[g.result], how = g.reason ? tReason(g.reason).toLowerCase() : "";
  const good = [["brilliant", r.counts.brilliant], ["great", r.counts.great]].filter(([, n]) => n).map(([k, n]) => `${KIND[k].short}: ${n}`).join(" · ");
  const file = await shareCard({ title: how && how !== res.toLowerCase() ? `${res} · ${how}` : res, sub: good || g.mode || "", me: { name: myNick(g), acc: r.accuracy }, opp: { name: g.opp, acc: r.accuracyOpp }, r, ply, flip: g.color === "b" }).catch(() => null);
  const text = `${myNick(g)} – ${g.opp}: celność ${pct(r.accuracy)} i ${pct(r.accuracyOpp)}`;
  return () => (file && navigator.canShare?.({ files: [file] }) ? send({ files: [file], text: `${text}\n${url}` }, url) : send({ title: "ChessStats", text, url }, url));
}

// Podpisy do filmu z partii (na ekranie i w pliku).
export function filmInfo(g, r) {
  const pct = (v) => (typeof v === "number" ? num(v) : "–"), me = plainNick(g.shared ? g.me : g.account || state.data?.name) || "Ty";
  return {
    me: { name: me, elo: g.elo }, opp: { name: g.opp || "Rywal", elo: g.oppElo }, result: endText(g), sub: `Celność ${pct(r.accuracy)} · ${pct(r.accuracyOpp)}`,
    title: tOpening((r.opening || g.group || "Partia").replace(/^[A-E]\d\d /, ""), state.opLang),
  };
}
export const watchGame = (g, r, opts) => openReplay(g, r, { info: filmInfo(g, r), ...opts });

export function sfViewer(panel, g, r, eng, onDeeper, onClose) {
  panel._ctl?.abort(); // ponowna analiza rysuje się w tym samym oknie: stare nasłuchy znikają
  const { signal } = (panel._ctl = new AbortController());
  const N = r.plies.length;
  let flip = g.color === "b";
  const bad = r.plies.map((p, i) => ({ p, i })).filter(({ p }) => isBadMove(p));
  let cur = Math.min(Number(panel.dataset.ply) || 0, N);
  let drag = null; // trwające przeciąganie figury (patrz niżej)

  panel.innerHTML = `
    <div class="sf-fullhead"><b class="ttl">${g.shared ? esc(g.color === "w" ? `${g.me} – ${g.opp}` : `${g.opp} – ${g.me}`) : "Pełna analiza"}</b><div class="sf-headclk"></div>${g.shared ? "" : favBtn(g, "fav-head")}<button type="button" class="gc-ico sf-share" data-nav="share" title="Udostępnij ten ruch" aria-label="Udostępnij ten ruch">${uiIcon("udostepnij", 22)}</button><button data-nav="flip" class="sf-flip" aria-label="Obróć planszę">${uiIcon("obroc")}</button><button data-nav="full" class="sf-close" aria-label="Zamknij pełną analizę (Esc)">${uiIcon("zamknij")}</button></div>
    <div class="sf-main">
      <div class="sf-boardcol">
        <div class="sf-boardwrap"><div class="evalbar"><div class="fill"></div><span></span></div><div class="board"></div></div>
        <div class="sf-ptabs" role="tablist" aria-label="Widok analizy">${[["move", "Ruch"], ["sum", "Podsumowanie"]].map(([k, l]) => `<button type="button" role="tab" data-ptab="${k}">${l}</button>`).join("")}</div>
        <div class="sf-brief" aria-live="polite"></div>
        <div class="sf-nav">
          <button data-nav="first" aria-label="Początek">${uiIcon("poczatek")}</button><button data-nav="prev" class="big" aria-label="Poprzedni ruch">${uiIcon("wstecz", 24)}</button>
          <button data-nav="next" class="big" aria-label="Następny ruch">${uiIcon("dalej", 24)}</button><button data-nav="last" aria-label="Koniec">${uiIcon("koniec")}</button>
        </div>
        <div class="sf-tools">
          ${g.shared ? "" : `<button data-nav="train" class="train-btn" title="Znajdź właściwy ruch w swoich błędach">${uiIcon("cel", 18)} Ćwicz błędy</button>`}<button data-nav="err" class="err-btn">Następny błąd ›</button><button data-nav="flip" aria-label="Obróć planszę (R)" title="Obróć planszę (R)">${uiIcon("obroc")}</button>
        </div>
      </div>
      <div class="sf-side">
        <div class="sf-info"></div>
        <div class="sf-sumbox">${summaryTable(r, g)}</div>
      </div>
    </div>`;
  const boardEl = panel.querySelector(".board"), info = panel.querySelector(".sf-info"), listEl = panel.querySelector(".sf-movelist"), sumEl = panel.querySelector(".sf-sumbox");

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
  listEl.innerHTML = `<div class="mvgrid">${rows}<button class="sf-endchip ${g.result}" data-p="${N}">${END_ICON[g.result] || uiIcon("flaga", 18)} ${esc(endText(g))}</button></div>`;

  // Wykres oceny.
  const chart = chartBox(panel, "Ocena pozycji · stuknij wykres, żeby przejść do ruchu");
  chart.classList.add("short", "sf-evalchart");
  chart.previousElementSibling.classList.add("sf-evaltitle");
  const mySign = g.color === "b" ? -1 : 1; // oś pokazuje przewagę Twojej strony
  const y = r.evals.map((v) => Math.max(-6, Math.min(6, (mySign * v) / 100)));
  const marks = r.plies.map((p, i) => ({ p, i })).filter(({ p }) => p.mine && ["brilliant", "great", "best", "mistake", "miss", "blunder", "mate"].includes(p.kind));
  // Telefon: wykres to niski pasek nad szachownicą, bez osi i z mniejszymi kropkami.
  const strip = window.matchMedia("(max-width: 760px)").matches;
  const cursor = () => [{ type: "line", x0: cur / 2, x1: cur / 2, yref: "paper", y0: 0, y1: 1, line: strip ? { color: css("--text"), width: 1.5 } : { color: css("--muted"), width: 1, dash: "dot" } }];
  plot(chart, [
    { type: "scatter", mode: "lines", x: y.map((_, i) => i / 2), y, fill: "tozeroy", line: { color: css("--accent"), width: 1.5 }, fillcolor: css("--chart-fill"), hovertemplate: "ruch %{x:.1f}: %{y:+.1f}<extra></extra>" },
    { type: "scatter", mode: "markers", x: marks.map(({ i }) => (i + 1) / 2), y: marks.map(({ i }) => y[i + 1]), cliponaxis: false, marker: { color: marks.map(({ p }) => KIND[p.kind].color), size: marks.map(({ p }) => (p.kind === "best" ? 8 : 11) - (strip ? 3 : 0)), line: { color: "#fff", width: 1 } }, text: marks.map(({ p, i }) => moveLabel(p, i) + KIND[p.kind].mark), hovertemplate: "%{text}<extra></extra>" },
    { type: "scatter", mode: "lines+markers", x: [], y: [], line: { color: "#b08cf7", width: 2.5, dash: "dot" }, marker: { size: 6, color: "#b08cf7" }, hovertemplate: "hipoteza, ruch %{x:.1f}: %{y:+.1f}<extra></extra>" },
  ], { showlegend: false, hovermode: false, dragmode: false, shapes: cursor(), font: { size: 10 }, yaxis: { range: [-7, 7], zeroline: true, fixedrange: true, dtick: 3, ticksuffix: " ", showticklabels: !strip, showgrid: !strip }, xaxis: { fixedrange: true, ticks: "", nticks: 8, showticklabels: !strip, ...(strip ? { range: [0, N / 2] } : {}) }, margin: strip ? { l: 6, r: 6, t: 3, b: 3 } : { l: 26, r: 8, t: 8, b: 20 } })
    .then(() => {
      if (chart.layout) window.Plotly.relayout(chart, { shapes: cursor() }); // wykres rysuje się dopiero, gdy jest widoczny: ruch mógł się już zmienić
    });
  // Przesuwanie palcem albo myszą po wykresie przewija partię na planszy; dotknięcie skacze do ruchu.
  let scrub = null, frame = 0;
  const plyAt = (x) => {
    const box = chart.getBoundingClientRect(), ax = chart._fullLayout?.xaxis;
    return ax?.p2l ? Math.round(ax.p2l(x - box.left - ax._offset) * 2) : Math.round(((x - box.left) / box.width) * N);
  };
  const scrubTo = (x) => {
    scrub = x;
    frame ||= requestAnimationFrame(() => { frame = 0; const n = Math.max(0, Math.min(N, plyAt(scrub))); if (n !== cur || vr) { panel.classList.add("scrub"); go(n, true); } });
  };
  chart.addEventListener("pointerdown", (e) => { if (e.button > 0) return; try { chart.setPointerCapture(e.pointerId); } catch { /* bez przechwytywania też działa */ } scrubTo(e.clientX); }, { capture: true });
  chart.addEventListener("pointermove", (e) => { if (scrub !== null) scrubTo(e.clientX); }, { capture: true });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) chart.addEventListener(t, () => { scrub = null; setTimeout(() => panel.classList.remove("scrub"), 60); });
  panel.insertAdjacentHTML("beforeend", `<details class="sf-source"><summary>Analiza ${esc((eng.LEVELS.find((l) => l.depth === (r.depth || 12))?.name || "").toLowerCase() || `gł. ${r.depth || 12}`)} · <u>zmień poziom</u></summary>${levelPicker(eng, r.depth || 12)}<button class="link-btn sf-redo"></button><div class="info small">Źródło: Stockfish 18 lite · głębokość ${r.depth || 12}</div></details>`);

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
  }
  // Komputer: podsumowanie przewija się samo do bieżącego ruchu na liście (na początku partii zostaje na górze).
  function showCurrent() {
    const on = listEl.querySelector(`.mv[data-p="${cur}"]`);
    if (!on) { sumEl.scrollTop = 0; return; }
    const top = on.getBoundingClientRect().top - sumEl.getBoundingClientRect().top;
    if (top < 0 || top > sumEl.clientHeight - 30) sumEl.scrollTop += top - sumEl.clientHeight / 2;
  }
  // Ocena ruchu zawsze w tym samym miejscu, tuż pod planszą: duży znaczek, nazwa oceny, ruch i ile kosztował.
  const verdictHead = (k, move, who, drop, name = KIND[k].name) => `<div class="sf-move vh" style="--k:${KIND[k].color}">${badge(k)}<span><b>${name}</b><small>${esc(move)} · ${who}</small></span>${drop >= 1 ? `<em>−${Math.round(drop)}%<small>szans</small></em>` : ""}</div>`;
  function setInfo(html) {
    info.innerHTML = html;
    const q = (s) => [...info.querySelectorAll(`:scope > ${s}`)];
    const heads = q(".sf-move"), head = heads.pop(), why = q(".sf-why")[0];
    const extra = why || heads.length ? null : q("div.muted:not(.sf-now)")[0];
    extra?.classList.add("in-brief"); // to zdanie jest już w skrócie, na telefonie nie powtarzamy go niżej
    const more = [...heads.map((x) => x.innerHTML), why ? why.innerHTML : extra?.innerHTML].filter(Boolean);
    briefEl.innerHTML = `<div class="b1">${(head?.classList.contains("vh") ? head.outerHTML : head?.innerHTML) || ""}${q(".sf-verdict")[0]?.outerHTML || ""}</div><div class="b2">${more.join(" · ")}</div>`;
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
    first.innerHTML = uiIcon(on ? "powrot" : "poczatek"); first.title = on ? "Powrót do prawdziwej partii (Esc)" : "";
    first.setAttribute("aria-label", on ? "Powrót do prawdziwej partii" : "Początek");
    last.innerHTML = uiIcon(on ? "zarowka" : "koniec"); last.title = on ? "Podpowiedź: 3 najlepsze ruchy (P)" : "";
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
      const err = r.plies[base - 1], end = n === steps.length && n ? outcome(r.fens[base - 1], steps, (base - 1) % 2 === 0) : null;
      const chance = (v) => Math.round((base - 1) % 2 === 0 ? eng.winChance(v) : 100 - eng.winChance(v)), me = err.mine || g.shared;
      html = `<div class="sf-move alt-head"><span>${uiIcon("blitz", 16)} ${err.mine ? "Rywal karze" : "Możesz ukarać"} ${esc(err.san)}: <b>${esc(steps[0].san)}</b></span></div>${whyFull(err) ? `<div class="sf-why">${esc(whyFull(err))}</div>` : ""}
        <div class="punish-end${n === steps.length ? " on" : ""}${me ? "" : " good"}"><b>${end?.mate ? (end.mate === 1 ? "Mat od razu" : `Mat w ${end.mate} ruchach`) : end ? `${me ? "Tracisz" : "Zyskujesz"} ${end.lost}` : "Pozycja się sypie"}</b><span>${err.mine ? "Twoje szanse" : "Szanse rywala"}: ${chance(r.evals[base - 1])}% → ${chance(r.evals[base])}%</span></div>
        <div class="punish-row"><button type="button" data-nav="punish" data-base="${base}">Jeszcze raz</button><button type="button" data-nav="var" data-base="${base - 1}">Co było lepsze</button></div>`;
    } else {
      html = st?.engineBest
        ? `<div class="sf-move alt-head">${altBadge("best")} <b>${esc(st.san)}</b> <span class="muted">najlepszy ruch silnika</span></div><div class="sf-verdict" style="--k:${ALT_COLOR.best}"><b>Najlepszy ruch</b></div>`
        : `<div class="sf-move">${steps.length ? "Hipotetyczna linia silnika" : "Zagraj inaczej"}</div>`;
    }
    if (sug) html += `<div class="sug-row"><span class="sug-dot"></span>Rywal zagrałby: <button class="hint-mv sug" data-sug="1">${esc(sug.san)} ▶</button><span class="muted">albo zagraj inny ruch rywala</span></div>`;
    if (st?.auto) html = `<div class="sf-move alt-head auto">Rywal odpowiada: <b>${esc(st.san)}</b> <span class="muted">szybka odpowiedź silnika</span></div>` + html;
    if (vr.hints?.fen === fen) {
      const hl = vr.hints.list;
      html += `<div class="hint-box"><b>${uiIcon("zarowka", 16)} Najlepsze ruchy w tej pozycji</b>${hl ? (hl.length ? hl.map((h) => `<button class="hint-mv" data-hint="${h.uci}">${esc(h.san)} <b>${ev4me(h.white)}</b></button>`).join("") : " brak ruchów") : ` <span class="muted">liczę…</span>`}</div>`;
    }
    if (!vr.punish || own) html += `<label class="auto-toggle"><input type="checkbox" data-autoreply${autoReply() ? " checked" : ""}> ${uiIcon("robot", 16)} Rywal odpowiada sam</label>`;
    html += `<div class="var-line">${txt}</div><div class="muted">${st ? "Przesuń figurę, żeby grać dalej." : "Przesuń figurę, żeby sprawdzić swój ruch."} ${uiIcon("powrot", 15)} wraca do partii, ${uiIcon("zarowka", 15)} podpowiada<span class="keys"> (skróty: Esc, P, ← →)</span>.</div>`;
    syncHypoChart();
    setInfo(html);
  }

  // Zegary obu stron w aktualnej pozycji (z komentarzy [%clk] albo zegarów Lichess) i czas ostatniego ruchu.
  const hasClocks = r.plies.some((p) => p.clk != null), headClk = panel.querySelector(".sf-headclk");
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
    return `<div class="sf-clk">${row(esc(names(g).me), mine, "me", last?.mine)}${row(esc(names(g).opp), opp, "opp", last && !last.mine)}</div>`;
  }

  function update() {
    if (drag?.active) { drag.pending = true; return; }
    if (vr) return updateVar();
    setNavMode(false); syncHypoChart();
    headClk.innerHTML = clockHtml(cur); // telefon: zegary są w nagłówku, na komputerze obok przycisków
    panel.classList.toggle("has-clk", !!headClk.querySelector(".clk"));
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
    if (cur === N) boardEl.insertAdjacentHTML("beforeend", `<div class="sf-boardend ${g.result}">${END_ICON[g.result] || uiIcon("flaga", 18)} ${esc(endText(g))}</div>`);

    const ev = r.evals[cur];
    const white = eng.winChance(ev);
    const fill = panel.querySelector(".evalbar .fill");
    fill.style.height = `${white}%`;
    fill.style.top = flip ? "0" : "auto";
    fill.style.bottom = flip ? "auto" : "0";
    panel.querySelector(".evalbar span").textContent = barEv(ev);
    // Liczba stoi na końcu paska po stronie, która wygrywa; ciemna na białym, jasna na czarnym.
    panel.querySelector(".evalbar span").className = `${(ev >= 0) !== flip ? "low" : "high"} ${ev >= 0 ? "w" : "b"}`;

    const who = (p) => (g.shared ? esc(p.mine ? g.me : g.opp) : p.mine ? "Twój ruch" : "ruch rywala");
    const reply = last && cur < N && severe(last) ? punishLine(r, cur - 1) : [];
    let cta = "";
    if (reply.length) {
      const used = r.plies[cur].san === reply[0];
      cta = `<button type="button" class="punish-cta" data-nav="punish" data-base="${cur}">${uiIcon("graj", 20)}<span><b>${last.mine ? "Zobacz, co za to grozi" : "Zobacz, jak to ukarać"}</b><small>${last.mine ? (used ? "Rywal to wykorzystał" : "Rywal tego nie zauważył") : used ? "I tak właśnie zagrałeś" : "W partii poszło inaczej"}</small></span></button>`;
    }
    let html = "";
    if (!last) html = `<div class="sf-move sf-first"><b>Pozycja początkowa</b> <small>${r.opening ? `${esc(tOpening(r.opening.replace(/^[A-E]\d\d /, ""), state.opLang))} · ` : ""}ocena ${ev4me(ev)}</small></div>`;
    else if (last.kind === "book") html = verdictHead("book", moveLabel(last, cur - 1), who(last)) + (r.opening ? `<div class="sf-why vh-open">${esc(tOpening(r.opening.replace(/^[A-E]\d\d /, ""), state.opLang))}</div>` : "");
    else {
      const k = KIND[last.kind];
      html = `${verdictHead(last.kind, moveLabel(last, cur - 1), who(last), last.drop)}
        ${last.kind === "mate" ? `<div class="sf-mate">♚ ${esc(whyText(last.why) || "Przeoczony mat")}${last.mine ? "" : " (rywal)"}</div>` : ""}
        ${whyFull(last) ? `<div class="sf-why">${esc(whyFull(last))}</div>` : ""}`;
      html += cta;
      if (instead) html += `<div class="legend"><span><i style="background:#3aa655"></i>zagrany ruch</span><span><i style="background:#4a90d9"></i>${k.err ? "ruch, który należało zagrać" : "najlepszy ruch silnika"}</span></div>`;
    }
    if (cur === N) html = `<div class="sf-end ${g.result}">${END_ICON[g.result] || uiIcon("flaga", 18)} Koniec partii: <b>${esc(endText(g))}</b></div>` + html;
    if (last) html += `<div class="muted sf-now">Ocena: <b>${ev4me(ev)}</b>${bestSanAt(cur) ? ` · najlepsze teraz: <b>${esc(bestSanAt(cur))}</b>` : ""}</div>`;
    html += `<div class="sf-tryrow${cur === 0 || cur === N ? " tiles" : ""}">${cur === 0 || cur === N ? `<button class="best-mini rc-open" data-nav="recap" title="Celność, najlepsze ruchy i błędy obu graczy">${uiIcon("trofeum", 16)} Podsumowanie</button><button class="best-mini" data-nav="watch" title="Cała partia jako film">${uiIcon("film", 16)} Obejrzyj partię</button>` : ""}${last && !reply.length && KIND[last.kind].err && punishLine(r, cur - 1).length ? `<button class="best-mini threat" data-nav="punish" data-base="${cur}" title="Odegraj na planszy najlepszą odpowiedź na ten błąd">${uiIcon("blitz", 16)} ${last.mine ? "Co grozi?" : "Jak ukarać?"}</button>` : ""}${cur > 0 && r.plies[cur - 1].bestSan ? `<button class="best-mini" data-nav="var" data-base="${cur - 1}" title="Pokaż najlepszy ruch (niebieska strzałka) zamiast zagranego i kilka kolejnych">★ najlepszy ruch</button>` : ""}<button class="best-mini alt" data-nav="try" data-base="${Math.max(0, cur - 1)}" title="Zagraj własny ruch zamiast zagranego i zobacz, co na to silnik (H)">${uiIcon("proba", 16)} Zagraj inaczej</button>${clockHtml(cur)}</div>`;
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
    // Wyjaśnienie rozwija się prosto pod dotkniętym wierszem.
    panel.querySelector("tr.khr")?.remove();
    if (selKind) panel.querySelector(`tr.kr[data-kind="${selKind}"]`).insertAdjacentHTML("afterend", `<tr class="khr"><td colspan="3">${KIND_HELP[selKind]} Na liście niżej te ruchy są w ramce.</td></tr>`);
  }
  // Błędy z otwartej partii zaczynają się sprawdzać od razu, żeby ćwiczenie było gotowe na czas.
  if (!g.shared) readyItems([{ game: g, res: r }]).catch(() => {});
  async function train() {
    if (!trainingItems(r).length) return toast("Brak błędów do ćwiczenia w tej partii 🎉");
    const got = await readyItems([{ game: g, res: r }]);
    const items = got.items.map((x) => ({ ...x, flip }));
    if (!items.length) return toast(got.pending ? `${checkingText(got.pending)}. Spróbuj za chwilę.` : "Głębsze liczenie nie potwierdziło błędów do ćwiczenia.");
    if (got.pending) toast(`${checkingText(got.pending)}.`);
    startTrainer(items, { onExit: () => {}, check: checkAlt, explore, onResult: saveResult, explain: whyFull, mark: trainMark });
  }
  // Arkusz z podsumowaniem: sam po analizie (analysis.js) i z przycisku na początku i końcu partii.
  // Partia jako film: z podsumowania albo z przycisku obok niego.
  // Po filmie i zgadywaniu analiza zaczyna się od początku partii, a nie tam, gdzie film się skończył.
  const fresh = { onAnalyze: () => {}, done: () => { setTab("move"); go(0); panel.focus({ preventScroll: true }); } };
  const guess = () => watchGame(g, r, { quiz: quizOf(r), ...fresh });
  const watch = () => watchGame(g, r, fresh);
  const recap = () => openRecap(g, r, {
    go: (i) => { setTab("move"); go(i); }, train, watch, guess,
    alive: () => !signal.aborted && panel.isConnected && !panel.classList.contains("closing"),
    share: (ply) => prepareShare(g, r, ply),
    done: () => { panel.focus({ preventScroll: true }); showTips("viewer"); },
  });
  let animate = false;
  function go(i, still = false) { vr = null; sel = null; const n = Math.max(0, Math.min(N, i)); animate = !still && n === cur + 1; cur = n; update(); animate = false; }
  // Klawisz F: prawdziwy pełny ekran przeglądarki (iPhone go nie ma, zostaje sama nakładka).
  const nativeFull = () => {
    try {
      if (!document.fullscreenElement) panel.requestFullscreen?.()?.catch(() => {});
      else document.exitFullscreen();
    } catch { /* bez API pełnego ekranu */ }
  };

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
    const rc = bd.getBoundingClientRect(), edge = bd.clientLeft, sz = bd.clientWidth / 8; // edge: rama planszy (motyw Drewno)
    drag.ghost.style.left = `${x - rc.left - edge - sz / 2}px`;
    drag.ghost.style.top = `${y - rc.top - edge - sz / 2}px`;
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
    if (e.button > 0) { downSq = null; return; }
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
    if (!downSq) return;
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
  panel.addEventListener("change", (e) => { if (e.target.matches?.("[data-autoreply]")) setAutoReply(e.target.checked); }, { signal });
  panel.addEventListener("click", (e) => {
    const pt = e.target.closest("button[data-ptab]");
    if (pt) return setTab(pt.dataset.ptab);
    const tm = e.target.closest("[data-tm]");
    if (tm) { setTab("move"); return go(Number(tm.dataset.tm)); }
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
    if (b.dataset.nav === "share") return openShareSheet(g, r, { ply: vr ? vr.base : cur, info: filmInfo(g, r), done: () => panel.focus({ preventScroll: true }) });
    if (b.dataset.nav === "guide") return openGuide().then(() => panel.focus({ preventScroll: true }));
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
    else if (nav === "full") onClose();
    else if (nav === "train") train();
    else if (nav === "recap") recap();
    else if (nav === "watch") watch();
    else if (nav === "err" && bad.length) { setTab("move"); go((bad.find(({ i }) => i + 1 > cur) || bad[0]).i + 1); }
  }, { signal });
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
    onDeeper(l.depth);
  }));
  // „Przeanalizuj ponownie”: liczy tę partię od nowa i zastępuje zapis na wybranym poziomie (także niższym niż poprzedni).
  const redoBtn = panel.querySelector(".sf-redo");
  const updateRedo = () => { const l = sfLevel(eng); if (redoBtn) redoBtn.textContent = `↻ Przeanalizuj ponownie · ${l.name} (gł. ${l.depth})`; };
  updateRedo();
  redoBtn?.addEventListener("click", () => {
    const l = sfLevel(eng);
    onDeeper(l.depth, true);
  });
  panel.tabIndex = 0;
  panel.addEventListener("keydown", (e) => {
    if (vr) {
      if (e.key === "p" || e.key === "P") showHint();
      else if (e.key === "h" || e.key === "H") { vr = null; update(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stepVar(vr.n - 1); } else if (e.key === "ArrowRight") { e.preventDefault(); stepVar(vr.n + 1); } else if (e.key === "Escape") { vr = null; update(); }
      return;
    }
    const map = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: N };
    if (e.key in map) { e.preventDefault(); go(map[e.key]); }
    else if (e.key === "h" || e.key === "H") openTry(Math.max(0, cur - 1));
    else if (e.key === "f" || e.key === "F") nativeFull();
    else if (e.key === "r" || e.key === "R") { flip = !flip; update(); }
    else if (e.key === "Escape") onClose();
    else if (e.key === "j" || e.key === "J") { if (bad.length) go((bad.find(({ i }) => i + 1 > cur) || bad[0]).i + 1); }
    else if (e.key === "k" || e.key === "K") { const b = [...bad].reverse().find(({ i }) => i + 1 < cur) || bad[bad.length - 1]; if (b) go(b.i + 1); }
  }, { signal });
  // Przesunięcie palcem po planszy zmienia ruch tylko w zwykłym podglądzie (nie w ćwiczeniach, hipotezie ani przy ciągnięciu figury).
  let tx = null;
  boardEl.addEventListener("touchstart", (e) => { tx = drag || vr ? null : e.touches[0].clientX; }, { passive: true });
  boardEl.addEventListener("touchend", (e) => {
    if (tx === null) return;
    const dx = e.changedTouches[0].clientX - tx;
    if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1));
    tx = null;
  });
  setTab("move");
  update();
  panel.focus({ preventScroll: true });
  return { recap };
}
