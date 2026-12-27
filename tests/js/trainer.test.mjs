import { test } from "node:test";
import assert from "node:assert/strict";
import { trainingItems, punishLine, solutionLine } from "../../docs/js/trainer.js";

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

const sol = (fen, sans, after = null) => solutionLine({ fens: [fen], plies: [{ mine: true, bestSan: sans[0], line: sans }, { mine: false }, after || { mine: true, kind: "best" }] }, 0);

test("solutionLine: mat z poświęceniem ma dalszy ciąg", () => {
  // Mat Legala: po biciu hetmana trzeba jeszcze znaleźć Bxf7+ i Nd5#.
  const fen = "rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5";
  assert.deepEqual(sol(fen, ["Nxe5", "Bxd1", "Bxf7+", "Ke7", "Nd5#"]), ["Nxe5", "Bxd1", "Bxf7+", "Ke7", "Nd5#"]);
});

test("solutionLine: oczywisty ciąg (odbicie, darmowa figura) zostaje na jeden ruch", () => {
  assert.deepEqual(sol("rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", ["exd5", "Qxd5", "Nc3", "Qa5"]), ["exd5"]);
  const fork = "r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1";
  assert.deepEqual(sol(fork, ["Nc7+", "Kd7", "Nxa8"]), ["Nc7+"]);
  // W partii następny ruch też był błędem: wtedy pytamy dalej.
  assert.deepEqual(sol(fork, ["Nc7+", "Kd7", "Nxa8"], { mine: true, kind: "blunder" }), ["Nc7+", "Kd7", "Nxa8"]);
});

test("solutionLine: bez linii albo z uszkodzoną linią zostaje jeden ruch", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  assert.deepEqual(sol(start, ["e4"]), ["e4"]);
  assert.deepEqual(sol(start, ["e4", "e5", "Qxf7+"]), ["e4"]);
});
