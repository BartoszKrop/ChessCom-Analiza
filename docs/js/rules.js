// Klucz i wersja zapisanych analiz Stockfisha.
// Klucz zostaje na stałe: zapisy przeżywają aktualizacje strony. Gdy zmieniają się zasady oceny ruchów (klasyfikacja,
// celność, motywy, baza debiutów), podnieś RULES: etykiety przeliczą się z zapisanych ocen silnika, bez Stockfisha.
export const analysisKey = (link) => `sf|v22|${link}`;
export const RULES = 1;
