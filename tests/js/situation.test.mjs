import { test } from "node:test";
import assert from "node:assert/strict";
import { situationStats } from "../../docs/js/engine.js";

// 4 ruchy: biali (ja) przy +150 tracą 50, czarny przy -100 (dla niego -100 => przegrywa) bez straty, itd.
test("situationStats dzieli ruchy wg oceny i liczy ACPL", () => {
  const res = {
    evals: [0, 150, 150, 100, 100],
    plies: [
      { mine: true, kind: "best", drop: 0 },      // 0 -> 150: równo, strata 0
      { mine: false, kind: "good", drop: 0 },     // rywal: ocena -150 przed ruchem => przegrywa, 150 -> 150 : strata 0
      { mine: true, kind: "inaccuracy", drop: 6 },// +150 -> +100: prowadzi, strata 50
      { mine: false, kind: "best", drop: 0 },
    ],
  };
  const me = situationStats(res, true);
  assert.equal(me.all.n, 2);
  assert.equal(me.ahead.n, 1);
  assert.equal(me.ahead.acpl, 50);
  assert.equal(me.even.acpl, 0);
  assert.equal(me.all.acpl, 25);
  assert.ok(me.ahead.acc < 100 && me.even.acc === 100);
  const op = situationStats(res, false);
  assert.equal(op.behind.n, 2);
  assert.equal(op.ahead.acpl, null);
});

test("situationStats myView: ruchy rywala wg sytuacji z perspektywy gracza", () => {
  const res = {
    evals: [0, 150, 150, 100, 100],
    plies: [{ mine: true, kind: "best", drop: 0 }, { mine: false, kind: "good", drop: 0 }, { mine: true, kind: "inaccuracy", drop: 6 }, { mine: false, kind: "best", drop: 0 }],
  };
  const op = situationStats(res, false, true);
  assert.equal(op.ahead.n, 2); // rywal gra, gdy to Ty prowadzisz
  assert.equal(op.behind.n, 0);
});
