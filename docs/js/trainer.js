// Tryb „ćwicz błędy”: pozycje sprzed Twoich błędów z partii, trzeba kliknąć właściwy ruch (ten, który wskazał silnik).
import { Chess } from "../vendor/chess.js";
import { openLayer } from "./layers.js";
import { renderBoard, pickPromotion } from "./board.js";
import { punishShow, threat } from "./punish.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BAD = ["blunder", "mistake", "miss", "mate"];

// Pozycje do ćwiczenia: Twoje błędy, dla których znamy najlepszy ruch.
export function trainingItems(r) {
  return r.plies.map((p, i) => ({ p, i })).filter(({ p, i }) => p.mine && BAD.includes(p.kind) && r.best?.[i] && r.fens?.[i]);
}

// Jak rywal karze ruch `i`: najlepsza linia po nim. Starsze zapisy nie mają `raw`, wtedy bierzemy ją z kolejnego ruchu.
export function punishLine(r, i, n = 4) {
  const next = r.plies[i + 1];
  const line = r.raw?.pv?.[i + 1] || (next?.line?.length ? next.line : next ? [next.bestSan || next.san] : []);
  return line.slice(0, n);
}

// Rozwiązanie zadania w SAN: [Twój ruch, odpowiedź, Twój ruch, …], najwyżej 3 Twoje ruchy, zawsze kończy się Twoim.
// Dalszy ruch dokładamy tylko, gdy nie jest oczywisty (nie jedyny legalny, nie odbicie) i linia jest taktyczna (bicie,
// szach, promocja albo poprzedni Twój ruch szachował) bez prostego zbierania figury. Gdy w partii także następny Twój
// ruch był błędem, pierwszy dalszy ruch dokładamy nawet spokojny albo będący zbieraniem figury.
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function solutionLine(r, i) {
  const p = r.plies[i], line = p.line?.[0] === p.bestSan ? p.line : [p.bestSan];
  const again = r.plies[i + 2]?.mine && BAD.includes(r.plies[i + 2].kind);
  let end = 1;
  try {
    const c = new Chess(r.fens[i]);
    let prev = c.move(line[0]);
    for (let n = 2; n < Math.min(line.length, 5); n += 2) {
      const reply = c.move(line[n - 1]), only = c.moves().length === 1, m = c.move(line[n]);
      const recapture = reply.captured && m.captured && m.to === reply.to;
      if (only || recapture) break;
      const free = m.captured && VALUE[m.captured] >= 3 && (VALUE[m.captured] > VALUE[m.piece] || !c.moves({ verbose: true }).some((x) => x.to === m.to));
      const forcing = m.captured || m.promotion || /[+#]/.test(m.san) || /\+/.test(prev.san);
      if (!(again && n === 2) && (free || !forcing)) break;
      end = n + 1;
      prev = m;
    }
  } catch { /* uszkodzona linia: zostaje to, co sprawdzone */ }
  return line.slice(0, end);
}

// Pozycje pogrupowane wg motywu (obie strony: przeoczony u siebie i oddany rywalowi). Tylko motywy z co najmniej MIN_MOTIF pozycjami.
const MIN_MOTIF = 3;
const MOTIFS = [["mate", "Maty"], ["fork", "Widły"], ["pin", "Związania"], ["discovered", "Ataki z odsłony"], ["double", "Podwójne szachy"], ["capture", "Niebronione bierki"]];
export function motifGroups(items) {
  const code = (p) => (p.kind === "mate" ? "mate" : p.motif?.code);
  return MOTIFS.map(([key, label]) => ({ key, label, items: items.filter((x) => code(x.p) === key) }))
    .filter((g) => g.items.length >= MIN_MOTIF).sort((a, b) => b.items.length - a.items.length);
}

const ICO = {
  close: '<path d="M6 6l12 12M18 6 6 18"/>', next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
  hint: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.6.6-1 1.2-1 2v1.5h-5V16.5c0-.8-.4-1.4-1-2z"/>',
  show: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
};
const ico = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;

// Zadania na pełnym ekranie, nad całą aplikacją.
// list: pozycje do ćwiczenia ({p, i, r, g, flip}). many: z wielu partii (seria). check(pozycja, fen po ruchu) → {ok, kind, reply}:
// ocena ruchu innego niż wskazany przez silnik; ok: praktycznie równie dobry. mark(ocena, klasa) → {html, name, color}: znaczek oceny. onResult(pozycja, czysto, sekundy): wynik pierwszej próby, oddaje poprzedni czas pozycji albo null.
// Pozycje z quiet: true to miejsca bez błędu, wyglądają tak samo, więc zaproszenie do ruchu nie zdradza, że był błąd.
// explore: { look(fen), judge(przed, po, ruch) } włącza „Kontynuuj pozycję”: po zadaniu gra się dalej na próbę, na fioletowej planszy.
// Pozycja rozwiązana z pomyłką lub podpowiedzią wraca raz na końcu.
export function startTrainer(list, { onExit, check = null, explore = null, onResult = null, many = false, onNext = null, hasNext = () => false, explain = () => "", mark }) {
  if (!list.length) return;
  const total = list.length;
  let items = list.slice();
  const root = document.createElement("div");
  root.className = "tr-full";
  root.tabIndex = -1;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Zadania");
  root.innerHTML = `<header class="tr-head"><button type="button" data-tr="exit" aria-label="Zamknij zadania">${ico("close")}</button><div class="tr-title"></div></header>
    <div class="tr-segs" aria-hidden="true"></div><div class="tr-coach" aria-live="polite"></div>
    <div class="tr-board"><div class="board"></div></div><div class="tr-note"></div><div class="tr-bar"></div>`;
  const part = (n) => root.querySelector(`.tr-${n}`), boardEl = root.querySelector(".board");
  const hadLock = document.body.classList.contains("noscroll"), focused = document.activeElement;
  // W pełnym ekranie przeglądarki widać tylko jego element, więc nakładka musi być w środku.
  (document.fullscreenElement || document.body).appendChild(root);
  document.body.classList.add("noscroll");
  root.focus({ preventScroll: true });
  const ctl = new AbortController();
  let marks = [], reply = "", wrong = null, ov = null, timer = 0, busy = false, k = 0, sel = null, solved = 0, clean = 0, mistakes = 0, alt = null, kind = null, checking = false, hinted = false, shown = false, done = false;
  // Zadanie na kilka ruchów: rozwiązanie, numer półruchu w nim, pozycja po dotychczasowych ruchach i ostatni ruch rywala.
  let line = [], step = 0, pos = null, came = null, moving = false, helped = false;
  // Czas czystych rozwiązań (s): ten sprzed powtórki i obecny, do porównania na koniec.
  let began = 0, times = [], olds = [];

  let pun = null; // kara za zły ruch: { n, i, steps, mate, lost }, pokazane jest `i` półruchów
  let fin = null; // pozycja, w której zadanie się kończy: { fen, last, threat }
  let hy = null;  // gra na próbę: { fen, last, hist, before, msg, think, over }

  const chessAt = () => new Chess(hy?.fen || pos || items[k].r.fens[items[k].i]);
  // Oczekiwany ruch w obecnej pozycji. Pierwszy bierzemy z silnika (UCI), dalsze z linii (SAN).
  const expected = () => {
    const best = items[k].r.best[items[k].i];
    return chessAt().move(step ? line[step] : { from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] || "q" });
  };
  const segs = (cur) => { part("segs").innerHTML = list.map((x, n) => `<i class="${marks[n] || ""}${x === cur ? " cur" : ""}"></i>`).join(""); };
  const coach = (kind, icon, title, text) => { part("coach").innerHTML = `<div class="tr-msg ${kind}"><i>${icon}</i><div><b>${title}</b>${text ? `<span>${text}</span>` : ""}</div></div>`; };

  const titleOf = (m) => (m.mate ? (m.mate === 1 ? "To mat" : `Mat w ${m.mate} ruchach`) : `Tracisz ${m.lost}`);
  function draw() {
    root.classList.toggle("hypo", !!hy);
    if (hy) return drawHypo();
    const { p, i, r, g, flip } = items[k];
    const prev = i ? r.plies[i - 1] : null, color = g.color === "b" ? "b" : "w";
    const q = ov?.kind ? mark(ov.kind, "board") : null; // ocena zagranego ruchu przy figurze
    renderBoard(boardEl, ov ? { fen: ov.fen, flip, last: [ov.from, ov.to], lastColor: q?.color, badge: q && { sq: ov.to, html: q.html }, anim: { from: ov.from, to: ov.to } } : { fen: pos || r.fens[i], flip, last: came ? [came.from, came.to] : prev ? [prev.from, prev.to] : null });
    if (hinted && !done && !shown && !moving) boardEl.querySelector(`[data-sq="${expected().from}"]`)?.classList.add("tr-hint");
    if (sel) {
      boardEl.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
      for (const m of chessAt().moves({ square: sel, verbose: true })) boardEl.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt");
    }
    part("title").innerHTML = `<b>${k < total ? `Zadanie ${k + 1} z ${total}` : `Powtórka ${k - total + 1} z ${items.length - total}`}</b><span>${many ? `vs ${esc(g.opp)} · ${g.day.slice(8, 10)}.${g.day.slice(5, 7)} · ` : ""}ruch ${p.no}</span>`;
    segs(items[k]);
    const answer = reply ? `Rywal odpowiada: ${esc(reply)}${fin?.threat ? ` i atakuje ${fin.threat}` : ""}` : "";
    const whole = line.length > 1 ? `Cała linia: ${esc(line.join(" "))}` : "";
    if (done) coach("good", mark(kind).html, `${mark(kind).name}: ${esc(alt || line[step])}`, alt ? `Praktycznie tak samo dobry jak ${esc(line[step])}${answer ? `. ${answer}` : ""}` : whole || answer);
    else if (shown) coach("", ico("show"), `Najlepszy ruch: ${esc(line[step])}`, whole || answer || "To zadanie wróci na końcu");
    else if (moving) coach("good", mark(kind).html, `${mark(kind).name}: ${esc(line[step])}`, "Jest ciąg dalszy…");
    else if (checking) coach("", `<span class="tr-spin"></span>`, `Sprawdzam ${esc(checking)}…`, "Czy to równie dobry ruch");
    else if (pun?.i) coach("bad", mark(wrong.kind).html, pun.i < pun.n ? `${esc(wrong.san)}? Rywal gra ${esc(pun.steps[0].san)}` : titleOf(pun), pun.i < pun.n ? "Zobacz, co dalej…" : `Po ${esc(wrong.san)}: ${esc(pun.steps.slice(0, pun.n).map((s) => s.san).join(" "))}`);
    else if (wrong?.failed) coach("", "?", `Nie udało się ocenić ${esc(wrong.san)}`, "Spróbuj ponownie");
    else if (wrong) coach(wrong.kind === "good" ? "" : "bad", mark(wrong.kind).html, `${mark(wrong.kind).name}: ${esc(wrong.san)}`, wrong.same ? "To samo zagrałeś w partii. Spróbuj inaczej" : wrong.kind === "good" ? "Niezły, ale jest lepszy. Szukaj dalej" : "Są lepsze ruchy. Spróbuj jeszcze raz");
    else if (step) coach("ask", `<span class="bd"><span class="pc ${color}K"></span></span>`, `Rywal gra ${esc(came.san)}. Co dalej?`, hinted ? "Rusz podświetloną figurą" : "Znajdź kolejny ruch");
    else coach("ask", `<span class="bd"><span class="pc ${color}K"></span></span>`, `Znajdź najlepszy ruch ${color === "b" ? "czarnych" : "białych"}`, hinted ? "Rusz podświetloną figurą" : "Pozycja z Twojej partii");
    const punish = punishLine(r, i, 1)[0];
    part("note").innerHTML = (done || shown) && items[k].quiet ? `<div><small>Tu nie było błędu</small><b>${esc(p.san)}</b> ${mark(p.kind, "sm").html}<p>W partii znalazłeś ten ruch.</p></div>` : done || shown ? `<div><small>W partii zagrałeś</small><b>${esc(p.san)}</b> ${mark(p.kind, "sm").html}<p>${esc(explain(p) || "Wyraźnie pogarsza pozycję")}.${punish ? ` Najlepsza odpowiedź rywala: ${esc(punish)}.` : ""}</p></div>` : "";
    part("bar").innerHTML = pun
      ? `<button type="button" class="primary" data-tr="retry">Spróbuj jeszcze raz</button>`
      : done || shown
      ? `${canGo() ? `<button type="button" data-tr="go">Kontynuuj pozycję</button>` : ""}<button type="button" class="primary" data-tr="next">${k === items.length - 1 ? (canGo() ? "Wynik" : "Zobacz wynik") : canGo() ? "Następne" : "Następne zadanie"}${ico("next")}</button>`
      : `<button type="button" data-tr="hint"${hinted || checking || moving ? " disabled" : ""}>${ico("hint")}Podpowiedź</button><button type="button" data-tr="show"${checking || moving ? " disabled" : ""}>${ico("show")}Rozwiązanie</button>`;
  }

  // ----- „Kontynuuj pozycję”: gra na próbę od końca zadania. Rywal odpowiada najlepszym ruchem, a Twój ruch dostaje ocenę.
  const canGo = () => !!explore && !!fin && !new Chess(fin.fen).isGameOver();
  function drawHypo() {
    const { flip } = items[k], q = hy.msg?.kind ? mark(hy.msg.kind, "board") : null, on = hy.badge && q;
    renderBoard(boardEl, { fen: hy.fen, flip, last: hy.last, lastColor: on ? q.color : "", badge: on ? { sq: hy.last[1], html: q.html } : null, anim: hy.anim ? { from: hy.last[0], to: hy.last[1] } : null });
    hy.anim = false;
    boardEl.firstElementChild.classList.add("hypo");
    if (sel) {
      boardEl.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
      for (const m of chessAt().moves({ square: sel, verbose: true })) boardEl.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt");
    }
    part("title").innerHTML = "<b>Na próbę</b><span>Poza partią, bez wpływu na wynik</span>";
    segs(items[k]);
    const m = hy.msg, spin = `<span class="tr-spin"></span>`;
    if (hy.think) coach("", spin, hy.think === true ? "Rywal myśli…" : `Sprawdzam ${esc(hy.think)}…`, "");
    else if (hy.failed) coach("", "?", "Nie udało się ocenić ruchu", "Spróbuj ponownie");
    else if (!m) coach("", ico("next"), "Twój ruch", fin.threat ? `Rywal atakuje ${fin.threat}` : "Zagraj, co chcesz. Rywal odpowie");
    else coach("", mark(m.kind).html, `${mark(m.kind).name}: ${esc(m.san)}`, [m.better && `Lepsze było ${esc(m.better)}`, m.reply && `Rywal gra ${esc(m.reply)}${m.threat ? ` i atakuje ${m.threat}` : ""}`, hy.over].filter(Boolean).join(". "));
    part("note").innerHTML = "";
    part("bar").innerHTML = `<button type="button" data-tr="undo"${busy ? " disabled" : ""}>${ico("back")}${hy.hist.length ? "Cofnij" : "Do zadania"}</button><button type="button" class="primary" data-tr="next">${k === items.length - 1 ? "Wynik" : "Następne"}${ico("next")}</button>`;
  }
  const look = (fen) => { const p = explore.look(fen); p.catch(() => {}); return p; };
  const endOf = (c) => (c.isCheckmate() ? (c.turn() === (items[k].g.color === "b" ? "b" : "w") ? "Rywal daje mata" : "Mat!") : c.isGameOver() ? "Remis" : "");
  // Ruch rywala w grze na próbę; after: ocena pozycji, w której jest na ruchu.
  const hypoReply = (my, after) => {
    const c = new Chess(my.fen), m = c.move(after.pv[0]);
    Object.assign(my, { fen: c.fen(), last: [m.from, m.to], badge: false, anim: true, think: false, over: endOf(c) });
    if (my.msg) Object.assign(my.msg, { reply: m.san, threat: threat(c, m.to) });
    busy = !!my.over;
    if (!my.over) my.before = look(my.fen);
    draw();
    if (my.over) { busy = false; draw(); }
  };
  function goOn() {
    const my = { fen: fin.fen, last: fin.last, hist: [], msg: null };
    clearTimeout(timer);
    if (fin.reply) reply = fin.reply;
    ov = null; sel = null; busy = false;
    hy = my;
    if (chessAt().turn() === (items[k].g.color === "b" ? "b" : "w")) { my.before = look(my.fen); return draw(); }
    // Zadanie skończyło się na Twoim ruchu: najpierw odpowiada rywal.
    busy = true; my.think = true; draw();
    explore.look(my.fen).then((e) => { if (hy === my) hypoReply(my, e); }).catch(() => { if (hy === my) { hy = null; busy = false; draw(); } });
  }
  async function hypoMove(m) {
    const my = hy, was = { fen: my.fen, last: my.last, before: my.before, msg: my.msg, over: "" };
    sel = null; busy = true;
    my.hist.push(was);
    Object.assign(my, { fen: m.after, last: [m.from, m.to], think: m.san, anim: true, badge: false, failed: false, msg: null });
    draw();
    try {
      const [before, after] = await Promise.all([my.before, explore.look(m.after)]);
      const kind = await explore.judge(before, after, m);
      if (hy !== my) return;
      const over = endOf(new Chess(m.after));
      Object.assign(my, { think: false, badge: true, over, msg: { san: m.san, kind, better: [...BAD, "inaccuracy"].includes(kind) ? before.pv?.[0] : "" } });
      busy = !over;
      draw();
      if (!over) timer = setTimeout(() => { if (hy === my) hypoReply(my, after); }, 900);
    } catch {
      if (hy !== my) return;
      my.hist.pop();
      Object.assign(my, was, { think: false, failed: true, before: look(was.fen) });
      busy = false; draw();
    }
  }
  const hypoUndo = () => {
    sel = null;
    if (hy.hist.length) Object.assign(hy, hy.hist.pop(), { badge: false, failed: false });
    else { hy = null; ov = { fen: fin.fen, from: fin.last[0], to: fin.last[1] }; }
    draw();
  };

  // Zamknięcie (✕, Escape albo „wstecz”). next: od razu otwiera się kolejna seria, więc bez onExit.
  let next = false;
  const finish = openLayer(() => {
    ctl.abort(); stop();
    root.remove();
    if (!hadLock) document.body.classList.remove("noscroll");
    if (next) return;
    onExit();
    if (focused?.isConnected) focused.focus({ preventScroll: true });
  });
  const mean = (a) => Math.round(a.reduce((s, v) => s + v, 0) / a.length);
  // Krótszy czas przy tych samych pozycjach to znak, że widzisz je coraz szybciej, a nie tylko w końcu znajdujesz.
  const timeText = () => (!times.length ? "" : `Średnio <b>${mean(times)} s</b> na czyste rozwiązanie${olds.length ? ` · powtórki: ${mean(olds.map((x) => x[0]))} s, poprzednio ${mean(olds.map((x) => x[1]))} s` : ""}<br>`);
  function summary() {
    stop(); // odpowiedź rywala z ostatniego zadania nie może już nic narysować
    root.classList.add("end");
    segs(null);
    part("title").innerHTML = "<b>Koniec serii</b>";
    const all = solved === total;
    part("coach").innerHTML = `<div class="tr-end"><div class="tr-ring" style="--p:${(solved / total) * 100}"><div><b>${solved}</b><span>z ${total}</span></div></div>
      <h2>${all ? "Wszystkie rozwiązane!" : solved >= total / 2 ? "Dobra robota!" : "Trening robi swoje"}</h2>
      <p>${timeText()}Bez podpowiedzi i pomyłek: <b>${clean}</b>${clean < total ? "<br>Pozostałe wrócą w kolejnych seriach" : ""}</p></div>`;
    part("bar").innerHTML = `<button type="button" data-tr="exit">${many ? "Zamknij" : "Wróć do analizy"}</button>${onNext && hasNext() ? `<button type="button" class="primary" data-tr="more">Następna seria${ico("next")}</button>` : `<button type="button" class="primary" data-tr="again">Jeszcze raz</button>`}`;
  }
  const stop = () => { clearTimeout(timer); ov = null; busy = false; reply = ""; wrong = alt = kind = pun = fin = hy = null; checking = moving = false; };
  const reset = () => { stop(); began = Date.now(); sel = null; hinted = helped = shown = done = false; mistakes = step = 0; pos = came = null; line = solutionLine(items[k].r, items[k].i); };
  // Poprawny ruch: figura faktycznie się przesuwa, po chwili odpowiada rywal (kolejny ruch linii silnika).
  // Wynik liczy się tylko w pierwszym podejściu do pozycji; powtórki na końcu serii go nie zmieniają.
  const settle = (ok) => {
    if (k >= total) return;
    if (ok) clean++; else items.push(items[k]);
    const secs = ok ? Math.max(1, Math.round((Date.now() - began) / 1000)) : null;
    if (ok) times.push(secs);
    const run = times;
    Promise.resolve(onResult?.(items[k], ok, secs)).then((old) => { if (run === times && ok && old) olds.push([secs, old]); }).catch(() => {});
  };
  const solveOk = (m, count = true, rep = step ? line[step + 1] : items[k].p.line?.[1]) => {
    if (count) { done = true; if (k < total) solved++; }
    if (k < total) marks[k] = !count ? "fail" : helped || mistakes ? "part" : "ok";
    settle(count && !helped && !mistakes);
    sel = null; wrong = null;
    kind = alt ? "excellent" : "best";
    ov = { fen: m.after, from: m.from, to: m.to, kind };
    fin = { fen: m.after, last: [m.from, m.to] };
    try { const c = new Chess(m.after), rm = c.move(rep); fin = { fen: c.fen(), last: [rm.from, rm.to], reply: rm.san, threat: threat(c, rm.to) }; } catch { /* bez odpowiedzi */ }
    draw();
    if (!rep) return;
    busy = true;
    timer = setTimeout(() => {
      try { const c = new Chess(m.after), rm = c.move(rep); reply = rm.san; ov = { fen: c.fen(), from: rm.from, to: rm.to }; } catch { /* brak odpowiedzi */ }
      busy = false; draw();
    }, 700);
  };

  // Dobry ruch w środku linii: po chwili rywal odpowiada i szukasz dalej.
  const advance = (m) => {
    sel = null; wrong = null; busy = moving = true; kind = "best";
    ov = { fen: m.after, from: m.from, to: m.to, kind };
    draw();
    timer = setTimeout(() => {
      const c = new Chess(m.after);
      came = c.move(line[step + 1]);
      pos = c.fen(); step += 2;
      ov = kind = null; hinted = busy = moving = false;
      draw();
    }, 900);
  };

  const legalTo = (from, to) => from && to && from !== to && chessAt().moves({ square: from, verbose: true }).some((m) => m.to === to);
  async function play(from, sq) {
      const c = chessAt(), at0 = k;
      let promotion, m0;
      if (c.moves({ square: from, verbose: true }).some((m) => m.to === sq && m.promotion)) {
        busy = true;
        promotion = await pickPromotion(boardEl, c.turn());
        if (ctl.signal.aborted || k !== at0 || (shown && !hy)) return;
        busy = false;
        if (!promotion) { sel = null; draw(); return; }
      }
      if (hy) { m0 = c.move({ from, to: sq, promotion }); m0.after = c.fen(); return hypoMove(m0); }
      const want = expected();
      const m = c.move({ from, to: sq, promotion });
      m.after = c.fen();
      if (m.san === want.san) return step + 1 < line.length ? advance(m) : solveOk(m);
      const asPlayed = !step && m.san === items[k].p.san;
      if (!check || asPlayed) return miss(m, asPlayed ? items[k].p.kind : "mistake", asPlayed ? punishLine(items[k].r, items[k].i, 6) : []);
      // Inny ruch niż wskazany przez silnik: sprawdzamy, czy nie jest równie dobry.
      const at = k;
      sel = null; wrong = null; busy = true; checking = m.san;
      ov = { fen: m.after, from: m.from, to: m.to };
      draw();
      check(items[k], m.after).catch(() => null).then((v) => {
        if (ctl.signal.aborted || k !== at || checking !== m.san) return;
        checking = false; busy = false;
        if (v?.ok) { alt = m.san; solveOk(m, true, v.reply); }
        else if (v) miss(m, v.kind, v.pv);
        else { ov = null; wrong = { san: m.san, failed: true }; draw(); } // silnik nie odpowiedział: nie liczymy tego jako pomyłki
      });
  }

  // Ruch: dotknięcie figury i pola albo przeciągnięcie figury.
  let drag = null; // { from, x, y, id, moved, was, ghost }
  const sqAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".sq")?.dataset.sq || null;
  const dropGhost = () => {
    drag?.ghost?.remove();
    boardEl.querySelector(".lifted")?.classList.remove("lifted");
    boardEl.querySelector(".drag-over")?.classList.remove("drag-over");
  };
  const on = (type, fn) => boardEl.addEventListener(type, fn, { signal: ctl.signal });
  on("pointerdown", (e) => {
    if (pun && pun.i === pun.n) return retry();
    if (busy || drag || e.button > 0) return;
    const sq = sqAt(e);
    if (!sq) return;
    if ((done || shown) && !hy) { // po zadaniu ruch własną figurą od razu zaczyna grę na próbę
      const c = canGo() && new Chess(fin.fen);
      if (!c || c.get(sq)?.color !== (items[k].g.color === "b" ? "b" : "w") || c.turn() !== c.get(sq).color) return;
      goOn();
    }
    if (hy?.over) return;
    const c = chessAt();
    if (c.get(sq)?.color !== c.turn()) { drag = { to: sq, id: e.pointerId }; return; }
    drag = { from: sq, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, was: sel === sq };
    sel = sq; draw();
    try { boardEl.setPointerCapture(e.pointerId); } catch { /* bez przechwytywania też działa */ }
  });
  on("pointermove", (e) => {
    if (!drag?.from || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    e.preventDefault();
    const bd = boardEl.querySelector(".bd"), rc = bd.getBoundingClientRect(), edge = bd.clientLeft, half = bd.clientWidth / 16; // edge: rama planszy (motyw Drewno)
    if (!drag.moved) {
      drag.moved = true;
      const pc = boardEl.querySelector(`[data-sq="${drag.from}"] .pc`);
      drag.ghost = document.createElement("div");
      drag.ghost.className = `${pc.className} drag-ghost`;
      bd.appendChild(drag.ghost);
      pc.classList.add("lifted");
    }
    drag.ghost.style.left = `${e.clientX - rc.left - edge - half}px`;
    drag.ghost.style.top = `${e.clientY - rc.top - edge - half}px`;
    boardEl.querySelector(".drag-over")?.classList.remove("drag-over");
    const over = sqAt(e);
    if (over) boardEl.querySelector(`[data-sq="${over}"]`)?.classList.add("drag-over");
  });
  on("pointercancel", () => { dropGhost(); drag = null; });
  on("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag, to = sqAt(e);
    dropGhost(); drag = null;
    if (((done || shown) && !hy) || busy) return;
    if (d.from && !d.moved) { if (d.was) sel = null; draw(); return; } // samo dotknięcie zaznacza figurę
    if (d.to && d.to !== to) return; // przewijanie strony palcem po planszy
    const from = d.from || sel;
    if (legalTo(from, to)) return play(from, to);
    sel = null; draw();
  });

  // Zły ruch: widać go chwilę na planszy, potem wraca pozycja z zadania. Gdy coś przez niego ginie albo jest mat,
  // rywal najpierw to pokazuje (pv: najlepsza gra po tym ruchu), a pozycja wraca po dotknięciu.
  const retry = () => { clearTimeout(timer); ov = pun = null; busy = false; draw(); };
  function miss(m, q, pv = []) {
    if (q !== "good") mistakes++; // dobry ruch to nie pomyłka, tylko zachęta do szukania dalej
    sel = null; busy = true;
    wrong = { san: m.san, kind: q, same: !step && m.san === items[k].p.san };
    ov = { fen: m.after, from: m.from, to: m.to, kind: q };
    draw();
    const steps = [], c = new Chess(m.after);
    try { for (const san of pv) { const x = c.move(san); steps.push({ san: x.san, from: x.from, to: x.to, fen: c.fen() }); } } catch { /* urwana linia */ }
    const show = BAD.includes(q) && punishShow(chessAt().fen(), steps, m.color === "w");
    if (!show) { timer = setTimeout(retry, 1300); return; }
    const step1 = () => {
      const s = pun.steps[pun.i++];
      ov = { fen: s.fen, from: s.from, to: s.to };
      draw();
      if (pun.i < pun.n) timer = setTimeout(step1, 1100);
    };
    timer = setTimeout(() => { pun = { ...show, i: 0, steps }; step1(); }, 1000);
  }

  document.addEventListener("keydown", (e) => {
    e.stopPropagation(); // skróty analizy pod spodem mają nie działać
    if (e.key === "Escape") finish();
    else if (e.key === "ArrowRight") root.querySelector('[data-tr="next"]')?.click();
  }, { capture: true, signal: ctl.signal });
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tr]")?.dataset.tr;
    if (!t) return;
    boardEl.parentElement.querySelector(".promo")?.remove();
    if (t === "hint") { if (!checking && !ov) busy = false; hinted = helped = true; draw(); }
    else if (t === "show") {
      stop(); shown = true; sel = null;
      const m = expected();
      solveOk(m, false);
    }
    else if (t === "retry") retry();
    else if (t === "go") goOn();
    else if (t === "undo") hypoUndo();
    else if (t === "next") { if (k >= items.length - 1) summary(); else { k++; reset(); draw(); } }
    else if (t === "exit") finish();
    else if (t === "more") { next = true; finish(); onNext(); }
    else if (t === "again") { root.classList.remove("end"); k = 0; marks = []; items = list.slice(); solved = clean = 0; times = []; olds = []; reset(); draw(); }
  }, { signal: ctl.signal });

  reset();
  draw();
}
