// Wersje dostępu: co wolno w wersji testowej, w darmowej próbce i w pełnym dostępie. Bez DOM, z testem; widok jest w access-view.js.
// To tylko oznaczenia i wygoda. Prawdziwą blokadę musi robić serwer, który nie wyda plików bez opłaconego dostępu.
export const LEVELS = {
  test: { chip: "Test", name: "Wersja testowa", text: "Wszystko jest odblokowane i darmowe. Nic nie musisz kupować." },
  probka: { chip: "Próbka", name: "Darmowa próbka", text: "Możesz obejrzeć pełną analizę jednej partii: ostatniej dostępnej dla tego nicku." },
  pelna: { chip: "Pełna", name: "Pełny dostęp", text: "Masz odblokowane wszystkie funkcje." },
};
// [nazwa, czy jest w próbce]
export const FEATURES = [
  ["Analiza ostatniej partii", true], ["Lista partii i wyniki", true], ["Analiza wszystkich partii", false], ["Statystyki", false],
  ["Wnioski i powtarzające się błędy", false], ["Nauka debiutów", false], ["Porównanie z rywalem", false],
];

// sale: czy ruszyła sprzedaż; until: koniec opłaconego dostępu (ms) z serwera; preview: podgląd wersji, tylko przed startem sprzedaży.
export function levelOf({ sale = false, until = 0, preview = "", now = Date.now() } = {}) {
  if (!sale) return preview === "probka" || preview === "pelna" ? preview : "test";
  return until > now ? "pelna" : "probka";
}
export const daysLeft = (until, now = Date.now()) => Math.max(0, Math.ceil((until - now) / 86400000));
// W próbce otwarta jest tylko zakładka „Analiza” we własnym widoku.
export const tabOpen = (level, view, tab) => level !== "probka" || (view === "my" && tab === "ana");
// Próbka to jedna partia: pierwsza otwarta ostatnia partia zostaje nią na stałe (`used`), nowsze są już płatne.
export const sampleLink = (games, used = "") => used || games.findLast((g) => g.link)?.link || "";
export const gameOpen = (level, game, games, used) => level !== "probka" || (!!game?.link && game.link === sampleLink(games, used));
