# Panel Zielona Esencja

**Panel operacyjny dla firmy e-commerce sprzedającej na Amazonie (FBA i FBM), eBayu i polskich platformach.**
Jedno miejsce zamiast kilku arkuszy, maili i karteczek: sprzedaż i zapasy, plan wysyłek na Amazon, zamówienia
do produkcji, pakowanie, terminy ważności i wiadomości od klientów – każdy dział widzi swoją część.

Autor: **Oskar Monasterski** · listopad–grudzień 2026 · zbudowane z pomocą AI (Claude) · w codziennym użyciu w firmie.

Strona projektu (case study): [`docs/index.html`](docs/index.html) – gotowa do opublikowania przez GitHub Pages (Settings → Pages → folder `docs`).

![Pulpit](docs/zrzuty/01-pulpit.png)

## Problem

- Decyzje „co wysłać na Amazon” i „co zamówić z produkcji” liczone ręcznie w arkuszach – łatwo o pomyłkę i brak towaru.
- Zamówienia do produkcji, pakowanie wysyłek i terminy ważności rozproszone między ludzi, maile i papier.
- Każdy dział (biuro, magazyn, produkcja, zakupy) potrzebuje innych informacji, a widział wszystko albo nic.

**Jak to się zaczęło:** od arkusza Google liczącego stany FBA i FBM. Claude połączony z Amazonem codziennie
uzupełniał go danymi i rozbijał zestawy na pojedyncze sztuki (2 kg soli to u nas 2 × 1 kg – Amazon tego nie sumuje).
Arkusz liczył dobrze, ale był czytelny tylko dla osoby, która go zbudowała. Panel liczy to samo i rozumie go każdy dział.
Cała historia projektu: [`docs/HISTORIA.md`](docs/HISTORIA.md).

## Rozwiązanie

| Obszar | Co robi panel |
|---|---|
| **Sprzedaż i zapasy** | Codziennie pobiera dane z Amazona (przez arkusz Google) i liczy, ile dosłać do magazynów Amazona i ile zamówić do własnego magazynu – w tym przypadki, których arkusz nie wyłapywał. |
| **Zamówienia do produkcji** | Zamówienie „z braków” jednym kliknięciem, etapy (u produkcji → wysłane na magazyn → przyjęte), terminy, zgłaszanie braków surowca, notatki. |
| **Wysyłki na Amazon** | Plan wyjazdów i limit palet, etykiety FBA/DHL (PDF), pakowanie z licznikiem czasu i statystykami, MM, „pilne”, kilka osób przy pakowaniu. |
| **Magazyn** | Partie z datą ważności, comiesięczne kontrole półek, przyjęcie towaru z produkcji. |
| **Obsługa klienta** | Wiadomości z wielu platform (DE/PL) w jednym miejscu, szablony odpowiedzi; dostęp tylko dla biura (RODO). |
| **Dla ludzi** | Pulpit „Na dziś”, powiadomienia, interaktywny przewodnik przy pierwszym uruchomieniu, instrukcja dla każdego działu, tryb ciemny i style wyglądu. |

<table><tr>
<td><img src="docs/zrzuty/03-sprzedaz-i-zapasy.png" alt="Sprzedaż i zapasy"></td>
<td><img src="docs/zrzuty/04-zamowienie-do-produkcji.png" alt="Zamówienie do produkcji"></td>
</tr><tr>
<td><img src="docs/zrzuty/05-wysylka-pakowanie.png" alt="Wysyłka – pakowanie"></td>
<td><img src="docs/zrzuty/06-wysylki-plan.png" alt="Plan wysyłek (widok magazynu)"></td>
</tr><tr>
<td><img src="docs/zrzuty/07-terminy-waznosci.png" alt="Terminy ważności"></td>
<td><img src="docs/zrzuty/09-surowce.png" alt="Surowce i zakupy"></td>
</tr><tr>
<td><img src="docs/zrzuty/02-przewodnik.png" alt="Przewodnik przy pierwszym uruchomieniu"></td>
<td><img src="docs/zrzuty/08-instrukcja.png" alt="Instrukcja dla działu"></td>
</tr></table>

## W liczbach

- **4 działy**, każdy z własnym menu i pulpitem; konta z logowaniem (hasła scrypt, blokada po błędnych próbach, sesje).
  Serwer pilnuje sesji, danych klientów, funkcji administratora i uprawnień do konkretnych akcji (np. kto może zmienić etap zamówienia);
  ukrywanie całych sekcji przed innymi działami jest dziś po stronie interfejsu – pełne egzekwowanie ról na serwerze jest w planach.
- **~53 tys. linii** TypeScript/CSS w 116 plikach, **32 tabele** bazy, **22 migracje**, **178 operacji API**.
- **89 testów automatycznych**, w tym testy zgodności obliczeń z arkuszem, na którym firma pracowała wcześniej.
- Działa lokalnie na laptopie (jeden plik serwera + przenośny Node) i jest przygotowany do wdrożenia na serwer.

## Co dalej – plany rozwoju

Panel jest w codziennym użyciu i to nie jest jego wersja końcowa. Dziś dane z platform sprzedażowych trafiają do panelu
pośrednio – przez arkusze Google uzupełniane raportami. To działa, ale każdy ręczny krok to ryzyko błędu, a liczby
mają opóźnienie. **Najważniejszy kolejny etap to bezpośrednie połączenie z API platform**, żeby wyeliminować błędy
przy przenoszeniu danych i mieć dokładniejsze, świeższe dane z różnych źródeł w jednym miejscu.

| Połączenie | Co da |
|---|---|
| **Amazon Selling Partner API** (Niemcy i Polska) | Sprzedaż, stany FBA, dostawy w drodze i rezerwacje prosto z Amazona, aktualizowane kilka razy dziennie. Tworzenie wysyłek FBA i etykiet bez ręcznego wgrywania plików. |
| **API pozostałych platform sprzedaży** | Sprzedaż FBM i wiadomości od klientów ze wszystkich kanałów w jednej skrzynce, bez kopiowania. |
| **Program magazynowy (ERP)** | Stany własnego magazynu i dokumenty MM bez przepisywania. |
| **Kurier** | Etykiety i numery przesyłek generowane z poziomu wysyłki. |

Efekt: mniej ręcznej pracy i pomyłek, dokładniejsze liczby, a decyzje o wysyłkach i zamówieniach oparte na danych
z bieżącego dnia, porównywalnych między kanałami.

Pozostałe plany:

- przeniesienie panelu na serwer z logowaniem dostępnym spoza biura;
- pełne egzekwowanie ról działów po stronie serwera (dziś serwer pilnuje sesji, danych klientów, funkcji administratora
  i uprawnień do konkretnych akcji, a dostęp do pozostałych sekcji ogranicza interfejs);
- osobny klucz do szyfrowania sekretów w bazie (dziś wyprowadzany z `JWT_SECRET`, tego samego co dla sesji)
  i wymagany `JWT_SECRET` przy starcie serwera zamiast wartości zapasowej;
- powiadomienia o brakach towaru i kończących się terminach ważności.

## Jak powstał

Panel zbudowałem w ok. miesiąc, pracując z AI (Claude) jako programistą (pełna historia: [`docs/HISTORIA.md`](docs/HISTORIA.md)). Moja rola:

- **zbieranie wymagań** od działów i decyzje, co ma powstać, a co nie;
- **projektowanie procesu** – np. jak ma przebiegać zamówienie od biura do produkcji i magazynu, kto co widzi i zatwierdza;
- **sprawdzanie każdej zmiany** na zrzutach przed wdrożeniem i testowanie z zespołem;
- **wdrożenia** z kopią bazy przed każdą zmianą i historią wersji.

Kod pisało AI na podstawie tych decyzji – widać to w historii zmian (`Co-Authored-By: Claude`).
Przy okazji powstały automatyzacje wokół panelu: codzienne pobieranie danych z Amazona do arkusza i poranny raport sprzedaży na Slacku.

> **In English:** an internal operations panel for an Amazon FBA/FBM e-commerce business – sales & stock planning,
> production orders, FBA shipment packing, expiry tracking and multi-marketplace customer messages, with role-based
> views for four departments. Built in about a month with AI (Claude) as the coder; I owned requirements, process design,
> review and rollout. React 19 · Express · tRPC · Drizzle · SQLite · 89 automated tests.
> **Next:** direct marketplace API integrations (Amazon Selling Partner API and other sales channels) to replace
> spreadsheet imports, cut manual errors and get more accurate, up-to-date data.

---

## Dokumentacja techniczna

Na start: [`PRZECZYTAJ-NAJPIERW.md`](PRZECZYTAJ-NAJPIERW.md). Wdrożenie na serwer, przeprowadzka bazy, aktualizacje: [`docs/WDROZENIE.md`](docs/WDROZENIE.md).

### Technologia

| Część | Co |
|---|---|
| Strona | React 19, Vite, Tailwind 4 (style głównie w `client/src/index.css` + `dark.css`), wouter, lucide |
| API | Express + tRPC 11 (superjson) – jedno wejście `/api/trpc` |
| Baza | SQLite przez Drizzle ORM (`@libsql/client`), migracje SQL w `drizzle-sqlite/` |
| Testy | Vitest – logika bez bazy w plikach `*Logic.ts` + `*.test.ts` |

### Struktura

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

### Uruchomienie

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

#### Dwa tryby

* **Serwer (`PANEL_LOGIN=1`)** – logowanie loginem i hasłem. Dział (biuro, magazyn, produkcja, zakupy) jest
  przypisany do konta. Serwer sprawdza dostęp do danych klientów, funkcji administratora i uprawnienia
  do konkretnych akcji; ograniczenia pozostałych sekcji działu pilnuje na razie interfejs (zob. „Co dalej”). Uprawnienia: pracownik / kierownik (podgląd wszystkich działów) /
  administrator (konta, kopie bazy). Konta zakłada administrator w Ustawienia → Konto → Konta i działy.
* **Laptop (bez `PANEL_LOGIN`)** – jedno wspólne konto, dział wybierany w przeglądarce. Wersja na laptopa to jeden
  plik: `pnpm build:laptop` → `build/server.mjs` + `dist/public`.

### Dane

* Baza: plik SQLite (`DATABASE_FILE`). Kopie: folder `kopie/` obok bazy (codziennie, 14 ostatnich) i ręcznie
  w Ustawienia → Kopie zapasowe.
* Klucz konta serwisowego Google (Arkusze) jest zapisany w bazie w postaci zaszyfrowanej (AES-256-GCM). Klucz szyfrujący
  jest dziś wyprowadzany z `JWT_SECRET` – osobny klucz szyfrowania jest na liście planów.
* Pliki dla przeglądarki (`/api/kopie`, `/api/pliki`) wymagają zalogowania; kopie bazy – administratora.

### Zasady pracy

1. Każda zmiana: zrzuty ekranu do zatwierdzenia → piaskownica → test → strona.
2. Przed wgraniem: kopia bazy.
3. Każda wgrana zmiana ma wpis w `client/src/changelog.ts` (pokazuje się w „Co nowego”).
4. Interfejs po polsku, prostymi słowami; tryb ciemny i telefon sprawdzane przy każdej zmianie.
5. Formatowanie: `pnpm format` (Prettier, 100 znaków w linii).
