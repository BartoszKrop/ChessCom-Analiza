// Powtarzające się błędy: te same motywy w wielu partiach, pola, na których giną figury, okoliczności błędów i serie bez nich.
// Czyste funkcje, bez DOM, z testem. results: [{ game, res }] z engine.analyzeGame.
import { Chess } from "../vendor/chess.js";
import { winChance } from "./math.js";
import { worseP, isReal } from "./noise.js";
import { SESSION_GAP } from "./stats.js";
import { pieceAt } from "./deep.js";
import { outcome } from "./punish.js";
import { punishLine } from "./trainer.js";

const BAD = new Set(["blunder", "mistake", "miss", "mate"]);
export const MIN_REPEAT = 3; // od tylu partii błąd uznajemy za powtarzający się
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const byTime = (l) => l.slice().sort((a, b) => (a.game.endTs || 0) - (b.game.endTs || 0));
const gamesOf = (items) => new Set(items.map((x) => x.game.link)).size;

// ----- Który to błąd: strona (rywal zyskał albo Ty przeoczyłeś), motyw i bierka.
const letter = (san) => (/^[KQRBN]/.test(san || "") ? san[0] : "P");
const OF = { N: "skoczka", B: "gońca", R: "wieży", Q: "hetmana", K: "króla", P: "pionka" }; // widły czym?
const WHAT = { N: "skoczka", B: "gońca", R: "wieżę", Q: "hetmana", P: "pionka" };
const TIP = {
  "a|fork": "Zanim ruszysz, sprawdź, czy jedna bierka rywala nie zaatakuje naraz dwóch Twoich.",
  "a|capture": "Przed ruchem policz obrońców: czy każda Twoja figura nadal jest broniona?",
  "a|pin": "Uważaj, gdy król albo hetman stoi na jednej linii z Twoją figurą.",
  "a|discovered": "Sprawdź, co odsłoni się, gdy rywal ruszy figurą stojącą z przodu.",
  "a|double": "Sprawdź, co odsłoni się, gdy rywal ruszy figurą stojącą z przodu.",
  "a|mate": "Zanim ruszysz, obejrzyj wszystkie szachy rywala przy swoim królu.",
  "m|fork": "Szukaj pola, z którego jedna Twoja bierka zaatakuje dwie rywala.",
  "m|capture": "Zacznij od bić: co rywal zostawił bez obrony?",
  "m|pin": "Szukaj figur rywala stojących na jednej linii z królem albo hetmanem.",
  "m|discovered": "Zobacz, co odsłonisz, gdy ruszysz figurą stojącą z przodu.",
  "m|double": "Zobacz, co odsłonisz, gdy ruszysz figurą stojącą z przodu.",
  "m|mate": "Gdy król rywala jest odsłonięty, sprawdź po kolei każdy szach.",
};
function habitOf(res, i) {
  const p = res.plies[i], m = p.motif, missed = p.kind === "mate" || p.why?.code === "missedMate";
  const make = (type, extra, label) => ({ key: type + (extra ? `|${extra}` : ""), missed: type[0] === "m", label, tip: TIP[type] });
  if (missed) return make("m|mate", "", "Przeoczony mat");
  if (p.why?.code === "allowedMate") return make("a|mate", "", "Dopuszczasz mata");
  if (!m) return null;
  if (m.side === "allowed") {
    const san = punishLine(res, i, 1)[0];
    if (!san) return null;
    if (m.code === "fork") return make("a|fork", letter(san), `Wpadasz w widły ${OF[letter(san)]}`);
    if (m.code === "capture") {
      const to = san.match(/[a-h][1-8](?=[^a-h1-8]*$)/)?.[0], pc = to && res.fens[i + 1] && pieceAt(res.fens[i + 1], to)?.toUpperCase();
      return WHAT[pc] ? make("a|capture", pc, `Zostawiasz ${WHAT[pc]} bez obrony`) : null;
    }
    return { pin: make("a|pin", "", "Dajesz się związać"), discovered: make("a|discovered", "", "Nie widzisz ataku z odsłony"), double: make("a|double", "", "Nie widzisz podwójnego szacha"), mate: make("a|mate", "", "Dopuszczasz mata") }[m.code] || null;
  }
  if (m.code === "fork") return make("m|fork", letter(p.bestSan), `Przeoczasz widły ${OF[letter(p.bestSan)]}`);
  if (m.code === "capture") return m.pawn ? make("m|capture", "P", "Nie zbijasz wolnego pionka") : make("m|capture", "", "Nie zbijasz niebronionej figury");
  return { pin: make("m|pin", "", "Przeoczasz związanie"), discovered: make("m|discovered", "", "Przeoczasz atak z odsłony"), double: make("m|double", "", "Przeoczasz podwójny szach"), mate: make("m|mate", "", "Przeoczony mat") }[m.code] || null;
}
// Rada do jednego błędu (podsumowanie partii).
export const tipFor = (res, i) => habitOf(res, i)?.tip || "";
// Wszystkie Twoje błędy, dla których znamy lepszy ruch, od najstarszego.
const errorsOf = (results) => byTime(results).flatMap(({ game, res }) => res.plies.map((p, i) => ({ game, res, i, p })).filter(({ p, i }) => p.mine && BAD.has(p.kind) && res.best?.[i] && res.fens?.[i]));

// Powtarzające się błędy: od tego w największej liczbie partii. items od najstarszego.
export function habits(results, min = MIN_REPEAT) {
  const by = new Map();
  for (const x of errorsOf(results)) {
    const h = habitOf(x.res, x.i);
    if (!h) continue;
    if (!by.has(h.key)) by.set(h.key, { ...h, items: [] });
    by.get(h.key).items.push(x);
  }
  return [...by.values()].map((h) => ({ ...h, games: gamesOf(h.items) })).filter((h) => h.games >= min)
    .sort((a, b) => b.games - a.games || b.items.length - a.items.length);
}

// Klatki do odtworzenia: Twój ruch i kara za niego, a przy przeoczeniu Twój ruch i to, co było lepsze.
// [{ fen, last: [z, na], who: "me" | "opp" | "best" }], pierwsza to pozycja przed błędem.
export function frames({ res, i }, missed) {
  const start = res.fens[i], p = res.plies[i], out = [{ fen: start }];
  const play = (fen, sans, who) => {
    const c = new Chess(fen);
    for (const [n, san] of sans.entries()) {
      try { const m = c.move(san); out.push({ fen: c.fen(), last: [m.from, m.to], who: who(n) }); } catch { return; }
    }
  };
  play(start, [p.san], () => "me");
  if (missed) {
    out.push({ fen: start });
    play(start, (p.line?.length ? p.line : [p.bestSan]).filter(Boolean).slice(0, 3), (n) => (n % 2 ? "opp" : "best"));
  } else if (out.length > 1) play(out[1].fen, punishLine(res, i, 3), (n) => (n % 2 ? "me" : "opp"));
  return out;
}

// ----- Na których polach giną figury. Partie czarnymi odwracamy, żeby Twoja strona była zawsze na dole.
const VALUE = { n: 3, b: 3, r: 5, q: 9 };
export function lossMap(results) {
  const by = new Map();
  let total = 0;
  for (const x of errorsOf(results)) {
    const white = x.i % 2 === 0, line = punishLine(x.res, x.i, 4), steps = [];
    let sq = null;
    try {
      const c = new Chess(x.res.fens[x.i + 1]);
      for (const [n, san] of line.entries()) {
        const m = c.move(san);
        steps.push({ san, fen: c.fen() });
        if (!sq && n % 2 === 0 && VALUE[m.captured]) sq = m.to;
      }
    } catch { continue; }
    if (!sq || !outcome(x.res.fens[x.i + 1], steps, white)?.lost) continue;
    const at = white ? sq : sq[0] + (9 - Number(sq[1]));
    if (!by.has(at)) by.set(at, []);
    by.get(at).push(x);
    total++;
  }
  const squares = [...by].map(([sq, items]) => ({ sq, n: items.length, items })).sort((a, b) => b.n - a.n);
  const share = (f) => pct(squares.filter((x) => f(x.sq)).reduce((s, x) => s + x.n, 0), total);
  // Skrzydła to 3 linie z 8, więc przy równym rozkładzie wypada na nie ok. 38%.
  const zones = [["na skrzydle królewskim", share((s) => "fgh".includes(s[0]))], ["na skrzydle hetmańskim", share((s) => "abc".includes(s[0]))], ["na środkowych liniach", share((s) => "de".includes(s[0])) * 1.5]]
    .sort((a, b) => b[1] - a[1]);
  const zone = total >= 8 && zones[0][1] >= 55 ? { name: zones[0][0], v: zones[0][0].includes("środkowych") ? Math.round(zones[0][1] / 1.5) : zones[0][1] } : null;
  return { total, squares, zone };
}

// ----- Cechy każdego Twojego ruchu, zanim go zagrałeś. Pomijamy teorię i pozycje już rozstrzygnięte.
function ownMoves(results) {
  const out = [];
  let prev = null;
  for (const { game, res } of byTime(results)) {
    const tilt = !!prev && prev.result === "L" && game.endTs - prev.endTs <= SESSION_GAP;
    prev = game;
    const spent = res.plies.filter((p) => p.mine && p.sp != null && p.kind !== "book").map((p) => p.sp).sort((a, b) => a - b), med = spent[Math.floor(spent.length / 2)];
    for (const [i, p] of res.plies.entries()) {
      if (!p.mine || p.kind === "book") continue;
      const sg = i % 2 ? -1 : 1, win = (n) => winChance(sg * res.evals[n]), now = win(i), before = res.plies[i - 1];
      if (now < 5 || now > 95) continue;
      const timed = p.sp != null && spent.length >= 8 && p.tl != null && res.tcBase;
      out.push({ game, res, i, p, bad: BAD.has(p.kind),
        low: timed && p.tl < res.tcBase * 0.1, fast: timed && p.tl >= res.tcBase * 0.2 && p.sp <= med * 0.5, slow: timed && p.sp >= Math.max(5, med * 3),
        ahead: now >= 70, gained: i >= 6 && now >= 60 && now - Math.min(win(i - 2), win(i - 4), win(i - 6)) >= 15, behind: now <= 30,
        check: /[+#]/.test(before?.san || ""), taken: (before?.san || "").includes("x"), slip: !!before && BAD.has(before.kind),
        again: i >= 2 && res.plies[i - 2].mine && BAD.has(res.plies[i - 2].kind), tilt, late: game.hour != null && (game.hour >= 23 || game.hour < 5) });
    }
  }
  return out;
}
const WHEN = [
  ["low", "Gdy kończy Ci się czas", "Mniej niż 10% czasu na zegarze."], ["fast", "Gdy grasz bardzo szybko", "Co najmniej 2 razy szybciej niż zwykle, choć masz czas."],
  ["ahead", "Gdy masz przewagę", "Ponad 70% szans na wygraną."], ["behind", "Gdy jesteś w opałach", "Poniżej 30% szans na wygraną."], ["check", "Zaraz po szachu", "Rywal właśnie dał szacha."],
  ["taken", "Zaraz po biciu rywala", "Rywal właśnie coś zbił."], ["slip", "Zaraz po błędzie rywala", "Jest okazja, a ruch jej nie bierze."], ["again", "Zaraz po własnym błędzie", "Poprzedni ruch też był błędem."],
  ["tilt", "W partii po porażce", "Następna partia w tej samej sesji."], ["late", "Późno w nocy", "Między 23 a 5."],
];
// Okoliczności, w których mylisz się wyraźnie częściej niż zwykle. Tylko różnice, które trudno wytłumaczyć przypadkiem.
const MIN_MOVES = 25;
export function errorTimes(results) {
  const all = ownMoves(results), rows = WHEN.map(([key, label, note]) => {
    const a = all.filter((x) => x[key]), b = all.filter((x) => !x[key]), ab = a.filter((x) => x.bad), bb = b.filter((x) => x.bad);
    return { key, label, note, n: a.length, rate: (ab.length / a.length) * 100, rest: (bb.length / b.length) * 100, items: ab.reverse(), rn: b.length, p: worseP(a.length - ab.length, a.length, b.length - bb.length, b.length) };
  }).filter((r) => r.n >= MIN_MOVES && r.rn >= MIN_MOVES);
  return { moves: all.length, errors: all.filter((x) => x.bad).length, rate: (all.filter((x) => x.bad).length / Math.max(1, all.length)) * 100,
    rows: rows.filter((r) => isReal(r.p, rows.length) && r.rate >= r.rest * 1.3).sort((a, b) => b.rate / b.rest - a.rate / a.rest) };
}

// ----- Co prowadzi do błędu: para „sytuacja → tempo”, po której mylisz się wyraźnie częściej, i czym się to kończy.
const FIRST = [["gained", "Zdobywasz przewagę"], ["behind", "Bronisz się"], ["taken", "Rywal coś zbija"], ["slip", "Rywal się myli"], ["again", "Popełniasz błąd"], ["check", "Dostajesz szacha"]];
const THEN = [["fast", "Grasz szybciej"], ["low", "Kończy się czas"], ["slow", "Długo myślisz"]];
export function errorChain(results) {
  const all = ownMoves(results), bad = all.filter((x) => x.bad);
  if (bad.length < 10) return null;
  const pairs = FIRST.flatMap(([a, la]) => THEN.map(([b, lb]) => {
    const hit = all.filter((x) => x[a] && x[b]), hb = hit.filter((x) => x.bad), rest = all.length - hit.length, rb = bad.length - hb.length;
    return { a, b, la, lb, hit, items: hb, p: worseP(hit.length - hb.length, hit.length, rest - rb, rest) };
  }));
  const best = pairs.filter((x) => x.items.length >= 4 && gamesOf(x.items) >= MIN_REPEAT && isReal(x.p, pairs.length)).sort((x, y) => x.p - y.p)[0];
  if (!best) return null;
  const kinds = new Map();
  for (const x of best.items) { const h = habitOf(x.res, x.i); if (h) kinds.set(h.label, [...(kinds.get(h.label) || []), x]); }
  const top = [...kinds].sort((x, y) => y[1].length - x[1].length)[0];
  const items = best.items.slice().sort((x, y) => (y.game.endTs || 0) - (x.game.endTs || 0));
  // Przykład do pokazania: najnowszy z najczęstszym zakończeniem.
  const named = top && top[1].length >= 2 ? top : null, ex = named ? items.find((x) => named[1].includes(x)) : items[0];
  return { steps: [best.la, best.lb, named ? named[0] : "Mylisz się"], bad: best.items.length, of: best.hit.length, rate: pct(bad.length, all.length), ex, items };
}

// ----- Seria bez nawyku: ostatnie partie i to, czy błąd w nich wrócił.
export function streak(habit, results, size = 16) {
  const hit = new Set(habit.items.map((x) => x.game.link)), all = byTime(results).map(({ game }) => ({ game, hit: hit.has(game.link) }));
  let clean = 0, best = 0, run = 0;
  for (const x of all) { run = x.hit ? 0 : run + 1; best = Math.max(best, run); }
  clean = run;
  return { clean, best, total: all.length, last: all.slice(-size) };
}
// Nawyk, który właśnie wrócił w tej partii: { habit, n: który to raz } albo null.
export function returned(results, link) {
  const h = habits(results).find((x) => x.items.some((e) => e.game.link === link));
  return h ? { habit: h, n: h.games } : null;
}
