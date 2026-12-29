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

// Zadania: ile półruchów kary pokazać po złym ruchu (1 albo 3) i czym się kończy; null, gdy nic konkretnego nie ginie.
// Pokazujemy tylko mata albo stratę wartą więcej niż pion, której w dalszej linii nie da się odrobić.
export function punishShow(before, steps, white) {
  const mate = steps.findIndex((s, i) => i % 2 === 0 && s.san.endsWith("#"));
  if (mate >= 0) return { n: Math.min(mate + 1, 3), mate: mate / 2 + 1 };
  const at = (k) => (steps.length >= k ? balance(before, white) - balance(steps[k - 1].fen, white) : null);
  const now = at(2), later = at(4);
  const n = now >= 2 && (later == null || Math.abs(later - now) < 2) ? 1 : later >= 2 ? 3 : 0;
  return n ? { n, lost: outcome(before, steps.slice(0, n + 1), white).lost } : null;
}

// Co rywal właśnie zaatakował ruchem `to`: najcenniejsza Twoja figura, której trzeba bronić (broni jej za mało albo bije ją tańsza bierka).
const HIT = { n: "skoczka", b: "gońca", r: "wieżę", q: "hetmana" };
export function threat(chess, to) {
  const by = chess.get(to), me = chess.turn();
  if (!by || by.color === me) return null;
  const hit = chess.board().flat().filter((x) => x && x.color === me && HIT[x.type] && chess.attackers(x.square, by.color).includes(to)
    && ((VALUE[by.type] || 99) < VALUE[x.type] || !chess.attackers(x.square, me).length)).sort((a, b) => VALUE[b.type] - VALUE[a.type])[0];
  return hit ? HIT[hit.type] : null;
}
