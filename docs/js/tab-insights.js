// Zakładka „Wnioski” (Skrót, Twoja gra, Wyniki) dla wybranego miesiąca.
import { state, monthName, store, signed, esc, num, plGames, SMALL_SAMPLE, how } from "./ui.js";
import { renderTab, switchTab } from "./shell.js";
import { monthSummary, prevMonth, SESSION_GAP, sessionIndexWin, SESSION_ORDER, ratingDiffWin, DIFF_ORDER, pct, quickResigns } from "./stats.js";
import { focusItems, MIN_GAMES } from "./focus.js";
import { insIcon, enoughMoves, renderBatch, batchRunner } from "./batch.js";
import { tOpening } from "./i18n.js";
import { savedAnalysis, engine } from "./analysis.js";
import { patterns } from "./insights.js";
import { trainAllBox } from "./training.js";
import { ratingBill } from "./deep.js";
import { backupReminder } from "./backup-ui.js";
import { sessionDrop } from "./noise.js";
import { selfMonth, selfRows, MIN_SELF } from "./self.js";
import { hbars, winRows } from "./charts.js";

const MONTH_OF = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
// Ty kontra Ty sprzed kilku miesięcy: po lewej dawniej, po prawej teraz. Celność i błędy tylko z zapisanych analiz.
async function selfBox(box, allGames, month, goTo) {
  const then = selfMonth(allGames, month);
  if (!then) return;
  const of = (m) => allGames.filter((g) => g.month === m), a = of(then), b = of(month);
  const done = async (l) => (await Promise.all(l.filter((g) => g.link).map(async (game) => ({ game, res: await savedAnalysis(game).catch(() => null) })))).filter((x) => x.res?.plies).filter(enoughMoves);
  const [ra, rb] = await Promise.all([done(a), done(b)]), rows = selfRows(a, b, ra, rb);
  if (!box.isConnected || !rows.length) return;
  const old = `${MONTH_OF[Number(then.slice(5)) - 1]}`, short = (m) => monthName(m).split(" ")[0], up = rows.filter((r) => r.better > 0).length, down = rows.filter((r) => r.better < 0).length;
  const val = (v, u) => `${num(v)}${u}`, miss = ra.length < MIN_SELF ? then : rb.length < MIN_SELF ? month : "";
  box.innerHTML = `<h3>Ty kontra Ty z ${old}</h3><p class="lead">${up > down ? `Lepiej w ${up} z ${rows.length} rzeczy.` : up < down ? `Na razie dawny Ty wygrywa ${down} : ${up}.` : "Na razie remis."}</p>
    <div class="card self"><div class="self-h"><span>${esc(short(then))}</span><span>${esc(short(month))}</span></div>
    ${rows.map((r) => `<div class="self-r ${r.better > 0 ? "up" : r.better < 0 ? "down" : ""}"><b>${val(r.a, r.unit)}</b><span>${esc(r.label)}<small>${r.better > 0 ? "lepiej" : r.better < 0 ? "gorzej" : "bez zmian"}</small></span><b>${val(r.b, r.unit)}</b></div>`).join("")}
    ${miss ? `<p class="fc-hint muted">Celność i błędy porównam, gdy w obu miesiącach będzie co najmniej ${MIN_SELF} analiz. <button type="button" class="link-btn">Przejdź do: ${esc(short(miss))}</button></p>` : ""}</div>`;
  box.querySelector(".link-btn")?.addEventListener("click", () => goTo(miss));
}

const INS_SUBS = [["top", "Skrót"], ["game", "Twoja gra"], ["score", "Wyniki"]];
export function tabInsights(el, allGames) {
  // Wnioski dotyczą jednego wybranego miesiąca; dane ogólne (all-time) są w zakładkach Statystyki i Czas.
  const months = [...new Set(allGames.map((g) => g.month))].sort();
  if (!months.includes(state.insMonth)) state.insMonth = months[months.length - 1];
  const idx = months.indexOf(state.insMonth);
  const bar = document.createElement("div");
  bar.className = "month-pick";
  bar.innerHTML = `<button data-d="-1" title="Poprzedni miesiąc" ${idx <= 0 ? "disabled" : ""}>‹</button>
    <select title="Miesiąc">${months.slice().reverse().map((m) => `<option value="${m}" ${m === state.insMonth ? "selected" : ""}>${monthName(m)}</option>`).join("")}</select>
    <button data-d="1" title="Następny miesiąc" ${idx >= months.length - 1 ? "disabled" : ""}>›</button>`;
  el.appendChild(bar);
  bar.querySelector("select").addEventListener("change", (e) => { state.insMonth = e.target.value; renderTab(); });
  bar.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { state.insMonth = months[idx + Number(b.dataset.d)]; renderTab(); }));

  const month = state.insMonth;
  const games = allGames.filter((g) => g.month === month);
  const analyzable = games.filter((g) => g.link);
  // Wszystkie widoki są w dokumencie naraz, więc przełączanie nie przerywa analizy ani nie zamyka otwartej partii.
  const sub = INS_SUBS.some(([k]) => k === store.get("insSub", "top")) ? store.get("insSub", "top") : "top";
  el.insertAdjacentHTML("afterbegin", `<div class="seg small sub-seg">${INS_SUBS.map(([k, l]) => `<button type="button" data-ins="${k}">${l}</button>`).join("")}</div>`);
  el.insertAdjacentHTML("beforeend", `<div class="ins-run hidden"><span></span><i aria-hidden="true"><u></u></i><button type="button" class="primary"></button></div><div class="ins-prog"></div>
    ${INS_SUBS.map(([k]) => `<div data-pane="${k}"></div>`).join("")}`);
  const seg = el.querySelector(".sub-seg"), pane = (k) => el.querySelector(`[data-pane="${k}"]`);
  const showSub = (k) => {
    store.set("insSub", k);
    seg.querySelectorAll("button").forEach((b) => { const on = b.dataset.ins === k; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    INS_SUBS.forEach(([x]) => pane(x).classList.toggle("hidden", x !== k));
    el.querySelector(".ins-run").dataset.sub = k;
    if (window.Plotly) pane(k).querySelectorAll(".js-plotly-plot").forEach((c) => window.Plotly.Plots.resize(c));
  };
  seg.addEventListener("click", (e) => { const k = e.target.closest("[data-ins]")?.dataset.ins; if (k) showSub(k); });
  showSub(sub);

  // Miesiąc w liczbach, jeden zwarty pasek nad wnioskami.
  const cur = monthSummary(allGames, month), prev = monthSummary(allGames, prevMonth(month));
  const before = monthName(prev.month).split(" ")[0];
  // Zmiana względem poprzedniego miesiąca: partie w procentach, wygrane w punktach procentowych.
  const delta = (d, unit, tone = "") => (prev.n ? `<em class="${d > 0 ? "up" : d < 0 ? "down" : ""} ${tone}" title="w porównaniu z: ${before}">${d ? signed(d) : "0"}${unit}</em>` : "");
  const top = pane("top"), out = pane("game"), score = pane("score");
  // Najpierw co poprawić, dopiero potem liczby z miesiąca.
  const [focusBox, numbers, trainBox, billBox, remind] = Array.from({ length: 5 }, () => top.appendChild(document.createElement("div")));
  numbers.innerHTML = `<div class="duo"><div><small>Partie</small><b>${cur.n}</b>${delta(Math.round(((cur.n - prev.n) / prev.n) * 100), "%", "flat")}</div><div><small>Wygrane</small><b>${cur.winPct}%</b>${delta(cur.winPct - prev.winPct, " p.p.")}</div></div>
    ${Object.keys(cur.elo).length ? `<div class="elo-row"><small>Zmiana rankingu</small>${Object.entries(cur.elo).map(([m, e]) => `<span title="ranking ${e.end}">${m} <b class="${e.change > 0 ? "up" : e.change < 0 ? "down" : ""}">${signed(e.change)}</b></span>`).join("")}</div>` : ""}`;
  // Debiuty, kolory i sesje oceniamy na 3 miesiącach (wybrany i dwa poprzednie), żeby nie brać przypadku za słabość.
  const since = prevMonth(prevMonth(month));
  const wide = allGames.filter((g) => g.month >= since && g.month <= month);
  const drawFocus = (pats) => {
    const items = focusItems(games, pats, wide);
    if (games.length < MIN_GAMES) { focusBox.innerHTML = `<div class="info">Wskazówki pokażę od ${MIN_GAMES} partii w miesiącu.</div>`; return; }
    focusBox.innerHTML = `<section class="card focus"><h3>Co teraz poprawić</h3>${items.length
      ? items.map((x, i) => `<${x.opening ? `button type="button" data-f="${i}"` : "div"} class="fc"><span class="ii">${insIcon(x.icon)}</span><span><b>${esc(x.title || `${tOpening(x.opening, state.opLang)} ${x.color === "w" ? "białymi" : "czarnymi"}`)}</b><small>${esc(x.text)}</small></span>${x.opening ? `<span class="chev" aria-hidden="true">›</span>` : ""}</${x.opening ? "button" : "div"}>`).join("")
      : `<div class="muted">W tym miesiącu nic wyraźnie nie odstaje.</div>`}</section>`;
    focusBox.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => {
      const x = items[Number(b.dataset.f)];
      state.anaPreset = { games: new Set(wide.filter((g) => g.group === x.opening && g.color === x.color)), label: `· ${tOpening(x.opening, state.opLang)} ${x.color === "w" ? "białymi" : "czarnymi"}, 3 miesiące do: ${monthName(month)}` };
      switchTab("ana");
    }));
  };
  // Wzorce tylko z partii już przeanalizowanych (zapis w przeglądarce).
  // Od razu po wejściu pokazujemy z nich wnioski; `fresh`: wyniki właśnie skończonej analizy (gdyby zapis się nie udał).
  let showTok = 0;
  const showSaved = async (fresh = []) => {
    const tok = ++showTok, by = new Map(fresh.map((x) => [x.game.link, x.res]));
    const rs = (await Promise.all(analyzable.map(async (game) => ({ game, res: by.get(game.link) || await savedAnalysis(game).catch(() => null) })))).filter((x) => x.res?.plies);
    if (tok !== showTok || !focusBox.isConnected) return;
    const full = rs.filter(enoughMoves), missing = analyzable.length - rs.length;
    if (full.length >= 5) drawFocus(patterns(full));
    drawBill(new Map(rs.map((x) => [x.game.link, x.res])));
    // Gdy wszystko jest policzone, przycisk prowadzi do gotowych wniosków (w samej „Twojej grze” jest zbędny).
    allDone = !missing;
    runBox.classList.toggle("hidden", !analyzable.length);
    runBox.classList.toggle("done", allDone);
    runBox.firstElementChild.innerHTML = `Przeanalizowane <b>${rs.length} z ${analyzable.length}</b>`;
    runBox.querySelector("u").style.width = `${pct(rs.length, analyzable.length)}%`;
    goLabel = allDone ? "Zobacz moją grę" : rs.length ? "Dokończ" : "Analizuj";
    if (!goBtn.dataset.running) goBtn.textContent = goLabel;
    if (!rs.length) { out.innerHTML = `<div class="info">Tu pojawią się Twoje błędy i wzorce, gdy przeanalizujesz partie przyciskiem powyżej.</div>`; return; }
    const [eng, prev, older] = await Promise.all([engine().catch(() => null), getPrev().catch(() => []), getOlder().catch(() => [])]);
    if (!eng || tok !== showTok || !out.isConnected) return;
    const paint = () => {
      renderBatch(out, rs, eng, prev, [...older, ...rs], true);
      trainBox.innerHTML = "";
      trainAllBox(trainBox, full, "Ćwicz swoje błędy");
    };
    // Otwarta partia albo ćwiczenia: nie podmieniamy ich pod ręką.
    if (!document.querySelector(".sf-panel, .tr-full")) return paint();
    prog.innerHTML = `<button type="button" class="link-btn">Pokaż nowe wnioski (${rs.length} partii)</button>`;
    prog.firstElementChild.addEventListener("click", () => { prog.innerHTML = ""; paint(); });
  };
  drawFocus([]);
  const drawBill = (by) => {
    const b = ratingBill(games, (g) => by.get(g.link));
    if (games.length < MIN_GAMES || !b.rows.length) { billBox.innerHTML = ""; return; }
    billBox.innerHTML = `<details class="card focus bill"><summary><span><b>Rachunek za ranking</b><small>Ile punktów kosztowały powtarzające się powody</small></span><span class="bill-sum">ok. −${b.total} pkt</span></summary>${b.rows.map((r, i) =>
      `<button type="button" data-b="${i}" class="fc"><span class="ii">${insIcon(r.icon)}</span><span><b>${esc(r.title)}</b><small>${plGames(r.n)}, ok. −${r.cost} pkt</small></span><span class="chev" aria-hidden="true">›</span></button>`).join("")}
      <div class="muted fc-hint">Szacunek, nie dokładny wynik: wygrana daje Ci zwykle ${b.win} pkt, porażka zabiera ${b.loss}, a każda partia liczy się z szansą, jaką w niej miałeś.${b.analyzed < b.n ? ` Wypuszczone wygrane i poddania widać tylko w przeanalizowanych partiach (${b.analyzed} z ${b.n}).` : ""}</div></details>`;
    billBox.querySelectorAll("[data-b]").forEach((x) => x.addEventListener("click", () => {
      const r = b.rows[Number(x.dataset.b)];
      state.anaPreset = { games: new Set(r.games), label: `· ${r.title.toLowerCase()}, ${monthName(month)}` };
      switchTab("ana");
    }));
  };
  drawBill(new Map());
  backupReminder(remind);
  // Poprzedni miesiąc: tylko partie już przeanalizowane (z zapisu w przeglądarce), do porównania trendu.
  const getPrev = async () => {
    const pm = prevMonth(month), out = [];
    for (const g of allGames) if (g.month === pm && g.link) { const res = await savedAnalysis(g); if (res?.plies) out.push({ game: g, res }); }
    return out;
  };
  // Ślepe plamy: do tego także zapisane analizy z 5 wcześniejszych miesięcy.
  const getOlder = async () => {
    let from = month;
    for (let i = 0; i < 5; i++) from = prevMonth(from);
    const list = allGames.filter((g) => g.month >= from && g.month < month && g.link);
    return (await Promise.all(list.map(async (game) => ({ game, res: await savedAnalysis(game).catch(() => null) })))).filter((x) => x.res?.plies);
  };
  const runBox = el.querySelector(".ins-run"), goBtn = runBox.querySelector("button"), prog = el.querySelector(".ins-prog");
  let goLabel = "", allDone = false;
  const runMonth = batchRunner(goBtn, prog, out, () => goLabel, showSaved);
  goBtn.addEventListener("click", () => {
    if (!goBtn.dataset.running) showSub("game"); // postęp i wnioski są w „Twojej grze”
    if (goBtn.dataset.running || !allDone) runMonth(() => analyzable.slice().sort((a, b) => b.endTs - a.endTs));
  });
  showSaved();

  const versus = score.appendChild(document.createElement("div"));
  selfBox(versus, allGames, month, (m) => { state.insMonth = m; store.set("insSub", "game"); renderTab(); }).catch(() => { /* bez porównania reszta działa */ });

  // Wyniki: przy każdej części najpierw wniosek, pod nim paski.
  const part = (title, text) => score.insertAdjacentHTML("beforeend", `<h3>${esc(title)}</h3>${text ? `<p class="lead">${text}</p>` : ""}`);
  const op = (o) => `<b>${esc(tOpening(o.name, state.opLang))}</b> (${o.winPct}% z ${o.n})`;
  if (cur.best) part("Debiuty", `Najlepszy: ${op(cur.best)}${cur.worst ? `<br>Najsłabszy: ${op(cur.worst)}` : ""}`);

  const drop = sessionDrop(wide, SESSION_GAP);
  part("Kolejne partie w sesji", drop
    ? `Od ${drop.k}. partii wygrywasz wyraźnie rzadziej: ${drop.winPct}%, wcześniej ${drop.beforePct}% (ostatnie 3 miesiące). Dobry moment na przerwę.`
    : "Nie widać, żeby kolejne partie szły Ci gorzej.");
  hbars(score, "", winRows(sessionIndexWin(games), SESSION_ORDER).map((x) => ({ ...x, label: `${x.label}. partia`.replace("+.", "+") })), { mid: true });

  const diff = ratingDiffWin(games);
  const weak = [DIFF_ORDER[0], DIFF_ORDER[1]].map((k) => diff.get(k)).filter(Boolean);
  const wn = weak.reduce((s, e) => s + e.n, 0), ww = weak.reduce((s, e) => s + e.w, 0);
  part("Siła rywala", `${wn >= SMALL_SAMPLE ? `Z rywalami słabszymi o ponad 100 pkt wygrywasz ${pct(ww, wn)}% (${plGames(wn)}).` : "Ranking rywala minus Twój."}`);
  hbars(score, "", winRows(diff, DIFF_ORDER), { mid: true });

  const qr = quickResigns(games);
  part("Szybkie poddania", qr.n
    ? `Przed 20. ruchem: ${qr.n}, czyli ${qr.pct}% porażek. Najczęściej: ${qr.byGroup.map((o) => `<b>${esc(tOpening(o.name, state.opLang))}</b> (${o.n})`).join(", ")}.`
    : "Brak w tym miesiącu. Walczysz do końca 💪");
  score.insertAdjacentHTML("beforeend", how(`Paski pokazują procent wygranych, a kreska w środku to 50%. Przygaszone paski to mniej niż ${SMALL_SAMPLE} partii, więc mogą być przypadkowe. Nowa sesja zaczyna się po przerwie dłuższej niż 2 godziny. Szybkie poddanie to także porzucona partia.`));
}
