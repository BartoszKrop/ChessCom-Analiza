// Prosta szachownica (bez zależności): pozycja z FEN, podświetlenie ostatniego ruchu i strzałki.

const FILES = "abcdefgh";

function parseFen(fen) {
  const rows = fen.split(" ")[0].split("/");
  const out = {};
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      out[`${FILES[f]}${8 - r}`] = (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
      f++;
    }
  });
  return out;
}

// Współrzędne środka pola w układzie 0–8 (z uwzględnieniem orientacji).
function center(sq, flip) {
  const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
  return flip ? [7 - f + 0.5, r + 0.5] : [f + 0.5, 7 - r + 0.5];
}

export function arrowSvg({ from, to, color, opacity = 0.82, width = 0.17 }, flip, i) {
  const [x1, y1] = center(from, flip), [x2, y2] = center(to, flip);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, head = 0.42;
  const ex = x2 - ux * head, ey = y2 - uy * head;
  const wing = 0.13 + width * 0.7, px = -uy * wing, py = ux * wing; // grot rośnie razem z grubością (domyślnie 0.25)
  return `<g opacity="${opacity}" fill="${color}" stroke="${color}">
    <line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke-width="${width}" stroke-linecap="round"/>
    <polygon points="${x2},${y2} ${ex + px},${ey + py} ${ex - px},${ey - py}" stroke="none"/></g>`;
}

// Przesunięcie początkowe figury (w polach), z którego CSS animuje ją na miejsce.
function slide(from, to, flip) {
  const [x1, y1] = center(from, flip), [x2, y2] = center(to, flip);
  return `--dx:${x1 - x2};--dy:${y1 - y2}`;
}

// Wybór figury przy promocji: nakładka na szachownicy. Zwraca literę figury (q, r, b, n) albo null, gdy wybór anulowano.
export function pickPromotion(boardEl, color) {
  const host = boardEl.parentElement;
  host.querySelector(".promo")?.remove();
  const names = { q: "Hetman", r: "Wieża", b: "Goniec", n: "Skoczek" };
  const box = document.createElement("div");
  box.className = "promo bd";
  box.innerHTML = `<div>${Object.entries(names).map(([p, name]) => `<button type="button" data-promo="${p}" aria-label="${name}"><span class="pc ${color}${p.toUpperCase()}"></span></button>`).join("")}</div>`;
  host.appendChild(box);
  // Kliknięcie kończące przeciągnięcie pionka trafia już w nakładkę: liczy się tylko to, które się na niej zaczęło.
  let armed = false;
  box.addEventListener("pointerdown", () => { armed = true; });
  return new Promise((resolve) => box.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!armed && e.detail) return; // detail 0: klawiatura
    box.remove();
    resolve(e.target.closest("[data-promo]")?.dataset.promo || null);
  }));
}

// opts: { fen, flip, last: [from, to], lastColor, arrows: [{from, to, color, opacity, width}], badge: {sq, html} }
export function renderBoard(el, { fen, flip = false, last = null, lastColor = "", arrows = [], badge = null, anim = null }) {
  const pos = parseFen(fen);
  let squares = "";
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const f = flip ? 7 - col : col, r = flip ? row : 7 - row;
      const sq = `${FILES[f]}${r + 1}`;
      const dark = (f + r) % 2 === 0;
      const isHl = last && (sq === last[0] || sq === last[1]);
      const hl = isHl ? " hl" : "", hlStyle = isHl && lastColor ? ` style="--hl:${lastColor}"` : "";
      const coordFile = row === 7 ? `<span class="cf">${FILES[f]}</span>` : "";
      const coordRank = col === 0 ? `<span class="cr">${r + 1}</span>` : "";
      squares += `<div class="sq ${dark ? "d" : "l"}${hl}" data-sq="${sq}"${hlStyle}>${coordRank}${coordFile}${pos[sq] ? `<div class="pc ${pos[sq]}"${anim && anim.to === sq ? ` style="${slide(anim.from, sq, flip)}"` : ""}></div>` : ""}${badge && badge.sq === sq ? badge.html : ""}</div>`;
    }
  }
  el.innerHTML = `<div class="bd">${squares}<svg class="arrows" viewBox="0 0 8 8">${arrows.map((a, i) => arrowSvg(a, flip, i)).join("")}</svg></div>`;
}
