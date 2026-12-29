// Rysuje ikony aplikacji (docs/icons): jasny skoczek w złotej koronie na szachownicy.
// Uruchom po zmianie wyglądu: node tools/ikona.mjs, potem podnieś ?v= przy ikonach w docs/*.html i w manifeście.
// Wymaga pakietu playwright, tak jak tests/browser/smoke.mjs.
import fs from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../docs/", import.meta.url);
const klon = `data:image/webp;base64,${fs.readFileSync(new URL("css/wood/miod-blat.webp", docs)).toString("base64")}`;
const HORSE = "M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3";
const CROWN = "M0 1.5 1.9 3 3.5.2 5.1 3 7 1.5 6.25 5.6H.75z"; // ta sama co przy poświęceniu (marks.js)
// scale: wielkość skoczka; rx: zaokrąglenie tła (0 = telefon sam przytnie rogi); wood: prawdziwe słoje jako obrazek.
const icon = ({ scale = 9.4, rx = 0, wood = true } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><filter id="c" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy=".8" stdDeviation=".7" flood-color="#1a0a02" flood-opacity=".6"/></filter><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset="1" stop-color="#e9c98f"/></linearGradient><linearGradient id="z" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#dc9c1f"/></linearGradient><radialGradient id="w" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs><clipPath id="r"><rect width="512" height="512" rx="${rx}"/></clipPath><g clip-path="url(#r)">${wood ? `<image href="${klon}" width="512" height="512" preserveAspectRatio="xMidYMid slice"/>` : `<rect width="512" height="512" fill="#dcb47a"/>`}<path d="M0 0h256v256H0zM256 256h256v256H256z" fill="#7a3d1c" opacity=".92"/></g><rect width="512" height="512" rx="${rx}" fill="url(#w)" opacity=".7"/><g transform="translate(${256 - 23.4 * scale} ${256 - 20.4 * scale}) scale(${scale})" stroke-linejoin="round"><g filter="url(#c)"><path d="${HORSE}" transform="translate(0 1.1)" fill="#a8702f" stroke="#a8702f" stroke-width="1.6"/><path d="${HORSE}" fill="url(#g)" stroke="url(#g)" stroke-width="1.5"/></g><path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#3a1c0a" stroke="#3a1c0a" stroke-width="1.5"/><g transform="translate(11.4 -1.2) rotate(-7) scale(1.9)"><g filter="url(#c)"><path d="${CROWN}" transform="translate(0 .45)" fill="#8a5a0c" stroke="#8a5a0c" stroke-width=".6"/><path d="${CROWN}" fill="url(#z)" stroke="url(#z)" stroke-width=".6"/></g><g fill="#9c2314"><circle cx="3.5" cy="4.2" r=".5"/><circle cx="1.8" cy="4.3" r=".35"/><circle cx="5.2" cy="4.3" r=".35"/></g></g></g></svg>`;

const out = (name) => new URL(`icons/${name}`, docs);
fs.writeFileSync(out("icon.svg"), icon({ scale: 10, rx: 96, wood: false }));
const browser = await chromium.launch(), page = await browser.newPage();
for (const [name, size, opts] of [["icon-180.png", 180], ["icon-192.png", 192], ["icon-512.png", 512], ["icon-maska.png", 512, { scale: 7.4 }]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon(opts)}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: out(name).pathname });
}
await browser.close();
