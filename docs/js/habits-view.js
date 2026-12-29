// Widok powtarzających się błędów we Wnioskach („Twoja gra”) i arkusz jednego błędu. Obliczenia: habits.js.
import { esc, uiIcon, plForm, plGames, num, toast } from "./ui.js";
import { openLayer } from "./layers.js";
import { renderBoard } from "./board.js";
import { badge, whyFull, openSfPanel } from "./analysis.js";
import { state } from "./ui.js";
import { startTrainer } from "./trainer.js";
import { trainMark, checkAlt, explore, saveResult, readyItems, checkingText } from "./training.js";
import { habits, frames, lossMap, errorTimes, errorChain, streak, MIN_REPEAT } from "./habits.js";

const date = (g) => `${g.day.slice(8, 10)}.${g.day.slice(5, 7)}`;
const times = (n) => `${n} ${plForm(n, "raz", "razy", "razy")}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const COLOR = { me: "var(--loss)", opp: "var(--accent)", best: "var(--win)" };

function sheet(title, html, onClick) {
  const root = document.createElement("div");
  root.className = "os-back";
  root.innerHTML = `<div class="os habit" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1"><header><h3>${esc(title)}</h3><button type="button" class="os-close" aria-label="Zamknij">${uiIcon("zamknij")}</button></header>${html}</div>`;
  document.body.append(root);
  const close = openLayer(() => root.remove());
  root.querySelector(".os").focus({ preventScroll: true });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  root.addEventListener("click", (e) => (e.target === root || e.target.closest(".os-close") ? close() : onClick?.(e, close)));
  return root;
}
const openAt = (x) => { state.nextSfPly = x.i + 1; openSfPanel(null, x.game); };
const listHtml = (items) => `<div class="os-list">${items.slice(0, 12).map((x, i) => `<button type="button" data-x="${i}">${badge(x.p.kind)}<span>${esc(x.p.no)}.${x.i % 2 ? ".." : ""} ${esc(x.p.san)} · ${esc(x.game.opp)}</span><small>${date(x.game)}</small></button>`).join("")}</div>`;
function listSheet(title, lead, items) {
  sheet(title, `<p class="lead">${esc(lead)}</p>${listHtml(items)}`, (e, close) => {
    const b = e.target.closest("[data-x]");
    if (b) { close(); openAt(items[Number(b.dataset.x)]); }
  });
}

// Kilka plansz odtwarza swoje klatki w tym samym rytmie, dopóki są na stronie.
function playBoards(boards, seqs) {
  const N = Math.max(...seqs.map((s) => s.length)), draw = (at) => boards.forEach((el, k) => {
    const s = seqs[k], f = s[Math.min(at, s.length - 1)], fresh = at < s.length;
    renderBoard(el, { fen: f.fen, flip: el.dataset.flip === "b", last: f.last || null, lastColor: f.last ? COLOR[f.who] : "", anim: fresh && f.last && !calm() ? { from: f.last[0], to: f.last[1] } : null });
  });
  if (calm()) return draw(N - 1);
  let at = 0;
  draw(0);
  const timer = setInterval(() => {
    if (!boards[0].isConnected) return clearInterval(timer);
    at = (at + 1) % (N + 2); // na końcu chwila bez ruchu
    if (at < N) draw(at);
  }, 1000);
}

const train = async (h) => {
  // Tylko pozycje potwierdzone głębszym liczeniem, od najnowszej.
  const wanted = h.items.slice().reverse(), byLink = new Map(wanted.map((x) => [x.game.link, { game: x.game, res: x.res }]));
  const got = await readyItems([...byLink.values()]);
  const ready = new Map(got.items.map((x) => [`${x.g.link}|${x.i}`, x]));
  const list = wanted.map((x) => ready.get(`${x.game.link}|${x.i}`)).filter(Boolean);
  if (!list.length) return toast(got.pending ? `${checkingText(got.pending)}. Spróbuj za chwilę.` : "Głębsze liczenie nie potwierdziło tych błędów.");
  const series = () => startTrainer(list.slice(0, 10), { many: true, explain: whyFull, mark: trainMark, check: checkAlt, explore, onResult: saveResult, onExit: () => {} });
  series();
};

// Arkusz jednego błędu: ostatnie trzy razy na planszach obok siebie, seria bez niego i ćwiczenie.
export function openHabit(h, results, { inGame = false } = {}) {
  const seen = new Set(), last = [];
  for (const x of h.items.slice().reverse()) if (!seen.has(x.game.link) && last.length < 3) { seen.add(x.game.link); last.push(x); }
  const s = streak(h, results);
  const root = sheet(h.label, `<p class="lead">${h.items.length > h.games ? `${times(h.items.length)} w` : "W"} ${h.games} z ${s.total} przeanalizowanych partii. ${esc(h.missed ? "Najpierw Twój ruch, potem to, co było lepsze." : "Twój ruch i odpowiedź rywala, trzy ostatnie razy.")}</p>
    <div class="hb-three">${last.map((x, i) => `<button type="button" data-l="${i}"${inGame ? " disabled" : ""}><span class="hb-bd" data-flip="${x.game.color}"></span><b>${esc(x.game.opp)}</b><small>${date(x.game)}, ruch ${x.p.no}</small></button>`).join("")}</div>
    <p class="hb-tip">${uiIcon("cel", 18)}<span>${esc(h.tip)}</span></p>
    <div class="hb-run"><b>${s.clean}</b><span>${s.clean === 1 ? "partia" : plForm(s.clean, "partia", "partie", "partii")} z rzędu bez tego błędu<small>Najdłużej: ${s.best}</small></span></div>
    <div class="hb-path" aria-label="Ostatnie partie, od najstarszej">${s.last.map((x, i) => `<i class="${x.hit ? "hit" : "ok"}" title="${date(x.game)} ${esc(x.game.opp)}: ${x.hit ? "błąd wrócił" : "bez tego błędu"}">${i === s.last.length - 1 ? "♚" : x.hit ? "✕" : ""}</i>`).join("")}</div>
    <button type="button" class="primary os-full hb-train">Oducz się tego (${Math.min(10, h.items.length)} ${plForm(Math.min(10, h.items.length), "pozycja", "pozycje", "pozycji")})</button>`, (e, close) => {
    if (e.target.closest(".hb-train")) { close(); return train(h); }
    const b = e.target.closest("[data-l]");
    if (b && !inGame) { close(); openAt(last[Number(b.dataset.l)]); }
  });
  playBoards([...root.querySelectorAll(".hb-bd")], last.map((x) => frames(x, h.missed)));
}

// Część „Twojej gry”: lista błędów, mapa pól, okoliczności i to, co prowadzi do błędu.
export function renderHabits(out, results) {
  const box = document.createElement("div");
  box.className = "habits";
  out.append(box);
  const list = habits(results).slice(0, 5), html = (s) => box.insertAdjacentHTML("beforeend", s);
  html(`<h3>Powtarzające się błędy</h3>${list.length ? `<p class="lead">Z ${plGames(results.length).replace(/partie$/, "partii")} z ostatnich 6 miesięcy. Dotknij, żeby zobaczyć je na planszach i się oduczyć.</p>` : ""}`);
  const t = errorTimes(results), early = !list.length && t.moves < 300;
  if (early) html(`<div class="info">Na razie jest za mało analiz, żeby coś pewnie powiedzieć. Zwykle wystarcza 10–15 partii: wtedy zobaczysz tu błędy, które wracają, i chwile, w których mylisz się najczęściej.</div>`);
  else if (!list.length) html(`<div class="info">Żaden błąd nie powtórzył się jeszcze w ${MIN_REPEAT} partiach. Przeanalizuj więcej, a wzór sam wyjdzie.</div>`);
  else {
    html(`<div class="hb-list">${list.map((h, k) => {
      const s = streak(h, results, 12);
      return `<button type="button" class="hb-row" data-h="${k}"><b class="habit-n">${h.games}</b><span><b>${esc(h.label)}</b><span class="hb-dots" aria-hidden="true">${s.last.map((x) => `<i class="${x.hit ? "hit" : ""}"></i>`).join("")}</span><small>${s.clean ? `${s.clean} ${plForm(s.clean, "partia", "partie", "partii")} bez tego błędu` : "wrócił w ostatniej partii"}</small></span><span class="chev" aria-hidden="true">›</span></button>`;
    }).join("")}</div>`);
  }

  const map = lossMap(results);
  if (map.total >= 5) {
    html(`<h3>Gdzie tracisz figury</h3><p class="lead">${map.zone ? `${map.zone.v}% strat jest ${map.zone.name}. ` : ""}Twoja strona jest na dole. Dotknij pola, żeby zobaczyć partie.</p><div class="hb-map"></div>`);
    const el = box.querySelector(".hb-map"), max = map.squares[0].n;
    renderBoard(el, { fen: "8/8/8/8/8/8/8/8 w - - 0 1" });
    for (const x of map.squares) {
      const sq = el.querySelector(`[data-sq="${x.sq}"]`), b = document.createElement("button");
      b.type = "button"; b.textContent = x.n; b.style.setProperty("--heat", `${Math.round(30 + 65 * (x.n / max))}%`);
      b.setAttribute("aria-label", `${x.sq}: ${times(x.n)}`);
      b.addEventListener("click", () => listSheet(`Pole ${x.sq}`, `Tu ${x.n === 1 ? "zginęła figura" : `ginęły figury, ${times(x.n)}`}. W partiach czarnymi pole jest odbite.`, x.items.slice().reverse()));
      sq.append(b);
    }
  }

  if (!early) html("<h3>Kiedy błądzisz częściej</h3>");
  if (early) { /* jeden komunikat wyżej wystarczy */ }
  else if (!t.rows.length) html(`<div class="info">${t.moves < 300 ? "Za mało ruchów, żeby coś pewnie powiedzieć. Pokażę to, gdy przybędzie analiz." : "Nie widać okoliczności, w których mylisz się wyraźnie częściej. Grasz równo."}</div>`);
  else {
    const top = Math.max(...t.rows.map((r) => r.rate)), one = (v) => num(Math.round(v * 10) / 10);
    html(`<p class="lead">Błędy na 100 ruchów. Zwykle: ${one(t.rate)}.</p><div class="card hb-when">${t.rows.map((r, k) => `<button type="button" data-t="${k}"><span><b>${esc(r.label)}</b><small>${esc(r.note)}</small></span><b>${one(r.rate)}</b><span class="hb-bar" aria-hidden="true"><i style="width:${(r.rate / top) * 100}%"></i><u style="left:${(r.rest / top) * 100}%"></u></span></button>`).join("")}<p class="fc-hint muted">Kreska to pozostałe ruchy. Pokazuję tylko różnice, które trudno wytłumaczyć przypadkiem.</p></div>`);
  }

  const chain = errorChain(results);
  if (chain) html(`<h3>Co prowadzi do błędu</h3><button type="button" class="card hb-chain">${chain.steps.map((s, k) => `<span><i>${k + 1}</i><b>${esc(s)}</b></span>`).join("")}<small>Tak kończy się ${chain.bad} z ${chain.of} takich sytuacji (${Math.round((chain.bad / chain.of) * 100)}%), a zwykle mylisz się w ${chain.rate}% ruchów.</small></button>`);

  box.addEventListener("click", (e) => {
    const h = e.target.closest("[data-h]"), w = e.target.closest("[data-t]");
    if (h) return openHabit(list[Number(h.dataset.h)], results);
    if (w) { const r = t.rows[Number(w.dataset.t)]; return listSheet(r.label, r.note, r.items); }
    if (e.target.closest(".hb-chain")) listSheet("Co prowadzi do błędu", `${chain.steps[0]}, ${chain.steps[1].toLowerCase()} i przychodzi błąd.`, chain.items);
  });
}
