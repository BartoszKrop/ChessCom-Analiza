import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker, { PAID, sha, stub } from "../../serwer/worker.js";

const docs = new URL("../../docs/", import.meta.url), ORIGIN = "https://proba.example";
// D1 i pliki strony w pamięci, z tym samym interfejsem co na Cloudflare.
function setup(lock = "1") {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../../serwer/schemat.sql", import.meta.url), "utf8"));
  const prepare = (sql) => { const st = db.prepare(sql); let a = []; return { bind(...x) { a = x; return this; }, first: async () => st.get(...a) ?? null, all: async () => ({ results: st.all(...a) }), run: async () => st.run(...a) }; };
  const ASSETS = { fetch: async (r) => { try { return new Response(readFileSync(new URL(`.${new URL(r.url).pathname}`, docs))); } catch { return new Response("brak", { status: 404 }); } } };
  const env = { BLOKADA: lock, ASSETS, DB: { prepare, batch: async (l) => { for (const s of l) await s.run(); } } };
  const add = async (code, until, blocked = 0) => db.prepare("INSERT INTO dostepy (code, until, blocked, created) VALUES (?, ?, ?, 0)").run(await sha(code), until, blocked);
  const get = async (p, cookie = "") => (await worker.fetch(new Request(ORIGIN + p, { headers: { Cookie: cookie } }), env)).text();
  const post = (p, body, { origin = ORIGIN, cookie = "" } = {}) => worker.fetch(new Request(ORIGIN + p, { method: "POST", body: JSON.stringify(body), headers: { Origin: origin, Cookie: cookie } }), env);
  const enter = async (code) => (await post("/api/login", { code })).headers.get("Set-Cookie").split(";")[0];
  return { db, add, get, post, enter };
}
const CODE = "ABCDEFGHJKMNPQRS", later = Date.now() + 1e9, real = (m) => readFileSync(new URL(`js/${m}.js`, docs), "utf8");

test("bez dostępu płatne moduły są zaślepkami z tymi samymi nazwami", async () => {
  const s = setup();
  for (const m of PAID) assert.notEqual(await s.get(`/js/${m}.js`), real(m), m);
  assert.notEqual(await s.get("/js/%74ab-stats.js"), real("tab-stats")); // adres zapisany inaczej
  assert.equal(await s.get("/js/engine.js"), real("engine"));
  // Każda nazwa importowana z płatnego modułu jest w zaślepce, inaczej aplikacja by nie wstała.
  for (const f of ["shell", "tab-analysis", "analysis", "batch", "learn", "opening-trainer", "tab-compare", "tab-insights", "tab-openings"]) {
    for (const [, names, m] of real(f).matchAll(/import \{([^}]+)\} from "\.\/([\w-]+)\.js"/g)) {
      if (!PAID.includes(m)) continue;
      const out = stub(real(m));
      for (const n of names.split(",").map((x) => x.trim().split(" ")[0])) assert.ok(out.includes(`function ${n}(`), `${f}: ${n} z ${m}`);
    }
  }
});

test("kod otwiera pełny dostęp, a wylogowanie go zamyka", async () => {
  const s = setup();
  await s.add(CODE, later);
  const c = await s.enter("abcd-efgh jkmn-pqrs");
  assert.equal(await s.get("/js/tab-stats.js", c), real("tab-stats"));
  assert.match(await s.get("/", c), new RegExp(`<meta name="dostep" content='{"until":${later},"nicks":{}}'>`));
  await s.post("/api/logout", {}, { cookie: c });
  assert.notEqual(await s.get("/js/tab-stats.js", c), real("tab-stats"));
  assert.match(await s.get("/", c), /<meta name="dostep" content='{"until":0,"nicks":{}}'>/);
});

test("zły, wygasły i zablokowany kod nie wpuszcza, a cudza strona nie zaloguje", async () => {
  const s = setup();
  await s.add(CODE, Date.now() - 1);
  await s.add("BBBBBBBBBBBBBBBB", later, 1);
  for (const [code, st] of [[CODE, 403], ["BBBBBBBBBBBBBBBB", 403], ["ZZZZZZZZZZZZZZZZ", 401], ["", 401], [null, 401]]) assert.equal((await s.post("/api/login", { code })).status, st);
  await s.add("CCCCCCCCCCCCCCCC", later);
  assert.equal((await s.post("/api/login", { code: "CCCCCCCCCCCCCCCC" }, { origin: "https://inna.example" })).status, 403);
});

test("dostęp wygasa i daje się zablokować w trakcie sesji", async () => {
  const s = setup();
  await s.add(CODE, later);
  const c = await s.enter(CODE);
  s.db.exec("UPDATE dostepy SET blocked = 1");
  assert.notEqual(await s.get("/js/lines.js", c), real("lines"));
  s.db.exec("UPDATE dostepy SET blocked = 0, until = 5");
  assert.notEqual(await s.get("/js/lines.js", c), real("lines"));
});

test("jeden nick na serwis, zmiana raz na 30 dni", async () => {
  const s = setup();
  await s.add(CODE, later);
  const cookie = await s.enter(CODE), set = async (nick, site = "Chess.com", c = cookie) => (await s.post("/api/nick", { nick, site }, { cookie: c })).status;
  assert.equal(await set("Ala", "Chess.com", ""), 401);
  assert.equal(await set("Ala"), 200);
  assert.equal(await set("ala"), 200);
  assert.equal(await set("Ola"), 409);
  assert.equal(await set("Ola", "Lichess"), 200);
  assert.equal(await set("'><script>"), 400);
  assert.match(await s.get("/", cookie), /"Chess.com":\["ala",\d+\],"Lichess":\["ola",/);
  s.db.exec("UPDATE nicki SET since = 0");
  assert.equal(await set("Ola"), 200);
});

test("próbka: pierwsza partia dla nicku zostaje na rok", async () => {
  const s = setup(), a = "https://www.chess.com/game/live/1", b = "https://www.chess.com/game/live/2";
  const ask = async (game, nick = "Ala") => (await (await s.post("/api/sample", { nick, site: "Chess.com", game })).json()).game;
  assert.equal(await ask(""), "");
  assert.equal(await ask(a), a);
  assert.equal(await ask(b, "ala"), a);
  assert.equal(await ask(""), a);
  assert.equal(await ask(b, "ola"), b);
  assert.equal((await s.post("/api/sample", { nick: "ala", site: "Chess.com", game: "https://zly.example/1" })).status, 400);
  s.db.exec("UPDATE probki SET created = 0");
  assert.equal(await ask(b), b);
});

test("czwarte urządzenie wylogowuje najdawniej używane", async () => {
  const s = setup();
  await s.add(CODE, later);
  const c = [];
  for (let i = 0; i < 4; i++) c.push(await s.enter(CODE));
  const open = [];
  for (const x of c) open.push((await s.get("/js/self.js", x)) === real("self"));
  assert.deepEqual(open, [false, true, true, true]);
});

test("z wyłączoną blokadą serwer oddaje wszystko", async () => {
  const s = setup("0");
  assert.equal(await s.get("/js/tab-stats.js"), real("tab-stats"));
  assert.ok(!(await s.get("/")).includes('name="dostep"'));
});
