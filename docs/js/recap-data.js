// Podsumowanie partii po analizie: obliczenia bez DOM (widok w recap.js).
const BAD = ["mistake", "miss", "blunder", "mate"];
const ALWAYS = ["brilliant", "great", "best", "inaccuracy", "mistake", "blunder"]; // widać je także z zerem
const ORDER = ["brilliant", "great", "best", "inaccuracy", "mistake", "blunder", "miss", "mate"];

const first = (plies, test) => plies.findIndex(test);

// Wiersze z licznikami; ply: numer ruchu, do którego prowadzi wiersz (najpierw Twój, potem rywala, 0 = nie ma dokąd).
export function recapRows(r) {
  return ORDER.filter((k) => ALWAYS.includes(k) || r.counts[k] || r.countsOpp[k]).map((k) => {
    const mine = first(r.plies, (p) => p.kind === k && p.mine), any = first(r.plies, (p) => p.kind === k);
    return { kind: k, me: r.counts[k] || 0, opp: r.countsOpp[k] || 0, ply: (mine >= 0 ? mine : any) + 1 };
  });
}

// Przełom: ruch, który najbardziej zmienił szanse (co najmniej 10%). Zwraca numer ruchu albo 0.
export function turningPoint(plies) {
  let at = 0, max = 10;
  plies.forEach((p, i) => { if (BAD.includes(p.kind) && p.drop >= max && (!at || p.drop > max)) { max = p.drop; at = i + 1; } });
  return at;
}

// Jedno zdanie o partii: pierwsza prawdziwa rzecz z listy, od najciekawszej. past: celności innych przeanalizowanych partii.
export function recapNote(r, result, past = []) {
  const own = r.plies.filter((p) => p.mine), bad = own.filter((p) => BAD.includes(p.kind)).length;
  const acc = r.accuracy, enough = past.length >= 5 && typeof acc === "number";
  const avg = enough ? past.reduce((a, b) => a + b, 0) / past.length : 0;
  const low = Math.min(100, ...own.map((p) => p.wb ?? 100));
  const at = (k) => first(r.plies, (p) => p.mine && p.kind === k) + 1;
  if (at("brilliant")) return { code: "brilliant", ply: at("brilliant") };
  if (enough && acc > Math.max(...past)) return { code: "record", n: past.length + 1 };
  if (result === "W" && low <= 20) return { code: "comeback", low };
  if (!bad && own.length >= 10) return { code: "clean" };
  if (at("great")) return { code: "great", ply: at("great") };
  if (enough && acc - avg >= 5) return { code: "above", avg };
  if (result === "L" && acc - r.accuracyOpp >= 2) return { code: "unlucky" };
  return bad ? { code: "fix", n: bad } : { code: "plain" };
}
