# ChessStats

**Moje projekty:** [Mountained](https://mountained.pl) · [ChessStats (Chess.com)](https://bartoszkrop.github.io/ChessCom-Analiza/) · [SpotiStats (Spotify)](https://bartoszkrop.github.io/SpotiStats2.0/)

Statystyki partii z Chess.com i Lichess: ranking, skuteczność wg godzin/dni/długości partii, tempo ruchów, serie, wnioski (sesje, siła rywala, rywale, podsumowanie miesiąca), drzewko debiutów z nauką wybranego debiutu, porównanie graczy i pojedynek 1 na 1 (bilans, kto lepszy, zmiany w czasie).

## Strona (`docs/`)

Statyczna strona (HTML + JS + Plotly), dane pobierane prosto z przeglądarki z publicznych API.
Zakończone miesiące Chess.com i partie Lichess zapisują się w IndexedDB, więc kolejne wejścia pobierają tylko nowe partie.

- Włączenie: **Settings → Pages → Deploy from a branch → `main` / `/docs`**.
- Link z nickiem od razu uruchamia analizę: `.../?user=NICK&platform=Chess.com` (albo `Lichess`).
- `?latest=1` (np. `.../?user=NICK&latest=1`) otwiera od razu analizę ostatniej partii.
- Powiadomienia na telefon po zakończonej partii: workflow `.github/workflows/notify.yml` (cron co ~5 min → ntfy.sh). Powiadomienie zawiera celność i najważniejszy błąd (Stockfish w Node, `.github/scripts/engine-node.mjs`). Wymaga sekretu repozytorium `NTFY_TOPIC` i aplikacji ntfy na telefonie z subskrypcją tego tematu; opcjonalnie zmienna `CHESS_USER`.
- Lokalnie: `python3 -m http.server -d docs` i otwórz http://localhost:8000.
- Testy: `node --test tests/js/*.test.mjs`.

## Biblioteki w `docs/vendor/`

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) 18 lite single-threaded (GPLv3, `vendor/stockfish/Copying.txt`): analiza partii w przeglądarce.
- Bierki cburnett (Colin M.L. Burnett, CC BY-SA 3.0) w `css/pieces.css`, z pakietu @lichess-org/chessground.
- [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 (BSD-2, `vendor/chess.js.LICENSE`): odtwarzanie ruchów z PGN.

## Licencje

Kod projektu: wszystkie prawa zastrzeżone (`LICENSE`). Składniki zewnętrzne i prywatność: `docs/licencje.html`, `docs/prywatnosc.html`.

## Motyw „Drewno”

Klonowy blat, zegar szachowy z orzecha i drewniana plansza (`docs/css/wood.css`). Bierki cburnett są przemalowane (CC BY-SA 3.0), tekstury i czcionka cyfr zegara powstały dla tego projektu (`docs/css/wood/`).

## Motyw „Autorski”

Wygląd bez elementów kojarzonych z Chess.com: własne znaczki i nazwy ocen (`docs/js/marks.js`), kolory i szachownica (`[data-theme="own"]` w `docs/css/style.css`). Pozostałe motywy używają zestawu klasycznego.
