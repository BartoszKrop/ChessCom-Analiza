import { test } from "node:test";
import assert from "node:assert/strict";
import { record, pickSeries, progressStats, mergeProgress, posKey } from "../../docs/js/progress.js";

const DAY = 86400000, NOW = 1e12;
const item = (n, drop = 10) => ({ g: { link: "g" }, i: n, p: { drop } });

test("record: czyste rozwiązania wydłużają odstęp, pomyłka wraca następnego dnia", () => {
  const a = record(null, true, NOW);
  assert.deepEqual([a.lvl, a.due], [1, NOW + DAY]);
  const b = record(a, true, a.due);
  assert.deepEqual([b.lvl, b.due], [2, a.due + 3 * DAY]);
  assert.equal(record(b, true, b.due - DAY), b); // przed terminem bez zmian
  assert.deepEqual(record(b, false, NOW), { lvl: 0, due: NOW + DAY, at: NOW });
});

test("pickSeries: powtórki po terminie, potem nowe od najpoważniejszych, najwyżej 10", () => {
  const items = Array.from({ length: 15 }, (_, n) => item(n, n));
  const prog = { [posKey(items[3])]: { lvl: 1, due: NOW - 1, at: 0 }, [posKey(items[14])]: { lvl: 1, due: NOW + DAY, at: 0 } };
  const s = pickSeries(items, prog, NOW);
  assert.equal(s.length, 10);
  assert.deepEqual(s.slice(0, 3).map((x) => x.i), [3, 13, 12]);
  assert.deepEqual(progressStats(items, prog, NOW), { todo: 14, known: 2 });
});

test("pickSeries: gdy wszystko zrobione, bierze najbliższe terminy", () => {
  const items = [item(1), item(2)];
  const prog = { [posKey(items[0])]: { lvl: 2, due: NOW + 2 * DAY, at: 0 }, [posKey(items[1])]: { lvl: 1, due: NOW + DAY, at: 0 } };
  assert.deepEqual(pickSeries(items, prog, NOW).map((x) => x.i), [2, 1]);
});

test("mergeProgress: zostaje nowszy wynik, śmieci pomijamy", () => {
  const out = mergeProgress({ a: { lvl: 1, due: 1, at: 5 } }, { a: { lvl: 0, due: 2, at: 3 }, b: { lvl: 2, due: 3, at: 1 }, c: "x" });
  assert.deepEqual(out, { a: { lvl: 1, due: 1, at: 5 }, b: { lvl: 2, due: 3, at: 1 } });
});
