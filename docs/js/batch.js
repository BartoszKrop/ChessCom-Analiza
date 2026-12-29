// Analiza wielu partii naraz i jej wyniki (wzorce, debiuty, tabela partii); używana też we Wnioskach.
import { $, esc, shortName, state, uiIcon, info, metric, table, how, resultMark, colorDot, num } from "./ui.js";
import { engine, markSf, markHtml, KIND, ownMarks, openSfPanel } from "./analysis.js";
import { keepAwake } from "./awake.js";
import { keepStorage } from "./api.js";
import { tOpening } from "./i18n.js";
import { trainAllBox } from "./training.js";
import { css, plot, chartBox } from "./charts.js";
import { PHASES } from "./viewer.js";
import { versusRivals, thinking, blindSpots } from "./deep.js";
import { patterns } from "./insights.js";
import { renderHabits } from "./habits-view.js";
import { allowedGames, countAnalysis, openPremium } from "./premium-view.js";

export function batchBox(el, getList) {
  el.insertAdjacentHTML("beforeend", `<details class="card sf-batch">
    <summary>Analiza wielu partii naraz</summary>
    <div class="sf-batch-head">
      <div class="sf-batch-ctl"><label><span>Ostatnie</span> <select id="b-n"><option>10</option><option selected>20</option><option>50</option><option>100</option></select> <span>partii</span></label>
      <button id="b-go" class="primary">Analizuj</button></div></div>
    <div class="info small">Bierze partie z listy poniżej (z jej filtrami), od najnowszej.</div>
    <div id="b-prog"></div><div id="b-out"></div>
    <div class="info small">Partie już przeanalizowane są zapamiętane w przeglądarce, więc liczą się tylko nowe. Na telefonie jedna partia to kilka–kilkanaście sekund.</div>
  </details>`);
  const run = batchRunner(el.querySelector("#b-go"), el.querySelector("#b-prog"), el.querySelector("#b-out"), () => "Analizuj");
  el.querySelector("#b-go").addEventListener("click", () => run(() => getList().slice(0, Number(el.querySelector("#b-n").value))));
}

// Wspólny przebieg analizy wielu partii: przycisk (start/przerwij), pasek postępu i wnioski w `out`.
// show(results): własny sposób pokazania wyników (bez niego: wnioski z samych tych partii).
export function batchRunner(btn, prog, out, idleLabel, show) {
  let running = false;
  return async (getGames) => {
    const eng = await engine();
    if (running) { eng.cancelAnalysis(); return; }
    const wanted = getGames();
    if (!wanted.length) return;
    const { list: games, cut, saved } = await allowedGames(wanted, async (g) => !!(await eng.cachedAnalysis(g)));
    if (running) return;
    if (!games.length) return openPremium({ limit: true });
    running = true;
    btn.dataset.running = "1";
    btn.textContent = "Przerwij";
    prog.innerHTML = `<div class="progress"><div class="bar"></div><span>Start…</span></div><div class="info small">Ekran nie zgaśnie do końca analizy. Możesz przerwać w każdej chwili, gotowe partie zostają zapisane.</div>`;
    const release = keepAwake();
    keepStorage();
    const began = Date.now(), bar = prog.querySelector(".bar"), lbl = prog.querySelector("span");
    const { results, cancelled } = await eng.analyzeMany(games, {
      onProgress: (gi, gt, part) => {
        const all = gi + part, sec = (Date.now() - began) / 1000, left = all > 0 ? (sec / all) * (gt - all) : 0;
        bar.style.width = `${(all / gt) * 100}%`;
        // Czas do końca dopiero wtedy, gdy jest z czego go policzyć.
        lbl.textContent = `Gotowe ${gi} z ${gt}${sec > 5 && all > 0.5 && gi < gt ? ` · jeszcze ${left > 90 ? `ok. ${Math.round(left / 60)} min` : left > 20 ? "ok. minuty" : "chwila"}` : ""}`;
      },
      onResult: (g, r) => { markSf(g.link, r); if (saved && !saved.has(g.link)) countAnalysis(g.link); },
    }).finally(release);
    running = false;
    delete btn.dataset.running;
    btn.textContent = idleLabel();
    prog.innerHTML = cancelled ? `<div class="info small">Przerwano.${show ? "" : ` Pokazuję ${results.length} przeanalizowanych partii.`}</div>` : "";
    if (cut && !cancelled) openPremium({ limit: true });
    if (!results.length) return;
    state.analysisRev++;
    document.dispatchEvent(new Event("do-powtorki"));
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
export const insIcon = (e) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${INS_ICONS[e] || C(12, 12, 4, 1)}</svg>`;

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

// Poważne błędy razem z przeoczonymi matami (tak samo jak w tabeli faz).
export const bigErrors = (res) => (res.blunders || 0) + (res.counts?.mate || 0);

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
      text: `${e.n} partii (W ${e.w} / R ${e.d} / P ${e.l}). Średnio na partię: ${num(r1(e.bl / e.n))} poważnych błędów, ${num(r1(e.mi / e.n))} błędów. Debiuty z co najmniej 3 partiami, od najsłabszej celności.` }));
}

// Minimalna liczba Twoich ruchów, żeby partia liczyła się do analiz zbiorczych, i minimalna liczba partii poprzedniego miesiąca do trendu.
const MIN_OWN = 5, MIN_PREV = 5;
const MIN_STATS = 5; // od tylu partii pokazujemy średnie i wzorce
export const enoughMoves = (x) => x.res.plies.filter((p) => p.mine).length >= MIN_OWN;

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
export function renderBatch(out, results, eng, prevResults = [], spotResults = results, month = false) {
  out.innerHTML = "";
  const modes = [...new Set(results.map((x) => x.game.mode).filter(Boolean))];
  const chips = [["b:brilliant", markHtml("brilliant"), `Tylko partie z oceną Twojego ruchu: ${KIND.brilliant.name}`], ["b:blunder", markHtml("blunder"), `Tylko partie z oceną Twojego ruchu: ${KIND.blunder.name}`],
    ["r:W", "W", "Wygrane"], ["r:D", "R", "Remisy"], ["r:L", "P", "Porażki"], ["c:w", colorDot("w"), "Grane białymi"], ["c:b", colorDot("b"), "Grane czarnymi"],
    ...(modes.length > 1 ? modes.map((m) => [`m:${m}`, m, `Tempo: ${m}`]) : [])];
  const isOn = (k) => { const [t, v] = k.split(":"); return t === "b" ? bFilter[v] : bFilter[{ r: "res", c: "color", m: "mode" }[t]].has(v); };
  const bar = document.createElement("details"), body = document.createElement("div");
  bar.className = "bf";
  bar.innerHTML = `<summary>${uiIcon("filter", 18)}<span></span></summary><div class="recent bf-bar"></div>`;
  bar.open = chips.some(([k]) => isOn(k));
  const draw = () => {
    const on = chips.filter(([k]) => isOn(k)).length;
    bar.querySelector("summary span").textContent = on ? `Filtr partii (${on})` : "Filtr partii";
    bar.lastElementChild.innerHTML = chips.map(([k, l, t]) => `<button type="button" data-k="${esc(k)}" title="${esc(t)}" class="${isOn(k) ? "on" : ""}" aria-pressed="${isOn(k)}" aria-label="${esc(t)}">${k.startsWith("b:") ? l : esc(l)}</button>`).join("");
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
    ${month ? "" : metric("Partie", n)}${metric(month ? "Celność" : "Średnia celność", `${num(avg((x) => x.res.accuracy))}%`, `rywale ${num(avg((x) => x.res.accuracyOpp))}%`)}
    ${metric(month ? "Poważne / partię" : "Poważne błędy / partię", num(avg((x) => bigErrors(x.res))), `rywale ${num(avg((x) => (x.res.countsOpp?.blunder || 0) + (x.res.countsOpp?.mate || 0)))}`)}${metric("Błędy / partię", num(avg((x) => x.res.mistakes)), `rywale ${num(avg((x) => (x.res.countsOpp?.mistake || 0) + (x.res.countsOpp?.miss || 0)))}`)}</div>`);
  if (skipped) info(out, `Pominięto ${skipped} ${skipped === 1 ? "partię" : skipped < 5 ? "partie" : "partii"} z mniej niż ${MIN_OWN} Twoimi ruchami (porzucone lub szybko zakończone).`);

  if (month) renderHabits(out, spotResults.filter(enoughMoves));

  // Celność w kolejnych partiach + średnia krocząca z 5.
  const acc = rs.map((x) => x.res.accuracy);
  const roll = acc.map((_, i) => { const w = acc.slice(Math.max(0, i - 4), i + 1); return Math.round((w.reduce((s, v) => s + v, 0) / w.length) * 10) / 10; });
  const resColor = { W: css("--win"), D: css("--draw"), L: css("--loss") };
  plot(chartBox(out, "Celność w kolejnych partiach"), [
    { type: "scatter", mode: "markers", name: "partia", x: rs.map((_, i) => i + 1), y: acc, marker: { color: rs.map((x) => resColor[x.game.result]), size: 8 }, text: rs.map((x) => `${x.game.day} vs ${x.game.opp}`), hovertemplate: "%{text}: %{y}%<extra></extra>" },
    { type: "scatter", mode: "lines", name: "średnia z 5", x: rs.map((_, i) => i + 1), y: roll, line: { color: css("--accent"), width: 2 } },
  ], { yaxis: { range: [Math.max(0, Math.floor((Math.min(...acc) - 5) / 10) * 10), 102], ticksuffix: "%" }, xaxis: { dtick: n > 20 ? 5 : 1 }, margin: { l: 44, r: 10, t: 36, b: 28 } });
  out.querySelector(".chart").classList.add("low");
  // Płytsza i głębsza analiza tej samej partii potrafią różnić się o kilka punktów, więc mówimy, gdy wykres je miesza.
  const depths = [...new Set(rs.map((x) => x.res.depth).filter(Boolean))].sort((a, b) => a - b);
  if (depths.length > 1) out.insertAdjacentHTML("beforeend", `<div class="info small">Część partii liczona płycej, część głębiej (głębokość ${depths.join(", ")}). Różnice o kilka punktów między nimi mogą wynikać z samego liczenia.</div>`);

  // Celność i błędy wg fazy.
  const ph = Object.fromEntries(PHASES.map(([k]) => [k, { acc: 0, moves: 0, blunder: 0, mistake: 0, inaccuracy: 0 }]));
  for (const { res } of rs) for (const p of res.plies) {
    if (!p.mine || !ph[p.phase]) continue;
    const e = ph[p.phase];
    e.moves++; e.acc += eng.plyAccuracy(p.drop);
    if (KIND[p.kind].err) e[p.kind === "miss" ? "mistake" : p.kind === "mate" ? "blunder" : p.kind]++;
  }
  const phases = PHASES.filter(([k]) => ph[k].moves);
  const phAcc = phases.map(([k]) => Math.round(Math.max(0, ph[k].acc / ph[k].moves) * 10) / 10);
  const per100 = (k, kind) => Math.round((ph[k][kind] / ph[k].moves) * 1000) / 10;
  const vs = versusRivals(rs);
  // Rywale z tych samych partii mają podobny ranking, więc są naturalną normą dla Twojego poziomu.
  const gaps = phases.filter(([k]) => vs[k]?.real).map(([k]) => `${{ open: "w debiucie", middle: "w grze środkowej", end: "w końcówce" }[k]} grasz ${vs[k].diff > 0 ? "celniej" : "mniej celnie"} niż rywale (o ${String(Math.abs(Math.round(vs[k].diff * 10) / 10)).replace(".", ",")} pp)`);
  out.insertAdjacentHTML("beforeend", `<h3>Fazy partii: Ty i rywale</h3><p class="lead">${gaps.length ? `W tych samych partiach ${gaps.join(", ")}.` : "W żadnej fazie nie odstajesz wyraźnie od rywali z tych samych partii."}</p>`);
  table(out, [
    { key: "f", label: "Faza" }, { key: "a", label: "Ty", num: true, fmt: (v) => `${num(v)}%` }, { key: "o", label: "Rywale", num: true, fmt: (v) => (v == null ? "–" : `${num(v)}%`) },
    ...["blunder", "mistake", "inaccuracy"].map((kind) => ({ key: kind, labelHtml: markHtml(kind), num: true, fmt: (v) => String(v).replace(".", ",") })),
  ], phases.map(([k, l], i) => ({ f: l, a: phAcc[i], o: vs[k] ? Math.round(vs[k].opp * 10) / 10 : null, blunder: per100(k, "blunder"), mistake: per100(k, "mistake"), inaccuracy: per100(k, "inaccuracy") })));
  out.insertAdjacentHTML("beforeend", how(`${ownMarks() ? "Trzy ostatnie kolumny" : `${KIND.blunder.mark} ${KIND.mistake.mark} ${KIND.inaccuracy.mark}`} to ${["blunder", "mistake", "inaccuracy"].map((k) => KIND[k].short.toLowerCase()).join(", ")}: ile na 100 Twoich ruchów w danej fazie. Debiut to ruchy 1–12, a końcówka: najwyżej 6 figur na planszy.`, "Co znaczą kolumny"));

  const allPats = (l) => [...patterns(l), ...thinking(l), ...openingRows(l)];
  const spots = blindSpots(spotResults.filter(enoughMoves));
  const pats = [...allPats(rs), ...spots];
  const prevSorted = prevResults.filter(enoughMoves).sort((a, b) => a.game.endTs - b.game.endTs);
  const prevPats = prevSorted.length >= MIN_PREV ? allPats(prevSorted) : [];
  if (pats.length) out.insertAdjacentHTML("beforeend", `<h3>Wzorce w Twojej grze</h3><p class="lead">Dotknij wiersza, żeby zobaczyć opis i przykłady.${prevPats.length ? " ▲▼ to zmiana od poprzedniego miesiąca, na zielono poprawa." : ""}</p>${insightRows(pats, prevPats)}`);

  out.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => {
    const g = [...rs, ...spotResults].find((x) => x.game.link === b.dataset.ex)?.game, group = b.closest(".ins-group");
    if (!g) return;
    state.nextSfPly = Number(b.dataset.ply);
    openSfPanel(b, g);
  }));
  if (!month) trainAllBox(out, rs);

  out.insertAdjacentHTML("beforeend", `<h3>Najsłabsze partie</h3><p class="lead">Dotknij partii, żeby otworzyć ją na szachownicy.</p>`);
  gamesTable(out, rs);
}

// Najsłabsze partie (do 5) z celnością; klik otwiera szachownicę pod tabelą.
function gamesTable(out, rs) {
  const worstGames = rs.slice().sort((a, b) => a.res.accuracy - b.res.accuracy).slice(0, 5);
  const wrap = document.createElement("div");
  out.appendChild(wrap);
  table(wrap, [
    { key: "day", label: "Data", nowrap: true, fmt: (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}` }, { key: "opp", label: "Rywal", fmt: (v) => shortName(v, 14) }, { key: "res", label: "Wynik", html: (r) => resultMark(r.res) },
    { key: "acc", label: "Celność", num: true, fmt: (v) => `${num(v)}%` }, { key: "bl", labelHtml: markHtml("blunder"), num: true },
  ], worstGames.map((x) => ({ day: x.game.day, opp: x.game.opp, res: x.game.result, acc: x.res.accuracy, bl: bigErrors(x.res), g: x.game })),
  { onRow: (row) => openSfPanel(wrap, row.g) });
}
