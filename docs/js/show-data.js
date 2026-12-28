// Żywa partia na ekranie startowym: ustawienie figur po każdym ruchu fragmentu i kolejność fragmentów (bez DOM, z testem).
export const square = (s) => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
export const moveName = (g, n) => { const ply = g.from + n; return `${Math.ceil(ply / 2)}.${ply % 2 ? "" : ".."} ${g.sans[n - 1]}`; };

// Bez pola flip na dole siedzi zwycięzca.
export const flipped = (g) => g.flip ?? g.win === "b";

// Kolejność figur jest stała, więc każda ma jeden element na stronie; zbita zostaje z on: false.
export function piecesAt(g, n) {
  const out = [];
  g.fen.split("/").forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      out.push({ kind: (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase(), f: f++, r: 7 - i, on: true });
    }
  });
  const find = (f, r) => out.find((p) => p.on && p.f === f && p.r === r);
  for (const mv of g.moves.slice(0, n)) {
    const [f1, r1] = square(mv), [f2, r2] = square(mv.slice(2)), me = find(f1, r1), hit = find(f2, r2) || (me.kind[1] === "P" && f1 !== f2 ? find(f2, r1) : null); // drugie: bicie w przelocie
    if (hit) hit.on = false;
    me.f = f2; me.r = r2;
    if (mv[4]) me.kind = me.kind[0] + mv[4].toUpperCase(); // promocja
    if (me.kind[1] === "K" && Math.abs(f2 - f1) === 2) find(f2 > f1 ? 7 : 0, r1).f = f2 > f1 ? 5 : 3; // roszada
  }
  return out;
}

// Losowa kolejność; fragment widziany ostatnio nie leci pierwszy.
export function playOrder(ids, last, rnd = Math.random) {
  const a = ids.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.length > 1 && a[0] === last) a.push(a.shift());
  return a;
}

// Ocena na wąskim pasku obok planszy: od 10 bez części dziesiętnej, żeby się mieściła.
export function barText(cp) {
  const a = Math.abs(cp), sign = cp < 0 ? "−" : "+";
  if (a > 9900) return a < 10000 ? `${cp < 0 ? "−" : ""}M${(10000 - a) / 10}` : cp < 0 ? "0-1" : "1-0";
  return sign + (a >= 1000 ? Math.round(a / 100) : (a / 100).toFixed(1));
}
