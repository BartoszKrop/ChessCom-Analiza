// Treść powiadomienia: celność i najważniejszy moment partii.
import { decisiveError } from "../../docs/js/insights.js";

const MARK = { blunder: "??", mistake: "?", miss: "?", mate: "??" };
export function gameNote(game, res) {
  if (res.plies.filter((p) => p.mine).length < 5) return "";
  const out = [`Celność ${Math.round(res.accuracy)}%, rywal ${Math.round(res.accuracyOpp)}%.`];
  const at = decisiveError(game, res), p = res.plies[at];
  const move = p && `${p.san}${MARK[p.kind]}${p.bestSan ? ` zamiast ${p.bestSan}` : ""}`;
  if (game.result === "L" && p) out.push(`Partia uciekła w ${p.no}. ruchu: ${move}.`);
  else if (p) {
    const worst = res.plies.filter((x) => x.mine && MARK[x.kind]).sort((a, b) => b.drop - a.drop)[0];
    out.push(`Największy błąd: ${worst.no}. ${worst.san}${worst.bestSan ? ` zamiast ${worst.bestSan}` : ""}.`);
  } else out.push("Bez poważnych błędów.");
  return out.join(" ");
}
