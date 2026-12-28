import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../../docs/vendor/chess.js";
import { piecesAt } from "../../docs/js/show-data.js";
import { clipOf, clockAt, clockText, pace } from "../../docs/js/replay-data.js";

function analysis(line) {
  const c = new Chess(), fens = [c.fen()], plies = [];
  for (const san of line.split(" ")) { const m = c.move(san); fens.push(c.fen()); plies.push({ san: m.san, lan: m.lan, from: m.from, to: m.to, kind: "best", clk: 180 - plies.length }); }
  return { r: { fens, plies, evals: fens.map(() => 20), tcBase: 180 }, c };
}

test("film z partii: bicie w przelocie, promocja i obie roszady", () => {
  const { r } = analysis("e4 a6 e5 d5 exd6 Nf6 dxc7 Nc6 cxd8=Q+ Nxd8 Nf3 e6 Be2 Bd7 O-O Qe7".replace(" Bd7 O-O Qe7", " Bd7 O-O Rc8 d4 Be7 a3 O-O"));
  const clip = clipOf({ color: "b" }, r);
  r.fens.forEach((fen, n) => {
    const real = new Chess(fen).board().flat().filter(Boolean).map((p) => p.square + p.color + p.type.toUpperCase()).sort();
    assert.deepEqual(piecesAt(clip, n).filter((p) => p.on).map((p) => "abcdefgh"[p.f] + (p.r + 1) + p.kind).sort(), real, `po ${n}`);
  });
  assert.equal(clip.flip, true);
});

test("tempo: ważne ruchy trwają dłużej, długa partia leci szybciej", () => {
  const clip = (len, kind = "best") => ({ kinds: Array(len).fill(kind), sans: Array(len).fill("Nf3"), moves: Array(len).fill("g1f3") });
  assert.ok(pace(clip(40, "brilliant"), 5) > pace(clip(40, "inaccuracy"), 5));
  assert.ok(pace(clip(40, "inaccuracy"), 5) > pace(clip(40), 5));
  assert.ok(pace(clip(160), 5) < pace(clip(40), 5));
});

test("zegary graczy po ruchu", () => {
  const { r } = analysis("e4 e5 Nf3 Nc6"), clip = clipOf({ color: "w" }, r);
  assert.deepEqual([clockAt(clip, 0, 0), clockAt(clip, 1, 0), clockAt(clip, 1, 1), clockAt(clip, 4, 1)], [180, 180, 180, 177]);
  assert.equal(clockText(65), "1:05");
  assert.equal(clockText(null), "");
});
