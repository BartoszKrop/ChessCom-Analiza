// Zakładka „Statystyki”: Ogólne, Historia, Czas.
import { table, info, esc, wdlBar, state, plForm, plGames, MONTHS_PL, isNarrow, SMALL_SAMPLE, colorDot, num } from "./ui.js";
import {
  timeResults, opponents, counts, pct, totalHours, mostCommon, reasonShares, monthGrid, groupWin, dayHourGrid, lengthBin, LENGTH_BINS,
  movePace, streakEffect,
} from "./stats.js";
import { switchTab } from "./shell.js";
import { tOpening, tReason } from "./i18n.js";
import { MODES, DAYS } from "./parse.js";
import { plot, chartBox, eloTraces, eloByMode, css, hbars, activityBucket, winBar, LINE50, winRows } from "./charts.js";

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
    { key: "opp", label: "Rywal" }, { key: "n", label: "Gry", num: true }, { key: "winPct", label: "Wygr.", num: true, fmt: (v) => `${v}%` },
    { key: "bar", label: "W / R / P", html: wdlBar }, { key: "last", label: "Ostatnio", nowrap: true, fmt: (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}` },
  ], opps.slice(0, 20), { onRow: (r) => { state.anaPreset = { opp: r.opp }; switchTab("ana"); } });
  el.insertAdjacentHTML("beforeend", `<div class="info small">Wybierz rywala, żeby zobaczyć wasze partie.</div>`);
}

export function tabStats(el, games) {
  const c = counts(games);
  // Najważniejsza liczba na dużym kafelku, reszta obok na małych.
  el.insertAdjacentHTML("beforeend", `<div class="hero-tiles"><div class="ht-big"><small>Wygrane</small><b class="value">${pct(c.W, c.n)}%</b>
      <div class="ht-bar" aria-hidden="true"><i class="w" style="flex:${c.W}"></i><i class="d" style="flex:${c.D}"></i><i class="l" style="flex:${c.L}"></i></div>
      <span><em>${c.W} ${plForm(c.W, "wygrana", "wygrane", "wygranych")}</em>${c.D ? `<em>${c.D} ${plForm(c.D, "remis", "remisy", "remisów")}</em>` : ""}<em>${c.L} ${plForm(c.L, "porażka", "porażki", "porażek")}</em></span></div>
    <div><small>Partie</small><b>${c.n}</b></div><div><small>Czas gry</small><b>${num(totalHours(games))} h</b></div></div>`);
  const favW = mostCommon(games.filter((g) => g.color === "w").map((g) => g.group));
  const favB = mostCommon(games.filter((g) => g.color === "b").map((g) => g.group));
  el.insertAdjacentHTML("beforeend", `<div class="callout"><b>Ulubione debiuty:</b><div class="fav"><span>${colorDot("w")}<b>${esc(favW ? tOpening(favW, state.opLang) : "Brak")}</b></span><span>${colorDot("b")}<b>${esc(favB ? tOpening(favB, state.opLang) : "Brak")}</b></span></div></div>`);

  const byMode = MODES.map((m) => [m, games.filter((g) => g.mode === m)]).filter(([, l]) => l.length).sort((a, b) => b[1].length - a[1].length);
  eloByMode(el, byMode.map(([m]) => m), (mode) => {
    const list = byMode.find(([m]) => m === mode)[1];
    return [...new Set(list.map((g) => g.account))].flatMap((acc, i) => eloTraces(list.filter((g) => g.account === acc), acc, i ? css("--draw") : css("--accent")));
  });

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

export function tabHist(el, games) {
  const cal = monthGrid(games);
  const calBox = chartBox(el, "Kalendarz aktywności (partie w miesiącu)");
  calBox.style.height = `${Math.max(cal.years.length * 34 + 40, 110)}px`;
  plot(calBox, [{
    type: "heatmap", x: MONTHS_PL, y: cal.years.map(String), z: cal.z, xgap: 3, ygap: 3,
    text: cal.z.map((row) => row.map((v) => (v ? String(v) : ""))), texttemplate: "%{text}",
    textfont: { size: isNarrow() ? 10 : 12 }, // bez koloru: Plotly dobiera jasny albo ciemny do tła pola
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
  ], { barmode: "stack", xaxis: { type: "date", tickformat: b.label === "dzień" ? "%d.%m" : "%m.%Y" },
    yaxis: { tickformat: "d", ...(Math.max(...days.map((d, i) => by("W")[i] + by("D")[i] + by("L")[i])) <= 5 ? { dtick: 1 } : {}) } });

  el.insertAdjacentHTML("beforeend", "<h3>Wyniki miesięczne</h3>");
  const months = [...groupWin(games, (g) => g.month)].sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([month, e]) => ({ month, n: e.n, w: e.w, d: e.d, l: e.l, winPct: e.winPct }));
  table(el, [
    { key: "month", label: "Miesiąc", nowrap: true, fmt: (m) => `${MONTHS_PL[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` }, { key: "n", label: "Gry", num: true }, { key: "w", label: "W", num: true },
    { key: "d", label: "R", num: true }, { key: "l", label: "P", num: true }, { key: "winPct", label: "Wygr.", num: true, fmt: (v) => `${v}%` },
  ], months, { scroll: true });
}

export function tabTime(el, games) {
  timeResultsBox(el, games);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  el.insertAdjacentHTML("beforeend", `<div class="info small">Zielone słupki: powyżej 50% wygranych, czerwone: poniżej. Przygaszone: mniej niż ${SMALL_SAMPLE} partii, więc wynik jest mało wiarygodny.</div>`);
  plot(chartBox(el, "Skuteczność wg godzin"), [winBar(groupWin(games, (g) => g.hour), hours, "Wygrane")], { ...LINE50, yaxis: { range: [0, 100], title: { text: "% wygranych" } }, xaxis: { dtick: isNarrow() ? 3 : 1, title: { text: "Godzina" } } });
  const dayBar = winBar(groupWin(games, (g) => g.dow), [0, 1, 2, 3, 4, 5, 6], "Wygrane");
  plot(chartBox(el, "Skuteczność wg dni"), [{ ...dayBar, x: dayBar.x.map((d) => DAYS[d]) }], { ...LINE50, yaxis: { range: [0, 100], title: { text: "% wygranych" } } });

  const hm = dayHourGrid(games);
  const hmBox = chartBox(el, "Kiedy grasz najlepiej (dzień × godzina)");
  hmBox.classList.add("tall");
  plot(hmBox, [{
    type: "heatmap", x: hours, y: DAYS, z: hm.z, customdata: hm.n, zmin: 30, zmax: 70, xgap: 2, ygap: 2,
    colorscale: [[0, css("--loss")], [0.5, css("--grid")], [1, css("--win")]],
    hovertemplate: "%{y}, %{x}:00 · win %{z}% (%{customdata} partii)<extra></extra>", hoverongaps: false,
    colorbar: { title: { text: "% wygranych" }, thickness: 10, outlinewidth: 0 },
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
  }), { barmode: "group", yaxis: { range: [0, 118], title: { text: "% wygranych następnej partii" } } });
}
