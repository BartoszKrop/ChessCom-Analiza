import test from "node:test";
import assert from "node:assert/strict";
import { FREE_DAILY, dayOf, usedToday, leftOf, addUse, trimGames, priceFor } from "../../docs/js/premium.js";

const DAY = "2026-12-29", many = (n) => Array.from({ length: n }, (_, i) => `p${i}`);

test("limit liczy partie z dnia, a nowy dzień zaczyna od zera", () => {
  const raw = addUse(["a"], "b", DAY);
  assert.deepEqual(usedToday(raw, DAY), ["a", "b"]);
  assert.deepEqual(usedToday(raw, "2026-12-30"), []);
  assert.equal(leftOf(["a", "b"]), FREE_DAILY - 2);
  assert.equal(leftOf(many(50)), 0);
});

test("ta sama partia liczy się raz", () => assert.deepEqual(usedToday(addUse(["a"], "a", DAY), DAY), ["a"]));

test("zepsuty zapis nie blokuje analizy", () => {
  for (const raw of ["", "null", "{", '{"day":"2026-12-29"}']) assert.deepEqual(usedToday(raw, DAY), []);
});

test("analiza zbiorcza: zapisane przechodzą, nowe do limitu", () => {
  const games = many(20).map((link) => ({ link }));
  const { list, cut } = trimGames(games, new Set(["p0", "p19"]), many(12).slice(5, 12));
  assert.equal(list.length, 2 + 7 + 3); // zapisane + już dziś policzone + 3 wolne
  assert.equal(cut, 8);
  assert.ok(list.some((g) => g.link === "p19"));
});

test("dzień według zegara użytkownika, cena według kraju", () => {
  assert.equal(dayOf(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(priceFor("Europe/Warsaw", "en-GB"), "10 zł");
  assert.equal(priceFor("Europe/Berlin", "pl-PL"), "10 zł");
  assert.equal(priceFor("Europe/Berlin", "de-DE"), "5 €");
});
