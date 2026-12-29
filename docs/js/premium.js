// Premium, wersja testowa: limit nowych analiz dziennie i cena dla kraju. Czyste funkcje, bez DOM, z testem.
// Na razie wszystko jest w tej przeglądarce i nic nie kosztuje. Prawdziwy limit musi liczyć serwer, bo ten da się obejść.
export const FREE_DAILY = 10;

// Zapis z dnia: { day: "2026-12-29", links: [...] }. Nowy dzień zaczyna od zera.
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function usedToday(raw, day) {
  try {
    const u = JSON.parse(raw);
    return u?.day === day && Array.isArray(u.links) ? u.links : [];
  } catch { return []; }
}
export const leftOf = (links) => Math.max(0, FREE_DAILY - links.length);
// Ta sama partia liczy się raz dziennie, także przy głębszej analizie.
export const addUse = (links, link, day) => JSON.stringify({ day, links: links.includes(link) ? links : [...links, link] });

// Analiza zbiorcza: partie z zapisaną analizą przechodzą zawsze, z nowych tylko tyle, ile zostało.
export function trimGames(games, saved, links) {
  let left = leftOf(links), cut = 0;
  const list = games.filter((g) => {
    if (saved.has(g.link) || links.includes(g.link)) return true;
    if (left > 0) { left--; return true; }
    cut++;
    return false;
  });
  return { list, cut };
}

// Cena na ekranie: Polska 10 zł, reszta 5 €. Ostateczną ustali operator płatności według kraju karty.
export const priceFor = (zone = "", lang = "") => (zone === "Europe/Warsaw" || /^pl\b/i.test(lang) ? "10 zł" : "5 €");
