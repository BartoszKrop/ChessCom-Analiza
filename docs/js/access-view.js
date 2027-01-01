// Oznaczenie wersji: znaczek przy nicku, arkusz „Twoja wersja” i ekran zamiast zablokowanej zakładki. Zasady są w access.js.
import { $, state, store, uiIcon } from "./ui.js";
import { openLayer } from "./layers.js";
import { OFFER, onSale } from "./offer-data.js";
import { LEVELS, FEATURES, levelOf, daysLeft, tabOpen, gameOpen, sampleLink } from "./access.js";

// Podgląd wersji przed startem sprzedaży: adres z ?wersja=probka albo ?wersja=pelna, do zamknięcia karty.
const KEY = "wersja";
const preview = () => { try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; } };
function setPreview(v) { try { if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch { /* bez sessionStorage */ } }

// state.paidUntil ustawi logowanie, gdy powstanie; do tego czasu po starcie sprzedaży każdy ma próbkę.
export const level = () => levelOf({ sale: onSale(), until: state.paidUntil || 0, preview: preview() });
const usedKey = () => `sample|${(state.data?.name || "").toLowerCase()}`;
const used = () => store.get(usedKey(), "");
export const isTabOpen = (tab = state.tab) => tabOpen(level(), state.view, tab);
export const isGameOpen = (g) => gameOpen(level(), g, state.data?.games || [], used());
export function useSample(g) { if (level() === "probka" && isGameOpen(g)) store.set(usedKey(), g.link); }
export const currentSample = () => (level() === "probka" ? sampleLink(state.data?.games || [], used()) : "");

const cta = () => `<a class="primary acc-buy" href="oferta.html#cena">Zobacz pełny dostęp</a>`;

export function openAccess(title = "") {
  const lv = level(), l = LEVELS[lv], left = lv === "pelna" && state.paidUntil ? ` Zostało dni: ${daysLeft(state.paidUntil)}.` : "";
  const root = document.createElement("div");
  root.className = "os-back acc-back";
  root.innerHTML = `<div class="os acc" role="dialog" aria-modal="true" aria-label="Twoja wersja" tabindex="-1">
    <header><h3>${title || l.name}</h3><button type="button" class="os-close" aria-label="Zamknij">${uiIcon("zamknij")}</button></header>
    <p>${l.text}${left}</p>
    ${lv === "test" ? `<p class="muted">Gdy ruszy sprzedaż, za darmo zostanie próbka: analiza ostatniej partii. Uprzedzimy o tym w aplikacji.</p>` : ""}
    <table class="acc-tab"><thead><tr><th scope="col">Funkcja</th><th scope="col">Próbka</th><th scope="col">Pełna</th></tr></thead>
      <tbody>${FEATURES.map(([n, free]) => `<tr><th scope="row">${n}</th><td>${free ? `<span aria-label="tak">✓</span>` : `<span class="acc-no" aria-label="nie">–</span>`}</td><td><span aria-label="tak">✓</span></td></tr>`).join("")}</tbody></table>
    ${lv === "probka" ? cta() : ""}
    ${!onSale() && preview() ? `<button type="button" class="acc-end">Zakończ podgląd tej wersji</button>` : ""}
  </div>`;
  document.body.appendChild(root);
  document.body.classList.add("noscroll");
  const close = openLayer(() => { root.remove(); if (!document.querySelector(".sf-panel.full, .os-back:not(.hidden)")) document.body.classList.remove("noscroll"); });
  root.querySelector(".os").focus({ preventScroll: true });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  root.addEventListener("click", (e) => {
    if (e.target === root || e.target.closest(".os-close")) return close();
    if (e.target.closest(".acc-end")) { setPreview(""); location.reload(); }
  });
}

// Zamiast zablokowanej zakładki: co w niej jest i jak ją odblokować.
const LOCKED = {
  stats: ["Statystyki", "Ranking, skuteczność o różnych porach i to, gdzie ucieka Ci czas."],
  ins: ["Wnioski", "Błędy, które powtarzają się w Twoich partiach, i ćwiczenia na tych pozycjach."],
  open: ["Debiuty", "Nauka debiutów na planszy i Twoje wyniki w każdym z nich."],
  compare: ["Porównanie z rywalem", "Bilans między Wami, kto jest lepszy i w czym."],
};
export function lockCard(el) {
  const [name, text] = LOCKED[state.view === "compare" ? "compare" : state.tab] || LOCKED.stats;
  el.insertAdjacentHTML("beforeend", `<div class="card acc-lock">${uiIcon("klodka", 34)}<h3>${name}: w pełnym dostępie</h3><p>${text}</p><p class="muted">W darmowej próbce jest analiza ostatniej partii.</p>${cta()}<button type="button" class="link-btn">Porównaj wersje</button></div>`);
  el.lastElementChild.querySelector(".link-btn").addEventListener("click", () => openAccess());
}

// Znaczek przy nicku, kłódki na zakładkach i opis na ekranie startowym.
export function markAccess() {
  const lv = level();
  document.documentElement.dataset.access = lv;
  document.querySelectorAll(".acc-chip").forEach((b) => { b.textContent = LEVELS[lv].chip; b.title = b.ariaLabel = `${LEVELS[lv].name}: co zawiera`; });
  const note = $("#start-access");
  note.querySelector("b").textContent = LEVELS[lv].name;
  note.querySelector("span").textContent = lv === "probka" ? "jedna, ostatnia partia za darmo" : lv === "test" ? "wszystko za darmo" : "wszystko odblokowane";
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.classList.toggle("locked", !isTabOpen(b.dataset.tab)));
}
export function initAccess() {
  const v = new URLSearchParams(location.search).get(KEY);
  if (v !== null) setPreview(OFFER.open ? "" : v);
  markAccess();
  document.addEventListener("click", (e) => { if (e.target.closest(".acc-chip, #start-access")) openAccess(); });
}
