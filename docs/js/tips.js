// Dymki przy pierwszym wejściu w dane miejsce: pokazują jeden element naraz i nie blokują strony (stuknięcie obok je zamyka).
import { state, store } from "./ui.js";

const SEEN = "tipsSeen";
const seen = () => { try { return [].concat(JSON.parse(store.get(SEEN, "[]"))); } catch { return []; } };
export const resetTips = () => { store.set(SEEN, "[]"); store.set("tips", ""); };

const q = (s) => () => [...document.querySelectorAll(s)].find((e) => e.offsetParent !== null || e.getClientRects().length);
// Miejsce → [element, tekst]. Elementu, którego akurat nie ma na ekranie, dymek nie pokazuje.
const TIPS = {
  ana: [[q("#tab-content .gc-sf"), "Stuknij, a silnik oceni każdy ruch tej partii. Potem zobaczysz tu swoją celność i liczbę grubych błędów."],
    [q("#tabs"), "Tu przechodzisz do statystyk, wniosków z wielu partii i swoich debiutów."]],
  ins: [[q("#tab-content .ins-run:not(.hidden) button"), "Zacznij tutaj. Im więcej partii przeanalizujesz, tym celniejsze będą wskazówki."],
    [q("#tab-content .sub-seg"), "„Twoja gra” pokazuje powtarzające się błędy, a „Wyniki”: kiedy i z kim wygrywasz."]],
  stats: [[q("#filters summary"), "Filtry zawężają wszystko poniżej: do okresu, tempa gry, koloru albo pory dnia."]],
  open: [[q("#tab-content .learn-q"), "Wybierz debiut i ucz się go na planszy, na podstawie własnych partii."],
    [q("#tab-content .tree-pos"), "To Twoje drzewko debiutów. Stuknij ruch, żeby zobaczyć, jak Ci po nim idzie."]],
  viewer: [[q(".sf-panel.full .sf-boardwrap .board"), "Możesz tu przesunąć figurę i sprawdzić własny pomysł. Partia się nie zmieni."],
    [q(".sf-panel.full .sf-evalchart"), "Wykres pokazuje, kto miał przewagę. Stuknij go, żeby przejść do tego momentu."],
    [q('.sf-panel.full .sf-ptabs, .sf-panel.full [data-nav="err"]:not(:disabled)'), () => (document.querySelector(".sf-panel.full .sf-ptabs")?.offsetParent ? "Tu przełączasz opis ruchu, listę ruchów i podsumowanie partii." : "Ten przycisk przeskakuje od razu do Twojego następnego błędu.")]],
  film: [[q(".rp .rp-ctl"), "Strzałki skaczą między ważnymi ruchami. Stuknięcie w planszę zatrzymuje film."]],
};

let stop = null;
const COVER = ".os-back, .tr-full, .learn.full, .promo";
export function showTips(key, delay = 700) {
  if (store.get("tips", "") === "off" || seen().includes(key)) return;
  setTimeout(() => {
    if (stop || seen().includes(key) || document.querySelector(COVER)) return;
    const panel = document.querySelector(".sf-panel"), film = document.querySelector(".rp");
    if (key === "film" ? !film : key === "viewer" ? !panel || film : panel || film || state.view !== "my" || state.tab !== key) return; // ktoś już poszedł dalej
    const list = TIPS[key].filter(([el]) => el());
    if (!list.length) return;
    store.set(SEEN, JSON.stringify([...seen(), key]));
    run(list);
  }, delay);
}

function run(list) {
  let i = 0, lost = 0;
  const box = document.createElement("div"), ring = document.createElement("div");
  box.className = "tip"; box.setAttribute("role", "status"); ring.className = "tip-ring";
  document.body.append(ring, box);
  const place = () => {
    const el = list[i][0](), r = el?.getBoundingClientRect();
    // Zakładka mogła się właśnie odświeżyć: element zaraz wróci. Dopiero gdy nie wraca, dymek znika.
    if (!r?.width) { if (!lost) lost = setTimeout(() => { if (stop) list[i][0]()?.getBoundingClientRect().width ? (lost = 0, place()) : stop(); }, 1500); return; }
    Object.assign(ring.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    const w = box.offsetWidth, h = box.offsetHeight, mid = r.left + r.width / 2, left = Math.max(12, Math.min(innerWidth - w - 12, mid - w / 2));
    const below = r.bottom + 14 + h < innerHeight - 8, above = r.top - 14 - h > 8;
    box.dataset.side = below ? "below" : above ? "above" : "in"; // duży element (plansza): dymek stoi na nim
    box.style.left = `${left}px`;
    box.style.top = `${below ? r.bottom + 14 : above ? r.top - 14 - h : Math.min(r.bottom, innerHeight) - h - 16}px`;
    box.style.setProperty("--x", `${Math.max(16, Math.min(w - 16, mid - left))}px`);
  };
  const draw = () => {
    const text = list[i][1];
    box.innerHTML = `<p>${typeof text === "function" ? text() : text}</p><div><small>${list.length > 1 ? `${i + 1} z ${list.length}` : ""}</small><button type="button" class="primary">${i < list.length - 1 ? "Dalej" : "Jasne"}</button></div>`;
    const r = list[i][0]()?.getBoundingClientRect();
    if (r && (r.top < 0 || r.bottom > innerHeight) && r.height < innerHeight) list[i][0]().scrollIntoView({ block: "center" });
    box.style.animation = "none"; void box.offsetWidth; box.style.animation = "";
    place();
  };
  const out = (e) => { if (!box.contains(e.target)) stop(); };
  const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); stop(); } };
  stop = () => {
    stop = null;
    clearTimeout(lost);
    box.remove(); ring.remove();
    removeEventListener("pointerdown", out, true); removeEventListener("keydown", key, true);
    removeEventListener("scroll", place, true); removeEventListener("resize", place); removeEventListener("popstate", stop0);
  };
  const stop0 = () => stop?.();
  box.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!e.target.closest("button")) return;
    if (++i < list.length) draw(); else stop();
  });
  addEventListener("pointerdown", out, true); addEventListener("keydown", key, true);
  addEventListener("scroll", place, true); addEventListener("resize", place); addEventListener("popstate", stop0);
  draw();
}
