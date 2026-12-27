import { test } from "node:test";
import assert from "node:assert/strict";
import { recapRows, recapNote, turningPoint } from "../../docs/js/recap-data.js";

const KINDS = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder", "mate"];
// Ruchy na zmianę: Ty, rywal. Wpis: ocena albo [ocena, strata, szanse przed ruchem].
const game = (list, accuracy = 80, accuracyOpp = 80) => {
  const plies = list.map((x, i) => { const [kind, drop = 0, wb = 50] = [].concat(x); return { kind, drop, wb, mine: i % 2 === 0 }; });
  const count = (mine) => Object.fromEntries(KINDS.map((k) => [k, plies.filter((p) => p.mine === mine && p.kind === k).length]));
  return { plies, accuracy, accuracyOpp, counts: count(true), countsOpp: count(false) };
};
const quiet = Array(24).fill("good");

test("wiersze: liczniki obu stron, zera przy !! i błędach, przeoczenia tylko gdy były", () => {
  const rows = recapRows(game(["good", "brilliant", "good", "blunder", "blunder"]));
  assert.deepEqual(rows.find((x) => x.kind === "brilliant"), { kind: "brilliant", me: 0, opp: 1, ply: 2 });
  assert.deepEqual(rows.find((x) => x.kind === "blunder"), { kind: "blunder", me: 1, opp: 1, ply: 5 });
  assert.equal(rows.find((x) => x.kind === "great").ply, 0);
  assert.ok(!rows.some((x) => x.kind === "miss" || x.kind === "mate"));
});

test("przełom to największa strata, od 10%", () => {
  assert.equal(turningPoint(game(["good", ["mistake", 12], ["blunder", 40], ["blunder", 40]]).plies), 3);
  assert.equal(turningPoint(game(["good", ["mistake", 10]]).plies), 2);
  assert.equal(turningPoint(game(["good", ["mate", 3], ["inaccuracy", 9]]).plies), 0);
});

test("zdanie o partii: od najciekawszego faktu", () => {
  assert.deepEqual(recapNote(game([...quiet, "brilliant"]), "L"), { code: "brilliant", ply: 25 });
  assert.equal(recapNote(game([...quiet, "good", "brilliant"]), "L").code, "clean"); // genialny ruch rywala to nie Twój
  assert.deepEqual(recapNote(game(quiet, 90), "W", [70, 71, 72, 73, 74]), { code: "record", n: 6 });
  assert.equal(recapNote(game(quiet, 90), "W", [70, 71]).code, "clean"); // za mało partii na rekord
  assert.deepEqual(recapNote(game([["good", 0, 12], ["blunder", 60]]), "W"), { code: "comeback", low: 12 });
  assert.equal(recapNote(game([["blunder", 30], "great", "great"]), "L").code, "great");
  assert.equal(recapNote(game([["blunder", 30], "good"], 80), "L", [60, 60, 60, 60, 95]).code, "above");
  assert.equal(recapNote(game([["blunder", 30], "good"], 82, 78), "L").code, "unlucky");
  assert.deepEqual(recapNote(game([["blunder", 30], "good", ["mistake", 11]], 60), "L"), { code: "fix", n: 2 });
  assert.equal(recapNote(game(["good", "good"]), "D").code, "plain");
});
