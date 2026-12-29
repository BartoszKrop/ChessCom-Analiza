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
          d.onclose = () => { dbPromise = null; }; // iPhone zamyka bazę uśpionej aplikacji: następnym razem otwieramy ją od nowa
          d.onversionchange = () => d.close(); // nie blokuj nowszej wersji strony w innej karcie
          resolve(d);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null); // stara karta trzyma bazę: działamy bez cache
        const slow = setTimeout(() => { resolve(null); setTimeout(() => { dbPromise = null; }, 15000); }, 3000); // za chwilę spróbujemy znowu
        req.addEventListener("success", () => clearTimeout(slow));
      } catch {
        resolve(null); // np. tryb prywatny: działamy bez cache
      }
    });
  }
  return dbPromise;
}

// Odczyt z limitem czasu. Na iPhonie baza po uśpieniu aplikacji potrafi nie odpowiadać albo rzucać błędem: wtedy otwieramy ją
// jeszcze raz, a gdy i to nie pomaga, działamy bez pamięci. Pamięć nigdy nie może zatrzymać pytania o nowe partie.
async function readDb(ms, empty, run) {
  for (let i = 0; i < 2; i++) {
    const d = await db();
    if (!d) return empty;
    const dead = {};
    const out = await new Promise((resolve) => {
      const timer = setTimeout(resolve, ms, dead);
      try { run(d, (v) => { clearTimeout(timer); resolve(v); }); } catch { clearTimeout(timer); resolve(dead); }
    });
    if (out !== dead) return out;
    dbPromise = null;
    try { d.close(); } catch { /* i tak nieczynna */ }
  }
  return empty;
}

export const cacheGet = (key, ms = 4000) => readDb(ms, undefined, (d, done) => {
  const req = d.transaction("months").objectStore("months").get(key);
  req.onsuccess = () => done(req.result);
  req.onerror = () => done(undefined);
});

// Wiele zapisów naraz w jednej transakcji (historia gracza to często kilkadziesiąt miesięcy).
const cacheGetMany = (keys) => readDb(10000, [], (d, done) => {
  const out = new Array(keys.length), tx = d.transaction("months"), st = tx.objectStore("months");
    keys.forEach((k, i) => { const req = st.get(k); req.onsuccess = () => { out[i] = req.result; }; });
    tx.oncomplete = () => done(out);
    tx.onerror = tx.onabort = () => done(out);
});

export async function cacheSet(key, value) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction("months", "readwrite").objectStore("months").put(value, key);
  } catch { dbPromise = null; /* zamknięta baza albo brak miejsca: następnym razem otwieramy od nowa */ }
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

// Zapytanie bez odpowiedzi (słaby zasięg, telefon uśpiony w trakcie) przerywamy, inaczej blokowałoby wszystkie następne.
const LIMIT_MS = 10000, MONTH_LIMIT_MS = 45000;
function limited(init, ms) {
  if (!ms) return init;
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms).unref?.();
  return { ...init, signal: stop.signal };
}

async function get(url, init = {}, ms = 0) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetch(url, limited(init, ms));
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
// Wcześniejsze zapytanie (warmLatest) jest zużywane raz i tylko, gdy jest świeże.
const WARM_MS = 10000, warm = new Map();
const warmKey = (url, user) => `${url}|${user.toLowerCase()}`;
function openMonth(url, user) {
  const k = warmKey(url, user), w = warm.get(k);
  warm.delete(k);
  return w && Date.now() - w.at < WARM_MS ? w.req : loadOpenMonth(url, user);
}
// Pyta o bieżący miesiąc od razu, zanim wczyta się historia z pamięci: nowa partia jest wtedy szybciej na ekranie.
function warmLatest(user) {
  for (const url of openMonths(user)) {
    const k = warmKey(url, user), w = warm.get(k);
    if (w && Date.now() - w.at < WARM_MS) continue;
    const req = loadOpenMonth(url, user);
    req.catch(() => warm.delete(k)); // błąd: właściwe pobieranie spróbuje samo
    warm.set(k, { at: Date.now(), req });
  }
}

async function loadOpenMonth(url, user) {
  const key = `cur|${url}|${user.toLowerCase()}`;
  const [old, now] = await Promise.all([cacheGet(key, 1500), chesscomMonth(url, user, true)]); // sieć nie czeka na pamięć
  const rows = joinGames(old, now);
  if (rows.length) cacheSet(key, rows);
  return rows;
}

// Bieżący miesiąc Chess.com oddaje z kopii na serwerze pośrednim (Cloudflare), która bywa starsza o kilka minut, a „no-cache”
// tylko porównuje się z tą kopią. Znacznik czasu w adresie omija ją; zmienia się co 5 s, żeby nie pytać na próżno.
const FRESH_MS = 5000;
const freshUrl = (url, t) => `${url}?t=${t || Math.floor(Date.now() / FRESH_MS)}`;

async function chesscomMonth(url, user, fresh = false, t = 0) {
  const res = await get(fresh ? freshUrl(url, t) : url, fresh ? { cache: "no-store" } : {}, fresh ? LIMIT_MS : MONTH_LIMIT_MS);
  if (fresh && res.status === 404) return []; // w tym miesiącu nie ma jeszcze żadnej partii
  if (!res.ok) throw new ApiError(`Chess.com zwrócił błąd ${res.status} dla archiwum ${url.split("/").slice(-2).join("/")}.`);
  const data = await res.json().catch(() => { throw new ApiError("Połączenie przerwane. Spróbuj ponownie."); });
  const account = `${user} (C)`;
  return (data.games || []).map((g) => parseChesscomGame(g, user, account)).filter(Boolean).map((g) => { g.timesOk = 1; return g; });
}

// onLatest(partie): same otwarte miesiące, gdy tylko przyjdą. onFirst({ profile, games }): najnowsze partie nowego
// gracza, zanim pobierze się reszta historii. stop(): true przerywa pobieranie (wybrano innego gracza).
async function fetchChesscom(user, onProgress, { onLatest, onFirst, stop } = {}) {
  const base = `${CC}${encodeURIComponent(user.toLowerCase())}`;
  // Otwarte miesiące pobieramy od razu, równolegle z profilem i listą archiwów: ta lista odświeża się rzadko
  // i na początku miesiąca może jeszcze nie znać nowego.
  const open = openMonths(user), live = new Map(open.map((u) => [monthOf(u), openMonth(u, user)]));
  for (const m of live.values()) m.catch(() => {}); // błąd zgłosi się niżej, przy czekaniu na miesiąc
  if (onLatest) Promise.all(live.values()).then((r) => onLatest(finish({ games: r.flat() }).games), () => {});
  const listReq = get(`${base}/games/archives`, { cache: "no-cache" }, LIMIT_MS);
  listReq.catch(() => {});
  const p = await get(base, {}, LIMIT_MS);
  if (p.status === 404 || p.status === 410) throw new PlayerNotFound(user);
  if (!p.ok) throw new ApiError(`Chess.com zwrócił błąd ${p.status}.`);
  const profile = await p.json();
  const a = await listReq;
  if (!a.ok) throw new ApiError(`Chess.com zwrócił błąd ${a.status} (lista archiwów).`);
  const archives = (await a.json()).archives || [];

  for (const u of open) if (!archives.some((x) => monthOf(x) === monthOf(u)) && (await live.get(monthOf(u))).length) archives.push(u);
  const prof = { avatar: profile.avatar || "", name: profile.username || user };
  const months = new Array(archives.length);
  let next = archives.length - 1, done = 0, shown = !onFirst; // od najnowszych: one są potrzebne pierwsze

  function showFirst() {
    if (shown || done === archives.length) return; // komplet i tak zaraz wróci
    const newest = [];
    for (let i = archives.length - 1; i >= 0 && months[i]; i--) newest.push(...months[i]); // bez dziur: ostatnia partia ma być naprawdę ostatnia
    const { games } = finish({ games: newest });
    if (games.length) { shown = true; onFirst({ profile: prof, games }); }
  }

  async function worker() {
    while (next >= 0) {
      if (stop?.()) throw new ApiError("Pobieranie przerwane.");
      const i = next--;
      const url = archives[i];
      const key = `${url}|${user.toLowerCase()}`;
      let rows = live.has(monthOf(url)) ? await live.get(monthOf(url)) : await cacheGet(key);
      if (!rows) {
        rows = await chesscomMonth(url, user);
        cacheSet(key, rows);
      } else if (live.has(monthOf(url))) cacheSet(`cur|${key}`, rows);
      else if (fixTimes(rows)) cacheSet(key, rows); // starszy zapis: poprawiamy raz, nie przy każdym wejściu
      months[i] = rows;
      onProgress?.(++done, archives.length, `Chess.com: archiwum ${done}/${archives.length}`);
      showFirst();
    }
  }
  await Promise.all(Array.from({ length: CHESSCOM_WORKERS }, worker));
  cacheSet(`cc|${user.toLowerCase()}`, { profile: prof, archives, fetchedAt: Date.now() });
  return { profile: prof, games: months.flat() };
}

// Przycisk „Odśwież”: prosto z Chess.com, bez pamięci telefonu i bez czekania na inne zapytania. Oddaje partie z otwartych
// miesięcy i czas ostatniej partii rankingowej ze statystyk (te bywają nowsze niż lista partii).
export async function checkNow(user) {
  user = user.trim();
  const t = Date.now();
  const last = get(`${CC}${encodeURIComponent(user.toLowerCase())}/stats?t=${t}`, { cache: "no-store" }, LIMIT_MS)
    .then((r) => r.json()).then((s) => Math.max(0, ...["chess_rapid", "chess_blitz", "chess_bullet"].map((k) => s[k]?.last?.date || 0))).catch(() => 0);
  const rows = (await Promise.all(openMonths(user).map((u) => chesscomMonth(u, user, true, t)))).flat();
  return { games: finish({ games: rows }).games, last: await last };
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
  const rows = await cacheGetMany(meta.archives.flatMap((url) => [`${url}|${u}`, `cur|${url}|${u}`]));
  const months = meta.archives.map((_, i) => rows[2 * i] || rows[2 * i + 1]);
  if (months.some((m) => !m)) return null;
  return { profile: meta.profile, games: months.flat(), fetchedAt: meta.fetchedAt };
}

async function cachedLichess(user) {
  const c = await cacheGet(`lichess|${user.toLowerCase()}`);
  if (!c?.profile || !c.games) return null;
  return { profile: c.profile, games: c.games, fetchedAt: c.fetchedAt };
}

// keep: wynik czeka na następne wywołanie dla tego gracza (start aplikacji sprawdza pamięć, a zaraz potem ją wczytuje).
const kept = new Map();
export function cachedPlayer(user, platform, keep = false) {
  const k = `${platform}|${user.trim().toLowerCase()}`, ready = kept.get(k);
  kept.delete(k);
  const out = ready || readPlayer(user.trim(), platform);
  if (keep) kept.set(k, out);
  return out;
}

async function readPlayer(user, platform) {
  if (platform !== "Lichess") warmLatest(user);
  try {
    const out = platform === "Lichess" ? await cachedLichess(user) : await cachedChesscom(user);
    return out && out.games.length ? finish(out) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- API publiczne
// Miesiące Chess.com zapisane dawniej mają czasy ruchów bez dodatku: liczymy je z PGN i oznaczamy (timesOk).
function fixTimes(games) {
  let changed = false;
  for (const g of games) {
    if (g.platform !== "Chess.com" || g.timesOk) continue;
    if (incFromPgn(g.pgn)) g.moveTimes = moveTimesFromPgn(g.pgn, g.color === "w");
    g.timesOk = 1; changed = true;
  }
  return changed;
}

function finish(out) {
  fixTimes(out.games);
  out.games = out.games.filter((g) => MODES.includes(g.mode)).sort((a, b) => a.endTs - b.endTs);
  return out;
}

export async function fetchPlayer(user, platform, onProgress, early = {}) {
  user = user.trim();
  return finish(platform === "Lichess" ? await fetchLichess(user, onProgress) : await fetchChesscom(user, onProgress, early));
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
