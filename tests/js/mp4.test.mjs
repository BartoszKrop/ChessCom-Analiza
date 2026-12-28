import { test } from "node:test";
import assert from "node:assert/strict";
import { mp4 } from "../../docs/js/mp4.js";

const boxes = (b, from = 0, to = b.length) => {
  const list = [], v = new DataView(b.buffer, b.byteOffset);
  for (let i = from; i < to;) { const n = v.getUint32(i); assert.ok(n >= 8 && i + n <= to); list.push({ type: String.fromCharCode(...b.slice(i + 4, i + 8)), at: i, n }); i += n; }
  return list;
};

test("mp4: pudełka się domykają, a tabela wskazuje pierwszą klatkę", () => {
  const samples = [{ data: Uint8Array.of(1, 2, 3), key: true, ms: 100 }, { data: Uint8Array.of(4, 5), key: false, ms: 100 }, { data: Uint8Array.of(6), key: false, ms: 200 }];
  const file = Uint8Array.from(mp4({ width: 720, height: 1280, avcC: Uint8Array.of(1, 66, 0, 31), samples }).flatMap((p) => [...p]));
  const top = boxes(file);
  assert.deepEqual(top.map((x) => x.type), ["ftyp", "moov", "mdat"]);
  const hex = Buffer.from(file), v = new DataView(file.buffer);
  const stco = hex.indexOf("stco"), off = v.getUint32(stco + 12);
  assert.equal(off, top[2].at + 8);
  assert.deepEqual([...file.slice(off)], [1, 2, 3, 4, 5, 6]);
  const stts = hex.indexOf("stts");
  assert.deepEqual([8, 12, 16, 20, 24].map((d) => v.getUint32(stts + d)), [2, 2, 9000, 1, 18000]);
  assert.equal(v.getUint32(hex.indexOf("mvhd") + 20), 36000);
});
