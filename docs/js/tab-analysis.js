// Zakładka „Analiza”: lista partii z filtrami.
import { isGameOpen, level, fresh, openAccess } from "./access-view.js";
import { state, uiIcon, esc, favBtn, MODE_ICON, favSet, toggleFav, isFav } from "./ui.js";
import { tOpening } from "./i18n.js";
import { MODES } from "./parse.js";
import { ownMarks, KIND, savedAnalysis, markSf, openSfPanel } from "./analysis.js";
import { batchBox } from "./batch.js";
import { openOppSheet } from "./opp-sheet.js";

// Stan listy (szukany rywal, filtry, doczytane strony) przeżywa przerysowanie, np. po dociągnięciu nowych partii.
const memory = new Map(); // „widok|gracz|konto” -> { opp, mode, grp, res, day, an, open, shown, only, label, color }
const FIELDS = { opp: "#a-opp", mode: "#a-mode", grp: "#a-group", res: "#a-res", day: "#a-day", an: "#a-an" };

const movesText = (n) => `${n} ${n === 1 ? "ruch" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "ruchy" : "ruchów"}`;

// Wybór jednym stuknięciem: rząd przycisków, a wartość siedzi w ukrytym polu, tak samo jak przy listach.
const seg = (id, label, options, hidden = false) => `<div class="gp-seg${hidden ? " hidden" : ""}" role="group" aria-label="${label}"><span>${label}</span><input type="hidden" id="${id}" value="">
      <div class="f-seg">${options.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div></div>`;

export function tabAnalysis(el, games) {
  const $ = (s) => el.querySelector(s); // ta sama lista bywa też w schowanej zakładce, więc szukamy tylko u siebie
  const key = `${state.view}|${state.data.name}|${games[0]?.account || ""}`;
  const old = state.anaPreset ? null : memory.get(key); // przejście z drzewka albo wniosków zaczyna od nowa
  const preset = state.anaPreset || (old ? { color: old.color, label: old.label } : {});
  state.anaPreset = null;
  const groups = [...new Set(games.map((g) => g.group))].sort((a, b) => tOpening(a, state.opLang).localeCompare(tOpening(b, state.opLang)));
  // Tryby, w których są partie; przy jednym nie ma czego wybierać.
  const modes = MODES.filter((m) => games.some((g) => g.mode === m));
  el.insertAdjacentHTML("beforeend", `<div class="game-pick">
    <label class="gp-opp"><span>Rywal</span> <input id="a-opp" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Szukaj rywala"></label>
    <button type="button" id="a-filt" class="gp-toggle" aria-expanded="false" aria-controls="a-more-filters" aria-label="Filtry partii" title="Filtry partii">${uiIcon("filter")}<b class="hidden"></b></button>
    <div class="gp-more" id="a-more-filters">
    ${seg("a-mode", "Tryb gry", [["", "Każdy"], ...modes.map((m) => [m, `${MODE_ICON[m]}<span>${m}</span>`])], modes.length < 2)}
    ${seg("a-res", "Wynik", [["", "Każdy"], ["W", "Wygrane"], ["D", "Remisy"], ["L", "Porażki"]])}
    <label>Debiut <select id="a-group"><option value="">Wszystkie</option>${groups.map((g) => `<option value="${esc(g)}">${esc(tOpening(g, state.opLang))}</option>`).join("")}</select></label>
    <label>Dzień <input type="date" id="a-day"></label>
    <label title="Filtr działa na partiach już przeanalizowanych Stockfishem (zapisanych w przeglądarce)">Analiza <select id="a-an"><option value="">Wszystkie</option><option value="fav">★ Ulubione</option><option value="any">Przeanalizowane</option><option value="brilliant">${ownMarks() ? KIND.brilliant.name : "Z ruchem !!"}</option><option value="great">${ownMarks() ? KIND.great.name : "Z ruchem !"}</option><option value="blunder">${ownMarks() ? KIND.blunder.name : "Z poważnym błędem ??"}</option></select></label>
  </div></div>
  <div class="gp-count"><span id="a-count" class="muted"></span><button type="button" id="a-clear" class="link-btn hidden">Wyczyść filtry</button></div>
  <div id="a-list" class="game-list"></div>
  <button id="a-more" class="more hidden">Pokaż więcej</button>`);
  if (["probka", "cudzy"].includes(level())) {
    const other = level() === "cudzy";
    el.insertAdjacentHTML("afterbegin", `<div class="acc-note"><b>${fresh() ? "Przypisz swój nick:" : other ? "Inny profil:" : "Darmowa próbka:"}</b> ${fresh() ? "pełna analiza jest dla Twojego profilu." : "jedna partia, ostatnia."} <button type="button" class="link-btn acc-chip-like">${other ? "To mój nick" : "Co jest w pełnej?"}</button></div>`);
    $(".acc-chip-like").addEventListener("click", () => openAccess());
  } else batchBox(el, () => list);
  if (preset.group) $("#a-group").value = preset.group;
  if (preset.opp) $("#a-opp").value = preset.opp;

  const PAGE = 25;
  let list = [], shown = 0;
  let only = preset.games || (old?.only ? new Set(games.filter((g) => old.only.has(g.link))) : null); // partie z wybranej pozycji w drzewku debiutów
  if (old) {
    for (const [k, sel] of Object.entries(FIELDS)) $(sel).value = old[k];
    $("#a-more-filters").classList.toggle("open", old.open);
    $("#a-filt").setAttribute("aria-expanded", String(old.open));
  }
  let restore = old?.shown || 0;
  const remember = () => memory.set(key, {
    ...Object.fromEntries(Object.entries(FIELDS).map(([k, sel]) => [k, $(sel).value])),
    open: $("#a-more-filters").classList.contains("open"), shown, only: only && new Set([...only].map((g) => g.link)), label: preset.label, color: preset.color,
  });
  const card = (g, i) => {
    const res = { W: ["Wygrana", "win", "✓"], D: ["Remis", "draw", "="], L: ["Porażka", "loss", "✕"] }[g.result];
    const year = g.day.slice(0, 4) === String(new Date().getFullYear()) ? "" : `.${g.day.slice(2, 4)}`; // rok tylko przy starszych partiach
    const date = `${g.day.slice(8, 10)}.${g.day.slice(5, 7)}${year}`, hour = `${String(g.hour).padStart(2, "0")}:${String(g.date.getMinutes()).padStart(2, "0")}`;
    const fresh = state.freshLinks.has(g.link);
    return `<div class="game-card ${res[1]}${fresh ? " fresh" : ""}${state.freshIn.has(g.link) ? " in" : ""}" data-i="${i}">
      <span class="gc-res" role="img" aria-label="${res[0]}" title="${res[0]}">${res[2]}</span>
      <div class="gc-main">
        <div class="gc-opp">${fresh ? `<em class="gc-new">nowa</em>` : ""}<span class="gc-color ${g.color}" role="img" aria-label="${g.color === "w" ? "Grałeś białymi" : "Grałeś czarnymi"}"></span><button type="button" class="gc-name" title="Bilans z tym graczem">${esc(g.opp)}</button> <span class="muted">${g.oppElo}</span></div>
        <div class="gc-meta">${MODE_ICON[g.mode] || ""} ${esc(tOpening(g.group, state.opLang))}<span class="gc-moves"> · ${movesText(g.moves)}</span></div>
      </div>
      <div class="gc-side">
        ${g.link ? `<button type="button" data-link="${esc(g.link)}" class="gc-sf${isGameOpen(g) ? "" : " locked"}" aria-label="Analiza partii${isGameOpen(g) ? "" : ": w pełnym dostępie"}">${isGameOpen(g) ? "Analiza" : uiIcon("klodka", 18)}</button>` : ""}
        <span class="gc-mv">${movesText(g.moves)}</span>
        <span class="gc-when" title="${date}, ${hour} · ${movesText(g.moves)}">${date}<i> ${hour}</i></span>
      </div>
      ${favBtn(g)}
    </div>`;
  };
  const draw = () => {
    const page = list.slice(shown, shown + PAGE);
    $("#a-list").insertAdjacentHTML("beforeend", page.map((g, j) => card(g, shown + j)).join(""));
    // Partie przeanalizowane wcześniej: pokazujemy celność na przycisku.
    page.forEach(async (g) => {
      if (!g.link) return;
      const r = isGameOpen(g) && (await savedAnalysis(g));
      if (r) markSf(g.link, r);
    });
    if (page.length) state.freshIn = new Set();
    shown = Math.min(shown + PAGE, list.length);
    $("#a-more").classList.toggle("hidden", shown >= list.length);
    remember();
  };
  let refillTok = 0;
  const refill = async () => {
    const tok = ++refillTok;
    const mode = $("#a-mode").value, opp = $("#a-opp").value.trim().toLowerCase(), grp = $("#a-group").value, r = $("#a-res").value, day = $("#a-day").value, an = $("#a-an").value;
    let next = games.filter((g) => (!only || only.has(g)) && (!opp || g.opp.toLowerCase().includes(opp)) && (!mode || g.mode === mode) && (!grp || g.group === grp) && (!r || g.result === r)
      && (!day || g.day === day) && (!preset.color || !grp || g.color === preset.color)).slice().reverse();
    if (an === "fav") { const f = favSet(); next = next.filter((g) => g.link && f.has(g.link)); }
    else if (an) {
      // Tylko partie z zapisaną analizą; „!!”, „!” i „??” liczą się tylko dla Twoich ruchów.
      const saved = await Promise.all(next.map((g) => (g.link ? savedAnalysis(g).catch(() => null) : null)));
      if (tok !== refillTok) return;
      next = next.filter((_, i) => saved[i]?.plies && (an === "any" || saved[i].plies.some((p) => p.mine && p.kind === an)));
    }
    list = next;
    el.querySelectorAll(".gp-seg").forEach((box) => { const v = box.querySelector("input").value; box.querySelectorAll("button").forEach((b) => { const on = b.dataset.v === v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); });
    const active = [mode, grp, r, day, an].filter(Boolean).length;
    $("#a-filt").classList.toggle("on", active > 0);
    $("#a-filt b").textContent = active; $("#a-filt b").classList.toggle("hidden", !active);
    $("#a-clear").classList.toggle("hidden", !active && !opp && !only);
    const noun = an === "fav" ? " ulubionych partii" : an ? " przeanalizowanych partii" : " partii";
    $("#a-count").textContent = list.length ? `${list.length}${noun}${only ? ` ${preset.label}` : ", od najnowszej"}.` : an === "fav" ? "Brak ulubionych partii. Kliknij ☆ przy partii, żeby ją zapisać." : an ? "Brak przeanalizowanych partii spełniających filtr. Przeanalizuj więcej partii." : "Brak partii dla podanych kryteriów.";
    $("#a-list").innerHTML = ""; shown = 0;
    do draw(); while (shown < Math.min(restore, list.length));
    restore = 0;
  };
  ["#a-opp", "#a-group", "#a-res", "#a-day", "#a-an"].forEach((sel) => $(sel).addEventListener("input", () => { preset.color = null; refill(); }));
  el.querySelectorAll(".gp-seg").forEach((box) => box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { box.querySelector("input").value = b.dataset.v; preset.color = null; refill(); }
  }));
  $("#a-filt").addEventListener("click", () => {
    const open = $("#a-more-filters").classList.toggle("open");
    $("#a-filt").setAttribute("aria-expanded", String(open));
    remember();
  });
  $("#a-clear").addEventListener("click", () => {
    Object.values(FIELDS).forEach((sel) => ($(sel).value = ""));
    preset.color = null; only = null;
    refill();
  });
  $("#a-more").addEventListener("click", draw);
  $("#a-list").addEventListener("click", async (e) => {
    const fav = e.target.closest(".fav-btn");
    if (fav) { const g = list.find((x) => x.link === fav.dataset.link); if (g) { toggleFav(g); if ($("#a-an").value === "fav" && !isFav(g)) fav.closest(".game-card")?.classList.add("unfav"); } return; }
    const row = e.target.closest(".game-card"), g = row && list[Number(row.dataset.i)];
    if (g && e.target.closest(".gc-name")) return openOppSheet(g.opp, g.platform);
    if (g?.link) openSfPanel(row, g);
  });
  refill();
}
