// Czym kończy się błąd: mat albo strata materiału po najlepszej odpowiedzi. Bez DOM, z testem.
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };

// Materiał strony z FEN-a minus materiał przeciwnika.
export function balance(fen, white) {
  let sum = 0;
  for (const ch of fen.split(" ")[0]) {
    const v = VALUE[ch.toLowerCase()];
    if (v) sum += (ch < "a") === white ? v : -v;
  }
  return sum;
}

// Różnica w pionach → nazwa; 8 to hetman za piona. Tam, gdzie nie wiadomo, za co poszły figury, zostaje ogólne „materiał”.
const LOST = [[8, "hetmana"], [6, "sporo materiału"], [5, "wieżę"], [4, "materiał"], [3, "figurę"], [2, "materiał"], [1, "piona"]];
// before: pozycja przed błędem, steps: [{ san, fen }] odpowiedzi od pierwszego ruchu karzącego, white: kto się pomylił.
export function outcome(before, steps, white) {
  if (!steps.length) return null;
  const last = steps[steps.length - 1];
  if (last.san.endsWith("#") && steps.length % 2) return { mate: (steps.length + 1) / 2 };
  // Linia urwana na biciu przeciwnika: odbicia już nie widać, więc tego bicia nie liczymy.
  const end = steps.length % 2 && last.san.includes("x") ? steps[steps.length - 2] : last;
  if (!end) return null;
  const lost = balance(before, white) - balance(end.fen, white), hit = LOST.find(([v]) => lost >= v);
  return hit ? { lost: hit[1] } : null;
}

// Na tyle duży błąd, że warto podpowiedzieć obejrzenie kary.
export const severe = (ply) => ["blunder", "mate"].includes(ply.kind) || ply.drop >= 20;
