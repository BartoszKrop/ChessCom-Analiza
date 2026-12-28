import test from "node:test";
import assert from "node:assert/strict";
import { encodeShare, decodeShare, shortShare, parseShort } from "../../docs/js/share.js";

const g = {
  link: "https://www.chess.com/game/live/1", color: "b", result: "L", elo: 1400, oppElo: 1500, endTs: 1700000000,
  mode: "Blitz", platform: "Chess.com", opp: "rywal", opening: "Italian Game",
  pgn: '[Event "x"]\n\n1. e4 {[%clk 0:02:59]} 1... e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0',
};

test("link do partii: ruchy, strony i numer ruchu przechodzą w obie strony", async () => {
  const { game, ply } = await decodeShare(await encodeShare(g, "ja", 5));
  assert.equal(ply, 5);
  assert.equal(game.pgn, "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#");
  assert.deepEqual([game.me, game.opp, game.color, game.result, game.url], ["ja", "rywal", "b", "L", g.link]);
  assert.equal(game.link, `share:${g.link}`);
});

test("link do partii: obcy adres i śmieci odpadają", async () => {
  const { game } = await decodeShare(await encodeShare({ ...g, link: "javascript:alert(1)" }, "ja"));
  assert.equal(game.url, "");
  await assert.rejects(decodeShare("zzzz"));
  await assert.rejects(decodeShare(""));
});

test("krótki link: numer partii zamiast całego zapisu", () => {
  const link = shortShare({ ...g, account: "ja_1 (C)" }, "ja_1 (C)", 5);
  assert.equal(link, "#g=c/ja_1/2023-11/1/5");
  assert.deepEqual(parseShort(link), { platform: "Chess.com", user: "ja_1", year: "2023", month: "11", id: "1", ply: 5 });
  const li = shortShare({ link: "https://lichess.org/abcd1234", endTs: 1 }, "ktoś (L)"); // nick spoza zakresu: długi link
  assert.equal(li, null);
  assert.deepEqual(parseShort(shortShare({ link: "https://lichess.org/abcd1234" }, "kto (L)", 3)), { platform: "Lichess", user: "kto", id: "abcd1234", ply: 3 });
  assert.equal(shortShare({ ...g, link: "" }, "ja"), null);
  for (const bad of ["#g=", "#g=c/../2023-11/1", "#g=c/ja/2023-11/x", "#g=l/ja/abc"]) assert.equal(parseShort(bad), null);
  // Udostępnienie dalej zachowuje gracza, z którego perspektywy jest partia.
  assert.equal(shortShare({ shared: true, me: "ona", url: g.link, link: `share:${g.link}`, endTs: g.endTs }, "x"), "#g=c/ona/2023-11/1/0");
});

test("link do filmu: oceny, zegary i celność przechodzą, uszkodzony odpada", async () => {
  const { encodeFilm, decodeFilm } = await import("../../docs/js/share.js");
  const { resultOf, clipOf } = await import("../../docs/js/replay-data.js");
  const { Chess } = await import("../../docs/vendor/chess.js");
  const kinds = ["book", "book", "best", "good", "inaccuracy", "blunder", "brilliant"], evals = [30, 40, 30, 50, 40, -120, 9990, 10000];
  const r = { opening: "C20 Italian Game", plies: kinds.map((kind, i) => ({ kind, clk: 180 - i })), evals, accuracy: 71.5, accuracyOpp: 95.2, tcBase: 180 };
  const { game, moves, film } = await decodeFilm(await encodeFilm(g, "ja", r));
  assert.deepEqual([film.kinds, film.evals, film.acc, film.start], [kinds, evals, [71.5, 95.2], 180]);
  const clip = clipOf(game, resultOf(moves, film, Chess));
  assert.deepEqual([clip.moves.at(-1), clip.mate, clip.flip, clip.clocks.at(-1)], ["h5f7", true, true, 174]);
  await assert.rejects(decodeFilm(await encodeShare(g, "ja")));
  await assert.rejects(decodeFilm(await encodeFilm(g, "ja", { ...r, evals: evals.slice(1) })));
});
