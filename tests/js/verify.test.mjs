import { test } from "node:test";
import assert from "node:assert/strict";
import * as eng from "../../docs/js/engine.js";
import { applyVerified, confirms, createVerifier, verKey, VERIFY_DEPTH } from "../../docs/js/verify.js";

const res = () => ({
  depth: 16, fens: ["a", "b", "c"], best: ["e2e4", "d7d5"], evals: [30, -300, -300], raw: { pv: [[], [], []] },
  plies: [{ lan: "f2f3", san: "f3", kind: "blunder", mine: true, bestSan: "e4", line: ["e4"], why: "x" }, { lan: "d7d5", san: "d5", kind: "best", mine: false }],
});

test("confirms: błąd zostaje tylko, gdy głębiej nadal dużo traci i ruch nie okazał się najlepszy", () => {
  const r = res();
  assert.equal(confirms(eng, r, 0, { b: 30, a: -300, best: "e2e4" }), true);
  assert.equal(confirms(eng, r, 0, { b: 30, a: 10, best: "e2e4" }), false);
  assert.equal(confirms(eng, r, 0, { b: 30, a: -300, best: "f2f3" }), false);
});

test("applyVerified: niesprawdzone czekają, potwierdzone dostają nowy ruch, analiza zostaje nietknięta", () => {
  const r = res(), items = [{ p: r.plies[0], i: 0, r }];
  assert.equal(applyVerified(eng, r, items, null).pending.length, 1);
  assert.equal(applyVerified(eng, r, items, null).items.length, 0);
  const out = applyVerified(eng, r, items, { 0: { b: 40, a: -320, best: "d2d4", pv: ["e4", "e5"] } });
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].r.best[0], "d2d4");
  assert.equal(r.best[0], "e2e4");
  assert.equal(r.evals[0], 30);
  assert.equal(applyVerified(eng, { ...r, depth: VERIFY_DEPTH }, items, null).items.length, 1);
});

test("createVerifier: najpierw największa strata, zapisuje wynik i zamyka silnik", async () => {
  const store = new Map(), seen = [];
  let ended = 0;
  const v = createVerifier({
    get: async (k) => store.get(k), set: async (k, x) => store.set(k, x),
    engine: async () => ({ evalFen: async (fen) => { seen.push(fen); return { white: 1, best: "e2e4", pv: ["e4"] }; }, end: () => ended++ }),
  });
  v.add([{ link: "g", i: 0, drop: 10, fen: "low", after: "low2" }, { link: "g", i: 2, drop: 50, fen: "high", after: "high2" }]);
  await v.idle();
  assert.deepEqual(seen, ["high", "high2", "low", "low2"]);
  assert.deepEqual(Object.keys(store.get(verKey("g"))), ["0", "2"]);
  assert.equal(ended, 1);
});

test("createVerifier: bez silnika nie chowa ćwiczeń na zawsze", async () => {
  const v = createVerifier({ get: async () => null, set: async () => {}, engine: async () => { throw new Error("brak"); } });
  v.add([{ link: "g", i: 0, drop: 10, fen: "a", after: "b" }]);
  await v.idle();
  assert.equal(v.broken, true);
});
