// Zakładki porównania z rywalem (pojedynek rysuje duelview.js).
import { names, table, shortName, metric, info, state, esc, isNarrow, MONTHS_PL, plGames, store, toast, colorDot, num } from "./ui.js";
import { winBar, css, plot, chartBox, LINE50, eloTraces, eloByMode, activityBucket } from "./charts.js";
import {
  sessionIndexWin, SESSION_ORDER, ratingDiffWin, DIFF_ORDER, timeResults, quickResigns, opponents, counts, pct, totalHours, reasonShares,
  groupWin, lengthBin, LENGTH_BINS, movePace, SESSION_GAP,
} from "./stats.js";
import { tabAnalysis } from "./tab-analysis.js";
import { MODES, DAYS } from "./parse.js";
import { tReason, tOpening } from "./i18n.js";
import { mergeGames } from "./session.js";
import { habit, pickLines, sharedLines } from "./plan.js";
import { movesOf, fmtPath } from "./tab-openings.js";
import { sessionDrop } from "./noise.js";
import { Chess } from "../vendor/chess.js";
import { engine } from "./analysis.js";
import { tabDuel } from "./duelview.js";
import { insIcon } from "./batch.js";
import { renderTab, switchTab } from "./shell.js";

// Wnioski obu graczy obok siebie: sesje, siła rywala, wyniki na czas, szybkie poddania.
export function tabCompareIns(el, g1, g2) {
  const [u1, u2] = names();
  const pair = (fn, order) => [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => winBar(fn(l), order, n, css(c)));
  plot(chartBox(el, "Wygrane w kolejnych partiach sesji"), pair(sessionIndexWin, SESSION_ORDER), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "% wygranych" } }, xaxis: { type: "category", title: { text: "Która partia z rzędu" } } });
  plot(chartBox(el, "Wygrane wg siły rywala"), pair(ratingDiffWin, DIFF_ORDER), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "% wygranych" } }, xaxis: { type: "category", title: { text: "Ranking rywala minus własny" } } });

  // Dwie krótkie tabele zamiast jednej szerokiej: na telefonie widać obu graczy bez przewijania w bok.
  const t1 = timeResults(g1), t2 = timeResults(g2), modes = [...new Set([...t1, ...t2].map((r) => r.mode))], late = document.createElement("div");
  const of = (l, mode) => l.find((r) => r.mode === mode), share = (r, p, n, all) => (r?.[all] ? `${r[p]}% <span class="muted">(${r[n]}/${r[all]})</span>` : `<span class="muted">–</span>`);
  late.className = "grid2";
  for (const [title, p, n, all] of [["Porażki na czas", "lossPct", "lostOnTime", "losses"], ["Wygrane na czas", "winPct", "wonOnTime", "wins"]]) {
    const box = late.appendChild(document.createElement("div"));
    box.innerHTML = `<h3>${title}</h3>`;
    table(box, [{ key: "mode", label: "Tryb" }, ...[[t1, u1], [t2, u2]].map(([l, u], i) => ({ key: `p${i}`, label: shortName(u, 10), num: true, nowrap: true, html: (r) => share(of(l, r.mode), p, n, all) }))], modes.map((mode) => ({ mode, p0: of(t1, mode)?.[p] ?? -1, p1: of(t2, mode)?.[p] ?? -1 })));
  }
  el.append(late);

  el.insertAdjacentHTML("beforeend", `<h3 title="Porażki przez poddanie albo porzucenie partii przed 20. ruchem">Szybkie poddania (przed 20. ruchem)</h3>`);
  const q1 = quickResigns(g1), q2 = quickResigns(g2);
  el.insertAdjacentHTML("beforeend", `<div class="metrics">${metric(u1, q1.n, `${q1.pct}% porażek`)}${metric(u2, q2.n, `${q2.pct}% porażek`)}</div>`);

  const o1 = new Map(opponents(g1).map((o) => [o.opp.toLowerCase(), o]));
  const common = opponents(g2).filter((o) => o1.has(o.opp.toLowerCase())).slice(0, 10);
  el.insertAdjacentHTML("beforeend", `<h3>Wspólni rywale</h3><p class="lead">Procent wygranych, w nawiasie liczba partii.</p>`);
  if (!common.length) return info(el, "Brak wspólnych rywali z co najmniej 3 partiami u obu graczy.");
  table(el, [
    { key: "opp", label: "Rywal", fmt: (v) => shortName(v, 16) }, { key: "aw", label: shortName(u1, 10), num: true, nowrap: true, html: (r) => `${r.aw}% <span class="muted">(${r.an})</span>` },
    { key: "bw", label: shortName(u2, 10), num: true, nowrap: true, html: (r) => `${r.bw}% <span class="muted">(${r.bn})</span>` },
  ], common.map((o) => { const a = o1.get(o.opp.toLowerCase()); return { opp: o.opp, an: a.n, aw: a.winPct, bn: o.n, bw: o.winPct }; }), { scroll: true });
}

// Analiza partii wybranego gracza z porównania (Stockfish, Lichess).
export function tabCompareAna(el, g1, g2) {
  const [u1, u2] = names();
  let who = state.cmpAnaWho === 2 ? 2 : 1;
  el.insertAdjacentHTML("beforeend", `<div class="seg small sub-seg" id="cana-who"><button data-w="1">${esc(shortName(u1, 18))}</button><button data-w="2">${esc(shortName(u2, 18))}</button></div><div id="cana-box"></div>`);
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

export function tabCompareStats(el, g1, g2) {
  const [u1, u2] = names();
  const c1 = counts(g1), c2 = counts(g2);
  el.insertAdjacentHTML("beforeend", `<div class="metrics">
    ${metric("Partie", `${c1.n} / ${c2.n}`)}
    ${metric("Wygrane", `${pct(c1.W, c1.n)}% / ${pct(c2.W, c2.n)}%`)}
    ${metric("Remisy", `${pct(c1.D, c1.n)}% / ${pct(c2.D, c2.n)}%`)}
    ${metric("Porażki", `${pct(c1.L, c1.n)}% / ${pct(c2.L, c2.n)}%`)}
    ${metric("Czas gry", `${num(totalHours(g1))} h / ${num(totalHours(g2))} h`)}</div>`);

  const played = (m) => g1.concat(g2).filter((g) => g.mode === m).length;
  eloByMode(el, MODES.filter(played).sort((a, b) => played(b) - played(a)), (m) => [[g1, u1, "--p1"], [g2, u2, "--p2"]]
    .map(([l, n, c]) => [l.filter((g) => g.mode === m), n, c]).filter(([l]) => l.length).flatMap(([l, n, c]) => eloTraces(l, n, css(c))));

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

export function tabCompareHist(el, g1, g2) {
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

export function tabCompareTime(el, g1, g2) {
  const [u1, u2] = names();
  const pair = (keyFn, order, labelFn = (x) => x) => [[g1, u1, "--p1"], [g2, u2, "--p2"]].map(([l, n, c]) => {
    const t = winBar(groupWin(l, keyFn), order, n, css(c));
    return { ...t, x: t.x.map(labelFn) };
  });
  plot(chartBox(el, "Skuteczność wg godzin"), pair((g) => g.hour, Array.from({ length: 24 }, (_, i) => i)), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "% wygranych" } }, xaxis: { dtick: isNarrow() ? 3 : 1 } });
  plot(chartBox(el, "Skuteczność wg dni"), pair((g) => g.dow, [0, 1, 2, 3, 4, 5, 6], (d) => DAYS[d]), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "% wygranych" } }, xaxis: { categoryorder: "array", categoryarray: DAYS } });
  plot(chartBox(el, "Skuteczność wg długości partii"), pair((g) => lengthBin(g.moves), LENGTH_BINS), { ...LINE50, barmode: "group", yaxis: { range: [0, 100], title: { text: "% wygranych" } }, xaxis: { type: "category", categoryorder: "array", categoryarray: LENGTH_BINS } });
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
    const name = (path) => { if (!eng) return null; const c = new Chess(), fens = [c.fen()]; try { for (const m of path) { c.move(m); fens.push(c.fen()); } } catch { return null; } const n = eng.openingName(fens); return n && tOpening(n.replace(/^[A-E]\d\d /, ""), state.opLang); };
    const row = (x, good) => { const nm = name(x.path); return `<div class="fc"><span class="ii ${good ? "good" : "bad"}">${good ? "▲\uFE0E" : "▼\uFE0E"}</span><span><b>${esc(nm || fmtPath(x.path))}</b>${nm ? `<small>${esc(fmtPath(x.path))}</small>` : ""}<small>Ty ${x.me.score}% punktów (${plGames(x.me.n)}), ${esc(shortName(u2, 14))} ${x.opp.score}% (${plGames(x.opp.n)})</small></span></div>`; };
    box.innerHTML = `<h3>Plan na rywala: ${esc(shortName(u2, 18))}</h3>${plans.map((p) => `<h4>${p.c === "w" ? `${colorDot("w")}Gdy grasz białymi` : `${colorDot("b")}Gdy grasz czarnymi`}</h4>${p.facts.map((f) => `<div class="muted">${f}</div>`).join("")}${
      p.play.map((x) => row(x, true)).join("")}${p.avoid.map((x) => row(x, false)).join("")}${p.play.length || p.avoid.length ? "" : `<div class="muted">Za mało wspólnych linii z wyraźną różnicą.</div>`}`).join("")}
      ${tips.length ? `<h4>Słabości rywala</h4>${tips.map((x) => `<div>${esc(x)}</div>`).join("")}` : ""}
      <div class="muted fc-hint">▲ wypadasz tu lepiej niż zwykle, a rywal gorzej. ▼ odwrotnie, więc lepiej unikać. Liczą się linie, które obaj graliście co najmniej 4 razy: przy kilku partiach to tylko wskazówka.</div>`;
  };
  draw(null);
  engine().then((m) => { if (box.isConnected) draw(m); }).catch(() => { /* bez nazw też działa */ });
}

export function tabCompareOpen(el, g1, g2) {
  const [u1, u2] = names();
  rivalPlanBox(el, g1, g2);
  el.insertAdjacentHTML("beforeend", `<h3>Wyniki w debiutach</h3><p class="lead">Procent wygranych, w nawiasie liczba partii.</p>`);
  const score = (n, w) => (n ? `${w}% <span class="muted">(${n})</span>` : `<span class="muted">–</span>`);
  const grid = document.createElement("div");
  grid.className = "grid2";
  el.appendChild(grid);
  for (const [c, label] of [["w", `${colorDot("w")}Białe`], ["b", `${colorDot("b")}Czarne`]]) {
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
      { key: "name", label: "Debiut" }, { key: "aw", label: shortName(u1, 10), num: true, nowrap: true, html: (r) => score(r.an, r.aw) }, { key: "bw", label: shortName(u2, 10), num: true, nowrap: true, html: (r) => score(r.bn, r.bw) },
    ], rows);
  }
}

// Pojedynek (duelview.js): 1 na 1, kto lepszy i zmiany w czasie.
export function tabCompareDuel(el, g1, g2) {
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
