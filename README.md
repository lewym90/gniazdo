# Gniazdo

Wklejasz link do ogłoszenia mieszkania albo domu, na wynajem lub sprzedaż (Otodom, OLX, Gratka, Morizon, Nieruchomości-online, Domiporta, Adresowo, Facebook i inne), a Gniazdo czyta je
w całości i pokazuje na jednej liście: zdjęcia, pełne koszty z rozbiciem, położenie, metraż oraz resztę danych. Użytek domowy, na czas szukania mieszkania.

- Aplikacja: https://lewym90.github.io/gniazdo/ (iPhone: Safari → Udostępnij → „Do ekranu początkowego”)
- Serwer: `serwer/` (Node 24 bez bibliotek) na VPS pod `https://188-68-247-201.sslip.io/gniazdo-api`
- W tym repozytorium jest tylko kod. Ogłoszenia, zdjęcia i notatki leżą na serwerze za hasłem.

## Instalacja i aktualizacja serwera (Termius, jako root)
```
curl -fsSL https://raw.githubusercontent.com/lewym90/gniazdo/main/serwer/install.sh | bash
```
Instalator dotyka tylko swoich rzeczy (`/opt/gniazdo`, `/var/lib/gniazdo`, `/etc/gniazdo.env`, usługa i polecenie `gniazdo`, trasa `/etc/caddy/conf.d/gniazdo.caddy`).

| Polecenie | Co robi |
|---|---|
| `gniazdo stan` | czy działa, miejsce na dysku |
| `gniazdo haslo` | zmiana hasła |
| `gniazdo aktualizuj` | nowa wersja z GitHuba |
| `gniazdo dziennik` | ostatnie wpisy dziennika |
| `gniazdo odinstaluj` | usuwa Gniazdo z serwera, gdy mieszkanie już znalezione |

## Szukanie

Serwer sam przegląda OLX, Otodom, Gratkę, Morizon, Nieruchomości-online, Domiportę i Adresowo. Pasujące mieszkania trafiają do zakładki „Znalezione”, skąd przeniesiesz je do „Moje”. Są dwa działy: Najem i Zakup, każdy z mieszkaniami i domami oraz własnymi kryteriami („Zmień” pod zakładkami). Powiadomienia na WhatsApp (tylko o mieszkaniach na wynajem) włącza na serwerze polecenie `gniazdo whatsapp` (potrzebny Goniec).

## Facebook

Facebook pokazuje ogłoszenia tylko zalogowanym. Zrób zrzut ekranu posta i dodaj go przyciskiem „Z Facebooka” albo skopiuj tekst posta i dotknij „Wklej link”. Zrzuty czyta Twój serwer.

## Testy
```
node test/serwer.test.mjs
node narzedzia/przeglad.mjs https://www.otodom.pl/pl/oferta/…   # co Gniazdo wyczyta z danego ogłoszenia
```
Mapa: Leaflet (BSD-2) i OpenStreetMap. Pismo: Bricolage Grotesque (OFL).
