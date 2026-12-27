// Link do jednej partii i ruchu. Zwykle krótki (#g=c/nick/2026-12/numer/ruch): odbiorca dociąga partię z Chess.com albo Lichess.
// Gdy partia nie ma adresu w serwisie, cała siedzi w linku (#partia=…).
// Długi link: cała partia siedzi w linku (po „#”, więc nie trafia na żaden serwer):
// odbiorca niczego nie pobiera i nie potrzebuje konta. Chess.com i tak nie udostępnia pojedynczej partii.
import { sanMoves, openingGroup, openingForUser, extractOpening } from "./parse.js";

export const SHARE_PREFIX = "#partia=";
const MAX_CHARS = 20000, MAX_PLIES = 600;
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const safeUrl = (u) => (/^https:\/\/(www\.)?(chess\.com|lichess\.org)\/[\w\-./?=#]*$/.test(u || "") ? u : "");

// g: partia z listy (widziana przez jej właściciela), me: jego nick, ply: numer półruchu.
export async function encodeShare(g, me, ply = 0) {
  const data = {
    m: g.shared ? g.me : me, o: g.opp, c: g.color, r: g.result, p: ply,
    me: g.elo || 0, oe: g.oppElo || 0, t: g.endTs || 0, mode: g.mode, pl: g.platform, why: g.reason || "",
    op: g.opening || "", u: safeUrl(g.url || g.link), s: sanMoves(g.pgn, MAX_PLIES).join(" "),
  };
  const raw = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === "undefined") return `j${b64(raw)}`;
  return `z${b64(await pipe(raw, new CompressionStream("deflate-raw")))}`;
}

export const SHORT_PREFIX = "#g=";
// Nick bez dopisku konta: „ktoś (C)” z listy partii.
export const plainNick = (s) => String(s ?? "").replace(/ \([CL]\)$/, "");
// Krótki link albo null, gdy partii nie da się wskazać po numerze.
export function shortShare(g, me, ply = 0) {
  const url = g.url || g.link || "", nick = plainNick(g.shared ? g.me : me);
  if (!/^[\w-]{2,30}$/.test(nick)) return null;
  const cc = url.match(/^https:\/\/www\.chess\.com\/game\/(?:live|daily)\/(\d+)$/), li = url.match(/^https:\/\/lichess\.org\/(\w{8})$/);
  if (cc && g.endTs) return `${SHORT_PREFIX}c/${nick}/${new Date(g.endTs * 1000).toISOString().slice(0, 7)}/${cc[1]}/${ply}`;
  return li ? `${SHORT_PREFIX}l/${nick}/${li[1]}/${ply}` : null;
}
export function parseShort(hash) {
  const c = hash.match(/^#g=c\/([\w-]{2,30})\/(\d{4})-(\d\d)\/(\d{1,20})(?:\/(\d{1,4}))?$/);
  if (c) return { platform: "Chess.com", user: c[1], year: c[2], month: c[3], id: c[4], ply: Number(c[5] || 0) };
  const l = hash.match(/^#g=l\/([\w-]{2,30})\/(\w{8})(?:\/(\d{1,4}))?$/);
  return l ? { platform: "Lichess", user: l[1], id: l[2], ply: Number(l[3] || 0) } : null;
}

// Zwraca { game, ply } albo rzuca błąd, gdy link jest uszkodzony. Treść linku jest obca: bierzemy tylko znane pola.
export async function decodeShare(code) {
  if (!code || code.length > MAX_CHARS) throw new Error("Zły link do partii.");
  let bytes = unb64(code.slice(1));
  if (code[0] === "z") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  const d = JSON.parse(new TextDecoder().decode(bytes));
  const text = (v, max = 60) => String(v ?? "").slice(0, max), num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const moves = text(d.s, MAX_CHARS).split(" ").filter((m) => /^[\w+#=\-]{2,8}$/.test(m)).slice(0, MAX_PLIES);
  if (!moves.length || !["w", "b"].includes(d.c) || !["W", "D", "L"].includes(d.r)) throw new Error("Zły link do partii.");
  const pgn = moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(" ");
  const opening = text(d.op, 120) || openingForUser(extractOpening(pgn), d.c === "w");
  const url = safeUrl(d.u);
  const game = {
    // Osobny klucz zapisu analiz: udostępniona partia nie miesza się z partiami własnego konta.
    shared: true, link: `share:${url || code.slice(-40)}`, url, me: text(d.m) || "Gracz", opp: text(d.o) || "Rywal",
    color: d.c, result: d.r, elo: num(d.me), oppElo: num(d.oe), endTs: num(d.t), mode: text(d.mode, 12),
    platform: d.pl === "Lichess" ? "Lichess" : "Chess.com", reason: text(d.why, 40), opening, group: openingGroup(opening),
    moves: Math.ceil(moves.length / 2), pgn, moveTimes: [],
  };
  return { game, ply: Math.min(num(d.p), moves.length) };
}
