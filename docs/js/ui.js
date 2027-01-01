// Wspólne drobiazgi interfejsu: stan aplikacji (`state`), localStorage, ikony, ulubione, tabela, kafelek liczby, nazwy miesięcy.

export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Ikony interfejsu: jeden liniowy styl, kolor z otoczenia (currentColor).
const UI_ICONS = {
  ana: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16M4 12h16"/><path d="M12 4h8v8h-8zM4 12h8v8H4z" fill="currentColor" fill-opacity=".35" stroke="none"/>',
  stats: '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9"/>',
  ins: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.6.6-1 1.2-1 2v1.5h-5V16.5c0-.8-.4-1.4-1-2z"/>',
  open: '<path d="M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5zM12 6v14.5"/>',
  h2h: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 19c0-3 2.5-5 5.5-5 1.6 0 3 .5 4 1.5M21.5 19c0-3-2.5-5-5.5-5-1.6 0-3 .5-4 1.5"/>',
  rapid: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5M12 2.5V5"/>',
  blitz: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.500H12z"/>',
  bullet: '<path d="M12 7h5c3 1 4.500 3 4.500 5s-1.500 4-4.500 5h-5zM3 9h6M2 12h7M3 15h6"/>',
  cel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  proba: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.800-3l-5-9V3M7.500 15h9"/>',
  trofeum: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6"/>',
  gwiazdka: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.050 5.900L12 16.900l-5.250 2.800 1.050-5.900-4.300-4.100 5.900-.8z"/>',
  remis: '<path d="M5 9h14M5 15h14"/>',
  flaga: '<path d="M5 21V4M5 4h13l-2 4 2 4H5"/>',
  zarowka: '<path d="M9 18h6M10 21h4M8.500 14.500A6 6 0 1 1 15.500 14.500c-.6.600-1 1.2-1 2v1.500h-5V16.500c0-.8-.4-1.4-1-2z"/>',
  wykres: '<path d="M3 17l5-6 4 3 4-7 5 5M3 21h18"/>',
  forma: '<path d="M3 16l6-6 4 4 8-8M15 6h6v6"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M2 13h3M19 13h3"/>',
  poczatek: '<path d="M6 5v14M19 5l-9 7 9 7z"/>',
  wstecz: '<path d="M16 5 7 12l9 7z"/>',
  graj: '<path d="M7 4.500v15L20 12z" fill="currentColor"/>',
  pauza: '<path d="M8 5v14M16 5v14" stroke-width="3.400"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="M10 9v6l5-3z" fill="currentColor"/>',
  dalej: '<path d="M8 5l9 7-9 7z"/>',
  koniec: '<path d="M18 5v14M5 5l9 7-9 7z"/>',
  powrot: '<path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>',
  obroc: '<path d="M8 4v16M8 4 4 8M8 4l4 4M16 20V4M16 20l-4-4M16 20l4-4"/>',
  zamknij: '<path d="M6 6l12 12M18 6 6 18"/>',
  udostepnij: '<path d="M12 15V3M12 3 8 7M12 3l4 4M6 11H5v10h14V11h-1"/>',
  pobierz: '<path d="M12 4v11M12 15l-4-4M12 15l4-4M5 20h14"/>',
  klodka: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  pawn: '<circle cx="12" cy="7" r="3.5"/><path d="M9 10.5h6M10.5 10.5c0 3-1 5-3 7h9c-2-2-3-4-3-7M6 20.5h12"/>',
  knight: '<path d="M7 21h11M9 21c0-5 1-7 3-9-3 0-5-2-5-4l4-5 1 2 4 2v5c0 4 2 5 2 9"/>',
};
export const uiIcon = (k, size = 20) => `<svg class="ui" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICONS[k]}</svg>`;
export const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* brak dostępu */ } },
};

// Ulubione partie (gwiazdka): lista linków w localStorage.
export const FAV_KEY = "favGames";
export const favSet = () => { try { return new Set(JSON.parse(store.get(FAV_KEY, "[]"))); } catch { return new Set(); } };
export const isFav = (g) => !!g?.link && favSet().has(g.link);
export function toggleFav(g) {
  const f = favSet();
  const on = !f.has(g.link);
  if (on) f.add(g.link); else f.delete(g.link);
  store.set(FAV_KEY, JSON.stringify([...f]));
  document.querySelectorAll(`.fav-btn[data-link="${CSS.escape(g.link)}"]`).forEach((b) => {
    b.textContent = on ? "★" : "☆"; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
  });
  return on;
}

export const favBtn = (g, cls = "") => g.link ? `<button class="fav-btn ${cls} ${isFav(g) ? "on" : ""}" data-link="${esc(g.link)}" aria-pressed="${isFav(g)}" aria-label="Ulubiona partia" title="Ulubiona partia">${isFav(g) ? "★" : "☆"}</button>` : "";
export const state = {
  scope: "single",
  data: null,     // { name, profile, games, platforms, sources: [[user, plat], ...] }
  rival: null,    // { name, plat, user, games }
  view: "my",
  tab: null,
  opLang: store.get("opLang", "pl"),
  filters: { from: "", to: "", mode: "", colors: ["w", "b"], hourMin: 0, hourMax: 23 },
  insMonth: null, // miesiąc pokazywany w „Wnioski”
  anaPreset: null, // np. { group } po kliknięciu debiutu
  wantLatest: false, // ?latest=1: po wczytaniu otwórz ostatnią partię
  skipLatest: false, // ?latest=0
  freshIn: new Set(), // z nich te, których wejście na listę jeszcze się nie odegrało
  freshLinks: new Set(), // partie dociągnięte przed chwilą
  analysisRev: 0, // rośnie po każdej nowej analizie: „Wnioski” rysują się wtedy od nowa
  latestSession: null, // link ostatniej partii otwartej trybem „od razu ostatni mecz”
  nextSfDepth: null, // głębokość następnej otwieranej analizy
  nextSfPly: 0, // przykład przy wzorcu: otwórz analizę od razu na tym ruchu
};
export function toast(text, ms = 2200) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), ms);
}

export const isNarrow = () => bottomNav(); // jeden próg telefonu (760 px), jak w style.css
export const shortName = (n, max = 12) => (n.length > max ? n.slice(0, max - 1) + "…" : n);
// Win% w kategoriach (Map z groupWin): kolor względem 50%, małe próbki przygaszone.
export const plGames = (n) => `${n} ${n === 1 ? "partia" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "partie" : "partii"}`;
export function info(parent, text) {
  parent.insertAdjacentHTML("beforeend", `<div class="info">${esc(text)}</div>`);
}

// Wyjaśnienie liczb schowane pod „Jak to liczymy”, żeby nie zasłaniało samych wniosków.
export const how = (text, title = "Jak to liczymy") => `<details class="how"><summary>${esc(title)}</summary><div>${esc(text)}</div></details>`;
export function table(parent, cols, rows, { scroll = false, onRow = null } = {}) {
  // cols: [{key, label, num, fmt, html}]; scroll: ogranicza wysokość długich tabel; onRow: klik w wiersz
  const wrap = document.createElement("div");
  wrap.className = scroll ? "table-wrap scroll" : "table-wrap";
  let sortKey = null, asc = false;
  const draw = () => {
    const data = sortKey ? [...rows].sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : -1) * (asc ? 1 : -1)) : rows;
    wrap.innerHTML = `<table><thead><tr>${cols.map((c) => `<th class="${c.num ? "num" : ""} ${c.nowrap ? "nowrap" : ""}" data-k="${c.key}">${c.labelHtml || esc(c.label)}</th>`).join("")}</tr></thead>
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

export function metric(label, value, sub = "", subHtml = "", iconHtml = "") {
  return `<div class="metric"><div class="label">${iconHtml ? `${iconHtml} ` : ""}${esc(label)}</div><div class="value">${esc(value)}</div>${sub || subHtml ? `<div class="sub">${subHtml || esc(sub)}</div>` : ""}</div>`;
}

// Słupki Win%: bez koloru gracza kolorujemy względem 50%, a małe próbki (< 10 partii) przygaszamy.
export const SMALL_SAMPLE = 10;
// Na wąskich ekranach zakładki są paskiem na dole (ten sam próg co w style.css).
export const bottomNav = () => matchMedia("(max-width: 760px)").matches;
const MONTHS_FULL = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
export const monthName = (ym) => `${MONTHS_FULL[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
// Liczby z ułamkiem po polsku (przecinek). Oceny silnika (+0.4) zostają jak w zapisie szachowym.
export const num = (v) => (typeof v === "number" ? v.toLocaleString("pl-PL", { maximumFractionDigits: 1 }) : v);
// Odmiana po liczbie: 1 partia, 2 partie, 5 partii.
export const plForm = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
export const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : String(v));
export const wdlBar = (r) => `<div class="wdl" title="W ${r.w} / R ${r.d} / P ${r.l}"><i style="width:${(r.w / r.n) * 100}%;background:var(--win)"></i><i style="width:${(r.d / r.n) * 100}%;background:var(--draw)"></i><i style="width:${(r.l / r.n) * 100}%;background:var(--loss)"></i></div>`;
export const MONTHS_PL = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
export const resultMark = (r) => `<span class="res-mark ${r}">${{ W: "Wygrana", L: "Porażka", D: "Remis" }[r] || "–"}</span>`;
export const MODE_ICON = { Blitz: uiIcon("blitz", 14), Rapid: uiIcon("rapid", 14), Bullet: uiIcon("bullet", 14) };
export const colorDot = (c) => `<span class="gc-color ${c}" aria-hidden="true"></span>`;
export const names = () => [state.data.name, state.rival.name];
