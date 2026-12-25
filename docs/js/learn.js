// Nauka debiutu: spis debiutów, wyszukiwarka i ruchy z bazy partii. Czyste funkcje, bez DOM.
import { Chess } from "../vendor/chess.js";
import { LINES, LINE_GAMES, OPENINGS } from "./lines.js?v=149";
import { bookKey, hash } from "./bookkey.js?v=149";

export const games = LINE_GAMES;
const all = OPENINGS.map(([name, path, n, vars]) => {
  const p = path.split(" ");
  // Debiut „należy” do strony, która gra ostatni ruch linii: 1. e4 c6 to wybór czarnych.
  return { name, path: p, n, side: p.length % 2 ? "w" : "b", variants: vars.map(([v, x]) => ({ name: v, path: x.split(" ") })) };
});
const byName = new Map(all.map((o) => [o.name, o]));
export const get = (name) => byName.get(name) || null;

// Porównywanie nazw bez wielkości liter, akcentów, dopełniacza i znaków: „Bird's Opening” = „Bird Opening”, „caro kann” = „Caro-Kann”.
const plain = (s) => s.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]s\b/g, "").replace(/defence/g, "defense").replace(/[^a-z0-9]+/g, " ").trim();
const byPlain = new Map(all.map((o) => [plain(o.name), o]));
export const byGroup = (group) => byPlain.get(plain(String(group || ""))) || null;

// Zbyt ogólne nazwy (samo 1. e4) nie są debiutem do nauki; zostają w wyszukiwarce.
const GENERIC = new Set(["King's Pawn Game", "Queen's Pawn Game", "King's Knight Opening", "Van't Kruijs Opening", "Horwitz Defense", "Indian Defense", "Hungarian Opening", "Zukertort Opening"]);
export const popular = (n, skip = []) => all.filter((o) => !GENERIC.has(o.name) && !skip.includes(o)).slice(0, n);

// Wyniki: { opening, variant } (variant null = cały debiut). tr: nazwa w języku użytkownika.
export function search(text, tr = (x) => x, limit = 12) {
  const words = plain(text).split(" ").filter(Boolean), out = [];
  if (!words.length) return out;
  const fits = (s) => { const p = plain(s), tight = p.replace(/ /g, ""); return words.every((w) => p.includes(w)) || tight.includes(words.join("")); };
  for (const o of all) if (fits(`${o.name} ${tr(o.name)}`)) out.push({ opening: o, variant: null });
  for (const o of all) for (const v of o.variants) if (fits(v.name) || (!out.some((x) => x.opening === o) && fits(`${o.name} ${tr(o.name)} ${v.name}`))) out.push({ opening: o, variant: v });
  // Najpierw całe debiuty, potem warianty, których nazwa zaczyna się od szukanego tekstu („london” = London System).
  const rank = (x) => (!x.variant ? 0 : plain(x.variant.name).startsWith(words.join(" ")) ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

let lines = null;
export function movesAt(fen) {
  lines ||= new Map(LINES.split("|").map((x) => { const i = x.indexOf(":"); return [x.slice(0, i), x.slice(i + 1)]; }));
  const hit = lines.get(hash(bookKey(fen)).toString(36));
  if (!hit) return null;
  const [n, moves] = hit.split(":");
  return { n: Number(n), moves: moves.split(";").map((m) => { const [san, k] = m.split(","); return { san, n: Number(k) }; }) };
}

// Ruchy do pokazania: grane w partiach i znane teorii. mine: Twój ruch (najpierw teoria), inaczej kolejność wg częstości.
// name: nazwa wariantu, do którego ruch prowadzi (bez powtarzania nazwy debiutu, w którym już jesteśmy).
export function options({ fen, legal, after, inBook, namedAt, here = "", mine = true }) {
  const at = movesAt(fen), n = new Map((at?.moves || []).map((m) => [m.san, m.n]));
  const family = here.split(":")[0];
  const rows = [];
  for (const san of legal) {
    const f = after(san), theory = inBook(f), k = n.get(san) || 0;
    if (!theory && !k) continue;
    const full = theory ? namedAt(f)?.replace(/^[A-E]\d\d /, "") : null;
    const name = full && full !== here ? (here && full.startsWith(`${here}, `) ? full.slice(here.length + 2) : family && full.startsWith(`${family}: `) ? full.slice(family.length + 2) : full) : null;
    rows.push({ move: san, n: k, share: at ? Math.round((k / at.n) * 100) : null, theory, name });
  }
  const often = (r) => at && r.n / at.n >= 0.02;
  rows.sort((a, b) => (mine ? b.theory - a.theory : 0) || b.n - a.n);
  const main = rows.filter((r) => often(r) || (r.theory && !at));
  // Mało granych ruchów teorii dokładamy tylko tyle, żeby lista miała kilka pozycji.
  return [...main, ...rows.filter((r) => r.theory && !main.includes(r))].slice(0, Math.max(4, Math.min(7, main.length)));
}

// Polecany ruch: u Ciebie najczęściej grany ruch z teorii, u rywala po prostu najczęstszy.
export function recommend(rows, mine) {
  const pool = mine && rows.some((r) => r.theory) ? rows.filter((r) => r.theory) : rows;
  return pool.reduce((a, b) => (!a || b.n > a.n ? b : a), null)?.move || null;
}

// ----- Czy ruchy należą do wybranego debiutu (trening).
const keys = new Map();
const keyOf = (path) => {
  const k = path.join(" ");
  if (!keys.has(k)) { const c = new Chess(); for (const m of path) c.move(m); keys.set(k, bookKey(c.fen())); }
  return keys.get(k);
};

// Brakujące ruchy, które z zagranych doprowadzą do pozycji końcowej linii, także w innej kolejności. null: już się nie da.
export function route(played, target) {
  const left = [[], []];
  target.forEach((m, i) => left[i % 2].push(m));
  for (const [i, m] of played.entries()) { const k = left[i % 2].indexOf(m); if (k < 0) return null; left[i % 2].splice(k, 1); }
  const goal = keyOf(target), c = new Chess();
  for (const m of played) c.move(m);
  let budget = 400; // długie linie mają bardzo dużo kolejności; zwykle pasuje już pierwsza
  const walk = (i, w, b) => {
    const mine = i % 2 ? b : w;
    if (!mine.length) return w.length + b.length || bookKey(c.fen()) !== goal ? null : [];
    for (let k = 0; k < mine.length && budget-- > 0; k++) {
      try { c.move(mine[k]); } catch { continue; }
      const rest = mine.filter((_, j) => j !== k), r = i % 2 ? walk(i + 1, w, rest) : walk(i + 1, rest, b);
      c.undo();
      if (r) return [mine[k], ...r];
    }
    return null;
  };
  return walk(played.length, left[0], left[1]);
}

// Gdzie jesteśmy względem debiutu: reached (pozycja debiutu już była na planszy), next (najbliższy brakujący ruch).
// ok: false znaczy, że to już inny debiut. variant: nazwa wariantu albo null (dowolny wariant).
// Kolejność ruchów może być inna, ale 1. d4 nie jest Partią Włoską tylko dlatego, że d4 pada w jednym z jej wariantów:
// przestawienia dopuszczamy w samym debiucie, a w wariancie dopóki pozycja nosi nazwę tego debiutu.
export function follow({ opening, variant = null, path, namedAt }) {
  const one = opening.variants.find((v) => v.name === variant), base = opening.path;
  const goals = new Set((one ? [one.path] : [base, ...opening.variants.map((v) => v.path)]).map(keyOf)), c = new Chess();
  let family = false, baseAt = -1;
  for (const [i, m] of path.entries()) {
    c.move(m);
    const name = namedAt(c.fen())?.replace(/^[A-E]\d\d /, "") || "", key = bookKey(c.fen());
    family = name === opening.name || name.startsWith(`${opening.name}: `);
    if (goals.has(key) || (!one && family)) return { ok: true, reached: true, next: null };
    if (key === keyOf(base)) baseAt = i + 1;
  }
  const starts = (a, b) => a.every((m, i) => m === b[i]);
  const on = (next) => ({ ok: true, reached: false, next });
  for (const v of one ? [one] : opening.variants) {
    if (path.length < v.path.length && starts(path, v.path) && (one || !starts(path, base))) return on(v.path[path.length]);
    const rest = path.slice(baseAt);
    if (one && baseAt >= 0 && starts(base, v.path) && base.length + rest.length < v.path.length && starts([...base, ...rest], v.path)) return on(v.path[base.length + rest.length]);
  }
  const toBase = baseAt < 0 && route(path, base);
  if (toBase?.length) return on(toBase[0]);
  const toOne = one && family && route(path, one.path);
  return toOne?.length ? on(toOne[0]) : { ok: false, reached: false, next: null };
}
