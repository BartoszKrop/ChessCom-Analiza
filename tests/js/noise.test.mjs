import { test } from "node:test";
import assert from "node:assert/strict";
import { worseP, sessionDrop } from "../../docs/js/noise.js";
import { focusItems } from "../../docs/js/focus.js";

// Stały generator, żeby wynik testu nie zależał od losowania.
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("worseP: dokładny test Fishera", () => {
  assert.ok(Math.abs(worseP(1, 10, 11, 14) - 0.0013797) < 1e-5); // znany przykład (herbata Fishera, tabela 1/9/11/3)
  assert.equal(worseP(5, 5, 5, 5), 1);
  assert.equal(worseP(0, 0, 5, 9), 1);
});

test("focusItems: gracz bez słabości rzadko dostaje fałszywy alarm", () => {
  const R = rng(7), month = (n, from) => Array.from({ length: n }, (_, i) => ({ color: R() < 0.5 ? "w" : "b", group: `D${Math.floor(R() * 5)}`, result: R() < 0.5 ? "W" : "L", reason: "checkmated", moves: 40, mode: "Blitz", endTs: from + i * (R() < 0.35 ? 20000 : 900) })).sort((a, b) => a.endTs - b.endTs);
  let alarms = 0;
  for (let t = 0; t < 300; t++) {
    const wide = month(240, 1e9);
    if (focusItems(wide.slice(-80), [], wide).length) alarms++;
  }
  assert.ok(alarms / 300 < 0.15, `fałszywe alarmy: ${alarms}/300`);
});

test("sessionDrop: prawdziwy spadek jest wykryty, brak spadku nie", () => {
  const mk = (win) => Array.from({ length: 200 }, (_, i) => ({ endTs: Math.floor(i / 5) * 100000 + (i % 5) * 600, result: win(i) ? "W" : "L" }));
  assert.equal(sessionDrop(mk((i) => i % 5 < 3), 7200).k, 4);
  assert.equal(sessionDrop(mk((i) => Math.floor(i / 5) % 2 === 0), 7200), null);
});
