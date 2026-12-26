import test from "node:test";
import assert from "node:assert/strict";
import { encodeShare, decodeShare } from "../../docs/js/share.js";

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
