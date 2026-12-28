// Droga skoczka po planszy, bez powtórzonych pól (do okna pobierania partii). Bez DOM, z testem.
const JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

// Najdłuższa droga, jaką daje reguła Warnsdorffa (najpierw pole z najmniejszą liczbą wyjść), z najlepszego pola startowego.
export function knightTour(w, h) {
  const from = (sx, sy) => {
    const seen = new Set([sy * w + sx]), path = [[sx, sy]];
    const exits = ([x, y]) => JUMPS.map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !seen.has(b * w + a));
    for (;;) {
      const next = exits(path[path.length - 1]).map((p) => [exits(p).length, p]).sort((a, b) => a[0] - b[0])[0];
      if (!next) return path;
      path.push(next[1]);
      seen.add(next[1][1] * w + next[1][0]);
    }
  };
  let best = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = from(x, y); if (p.length > best.length) best = p; }
  return best;
}
