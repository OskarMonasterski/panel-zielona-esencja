# Project TODO

- [x] Model zgłoszenia obejmujący: Numer zamówienia, Typ sprawy, Przyczyna, Kanał, RW, Produkt, Notes, miesiąc i znaczniki czasu
- [x] Zachowanie dokładnych polskich etykiet i wartości dropdownów z wymagania
- [x] Formularz dodawania zgłoszenia z walidacją wymaganych pól
- [x] Lista/tabela wszystkich zgłoszeń z sortowaniem
- [x] Filtry kolumnowe dla Typ sprawy, Kanał i RW
- [x] Edycja inline bezpośrednio w wierszu tabeli
- [x] Usuwanie zgłoszeń z potwierdzeniem
- [x] Segmentacja miesięczna przez zakładki Lipiec i Sierpień
- [x] Liczniki i stany pustej listy dla miesięcy
- [x] Backend tRPC i operacje CRUD dla zgłoszeń
- [x] Schemat bazy danych i migracja tabeli zgłoszeń
- [x] Konfiguracja Google Sheets wybierana przez użytkownika, bez hardcodowania poświadczeń
- [x] Bezpieczne przechowywanie konfiguracji integracji po stronie serwera
- [x] Synchronizacja tworzenia i edycji zgłoszeń z wybranym arkuszem Google Sheets
- [x] Interfejs statusu synchronizacji i komunikaty błędów
- [x] Panel ustawień integracji z polami Spreadsheet ID, nazwa zakładki i dane dostępowe
- [x] Industrialny dashboard w jasnej, monochromatycznej palecie szarości
- [x] Responsywność desktop/tablet/mobile i czytelność interfejsu
- [x] Testy Vitest dla walidacji i procedur CRUD/synchronizacji
- [x] Weryfikacja typów, builda i podglądu strony
- [x] Zapis końcowego checkpointu projektu

## Uzupełnienia jakościowe

- [x] Dodać realne liczniki dla obu zakładek miesięcznych
- [x] Zabezpieczyć poświadczenia Google po stronie serwera lub jasno ograniczyć ich ekspozycję
- [x] Ujednolicić komunikat i działanie trybu API key względem synchronizacji zapisu
- [x] Wyświetlać szczegóły syncError użytkownikowi
- [x] Dodać testy logiki synchronizacji Google Sheets
- [x] Uruchomić pełny build produkcyjny
- [x] Zapisać końcowy checkpoint projektu

## Ostatnie doprecyzowania

- [x] Jasno ograniczyć tryb API key do testu/odczytu i zablokować zapisy z komunikatem w UI
- [x] Pokazać syncError jako widoczny komunikat dostępny również na mobile
- [x] Rozszerzyć testy synchronizacji o sukces, błąd API i tryb API key

## Finalne testy integracyjne

- [x] Umożliwić testowanie bieżącej konfiguracji Google Sheets przed zapisem
- [x] Dodać test błędu API Google Sheets

## Import bieżącego wydania

- [x] Zaimportować aplikację BOK z dostarczonego archiwum i uruchomić ją w środowisku projektu

## Wersja docelowa panelu BOK — Zielona Esencja

- [x] Rozszerzyć model zgłoszenia o opcjonalne pola: data, numer reklamacji, kwota, waluta, status oraz lokalny autor
- [x] Usunąć oznaczenia pól obowiązkowych i walidację wymaganych pól z formularza oraz procedur tworzenia i edycji
- [x] Dodać duplikowanie zgłoszenia z formularzem wypełnionym danymi źródłowymi
- [x] Dodać widok pojedynczego zgłoszenia zoptymalizowany pod wydruk i zapis do PDF
- [x] Dodać lokalny wybór autora oraz zarządzanie czterema profilami pracowników
- [x] Przebudować pasek górny o selektor pracownika, odnośnik do Arkusza Google i konfigurację integracji
- [x] Wdrożyć zwijany panel boczny bez pozycji integracji oraz uproszczony nagłówek Rejestr zgłoszeń
- [x] Zastosować paletę, typografię, kształty i badge’e zgodne z księgą marki Zielona Esencja
- [x] Dodać kafelki sum kwot w PLN i EUR oraz filtry miesiąca, roku i wyszukiwania
- [x] Dodać eksport bieżącej tabeli do pliku CSV
- [x] Zmienić synchronizację Google Sheets na osobne zakładki miesiąc-rok tworzone automatycznie
- [x] Dodać pobieranie aktualnej listy zgłoszeń z Google Sheets podczas odświeżenia panelu, bez wysyłania lokalnego autora
- [x] Uzupełnić testy jednostkowe, kontrolę typów, kompilację i weryfikację interfejsu docelowego panelu

## Moduł Niemcy FBA

- [x] Zaprojektować model danych dla produktów pojedynczych, zestawów FBA, składników oraz zamówień DE
- [x] Dodać pozycję Niemcy FBA do nawigacji oraz umożliwić pełne ukrycie panelu bocznego z dyskretnym przyciskiem przywracania
- [x] Wdrożyć zakładkę Zestawy z kolumnami SKU zestawu, składnikami i ilościami, kosztem pakowania, mapą powiązań i dostępnością komponentów
- [x] Wdrożyć zakładkę Produkty pojedyncze z kolumnami SKU, EAN, wagą, wymiarami, dostawcą i ceną zakupu
- [x] Dodać edytowalną siatkę zamówień DE z nawigacją Tab i Enter, wyszukiwaniem produktu po SKU oraz nazwie i walidacją dodatnich liczb całkowitych
- [x] Dodać serwerowy cache danych Google Sheets ograniczający częstotliwość odczytu API
- [x] Dodać zabezpieczony punkt odbioru webhooku z Google Apps Script aktualizujący dane po ręcznej zmianie magazynowej
- [x] Umożliwić synchronizację z jednym centralnym plikiem Google Sheets oraz słownik statusów dla zakładki zamówień
- [x] Przygotować skrypt Google Apps Script z wyzwalaczem onEdit i instrukcję bezpiecznej konfiguracji webhooku
- [x] Dodać testy danych FBA, walidacji ilości, cache’u i webhooku oraz zweryfikować interfejs na desktopie i mobile

## Korekta modułu Niemcy FBA — struktura arkusza

- [x] Przeanalizować zakładki i rzeczywiste nagłówki przesłanego pliku ProduktyFBA
- [x] Ukrywać panel boczny w 100% i pozostawić tylko dyskretny przycisk jego przywracania
- [x] Przenieść status Sheets i webhooka do prawego górnego rogu oraz dodać przycisk otwarcia Google Sheets
- [x] Usunąć zakładkę Google Sheets i webhook z głównej listy zakładek FBA
- [x] Powiązać zielone podświetlenie kafelków KPI z aktywną zakładką
- [x] Uprościć tabelę Produktów pojedynczych do nazwy PL, kodu EAN/SKU i ilości w kartonie jednostkowym
- [x] Uprościć tabelę Zestawów do nazwy PL/DE, SKU zestawu i ilości w kartonie jednostkowym
- [x] Dopasować siatkę Zamówień DE do statusu, uwag magazynu, EAN/SKU, nazwy PL, gramatury/opakowania, ilości i tytułu Amazon DE
- [x] Uzupełnić testy, kontrolę typów, kompilację oraz weryfikację desktopową i mobilną korekty FBA

## Synchronizacja i katalog produktów FBA

- [x] Przeanalizować obecny mechanizm cache’u, webhooku i pobierania usuniętych wierszy z Google Sheets
- [x] Wprowadzić wspólny model produktów z typem, nazwą PL/DE, kodem EAN/SKU, pakownością i statusem Aktywny/Zarchiwizowany
- [x] Zaimportować rzeczywiste Produkty pojedyncze i Zestawy z pliku ProduktyFBA do bazy danych
- [x] Wydzielić jeden globalny Sidebar działający identycznie na stronie BOK i w module FBA
- [x] Dodać Live Search oraz przełącznik filtrujący produkty pojedyncze i zestawy
- [x] Zastąpić stały wiersz dodawania produktu formularzem w modalu oraz zachować szybką edycję ilości kartonowej w tabeli
- [x] Zapewnić odświeżanie lokalnego cache’u po edycji, dodaniu i usunięciu wiersza w Google Sheets
- [x] Dodać obsługę statusu Aktywny/Zarchiwizowany i ukrywanie usuniętych bądź zarchiwizowanych pozycji w widoku aplikacji
- [x] Uaktualnić Apps Script i zabezpieczony webhook dla zmian, dodawania i usuwania danych w Sheets
- [x] Dodać testy synchronizacji i importu oraz zweryfikować widok na desktopie i mobile
- [x] Dodać test parsera importu Excel: mapowanie kolumn, kartonów i podział na produkty pojedyncze oraz zestawy

## Niezależny arkusz Google Sheets — Niemcy FBA

- [x] Przeanalizować obecną konfigurację FBA względem nowego arkusza `1acb0lJRQKr_6CcpfNYih_sxDFRigkvyMJHCFpwepfIg`
- [x] Wydzielić konfigurację połączenia FBA od istniejącej integracji Reklamacji
- [x] Dodać ustawienia identyfikatora arkusza oraz osobnych zakładek `FBA_Katalog_Pojedyncze` i `FBA_Katalog_Zestawy`
- [x] Zmienić odczyt aktywnej kategorii FBA na bezpośrednie pobieranie z odpowiedniej zakładki nowego arkusza
- [x] Zmienić tworzenie produktu na dopisywanie wiersza do odpowiedniej zakładki katalogu FBA
- [x] Zaktualizować skrypt Apps Script i webhook dla edycji, dodawania oraz usuwania wierszy w nowym arkuszu FBA
- [x] Dodać testy niezależnej konfiguracji i synchronizacji oraz zweryfikować interfejs FBA
- [x] Odczytywać aktywną zakładkę nowego Google Sheets przy wejściu do FBA i przełączeniu kategorii, a następnie odświeżać lokalny widok bez czekania na polling
- [x] Ujednolicić obszar danych FBA dla wszystkich profili zespołu zamiast wiązać katalog i konfigurację z bieżącym kontem użytkownika
- [x] Wprowadzić stabilny identyfikator wspólnego workspace FBA zamiast heurystyki pierwszego rekordu katalogu lub konfiguracji
- [x] Skierować zamówienia DE do tego samego workspace FBA co katalog i konfiguracja
- [x] Dodać testy potwierdzające wspólny katalog, ustawienia i zamówienia DE dla różnych profili użytkowników
- [x] Dodać test dwóch profili odczytujących oraz edytujących ten sam katalog przez `fbaCatalogRouter`

## Bieżąca iteracja — Zamówienia DE
- [x] Naprawić odstępy i pełne chowanie globalnego Sidebaru
- [x] Zmienić nazwę Niemcy FBA na Magazyn DE
- [x] Dodać trasę i nawigację Zamówienia DE
- [x] Dodać katalogowe autocomplete z autofillem danych produktu
- [x] Zsynchronizować lokalny stan autocomplete z aktualnym draftem po autofillu, resecie i odświeżeniu
- [x] Dodać testy wyszukiwania autocomplete, autofillu i resetu formularza
- [x] Dodać zapis do FBA_Zamówienia_DE oraz synchronizację webhooka
- [x] Dodać drukowanie / pobieranie PDF listy kompletacyjnej
- [x] Przejść testy, typy, build i weryfikację desktop/mobile
- [x] Dodać rzeczywisty test resetu formularza po zapisaniu zamówienia
- [x] Wysyłać pełny edytowany wiersz zamówienia z Apps Script do webhooka
- [x] Obsłużyć usunięcie wiersza zamówienia przez rekonsyliację lub webhook
- [x] Wykonać osobną weryfikację mobile nowych tras
- [x] Zapisać checkpoint po zakończeniu zmian


## Bieżąca iteracja — Katalog_Pojedyńcze i uproszczenie widoków
- [x] Usunąć kafel Zamówienia DE oraz zakładkę Zamówienia DE z widoku Magazyn DE
- [x] Ujednolicić container Google Sheets i akcje nagłówka na Magazyn DE oraz Zamówienia DE
- [x] Dodać konfigurację/odczyt zakładki Katalog_Pojedyńcze z kolumnami EAN/SKU, Nazwa PL, Waga, Nazwa DE
- [x] Podłączyć autocomplete Zamówień DE do żywego katalogu Katalog_Pojedyńcze
- [x] Uzupełniać po wyborze produktu Nazwa PL, Waga i Nazwa DE oraz zachować EAN/SKU
- [x] Uprościć kolumny tabeli Zamówień DE do EAN/SKU, Nazwa PL, Waga, Nazwa DE, Kartony/Ilość, Status
- [x] Dodać testy nowego parsera katalogu, autocomplete i mapowania zamówień
- [x] Przejść testy, typy, build i weryfikację desktop/mobile
- [x] Zapisać checkpoint po zakończeniu zmian

## Korekta przed checkpointem
- [x] Usunąć dodatkową kolumnę akcji z siatki Zamówień DE albo przenieść akcje poza tabelę
- [x] Dodać test endpointu autocomplete i mapowania danych katalogowych do payloadu zamówienia
- [x] Zapisać nowy checkpoint po zmianach Katalog_Pojedyńcze, cleanupie Magazyn DE i przebudowie Zamówień DE

## Poprawka autocomplete — overflow tabeli
- [x] Renderować menu podpowiedzi poza kontenerem tabeli przez portal lub pozycjonowanie fixed
- [x] Zapewnić aktualizację pozycji przy scrollu, resize i zmianie zawartości pola
- [x] Dodać test/render verification, że lista nachodzi na elementy poniżej i nie rozciąga karty
- [x] Przejść testy, typy, build oraz desktop/mobile QA
- [x] Zapisać checkpoint poprawki

## Domknięcie dowodów poprawki autocomplete
- [x] Dodać rzeczywisty test/render verification otwartego autocomplete w portalu, z asercją document.body i brakiem wpływu na wysokość kontenera
- [x] Wykonać osobną weryfikację desktop otwartego autocomplete na /zamowienia-de
- [x] Ponownie potwierdzić QA poprawki autocomplete po powyższych dowodach
