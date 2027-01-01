// Wersje dostępu: co wolno w wersji testowej, w darmowej próbce i w pełnym dostępie. Bez DOM, z testem; widok jest w access-view.js.
// To tylko oznaczenia i wygoda. Prawdziwą blokadę robi serwer (serwer/worker.js): bez opłaconego dostępu nie wydaje płatnych modułów.
export const LEVELS = {
  test: { chip: "Test", name: "Wersja testowa", text: "Wszystko jest odblokowane i darmowe. Nic nie musisz kupować." },
  probka: { chip: "Próbka", name: "Darmowa próbka", text: "Możesz obejrzeć pełną analizę jednej partii: ostatniej dostępnej dla tego nicku." },
  cudzy: { chip: "Inny profil", name: "To nie jest Twój profil", text: "Twój dostęp obejmuje pełną analizę partii ze swojego nicku. Inne osoby zobaczysz w Porównaniu, otwartym ze swojego profilu." },
  pelna: { chip: "Pełna", name: "Pełny dostęp", text: "Masz odblokowane wszystkie funkcje." },
};
// [nazwa, czy jest w próbce]
export const FEATURES = [
  ["Analiza ostatniej partii", true], ["Lista partii i wyniki", true], ["Analiza wszystkich partii", false], ["Statystyki", false],
  ["Wnioski i powtarzające się błędy", false], ["Nauka debiutów", false], ["Porównanie z rywalem", false],
];

// Dostęp obejmuje jeden nick na Chess.com i jeden na Lichess; zmienić go można co tyle dni (ten sam okres sprawdza serwer).
export const NICK_DAYS = 30;
// sources: [[nick, serwis], ...] otwartego profilu; nicks: { serwis: [nick, od kiedy] } z serwera.
export const foreign = (sources, nicks) => sources.filter(([n, site]) => nicks[site]?.[0] !== n.trim().toLowerCase());
// Od kiedy można przypisać nick w tym serwisie (0 = od razu).
export const nickFree = (site, nicks, now = Date.now()) => { const t = nicks[site] ? nicks[site][1] + NICK_DAYS * 86400000 : 0; return t > now ? t : 0; };
const limited = (level) => level === "probka" || level === "cudzy";

// sale: czy ruszyła sprzedaż; until: koniec opłaconego dostępu (ms) z serwera; own: czy otwarty profil jest w dostępie; preview: podgląd wersji, tylko przed startem sprzedaży.
export function levelOf({ sale = false, until = 0, own = true, preview = "", now = Date.now() } = {}) {
  if (!sale) return preview === "probka" || preview === "pelna" ? preview : "test";
  if (until <= now) return "probka";
  return own ? "pelna" : "cudzy";
}
export const daysLeft = (until, now = Date.now()) => Math.max(0, Math.ceil((until - now) / 86400000));
// W próbce otwarta jest tylko zakładka „Analiza” we własnym widoku.
export const tabOpen = (level, view, tab) => !limited(level) || (view === "my" && tab === "ana");
// Próbka to jedna partia: pierwsza otwarta ostatnia partia zostaje nią na stałe (`used`), nowsze są już płatne.
export const sampleLink = (games, used = "") => used || games.findLast((g) => g.link)?.link || "";
export const gameOpen = (level, game, games, used) => !limited(level) || (!!game?.link && game.link === sampleLink(games, used));
