import test from "node:test";
import assert from "node:assert/strict";
import { MARK_SETS, marksFor } from "../../docs/js/marks.js";
import { KIND_ORDER, ERROR_KINDS } from "../../docs/js/engine.js";

test("wszystkie zestawy znaczków opisują wszystkie oceny silnika", () => {
  for (const set of Object.values(MARK_SETS)) {
    assert.deepEqual(Object.keys(set.kind).sort(), [...KIND_ORDER].sort());
    for (const k of KIND_ORDER) {
      assert.ok(set.kind[k].name && set.kind[k].short && set.kind[k].mark && set.kind[k].color);
      assert.equal(!!set.kind[k].err, ERROR_KINDS.includes(k));
    }
  }
});

test("własny zestaw nie powtarza kolorów ani ikon klasycznego (poza królem przy przeoczonym macie)", () => {
  const { classic, own } = MARK_SETS;
  const colors = new Set(Object.values(classic.kind).map((k) => k.color));
  for (const k of KIND_ORDER) {
    assert.ok(own.icon[k], `ikona ${k}`);
    assert.ok(!colors.has(own.kind[k].color), `kolor ${k}`);
    if (k !== "mate") assert.notEqual(own.icon[k], classic.icon[k]);
  }
});

test("własne zestawy są tylko w motywach Autorski i Drewno", () => {
  assert.equal(marksFor("own"), MARK_SETS.own);
  assert.equal(marksFor("wood"), MARK_SETS.wood);
  for (const t of ["chesscom", "neon", "sea", "dark", "light", ""]) assert.equal(marksFor(t), MARK_SETS.classic);
});
