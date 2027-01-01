// Serwer ChessStats na Cloudflare Workers: wydaje stronę z docs/, sprawdza kod dostępu i nie oddaje płatnych modułów bez niego.
// Baza D1: schemat w schemat.sql. Kody dostępu robi `node serwer/kod.mjs`. W bazie są tylko skróty kodów i sesji.
// BLOKADA = "1" włącza próbkę i płatny dostęp; bez niej wszystko jest otwarte, jak na GitHub Pages.

// Moduły wydawane tylko z opłaconym dostępem. Bez niego idzie zaślepka z tymi samymi nazwami, więc reszta aplikacji działa.
export const PAID = ["tab-stats", "tab-insights", "tab-openings", "tab-compare", "opening-trainer", "duelview", "learn", "lines", "plan", "insights", "self", "focus"];
const DEVICES = 3; // tyle urządzeń naraz; kolejne wylogowuje najdawniej używane
const DAY = 86400000, YEAR = 365 * DAY;
const NICK_DAYS = 30; // tyle musi minąć do zmiany nicku, jak w access.js
const COOKIE = "__Host-sesja";

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
// Kod można wpisać z myślnikami, spacjami i małymi literami.
export const cleanCode = (code) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const stub = (source) => [...source.matchAll(/^export\s+(?:async\s+)?(?:const|let|var|class|function\*?)\s+([\w$]+)/gm)]
  .map(([, n]) => `export function ${n}() { return []; }`).join("\n") + "\n";

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const cookieOf = (req) => (req.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`))?.[1] || "";
const setCookie = (v, age) => `${COOKIE}=${v}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;

// Dostęp osoby, która pyta: { id, until } (koniec w ms, 0 = bez dostępu). Awaria bazy zamyka płatne części, próbka działa dalej.
const NOBODY = { id: 0, until: 0 };
const who = (req, env, now) => session(req, env, now).catch((e) => { console.error(e); return NOBODY; });
async function session(req, env, now) {
  const token = cookieOf(req);
  if (!token) return NOBODY;
  const row = await env.DB.prepare("SELECT s.id, s.seen, s.dostep, d.until, d.blocked FROM sesje s JOIN dostepy d ON d.id = s.dostep WHERE s.id = ?").bind(await sha(token)).first();
  if (!row || row.blocked) return NOBODY;
  if (now - row.seen > DAY) await env.DB.prepare("UPDATE sesje SET seen = ? WHERE id = ?").bind(now, row.id).run();
  return { id: row.dostep, until: row.until };
}

// { serwis: [nick, od kiedy] }; nick ma tylko litery, cyfry, _ i -, więc można go wpisać wprost do strony.
async function nicksOf(env, id) {
  const { results } = await env.DB.prepare("SELECT site, nick, since FROM nicki WHERE dostep = ?").bind(id).all();
  return Object.fromEntries(results.map((r) => [r.site, [r.nick, r.since]]));
}
async function setNick(req, env, now) {
  const { id, until } = await session(req, env, now);
  if (until <= now) return json({ error: "Zaloguj się ponownie." }, 401);
  const body = await req.json().catch(() => ({})), nick = String(body.nick ?? "").trim().toLowerCase(), site = body.site;
  if (!["Chess.com", "Lichess"].includes(site) || !/^[a-z0-9_-]{2,30}$/.test(nick)) return json({ error: "Ten nick jest nieprawidłowy." }, 400);
  await env.DB.prepare("INSERT INTO nicki (dostep, site, nick, since) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (dostep, site) DO UPDATE SET nick = ?3, since = ?4 WHERE nick <> ?3 AND since <= ?5")
    .bind(id, site, nick, now, now - NICK_DAYS * DAY).run();
  const nicks = await nicksOf(env, id);
  return nicks[site][0] === nick ? json({ nicks }) : json({ error: "Nick można zmienić raz na 30 dni." }, 409);
}

// Próbka: { nick, site } pyta, która partia nią jest; z `game` zajmuje ją, o ile nick jeszcze żadnej nie ma.
const GAME = /^https:\/\/(www\.chess\.com\/game\/(live|daily)\/\d+|lichess\.org\/\w{8,12})$/;
async function sample(req, env, now) {
  const body = await req.json().catch(() => ({})), nick = String(body.nick ?? "").trim().toLowerCase(), site = body.site, game = String(body.game ?? "");
  if (!["Chess.com", "Lichess"].includes(site) || !/^[a-z0-9_-]{2,30}$/.test(nick) || (game && !GAME.test(game))) return json({ error: "Nieprawidłowe dane." }, 400);
  if (game) {
    await env.DB.prepare("INSERT INTO probki (site, nick, game, created) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (site, nick) DO UPDATE SET game = ?3, created = ?4 WHERE created < ?5")
      .bind(site, nick, game, now, now - YEAR).run();
  }
  const row = await env.DB.prepare("SELECT game FROM probki WHERE site = ? AND nick = ? AND created >= ?").bind(site, nick, now - YEAR).first();
  return json({ game: row?.game || "" });
}

async function login(req, env, now) {
  const { code } = await req.json().catch(() => ({}));
  const clean = cleanCode(code);
  const d = clean.length === 16 ? await env.DB.prepare("SELECT id, until, blocked FROM dostepy WHERE code = ?").bind(await sha(clean)).first() : null;
  if (!d) return json({ error: "Nie ma takiego kodu. Sprawdź, czy jest przepisany w całości." }, 401);
  if (d.blocked) return json({ error: "Ten kod jest zablokowany. Napisz do nas." }, 403);
  if (d.until <= now) return json({ error: "Dostęp z tego kodu już się skończył." }, 403);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sesje WHERE id = ?").bind(await sha(cookieOf(req))), // ponowne logowanie na tym samym urządzeniu
    env.DB.prepare("INSERT INTO sesje (id, dostep, created, seen) VALUES (?, ?, ?, ?)").bind(await sha(token), d.id, now, now),
    env.DB.prepare("DELETE FROM sesje WHERE dostep = ?1 AND id NOT IN (SELECT id FROM sesje WHERE dostep = ?1 ORDER BY seen DESC, rowid DESC LIMIT ?2)").bind(d.id, DEVICES),
  ]);
  return json({ until: d.until }, 200, { "Set-Cookie": setCookie(token, YEAR / 1000) });
}

async function logout(req, env) {
  const token = cookieOf(req);
  if (token) await env.DB.prepare("DELETE FROM sesje WHERE id = ?").bind(await sha(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": setCookie("", 0) });
}

// Odpowiedź zależna od dostępu: nie wolno jej zapamiętać po drodze.
function personal(res, body, type) {
  const h = new Headers(res.headers);
  for (const k of ["ETag", "Last-Modified", "Content-Length", "Content-Encoding"]) h.delete(k);
  h.set("Cache-Control", "private, no-store");
  h.set("Content-Type", type);
  h.set("Cross-Origin-Opener-Policy", "same-origin"); // jak w sw.js: wielowątkowy silnik
  h.set("Cross-Origin-Embedder-Policy", "credentialless");
  return new Response(body, { status: res.status, headers: h });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), now = Date.now(), lock = env.BLOKADA === "1";
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return new Response("Zły adres", { status: 400 }); }
    if (path.startsWith("/api/")) {
      // Tylko własna strona: inna witryna nie zaloguje ani nie wyloguje nikogo za jego plecami.
      if (req.method !== "POST" || req.headers.get("Origin") !== url.origin) return json({ error: "Niedozwolone" }, 403);
      if (path === "/api/login") return login(req, env, now);
      if (path === "/api/sample") return sample(req, env, now);
      if (path === "/api/nick") return setNick(req, env, now);
      if (path === "/api/logout") return logout(req, env);
      return json({ error: "Nie ma takiego adresu" }, 404);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Niedozwolone", { status: 405 });
    // Bez nagłówków warunkowych: odpowiedź 304 nie miałaby treści do przerobienia.
    const asset = (p) => env.ASSETS.fetch(new Request(new URL(p, url.origin)));
    if (path === "/" || path === "/index.html") {
      const { id, until } = lock ? await who(req, env, now) : NOBODY;
      const nicks = until > now ? await nicksOf(env, id).catch(() => ({})) : {};
      const res = await asset("/index.html");
      const meta = lock ? `<meta name="dostep" content='${JSON.stringify({ until, nicks })}'>` : "";
      return personal(res, (await res.text()).replace("<head>", `<head>${meta}`), "text/html; charset=utf-8");
    }
    const mod = path.match(/^\/js\/([\w-]+)\.js$/)?.[1];
    if (lock && PAID.includes(mod)) {
      const res = await asset(`/js/${mod}.js`), { until } = await who(req, env, now);
      return personal(res, until > now ? res.body : stub(await res.text()), "text/javascript; charset=utf-8");
    }
    return env.ASSETS.fetch(req);
  },
};
