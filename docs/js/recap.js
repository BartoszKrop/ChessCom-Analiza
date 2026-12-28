// Podsumowanie partii: arkusz po skończonej analizie (celność obu stron, liczba świetnych ruchów i błędów, przełom).
import { state, store, esc, num, uiIcon } from "./ui.js";
import { openLayer } from "./layers.js";
import { badge, KIND, moveLabel, savedAccuracy, savedAnalysis } from "./analysis.js";
import { trainingItems } from "./trainer.js";
import { tReason } from "./i18n.js";
import { countUp } from "./polish.js";
import { returned } from "./habits.js";
import { openHabit } from "./habits-view.js";
import { recapRows, recapNote, turningPoint } from "./recap-data.js";
import { storyOf, quizOf, winAt } from "./game-story.js";

// Zapisana analiza pokazuje podsumowanie tylko przy pierwszym otwarciu partii (pamiętamy ostatnie 300).
const SEEN = "recapSeen", MIN_PLIES = 6;
const seen = () => { try { return [].concat(JSON.parse(store.get(SEEN, "[]"))); } catch { return []; } };
export const recapDue = (g, r, fresh) => r.plies.length >= MIN_PLIES && (fresh || !seen().includes(g.link));

const errorsPl = (n) => (n === 1 ? "1 błąd" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `${n} błędy` : `${n} błędów`);
function noteText(n, r, result) {
  const mv = n.ply ? `<b>${esc(moveLabel(r.plies[n.ply - 1], n.ply - 1))}</b>` : "";
  return {
    brilliant: () => `${KIND.brilliant.name}: ${mv}. Takie ruchy zdarzają się rzadko!`,
    record: () => `Najwyższa celność z ostatnich ${n.n} przeanalizowanych partii!`,
    comeback: () => `Odwrócona partia: było już tylko ${n.low}% szans na wygraną.`,
    clean: () => "Czysta partia, bez ani jednego poważnego błędu.",
    great: () => `${KIND.great.name}: ${mv}. Dobrze wypatrzone!`,
    above: () => `Lepiej niż zwykle: Twoja średnia celność to ${num(n.avg)}%.`,
    unlucky: () => "Celność wyższa niż u rywala, a jednak porażka. Zobacz, co zdecydowało.",
    fix: () => `${errorsPl(n.n)} do poprawy. Najlepiej przećwiczyć od razu.`,
    plain: () => (result === "W" ? "Pewna wygrana. Zobacz, co ją dało." : "Zobacz, gdzie dało się wycisnąć więcej."),
  }[n.code]();
}

// Celności innych ostatnich partii, które mają już analizę.
async function pastAccuracy(g) {
  const games = (state.data?.games || []).filter((x) => x.link && x.link !== g.link).slice(-30);
  const all = await Promise.all(games.map((x) => savedAccuracy(x).catch(() => null)));
  return all.filter((x) => typeof x === "number");
}

// Czy błąd z tej partii wrócił po raz kolejny: sprawdzamy zapisane analizy z ostatnich 30 partii.
async function habitAgain(g, r) {
  const past = (state.data?.games || []).filter((x) => x.link && x.link !== g.link && (x.endTs || 0) <= (g.endTs || Infinity)).slice(-30);
  const all = await Promise.all(past.map(async (game) => ({ game, res: await savedAnalysis(game).catch(() => null) })));
  const results = [...all.filter((x) => x.res?.plies), { game: g, res: r }], hit = returned(results, g.link);
  return hit && { ...hit, results };
}
const NTH = { 3: "Trzeci", 4: "Czwarty", 5: "Piąty", 6: "Szósty", 7: "Siódmy", 8: "Ósmy", 9: "Dziewiąty", 10: "Dziesiąty" };

// Partia w trzech zdaniach: wykres szans z numerami, a pod nim zdania prowadzące do tych miejsc.
function storyHtml(r) {
  const story = storyOf(r), N = r.plies.length;
  if (!story.length) return "";
  const x = (n) => (n / N) * 100, y = (n) => 100 - winAt(r, n), line = Array.from({ length: N + 1 }, (_, n) => `${x(n).toFixed(1)},${y(n).toFixed(1)}`).join(" L");
  const at = new Map(); // zdania o tym samym ruchu mają wspólną kropkę
  story.forEach((s, i) => { if (s.ply) at.set(s.ply, [...(at.get(s.ply) || []), i + 1]); });
  return `<div class="rc-story"><div class="rc-graph" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="area" d="M0,100 L${line} L100,100z"/><path class="mid" d="M0,50H100"/><path class="line" d="M${line}"/></svg>${[...at].map(([n, l]) => `<i style="left:${Math.max(4, Math.min(96, x(n)))}%;top:${Math.max(20, Math.min(80, y(n)))}%">${l.join("·")}</i>`).join("")}</div>
    <ol>${story.map((s, i) => `<li><button type="button"${s.ply ? ` data-go="${s.ply}"` : " disabled"}><i>${i + 1}</i><span>${esc(s.text)}</span>${s.ply ? uiIcon("dalej", 16) : ""}</button></li>`).join("")}</ol></div>`;
}

// go(ruch) przechodzi do ruchu w analizie, train() zaczyna ćwiczenie błędów; alive() mówi, czy okno analizy jeszcze jest.
export async function openRecap(g, r, { go, train, watch, guess, share, alive, done }) {
  const note = g.shared ? null : recapNote(r, g.result, await pastAccuracy(g));
  if (!alive() || document.querySelector(".rc-back")) return;
  store.set(SEEN, JSON.stringify([g.link, ...seen().filter((x) => x !== g.link)].slice(0, 300)));

  const title = g.shared ? (g.result === "D" ? "Remis" : `Wygrał ${esc(g.result === "W" ? g.me : g.opp)}`) : { W: "Wygrana!", D: "Remis", L: "Porażka" }[g.result] || "Koniec partii";
  const how = g.reason ? tReason(g.reason).toLowerCase() : "";
  const acc = (label, v, cls) => `<div class="rc-acc ${cls}"><span>${esc(label)}</span><b>${typeof v === "number" ? v.toLocaleString("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "–"}</b><small>celność %</small></div>`;
  const rows = recapRows(r).map((x, i) => `<button type="button" class="rc-row" style="--i:${i}" data-go="${x.ply}"${x.ply ? "" : " disabled"} aria-label="${KIND[x.kind].short}: ${esc(g.shared ? g.me : "Ty")} ${x.me}, ${esc(g.opp)} ${x.opp}">
      <b class="${x.me ? "" : "zero"}">${x.me}</b><span>${badge(x.kind)} ${KIND[x.kind].short}</span><b class="${x.opp ? "" : "zero"}">${x.opp}</b></button>`).join("");
  const key = turningPoint(r.plies), kp = key ? r.plies[key - 1] : null;
  const quiz = g.shared ? 0 : quizOf(r).length, story = g.shared ? "" : storyHtml(r);
  const items = g.shared ? 0 : trainingItems(r).length;

  const root = document.createElement("div");
  root.className = "os-back rc-back";
  root.innerHTML = `<div class="os rc" role="dialog" aria-modal="true" aria-label="Podsumowanie partii" tabindex="-1">
    <header><h3 class="${g.shared ? "" : g.result}">${title}${how ? ` <small>${esc(how)}</small>` : ""}</h3><button type="button" class="os-close rc-share" aria-label="Udostępnij wynik" title="Udostępnij wynik">${uiIcon("udostepnij")}</button><button type="button" class="os-close" aria-label="Zamknij podsumowanie">${uiIcon("zamknij")}</button></header>
    <div class="rc-clock">${acc(g.shared ? g.me : "Ty", r.accuracy, "me")}${acc(g.opp || "Rywal", r.accuracyOpp, "opp")}</div>
    ${note && (!story || ["brilliant", "record", "comeback"].includes(note.code)) ? `<p class="rc-note">${noteText(note, r, g.result)}</p>` : ""}
    ${story}
    <div class="rc-two"><button type="button" class="rc-watch">${uiIcon("film", 20)} Obejrzyj partię</button>${quiz ? `<button type="button" class="rc-guess">${uiIcon("cel", 20)} Zgadnij ruch</button>` : ""}</div>
    <div class="rc-rows">${rows}</div>
    ${kp && !story ? `<button type="button" class="rc-key" data-go="${key}">${badge(kp.kind)}<span><small>Przełom partii</small><b>${esc(moveLabel(kp, key - 1))}</b> ${esc(g.shared ? (kp.mine ? g.me : g.opp) : kp.mine ? "Twój ruch" : "ruch rywala")}, −${Math.round(kp.drop)}% szans</span>${uiIcon("dalej")}</button>` : ""}
    <div class="rc-actions">${items ? `<button type="button" class="rc-train">${uiIcon("cel", 18)} Ćwicz błędy (${items})</button>` : ""}<button type="button" class="primary rc-start">Do analizy</button></div>
  </div>`;
  document.body.appendChild(root);
  const close = openLayer(() => { root.remove(); done(); });
  root.querySelector(".os").focus({ preventScroll: true });
  countUp(root, ".rc-acc b", 1200);
  if (!g.shared) habitAgain(g, r).then((x) => {
    if (!x || !root.isConnected) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "rc-habit";
    b.innerHTML = `<span><small>${NTH[x.n] ? `${NTH[x.n]} raz` : `${x.n}. raz`} to samo</small><b>${esc(x.habit.label)}</b></span>${uiIcon("dalej")}`;
    b.addEventListener("click", (e) => { e.stopPropagation(); openHabit(x.habit, x.results, { inGame: true }); });
    root.querySelector(".rc-two").before(b);
  }).catch(() => {});
  const ready = share(note?.ply || r.plies.length); // plansza na obrazku: najładniejszy ruch albo koniec partii
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  root.addEventListener("click", (e) => {
    if (e.target.closest(".rc-share")) return void ready.then((send) => send());
    if (e.target === root || e.target.closest(".os-close, .rc-start")) return close();
    if (e.target.closest(".rc-watch")) { close(); return watch(); }
    if (e.target.closest(".rc-guess")) { close(); return guess(); }
    if (e.target.closest(".rc-train")) { close(); return train(); }
    const b = e.target.closest("[data-go]");
    if (b) { close(); go(Number(b.dataset.go)); }
  });
}
