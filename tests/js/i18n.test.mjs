import { test } from "node:test";
import assert from "node:assert/strict";
import { tOpening, tVariant } from "../../docs/js/i18n.js";
import { openingGroup } from "../../docs/js/parse.js";
import { OPENINGS } from "../../docs/js/lines.js";

test("debiuty i warianty po polsku", () => {
  assert.equal(tOpening("Sicilian Defense: Najdorf Variation", "pl"), "Obrona Sycylijska: wariant Najdorf");
  assert.equal(tOpening("Caro-Kann Defense: Advance Variation", "pl"), "Obrona Caro-Kann: wariant z pchnięciem");
  assert.equal(tOpening("Kings Pawn Opening Kings Knight Variation 2...Nc6", "pl"), "Pion Królewski: wariant Kings Knight 2...Nc6");
  assert.equal(tVariant("Classical Defense", "pl"), "obrona klasyczna");
  assert.equal(tVariant("Najdorf Variation", "en"), "Najdorf Variation");
  assert.equal(openingGroup("King's Knight Opening"), "King's Knight Opening");
});

test("każdy debiut z nauki ma polską nazwę", () => {
  const miss = OPENINGS.map((o) => o.name ?? o[0]).map(openingGroup).filter((g) => tOpening(g, "pl") === g);
  assert.deepEqual(miss, []);
});
