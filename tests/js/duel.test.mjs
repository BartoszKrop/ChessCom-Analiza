import { test } from "node:test";
import assert from "node:assert/strict";
import { balance, leadChanges, streaks, matches, rematches, periods, byPeriod, records, dayPart, forecast, expected, categories, eloGap, milestones, directGames, repertoireMatch, splits } from "../../docs/js/duel.js";

const game = (over = {}) => ({ result: "W", endTs: 0, day: "2025-01-01", month: "2025-01", mode: "Blitz", color: "w", group: "Italian Game", moves: 30, reason: "resigned", elo: 1000, oppElo: 1000, hour: 12, dow: 0, moveTimes: [], opp: "Kamil", platform: "Chess.com", account: "x", ...over });
const seq = (s, gap = 600) => [...s].map((result, i) => game({ result, endTs: i * gap }));

test("bilans, zmiany prowadzenia i serie", () => {
  const h = seq("WLLLDWWWW");
  assert.deepEqual(balance(h), [1, 0, -1, -2, -2, -1, 0, 1, 2]);
  const c = leadChanges(h);
  assert.equal(c.n, 2);
  assert.equal(c.last, h[7]);
  const s = streaks(h);
  assert.equal(s.me.n, 4); assert.equal(s.opp.n, 3);
  assert.deepEqual(s.now, { who: "me", n: 4 });
  assert.equal(streaks(seq("WWD")).now, null);
  assert.deepEqual(streaks([]), { me: null, opp: null, now: null });
});

test("mecze dzielą się po przerwie, a rewanże nie przechodzą między meczami", () => {
  const h = [...seq("LW"), ...seq("WL").map((g) => ({ ...g, endTs: g.endTs + 50000 }))];
  assert.deepEqual(matches(h).map((m) => [m.w, m.l]), [[1, 1], [1, 1]]);
  assert.deepEqual(rematches(h), { me: { n: 1, w: 1 }, opp: { n: 1, w: 1 } });
});

test("okresy: puste miesiące zostają, długa historia przechodzi na kwartały i lata", () => {
  const h = [game({ month: "2024-12" }), game({ month: "2025-02", result: "L" })];
  assert.deepEqual(byPeriod(h).map((p) => [p.key, p.w, p.l]), [["12.2024", 1, 0], ["01.2025", 0, 0], ["02.2025", 0, 1]]);
  const q = periods([game({ month: "2023-02" }), game({ month: "2025-02" })]);
  assert.equal(q.unit, "kwartał"); assert.equal(q.keys[0], "I kw. 23"); assert.equal(q.keys.length, 9);
  assert.equal(periods([game({ month: "2015-02" }), game({ month: "2025-02" })]).unit, "rok");
});

test("rekordy: najszybszy mat obu stron i wygrana słabszego", () => {
  const h = [game({ reason: "checkmated", moves: 20 }), game({ reason: "checkmated", moves: 9 }), game({ result: "L", elo: 1200, oppElo: 1000 }), game({ result: "D", moves: 80 })];
  const r = records(h);
  assert.equal(r.find((x) => x.kind === "mate").value, 9);
  const u = r.find((x) => x.kind === "upset");
  assert.equal(u.who, "opp"); assert.equal(u.value, 200);
  assert.equal(r.find((x) => x.kind === "long").who, null);
});

test("pora dnia obejmuje całą dobę, a podział z jedną grupą znika", () => {
  for (let h = 0; h < 24; h++) assert.ok(dayPart(h));
  assert.equal(dayPart(2), dayPart(23));
  assert.deepEqual(splits([game(), game({ color: "b" })]).map((s) => s.title), ["Kolor"]);
});

test("prognoza: bez wspólnych partii sam ranking, potem ciągnie ją bilans", () => {
  const a = [game({ elo: 1200 })], b = [game({ elo: 1000 })];
  assert.equal(forecast(a, b, [])[0].p, expected(1200, 1000));
  assert.ok(forecast(a, b, seq("LLLLLLLLLL"))[0].p < 0.5);
  assert.deepEqual(forecast(a, [game({ mode: "Rapid" })], []), []);
});

test("kategorie: ranking tylko z tej samej platformy, mała różnica to remis, mniej porażek na czas wygrywa", () => {
  const mk = (elo, onTime) => Array.from({ length: 60 }, (_, i) => game({ result: i % 2 ? "W" : "L", reason: i % 2 ? "resigned" : i < onTime * 2 ? "timeout" : "resigned", elo, endTs: i * 1e5 }));
  const c = categories(mk(1100, 2), mk(1000, 20), true), by = (l) => c.find((x) => x.label === l);
  assert.equal(by("Blitz").winner, "me");
  assert.equal(by("Białymi").winner, null);
  assert.equal(by("Porażki na czas").winner, "me");
  assert.ok(!categories(mk(1100, 2), mk(1000, 20), false).some((x) => x.group === "Ranking"));
});

test("różnica rankingu: od kiedy prowadzę i największe przewagi", () => {
  const a = [game({ day: "2025-01-01", elo: 900 }), game({ day: "2025-01-05", elo: 1100 })], b = [game({ day: "2025-01-02", elo: 1000 })];
  const g = eloGap(a, b, "Blitz");
  assert.deepEqual(g.series, [{ day: "2025-01-02", gap: -100 }, { day: "2025-01-05", gap: 100 }]);
  assert.equal(g.since, "2025-01-05"); assert.equal(g.changes, 1); assert.equal(g.low.gap, -100);
  assert.equal(eloGap(a, [], "Blitz"), null);
});

test("progi rankingu: ranking startowy się nie liczy, spadek i powrót tak", () => {
  const run = (elos, y) => elos.map((elo, i) => game({ elo, day: `${y}-01-${String((i % 28) + 1).padStart(2, "0")}` }));
  const a = run([...Array(20).fill(950), 1010, 1110], 2024), b = run([...Array(20).fill(1200), 1050, 1120], 2025);
  const m = milestones(a, b, "Blitz"), at = (l) => m.find((x) => x.level === l);
  assert.equal(at(1000).had.opp, true); assert.equal(at(1000).first, null);
  assert.equal(at(1100).first, "me"); assert.equal(at(1100).me.n, 22);
  assert.deepEqual(milestones(a, b.slice(0, 5), "Blitz"), []);
});

test("wspólne partie po nicku i platformie, zgodność debiutów", () => {
  assert.equal(directGames([game(), game({ opp: "kamil" }), game({ platform: "Lichess" })], "KAMIL", "Chess.com").length, 2);
  const l = (group) => Array.from({ length: 20 }, () => game({ group }));
  assert.equal(repertoireMatch(l("A"), l("A")), 100);
  assert.equal(repertoireMatch(l("A"), l("B")), 0);
});

test("progi rankingu: niższy próg po dużym spadku nie jest nowym osiągnięciem", () => {
  const up = Array.from({ length: 120 }, (_, i) => game({ elo: 800 + i * 3 })), drop = [650, 750, 1200].map((elo) => game({ elo }));
  const m = milestones([...up, ...drop], up, "Blitz");
  assert.deepEqual(m.map((x) => x.level), [1200, 1100, 1000, 900]);
});
