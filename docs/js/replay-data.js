// „Obejrzyj partię”: z zapisanej analizy robi film i układa jego tempo (bez DOM, z testem).
export const KEY = ["brilliant", "great", "inaccuracy", "mistake", "miss", "blunder", "mate"]; // przy tych ruchach film zwalnia
export const isKey = (kind) => KEY.includes(kind);

export function clipOf(g, r) {
  const sans = r.plies.map((p) => p.san);
  return {
    title: "Początek partii", from: r.fens?.[0]?.split(" ")[1] === "b" ? 1 : 0, flip: g.color === "b", mate: sans.at(-1)?.endsWith("#") || false,
    fen: (r.fens?.[0] || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR").split(" ")[0],
    moves: r.plies.map((p) => p.lan || p.from + p.to), sans, kinds: r.plies.map((p) => p.kind), evals: r.evals.slice(0, sans.length + 1),
    clocks: r.plies.map((p) => (typeof p.clk === "number" ? p.clk : null)), start: r.tcBase ?? null,
  };
}

// Ile ms czekać po ruchu n. Zwykłe ruchy lecą tak, żeby cała partia zmieściła się mniej więcej w minucie.
export function pace(clip, n) {
  const kind = clip.kinds[n - 1], len = clip.moves.length;
  if (!n) return 1300;
  if (kind === "brilliant") return 2800;
  if (kind === "inaccuracy") return 1200;
  if (isKey(kind)) return 1800;
  const base = Math.max(680, Math.min(1000, 62000 / len)); // krócej nie zdążyłoby się zobaczyć znaczka
  return kind === "book" ? 680 : /[x+]/.test(clip.sans[n - 1]) ? base + 120 : base;
}

// Link do filmu niesie oceny, więc film odpala się od razu, bez liczenia. Odtwarza z nich to, czego film potrzebuje z analizy.
export function resultOf(moves, film, Chess) {
  const c = new Chess(), fens = [c.fen()], plies = [];
  moves.forEach((san, i) => {
    const m = c.move(san);
    fens.push(c.fen());
    plies.push({ san: m.san, lan: m.lan, from: m.from, to: m.to, kind: film.kinds[i], clk: film.clocks ? film.clocks[i] : null });
  });
  const mine = film.kinds.filter((_, i) => (i % 2 === 0) === (film.color === "w"));
  return { fens, plies, evals: film.evals, accuracy: film.acc[0], accuracyOpp: film.acc[1], tcBase: film.start, counts: { brilliant: mine.filter((k) => k === "brilliant").length, great: mine.filter((k) => k === "great").length } };
}

// Zegar gracza (0 białe, 1 czarne) po n ruchach: z jego ostatniego ruchu, a przed pierwszym czas startowy.
export function clockAt(clip, n, side) {
  for (let i = n - 1; i >= 0; i--) if (i % 2 === side && clip.clocks[i] !== null) return clip.clocks[i];
  return clip.clocks.some((c) => c !== null) ? clip.start : null;
}
export const clockText = (s) => (s === null || s === undefined ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);
