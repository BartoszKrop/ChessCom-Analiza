// Dane sprzedaży w jednym miejscu: czytają je oferta.html i regulamin.html.
// Uzupełnij wszystkie pola `null`, dopiero potem ustaw `open: true`. Dopóki czegoś brakuje, przyciski zakupu są
// wyłączone, a w regulaminie widać, co trzeba dopisać (pilnuje tego tests/js/offer.test.mjs).
export const OFFER = {
  open: false,
  access: false, // true dopiero, gdy działa logowanie i serwer wpuszcza tylko osoby z opłaconym dostępem
  since: null, // data wejścia regulaminu w życie, np. "1 lutego 2027"
  seller: {
    name: null, // imię i nazwisko albo pełna nazwa firmy
    address: null, // adres do korespondencji
    email: null, // adres, pod którym naprawdę ktoś odpisuje
    phone: null, // numer telefonu
    tax: null, // NIP i REGON albo zdanie „działalność nierejestrowana, bez NIP”
  },
  payment: null, // nazwa operatora płatności
  plans: [
    { id: "m", name: "30 dni", price: null, url: null }, // price: cena brutto jako tekst, np. "19 zł"; url: adres płatności
    { id: "r", name: "12 miesięcy", price: null, url: null },
  ],
};

const LABELS = {
  since: "data wejścia w życie", "seller.name": "imię i nazwisko albo firma sprzedawcy", "seller.address": "adres sprzedawcy",
  "seller.email": "e-mail sprzedawcy", "seller.phone": "telefon sprzedawcy", "seller.tax": "NIP albo informacja o działalności nierejestrowanej", payment: "operator płatności",
};
const value = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);

// Czego brakuje do startu sprzedaży (lista opisów, pusta = komplet).
export function missing(o = OFFER) {
  const out = Object.keys(LABELS).filter((k) => !value(o, k)).map((k) => LABELS[k]);
  for (const p of o.plans) {
    if (!p.price) out.push(`cena: ${p.name}`);
    if (!/^https:\/\//.test(p.url || "")) out.push(`adres płatności: ${p.name}`);
  }
  if (!o.access) out.push("logowanie i ograniczenie dostępu");
  return out;
}
export const onSale = (o = OFFER) => o.open === true && !missing(o).length;
// Tekst pola do wstawienia na stronę; `gap`, gdy trzeba je dopiero uzupełnić.
export const field = (path, o = OFFER) => { const v = value(o, path); return v ? { text: String(v), gap: false } : { text: `[do uzupełnienia: ${LABELS[path]}]`, gap: true }; };
