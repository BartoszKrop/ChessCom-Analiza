// Postępy w ćwiczeniu błędów: które pozycje już umiesz i kiedy wracają do powtórki. Czyste funkcje, bez DOM.
const DAY = 86400000;
export const STEPS = [1, 3, 7, 21]; // po ilu dniach wraca pozycja rozwiązana czysto 1., 2., 3. i kolejny raz
export const SERIES = 10;
export const PROGRESS_KEY = "trainer"; // jeden zapis w IndexedDB: { "link|półruch": { lvl, due, at } }
export const posKey = (x) => `${x.g.link}|${x.i}`;

// Wynik pierwszej próby w serii. Czysto = bez podpowiedzi i pomyłek. Nieudana pozycja wraca następnego dnia.
// secs: czas czystego rozwiązania w sekundach (do porównania przy następnej powtórce).
export function record(old, clean, now = Date.now(), secs = null) {
  if (!clean) return { lvl: 0, due: now + DAY, at: now };
  if (old && old.lvl > 0 && old.due > now) return old; // ćwiczenie przed terminem nie przyspiesza kolejnych powtórek
  const lvl = Math.min(STEPS.length, (old?.lvl || 0) + 1);
  return { lvl, due: now + STEPS[lvl - 1] * DAY, at: now, ...(secs === null ? {} : { s: secs }) };
}

const isTodo = (e, now) => !e || e.due <= now;
export function progressStats(items, prog, now = Date.now()) {
  const es = items.map((x) => prog[posKey(x)]);
  return { todo: es.filter((e) => isTodo(e, now)).length, known: es.filter((e) => e?.lvl > 0).length };
}

// Motyw błędu pozycji (do kolejności i sprawdzania na nowej pozycji); "" gdy nieznany.
export const groupOf = (x) => (x.p.kind === "mate" ? "mate" : x.p.motif ? `${x.p.motif.side}:${x.p.motif.code}` : "");

// Następna seria: najpierw powtórki, których termin minął. Gdy któraś jest już opanowana (2. raz i dalej), zaraz potem
// idzie nowa pozycja z tym samym motywem: sprawdza, czy umiesz motyw, a nie tylko tę jedną planszę. Dalej nowe błędy:
// im częściej motyw się powtarza i im większa strata, tym wcześniej. Gdy na dziś nic nie zostało, najbliższe terminy.
export function pickSeries(items, prog, now = Date.now(), size = SERIES) {
  const e = (x) => prog[posKey(x)];
  const byDue = (a, b) => e(a).due - e(b).due;
  const count = new Map();
  for (const x of items) if (groupOf(x)) count.set(groupOf(x), (count.get(groupOf(x)) || 0) + 1);
  const weight = (x) => x.p.drop * Math.sqrt(count.get(groupOf(x)) || 1);
  const due = items.filter((x) => e(x) && isTodo(e(x), now)).sort(byDue);
  const fresh = items.filter((x) => !e(x)).sort((a, b) => weight(b) - weight(a));
  const list = [];
  for (const x of due) {
    list.push(x);
    const k = e(x).lvl >= 2 && groupOf(x), at = k ? fresh.findIndex((y) => groupOf(y) === k) : -1;
    if (at >= 0) list.push(...fresh.splice(at, 1));
  }
  list.push(...fresh);
  return (list.length ? list : items.slice().sort(byDue)).slice(0, size);
}

// „Pozycje bez błędu”: miejsca, w których znalazłeś jedyny dobry ruch. Wmieszane w serię sprawiają, że nie wiadomo,
// czy w danej pozycji był błąd, więc trzeba jej się przyjrzeć jak w prawdziwej partii.
export function quietItems(r) {
  return r.plies.map((p, i) => ({ p, i, quiet: true })).filter(({ p, i }) => p.mine && ["great", "best"].includes(p.kind) && p.gap >= 10
    && r.best?.[i] === p.lan && !(p.san.includes("x") && r.plies[i - 1]?.san.includes("x") && r.plies[i - 1].to === p.to));
}
// Mniej więcej jedna taka na cztery błędy, w losowym miejscu (nie na samym początku).
export function mixQuiet(series, quiet, random = Math.random) {
  const out = series.slice(), pool = quiet.slice();
  for (let n = Math.floor(series.length / 4); n > 0 && pool.length; n--) {
    const x = pool.splice(Math.floor(random() * pool.length), 1)[0];
    out.splice(1 + Math.floor(random() * out.length), 0, x);
  }
  return out;
}

// Połączenie dwóch zapisów (kopia zapasowa): zostaje nowszy wynik każdej pozycji.
export function mergeProgress(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (!Number.isFinite(v?.lvl) || !Number.isFinite(v?.due) || !Number.isFinite(v?.at)) continue;
    if (!out[k] || out[k].at < v.at) out[k] = { lvl: v.lvl, due: v.due, at: v.at, ...(Number.isFinite(v.s) ? { s: v.s } : {}) };
  }
  return out;
}
