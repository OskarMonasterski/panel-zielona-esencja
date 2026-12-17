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

## Start w 5 minut (lokalnie)

```bash
corepack enable          # pnpm w wersji z package.json
pnpm install
cp .env.example .env     # uzupełnić hasło admina i JWT_SECRET
pnpm check && pnpm test  # typy + 86 testów – wszystko powinno być zielone
pnpm build && pnpm start # http://localhost:3000 → logowanie kontem admina z .env
```

Wymagany Node.js 22.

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
