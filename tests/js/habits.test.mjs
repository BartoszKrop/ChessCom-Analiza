import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../../docs/vendor/chess.js";
import { habits, frames, lossMap, errorTimes, errorChain, streak, returned } from "../../docs/js/habits.js";

// Partia z ruchów SAN; over: { nr ruchu: pola do nadpisania }, pv: { nr: linia z pozycji }.
function make(link, sans, over = {}, pv = {}, color = "w", extra = {}) {
  const c = new Chess(), fens = [c.fen()], plies = [];
  sans.forEach((san, i) => {
    const m = c.move(san);
    fens.push(c.fen());
    plies.push({ san: m.san, from: m.from, to: m.to, no: Math.floor(i / 2) + 1, kind: "good", drop: 0, mine: (i % 2 === 0) === (color === "w"), motif: null, why: null, ...over[i] });
  });
  return { game: { link, color, endTs: Number(link) * 1e5, day: "2026-12-01", opp: "x", result: "W", ...extra }, res: { fens, plies, evals: fens.map(() => 0), best: sans.map(() => "a2a3"), raw: { pv: sans.map((_, i) => pv[i] || []).concat([pv[sans.length] || []]) }, tcBase: 600 } };
}
const bad = (code, side = "allowed") => ({ kind: "blunder", drop: 30, motif: { side, code } });
// Białe oddają hetmana na h5: 1. e4 Nf6 2. Qh5 Nxh5.
const queen = (link, extra) => make(link, ["e4", "Nf6", "Qh5"], { 2: bad("capture") }, { 3: ["Nxh5", "Nf3"] }, "w", extra);
const clean = (link) => make(link, ["e4", "e5"]);

test("habits: ten sam błąd w 3 partiach tworzy grupę, dwa razy to za mało", () => {
  assert.equal(habits([queen("1"), queen("2")]).length, 0);
  const [h] = habits([queen("3"), queen("1"), clean("4"), queen("2")]);
  assert.equal(h.label, "Zostawiasz hetmana bez obrony");
  assert.equal(h.games, 3);
  assert.deepEqual(h.items.map((x) => x.game.link), ["1", "2", "3"]);
});

test("habits: bierka rywala rozróżnia widły, mat liczy się osobno", () => {
  const fork = (l) => make(l, ["e4", "e5", "Nf3"], { 2: bad("fork") }, { 3: ["Nc6"] }), pawn = (l) => make(l, ["e4", "e5", "Nf3"], { 2: bad("fork") }, { 3: ["d5"] });
  assert.deepEqual(habits([fork("1"), fork("2"), pawn("3")], 1).map((h) => h.label), ["Wpadasz w widły skoczka", "Wpadasz w widły pionka"]);
  assert.equal(habits([make("1", ["e4"], { 0: { kind: "mate" } })], 1)[0].missed, true);
});

test("frames: błąd z karą, a przy przeoczeniu powrót do pozycji i lepszy ruch", () => {
  const f = frames({ res: queen("1").res, i: 2 }, false);
  assert.deepEqual(f.map((x) => x.who), [undefined, "me", "opp", "me"]);
  const m = make("1", ["e4", "e5", "a3"], { 2: { ...bad("capture", "missed"), bestSan: "Nf3", line: ["Nf3", "Nc6"] } });
  assert.deepEqual(frames({ res: m.res, i: 2 }, true).map((x) => x.who), [undefined, "me", undefined, "best", "opp"]);
});

test("lossMap: partie czarnymi są odbite, sam pionek się nie liczy", () => {
  const black = make("2", ["e4", "e5", "Nf3", "Qg5"], { 3: bad("capture") }, { 4: ["Nxg5", "a6"] }, "b");
  const m = lossMap([queen("1"), black, make("3", ["e4", "d5"], { 1: bad("capture") }, { 2: ["exd5", "Qxd5"] }, "b")]);
  assert.equal(m.total, 2);
  assert.deepEqual(m.squares.map((x) => x.sq).sort(), ["g4", "h5"]);
});

test("errorTimes i errorChain: pokazują tylko wyraźne różnice", () => {
  // 40 ruchów na partię; w ostatnich 5 mało czasu, a w `risky` partiach także błędy.
  const long = (link, risky) => {
    const plies = Array.from({ length: 80 }, (_, i) => ({ san: "Nf3", kind: risky && i >= 70 && i % 2 === 0 ? "blunder" : "good", drop: 0, mine: i % 2 === 0, no: 1 + (i >> 1), sp: 5, tl: i >= 70 ? 20 : 400, motif: null, why: null }));
    return { game: { link, color: "w", endTs: Number(link) * 1e5, result: "W", hour: 12 }, res: { plies, evals: Array(81).fill(0), fens: [], best: [], tcBase: 600 } };
  };
  const risky = Array.from({ length: 8 }, (_, i) => long(String(i + 1), true));
  assert.equal(errorTimes(risky).rows[0].key === "low" || errorTimes(risky).rows.some((r) => r.key === "low"), true);
  assert.deepEqual(errorTimes(risky.map((x, i) => long(String(i + 1), false))).rows, []);
  const c = errorChain(risky); // błąd za błędem przy końcu czasu
  assert.deepEqual(c.steps, ["Popełniasz błąd", "Kończy się czas", "Mylisz się"]);
  assert.equal(errorChain([long("1", true)]), null);
});

test("streak i returned: seria bez błędu i który to raz", () => {
  const rs = [queen("1"), clean("2"), queen("3"), queen("4"), clean("5"), clean("6")], [h] = habits(rs), s = streak(h, rs);
  assert.equal(s.clean, 2);
  assert.equal(s.best, 2);
  assert.deepEqual(s.last.map((x) => x.hit), [true, false, true, true, false, false]);
  assert.equal(returned(rs, "4").n, 3);
  assert.equal(returned(rs, "5"), null);
});
