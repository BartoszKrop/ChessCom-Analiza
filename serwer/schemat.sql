-- Baza D1 „chessstats”. Kody i sesje są zapisane jako skróty SHA-256, więc z bazy nie da się nimi zalogować.
CREATE TABLE IF NOT EXISTS dostepy (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,          -- skrót kodu dostępu
  email TEXT,                         -- kupujący; puste przy kodach wydanych ręcznie
  note TEXT,
  until INTEGER NOT NULL,             -- koniec dostępu, ms
  blocked INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sesje (
  id TEXT PRIMARY KEY,                -- skrót ciasteczka
  dostep INTEGER NOT NULL REFERENCES dostepy(id),
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sesje_dostep ON sesje (dostep, seen);
-- Darmowa próbka: pierwsza partia otwarta dla nicku zostaje nią na rok, także na innych urządzeniach.
CREATE TABLE IF NOT EXISTS probki (
  site TEXT NOT NULL,
  nick TEXT NOT NULL,                 -- małymi literami
  game TEXT NOT NULL,                 -- adres partii w serwisie
  created INTEGER NOT NULL,
  PRIMARY KEY (site, nick)
);
-- Nick, którego partie obejmuje dostęp: jeden na serwis.
CREATE TABLE IF NOT EXISTS nicki (
  dostep INTEGER NOT NULL REFERENCES dostepy(id),
  site TEXT NOT NULL,                 -- Chess.com albo Lichess
  nick TEXT NOT NULL,                 -- małymi literami
  since INTEGER NOT NULL,
  PRIMARY KEY (dostep, site)
);
