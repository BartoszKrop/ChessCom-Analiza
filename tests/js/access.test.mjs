import test from "node:test";
import assert from "node:assert/strict";
import { levelOf, tabOpen, gameOpen, sampleLink, daysLeft, foreign, nickFree } from "../../docs/js/access.js";

test("przed startem sprzedaży wszystko jest otwarte, a podgląd działa tylko wtedy", () => {
  assert.equal(levelOf(), "test");
  assert.equal(levelOf({ preview: "probka" }), "probka");
  assert.equal(levelOf({ preview: "cokolwiek" }), "test");
  assert.equal(levelOf({ sale: true, preview: "pelna" }), "probka");
});
test("opłacony dostęp wygasa sam", () => {
  assert.equal(levelOf({ sale: true, until: 200, now: 100 }), "pelna");
  assert.equal(levelOf({ sale: true, until: 100, now: 100 }), "probka");
  assert.equal(daysLeft(86400000 * 2.5, 0), 3);
  assert.equal(daysLeft(0, 5), 0);
});
test("pełny dostęp tylko dla przypisanego nicku, cudzy profil jak próbka", () => {
  const nicks = { "Chess.com": ["ala", 1000] };
  assert.deepEqual(foreign([["Ala ", "Chess.com"]], nicks), []);
  assert.deepEqual(foreign([["ala", "Chess.com"], ["ala", "Lichess"]], nicks), [["ala", "Lichess"]]);
  assert.equal(levelOf({ sale: true, until: 200, now: 100, own: false }), "cudzy");
  assert.equal(levelOf({ sale: true, until: 100, now: 100, own: false }), "probka");
  assert.ok(tabOpen("cudzy", "my", "ana") && !tabOpen("cudzy", "my", "stats") && !tabOpen("cudzy", "compare", "duel"));
  assert.equal(nickFree("Lichess", nicks, 5), 0);
  assert.equal(nickFree("Chess.com", nicks, 5), 1000 + 30 * 86400000);
  assert.equal(nickFree("Chess.com", nicks, 1000 + 30 * 86400000), 0);
});
test("próbka: jedna zakładka i jedna partia, która nie przesuwa się na nowsze", () => {
  const games = [{ link: "a" }, { link: "b" }, {}];
  assert.ok(tabOpen("probka", "my", "ana"));
  assert.ok(!tabOpen("probka", "my", "stats"));
  assert.ok(!tabOpen("probka", "compare", "ana"));
  assert.ok(tabOpen("test", "compare", "duel") && tabOpen("pelna", "my", "ins"));
  assert.equal(sampleLink(games), "b");
  assert.ok(gameOpen("probka", games[1], games, ""));
  assert.ok(!gameOpen("probka", games[0], games, ""));
  assert.ok(gameOpen("probka", games[0], games, "a") && !gameOpen("probka", games[1], games, "a"));
  assert.ok(!gameOpen("probka", {}, [], ""));
  assert.ok(gameOpen("test", games[0], games, "b"));
});
