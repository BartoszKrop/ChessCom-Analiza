// Wzory szansy wygranej i celności. Osobny mały plik, żeby wnioski nie wczytywały całego silnika z bazą debiutów.

// Szansa wygranej (0–100) z oceny w centypionach, wzór jak na Lichess.
export const winChance = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
// Celność ruchu z utraty szansy wygranej (wzór Lichess).
export const moveAccuracy = (drop, k = 0.04354) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-k * Math.max(0, drop)) - 3.1669));
// Chess.com karze średnie straty (5–15 pkt szansy) mocniej niż Lichess; dopasowane do partii DSbcLzDH (Chess.com: 79.7 vs 76.1).
const GAME_K = 0.12;
// Celność pojedynczego ruchu tak, jak liczy się do celności partii (ta sama skala w fazach, sytuacjach i całej partii).
export const plyAccuracy = (drop) => (drop <= 0 ? 100 : moveAccuracy(drop, GAME_K));
