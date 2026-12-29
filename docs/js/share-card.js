// Obrazek do wysłania znajomym: zegar z celnością obu graczy, plansza z partii i wynik. Zawsze w wyglądzie „Drewno”.
import { KIND } from "./analysis.js";

const W = 1080, H = 1350;
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
export const WOOD = (f) => image(new URL(`../css/wood/${f}.webp`, import.meta.url).href);

// Bierki z motywu „Drewno” siedzą w zmiennych CSS, więc działają też przy innym motywie strony.
export async function pieces(codes) {
  const el = document.body.appendChild(Object.assign(document.createElement("div"), { hidden: true }));
  el.dataset.theme = "wood";
  const cs = getComputedStyle(el), src = codes.map((c) => cs.getPropertyValue(`--${c}`).trim().replace(/^url\((["']?)(.*)\1\)$/s, "$2"));
  el.remove();
  return new Map(await Promise.all(codes.map(async (c, i) => [c, await image(src[i])])));
}

// title, sub: wynik i sposób; me, opp: { name, acc }; ply: pokazana pozycja; r: analiza. Zwraca plik PNG.
export async function shareCard({ title, sub, me, opp, r, ply, flip }) {
  const fen = r.fens[ply].split(" ")[0].split("/").map((row) => row.replace(/\d/g, (n) => " ".repeat(n)));
  const codes = [...new Set(fen.join("").replaceAll(" ", ""))].map((c) => (c === c.toUpperCase() ? "w" : "b") + c.toUpperCase());
  const [klon, orzech, plansza, pc] = await Promise.all([WOOD("karmel-blat"), WOOD("karmel-rama"), WOOD("karmel-plansza"), pieces(codes),
    document.fonts.load('100px "Zegar"', "0123456789,").catch(() => {})]);
  const cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), x = cv.getContext("2d");
  const druk = getComputedStyle(document.body).fontFamily;
  const tile = (img, a, b, w, h, radius) => { x.save(); x.beginPath(); x.roundRect(a, b, w, h, radius); x.clip(); x.translate(a, b); x.fillStyle = x.createPattern(img, "repeat"); x.fillRect(0, 0, w, h); x.restore(); };
  const text = (t, a, b, font, color, align = "center", max = 460) => {
    x.font = font; x.fillStyle = color; x.textAlign = align;
    let s = String(t);
    if (x.measureText(s).width > max) { while (s.length > 1 && x.measureText(`${s}…`).width > max) s = s.slice(0, -1); s += "…"; }
    x.fillText(s, a, b);
  };
  tile(klon, 0, 0, W, H, 0);

  // Zegar.
  x.shadowColor = "rgba(20,8,2,.45)"; x.shadowBlur = 18; x.shadowOffsetY = 6;
  x.fillStyle = "#3a1e0f"; x.beginPath(); x.roundRect(70, 50, 940, 230, 22); x.fill();
  x.shadowColor = "transparent";
  tile(orzech, 70, 50, 940, 230, 22);
  [me, opp].forEach((p, i) => {
    const a = 92 + i * 456;
    x.fillStyle = "#bcc7a9"; x.beginPath(); x.roundRect(a, 72, 440, 186, 10); x.fill();
    text(p.name, a + 220, 116, `600 34px ${druk}`, "#182015", "center", 410);
    text(typeof p.acc === "number" ? p.acc.toFixed(1).replace(".", ",") : "-", a + 220, 206, '92px "Zegar", monospace', "#182015");
    text("celność %", a + 220, 242, `500 25px ${druk}`, "#182015");
  });

  // Plansza w ramie z orzecha, z zaznaczonym ostatnim ruchem.
  const S = 832, X = (W - S) / 2, Y = 334, c = S / 8;
  x.shadowColor = "rgba(20,8,2,.45)"; x.shadowBlur = 18; x.shadowOffsetY = 6;
  x.fillStyle = "#3a1e0f"; x.fillRect(X - 24, Y - 24, S + 48, S + 48);
  x.shadowColor = "transparent";
  tile(orzech, X - 24, Y - 24, S + 48, S + 48, 6);
  x.drawImage(plansza, X, Y, S, S);
  const at = (f, row) => (flip ? [X + (7 - f) * c, Y + (7 - row) * c] : [X + f * c, Y + row * c]);
  const last = ply ? r.plies[ply - 1] : null;
  for (const sq of last ? [last.from, last.to] : []) {
    x.globalAlpha = 0.6; x.fillStyle = KIND[last.kind].color; x.fillRect(...at(sq.charCodeAt(0) - 97, 8 - Number(sq[1])), c, c); x.globalAlpha = 1;
  }
  fen.forEach((row, i) => [...row].forEach((p, f) => { if (p !== " ") x.drawImage(pc.get((p === p.toUpperCase() ? "w" : "b") + p.toUpperCase()), ...at(f, i), c, c); }));

  text(title, 70, 1256, `800 58px ${druk}`, "#2a160c", "left", 640);
  text(sub, 70, 1308, `500 33px ${druk}`, "#5a381c", "left", 700);
  text("ChessStats", 1010, 1308, `800 38px ${druk}`, "#74320f", "right", 300);
  const blob = await new Promise((ok) => cv.toBlob(ok, "image/png"));
  return new File([blob], "partia.png", { type: "image/png" });
}
