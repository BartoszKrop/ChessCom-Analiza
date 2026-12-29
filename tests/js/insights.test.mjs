import { test } from "node:test";
import assert from "node:assert/strict";
import { patterns } from "../../docs/js/insights.js";
import { gameAccuracy } from "../../docs/js/engine.js";

const ply = (san, kind, phase = "open", why = null, no = 5) => ({ san, kind, phase, why, mine: true, no });
const game = (result, plies, evals = [0, 0], accuracy = 80, color = "w") => ({ game: { result, color }, res: { plies, evals, accuracy } });

test("patterns: za mało partii", () => assert.deepEqual(patterns([game("L", [])]), []));

test("patterns: faza pierwszego błędu, figura, zmarnowane przewagi, maty", () => {
  const lostEarly = () => game("L", [ply("Qh5", "blunder", "open", { code: "material", pts: 9 }, 3), ply("e4", "best")], [0, -300]);
  const rs = [lostEarly(), lostEarly(), lostEarly(), game("L", [ply("Rf1", "mistake", "end")], [0, 400]), game("W", [ply("e4", "best")], [0, 500]), game("D", [ply("Nf3", "good")], [0, 450]),
    game("L", [ply("Qxe5", "miss", "open", { code: "missedMate", n: 2 }), ply("Qh4", "blunder", "open", { code: "allowedMate", n: 1 })], [0, 600])];
  const texts = patterns(rs).map((x) => `${x.label} ${x.text}`).join("\n");
  assert.match(texts, /Najczęściej w debiucie/);
  assert.match(texts, /hetmanem/);
  assert.match(texts, /Partie z oceną ≥ \+3,0 dla Ciebie: 4/);
  assert.match(texts, /Przeoczone własne maty: 1, dopuszczone maty rywala: 1/);
  assert.match(texts, /oddające co najmniej figurę/);
  assert.match(texts, /Poważny błąd w pierwszych 15 ruchach/);
});

test("gameAccuracy: partie z błędem dostają mniej niż średnia ruchów, czyste ~100", () => {
  const evals = Array.from({ length: 21 }, (_, i) => (i < 10 ? 20 : -400));
  const drops = Array.from({ length: 20 }, (_, i) => (i === 8 ? 35 : 0));
  const acc = gameAccuracy(evals, drops, (i) => i % 2 === 0);
  assert.ok(acc < 100 && acc > 50);
  assert.equal(gameAccuracy(Array(21).fill(10), Array(20).fill(0), (i) => i % 2 === 0), 100);
  const blunder = gameAccuracy(evals, drops.map((d, i) => (i === 8 ? 35 : d)), (i) => i % 2 === 0);
  assert.ok(blunder < 95, `${blunder} < 95`);
});

import { calibrateAccuracy } from "../../docs/js/engine.js";
test("calibrateAccuracy: tylko zaokrągla, zachowuje kolejność", () => {
  assert.equal(calibrateAccuracy(100), 100);
  assert.equal(calibrateAccuracy(79.74), 79.7);
  assert.ok(calibrateAccuracy(80) < calibrateAccuracy(81));
});

test("gameAccuracy: jeden pechowy błąd na końcu nie przekreśla lepszej gry (regresja: partia DSbcLzDH)", () => {
  const n = 54, evals = Array(n + 1).fill(0);
  const drops = Array.from({ length: n }, (_, i) => (i === n - 1 ? 50 : i % 2 === 0 ? (i % 6 === 0 ? 2 : 0) : (i % 4 === 1 ? 6 : 1)));
  const a = gameAccuracy(evals, drops, (i) => i % 2 === 0), b = gameAccuracy(evals, drops, (i) => i % 2 === 1);
  assert.ok(a > b - 3, `${a} vs ${b}`);
});

test("patterns: comeback, konwersja, prowadzenie, tilt", () => {
  const mk = (result, evals) => ({ game: { result, color: "w" }, res: { accuracy: 80, evals, plies: evals.slice(1).map((_, i) => ({ san: "e4", kind: i % 8 === 0 ? "blunder" : "good", phase: "middle", why: null, mine: i % 2 === 0, no: i })) } });
  const down = Array.from({ length: 25 }, (_, i) => (i < 10 ? 0 : -300));
  const up = Array.from({ length: 25 }, (_, i) => (i < 10 ? 0 : 300));
  const rs = [mk("W", down), mk("L", down), mk("D", down), mk("W", up), mk("L", up), mk("W", up)];
  const t = patterns(rs).map((x) => x.text).join("\n");
  assert.match(t, /oceną ≤ −3,0 dla Ciebie: 3; uratowane: 2/);
  assert.match(t, /oceną ≥ \+3,0 dla Ciebie: 3/);
  assert.match(t, /Udział pozycji ocenionych na ≥ \+1,0/);
});

test("patterns: motywy taktyczne i zegar", () => {
  const mk = (tl, kind, sp, motif = null) => ({ san: "Nf3", kind, phase: "middle", why: null, mine: true, no: 20, tl, sp, motif });
  const plies = [];
  for (let i = 0; i < 24; i++) plies.push(mk(20, i % 2 ? "best" : "mistake", 2, i === 0 ? null : null));
  for (let i = 0; i < 12; i++) plies.push(mk(20, i < 6 ? "mistake" : "best", 2, i < 4 ? { side: "allowed", code: "fork" } : i < 6 ? { side: "missed", code: "pin" } : null));
  for (let i = 0; i < 40; i++) plies.push(mk(90, i < 2 ? "mistake" : "best", 6));
  const rs = [game("L", plies), game("L", []), game("W", [])];
  const texts = patterns(rs).map((x) => x.text).join("\n");
  assert.match(texts, /rywal zyskiwał po Twoim ruchu głównie: widły \(4\)/);
});

test("patterns: każdy wzorzec ma grupę, etykietę i wartość do tabeli", () => {
  const lost = () => game("L", [ply("Qh5", "blunder", "open", { code: "material", pts: 9 }, 3)], [0, -300]);
  const ps = patterns([lost(), lost(), lost(), game("W", [ply("e4", "best")], [0, 500])]);
  assert.ok(ps.length);
  for (const p of ps) assert.ok(["Błędy", "Przebieg", "Reakcje"].includes(p.g) && p.label && p.val, p.text);
});

test("patterns: wzorce z metryką do porównania miesięcy mają m i up", () => {
  const lost = () => game("L", [ply("Qh5", "blunder", "open", { code: "material", pts: 9 }, 3)], [0, -300]);
  const ps = patterns([lost(), lost(), lost(), game("W", [ply("e4", "best")], [0, 500])]);
  const hung = ps.find((p) => p.label.startsWith("Oddana figura"));
  assert.equal(typeof hung.m, "number");
  assert.equal(hung.up, -1);
});

test("patterns: błędy w niedoczasie", async () => {
  const { patterns } = await import("../../docs/js/insights.js");
  const ply = (kind, clk) => ({ mine: true, kind, clk, san: "e4", phase: "middle", no: 20 });
  const res = { tcBase: 180, accuracy: 80, evals: [0, 0], plies: [ply("blunder", 5), ply("mistake", 8), ply("blunder", 100), ply("mistake", 120), ply("best", 150), ply("best", 140)] };
  const results = [1, 2, 3].map(() => ({ game: { result: "L", color: "w" }, res }));
  const row = patterns(results).find((x) => x.label === "Błędy w niedoczasie");
  assert.ok(row);
  assert.equal(row.val, "50%");
});

test("patterns: decydujący błąd i kara za błąd rywala tylko najlepszym ruchem", async () => {
  const { patterns } = await import("../../docs/js/insights.js");
  const p = (mine, kind, phase = "middle") => ({ mine, kind, phase, san: "e4", no: 20 });
  // Pierwszy błąd w debiucie (bez skutków), decydujący w końcówce.
  const lost = { game: { result: "L", color: "w" }, res: { accuracy: 70, evals: [0, -150, 0, 0, 0, -500, -500], plies: [p(true, "mistake", "open"), p(false, "blunder", "open"), p(true, "good"), p(false, "good"), p(true, "blunder", "end"), p(false, "best", "end")] } };
  const ps = patterns([lost, lost, lost]);
  const dec = ps.find((x) => x.label === "Decydujący błąd w przegranych");
  assert.equal(dec.val, "100% końcówka");
  // Odpowiedź „dobra” po błędzie rywala nie liczy się jako wykorzystanie.
  const g = { game: { result: "W", color: "w" }, res: { accuracy: 80, evals: [0, 0, 0, 0, 0, 0], plies: [p(false, "blunder"), p(true, "good"), p(false, "blunder"), p(true, "best"), p(false, "best")] } };
  const k = patterns([g, g, g, g]).find((x) => x.label === "Kara za błąd rywala");
  assert.equal(k.val, "50%");
});

test("przykłady przy wzorcu: najnowsze partie, ruch pasujący do wzorca", () => {
  const ply = (mine, o = {}) => ({ mine, kind: "best", san: "Nf3", no: 1, phase: "middle", ...o });
  const results = [1, 2, 3, 4].map((ts) => ({ game: { result: "L", color: "w", endTs: ts, link: `g${ts}` },
    res: { evals: [0, 0, 0], accuracy: 50, plies: [ply(true, { kind: "blunder", no: 3, why: { code: "material", pts: 3 } }), ply(false)] } }));
  const hung = patterns(results).find((p) => p.label === "Oddana figura jednym ruchem");
  assert.deepEqual(hung.ex.map((e) => [e.game.link, e.i, e.no]), [["g4", 0, 3], ["g3", 0, 3], ["g2", 0, 3]]);
});
