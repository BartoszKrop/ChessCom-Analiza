// Wzorce w grze na podstawie przeanalizowanych partii (wyniki z engine.analyzeGame). Czyste funkcje, bez DOM.


const BIG = new Set(["blunder", "mistake", "miss", "mate"]);
// Odpowiedź, która faktycznie wykorzystuje błąd rywala (a nie tylko „dobry” ruch, który może oddać część przewagi).
const PUNISH = new Set(["brilliant", "great", "best", "excellent"]);
const PHASE_NAME = { open: "debiucie (ruchy 1–12)", middle: "grze środkowej", end: "końcówce" };
const PHASE_SHORT = { open: "debiut", middle: "środek", end: "końcówka" };
const PIECE = { K: "królem", Q: "hetmanem", R: "wieżą", B: "gońcem", N: "skoczkiem", P: "pionkiem" };
const pieceOf = (san) => (/^O-O/.test(san) ? "K" : /^[KQRBN]/.test(san) ? san[0] : "P");
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// Numer półruchu z Twoim błędem, po którym ocena już nie wróciła powyżej −1,0 (wcześniej było co najmniej −2,0).
// Gdy takiego nie ma, pierwszy Twój błąd; -1, gdy błędów nie było.
export function decisiveError(game, res) {
  const sg = game.color === "w" ? 1 : -1, ev = res.evals.map((v) => sg * v);
  const errs = res.plies.map((p, i) => [p, i]).filter(([p]) => p.mine && BIG.has(p.kind));
  return (errs.find(([, i]) => ev[i] > -200 && ev.slice(i + 1).every((v) => v < -100)) || errs[0] || [0, -1])[1];
}

// results: [{ game: {result, color}, res: {plies, evals, accuracy} }]
export function patterns(results) {
  const out = [];
  const n = results.length;
  if (n < 3) return out;

  // Przykłady przy wzorcu: najwyżej 3 najnowsze partie, po jednym ruchu z każdej. `pick` zwraca numer półruchu albo -1.
  const newest = results.slice().sort((a, b) => (b.game.endTs || 0) - (a.game.endTs || 0));
  const examples = (pick, list = newest) => {
    const ex = [];
    for (const x of list) {
      const i = pick(x);
      if (i >= 0) ex.push({ game: x.game, i, no: x.res.plies[i].no, san: x.res.plies[i].san });
      if (ex.length === 3) break;
    }
    return ex;
  };
  const myPly = (f) => (x) => x.res.plies.findIndex((p, i) => p.mine && f(p, i, x.res));

  // 1. Decydujący błąd w przegranych: Twój błąd, po którym ocena już nie wróciła powyżej −1,0 (wcześniej było co najmniej −2,0).
  // Gdy takiego nie ma (np. powolne pogarszanie), bierzemy pierwszy błąd w partii.
  const lost = results.filter((x) => x.game.result === "L");
  const decPhase = { open: 0, middle: 0, end: 0 };
  const decisive = new Map();
  let withErr = 0;
  for (const { game, res } of lost) {
    const at = decisiveError(game, res);
    if (at < 0) continue;
    const dec = [res.plies[at], at];
    if (decPhase[dec[0].phase] != null) { decPhase[dec[0].phase]++; withErr++; decisive.set(res, dec[1]); }
  }
  if (withErr >= 3) {
    const [ph, c] = Object.entries(decPhase).sort((a, b) => b[1] - a[1])[0];
    out.push({ icon: "🎯", g: "Błędy", label: "Decydujący błąd w przegranych", ex: examples((x) => (x.res.plies[decisive.get(x.res)]?.phase === ph ? decisive.get(x.res) : -1)), val: `${pct(c, withErr)}% ${PHASE_SHORT[ph]}`, bars: [{ l: PHASE_SHORT[ph], v: pct(c, withErr) }],
      text: `Decydujący błąd to Twój ruch, po którym partia była już przegrana na stałe: przed nim ocena była co najmniej −2,0, a potem już nigdy nie wróciła powyżej −1,0. Nie musi to być pierwszy błąd, bo wcześniejsze mogły nie przesądzić o wyniku (gdy takiego ruchu nie ma, liczy się pierwszy błąd). Rozkład: ${Object.keys(decPhase).map((k) => `${PHASE_SHORT[k]} ${decPhase[k]}`).join(", ")} (z ${withErr} przegranych z błędem). Najczęściej w ${PHASE_NAME[ph]}.` });
  }

  // 3. Którą figurą robisz najwięcej błędów (w stosunku do liczby jej ruchów).
  const moves = {}, errs = {};
  let allMoves = 0, allErrs = 0;
  for (const { res } of results) for (const p of res.plies) {
    if (!p.mine) continue;
    const k = pieceOf(p.san);
    moves[k] = (moves[k] || 0) + 1; allMoves++;
    if (BIG.has(p.kind)) { errs[k] = (errs[k] || 0) + 1; allErrs++; }
  }
  if (allErrs >= 6) {
    const worst = Object.keys(errs).map((k) => ({ k, share: pct(errs[k], allErrs), mshare: pct(moves[k], allMoves) }))
      .filter((x) => errs[x.k] >= 3 && x.share - x.mshare >= 8).sort((a, b) => b.share - b.mshare - (a.share - a.mshare))[0];
    if (worst) out.push({ icon: "♞", g: "Błędy", label: `Błędy ${PIECE[worst.k]}`, ex: examples(myPly((p) => BIG.has(p.kind) && pieceOf(p.san) === worst.k)),  m: worst.share, up: -1,val: `${worst.share}%`, bars: [{ l: "błędy", v: worst.share }, { l: "ruchy", v: worst.mshare }], text: `${worst.share}% Twoich błędów to ruchy tą figurą, a stanowi ona ${worst.mshare}% Twoich ruchów.` });
  }

  // 3b. Błędy w niedoczasie (ciekawostka): ile Twoich błędów padło, gdy na zegarze zostało mniej niż 10% czasu (min. 10 s),
  // w porównaniu z tym, jak często w ogóle grasz w niedoczasie. Tylko partie z zapisem zegara.
  let tpMoves = 0, tpLow = 0, tpErrs = 0, tpLowErrs = 0;
  for (const { res } of results) {
    const low = Math.max(10, (res.tcBase || 0) * 0.1);
    for (const p of res.plies) {
      if (!p.mine || p.clk == null) continue;
      const isLow = p.clk < low, bad = BIG.has(p.kind);
      tpMoves++; if (isLow) tpLow++;
      if (bad) { tpErrs++; if (isLow) tpLowErrs++; }
    }
  }
  if (tpErrs >= 6 && tpLowErrs >= 2) {
    const es = pct(tpLowErrs, tpErrs), ms = pct(tpLow, tpMoves);
    out.push({ icon: "⏱", g: "Błędy", label: "Błędy w niedoczasie", n: tpErrs, ex: examples((x) => myPly((p) => BIG.has(p.kind) && p.clk != null && p.clk < Math.max(10, (x.res.tcBase || 0) * 0.1))(x)), m: es, up: -1, val: `${es}%`, bars: [{ l: "błędy", v: es }, { l: "ruchy", v: ms }], text: `${tpLowErrs} z ${tpErrs} Twoich błędów padło, gdy na zegarze zostało mniej niż 10% czasu (co najmniej 10 s). W takim niedoczasie grasz ${ms}% ruchów.` });
  }

  // 4. Biały kontra czarny.
  const acc = (c) => avg(results.filter((x) => x.game.color === c).map((x) => x.res.accuracy));
  const w = results.filter((x) => x.game.color === "w").length, b = n - w;
  if (w >= 3 && b >= 3) {
    const d = Math.round((acc("w") - acc("b")) * 10) / 10;
    if (Math.abs(d) >= 4) out.push({ icon: d > 0 ? "⚪" : "⚫", g: "Błędy", label: "Celność: białe / czarne", val: `${Math.round(acc("w"))}% / ${Math.round(acc("b"))}%`, bars: [{ l: "białe", v: Math.round(acc("w")) }, { l: "czarne", v: Math.round(acc("b")) }], text: `Średnia celność: ${Math.round(acc(d > 0 ? "w" : "b"))}% ${d > 0 ? "białymi" : "czarnymi"} vs ${Math.round(acc(d > 0 ? "b" : "w"))}% ${d > 0 ? "czarnymi" : "białymi"} (różnica ${Math.abs(d)} pp, pokazujemy od 4 pp).` });
  }

  // 5. Maty: przeoczone i dopuszczone.
  let missed = 0, allowed = 0, gamesMate = 0;
  for (const { res } of results) {
    let any = false;
    for (const p of res.plies) {
      if (!p.mine || !p.why) continue;
      if (p.why.code === "missedMate") { missed++; any = true; }
      if (p.why.code === "allowedMate") { allowed++; any = true; }
    }
    if (any) gamesMate++;
  }
  if (missed + allowed >= 2) out.push({ icon: "♚", g: "Błędy", label: "Maty: przeoczone / dopuszczone", ex: examples(myPly((p) => p.why?.code === "missedMate" || p.why?.code === "allowedMate")), val: `${missed} / ${allowed}`, text: `Przeoczone własne maty: ${missed}, dopuszczone maty rywala: ${allowed} (w ${gamesMate} partiach).` });

  // 6. Oddawanie materiału jednym ruchem.
  let hung = 0, hungGames = 0;
  for (const { res } of results) {
    const c = res.plies.filter((p) => p.mine && p.why?.code === "material" && p.why.pts >= 3).length;
    hung += c; if (c) hungGames++;
  }
  if (hung >= 3) { const per = Math.round((hung / n) * 100) / 100; out.push({ icon: "🎁", g: "Błędy", label: "Oddana figura jednym ruchem", n, ex: examples(myPly((p) => p.why?.code === "material" && p.why.pts >= 3)), m: per, up: -1, unit: "/partię", val: `${String(Math.round(per * 10) / 10).replace(".", ",")} / partię`, text: `Ruchy oddające co najmniej figurę (≥ 3 pkt): ${hung} w ${hungGames} z ${n} partii.` }); }

  // 7. Wczesne poważne błędy.
  const early = results.filter((x) => x.res.plies.some((p) => p.mine && p.kind === "blunder" && p.no <= 15)).length;
  if (early >= 3 && pct(early, n) >= 25) out.push({ icon: "⚡", g: "Błędy", label: "Poważny błąd w 15 ruchach", n, ex: examples(myPly((p) => p.kind === "blunder" && p.no <= 15)),  m: pct(early, n), up: -1,val: `${pct(early, n)}% partii`, bars: [{ l: "partie", v: pct(early, n) }], text: `Poważny błąd w pierwszych 15 ruchach: ${early} z ${n} partii.` });

  // 8. Przebieg partii z Twojej perspektywy: kto prowadził, comebacki i roztrwonione przewagi.
  const myEvals = (x) => { const sg = x.game.color === "w" ? 1 : -1; return x.res.evals.map((v) => sg * v); };
  let plyAhead = 0, plyBehind = 0, plyAll = 0;
  const ahead2 = [], behind2 = [];
  for (const x of results) {
    const ev = myEvals(x);
    for (let i = 1; i < ev.length; i++) { plyAll++; if (ev[i] >= 100) plyAhead++; else if (ev[i] <= -100) plyBehind++; }
    if (Math.max(...ev) >= 300) ahead2.push(x);
    if (Math.min(...ev) <= -300) behind2.push(x);
  }
  if (plyAll >= 60) {
    const a = pct(plyAhead, plyAll), b = pct(plyBehind, plyAll);
    out.push({ icon: "⚖️", g: "Przebieg", label: "Prowadzisz / równo / gorzej",  m: a, up: 1,val: `${a}% / ${100 - a - b}% / ${b}%`, stack: [a, 100 - a - b, b], text: `Udział pozycji ocenionych na ≥ +1,0 dla Ciebie: ${a}%; około równych: ${100 - a - b}%; ≤ −1,0: ${b}%.` });
  }
  if (behind2.length >= 3) {
    const saved = behind2.filter((x) => x.game.result !== "L");
    const w = behind2.filter((x) => x.game.result === "W").length;
    out.push({ icon: "🔄", g: "Przebieg", label: "Comeback z −3,0",  m: pct(saved.length, behind2.length), up: 1,val: `${saved.length}/${behind2.length}`, bars: [{ l: "uratowane", v: pct(saved.length, behind2.length) }], text: `Partie z oceną ≤ −3,0 dla Ciebie: ${behind2.length}; uratowane: ${saved.length} (${w} wygranych, ${saved.length - w} remisów).` });
  }
  if (ahead2.length >= 3) {
    const lostIt = ahead2.filter((x) => x.game.result === "L").length, drew = ahead2.filter((x) => x.game.result === "D").length;
    out.push({ icon: "🏁", g: "Przebieg", label: "Wygrane z przewagi +3,0", n: ahead2.length, ex: examples((x) => {
      if (x.game.result === "W") return -1;
      const top = myEvals(x).findIndex((v) => v >= 300);
      return top < 0 ? -1 : myPly((p, i) => i >= top && BIG.has(p.kind))(x);
    }),  m: pct(ahead2.length - lostIt - drew, ahead2.length), up: 1,val: `${pct(ahead2.length - lostIt - drew, ahead2.length)}%`, bars: [{ l: "wygrane", v: pct(ahead2.length - lostIt - drew, ahead2.length) }], text: `Partie z oceną ≥ +3,0 dla Ciebie: ${ahead2.length}; wygrane: ${ahead2.length - lostIt - drew}, remisy: ${drew}, porażki: ${lostIt}.` });
  }

  // 9. Jak grasz, gdy przegrywasz: ACPL i odsetek błędów w gorszej pozycji vs w lepszej.
  const stat = { ahead: { n: 0, loss: 0, err: 0 }, behind: { n: 0, loss: 0, err: 0 } };
  for (const x of results) {
    const sg = x.game.color === "w" ? 1 : -1;
    x.res.plies.forEach((p, i) => {
      if (!p.mine) return;
      const before = sg * x.res.evals[i], after = sg * x.res.evals[i + 1];
      const k = before >= 100 ? "ahead" : before <= -100 ? "behind" : null;
      if (!k) return;
      const c = (v) => Math.max(-1000, Math.min(1000, v));
      stat[k].n++; stat[k].loss += p.kind === "best" || p.kind === "book" || p.kind === "great" || p.kind === "brilliant" ? 0 : Math.max(0, c(before) - c(after));
      if (BIG.has(p.kind)) stat[k].err++;
    });
  }
  if (stat.behind.n >= 20 && stat.ahead.n >= 20) {
    const f = (k) => Math.round(stat[k].loss / stat[k].n), e = (k) => pct(stat[k].err, stat[k].n);
    const fb = f("behind"), fa = f("ahead");
    out.push({ icon: "📉", g: "Reakcje", label: "Błędy: gorsza / lepsza pozycja",  m: e("behind"), up: -1,val: `${e("behind")}% / ${e("ahead")}%`, bars: [{ l: "gorzej", v: e("behind") }, { l: "lepiej", v: e("ahead") }], text: `Średnia strata na ruch: ${fb} cp w gorszej vs ${fa} cp w lepszej pozycji (od ±1,0); błędy: ${e("behind")}% vs ${e("ahead")}% ruchów. ${fb > fa * 1.3 ? "Gorsza pozycja wyraźnie obniża Twoją grę." : fb < fa * 0.8 ? "Z przewagą grasz mniej precyzyjnie niż pod presją." : "Brak wyraźnej różnicy."} W przegranej pozycji cp bywa zaniżone (silnik ocenia ją płasko).` });
  }

  // 10. Tilt: czy po własnym błędzie robisz kolejny, oraz czy wykorzystujesz błędy rywala.
  let afterErr = 0, afterErrBad = 0, base = 0, baseBad = 0, oppErr = 0, oppErrPunished = 0;
  for (const { res } of results) {
    const pl = res.plies;
    for (let i = 0; i < pl.length; i++) {
      if (!pl[i].mine) { if (BIG.has(pl[i].kind) && pl[i + 1]?.mine) { oppErr++; if (PUNISH.has(pl[i + 1].kind)) oppErrPunished++; } continue; }
      base++; if (BIG.has(pl[i].kind)) baseBad++;
      if (i >= 2 && pl[i - 2].mine && BIG.has(pl[i - 2].kind)) { afterErr++; if (BIG.has(pl[i].kind)) afterErrBad++; }
    }
  }
  if (afterErr >= 8 && base) {
    const r1 = pct(afterErrBad, afterErr), r0 = pct(baseBad, base);
    if (r1 >= r0 + 8) out.push({ icon: "🌀", g: "Reakcje", label: "Kolejny błąd po błędzie", ex: examples(myPly((p, i, r) => BIG.has(p.kind) && i >= 2 && BIG.has(r.plies[i - 2].kind))), m: r1, up: -1, val: `${r1}% vs ${r0}%`, bars: [{ l: "po błędzie", v: r1 }, { l: "zwykle", v: r0 }], text: `Szansa na kolejny błąd po własnym błędzie: ${r1}% (norma ${r0}%, ${afterErr} przypadków).` });
    else if (r1 <= r0 - 5) out.push({ icon: "🧊", g: "Reakcje", label: "Kolejny błąd po błędzie", ex: examples(myPly((p, i, r) => BIG.has(p.kind) && i >= 2 && BIG.has(r.plies[i - 2].kind))), m: r1, up: -1, val: `${r1}% vs ${r0}%`, bars: [{ l: "po błędzie", v: r1 }, { l: "zwykle", v: r0 }], text: `Szansa na kolejny błąd po własnym błędzie: ${r1}% (norma ${r0}%, ${afterErr} przypadków).` });
  }
  if (oppErr >= 8) {
    const r = pct(oppErrPunished, oppErr);
    out.push({ icon: "🎣", g: "Reakcje", label: "Kara za błąd rywala", n: oppErr, ex: examples(myPly((p, i, r) => i >= 1 && !r.plies[i - 1].mine && BIG.has(r.plies[i - 1].kind) && !PUNISH.has(p.kind))),  m: r, up: 1,val: `${r}%`, bars: [{ l: "wykorzystane", v: r }], text: `Po błędzie rywala odpowiadasz najlepszym lub prawie najlepszym ruchem w ${oppErrPunished} z ${oppErr} przypadków.` });
  }

  // 11. Motywy taktyczne w Twoich błędach: czego rywal nie musiał się starać, a co przeoczyłeś.
  const MOTIF_NAME = { mate: "maty", double: "podwójne szachy", discovered: "ataki z odsłony", fork: "widły", pin: "związania", capture: "niebronione bierki" };
  const allowedM = {}, missedM = {};
  let withMotif = 0;
  for (const { res } of results) for (const p of res.plies) {
    if (!p.mine || !p.motif) continue;
    withMotif++;
    const bucket = p.motif.side === "allowed" ? allowedM : missedM;
    bucket[p.motif.code] = (bucket[p.motif.code] || 0) + 1;
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${MOTIF_NAME[k]} (${v})`).join(", ");
  const totA = Object.values(allowedM).reduce((x, y) => x + y, 0), totM = Object.values(missedM).reduce((x, y) => x + y, 0);
  if (withMotif >= 5) {
    const parts = [];
    if (totA >= 3) parts.push(`rywal zyskiwał po Twoim ruchu głównie: ${top(allowedM)}`);
    if (totM >= 3) parts.push(`przeoczyłeś u siebie głównie: ${top(missedM)}`);
    if (parts.length) out.push({ icon: "🧩", g: "Błędy", label: "Motywy w błędach", ex: examples(myPly((p) => !!p.motif)), val: parts.map((x) => x.split(": ")[1].split(" (")[0]).join(" / "), text: `Najczęstsze motywy w błędach: ${parts.join("; ")}.` });
  }

  return out;
}
