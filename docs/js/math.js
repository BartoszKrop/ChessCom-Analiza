// Wzory szansy wygranej i celności. Osobny mały plik, żeby wnioski nie wczytywały całego silnika z bazą debiutów.

// Szansa wygranej (0–100) z oceny w centypionach, wzór jak na Lichess.
export const winChance = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
// Celność ruchu z utraty szansy wygranej (wzór Lichess).
export const moveAccuracy = (drop, k = 0.04354) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-k * Math.max(0, drop)) - 3.1669));
// Kara za ruch: strata do ok. 2 pkt szansy to szum silnika (bez kary), dalej kara rośnie płynnie i wysyca się na 150.
// Celność partii to zwykła średnia, więc najgorszy możliwy ruch zabiera 150/liczba ruchów (przy 30 ruchach 5 pkt) i nie
// przekreśla reszty partii. Parametry dobrane do 42 wyników celności z Chess.com (21 partii, gracze ok. 800–3200):
// średnia różnica ok. 3,5 pkt.
export const FREE_DROP = 2;
const MAX_PENALTY = 150, SPREAD = 7, SHAPE = 1.2;
// Celność pojedynczego ruchu tak, jak liczy się do celności partii (ta sama skala w fazach, sytuacjach i całej partii).
// Po wielkim błędzie wychodzi poniżej zera: dopiero średnią obcinamy do 0–100.
export const plyAccuracy = (drop) => 100 - MAX_PENALTY * (1 - Math.exp(-((Math.max(0, drop - FREE_DROP) / SPREAD) ** SHAPE)));
export const meanAccuracy = (sum, n) => Math.round(Math.max(0, Math.min(100, sum / n)) * 10) / 10;
// Oddane szanse: ile punktów szansy wygranej gracz łącznie wypuścił (bez szumu do FREE_DROP na ruch).
// Celność mówi, jak równo grałeś, a to mówi, ile kosztowały Cię błędy.
export const lostChance = (plies, mine) => Math.round(plies.reduce((s, p) => s + (p.mine === mine ? Math.max(0, p.drop - FREE_DROP) : 0), 0));
