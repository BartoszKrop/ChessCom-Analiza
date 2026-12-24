import { test } from "node:test";
import assert from "node:assert/strict";
import { buildResult, isGoodAlt, plyAccuracy } from "../../docs/js/engine.js";
import { incFromPgn, moveTimesFromPgn, moveTimesFromLichess } from "../../docs/js/parse.js";
import { RULES, isStale } from "../../docs/js/rules.js";

const raw = { evals: [0, 0, 0, 0, 0], best: Array(5).fill(null), pv: [[], [], [], [], []], second: Array(5).fill(null) };

test("czas ruchu uwzględnia dodatek za ruch", () => {
  const pgn = `[TimeControl "180+2"]\n\n1. e4 {[%clk 0:03:01]} e5 {[%clk 0:03:01]} 2. Nf3 {[%clk 0:02:58]} Nc6 {[%clk 0:03:02]}`;
  const r = buildResult({ color: "w", pgn }, raw, 12);
  assert.deepEqual(r.plies.map((p) => p.sp), [null, null, 5, 1]);
  const li = buildResult({ color: "w", pgn: "e4 e5 Nf3 Nc6", clocks: [180, 180, 179, 170], tcBase: 180, tcInc: 3 }, raw, 12);
  assert.deepEqual(li.plies.map((p) => p.sp), [null, null, 4, 13]);
  assert.equal(incFromPgn('[TimeControl "600"]'), 0);
});

test("celność ruchu ma tę samą skalę co celność partii", () => {
  const r = buildResult({ color: "w", pgn: "1. e4 e5 2. Nf3 Nc6" }, raw, 12);
  const mine = r.plies.filter((p) => p.mine);
  assert.equal(r.accuracy, Math.round(mine.reduce((s, p) => s + plyAccuracy(p.drop), 0) / mine.length * 10) / 10);
});

test("isGoodAlt: prawie tak samo dobry ruch tak, wyraźnie gorszy albo wypuszczony mat nie", () => {
  assert.equal(isGoodAlt(30, 20), true);
  assert.equal(isGoodAlt(30, -40), false);
  assert.equal(isGoodAlt(9970, 900), false);
  assert.equal(isGoodAlt(9970, 9950), true);
});

test("tempo gry: czasy ruchów z dodatkiem za ruch (Chess.com i Lichess)", () => {
  const mk = (tc) => `[TimeControl "${tc}"]\n\n1. e4 {[%clk 0:03:01]} e5 {[%clk 0:03:01]} 2. Nf3 {[%clk 0:02:58]} Nc6 {[%clk 0:03:02]} 3. Bc4 {[%clk 0:02:59]}`;
  assert.deepEqual(moveTimesFromPgn(mk("180+2"), true), [5, 1]);
  assert.deepEqual(moveTimesFromPgn(mk("180"), true), [3]);
  assert.deepEqual(moveTimesFromLichess([18000, 18000, 17900, 17000], false, 3), [13]);
});

test("isStale: przelicza stare zasady i brakujący dodatek, resztę zostawia", () => {
  const r = { raw: {}, rules: RULES };
  assert.equal(isStale(r, {}), false);
  assert.equal(isStale({ ...r, rules: RULES - 1 }, {}), true);
  assert.equal(isStale(r, { tcInc: 2 }), true);
  assert.equal(isStale({ ...r, inc: 2 }, { tcInc: 2 }), false);
  assert.equal(isStale({ rules: 1 }, { tcInc: 2 }), false);
});
