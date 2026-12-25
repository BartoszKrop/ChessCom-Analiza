// Pojedynek z wybranym graczem: bilans 1 na 1, porównanie w kategoriach i zmiany w czasie. Czyste funkcje, bez DOM.
// Partie są posortowane od najstarszej i widziane z perspektywy właściciela listy (W = jego wygrana).
import { SESSION_GAP, pct, counts, groupWin, eloChange, totalHours, mostCommon, timeResults, quickResigns } from "./stats.js?v=153";
import { MODES } from "./parse.js?v=153";

const MATE = new Set(["checkmated", "mate"]);
const wins = (l) => l.reduce((s, g) => s + (g.result === "W"), 0);
const mean = (l) => (l.length ? l.reduce((s, v) => s + v, 0) / l.length : null);

export const directGames = (games, rival, plat) => games.filter((g) => g.platform === plat && g.opp.toLowerCase() === rival.toLowerCase());

// ---------------------------------------------------------------- 1 na 1
// Bilans po każdej partii: v = moje wygrane minus wygrane rywala.
export function balance(h) {
  let v = 0;
  return h.map((g) => (v += g.result === "W" ? 1 : g.result === "L" ? -1 : 0));
}

// Ile razy zmieniło się prowadzenie (remis w bilansie sam w sobie nie jest zmianą) i po której partii ostatnio.
export function leadChanges(h) {
  let lead = 0, n = 0, last = null;
  balance(h).forEach((v, i) => {
    const s = Math.sign(v);
    if (!s || s === lead) return;
    if (lead) { n++; last = h[i]; }
    lead = s;
  });
  return { n, last };
}

// Najdłuższe serie wygranych obu stron i seria trwająca teraz. Remis przerywa serię.
export function streaks(h) {
  const best = { W: null, L: null };
  let type = null, run = [];
  for (const g of h) {
    if (g.result === type) run.push(g); else { type = g.result; run = [g]; }
    if (type !== "D" && run.length > (best[type]?.n || 0)) best[type] = { n: run.length, from: run[0], to: g };
  }
  return { me: best.W, opp: best.L, now: type && type !== "D" ? { who: type === "W" ? "me" : "opp", n: run.length } : null };
}

// Mecze: partie rozegrane bez przerwy dłuższej niż 2 godziny.
export function matches(h, gap = SESSION_GAP) {
  const out = [];
  let last = null;
  for (const g of h) {
    if (last === null || g.endTs - last > gap) out.push([]);
    out[out.length - 1].push(g);
    last = g.endTs;
  }
  return out.map((games) => { const c = counts(games); return { games, day: games[0].day, w: c.W, d: c.D, l: c.L }; });
}

// Co się dzieje w następnej partii tego samego meczu, gdy ktoś przegra: { me: {n, w}, opp: {n, w} }.
export function rematches(h, gap = SESSION_GAP) {
  const out = { me: { n: 0, w: 0 }, opp: { n: 0, w: 0 } };
  for (const { games } of matches(h, gap)) for (let i = 1; i < games.length; i++) {
    const prev = games[i - 1].result, cur = games[i].result;
    if (prev === "L") { out.me.n++; out.me.w += cur === "W"; }
    if (prev === "W") { out.opp.n++; out.opp.w += cur === "L"; }
  }
  return out;
}

// Okresy na wykresy: miesiące, a przy dłuższej historii kwartały albo lata. Zwraca też puste okresy pośrodku.
export function periods(games) {
  if (!games.length) return { unit: "miesiąc", keys: [], keyOf: () => "" };
  const idx = (g) => Number(g.month.slice(0, 4)) * 12 + Number(g.month.slice(5, 7)) - 1;
  let a = Infinity, b = -Infinity;
  for (const g of games) { const i = idx(g); if (i < a) a = i; if (i > b) b = i; }
  const size = b - a < 14 ? 1 : b - a < 45 ? 3 : 12, unit = { 1: "miesiąc", 3: "kwartał", 12: "rok" }[size];
  const name = (p) => { const m = p * size, y = Math.floor(m / 12); return size === 12 ? String(y) : size === 3 ? `${"I,II,III,IV".split(",")[(m % 12) / 3]} kw. ${String(y).slice(2)}` : `${String((m % 12) + 1).padStart(2, "0")}.${y}`; };
  const p0 = Math.floor(a / size), p1 = Math.floor(b / size);
  return { unit, keys: Array.from({ length: p1 - p0 + 1 }, (_, i) => name(p0 + i)), keyOf: (g) => name(Math.floor(idx(g) / size)) };
}

export function byPeriod(h, p = periods(h)) {
  const m = groupWin(h, p.keyOf);
  return p.keys.map((key) => ({ key, ...(m.get(key) || { n: 0, w: 0, d: 0, l: 0, winPct: 0 }) }));
}

// Najciekawsze partie między Wami. Każdy rekord: { kind, who: "me" | "opp" | null, game, value }.
export function records(h) {
  const out = [];
  const best = (list, val) => list.reduce((b, g) => (b && val(b) >= val(g) ? b : g), null);
  for (const [who, res] of [["me", "W"], ["opp", "L"]]) {
    const g = best(h.filter((x) => x.result === res && MATE.has(x.reason) && x.moves >= 2), (x) => -x.moves);
    if (g) out.push({ kind: "mate", who, game: g, value: g.moves });
  }
  // Niespodzianka: wygrana słabszego rankingiem.
  const gap = (g) => (g.result === "W" ? g.oppElo - g.elo : g.elo - g.oppElo);
  const u = best(h.filter((g) => g.result !== "D" && g.elo && g.oppElo && gap(g) >= 30), gap);
  if (u) out.push({ kind: "upset", who: u.result === "W" ? "me" : "opp", game: u, value: gap(u) });
  const long = best(h, (g) => g.moves);
  if (long && long.moves >= 40) out.push({ kind: "long", who: long.result === "W" ? "me" : long.result === "L" ? "opp" : null, game: long, value: long.moves });
  return out;
}

const DAYPART = [["Rano (5–12)", 5, 12], ["Po południu (12–18)", 12, 18], ["Wieczorem (18–23)", 18, 23], ["W nocy (23–5)", 23, 29]];
export const dayPart = (hour) => DAYPART.find(([, a, b]) => (hour < 5 ? hour + 24 : hour) >= a && (hour < 5 ? hour + 24 : hour) < b)[0];

// Bilans w podgrupach: kolor, tryb, długość, pora dnia. Pokazujemy tylko podziały, które mają co najmniej dwie grupy.
export function splits(h) {
  const LEN = ["Do 25 ruchów", "26–40 ruchów", "Ponad 40 ruchów"];
  const defs = [
    ["Kolor", (g) => (g.color === "w" ? "Grasz białymi" : "Grasz czarnymi"), ["Grasz białymi", "Grasz czarnymi"]],
    ["Tryb", (g) => g.mode, [...MODES].reverse()],
    ["Długość partii", (g) => LEN[g.moves <= 25 ? 0 : g.moves <= 40 ? 1 : 2], LEN],
    ["Pora dnia", (g) => dayPart(g.hour), DAYPART.map((d) => d[0])],
  ];
  return defs.map(([title, key, order]) => { const m = groupWin(h, key); return { title, rows: order.filter((k) => m.has(k)).map((k) => ({ label: k, ...m.get(k) })) }; })
    .filter((s) => s.rows.length > 1);
}

// Średni czas ruchu obu graczy w ich wspólnych partiach (czasy rywala bierzemy z jego listy, po adresie partii).
export function directTempo(h, rivalGames) {
  const by = new Map(rivalGames.filter((g) => g.link).map((g) => [g.link, g])), a = [], b = [];
  for (const g of h) {
    const r = by.get(g.link);
    if (!r || g.moveTimes.length < 5 || r.moveTimes.length < 5) continue;
    a.push(...g.moveTimes); b.push(...r.moveTimes);
  }
  return a.length >= 50 ? { me: mean(a), opp: mean(b) } : null;
}

// ---------------------------------------------------------------- prognoza
export const expected = (elo, opp) => 1 / (1 + 10 ** ((opp - elo) / 400));

// Spodziewana część punktów w każdym trybie: z rankingów, poprawiona o ostatnie bezpośrednie partie (30 najnowszych).
export function forecast(a, b, h, weight = 15) {
  const out = [];
  for (const mode of [...MODES].reverse()) {
    const x = a.filter((g) => g.mode === mode).at(-1), y = b.filter((g) => g.mode === mode).at(-1);
    if (!x || !y) continue;
    const base = expected(x.elo, y.elo), d = h.filter((g) => g.mode === mode).slice(-30), c = counts(d);
    const p = (base * weight + c.W + c.D / 2) / (weight + d.length);
    out.push({ mode, p, elo: x.elo, oppElo: y.elo, n: d.length, last: Math.min(x.endTs, y.endTs) });
  }
  return out;
}

// ---------------------------------------------------------------- kto lepszy
export function sharedMode(a, b, min = 1) {
  const n = (l, m) => l.reduce((s, g) => s + (g.mode === m), 0);
  return MODES.map((m) => [m, Math.min(n(a, m), n(b, m))]).filter(([, k]) => k >= min).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
}

const afterLoss = (games) => {
  const out = [];
  games.forEach((g, i) => { const p = games[i - 1]; if (p && p.result === "L" && g.endTs - p.endTs <= SESSION_GAP) out.push(g); });
  return out;
};
const MIN_CAT = 15;

// Kategorie z punktem dla lepszego. `comparable`: rankingi z tej samej platformy. Różnica poniżej progu `tie` to remis.
export function categories(a, b, comparable) {
  const out = [];
  const add = (group, label, x, y, unit, { tie = 0, low = false, hint = "" } = {}) => {
    if (x === null || y === null) return;
    const d = low ? y - x : x - y;
    out.push({ group, label, a: x, b: y, unit, hint, low, winner: Math.abs(d) <= tie ? null : d > 0 ? "me" : "opp" });
  };
  const rate = (group, label, f, hint) => {
    const p = [a, b].map((l) => { const s = f(l); return s.length >= MIN_CAT ? pct(wins(s), s.length) : null; });
    add(group, label, p[0], p[1], "%", { tie: 2, hint });
  };
  if (comparable) for (const m of [...MODES].reverse()) {
    const x = a.filter((g) => g.mode === m), y = b.filter((g) => g.mode === m);
    if (x.length >= 10 && y.length >= 10) add("Ranking", m, x.at(-1).elo, y.at(-1).elo, "", { tie: 10 });
  }
  const mode = sharedMode(a, b, 10);
  if (mode) add("Forma", `Zmiana rankingu ${mode}`, eloChange(a, mode), eloChange(b, mode), "±", { tie: 5, hint: "ostatnie 30 dni grania" });
  rate("Forma", "Ostatnie 50 partii", (l) => l.slice(-50), "wygrane");
  rate("Skuteczność", "Białymi", (l) => l.filter((g) => g.color === "w"), "wygrane");
  rate("Skuteczność", "Czarnymi", (l) => l.filter((g) => g.color === "b"), "wygrane");
  rate("Skuteczność", "Z silniejszymi", (l) => l.filter((g) => g.elo && g.oppElo - g.elo >= 50), "wygrane, rywal o 50+ pkt wyżej");
  rate("Skuteczność", "Długie partie", (l) => l.filter((g) => g.moves > 40), "wygrane, ponad 40 ruchów");
  rate("Głowa i zegar", "Po porażce", afterLoss, "wygrane w następnej partii");
  const st = [a, b].map((l) => streaks(l).me?.n ?? null);
  add("Głowa i zegar", "Najdłuższa seria wygranych", st[0], st[1], "");
  const share = (label, f, hint) => { const [x, y] = [f(a), f(b)]; if (x && y && x.losses >= MIN_CAT && y.losses >= MIN_CAT) add("Głowa i zegar", label, x.v, y.v, "%", { tie: 2, low: true, hint }); };
  share("Porażki na czas", (l) => { const t = timeResults(l)[0]; return t && { losses: t.losses, v: t.lossPct }; }, "mniej znaczy lepiej");
  share("Szybkie poddania", (l) => { const q = quickResigns(l); return { losses: q.losses, v: q.pct }; }, "przed 20. ruchem, mniej znaczy lepiej");
  return out;
}

const tempo = (l) => { let s = 0, n = 0; for (const g of l) for (const t of g.moveTimes) { s += t; n++; } return n >= 100 ? s / n : null; };
const share = (l, f) => (l.length ? (l.filter(f).length / l.length) * 100 : 0);

// Jak bardzo pokrywają się debiuty (0–100): wspólna część udziałów, osobno białymi i czarnymi.
export function repertoireMatch(a, b) {
  const parts = ["w", "b"].map((c) => {
    const x = a.filter((g) => g.color === c), y = b.filter((g) => g.color === c);
    if (x.length < 10 || y.length < 10) return null;
    const mx = groupWin(x, (g) => g.group), my = groupWin(y, (g) => g.group);
    let s = 0;
    for (const [k, e] of mx) if (my.has(k)) s += Math.min(e.n / x.length, my.get(k).n / y.length);
    return s * 100;
  }).filter((v) => v !== null);
  return parts.length ? Math.round(mean(parts)) : null;
}

// Fakty o stylu gry bez wskazywania lepszego. Tempo liczymy w trybie, w który obaj grają najwięcej.
export function styleOf(games, mode) {
  const w = games.filter((g) => g.result === "W"), fav = (c) => mostCommon(games.filter((g) => g.color === c).map((g) => g.group));
  return {
    n: games.length, hours: totalHours(games), moves: mean(games.map((g) => g.moves)), tempo: tempo(games.filter((g) => g.mode === mode)),
    matePct: w.length ? pct(w.filter((g) => MATE.has(g.reason)).length, w.length) : null,
    white: fav("w"), black: fav("b"), part: mostCommon(games.map((g) => dayPart(g.hour))), dow: mostCommon(games.map((g) => g.dow)), mode: mostCommon(games.map((g) => g.mode)),
  };
}

// Tytuły dla tego z Was, kto w danej rzeczy wyraźnie się wyróżnia. { title, why, who }.
export function titles(a, b, mode) {
  if (a.length < 30 || b.length < 30) return [];
  const out = [], one = (v) => v.toFixed(1).replace(".", ",");
  const give = (title, x, y, min, why) => { if (x !== null && y !== null && Math.abs(x - y) >= min) out.push({ title, who: x > y ? "me" : "opp", why: why(Math.max(x, y), Math.min(x, y)) }); };
  const p = (f) => [share(a, f), share(b, f)], r = Math.round;
  give("Nocny marek", ...p((g) => g.hour >= 23 || g.hour < 5), 8, (x, y) => `${r(x)}% partii po 23:00, u drugiej strony ${r(y)}%`);
  give("Ranny ptaszek", ...p((g) => g.hour >= 5 && g.hour < 10), 8, (x, y) => `${r(x)}% partii przed 10:00, u drugiej strony ${r(y)}%`);
  give("Weekendowy wojownik", ...p((g) => g.dow >= 5), 10, (x, y) => `${r(x)}% partii w weekendy, u drugiej strony ${r(y)}%`);
  const ta = tempo(a.filter((g) => g.mode === mode)), tb = tempo(b.filter((g) => g.mode === mode));
  if (ta && tb && Math.max(ta, tb) / Math.min(ta, tb) >= 1.15) out.push({ title: "Szybka ręka", who: ta < tb ? "me" : "opp", why: `${one(Math.min(ta, tb))} s na ruch w ${mode}, druga strona ${one(Math.max(ta, tb))} s` });
  give("Maratończyk", mean(a.map((g) => g.moves)), mean(b.map((g) => g.moves)), 3, (x, y) => `średnio ${r(x)} ruchów na partię, druga strona ${r(y)}`);
  const wa = a.filter((g) => g.result === "W"), wb = b.filter((g) => g.result === "W"), mate = (g) => MATE.has(g.reason);
  if (wa.length >= 15 && wb.length >= 15) give("Kat królów", share(wa, mate), share(wb, mate), 8, (x, y) => `${r(x)}% wygranych matem, druga strona ${r(y)}%`);
  const kinds = [a, b].map((l) => { const m = groupWin(l, (g) => `${g.color}${g.group}`); return [...m.values()].filter((e) => e.n >= 3).length / Math.sqrt(l.length); });
  if (Math.max(...kinds) / Math.max(.01, Math.min(...kinds)) >= 1.4) out.push({ title: "Odkrywca debiutów", who: kinds[0] > kinds[1] ? "me" : "opp", why: "najbardziej urozmaicone otwarcia na liczbę partii" });
  return out;
}

// ---------------------------------------------------------------- w czasie
const PROVISIONAL = 20; // pierwsze partie na koncie: ranking dopiero się ustala

// Ranking na koniec każdego dnia z partią.
export function eloDays(games, mode) {
  const out = [];
  for (const g of games) if (g.mode === mode && g.elo) { const l = out.at(-1); if (l?.day === g.day) l.elo = g.elo; else out.push({ day: g.day, elo: g.elo }); }
  return out;
}

// Różnica rankingu (ja − rywal) od dnia, w którym obaj mają już ranking.
export function eloGap(a, b, mode) {
  const x = eloDays(a, mode), y = eloDays(b, mode);
  if (!x.length || !y.length) return null;
  const days = [...new Set([...x, ...y].map((d) => d.day))].sort(), out = [];
  let i = -1, j = -1;
  for (const day of days) {
    while (x[i + 1]?.day <= day) i++;
    while (y[j + 1]?.day <= day) j++;
    if (i >= 0 && j >= 0) out.push({ day, gap: x[i].elo - y[j].elo });
  }
  let lead = 0, since = null, changes = 0, top = null, low = null;
  for (const d of out) {
    const s = Math.sign(d.gap);
    if (s && s !== lead) { if (lead) changes++; lead = s; since = d.day; }
    if (d.gap > 0 && (!top || d.gap > top.gap)) top = d;
    if (d.gap < 0 && (!low || d.gap < low.gap)) low = d;
  }
  return { series: out, now: out.at(-1).gap, since, changes, top, low };
}

// Ranking po n-tej partii w trybie (do porównania tempa rozwoju bez względu na daty).
export function eloByGame(games, mode, max = 400) {
  const l = games.filter((g) => g.mode === mode && g.elo), step = Math.max(1, Math.ceil(l.length / max));
  return l.map((g, i) => ({ n: i + 1, elo: g.elo })).filter((_, i) => i % step === 0 || i === l.length - 1);
}

// Kto pierwszy przebił kolejne setki rankingu. Ranking startowy to nie osiągnięcie, więc zaczynamy od najniższego
// punktu między 20. a 100. partią; niższych progów po późniejszym spadku już nie liczymy.
function reached(games, mode) {
  const l = games.filter((g) => g.mode === mode && g.elo), out = new Map();
  if (l.length <= PROVISIONAL) return null;
  let from = PROVISIONAL - 1;
  for (let i = from; i < Math.min(l.length, 100); i++) if (l[i].elo < l[from].elo) from = i;
  const start = l[from].elo;
  let next = (Math.floor(start / 100) + 1) * 100;
  for (let i = from + 1; i < l.length; i++) for (; next <= l[i].elo; next += 100) out.set(next, { day: l[i].day, n: i + 1 });
  return { start, at: out };
}
export function milestones(a, b, mode) {
  const x = reached(a, mode), y = reached(b, mode);
  if (!x || !y) return [];
  return [...new Set([...x.at.keys(), ...y.at.keys()])].sort((p, q) => q - p).map((level) => {
    const me = x.at.get(level) || null, opp = y.at.get(level) || null;
    // Bez daty: albo ten poziom był już na starcie (i nigdy nie trzeba było go zdobywać), albo jeszcze przed graczem.
    const had = { me: !me && x.start >= level, opp: !opp && y.start >= level };
    const first = had.me || had.opp ? null : !opp ? "me" : !me ? "opp" : me.day === opp.day ? null : me.day < opp.day ? "me" : "opp";
    return { level, me, opp, had, first };
  });
}
