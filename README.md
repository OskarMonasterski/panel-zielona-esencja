# Panel operacyjny BOK — Zielona Esencja

Panel zarządza wspólnym rejestrem **Reklamacji**, **Zwrotów**, katalogiem Magazyn DE i pakietami Zamówień DE.

## Google Sheets

### Reklamacje i Zwroty

W konfiguracji głównego modułu podaj identyfikator centralnego pliku Google Sheets oraz dane konta serwisowego JSON. Panel:

- odczytuje i zapisuje reklamacje w zakładkach nazwanych miesiącem i rokiem, np. `Sierpień 2026`;
- odczytuje i zapisuje zwroty w dedykowanej zakładce `Zwroty`;
- nie wysyła lokalnego autora do arkusza;
- po ręcznym odświeżeniu wykonuje rekonsyliację rekordów i usuwa z widoku rekordy oznaczone/usunięte poza aplikacją zgodnie z aktualnym źródłem.

Zakładka `Zwroty` powinna używać tego samego układu nagłówków co zakładki miesięczne. Jeśli jej nie ma, zapis pierwszego zwrotu utworzy ją automatycznie.

### Magazyn DE i Zamówienia DE

Moduł FBA używa niezależnej konfiguracji arkusza. Wymagane zakładki:

- `FBA_Katalog_Pojedyńcze` — katalog produktów pojedynczych;
- `FBA_Katalog_Zestawy` — katalog zestawów;
- `Katalog_Pojedyńcze` — źródło autocomplete dla Zamówień DE, z kolumnami `EAN / SKU | Nazwa PL | Waga | Nazwa DE`;
- `FBA_Zamówienia_DE` — zapis pozycji zamówień i danych magazynowych.

## Webhook Apps Script

Widok Magazyn DE generuje gotowy skrypt Apps Script. Po instalacji wyzwalacza `onEdit`/`onChange` skrypt wysyła `POST` na endpoint `/api/webhooks/fba` z nagłówkiem `x-fba-webhook-token`. Webhook czyści znacznik cache, odświeża dane i rekonsyliuje usunięte wiersze.

## Wspólny widok zespołu

Reklamacje i Zwroty są współdzielone przez zespół — rekordy nie są filtrowane po `userId`. Profil autora jest lokalną informacją w panelu. Sidebar pokazuje obecność użytkowników: zielona kropka oznacza heartbeat odebrany w ciągu ostatnich 90 sekund.

## Uruchomienie

```bash
pnpm install
pnpm test
pnpm exec tsc --noEmit
pnpm build
```
