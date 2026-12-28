// Jedna przeanalizowana partia: opowieść w trzech zdaniach, gdzie uciekł czas i pozycje do „Zgadnij ruch”.
// Czyste funkcje, bez DOM, z testem.
import { Chess } from "../vendor/chess.js";
import { winChance } from "./math.js";
import { turningPoint } from "./recap-data.js";
import { tipFor } from "./habits.js";

const BAD = new Set(["blunder", "mistake", "miss", "mate"]);
const sideOf = (r) => { const i = r.plies.findIndex((p) => p.mine); return i % 2 === 0 ? 1 : -1; }; // 1: grasz białymi
export const winAt = (r, n) => winChance(sideOf(r) * r.evals[n]);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// Trzy zdania: jak szło, gdzie się przełamało i co zapamiętać. ply: ruch, do którego prowadzi zdanie (0 = nie ma dokąd).
export function storyOf(r) {
  const N = r.plies.length, out = [], no = (n) => r.plies[n - 1].no;
  if (N < 6) return out;
  let away = 0;
  for (let n = 1; n < N && !away; n++) if (Math.abs(winAt(r, n) - 50) >= 15 && Math.abs(winAt(r, n + 1) - 50) >= 15) away = n;
  const up = away && winAt(r, away) > 50;
  if (!away) out.push({ ply: 0, text: "Przez całą partię było równo." });
  else if (no(away) > 6) out.push({ ply: away, text: `Do ${no(away) - 1}. ruchu było równo, potem przewagę ${up ? "masz Ty" : "ma rywal"}.` });
  else out.push({ ply: away, text: `Już od ${no(away)}. ruchu przewagę ${up ? "masz Ty" : "ma rywal"}.` });

  const key = turningPoint(r.plies);
  if (!key) out.push({ ply: 0, text: "Nikt nie popełnił poważnego błędu." });
  else {
    const p = r.plies[key - 1], was = winAt(r, key - 1), lost = Math.round(p.drop);
    const what = p.mine ? (was >= 60 ? "oddajesz przewagę" : was >= 40 ? "psujesz równą pozycję" : "tracisz szansę na obronę") : (was <= 40 ? "rywal wypuszcza przewagę" : was <= 60 ? "myli się rywal" : "rywal pogarsza trudną pozycję");
    out.push({ ply: key, kind: p.kind, text: `W ${p.no}. ruchu ${what}: ${p.san}, −${lost}% szans.` });
  }

  const own = r.plies.map((p, i) => ({ p, i })).filter(({ p }) => p.mine), worst = own.filter(({ p }) => BAD.has(p.kind)).sort((a, b) => b.p.drop - a.p.drop)[0];
  const star = own.find(({ p }) => p.kind === "brilliant") || own.find(({ p }) => p.kind === "great");
  if (worst) {
    const { p, i } = worst, rush = r.tcBase && p.tl != null && p.tl < r.tcBase * 0.1, tip = tipFor(r, i);
    out.push({ ply: i + 1, text: rush ? `Zapamiętaj: zostaw czas na końcówkę. Największy błąd padł przy ${clock(p.tl)} na zegarze.` : tip ? `Zapamiętaj: ${tip[0].toLowerCase()}${tip.slice(1)}` : p.bestSan ? `Zapamiętaj: w ${p.no}. ruchu lepsze było ${p.bestSan}.` : `Zapamiętaj pozycję z ${p.no}. ruchu.` });
  } else out.push(star ? { ply: star.i + 1, kind: star.p.kind, text: `Zapamiętaj: ${star.p.no}. ${star.p.san} to ruch, który warto powtarzać.` } : { ply: 0, text: "Zapamiętaj: tak grana partia to dobry wzór." });
  return out;
}

// Gdzie uciekł czas: każdy Twój ruch poza teorią i to, czy długi namysł miał o co się bić.
// Długi namysł: 3 razy dłużej niż zwykle w tej partii i co najmniej 5 s (tak samo jak w deep.js).
export function timeSpent(r) {
  const own = r.plies.map((p, i) => ({ p, i })).filter(({ p }) => p.mine && p.sp != null && p.kind !== "book");
  if (own.length < 8) return null;
  const sp = own.map(({ p }) => p.sp).sort((a, b) => a - b), limit = Math.max(5, sp[Math.floor(sp.length / 2)] * 3), side = sideOf(r);
  const items = own.map(({ p, i }) => {
    const long = p.sp >= limit, win = winAt(r, i), second = r.raw?.second?.[i];
    const free = long && p.drop < 3 && (win >= 95 || win <= 5 || (second != null && win - winChance(side * second) < 2));
    return { i, no: p.no, san: p.san, sp: p.sp, long, free, bad: BAD.has(p.kind) };
  });
  const last = (mine) => r.plies.findLast((p) => p.mine === mine && p.clk != null)?.clk ?? null, left = last(true), sum = (l) => Math.round(l.reduce((s, x) => s + x.sp, 0));
  const free = items.filter((x) => x.free), top = items.reduce((a, b) => (b.sp > a.sp ? b : a)), low = left != null && r.tcBase && left < r.tcBase * 0.1;
  const text = free.length
    ? `${free.length === 1 ? `Ruch ${free[0].no}. ${free[0].san} zabrał` : `${free.length} ruchy zabrały`} ${sum(free)} s, choć nie było nad czym myśleć.`.replace(/^(\d+) ruchy/, (m, n) => (n >= 5 ? `${n} ruchów` : m)).replace(/^(\d+ ruchów) zabrały/, "$1 zabrało")
    : top.long ? `Najdłużej: ${top.no}. ${top.san}, ${Math.round(top.sp)} s. ${top.bad ? "Mimo namysłu wyszedł błąd." : "Tu było nad czym myśleć."}` : "Czas rozłożony równo, bez długich postojów.";
  return { items, left, leftOpp: last(false), text: low ? `${text} Na koniec zostało ${clock(left)}.` : text };
}

// „Zgadnij ruch”: do 5 ważnych Twoich pozycji. Przy błędzie wybór: lepszy ruch albo zagrany, przy świetnym ruchu: on albo słabszy.
export function quizOf(r) {
  const all = [];
  for (const [i, p] of r.plies.entries()) {
    if (!p.mine || !r.fens?.[i]) continue;
    if (BAD.has(p.kind) && p.bestSan) all.push({ i, best: p.bestSan, other: p.san, w: p.drop });
    else if (p.kind === "brilliant" || p.kind === "great") all.push({ i, best: p.san, other: null, w: 25 });
  }
  return all.sort((a, b) => b.w - a.w).slice(0, 5).sort((a, b) => a.i - b.i).map(({ i, best, other }) => {
    try {
      const moves = new Chess(r.fens[i]).moves({ verbose: true }), find = (san) => moves.find((m) => m.san === san), good = find(best);
      // Słabszy ruch: najchętniej bicie albo ruch tą samą bierką, żeby wybór nie był oczywisty. Ruchów „świetnych” dotyczy to, że inne są wyraźnie gorsze.
      const bad = other ? find(other) : moves.filter((m) => m.san !== best && !m.san.includes("#") && !m.promotion).sort((a, b) => score(b, good) - score(a, good) || (a.san < b.san ? -1 : 1))[0];
      if (!good || !bad) return null;
      const opts = [good, bad].map((m) => ({ san: m.san, from: m.from, to: m.to, ok: m === good }));
      return { i, played: r.plies[i].san, drop: r.plies[i].drop, err: BAD.has(r.plies[i].kind), opts: (i >> 1) % 2 ? opts : opts.reverse() };
    } catch { return null; }
  }).filter(Boolean);
}
const score = (m, good) => (m.captured ? 2 : 0) + (m.piece === good?.piece && m.from === good?.from ? 1 : 0) + (m.san.includes("+") ? 1 : 0);
