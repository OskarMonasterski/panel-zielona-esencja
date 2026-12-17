# Panel Zielona Esencja

Wewnętrzny panel operacyjny Zielonej Esencji. Autor: **Oskar Monasterski**.

Na start: [`PRZECZYTAJ-NAJPIERW.md`](PRZECZYTAJ-NAJPIERW.md). Wdrożenie na serwer, przeprowadzka bazy, aktualizacje: [`docs/WDROZENIE.md`](docs/WDROZENIE.md).

Moduły: Pulpit · Sprzedaż FBA/FBM (z arkusza Google „Braki”) · Surowce i zakupy · Zamówienia do produkcji ·
Wysyłki FBA · Terminy ważności (partie, kontrole) · Menedżer produktów · Wiadomości (Amazon, eBay, Allegro…,
rynki DE/PL) · Reklamacje (w budowie).

## Technologia

| Część | Co |
|---|---|
| Strona | React 19, Vite, Tailwind 4 (style głównie w `client/src/index.css` + `dark.css`), wouter, lucide |
| API | Express + tRPC 11 (superjson) – jedno wejście `/api/trpc` |
| Baza | SQLite przez Drizzle ORM (`@libsql/client`), migracje SQL w `drizzle-sqlite/` |
| Testy | Vitest – logika bez bazy w plikach `*Logic.ts` + `*.test.ts` |

## Struktura

```
client/src/
  pages/            ekrany (Dashboard, Sales, Expiry, Messages, orders/…)
  components/       wspólne elementy (GlobalSidebar = górny pasek i menu, SettingsPanel, Login, WideTable…)
  lib/              klient tRPC, zgłaszanie błędów, święta
  changelog.ts      wpisy „Co nowego” (każda wgrana zmiana)
server/
  _core/            start serwera, kontekst (kto zalogowany), tRPC, pliki strony
  routers.ts        spis wszystkich modułów API
  <moduł>.ts        API modułu (np. batches.ts – terminy, messages.ts – wiadomości)
  <moduł>Logic.ts   czysta logika modułu (bez bazy) + testy
  accounts.ts       konta, logowanie, sesje, role
  backup.ts         kopie bazy (codziennie + ręcznie)
  errorLog.ts       dziennik błędów (Ustawienia → System)
shared/             typy i funkcje wspólne dla strony i serwera (np. expiry.ts – terminy)
drizzle/schema.ts   opis tabel bazy
drizzle-sqlite/     migracje SQL (generowane: `pnpm drizzle-kit generate --name opis`)
```

## Uruchomienie

```bash
pnpm install
cp .env.example .env      # uzupełnij hasła
pnpm dev                  # tryb programisty (http://localhost:3000)
pnpm check && pnpm test   # sprawdzenie typów i testy
pnpm build                # strona → dist/public, serwer → dist/index.js
pnpm start                # produkcja (czyta .env)
```

Przy starcie panel sam wykonuje brakujące migracje bazy i (przy `PANEL_LOGIN=1`, gdy nie ma kont) tworzy
konto administratora z `.env`.

### Dwa tryby

* **Serwer (`PANEL_LOGIN=1`)** – logowanie loginem i hasłem. Dział (biuro, magazyn, produkcja, zakupy) jest
  przypisany do konta i sprawdzany na serwerze. Uprawnienia: pracownik / kierownik (podgląd wszystkich działów) /
  administrator (konta, kopie bazy). Konta zakłada administrator w Ustawienia → Konto → Konta i działy.
* **Laptop (bez `PANEL_LOGIN`)** – jedno wspólne konto, dział wybierany w przeglądarce. Wersja na laptopa to jeden
  plik: `pnpm build:laptop` → `build/server.mjs` + `dist/public`.

## Dane

* Baza: plik SQLite (`DATABASE_FILE`). Kopie: folder `kopie/` obok bazy (codziennie, 14 ostatnich) i ręcznie
  w Ustawienia → Kopie zapasowe.
* Klucz konta serwisowego Google (Arkusze) jest zapisany w bazie, zaszyfrowany (`JWT_SECRET`).
* Pliki dla przeglądarki (`/api/kopie`, `/api/pliki`) wymagają zalogowania; kopie bazy – administratora.

## Zasady pracy

1. Każda zmiana: zrzuty ekranu do zatwierdzenia → piaskownica → test → strona.
2. Przed wgraniem: kopia bazy.
3. Każda wgrana zmiana ma wpis w `client/src/changelog.ts` (pokazuje się w „Co nowego”).
4. Interfejs po polsku, prostymi słowami; tryb ciemny i telefon sprawdzane przy każdej zmianie.
5. Formatowanie: `pnpm format` (Prettier, 100 znaków w linii).
