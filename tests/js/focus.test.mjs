import { test } from "node:test";
import assert from "node:assert/strict";
import { focusItems } from "../../docs/js/focus.js";

const game = (i, result, o = {}) => ({ result, color: i % 2 ? "w" : "b", group: "Italian Game", mode: "Blitz", moves: 40, reason: "checkmated", endTs: i * 86400, ...o });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test("focusItems: za mało partii albo nic nie odstaje", () => {
  assert.deepEqual(focusItems(many(9, (i) => game(i, "L", { reason: "timeout" }))), []);
  assert.deepEqual(focusItems(many(20, (i) => game(i, i % 4 < 2 ? "W" : "L"))), []);
});

test("focusItems: porażki na czas i słaby debiut, najwyżej 3 pozycje od najważniejszej", () => {
  const games = [...many(20, (i) => game(i, i % 4 < 2 ? "W" : "L", { reason: "timeout" })), ...many(12, (i) => game(20 + i, "L", { group: "French Defense", color: "b" }))];
  const r = focusItems(games);
  assert.ok(r.length >= 2 && r.length <= 3);
  assert.ok(r.some((x) => /porażek na czas/.test(x.title || "")));
  assert.ok(r.some((x) => x.opening === "French Defense" && x.color === "b"));
  assert.ok(r.every((x, i) => !i || r[i - 1].score >= x.score));
});

test("focusItems: wzorce silnika, także gdy gorsza jest mniejsza wartość", () => {
  const games = many(20, (i) => game(i, i % 4 < 2 ? "W" : "L"));
  const pat = (label, m) => ({ label, m, val: String(m), icon: "x" });
  assert.deepEqual(focusItems(games, [pat("Wygrane z przewagi +3,0", 90), pat("Oddana figura jednym ruchem", 0.2)]), []);
  assert.deepEqual(focusItems(games, [pat("Wygrane z przewagi +3,0", 50), pat("Oddana figura jednym ruchem", 2)]).map((x) => x.title), ["Oddajesz figury jednym ruchem", "Wypuszczasz wygrane partie"]);
});
