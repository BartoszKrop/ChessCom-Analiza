// Pobieranie partii prosto z przeglądarki (oba API obsługują CORS).
// Zakończone miesiące Chess.com trzymamy w IndexedDB, bo się nie zmieniają:
// drugie wejście na profil pobiera tylko bieżący miesiąc.

import { parseChesscomGame, parseLichessGame, moveTimesFromPgn, incFromPgn, MODES } from "./parse.js";

export class PlayerNotFound extends Error {}
export class ApiError extends Error {}

const CHESSCOM_WORKERS = 3; // Chess.com prosi o zapytania sekwencyjne; 3 równolegle to bezpieczny kompromis
const CACHE_VERSION = 2; // zmień, gdy zmieni się format sparsowanych partii

// ---------------------------------------------------------------- IndexedDB
let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open("chess-stats", CACHE_VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          for (const name of [...d.objectStoreNames]) d.deleteObjectStore(name);
          d.createObjectStore("months");
        };
        req.onsuccess = () => {
          const d = req.result;
          d.onversionchange = () => d.close(); // nie blokuj nowszej wersji strony w innej karcie
          resolve(d);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null); // stara karta trzyma bazę: działamy bez cache
        setTimeout(() => resolve(null), 3000);
      } catch {
        resolve(null); // np. tryb prywatny: działamy bez cache
      }
    });
  }
  return dbPromise;
}

export async function cacheGet(key) {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve) => {
    const req = d.transaction("months").objectStore("months").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(undefined);
  });
}

export async function cacheSet(key, value) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction("months", "readwrite").objectStore("months").put(value, key);
  } catch { /* brak miejsca itp. – trudno */ }
}

// Prosimy przeglądarkę, żeby nie usuwała zapisanych analiz przy braku miejsca albo po dłuższej przerwie. Może odmówić.
let persistAsked = false;
export async function keepStorage() {
  if (persistAsked) return;
  persistAsked = true;
  try { if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.(); } catch { /* bez wsparcia */ }
}

export async function cacheDel(key) {
  const d = await db();
  if (!d) return;
  try { d.transaction("months", "readwrite").objectStore("months").delete(key); } catch { /* bez znaczenia */ }
}

// Liczba zapisów o kluczach zaczynających się od `prefix` (bez wczytywania ich treści).
export async function cacheCount(prefix) {
  const d = await db();
  if (!d) return 0;
  return new Promise((resolve) => {
    const req = d.transaction("months").objectStore("months").count(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(0);
  });
}

// Wszystkie zapisy o kluczach zaczynających się od `prefix`, jako pary [klucz, wartość].
export async function cacheEntries(prefix) {
  const d = await db();
  if (!d) return [];
  return new Promise((resolve) => {
    const out = [];
    const req = d.transaction("months").objectStore("months").openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    req.onsuccess = () => { const c = req.result; if (!c) return resolve(out); out.push([c.key, c.value]); c.continue(); };
    req.onerror = () => resolve(out);
  });
}

// ---------------------------------------------------------------- HTTP
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, init = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetch(url, init);
    } catch (e) {
      if (attempt === 2) throw new ApiError("Brak połączenia z API. Sprawdź internet i spróbuj ponownie.");
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (res.status === 429) {
      if (attempt === 2) throw new ApiError("Przekroczono limit zapytań API (429). Spróbuj za minutę.");
      await sleep(Math.min(Number(res.headers.get("Retry-After")) * 1000 || 5000 * (attempt + 1), 60000));
      continue;
    }
    return res;
  }
  throw new ApiError("Nie udało się pobrać danych.");
}

// ---------------------------------------------------------------- Chess.com
const CC = "https://api.chess.com/pub/player/";
const CLOSE_MS = 2 * 86400 * 1000; // tyle po końcu miesiąca Chess.com może jeszcze dopisywać partie
const monthUrl = (user, t) => { const d = new Date(t); return `${CC}${encodeURIComponent(user.toLowerCase())}/games/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
// Miesiące, w których mogą pojawić się nowe partie: bieżący, a tuż po przełomie także poprzedni.
export const openMonths = (user, now = Date.now()) => [...new Set([monthUrl(user, now - CLOSE_MS), monthUrl(user, now)])];
const monthOf = (url) => url.split("/").slice(-2).join("/");
// Serwery Chess.com bywają nierówno odświeżone: starsza odpowiedź nie może usunąć partii, którą już mamy.
const joinGames = (old, rows) => { const links = new Set(rows.map((g) => g.link)); return [...(old || []).filter((g) => g.link && !links.has(g.link)), ...rows]; };

// Otwarty miesiąc: zawsze świeżo z sieci, zapis osobno (cur|), żeby następne wejście od razu pokazało dane z pamięci.
async function openMonth(url, user) {
  const key = `cur|${url}|${user.toLowerCase()}`;
  const rows = joinGames(await cacheGet(key), await chesscomMonth(url, user, true));
  if (rows.length) cacheSet(key, rows);
  return rows;
}

async function chesscomMonth(url, user, fresh = false) {
  const res = await get(url, fresh ? { cache: "no-cache" } : {});
  if (fresh && res.status === 404) return []; // w tym miesiącu nie ma jeszcze żadnej partii
  if (!res.ok) throw new ApiError(`Chess.com zwrócił błąd ${res.status} dla archiwum ${url.split("/").slice(-2).join("/")}.`);
  const data = await res.json();
  const account = `${user} (C)`;
  return (data.games || []).map((g) => parseChesscomGame(g, user, account)).filter(Boolean);
}

async function fetchChesscom(user, onProgress) {
  const base = `${CC}${encodeURIComponent(user.toLowerCase())}`;
  // Otwarte miesiące pobieramy od razu, równolegle z profilem i listą archiwów: ta lista odświeża się rzadko
  // i na początku miesiąca może jeszcze nie znać nowego.
  const open = openMonths(user), live = new Map(open.map((u) => [monthOf(u), openMonth(u, user)]));
  for (const m of live.values()) m.catch(() => {}); // błąd zgłosi się niżej, przy czekaniu na miesiąc
  const listReq = get(`${base}/games/archives`, { cache: "no-cache" });
  listReq.catch(() => {});
  const p = await get(base);
  if (p.status === 404 || p.status === 410) throw new PlayerNotFound(user);
  if (!p.ok) throw new ApiError(`Chess.com zwrócił błąd ${p.status}.`);
  const profile = await p.json();
  const a = await listReq;
  if (!a.ok) throw new ApiError(`Chess.com zwrócił błąd ${a.status} (lista archiwów).`);
  const archives = (await a.json()).archives || [];

  for (const u of open) if (!archives.some((x) => monthOf(x) === monthOf(u)) && (await live.get(monthOf(u))).length) archives.push(u);
  const months = new Array(archives.length);
  let next = 0, done = 0;

  async function worker() {
    while (next < archives.length) {
      const i = next++;
      const url = archives[i];
      const key = `${url}|${user.toLowerCase()}`;
      let rows = live.has(monthOf(url)) ? await live.get(monthOf(url)) : await cacheGet(key);
      if (!rows) {
        rows = await chesscomMonth(url, user);
        cacheSet(key, rows);
      } else if (live.has(monthOf(url))) cacheSet(`cur|${key}`, rows);
      months[i] = rows;
      onProgress?.(++done, archives.length, `Chess.com: archiwum ${done}/${archives.length}`);
    }
  }
  await Promise.all(Array.from({ length: CHESSCOM_WORKERS }, worker));
  const prof = { avatar: profile.avatar || "", name: profile.username || user };
  cacheSet(`cc|${user.toLowerCase()}`, { profile: prof, archives, fetchedAt: Date.now() });
  return { profile: prof, games: months.flat() };
}

// Same partie z otwartych miesięcy: jedno lekkie zapytanie, gdy czekamy, aż Chess.com opublikuje nową partię.
export async function fetchLatest(user) {
  user = user.trim();
  return finish({ games: (await Promise.all(openMonths(user).map((u) => openMonth(u, user)))).flat() }).games;
}

// ---------------------------------------------------------------- Lichess
// Partie Lichess trzymamy w IndexedDB i przy kolejnych wejściach dociągamy tylko nowe (parametr since).
const LICHESS_FORMAT = 2; // 2: partie mają dodatek za ruch (tcInc); starszy zapis pobieramy raz od nowa
const LICHESS_OVERLAP_MS = 6 * 3600 * 1000; // zapas na partie trwające w chwili poprzedniego pobrania

async function fetchLichess(user, onProgress) {
  const p = await get(`https://lichess.org/api/user/${encodeURIComponent(user)}`);
  if (p.status === 404) throw new PlayerNotFound(user);
  if (!p.ok) throw new ApiError(`Lichess zwrócił błąd ${p.status}.`);
  const profile = await p.json();
  if (profile.disabled || profile.closed) throw new PlayerNotFound(user);
  const total = ["bullet", "blitz", "rapid"].reduce((s, k) => s + (profile.perfs?.[k]?.games || 0), 0);

  const key = `lichess|${user.toLowerCase()}`;
  const cached = await cacheGet(key);
  const known = new Map((cached?.games || []).map((g) => [g.link, g]));
  const startedAt = Date.now();

  // Tylko standardowe szachy w trybach, które pokazuje aplikacja: mniej danych = szybciej.
  let url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?opening=true&clocks=true&perfType=bullet,blitz,rapid`;
  if (cached?.fetchedAt && cached.format === LICHESS_FORMAT) url += `&since=${cached.fetchedAt - LICHESS_OVERLAP_MS}`;
  const res = await get(url, { headers: { Accept: "application/x-ndjson" } });
  if (!res.ok) throw new ApiError(`Lichess zwrócił błąd ${res.status} (eksport partii).`);

  const account = `${user} (L)`;
  const expected = Math.max(total - known.size, 1);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "", seen = 0;
  const handle = (line) => {
    if (!line.trim()) return;
    seen++;
    try {
      const row = parseLichessGame(JSON.parse(line), user, account);
      if (row) known.set(row.link, row);
    } catch { /* pomijamy uszkodzoną linię */ }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    lines.forEach(handle);
    onProgress?.(seen, Math.max(expected, seen), cached ? `Lichess: ${seen} nowych partii` : `Lichess: ${seen} partii`);
  }
  handle(buf);
  const games = [...known.values()];
  const prof = { avatar: profile.profile?.avatar || "", name: profile.username || user };
  cacheSet(key, { format: LICHESS_FORMAT, fetchedAt: startedAt, games, profile: prof });
  return { profile: prof, games };
}

// ---------------------------------------------------------------- dane z pamięci
// Ostatnio pobrane dane gracza bez sieci (albo null, gdy czegoś brakuje). Pozwala pokazać statystyki od razu,
// a nowe partie dociągnąć w tle.
async function cachedChesscom(user) {
  const u = user.toLowerCase();
  const meta = await cacheGet(`cc|${u}`);
  if (!meta?.archives?.length) return null;
  const months = await Promise.all(meta.archives.map(async (url) => (await cacheGet(`${url}|${u}`)) || cacheGet(`cur|${url}|${u}`)));
  if (months.some((m) => !m)) return null;
  return { profile: meta.profile, games: months.flat(), fetchedAt: meta.fetchedAt };
}

async function cachedLichess(user) {
  const c = await cacheGet(`lichess|${user.toLowerCase()}`);
  if (!c?.profile || !c.games) return null;
  return { profile: c.profile, games: c.games, fetchedAt: c.fetchedAt };
}

export async function cachedPlayer(user, platform) {
  user = user.trim();
  try {
    const out = platform === "Lichess" ? await cachedLichess(user) : await cachedChesscom(user);
    return out && out.games.length ? finish(out) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- API publiczne
function finish(out) {
  // Miesiące Chess.com zapisane wcześniej mają czasy ruchów bez dodatku: liczymy je z PGN.
  for (const g of out.games) if (g.platform === "Chess.com" && incFromPgn(g.pgn)) g.moveTimes = moveTimesFromPgn(g.pgn, g.color === "w");
  out.games = out.games.filter((g) => MODES.includes(g.mode)).sort((a, b) => a.endTs - b.endTs);
  return out;
}

export async function fetchPlayer(user, platform, onProgress) {
  user = user.trim();
  return finish(platform === "Lichess" ? await fetchLichess(user, onProgress) : await fetchChesscom(user, onProgress));
}

// Jedna partia z krótkiego linku (share.js), widziana oczami gracza `user`.
export async function fetchShared({ platform, user, year, month, id }) {
  let g = null;
  if (platform === "Lichess") {
    const res = await get(`https://lichess.org/game/export/${id}?opening=true&clocks=true`, { headers: { Accept: "application/json" } });
    if (res.ok) g = parseLichessGame(await res.json(), user, "");
  } else {
    const rows = await chesscomMonth(`${CC}${encodeURIComponent(user.toLowerCase())}/games/${year}/${month}`, user);
    g = rows.find((x) => x.link.endsWith(`/${id}`));
  }
  if (!g) throw new ApiError("Nie ma takiej partii.");
  const [game] = finish({ games: [g] }).games;
  if (!game) throw new ApiError("Nie ma takiej partii.");
  return { ...game, shared: true, me: user, url: game.link, link: `share:${game.link}` };
}

export async function importToLichess(pgn) {
  try {
    const res = await fetch("https://lichess.org/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ pgn }),
    });
    if (!res.ok) return null;
    return (await res.json()).url || null;
  } catch {
    return null;
  }
}
