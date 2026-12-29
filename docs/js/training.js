// Ćwiczenie własnych błędów: wybór serii, zapis postępów, sprawdzanie innych ruchów. Ekran zadania jest w trainer.js.
import { badge, KIND, engine, whyFull } from "./analysis.js";
import { cacheGet, cacheSet } from "./api.js";
import { PROGRESS_KEY, posKey, record, progressStats, pickSeries } from "./progress.js";
import { trainingItems, motifGroups, startTrainer } from "./trainer.js";
import { esc, uiIcon } from "./ui.js";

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
export async function saveResult(x, clean) {
  const prog = await loadProgress(), k = posKey(x);
  prog[k] = record(prog[k], clean);
  await cacheSet(PROGRESS_KEY, prog);
  document.dispatchEvent(new Event("do-powtorki"));
}

// Ile pozycji z tych analiz czeka dziś na przećwiczenie (licznik na zakładce „Wnioski”).
export async function dueCount(rs) {
  const items = rs.flatMap(({ game, res }) => trainingItems(res).map((x) => ({ ...x, g: game })));
  return progressStats(items, await loadProgress()).todo;
}

// Ćwiczenie błędów ze wszystkich partii naraz (np. z miesiąca), seriami.
export async function trainAllBox(out, rs, title = "") {
  const every = rs.flatMap(({ game, res }) => trainingItems(res).map((x) => ({ ...x, r: res, g: game, flip: game.color === "b" })));
  if (!every.length) return;
  const groups = motifGroups(every);
  let items = every, motif = "";
  const box = document.createElement("div");
  box.className = title ? "train-box card" : "train-box";
  const head = title ? `<h3>${esc(title)}</h3>` : "";
  out.appendChild(box);
  const prog = await loadProgress();
  const idle = () => {
    const { todo, known } = progressStats(items, prog);
    const chips = groups.length ? `<div class="recent bf-bar">${title ? "" : `<span class="recent-title">Ćwicz:</span>`}${[{ key: "", label: "Wszystko", items: every }, ...groups].map((x) => `<button type="button" data-m="${x.key}" class="${x.key === motif ? "on" : ""}" aria-pressed="${x.key === motif}">${esc(x.label)} ${x.items.length}</button>`).join("")}</div>` : "";
    box.innerHTML = `${head}${chips}<button type="button" class="primary train-all">${uiIcon("cel", 18)} ${todo ? motif ? "Ćwicz ten motyw" : title ? "Zacznij serię" : "Ćwicz błędy z tych partii" : "Ćwicz jeszcze raz"}</button>
      <div class="info small">${todo ? `Do przećwiczenia: ${todo}` : "Na dziś wszystko przećwiczone"} · umiesz: ${known} z ${items.length}. Rozwiązane pozycje wracają po kilku dniach.</div>`;
    box.querySelector(".train-all").addEventListener("click", series);
    box.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
      motif = b.dataset.m;
      items = groups.find((x) => x.key === motif)?.items || every;
      idle();
    }));
  };
  const series = () => {
    startTrainer(pickSeries(items, prog), {
      many: true, explain: whyFull, mark: trainMark, check: checkAlt, explore, onResult: saveResult, onExit: idle, onNext: series, hasNext: () => progressStats(items, prog).todo > 0,
    });
  };
  idle();
}
