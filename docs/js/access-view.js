// Oznaczenie wersji: znaczek przy nicku, arkusz „Twoja wersja” i ekran zamiast zablokowanej zakładki. Zasady są w access.js.
import { $, state, store, uiIcon, esc } from "./ui.js";
import { openLayer } from "./layers.js";
import { onSale } from "./offer-data.js";
import { LEVELS, FEATURES, levelOf, daysLeft, tabOpen, gameOpen, sampleLink, foreign, nickFree } from "./access.js";

// Podgląd wersji przed startem sprzedaży: adres z ?wersja=probka albo ?wersja=pelna, do zamknięcia karty.
const KEY = "wersja";
const preview = () => { try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; } };
function setPreview(v) { try { if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch { /* bez sessionStorage */ } }

// Serwer (serwer/worker.js) wpisuje do strony koniec opłaconego dostępu i przypisane nicki. Na GitHub Pages tego znacznika nie ma i logowania też nie.
const meta = document.querySelector('meta[name="dostep"]');
const { until: paidUntil = 0, nicks = {} } = meta ? JSON.parse(meta.content) : {}, sale = () => !!meta || onSale();
const others = () => foreign(state.data?.sources || [], nicks);
export const level = () => levelOf({ sale: sale(), until: paidUntil, own: !others().length, preview: preview() });
// Świeżo po zakupie nie ma jeszcze przypisanego nicku: to zaproszenie do przypisania, a nie „cudzy profil”.
const FRESH = { chip: "Przypisz", name: "Przypisz swój nick", text: "Pełna analiza obejmuje partie z Twojego nicku. Jeśli to Twój profil, potwierdź go tutaj." };
export const fresh = () => level() === "cudzy" && others().every(([, site]) => !nicks[site]);
const info = (lv = level()) => (fresh() ? FRESH : LEVELS[lv]);
const usedKey = () => `sample|${(state.data?.name || "").toLowerCase()}`;
const used = () => store.get(usedKey(), "");
export const isTabOpen = (tab = state.tab) => tabOpen(level(), state.view, tab);
export const isGameOpen = (g) => gameOpen(level(), g, state.data?.games || [], used());
export function useSample(g) { if (["probka", "cudzy"].includes(level()) && isGameOpen(g)) store.set(usedKey(), g.link); }
export const currentSample = () => (["probka", "cudzy"].includes(level()) ? sampleLink(state.data?.games || [], used()) : "");

// Na serwerze próbka jest jedna na nick, na każdym urządzeniu: pytamy, która to partia, a przy otwarciu ją zajmujemy.
// Zwraca adres próbnej partii albo "" (bez serwera, w pełnym dostępie, brak sieci).
export async function claimSample(game = "") {
  if (!meta || !["probka", "cudzy"].includes(level()) || !state.data?.sources?.length) return "";
  const [nick, site] = state.data.sources[0], key = usedKey();
  try {
    const res = await fetch("/api/sample", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nick, site, game }) });
    const taken = res.ok ? (await res.json()).game : "";
    if (taken && taken !== store.get(key, "")) { store.set(key, taken); window.dispatchEvent(new Event("sample")); }
    return taken;
  } catch { return ""; }
}
const asked = new Set();

// Po zmianie dostępu te same adresy dają inne pliki, więc zapisane kopie muszą zniknąć.
async function enter(path, ...bodies) {
  for (const body of bodies) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "");
  }
  if (window.caches) for (const k of await caches.keys()) if (k.startsWith("chessstats-v")) await caches.delete(k); // silnik i Plotly zostają
  location.reload();
}
const day = (ts) => new Date(ts).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
// Przyciski przy obsłudze konta: blokada na czas wysyłania i błąd pod spodem.
async function send(root, btn, path, ...bodies) {
  const err = root.querySelector(".acc-err");
  btn.disabled = true; err.textContent = "";
  try { await enter(path, ...bodies); } catch (e) { err.textContent = (!(e instanceof TypeError) && e.message) || "Nie udało się połączyć. Spróbuj ponownie."; btn.disabled = false; }
}
// Otwarty jest profil spoza dostępu: przypisanie nicku albo powrót do swojego.
function nickBox() {
  const list = others(), wait = Math.max(0, ...list.map(([, site]) => nickFree(site, nicks))), mine = list.map(([, site]) => [site, nicks[site]?.[0]]).find(([, n]) => n);
  const names = list.map(([n, site]) => `${esc(n)} (${site})`).join(" i ");
  return `<div class="acc-nick">${wait ? `<p>Zmiana przypisanego nicku będzie możliwa od ${day(wait)}.</p>`
    : `<p>Przypiszesz jeden nick na Chess.com i jeden na Lichess. Zmiana jest możliwa raz na 30 dni.</p><button type="button" class="acc-buy acc-assign">To mój nick: ${names}</button>`}
    ${mine ? `<a class="acc-mine" href="?user=${encodeURIComponent(mine[1])}&platform=${mine[0]}">Otwórz swój profil: ${esc(mine[1])}</a>` : ""}<p class="acc-err" role="alert"></p></div>`;
}
function bindNick(root) {
  root.querySelector(".acc-assign")?.addEventListener("click", (e) => send(root, e.currentTarget, "/api/nick", ...others().map(([nick, site]) => ({ nick, site }))));
}
const loginForm = () => `<form class="acc-login"><label for="acc-code">Masz kod dostępu?</label>
    <div><input id="acc-code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="XXXX-XXXX-XXXX-XXXX" required><button>Zaloguj</button></div>
    <p class="acc-err" role="alert"></p></form>`;

const cta = () => `<a class="primary acc-buy" href="oferta.html#cena">Zobacz pełny dostęp</a>`;

export function openAccess(title = "", code = "") {
  const lv = level(), l = info(lv), left = lv === "pelna" && paidUntil ? ` Dostęp do ${day(paidUntil)}, zostało dni: ${daysLeft(paidUntil)}.${Object.keys(nicks).length ? ` Twój nick: ${Object.entries(nicks).map(([site, [n]]) => `${esc(n)} (${site})`).join(", ")}.` : ""}` : "";
  const root = document.createElement("div");
  root.className = "os-back acc-back";
  root.innerHTML = `<div class="os acc" role="dialog" aria-modal="true" aria-label="Twoja wersja" tabindex="-1">
    <header><h3>${title || l.name}</h3><button type="button" class="os-close" aria-label="Zamknij">${uiIcon("zamknij")}</button></header>
    <p>${l.text}${left}</p>
    ${lv === "test" ? `<p class="muted">Gdy ruszy sprzedaż, za darmo zostanie próbka: analiza ostatniej partii. Uprzedzimy o tym w aplikacji.</p>` : ""}
    ${lv === "cudzy" ? nickBox() : meta && lv !== "pelna" ? loginForm() : ""}
    <table class="acc-tab"><thead><tr><th scope="col">Funkcja</th><th scope="col">Próbka</th><th scope="col">Pełna</th></tr></thead>
      <tbody>${FEATURES.map(([n, free]) => `<tr><th scope="row">${n}</th><td>${free ? `<span aria-label="tak">✓</span>` : `<span class="acc-no" aria-label="nie">–</span>`}</td><td><span aria-label="tak">✓</span></td></tr>`).join("")}</tbody></table>
    ${lv === "probka" ? cta() : ""}
    ${meta && paidUntil > Date.now() ? `<button type="button" class="acc-end acc-out">Wyloguj to urządzenie</button>${lv === "pelna" ? `<p class="acc-err" role="alert"></p>` : ""}` : ""}
    ${!sale() && preview() ? `<button type="button" class="acc-end">Zakończ podgląd tej wersji</button>` : ""}
  </div>`;
  document.body.appendChild(root);
  document.body.classList.add("noscroll");
  const close = openLayer(() => { root.remove(); if (!document.querySelector(".sf-panel.full, .os-back:not(.hidden)")) document.body.classList.remove("noscroll"); });
  root.querySelector(".os").focus({ preventScroll: true });
  bindNick(root);
  const form = root.querySelector(".acc-login");
  if (form) form.code.value = code;
  form?.addEventListener("submit", (e) => { e.preventDefault(); send(root, form.querySelector("button"), "/api/login", { code: form.code.value }); });
  root.querySelector(".acc-out")?.addEventListener("click", (e) => send(root, e.currentTarget, "/api/logout", {}));
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  root.addEventListener("click", (e) => {
    if (e.target === root || e.target.closest(".os-close")) return close();
    if (e.target.closest(".acc-end:not(.acc-out)")) { setPreview(""); location.reload(); }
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
  if (level() === "cudzy") {
    el.insertAdjacentHTML("beforeend", `<div class="card acc-lock">${uiIcon("klodka", 34)}<h3>${info().name}</h3><p>${info().text}</p>${nickBox()}</div>`);
    return bindNick(el);
  }
  const [name, text] = LOCKED[state.view === "compare" ? "compare" : state.tab] || LOCKED.stats;
  el.insertAdjacentHTML("beforeend", `<div class="card acc-lock">${uiIcon("klodka", 34)}<h3>${name}: w pełnym dostępie</h3><p>${text}</p><p class="muted">W darmowej próbce jest analiza ostatniej partii.</p>${cta()}<button type="button" class="link-btn">Porównaj wersje</button></div>`);
  el.lastElementChild.querySelector(".link-btn").addEventListener("click", () => openAccess());
}

// Znaczek przy nicku, kłódki na zakładkach i opis na ekranie startowym.
export function markAccess() {
  const lv = level();
  if (state.data && !asked.has(usedKey())) { asked.add(usedKey()); claimSample(); }
  document.documentElement.dataset.access = lv;
  document.querySelectorAll(".acc-chip").forEach((b) => { b.textContent = info(lv).chip; b.title = b.ariaLabel = `${info(lv).name}: co zawiera`; });
  const note = $("#start-access");
  note.querySelector("b").textContent = info(lv).name;
  note.querySelector("span").textContent = lv === "probka" ? (meta ? "jedna partia. Masz kod? Zaloguj się" : "jedna, ostatnia partia za darmo") : lv === "test" ? "wszystko za darmo" : "wszystko odblokowane";
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.classList.toggle("locked", !isTabOpen(b.dataset.tab)));
}
export function initAccess() {
  const v = new URLSearchParams(location.search).get(KEY);
  if (v !== null) setPreview(sale() ? "" : v);
  markAccess();
  // Link z kodem (#kod=...): kod stoi po #, więc nie trafia do dzienników serwera. Zalogowanie i tak wymaga dotknięcia.
  const code = meta && location.hash.match(/^#kod=([\w-]+)$/)?.[1];
  if (code) { history.replaceState(history.state, "", location.pathname + location.search); if (level() === "probka") openAccess("", code); }
  document.addEventListener("click", (e) => { if (e.target.closest(".acc-chip, #start-access")) openAccess(); });
}
