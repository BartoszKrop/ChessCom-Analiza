// Analiza jednej partii Stockfishem w Node (ten sam silnik i te same zasady oceny co na stronie).
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { Chess } from "../../docs/vendor/chess.js";
import { sanMoves } from "../../docs/js/parse.js";
import { buildResult, evalToCp, uciToSan, MATE_CP } from "../../docs/js/engine.js";

const FILE = fileURLToPath(new URL("../../docs/vendor/stockfish/stockfish-18-lite-single.js", import.meta.url));

export function startEngine() {
  const proc = spawn(process.execPath, [FILE], { stdio: ["pipe", "pipe", "ignore"] });
  const lines = createInterface({ input: proc.stdout });
  let on = null;
  lines.on("line", (l) => on?.(l));
  const failed = new Promise((_, reject) => { proc.on("error", reject); proc.on("exit", (c) => reject(new Error(`Silnik zakończył pracę (${c})`))); });
  failed.catch(() => {});
  const ask = (cmds, until) => Promise.race([failed, new Promise((resolve) => {
    const got = [];
    on = (l) => { got.push(l); if (l.startsWith(until)) { on = null; resolve(got); } };
    for (const c of cmds) proc.stdin.write(`${c}\n`);
  })]);
  return { ask, stop: () => proc.kill() };
}

// Ocena pozycji: do 2 najlepszych linii, z perspektywy strony na ruchu.
export async function evaluate(eng, fen, depth, multipv = 2) {
  const out = await eng.ask([`setoption name MultiPV value ${multipv}`, `position fen ${fen}`, `go depth ${depth}`], "bestmove");
  const all = {};
  for (const l of out) {
    const m = l.match(/ score (cp|mate) (-?\d+)/);
    if (!l.startsWith("info") || !m || /(lower|upper)bound/.test(l)) continue;
    const pv = (l.match(/ pv (.+)$/)?.[1] || "").split(" ").filter(Boolean).slice(0, 6);
    all[Number(l.match(/ multipv (\d+)/)?.[1] || 1)] = { cp: m[1] === "cp" ? Number(m[2]) : null, mate: m[1] === "mate" ? Number(m[2]) : null, pv };
  }
  return { ...(all[1] || { cp: 0, mate: null, pv: [] }), best: out.at(-1).split(" ")[1], second: all[2] || null, all };
}

export async function analyzeGame(game, depth = 12) {
  const eng = startEngine();
  try {
    await eng.ask(["uci"], "uciok");
    await eng.ask(["setoption name Hash value 64", "isready"], "readyok");
    const chess = new Chess(), evals = [], best = [], pv = [], second = [];
    const step = async () => {
      const fen = chess.fen(), sign = chess.turn() === "w" ? 1 : -1;
      if (chess.isGameOver()) { // także trzykrotne powtórzenie
        evals.push(chess.isCheckmate() ? -sign * MATE_CP : 0); best.push(null); pv.push([]); second.push(null);
        return;
      }
      const e = await evaluate(eng, fen, depth);
      evals.push(sign * evalToCp(e));
      best.push(e.best && e.best !== "(none)" ? e.best : null);
      pv.push(uciToSan(fen, e.pv.length ? e.pv : e.best ? [e.best] : []));
      second.push(e.second ? evalToCp(e.second) : null);
    };
    await step();
    for (const san of sanMoves(game.pgn, 1000)) { try { chess.move(san); } catch { break; } await step(); }
    return buildResult(game, { evals, best, pv, second }, depth);
  } finally { eng.stop(); }
}
