// Nowy kod dostępu: `node serwer/kod.mjs 30 "opis"` (liczba dni). Wypisuje kod dla klienta i polecenie SQL do bazy D1.
// Kod widać tylko tutaj: w bazie zostaje jego skrót.
import { createHash, randomInt } from "node:crypto";

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // bez I, L, O, 0, 1: łatwo je pomylić
const days = Number(process.argv[2] || 30), note = (process.argv[3] || "").replaceAll("'", "''");
if (!(days > 0)) throw new Error("Podaj liczbę dni, np. node serwer/kod.mjs 30");
const code = Array.from({ length: 16 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
const now = Date.now();
console.log(`Kod: ${code.match(/.{4}/g).join("-")}`);
console.log(`SQL: INSERT INTO dostepy (code, note, until, created) VALUES ('${createHash("sha256").update(code).digest("hex")}', '${note}', ${now + days * 86400000}, ${now});`);
