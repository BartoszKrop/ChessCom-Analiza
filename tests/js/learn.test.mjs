import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../../docs/vendor/chess.js";
import { get, byGroup, search, movesAt, options, recommend, popular, route, follow } from "../../docs/js/learn.js";
import { OPENINGS } from "../../docs/js/lines.js";
import { inBook, namedAt } from "../../docs/js/engine.js";
import { tOpening } from "../../docs/js/i18n.js";

const at = (path, mine, here) => {
  const c = new Chess(); for (const m of path) c.move(m);
  const fen = c.fen();
  return options({ fen, legal: c.moves(), after: (san) => { const x = new Chess(fen); x.move(san); return x.fen(); }, inBook, namedAt, here, mine });
};

test("lines.js: każda linia debiutu i wariantu daje się rozegrać", () => {
  for (const [name, path, , vars] of OPENINGS) for (const p of [path, ...vars.map((v) => v[1])]) {
    const c = new Chess();
    assert.doesNotThrow(() => p.split(" ").forEach((m) => c.move(m)), `${name}: ${p}`);
  }
});

test("search: różny zapis, polska nazwa, wariant i brak wyniku", () => {
  const first = (q) => search(q, (n) => tOpening(n, "pl"))[0];
  for (const q of ["caro", "Caro Kann", "carokann", "obrona caro-kann"]) assert.equal(first(q).opening.name, "Caro-Kann Defense", q);
  assert.equal(first("sycylijska").opening.name, "Sicilian Defense");
  assert.equal(first("london").variant.name, "London System");
  assert.deepEqual(search("zzz"), []);
  assert.deepEqual(search("  "), []);
});

test("byGroup i popular: grupy z partii trafiają w spis, strona wynika z linii", () => {
  assert.equal(byGroup("Alekhine's Defense").name, "Alekhine Defense");
  assert.equal(byGroup("Nieznany"), null);
  assert.equal(get("Caro-Kann Defense").side, "b");
  assert.equal(get("Italian Game").side, "w");
  assert.ok(!popular(12).some((o) => o.name === "King's Pawn Game"));
});

test("options: Caro-Kann, ruch rywala od najczęstszego i nazwy wariantów", () => {
  const r = at(["e4", "c6", "d4", "d5"], false, "Caro-Kann Defense");
  assert.equal(r[0].move, "e5");
  assert.equal(r[0].name, "Advance Variation");
  assert.ok(r.every((x, i) => !i || r[i - 1].n >= x.n));
  assert.equal(recommend(r, false), "e5");
});

test("options: u siebie polecany jest najczęstszy ruch z teorii, poza bazą lista jest pusta", () => {
  const r = at(["e4", "c6", "d4"], true, "Caro-Kann Defense");
  assert.equal(recommend(r, true), "d5");
  assert.equal(recommend([{ move: "a", n: 9, theory: false }, { move: "b", n: 2, theory: true }], true), "b");
  assert.equal(recommend([], true), null);
  assert.deepEqual(at(["a4", "h5", "Ra3", "Rh6", "Rh3", "Ra6"], true, ""), []);
  assert.equal(movesAt("8/8/8/8/8/8/8/K1k5 w - - 0 1"), null);
});

const fol = (name, moves, variant = null) => follow({ opening: get(name), variant, path: moves ? moves.split(" ") : [], namedAt });

test("follow: każdy debiut i wariant prowadzi do siebie od pierwszego ruchu", () => {
  for (const [name, path, , vars] of OPENINGS) for (const [v, p] of [[null, path], ...vars]) {
    const moves = p.split(" ");
    for (let i = 0; i <= moves.length; i++) {
      const r = follow({ opening: get(name), variant: v, path: moves.slice(0, i), namedAt });
      assert.ok(r.ok, `${name} / ${v}: ${moves.slice(0, i).join(" ")}`);
      if (i === moves.length) assert.ok(r.reached, `${name} / ${v}`);
    }
  }
});

test("follow: inna kolejność jest dobra, inny debiut nie", () => {
  assert.equal(fol("Italian Game", "").next, "e4");
  assert.equal(fol("Italian Game", "e4 e5 Bc4").ok, true);
  assert.equal(fol("Italian Game", "e4 e5 Bc4 Nc6 Nf3").reached, true);
  assert.equal(fol("Italian Game", "e4 e5 Nf3 Nc6 Bb5").ok, false);
  assert.equal(fol("Italian Game", "d4").ok, false);
  assert.equal(fol("Italian Game", "e4 e5 Nf3 Nc6 Bc4 h6").reached, true);
  assert.equal(fol("Caro-Kann Defense", "e4 e5").ok, false);
  assert.equal(fol("Slav Defense", "d4 d5 c4 dxc4").ok, false); // to już Queen's Gambit Accepted
  assert.equal(fol("Queen's Pawn Game", "d4 d5 Nf3 Nf6 Bf4", "London System").reached, true);
  assert.equal(fol("Queen's Pawn Game", "d4 d5 Bf4", "London System").ok, true);
  assert.equal(fol("Queen's Pawn Game", "e4", "London System").ok, false);
  assert.deepEqual(route(["Nf3"], ["d4", "d5", "Nf3"]), ["d5", "d4"]);
  assert.equal(route(["e4"], ["d4", "d5"]), null);
});
