// Zakładka „Pojedynek” w porównaniu: 1 na 1, Kto lepszy, W czasie. Obliczenia są w duel.js.
// `ui` to narzędzia z app.js (wykresy, ikony, nazwy), żeby nie powielać ich tutaj.
import { counts, groupWin, pct, openingTable } from "./stats.js?v=152";
import { DAYS } from "./parse.js?v=152";
import {
  directGames, balance, leadChanges, streaks, matches, rematches, periods, byPeriod, records, splits, directTempo,
  forecast, sharedMode, categories, styleOf, repertoireMatch, titles, eloDays, eloGap, eloByGame, milestones,
} from "./duel.js?v=152";

const SUBS = [["h2h", "1 na 1"], ["who", "Kto lepszy"], ["time", "W czasie"]];
const date = (day) => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
const one = (v) => v.toFixed(1).replace(".", ",");
const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
const times = (n) => (n === 1 ? "raz" : `${n} razy`);
const plural = (n, a, b, c) => `${n} ${n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
// Plotly nie zna color-mix, więc przezroczystość dopisujemy do koloru #rrggbb.
const fade = (hex) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}80` : hex);
const inRow = (n) => plural(n, "wygrana", "wygrane", "wygranych");

export function tabDuel(el, g1, g2, ui) {
  const cur = SUBS.some(([k]) => k === ui.store.get("duelSub", "h2h")) ? ui.store.get("duelSub", "h2h") : "h2h";
  const bar = document.createElement("div");
  bar.className = "seg small sub-seg";
  bar.innerHTML = SUBS.map(([k, l]) => `<button data-sub="${k}" class="${k === cur ? "on" : ""}" aria-pressed="${k === cur}">${l}</button>`).join("");
  bar.addEventListener("click", (e) => {
    const k = e.target.closest("[data-sub]")?.dataset.sub;
    if (!k || k === cur) return;
    ui.store.set("duelSub", k);
    ui.rerender();
  });
  el.appendChild(bar);
  ({ h2h: duelDirect, who: duelWho, time: duelTime })[cur](el, g1, g2, ui);
}

// Rankingi porównujemy tylko w obrębie platformy rywala; przy połączonych kontach bierzemy to ostatnio używane.
function rated(games, plat) {
  const l = games.filter((g) => g.platform === plat), acc = l.at(-1)?.account;
  return l.filter((g) => g.account === acc);
}

const add = (el, html) => { el.insertAdjacentHTML("beforeend", html); return el.lastElementChild; };
const note = (el, text) => add(el, `<div class="info small">${text}</div>`);
const face = (p, cls) => `<span class="duel-face ${cls}">${p.avatar ? `<img src="${p.avatar.replace(/"/g, "&quot;")}" alt="" onerror="this.remove()">` : ""}<i>${p.name[0].toUpperCase()}</i></span>`;
const chips = (h) => `<span class="duel-form">${h.map((g) => `<i class="${{ W: "me", D: "draw", L: "opp" }[g.result]}">${{ W: "W", D: "R", L: "P" }[g.result]}</i>`).join("")}</span>`;
// Podzielony pasek: lewa strona moja, prawa rywala, remisy w środku.
const splitBar = (w, d, l) => { const n = w + d + l || 1; return `<span class="duel-bar">${[["me", w], ["draw", d], ["opp", l]].filter(([, v]) => v).map(([c, v]) => `<i class="${c}" style="flex:${v / n}"></i>`).join("")}</span>`; };

// Nagłówek pojedynku: twarze, wynik i jedno zdanie, co z niego wynika.
function board(el, ui, a, b, mid, text) {
  const { esc, me, opp } = ui;
  return add(el, `<section class="card duel-board"><div class="duel-top">
    <div class="duel-side">${face(me, "me")}<b title="${esc(me.name)}">${esc(me.name)}</b></div>
    <div class="duel-score${`${a}${b}`.length > 4 ? " long" : ""}"><b>${a}<span>:</span>${b}</b><small>${esc(mid)}</small></div>
    <div class="duel-side">${face(opp, "opp")}<b title="${esc(opp.name)}">${esc(opp.name)}</b></div></div>${text}</section>`);
}

// ---------------------------------------------------------------- 1 na 1
function forecastBox(el, h, ui, empty) {
  const { esc, me, opp } = ui, rows = forecast(rated(me.games, opp.plat), rated(opp.games, opp.plat), h);
  if (!rows.length) return;
  add(el, `<section class="card focus"><h3>Gdybyście zagrali dziś 10 partii</h3><div class="duel-rows">${rows.map((r) => {
    const x = Math.round(r.p * 10);
    return `<div class="duel-row"><b>${x}</b><span>${r.mode}<small>${r.elo} kontra ${r.oppElo}</small></span><b>${10 - x}</b>${splitBar(r.p, 0, 1 - r.p)}</div>`;
  }).join("")}</div><div class="muted fc-hint">Szacunek punktów z aktualnych rankingów${empty ? "" : " i Waszych ostatnich partii"}. Po lewej ${esc(me.short)}, po prawej ${esc(opp.short)}.</div></section>`);
}

function duelDirect(el, g1, g2, ui) {
  const { esc, me, opp, plot, chartBox, css, plGames, tOpening, tReason, openGames, isNarrow } = ui;
  const h = directGames(g1, opp.user, opp.plat), A = esc(me.short), B = esc(opp.short);
  if (!h.length) {
    note(el, `Nie widać wspólnych partii ${esc(me.name)} i ${esc(opp.name)} na ${opp.plat}${ui.filtered ? " przy obecnych filtrach" : ""}. Porównanie statystyk jest obok, w „Kto lepszy” i „W czasie”.`);
    return forecastBox(el, [], ui, true);
  }
  const c = counts(h), bal = balance(h), st = streaks(h), lead = leadChanges(h), last = h.at(-1);
  const form = h.slice(-10), f = counts(form);

  // Zdanie pod wynikiem: kto prowadzi i czy ostatnio nie jest odwrotnie.
  const diff = c.W - c.L, who = diff > 0 ? A : B;
  let line = diff ? `Prowadzi <b>${who}</b>, przewaga: ${inRow(Math.abs(diff))}.` : "Idealny remis: następna wygrana daje prowadzenie.";
  if (form.length === 10 && Math.abs(f.W - f.L) >= 2) {
    const hot = f.W > f.L;
    line += hot === diff > 0 && diff ? ` Ostatnie 10 partii to potwierdza (${f.W}:${f.L}).` : ` W ostatnich 10 partiach lepiej idzie jednak <b>${hot ? A : B}</b> (${f.W}:${f.L}).`;
  }
  const box = board(el, ui, c.W, c.L, c.D ? plural(c.D, "remis", "remisy", "remisów") : "bez remisów", `${splitBar(c.W, c.D, c.L)}<p>${line}</p>
    <div class="duel-last"><span class="muted">Ostatnie ${form.length}</span>${chips(form)}</div>
    <div class="duel-foot"><span class="muted">${plGames(h.length)} od ${date(h[0].day)}, ostatnia ${date(last.day)}</span><button type="button" class="link-btn" id="duel-share">Wyślij wynik</button></div>`);
  box.querySelector("#duel-share").addEventListener("click", async () => {
    const text = `♟ ${me.name} ${c.W} : ${c.L} ${opp.name}${c.D ? ` (remisy: ${c.D})` : ""}\nOstatnie ${form.length}: ${f.W}:${f.L}. Razem ${plGames(h.length)} od ${date(h[0].day)}.`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(text); ui.toast("Wynik skopiowany"); } catch { ui.toast("Nie udało się skopiować"); }
  });

  // Przewaga po każdej partii: nad zerem prowadzę ja, pod zerem rywal.
  if (h.length >= 3) {
    const x = [0, ...h.map((_, i) => i + 1)], y = [0, ...bal], hi = Math.max(...y), lo = Math.min(...y);
    const area = (vals, name, col) => ({ type: "scatter", mode: "lines", name, x, y: vals, line: { color: css(col), width: 0, shape: "hv" }, fill: "tozeroy", fillcolor: fade(css(col)), hoverinfo: "skip" });
    const tick = isNarrow() ? 4 : 7, at = [...new Set(Array.from({ length: Math.min(tick, h.length) }, (_, i) => Math.round((i * (h.length - 1)) / Math.max(1, Math.min(tick, h.length) - 1))))];
    const marks = [[hi, me.short, "bottom"], [lo, opp.short, "top"]].filter(([v]) => v).map(([v, n, anchor]) => ({ x: y.indexOf(v), y: v, text: `${esc(n)} +${Math.abs(v)}`, showarrow: false, yanchor: anchor, yshift: v > 0 ? 3 : -3, xanchor: y.indexOf(v) > h.length * .8 ? "right" : y.indexOf(v) < h.length * .2 ? "left" : "center", font: { color: css("--text"), size: 12 } }));
    const pad = Math.max(1, (hi - lo) * .16);
    const marksY = [0, ...[lo, hi].filter((v) => Math.abs(v) > (hi - lo) * .08)]; // bez liczb nachodzących na zero
    plot(chartBox(el, "Kto prowadził i o ile"), [
      area(y.map((v) => Math.max(0, v)), `Prowadzi ${me.short}`, "--p1"), area(y.map((v) => Math.min(0, v)), `Prowadzi ${opp.short}`, "--p2"),
      { type: "scatter", mode: "lines", showlegend: false, x, y, line: { width: 1.5, color: css("--text"), shape: "hv" }, customdata: ["start", ...h.map((g) => date(g.day))], text: ["0:0", ...h.map((_, i) => { const k = counts(h.slice(0, i + 1)); return `${k.W}:${k.L}`; })], hovertemplate: "Partia %{x} (%{customdata})<br>Wynik %{text}<extra></extra>" },
    ], { annotations: marks, xaxis: { tickvals: at.map((i) => i + 1), ticktext: at.map((i) => `${h[i].day.slice(5, 7)}.${h[i].day.slice(0, 4)}`) }, yaxis: { range: [lo - pad, hi + pad], tickvals: marksY, ticktext: marksY.map(Math.abs), zeroline: true, zerolinecolor: css("--muted") }, margin: { l: 34, r: 14, t: 40, b: 36 } });
  }

  // Wygrane w kolejnych okresach, moje w górę, rywala w dół.
  const per = periods(h);
  if (per.keys.length > 1) {
    const rows = byPeriod(h, per).slice(-15), won = [rows.filter((r) => r.w > r.l).length, rows.filter((r) => r.l > r.w).length];
    const bars = (k, name, col, s) => ({ type: "bar", name, x: rows.map((r) => r.key), y: rows.map((r) => s * r[k]), text: rows.map((r) => r[k] || ""), textposition: "outside", cliponaxis: false, textfont: { color: css("--text") }, marker: { color: css(col) }, hovertemplate: `%{x}: %{text}<extra>${esc(name)}</extra>` });
    const top = Math.max(...rows.flatMap((r) => [r.w, r.l])) * 1.2;
    const names = { miesiąc: ["Miesiąc po miesiącu", "Miesiące"], kwartał: ["Kwartał po kwartale", "Kwartały"], rok: ["Rok po roku", "Lata"] }[per.unit];
    plot(chartBox(el, names[0]), [bars("w", me.short, "--p1", 1), bars("l", opp.short, "--p2", -1)], { barmode: "relative", bargap: .3, xaxis: { type: "category", nticks: isNarrow() ? 5 : 15, tickangle: 0 }, yaxis: { visible: false, range: [-top, top] }, margin: { l: 10, r: 10, t: 40, b: 36 } });
    note(el, `${names[1]} wygrane: ${A} ${won[0]}, ${B} ${won[1]}. Liczby na słupkach to wygrane partie.`);
  }

  forecastBox(el, h, ui, false);

  // Mecze, serie i rekordy.
  const ms = matches(h), mw = ms.filter((m) => m.w > m.l).length, ml = ms.filter((m) => m.l > m.w).length, re = rematches(h);
  const facts = [], fact = (icon, title, text, games = null) => facts.push({ icon, title, text, games });
  const name = (w) => (w === "me" ? A : w === "opp" ? B : "Remis");
  if (st.now?.n >= 2) fact("⚡", `Teraz seria: ${name(st.now.who)}, ${st.now.n} z rzędu`, "Trwa do najbliższej porażki albo remisu.");
  if (st.me?.n >= 2 || st.opp?.n >= 2) fact("🏁", "Najdłuższe serie wygranych", [["me", st.me], ["opp", st.opp]].filter(([, s]) => s).map(([w, s]) => `${name(w)} ${s.n} (${date(s.to.day)})`).join(", "));
  if (h.length >= 5) fact("🔄", lead.n ? `Prowadzenie zmieniło się ${times(lead.n)}` : "Prowadzenie ani razu się nie zmieniło", lead.last ? `Ostatnio ${date(lead.last.day)}.` : `Od początku na czele: ${diff ? who : "raz jedna, raz druga strona"}.`);
  const rr = [["me", re.me], ["opp", re.opp]].filter(([, r]) => r.n >= 5);
  if (rr.length) fact("🎯", "Skuteczność w rewanżach", `${rr.map(([w, r]) => `${name(w)} ${pct(r.w, r.n)}% (${r.w} z ${r.n})`).join(", ")}. Partia zaraz po własnej porażce.`);
  const tempo = directTempo(h, opp.games);
  if (tempo) fact("⏱", `Szybciej gra ${tempo.me < tempo.opp ? A : B}`, `Średnio na ruch: ${A} ${one(tempo.me)} s, ${B} ${one(tempo.opp)} s.`);
  for (const r of records(h)) {
    if (r.kind === "mate") fact("♚", `Najszybszy mat: ${name(r.who)}, ${r.value}. ruch`, date(r.game.day), [r.game]);
    if (r.kind === "upset") fact("📉", `Największa niespodzianka: ${name(r.who)}`, `Wygrana mimo rankingu niższego o ${r.value} pkt, ${date(r.game.day)}`, [r.game]);
    if (r.kind === "long") fact("🧩", `Najdłuższa partia: ${r.value} ruchów`, `${r.who ? `Wygrywa ${name(r.who)}` : "Remis"}, ${date(r.game.day)}`, [r.game]);
  }
  const busy = ms.reduce((b, m) => (m.games.length > (b?.games.length || 3) ? m : b), null);
  if (busy) fact("♞", `Najdłuższy mecz: ${plGames(busy.games.length)} bez przerwy`, `${date(busy.day)}, wynik ${busy.w}:${busy.l}`, busy.games);
  const factBox = add(el, `<section class="card focus"><h3>Smaczki z Waszej rywalizacji</h3>${facts.map((x, i) => `<${x.games ? `button type="button" data-f="${i}"` : "div"} class="fc"><span class="ii">${ui.insIcon(x.icon)}</span><span><b>${x.title}</b><small>${x.text}</small></span>${x.games ? `<span class="chev" aria-hidden="true">›</span>` : ""}</${x.games ? "button" : "div"}>`).join("")}</section>`);
  if (!facts.length) factBox.remove();
  factBox.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => openGames(facts[Number(b.dataset.f)].games, `· kontra ${opp.name}`)));

  if (ms.length >= 2) {
    const list = ms.slice(-8).reverse();
    const mb = add(el, `<section class="card focus"><h3>Mecze <span class="duel-sum">${mw} : ${ml}</span></h3><div class="muted">Partie grane jedna po drugiej liczą się jako jeden mecz. Nowy zaczyna się po 2 godzinach przerwy.</div>
      <div class="duel-matches">${list.map((m, i) => `<button type="button" data-m="${i}" class="${m.w > m.l ? "me" : m.l > m.w ? "opp" : ""}"><b>${m.w} : ${m.l}</b><small>${date(m.day)}</small></button>`).join("")}</div></section>`);
    mb.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => { const m = list[Number(b.dataset.m)]; openGames(m.games, `· mecz ${date(m.day)}`); }));
  }

  // Gdzie kto ma przewagę.
  const row = (label, w, d, l, sub = "") => `<div class="duel-row"><b>${w}</b><span>${label}${sub ? `<small>${sub}</small>` : ""}</span><b>${l}</b>${splitBar(w, d, l)}</div>`;
  const rem = (d) => (d ? plural(d, "remis", "remisy", "remisów") : "");
  const sp = splits(h);
  const why = [["W", me], ["L", opp]].map(([r, p]) => { const l = h.filter((g) => g.result === r); return { p, items: openingTable(l, (g) => tReason(g.reason), 4), n: l.length }; }).filter((x) => x.n);
  add(el, `<section class="card focus"><h3>Gdzie kto ma przewagę</h3><div class="duel-key"><span class="me">${A}</span><span class="opp">${B}</span></div>
    ${sp.map((s) => `<h4>${s.title}</h4><div class="duel-rows">${s.rows.map((r) => row(r.label, r.w, r.d, r.l, rem(r.d))).join("")}</div>`).join("")}
    <h4>Jak kończą się wygrane</h4>${why.map((x) => `<div class="duel-why"><b>${esc(x.p.short)}</b> ${x.items.map((i) => `${esc(i.name)} ${pct(i.n, x.n)}%`).join(" · ")}</div>`).join("")}</section>`);

  const ops = openingTable(h, (g) => g.group, 8).filter((o) => o.n >= 2);
  if (ops.length) {
    const ob = add(el, `<section class="card focus"><h3>Debiuty w Waszych partiach</h3><div class="duel-rows">${ops.map((o, i) => `<button type="button" data-o="${i}" class="duel-row"><b>${o.w}</b><span>${esc(tOpening(o.name))}<small>${plGames(o.n)}</small></span><b>${o.l}</b>${splitBar(o.w, o.d, o.l)}</button>`).join("")}</div></section>`);
    ob.querySelectorAll("[data-o]").forEach((b) => b.addEventListener("click", () => { const o = ops[Number(b.dataset.o)]; openGames(h.filter((g) => g.group === o.name), `· ${tOpening(o.name)} kontra ${opp.name}`); }));
  }
  const all = add(el, `<button type="button" class="more">Zobacz wszystkie wspólne partie (${h.length})</button>`);
  all.addEventListener("click", () => openGames(h, `· kontra ${opp.name}`));
}

// ---------------------------------------------------------------- Kto lepszy
function duelWho(el, g1, g2, ui) {
  const { esc, me, opp, tOpening } = ui, A = esc(me.short), B = esc(opp.short);
  if (!g1.length || !g2.length) return note(el, "Brak partii jednego z graczy dla wybranych filtrów.");
  const same = me.platforms.includes(opp.plat);
  const cats = categories(g1, g2, same), a = cats.filter((c) => c.winner === "me").length, b = cats.filter((c) => c.winner === "opp").length;
  if (!cats.length) note(el, "Za mało partii, żeby uczciwie porównać kategorie.");
  else {
    const even = cats.length - a - b;
    const verdict = a === b ? "Na tę chwilę równo." : Math.abs(a - b) <= 2 ? `Minimalnie lepiej wypada <b>${a > b ? A : B}</b>.` : `Wyraźnie lepiej wypada <b>${a > b ? A : B}</b>.`;
    board(el, ui, a, b, even ? `remisy: ${even}` : "kategorie", `${splitBar(a, even, b)}<p>${verdict} Punkt za każdą kategorię poniżej.</p>`);
    const val = (v, unit) => (unit === "±" ? signed(v) : `${v}${unit}`);
    // Pasek pokazuje różnicę od środka w stronę lepszego; skala osobna dla rankingu, procentów i serii.
    const strength = (c) => Math.min(1, Math.abs(c.a - c.b) / (c.unit === "%" ? 25 : c.group === "Ranking" ? 400 : c.unit === "±" ? 100 : Math.max(c.a, c.b, 1)));
    add(el, `<section class="card focus"><h3>Kategoria po kategorii</h3><div class="duel-key"><span class="me">${A}</span><span class="opp">${B}</span></div>${[...new Set(cats.map((c) => c.group))].map((g) => `<h4>${g}</h4><div class="duel-rows">${cats.filter((c) => c.group === g).map((c) =>
      `<div class="duel-row tug ${c.winner || ""}"><b class="a">${val(c.a, c.unit)}</b><span>${esc(c.label)}${c.hint ? `<small>${esc(c.hint)}</small>` : ""}</span><b class="b">${val(c.b, c.unit)}</b><span class="duel-tug"><i style="width:${c.winner ? Math.max(3, strength(c) * 50) : 0}%"></i></span></div>`).join("")}</div>`).join("")}
      <div class="muted fc-hint">Różnice do 2 punktów procentowych i do 10 punktów rankingu to remis. Każdy gra z innymi rywalami, więc wygrane w procentach nie mówią wszystkiego.${same ? "" : ` Rankingów nie porównuję, bo to różne serwisy: ${esc(me.platforms.join(" i "))} oraz ${opp.plat}.`}</div></section>`);
  }

  const mode = sharedMode(g1, g2) || g1.at(-1).mode, tt = titles(g1, g2, mode);
  if (tt.length) add(el, `<section class="card focus"><h3>Tytuły</h3>${tt.map((t) => `<div class="fc duel-title"><span class="ii ${t.who}">${ui.insIcon("🏁")}</span><span><b>${t.title}: ${t.who === "me" ? A : B}</b><small>${t.why}</small></span></div>`).join("")}</section>`);

  const x = styleOf(g1, mode), y = styleOf(g2, mode), rows = [], push = (l, f) => { const [p, q] = [f(x), f(y)]; if (p !== null || q !== null) rows.push([l, p ?? "–", q ?? "–"]); };
  push("Partie", (s) => s.n); push("Czas gry", (s) => `${Math.round(s.hours)} h`); push("Ulubiony tryb", (s) => s.mode);
  push(`Czas na ruch, ${mode}`, (s) => (s.tempo === null ? null : `${one(s.tempo)} s`)); push("Średnia partia", (s) => `${Math.round(s.moves)} ruchów`);
  push("Wygrane matem", (s) => (s.matePct === null ? null : `${s.matePct}%`));
  push("Białymi najczęściej", (s) => s.white && esc(tOpening(s.white))); push("Czarnymi najczęściej", (s) => s.black && esc(tOpening(s.black)));
  push("Ulubiona pora", (s) => s.part.replace(/ \(.*/, "")); push("Ulubiony dzień", (s) => DAYS[s.dow]);
  const rep = repertoireMatch(g1, g2);
  add(el, `<section class="card focus"><h3>Styl gry</h3><table class="duel-style"><thead><tr><th>${A}</th><th></th><th>${B}</th></tr></thead><tbody>${rows.map(([l, p, q]) => `<tr><td>${p}</td><th scope="row">${esc(l)}</th><td>${q}</td></tr>`).join("")}</tbody></table>
    ${rep === null ? "" : `<div class="muted fc-hint">Zgodność debiutów: <b>${rep}%</b>. ${rep >= 60 ? "Gracie bardzo podobne otwarcia." : rep >= 35 ? "Część otwarć macie wspólną." : "Gracie zupełnie inne otwarcia."}</div>`}</section>`);
}

// ---------------------------------------------------------------- W czasie
function duelTime(el, g1, g2, ui) {
  const { esc, me, opp, plot, chartBox, css, isNarrow } = ui, A = esc(me.short), B = esc(opp.short);
  if (!g1.length || !g2.length) return note(el, "Brak partii jednego z graczy dla wybranych filtrów.");
  const r1 = rated(g1, opp.plat), r2 = rated(g2, opp.plat);
  const modes = ["Rapid", "Blitz", "Bullet"].filter((m) => r1.some((g) => g.mode === m) && r2.some((g) => g.mode === m));
  const line = (x, y, name, col, extra = {}) => ({ type: "scatter", mode: "lines", name, x, y, line: { color: css(col), width: 2 }, ...extra });
  const legend = { orientation: "h", y: 1.02, yanchor: "bottom", x: 0, xanchor: "left" };
  if (!modes.length) note(el, me.platforms.includes(opp.plat) ? "Nie macie wspólnego trybu gry, więc nie ma czego porównać w rankingu." : `Rankingów z różnych serwisów nie da się uczciwie zestawić (${esc(me.platforms.join(" i "))} oraz ${opp.plat}). Poniżej to, co porównać można.`);
  else {
    const saved = ui.store.get("duelMode", ""), mode = modes.includes(saved) ? saved : sharedMode(r1, r2);
    if (modes.length > 1) {
      const bar = add(el, `<div class="seg small sub-seg">${modes.map((m) => `<button data-mode="${m}" class="${m === mode ? "on" : ""}" aria-pressed="${m === mode}">${m}</button>`).join("")}</div>`);
      bar.addEventListener("click", (e) => { const m = e.target.closest("[data-mode]")?.dataset.mode; if (m && m !== mode) { ui.store.set("duelMode", m); ui.rerender(); } });
    }
    const gap = eloGap(r1, r2, mode);
    const lead = gap.now ? `W ${mode} wyżej jest teraz <b>${gap.now > 0 ? A : B}</b>, o ${Math.abs(gap.now)} pkt, nieprzerwanie od ${date(gap.since)}.` : `W ${mode} macie teraz identyczny ranking.`;
    const tops = [[A, gap.top], [B, gap.low]].filter(([, t]) => t).map(([n, t]) => `${n} +${Math.abs(t.gap)} (${date(t.day)})`).join(", ");
    add(el, `<div class="callout">${lead}${gap.changes ? ` Wyprzedzaliście się ${times(gap.changes)}.` : ""}${tops ? `<br><span class="muted">Największa przewaga: ${tops}</span>` : ""}</div>`);

    const e1 = eloDays(r1, mode), e2 = eloDays(r2, mode), xaxis = { type: "date", tickformat: "%m.%Y", nticks: isNarrow() ? 4 : 8 };
    const hover = (n) => ({ hovertemplate: `%{x|%d.%m.%Y}: %{y}<extra>${esc(n)}</extra>` });
    plot(chartBox(el, `Ranking ${mode}`), [line(e1.map((d) => d.day), e1.map((d) => d.elo), me.short, "--p1", hover(me.short)), line(e2.map((d) => d.day), e2.map((d) => d.elo), opp.short, "--p2", hover(opp.short))], { xaxis, legend, margin: { l: 44, r: 14, t: 40, b: 36 } });
    if (gap.series.length > 2) {
      const x = gap.series.map((d) => d.day), v = gap.series.map((d) => d.gap);
      const area = (vals, n, col) => line(x, vals, n, col, { line: { color: css(col), width: 0, shape: "hv" }, fill: "tozeroy", fillcolor: fade(css(col)), hoverinfo: "skip" });
      const lo = Math.min(0, ...v), hi = Math.max(0, ...v), pad = (hi - lo) * .08 || 10;
      const step = [25, 50, 100, 200, 500].find((s) => (hi - lo) / s <= 5) || 1000, ticks = [];
      for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
      plot(chartBox(el, "Kto był wyżej w rankingu"), [area(v.map((n) => Math.max(0, n)), `Wyżej ${me.short}`, "--p1"), area(v.map((n) => Math.min(0, n)), `Wyżej ${opp.short}`, "--p2"),
        line(x, v, "", "--p1", { showlegend: false, line: { width: 1.2, color: css("--text"), shape: "hv" }, text: v.map((n) => (n ? `${n > 0 ? A : B} +${Math.abs(n)}` : "równo")), hovertemplate: "%{x|%d.%m.%Y}: %{text}<extra></extra>" })],
      { xaxis, legend, yaxis: { range: [lo - pad, hi + pad], tickvals: ticks, ticktext: ticks.map(Math.abs), zeroline: true, zerolinecolor: css("--muted") }, margin: { l: 44, r: 14, t: 40, b: 36 } });
    }

    // Od pierwszej partii, bez względu na filtry i daty.
    const f1 = rated(me.games, opp.plat), f2 = rated(opp.games, opp.plat), p1 = eloByGame(f1, mode), p2 = eloByGame(f2, mode);
    if (p1.length > 20 && p2.length > 20) {
      const hg = (n) => ({ hovertemplate: `po %{x} partiach: %{y}<extra>${esc(n)}</extra>` });
      plot(chartBox(el, "Kto szybciej się rozwija"), [line(p1.map((d) => d.n), p1.map((d) => d.elo), me.short, "--p1", hg(me.short)), line(p2.map((d) => d.n), p2.map((d) => d.elo), opp.short, "--p2", hg(opp.short))], { legend, xaxis: { title: { text: "Liczba rozegranych partii" }, nticks: isNarrow() ? 5 : 8 }, margin: { l: 44, r: 14, t: 40, b: 62 } });
      const n = Math.min(p1.at(-1).n, p2.at(-1).n), at = (l) => l.filter((g) => g.mode === mode && g.elo)[n - 1].elo, [x, y] = [at(f1), at(f2)];
      note(el, `Po tylu samych partiach (${n}): ${A} ${x}, ${B} ${y}. ${Math.abs(x - y) <= 10 ? "Idziecie łeb w łeb." : `Szybciej w górę idzie ${x > y ? A : B}.`}`);
    }
    // Progi zdobyte przez oboje i najwyżej trzy kolejne, które ma na razie jedna osoba.
    const levels = milestones(f1, f2, mode), solo = levels.filter((m) => !(m.me || m.had.me) || !(m.opp || m.had.opp)).slice(-3);
    const ml = levels.filter((m) => solo.includes(m) || ((m.me || m.had.me) && (m.opp || m.had.opp))).slice(0, 9);
    if (ml.length) {
      const cell = (m, k) => (m.had[k] ? `<span class="muted">od startu</span>` : m[k] ? `<b>${date(m[k].day)}</b><small>po ${m[k].n} partiach</small>` : `<span class="muted">jeszcze nie</span>`);
      add(el, `<section class="card focus"><h3>Wyścig po kolejne setki</h3><table class="duel-style race"><thead><tr><th>${A}</th><th>${mode}</th><th>${B}</th></tr></thead><tbody>${ml.map((m) => `<tr><td class="${m.first === "me" ? "first me" : ""}">${cell(m, "me")}</td><th scope="row">${m.level}</th><td class="${m.first === "opp" ? "first opp" : ""}">${cell(m, "opp")}</td></tr>`).join("")}</tbody></table>
        <div class="muted fc-hint">Podświetlona data: kto pierwszy przekroczył próg. „Od startu” to poziom, od którego ktoś zaczynał, gdy ranking się ustalił. Wykres rozwoju i wyścig liczą całą historię, bez filtrów.</div></section>`);
    }
  }

  // Skuteczność w czasie działa też między serwisami.
  const per = periods([...g1, ...g2]), MIN = 10;
  if (per.keys.length > 1) {
    const s = [g1, g2].map((l) => { const m = groupWin(l, per.keyOf); return per.keys.map((k) => ((m.get(k)?.n || 0) >= MIN ? m.get(k) : null)); });
    if (s.every((l) => l.filter(Boolean).length > 1)) {
      const tr = (l, n, col) => line(per.keys, l.map((e) => e?.winPct ?? null), n, col, { mode: "lines+markers", marker: { size: 8, color: css(col) }, connectgaps: true, customdata: l.map((e) => e?.n || 0), hovertemplate: `%{x}: %{y}% z %{customdata} partii<extra>${esc(n)}</extra>` });
      plot(chartBox(el, "Procent wygranych w czasie"), [tr(s[0], me.short, "--p1"), tr(s[1], opp.short, "--p2")], { ...ui.line50, legend, xaxis: { type: "category", categoryorder: "array", categoryarray: per.keys, nticks: isNarrow() ? 4 : 10, tickangle: 0 }, yaxis: { ticksuffix: "%" }, margin: { l: 44, r: 14, t: 40, b: 36 } });
      let a = 0, b = 0;
      s[0].forEach((e, i) => { const f = s[1][i]; if (e && f) { if (e.winPct > f.winPct) a++; else if (f.winPct > e.winPct) b++; } });
      note(el, `Lepszy procent w okresie (${per.unit}): ${A} ${times(a)}, ${B} ${times(b)}. Pomijam okresy, w których ktoś ma mniej niż ${MIN} partii.`);
    }
  }
}
