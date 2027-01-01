import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OFFER, field, missing, onSale } from "../../docs/js/offer-data.js";

const full = () => ({
  open: true, access: true, since: "1 lutego 2027", payment: "Operator",
  seller: { name: "Jan Testowy", address: "ul. Próbna 1", email: "a@example.com", phone: "123", tax: "bez NIP" },
  plans: [{ id: "m", name: "30 dni", price: "1 zł", url: "https://example.com/m" }],
});

test("sprzedaż rusza tylko z kompletem danych", () => {
  assert.equal(onSale(full()), true);
  assert.equal(onSale({ ...full(), open: false }), false);
  assert.equal(onSale({ ...full(), access: false }), false);
  for (const k of ["name", "address", "email", "phone", "tax"]) { const o = full(); o.seller[k] = null; assert.equal(onSale(o), false, k); }
  for (const k of ["price", "url"]) { const o = full(); o.plans[0][k] = null; assert.equal(onSale(o), false, k); }
});

test("włączona sprzedaż na stronie nie ma braków", () => {
  if (OFFER.open) assert.deepEqual(missing(), []);
});

test("brakujące pole jest wyraźnie oznaczone", () => {
  assert.deepEqual(field("seller.name", full()), { text: "Jan Testowy", gap: false });
  const o = full(); o.seller.name = null;
  assert.ok(field("seller.name", o).gap);
});

test("każde pole użyte na stronach ma opis, a opóźnienie partii jest i w ofercie, i w regulaminie", () => {
  for (const f of ["oferta.html", "regulamin.html", "prywatnosc.html"]) {
    const html = readFileSync(new URL(`../../docs/${f}`, import.meta.url), "utf8");
    for (const [, path] of html.matchAll(/data-offer="([^"]+)"/g)) assert.ok(!field(path).text.includes("undefined"), `${f}: ${path}`);
    if (f !== "prywatnosc.html") assert.match(html, /10[–-]20 minut/, f);
  }
});
