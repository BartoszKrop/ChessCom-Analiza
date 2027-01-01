import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { bump, PAGES } from "../../tools/bump.mjs";

const docs = new URL("../../docs/", import.meta.url);
const read = (f) => readFileSync(new URL(f, docs), "utf8");

test("mapa importów ma wszystkie moduły w jednej wersji (gdy nie: node tools/bump.mjs)", () => {
  const html = read("index.html");
  const v = html.match(/js\/app\.js\?v=(\d+)"/)[1];
  assert.equal(html, bump(html, v));
  for (const f of PAGES) assert.equal(read(f), bump(read(f), v), f);
  assert.ok(read("sw.js").includes(`"chessstats-v${v}"`));
});

test("importy w docs/js są bez numeru wersji", () => {
  for (const f of readdirSync(new URL("js/", docs), { recursive: true }).filter((n) => n.endsWith(".js"))) {
    assert.ok(!/\.js\?v=\d/.test(read(`js/${f}`)), f);
  }
});
