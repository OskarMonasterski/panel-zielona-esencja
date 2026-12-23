# Jak powstał Panel Zielona Esencja

*Historia projektu opowiedziana przez autora, Oskara Monasterskiego.*

## Po co to wszystko

Panel powstał przede wszystkim po to, żeby uprościć pracę: dokładniej liczyć stany FBA na Amazonie, łatwo
sprawdzać, na ile starczy towaru, i wiedzieć, ile trzeba zamówić, żeby utrzymać konkretny zapas.

## Etap 1: arkusz Google i Claude

Na początku był arkusz Google, który liczył stany FBA i FBM, pokazywał, ile towaru trzeba zamówić na dany
okres, i ostrzegał, czy w najbliższym czasie czegoś nie zabraknie. Przy współpracy z osobą odpowiedzialną za
zamawianie towaru okazało się to jednak za mało. Usiedliśmy razem i rozpisaliśmy, co powinno się znaleźć
w narzędziu i jakie funkcje ma pełnić.

Najpierw rozbudowałem arkusz o dane potrzebne do automatycznego liczenia stanów. Połączyłem agenta Claude
z Amazonem i dałem mu jasne polecenie: co może, a czego nie może robić, jak liczyć konkretne produkty i na
czym to w ogóle polega.

Tu pojawił się pierwszy problem. Claude musiał zrozumieć, jak liczymy pojedyncze sztuki, bo wysyłamy zestawy:
2 kg soli to nie jedna paczka 2 kg, tylko 2 × 1 kg. Tak było z wieloma produktami, a nie było to jasno opisane
w menedżerze produktów. W arkuszu powstała więc baza produktów z rozpisaniem, z czego składa się każdy zestaw.
Dlaczego nie opisać tego po prostu na Amazonie? Bo Amazon nie sumuje zestawów – do każdego trzeba wchodzić
osobno.

Gdy baza była gotowa, Claude zaczął liczyć stany FBA i FBM. Sprawdziliśmy jego wyniki i po dokładnym
wytłumaczeniu zasad liczył bezbłędnie. Dodaliśmy jeszcze dzienną historię sprzedaży, dzięki czemu widzieliśmy
wzrosty i spadki tydzień do tygodnia, a nie tylko z dnia na dzień. Automatyzacja zastąpiła ręczne
przeglądanie na Amazonie każdego produktu i rozbijanie go na zestawy.

## Etap 2: arkusz był gotowy, ale nieczytelny

Arkusz był kompletny, ale nieczytelny dla kogoś, kto nie znał zasad, według których powstał, albo po prostu
nie znał się na FBA. Do tego powstała osobna strona do zamawiania towaru i wysyłek na FBA – miała pomagać
produkcji wiedzieć, ile czego potrzebujemy, a magazynowi z góry, co pakujemy. Wyszła jednak okrojona, mało
intuicyjna i nieprzejrzysta.

Wtedy pojawił się pomysł: a gdyby zrobić jeden panel dla rynku zagranicznego? Z zamawianiem towaru,
wysyłkami i wszystkimi informacjami o sprzedaży w jednym miejscu, bez klikania po kilku stronach
i szukania danych.

## Etap 3: Panel operacyjny

Założenie było proste: panel ma być dla pracowników jasny, intuicyjny i konkretny. Układ celowo przypomina
narzędzia, z których zespół korzysta na co dzień przy sprzedaży na Amazonie – kto zna te ekrany, odruchowo
wie, gdzie szukać opcji. Kolorystyka pochodzi z brandbooka firmy.

**Pulpit** to centrum informacji. Każdy użytkownik i dział układa go pod siebie: wybiera i konfiguruje widżety,
ma proste notatki i powiadomienia dla swojego działu. Statystyki pochodzą z arkusza Google, który automatyzacja
Claude aktualizuje codziennie, tworząc bazę danych produktów. Z tej bazy wyrosły kolejne części panelu.

**Karta produktów** to baza produktów z możliwością edycji: nazwy, ilości w kartonie na FBA (gdy się zmienią),
notatki i alerty o problemach z produktem.

**Sprzedaż i zapasy** pokazuje kategorie A–D (od najlepiej do najsłabiej sprzedających się, aktualizowane
według sprzedaży), co wysłać na Amazon, aktualny stan na Amazonie i trendy. Z czasem doszła sezonowość
i sprzedaż miesięczna z wykresami, liczbami i procentami zmian.

**Wysyłki na FBA** mają własne menu z wyborem dnia wyjazdu (dzisiejszy dzień podświetla się i wybiera
automatycznie) oraz automatycznie liczoną liczbą palet i podjazdów. Na każdy dzień tworzy się osobna wysyłka,
żeby wszystko było posegregowane. Produkt dodaje się po nazwie albo kodzie EAN, a panel pokazuje, ile sztuk
pakujemy do kartonu – tak, żeby nawet nowy pracownik wiedział, jak pakować.

**Zamówienia do produkcji** działają podobnie, ale to cała lista potrzebnych produktów. Przy dodawaniu widać
od razu zapas, sprzedaż, prognozę, czy produkt jest pilny i ile sztuk idzie na nasz magazyn, a ile na FBA.
Produkcja zaznacza, co da radę zrobić, ile zabrakło do pełnego zamówienia i czy będą opóźnienia. Może też
dodać notatkę albo zgłosić wadliwą partię, co potem trafia do karty produktu.

**Surowce** odpowiadają na pytanie, czy w ogóle możemy coś wyprodukować. Stany surowców pochodzą z programu
magazynowego (Subiekt GT) i są automatycznie przeliczane na produkty. Wiemy więc, na ile możemy sobie pozwolić
w zamówieniu i ile zakupowiec musi wkrótce domówić.

**Terminy ważności** rozwiązały problem, którego wcześniej nikt systemowo nie pilnował – daty trzeba było
sprawdzać ręcznie co miesiąc albo częściej, gdy partia się wyprzedała. Teraz robimy kontrolę: zapisujemy, kto
ją zrobił i ile jest sztuk danej partii, a panel sam przypisuje każdą datę do kategorii z informacją, co
z takim towarem zrobić. Wyprzedana partia znika automatycznie, a nową magazyn po prostu skanuje i dodaje.
To ogranicza ryzyko, że wyślemy towar z krótkim terminem.

**Wiadomości** łączą platformy sprzedażowe w jednej skrzynce, żeby nie wchodzić na każdą osobno. Jest jasny
podział na Polskę i Niemcy, zakładki platform, oznaczenia, czy wiadomość wymaga odpowiedzi (według zasad danej
platformy), i własne szablony odpowiedzi.

## Dopracowanie i zabezpieczenia

Gotowy panel dostał jeszcze powiadomienia – w komunikatorze firmowym i w Windows – oraz raporty o wzrostach
sprzedaży, brakach i innych najważniejszych sprawach. Każdy dział ma własny widok i widzi tyle, ile potrzebuje,
żeby nie wchodzić innym w pracę. Logowanie kontami z przypisanym działem jest gotowe w kodzie i włączy się po
przeniesieniu panelu na serwer.

## Co dalej

Panel jest przygotowany pod bezpośrednie połączenie z API platform sprzedażowych. Pozwoli to zrezygnować
z arkusza Google jako pośrednika, ograniczyć automatyzację Claude do minimum i mieć dokładniejsze dane prosto
ze źródła. Szczegóły są w sekcji „Co dalej” w [README](../README.md).

## Czego mnie to nauczyło

Najważniejsza lekcja: narzędzie powstaje dla ludzi, nie dla danych. Arkusz liczył dobrze, ale korzystać z niego
umiała tylko osoba, która go zbudowała. Panel liczy to samo – i rozumie go każdy dział.
