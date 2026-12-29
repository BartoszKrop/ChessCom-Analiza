// Ćwiczenie własnych błędów: wybór serii, zapis postępów, sprawdzanie innych ruchów. Ekran zadania jest w trainer.js.
import { badge, KIND, engine, whyFull } from "./analysis.js";
import { cacheGet, cacheSet } from "./api.js";
import { PROGRESS_KEY, posKey, record, progressStats, pickSeries, quietItems, mixQuiet } from "./progress.js";
import { createVerifier, applyVerified, verKey } from "./verify.js";
import { trainingItems, motifGroups, startTrainer } from "./trainer.js";
import { esc, uiIcon, plForm } from "./ui.js";

export const trainMark = (kind, cls = "") => ({ html: badge(kind, cls), name: KIND[kind].name, color: KIND[kind].color });
// Ćwiczenie błędów: ocena ruchu innego niż wskazany przez silnik i zapis postępów.
export async function checkAlt(x, fenAfter) {
  const eng = await engine(), sign = x.i % 2 === 0 ? 1 : -1;
  const e = await eng.evalFen(fenAfter, Math.max(12, Math.min(16, x.r.depth || 12)));
  const kind = eng.altKind(sign * x.r.evals[x.i], sign * e.white);
  return { ok: kind === "excellent", kind, reply: e.pv[0] || null, pv: e.pv };
}
// „Kontynuuj pozycję” po zadaniu: ocena dowolnej pozycji i własnego ruchu, tak samo jak w hipotezie w analizie.
export const explore = {
  look: async (fen) => (await engine()).evalFen(fen, 12),
  judge: async (before, after, move) => (await engine()).judgeAlt({ before, after, move, moverWhite: move.color === "w" }).kind,
};

let progressCache = null; // zapis trzymamy też w pamięci: działa bez IndexedDB i nie gubi szybkich zapisów
// Po wczytaniu kopii zapasowej postępy czytamy od nowa.
export function resetProgress() { progressCache = null; }
const loadProgress = async () => (progressCache ||= (await cacheGet(PROGRESS_KEY).catch(() => null)) || {});
// secs: ile trwało czyste rozwiązanie. Zwraca poprzedni czas tej pozycji (albo null).
export async function saveResult(x, clean, secs = null) {
  if (x.quiet) return null; // pozycje bez błędu nie liczą się do powtórek
  const prog = await loadProgress(), k = posKey(x);
  const before = prog[k]?.s ?? null;
  prog[k] = record(prog[k], clean, Date.now(), secs);
  await cacheSet(PROGRESS_KEY, prog);
  document.dispatchEvent(new Event("do-powtorki"));
  return before;
}

// Sprawdzanie błędów w tle: kolejka startuje sama, gdy jakiś ekran pyta o pozycje, których jeszcze nie sprawdzono.
const verifier = createVerifier({
  get: cacheGet, set: cacheSet,
  engine: async () => (await engine()).backgroundEngine(),
  paused: () => document.hidden || !!eng?.analysisRunning(),
  onDone: (left) => document.dispatchEvent(new CustomEvent("zweryfikowane", { detail: left })),
});
let eng = null;
// rs: [{ game, res }]. Zwraca pozycje gotowe do ćwiczenia i liczbę czekających na sprawdzenie (te trafiają do kolejki).
export async function readyItems(rs) {
  const items = [], jobs = [];
  let pending = 0;
  for (const { game, res } of rs) {
    const all = trainingItems(res).map((x) => ({ ...x, r: res, g: game, flip: game.color === "b" }));
    if (!all.length) continue;
    if (!game.link || verifier.broken) { items.push(...all); continue; }
    eng ||= await engine();
    const out = applyVerified(eng, res, all, await cacheGet(verKey(game.link)).catch(() => null));
    items.push(...out.items);
    pending += out.pending.length;
    jobs.push(...out.pending.map((x) => ({ link: game.link, i: x.i, drop: x.p.drop, fen: res.fens[x.i], after: res.fens[x.i + 1] })));
  }
  verifier.add(jobs);
  return { items, pending };
}
export const checkingText = (n) => `Sprawdzam w tle jeszcze ${n} ${plForm(n, "pozycję", "pozycje", "pozycji")}`;

// Ile pozycji z tych analiz czeka dziś na przećwiczenie (licznik na zakładce „Wnioski”).
export async function dueCount(rs) {
  const { items } = await readyItems(rs);
  return progressStats(items, await loadProgress()).todo;
}

// Ćwiczenie błędów ze wszystkich partii naraz (np. z miesiąca), seriami. Pozycje dochodzą w miarę sprawdzania w tle.
export async function trainAllBox(out, rs, title = "") {
  if (!rs.some(({ res }) => trainingItems(res).length)) return;
  const box = document.createElement("div");
  box.className = title ? "train-box card" : "train-box";
  const head = title ? `<h3>${esc(title)}</h3>` : "";
  out.appendChild(box);
  const prog = await loadProgress();
  const quiet = rs.flatMap(({ game, res }) => quietItems(res).map((x) => ({ ...x, r: res, g: game, flip: game.color === "b" })));
  let every = [], groups = [], items = [], motif = "", pending = 0;
  const load = async () => {
    const got = await readyItems(rs);
    every = got.items;
    pending = got.pending;
    groups = motifGroups(every);
    const group = groups.find((x) => x.key === motif);
    if (!group) motif = "";
    items = group?.items || every;
  };
  const idle = () => {
    const { todo, known } = progressStats(items, prog);
    const chips = groups.length ? `<div class="recent bf-bar">${title ? "" : `<span class="recent-title">Ćwicz:</span>`}${[{ key: "", label: "Wszystko", items: every }, ...groups].map((x) => `<button type="button" data-m="${x.key}" class="${x.key === motif ? "on" : ""}" aria-pressed="${x.key === motif}">${esc(x.label)} ${x.items.length}</button>`).join("")}</div>` : "";
    const wait = pending ? `<div class="info small train-wait">${checkingText(pending)}. Pojawią się tu same.</div>` : "";
    box.innerHTML = !items.length ? `${head}${wait || `<div class="info small">Głębsze liczenie nie potwierdziło żadnego błędu do ćwiczenia.</div>`}` : `${head}${chips}<button type="button" class="primary train-all">${uiIcon("cel", 18)} ${todo ? motif ? "Ćwicz ten motyw" : title ? "Zacznij serię" : "Ćwicz błędy z tych partii" : "Ćwicz jeszcze raz"}</button>
      <div class="info small">${todo ? `Do przećwiczenia: ${todo}` : "Na dziś wszystko przećwiczone"} · umiesz: ${known} z ${items.length}. Rozwiązane pozycje wracają po kilku dniach.</div>${wait}`;
    box.querySelector(".train-all")?.addEventListener("click", series);
    box.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
      motif = b.dataset.m;
      items = groups.find((x) => x.key === motif)?.items || every;
      idle();
    }));
  };
  const series = () => {
    startTrainer(mixQuiet(pickSeries(items, prog), motif ? [] : quiet), {
      many: true, explain: whyFull, mark: trainMark, check: checkAlt, explore, onResult: saveResult, onExit: idle, onNext: series, hasNext: () => progressStats(items, prog).todo > 0,
    });
  };
  // Nowe sprawdzone pozycje: odświeżamy przycisk, dopóki pudełko jest na stronie.
  let timer = 0;
  const refresh = () => {
    if (!box.isConnected) return document.removeEventListener("zweryfikowane", refresh);
    clearTimeout(timer);
    timer = setTimeout(() => load().then(idle).catch(() => {}), 500);
  };
  document.addEventListener("zweryfikowane", refresh);
  await load();
  idle();
}
