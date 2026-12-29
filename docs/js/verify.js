// Sprawdzanie błędów w tle: zanim pozycja trafi do ćwiczeń, silnik liczy ją głębiej. Analizy (i celności) nie ruszamy,
// wynik leży osobno pod „ver|link”: { półruch: { b, a, best, pv } } (oceny białych przed i po ruchu, najlepszy ruch).
// Bez DOM i bez ciężkich importów: moduł silnika (eng) i pamięć dostaje z zewnątrz.
export const VERIFY_DEPTH = 18;
export const verKey = (link) => `ver|${link}`;

// Czy głębsze liczenie potwierdza błąd: zagrany ruch nadal nie jest najlepszy i nadal wyraźnie traci.
export function confirms(eng, res, i, v) {
  const sign = i % 2 === 0 ? 1 : -1, p = res.plies[i];
  if (v.best === p.lan) return false;
  const before = sign * v.b, after = sign * v.a;
  if (p.kind === "mate") return before >= eng.MATE_CP - 500 && after < eng.MATE_CP - 500;
  const { drop, cpLoss } = eng.moveLoss(before, after, false);
  return ["mistake", "blunder"].includes(eng.classify(drop, cpLoss));
}

// Z pozycji do ćwiczenia (items z trainingItems) zostają potwierdzone, już z ruchem i linią z głębszego liczenia.
// pending: jeszcze niesprawdzone. Analiza liczona co najmniej na VERIFY_DEPTH nie wymaga sprawdzania.
export function applyVerified(eng, res, items, saved) {
  if (res.depth >= VERIFY_DEPTH) return { res, items, pending: [] };
  const out = { ...res, best: res.best.slice(), evals: res.evals.slice(), plies: res.plies.slice() };
  const ready = [], pending = [];
  for (const x of items) {
    const v = saved?.[x.i];
    if (!v) { pending.push(x); continue; }
    if (!v.best || !v.pv?.length || !confirms(eng, res, x.i, v)) continue;
    const p = { ...res.plies[x.i], bestSan: v.pv[0], line: v.pv };
    if (p.bestSan !== res.plies[x.i].bestSan) {
      const sign = x.i % 2 === 0 ? 1 : -1;
      p.why = eng.explainMove({ fenBefore: res.fens[x.i], san: p.san, bestLine: v.pv, afterLine: res.raw?.pv?.[x.i + 1] || [], evalBefore: sign * v.b, evalAfter: sign * v.a, moverWhite: sign === 1 });
    }
    out.best[x.i] = v.best;
    out.evals[x.i] = v.b;
    out.plies[x.i] = p;
    ready.push({ ...x, p });
  }
  return { res: out, items: ready.map((x) => ({ ...x, r: out })), pending };
}

// Kolejka: najpoważniejsze błędy najpierw, po jednej pozycji. engine() uruchamia osobny silnik (żeby nie blokować
// analizy ani „Zagraj inaczej”) i jest zamykany, gdy kolejka się skończy. paused(): karta w tle albo trwa analiza.
export function createVerifier({ get, set, engine, paused = () => false, onDone = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const jobs = new Map();
  let running = null, broken = false;
  async function run() {
    let eng = null;
    try {
      while (jobs.size) {
        if (paused()) { await wait(2000); continue; }
        eng ||= await engine();
        let key = null, job = null;
        for (const [k, j] of jobs) if (!job || j.drop > job.drop) { key = k; job = j; }
        const before = await eng.evalFen(job.fen, VERIFY_DEPTH), after = await eng.evalFen(job.after, VERIFY_DEPTH);
        const saved = (await get(verKey(job.link))) || {};
        saved[job.i] = { b: before.white, a: after.white, best: before.best, pv: before.pv };
        await set(verKey(job.link), saved);
        jobs.delete(key);
        onDone(jobs.size);
      }
    } catch {
      broken = true; // bez silnika albo pamięci w tle nie chowamy ćwiczeń na zawsze
      jobs.clear();
      onDone(0);
    } finally {
      eng?.end();
      running = null;
    }
  }
  return {
    add(list) {
      if (broken) return;
      for (const j of list) jobs.set(`${j.link}|${j.i}`, j);
      if (jobs.size && !running) running = run();
    },
    idle: () => running || Promise.resolve(),
    get size() { return jobs.size; },
    get broken() { return broken; },
  };
}
