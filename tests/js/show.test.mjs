import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../../docs/vendor/chess.js";
import { MOVES, SANS, KINDS, EVALS, piecesAt, moveName } from "../../docs/js/show-data.js";

test("partia na ekranie startowym: ruchy i figury zgadzają się z chess.js", () => {
  assert.deepEqual([SANS.length, KINDS.length, EVALS.length], [MOVES.length, MOVES.length, MOVES.length + 1]);
  assert.ok(KINDS.every(Boolean));
  assert.equal(KINDS[SANS.indexOf("Qxh7+")], "brilliant");
  assert.equal(KINDS.filter((k) => k === "book").length, 2);
  const c = new Chess();
  for (let n = 0; n <= MOVES.length; n++) {
    if (n) { const m = c.move(SANS[n - 1]); assert.equal(m.from + m.to, MOVES[n - 1]); }
    const real = c.board().flat().filter(Boolean).map((p) => p.square + p.color + p.type.toUpperCase()).sort();
    assert.deepEqual(piecesAt(n).filter((p) => p.on).map((p) => "abcdefgh"[p.f] + (p.r + 1) + p.kind).sort(), real);
  }
  assert.ok(c.isCheckmate());
  assert.equal(moveName(21), "11. Qxh7+");
  assert.equal(moveName(2), "1... e6");
});
