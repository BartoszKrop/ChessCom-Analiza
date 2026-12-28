// Rysuje ikony aplikacji (docs/icons): jasny skoczek ze słupkami „Najlepszy ruch” na orzechu.
// Uruchom po zmianie wyglądu: node tools/ikona.mjs, potem podnieś ?v= przy ikonach w docs/*.html i w manifeście.
// Wymaga pakietu playwright, tak jak tests/browser/smoke.mjs.
import fs from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../docs/", import.meta.url);
const orzech = `data:image/webp;base64,${fs.readFileSync(new URL("css/wood/orzech.webp", docs)).toString("base64")}`;
const HORSE = "M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3";
const BARS = [[22.4, 4.6], [27.2, 8.6], [32, 12.8]];
// scale: wielkość skoczka; rx: zaokrąglenie tła (0 = telefon sam przytnie rogi); wood: słoje jako obrazek.
const icon = ({ scale = 9.8, rx = 0, wood = true } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><filter id="c" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="9" stdDeviation="8" flood-color="#1a0a02" flood-opacity=".55"/></filter><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset="1" stop-color="#e9c98f"/></linearGradient><radialGradient id="w" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>${wood ? `<image href="${orzech}" width="512" height="512" preserveAspectRatio="xMidYMid slice"/>` : `<rect width="512" height="512" rx="${rx}" fill="#4a2a18"/>`}<rect width="512" height="512" rx="${rx}" fill="url(#w)"/><g transform="translate(${256 - 23.4 * scale} ${256 - 24 * scale}) scale(${scale})" stroke-linejoin="round"><g filter="url(#c)"><path d="${HORSE}" transform="translate(0 1.1)" fill="#a8702f" stroke="#a8702f" stroke-width="1.6"/><path d="${HORSE}" fill="url(#g)" stroke="url(#g)" stroke-width="1.5"/></g><path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#3a1c0a" stroke="#3a1c0a" stroke-width="1.5"/>${BARS.map(([x, h]) => `<rect x="${x}" y="${(36.6 - h).toFixed(2)}" width="3.5" height="${h}" rx=".55" fill="#1a4320"/><rect x="${x}" y="${(37.15 - h).toFixed(2)}" width="3.5" height="${(h - .55).toFixed(2)}" rx=".55" fill="#2f6b32"/>`).join("")}</g></svg>`;

const out = (name) => new URL(`icons/${name}`, docs);
fs.writeFileSync(out("icon.svg"), icon({ scale: 11, rx: 96, wood: false }));
const browser = await chromium.launch(), page = await browser.newPage();
for (const [name, size, opts] of [["icon-180.png", 180], ["icon-192.png", 192], ["icon-512.png", 512], ["icon-maska.png", 512, { scale: 7.8 }]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon(opts)}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: out(name).pathname });
}
await browser.close();
