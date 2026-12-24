import { test } from "node:test";
import assert from "node:assert/strict";
import { pieceAt, blindSpots, thinking, ratingBill, ratingSwing, versusRivals } from "../../docs/js/deep.js";
import { sharedLines, pickLines, habit } from "../../docs/js/plan.js";
import { motifGroups } from "../../docs/js/trainer.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
test("pieceAt: bierka wprost z FEN", () => {
  assert.equal(pieceAt(START, "g1"), "N");
  assert.equal(pieceAt(START, "d8"), "q");
  assert.equal(pieceAt(START, "e4"), null);
  assert.equal(pieceAt("8/8/8/3n4/8/8/8/8 w - - 0 1", "d5"), "n");
  assert.equal(pieceAt("8/8/8/3n4/8/8/8/8 w - - 0 1", "e5"), null);
});

// Partia z jednym Twoim ruchem, w którym był jeden dobry ruch (best), znaleziony albo nie.
const FEN = "4k3/8/8/3B4/8/8/8/4K3 w - - 0 1";
const one = (best, found, k) => ({ game: { link: `g${k}`, color: "w", opp: "x", endTs: k }, res: {
  fens: [FEN], best: [best], evals: [300, found ? 300 : 0], raw: { second: [0] },
  plies: [{ mine: true, no: 1, san: "Bxx", kind: found ? "best" : "mistake", bestSan: found ? null : "Bxx", phase: "end", drop: found ? 0 : 25 }] } });
test("blindSpots: ruchy do tyłu wykryte jako ślepa plama, reszta nie", () => {
  const rs = [...Array.from({ length: 30 }, (_, k) => one("d5b3", k % 5 === 0, k)), ...Array.from({ length: 40 }, (_, k) => one("d5f7", k % 5 !== 0, 100 + k))];
  const back = blindSpots(rs).find((x) => x.label === "Ruchy do tyłu");
  assert.equal(back.val, "20%");
  assert.equal(back.spot, true);
  assert.equal(back.ex.length, 3);
  assert.deepEqual(blindSpots(rs.slice(0, 20)), []);
});

test("thinking: namysł bez stawki, z błędem i szybki błąd", () => {
  const mk = (i, sp, o = {}) => ({ mine: true, no: i + 1, san: "Nf3", kind: "good", drop: 1, sp, tl: 100, ...o });
  const game = (k) => { const plies = [...Array.from({ length: 10 }, (_, i) => mk(i, 2)), mk(10, 20), mk(11, 20, { kind: "blunder", drop: 40 }), mk(12, 1, { kind: "blunder", drop: 40 })];
    return { game: { link: `g${k}`, color: "w" }, res: { tcBase: 180, plies, evals: Array(14).fill(0), raw: { second: plies.map((_, i) => (i === 10 ? 0 : -300)) } } }; };
  const r = thinking(Array.from({ length: 8 }, (_, k) => game(k)));
  assert.deepEqual(r.map((x) => [x.label, x.val]), [["Długi namysł bez stawki", "50%"], ["Długi namysł i błąd", "50%"], ["Szybkie błędy mimo zapasu czasu", "50%"]]);
});

test("ratingBill: każda partia raz, z szansą, jaką dawała pozycja", () => {
  const g = (elo, result, reason, link, moves = 40) => ({ account: "a", mode: "Blitz", elo, result, reason, link, moves, color: "w" });
  const games = [g(1000, "W", "resigned", "1"), g(1008, "W", "resigned", "2"), g(1000, "L", "timeout", "3"), g(992, "L", "checkmated", "4"), g(984, "L", "timeout", "5"), g(976, "L", "resigned", "6", 12)];
  assert.deepEqual(ratingSwing(games), { win: 8, loss: 8 });
  const res = { 4: { evals: [0, 400, -900] }, 5: { evals: [0, -900] }, 6: { evals: [0, 0] } };
  const b = ratingBill(games, (x) => res[x.link]);
  assert.deepEqual(Object.fromEntries(b.rows.map((r) => [r.title, [r.n, r.cost]])), { "Wypuszczone wygrane": [1, 12], "Porażki na czas": [1, 8], "Szybkie poddania": [1, 8] });
  assert.equal(b.total, 28);
});

test("versusRivals: różnica celności w fazie", () => {
  const plies = Array.from({ length: 100 }, (_, i) => ({ mine: i % 2 === 0, phase: "end", drop: i % 2 === 0 ? (i % 4 ? 8 : 12) : (i % 3 ? 0 : 1) }));
  const v = versusRivals([{ res: { plies } }]);
  assert.ok(v.end.diff < 0 && v.end.real);
  assert.equal(v.open, undefined);
});

test("motifGroups: od 3 pozycji, od najliczniejszych", () => {
  const it = (code, kind = "blunder") => ({ p: { kind, motif: code && { code } } });
  const r = motifGroups([it("fork"), it("fork"), it("fork"), it("pin"), it(null, "mate"), it(null, "mate"), it("mate"), it("mate")]);
  assert.deepEqual(r.map((x) => [x.key, x.items.length]), [["mate", 4], ["fork", 3]]);
});

test("plan na rywala: wspólna linia z przewagą i bez powtórzeń tej samej linii", () => {
  const g = (color, result, moves) => ({ color, result, m: moves.split(" ") }), of = (x) => x.m;
  const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const mine = [...rep(10, () => g("w", "W", "e4 c5 Nf3 d6")), ...rep(10, () => g("w", "L", "e4 e5 Nf3 Nc6"))];
  const rival = [...rep(10, () => g("b", "L", "e4 c5 Nf3 d6")), ...rep(10, () => g("b", "W", "e4 e5 Nf3 Nc6"))];
  const p = pickLines(sharedLines(mine, rival, "w", of));
  assert.deepEqual(p.play.map((x) => x.path.join(" ")), ["e4 c5"]);
  assert.deepEqual(p.avoid.map((x) => x.path.join(" ")), ["e4 e5"]);
  assert.deepEqual(habit(rival, "b", ["e4"], of), { move: "c5", pct: 50, n: 20 });
});
