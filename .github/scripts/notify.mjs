// Sprawdza, czy na Chess.com skończyła się nowa partia gracza; jeśli tak, wysyła push przez ntfy.sh.
// Ostatnio widzianą partię trzyma plik state/last.txt (przenoszony między uruchomieniami przez actions/cache).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { analyzeGame } from "./engine-node.mjs";
import { gameNote } from "./note.mjs";
import { parseChesscomGame } from "../../docs/js/parse.js";

const user = (process.env.CHESS_USER || "Kropek76").toLowerCase();
const topic = process.env.NTFY_TOPIC;
const site = process.env.SITE_URL || "https://bartoszkrop.github.io/ChessCom-Analiza/";
const STATE = "state/last.txt";
if (!topic) { console.error("Brak sekretu NTFY_TOPIC"); process.exit(1); }

const get = async (url) => {
  const r = await fetch(url, { headers: { "User-Agent": "chesscom-analiza-notify" } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};

// Ostatnia zakończona partia z bieżącego (albo poprzedniego) miesiąca.
const now = new Date();
let latest = null;
for (let back = 0; back < 3 && !latest; back++) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  const data = await get(`https://api.chess.com/pub/player/${user}/games/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  const games = (data?.games || []).filter((g) => g.end_time).sort((a, b) => a.end_time - b.end_time);
  latest = games.at(-1) || null;
}
if (!latest) { console.log("Brak partii."); process.exit(0); }

const prev = existsSync(STATE) ? Number(readFileSync(STATE, "utf8")) : null;
mkdirSync("state", { recursive: true });
writeFileSync(STATE, String(latest.end_time));
if (prev === null) { console.log("Pierwsze uruchomienie: zapamiętuję ostatnią partię, bez powiadomienia."); process.exit(0); }
if (latest.end_time <= prev) { console.log("Brak nowych partii."); process.exit(0); }

const white = latest.white.username.toLowerCase() === user;
const me = white ? latest.white : latest.black, opp = white ? latest.black : latest.white;
const res = me.result === "win" ? "Wygrana" : ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"].includes(me.result) ? "Remis" : "Przegrana";
// Krótka analiza do treści powiadomienia. Gdy się nie uda albo potrwa za długo, wysyłamy sam wynik.
let note = "";
try {
  const game = parseChesscomGame(latest, user, user);
  const limit = new Promise((_, no) => setTimeout(() => no(new Error("za długo")), 150000).unref());
  if (game) note = gameNote(game, await Promise.race([analyzeGame(game, 12), limit]));
} catch (e) { console.log(`Bez analizy: ${e.message}`); }

const click = `${site}?user=${encodeURIComponent(process.env.CHESS_USER || "Kropek76")}&platform=Chess.com&latest=1`;
const r = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
  method: "POST",
  headers: { Title: "Partia zakonczona", Click: click, Tags: "chess_pawn" },
  body: `${res} z ${opp.username} (${latest.time_class}). ${note || "Dotknij, żeby zobaczyć analizę."}`,
});
if (!r.ok) throw new Error(`ntfy: ${r.status}`);
console.log("Wysłano powiadomienie.");
process.exit(0); // analiza po przekroczeniu czasu mogłaby jeszcze trzymać proces
