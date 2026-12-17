# Panel Zielona Esencja – przeczytaj najpierw

Cześć! To kod panelu operacyjnego Zielonej Esencji (autor: Oskar Monasterski), wersja z 17.12.2026.
Panel ma działać na serwerze jako „Niemcy”, a docelowo także dla Polski.

## Co jest w paczce

| Plik / folder | Po co |
|---|---|
| `docs/WDROZENIE.md` | **Najważniejsze dla Ciebie:** wymagania, instalacja, przeprowadzka bazy z laptopa, aktualizacje, piaskownica, kopie, bezpieczeństwo, pytania do Ciebie |
| `README.md` | Opis kodu: technologia, struktura folderów, tryby pracy, uruchomienie |
| `.env.example` | Wzór ustawień serwera (hasło admina, `JWT_SECRET`, ścieżka bazy, logowanie) |
| `client/`, `server/`, `shared/` | Kod strony (React) i serwera (Express + tRPC) |
| `drizzle/`, `drizzle-sqlite/` | Opis tabel i migracje bazy SQLite – wykonują się same przy starcie |

**Czego nie ma w paczce:**
* bazy danych – są w niej dane klientów i zaszyfrowany klucz Google, przekażemy ją osobno i bezpiecznie przy przeprowadzce;
* haseł i kluczy;
* `node_modules` i plików zbudowanych – odtwarza je `pnpm install` i `pnpm build`.

## Jak otworzyć panel u siebie (lokalnie, ok. 5 minut)

Potrzebny jest Node.js 22 (Windows, macOS albo Linux – na Windowsie skrypty też działają, patrz `.npmrc`).

1. Rozpakuj ZIP i wejdź do folderu `panel-zielona-esencja` w terminalu.
2. Zainstaluj zależności:
   ```bash
   corepack enable          # pnpm w wersji z package.json
   pnpm install
   ```
3. Skopiuj `.env.example` jako `.env` i zmień **do testów lokalnych** trzy linie:
   ```
   COOKIE_SECURE=0                  # lokalnie nie ma HTTPS
   DATABASE_FILE=./data/bok.db      # baza powstanie sama w folderze data/
   JWT_SECRET=dowolny-dlugi-ciag-znakow
   ```
   Hasło admina (`PANEL_ADMIN_PASSWORD`) możesz zostawić – panel i tak każe je zmienić przy pierwszym logowaniu.
4. Sprawdź i uruchom:
   ```bash
   pnpm check && pnpm test  # typy + testy – wszystko powinno być zielone
   pnpm build && pnpm start
   ```
   Albo tryb programisty z odświeżaniem: `pnpm dev`.
5. Otwórz **http://localhost:3000** i zaloguj się: login `oskar`, hasło z `.env`. Panel poprosi o nowe hasło.

Panel jest wtedy **pusty** (nowa baza): bez produktów, sprzedaży i zamówień. Dane sprzedaży pobiera z arkusza Google
po wklejeniu klucza konta serwisowego – ten klucz dostaniesz od nas osobno przy przeprowadzce.

## Stan na dziś

* **Działa:** Pulpit, sprzedaż FBA/FBM z arkusza Google, surowce i zakupy, zamówienia do produkcji, wysyłki FBA
  (etykiety PDF, pakowanie z licznikiem czasu, MM), terminy ważności i kontrole, menedżer produktów, wiadomości
  (ręcznie – bez API platform), konta z logowaniem i działy, kopie bazy, dziennik błędów, instrukcja i przewodnik
  dla pracowników, etapy wysyłki FBA (do spakowania → w pakowaniu → spakowana → wyjechała), pilne pozycje, notatki, kilka osób przy pakowaniu.
* **Zaraz po tej paczce (dostaniesz jako aktualizację):**
  * blokada modułów według działu także po stronie API – dziś ukrywa je strona; dane klientów API blokuje już teraz;
* **Po starcie na serwerze:** API Sellasist, Amazon SP-API i eBay, kopia bazy poza serwerem, RODO
  (czas przechowywania wiadomości).

## Jak chcemy pracować

* Każda zmiana najpierw w piaskownicy. Oskar ogląda zrzuty i zatwierdza, potem idzie na stronę.
* Kod docelowo na GitHubie, aktualizacje raz w miesiącu i poprawki na bieżąco.
* Szczegóły i pytania do Ciebie – na końcu `docs/WDROZENIE.md`.

Jeśli coś w kodzie Ci przeszkadza, napisz konkretnie, co – poprawimy przed startem.
