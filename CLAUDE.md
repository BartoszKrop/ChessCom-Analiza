# ChessStats: instrukcja dla Claude

Statyczna strona w `docs/` (HTML + moduły JS, bez frameworka i bez budowania), GitHub Pages serwuje `main` / `docs`. Interfejs, komentarze, commity i PR-y są po polsku.

## Oszczędzaj tokeny

- **Nie otwieraj ani nie przeszukuj** `docs/vendor/`, `docs/js/lines.js`, `docs/js/book.js` (ponad 12 MB, wygenerowane, jedna linia ma setki KB). Szukaj tak: `grep -rn "tekst" docs/js docs/css --include=*.js --include=*.css --exclude=lines.js --exclude=book.js | cut -c1-200`.
- Nie czytaj dużych plików w całości. Najpierw `grep -n "^\(export \)\?\(async \)\?function" PLIK`, potem `sed -n 'od,dop' PLIK`.
- Gdy zmieniasz układ plików, popraw mapę poniżej w tym samym PR.

## Gdzie co jest (`docs/js/`)

| Plik | Co robi |
|---|---|
| `app.js` | tylko start strony: przyciski, service worker, wykrywanie nowej wersji, adres `?user=`; nie importuj go z innych modułów |
| `ui.js`, `charts.js` | `state`, `store`, ikony, `table`, `metric`; Plotly, paski, ranking |
| `session.js`, `watch.js` | wczytanie gracza i rywala, `sync`, czekanie na nową partię (`watchNew`), ostatnio wyszukiwani, filtry; odstępy między próbami |
| `shell.js` | nagłówek, zakładki, `renderTab`, `switchTab`, motyw |
| `tab-analysis.js` | zakładka „Analiza”: lista partii |
| `analysis.js`, `viewer.js` | uruchomienie analizy partii, znaczki i opisy ruchów; podgląd i pełna analiza (`sfViewer`) |
| `batch.js`, `training.js` | analiza wielu partii i wzorce; serie zadań z własnych błędów |
| `tab-insights.js`, `tab-stats.js` | zakładki „Wnioski” i „Statystyki” (Ogólne, Historia, Czas) |
| `tab-openings.js`, `opening-trainer.js` | zakładka „Debiuty” i drzewko; nauka debiutu (`learnBox`) |
| `tab-compare.js` | zakładki porównania z rywalem |
| `recap.js`, `recap-data.js` | arkusz podsumowania po analizie (celność, liczniki ocen, przełom); obliczenia z testem |
| `game-story.js`, `self.js` | partia w trzech zdaniach, gdzie uciekł czas, pozycje do „Zgadnij ruch” (film: `replay.js` z `quiz`); „Ty kontra Ty” sprzed kilku miesięcy (oba z testem) |
| `share.js`, `share-card.js` | link do jednej partii i ruchu (krótki po numerze albo cała partia w linku), z testem; obrazek z wynikiem |
| `punish.js`, `knight.js`, `loader.js` | skutek błędu (mat, strata), kara i atak rywala w zadaniach (`punishShow`, `threat`) i droga skoczka, z testem; okno pobierania partii ze skoczkiem |
| `guide.js`, `tips.js` | poradnik „Co znaczą znaczki” (sam przy pierwszej analizie) i legenda w czasie liczenia; dymki ze wskazówkami przy pierwszym wejściu (lista miejsc w `TIPS`) |
| `habits.js`, `habits-view.js` | powtarzające się błędy: grupy, mapa pól, okoliczności, ciąg do błędu, seria bez błędu (z testem); ich widok w „Twojej grze” i arkusz jednego błędu |
| `opp-sheet.js` | arkusz z bilansem po dotknięciu nicku rywala |
| `player.js` | plansza z animacjami (ruch, bicie, szach, mat, znaczki) dla ekranu startowego i filmu z partii |
| `replay.js`, `replay-data.js` | „Obejrzyj partię”: film z przeanalizowanej partii; tempo i zegary z testem |
| `share-sheet.js` | okno „Udostępnij”: link do filmu, film jako plik, link do analizy |
| `film.js`, `mp4.js` | film z partii jako plik MP4: klatki na płótnie, kodowanie WebCodecs, zapis pliku (z testem). Animacje rysuje osobno od `player.js`, więc zmiany w wyglądzie powtórz w obu |
| `show.js`, `show-data.js`, `show-games.js` | żywa partia na ekranie startowym; ustawienie figur z testem; fragmenty partii (wygenerowane: dopisz partię w `tools/partie-start.json` i uruchom `node tools/partie-start.mjs`) |
| `offer-data.js`, `offer.js` | sprzedaż: dane sprzedawcy, ceny i włącznik (z testem); wstawia je na `oferta.html`, `regulamin.html` i `prywatnosc.html` |
| `access.js`, `access-view.js` | wersje dostępu (testowa, próbka, pełna): zasady z testem; znaczek przy nicku, arkusz porównania, zablokowane zakładki. Podgląd: `?wersja=probka` albo `?wersja=pelna`, wyjście `?wersja=`. Gdy stronę wydaje serwer (znacznik `dostep` w `index.html`), wersja zależy od zalogowania kodem |
| `layers.js` | pełne okna jako kroki historii („wstecz” zamyka okno) |
| `backup-ui.js` | kopia zapasowa w stopce |
| `api.js` | pobieranie z Chess.com i Lichess, IndexedDB (`cacheGet`, `cacheSet`) |
| `parse.js`, `stats.js`, `math.js`, `noise.js` | wspólny format partii, statystyki, wzory, test przypadku |
| `engine.js` | Stockfish w workerze, ocena ruchów, motywy, zapis analiz |
| `rules.js` | klucz zapisu analiz i wersja zasad `RULES` |
| `board.js`, `marks.js` | rysowanie szachownicy, znaczki ocen (zestaw klasyczny, „Autorski” i „Drewno”) |
| `trainer.js`, `progress.js` | zadania na pełnym ekranie, kara za zły ruch i „Kontynuuj pozycję” (gra na próbę), powtórki |
| `verify.js` | sprawdzanie błędów w tle głębszą analizą, zanim trafią do ćwiczeń (z testem) |
| `insights.js`, `focus.js`, `deep.js` | wzorce błędów, „Co teraz poprawić”, ślepe plamy i rachunek za ranking |
| `learn.js`, `plan.js` | dane do nauki debiutu, plan na rywala |
| `duel.js`, `duelview.js` | pojedynek: obliczenia i widok |
| `i18n.js`, `install.js`, `polish.js`, `awake.js`, `nozoom.js`, `backup.js` | tłumaczenia debiutów, instalacja, animacje i gesty, wygaszanie ekranu, blokada przybliżania, kopia zapasowa |

Zmienne ustawiane z kilku plików trzymaj w `state` (`ui.js`), bo zaimportowanej zmiennej nie da się nadpisać. Pliki widoków importują się nawzajem, więc na ich najwyższym poziomie nie wywołuj funkcji z innych plików widoków. Obliczenia trzymaj w osobnych modułach bez DOM, z testem w `tests/js/`. Style: `docs/css/style.css`, części oznaczone komentarzami `/* ... */`; bierki w `pieces.css`; motyw „Autorski” („Blankiet”) w całości w `own.css`, a motyw „Drewno” w `wood.css` (tekstury i czcionka cyfr zegara w `docs/css/wood/`); oba wczytywane na końcu. Odcienie drewna z Ustawień (`data-wood` na `<html>`) są w `odcienie.css`: wygenerowane razem z teksturami przez `python3 tools/odcienie.py` z kolorów miodu zapisanych w tym skrypcie. Domyślny odcień to karmel (kolory w `wood.css`): góra, ramy, tło i karty mają być blisko siebie w jasności, bez prawie czarnych pasków. Lista wyboru: `SHADES` w `shell.js`. Klawisze (`--klawisz`) mają barwę jasnego pola planszy, krawędź (`--kant`) ciemnego: nie wracaj do cytrynowej żółci ani ciemnych klawiszy.

Serwer na Cloudflare (`wrangler.jsonc`, `serwer/`, test `tests/js/serwer.test.mjs`): `worker.js` loguje kodem i bez opłaconego dostępu oddaje zaślepki modułów z listy `PAID`, `schemat.sql` to baza D1, `node serwer/kod.mjs 30 "opis"` robi kod na 30 dni. Nowy moduł tylko dla płacących dopisz do `PAID`; jego eksporty muszą być zapisane jako `export function` albo `export const`. Blokadę włącza `BLOKADA` w `wrangler.jsonc`. Logowanie w przeglądarce sprawdza `tests/browser/dostep.mjs` (lokalnie albo na żywym adresie). Działa pod https://chessstats.krop-bartosz.workers.dev i nie odświeża się samo po scaleniu: wgranie opisuje `serwer/wgraj.py`.

Ikonę aplikacji rysuje `node tools/ikona.mjs`.

Pozostałe projekty ekranu startowego („Zegar szachowy”, „Zagadka na start”) leżą w `projekty/ekran-startowy/`, poza stroną.

## Każda zmiana w `docs/`

1. `node tools/bump.mjs` podnosi wersję (`index.html`, `sw.js`, mapa importów). Nie wpisuj `?v=` w importach. Nowy plik w `docs/js` też wymaga tego polecenia. Przy konflikcie w tych liniach weź wersję z `main` i uruchom je ponownie.
2. `node --test tests/js/*.test.mjs` (to samo sprawdza CI).
3. `node tests/browser/smoke.mjs` przechodzi po wszystkich widokach na zmyślonych partiach, ok. 1–2 min. Opcje: `--shots /tmp/zrzuty`, `--desktop`, `--narrow` (mały telefon i długie nicki), `--theme own`, `--theme wood`. Nowy widok dopisz do listy kroków.

## Pułapki

- Klucz zapisanych analiz `sf|v22|…` jest stały. Po zmianie zasad oceny ruchów podnieś tylko `RULES` w `rules.js`: etykiety przeliczą się same. Przeliczają się wtedy wszystkie zapisy, w głównym wątku i na telefonie: `buildResult` musi zostać szybki (ok. 60 ms na partię na komputerze).
- `checkVersion()` szuka w `index.html` tekstu `app.js?v=LICZBA`, nie zmieniaj tego zapisu.
- Pola tekstowe na telefonie muszą mieć co najmniej 16px, inaczej iPhone przybliża ekran.
- Próg telefonu to 760px, w CSS i w JS (`bottomNav`).
- W motywie „Drewno” plansza (`.bd`) ma ramę z `border`: położenie na planszy licz od `clientLeft` i `clientWidth`.
- Domyślny motyw to „Drewno”. Motyw „Chess.com” zostaje dla przyszłej wersji admina: nie usuwaj go bez polecenia.
- `og:image` w `index.html` ma pełny adres: po zmianie domeny trzeba go poprawić.
- Teksty prawne to `docs/licencje.html` i `docs/prywatnosc.html` (style w `css/doc.css`). Strona sprzedażowa `docs/oferta.html` (`css/oferta.css`, zrzuty w `img/oferta/`) i `docs/regulamin.html` nie są podlinkowane w aplikacji i mają `noindex`, dopóki sprzedaż nie ruszy. Obietnice z oferty i regulaminu muszą się zgadzać. Informacja o opóźnieniu partii z Chess.com ma zostać widoczna przed zakupem. Nowa biblioteka albo nowy zewnętrzny serwis: dopisz je tam.
- Motywy „Autorski” (`[data-theme="own"]`) i „Drewno” (`[data-theme="wood"]`) nie mogą używać nazw ani kolorów Chess.com.
