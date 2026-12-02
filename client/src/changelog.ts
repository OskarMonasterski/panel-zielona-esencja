/** „Co nowego” – lista zmian w panelu (najnowsze na górze). Uzupełniana przy każdym wgraniu. */
export type ChangeEntry = { date: string; title: string; items: string[] };
export const CHANGELOG: ChangeEntry[] = [
  { date: "2026-12-02", title: "Czytelniejszy wygląd całego panelu", items: [
    "Panel: większy i ciemniejszy drobny tekst w tabelach, kartach i podpisach.",
    "Panel: jednolite przyciski (zielony – główna akcja, biały – zwykła, czerwony – usuwanie) i jeden wygląd zakładek.",
    "Panel: zamiast „Wczytywanie…” szary zarys tabeli; puste miejsca z podpowiedzią i przyciskiem.",
    "Pulpit: domyślnie 8 najważniejszych widżetów (resztę włączysz w „Dostosuj pulpit”), nazwy produktów w szerszej kolumnie.",
    "Sprzedaż: widok kompaktowy / pełny tabeli.",
    "Zamówienia, Menedżer, Surowce: nagłówek tabeli zostaje na górze przy przewijaniu.",
  ] },
  { date: "2026-12-02", title: "Czytelniejsze Ustawienia, Co nowego i Pulpit", items: [
    "Sprzedaż: miesiące (słupki) tworzą się same z arkusza „Braki” – listopad już jest, kolejne dojdą 1. dnia każdego miesiąca.",
    "Ustawienia podzielone na grupy (Ogólne, Powiadomienia, System), większe litery i odstępy.",
    "„Co nowego”: zmiany pogrupowane według działów, starsze aktualizacje zwinięte.",
    "Pulpit: usunięte przyciski „Wszystkie produkty” i „Kategoria A”; „Dostosuj pulpit” w prawym rogu.",
    "Pulpit: kliknięcie produktu w „Najlepiej sprzedające się” otwiera kartę produktu (jak w Sprzedaży).",
    "Wysyłka: szt. w małym kartonie (zestaw) i łączna liczba sztuk produktu.",
  ] },
  { date: "2026-12-01", title: "Poprawki: sprzedaż i wysyłki", items: [
    "Sprzedaż: filtr „tylko FBA / tylko FBM” działa także bez wybranej kategorii.",
    "Sprzedaż: nagłówek tabeli zostaje na górze przy przewijaniu.",
    "Wysyłka: przy dodawaniu produktu pole „Szt. w kartonie” i podpowiedzi (karton zbiorczy, ostatnio pakowane po, sprzedaż i zapas FBA); szt./karton można poprawić w tabeli.",
    "Subiekt: surowce z dopiskiem NZ (nie zamawiać) są pomijane przy wczytywaniu stanów.",
  ] },
  { date: "2026-12-01", title: "Wysyłki FBA, stany z Subiekta, kartka dla produkcji", items: [
    "Nowy moduł Wysyłki FBA: plan wyjazdów pon–pt (poniedziałek 2 auta, można dodać auto), orientacyjne zapełnienie palet i licznik spakowanych kartonów.",
    "Wysyłka działa jak zamówienie: klikasz i widzisz listę produktów. Pod każdym produktem wgrywasz etykietę FBA i DHL (PDF), magazyn je drukuje.",
    "MM przeniesione z zamówień do wysyłek; magazyn odhacza MM, spakowane kartony, „Brak towaru” i „Auto wyjechało” (wysyłka trafia do archiwum).",
    "„Dodaj z zamówień (FBA)”: część FBA z zamówień wysłanych na produkcję – ile zrobiono i ile jeszcze nie ma w wysyłkach.",
    "Listy przewozowe i MM zniknęły z zamówień – są teraz w Wysyłkach.",
    "Sprzedaż → Surowce i zakupy: „Wczytaj stany z Subiekta” (plik Excel albo wklejona lista) – za pierwszym razem sprawdzasz pary nazw, potem dopasowują się same.",
    "Kartka dla produkcji: tylko nazwa, EAN, ile zrobić, ile zrobiono, kto i data.",
  ] },
  { date: "2026-12-01", title: "Zakupy w Sprzedaży, konfiguracja w Menedżerze", items: [
    "Sprzedaż FBA/FBM: w szufladzie produktu „Nie zamawiamy” z przypomnieniem, notatka, stan surowca, na ile starczy i dostępność od zakupów.",
    "Sprzedaż FBA/FBM: nowa zakładka „Surowce i zakupy” – stany kg, sprzedaż z 30 dni, na ile starczy, statusy zakupów, braki z produkcji.",
    "Na liście w Sprzedaży widać plakietki: Nie zamawiamy, przypomnienie, status zakupów, notatka.",
    "Stan surowca w kg mogą wpisywać zakupy, produkcja i biuro – przy stanie widać, kto go wpisał.",
    "Menedżer produktów: tylko konfiguracja – dane produktu, przypisanie surowca; zakładka Surowce do porządków (nowy surowiec, zmiana nazwy, łączenie duplikatów, statusy).",
    "Mały wykres miesięcy w karcie produktu z podpisami; przełącznik jasny/ciemny tylko w Ustawieniach.",
  ] },
  { date: "2026-11-30", title: "Ustawienia, kopie zapasowe, porządki", items: [
    "Nowe Ustawienia (koło zębate na górnym pasku): tryb jasny/ciemny, górny pasek, podpis, progi powiadomień, dymki Windows, kopie zapasowe, autostart.",
    "Automatyczna kopia bazy raz dziennie (14 ostatnich dni) + „Zrób kopię teraz” i pobieranie.",
    "Powiadomienia: usuwanie pojedynczo, „Usuń przeczytane” i „Wyczyść”.",
    "„Z braków”: zamiast przycisków – wyszukiwarka i Filtr (kategoria, „Nie zamawiamy”, FBA, już w zamówieniu); zaznaczanie dotyczy widocznych.",
    "Karta produktu: sprzedaż miesięczna z liczbami i zmianą % miesiąc do miesiąca.",
    "„Surowiec potrzebny na zamówienia”: od razu widać, na co surowiec jest potrzebny, i przycisk „Otwórz surowiec”.",
    "Pinezka górnego paska przeniesiona na prawą stronę paska skrótów; usunięty zdublowany skrót „Kategoria A”.",
  ] },
  { date: "2026-11-30", title: "Poprawki: zamówienia, sprzedaż, surowce", items: [
    "„Z braków”: zaznacz / odznacz wszystkie jednym kliknięciem (oraz szybkie wybory: bez „Nie zamawiamy”, tylko kat. A, tylko z FBA).",
    "Przy dodawaniu produktu do zamówienia: stan FBA i magazynu, sprzedaż, zapas i sugestia z braków – w wyszukiwarce i na karcie produktu; po najechaniu na produkt w zamówieniu pokazuje się karta jak w Sprzedaży.",
    "Sprzedaż: kolumny Stan FBA (dostępne + w drodze) i Stan magazyn.",
    "Brak zgłoszony przez produkcję = brak surowca: liczy się do „brak surowca”, widać go przy surowcu (zakładka Surowce i „Surowiec potrzebny na zamówienia”).",
    "Zakupy po kliknięciu powiadomienia o braku trafiają prosto do surowca; przy surowcu widać sprzedaż z 30 dni (szt. i kg).",
    "Górny pasek chowa się przy przewijaniu w dół (pinezka na pasku przypina go na stałe); karta produktu nie jest już ucinana.",
  ] },
  { date: "2026-11-27", title: "Muzyka 🎵", items: ["Mały odtwarzacz na górnym pasku – dodajesz własne pliki MP3 ze swojego komputera (zostają tylko w Twojej przeglądarce)."] },
  {
    date: "2026-11-27", title: "Zamówienia – poprawki i nowe funkcje", items: [
      "Dwa listy przewozowe przy zamówieniu: List FBA i List DHL (PDF do pobrania jednym kliknięciem).",
      "Wyraźne oznaczenie PILNE – pilne pozycje zawsze na górze, także u produkcji.",
      "Wpisywanie wykonania w oknie na środku ekranu, z potwierdzeniem „zapisano: X szt., wykonał(a) …”.",
      "Potwierdzenie podpisu „Podpisujesz się jako” – bez imienia panel poprosi o nie przed zapisaniem.",
      "Notatki do zamówienia jak czat – wpisy z produkcji, braki i korekty pojawiają się same.",
      "Przyciski „Zapisz szkic” i „Wyślij na produkcję” na dole szkicu.",
      "Produkcja może zgłosić brak (np. surowiec zepsuty) – pozycja świeci na czerwono, biuro decyduje.",
      "Po wysłaniu na produkcję ilości są zablokowane – zmiana tylko przez „Korekta” z powodem.",
      "Archiwum dla zakończonych zamówień i usuwanie pomyłek (tylko biuro).",
    ],
  },
  {
    date: "2026-11-27", title: "Ogólne", items: [
      "Jeden układ nazw: nazwa polska, pod nią nazwa niemiecka i EAN – w Sprzedaży, Produktach i Zamówieniach.",
      "„Nie zamawiamy” z przypomnieniem w jednym kroku: powód + kiedy sprawdzić ponownie (dzwonek, dymek Windows, Slack).",
      "Własne zadania w „Do zrobienia” na Pulpicie (prywatne dla każdej osoby).",
      "Nowe widżety Pulpitu: zamówienia w toku, terminy produkcji, brakujący surowiec, uwagi zakupów, magazyn (MM i listy), braki z produkcji, wstrzymane i przypomnienia, moje zadania, ostatnie zmiany, zero na FBA, porównanie miesięcy.",
      "Wyjaśnienie, jak liczona jest „Zmiana sprzedaży”.",
      "Zgłaszanie błędów (trafiają też na Slacka #strona_poprawki) i „Co nowego” na górnym pasku.",
      "Te same nazwy w menu i na pasku skrótów.",
    ],
  },
  {
    date: "2026-11-27", title: "Zamówienia i ulepszenia sprzedaży", items: [
      "Nowy moduł Zamówienia: szkic → produkcja → magazyn, postęp, surowiec bez dzielenia pozycji, MM.",
      "Czytelniejsze podpisy, kategorie z podpisem FBA/FBM, wykres miesięczny w karcie produktu w Sprzedaży.",
      "Stan produktu (FBA/FBM) w karcie w Menedżerze produktów.",
    ],
  },
  { date: "2026-11-26", title: "Menedżer produktów", items: ["Baza produktów i surowców ze starej strony, łączenie surowców, dostępność od zakupów, wstrzymanie zamawiania, eksport/import CSV."] },
];
export const CHANGELOG_VERSION = `${CHANGELOG[0].date}-${CHANGELOG.length}`;
