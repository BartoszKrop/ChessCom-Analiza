# Biznesplan ChessStats

Stan na 2 stycznia 2027. Napisany z repozytorium [ChessCom-Analiza](https://github.com/BartoszKrop/ChessCom-Analiza), nie z wyobrażenia o aplikacji. Strona działa pod adresem https://bartoszkrop.github.io/ChessCom-Analiza/. Ten plik leży w katalogu głównym repozytorium, więc nie wchodzi na publiczną stronę (Pages publikuje tylko `docs/`).

Sprzedaż jeszcze nie ruszyła. W `docs/js/offer-data.js` jest `open: false`, a ceny i dane sprzedawcy to `null`. Dopóki tak jest, aplikacja jest otwarta za darmo.

## Jednym zdaniem

ChessStats bierze Twoje partie z Chess.com i Lichess, ocenia je Stockfishem na Twoim telefonie i mówi po polsku, który błąd wraca. Płaci się za całość: podsumowanie partii, karę za błąd, zadania z własnych pozycji i obraz miesiąca. Nie za „szybszy Game Review”.

## Dla kogo

Dla osoby, która gra bullet, blitz albo rapid, ma już nick i po partii chce wiedzieć, co powtórzyła, a nie oglądać jedną strzałkę. Po polsku. Na telefonie.

Nie dla kogoś, kto chce podpowiedź w trakcie partii. To jest wprost zakazane w ofercie i tak ma zostać. Nie dla gracza korespondencyjnego i nie dla wariantów. Nie dla kogoś, kto chce analizować dowolne nicki: dostęp obejmuje jeden nick Chess.com i jeden Lichess, zmiana raz na 30 dni.

## Co już jest

To nie jest pomysł na slajdzie. W aplikacji są:

- analiza partii na urządzeniu (Stockfish), bez limitu liczby partii po stronie serwera, bo liczy telefon albo komputer,
- trzy zdania o partii, celność, wykres przewagi,
- odtworzenie, jak rywal mógł ukarać błąd, i sprawdzenie własnego pomysłu,
- powtarzające się błędy z wielu partii, nazwane i policzone, plus zadania z własnych pozycji,
- nauka debiutów, w której odpowiedzi biorą się z tego, jak grają ludzie,
- pojedynek z drugim nickiem,
- statystyki pory dnia, tempa i tego, gdzie ucieka czas,
- film z partii do wysłania,
- próbka: jedna pełna analiza ostatniej dostępnej partii, bez e-maila i bez karty,
- szkic płatności: 30 dni albo 12 miesięcy, logowanie kodem z e-maila, trzy urządzenia, 14 dni na zwrot.

Bramka płatności jest naszkicowana w `serwer/worker.js` (Cloudflare Workers i baza D1). Włącza się ją flagą. Na GitHub Pages wszystko jest jeszcze otwarte.

## Czego nie sprzedajemy

Partie z Chess.com nie pojawiają się w chwili końca gry. W ofercie jest to napisane wprost: zwykle około 10–20 minut, czasem dopiero po następnej partii, a dokumentacja Chess.com wspomina odświeżanie nawet co 12 godzin. Nie mamy na to wpływu.

Dlatego zdanie reklamowe nie brzmi „analiza od razu po partii” i nie brzmi „zamiast Chess.com”. Chess.com przy nielimitowanym Game Review (plan Platinum) bierze w Europie rząd kilkudziesięciu złotych miesięcznie i jest oficjalnym serwisem, na którym człowiek właśnie zagrał. My jesteśmy tańszym, polskim narzędziem do nauki po fakcie. Kto porówna nas z natychmiastowym przeglądem i poczuje się oszukany, odda pieniądze w ciągu 14 dni i jeszcze o tym napisze.

Lichess pokazuje partie szybciej. To dobry drugi nick w tej samej cenie, nie osobny produkt.

## Cena

W kodzie ceny są puste celowo. Propozycja, którą można wpisać do `offer-data.js`, gdy reszta sprzedawcy będzie gotowa:

| | Cena | Dla kogo |
|---|---|---|
| 30 dni | 19 zł, jednorazowo | kto chce sprawdzić miesiąc |
| 12 miesięcy | 149 zł (około 12,40 zł za miesiąc) | kto już wie, że wraca do swoich partii |

Bez automatycznego odnawiania. Tak jest napisane w pytaniach na stronie oferty i nie warto tego zmieniać na starcie: ludzie w Polsce mniej się boją jednorazowej wpłaty niż subskrypcji, którą trzeba pamiętać wyłączyć.

19 zł, a nie 9 zł, bo przy małej kwocie stała prowizja operatora zjada duży kawałek, a produkt to nie jedna partia, tylko miesiąc pracy na własnych błędach. 19 zł, a nie 39 zł, bo przy 39 zł klient zaczyna wymagać tego, co ma oficjalny przegląd na Chess.com.

Darmowa próbka zostaje jedna na nick. Płaci się za drugą partię, za błędy z całego miesiąca i za debiuty. Jak próbka odda wszystko, nikt nie zapłaci.

## Koszty

Prawie nie ma kosztów stałych, dopóki użytkowników jest niewielu.

- Strona na GitHub Pages: 0 zł.
- Silnik liczy na urządzeniu klienta. Nie płacimy za minuty Stockfisha. Trzeba zostawić informację o licencji GPLv3, która już jest w `docs/vendor/stockfish/`.
- Logowanie i bramka: Cloudflare Workers i D1 mieszczą się na starcie w darmowym progu. Przy wzroście to raczej kilkadziesiąt złotych miesięcznie, nie tysiące.
- Operator płatności: zwykle coś koło 1,5–2,5% plus stała kwota od transakcji. Przy 19 zł boli bardziej stała kwota niż procent. Plan roczny jest przez to dla Ciebie lepszy.
- Prawdziwy koszt to czas: maile, zwroty, partia której „nie widać”, i niepsucie tego, co już działa.

Zwroty trzeba wliczyć. Przy 14 dniach bez pytania o powód rozsądnie założyć, że wróci około 1 wpłaty na 10, zwłaszcza na początku, gdy ktoś trafi na opóźnienie Chess.com.

## Ile to może dać, zanim trzeba zakładać firmę

Od 1 stycznia 2027 limit działalności nierejestrowanej to 11 137,50 zł przychodu należnego w jednym kwartale (225% minimalnego wynagrodzenia 4 950 zł). Niewykorzystany limit nie przechodzi na następny kwartał. To nie jest porada podatkowa: przed pierwszą wpłatą sprawdź, czy w ostatnich 60 miesiącach nie prowadziłeś działalności, i prowadź ewidencję sprzedaży.

Przy 19 zł ten limit to około 580 opłaconych miesięcy w kwartale. Przy 149 zł to około 74 planów rocznych w kwartale. Na starcie ten sufit jest daleko. Przekroczenie go jest dobrym problemem i oznacza, że od dnia przekroczenia trzeba wpisu do CEIDG w terminie 7 dni.

Przykład, nie obietnica: 40 osób płaci 19 zł w miesiącu, a 8 kupuje rok za 149 zł. To około 1 950 zł w takim miesiącu, minus prowizja i zwroty. Trzy takie miesiące nadal mieszczą się w limicie kwartału. Zero osób przez dwa miesiące też jest możliwym wynikiem i plan to wytrzymuje, bo koszty stałe są prawie zerowe.

## Jak zdobyć pierwszych płacących

Nie reklamą „nielimitowana analiza”. Tym, co widać na zrzutach w `docs/img/oferta/`:

1. Film albo krótki pionowy klip z prawdziwej partii w motywie drewna: trzy zdania, potem kara za błąd, potem „ten błąd wrócił 6 razy w tym miesiącu”. Bez muzyki ze stocka i bez obietnicy, że widać partię natychmiast.
2. Darmowa próbka jest całą reklamą. Link `?user=NICK&latest=1` otwiera analizę. W opisie filmu jest nick z przykładowej partii i zdanie: druga partia i cały miesiąc są płatne.
3. Najpierw 10 osób, które już grają i których możesz zapytać, czemu nie zapłaciły. Dopiero potem grupy szachowe po polsku. Reklamy płatne dopiero wtedy, gdy z organicznego ruchu ktoś sam zapłaci.
4. Pojedynek z kolegą jest zaproszeniem: jeden płaci, drugi wpisuje nick i widzi porównanie. Nie rób z tego osobnego darmowego produktu.

## Zanim przyjmiesz pierwszą złotówkę

Kolejność jest w kodzie i nie warto jej obchodzić. `missing()` w `offer-data.js` nie puści sprzedaży, dopóki nie ma:

- imienia albo firmy, adresu, e-maila na który naprawdę odpisujesz, telefonu,
- NIP i REGON albo jasnego zdania, że to działalność nierejestrowana,
- operatora płatności i dwóch adresów wpłaty (30 dni i 12 miesięcy),
- daty, od której obowiązuje regulamin,
- działającego logowania kodem i serwera, który nie oddaje płatnych modułów bez opłaconego dostępu (`access: true`).

Do tego, zanim `open` przejdzie na `true`: jedna prawdziwa wpłata testowa, jeden prawdziwy zwrot, i sprawdzenie, że próbka nadal pokazuje tylko jedną partię. Oferta ma `noindex`. Zdejmij to dopiero w dniu startu, nie wcześniej.

## Ryzyka

| Ryzyko | Co z nim zrobić |
|---|---|
| Ktoś kupi, bo myślał, że partia będzie od razu | Zostaw blok o opóźnieniu nad ceną. Nie skracaj go. |
| Chess.com utrudni publiczne API albo zmieni czas odświeżania | Produkt ma drugi filar, Lichess. Nie stawiaj całej komunikacji na jednym serwisie. |
| Analiza zginie przy zmianie telefonu | Kopia na urządzeniu już jest w aplikacji. Przy sprzedaży powiedz o niej przed zakupem, nie po reklamacji. |
| Stockfish na słabym telefonie liczy długo | W pytaniach jest już „od kilku sekund do około minuty, na starszym telefonie dłużej”. Nie obiecuj magii. |
| Ktoś użyje tego w trakcie partii | Zostaw zakaz. Nie dodawaj trybu „podpowiedz następny ruch” do live. |
| Porównanie z darmowym Lichessem i z Chess.com Platinum | Wygrywamy po polsku, na własnych powtarzalnych błędach i ceną. Przegrywamy szybkością i marką. Nie udawaj, że jest inaczej. |
| Publiczne repozytorium | Kod widać. Bramka i tak musi być na serwerze, nie tylko w przeglądarce. Tak to jest napisane w `access.js`. |

## 90 dni

1. Uzupełnij sprzedawcę i operatora. Nie włączaj `open`, dopóki zwrot testowy nie wróci na konto.
2. Daj aplikację 10 grającym osobom jeszcze za darmo, ale z włączoną próbką (`preview`), i zapisz, na czym odpadają.
3. Jeden krótki film tygodniowo z prawdziwej partii. Liczy się, ile osób odpala własną próbkę, nie ile jest wyświetleń.
4. Po starcie sprzedaży patrz na cztery liczby: otwarte próbki, osoby które doszły do ściany (druga partia albo wnioski z miesiąca), wpłaty, zwroty. Jak zwrotów jest więcej niż jedna piąta, popraw zdanie o opóźnieniu, a nie cenę.
5. Nic nowego nie dokładaj, dopóki te cztery liczby nie istnieją. Drzewko debiutów i pojedynek już są. Kolejna funkcja nie zastąpi pierwszej wpłaty.

## Czego nie robić

- Nie wchodzić w wojnę z Chess.com o natychmiastowy przegląd.
- Nie robić abonamentu, który sam się przedłuża, zanim kilkadziesiąt osób samo wróci i kupi drugi miesiąc.
- Nie obniżać ceny poniżej prowizji, która ma sens.
- Nie puszczać płatności, gdy w regulaminie zostaje „do uzupełnienia”.
- Nie trzymać jedynej kopii tego planu w czacie. Ten plik jest w repozytorium właśnie po to.
