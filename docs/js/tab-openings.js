// Zakładka „Debiuty”: tabele i drzewko z własnych partii. Nauka debiutu jest w opening-trainer.js.
import { sanMoves } from "./parse.js";
import { cacheGet, cacheSet } from "./api.js";
import { state, esc, wdlBar, info, table, colorDot } from "./ui.js";
import { Chess } from "../vendor/chess.js";
import { renderBoard } from "./board.js";
import { fmtEval } from "./viewer.js";
import { markHtml, engine } from "./analysis.js";
import { openingTree, counts, pct, openingTable } from "./stats.js";
import { switchTab } from "./shell.js";
import { learnBox } from "./opening-trainer.js";
import { tOpening } from "./i18n.js";

// Drzewko debiutów: szachownica i kolejne ruchy z Win%. Klik w ruch (albo ruch na planszy) schodzi głębiej.
const TREE_PLIES = 24;
const movesCache = new WeakMap();
export const movesOf = (g) => {
  let m = movesCache.get(g);
  if (!m) { m = sanMoves(g.pgn, TREE_PLIES); movesCache.set(g, m); }
  return m;
};
export const fmtPath = (p) => p.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(" ");
// Ocena pozycji w drzewku (białe na plusie), płytka i zapamiętana: ta sama pozycja nie liczy się drugi raz.
const TREE_DEPTH = 14;
async function treeEval(eng, fen) {
  const key = `tree|${fen.split(" ").slice(0, 4).join(" ")}`;
  const hit = await cacheGet(key).catch(() => null);
  if (hit?.depth >= TREE_DEPTH) return hit;
  const e = await eng.evalFen(fen, TREE_DEPTH), r = { white: e.white, san: e.pv?.[0] || null, depth: TREE_DEPTH };
  cacheSet(key, r);
  return r;
}

function openingTreeBox(el, games) {
  el.insertAdjacentHTML("beforeend", `
    <div class="tree">
      <div class="seg small sub-seg tree-color"><button data-c="w">${colorDot("w")}Białe</button><button data-c="b">${colorDot("b")}Czarne</button></div>
      <div class="tree-side"><div class="board"></div>
        <div class="tree-nav"><button data-nav="start" aria-label="Pozycja początkowa">Od początku</button><button data-nav="back">Cofnij ruch</button></div></div>
      <div class="tree-main"></div>
    </div>`);
  const box = el.lastElementChild, main = box.querySelector(".tree-main"), board = box.querySelector(".board");
  const t = (state.tree ||= { color: "w", path: [] }); // pozycja zostaje po przejściu do innej zakładki
  let evTok = 0; // zmiana pozycji unieważnia liczone właśnie oceny
  let sel = null, eng = null, chess = new Chess(), moves = [], last = null;

  const go = (path) => { t.path = path; sel = null; draw(); };
  const step = (san) => { if (t.path.length < TREE_PLIES - 1) go([...t.path, san]); };

  const drawBoard = (rows, still = false) => {
    // Strzałki: najczęściej grane ruchy, im częstszy, tym mocniejsza.
    const top = rows.slice(0, 4).map((r) => ({ r, m: moves.find((m) => m.san === r.move) })).filter((x) => x.m);
    renderBoard(board, {
      fen: chess.fen(), flip: t.color === "b", last: last ? [last.from, last.to] : null, anim: sel === null && !still ? last : null,
      arrows: sel ? [] : top.map(({ r, m }) => ({ from: m.from, to: m.to, color: "#4a90d9", opacity: 0.25 + 0.6 * (r.n / rows[0].n) })).reverse(),
    });
    if (!sel) return;
    board.querySelector(`[data-sq="${sel}"]`)?.classList.add("sel");
    rows.forEach((r) => { const m = moves.find((x) => x.san === r.move && x.from === sel); if (m) board.querySelector(`[data-sq="${m.to}"]`)?.classList.add("tgt"); });
  };

  // Oceny silnika z Twojej perspektywy: bieżąca pozycja, moment wyjścia z teorii i ruchy z tabeli. Zapamiętane w przeglądarce.
  const evalText = (v) => `<b class="tev ${v >= 50 ? "good" : v <= -50 ? "bad" : ""}">${esc(fmtEval(v))}</b>`;
  const rate = async (path, theory, list) => {
    const tok = ++evTok, sg = t.color === "w" ? 1 : -1;
    const live = () => tok === evTok && box.isConnected;
    const head = main.querySelector(".tree-eval");
    if (!eng || !path.length || !head) return;
    const at = (p) => { const c = new Chess(); for (const m of p) c.move(m); return treeEval(eng, c.fen()); };
    try {
      head.innerHTML = `<span class="muted">Oceniam pozycję…</span>`;
      const now = await at(path);
      if (!live()) return;
      const whiteTurn = path.length % 2 === 0, myTurn = whiteTurn === (t.color === "w");
      head.innerHTML = `Ocena dla Ciebie: ${evalText(sg * now.white)}${now.san ? ` · najlepszy ruch${myTurn ? "" : " rywala"}: <b>${esc(now.san)}</b>` : ""}`;
      if (theory !== -1 && theory + 1 < path.length) {
        const then = await at(path.slice(0, theory + 1));
        if (!live()) return;
        head.insertAdjacentHTML("beforeend", `<div class="muted">Zaraz po wyjściu z teorii: ${evalText(sg * then.white)}</div>`);
      }
      for (const r of list) {
        const e = await at([...path, r.move]);
        if (!live()) return;
        const cell = [...main.querySelectorAll("[data-ev]")].find((x) => x.dataset.ev === r.move);
        // Strata względem najlepszego ruchu liczona w szansie wygranej tego, kto się rusza.
        const mover = whiteTurn ? 1 : -1, lossPts = r.move === now.san ? 0 : eng.winChance(mover * now.white) - eng.winChance(mover * e.white);
        const mark = lossPts >= 20 ? "blunder" : lossPts >= 10 ? "mistake" : lossPts >= 5 ? "inaccuracy" : "";
        if (cell) cell.innerHTML = `${evalText(sg * e.white)}${mark ? ` <span class="${myTurn ? "bad" : "good"}">${markHtml(mark)}</span>` : ""}`;
      }
    } catch { if (live()) head.innerHTML = ""; }
  };

  let rows = [];
  const draw = (still = false) => {
    evTok++;
    const { color, path } = t;
    const sub = games.filter((g) => g.color === color);
    // Przy zmianie filtrów ścieżka może nie mieć już partii: wracamy do ostatniej pozycji, która je ma.
    const here = sub.filter((g) => { const m = movesOf(g); return path.every((x, i) => m[i] === x); });
    if (!here.length && path.length) return go(path.slice(0, -1));
    rows = openingTree(sub, path, movesOf);

    chess = new Chess(); last = null;
    const fens = [chess.fen()];
    // Partia od nietypowej pozycji startowej może mieć ruch, którego tu nie da się wykonać.
    try { for (const san of path) { last = chess.move(san); fens.push(chess.fen()); } } catch { return go(path.slice(0, fens.length - 1)); }
    moves = chess.moves({ verbose: true });
    const theory = !eng ? 0 : fens.slice(1).findIndex((f) => !eng.inBook(f)); // -1: cała ścieżka w teorii
    const leaves = (san) => { if (!eng || (path.length && theory !== -1) || !moves.some((m) => m.san === san)) return false; const c = new Chess(chess.fen()); c.move(san); return !eng.inBook(c.fen()); };
    const name = eng && path.length ? eng.openingName(fens) : null;
    const c = counts(here), mine = (path.length % 2 === 0) === (color === "w");

    box.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c === color));
    main.innerHTML = `<div class="tree-pos"><b>${path.length ? esc(name ? tOpening(name.replace(/^[A-E]\d\d /, ""), state.opLang) : fmtPath(path)) : "Pozycja początkowa"}</b>
        ${path.length ? `<div class="crumbs">${path.map((m, i) => `<button data-d="${i + 1}">${esc(i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)}</button>`).join("")}</div>` : ""}
        <div class="tree-sum">${wdlBar({ w: c.W, d: c.D, l: c.L, n: c.n })}<span>${pct(c.W, c.n)}% wygranych</span></div>
        ${eng && path.length && theory !== -1 ? `<div class="muted">Poza teorią od ruchu ${esc(`${Math.floor(theory / 2) + 1}.${theory % 2 ? ".." : ""} ${path[theory]}`)}</div>` : ""}
        <div class="tree-eval"></div>
      </div>`;
    const gamesBtn = `<button type="button" class="tree-games">Pokaż ${c.n === 1 ? "tę partię" : `partie z tej pozycji (${c.n})`}</button>`;
    board.closest(".tree-side").querySelectorAll("button").forEach((b) => (b.disabled = !path.length));
    drawBoard(rows, still);
    if (!rows.length) { info(main, "W Twoich partiach nie ma tu dalszych ruchów."); main.insertAdjacentHTML("beforeend", gamesBtn); rate(path, theory, []); return; }
    main.insertAdjacentHTML("beforeend", `<div class="tree-turn muted">${mine ? "Twój ruch" : "Ruch rywala"}</div>`);
    table(main, [
      { key: "move", label: "Ruch", nowrap: true, html: (r) => `<b>${esc(r.move)}</b>${leaves(r.move) ? ` <span class="off-book" title="Tego ruchu nie ma w bazie debiutów">poza teorią</span>` : ""}` },
      { key: "n", label: "Gry", num: true }, { key: "winPct", label: "Wygr.", num: true, fmt: (v) => `${v}%` }, { key: "bar", label: "W / R / P", html: wdlBar },
      ...(path.length ? [{ key: "ev", label: "Ocena", num: true, nowrap: true, html: (r) => `<span data-ev="${esc(r.move)}">·</span>` }] : []),
    ], rows.slice(0, 12), { onRow: (r) => step(r.move) });
    main.insertAdjacentHTML("beforeend", gamesBtn);
    rate(path, theory, rows.slice(0, 5));
  };

  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.c) { t.color = b.dataset.c; return go([]); }
    if (b?.dataset.d) return go(t.path.slice(0, Number(b.dataset.d)));
    if (b?.dataset.nav) return go(b.dataset.nav === "back" ? t.path.slice(0, -1) : []);
    if (b?.classList.contains("tree-games")) {
      const links = new Set(games.filter((g) => g.color === t.color && t.path.every((x, i) => movesOf(g)[i] === x)));
      state.anaPreset = { games: links, label: t.path.length ? `po ${fmtPath(t.path)}` : t.color === "w" ? "białymi" : "czarnymi" };
      return switchTab("ana");
    }
    const sq = e.target.closest(".sq")?.dataset.sq;
    if (!sq) return;
    const hit = rows.find((r) => moves.some((m) => m.san === r.move && m.from === sel && m.to === sq));
    if (sel && hit) return step(hit.move);
    sel = sel !== sq && rows.some((r) => moves.some((m) => m.san === r.move && m.from === sq)) ? sq : null;
    drawBoard(rows, true);
  });
  draw();
  // Nazwy debiutów i granica teorii są w bazie, którą doczytujemy osobno (duży plik).
  engine().then((m) => { eng = m; if (box.isConnected) draw(true); }).catch(() => { /* bez nazw też działa */ });
}

export function tabOpen(el, games) {
  // Dwie zakładki: nauka wybranego debiutu oraz własne debiuty (drzewko z partii i listy z wynikami).
  el.insertAdjacentHTML("beforeend", `<div class="seg small sub-seg"><button data-v="learn">Nauka</button><button data-v="mine">Moje debiuty</button></div><div class="open-train"></div>`);
  const body = el.lastElementChild, seg = body.previousElementSibling;
  const show = (v) => {
    state.treeView = v;
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    body.innerHTML = "";
    lists.classList.toggle("hidden", v === "learn");
    (v === "learn" ? learnBox : openingTreeBox)(body, games);
  };
  seg.addEventListener("click", (e) => { const v = e.target.closest("button")?.dataset.v; if (v && v !== state.treeView) show(v); });
  const lists = document.createElement("div"), grid = document.createElement("div");
  grid.className = "grid2";
  lists.append(grid);
  el.append(lists);
  show(state.treeView || "learn");
  const cols = [{ key: "name", label: "Debiut" }, { key: "n", label: "Gry", num: true }, { key: "winPct", label: "Wygr.", num: true, fmt: (v) => `${v}%` }, { key: "bar", label: "W / R / P", html: wdlBar }];
  const openGames = (group, color) => { state.anaPreset = { group, color }; switchTab("ana"); };
  grid.insertAdjacentHTML("beforebegin", `<h3>Wyniki w debiutach</h3><p class="lead">Dotknij debiutu, żeby zobaczyć jego partie.</p>`);
  for (const [c, label] of [["w", `${colorDot("w")}Białe`], ["b", `${colorDot("b")}Czarne`]]) {
    const box = document.createElement("div");
    grid.appendChild(box);
    box.insertAdjacentHTML("beforeend", `<h4>${label}</h4>`);
    const sub = games.filter((g) => g.color === c);
    if (!sub.length) { info(box, "Brak partii"); continue; }
    const rows = openingTable(sub, (g) => g.group, 15).map((r) => ({ ...r, group: r.name, name: tOpening(r.name, state.opLang) }));
    table(box, cols, rows, { onRow: (r) => openGames(r.group, c) });
    const det = document.createElement("details");
    det.className = "how";
    det.innerHTML = `<summary>Szczegółowe warianty</summary>`;
    box.appendChild(det);
    table(det, cols, openingTable(sub, (g) => g.opening, 20).map((r) => ({ ...r, name: tOpening(r.name, state.opLang) })));
  }
}
