import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../../docs/vendor/chess.js";
import { balance, outcome, severe, punishShow, threat } from "../../docs/js/punish.js";
import { knightTour } from "../../docs/js/knight.js";

// played: ruchy do błędu włącznie, reply: odpowiedź na niego.
const line = (played, reply) => {
  const c = new Chess(), all = played.split(" ");
  all.slice(0, -1).forEach((m) => c.move(m));
  const before = c.fen(), white = c.turn() === "w";
  c.move(all.at(-1));
  return outcome(before, reply.split(" ").map((m) => ({ san: c.move(m).san, fen: c.fen() })), white);
};
test("kara za błąd: mat i materiał", () => {
  assert.deepEqual(line("e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1", "Bxf7+ Ke7 Nd5#"), { mate: 2 });
  assert.deepEqual(line("e4 e5 Qh5 Nc6 Qxe5+", "Nxe5 d4"), { lost: "hetmana" });
  assert.equal(line("e4 e5 Nf3 Nc6", "Bb5 a6"), null);
  assert.equal(line("e4 e5 Nf3 f6", "Nxe5"), null); // urwane na biciu: nie wiadomo, co dalej
  assert.equal(outcome("", [], true), null);
});
test("materiał i duży błąd", () => {
  assert.equal(balance("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w - - 0 1", true), -9);
  assert.ok(severe({ kind: "blunder", drop: 5 }) && severe({ kind: "mistake", drop: 25 }) && !severe({ kind: "mistake", drop: 12 }));
});
test("droga skoczka: same skoki, bez powtórzeń", () => {
  const p = knightTour(8, 4);
  assert.ok(p.length >= 24, `tylko ${p.length} pól`);
  assert.equal(new Set(p.map(String)).size, p.length);
  p.slice(1).forEach(([x, y], i) => assert.equal(Math.abs(x - p[i][0]) * Math.abs(y - p[i][1]), 2));
});

const shown = (played, reply) => {
  const c = new Chess(), all = played.split(" ");
  all.slice(0, -1).forEach((m) => c.move(m));
  const before = c.fen(), white = c.turn() === "w";
  c.move(all.at(-1));
  return punishShow(before, reply.split(" ").map((m) => ({ san: c.move(m).san, fen: c.fen() })), white);
};
test("kara w zadaniach: tyle ruchów, ile trzeba, i tylko gdy coś ginie", () => {
  assert.deepEqual(shown("f3 e5 g4", "Qh4#"), { n: 1, mate: 1 });
  assert.deepEqual(shown("e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1", "Bxf7+ Ke7 Nd5#"), { n: 3, mate: 2 });
  assert.deepEqual(shown("e4 e5 Qh5 Nc6 Qxe5+", "Nxe5 d4 Nc6 d5"), { n: 1, lost: "hetmana" });
  assert.equal(shown("e4 e5 Nf3 Nc6", "Bb5 a6 Bxc6 dxc6"), null); // zwykła wymiana
  assert.equal(shown("e4 e5", "Nf3"), null);
});
test("atak rywala na figurę", () => {
  const after = (moves) => { const c = new Chess(); let m; for (const x of moves.split(" ")) m = c.move(x); return threat(c, m.to); };
  assert.equal(after("e4 e5 Nf3 Nc6 Bb5 a6"), "gońca");
  assert.equal(after("e4 d5 exd5 Qxd5 Nc3"), "hetmana");
  assert.equal(after("e4 e5 Nf3"), null); // pion to nie figura
  assert.equal(after("e4 e5 Nf3 Nc6 Bb5"), null); // skoczek jest broniony
});
