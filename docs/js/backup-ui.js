// Kopia zapasowa w stopce i przypomnienie o niej. Format pliku jest w backup.js.
import { cacheCount, cacheEntries, cacheGet, cacheSet } from "./api.js";
import { analysisKey } from "./rules.js";
import { store, favSet, toast, $, FAV_KEY, state } from "./ui.js";
import { makeBackup, mergeBackup } from "./backup.js";
import { PROGRESS_KEY } from "./progress.js";
import { resetProgress } from "./training.js";
import { renderTab, dropTabs } from "./shell.js";

const BACKUP_KEY = "backupState"; // { n: liczba analiz w ostatniej kopii, at: kiedy ją zrobiono albo odłożono }
const BACKUP_NEW = 20, BACKUP_DAYS = 14;
async function saveBackup() {
    const count = await cacheCount(analysisKey(""));
    const done = () => { store.set(BACKUP_KEY, JSON.stringify({ n: count, at: Date.now() })); document.querySelectorAll(".bk-remind").forEach((x) => x.remove()); };
    const data = makeBackup([...favSet()], await cacheEntries(analysisKey("")), (await cacheGet(PROGRESS_KEY)) || {});
    const n = Object.keys(data.analyses).length;
    const file = new File([JSON.stringify(data)], `chessstats-kopia-${new Date().toISOString().slice(0, 10)}.json`, { type: "application/json" });
    // Na telefonie (zwłaszcza w aplikacji z ekranu głównego) okno udostępniania działa pewniej niż pobieranie.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); done(); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    done();
    toast(`Zapisano kopię: analizy ${n}, ulubione ${data.favorites.length}.`);
}

// Przypomnienie we Wnioskach: gdy od ostatniej kopii przybyło sporo analiz.
export async function backupReminder(el) {
  let last = {};
  try { last = JSON.parse(store.get(BACKUP_KEY, "{}")) || {}; } catch { /* uszkodzony zapis */ }
  const n = await cacheCount(analysisKey(""));
  if (n - (last.n || 0) < BACKUP_NEW || Date.now() - (last.at || 0) < BACKUP_DAYS * 86400000 || !el.isConnected) return;
  el.innerHTML = `<div class="info bk-remind">Analizy bez kopii zapasowej: ${n - (last.n || 0)}. Przeglądarka może kiedyś usunąć zapisane dane.
    <div class="tr-btns"><button type="button" data-bk="save">Zapisz kopię</button><button type="button" data-bk="later" class="link-btn">Nie teraz</button></div></div>`;
  el.querySelector("[data-bk=save]").addEventListener("click", saveBackup);
  el.querySelector("[data-bk=later]").addEventListener("click", () => { store.set(BACKUP_KEY, JSON.stringify({ n: last.n || 0, at: Date.now() })); el.innerHTML = ""; });
}

export function initBackup() {
  $("#bk-save").addEventListener("click", saveBackup);
  $("#bk-load").addEventListener("click", () => $("#bk-file").click());
  $("#bk-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const r = await mergeBackup(JSON.parse(await f.text()), { favorites: [...favSet()], get: cacheGet, set: cacheSet });
      resetProgress();
      store.set(FAV_KEY, JSON.stringify(r.favorites));
      toast(`Wczytano kopię: nowe analizy ${r.added}, nowe ulubione ${r.newFavorites}.`);
      if (state.data) { dropTabs(); renderTab(); }
    } catch (err) {
      toast(err instanceof SyntaxError ? "Nie udało się odczytać pliku." : err.message);
    }
  });
}
