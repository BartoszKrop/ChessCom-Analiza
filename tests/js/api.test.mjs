import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchLatest, fetchPlayer, openMonths } from "../../docs/js/api.js";
import { nextWait } from "../../docs/js/watch.js";

const T = (s) => Date.parse(s);
const game = (id, end) => ({ url: `https://www.chess.com/game/live/${id}`, end_time: T(end) / 1000, rules: "chess", time_class: "blitz", time_control: "180", pgn: "1. e4 e5 1-0", white: { username: "Ja", rating: 1500, result: "win" }, black: { username: "On", rating: 1500, result: "resigned" } });
const mock = (routes) => {
  const seen = [];
  globalThis.fetch = async (full) => {
    const url = full.split("?")[0]; // bieżący miesiąc ma w adresie znacznik czasu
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

test("nextWait: próby rzedną i po ok. godzinie się kończą", () => {
  let sum = 0, n = 0;
  for (let w; (w = nextWait(n)) != null; n++) { assert.ok(n === 0 || w >= nextWait(n - 1)); sum += w; }
  assert.ok(sum >= 55 * 60000 && sum <= 65 * 60000);
});

test("nowy gracz: najnowsze partie przychodzą przed resztą historii, miesiące od najnowszego", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2026-12-27T17:00:00Z") });
  const months = ["2026/07", "2026/08", "2026/09", "2026/10", "2026/11"], url = (m) => `https://api.chess.com/pub/player/ja/games/${m}`;
  const routes = { ja: { username: "Ja" }, "ja/games/archives": { archives: [...months, "2026/12"].map(url) }, "ja/games/2026/12": { games: [game(12, "2026-12-27T16:58:00Z")] } };
  months.forEach((m, i) => { routes[`ja/games/${m}`] = { games: [game(i, `${m.replace("/", "-")}-10T12:00:00Z`)] }; });
  const seen = mock(routes), first = [], latest = [];
  const all = await fetchPlayer("Ja", "Chess.com", null, { onFirst: (p) => first.push([p.profile.name, p.games.at(-1).link.split("/").pop(), p.games.length]), onLatest: (g) => latest.push(g.length) });
  assert.equal(all.games.length, 6);
  assert.equal(first.length, 1);
  assert.deepEqual(first[0].slice(0, 2), ["Ja", "12"]);
  assert.ok(first[0][2] < 6);
  assert.deepEqual(latest, [1]);
  assert.deepEqual(seen.filter((u) => /games\/2026\/(0|1[01])/.test(u)).map((u) => u.slice(-7)), [...months].reverse());
});

test("stop przerywa pobieranie historii", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2026-12-27T17:00:00Z") });
  mock({ ja: { username: "Ja" }, "ja/games/archives": { archives: ["https://api.chess.com/pub/player/ja/games/2026/11"] }, "ja/games/2026/12": { games: [game(1, "2026-12-27T16:58:00Z")] } });
  await assert.rejects(fetchPlayer("Ja", "Chess.com", null, { stop: () => true }));
});

test("nowa partia omija starą kopię z serwera pośredniego", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2026-12-27T17:00:00Z") });
  const cdn = new Map(), games = [game(1, "2026-12-27T16:00:00Z")];
  globalThis.fetch = async (url) => { // kopia pod danym adresem nie zmienia się przez kilka minut
    if (!cdn.has(url)) cdn.set(url, structuredClone({ games }));
    return { ok: true, status: 200, headers: new Headers(), json: async () => structuredClone(cdn.get(url)) };
  };
  assert.equal((await fetchLatest("Ja")).length, 1);
  games.push(game(2, "2026-12-27T17:00:03Z"));
  t.mock.timers.setTime(T("2026-12-27T17:00:06Z"));
  assert.equal((await fetchLatest("Ja")).length, 2);
});

test("zapytanie bez odpowiedzi jest przerywane i ponawiane", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: T("2026-12-27T17:00:00Z") });
  let n = 0;
  globalThis.fetch = (url, { signal }) => (++n === 1
    ? new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("abort"))))
    : Promise.resolve({ ok: true, status: 200, headers: new Headers(), json: async () => ({ games: [game(1, "2026-12-27T16:00:00Z")] }) }));
  let out = null;
  fetchLatest("Ja").then((g) => { out = g; });
  for (let i = 0; i < 13 && !out; i++) { for (let k = 0; k < 10; k++) await new Promise(setImmediate); t.mock.timers.tick(1000); }
  for (let k = 0; k < 10; k++) await new Promise(setImmediate);
  assert.equal(out?.length, 1);
  assert.equal(n, 2);
});

test("zawieszona pamięć telefonu nie zatrzymuje pytania o nowe partie", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: T("2026-12-27T17:00:00Z") });
  const db = { transaction: () => ({ objectStore: () => ({ get: () => ({}), put: () => ({}) }) }), close() {} }; // nigdy nie odpowiada
  globalThis.indexedDB = { open: () => { const r = { result: db, addEventListener() {} }; setTimeout(() => r.onsuccess(), 0); return r; } };
  const api = await import("../../docs/js/api.js?zawieszona");
  mock({ "ja/games/2026/12": { games: [game(3, "2026-12-27T16:58:00Z")] }, "ja/stats": { chess_blitz: { last: { date: T("2026-12-27T16:59:00Z") / 1000 } } } });
  assert.equal((await api.fetchLatest("Ja")).length, 1);
  const now = await api.checkNow("Ja");
  assert.equal(now.games.length, 1);
  assert.equal(now.last, T("2026-12-27T16:59:00Z") / 1000);
  delete globalThis.indexedDB;
});
