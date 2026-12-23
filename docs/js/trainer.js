// Tryb „ćwicz błędy”: pozycje sprzed Twoich błędów z partii, trzeba kliknąć właściwy ruch (ten, który wskazał silnik).
import { Chess } from "../vendor/chess.js";
import { renderBoard } from "./board.js?v=128";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BAD = ["blunder", "mistake", "miss", "mate"];

// Pozycje do ćwiczenia: Twoje błędy, dla których znamy najlepszy ruch.
export function trainingItems(r) {
  return r.plies.map((p, i) => ({ p, i })).filter(({ p, i }) => p.mine && BAD.includes(p.kind) && r.best?.[i] && r.fens?.[i]);
}

export function startTrainer(panel, g, r, flip, onExit) {
  const items = trainingItems(r);
  const boardEl = panel.querySelector(".board"), info = panel.querySelector(".sf-info");
  if (!items.length) { info.innerHTML = `<div class="sf-move">Brak błędów do ćwiczenia w tej partii 🎉</div>`; return; }
  const ctl = new AbortController();
  panel.classList.add("training");
  let reply = "", wrong = null, ov = null, timer = 0, busy = false, k = 0, sel = null, solved = 0, clean = 0, mistakes = 0, tries = 0, hinted = false, shown = false, done = false;

  const chessAt = () => new Chess(r.fens[items[k].i]);

  function draw() {
    const { p, i } = items[k];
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
    const head = `<div class="sf-move">🎯 Zadanie ${k + 1} z ${items.length}</div>`;
    let body;
    if (done) body = `<div class="sf-verdict ok"><b>Dobrze!</b> ${esc(p.bestSan)}${reply ? ` · rywal: <b>${esc(reply)}</b>` : ""}</div><div class="muted">W partii zagrałeś <b>${esc(p.san)}</b>.${p.line?.length > 2 ? ` Dalej wg silnika: ${esc(p.line.slice(reply ? 2 : 1, 5).join(" "))}` : ""}</div>`;
    else if (shown) body = `<div class="sf-verdict bad">Rozwiązanie: <b>${esc(p.bestSan)}</b></div>${p.line?.length ? `<div class="muted">Dalej: ${esc(p.line.slice(0, 4).join(" "))}</div>` : ""}`;
    else body = `<div>Znajdź najlepszy ruch dla ${g.color === "b" ? "czarnych" : "białych"}. W partii tu popełniłeś błąd.</div>${wrong ? `<div class="sf-verdict bad"><b>${esc(wrong.san)}</b>: ${wrong.same ? "to ten sam błąd co w partii." : "to nie najlepszy ruch."} Wracam do pozycji, spróbuj jeszcze (próby: ${tries}).</div>` : ""}`;
    const btns = done || shown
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
    info.innerHTML = `<div class="sf-move">🎯 Koniec ćwiczeń</div><div class="sf-verdict ok">Znalezione ruchy: <b>${solved} z ${items.length}</b>${clean ? ` (${clean} bez podpowiedzi i pomyłek)` : ""}</div>
      <div class="tr-btns"><button class="primary" data-tr="again">Jeszcze raz</button><button data-tr="exit">Wróć do analizy</button></div>`;
  }
  const stop = () => { clearTimeout(timer); ov = null; busy = false; reply = ""; wrong = null; };
  const reset = () => { stop(); sel = null; hinted = shown = done = false; tries = mistakes = 0; };
  // Poprawny ruch: figura faktycznie się przesuwa, po chwili odpowiada rywal (kolejny ruch linii silnika).
  const solveOk = (m, count = true) => {
    if (count) { done = true; solved++; if (!hinted && !mistakes) clean++; }
    sel = null; wrong = null;
    ov = { fen: m.after, from: m.from, to: m.to };
    draw();
    const rep = items[k].p.line?.[1];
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
      const m = c.move({ from: sel, to: sq, promotion: "q" });
      m.after = c.fen();
      if (r.best[items[k].i].slice(0, 4) === sel + sq) return solveOk(m);
      tries++; mistakes++; sel = null; busy = true;
      wrong = { san: m.san, same: m.san === items[k].p.san };
      ov = { fen: m.after, from: m.from, to: m.to };
      draw();
      timer = setTimeout(() => { ov = null; busy = false; draw(); }, 1100);
      return;
    }
    sel = c.get(sq)?.color === c.turn() && sel !== sq ? sq : null;
    draw();
  }, { signal: ctl.signal });

  panel.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tr]")?.dataset.tr;
    if (!t) return;
    if (t === "hint") { hinted = true; draw(); }
    else if (t === "show") {
      stop(); shown = true; sel = null;
      const c = chessAt(), b = r.best[items[k].i], m = c.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] || "q" });
      m.after = c.fen(); solveOk(m, false);
    }
    else if (t === "next") { if (k >= items.length - 1) summary(); else { k++; reset(); draw(); } }
    else if (t === "exit") finish();
    else if (t === "again") { boardEl.style.opacity = boardEl.style.pointerEvents = ""; k = 0; solved = clean = 0; reset(); draw(); }
  }, { signal: ctl.signal });

  draw();
}
