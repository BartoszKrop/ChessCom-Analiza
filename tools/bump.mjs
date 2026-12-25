// Podnosi wersję strony: `node tools/bump.mjs` (uruchom po każdej zmianie w docs/, przed commitem).
// Numer jest tylko w docs/index.html (style, app.js i mapa importów) i w nazwie cache w docs/sw.js. Importy w docs/js
// są bez numerów: mapa importów dokłada ?v=..., żeby przeglądarka nie mieszała starych i nowych plików.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../docs/", import.meta.url);
const list = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true })
  .flatMap((f) => (f.isDirectory() ? list(`${dir}${f.name}/`) : f.name.endsWith(".js") ? [dir + f.name] : [])).sort();

// Mapa importów dla danej wersji, w jednej linii (przy konflikcie w git wystarczy uruchomić skrypt jeszcze raz).
export const importMap = (v) => `<script type="importmap">${JSON.stringify({ imports: Object.fromEntries(list("js/").map((f) => [`./${f}`, `./${f}?v=${v}`])) })}</script>`;

export function bump(html, v) {
  return html
    .replace(/((?:css\/\w+\.css|js\/app\.js)\?v=)\d+(?=")/g, `$1${v}`)
    .replace(/<script type="importmap">.*<\/script>/, () => importMap(v));
}

if (process.argv[1]?.endsWith("bump.mjs")) {
  const page = new URL("index.html", root), sw = new URL("sw.js", root);
  const html = readFileSync(page, "utf8");
  const v = Number(html.match(/js\/app\.js\?v=(\d+)"/)[1]) + 1;
  writeFileSync(page, bump(html, v));
  writeFileSync(sw, readFileSync(sw, "utf8").replace(/chessstats-v\d+/, `chessstats-v${v}`));
  console.log(`Wersja ${v}`);
}
