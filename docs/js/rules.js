// Klucz i wersja zapisanych analiz Stockfisha.
// Klucz zostaje na stałe: zapisy przeżywają aktualizacje strony. Gdy zmieniają się zasady oceny ruchów (klasyfikacja,
// celność, motywy, baza debiutów), podnieś RULES: etykiety przeliczą się z zapisanych ocen silnika, bez Stockfisha.
export const analysisKey = (link) => `sf|v22|${link}`;
export const RULES = 2;
// Zapis do przeliczenia: starsze zasady albo inny dodatek za ruch niż znany teraz (partie Lichess pobrane, zanim go zapisywaliśmy).
export const isStale = (r, game) => !!r?.raw && (r.rules !== RULES || (game.tcInc != null && (r.inc || 0) !== game.tcInc));
