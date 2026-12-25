// Kopia zapasowa: ulubione partie i analizy Stockfisha do pliku i z powrotem (np. przeniesienie z telefonu na komputer).
import { analysisKey } from "./rules.js?v=151";
import { PROGRESS_KEY, mergeProgress } from "./progress.js?v=151";

const PREFIX = analysisKey("");

export const makeBackup = (favorites, entries, trainer = {}) => ({ app: "chessstats", version: 1, favorites, analyses: Object.fromEntries(entries.filter(([, v]) => v?.plies)), trainer });

// Łączy kopię z tym, co już jest: ulubione sumujemy, z dwóch analiz tej samej partii zostaje głębsza.
export async function mergeBackup(data, { favorites, get, set }) {
  if (data?.app !== "chessstats" || !Array.isArray(data.favorites) || typeof data.analyses !== "object") throw new Error("To nie jest plik kopii ChessStats.");
  let added = 0;
  for (const [k, v] of Object.entries(data.analyses || {})) {
    if (!k.startsWith(PREFIX) || !Array.isArray(v?.plies)) continue;
    const old = await get(k);
    if (old && (old.depth || 0) >= (v.depth || 0)) continue;
    await set(k, v);
    added++;
  }
  if (data.trainer && typeof data.trainer === "object") await set(PROGRESS_KEY, mergeProgress(await get(PROGRESS_KEY), data.trainer));
  const favs = [...new Set([...favorites, ...data.favorites.filter((x) => typeof x === "string")])];
  return { favorites: favs, added, newFavorites: favs.length - favorites.length };
}
