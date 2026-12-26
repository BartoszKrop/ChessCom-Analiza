// Zakładka „Analiza”: lista partii z filtrami.
import { state, uiIcon, esc, favBtn, MODE_ICON, favSet, toggleFav, isFav, toast } from "./ui.js";
import { tOpening } from "./i18n.js";
import { ownMarks, KIND, savedAnalysis, markSf, openSfPanel } from "./analysis.js";
import { batchBox } from "./batch.js";
import { importToLichess } from "./api.js";

export function tabAnalysis(el, games) {
  const $ = (s) => el.querySelector(s); // ta sama lista bywa też w schowanej zakładce, więc szukamy tylko u siebie
  const preset = state.anaPreset || {};
  state.anaPreset = null;
  const groups = [...new Set(games.map((g) => g.group))].sort((a, b) => tOpening(a, state.opLang).localeCompare(tOpening(b, state.opLang)));
  el.insertAdjacentHTML("beforeend", `<div class="game-pick">
    <label class="gp-opp"><span>Rywal</span> <input id="a-opp" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Szukaj rywala"></label>
    <button type="button" id="a-filt" class="gp-toggle" aria-expanded="false" aria-controls="a-more-filters" aria-label="Filtry partii" title="Filtry partii">${uiIcon("filter")}<b class="hidden"></b></button>
    <div class="gp-more" id="a-more-filters">
    <label>Debiut <select id="a-group"><option value="">Wszystkie</option>${groups.map((g) => `<option value="${esc(g)}">${esc(tOpening(g, state.opLang))}</option>`).join("")}</select></label>
    <label>Wynik <select id="a-res"><option value="">Wszystkie</option><option value="W">Wygrane</option><option value="D">Remisy</option><option value="L">Przegrane</option></select></label>
    <label>Dzień <input type="date" id="a-day"></label>
    <label title="Filtr działa na partiach już przeanalizowanych Stockfishem (zapisanych w przeglądarce)">Analiza <select id="a-an"><option value="">Wszystkie</option><option value="fav">★ Ulubione</option><option value="any">Przeanalizowane</option><option value="brilliant">${ownMarks() ? KIND.brilliant.name : "Z ruchem !!"}</option><option value="great">${ownMarks() ? KIND.great.name : "Z ruchem !"}</option><option value="blunder">${ownMarks() ? KIND.blunder.name : "Z błędem rażącym ??"}</option></select></label>
  </div></div>
  <div class="gp-count"><span id="a-count" class="muted"></span><button type="button" id="a-clear" class="link-btn hidden">Wyczyść filtry</button></div>
  <div id="a-list" class="game-list"></div>
  <button id="a-more" class="more hidden">Pokaż więcej</button>`);
  batchBox(el, () => list);
  if (preset.group) $("#a-group").value = preset.group;
  if (preset.opp) $("#a-opp").value = preset.opp;

  const PAGE = 25;
  let list = [], shown = 0;
  let only = preset.games || null; // partie z wybranej pozycji w drzewku debiutów
  const card = (g, i) => {
    const res = { W: ["Wygrana", "win"], D: ["Remis", "draw"], L: ["Porażka", "loss"] }[g.result];
    const year = g.day.slice(0, 4) === String(new Date().getFullYear()) ? "" : `.${g.day.slice(0, 4)}`; // rok tylko przy starszych partiach
    const time = `${g.day.slice(8, 10)}.${g.day.slice(5, 7)}${year}, ${String(g.hour).padStart(2, "0")}:${String(g.date.getMinutes()).padStart(2, "0")}`;
    return `<div class="game-card ${res[1]}">
      <div class="gc-main">
        <div class="gc-top">${favBtn(g)}<b class="gc-res">${res[0]}</b> <span class="gc-meta">${MODE_ICON[g.mode] || ""} ${g.mode} · ${g.color === "w" ? "⚪" : "⚫"} · ${g.moves} ruchów</span></div>
        <div class="gc-opp">vs <b>${esc(g.opp)}</b> (${g.oppElo}) · Ty: ${g.elo}</div>
        <div class="gc-open">${esc(tOpening(g.group, state.opLang))}${g.opening && g.opening !== g.group ? ` · <span class="muted">${esc(g.opening)}</span>` : ""}</div>
      </div>
      <div class="gc-actions">
        <span class="gc-when">${time}</span>
        ${g.link ? `<a class="gc-ico" href="${esc(g.link)}" target="_blank" rel="noopener" title="Otwórz na ${g.platform}" aria-label="Otwórz na ${g.platform}">${uiIcon(g.platform === "Lichess" ? "knight" : "pawn", 22)}</a>` : ""}
        ${g.platform === "Lichess" ? "" : `<button data-i="${i}" class="gc-ico gc-ana" title="Analiza na Lichess" aria-label="Analiza na Lichess">${uiIcon("knight", 22)}</button>`}
        ${g.link ? `<button data-i="${i}" data-link="${esc(g.link)}" class="gc-sf">Stockfish</button>` : ""}
      </div>
    </div>`;
  };
  const draw = () => {
    const page = list.slice(shown, shown + PAGE);
    $("#a-list").insertAdjacentHTML("beforeend", page.map((g, j) => card(g, shown + j)).join(""));
    // Partie przeanalizowane wcześniej: pokazujemy celność na przycisku.
    page.forEach(async (g) => {
      if (!g.link) return;
      const r = await savedAnalysis(g);
      if (r) markSf(g.link, r);
    });
    shown = Math.min(shown + PAGE, list.length);
    $("#a-more").classList.toggle("hidden", shown >= list.length);
  };
  let refillTok = 0;
  const refill = async () => {
    const tok = ++refillTok;
    const opp = $("#a-opp").value.trim().toLowerCase(), grp = $("#a-group").value, r = $("#a-res").value, day = $("#a-day").value, an = $("#a-an").value;
    let next = games.filter((g) => (!only || only.has(g)) && (!opp || g.opp.toLowerCase().includes(opp)) && (!grp || g.group === grp) && (!r || g.result === r)
      && (!day || g.day === day) && (!preset.color || !grp || g.color === preset.color)).slice().reverse();
    if (an === "fav") { const f = favSet(); next = next.filter((g) => g.link && f.has(g.link)); }
    else if (an) {
      // Tylko partie z zapisaną analizą; „!!”, „!” i „??” liczą się tylko dla Twoich ruchów.
      const saved = await Promise.all(next.map((g) => (g.link ? savedAnalysis(g).catch(() => null) : null)));
      if (tok !== refillTok) return;
      next = next.filter((_, i) => saved[i]?.plies && (an === "any" || saved[i].plies.some((p) => p.mine && p.kind === an)));
    }
    list = next;
    const active = [grp, r, day, an].filter(Boolean).length;
    $("#a-filt").classList.toggle("on", active > 0);
    $("#a-filt b").textContent = active; $("#a-filt b").classList.toggle("hidden", !active);
    $("#a-clear").classList.toggle("hidden", !active && !opp && !only);
    const noun = an === "fav" ? " ulubionych partii" : an ? " przeanalizowanych partii" : " partii";
    $("#a-count").textContent = list.length ? `${list.length}${noun}${only ? ` ${preset.label}` : ", od najnowszej"}.` : an === "fav" ? "Brak ulubionych partii. Kliknij ☆ przy partii, żeby ją zapisać." : an ? "Brak przeanalizowanych partii spełniających filtr. Przeanalizuj więcej partii." : "Brak partii dla podanych kryteriów.";
    $("#a-list").innerHTML = ""; shown = 0;
    draw();
  };
  ["#a-opp", "#a-group", "#a-res", "#a-day", "#a-an"].forEach((sel) => $(sel).addEventListener("input", () => { preset.color = null; refill(); }));
  $("#a-filt").addEventListener("click", () => {
    const open = $("#a-more-filters").classList.toggle("open");
    $("#a-filt").setAttribute("aria-expanded", String(open));
  });
  $("#a-clear").addEventListener("click", () => {
    ["#a-opp", "#a-group", "#a-res", "#a-day", "#a-an"].forEach((sel) => ($(sel).value = ""));
    preset.color = null; only = null;
    refill();
  });
  $("#a-more").addEventListener("click", draw);
  $("#a-list").addEventListener("click", async (e) => {
    const fav = e.target.closest(".fav-btn");
    if (fav) { const g = list.find((x) => x.link === fav.dataset.link); if (g) { toggleFav(g); if ($("#a-an").value === "fav" && !isFav(g)) fav.closest(".game-card")?.classList.add("unfav"); } return; }
    const sf = e.target.closest(".gc-sf");
    if (sf) return openSfPanel(sf.closest(".game-card"), list[Number(sf.dataset.i)]);
    const btn = e.target.closest(".gc-ana");
    if (!btn) return;
    const g = list[Number(btn.dataset.i)];
    btn.disabled = true; toast("Wysyłam partię na Lichess…");
    const url = await importToLichess(g.pgn);
    if (url) {
      btn.outerHTML = `<a href="${esc(url)}" target="_blank" rel="noopener" class="gc-ico ready" title="Otwórz analizę na Lichess" aria-label="Otwórz analizę na Lichess">${uiIcon("knight")}</a>`;
      window.open(url, "_blank", "noopener");
    } else {
      try { await navigator.clipboard.writeText(g.pgn); } catch { /* brak uprawnień */ }
      btn.outerHTML = `<a href="https://lichess.org/paste" target="_blank" rel="noopener" class="gc-ico ready" title="Wklej partię na Lichess" aria-label="Wklej partię na Lichess">${uiIcon("knight")}</a>`;
      toast("Zapis partii jest w schowku. Stuknij ikonę Lichess jeszcze raz i wklej go.");
    }
  });
  refill();
}
