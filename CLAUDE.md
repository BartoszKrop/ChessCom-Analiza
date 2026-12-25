# ChessStats: instrukcja dla Claude

Statyczna strona w `docs/` (HTML + moduły JS, bez frameworka i bez budowania), GitHub Pages serwuje `main` / `docs`. Interfejs, komentarze, commity i PR-y są po polsku.

## Oszczędzaj tokeny

- **Nie otwieraj ani nie przeszukuj** `docs/vendor/`, `docs/js/lines.js`, `docs/js/book.js` (ponad 12 MB, wygenerowane, jedna linia ma setki KB). Szukaj tak: `grep -rn "tekst" docs/js docs/css --include=*.js --include=*.css --exclude=lines.js --exclude=book.js | cut -c1-200`.
- Nie czytaj dużych plików w całości. Najpierw `grep -n "^\(export \)\?\(async \)\?function" PLIK`, potem `sed -n 'od,dop' PLIK`.
- Gdy zmieniasz układ plików, popraw mapę poniżej w tym samym PR.

## Gdzie co jest (`docs/js/`)

| Plik | Co robi |
|---|---|
| `app.js` | stan, filtry, wszystkie zakładki, podgląd analizy (`sfViewer`), start strony |
| `api.js` | pobieranie z Chess.com i Lichess, IndexedDB (`cacheGet`, `cacheSet`) |
| `parse.js`, `stats.js`, `math.js`, `noise.js` | wspólny format partii, statystyki, wzory, test przypadku |
| `engine.js` | Stockfish w workerze, ocena ruchów, motywy, zapis analiz |
| `rules.js` | klucz zapisu analiz i wersja zasad `RULES` |
| `board.js`, `marks.js` | rysowanie szachownicy, znaczki ocen (zestaw klasyczny i „Autorski”) |
| `trainer.js`, `progress.js` | zadania na pełnym ekranie, powtórki |
| `insights.js`, `focus.js`, `deep.js` | wzorce błędów, „Co teraz poprawić”, ślepe plamy i rachunek za ranking |
| `learn.js`, `plan.js` | dane do nauki debiutu, plan na rywala |
| `duel.js`, `duelview.js` | pojedynek: obliczenia i widok |
| `i18n.js`, `install.js`, `polish.js`, `awake.js`, `nozoom.js`, `backup.js` | tłumaczenia debiutów, instalacja, animacje i gesty, wygaszanie ekranu, blokada przybliżania, kopia zapasowa |

Obliczenia trzymaj w osobnych modułach bez DOM, z testem w `tests/js/`. Style: `docs/css/style.css`, części oznaczone komentarzami `/* ... */`; bierki w `pieces.css`.

## Każda zmiana w `docs/`

1. `node tools/bump.mjs` podnosi wersję (`index.html`, `sw.js`, mapa importów). Nie wpisuj `?v=` w importach. Nowy plik w `docs/js` też wymaga tego polecenia. Przy konflikcie w tych liniach weź wersję z `main` i uruchom je ponownie.
2. `node --test tests/js/*.test.mjs` (to samo sprawdza CI).
3. `node tests/browser/smoke.mjs` przechodzi po wszystkich widokach na zmyślonych partiach, ok. 1–2 min. Opcje: `--shots /tmp/zrzuty`, `--desktop`, `--theme own`. Nowy widok dopisz do listy kroków.

## Pułapki

- Klucz zapisanych analiz `sf|v22|…` jest stały. Po zmianie zasad oceny ruchów podnieś tylko `RULES` w `rules.js`: etykiety przeliczą się same.
- `checkVersion()` szuka w `index.html` tekstu `app.js?v=LICZBA`, nie zmieniaj tego zapisu.
- Pola tekstowe na telefonie muszą mieć co najmniej 16px, inaczej iPhone przybliża ekran.
- Próg telefonu to 760px, w CSS i w JS (`bottomNav`).
- Motyw „Autorski” (`[data-theme="own"]`) nie może używać nazw ani kolorów Chess.com.
