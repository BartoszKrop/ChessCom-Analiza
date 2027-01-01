import { Chess } from "../../docs/vendor/chess.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { winChance, moveAccuracy, classify, evalToCp } from "../../docs/js/engine.js";

test("winChance i klasyfikacja ruchów", () => {
  assert.equal(Math.round(winChance(0)), 50);
  assert.ok(winChance(300) > 70 && winChance(-300) < 30);
  assert.equal(Math.round(moveAccuracy(0)), 100);
  assert.equal(classify(20), "blunder");
  assert.equal(classify(12), "mistake");
  assert.equal(classify(6), "inaccuracy");
  assert.equal(classify(2), null);
  assert.ok(evalToCp({ mate: 3 }) > 9000 && evalToCp({ mate: -2 }) < -9000);
  assert.equal(evalToCp({ cp: 45, mate: null }), 45);
});

import { phaseOf } from "../../docs/js/engine.js";

test("phaseOf: debiut, gra środkowa, końcówka", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  assert.equal(phaseOf(start, 5), "open");
  assert.equal(phaseOf(start, 20), "middle");
  assert.equal(phaseOf("4k3/pp3r2/8/8/8/8/PP2R3/4K3 w - - 0 40", 40), "end");
});

import { cachedAnalysis, useCache, ANALYSIS_DEPTH, DEEP_DEPTH, BATCH_DEPTH } from "../../docs/js/engine.js";

test("cachedAnalysis zwraca zapis tylko gdy był wystarczająco głęboki", async () => {
  const store = new Map([["sf|v22|g1", { depth: 16 }], ["sf|v3|old", { accuracy: 90 }]]);
  useCache(async (k) => store.get(k), async (k, v) => store.set(k, v));
  assert.ok(BATCH_DEPTH < ANALYSIS_DEPTH && ANALYSIS_DEPTH < DEEP_DEPTH);
  assert.deepEqual(await cachedAnalysis({ link: "g1" }, 12), { depth: 16 });
  assert.deepEqual(await cachedAnalysis({ link: "g1" }, 16), { depth: 16 });
  assert.equal(await cachedAnalysis({ link: "g1" }, 20), null);
  assert.equal(await cachedAnalysis({ link: "old" }, 12), null); // stary zapis bez głębokości
  assert.equal(await cachedAnalysis({ link: "none" }, 12), undefined ?? null);
});

import { classifyMove, cpLossOf, isSaturated, scaleDrop, effectiveDrop, winChance as wc, materialDiff, isSacrifice, givesMaterial, KIND_ORDER } from "../../docs/js/engine.js";

test("classifyMove: kategorie jak na Chess.com", () => {
  const base = { drop: 0, isBest: true, gap: 3, winBefore: 50, winAfter: 50 };
  assert.equal(classifyMove(base), "best");
  assert.equal(classifyMove({ ...base, gap: 20 }), "great");
  assert.equal(classifyMove({ ...base, gap: 20, winBefore: 95 }), "best"); // już wygrane: nie „świetny”
  // Widełki: niższy próg przewagi, ale nie w pozycji rozstrzygniętej ani gdy prowadzą do złej sytuacji.
  const fork = { ...base, gap: 9, tactic: "fork", winBefore: 50, winAfter: 80 };
  assert.equal(classifyMove(fork), "great");
  assert.equal(classifyMove({ ...fork, tactic: null }), "best");
  assert.equal(classifyMove({ ...fork, gap: 5 }), "best");
  assert.equal(classifyMove({ ...fork, winBefore: 92 }), "best");
  assert.equal(classifyMove({ ...fork, winAfter: 30 }), "best");
  assert.equal(classifyMove({ ...fork, isBest: false, drop: 4 }), "good");
  const good = { ...base, gap: 12, sacrifice: true, winBefore: 72, winAfter: 72 };
  assert.equal(classifyMove(good), "brilliant");                                 // poświęcenie, po którym jest wyraźna przewaga
  assert.equal(classifyMove({ ...base, sacrifice: true }), "best");              // poświęcenie bez zysku (pozycja równa)
  assert.equal(classifyMove({ ...good, gap: 3 }), "best");                        // inny ruch był równie dobry
  // Wygrana dopiero dzięki poświęceniu (+6 albo mat) to nadal „!!”; wygrana także bez niego już nie.
  assert.equal(classifyMove({ ...good, winBefore: 93, winAfter: 93, gap: 30 }), "brilliant");
  assert.equal(classifyMove({ ...good, winBefore: 99, winAfter: 99, gap: 9 }), "best");
  assert.equal(classifyMove({ ...good, winBefore: 100, winAfter: 100, gap: 8, mating: true }), "brilliant");
  // „!” tak samo: liczy się, co byłoby po drugim ruchu. Sam mat na końcu to zwykły najlepszy ruch.
  assert.equal(classifyMove({ ...base, gap: 40, winBefore: 93, winAfter: 93 }), "great");
  assert.equal(classifyMove({ ...base, gap: 70, winBefore: 100, winAfter: 100, checkmate: true }), "best");
  assert.equal(classifyMove({ ...base, sacrifice: true, winAfter: 20 }), "best"); // poświęcenie, po którym jest źle
  assert.equal(classifyMove({ ...base, isBest: false, drop: 1 }), "excellent");
  assert.equal(classifyMove({ ...base, isBest: false, drop: 4 }), "good");
  assert.equal(classifyMove({ ...base, isBest: false, drop: 7 }), "inaccuracy");
  assert.equal(classifyMove({ ...base, isBest: false, drop: 12 }), "mistake");
  assert.equal(classifyMove({ ...base, isBest: false, drop: 12, prevOppError: true }), "miss");
  assert.equal(classifyMove({ ...base, isBest: false, drop: 25, prevOppError: true }), "blunder");
  assert.equal(KIND_ORDER.length, 11);
  // Strata wymuszona wcześniejszym ruchem: ucieczka królem / odpowiedź na szach / jedyny ruch to nie „!!”.
  const sac = { ...base, sacrifice: true, winBefore: 55, winAfter: 72 };
  assert.equal(classifyMove({ ...sac, kingMove: true }), "best");
  assert.equal(classifyMove({ ...sac, inCheck: true }), "best");
  assert.equal(classifyMove({ ...sac, legal: 1 }), "best");
  assert.equal(classifyMove({ ...base, gap: 40, legal: 1 }), "best"); // jedyny możliwy ruch: nie „świetny”
  assert.equal(classifyMove({ ...base, gap: 40, inCheck: true, kingMove: true }), "best"); // ucieczka królem przed szachem
  assert.equal(classifyMove({ ...sac, winBefore: 30, winAfter: 41 }), "best"); // pozycja już przegrana
});

test("materialDiff i isSacrifice", () => {
  assert.equal(materialDiff("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), 0);
  assert.equal(materialDiff("rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), 9);
  // Légal: 5.Nxe5 poświęca hetmana (5...Bxd1 6.Bxf7+ Ke7 7.Nd5#)
  const before = "rn1qkbnr/ppp2ppp/3p4/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 2 5";
  const after = "rn1qkbnr/ppp2ppp/3p4/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5";
  assert.equal(isSacrifice(before, after, ["Bxd1", "Bxf7+", "Ke7", "Nd5#"], true), true);  // hetman poświęcony (mat nie jest „odzyskaniem”)
  assert.equal(isSacrifice(before, after, ["Bxd1", "Bxf7+"], true), true);
  assert.equal(isSacrifice("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2", ["Nc6", "Bb5"], true), false); // zwykły rozwój
  assert.equal(isSacrifice(before, after, ["Bxd1"], true), false);                        // za krótka linia
  // Rywal nie bierze od razu (materiał traci się później, np. przez wcześniejszy błąd): to nie poświęcenie.
  assert.equal(isSacrifice(before, after, ["Nf6", "Nxg4", "Nxe4", "Nxe4"], true), false);
  // Wieża i goniec atakowane przez piony; goniec ucieka, wieża i tak przepada: to nie poświęcenie (fałszywe „!!”).
  const twoHang = "6k1/8/2pp4/3RB3/8/8/8/6K1 w - - 0 1";
  const bishopAway = "6k1/8/2pp4/3R4/8/6B1/8/6K1 b - - 1 1";
  assert.equal(isSacrifice(twoHang, bishopAway, ["cxd5", "Kf2"], true), false);
  // Ale wejście wieżą pod bicie z bezpiecznego pola nadal jest poświęceniem.
  assert.equal(isSacrifice("6k1/8/2p5/8/8/8/8/3R2K1 w - - 0 1", "6k1/8/2p5/3R4/8/8/8/6K1 b - - 1 1", ["cxd5", "Kf2"], true), true);
});

import { wasHanging } from "../../docs/js/engine.js";
test("wasHanging: figura atakowana bez obrony albo przez tańszą figurę", () => {
  assert.equal(wasHanging("6k1/8/2pp4/3RB3/8/8/8/6K1 w - - 0 1", "d5", true), true);  // wieża pod pionem
  assert.equal(wasHanging("6k1/8/8/3r4/8/8/8/3R2K1 w - - 0 1", "d1", true), true);     // wieża bez obrony pod wieżą
  assert.equal(wasHanging("6k1/8/8/3r4/8/8/8/R2R2K1 w - - 0 1", "d1", true), false);   // wieża broniona, atak równą figurą
  assert.equal(wasHanging("6k1/8/8/8/8/8/8/3R2K1 w - - 0 1", "d1", true), false);      // nikt nie atakuje
});

import { LEVELS, defaultDepth, deepDepth } from "../../docs/js/engine.js";
test("poziomy analizy rosną, a domyślna głębokość jest jednakowa na każdym urządzeniu", () => {
  assert.deepEqual(LEVELS.map((l) => l.id), ["fast", "std", "deep"]);
  assert.ok(LEVELS[0].depth < LEVELS[1].depth && LEVELS[1].depth < LEVELS[2].depth);
  assert.equal(defaultDepth(), LEVELS[1].depth);
  assert.equal(deepDepth(), LEVELS[2].depth);
});

test("duża przewaga: strata wieży przy +5 → +8 to błąd, mimo małego spadku win%", () => {
  const drop = wc(-500) - wc(-800); // rywal (z oceną -5 → -8 z jego strony) oddaje wieżę
  assert.ok(drop < 10, "krzywa jest nasycona: " + drop);
  assert.equal(cpLossOf(-500, -800), 300);
  assert.equal(classifyMove({ drop, cpLoss: 300, isBest: false }), "blunder");
  assert.equal(classifyMove({ drop, cpLoss: 150, isBest: false }), "mistake");
  assert.equal(classifyMove({ drop, cpLoss: 100, isBest: false }), "inaccuracy");
  assert.equal(classifyMove({ drop: 2, cpLoss: 40, isBest: false }), "good");
  assert.equal(effectiveDrop(drop, 300), 20);
  assert.equal(cpLossOf(800, 500), 300);
  assert.equal(cpLossOf(500, 800), 0);
  assert.equal(cpLossOf(100000, 100000 - 900), 0); // mat obcięty: bez fałszywych alarmów
});

test("partia Bartka: 19...Bxf5 (zostawia wieżę) przy ok. +5,6 → +7,1 / +8,2 nie jest już „OK”", () => {
  // Stockfish 18 lite, głębokość 16: przed ruchem +5,59, po +7,13; głębokość 20: +5,85 → +8,19 (z perspektywy białych, graczem jest czarny).
  for (const [before, after, kind] of [[559, 713, "mistake"], [585, 819, "mistake"], [523, 545, null]]) {
    const cpLoss = cpLossOf(-before, -after);
    const drop = wc(-before) - wc(-after);
    assert.ok(drop < 6, "win% prawie się nie zmienia: " + drop.toFixed(1));
    const k = classifyMove({ drop, cpLoss, isBest: false });
    assert.equal(["inaccuracy", "mistake", "blunder"].includes(k) ? k : null, kind);
  }
});

test("utrata w pionach liczy się tylko w nasyconym zakresie win%", () => {
  assert.ok(isSaturated(wc(560)) && isSaturated(wc(-560)));
  assert.ok(!isSaturated(wc(0)) && !isSaturated(wc(200)));
  assert.ok(!isSaturated(wc(-200)));
});

import { judgeAlt } from "../../docs/js/engine.js";

test("oddanie figury w przegranej pozycji (−9 → −11) to błąd, mimo że win% prawie się nie zmienia", () => {
  const drop = wc(-900) - wc(-1100);
  assert.ok(drop < 3, "krzywa nasycona: " + drop.toFixed(1));
  assert.equal(classifyMove({ drop: effectiveDrop(drop, cpLossOf(-900, -1100)), cpLoss: cpLossOf(-900, -1100), isBest: false }), "mistake");
  // hetman za nic przy −9: błąd rażący; drobne straty w przegranej pozycji nie
  assert.equal(classify(effectiveDrop(wc(-900) - wc(-1250), 350), 350), "blunder");
  assert.equal(classifyMove({ drop: 0.5, cpLoss: cpLossOf(-900, -930), isBest: false }), "excellent");
});

test("przeoczony mat: co najmniej błąd (niedokładność, gdy zostaje +10 i więcej); nieprzeoczony mat bez kary", () => {
  assert.ok(cpLossOf(9990, 400) >= 150);
  assert.equal(cpLossOf(9990, 1450), 100);
  assert.equal(cpLossOf(9990, 9970), 0); // dłuższy mat to wciąż mat
  assert.ok(cpLossOf(0, -9990) >= 1500); // dopuszczony mat
});

test("judgeAlt: własny ruch oceniany względem najlepszego ruchu silnika", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const after = (uci) => ({ fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", ...uci });
  const before = { fen: start, white: 30, best: "e2e4", pv: ["e4", "e5"], second: 20 };
  const e4 = { lan: "e2e4", san: "e4", piece: "p" };
  assert.equal(judgeAlt({ before, after: after({ white: 30, pv: [] }), move: e4, moverWhite: true }).isBest, true);
  const f3 = judgeAlt({ before, after: after({ white: 10, pv: [] }), move: { lan: "f2f3", san: "f3", piece: "p" }, moverWhite: true });
  assert.equal(f3.isBest, false);
  assert.equal(f3.diffCp, -20);
  assert.ok(["excellent", "good"].includes(f3.kind));
  const bad = judgeAlt({ before, after: after({ white: -400, pv: [] }), move: { lan: "f2f3", san: "f3", piece: "p" }, moverWhite: true });
  assert.ok(["mistake", "blunder"].includes(bad.kind));
  assert.equal(bad.diffCp, -430);
});

import { tacticOf } from "../../docs/js/engine.js";
test("tacticOf: mat, widły, związanie, zbicie niebronionej bierki, spokojny ruch", () => {
  assert.equal(tacticOf("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", "Ra8#"), "mate");
  assert.equal(tacticOf("r2qk3/8/8/1N6/8/8/8/4K3 w - - 0 1", "Nc7+"), "fork");
  assert.equal(tacticOf("4k3/4n3/8/8/8/8/8/R6K w - - 0 1", "Re1"), "pin");
  assert.equal(tacticOf("4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1", "Rxd5"), "capture");
  assert.equal(tacticOf("4k3/8/8/8/8/8/3R4/4K3 w - - 0 1", "Rd3"), null);
});

test("beznadziejna pozycja (poniżej 10% szans): strata wieży nie jest błędem rażącym", () => {
  // Przypadek Bartka: sam król kontra dwie wieże i pionki, ruch rywala traci jeszcze wieżę (ok. -9 → -15,7 z jego strony).
  const before = wc(-900), after = wc(-1570);
  assert.ok(!isSaturated(before));
  const drop = scaleDrop(Math.max(0, before - after), before);
  assert.ok(drop < 2, "skalowana strata: " + drop.toFixed(2));
  const k = classifyMove({ drop: effectiveDrop(drop, 0), cpLoss: 0, isBest: false });
  assert.ok(!["blunder", "mistake", "miss"].includes(k), k);
  // Prawdziwy błąd zwycięzcy nadal jest błędem: z 95% do 40%.
  assert.equal(classifyMove({ drop: scaleDrop(55, 95), isBest: false }), "blunder");
});

test("pewna wygrana (ponad 90% szans): ruch do +8,6 nie jest błędem rażącym", () => {
  for (const before of [900, 1200, 1570]) {
    const winB = wc(before), winA = wc(860);
    assert.ok(!isSaturated(winB));
    const drop = effectiveDrop(scaleDrop(Math.max(0, winB - winA), winB), 0);
    const k = classifyMove({ drop, cpLoss: 0, isBest: false });
    assert.ok(!["blunder", "mistake", "miss"].includes(k), `${before}: ${k} (${drop.toFixed(1)})`);
  }
});

test("zwycięzca zachowujący wyraźną przewagę: poświęcenie bez ?? i bez !!", () => {
  const winB = wc(1200), winA = wc(740);
  const drop = scaleDrop(winB - winA, winB, winA);
  assert.ok(drop < 5, String(drop));
  const k = classifyMove({ drop, isBest: false, sacrifice: true, winBefore: winB, winAfter: winA });
  assert.ok(["good", "excellent"].includes(k), k);
});

import { isThreatResponse, classifyMove as cm2 } from "../../docs/js/engine.js";
test("ucieczka figury przed pionkiem nie jest „!”", () => {
  const fen = "4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1"; // pion d5 bije... skoczek e4 atakowany przez pionka d5? (d5 bije c4/e4)
  assert.equal(isThreatResponse(fen, "Nc3"), true);
  assert.equal(isThreatResponse(fen, "Kd2"), false);
  assert.equal(isThreatResponse("4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1", "Nxd6"), false);
  const base = { drop: 0, isBest: true, gap: 30, winBefore: 50, winAfter: 50 };
  assert.equal(cm2({ ...base, reactive: false }), "great");
  assert.equal(cm2({ ...base, reactive: true }), "best");
});

test("wyjątki: przeoczony mat, „!” za zbicie, „!!” tylko najlepszy, ruchy książkowe", async () => {
  const { moveLoss, inBook, openingName } = await import("../../docs/js/engine.js");
  const { Chess } = await import("../../docs/vendor/chess.js");
  // Mat w 2 → +5 / +10: przeoczony mat to błąd / niedokładność, a najlepszy ruch nic nie traci.
  const m1 = moveLoss(9980, 500, false), m2 = moveLoss(9980, 1100, false);
  assert.equal(classifyMove({ drop: m1.drop, cpLoss: m1.cpLoss, isBest: false, winBefore: m1.winBefore, winAfter: m1.winAfter }), "mistake");
  assert.equal(classifyMove({ drop: m2.drop, cpLoss: m2.cpLoss, isBest: false, winBefore: m2.winBefore, winAfter: m2.winAfter }), "inaccuracy");
  assert.ok(moveLoss(9980, 9960, false).drop < 0.01); // dłuższy mat to nie błąd
  const base = { drop: 0, isBest: true, gap: 20, winBefore: 50, winAfter: 70 };
  assert.equal(classifyMove(base), "great");
  assert.equal(classifyMove({ ...base, tactic: "capture" }), "best");
  const sac = { ...base, gap: null, sacrifice: true, winBefore: 55, winAfter: 72 };
  assert.equal(classifyMove({ ...sac, isBest: false, drop: 1.5 }), "excellent");
  assert.equal(classifyMove({ ...sac, isBest: false, drop: 0.5 }), "brilliant");
  // Książkowy: drobny zarzut znika, wyraźny błąd zostaje.
  assert.equal(classifyMove({ ...base, book: true }), "book");
  assert.equal(classifyMove({ isBest: false, drop: 7, book: true }), "book");
  assert.equal(classifyMove({ isBest: false, drop: 12, book: true }), "mistake");
  const c = new Chess(), fens = [c.fen()];
  for (const m of ["e4", "c5", "Nf3", "d6"]) { c.move(m); fens.push(c.fen()); }
  assert.ok(inBook(fens[4]));
  assert.match(openingName(fens), /Sicilian Defense/);
  c.move("h4"); c.move("h5"); c.move("Rh3"); // poza teorią
  assert.ok(!inBook(c.fen()));
});

test("judgeAlt: te same reguły co w partii (książkowy, odbicie)", async () => {
  const { judgeAlt } = await import("../../docs/js/engine.js");
  const { Chess } = await import("../../docs/vendor/chess.js");
  const c = new Chess(); c.move("e4"); const f1 = c.fen(); const mv = c.move("c5");
  const before = { fen: f1, white: 30, best: "c7c5", pv: ["c5"], second: 25 }, after = { fen: c.fen(), white: 30, pv: ["Nf3"] };
  assert.equal(judgeAlt({ before, after, move: mv, moverWhite: false, bookLine: true }).kind, "book");
  assert.equal(judgeAlt({ before, after, move: mv, moverWhite: false }).kind, "best");
  // Odbicie na tym samym polu z dużą przewagą nad drugim ruchem to nie „!”.
  const d = new Chess("4k3/8/8/3p4/4N3/8/8/4RK2 b - - 0 1"), pf = d.fen(); d.move("dxe4"); const f2 = d.fen();
  const m2 = d.move("Rxe4");
  const b2 = { fen: f2, white: 0, best: "e1e4", pv: ["Rxe4"], second: -300 }, a2 = { fen: d.fen(), white: 0, pv: [] };
  assert.equal(judgeAlt({ before: b2, after: a2, move: m2, moverWhite: true, prevFen: pf, prevSan: "dxe4" }).kind, "best");
});

test("tacticOf: szach z odsłony, podwójny szach, atak z odsłony", async () => {
  const { tacticOf } = await import("../../docs/js/engine.js");
  // Goniec b2 szachuje króla h8 po odejściu skoczka z d4 (skoczek nie szachuje) → z odsłony.
  assert.equal(tacticOf("7k/8/8/8/3N4/8/1B6/6K1 w - - 0 1", "Nb5"), "discovered");
  // Skoczek z e5 odchodzi z szachem (g6), goniec też szachuje → podwójny.
  assert.equal(tacticOf("7k/8/8/4N3/8/8/1B6/6K1 w - - 0 1", "Ng6+"), "double");
  // Wieża e1 atakuje hetmana e8 po odejściu gońca z e4 (bez szachu).
  assert.equal(tacticOf("4q1k1/8/8/8/4B3/8/8/4R1K1 w - - 0 1", "Bb1"), "discovered");
  // Roszada z szachem wieżą to nie odsłona.
  assert.notEqual(tacticOf("5k2/8/8/8/8/8/8/4K2R w K - 0 1", "O-O"), "discovered");
});

test("wieża za darmo przy −2,7 to błąd rażący", async () => {
  const { moveLoss } = await import("../../docs/js/engine.js");
  const r = moveLoss(-270, -650, false);
  assert.ok(r.cpLoss >= 300);
  assert.equal(classify(r.drop, r.cpLoss), "blunder");
});

import { buildResult } from "../../docs/js/engine.js";
import { RULES, analysisKey } from "../../docs/js/rules.js";

test("zapis ze starszymi zasadami przelicza się bez silnika, zapis bez raw zostaje", async () => {
  const game = { link: "g2", color: "w", pgn: "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0", clocks: [], tcBase: null };
  const n = 8;
  const raw = { evals: [20, 30, 20, 10, 0, 0, 9990, 10000], best: Array(n).fill(null), pv: Array.from({ length: n }, () => []), second: Array(n).fill(null) };
  const fresh = buildResult(game, raw, 16);
  assert.equal(fresh.plies.length, 7);
  assert.equal(fresh.rules, RULES);
  const stale = { ...fresh, rules: 0, plies: [], accuracy: -1 };
  const store = new Map([[analysisKey("g2"), stale], [analysisKey("old"), { depth: 16, accuracy: 77 }]]);
  useCache(async (k) => store.get(k), async (k, v) => store.set(k, v));
  const r = await cachedAnalysis(game, 12);
  assert.deepEqual(r, fresh);
  assert.equal(store.get(analysisKey("g2")).rules, RULES);
  assert.equal((await cachedAnalysis({ link: "old" }, 12)).accuracy, 77);
});

import { isOffer } from "../../docs/js/engine.js";
import { Chess as ChessO } from "../../docs/vendor/chess.js";
test("wystawiona figura: poświęcenie widać też wtedy, gdy rywal go nie przyjmuje", () => {
  const offer = (fen, san) => isOffer(fen, new ChessO(fen).move(san));
  assert.equal(offer("4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16", "Qb8+"), true); // Partia operowa
  assert.equal(offer("rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5", "Nxe5"), true); // Légal: hetman pod biciem
  assert.equal(offer("4k3/8/2n5/8/8/5N2/8/4K3 w - - 0 1", "Nd4"), true);
  assert.equal(offer("4k3/8/2n5/8/8/4PN2/8/4K3 w - - 0 1", "Nd4"), false); // broniony, zwykła wymiana
  assert.equal(offer("4k3/8/2p5/3n4/8/4N3/8/4K3 w - - 0 1", "Nxd5"), false); // skoczek za skoczka
  assert.equal(offer("4k3/2p5/3b4/8/3p4/4N3/8/4K3 w - - 0 1", "Nf5"), false); // odejście skoczka, nic nie wisi
});

import { plyAccuracy, gameAccuracy as gameAcc, moveLoss as loss, lostChance } from "../../docs/js/engine.js";

test("kara za ruch: szum bez kary, płynnie bez progów, jeden ruch nie przekreśla partii", () => {
  assert.equal(plyAccuracy(0), 100);
  assert.equal(plyAccuracy(2), 100);
  assert.ok(plyAccuracy(3) > 80 && plyAccuracy(3) < plyAccuracy(2));
  // Małe przesunięcie oceny nie może dać skoku straty (dawniej +2,97 i +3,00 dawały 22 i 6 pkt).
  for (let before = -1500; before <= 1500; before += 50) {
    let prev = loss(before, before - 0, false).drop;
    for (let after = before - 3; after >= before - 900; after -= 3) {
      const d = loss(before, after, false).drop;
      assert.ok(Math.abs(d - prev) < 1.5, `${before} → ${after}: ${prev.toFixed(1)} → ${d.toFixed(1)}`);
      prev = d;
    }
  }
  const drops = Array(60).fill(0);
  drops[58] = 90;
  assert.ok(gameAcc([], drops, (i) => i % 2 === 0) >= 95);
  assert.equal(lostChance([{ mine: true, drop: 22 }, { mine: true, drop: 1.5 }, { mine: false, drop: 50 }], true), 20);
});

test("givesMaterial: zbicie niebronionego hetmana to nie poświęcenie, choćby linia silnika kończyła się przed odbiciem", () => {
  const before = "r3kbnr/ppp2ppp/4P1n1/q6Q/2B5/2N5/PPP2PPP/R1B1K2R b KQkq - 0 10"; // 10...Qxh5
  const c = new Chess(before), mv = c.move("Qxh5"), line = ["exf7+", "Kd7", "fxg8=Q", "Bd6"];
  assert.equal(isSacrifice(before, c.fen(), line, false), true);
  assert.equal(givesMaterial(before, c.fen(), line, mv), false);
});
