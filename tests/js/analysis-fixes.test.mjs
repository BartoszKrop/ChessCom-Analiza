import { test } from "node:test";
import assert from "node:assert/strict";
import { altKind, buildResult, isGoodAlt, plyAccuracy } from "../../docs/js/engine.js";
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

test("altKind: ruch w zadaniu ma ocenę w skali analizy", () => {
  assert.equal(altKind(30, 20), "excellent");
  assert.equal(altKind(30, -10), "good");
  assert.equal(altKind(30, -60), "inaccuracy");
  assert.equal(altKind(30, -120), "mistake");
  assert.equal(altKind(30, -400), "blunder");
  assert.equal(altKind(-20, -20), "excellent");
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

test("niedokończona analiza: pasuje tylko spójny zapis tej samej partii", async () => {
  const { validPart, partKey } = await import("../../docs/js/engine.js");
  const part = { multipv: 2, evals: [1, 2], best: ["a", "b"], pv: [[], []], second: [null, 3] };
  assert.equal(validPart(part, 10, 2), true);
  assert.equal(validPart(part, 1, 2), false);
  assert.equal(validPart(part, 10, 1), false);
  assert.equal(validPart({ ...part, pv: [[]] }, 10, 2), false);
  assert.equal(validPart(null, 10, 2), false);
  assert.notEqual(partKey("x", 12), partKey("x", 16));
});

test("motyw: zbity pionek nie jest opisywany jako bierka", async () => {
  const { buildResult } = await import("../../docs/js/engine.js");
  const res = buildResult({ pgn: "1. e4 f5 2. Nf3", color: "b" }, {
    evals: [30, 30, 300, 100], best: ["e2e4", "e7e5", "e4f5", "f5e4"], pv: [["e4"], ["e5"], ["exf5"], ["fxe4"]], second: [null, null, null, null],
  }, 12);
  assert.equal(res.plies[1].kind, "blunder");
  assert.deepEqual(res.plies[1].motif, { side: "allowed", code: "capture", pawn: true });
});
