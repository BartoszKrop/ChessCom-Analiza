import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBackup, mergeBackup } from "../../docs/js/backup.js";

test("kopia: ulubione się sumują, zostaje głębsza analiza, obce klucze odpadają", async () => {
  const data = makeBackup(["a", "b"], [["sf|v22|1", { plies: [], depth: 12 }], ["sf|v22|2", { plies: [], depth: 20 }], ["sf|v22|3", null]]);
  data.analyses["cc|x"] = { plies: [] };
  const store = new Map([["sf|v22|1", { plies: [], depth: 16 }]]);
  const r = await mergeBackup(JSON.parse(JSON.stringify(data)), { favorites: ["b", "c"], get: async (k) => store.get(k), set: async (k, v) => store.set(k, v) });
  assert.deepEqual(r, { favorites: ["b", "c", "a"], added: 1, newFavorites: 1 });
  assert.equal(store.get("sf|v22|1").depth, 16);
  assert.ok(!store.has("cc|x"));
  await assert.rejects(mergeBackup({}, {}), /kopii/);
});
