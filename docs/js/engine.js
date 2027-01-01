// Analiza partii Stockfishem (wersja lite) w Web Workerze, bez serwera.
// Gdy strona jest „cross-origin isolated” (service worker dodaje nagłówki COOP/COEP), używamy wersji wielowątkowej.
// Pliki silnika leżą w docs/vendor/stockfish (GPLv3, https://github.com/nmrugg/stockfish.js).

import { Chess } from "../vendor/chess.js";
import { sanMoves, clocksFromPgn, timeBaseFromPgn, incFromPgn } from "./parse.js";
import { BOOK_POS, BOOK_NAMES, BOOK_NAMED } from "./book.js";
import { bookKey, hash } from "./bookkey.js";
import { winChance, plyAccuracy, meanAccuracy } from "./math.js";
import { RULES, analysisKey, isStale } from "./rules.js";

const engineUrl = (file) => new URL(`../vendor/stockfish/${file}`, import.meta.url).href;

// Liczba wątków silnika: 1 bez izolacji (np. Safari, pierwsza wizyta), inaczej do 4 (zostawiamy rdzeń dla strony).
export function pickThreads(isolated = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated, cores = navigator.hardwareConcurrency || 2, mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || "")) {
  if (!isolated || mobile || typeof SharedArrayBuffer === "undefined") return 1;
  return Math.max(1, Math.min(4, cores - 1));
}
export let engineThreads = 1;
// Płytkie szukanie (12) trwa ułamki sekundy, więc wątki jednego silnika tylko na siebie czekają. Na komputerze szybciej idzie
// kilka osobnych silników, każdy z inną pozycją (w pomiarze dwa takie silniki były ok. 1,7 raza szybsze). Telefon zostaje przy jednym: brakłoby mu pamięci.
export function pickLanes(cores = navigator.hardwareConcurrency || 2, mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || "") || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent || "")) {
  return mobile ? 1 : Math.max(1, Math.min(cores >= 12 ? 6 : 4, cores - 1));
}
// Ta sama głębokość na komputerze i telefonie; więcej wątków tylko przyspiesza liczenie.
export const defaultDepth = () => ANALYSIS_DEPTH;
export const deepDepth = () => DEEP_DEPTH;

export { winChance, moveAccuracy, plyAccuracy, lostChance, FREE_DROP } from "./math.js";

// Celność całej partii: zwykła średnia celności ruchów danej strony (ruch bez straty = 100).
// Poprzednie wersje miały średnią harmoniczną (Lichess) i ważenie zmiennością pozycji: pierwsza jeden błąd zamieniała w -10 pkt,
// drugie zaniżało wyniki w partiach z dużą przewagą. Średnia zwykła sprawia też, że jeden ruch kosztuje najwyżej
// 100/liczba ruchów i nie przekreśla całej reszty partii. Kara za ruch: math.js. evals: ocena białych w każdej pozycji, drops: utrata szansy wygranej w każdym ruchu,
// isMine(i): czy ruch i należy do liczonej strony.
export const calibrateAccuracy = (a) => Math.round(a * 10) / 10;
export function gameAccuracy(evals, drops, isMine) {
  const acc = [];
  for (let i = 0; i < drops.length; i++) {
    if (isMine(i)) acc.push(plyAccuracy(drops[i]));
  }
  if (!acc.length) return 0;
  return meanAccuracy(acc.reduce((x, a) => x + a, 0), acc.length);
}
// Średnia strata na ruch (ACPL) i celność wg sytuacji na planszy, osobno dla każdej ze stron.
// Sytuacja wynika z oceny silnika przed ruchem z perspektywy grającego: >= +SITUATION_CP prowadzi, <= -SITUATION_CP przegrywa,
// reszta to pozycja wyrównana (1 pion = 100 cp). Strata ruchu jest obcięta do ACPL_CAP, a ruchy najlepsze/świetne/znakomite liczą się jako 0.
export const SITUATION_CP = 100;
export const ACPL_CAP = 1000;
const NO_LOSS = new Set(["brilliant", "great", "best", "book"]);
// myView = true: sytuacja liczona z Twojej perspektywy także dla ruchów rywala (wiersz „Prowadzisz” = rywal ruszał się w gorszej pozycji).
export function situationStats(res, mine, myView = false) {
  const mk = () => ({ n: 0, acc: 0, loss: 0 });
  const buckets = { ahead: mk(), even: mk(), behind: mk(), all: mk() };
  res.plies.forEach((p, i) => {
    if (p.mine !== mine) return;
    const sign = i % 2 === 0 ? 1 : -1;
    const before = sign * res.evals[i], after = sign * res.evals[i + 1];
    const cap = (x) => Math.max(-ACPL_CAP, Math.min(ACPL_CAP, x));
    const loss = NO_LOSS.has(p.kind) ? 0 : Math.max(0, cap(before) - cap(after));
    const acc = plyAccuracy(p.drop);
    const view = myView && p.mine !== true ? -before : before; // dla ruchów rywala przy myView ocena z perspektywy gracza
    const key = view >= SITUATION_CP ? "ahead" : view <= -SITUATION_CP ? "behind" : "even";
    for (const b of [buckets[key], buckets.all]) { b.n++; b.acc += acc; b.loss += loss; }
  });
  const out = {};
  for (const [k, b] of Object.entries(buckets)) out[k] = { n: b.n, acc: b.n ? meanAccuracy(b.acc, b.n) : null, acpl: b.n ? Math.round(b.loss / b.n) : null };
  return out;
}
// Kategorie ruchów jak na Chess.com. Utrata szansy wygranej: >= 20 błąd rażący, >= 10 błąd, >= 5 niedokładność.
export const ERROR_KINDS = ["inaccuracy", "mistake", "miss", "blunder", "mate"];
export const KIND_ORDER = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder", "mate"];
// Podstawą oceny jest szansa wygranej. Tylko gdy krzywa jest nasycona (pozycja wyraźnie wygrana lub przegrana,
// szansa <= 20% albo >= 80%: +5 ≈ 86%, +8 ≈ 95%), kilka % ukrywa dużą stratę, więc dodatkowo patrzymy na utratę
// w centypionach względem najlepszego ruchu silnika. To porównanie z oceną silnika, a nie z materiałem, więc
// poświęcenia, które utrzymują ocenę, nie są karane. Progi: >= 300 błąd rażący, >= 150 błąd, >= 100 niedokładność (oceny obcinane do ±CP_CAP).
export const MATE_CP = 10000;
export const CP_CAP = 1500;
export const CP_THRESHOLDS = { blunder: 300, mistake: 150, inaccuracy: 100 };
// Wszystkie przejścia są płynne: bez progów, przy których mała zmiana oceny daje skok kary.
const ramp = (x, from, to) => Math.max(0, Math.min(1, (x - from) / (to - from)));
const decidedHigh = (x) => ramp(x, 65, 72) * (1 - ramp(x, 90, 97));
// Waga utraty w centypionach (0–1): pełna przy 72–90% i 10–28% szansy (ok. ±3…±6 pionów), płynnie znika w stronę
// pozycji równej (tam wystarcza sama szansa wygranej) i pozycji dawno rozstrzygniętej (dalsza strata nic nie zmienia).
export const cpWeight = (winBefore) => Math.max(decidedHigh(winBefore), decidedHigh(100 - winBefore));
export const isSaturated = (winBefore) => cpWeight(winBefore) >= 0.5;
// Utrata w centypionach przeliczona na punkty szansy (i z powrotem): łamana przez punkty progów, więc kategorie
// zostają te same, a pomiędzy nimi kara rośnie płynnie.
const CP_CURVE = [[60, 0], [CP_THRESHOLDS.inaccuracy, 5], [CP_THRESHOLDS.mistake, 10], [CP_THRESHOLDS.blunder, 20]];
const along = (x, pts) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return pts.at(-1)[1];
};
const dropOfCp = (cp) => along(cp, CP_CURVE);
const cpOfDrop = (drop) => (drop <= 0 ? 0 : along(drop, CP_CURVE.map(([c, d]) => [d, c])));
// Strona z beznadziejną pozycją (szansa poniżej 10%) nie może stracić więcej niż te kilka punktów, a każdy jej ruch i tak
// niewiele zmienia, więc utratę szansy skalujemy proporcjonalnie do tego, ile szansy w ogóle jej zostało.
// Zwycięzca, który po ruchu nadal ma wyraźną przewagę, też nie popełnia tu poważnego błędu: strata liczy się coraz słabiej.
export const scaleDrop = (drop, winBefore, winAfter = 0) => drop * Math.min(1, winBefore / 10) * (1 - 0.75 * ramp(winBefore, 85, 92) * ramp(winAfter, 70, 78));
// Po przeoczonym macie zostaje co najmniej błąd (150), a przy druzgocącej przewadze (+10 i więcej) niedokładność (100).
const missedMateLoss = (evalAfter) => CP_THRESHOLDS.mistake - (CP_THRESHOLDS.mistake - CP_THRESHOLDS.inaccuracy) * ramp(evalAfter, 500, 1000);
export function cpLossOf(evalBefore, evalAfter) {
  const c = (x) => Math.max(-CP_CAP, Math.min(CP_CAP, x));
  let loss = Math.max(0, c(evalBefore) - c(evalAfter));
  // Mat obcięty do ±CP_CAP wygląda jak „bez straty”, więc przeoczony mat liczymy osobno: gdy po ruchu mata już nie ma,
  // to co najmniej błąd (niedokładność, jeśli i tak zostaje druzgocąca przewaga, +10 i więcej).
  if (evalBefore >= MATE_CP - 500 && evalAfter < MATE_CP - 500) loss = Math.max(loss, missedMateLoss(evalAfter));
  return loss;
}
export function classify(drop, cpLoss = 0) {
  if (drop >= 20 || cpLoss >= CP_THRESHOLDS.blunder) return "blunder";
  if (drop >= 10 || cpLoss >= CP_THRESHOLDS.mistake) return "mistake";
  if (drop >= 5 || cpLoss >= CP_THRESHOLDS.inaccuracy) return "inaccuracy";
  return null;
}
// Utrata szansy wygranej podniesiona do tego, co wynika z utraty w centypionach (do klasyfikacji, celności i wykresu).
export const effectiveDrop = (drop, cpLoss) => Math.max(drop, dropOfCp(cpLoss));
// Strata ruchu (oceny z perspektywy grającego). Przeoczony mat liczymy zawsze, także w rozstrzygniętej pozycji: przy macie
// szansa wygranej to ~100%, więc sama utrata szansy (np. mat w 2 → +5) wyglądałaby na „dobry ruch”.
export function moveLoss(evBefore, evAfter, isBest) {
  const winBefore = winChance(evBefore), winAfter = winChance(evAfter);
  let fromCp = 0;
  if (!isBest) {
    if (evBefore >= MATE_CP - 500 && evAfter < MATE_CP - 500) fromCp = dropOfCp(missedMateLoss(evAfter));
    else fromCp = cpWeight(winBefore) * dropOfCp(cpLossOf(evBefore, evAfter));
  }
  const drop = isBest ? 0 : Math.max(scaleDrop(Math.max(0, winBefore - winAfter), winBefore, winAfter), fromCp);
  return { winBefore, winAfter, cpLoss: cpOfDrop(fromCp), drop };
}

// Ćwiczenie błędów: ocena ruchu innego niż wskazany przez silnik, w tej samej skali co analiza partii (oceny z perspektywy grającego).
export function altKind(evBefore, evAfter) {
  const { drop, cpLoss } = moveLoss(evBefore, evAfter, false);
  return classify(drop, cpLoss) || (drop < 2 ? "excellent" : "good");
}
// Czy taki ruch jest praktycznie równie dobry: strata poniżej 2 pkt szansy wygranej i bez wypuszczenia mata.
export const isGoodAlt = (evBefore, evAfter) => altKind(evBefore, evAfter) === "excellent";

// Baza debiutów (Lichess, CC0): ruch jest „książkowy”, gdy pozycja po nim jest w bazie, a partia nie wyszła jeszcze z teorii.
let bookSet = null, bookNamed = null;
function loadBook() {
  if (bookSet) return;
  bookSet = new Set(BOOK_POS.split(",").map((x) => parseInt(x, 36)));
  bookNamed = new Map(BOOK_NAMED.split(",").map((x) => { const [h, i] = x.split(":"); return [parseInt(h, 36), Number(i)]; }));
}
export const inBook = (fen) => (loadBook(), bookSet.has(hash(bookKey(fen))));
// Nazwa debiutu (z kodem ECO): najgłębsza nazwana pozycja z bazy, dopóki partia jest w teorii.
export function openingName(fens) {
  loadBook();
  let name = null;
  for (let i = 1; i < fens.length; i++) {
    const h = hash(bookKey(fens[i]));
    if (!bookSet.has(h)) break;
    if (bookNamed.has(h)) name = BOOK_NAMES[bookNamed.get(h)];
  }
  return name;
}

// Nazwa dokładnie tej pozycji („B12 Caro-Kann Defense: Advance Variation”) albo null, gdy baza jej nie nazywa.
export function namedAt(fen) {
  loadBook();
  const i = bookNamed.get(hash(bookKey(fen)));
  return i == null ? null : BOOK_NAMES[i];
}

// Ocena jednego ruchu.
// drop: utrata szansy wygranej (0–100), isBest: zagrany ruch == najlepszy silnika, gap: przewaga najlepszego
// ruchu nad drugim (szansa wygranej, null gdy nieznana), winBefore/winAfter: szansa wygranej gracza przed/po ruchu,
// sacrifice: ruch poświęca materiał, prevOppError: poprzedni ruch rywala był błędem,
// mating: po ruchu jest wymuszony mat, inCheck: gracz był szachowany przed ruchem, legal: liczba możliwych ruchów, kingMove: ruszał się król.
export function classifyMove({ drop, cpLoss = 0, isBest, gap = null, winBefore = 50, winAfter = 50, sacrifice = false, prevOppError = false, recapture = false, inCheck = false, legal = 99, kingMove = false, tactic = null, reactive = false, book = false, mating = false, checkmate = false }) {
  const err = classify(drop, cpLoss);
  // Ruch z teorii debiutowej: „książkowy”, bez pochwał i bez drobnych zarzutów. Baza zawiera też pułapki i wątpliwe
  // linie (np. ruch królem w 2. ruchu), więc wyraźny błąd lub błąd rażący zostaje błędem.
  if (book && err !== "blunder" && err !== "mistake") return "book";
  if (err === "blunder") return "blunder";
  if (err === "mistake") return prevOppError ? "miss" : "mistake";
  if (err === "inaccuracy") return "inaccuracy";
  // `alt`: szansa wygranej po drugim najlepszym ruchu. Ocena przed ruchem zakłada już najlepszą grę, więc to nie ona, tylko
  // `alt` mówi, czy partia była wygrana także bez tego ruchu (wtedy nie ma pochwały).
  const alt = gap === null ? winBefore : winBefore - gap;
  // Poświęcenie (!!): oddany z wyboru materiał, po którym jest wyraźna przewaga (co najmniej 60% szans), wyraźnie lepszy
  // od innych ruchów. Gdy prowadzi do mata, liczy się też w wygranej pozycji. Nie: ucieczka królem, odpowiedź na szach
  // (strata jest wtedy wymuszona wcześniejszym ruchem) ani jedyny możliwy ruch.
  const worth = gap === null ? winBefore >= 35 && winBefore < 80 && winAfter - winBefore >= 5 : gap >= (mating ? 3 : 8) && alt < (mating ? 97 : 88);
  if (sacrifice && !kingMove && !inCheck && legal > 1 && (isBest || drop < 1) && winAfter >= 60 && worth) return "brilliant";
  if (checkmate && isBest) return "best"; // sam mat kończy partię, pochwała należy się ruchom, które do niego prowadzą
  if (legal <= 1) return isBest ? "best" : drop < 2 ? "excellent" : "good"; // jedyny ruch: bez pochwał
  // Świetny: jedyny dobry ruch (nie zwykłe odbicie bierki ani ucieczka królem przed szachem) albo wyraźne wykorzystanie błędu rywala.
  // Zbicie niebronionej lub cenniejszej bierki (tactic "capture") jest oczywiste, więc bez „!”.
  if (isBest && !recapture && !reactive && tactic !== "capture" && !(inCheck && kingMove) && gap !== null && winAfter >= 25 && ((gap >= 15 && alt < 75) || (prevOppError && gap >= 10 && alt < 80))) return "great";
  // Widełki, szach/atak z odsłony lub podwójny szach jako najlepszy ruch silnika, wyraźnie lepszy od reszty: też „!”,
  // z niższym progiem przewagi. Nie w pozycji już rozstrzygniętej i nie gdy widełki prowadzą do gorszej sytuacji (winAfter).
  if (isBest && ["fork", "discovered", "double"].includes(tactic) && !recapture && !(inCheck && kingMove) && gap !== null && gap >= 8 && winBefore < 85 && winAfter >= 40) return "great";
  if (isBest) return "best";
  if (drop < 2) return "excellent";
  return "good";
}

// Wartość materiału (P=1, N=B=3, R=5, Q=9) białych minus czarnych z FEN.
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export function materialDiff(fen) {
  let d = 0;
  for (const ch of fen.split(" ")[0]) {
    const v = PIECE_VALUE[ch.toLowerCase()];
    if (v) d += ch === ch.toUpperCase() ? v : -v;
  }
  return d;
}

// Czy ruch ze `fenAfter` (pozycja po ruchu) i linią silnika `line` (SAN) zostawia gracza o >= 2 punkty materiału na minusie
// względem pozycji `fenBefore`? Liczymy parzystą liczbę półruchów linii (wymiany nie liczą się jako poświęcenie).
// Figura już przed ruchem wisiała (atakowana i bez obrony albo atakowana przez tańszą figurę), więc jej strata nie jest wyborem.
export function wasHanging(fenBefore, sq, moverWhite) {
  try {
    const c = new Chess(fenBefore);
    const me = moverWhite ? "w" : "b", opp = moverWhite ? "b" : "w";
    const piece = c.get(sq);
    if (!piece || piece.color !== me) return false;
    const atk = c.attackers(sq, opp);
    if (!atk.length) return false;
    const minAtk = Math.min(...atk.map((s) => PIECE_VALUE[c.get(s).type] ?? 99));
    return !c.isAttacked(sq, me) || minAtk < PIECE_VALUE[piece.type];
  } catch { return false; }
}

// Zbicie figury (nie pionka) niebronionej albo cenniejszej od bijącej: zysk widać od razu, więc takiego ruchu nie robi
// poświęceniem dalszy ciąg linii silnika (ucięta po 4 półruchach, np. po przemianie rywala przed odbiciem). Liczy się
// wtedy tylko to, co rywal może zabrać od razu (isOffer).
export function isFreeCapture(fenBefore, mv) {
  const won = PIECE_VALUE[mv.captured] ?? 0;
  if (won < 3) return false;
  if (won > (PIECE_VALUE[mv.piece] ?? 99)) return true;
  try { return !new Chess(fenBefore).isAttacked(mv.to, mv.color === "w" ? "b" : "w"); } catch { return false; }
}
// Czy ruch `mv` oddaje materiał z wyboru (warunek „!!”)?
export function givesMaterial(fenBefore, fenAfter, line, mv) {
  return (!isFreeCapture(fenBefore, mv) && isSacrifice(fenBefore, fenAfter, line, mv.color === "w")) || isOffer(fenBefore, mv);
}

export function isSacrifice(fenBefore, fenAfter, line, moverWhite) {
  if (!line || line.length < 2) return false;
  const k = Math.min(line.length, 4) - (Math.min(line.length, 4) % 2);
  try {
    const c = new Chess(fenAfter);
    for (let i = 0; i < k; i++) {
      const mv = c.move(line[i]);
      if (i === 0 && !mv.captured) return false; // poświęcony materiał rywal bierze od razu, inaczej to nie poświęcenie
      // Rywal bierze figurę, która i tak była już stracona przed ruchem (np. ratujemy inną figurę): to nie dobrowolne poświęcenie.
      if (i === 0 && wasHanging(fenBefore, mv.to, moverWhite)) return false;
    }
    const sign = moverWhite ? 1 : -1;
    return sign * (materialDiff(c.fen()) - materialDiff(fenBefore)) <= -2;
  } catch { return false; }
}

// Ile zyska strona na ruchu, bijąc na polu `sq` i licząc dalsze odbicia (tylko legalne ruchy, najpierw najtańszą bierką).
function takeGain(c, sq) {
  const takes = c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured);
  if (!takes.length) return 0;
  const m = takes.reduce((a, b) => ((PIECE_VALUE[b.piece] ?? 99) < (PIECE_VALUE[a.piece] ?? 99) ? b : a));
  c.move(m);
  const gain = PIECE_VALUE[m.captured] - takeGain(c, sq);
  c.undo();
  return Math.max(0, gain);
}
// Czy ruch `mv` wystawia figurę, którą rywal może zabrać z zyskiem co najmniej 2 punktów? Najlepszą odpowiedzią na dobre
// poświęcenie bywa jego odrzucenie, więc sama linia silnika (isSacrifice) by go nie pokazała.
// Figura stracona już wcześniej (także ta, która właśnie odeszła i coś jeszcze zbiła) to nie poświęcenie.
export function isOffer(fenBefore, mv) {
  try {
    const c = new Chess(fenBefore), white = mv.color === "w";
    c.move(mv.san);
    const won = PIECE_VALUE[mv.captured] ?? 0, opp = white ? "b" : "w";
    // Najpierw tanie sprawdzenie ataku; dokładne liczenie bić (wolne) tylko dla figur pod biciem.
    const targets = c.board().flat().filter((p) => p && p.color === mv.color && (PIECE_VALUE[p.type] ?? 0) >= 3 && PIECE_VALUE[p.type] - won >= 2 && c.isAttacked(p.square, opp)).map((p) => p.square);
    return targets.some((sq) => takeGain(c, sq) - won >= 2 && !wasHanging(fenBefore, sq === mv.to ? mv.from : sq, white));
  } catch { return false; }
}

export const evalToCp = (e) => (e.mate != null ? Math.sign(e.mate || 1) * (MATE_CP - Math.abs(e.mate) * 10) : e.cp);

// Zmiana materiału (z perspektywy grającego) po odegraniu `sans` z pozycji `fen`.
export function materialDelta(fen, sans, moverWhite) {
  try {
    const c = new Chess(fen);
    for (const san of sans) c.move(san);
    return (moverWhite ? 1 : -1) * (materialDiff(c.fen()) - materialDiff(fen));
  } catch { return 0; }
}

// Dlaczego ruch był błędem? Oceny w centypionach z perspektywy grającego.
// Zwraca {code: "missedMate" | "allowedMate" | "material" | "wasted" | "position", n?, pts?}.
export function explainMove({ fenBefore, san, bestLine = [], afterLine = [], evalBefore, evalAfter, moverWhite }) {
  const MATE = MATE_CP - 500;
  const mateIn = (cp) => Math.max(1, Math.round((MATE_CP - Math.abs(cp)) / 10));
  if (evalBefore >= MATE && evalAfter < MATE) return { code: "missedMate", n: mateIn(evalBefore) };
  if (evalAfter <= -MATE && evalBefore > -MATE) return { code: "allowedMate", n: mateIn(evalAfter) };
  const played = materialDelta(fenBefore, [san, ...afterLine.slice(0, 3)], moverWhite);
  const best = bestLine.length ? materialDelta(fenBefore, bestLine.slice(0, 4), moverWhite) : 0;
  if (best - played >= 2) return { code: "material", pts: best - played };
  if (winChance(evalBefore) >= 75 && winChance(evalAfter) < 60) return { code: "wasted" };
  return { code: "position" };
}


// Motyw taktyczny ruchu `san` zagranego z pozycji `fen`: "mat", "double" (podwójny szach), "discovered" (szach/atak z odsłony), "fork" (widły), "pin" (związanie), "capture" (zbicie bierki
// niebronionej albo wartościowszej niż bijąca) albo null. Używane do opisu, co rywal zyskał po Twoim błędzie
// albo jaką taktykę przeoczyłeś.
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const sqName = (f, r) => "abcdefgh"[f] + (r + 1);
function pinsBy(c, by) {
  const out = new Set(), victim = by === "w" ? "b" : "w";
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== by || !["b", "r", "q"].includes(p.type)) continue;
    const f0 = "abcdefgh".indexOf(p.square[0]), r0 = Number(p.square[1]) - 1;
    const dirs = p.type === "b" ? DIAG : p.type === "r" ? ORTHO : [...ORTHO, ...DIAG];
    for (const [df, dr] of dirs) {
      let f = f0 + df, r = r0 + dr, first = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const q = c.get(sqName(f, r));
        if (q) {
          if (!first) { if (q.color !== victim || q.type === "k" || q.type === "p") break; first = { q, sq: sqName(f, r) }; }
          else {
            if (q.color === victim && (q.type === "k" || PIECE_VALUE[q.type] > PIECE_VALUE[first.q.type])) out.add(`${p.square}>${first.sq}`);
            break;
          }
        }
        f += df; r += dr;
      }
    }
  }
  return out;
}
// Ruch to reakcja na proste zagrożenie: przed ruchem bierka strony ruszającej (skoczek/goniec/wieża/hetman) była bita
// przez pionka lub tańszą bierkę albo stała niebroniona, a ruch ją ucieka lub zdejmuje zagrożenie. Zbicie i szach to ruchy aktywne.
export function isThreatResponse(fen, san) {
  try {
    const threatened = (c, me) => {
      const out = [];
      for (const row of c.board()) for (const p of row) {
        if (!p || p.color !== me || p.type === "k" || p.type === "p") continue;
        const att = c.attackers(p.square, me === "w" ? "b" : "w");
        if (!att.length) continue;
        if (att.some((a) => PIECE_VALUE[c.get(a).type] < PIECE_VALUE[p.type]) || !c.attackers(p.square, me).length) out.push(p.square);
      }
      return out;
    };
    const c = new Chess(fen), me = c.turn();
    const before = threatened(c, me);
    if (!before.length) return false;
    const mv = c.move(san);
    if (!mv || mv.captured || c.inCheck()) return false;
    const after = threatened(c, me);
    return before.includes(mv.from) || after.length < before.length;
  } catch { return false; }
}
export function tacticOf(fen, san) {
  try {
    const before = new Chess(fen), mover = before.turn(), victim = mover === "w" ? "b" : "w";
    const pinsBefore = pinsBy(before, mover);
    const c = new Chess(fen), mv = c.move(san);
    if (!mv) return null;
    if (c.isCheckmate()) return "mate";
    const val = PIECE_VALUE[mv.piece] ?? 0;
    // Szach z odsłony: szachuje bierka, która się nie ruszała (ruszona bierka odsłoniła linię); podwójny: szachują dwie naraz.
    // Roszada się nie liczy (szachuje wtedy wieża, która też się ruszyła).
    const castle = /[kq]/.test(mv.flags);
    if (c.inCheck() && !castle) {
      const kingSq = c.findPiece({ type: "k", color: victim })[0];
      const checkers = c.attackers(kingSq, mover);
      if (checkers.length >= 2) return "double";
      if (checkers.length === 1 && checkers[0] !== mv.to) return "discovered";
    }
    let targets = 0;
    for (const row of c.board()) for (const p of row) {
      if (!p || p.color !== victim) continue;
      const hit = c.attackers(p.square, mover).includes(mv.to);
      if (!hit) continue;
      if (p.type === "k") { targets++; continue; }
      if (PIECE_VALUE[p.type] > val || !c.attackers(p.square, victim).length) targets++;
    }
    if (targets >= 2) return "fork";
    // Atak z odsłony: inna bierka (goniec/wieża/hetman) po odsłonięciu linii atakuje cenniejszą albo niebronioną bierkę rywala.
    if (!castle) for (const row of c.board()) for (const p of row) {
      if (!p || p.color !== victim || p.type === "k" || p.type === "p") continue;
      for (const a of c.attackers(p.square, mover)) {
        if (a === mv.to || before.attackers(p.square, mover).includes(a)) continue;
        if (!["b", "r", "q"].includes(c.get(a).type)) continue;
        if (PIECE_VALUE[p.type] > PIECE_VALUE[c.get(a).type] || !c.attackers(p.square, victim).length) return "discovered";
      }
    }
    for (const k of pinsBy(c, mover)) if (!pinsBefore.has(k)) return "pin";
    if (mv.captured && (PIECE_VALUE[mv.captured] > val || !c.attackers(mv.to, victim).length)) return "capture";
    return null;
  } catch { return null; }
}

let worker = null, ready = null;

function spawn(file, threads) {
  return new Promise((resolve, reject) => {
    const w = new Worker(engineUrl(file));
    const t = setTimeout(() => { w.terminate(); reject(new Error("Silnik nie odpowiada.")); }, 30000);
    w.onerror = (e) => {
      clearTimeout(t); w.terminate();
      // Powód od przeglądarki (jeśli go poda) trafia do komunikatu, żeby dało się ustalić przyczynę ze zrzutu ekranu.
      reject(new Error(`Nie udało się uruchomić silnika.${e?.message ? ` (${e.message})` : ""}`));
    };
    w.onmessage = (e) => {
      const line = String(e.data);
      if (line === "uciok") {
        if (threads > 1) w.postMessage(`setoption name Threads value ${threads}`);
        w.postMessage(`setoption name Hash value ${threads > 1 ? 64 : 32}`);
        w.postMessage("isready");
      } else if (line === "readyok") {
        clearTimeout(t);
        w.onmessage = null;
        resolve(w);
      }
    };
    w.postMessage("uci");
  });
}

function start() {
  if (ready) return ready;
  ready = (async () => {
    const threads = pickThreads();
    if (threads > 1) {
      try { worker = lane(await spawn("stockfish-18-lite.js", threads)); engineThreads = threads; return; } catch { /* wracamy do jednego wątku */ }
    }
    // Jedna ponowna próba: na telefonie pierwsze pobranie silnika potrafi paść przez zasięg albo pamięć.
    const single = () => spawn("stockfish-18-lite-single.js", 1);
    worker = lane(await single().catch(() => new Promise((r) => setTimeout(r, 1500)).then(single)));
    engineThreads = 1;
  })();
  ready.catch(() => { ready = null; worker?.end(); worker = null; });
  return ready;
}

// Ocena pozycji z perspektywy strony na ruchu: {cp | mate, pv, best (UCI), second: {cp | mate} | null}.
// Jeden silnik liczy naraz jedną pozycję, następne czekają w jego kolejce.
function lane(w) {
  let multipvSet = 1, queue = Promise.resolve();
  function evaluate(fen, depth, multipv = 1) {
    const run = () => new Promise((resolve) => {
      if (multipv !== multipvSet) { w.postMessage(`setoption name MultiPV value ${multipv}`); multipvSet = multipv; }
      const lines = {};
      w.onmessage = (ev) => {
        const line = String(ev.data);
        if (line.startsWith("info") && line.includes(" score ")) {
          const m = line.match(/score (cp|mate) (-?\d+)/);
          if (m && !line.includes("lowerbound") && !line.includes("upperbound")) {
            const k = Number((line.match(/ multipv (\d+)/) || [, 1])[1]);
            const pv = (line.match(/ pv (.+)$/) || [, ""])[1].split(" ").filter(Boolean).slice(0, 6);
            lines[k] = m[1] === "cp" ? { cp: Number(m[2]), mate: null, pv } : { cp: null, mate: Number(m[2]), pv };
          }
        } else if (line.startsWith("bestmove")) {
          w.onmessage = null;
          resolve({ ...(lines[1] || { cp: 0, mate: null, pv: [] }), best: line.split(" ")[1], second: lines[2] || null, all: lines });
        }
      };
      w.postMessage(`position fen ${fen}`);
      w.postMessage(`go depth ${depth}`);
    });
    const p = queue.then(run);
    queue = p.catch(() => {});
    return p;
  }
  return { evaluate, end: () => w.terminate() };
}
const evaluate = (...a) => worker.evaluate(...a);

// Silniki do szybkiej analizy. Uruchamiają się przy pierwszym użyciu, a po minucie bezczynności zwalniają pamięć.
let lanes = null, idle = 0, busy = 0;
async function withLanes(work) {
  const n = pickLanes();
  if (n < 2) { await start(); return work([worker]); }
  clearTimeout(idle);
  busy++;
  try {
    lanes ||= Promise.allSettled(Array.from({ length: n }, () => spawn("stockfish-18-lite-single.js", 1)))
      .then((all) => all.filter((x) => x.value).map((x) => lane(x.value)));
    const list = await lanes;
    if (!list.length) { lanes = null; await start(); return await work([worker]); }
    return await work(list);
  } finally {
    if (!--busy) idle = setTimeout(() => { const old = lanes; lanes = null; old?.then((l) => l.forEach((x) => x.end())); }, 60000);
  }
}

// Przerwanie: nowa analiza (albo cancelAnalysis) unieważnia poprzednią.
let current = null;
export const cancelAnalysis = () => { if (current) current.cancelled = true; };
const newToken = () => { cancelAnalysis(); current = { cancelled: false }; return current; };

// Głębokość 16 to ok. 12 s na partię z 30 ruchów (desktop), 20 to ok. minuta. Seria partii liczy się szybciej (12).
export const ANALYSIS_DEPTH = 16;
export const DEEP_DEPTH = 20;
export const BATCH_DEPTH = 12;
// Poziomy analizy do wyboru w aplikacji.
export const LEVELS = [
  { id: "fast", name: "Szybka", depth: BATCH_DEPTH },
  { id: "std", name: "Standard", depth: ANALYSIS_DEPTH },
  { id: "deep", name: "Głęboka", depth: DEEP_DEPTH },
];

// Faza partii w pozycji: debiut do 12. ruchu, końcówka gdy zostało ≤ 6 figur (bez pionów i królów).
export function phaseOf(fen, moveNo) {
  const pieces = (fen.split(" ")[0].match(/[nbrqNBRQ]/g) || []).length;
  if (pieces <= 6) return "end";
  return moveNo <= 12 ? "open" : "middle";
}

export function uciToSan(fen, uciMoves) {
  const c = new Chess(fen), out = [];
  for (const u of uciMoves) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return out;
}

// Zapisana analiza liczy się tylko, gdy była wykonana co najmniej na żądanej głębokości.
export async function cachedAnalysis(game, depth = 0) {
  if (!game.link || !cacheGet) return null;
  try {
    let r = await cacheGet(analysisKey(game.link));
    if (!r || (r.depth || 0) < depth) return null;
    // Zapis ze starszymi zasadami oceny: przeliczamy same etykiety z ocen silnika. Zapisy bez `raw` zostają, jak są.
    if (isStale(r, game)) {
      r = buildResult(game, { evals: r.evals, best: r.best, ...r.raw }, r.depth);
      cacheSet?.(analysisKey(game.link), r);
    }
    return r;
  } catch { return null; }
}

let cacheGet = null, cacheSet = null, cacheDel = null;
export function useCache(get, set, del = null) { cacheGet = get; cacheSet = set; cacheDel = del; }

// Niedokończona analiza: policzone pozycje zapisujemy co PART_STEP, osobno dla każdej głębokości, i kończymy od tego miejsca.
const PART_STEP = 5;
export const partKey = (link, depth) => `part|${depth}|${link}`;
export const validPart = (p, total, multipv) => !!p && p.multipv === multipv && p.evals?.length > 0 && p.evals.length <= total
  && ["best", "pv", "second"].every((k) => p[k]?.length === p.evals.length);
// Największa głębokość, na której ta partia czeka na dokończenie (0: żadna).
export async function partialDepth(game) {
  if (!game.link || !cacheGet) return 0;
  for (const { depth } of [...LEVELS].sort((a, b) => b.depth - a.depth)) if (await cacheGet(partKey(game.link, depth)).catch(() => null)) return depth;
  return 0;
}

// Pozycje i ruchy partii z PGN; rep[i]: pozycja i powtórzyła się trzeci raz.
function replay(game) {
  const chess = new Chess();
  const fens = [chess.fen()], moves = [], rep = [false];
  for (const san of sanMoves(game.pgn, 1000)) {
    let mv;
    try { mv = chess.move(san); } catch { break; }
    moves.push(mv);
    fens.push(chess.fen());
    // Silnik dostaje samą pozycję bez historii, więc nie widzi trzykrotnego powtórzenia: taką pozycję oceniamy jako remis.
    rep.push(chess.isThreefoldRepetition());
  }
  return { fens, moves, rep };
}

// Analiza całej partii. onProgress(done, total). fresh: licz od nowa mimo zapisu (stary zapis znika dopiero po skończeniu). Zwraca null, gdy przerwano.
let analysing = 0;
export const analysisRunning = () => analysing > 0;
export async function analyzeGame(game, opts) {
  analysing++;
  try { return await runGame(game, opts); } finally { analysing--; }
}
async function runGame(game, { depth = defaultDepth(), onProgress, token, multipv = 2, fresh = false, engines = null } = {}) {
  const cached = fresh ? null : await cachedAnalysis(game, depth);
  if (cached) return cached;
  const my = token || newToken();
  if (!engines && depth <= BATCH_DEPTH) return withLanes((list) => runGame(game, { depth, onProgress, token: my, multipv, fresh, engines: list }));
  if (!engines) { await start(); engines = [worker]; }
  const { fens, moves, rep } = replay(game);
  if (!moves.length) throw new Error("Nie udało się odczytać ruchów tej partii.");

  // Ocena każdej pozycji z perspektywy białych (w centypionach) + najlepszy wariant.
  const pKey = game.link && cacheSet ? partKey(game.link, depth) : null;
  const part = pKey ? await cacheGet(pKey).catch(() => null) : null;
  const { evals, best, pv, second } = validPart(part, fens.length, multipv) ? part : { evals: [], best: [], pv: [], second: [] };
  // Kilka silników kończy pozycje nie po kolei: zapisujemy tylko początek bez dziur.
  let whole = evals.length, counted = evals.length, next = evals.length;
  const savePart = () => { if (pKey && whole) cacheSet(pKey, { multipv, evals: evals.slice(0, whole), best: best.slice(0, whole), pv: pv.slice(0, whole), second: second.slice(0, whole) }); };
  if (evals.length) onProgress?.(evals.length, fens.length);
  const run = async (eng) => {
    // Kilka silników: każdy bierze po 8 kolejnych pozycji, bo sąsiednie korzystają z tej samej pamięci silnika.
    let i = 0, end = 0;
    while (!my.cancelled) {
      if (i >= end) { i = next; end = next = Math.min(fens.length, next + (engines.length > 1 ? 8 : 1)); }
      if (i >= fens.length) return;
      const probe = new Chess(fens[i]);
      let white, e = { pv: [] };
      if (probe.isCheckmate()) white = probe.turn() === "w" ? -MATE_CP : MATE_CP;
      else if (rep[i] || probe.isDraw() || probe.isStalemate()) white = 0;
      else {
        e = await eng.evaluate(fens[i], depth, multipv);
        white = evalToCp(e) * (probe.turn() === "w" ? 1 : -1);
      }
      evals[i] = white;
      second[i] = e.second ? evalToCp(e.second) : null; // z perspektywy strony na ruchu
      best[i] = e.best && e.best !== "(none)" ? e.best : null;
      pv[i] = uciToSan(fens[i], e.pv?.length ? e.pv : e.best ? [e.best] : []);
      while (whole < fens.length && evals[whole] !== undefined) whole++;
      if (++counted % PART_STEP === 0) savePart();
      onProgress?.(counted, fens.length);
      i++;
    }
  };
  await Promise.all(engines.map(run));
  if (whole < fens.length) { savePart(); return null; } // przerwano

  const res = buildResult(game, { evals, best, pv, second }, depth);
  if (game.link && cacheSet) {
    cacheSet(analysisKey(game.link), res);
    for (const l of LEVELS) if (l.depth <= depth) cacheDel?.(partKey(game.link, l.depth));
  }
  return res;
}

// Oceny ruchów, celność i motywy z surowych wyników silnika (bez silnika): tu trafiają wszystkie zmiany zasad.
export function buildResult(game, { evals, best, pv, second }, depth) {
  const { fens, moves } = replay(game);
  const clocks = game.clocks?.length ? game.clocks : clocksFromPgn(game.pgn);
  const tcBase = game.tcBase ?? timeBaseFromPgn(game.pgn), inc = game.tcInc ?? incFromPgn(game.pgn);
  // Ruchy: utrata szansy wygranej względem oceny przed ruchem (perspektywa strony, która ruszała).
  const meWhite = game.color === "w";
  const plies = [];
  let book = true; // partia w teorii, dopóki każdy kolejny ruch prowadzi do pozycji z bazy
  moves.forEach((mv, i) => {
    const white = i % 2 === 0, sign = white ? 1 : -1;
    // Najlepszy ruch silnika wskazują dwa pola: „bestmove” i pierwszy ruch linii. Przy niedokończonej iteracji mogą się różnić,
    // więc zagrany ruch równy któremukolwiek z nich liczy się jako najlepszy (inaczej „Znakomity” z sugestią tego samego ruchu).
    const isBest = best[i] === mv.lan || pv[i][0] === mv.san;
    // Najlepszy ruch silnika nie traci nic; różnice między głębokościami obliczeń to szum.
    const { winBefore, winAfter, cpLoss, drop: rawDrop } = moveLoss(sign * evals[i], sign * evals[i + 1], isBest);
    book = book && inBook(fens[i + 1]);
    const gap = isBest && second[i] !== null ? winBefore - winChance(second[i]) : null;
    const prev = plies[i - 1];
    const pos = new Chess(fens[i]);
    // Przeoczony własny mat to osobna kategoria, niezależnie od tego, jak duża była przewaga.
    const missedMate = !isBest && !book && sign * evals[i] >= MATE_CP - 500 && sign * evals[i + 1] < MATE_CP - 500;
    const kind0 = classifyMove({
      inCheck: pos.inCheck(), legal: pos.moves().length, kingMove: mv.piece === "k",
      drop: rawDrop, cpLoss, isBest, gap, winBefore, winAfter,
      // Poświęcenie sprawdzamy tylko tam, gdzie może dać „!!” (classifyMove): to najdroższa część oceny.
      sacrifice: !book && (isBest || rawDrop < 1) && winAfter >= 60 && givesMaterial(fens[i], fens[i + 1], pv[i + 1], mv),
      mating: sign * evals[i + 1] >= MATE_CP - 500, checkmate: mv.san.endsWith("#"),
      reactive: isBest && gap !== null && gap >= 8 && isThreatResponse(fens[i], mv.san),
      tactic: isBest && gap !== null && gap >= 8 ? tacticOf(fens[i], mv.san) : null, // tanio: tylko dla najlepszych ruchów z wyraźną przewagą
      prevOppError: !!prev && ERROR_KINDS.includes(prev.kind) && prev.kind !== "inaccuracy",
      recapture: !!mv.captured && !!moves[i - 1]?.captured && moves[i - 1].to === mv.to,
      book,
    });
    const kind = missedMate ? "mate" : kind0;
    const drop = kind === "book" ? 0 : rawDrop;
    const why = ERROR_KINDS.includes(kind)
      ? explainMove({ fenBefore: fens[i], san: mv.san, bestLine: pv[i], afterLine: pv[i + 1] || [], evalBefore: sign * evals[i], evalAfter: sign * evals[i + 1], moverWhite: white })
      : null;
    // Motyw błędu: co rywal zyskuje po Twoim ruchu (jego najlepsza odpowiedź) albo jaką taktykę przeoczyłeś (Twój najlepszy ruch).
    let motif = null;
    if (kind === "mistake" || kind === "miss" || kind === "blunder" || kind === "mate") {
      const reply = pv[i + 1]?.[0], t1 = reply ? tacticOf(fens[i + 1], reply) : null;
      if (t1) motif = { side: "allowed", code: t1 };
      else if (!isBest && pv[i]?.[0]) { const t2 = tacticOf(fens[i], pv[i][0]); if (t2) motif = { side: "missed", code: t2 }; }
    }
    // Zbity (albo przeoczony do zbicia) był tylko pionek: w opisie nie nazywamy go bierką.
    if (motif?.code === "capture") {
      const own = motif.side === "missed";
      try { if (new Chess(fens[own ? i : i + 1]).move(own ? pv[i][0] : pv[i + 1][0]).captured === "p") motif.pawn = true; } catch { /* zostaje ogólny opis */ }
    }
    const hasClk = clocks.length >= moves.length;
    plies.push({
      why, motif, clk: hasClk ? clocks[i] : null, tl: hasClk ? (i >= 2 ? clocks[i - 2] : tcBase) : null,
      sp: hasClk && i >= 2 ? Math.max(0, Math.round((clocks[i - 2] - clocks[i] + inc) * 10) / 10) : null, no: Math.floor(i / 2) + 1, san: mv.san, lan: mv.lan, from: mv.from, to: mv.to,
      mine: white === meWhite, drop: Math.round(drop * 10) / 10, kind, gap: gap === null ? null : Math.round(gap), wb: Math.round(winBefore),
      bestSan: isBest ? null : pv[i][0] || null, line: isBest ? [] : pv[i], phase: phaseOf(fens[i], Math.floor(i / 2) + 1),
    });
  });
  const sideStats = (mine) => {
    const list = plies.filter((p) => p.mine === mine);
    const counts = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
    list.forEach((p) => counts[p.kind]++);
    const accuracy = calibrateAccuracy(gameAccuracy(evals, plies.map((p) => p.drop), (i) => plies[i].mine === mine));
    return { counts, accuracy };
  };
  const me = sideStats(true), opp = sideStats(false);
  const res = {
    fens, evals, best, plies, depth, tcBase, opening: openingName(fens),
    accuracy: me.accuracy, accuracyOpp: opp.accuracy, counts: me.counts, countsOpp: opp.counts,
    blunders: me.counts.blunder, mistakes: me.counts.mistake + me.counts.miss, inaccuracies: me.counts.inaccuracy,
    rules: RULES, inc, raw: { pv, second },
  };
  return res;
}

// Ocena dowolnej pozycji (do trybu „co by było, gdyby”): oceny w centypionach z perspektywy białych.
export async function evalFen(fen, depth = 16) {
  await start();
  return evalWith(evaluate, fen, depth);
}
// Osobny, jednowątkowy silnik do sprawdzania błędów w tle (verify.js).
export async function backgroundEngine() {
  const l = lane(await spawn("stockfish-18-lite-single.js", 1));
  return { evalFen: (fen, depth) => evalWith(l.evaluate, fen, depth), end: l.end };
}
async function evalWith(run, fen, depth) {
  const probe = new Chess(fen);
  if (probe.isCheckmate()) return { fen, white: probe.turn() === "w" ? -MATE_CP : MATE_CP, best: null, pv: [], second: null };
  if (probe.isDraw() || probe.isStalemate()) return { fen, white: 0, best: null, pv: [], second: null };
  const e = await run(fen, depth, 2);
  const best = e.best && e.best !== "(none)" ? e.best : null;
  return {
    fen, white: evalToCp(e) * (probe.turn() === "w" ? 1 : -1), best,
    pv: uciToSan(fen, e.pv?.length ? e.pv : best ? [best] : []), second: e.second ? evalToCp(e.second) : null,
  };
}

// Szybka odpowiedź rywala w hipotezie: jeden sensowny ruch z płytkiego przeliczenia (nie najlepszy, byle OK). null, gdy partia skończona.
export async function quickMove(fen, depth = 8) {
  await start();
  if (new Chess(fen).isGameOver()) return null;
  const e = await evaluate(fen, depth, 1);
  const uci = e.best && e.best !== "(none)" ? e.best : null;
  const san = uci ? uciToSan(fen, [uci])[0] : null;
  return san ? { uci, san } : null;
}

// Podpowiedź: n najlepszych ruchów w pozycji z ocenami (centypiony z perspektywy białych), od najlepszego.
export async function evalTop(fen, depth = 16, n = 3) {
  await start();
  const probe = new Chess(fen);
  if (probe.isGameOver()) return [];
  const e = await evaluate(fen, depth, n);
  const sgn = probe.turn() === "w" ? 1 : -1, out = [];
  for (let k = 1; k <= n; k++) {
    const l = e.all?.[k];
    if (!l?.pv?.length) continue;
    const san = uciToSan(fen, l.pv.slice(0, 1))[0];
    if (san) out.push({ uci: l.pv[0], san, white: evalToCp(l) * sgn, pv: uciToSan(fen, l.pv) });
  }
  return out;
}

// Ocena własnego (alternatywnego) ruchu tak samo jak ruchów z partii, względem najlepszego ruchu w pozycji.
// before / after: wyniki evalFen dla pozycji przed i po ruchu, move: obiekt ruchu z chess.js.
// Zwraca też różnicę w centypionach względem najlepszego ruchu (diffCp > 0: pomysł lepszy niż wskazany przez silnik).
// Te same reguły co w analizie partii: „!” (jedyny dobry ruch, wykorzystanie błędu, widełki), „Przeoczenie” po błędzie rywala,
// odbicie bierki, reakcja na zagrożenie i ruchy książkowe. prevFen/prevSan: poprzedni ruch rywala (do odbicia),
// prevOppError: był błędem (?/✕/??), bookLine: wszystkie dotychczasowe ruchy były w teorii.
export function judgeAlt({ before, after, move, moverWhite, prevFen = null, prevSan = null, prevOppError = false, bookLine = false }) {
  const sign = moverWhite ? 1 : -1;
  const evBefore = sign * before.white, evAfter = sign * after.white;
  const isBest = before.best === move.lan || before.pv?.[0] === move.san;
  const { winBefore, winAfter, cpLoss, drop } = moveLoss(evBefore, evAfter, isBest);
  const gap = isBest && before.second !== null ? winBefore - winChance(before.second) : null;
  const pos = new Chess(before.fen);
  let prev = null;
  try { if (prevFen && prevSan) prev = new Chess(prevFen).move(prevSan); } catch { prev = null; }
  const strong = isBest && gap !== null && gap >= 8;
  const kind = classifyMove({
    inCheck: pos.inCheck(), legal: pos.moves().length, kingMove: move.piece === "k",
    drop, cpLoss, isBest, gap, winBefore, winAfter,
    sacrifice: givesMaterial(before.fen, after.fen, after.pv, move),
    mating: evAfter >= MATE_CP - 500, checkmate: move.san.endsWith("#"),
    reactive: strong && isThreatResponse(before.fen, move.san),
    tactic: strong ? tacticOf(before.fen, move.san) : null,
    prevOppError,
    recapture: !!move.captured && !!prev?.captured && prev.to === move.to,
    book: bookLine && inBook(after.fen),
  });
  const cap = (x) => Math.max(-CP_CAP, Math.min(CP_CAP, x));
  const why = ERROR_KINDS.includes(kind)
    ? explainMove({ fenBefore: before.fen, san: move.san, bestLine: before.pv || [], afterLine: after.pv || [], evalBefore: evBefore, evalAfter: evAfter, moverWhite })
    : null;
  return { kind, why, drop: Math.round(drop * 10) / 10, cpLoss, isBest, evBefore, evAfter, diffCp: isBest ? 0 : cap(evAfter) - cap(evBefore) };
}

// Analiza wielu partii po kolei. onProgress(gameIdx, total, posDone, posTotal). Zwraca wyniki (bez przerwanych).
// Wiele partii naraz: każdy silnik bierze następną partię. onProgress(gotowe, wszystkie, ułamek partii w toku).
export async function analyzeMany(games, { onProgress, onResult } = {}) {
  const token = newToken(), out = [], part = new Map();
  let next = 0, done = 0;
  const tell = () => onProgress?.(done, games.length, [...part.values()].reduce((a, b) => a + b, 0));
  await withLanes((list) => Promise.all(list.map(async (eng) => {
    while (next < games.length && !token.cancelled) {
      const i = next++;
      let r = null;
      try {
        r = await analyzeGame(games[i], { token, depth: BATCH_DEPTH, engines: [eng], onProgress: (d, t) => { part.set(i, d / t); tell(); } });
      } catch { /* pomijamy partię, której nie da się odczytać */ }
      if (token.cancelled && !r) break;
      if (r) { out[i] = { game: games[i], res: r }; onResult?.(games[i], r); }
      part.delete(i); done++; tell();
    }
  })));
  return { results: out.filter(Boolean), cancelled: token.cancelled };
}
