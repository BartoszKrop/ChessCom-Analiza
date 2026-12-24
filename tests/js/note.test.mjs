import { test } from "node:test";
import assert from "node:assert/strict";
import { gameNote } from "../../.github/scripts/note.mjs";
import { analyzeGame } from "../../.github/scripts/engine-node.mjs";

test("powiadomienie: prawdziwa analiza krótkiej partii", { timeout: 60000 }, async () => {
  const pgn = "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#";
  const lost = { pgn, color: "w", result: "L" }, res = await analyzeGame(lost, 8);
  assert.match(gameNote(lost, res), /^Celność \d+%, rywal \d+%\. Partia uciekła w \d+\. ruchu: \S+ zamiast \S+\.$/);
  assert.match(gameNote({ ...lost, color: "b", result: "W" }, await analyzeGame({ ...lost, color: "b" }, 8)), /^Celność \d+%, rywal \d+%\. (Największy błąd|Bez poważnych)/);
  assert.equal(gameNote(lost, { ...res, plies: res.plies.slice(0, 4) }), "");
});
