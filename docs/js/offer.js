// Strona sprzedażowa i regulamin: wstawia dane z offer-data.js, a na stronie sprzedażowej uruchamia żywą planszę.
import { OFFER, field, onSale } from "./offer-data.js";

for (const el of document.querySelectorAll("[data-offer]")) {
  const { text, gap } = field(el.dataset.offer);
  el.textContent = text;
  el.classList.toggle("gap", gap);
}
document.documentElement.classList.toggle("on-sale", onSale());

// Nie ma okresu próbnego: gdy sprzedaż ruszy, główne przyciski prowadzą do cen zamiast do aplikacji.
if (onSale()) for (const a of document.querySelectorAll("[data-cta]")) { a.href = "#cena"; a.textContent = "Wybierz dostęp"; }

const plans = document.querySelector("#plans");
if (plans) {
  plans.replaceChildren(...OFFER.plans.map((p) => {
    const li = document.createElement("li"), name = document.createElement("h3"), price = document.createElement("p"), note = document.createElement("small");
    const buy = document.createElement(onSale() ? "a" : "button");
    name.textContent = p.name;
    price.className = "price";
    price.textContent = p.price || "Cena wkrótce";
    note.textContent = "Płacisz raz, dostęp sam się nie przedłuża";
    buy.className = "key buy";
    if (onSale()) { buy.href = p.url; buy.textContent = `Kup dostęp na ${p.name}`; } else { buy.disabled = true; buy.textContent = "Sprzedaż jeszcze nie ruszyła"; }
    li.append(name, price, note, buy);
    return li;
  }));
}

if (document.querySelector("#show-bd")) import("./show.js").then((m) => m.initShow());
