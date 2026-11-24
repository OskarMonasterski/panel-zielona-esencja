# Założenia uruchomienia strony BOK

## Specyfikacja referencyjna

Dostarczone przez użytkownika archiwum `zgloszenia-bok-de2026.zip` jest źródłem prawdy dla układu, stylu, funkcji i zasobów aplikacji. Zadanie polega na **uruchomieniu istniejącej aplikacji**, a nie na jej przeprojektowaniu; kod zostanie zachowany w możliwie niezmienionej formie, z korektami wyłącznie koniecznymi do uruchomienia w bieżącym środowisku.

## Decyzje stylistyczne

Nie wprowadzam nowej identyfikacji ani dodatkowych materiałów wizualnych. Wygląd po uruchomieniu będzie wynikał bezpośrednio z dostarczonego projektu, aby zachować zgodność z dotychczasową stroną BOK.

## Aktualizacja kierunku — wersja docelowa Zielona Esencja

### Najważniejsze ustalenia z księgi marki

- Marka operuje ciemnym, głębokim tłem zielonym z mocnym kontrastem limonkowo-zielonych nagłówków i akcentów.
- Układy są oszczędne, nowoczesne i geometryczne: duże nagłówki, szerokie marginesy, prostokątne bloki z miękkim zaokrągleniem oraz delikatne linie konturowe.
- W materiałach dominują wysokokontrastowe zestawienia: bardzo ciemna zieleń, jasna zieleń akcentowa, jasny tekst pomocniczy oraz fotografie osadzone w szerokich kartach.
- Hierarchia wizualna bazuje na dużym display typography i minimalistycznych detalach interfejsu.

### Przeniesienie marki do panelu BOK

- Główne tło aplikacji: jasne, ciepłe `#F6F5F0`, aby zachować czytelność tabel i formularzy.
- Nawigacja boczna, nagłówki sekcji i mocne kontenery: ciemna zieleń `#003420`.
- Główne CTA i stany aktywne: soczysta zieleń `#1A791F` oraz jaśniejszy akcent `#7BCF21`.
- Tekst podstawowy: `#102120`, pomocnicze powierzchnie i badge’e miękkie, z dodatkiem miętowego tła `#C6FCBC`.
- Typografia: `Sora` dla nagłówków panelu i kart podsumowujących; `Montserrat` lub `Mulish` dla formularzy, tabel i etykiet.
- Kształty: promienie 12–16 px, cienkie obramowania, oszczędne ikony 2 px i lekkie cienie zamiast ciężkich ramek.

### Kierunek funkcjonalny panelu

- Panel pozostaje narzędziem operacyjnym z boczną nawigacją, ale pozycja integracji zostaje usunięta z lewego menu i przeniesiona do prawego górnego rogu.
- Widok główny ma eksponować formularz zgłoszenia, kafelki sum walutowych, filtry miesiąc/rok/wyszukiwanie oraz tabelę zgłoszeń z badge’ami walut i kanałów.
- W tabeli trzeba przewidzieć akcje: edycja, usuwanie, duplikowanie oraz czysty wydruk pojedynczego zgłoszenia.
- Integracja Google Sheets musi stać się dwukierunkowa: odczyt przy starcie, zapis do zakładek miesięczno-rocznych i automatyczne tworzenie brakujących kart.

## Rozważone kierunki interfejsu

### 1. Operational Evergreen — wybrany

Lekki, jasny obszar roboczy zestawiony z ciemnozielonym, zwijanym panelem bocznym. Formularz jest rozłożony w szerokiej karcie, a poniżej znajduje się czytelna tabela z badge’ami, filtrami i skróconymi akcjami. Duże liczby w dwóch kartach walutowych i graficzny, liściasty akcent budują rozpoznawalność marki bez obciążania codziennej pracy zespołu. Ten kierunek najlepiej równoważy dużą liczbę pól, tabelaryczny charakter danych oraz ton marki Zielona Esencja.

### 2. Dense Control Room

Wariant o bardzo gęstej siatce: mały formularz boczny i centralna tabela z maksymalną liczbą widocznych kolumn. Dawałby wysoką wydajność pracy przy dużej liczbie zgłoszeń, ale osłabiałby odczucie marki i ograniczał przestrzeń dla funkcji kopiowania, wydruku oraz informacji o synchronizacji.

### 3. Card-first Caseboard

Wariant z kartami zgłoszeń i priorytetową prezentacją statusów. Byłby atrakcyjny wizualnie, lecz nieoptymalny dla kontroli wielu numerów zamówień, filtrowania oraz eksportu CSV. Nie wybieram go ze względu na operacyjny charakter narzędzia.

## Decyzja implementacyjna

Wdrażam **Operational Evergreen**. Zachowuję dedykowany układ `Home` zamiast ogólnego komponentu `DashboardLayout`, ponieważ gotowy komponent ma ogólne menu i stopkę profilu, których nie da się wykorzystać bez nadpisania jego podstawowej struktury. Bieżący panel wymaga specyficznego, zwijanego lewego panelu z kontrolą na krawędzi oraz zestawu akcji w prawym górnym rogu.

## Kontrakt danych i synchronizacji

| Obszar | Decyzja |
| --- | --- |
| Zgłoszenie | Wszystkie pola formularza są opcjonalne. Przechowuję nową datę zgłoszenia, numer reklamacji, kwotę, walutę, status i autora lokalnego. |
| Filtrowanie | Miesiąc i rok wynikają z daty zgłoszenia; tabela przyjmuje niezależne filtry miesiąca, roku oraz wyszukiwarki. |
| Autor | Autor jest lokalnym profilem zespołu BOK i nie jest serializowany do Google Sheets. |
| Arkusz Google | Każdy zapis lub aktualizacja używa zakładki nazwanej `Miesiąc RRRR`; brakująca zakładka jest tworzona automatycznie z nagłówkami. |
| Odczyt | Podczas wejścia do panelu dane są pobierane z Google Sheets i scalane z lokalną bazą według trwałego identyfikatora zgłoszenia. |
| Dane w Arkuszu | Arkusz przechowuje ukryty dla użytkownika techniczny identyfikator w pierwszej kolumnie, a następnie pola biznesowe. Dzięki temu import nie duplikuje rekordów i może aktualizować istniejące wiersze. |

## Moduł Niemcy FBA — rozważone kierunki

### 1. FBA Workspace — wybrany

Osobna przestrzeń robocza dostępna z nawigacji panelu BOK. Widok dzieli zadania na trzy zwarte zakładki: zestawy, produkty pojedyncze i edytowalne zamówienia DE. Bazy produktów pozostają tabelami operacyjnymi, zaś zamówienia są siatką przypominającą arkusz, z pojedynczą osią pracy i sterowaniem klawiaturą. To rozwiązanie utrzymuje dużą pojemność danych bez wprowadzania osobnej, niepowiązanej aplikacji.

### 2. Kreator wysyłek krok po kroku

Wariant z formularzem nagłówka zamówienia, wyborem produktów, a następnie potwierdzeniem. Ułatwia wdrożenie nowych osób, ale zbyt wolno obsługuje seryjne korekty magazynowe i nie realizuje wymogu edytowalnej siatki.

### 3. Czyste lustro Arkusza Google

Wariant prezentujący niemal bezpośrednio dane arkusza w aplikacji. Minimalizuje model lokalny, ale wymagałby odpytywania API przy większości interakcji, jest podatny na limity i nie zapewnia dobrej walidacji ani wyszukiwania po SKU.

## Decyzja implementacyjna FBA

Wdrażam **FBA Workspace**. Lokalne tabele MySQL są warstwą operacyjną oraz cache’em danych, natomiast jeden centralny plik Google Sheets pozostaje wspólną powierzchnią współpracy magazynu. Zdarzenia zmian z magazynu będą kierowane z **instalowalnego** wyzwalacza edycji Apps Script do uwierzytelnionego punktu aplikacji. To ważne, ponieważ proste wyzwalacze nie mogą korzystać z usług wymagających autoryzacji, zaś wyzwalacze instalowalne mogą wysyłać żądania HTTP [1][2].

| Obszar | Decyzja |
| --- | --- |
| Centralny arkusz | Jeden plik z kartami `FBA_Zestawy`, `FBA_Produkty` i `FBA_Zamówienia_DE`. |
| Cache | Aplikacja zapisuje dane FBA lokalnie i odczytuje je z bazy; wywołanie Google Sheets jest wymuszane tylko ręcznie lub podczas inicjalnej konfiguracji. |
| Webhook | Apps Script wysyła podpisane żądanie POST po ręcznej edycji magazynowej, a aplikacja aktualizuje lokalny wiersz oraz znacznik cache. |
| Bezpieczeństwo | Token webhooku jest przechowywany zaszyfrowany po stronie serwera, a żądanie musi zawierać go w nagłówku. |
| Walidacja ilości | Warstwa interfejsu i procedura serwera dopuszczają wyłącznie dodatnie liczby całkowite. |

## Rekonsyliacja katalogu FBA

Google Apps Script rozróżnia instalowalne zdarzenia `EDIT`, `INSERT_ROW` i `REMOVE_ROW`. Webhook katalogu nie próbuje rozpoznać usuniętej pozycji wyłącznie po numerze wiersza; po każdym takim zdarzeniu uruchamia pełne porównanie zakładek katalogu z lokalnym cache’em. Rekordy nieobecne w arkuszu są oznaczane jako zarchiwizowane, dlatego automatycznie znikają z widoku aplikacji, zachowując historię w bazie [2].

## References

[1] [Google Apps Script — Simple Triggers](https://developers.google.com/apps-script/guides/triggers)

[2] [Google Apps Script — Installable Triggers](https://developers.google.com/apps-script/guides/triggers/installable)

[3] [Google Apps Script — Event Objects](https://developers.google.com/apps-script/guides/triggers/events)
