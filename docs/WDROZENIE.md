# Panel Zielona Esencja – wdrożenie na serwer

Szkic z 16.12.2026. Opis aplikacji i struktury kodu: `README.md`. Wzór ustawień: `.env.example`.

## W skrócie

* Jedna aplikacja Node.js: Express + tRPC (API pod `/api/trpc`) i zbudowana strona React z tego samego procesu.
* Baza: **jeden plik SQLite** (`DATABASE_FILE`). Dlatego panel ma działać jako **jeden proces** – bez klastra
  i bez kilku instancji na jednej bazie.
* Migracje bazy wykonują się same przy pierwszym zapytaniu po starcie (`drizzle-sqlite/`).
* Logowanie kontami włącza `PANEL_LOGIN=1`. Działy (biuro, magazyn, produkcja, zakupy) i uprawnienia
  (pracownik / kierownik / administrator) są przypisane do kont. Serwer sprawdza dane klientów, funkcje
  administratora i uprawnienia do akcji; ukrywanie pozostałych sekcji działu jest na razie w interfejsie.
* Strona startowa z linkami jest osobna. Panel potrzebuje tylko własnej (sub)domeny albo ścieżki za reverse proxy.

## Wymagania

| Co | Wersja / uwagi |
|---|---|
| Node.js | 22 LTS |
| pnpm | 10 (`corepack enable` – wersja jest w `package.json` → `packageManager`) |
| Dysk | stały katalog na bazę i kopie, np. `/srv/panel/data` (baza dziś ok. 1 MB, rośnie z etykietami PDF) |
| HTTPS | reverse proxy (nginx / Caddy) z certyfikatem. Panel ustawia `trust proxy` i ciasteczko `Secure` |
| Strefa czasowa | `TZ=Europe/Warsaw` (codzienne pobieranie sprzedaży po 7:45, terminy) |
| Wychodzący internet | `sheets.googleapis.com` / `oauth2.googleapis.com` (arkusz „Braki”), później API Sellasist, Amazon SP-API, eBay |

## Pierwsza instalacja

```bash
git clone <repo> /srv/panel/app && cd /srv/panel/app
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env          # uzupełnić: JWT_SECRET (długi losowy), hasło admina, DATABASE_FILE
pnpm check && pnpm test       # typy + testy (powinno być: wszystkie zielone)
pnpm build                    # dist/public (strona) + dist/index.js (serwer)
pnpm start                    # albo przez systemd – niżej
```

Sprawdzenie: `curl -s http://127.0.0.1:3000/api/version` → `{"version":"…"}`. Potem w przeglądarce ekran
logowania. Pierwsze konto administratora powstaje z `PANEL_ADMIN_*`, a panel każe zmienić hasło przy pierwszym logowaniu.

### systemd (przykład)

```ini
# /etc/systemd/system/panel.service
[Unit]
Description=Panel Zielona Esencja
After=network.target

[Service]
WorkingDirectory=/srv/panel/app
EnvironmentFile=/srv/panel/app/.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
User=panel

[Install]
WantedBy=multi-user.target
```

### nginx (przykład)

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 50m;   # etykiety PDF do 30 MB (wysyłane jako base64)
}
```

## Przeprowadzka danych z laptopa

1. Na laptopie: Ustawienia → Kopie zapasowe → „Zrób kopię teraz”. Potem **zamknąć panel na laptopie**, żeby nikt
   już nie wpisywał danych w starej bazie.
2. Skopiować `Panel BOK\app\data\bok.db` na serwer jako `DATABASE_FILE`, np. `/srv/panel/data/bok.db`.
   Przesłać bezpiecznie (scp/SFTP), **nie mailem** – w bazie są dane klientów i zaszyfrowany klucz Google.
3. Uruchomić panel. Brakujące migracje wykonają się same, a konto admina powstanie z `.env`.
4. **Klucz Google trzeba wpisać ponownie.** Na laptopie był zaszyfrowany domyślnym kluczem (bez `JWT_SECRET`),
   a na serwerze `JWT_SECRET` jest inny, więc starego klucza nie da się odczytać. Oskar wkleja klucz konta
   serwisowego jeszcze raz w ustawieniach Arkusza Google. Potem: Sprzedaż → „Pobierz z arkusza”.
5. Administrator zakłada konta: Ustawienia → Konto → Konta i działy.
6. Na laptopie zostaje stara wersja – tylko jako zapas, już bez wpisywania danych.

## Aktualizacje (co miesiąc i poprawki)

```bash
cd /srv/panel/app
cp ../data/bok.db ../data/kopie/bok-przed-aktualizacja-$(date +%F).db   # kopia bazy – zawsze
git pull
pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build
sudo systemctl restart panel
curl -s http://127.0.0.1:3000/api/version
```

Cofnięcie wersji: `git checkout <poprzedni tag>` + `pnpm build` + restart. Jeśli aktualizacja zawierała nową
migrację bazy (nowy plik w `drizzle-sqlite/`), trzeba też przywrócić kopię bazy sprzed aktualizacji.

Proponowany sposób pracy: każda zmiana najpierw w piaskownicy, zrzuty do zatwierdzenia, potem tag i wgranie na stronę.

## Piaskownica

Druga instancja z tego samego kodu, z osobnym portem i osobną bazą (kopią produkcyjnej):

```
PORT=3001
DATABASE_FILE=/srv/panel-sandbox/data/bok.db
PANEL_LOGIN=1
JWT_SECRET=<inny niż na produkcji>
```

Najlepiej osobna subdomena (np. `test-panel…`) i osobne konta.

## Kopie zapasowe

* Panel sam robi kopię bazy raz dziennie do `kopie/` obok bazy i trzyma 14 ostatnich. Ręcznie: Ustawienia →
  Kopie zapasowe (tylko administrator).
* **Prośba:** kopia poza serwerem (np. nocny `rsync` folderu `data/` gdzie indziej albo kopie dostawcy serwera).

## Bezpieczeństwo – co jest zrobione

* Hasła: scrypt, blokada po 5 błędnych próbach, sesja w ciasteczku `HttpOnly` + `Secure` (`COOKIE_SECURE=1`),
  w bazie tylko skrót sesji.
* Dział i uprawnienia brane z konta, nie z przeglądarki. Pole „kto” przy zapisach serwer nadpisuje nazwą konta.
* Dane klientów (Wiadomości, Reklamacje) zwraca API tylko działowi Biuro.
* Pliki (`/api/pliki`, `/api/kopie`) tylko po zalogowaniu, a kopie bazy tylko dla administratora.
* Nagłówki bezpieczeństwa ustawia serwer (`server/_core/index.ts`).
* Do zrobienia przed startem: blokada pozostałych modułów według działu także po stronie API (dziś ukrywa je strona).

## Integracje (po starcie)

* **Sellasist** – klucz API jest u Was. Zmienna `SELLASIST_API_KEY` (nazwa do ustalenia).
* **Amazon SP-API i eBay** – podłączamy sami. Potrzebne konto deweloperskie i zgody, klucze w `.env`.

## Pytania do wdrożenia

1. Jak wgrywamy: SSH, GitHub z automatycznym wgraniem (np. akcja po tagu), czy panel hostingu?
2. Adres panelu i piaskownicy (subdomeny?), kto robi certyfikat.
3. Czy na serwerze jest Node 22 i czy panel może działać jako usługa systemd (albo PM2 / Docker – co wolicie)?
4. Kopie poza serwerem – czy macie własne?
5. Co konkretnie w kodzie przeszkadza – poprawimy przed przekazaniem.
