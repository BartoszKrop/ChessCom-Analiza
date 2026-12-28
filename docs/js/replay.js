// „Obejrzyj partię”: przeanalizowana partia jako film na pełnym ekranie. Zwykłe ruchy lecą szybko, przy ważnych zwalnia.
import { store, esc, uiIcon } from "./ui.js";
import { openShareSheet } from "./share-sheet.js";
import { openLayer } from "./layers.js";
import { keepAwake } from "./awake.js";
import { KIND, badge } from "./analysis.js";
import { showTips } from "./tips.js";
import { winChance } from "./math.js";
import { calm, createPlayer } from "./player.js";
import { arrowSvg } from "./board.js";
import { clipOf, clockAt, clockText, isKey, pace } from "./replay-data.js";

const SPEEDS = [1, 2, 0.5];

// quiz: pozycje z game-story.js (quizOf); film skacze od jednej do drugiej, zatrzymuje się i pyta o ruch.
// info: podpisy (viewer.js, filmInfo), onAnalyze(n): przejście do ruchu w analizie, cta: zachęta dla kogoś, kto dostał link.
export function openReplay(g, r, { info, onAnalyze, quiz = null, cta = "", done = () => {} }) {
  const clip = clipOf(g, r), len = clip.moves.length;
  if (!len || document.querySelector(".rp")) return;
  let playing = true, timer = 0, speed = quiz ? 1 : Number(store.get("replaySpeed", "1")) || 1, turn = 0, hits = 0, asking = false;

  const side = (cls, name, elo, own) => `<div class="rp-side ${cls}"><span class="gc-color ${own}" aria-hidden="true"></span><b>${esc(name)}</b>${elo ? `<small>${elo}</small>` : ""}<span class="rp-clk"></span></div>`;
  // Wykres szans od strony gracza, z kropkami przy ważnych ruchach; służy też do przewijania.
  const me = (cp) => (g.color === "b" ? 100 - winChance(cp) : winChance(cp));
  const x = (i) => (i / len) * 100, pts = clip.evals.map((cp, i) => `${x(i).toFixed(2)},${(100 - me(cp)).toFixed(1)}`);
  const dots = clip.kinds.map((k, i) => (isKey(k) ? `<i style="left:${x(i + 1)}%;top:${100 - me(clip.evals[i + 1])}%;background:${KIND[k].color}"></i>` : "")).join("");

  const root = document.createElement("div");
  root.className = quiz ? "rp quiz" : "rp";
  root.tabIndex = -1;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Obejrzyj partię");
  root.innerHTML = `
    <header><b>${quiz ? "Zgadnij ruch" : esc(info.title)}</b><button type="button" data-rp="share" aria-label="Udostępnij" title="Udostępnij film albo partię">${uiIcon("udostepnij", 22)}</button><button type="button" data-rp="close" aria-label="Zamknij" title="Zamknij">${uiIcon("zamknij", 22)}</button></header>
    ${side("opp", info.opp.name, g.oppElo, g.color === "w" ? "b" : "w")}
    <div class="show"><div class="show-row"><div class="evalbar"><div class="fill"></div><span></span></div><div class="bd" aria-hidden="true"></div></div></div>
    ${side("me", info.me.name, g.elo, g.color)}
    <div class="rp-graph"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="M0,100 L${pts.join(" L")} L100,100z"/><path class="mid" d="M0,50H100"/><path class="line" d="M${pts.join(" L")}"/></svg>${dots}<u></u>
      <input type="range" id="rp-seek" min="0" max="${len}" step="1" value="0" aria-label="Ruch"></div>
    <div class="rp-ctl">
      <button type="button" data-rp="start" aria-label="Od początku" title="Od początku">${uiIcon("poczatek", 22)}</button>
      <button type="button" data-rp="key-" aria-label="Poprzedni ważny ruch" title="Poprzedni ważny ruch">${uiIcon("wstecz", 22)}</button>
      <button type="button" data-rp="play" class="primary"></button>
      <button type="button" data-rp="key+" aria-label="Następny ważny ruch" title="Następny ważny ruch">${uiIcon("dalej", 22)}</button>
      <button type="button" data-rp="speed" aria-label="Szybkość"></button>
    </div>
    ${quiz ? `<div class="rp-ask" aria-live="polite"></div>` : ""}
    <div class="rp-list" aria-label="Ruchy">${Array.from({ length: Math.ceil((len + clip.from) / 2) }, (_, row) => {
      const cell = (j) => (j >= 0 && j < len ? `<button type="button" data-n="${j + 1}">${esc(clip.sans[j])}${badge(clip.kinds[j], "sm")}</button>` : "<span></span>");
      return `<i>${row + 1}.</i>${cell(row * 2 - clip.from)}${cell(row * 2 + 1 - clip.from)}`;
    }).join("")}</div>
    <div class="rp-end hidden"><b class="${quiz ? "" : esc(g.result || "")}">${esc(info.result)}</b><p></p><div><button type="button" data-rp="again">${uiIcon("powrot", 18)} Jeszcze raz</button><button type="button" data-rp="analyze" class="primary">${cta ? "Zobacz analizę" : "Do analizy"}</button></div><button type="button" data-rp="${cta ? "close" : "share"}" class="link-btn">${cta || "Udostępnij film"}</button></div>`;
  document.body.append(root);
  const q = (s) => root.querySelector(s), bd = q(".bd"), seek = q("#rp-seek"), endBox = q(".rp-end"), list = q(".rp-list");
  const player = createPlayer({ bd, fill: q(".fill"), bar: q(".evalbar span") });
  const num = (v) => (typeof v === "number" ? v.toFixed(1).replace(".", ",") : "–");
  const best = ["brilliant", "great"].map((k) => [k, r.counts?.[k] || 0]).filter(([, n]) => n).map(([k, n]) => `<span>${badge(k)} ${n}</span>`).join("");
  if (quiz) endBox.querySelector("p").textContent = "Swoje błędy przećwiczysz też we Wnioskach.";
  else endBox.querySelector("p").innerHTML = `Celność <strong>${num(r.accuracy)}</strong> <span class="vs">rywal ${num(r.accuracyOpp)}</span>${best}`;

  const clocks = () => [["me", g.color === "w" ? 0 : 1], ["opp", g.color === "w" ? 1 : 0]].forEach(([cls, s]) => {
    const el = q(`.rp-side.${cls}`);
    el.querySelector(".rp-clk").textContent = clockText(clockAt(clip, player.n, s));
    el.classList.toggle("turn", player.n < len && player.n % 2 === s);
  });
  const paint = () => {
    seek.value = player.n;
    seek.setAttribute("aria-valuetext", player.n ? `${player.n} z ${len}` : "początek");
    q(".rp-graph u").style.left = `${x(player.n)}%`;
    q('[data-rp="play"]').innerHTML = `${uiIcon(playing ? "pauza" : "graj", 26)}`;
    q('[data-rp="play"]').setAttribute("aria-label", playing ? "Pauza" : "Graj");
    q('[data-rp="speed"]').textContent = `${String(speed).replace(".", ",")}×`;
    clocks();
    if (!list.offsetParent) return; // lista jest tylko na komputerze
    list.querySelector(".on")?.classList.remove("on");
    const on = list.querySelector(`[data-n="${player.n}"]`);
    on?.classList.add("on");
    list.scrollTo({ top: on ? on.offsetTop - list.clientHeight / 2 : 0, behavior: calm.matches ? "auto" : "smooth" });
  };
  // Pytanie o ruch: dwie strzałki na planszy, a na ich końcach pola do dotknięcia (przy wspólnym celu: na początkach).
  const ASK = ["#d99a1c", "#2f6fb3"], askBox = q(".rp-ask");
  const arrows = (list) => { bd.querySelector(".arrows")?.remove(); if (list) bd.insertAdjacentHTML("beforeend", `<svg class="arrows" viewBox="0 0 8 8">${list.map((a, i) => arrowSvg({ opacity: .9, ...a }, clip.flip, i)).join("")}</svg>`); };
  const picks = (list) => { bd.querySelectorAll(".rp-pick").forEach((e) => e.remove()); bd.insertAdjacentHTML("beforeend", list.map(({ sq, i, name }) => {
    const f = sq.charCodeAt(0) - 97, r = Number(sq[1]) - 1;
    return `<button type="button" class="rp-pick" data-ask="${i}" aria-label="${esc(name)}" title="${esc(name)}" style="--c:${ASK[i]};left:${(clip.flip ? 7 - f : f) * 12.5}%;top:${(clip.flip ? r : 7 - r) * 12.5}%"></button>`;
  }).join("")); };
  let answered = false; // po odpowiedzi dotknięcie planszy puszcza partię dalej
  const hush = () => { asking = answered = false; arrows(); if (quiz) picks([]); if (askBox) askBox.innerHTML = turn < quiz.length ? "<b>Patrz na partię…</b><small>Zaraz pytanie</small>" : "<b>I tak się skończyło…</b>"; };
  const ask = () => {
    const x = quiz[turn];
    asking = true; playing = false; paint();
    arrows(x.opts.map((o, i) => ({ from: o.from, to: o.to, color: ASK[i] })));
    const same = x.opts[0].to === x.opts[1].to;
    picks(x.opts.map((o, i) => ({ sq: same ? o.from : o.to, i, name: o.san })));
    askBox.innerHTML = `<b>Co grasz?</b><small>${turn + 1} z ${quiz.length}</small><p>Dotknij na planszy: ${x.opts.map((o, i) => `<span><i style="background:${ASK[i]}"></i>${esc(o.san)}</span>`).join(" albo ")}</p>`;
  };
  const answer = (i) => {
    const x = quiz[turn], ok = x.opts[i].ok, best = x.opts.find((o) => o.ok);
    if (ok) hits++;
    answered = true; picks([]);
    arrows([{ from: best.from, to: best.to, color: "#3aa655" }]);
    askBox.innerHTML = `<b class="${ok ? "good" : "bad"}">${ok ? "Dobrze" : "Lepiej było"}: ${esc(best.san)}</b><small>${x.err ? `W partii było ${esc(x.played)}, −${Math.round(x.drop)}% szans.` : "Tak było w partii."}</small><div><button type="button" class="primary" data-ask="go">${turn < quiz.length - 1 ? "Dalej" : "Zobacz wynik"}</button></div>`;
    askBox.querySelector("button").focus({ preventScroll: true });
    if (ok) timer = setTimeout(goOn, 1500); // trafiony ruch: partia rusza sama
  };
  const goOn = () => { clearTimeout(timer); turn++; hush(); playing = true; show(player.n + 1); tick(); };

  const show = (n) => { endBox.classList.add("hidden"); player.show(n, true, Math.min(330, (pace(clip, n) * 0.38) / speed)); paint(); };
  const tick = () => {
    clearTimeout(timer);
    if (!playing) return;
    if (quiz) {
      const x = quiz[turn];
      if (x && player.n === x.i) return ask();
      const since = turn ? player.n - quiz[turn - 1].i : 99; // po odpowiedzi widać jeszcze dwa ruchy z partii
      if (x && since >= 3 && x.i - player.n > 4) { timer = setTimeout(() => { player.show(x.i - 3, false); paint(); tick(); }, turn ? 500 : 0); return; }
      if (!x && (since >= 3 || player.n >= len)) {
        endBox.querySelector("b").textContent = `Trafione: ${hits} z ${quiz.length}`;
        timer = setTimeout(() => { playing = false; endBox.classList.remove("hidden"); paint(); }, 700);
        return;
      }
    }
    if (player.n >= len) {
      timer = setTimeout(() => { playing = false; endBox.classList.remove("hidden"); paint(); }, clip.mate ? 1500 : 900);
      return;
    }
    timer = setTimeout(() => { show(player.n + 1); tick(); }, pace(clip, player.n) / speed);
  };
  const jump = (n) => { if (quiz) { hush(); turn = quiz.findIndex((x) => x.i >= n); if (turn < 0) turn = quiz.length; } show(n); tick(); };
  const play = (on) => { if (asking) return; const again = on && player.n >= len; playing = on; if (again) show(0); else paint(); tick(); };

  const release = keepAwake(), hidden = () => { if (document.visibilityState !== "visible") play(false); };
  document.addEventListener("visibilitychange", hidden);
  document.body.classList.add("rp-open");
  const close = openLayer(() => {
    clearTimeout(timer); player.stop(); release();
    document.removeEventListener("visibilitychange", hidden);
    document.body.classList.remove("rp-open");
    root.remove(); done();
  });
  const act = {
    close, start: () => jump(0), again: () => { if (!quiz) return play(true); turn = hits = 0; playing = true; endBox.classList.add("hidden"); player.show(0, false); paint(); tick(); }, play: () => play(!playing),
    "key+": () => { const i = clip.kinds.findIndex((k, j) => j + 1 > player.n && isKey(k)); jump(i < 0 ? len : i + 1); },
    "key-": () => { let i = player.n - 1; while (i > 0 && !isKey(clip.kinds[i - 1])) i--; jump(Math.max(0, i)); },
    share: () => { play(false); openShareSheet(g, r, { info, done: () => root.focus({ preventScroll: true }) }); },
    speed: () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; store.set("replaySpeed", speed); paint(); tick(); },
    analyze: () => { close(); onAnalyze(player.n); },
  };
  root.addEventListener("click", (e) => {
    e.stopPropagation();
    const a = e.target.closest("[data-ask]");
    if (a) return a.dataset.ask === "go" ? goOn() : answer(Number(a.dataset.ask));
    const b = e.target.closest("[data-rp]"), mv = e.target.closest("[data-n]");
    if (mv) return jump(Number(mv.dataset.n));
    if (b) act[b.dataset.rp]();
    else if (answered && e.target.closest(".bd")) goOn();
    else if (e.target.closest(".bd")) act.play(); // stuknięcie w planszę: pauza
  });
  seek.addEventListener("input", () => { if (asking) hush(); playing = false; clearTimeout(timer); show(Number(seek.value)); });
  root.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") return close();
    if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); return act.play(); }
    if (e.target !== seek && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault(); if (asking) return; playing = false; clearTimeout(timer);
      show(Math.max(0, Math.min(len, player.n + (e.key === "ArrowLeft" ? -1 : 1))));
    }
  });
  player.load(clip);
  if (quiz) hush();
  paint(); tick();
  root.focus({ preventScroll: true });
  showTips("film", 1200);
}
