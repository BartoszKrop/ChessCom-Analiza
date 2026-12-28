import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../../docs/vendor/chess.js";
import { storyOf, timeSpent, quizOf } from "../../docs/js/game-story.js";
import { selfMonth, selfRows } from "../../docs/js/self.js";

function game(text, over = {}, evals = {}, color = "w") {
  const c = new Chess(), sans = text.split(" "), fens = [c.fen()];
  const plies = sans.map((san, i) => { const m = c.move(san); fens.push(c.fen()); return { san: m.san, from: m.from, to: m.to, no: 1 + (i >> 1), mine: (i % 2 === 0) === (color === "w"), kind: "good", drop: 0, bestSan: null, sp: 3, clk: 100, tl: 100, motif: null, why: null, ...over[i] }; });
  let last = 0;
  return { plies, fens, evals: fens.map((_, i) => (last = evals[i] ?? last)), tcBase: 180, raw: { pv: [], second: [] } };
}
const LINE = "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2 Re8 Nf1 Be6";

test("storyOf: spokojna partia, a potem własny błąd z radą", () => {
  assert.deepEqual(storyOf(game(LINE)).map((x) => x.text), ["Przez całą partię było równo.", "Nikt nie popełnił poważnego błędu.", "Zapamiętaj: tak grana partia to dobry wzór."]);
  const r = game(LINE, { 16: { kind: "blunder", drop: 34.4, bestSan: "Nbd2" } }, { 17: -400 }), s = storyOf(r);
  assert.equal(s[0].text, "Do 8. ruchu było równo, potem przewagę ma rywal.");
  assert.equal(s[1].text, "W 9. ruchu psujesz równą pozycję: h3, −34% szans.");
  assert.equal(s[2].text, "Zapamiętaj: w 9. ruchu lepsze było Nbd2.");
  assert.deepEqual(s.map((x) => x.ply), [17, 17, 17]);
});

test("storyOf: czarnymi przewaga liczy się z ich strony, błąd w niedoczasie mówi o zegarze", () => {
  const s = storyOf(game(LINE, { 4: { kind: "mistake", drop: 20 }, 17: { kind: "mistake", drop: 12, tl: 9 } }, { 5: -300 }, "b"));
  assert.equal(s[0].text, "Już od 3. ruchu przewagę masz Ty.");
  assert.match(s[1].text, /myli się rywal: Bc4/);
  assert.match(s[2].text, /przy 0:09 na zegarze/);
});

test("timeSpent: długi namysł bez stawki i za mało danych", () => {
  const r = game(LINE, { 12: { sp: 40 }, 20: { clk: 7 } });
  r.raw.second[12] = 0; // drugi ruch równie dobry
  const t = timeSpent(r);
  assert.equal(t.items.length, 11);
  assert.deepEqual(t.items.filter((x) => x.free).map((x) => x.san), ["Re1"]);
  assert.equal(t.text, "Ruch 7. Re1 zabrał 40 s, choć nie było nad czym myśleć. Na koniec zostało 0:07.");
  assert.equal(timeSpent(game("e4 e5 Nf3 Nc6 Bc4 Bc5")), null);
  assert.equal(timeSpent(game(LINE)).text, "Czas rozłożony równo, bez długich postojów.");
});

test("quizOf: jeden dobry ruch w parze, tylko własne pozycje", () => {
  const q = quizOf(game(LINE, { 4: { kind: "great" }, 7: { kind: "blunder", drop: 40, bestSan: "Nf6" }, 16: { kind: "mistake", drop: 15, bestSan: "Nbd2" } }));
  assert.deepEqual(q.map((x) => x.i), [4, 16]);
  for (const x of q) assert.equal(x.opts.filter((o) => o.ok).length, 1);
  assert.equal(q[0].opts.find((o) => o.ok).san, "Bc4");
  assert.deepEqual(q[1].opts.map((o) => o.san).sort(), ["Nbd2", "h3"]);
});

test("selfMonth i selfRows: wybór miesiąca i kto lepszy", () => {
  const month = (ym, n, w, elo) => Array.from({ length: n }, (_, i) => ({ link: `${ym}${i}`, month: ym, endTs: i, mode: "Blitz", elo, result: i < w ? "W" : "L", reason: i === n - 1 ? "timeout" : "resigned" }));
  const old = month("2026-10", 10, 4, 1200), now = month("2027-01", 10, 6, 1260);
  assert.equal(selfMonth([...old, ...now], "2027-01"), "2026-10");
  assert.equal(selfMonth([...month("2026-10", 2, 1, 1), ...month("2026-11", 6, 1, 1)], "2027-01"), "2026-11");
  assert.equal(selfMonth(now, "2027-01"), null);
  const rows = selfRows(old, now);
  assert.deepEqual(rows.map((r) => [r.label, r.a, r.b, r.better]), [["Wygrane partie", 40, 60, 1], ["Ranking Blitz", 1200, 1260, 1], ["Przegrane na czas, na 10 partii", 1, 1, 0]]);
  const res = (l, accuracy, blunders) => l.map((game) => ({ game, res: { accuracy, blunders, counts: {}, plies: [] } }));
  assert.deepEqual(selfRows(old, now, res(old, 70, 1), res(now, 78, 2)).slice(3).map((r) => r.better), [1, -1]);
  assert.deepEqual(selfRows(old.slice(0, 3), now), []);
});
