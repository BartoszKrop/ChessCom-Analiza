// Ekran nie gaśnie, dopóki trwa analiza (telefon wygaszony w trakcie wstrzymuje liczenie).
// Użycie: const release = keepAwake(); … release();
let users = 0, lock = null;

async function acquire() {
  if (!users || lock || document.visibilityState !== "visible") return;
  try {
    const l = await navigator.wakeLock?.request("screen");
    if (!l) return;
    if (!users || lock) { l.release().catch(() => {}); return; } // analiza skończyła się, zanim przyszła zgoda
    lock = l;
    l.addEventListener("release", () => { if (lock === l) lock = null; });
  } catch { /* brak wsparcia albo tryb oszczędzania energii */ }
}
// System zwalnia blokadę przy przejściu do innej aplikacji: po powrocie prosimy o nią znowu.
if (typeof document !== "undefined") document.addEventListener("visibilitychange", acquire);

export function keepAwake() {
  let on = true;
  users++;
  acquire();
  return () => {
    if (!on) return;
    on = false;
    if (--users === 0) { lock?.release().catch(() => {}); lock = null; }
  };
}
