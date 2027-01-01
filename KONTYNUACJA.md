# Gniazdo — notatki do kontynuacji

## Decyzje właściciela
- Cel: przeprowadzka właściciela z partnerką do Krakowa. Ogłoszenia z wielu portali w jednym miejscu, na obu iPhone'ach. Tylko do użytku domowego i tylko do czasu znalezienia mieszkania.
- Działanie jak w Wirze i Łączniku: kopiujesz link, wklejasz w aplikację. Karta ma pokazać zdjęcie, opis, najważniejsze dane, położenie, metraż i wszystkie składowe ceny. Reszta po kliknięciu w link.
- Nic innego na serwerze nie może ucierpieć.

## Technika
- Strona: GitHub Pages (main, root): `index.html`, `css/app.css`, `js/app.js`, `js/leaflet/`, `sw.js`, `manifest.webmanifest`. Wersja w 4 miejscach: `js/app.js`, `sw.js`, `index.html` (?v=), `serwer/gniazdo.mjs`.
- Serwer: `serwer/gniazdo.mjs` (HTTP, sqlite, zdjęcia, kolejka 2 naraz), `serwer/czytnik.mjs` (portale), `serwer/koszty.mjs` (kwoty i fakty z opisu, bez AI). Port od 19020 (pierwszy wolny, w /etc/gniazdo.env), usługa `gniazdo`, dane /var/lib/gniazdo.
- Portale: Otodom `__NEXT_DATA__`, OLX `__PRERENDERED_STATE__`, Gratka/Morizon `__NUXT_DATA__`, pozostałe JSON-LD + pary etykieta–wartość. Zdjęcia zapisywane na serwerze (do 24), podpisany adres HMAC na urządzenie.
- Koszty: pola portalu mają pierwszeństwo, opis uzupełnia (z cytatem). „Czynsz dodatkowo” z portalu bywa sumą administracji i mediów – wtedy pokazywane jest rozbicie z opisu, bez liczenia dwa razy. Opcjonalny parking nie wchodzi do sumy, obowiązkowy wchodzi.
- Facebook nie pokazuje treści bez logowania: użytkownik dodaje zrzuty ekranu (serwer czyta je programem tesseract, nic nie wychodzi na zewnątrz) albo wkleja tekst posta. Nie używamy ciasteczek konta ani logowania na serwerze.
- Raz na ok. 20 godzin każde ogłoszenie sprawdzane jeszcze raz (cena, czy wisi). To samo mieszkanie na różnych portalach: `toSamo` (najem, metraż, piętro, miejsce).
- Brak współrzędnych → Nominatim (1 zapytanie/s).

## Stan
- 1.0.0: pierwsza wersja, sprawdzona na ok. 70 prawdziwych ogłoszeniach z Krakowa.
- 1.1.0: zrzuty z Facebooka, tekst posta prosto ze schowka, dokładniejsze koszty (dwie próby na nowych ogłoszeniach: 93%, potem 118 ze 123 poprawnych sum przed poprawkami), zawsze jasna mapa. Po zmianie wersji serwer sam czyta zapisane ogłoszenia od nowa.
- 1.1.1: przycisk „Otwórz na…” prosto na karcie.
- 1.2.0: samo szuka ofert na 7 portalach (`serwer/szukanie.mjs`): zwykłe listy wyników, OLX i Otodom co ok. 20 min, reszta co godzinę, w nocy (23–6) przerwa; po odmowie portalu coraz dłuższa pauza, żadnego obchodzenia blokad; adresów zakazanych w robots.txt nie używa (np. filtrów i stron Gratki). Kryteria: budżet 4500 zł ze wszystkim, pokazuj do 5000 zł, od 43 m², cały Kraków, nic nie skreśla. Tabela `widziane` pamięta sprawdzone ogłoszenia (odrzucone wraca, gdy stanieje). Znalezione mają kolumnę `znalezione = 1`, „Zostaw” ją zeruje.
- Miejsce do pracy i zgoda na działalność: `praca()` w `szukanie.mjs`. Użytkownicy będą prowadzić w mieszkaniu firmę, dlatego to najważniejsze wyróżnienie.
- WhatsApp idzie przez Gońca, kanał `gniazdo`, włącza go polecenie serwera `gniazdo whatsapp`. Kodu Gońca nie zmieniamy.
- Koszty 1.2.0: `poPolsku()` sprowadza każdy zapis kwoty (2,650 PLN; 2.650,00 zł; PLN 2650) i słowa z tłumaczeń Facebooka, z ukraińskiego oraz angielskiego do jednej postaci, cytaty zostają dosłowne. Kwoty, których program nie umie przypisać, zawsze pokazuje (`niejasne`), nigdy nie pisze wtedy „nie podano”. Bez ulicy w dużej dzielnicy nie podaje odległości ani miejsca.
- 1.3.0: zakładki Moje i Znalezione (przycisk „Do moich”), OLX i Otodom co 10 min, reszta co 30 min; powiadomienie od razu po przeczytaniu ogłoszenia, każde mieszkanie osobno: zdjęcie główne w całości plus trzy mniejsze (ffmpeg), koszty, wyróżniki, a miejsce do pracy na samej górze i z niebieską ramką. Zdjęcia wymagają Gońca 1.1.0; ze starszym idzie sam tekst.
- 1.3.1: lista trzyma w pamięci tylko zdjęcia przy ekranie (`okno()`, `przyEkranie`) i dokłada karty po 24; bez tego iPhone zamykał stronę przy kilkuset mieszkaniach (ponad 1 GB zdjęć). Zmieniając listę, sprawdzaj pamięć przy 300 kartach.
- 1.3.2: karty daleko od ekranu są puste (`napelnij`/`oproznij`), po dwóch nieudanych startach lista rusza bez zdjęć, a strona nie bierze już starej wersji z pamięci przeglądarki. Test na silniku Safari: pakiet webkit2gtk-driver.
- 1.4.0: działy Najem i Zakup (kolumny `dzial`, `typ`), domy na wynajem i sprzedaż mieszkań oraz domów. Decyzje właściciela: zakup do miliona, domy do 20 km od granic Krakowa, dom na wynajem do 7000 zł ze wszystkim, do remontu pomijamy; nic z tego nie idzie na WhatsApp (tylko mieszkania na wynajem).
  - `serwer/zakup.mjs`: stan (pole portalu, potem opis; nowe bez informacji = „pewnie deweloperski”), rynek, działka, dopłaty, prowizja, odległość od granic miasta (wielokąt z OSM), klucz inwestycji. Kolejne mieszkania tej samej inwestycji dopisują się do jednej karty (`warianty`).
  - `serwer/szukanie.mjs`: cztery kategorie `nm`, `nd`, `zm`, `zd` z osobnymi kryteriami (`szukam`, `szukam.nd`…), listy w `LISTY`. Najem ma pierwszeństwo, zakup co ok. 5 godzin i tylko najnowsze strony; zostaje najwyżej 700 nietkniętych mieszkań i 700 domów. Oferty niezmieniane od pół roku są pomijane (Nieruchomości-online trzyma takie nawet sprzed 10 lat).
  - `LICZENIE` w `gniazdo.mjs` zmieniaj tylko wtedy, gdy trzeba przeczytać zapisane ogłoszenia od nowa.
  - `GET /ogloszenia?dzial=` zwraca jeden dział, a znalezione bez opisu (`skrot`), opis dociąga `GET /ogloszenia/:id`. Bez parametru (stara aplikacja) tylko najem.
  - Koszty zakupu liczy aplikacja (`kosztyZakupu`): PCC 2% (rynek wtórny, 0 zł przy pierwszym mieszkaniu), połowa maksymalnej taksy notarialnej z VAT, wpisy w księdze. Stawki sprawdzone w grudniu 2026.
- 1.4.1 (tylko aplikacja): lista stoi w miejscu podczas oglądania, nowe oferty wchodzą po „Odśwież”, przy włączeniu, zmianie działu i po 15 minutach nieobecności (`scal`, `swieze`, `ruszone` w js/app.js).
- 1.4.2: serce przenosi ofertę do Ulubionych (nie ma jej już w Moich); zdjęcie serca odkłada ją do Moich.
- 1.4.3: dział postu rozstrzyga cena (`wygladaNaSprzedaz`), potem dział, z którego dodano; zrzuty czytane dwa razy (`uzupelnij`), bo tesseract gubił linię z ceną między kreskami; w „Popraw dane” można zmienić rodzaj ogłoszenia. `TRESCI` w gniazdo.mjs przelicza zapisane posty po zmianie zasad.
- 1.4.4: `serwer/post.mjs`: ze zrzutu brany jest tylko właściwy post (bez kawałków postów nad nim i pod nim), dom czy mieszkanie, miejscowość poza Krakowem (kandydatów potwierdza mapa). Próby na zrzutach: 30 wygenerowanych postów plus prawdziwe.
