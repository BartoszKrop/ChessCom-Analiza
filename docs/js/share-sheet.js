// Okno „Udostępnij”: link do partii, link do filmu i film jako plik wideo.
import { state, toast, uiIcon } from "./ui.js";
import { openLayer } from "./layers.js";
import { keepAwake } from "./awake.js";
import { encodeShare, encodeFilm, shortShare, plainNick, SHARE_PREFIX, FILM_PREFIX } from "./share.js";
import { clipOf } from "./replay-data.js";
import { filmSupported, makeFilm } from "./film.js";

// Link otwiera u odbiorcy samą tę partię na tym ruchu (patrz share.js).
const page = () => `${location.origin}${location.pathname}`;
export const myNick = (g) => plainNick(g.shared ? g.me : g.account || state.data?.name);
export const shareUrl = async (g, ply) => page() + (shortShare(g, myNick(g), ply) || SHARE_PREFIX + await encodeShare(g, myNick(g), ply));
const filmUrl = async (g, r) => page() + FILM_PREFIX + await encodeFilm(g, myNick(g), r);

export async function send(data, url) {
  try {
    if (navigator.share) return await navigator.share(data);
  } catch (e) { if (e.name === "AbortError") return; }
  if (!url) return toast("Ta przeglądarka nie umie wysłać pliku. Zapisz go i wyślij sam.");
  try { await navigator.clipboard.writeText(url); toast("Link skopiowany"); }
  catch { toast("Nie udało się skopiować linku."); }
}

// ply: ruch, na którym otworzy się link do partii; info: podpisy do filmu (nicki, debiut, wynik).
export function openShareSheet(g, r, { ply = 0, info, done = () => {} }) {
  if (document.querySelector(".sh-back")) return;
  const who = `${myNick(g)} – ${g.opp}`;
  // Linki liczymy od razu: iPhone pozwala udostępniać tylko tuż po stuknięciu.
  const links = { game: shareUrl(g, ply), film: filmUrl(g, r) };
  Object.values(links).forEach((p) => p.catch(() => {}));
  const row = (k, icon, title, sub) => `<button type="button" class="sh-row" data-sh="${k}">${uiIcon(icon, 24)}<span><b>${title}</b><small>${sub}</small></span></button>`;
  const root = document.createElement("div");
  root.className = "os-back sh-back";
  root.innerHTML = `<div class="os sh" role="dialog" aria-modal="true" aria-label="Udostępnij partię" tabindex="-1">
    <header><h3>Udostępnij partię</h3><button type="button" class="os-close" data-sh="close" aria-label="Zamknij">${uiIcon("zamknij")}</button></header>
    ${row("film", "film", "Link do filmu", "Film odpala się od razu po wejściu")}
    ${row("file", "pobierz", "Film jako plik", "Wideo do wysłania na czacie albo zapisania")}
    ${row("game", "udostepnij", "Link do analizy", ply ? `Otwiera się na ruchu ${Math.ceil(ply / 2)}` : "Partia do przeklikania ruch po ruchu")}
    <div class="sh-make hidden" role="status"><div class="progress"><div class="bar"></div><span></span></div><div class="sh-ready hidden"><button type="button" data-sh="send" class="primary">${uiIcon("udostepnij", 18)} Wyślij</button><button type="button" data-sh="save">${uiIcon("pobierz", 18)} Zapisz</button></div></div>
  </div>`;
  document.body.append(root);
  const q = (s) => root.querySelector(s), stop = new AbortController();
  let file = null, busy = false;
  const close = openLayer(() => { stop.abort(); root.remove(); done(); });

  async function make() {
    if (busy || file) return;
    busy = true;
    q(".sh-make").classList.remove("hidden");
    const label = q(".progress span"), release = keepAwake();
    label.textContent = "Przygotowuję film…";
    try {
      if (!await filmSupported()) throw new Error("brak");
      file = await makeFilm(clipOf(g, r), info, { signal: stop.signal, onProgress: (p) => { q(".bar").style.width = `${p * 100}%`; label.textContent = `Robię film: ${Math.round(p * 100)}%`; } });
      q(".progress").classList.add("hidden");
      q(".sh-ready").classList.remove("hidden");
      q('[data-sh="send"]').classList.toggle("hidden", !navigator.canShare?.({ files: [file] }));
      q('[data-sh="file"] small').textContent = `Gotowy, ${(file.size / 1048576).toFixed(1).replace(".", ",")} MB`;
      q(".sh-ready button:not(.hidden)").focus({ preventScroll: true });
    } catch (e) {
      if (e.name === "AbortError") return;
      q(".sh-make").classList.add("hidden");
      toast(e.message === "brak" ? "Ta przeglądarka nie umie zrobić pliku wideo. Wyślij link do filmu." : "Nie udało się zrobić filmu. Spróbuj jeszcze raz albo wyślij link.");
    } finally { busy = false; release(); }
  }
  root.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") close(); });
  root.addEventListener("click", async (e) => {
    e.stopPropagation();
    const k = e.target === root ? "close" : e.target.closest("[data-sh]")?.dataset.sh;
    if (k === "close") close();
    else if (k === "file") make();
    else if (k === "film" || k === "game") {
      const url = await links[k].catch(() => "");
      if (!url) return toast("Nie udało się przygotować linku.");
      await send({ title: who, text: k === "film" ? `Obejrzyj partię ${who}:` : ply ? `${who}, ruch ${Math.ceil(ply / 2)}. Zobacz na planszy:` : `Partia ${who}:`, url }, url);
    } else if (k === "send") send({ files: [file], title: who });
    else if (k === "save") {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
  });
  q(".os").focus({ preventScroll: true });
}
