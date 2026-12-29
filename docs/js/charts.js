// Wykresy: wczytywanie Plotly, wspólny wygląd, paski wygranych i ranking.
import { isNarrow, esc, MODE_ICON, plGames, SMALL_SAMPLE } from "./ui.js";

// Plotly (duży plik) ładujemy dopiero przy pierwszym wykresie, żeby strona startowa i lista partii były lekkie.
// W docs/vendor leży mniejsza paczka „cartesian” (2.35.2): ma słupki, linie i mapę ciepła, których tu używamy.
// Najpierw własna kopia (docs/vendor/plotly), bo CDN bywa blokowany na komputerach (adblock, firmowa sieć);
// CDN jest tylko zapasem.
const PLOTLY_URLS = ["vendor/plotly/plotly.min.js", "https://cdn.jsdelivr.net/npm/plotly.js-cartesian-dist-min@2.35.2/plotly-cartesian.min.js"];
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

export function ensurePlotly() {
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

export const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// Wykresy rysujemy dopiero, gdy są blisko ekranu: zakładka z kilkoma wykresami otwiera się od razu,
// a te niżej powstają w trakcie przewijania.
export const chartObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    chartObserver.unobserve(e.target);
    e.target._show?.();
  }), { rootMargin: "500px 0px" })
  : null;
const whenVisible = (el) => (chartObserver ? new Promise((resolve) => { el._show = resolve; chartObserver.observe(el); }) : Promise.resolve());
export function plot(el, traces, layout = {}) {
  const base = {
    paper_bgcolor: css("--card"), plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: getComputedStyle(document.body).fontFamily, color: css("--muted"), size: isNarrow() ? 11 : 12 }, margin: { l: 50, r: 10, t: 36, b: 50 },
    legend: { orientation: "h", y: 1.02, yanchor: "bottom", x: 0, xanchor: "left" },
    xaxis: { gridcolor: css("--grid"), zerolinecolor: css("--grid"), showgrid: false },
    yaxis: { gridcolor: css("--grid"), zerolinecolor: css("--grid") },
    hoverlabel: { namelength: -1 }, dragmode: false,
  };
  // Wykresy są nieruchome: bez przesuwania, przybliżania i zmiany zakresu.
  const merged = { ...base, ...layout, dragmode: false, xaxis: { ...base.xaxis, ...layout.xaxis, fixedrange: true }, yaxis: { ...base.yaxis, ...layout.yaxis, fixedrange: true } };
  // Opis osi trzyma się liczb, a nie krawędzi karty.
  for (const ax of [merged.xaxis, merged.yaxis]) if (ax.title) { ax.title = { standoff: 10, ...ax.title }; ax.automargin = true; }
  if (!merged.xaxis.title) merged.margin = { ...merged.margin, b: Math.min(merged.margin.b, 34) };
  // Jedna seria nie potrzebuje legendy: mówi o niej tytuł.
  if (traces.filter((t) => t.showlegend !== false && t.type !== "heatmap").length < 2) merged.showlegend = false;
  else if (layout.legend?.y < 0) merged.margin.b = layout.margin.b;
  // Przy dwóch–trzech słupkach nie rozciągamy ich na całą szerokość.
  const bars = new Set(traces.filter((t) => t.type === "bar").flatMap((t) => t.x));
  if (bars.size && bars.size < 5 && !merged.bargap) merged.bargap = isNarrow() ? 0.4 : 1 - bars.size * 0.13;
  // Rysujemy w następnej klatce, gdy siatka (np. dwa wykresy obok siebie) ma już docelowe szerokości.
  ensurePlotly().catch(() => {});
  return whenVisible(el).then(ensurePlotly).then((P) => new Promise((resolve) => requestAnimationFrame(() => resolve(P.react(el, traces, merged, { displayModeBar: false, displaylogo: false, scrollZoom: false, doubleClick: false, responsive: true }))))).catch((e) => { el.innerHTML = `<div class="info">${esc(e.message)}</div>`; });
}

// Przy długim zakresie dzienne słupki są nieczytelne: grupujemy po tygodniach albo miesiącach.
export function activityBucket(games) {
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

export function chartBox(parent, title) {
  if (title) parent.insertAdjacentHTML("beforeend", `<h3>${esc(title)}</h3>`);
  const div = document.createElement("div");
  div.className = "chart";
  parent.appendChild(div);
  return div;
}

// Małe poziome paski zamiast wykresu, gdy kategorii jest niewiele. rows: [{label, value (0–100), text, color, dim}].
export function hbars(parent, title, rows, { mid = false } = {}) {
  parent.insertAdjacentHTML("beforeend", `${title ? `<h3>${esc(title)}</h3>` : ""}<div class="hbars${mid ? " mid" : ""}">${rows.map((r) =>
    `<div class="hb${r.dim ? " dim" : ""}"><span class="hb-l">${esc(r.label)}</span><span class="hb-t"><u style="width:${Math.max(1, Math.min(100, r.value))}%;background:${r.color}"></u></span><b>${r.value}%</b><span class="hb-n">${esc(r.text)}</span></div>`).join("")}</div>`);
}

export const winRows = (m, order) => order.filter((k) => m.has(k)).map((k) => {
  const { n, winPct } = m.get(k);
  return { label: k, value: winPct, text: plGames(n), dim: n < SMALL_SAMPLE, color: `var(${winPct > 50 ? "--win" : winPct < 50 ? "--loss" : "--draw"})` };
});

export const winBar = (m, order, name, color) => {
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
export const LINE50 = { shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 50, y1: 50, line: { dash: "dot", width: 1, color: "rgba(160,160,160,.7)" } }] };

// Przyciski zakresu i znacznik aktualnego rankingu na wykresach ELO.
export function eloLayout() {
  return {
    xaxis: {
      rangeselector: {
        buttons: [
          { count: 1, step: "month", stepmode: "backward", label: "1M" },
          { count: 6, step: "month", stepmode: "backward", label: "6M" },
          { count: 1, step: "year", stepmode: "backward", label: "1R" },
          { step: "all", label: "Całość" },
        ],
        bgcolor: css("--bg"), activecolor: css("--accent"), font: { color: css("--text"), size: 14 }, x: 0, y: 1.03, yanchor: "bottom",
      },
      type: "date", tickformat: "%m.%Y",
    },
    // Legenda pod wykresem, żeby nie nachodziła na przyciski zakresu (góra) ani ikonę resetu.
    legend: { orientation: "h", y: -0.16, yanchor: "top", x: 0.5, xanchor: "center" },
    margin: { l: 50, r: 44, t: 48, b: 50 },
  };
}

// Rekord na wykresie: król stoi na najwyższym punkcie. Pomijamy krótkie serie i rekord ustawiony właśnie teraz (stoi tam już bieżący wynik).
const records = (traces) => traces.filter((t) => t.mode === "lines" && t.y.length >= 10).flatMap((t) => {
  const top = t.y.reduce((b, v, i) => (v > t.y[b] ? i : b), 0);
  if (top > t.y.length * 0.94) return [];
  return [{ x: t.x[top], y: t.y[top], text: `<span style="font-size:22px">♚\uFE0E</span><br>${t.y[top]}`, showarrow: false, yanchor: "bottom", yshift: 2, font: { color: t.line.color, size: 12 } }];
});

// Linia rankingu rysuje się od pierwszej partii, a kropka z liczbą jedzie na jej końcu.
function runLine(box, traces) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const groups = box.querySelectorAll(".scatterlayer .trace"), ax = box._fullLayout?.yaxis, notes = [...box.querySelectorAll(".infolayer .annotation")];
  if (!ax?.p2l || groups.length !== traces.length) return;
  const runs = [];
  for (let i = 0; i + 1 < traces.length; i += 2) {
    const path = groups[i].querySelector(".js-line"), end = groups[i + 1], len = path?.getTotalLength?.();
    if (!len) continue;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.innerHTML = `<circle r="4" fill="${traces[i].line.color}"/><text x="8" y="4" font-size="12" fill="${traces[i].line.color}"></text>`;
    groups[i].append(g);
    path.style.strokeDasharray = `${len} ${len}`;
    end.style.opacity = 0;
    runs.push({ path, end, len, g });
  }
  notes.forEach((n) => { n.style.opacity = 0; });
  const token = (box._run = {}), t0 = performance.now();
  const stop = () => { runs.forEach(({ path, end, g }) => { path.style.strokeDasharray = path.style.strokeDashoffset = ""; end.style.opacity = ""; g.remove(); }); notes.forEach((n) => { n.style.transition = "opacity .4s"; n.style.opacity = ""; }); };
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / 1500)), e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2;
    if (box._run !== token || !box.isConnected || k === 1) return stop();
    for (const { path, len, g } of runs) {
      const p = path.getPointAtLength(len * e);
      path.style.strokeDashoffset = len * (1 - e);
      g.setAttribute("transform", `translate(${p.x} ${p.y})`);
      g.lastChild.textContent = Math.round(ax.p2l(p.y));
    }
    requestAnimationFrame(step);
  };
  step(t0);
}

// Jeden wykres rankingu z przełącznikiem trybu. modes: tryby z partiami, od najczęściej granego; traces(tryb) daje linie.
// Linia rankingu rysuje się tylko za pierwszym razem; po powrocie do trybu jest już gotowa.
const drawn = new Set();
export function eloByMode(parent, modes, traces) {
  if (!modes.length) return;
  parent.insertAdjacentHTML("beforeend", `<h3>Ranking${modes.length > 1 ? "" : ` ${modes[0]}`}</h3>${modes.length > 1 ? `<div class="f-seg elo-seg" role="group" aria-label="Tryb gry">${modes.map((m, i) => `<button type="button" data-v="${m}" aria-pressed="${!i}"${i ? "" : ' class="on"'}>${MODE_ICON[m] || ""}<span>${m}</span></button>`).join("")}</div>` : ""}`);
  const seg = parent.querySelector(".elo-seg"), box = chartBox(parent);
  const draw = (m) => { const t = traces(m); return plot(box, t, { ...eloLayout(), annotations: records(t) }).then(() => { const key = `${m}|${t.filter((x) => x.name).map((x) => x.name)}`; if (!drawn.has(key)) { drawn.add(key); runLine(box, t); } }); };
  seg?.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.classList.contains("on")) return;
    seg.querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    draw(b.dataset.v);
  });
  draw(modes[0]);
}

export function eloTraces(list, name, color) {
  const last = list[list.length - 1];
  return [
    { type: "scatter", mode: "lines", name, x: list.map((g) => g.date), y: list.map((g) => g.elo), line: { color, width: 1.6 }, hovertemplate: "%{x|%d.%m.%Y}: %{y}<extra>" + esc(name) + "</extra>" },
    { type: "scatter", mode: "markers+text", showlegend: false, x: [last.date], y: [last.elo], text: [String(last.elo)], textposition: "middle right", textfont: { color, size: 12 }, marker: { color, size: 8 }, hoverinfo: "skip", cliponaxis: false },
  ];
}
