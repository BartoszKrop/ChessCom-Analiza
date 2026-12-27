import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchLatest, fetchPlayer, openMonths } from "../../docs/js/api.js";
import { nextWait } from "../../docs/js/watch.js";

const T = (s) => Date.parse(s);
const game = (id, end) => ({ url: `https://www.chess.com/game/live/${id}`, end_time: T(end) / 1000, rules: "chess", time_class: "blitz", time_control: "180", pgn: "1. e4 e5 1-0", white: { username: "Ja", rating: 1500, result: "win" }, black: { username: "On", rating: 1500, result: "resigned" } });
const mock = (routes) => {
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(url.split("/player/")[1]);
    const body = routes[url.split("/player/")[1]];
    return body ? { ok: true, status: 200, json: async () => structuredClone(body), headers: new Headers() } : { ok: false, status: 404, headers: new Headers() };
  };
  return seen;
};

test("openMonths: bieżący miesiąc, a tuż po przełomie także poprzedni", () => {
  const m = (s) => openMonths("Ja", T(s)).map((u) => u.split("/games/")[1]);
  assert.deepEqual(m("2026-12-27T12:00:00Z"), ["2026/12"]);
  assert.deepEqual(m("2027-01-01T08:00:00Z"), ["2026/12", "2027/01"]);
  assert.deepEqual(m("2027-01-04T08:00:00Z"), ["2027/01"]);
});

test("nowy miesiąc, którego lista archiwów jeszcze nie zna, i tak się wczytuje", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2027-01-01T10:00:00Z") });
  mock({ ja: { username: "Ja" }, "ja/games/archives": { archives: ["https://api.chess.com/pub/player/ja/games/2026/12"] },
    "ja/games/2026/12": { games: [game(1, "2026-12-31T20:00:00Z")] }, "ja/games/2027/01": { games: [game(2, "2027-01-01T09:55:00Z")] } });
  assert.deepEqual((await fetchPlayer("Ja", "Chess.com")).games.map((g) => g.link.split("/").pop()), ["1", "2"]);
});

test("brak partii w bieżącym miesiącu (404) to nie błąd; nieznany gracz to błąd", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2027-01-10T10:00:00Z") });
  mock({ ja: { username: "Ja" }, "ja/games/archives": { archives: ["https://api.chess.com/pub/player/ja/games/2026/12"] }, "ja/games/2026/12": { games: [game(1, "2026-12-31T20:00:00Z")] } });
  assert.equal((await fetchPlayer("Ja", "Chess.com")).games.length, 1);
  mock({});
  await assert.rejects(fetchPlayer("Nikt", "Chess.com"));
});

test("fetchLatest: pyta tylko o bieżący miesiąc", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2026-12-27T17:00:00Z") });
  const seen = mock({ "ja/games/2026/12": { games: [game(3, "2026-12-27T16:58:00Z")] } });
  assert.equal((await fetchLatest(" Ja ")).length, 1);
  assert.deepEqual(seen, ["ja/games/2026/12"]);
});

test("nextWait: próby rzedną i po ok. 10 minutach się kończą", () => {
  let sum = 0, n = 0;
  for (let w; (w = nextWait(n)) != null; n++) { assert.ok(n === 0 || w >= nextWait(n - 1)); sum += w; }
  assert.ok(sum >= 8 * 60000 && sum <= 12 * 60000);
});
