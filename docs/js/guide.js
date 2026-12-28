// Poradnik „Co znaczą znaczki”: przy pierwszej analizie otwiera się sam, później z podsumowania partii i z ustawień.
// `legendHtml` to ta sama treść w skrócie, pokazywana w czasie liczenia analizy.
import { store, uiIcon } from "./ui.js";
import { openLayer } from "./layers.js";
import { KIND, badge, ownMarks } from "./analysis.js";

// left: ile z paska szans zostaje po ruchu (obrazek, nie dokładny wynik); progi takie jak w engine.js.
const pages = () => {
  const bars = ownMarks();
  return [
    { title: bars ? "Słupki w górę: dobry ruch" : "Dobre ruchy", short: "Dobre ruchy", text: bars ? "Im więcej słupków, tym bliżej najlepszego ruchu." : "Prawie nic nie tracisz.", items: [
      ["good", "Tracisz mniej niż 5% szans na wygraną", 95], ["excellent", "Tracisz mniej niż 2% szans", 98], ["best", "Najlepszy ruch, nic nie tracisz", 100]] },
    { title: bars ? "Słupki w dół: strata" : "Błędy", short: "Błędy", text: bars ? "Im więcej słupków, tym więcej kosztował ruch." : "Im większy błąd, tym więcej szans ucieka.", items: [
      ["inaccuracy", "Ucieka 5–10% szans na wygraną", 92], ["mistake", "Ucieka 10–20% szans", 84], ["blunder", "Ucieka co najmniej 20% szans", 62]] },
    { title: bars ? "Puste słupki: okazja przepadła" : "Okazja przepadła", short: "Okazja przepadła", text: "Było co zyskać, ale ruch tego nie wykorzystał.", items: [
      ["miss", "Rywal się pomylił, a kara nie przyszła"], ["mate", "Był mat, a ruch go odpuścił"]] },
    { title: "Ruchy specjalne", short: "Specjalne", text: "Trafiają się rzadziej i mówią coś więcej.", items: [
      ["great", "Jedyny dobry ruch albo celna odpowiedź na błąd"], ["brilliant", "Oddany materiał, który daje przewagę"], ["book", "Znany ruch z teorii debiutów"]] },
  ];
};

export const legendHtml = () => `<section class="mark-legend"><h4>Co znaczą znaczki</h4>${pages().map((p) => `<div><h5>${p.short}</h5>${p.items.map(([k, t]) => `<p>${badge(k)}<span><b>${KIND[k].name}</b><small>${t}</small></span></p>`).join("")}</div>`).join("")}</section>`;

const SEEN = "guideSeen";
export const guideDue = () => !store.get(SEEN, "");
let open = null; // obietnica zamknięcia otwartego poradnika
export const guideClosed = () => open || Promise.resolve();

export function openGuide() {
  if (open) return open;
  store.set(SEEN, "1");
  const list = pages();
  let at = 0, close, drag = null;
  const root = document.createElement("div");
  root.className = "os-back gd-back";
  root.innerHTML = `<div class="os gd" role="dialog" aria-modal="true" aria-label="Co znaczą znaczki" tabindex="-1">
    <header><span class="gd-dots" aria-hidden="true">${list.map(() => "<i></i>").join("")}</span><button type="button" class="os-close" aria-label="Zamknij" title="Zamknij">${uiIcon("zamknij")}</button></header>
    <div class="gd-page" aria-live="polite"></div>
    <div class="gd-nav"><button type="button" data-gd="-1">Wstecz</button><button type="button" data-gd="1" class="primary"></button></div></div>`;
  const page = root.querySelector(".gd-page"), [back, next] = root.querySelectorAll("[data-gd]");
  const draw = () => {
    const p = list[at];
    page.innerHTML = `<h3>${p.title}</h3><p>${p.text}</p>${p.items.map(([k, t, left], i) => `<div class="gd-row" style="--i:${i};--n:${/^(good|inaccuracy)$/.test(k) ? 1 : /^(excellent|mistake)$/.test(k) ? 2 : 3}">${badge(k)}<div><b>${KIND[k].name}</b>${left ? `<span class="gd-bar" style="--left:${left}%"><i></i></span>` : ""}<small>${t}</small></div></div>`).join("")}`;
    root.querySelectorAll(".gd-dots i").forEach((d, i) => d.classList.toggle("on", i === at));
    back.disabled = !at;
    next.textContent = at === list.length - 1 ? "Rozumiem" : "Dalej";
  };
  const step = (d) => { if (at + d >= list.length) return close(); at = Math.max(0, at + d); draw(); };
  open = new Promise((done) => { close = openLayer(() => { root.remove(); open = null; done(); }); });
  document.body.append(root);
  draw();
  root.querySelector(".os").focus({ preventScroll: true });
  root.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target === root || e.target.closest(".os-close")) return close();
    const b = e.target.closest("[data-gd]");
    if (b) step(Number(b.dataset.gd));
  });
  root.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight" && at < list.length - 1) step(1);
    if (e.key === "ArrowLeft") step(-1);
  });
  // Przesunięcie palcem zmienia stronę.
  root.addEventListener("touchstart", (e) => { drag = e.touches[0].clientX; }, { passive: true });
  root.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - drag;
    if (dx > 60) step(-1); else if (dx < -60 && at < list.length - 1) step(1);
  });
  return open;
}
