// Partia pokazywana na ekranie startowym (Edward Lasker – Thomas, Londyn 1912: tylko dwa ruchy z teorii, potem prawie każdy znaczek) i ustawienie figur po każdym ruchu (bez DOM, z testem).
export const MOVES = "d2d4 e7e6 g1f3 f7f5 b1c3 g8f6 c1g5 f8e7 g5f6 e7f6 e2e4 f5e4 c3e4 b7b6 f3e5 e8g8 f1d3 c8b7 d1h5 d8e7 h5h7 g8h7 e4f6 h7h6 e5g4 h6g5 h2h4 g5f4 g2g3 f4f3 d3e2 f3g2 h1h2 g2g1 e1d2".split(" ");
export const SANS = "d4 e6 Nf3 f5 Nc3 Nf6 Bg5 Be7 Bxf6 Bxf6 e4 fxe4 Nxe4 b6 Ne5 O-O Bd3 Bb7 Qh5 Qe7 Qxh7+ Kxh7 Nxf6+ Kh6 Neg4+ Kg5 h4+ Kf4 g3+ Kf3 Be2+ Kg2 Rh2+ Kg1 Kd2#".split(" ");
const KEY = { t: "book", n: "inaccuracy", b: "best", e: "excellent", s: "good", g: "great", p: "brilliant", m: "mistake", z: "miss", x: "blunder" };
export const KINDS = [..."ttessbesbbbbbenbmznxpbgbgbebbbebbbe"].map((k) => KEY[k]);
// Ocena przed pierwszym ruchem i po każdym kolejnym, z perspektywy białych (centypiony; mat w N to 10000 - 10 N).
export const EVALS = [30, 24, 31, 21, 70, 27, 27, 22, 64, 61, 64, 51, 59, 58, 79, 20, 38, -81, 42, -13, 9930, 9940, 9940, 9950, 9950, 9960, 9960, 9970, 9970, 9980, 9980, 9980, 9980, 9990, 9990, 10000];
export const ACC = [87.4, 83.6];

export const square = (s) => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
export const moveName = (n) => `${Math.ceil(n / 2)}.${n % 2 ? "" : ".."} ${SANS[n - 1]}`;

// Kolejność figur jest stała, więc każda ma jeden element na stronie; zbita zostaje z on: false.
export function piecesAt(n) {
  const out = [..."RNBQKBNR"].flatMap((k, f) => [["w" + k, 0], ["wP", 1], ["bP", 6], ["b" + k, 7]].map(([kind, r]) => ({ kind, f, r, on: true })));
  const find = (f, r) => out.find((p) => p.on && p.f === f && p.r === r);
  for (const mv of MOVES.slice(0, n)) {
    const [f1, r1] = square(mv), [f2, r2] = square(mv.slice(2)), me = find(f1, r1), hit = find(f2, r2);
    if (hit) hit.on = false;
    me.f = f2; me.r = r2;
    if (me.kind[1] === "K" && f2 - f1 === 2) find(7, r1).f = 5; // krótka roszada
  }
  return out;
}
