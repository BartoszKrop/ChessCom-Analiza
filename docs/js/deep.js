// Głębsze wnioski z przeanalizowanych partii: ślepe plamy, wartość myślenia, rachunek za ranking, porównanie z rywalami.
// Czyste funkcje, bez DOM. results: [{ game, res }] z engine.analyzeGame.
import { winChance, plyAccuracy } from "./math.js?v=153";
import { worseP, isReal } from "./noise.js?v=153";

const BIG = new Set(["blunder", "mistake", "miss", "mate"]);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const FILES = "abcdefgh";
const newestFirst = (results) => results.slice().sort((a, b) => (b.game.endTs || 0) - (a.game.endTs || 0));
// Do 3 przykładów, po jednym z partii, od najnowszej. list: [{game, res, i}].
function examples(list) {
  const seen = new Set(), out = [];
  for (const x of list) {
    if (seen.has(x.game.link)) continue;
    seen.add(x.game.link);
    out.push({ game: x.game, i: x.i, no: x.res.plies[x.i].no, san: x.res.plies[x.i].san });
    if (out.length === 3) break;
  }
  return out;
}

// Bierka na polu wprost z zapisu FEN, np. "N" (biały skoczek), null gdy puste.
export function pieceAt(fen, sq) {
  let f = 0;
  for (const ch of fen.split(" ")[0].split("/")[8 - Number(sq[1])]) {
    if (/\d/.test(ch)) { f += Number(ch); if (f > FILES.indexOf(sq[0])) return null; } else if (f++ === FILES.indexOf(sq[0])) return ch;
  }
  return null;
}

// Rodzaje ruchów, które łatwo przeoczyć. m: { p: bierka, df, dr: przesunięcie z perspektywy grającego, to, capture, check }.
const SPOTS = [
  { key: "back", label: "Ruchy do tyłu", name: "ruch figurą do tyłu", f: (m) => m.p !== "p" && m.p !== "k" && m.dr < 0 },
  { key: "far", label: "Dalekie ruchy", name: "ruch o co najmniej 4 pola", f: (m) => "brq".includes(m.p) && Math.max(Math.abs(m.df), Math.abs(m.dr)) >= 4 },
  { key: "side", label: "Ruchy w bok", name: "ruch wieżą lub hetmanem po tym samym rzędzie", f: (m) => "rq".includes(m.p) && m.dr === 0 },
  { key: "edge", label: "Ruchy na skraj planszy", name: "ruch figurą na linię a lub h", f: (m) => m.p !== "p" && m.p !== "k" && "ah".includes(m.to[0]) },
  { key: "quiet", label: "Ciche ruchy", name: "ruch bez bicia i bez szacha", f: (m) => !m.capture && !m.check },
];
const ONLY_GAP = 8; // „jedyny dobry ruch”: drugi w kolejności traci co najmniej tyle punktów szansy wygranej

// Takich pozycji jest około jednej na partię, dlatego wywołujący podaje partie z kilku miesięcy, nie z jednego.
// Pozycje, w których był dokładnie jeden dobry ruch: czy go znalazłeś i jaki to był ruch.
export function onlyMoves(results) {
  const out = [];
  for (const { game, res } of newestFirst(results)) {
    const second = res.raw?.second;
    if (!second) continue; // starsze zapisy nie mają oceny drugiego ruchu
    res.plies.forEach((p, i) => {
      const uci = res.best[i];
      if (!p.mine || p.kind === "book" || !uci || second[i] == null) return;
      const sg = i % 2 ? -1 : 1;
      if (winChance(sg * res.evals[i]) - winChance(second[i]) < ONLY_GAP) return;
      const from = uci.slice(0, 2), to = uci.slice(2, 4), prev = res.plies[i - 1];
      const piece = pieceAt(res.fens[i], from), target = pieceAt(res.fens[i], to);
      if (!piece || (target && prev?.to === to)) return; // odbicie bierki widzi każdy
      const found = !p.bestSan;
      out.push({ game, res, i, found, m: {
        p: piece.toLowerCase(), to, df: FILES.indexOf(to[0]) - FILES.indexOf(from[0]), dr: (Number(to[1]) - Number(from[1])) * sg,
        capture: !!target || (piece.toLowerCase() === "p" && from[0] !== to[0]), check: /[+#]/.test(found ? p.san : p.bestSan),
      } });
    });
  }
  return out;
}

const MIN_SPOT = 10;
export function blindSpots(results) {
  const all = onlyMoves(results);
  const span = new Set(results.map((x) => x.game.month)).size > 1 ? " Liczone z ostatnich 6 miesięcy." : "";
  if (all.length < 30) return [];
  const rows = SPOTS.map((s) => {
    const a = all.filter((x) => s.f(x.m)), b = all.filter((x) => !s.f(x.m));
    const aw = a.filter((x) => x.found).length, bw = b.filter((x) => x.found).length;
    return { s, a, b, v: pct(aw, a.length), rest: pct(bw, b.length), p: worseP(aw, a.length, bw, b.length) };
  }).filter((r) => r.a.length >= MIN_SPOT && r.b.length >= MIN_SPOT);
  return rows.sort((x, y) => x.p - y.p).map((r) => {
    const real = isReal(r.p, rows.length);
    return { icon: "👁", g: "Ślepe plamy", label: r.s.label, spot: real, m: r.v, up: 1, n: r.a.length, val: `${r.v}%`,
      bars: [{ l: "te ruchy", v: r.v }, { l: "pozostałe", v: r.rest }], ex: examples(r.a.filter((x) => !x.found)),
      text: `${real ? "To Twoja ślepa plama. " : ""}Gdy jedynym dobrym ruchem był ${r.s.name}, znalazłeś go w ${r.v}% z ${r.a.length} pozycji. W pozostałych takich pozycjach: ${r.rest}%.${span}${real ? "" : r.v < r.rest ? " Ta różnica może być przypadkiem." : ""}` };
  });
}

// ----- Ile dało myślenie. Długi namysł: co najmniej 3 razy dłużej niż Twoja mediana w tej partii i minimum 5 s.
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
export function thinking(results) {
  const long = [], fast = [];
  let big = 0, games = 0;
  for (const { game, res } of newestFirst(results)) {
    const own = res.plies.map((p, i) => ({ p, i })).filter(({ p }) => p.mine && p.sp != null && p.kind !== "book");
    if (own.length < 8) continue;
    games++;
    const med = median(own.map(({ p }) => p.sp)), limit = Math.max(5, med * 3);
    for (const { p, i } of own) {
      const x = { game, res, i, sp: p.sp };
      if (BIG.has(p.kind)) {
        big++;
        // Szybki błąd: nie wolniej niż zwykle, a na zegarze (przed ruchem) była jeszcze co najmniej 1/5 czasu.
        if (p.sp <= med && p.tl != null && res.tcBase && p.tl >= res.tcBase * 0.2) fast.push(x);
      }
      if (p.sp < limit) continue;
      const sec = res.raw?.second?.[i], sg = i % 2 ? -1 : 1, win = winChance(sg * res.evals[i]);
      // Bez stawki: partia i tak rozstrzygnięta albo dwa najlepsze ruchy były praktycznie równe, a Ty nic nie straciłeś.
      const free = p.drop < 3 && (win >= 95 || win <= 5 || (sec != null && win - winChance(sec) < 2));
      long.push({ ...x, free, bad: BIG.has(p.kind) });
    }
  }
  const out = [], sum = (l) => l.reduce((s, x) => s + x.sp, 0);
  if (long.length >= 10) {
    const free = long.filter((x) => x.free), bad = long.filter((x) => x.bad), v = pct(free.length, long.length), b = pct(bad.length, long.length);
    out.push({ icon: "⏱", g: "Czas do namysłu", label: "Długi namysł bez stawki", m: v, up: -1, n: long.length, val: `${v}%`, bars: [{ l: "bez stawki", v }], ex: examples(free.slice().sort((x, y) => y.sp - x.sp)),
      text: `${free.length} z ${long.length} długich namysłów niczego nie zmieniło: kilka ruchów było równie dobrych albo partia była już rozstrzygnięta. To około ${Math.round(sum(free) / games)} s na partię. Długi namysł to co najmniej 5 s i 3 razy dłużej niż zwykle w tej partii.` });
    out.push({ icon: "⏱", g: "Czas do namysłu", label: "Długi namysł i błąd", m: b, up: -1, n: long.length, val: `${b}%`, bars: [{ l: "z błędem", v: b }], ex: examples(bad),
      text: `${bad.length} z ${long.length} długich namysłów skończyło się błędem. To zwykle trudne pozycje, więc trochę takich przypadków jest normalne.` });
  }
  if (big >= 8) {
    const v = pct(fast.length, big);
    out.push({ icon: "⚡", g: "Czas do namysłu", label: "Szybkie błędy mimo zapasu czasu", m: v, up: -1, n: big, val: `${v}%`, bars: [{ l: "błędy", v }], ex: examples(fast),
      text: `${fast.length} z ${big} błędów zagrałeś co najmniej tak szybko jak zwykle, choć zostało Ci jeszcze ponad 20% czasu.` });
  }
  return out;
}

// ----- Rachunek za ranking: ile punktów mniej więcej kosztowały powtarzające się powody. Każda partia liczy się raz.
const ON_TIME = new Set(["timeout", "outoftime"]), RESIGN = new Set(["resigned", "resign", "abandoned"]);
// Zwykła zmiana rankingu po wygranej i po porażce, z kolejnych partii tego samego konta i trybu.
export function ratingSwing(games) {
  const prev = new Map(), win = [], loss = [];
  for (const g of games) {
    const k = `${g.account}|${g.mode}`, d = g.elo - (prev.get(k) ?? g.elo);
    prev.set(k, g.elo);
    if (!g.elo || Math.abs(d) > 30) continue; // pierwsze partie na koncie zmieniają ranking skokowo
    if (g.result === "W" && d > 0) win.push(d);
    if (g.result === "L" && d < 0) loss.push(-d);
  }
  return { win: median(win) || 8, loss: median(loss) || 8 };
}
// games: partie okresu, resOf(game): analiza albo null.
export function ratingBill(games, resOf) {
  const { win, loss } = ratingSwing(games);
  const rows = {
    thrown: { icon: "🏁", title: "Wypuszczone wygrane", n: 0, cost: 0, games: [] },
    time: { icon: "⏱", title: "Porażki na czas", n: 0, cost: 0, games: [] },
    resign: { icon: "🚪", title: "Szybkie poddania", n: 0, cost: 0, games: [] },
  };
  let analyzed = 0;
  for (const g of games) {
    const res = resOf(g), sg = g.color === "w" ? 1 : -1;
    if (res) analyzed++;
    if (g.result === "W") continue;
    const ev = res ? res.evals.map((v) => sg * v) : null;
    // Szansa, jaką miałeś: w chwili końca partii, a przy wypuszczonej wygranej 3 piony przewagi (winChance(300) ≈ 75%).
    const last = ev ? winChance(ev.at(-1)) / 100 : null;
    let key = null, chance = 0;
    if (g.result === "L" && ON_TIME.has(g.reason) && (last === null || last >= 0.25)) { key = "time"; chance = last ?? 0.5; }
    else if (g.result === "L" && RESIGN.has(g.reason) && g.moves < 20 && last !== null && last >= 0.15) { key = "resign"; chance = last; }
    else if (ev && Math.max(...ev) >= 300) { key = "thrown"; chance = winChance(300) / 100; }
    if (!key) continue;
    // Porażka kosztuje całą różnicę między wygraną a porażką, remis mniej więcej połowę.
    const r = rows[key];
    r.n++; r.games.push(g);
    r.cost += Math.max(0, chance - (g.result === "D" ? 0.5 : 0)) * (win + loss);
  }
  const list = Object.values(rows).filter((r) => r.n).map((r) => ({ ...r, cost: Math.round(r.cost) })).filter((r) => r.cost > 0).sort((a, b) => b.cost - a.cost);
  return { rows: list, total: list.reduce((s, r) => s + r.cost, 0), analyzed, n: games.length, win, loss };
}

// ----- Ty a rywale w tych samych partiach: celność w fazach. diff jest wiarygodny (real), gdy przekracza 2 błędy standardowe.
export function versusRivals(results) {
  const out = {};
  for (const ph of ["open", "middle", "end"]) {
    const mine = [], opp = [];
    for (const { res } of results) for (const p of res.plies) if (p.phase === ph) (p.mine ? mine : opp).push(plyAccuracy(p.drop));
    if (!mine.length || !opp.length) continue;
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const v = (a, m) => a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1) / a.length;
    const a = mean(mine), b = mean(opp);
    out[ph] = { mine: a, opp: b, diff: a - b, real: mine.length >= 40 && opp.length >= 40 && Math.abs(a - b) > 2 * Math.sqrt(v(mine, a) + v(opp, b)) };
  }
  return out;
}
