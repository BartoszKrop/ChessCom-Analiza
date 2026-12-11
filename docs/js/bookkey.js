// Klucz pozycji do bazy debiutów: ustawienie bierek, strona na ruchu i roszady (bez bicia w przelocie i liczników),
// żeby przestawienia ruchów trafiały w tę samą pozycję. Skrót FNV-1a (32 bity).
export const bookKey = (fen) => fen.split(" ").slice(0, 3).join(" ");
export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
