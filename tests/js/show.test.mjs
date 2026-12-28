import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Chess } from "../../docs/vendor/chess.js";
import { GAMES } from "../../docs/js/show-games.js";
import { MARK_SETS } from "../../docs/js/marks.js";
import { piecesAt, moveName, playOrder } from "../../docs/js/show-data.js";

const LIST = JSON.parse(readFileSync(new URL("../../tools/partie-start.json", import.meta.url), "utf8"));

test("fragmenty na ekranie startowym zgadzają się z listą i z chess.js", () => {
  assert.deepEqual(GAMES.map((g) => g.title), LIST.map((g) => g.title));
  assert.equal(new Set(GAMES.map((g) => g.id)).size, GAMES.length);
  GAMES.forEach((g, i) => {
    const c = new Chess(), all = LIST[i].moves.split(" "), end = g.from + g.moves.length;
    assert.deepEqual([g.sans.length, g.kinds.length, g.evals.length], [g.moves.length, g.moves.length, g.moves.length + 1], g.title);
    assert.ok(g.kinds.every((k) => MARK_SETS.wood.kind[k]) && g.evals.every(Number.isFinite), g.title);
    all.slice(0, end).forEach((san, ply) => {
      if (ply >= g.from) check(g, c, ply - g.from);
      c.move(san);
    });
    check(g, c, g.moves.length);
    assert.equal(g.mate, c.isCheckmate(), g.title);
  });
});
function check(g, c, n) {
  const real = c.board().flat().filter(Boolean).map((p) => p.square + p.color + p.type.toUpperCase()).sort();
  assert.deepEqual(piecesAt(g, n).filter((p) => p.on).map((p) => "abcdefgh"[p.f] + (p.r + 1) + p.kind).sort(), real, `${g.title}, ${n}`);
}

test("numer ruchu liczy się od początku partii", () => {
  const g = GAMES.find((x) => x.title.startsWith("Lasker"));
  assert.equal(moveName(g, g.sans.indexOf("Qxh7+") + 1), "11. Qxh7+");
  assert.equal(moveName(g, g.sans.indexOf("Kxh7") + 1), "11... Kxh7");
});

test("kolejność: wszystkie fragmenty, ostatnio widziany nie na początku", () => {
  for (let i = 0; i < 50; i++) {
    const o = playOrder(["a", "b", "c"], "b");
    assert.deepEqual(o.slice().sort(), ["a", "b", "c"]);
    assert.notEqual(o[0], "b");
  }
});
