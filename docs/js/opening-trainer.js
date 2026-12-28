// Nauka debiutu: wybór kafelka i partia treningowa. Dane i wyszukiwarka są w learn.js.
import { state, store, esc, info } from "./ui.js";
import { openLayer } from "./layers.js";
import { tOpening, tVariant } from "./i18n.js";
import { Chess } from "../vendor/chess.js";
import { fmtPath } from "./tab-openings.js";
import { renderBoard } from "./board.js";
import { engine } from "./analysis.js";

// Trening debiutu: wybierasz debiut i grasz swoje ruchy na planszy, rywal odpowiada sam z bazy partii (lines.js).
// Ruch spoza debiutu wraca na miejsce z wyjaśnieniem. Zajmuje cały ekran, jak zadania.
const LEARN_PLIES = 40;
const HINT_COLORS = ["#5fae2e", "#3b8ee0", "#f0932b", "#b565e0"]; // podpowiedzi od najczęstszej; ten sam kolor ma strzałka i kafelek
export function learnBox(el, games) {
  const svg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  el.insertAdjacentHTML("beforeend", `
    <div class="learn picking">
      <div class="learn-pick"></div>
      <div class="learn-play">
        <div class="lp-head">
          <button type="button" data-act="list" aria-label="Wróć do listy debiutów">${svg('<path d="m15 5-7 7 7 7"/>')}</button>
          <div class="lp-title"></div>
          <button type="button" data-act="color"><i></i></button>
        </div>
        <div class="lp-path"></div>
        <div class="board"></div>
        <div class="lp-coach" aria-live="polite"></div>
        <div class="lp-hints"></div>
        <div class="lp-bar">
          <button type="button" data-act="undo">${svg('<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>')}Cofnij</button>
          <button type="button" data-act="hint">${svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.1 1 1.9h5c0-.8.4-1.4 1-1.9A6 6 0 0 0 12 3z"/>')}Podpowiedzi</button>
          <button type="button" data-act="again">${svg('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v5h5"/>')}Od nowa</button>
        </div>
      </div>
    </div>`);
  const box = el.lastElementChild, listEl = box.querySelector(".learn-pick"), board = box.querySelector(".board"), part = (n) => box.querySelector(`.lp-${n}`);
  let t = state.learn; // { name, color, variant }
  if (!t) try { t = JSON.parse(store.get("learn", "null")); } catch { /* zepsuty zapis: zaczynamy od wyboru */ }
  let L = null, eng = null, legal = [], sel = null, grab = null;
  let tr = null; // partia treningowa: { path, errs, wrong, note, swap, done }
  let hints = store.get("learnHints", "1") !== "0";
  const trName = (n) => { const a = tOpening(n, state.opLang); return a !== n ? a : tOpening(n.replace(/^(\S+) /, "$1's "), state.opLang).replace(/^(\S+)'s /, "$1 "); };
  const save = () => { state.learn = t; store.set("learn", JSON.stringify(t)); };

  // ----- wybór debiutu: kafelki z pozycją, od najczęściej granych
  const fens = new Map(); // „e4 e5 Nf3” -> FEN do miniatury
  const fenOf = (path) => {
    const key = path.join(" ");
    if (!fens.has(key)) { const c = new Chess(); for (const m of path) c.move(m); fens.set(key, c.fen()); }
    return fens.get(key);
  };
  // n: ile razy grasz ten debiut, top: najczęstszy
  const tile = (o, { v = null, color = o.side, n = 0, win = 0, top = false } = {}) => {
    const path = v ? v.path : o.path;
    return `<button type="button" class="ot${top ? " top" : ""}" data-o="${esc(o.name)}" data-side="${color}"${v ? ` data-v="${esc(v.path.join(" "))}"` : ""} title="${esc(fmtPath(path))}">
      <span class="ot-bd" data-fen="${esc(fenOf(path))}" data-flip="${color}"></span>
      <b>${esc(v ? tVariant(v.name, state.opLang) : trName(o.name))}</b>${n ? `<small>${win}% z ${n} partii</small>` : ""}</button>`;
  };
  const minis = (el) => el.querySelectorAll(".ot-bd").forEach((x) => {
    const d = document.createElement("span");
    renderBoard(d, { fen: x.dataset.fen, flip: x.dataset.flip === "b" });
    x.prepend(d.firstElementChild);
  });
  // Gra zajmuje cały ekran, więc jest osobnym krokiem historii: „wstecz” wraca do wyboru debiutu.
  let leave = null;
  box.addEventListener("leave", () => leave?.());
  const picker = () => {
    tr = null;
    box.classList.add("picking");
    document.body.classList.remove("noscroll");
    // Debiut może być Twój albo rywala: kolor bierzemy ten, którym częściej go grasz.
    const counted = new Map();
    for (const g of games) { const o = L.byGroup(g.group); if (!o) continue; const c = counted.get(o) || { w: 0, b: 0, win: 0 }; c[g.color]++; if (g.result === "W") c.win++; counted.set(o, c); }
    const own = [...counted].map(([o, c]) => ({ o, n: c.w + c.b, win: Math.round((c.win / (c.w + c.b)) * 100), color: c.w === c.b ? o.side : c.w > c.b ? "w" : "b" })).sort((a, b) => b.n - a.n).slice(0, 6);
    if (own.length > 2 && own.length % 2) own.pop(); // na telefonie są dwa w rzędzie, bez samotnego kafelka
    const saved = t && L.get(t.name);
    let more = false;
    listEl.innerHTML = `<input type="search" class="learn-q" placeholder="Szukaj, np. Caro-Kann albo London" aria-label="Szukaj debiutu" autocomplete="off"><div class="learn-list"></div>`;
    const list = listEl.querySelector(".learn-list"), q = listEl.querySelector("input");
    const fill = () => {
      const text = q.value.trim();
      if (text) {
        const r = L.search(text, trName);
        list.innerHTML = r.length ? `<div class="ot-grid">${r.map((x) => tile(x.opening, { v: x.variant })).join("")}</div>` : `<div class="info">Nie znam takiego debiutu. Spróbuj angielskiej nazwy.</div>`;
      } else {
        const pop = L.popular(more ? 24 : 6, own.map((x) => x.o));
        list.innerHTML = `${saved ? `<button type="button" class="learn-resume" data-resume>Wróć do: <b>${esc(trName(saved.name))}</b> <span aria-hidden="true">›</span></button>` : ""}
          ${own.length ? `<h4>Grasz najczęściej</h4><div class="ot-grid">${own.map((x, i) => tile(x.o, { n: x.n, win: x.win, top: !i, color: x.color })).join("")}</div>` : ""}
          <h4>Popularne</h4><div class="ot-grid">${pop.map((o) => tile(o)).join("")}</div>
          ${more ? "" : `<button type="button" class="learn-more" data-act="more">Pokaż więcej debiutów</button>`}`;
      }
      minis(list);
    };
    q.addEventListener("input", fill);
    list.addEventListener("click", (e) => { if (e.target.closest('[data-act="more"]')) { more = true; fill(); } });
    fill();
  };

  // ----- gra
  const follow = (path) => L.follow({ opening: L.get(t.name), variant: t.variant || null, path, namedAt: eng.namedAt });
  const at = (path) => { const c = new Chess(); let m = null; for (const san of path) m = c.move(san); return { c, m, fen: c.fen() }; };
  const nameAt = (path) => eng.namedAt(at(path).fen)?.replace(/^[A-E]\d\d /, "") || "";
  const variantAt = (path) => { const n = follow(path).reached ? eng.openingName(path.map((_, i) => at(path.slice(0, i + 1)).fen))?.replace(/^[A-E]\d\d /, "") || "" : ""; return n.startsWith(`${t.name}: `) ? n.slice(t.name.length + 2) : ""; };
  const myTurn = () => (tr.path.length % 2 === 0) === (t.color === "w");
  // Ruchy, po których wciąż jesteśmy w debiucie: po drodze do niego albo, gdy już jest na planszy, każdy ruch z teorii.
  const allowed = (path) => {
    const { reached } = follow(path);
    return at(path).c.moves().filter((san) => (reached ? eng.inBook(at([...path, san]).fen) : follow([...path, san]).ok));
  };
  // Te ruchy od najczęstszego; pct: jak często się je gra (wśród pokazanych i wszystkich innych).
  const ranked = (path, only = allowed(path)) => {
    const seen = L.movesAt(at(path).fen), n = new Map((seen?.moves || []).map((m) => [m.san, m.n]));
    return only.map((san) => ({ san, n: n.get(san) || 0, pct: seen ? Math.round(((n.get(san) || 0) / seen.n) * 100) : null })).sort((a, b) => b.n - a.n);
  };

  const start = () => {
    save();
    tr = { path: [], errs: 0, wrong: null, note: null, swap: false, done: false };
    sel = null;
    box.classList.remove("picking");
    document.body.classList.add("noscroll");
    if (!leave) {
      const esc = (e) => { if (e.key === "Escape") leave?.(); };
      document.addEventListener("keydown", esc);
      leave = openLayer(() => { leave = null; document.removeEventListener("keydown", esc); picker(); });
    }
    const o = L.get(t.name);
    part("title").innerHTML = `<b>${esc(trName(o.name))}</b>${o.variants.length ? `<label><span>${esc(t.variant ? tVariant(t.variant, state.opLang) : "Dowolny wariant")} ▾</span><select aria-label="Wariant"><option value="">Dowolny wariant</option>${o.variants.map((v) => `<option value="${esc(v.name)}"${v.name === t.variant ? " selected" : ""}>${esc(tVariant(v.name, state.opLang))}</option>`).join("")}</select></label>` : ""}`;
    const side = box.querySelector('[data-act="color"]');
    side.className = t.color;
    side.title = `Grasz ${t.color === "w" ? "białymi" : "czarnymi"}, zmień kolor`;
    side.setAttribute("aria-label", side.title);
    render(); reply();
  };
  // Ruch rywala: najpierw taki, który prowadzi do debiutu, potem losowo z teorii, częste częściej.
  const reply = () => {
    const my = tr, can = my.path.length < LEARN_PLIES ? allowed(my.path) : [];
    if (!can.length) { my.done = true; return render(); }
    if (myTurn()) return;
    const from = my.path;
    setTimeout(() => {
      if (tr !== my || my.path !== from || !box.isConnected) return;
      let san = follow(from).next;
      if (!san) {
        // Najpierw odpowiedzi, po których jest co grać dalej: inaczej linia urywałaby się po rzadkim ruchu.
        const goes = can.filter((x) => allowed([...from, x]).length), opts = ranked(from, goes.length ? goes : can);
        let x = Math.random() * opts.reduce((a, r) => a + r.n + 1, 0);
        san = (opts.find((r) => (x -= r.n + 1) < 0) || opts[0]).san;
      }
      my.path = [...from, san];
      render(true); reply();
    }, 450);
  };
  const play = (san) => {
    const my = tr;
    if (my.done || my.wrong || !myTurn()) return;
    sel = null; my.swap = false;
    const next = [...my.path, san];
    if (allowed(my.path).includes(san)) {
      my.path = next; my.note = null;
      render(true);
      return reply();
    }
    // Zły ruch widać przez chwilę na czerwono, potem figura wraca. Wyjaśnienie zostaje do następnego ruchu.
    const other = nameAt(next).split(":")[0], known = other && other !== t.name && !follow(my.path).reached;
    my.errs++; my.wrong = san;
    my.note = { title: follow(my.path).reached ? "Tego ruchu tu nie ma" : "To nie ten debiut", text: `${san}${known ? ` to ${trName(other)}` : " nie pasuje, spróbuj inaczej"}` };
    render(true);
    setTimeout(() => { if (tr === my && box.isConnected) { my.wrong = null; render(); } }, 900);
  };
  const undo = () => {
    let p = tr.path.slice(0, -1);
    while (p.length && (p.length % 2 === 0) !== (t.color === "w")) p = p.slice(0, -1);
    Object.assign(tr, { path: p, wrong: null, note: null, swap: false, done: false });
    sel = null; render(); reply();
  };

  const reach = (a) => Math.hypot(a.from.charCodeAt(0) - a.to.charCodeAt(0), a.from[1] - a.to[1]);
  const drawBoard = (anim = false) => {
    const { c, m, fen } = at(tr.wrong ? [...tr.path, tr.wrong] : tr.path), turn = myTurn() && !tr.done && !tr.wrong;
    legal = turn ? c.moves({ verbose: true }) : [];
    // Najczęstszy ruch ma grubszą strzałkę. Krótsze strzałki na wierzchu, żeby d6 nie znikło pod d5.
    const arrows = turn && !sel && !tr.swap ? tr.tips.map((san, i) => ({ m: legal.find((x) => x.san === san), i })).filter((x) => x.m)
      .map(({ m, i }) => ({ from: m.from, to: m.to, color: HINT_COLORS[i], opacity: i ? 0.8 : 0.95, width: i ? 0.12 : 0.21 }))
      .sort((a, b) => reach(b) - reach(a)) : [];
    renderBoard(board, { fen, flip: t.color === "b", last: m ? [m.from, m.to] : null, lastColor: tr.wrong ? "#e0483d" : "", anim: anim ? m : null, arrows });
    mark();
  };
  // Zaznaczona figura i pola, na które może pójść.
  const mark = () => {
    board.querySelectorAll(".sel, .tgt").forEach((x) => x.classList.remove("sel", "tgt"));
    if (!sel) return;
    board.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
    legal.filter((x) => x.from === sel).forEach((x) => board.querySelector(`[data-sq="${x.to}"]`)?.classList.add("tgt"));
  };
  const render = (anim = false) => {
    grab = null;
    const turn = myTurn() && !tr.done && !tr.wrong, last = tr.path.at(-1), before = tr.path.slice(0, -1);
    const next = turn ? follow(tr.path).next : null; // zanim debiut stanie na planszy, podpowiadamy tylko ruch, który do niego prowadzi
    const list = tr.swap ? ranked(before) : turn && hints ? ranked(tr.path, next ? [next] : undefined) : [];
    tr.tips = tr.swap ? [] : list.slice(0, 4).map((r) => r.san);
    const sq = (kind, title, text, extra = "") => `<div class="lp-msg ${kind}"><i aria-hidden="true">${kind === "bad" ? "✕" : kind === "good" ? "✓" : ""}</i><div><b>${title}</b><span>${text}</span></div>${extra}</div>`;
    const name = esc(tVariant(variantAt(tr.path), state.opLang));
    const canSwap = turn && tr.path.length && follow(before).reached && allowed(before).length > 1;
    part("coach").innerHTML = tr.done
      ? sq("good", tr.errs ? "Koniec tej linii" : "Brawo, bez pomyłki", `${tr.errs ? `Pomyłki: ${tr.errs}. ` : ""}Rywal może zagrać inaczej.`)
      : tr.note ? sq("bad", tr.note.title, esc(tr.note.text))
      : tr.swap ? sq("", "Ruch rywala", "Wybierz, co ma zagrać")
      : !turn ? sq(last ? "good" : "", last ? "Dobrze" : "Rywal zaczyna", name || "Rywal odpowiada…")
      : sq("", "Twój ruch", last ? `Rywal zagrał ${esc(last)}${name ? ` · ${name}` : ""}` : "Przesuń figurę na planszy", canSwap ? `<button type="button" data-act="swap">Zmień</button>` : "");
    part("hints").innerHTML = tr.done
      ? `<button type="button" class="primary" data-act="again">Jeszcze raz</button>`
      : list.slice(0, 4).map((r, i) => `<button type="button" data-mv="${esc(r.san)}" style="--hc:${HINT_COLORS[i]}"${i ? "" : ` class="top"`}><b>${esc(r.san)}</b><small>${r.pct == null ? "teoria" : r.pct < 1 ? "rzadko" : `${r.pct}%`}</small></button>`).join("");
    part("path").innerHTML = tr.path.map((x, i) => `<span${i === tr.path.length - 1 ? ` class="on"` : ""}>${i % 2 ? "" : `<i>${i / 2 + 1}.</i> `}${esc(x)}</span>`).join("");
    part("path").scrollLeft = part("path").scrollTop = 1e5; // telefon: jeden wiersz, komputer: zapis w dwóch kolumnach
    box.querySelector('[data-act="undo"]').disabled = tr.path.length < (t.color === "w" ? 1 : 2);
    const h = box.querySelector('[data-act="hint"]');
    h.classList.toggle("on", hints); h.setAttribute("aria-pressed", String(hints));
    drawBoard(anim);
  };

  // Figury: przeciągnięcie albo stuknięcie figury i pola. Wszystko na pointer events, bez czekania na „click”.
  const sqAt = (x, y) => document.elementsFromPoint(x, y).find((n) => n.classList?.contains("sq") && board.contains(n))?.dataset.sq || null;
  const hover = (sq) => board.querySelectorAll(".drag-over").forEach((x) => { if (x.dataset.sq !== sq) x.classList.remove("drag-over"); });
  const go = (from, to) => { const m = legal.find((x) => x.from === from && x.to === to && (!x.promotion || x.promotion === "q")); if (m) play(m.san); return !!m; };
  board.addEventListener("pointerdown", (e) => {
    if (!tr || !e.isPrimary || e.button > 0) return;
    const sq = sqAt(e.clientX, e.clientY);
    if (!sq) return;
    if (sel && sel !== sq && go(sel, sq)) return;
    const pc = board.querySelector(`[data-sq="${sq}"] .pc`), mine = pc && legal.some((x) => x.from === sq);
    const again = sel === sq;
    sel = mine ? sq : null;
    drawBoard();
    if (!mine) return;
    grab = { id: e.pointerId, from: sq, again, pc: board.querySelector(`[data-sq="${sq}"] .pc`), x: e.clientX, y: e.clientY, moved: false };
    try { board.setPointerCapture(e.pointerId); } catch { /* bez przechwytywania też działa */ }
  });
  board.addEventListener("pointermove", (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
    if (!grab.moved && Math.hypot(dx, dy) < 5) return;
    grab.moved = true;
    grab.pc.style.cssText = `animation:none;z-index:30;transform:translate(${dx}px,${dy}px) scale(1.25);filter:drop-shadow(0 6px 8px rgba(0,0,0,.45))`;
    const sq = sqAt(e.clientX, e.clientY);
    hover(sq);
    if (sq) board.querySelector(`[data-sq="${sq}"]`).classList.add("drag-over");
  });
  board.addEventListener("pointerup", (e) => {
    const g = grab;
    if (!g || e.pointerId !== g.id) return;
    grab = null;
    if (g.moved) { if (go(g.from, sqAt(e.clientX, e.clientY))) return; sel = null; drawBoard(); }
    else if (g.again) { sel = null; drawBoard(); }
  });
  board.addEventListener("pointercancel", () => { if (grab) { grab = null; sel = null; drawBoard(); } });
  // iPhone: palec na planszy nigdy nie przewija strony.
  board.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!L || !b) return;
    if (b.dataset.o) {
      const variant = L.get(b.dataset.o).variants.find((v) => v.path.join(" ") === b.dataset.v)?.name || null;
      t = { name: b.dataset.o, color: b.dataset.side, variant };
      return start();
    }
    if ("resume" in b.dataset) return start();
    if (!tr) return;
    if (b.dataset.mv) {
      if (!tr.swap) return play(b.dataset.mv);
      Object.assign(tr, { path: [...tr.path.slice(0, -1), b.dataset.mv], swap: false, note: null });
      sel = null; render(true); return reply();
    }
    const act = b.dataset.act;
    if (act === "list") { if (leave) leave(); else picker(); }
    else if (act === "color") { t.color = t.color === "w" ? "b" : "w"; start(); }
    else if (act === "again") start();
    else if (act === "undo") undo();
    else if (act === "swap") { tr.swap = true; render(); }
    else if (act === "hint") { hints = !hints; store.set("learnHints", hints ? "1" : "0"); render(); }
  });
  part("title").addEventListener("change", (e) => { t.variant = e.target.value || null; start(); });

  listEl.innerHTML = `<div class="muted">Wczytuję bazę debiutów…</div>`;
  Promise.all([import("./learn.js"), engine()]).then(([l, e]) => {
    if (!box.isConnected) return;
    L = l; eng = e;
    picker();
  }).catch(() => { listEl.innerHTML = ""; info(listEl, "Nie udało się wczytać bazy debiutów. Odśwież stronę i spróbuj ponownie."); });
}
