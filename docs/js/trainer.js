// Tryb „ćwicz błędy”: pozycje sprzed Twoich błędów z partii, trzeba kliknąć właściwy ruch (ten, który wskazał silnik).
import { Chess } from "../vendor/chess.js";
import { renderBoard } from "./board.js?v=140";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BAD = ["blunder", "mistake", "miss", "mate"];

// Pozycje do ćwiczenia: Twoje błędy, dla których znamy najlepszy ruch.
export function trainingItems(r) {
  return r.plies.map((p, i) => ({ p, i })).filter(({ p, i }) => p.mine && BAD.includes(p.kind) && r.best?.[i] && r.fens?.[i]);
}

// Pozycje pogrupowane wg motywu (obie strony: przeoczony u siebie i oddany rywalowi). Tylko motywy z co najmniej MIN_MOTIF pozycjami.
const MIN_MOTIF = 3;
const MOTIFS = [["mate", "Maty"], ["fork", "Widły"], ["pin", "Związania"], ["discovered", "Ataki z odsłony"], ["double", "Podwójne szachy"], ["capture", "Niebronione bierki"]];
export function motifGroups(items) {
  const code = (p) => (p.kind === "mate" ? "mate" : p.motif?.code);
  return MOTIFS.map(([key, label]) => ({ key, label, items: items.filter((x) => code(x.p) === key) }))
    .filter((g) => g.items.length >= MIN_MOTIF).sort((a, b) => b.items.length - a.items.length);
}

// list: pozycje do ćwiczenia ({p, i, r, g, flip}). many: z wielu partii (seria). check(pozycja, fen po ruchu) → {ok, reply}:
// czy inny ruch niż wskazany przez silnik jest równie dobry. onResult(pozycja, czysto): wynik pierwszej próby.
// Pozycja rozwiązana z pomyłką lub podpowiedzią wraca raz na końcu.
export function startTrainer(panel, list, { onExit, check = null, onResult = null, many = false, onNext = null, hasNext = () => false }) {
  const total = list.length;
  let items = list.slice();
  const boardEl = panel.querySelector(".board"), info = panel.querySelector(".sf-info");
  if (!items.length) { info.innerHTML = `<div class="sf-move">Brak błędów do ćwiczenia w tej partii 🎉</div>`; return; }
  const ctl = new AbortController();
  panel.classList.add("training");
  let reply = "", wrong = null, ov = null, timer = 0, busy = false, k = 0, sel = null, solved = 0, clean = 0, mistakes = 0, tries = 0, alt = null, checking = false, hinted = false, shown = false, done = false;

  const chessAt = () => new Chess(items[k].r.fens[items[k].i]);

  function draw() {
    const { p, i, r, g, flip } = items[k];
    const best = r.best[i];
    const prev = i ? r.plies[i - 1] : null;
    const arrows = done && !ov ? [{ from: best.slice(0, 2), to: best.slice(2, 4), color: "#4a90d9" }] : [];
    const arr = ov ? [] : arrows;
    renderBoard(boardEl, ov ? { fen: ov.fen, flip, last: [ov.from, ov.to], anim: { from: ov.from, to: ov.to }, arrows: arr } : { fen: r.fens[i], flip, last: prev ? [prev.from, prev.to] : null, arrows: arr });
    if (hinted && !done && !shown) boardEl.querySelector(`[data-sq="${best.slice(0, 2)}"]`)?.classList.add("tr-hint");
    if (sel) {
      boardEl.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
      for (const m of chessAt().moves({ square: sel, verbose: true })) boardEl.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt");
    }
    const head = `<div class="sf-move">🎯 ${k < total ? `Zadanie ${k + 1} z ${total}` : `Powtórka ${k - total + 1} z ${items.length - total}`}</div>${many ? `<div class="muted">vs ${esc(g.opp)} · ${g.day.slice(8, 10)}.${g.day.slice(5, 7)} · ruch ${p.no}</div>` : ""}`;
    let body;
    if (done) body = `<div class="sf-verdict ok"><b>Dobrze!</b> ${esc(alt || p.bestSan)}${reply ? ` · rywal: <b>${esc(reply)}</b>` : ""}</div><div class="muted">W partii zagrałeś <b>${esc(p.san)}</b>.${alt ? ` Twój ruch jest praktycznie równie dobry jak wybór silnika: <b>${esc(p.bestSan)}</b>.` : p.line?.length > 2 ? ` Dalej wg silnika: ${esc(p.line.slice(reply ? 2 : 1, 5).join(" "))}` : ""}</div>`;
    else if (shown) body = `<div class="sf-verdict bad">Rozwiązanie: <b>${esc(p.bestSan)}</b></div>${p.line?.length ? `<div class="muted">Dalej: ${esc(p.line.slice(0, 4).join(" "))}</div>` : ""}`;
    else if (checking) body = `<div class="muted">Sprawdzam <b>${esc(checking)}</b>…</div>`;
    else body = `<div>Znajdź najlepszy ruch dla ${g.color === "b" ? "czarnych" : "białych"}. W partii tu popełniłeś błąd.</div>${wrong ? `<div class="sf-verdict bad"><b>${esc(wrong.san)}</b>: ${wrong.failed ? "nie udało się ocenić tego ruchu, spróbuj ponownie." : `${wrong.same ? "to ten sam błąd co w partii." : "są lepsze ruchy."} Wracam do pozycji, spróbuj jeszcze (próby: ${tries}).`}</div>` : ""}`;
    const btns = checking ? "" : done || shown
      ? `<button class="primary" data-tr="next">${k === items.length - 1 ? "Podsumowanie" : "Dalej ▶"}</button>`
      : `<button data-tr="hint">💡 Podpowiedź</button><button data-tr="show">Pokaż rozwiązanie</button>`;
    info.innerHTML = `${head}${body}<div class="tr-btns">${btns}<button data-tr="exit" class="link-btn">Wyjdź</button></div>`;
  }

  function finish() {
    panel.classList.remove("training");
    boardEl.style.opacity = boardEl.style.pointerEvents = "";
    ctl.abort(); stop();
    onExit();
  }
  function summary() {
    boardEl.style.opacity = ".55"; boardEl.style.pointerEvents = "none";
    info.innerHTML = `<div class="sf-move">🎯 Koniec ćwiczeń</div><div class="sf-verdict ok">Znalezione ruchy: <b>${solved} z ${total}</b>${clean ? ` (${clean} bez podpowiedzi i pomyłek)` : ""}</div>
      <div class="tr-btns">${onNext && hasNext() ? `<button class="primary" data-tr="more">Następna seria ▶</button>` : `<button class="primary" data-tr="again">Jeszcze raz</button>`}<button data-tr="exit">${many ? "Zamknij" : "Wróć do analizy"}</button></div>`;
  }
  const stop = () => { clearTimeout(timer); ov = null; busy = false; reply = ""; wrong = alt = null; checking = false; };
  const reset = () => { stop(); sel = null; hinted = shown = done = false; tries = mistakes = 0; };
  // Poprawny ruch: figura faktycznie się przesuwa, po chwili odpowiada rywal (kolejny ruch linii silnika).
  // Wynik liczy się tylko w pierwszym podejściu do pozycji; powtórki na końcu serii go nie zmieniają.
  const settle = (ok) => {
    if (k >= total) return;
    if (ok) clean++; else items.push(items[k]);
    Promise.resolve(onResult?.(items[k], ok)).catch(() => {});
  };
  const solveOk = (m, count = true, rep = items[k].p.line?.[1]) => {
    if (count) { done = true; if (k < total) solved++; }
    settle(count && !hinted && !mistakes);
    sel = null; wrong = null;
    ov = { fen: m.after, from: m.from, to: m.to };
    draw();
    if (!rep) return;
    busy = true;
    timer = setTimeout(() => {
      try { const c = new Chess(m.after), rm = c.move(rep); reply = rm.san; ov = { fen: c.fen(), from: rm.from, to: rm.to }; } catch { /* brak odpowiedzi */ }
      busy = false; draw();
    }, 700);
  };

  boardEl.addEventListener("click", (e) => {
    if (done || shown || busy) return;
    const sq = e.target.closest(".sq")?.dataset.sq;
    if (!sq) return;
    const c = chessAt();
    if (sel && sel !== sq && c.moves({ square: sel, verbose: true }).some((m) => m.to === sq)) {
      const best = items[k].r.best[items[k].i], hit = best.slice(0, 4) === sel + sq;
      const m = c.move({ from: sel, to: sq, promotion: (hit && best[4]) || "q" });
      m.after = c.fen();
      if (hit || m.san === items[k].p.bestSan) return solveOk(m);
      if (!check || m.san === items[k].p.san) return miss(m);
      // Inny ruch niż wskazany przez silnik: sprawdzamy, czy nie jest równie dobry.
      const at = k;
      sel = null; wrong = null; busy = true; checking = m.san;
      ov = { fen: m.after, from: m.from, to: m.to };
      draw();
      check(items[k], m.after).catch(() => null).then((v) => {
        if (ctl.signal.aborted || k !== at || checking !== m.san) return;
        checking = false; busy = false;
        if (v?.ok) { alt = m.san; solveOk(m, true, v.reply); }
        else if (v) miss(m);
        else { ov = null; wrong = { san: m.san, failed: true }; draw(); } // silnik nie odpowiedział: nie liczymy tego jako pomyłki
      });
      return;
    }
    sel = c.get(sq)?.color === c.turn() && sel !== sq ? sq : null;
    draw();
  }, { signal: ctl.signal });

  // Zły ruch: widać go chwilę na planszy, potem wraca pozycja z zadania.
  function miss(m) {
    tries++; mistakes++; sel = null; busy = true;
    wrong = { san: m.san, same: m.san === items[k].p.san };
    ov = { fen: m.after, from: m.from, to: m.to };
    draw();
    timer = setTimeout(() => { ov = null; busy = false; draw(); }, 1100);
  }

  panel.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tr]")?.dataset.tr;
    if (!t) return;
    if (t === "hint") { hinted = true; draw(); }
    else if (t === "show") {
      stop(); shown = true; sel = null;
      const c = chessAt(), b = items[k].r.best[items[k].i], m = c.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] || "q" });
      m.after = c.fen(); solveOk(m, false);
    }
    else if (t === "next") { if (k >= items.length - 1) summary(); else { k++; reset(); draw(); } }
    else if (t === "exit") finish();
    else if (t === "more") { ctl.abort(); stop(); onNext(); }
    else if (t === "again") { boardEl.style.opacity = boardEl.style.pointerEvents = ""; k = 0; items = list.slice(); solved = clean = 0; reset(); draw(); }
  }, { signal: ctl.signal });

  draw();
}
