import { test } from "node:test";
import assert from "node:assert/strict";
import { trainingItems, punishLine } from "../../docs/js/trainer.js";

test("trainingItems: tylko moje błędy z znanym najlepszym ruchem", () => {
  const r = {
    plies: [{ mine: true, kind: "best" }, { mine: false, kind: "blunder" }, { mine: true, kind: "blunder" }, { mine: true, kind: "miss" }, { mine: true, kind: "mistake" }, { mine: true, kind: "inaccuracy" }],
    best: ["e2e4", "e7e5", "d2d4", "g1f3", null, "a2a3"],
    fens: ["a", "b", "c", "d", "e", "f"],
  };
  assert.deepEqual(trainingItems(r).map((x) => x.i), [2, 3]);
});

test("punishLine: linia z silnika, a bez niej z kolejnego ruchu", () => {
  const plies = [{ san: "f3" }, { san: "e5", bestSan: null, line: [] }, { san: "g4", bestSan: "e4", line: ["e4", "Nc6"] }];
  assert.deepEqual(punishLine({ plies, raw: { pv: [[], ["e5", "g3", "d5", "Bg2", "c5"]] } }, 0), ["e5", "g3", "d5", "Bg2"]);
  assert.deepEqual(punishLine({ plies }, 0), ["e5"]);
  assert.deepEqual(punishLine({ plies }, 1), ["e4", "Nc6"]);
  assert.deepEqual(punishLine({ plies }, 2), []);
});
