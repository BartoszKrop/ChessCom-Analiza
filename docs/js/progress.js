// Postępy w ćwiczeniu błędów: które pozycje już umiesz i kiedy wracają do powtórki. Czyste funkcje, bez DOM.
const DAY = 86400000;
export const STEPS = [1, 3, 7, 21]; // po ilu dniach wraca pozycja rozwiązana czysto 1., 2., 3. i kolejny raz
export const SERIES = 10;
export const PROGRESS_KEY = "trainer"; // jeden zapis w IndexedDB: { "link|półruch": { lvl, due, at } }
export const posKey = (x) => `${x.g.link}|${x.i}`;

// Wynik pierwszej próby w serii. Czysto = bez podpowiedzi i pomyłek. Nieudana pozycja wraca następnego dnia.
export function record(old, clean, now = Date.now()) {
  if (!clean) return { lvl: 0, due: now + DAY, at: now };
  if (old && old.lvl > 0 && old.due > now) return old; // ćwiczenie przed terminem nie przyspiesza kolejnych powtórek
  const lvl = Math.min(STEPS.length, (old?.lvl || 0) + 1);
  return { lvl, due: now + STEPS[lvl - 1] * DAY, at: now };
}

const isTodo = (e, now) => !e || e.due <= now;
export function progressStats(items, prog, now = Date.now()) {
  const es = items.map((x) => prog[posKey(x)]);
  return { todo: es.filter((e) => isTodo(e, now)).length, known: es.filter((e) => e?.lvl > 0).length };
}

// Następna seria: najpierw powtórki, których termin minął, potem nowe błędy od najpoważniejszych.
// Gdy na dziś nic nie zostało, bierzemy pozycje z najbliższym terminem.
export function pickSeries(items, prog, now = Date.now(), size = SERIES) {
  const e = (x) => prog[posKey(x)];
  const byDue = (a, b) => e(a).due - e(b).due;
  const due = items.filter((x) => e(x) && isTodo(e(x), now)).sort(byDue);
  const fresh = items.filter((x) => !e(x)).sort((a, b) => b.p.drop - a.p.drop);
  const list = [...due, ...fresh];
  return (list.length ? list : items.slice().sort(byDue)).slice(0, size);
}

// Połączenie dwóch zapisów (kopia zapasowa): zostaje nowszy wynik każdej pozycji.
export function mergeProgress(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (!Number.isFinite(v?.lvl) || !Number.isFinite(v?.due) || !Number.isFinite(v?.at)) continue;
    if (!out[k] || out[k].at < v.at) out[k] = { lvl: v.lvl, due: v.due, at: v.at };
  }
  return out;
}
