// Wzorce w grze na podstawie przeanalizowanych partii (wyniki z engine.analyzeGame). Czyste funkcje, bez DOM.


const BIG = new Set(["blunder", "mistake", "miss"]);
const PHASE_NAME = { open: "debiucie (ruchy 1–12)", middle: "grze środkowej", end: "końcówce" };
const PHASE_SHORT = { open: "debiut", middle: "środek", end: "końcówka" };
const PIECE = { K: "królem", Q: "hetmanem", R: "wieżą", B: "gońcem", N: "skoczkiem", P: "pionkiem" };
const pieceOf = (san) => (/^O-O/.test(san) ? "K" : /^[KQRBN]/.test(san) ? san[0] : "P");
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// results: [{ game: {result, color}, res: {plies, evals, accuracy} }]
export function patterns(results) {
  const out = [];
  const n = results.length;
  if (n < 3) return out;

  // 1. Gdzie pojawia się pierwszy błąd w przegranych partiach.
  const lost = results.filter((x) => x.game.result === "L");
  const firstPhase = { open: 0, middle: 0, end: 0 };
  let withErr = 0;
  for (const { res } of lost) {
    const e = res.plies.find((p) => p.mine && BIG.has(p.kind));
    if (e) { firstPhase[e.phase]++; withErr++; }
  }
  if (withErr >= 3) {
    const [ph, c] = Object.entries(firstPhase).sort((a, b) => b[1] - a[1])[0];
    if (pct(c, withErr) >= 40) out.push({ icon: "🎯", g: "Błędy", label: "Pierwszy błąd w przegranych", val: `${pct(c, withErr)}% ${PHASE_SHORT[ph]}`, bars: [{ l: PHASE_SHORT[ph], v: pct(c, withErr) }], text: `W ${pct(c, withErr)}% przegranych partii pierwszy błąd robisz w ${PHASE_NAME[ph]}.` });
  }

  // 2. Zmarnowane wygrane pozycje.
  // Duża przewaga zależy od fazy: w debiucie i środku gry trzeba ok. +3,5, w końcówce wystarczy ok. +2,5.
  const BIGLEAD = { open: 350, middle: 350, end: 250 };
  const led = results.filter(({ game, res }) => {
    const sign = game.color === "w" ? 1 : -1;
    return res.evals.some((v, i) => sign * v >= BIGLEAD[res.plies[Math.min(i, res.plies.length - 1)]?.phase || "middle"]);
  });
  if (led.length >= 3) {
    const won = led.filter((x) => x.game.result === "W").length;
    if (won < led.length) out.push({ icon: "💸", g: "Przebieg", label: "Wygrane z przewagi", val: `${won}/${led.length}`, bars: [{ l: "wygrane", v: pct(won, led.length) }], text: `W ${led.length} z ${n} partii miałeś wyraźną przewagę (ok. +3,5 w grze środkowej lub +2,5 w końcówce), ale wygrałeś ${won} z nich.${won / led.length < 0.8 ? " Warto ćwiczyć zamykanie wygranych pozycji." : ""}` });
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
    if (worst) out.push({ icon: "♞", g: "Błędy", label: `Błędy ${PIECE[worst.k]}`, val: `${worst.share}%`, bars: [{ l: "błędy", v: worst.share }, { l: "ruchy", v: worst.mshare }], text: `Najwięcej błędów robisz ${PIECE[worst.k]}: ${worst.share}% błędów przy ${worst.mshare}% ruchów tą figurą.` });
  }

  // 4. Biały kontra czarny.
  const acc = (c) => avg(results.filter((x) => x.game.color === c).map((x) => x.res.accuracy));
  const w = results.filter((x) => x.game.color === "w").length, b = n - w;
  if (w >= 3 && b >= 3) {
    const d = Math.round((acc("w") - acc("b")) * 10) / 10;
    if (Math.abs(d) >= 4) out.push({ icon: d > 0 ? "⚪" : "⚫", g: "Błędy", label: "Celność: białe / czarne", val: `${Math.round(acc("w"))}% / ${Math.round(acc("b"))}%`, bars: [{ l: "⚪", v: Math.round(acc("w")) }, { l: "⚫", v: Math.round(acc("b")) }], text: `${d > 0 ? "Czarnymi" : "Białymi"} grasz o ${Math.abs(d)} pp mniej celnie (${Math.round(acc(d > 0 ? "b" : "w"))}% wobec ${Math.round(acc(d > 0 ? "w" : "b"))}%).` });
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
  if (missed + allowed >= 2) out.push({ icon: "♚", g: "Błędy", label: "Maty: przeoczone / dopuszczone", val: `${missed} / ${allowed}`, text: `Przeoczone maty: ${missed}, dopuszczone maty rywala: ${allowed} (w ${gamesMate} partiach). Przed każdym ruchem sprawdź szachy i grożące maty.` });

  // 6. Oddawanie materiału jednym ruchem.
  let hung = 0, hungGames = 0;
  for (const { res } of results) {
    const c = res.plies.filter((p) => p.mine && p.why?.code === "material" && p.why.pts >= 3).length;
    hung += c; if (c) hungGames++;
  }
  if (hung >= 3) out.push({ icon: "🎁", g: "Błędy", label: "Oddana figura jednym ruchem", val: `${hung}×`, text: `${hung} razy oddałeś figurę lub więcej jednym ruchem (w ${hungGames} partiach). Przed ruchem zapytaj: co teraz atakuje rywal?` });

  // 7. Wczesne błędy rażące.
  const early = results.filter((x) => x.res.plies.some((p) => p.mine && p.kind === "blunder" && p.no <= 15)).length;
  if (early >= 3 && pct(early, n) >= 25) out.push({ icon: "⚡", g: "Błędy", label: "Błąd rażący w 15 ruchach", val: `${pct(early, n)}% partii`, bars: [{ l: "partie", v: pct(early, n) }], text: `W ${pct(early, n)}% partii robisz błąd rażący już w pierwszych 15 ruchach.` });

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
    out.push({ icon: "⚖️", g: "Przebieg", label: "Prowadzisz / równo / gorzej", val: `${a}% / ${100 - a - b}% / ${b}%`, stack: [a, 100 - a - b, b], text: `Przez ${a}% pozycji prowadzisz (od +1,0), a przez ${b}% przegrywasz (od −1,0); reszta jest wyrównana. ${a >= b + 5 ? "Częściej to Ty masz przewagę." : b >= a + 5 ? "Częściej to rywal ma przewagę." : "Z grubsza po równo."}` });
  }
  if (behind2.length >= 3) {
    const saved = behind2.filter((x) => x.game.result !== "L");
    const w = behind2.filter((x) => x.game.result === "W").length;
    out.push({ icon: "🔄", g: "Przebieg", label: "Comeback z −3,0", val: `${saved.length}/${behind2.length}`, bars: [{ l: "uratowane", v: pct(saved.length, behind2.length) }], text: `Comeback: w ${behind2.length} partiach byłeś w wyraźnie gorszej pozycji (−3,0 i gorzej), z czego uratowałeś ${saved.length} (${w} wygranych, ${saved.length - w} remisów), czyli ${pct(saved.length, behind2.length)}%.` });
  }
  if (ahead2.length >= 3) {
    const lostIt = ahead2.filter((x) => x.game.result === "L").length, drew = ahead2.filter((x) => x.game.result === "D").length;
    out.push({ icon: "🏁", g: "Przebieg", label: "Konwersja przewagi +3,0", val: `${pct(ahead2.length - lostIt - drew, ahead2.length)}%`, bars: [{ l: "wygrane", v: pct(ahead2.length - lostIt - drew, ahead2.length) }], text: `Konwersja przewagi: z ${ahead2.length} partii z przewagą +3,0 lub więcej wygrywasz ${pct(ahead2.length - lostIt - drew, ahead2.length)}%${lostIt ? `, ${lostIt} razy przegrywasz` : ""}${drew ? `, ${drew} razy remisujesz` : ""}.` });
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
      stat[k].n++; stat[k].loss += p.kind === "best" || p.kind === "great" || p.kind === "brilliant" ? 0 : Math.max(0, c(before) - c(after));
      if (BIG.has(p.kind)) stat[k].err++;
    });
  }
  if (stat.behind.n >= 20 && stat.ahead.n >= 20) {
    const f = (k) => Math.round(stat[k].loss / stat[k].n), e = (k) => pct(stat[k].err, stat[k].n);
    const fb = f("behind"), fa = f("ahead");
    out.push({ icon: "📉", g: "Reakcje", label: "Błędy: gorsza / lepsza pozycja", val: `${e("behind")}% / ${e("ahead")}%`, bars: [{ l: "gorzej", v: e("behind") }, { l: "lepiej", v: e("ahead") }], text: `Gdy przegrywasz, tracisz średnio ${fb} cp na ruch (${e("behind")}% ruchów to błędy), a gdy prowadzisz ${fa} cp (${e("ahead")}%). ${fb > fa * 1.3 ? "W gorszej pozycji grasz wyraźnie słabiej, więc pogorszenie się utrwala." : fb < fa * 0.8 ? "Pod presją grasz precyzyjniej niż z przewagą, więc roztrwanianie przewagi to Twój słaby punkt." : "Jakość gry niewiele zależy od sytuacji."} Uwaga: w przegranej pozycji strata w cp bywa niższa, bo silnik ocenia ją płasko.` });
  }

  // 10. Tilt: czy po własnym błędzie robisz kolejny, oraz czy wykorzystujesz błędy rywala.
  let afterErr = 0, afterErrBad = 0, base = 0, baseBad = 0, oppErr = 0, oppErrPunished = 0;
  for (const { res } of results) {
    const pl = res.plies;
    for (let i = 0; i < pl.length; i++) {
      if (!pl[i].mine) { if (BIG.has(pl[i].kind) && pl[i + 1]?.mine) { oppErr++; if (!BIG.has(pl[i + 1].kind) && pl[i + 1].kind !== "inaccuracy") oppErrPunished++; } continue; }
      base++; if (BIG.has(pl[i].kind)) baseBad++;
      if (i >= 2 && pl[i - 2].mine && BIG.has(pl[i - 2].kind)) { afterErr++; if (BIG.has(pl[i].kind)) afterErrBad++; }
    }
  }
  if (afterErr >= 8 && base) {
    const r1 = pct(afterErrBad, afterErr), r0 = pct(baseBad, base);
    if (r1 >= r0 + 8) out.push({ icon: "🌀", g: "Reakcje", label: "Kolejny błąd po błędzie", val: `${r1}% vs ${r0}%`, bars: [{ l: "po błędzie", v: r1 }, { l: "zwykle", v: r0 }], text: `Po własnym błędzie kolejny robisz w ${r1}% przypadków (zwykle ${r0}%). Błędy lubią się u Ciebie łączyć: po pomyłce zrób chwilę przerwy na myślenie.` });
    else if (r1 <= r0 - 5) out.push({ icon: "🧊", g: "Reakcje", label: "Kolejny błąd po błędzie", val: `${r1}% vs ${r0}%`, bars: [{ l: "po błędzie", v: r1 }, { l: "zwykle", v: r0 }], text: `Po własnym błędzie mobilizujesz się: kolejny błąd robisz w ${r1}% przypadków (zwykle ${r0}%).` });
  }
  if (oppErr >= 8) {
    const r = pct(oppErrPunished, oppErr);
    out.push({ icon: "🎣", g: "Reakcje", label: "Kara za błąd rywala", val: `${r}%`, bars: [{ l: "dobrze", v: r }], text: `Po błędzie rywala odpowiadasz dobrze (bez własnego błędu) w ${r}% przypadków (${oppErrPunished} z ${oppErr}).${r < 60 ? " Często przegapiasz okazję, bo nie sprawdzasz, co dokładnie rywal osłabił." : ""}` });
  }

  // 11. Motywy taktyczne w Twoich błędach: czego rywal nie musiał się starać, a co przeoczyłeś.
  const MOTIF_NAME = { mate: "maty", fork: "widły", pin: "związania", capture: "niebronione bierki" };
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
    if (parts.length) out.push({ icon: "🧩", g: "Błędy", label: "Motywy w błędach", val: parts.map((x) => x.split(": ")[1].split(" (")[0]).join(" / "), text: `Taktyka w Twoich błędach: ${parts.join("; ")}. Przed ruchem sprawdź, czy rywal nie ma takiego uderzenia.` });
  }

  // 12. Zegar: błędy przy małej ilości czasu i przy szybkich ruchach.
  const lowT = { n: 0, bad: 0 }, okT = { n: 0, bad: 0 }, fast = { n: 0, bad: 0 }, slow = { n: 0, bad: 0 };
  let blundersAll = 0, blundersLow = 0;
  for (const { res } of results) for (const p of res.plies) {
    if (!p.mine) continue;
    if (p.tl != null) {
      const b = BIG.has(p.kind), bucket = p.tl < 30 ? lowT : okT;
      bucket.n++; if (b) bucket.bad++;
      if (p.kind === "blunder") { blundersAll++; if (p.tl < 30) blundersLow++; }
    }
    if (p.sp != null && p.tl != null && p.tl >= 30) { const g = p.sp < 3 ? fast : slow; g.n++; if (BIG.has(p.kind)) g.bad++; }
  }
  if (lowT.n >= 20 && okT.n >= 30) {
    const a = pct(lowT.bad, lowT.n), b = pct(okT.bad, okT.n);
    if (a >= b + 4) out.push({ icon: "⏱️", g: "Zegar", label: "Błędy: <30 s / reszta", val: `${a}% / ${b}%`, bars: [{ l: "<30 s", v: a }, { l: "reszta", v: b }], text: `Przy mniej niż 30 s na zegarze ${a}% Twoich ruchów to błędy (przy większym zapasie ${b}%).${blundersAll >= 3 ? ` ${pct(blundersLow, blundersAll)}% błędów rażących wypada w ostatnich 30 s.` : ""} Warto oszczędzać czas w debiucie.` });
  }
  if (fast.n >= 25 && slow.n >= 25) {
    const a = pct(fast.bad, fast.n), b = pct(slow.bad, slow.n);
    if (a >= b + 4) out.push({ icon: "💨", g: "Zegar", label: "Błędy: <3 s / dłużej", val: `${a}% / ${b}%`, bars: [{ l: "<3 s", v: a }, { l: "dłużej", v: b }], text: `Ruchy wykonane w mniej niż 3 s (przy zapasie czasu) są błędne w ${a}% przypadków, a te przemyślane dłużej w ${b}%. Spokojniejsze tempo w trudnych pozycjach się opłaca.` });
    else if (b >= a + 4) out.push({ icon: "🐢", g: "Zegar", label: "Błędy: <3 s / dłużej", val: `${a}% / ${b}%`, bars: [{ l: "<3 s", v: a }, { l: "dłużej", v: b }], text: `Szybkie ruchy (poniżej 3 s) wychodzą Ci lepiej (${a}% błędów) niż długie namysły (${b}%): intuicja działa, nie przemyśl na siłę.` });
  }

  return out;
}
