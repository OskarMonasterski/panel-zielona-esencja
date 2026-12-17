import { useState } from "react";
import { Link } from "wouter";
import { BookOpen, Compass, Printer } from "lucide-react";
import { startTour } from "@/components/Tour";
import { useRole, type Role } from "@/hooks/useRole";

/** Instrukcja obsługi panelu – osobno dla każdego działu, do czytania i do wydruku. */
type Step = { t: string; d: string; href?: string };
type Section = { title: string; steps: Step[] };
type Guide = { id: Role | "wszyscy"; label: string; intro: string; sections: Section[] };

const GUIDES: Guide[] = [
  {
    id: "wszyscy",
    label: "Dla wszystkich",
    intro: "Kilka rzeczy, które działają tak samo w każdym dziale.",
    sections: [
      {
        title: "Pierwsze kroki",
        steps: [
          {
            t: "Pulpit to start dnia",
            d: "Na górze pasek „Na dziś” – sprawy, które czekają na Ciebie, najpilniejsze z czerwonym paskiem. Klik w sprawę otwiera właściwe miejsce.",
            href: "/",
          },
          {
            t: "Menu na górze",
            d: "Pokazuje tylko moduły Twojego działu. Najedź albo kliknij grupę (np. Magazyn), żeby zobaczyć listę z opisami.",
          },
          {
            t: "„Kto to robi?”",
            d: "Przy pierwszej czynności (np. odhaczenie MM) panel zapyta o imię. Wpisz swoje – zapisze się przy tym, co zrobisz. Zmienisz je, klikając kółko z inicjałem w prawym górnym rogu.",
          },
          {
            t: "Przewodnik na ekranie",
            d: "Przy pierwszym uruchomieniu panel sam pokaże, co gdzie jest. Ponownie: Pomoc → „Przewodnik po panelu” albo przycisk „Pokaż mi na ekranie” na górze tej strony.",
          },
          {
            t: "Twój Pulpit",
            d: "„Dostosuj pulpit” (prawy górny róg Pulpitu): dodaj albo ukryj widżety, przeciągnij je, zmień szerokość. Każdy dział ma swój układ.",
          },
          {
            t: "Moje zadania",
            d: "Widżet na Pulpicie: dopisz, o czym masz pamiętać, z datą. Lista jest Twoja – każdy ma swoją.",
          },
        ],
      },
      {
        title: "Gdy coś nie działa",
        steps: [
          {
            t: "Zgłoś błąd lub pomysł",
            d: "Koło ratunkowe na górnym pasku → „Zgłoś błąd lub pomysł”. Napisz, co robiłeś i co się stało – zrzut ekranu bardzo pomaga.",
          },
          {
            t: "Co nowego",
            d: "W tym samym menu lista zmian. Kropka na ikonie znaczy, że są nowości.",
          },
          {
            t: "Wygląd",
            d: "Koło zębate → Wygląd: tryb jasny/ciemny, styl (Klasyczny, Szkło, Esencja), chowanie paska, klimat świąteczny. Każdy ustawia dla siebie.",
          },
        ],
      },
    ],
  },
  {
    id: "biuro",
    label: "Biuro",
    intro: "Biuro planuje: co wysłać na Amazon, co zamówić do produkcji, i obsługuje klientów.",
    sections: [
      {
        title: "Sprzedaż i decyzje",
        steps: [
          {
            t: "Dane sprzedaży",
            d: "Pobierają się same codziennie po 7:45 z arkusza „Braki”. Ręcznie: Sprzedaż i plan → Sprzedaż i zapasy → „Pobierz z arkusza”.",
            href: "/sprzedaz",
          },
          {
            t: "Co wysłać na FBA",
            d: "Sprzedaż i zapasy → zakładka „Do wysłania na Amazon (FBA)” (liczba obok to ile produktów). Lista produktów, którym na Amazonie kończy się zapas, z liczbą sztuk do wysłania.",
            href: "/sprzedaz?decyzja=wyslac",
          },
          {
            t: "Co zamówić do magazynu",
            d: "Sprzedaż i zapasy → zakładka „Do zamówienia do magazynu (FBM)”. Czego zaraz zabraknie u nas w magazynie – ilość obejmuje też towar na wysyłki na Amazon. Potem Zamówienia do produkcji → „Nowe z braków”.",
            href: "/sprzedaz?decyzja=zamowic",
          },
          {
            t: "Zasady zamawiania",
            d: "Na stronie Sprzedaży przycisk z zasadami: przy ilu dniach zapasu zamawiamy i na ile dni. Zmiana działa od razu dla wszystkich.",
          },
        ],
      },
      {
        title: "Zamówienia do produkcji",
        steps: [
          {
            t: "Nowe zamówienie",
            d: "Produkcja i zakupy → Zamówienia do produkcji → „Nowe z braków” (panel podpowie produkty i ilości) albo „Nowe zamówienie”. Najpierw to szkic – produkcja go nie widzi.",
            href: "/zamowienia",
          },
          {
            t: "Wyślij na produkcję",
            d: "W zamówieniu ustaw terminy i kliknij „Wyślij na produkcję”. Etapy: U produkcji → W produkcji → Wyprodukowane → Wysłane na magazyn (to zaznacza produkcja) → Przyjęte na magazynie (zaznacza magazyn w Wysyłkach, gdy towar dotrze). Pakowanie i wyjazd są w Wysyłkach na Amazon.",
          },
          {
            t: "Braki od produkcji",
            d: "Gdy produkcja zgłosi brak, zobaczysz go na Pulpicie i w zamówieniu. Po wyjaśnieniu kliknij „Rozwiązane / czekamy dalej”.",
          },
        ],
      },
      {
        title: "Wysyłki na Amazon",
        steps: [
          {
            t: "Nowa wysyłka",
            d: "Magazyn → Wysyłki na Amazon (FBA) → wybierz dzień wyjazdu. Dodaj produkty: wpisz nazwę/EAN albo „Dodaj z zamówień (FBA)”.",
            href: "/wysylki",
          },
          {
            t: "Ilość",
            d: "Przy produkcie: liczba kartonów × sztuk w kartonie. Panel policzy sztuki na Amazon.",
          },
          {
            t: "Etykiety",
            d: "Wgraj PDF etykiety FBA i DHL (przycisk „wgraj”). Z etykiety FBA panel sam uzupełni numer wysyłki i magazyn Amazona.",
          },
          {
            t: "Wyjazd",
            d: "Magazyn prowadzi wysyłkę: Do spakowania → W pakowaniu → Spakowana → Wyjechała. Produkt, który ma jechać najpierw, oznacz „Oznacz jako pilne” (tylko Biuro). Uwagi magazynu są w „Notatki do wysyłki” na dole – tak jak w zamówieniach.",
          },
        ],
      },
      {
        title: "Terminy ważności",
        steps: [
          {
            t: "Przyjęcie partii",
            d: "Magazyn → Terminy ważności → „Przyjęcie”: zeskanuj EAN, wpisz datę ważności i ilość. Nazwa uzupełni się sama.",
            href: "/terminy",
          },
          {
            t: "Co się kończy",
            d: "Lista pokazuje partie po terminie, do 7 dni i do 30 dni. Na Pulpicie widżet „Terminy ważności”.",
          },
          {
            t: "Comiesięczna kontrola",
            d: "Magazyn → Kontrole terminów: otwórz kontrolę na ten miesiąc, sprawdź półki, przy każdej partii „Sprawdź”. Partię, której już nie ma – „Zeszło”. Na końcu „Zakończ kontrolę”.",
            href: "/terminy?tab=kontrole",
          },
        ],
      },
      {
        title: "Produkty i klienci",
        steps: [
          {
            t: "Karty produktów",
            d: "Sprzedaż i plan → Karty produktów: nazwy, EAN, kategorie, przypomnienia. Produkt usuniesz tylko, jeśli nie był w żadnym zamówieniu ani wysyłce.",
            href: "/produkty",
          },
          {
            t: "Wiadomości",
            d: "Obsługa klienta → Wiadomości: rozmowy z Amazona, eBaya (Niemcy) i polskich platform. Przełącznik DE/PL na górze, „+ Platforma” dodaje nową.",
            href: "/wiadomosci",
          },
          {
            t: "Dane klientów",
            d: "Wiadomości i Reklamacje widzi tylko Biuro. Nie przepisuj adresów ani telefonów kupujących do notatek.",
          },
        ],
      },
    ],
  },
  {
    id: "magazyn",
    label: "Magazyn",
    intro: "Magazyn pakuje wysyłki na Amazon, robi MM i odprawia kuriera.",
    sections: [
      {
        title: "Pakowanie wysyłki",
        steps: [
          {
            t: "Przyjęcie z produkcji",
            d: "Na górze Wysyłek pojawia się „Do przyjęcia z produkcji” – to, co produkcja wysłała na magazyn. Gdy towar dotrze i się zgadza – „Przyjęte” przy produkcie albo „Przyjmij wszystko”.",
          },
          {
            t: "Otwórz wysyłkę",
            d: "Magazyn → Wysyłki na Amazon (FBA) → kliknij wysyłkę na dziś. Każdy wiersz to jeden produkt: ile kartonów i po ile sztuk. Produkty „PILNE” (oznacza je Biuro) są na górze – pakuj je najpierw.",
            href: "/wysylki",
          },
          {
            t: "Wydrukuj etykiety",
            d: "W kolumnie Etykiety kliknij „PDF” przy FBA i przy DHL, wydrukuj. Potem zaznacz „wydrukowane?” – osobno dla FBA i DHL. Zapisze się data i kto.",
          },
          {
            t: "Start i pakowanie",
            d: "Zanim zaczniesz – „Start” w kolumnie Pakowanie. Wpisuj spakowane kartony albo kliknij „Wszystkie”; licznik zatrzyma się sam. Pakowało kilka osób? „+ dopisz” i wpisz imiona po przecinku.",
          },
          {
            t: "MM",
            d: "Po zrobieniu przesunięcia magazynowego zaznacz kratkę „MM” przy produkcie.",
          },
          {
            t: "Notatki do wysyłki",
            d: "Na dole wysyłki – tak jak w zamówieniach. Wpisz np. „da się zrobić 5 z 10 kartonów” i wybierz, którego produktu dotyczy. Przy produkcie pokaże się liczba notatek; Biuro zobaczy je od razu.",
          },
          {
            t: "Spakowana i wyjazd",
            d: "Etapy widać na pasku: Do spakowania → W pakowaniu → Spakowana → Wyjechała. Po spakowaniu wszystkiego – „Wysyłka spakowana”, gdy kurier zabierze – „Wysyłka wyjechała”.",
          },
          {
            t: "Brakuje towaru?",
            d: "„brak towaru” przy produkcie → opisz, czego brakuje → „Zgłoś brak”. Biuro dostanie powiadomienie. Gdy się wyjaśni – „rozwiązane”.",
          },
        ],
      },
    ],
  },
  {
    id: "produkcja",
    label: "Produkcja",
    intro: "Produkcja realizuje zamówienia od biura i wpisuje stany surowca.",
    sections: [
      {
        title: "Zamówienia",
        steps: [
          {
            t: "Lista zamówień",
            d: "Produkcja i zakupy → Zamówienia do produkcji. Widzisz zamówienia wysłane przez biuro (szkiców nie). Na Pulpicie „Terminy produkcji”: po terminie, na dziś, na jutro.",
            href: "/zamowienia",
          },
          {
            t: "Wpisz wykonanie",
            d: "Otwórz zamówienie → przy produkcie „Wpisz wykonanie”: ile sztuk zrobiono i kto. Pomyłkę poprawisz przez „Korekta”.",
          },
          {
            t: "Wysłane na magazyn",
            d: "Gdy gotowy towar jedzie do magazynu – ustaw etap „Wysłane na magazyn”. „Przyjęte na magazynie” zaznacza już magazyn, gdy towar dotrze.",
          },
          {
            t: "Wydruk",
            d: "„Drukuj dla produkcji” – lista na kartce, gdy wygodniej pracować z papierem.",
          },
          {
            t: "Brakuje surowca albo opakowań?",
            d: "Przy produkcie „Zgłoś brak” i opisz, czego brakuje. Biuro i zakupy zobaczą to od razu.",
          },
        ],
      },
      {
        title: "Surowce",
        steps: [
          {
            t: "Stan surowca",
            d: "Produkcja i zakupy → Surowce i zakupy. Po sprawdzeniu wpisz stan w kg przy surowcu – zakupy wiedzą wtedy, co zamówić.",
            href: "/sprzedaz?tab=surowce",
          },
        ],
      },
    ],
  },
  {
    id: "zakupy",
    label: "Zakupy",
    intro: "Zakupy pilnują surowca: ile jest, na ile starczy, co zamówić i kiedy przyjdzie.",
    sections: [
      {
        title: "Surowce",
        steps: [
          {
            t: "Lista surowców",
            d: "Produkcja i zakupy → Surowce i zakupy: stan (kg), ile wystarczy, które produkty z niego robimy.",
            href: "/sprzedaz?tab=surowce",
          },
          {
            t: "Dostępność",
            d: "Przy surowcu ustaw status dostępności (np. brak u dostawcy, w dostawie, problem) i dopisz notatkę. Biuro widzi to przy planowaniu zamówień.",
          },
          {
            t: "Braki od produkcji",
            d: "Na Pulpicie „Braki zgłoszone przez produkcję” i w „Na dziś”. Sprawdź i ustaw dostępność.",
          },
          {
            t: "Nie zamawiamy",
            d: "Jeśli surowca świadomie nie zamawiamy – oznacz „Nie zamawiamy” i wybierz powód, żeby nie wracał na listy.",
          },
        ],
      },
      {
        title: "Podgląd reszty",
        steps: [
          {
            t: "Sprzedaż, zamówienia, magazyn",
            d: "Widzisz wszystko oprócz Obsługi klienta – np. co biuro planuje zamówić i co jest w produkcji, żeby zamówić surowiec na czas.",
          },
        ],
      },
    ],
  },
];

export default function GuidePage() {
  const { role } = useRole();
  // Dział widzi swoją instrukcję + ogólną; Biuro i Zakupy – wszystkie.
  const list =
    role === "biuro" || role === "zakupy"
      ? GUIDES
      : GUIDES.filter(g => g.id === "wszyscy" || g.id === role);
  const [pick, setPick] = useState<string>(() =>
    list.some(g => g.id === role) ? role : "wszyscy"
  );
  const g = list.find(x => x.id === pick) ?? list[0];
  return (
    <main className="sales-page guide-page">
      <header className="sales-head">
        <div>
          <h1>
            <BookOpen size={22} /> Instrukcja – {g.label}
          </h1>
          <p>{g.intro}</p>
        </div>
        <div className="sales-head-actions">
          <button className="button primary small" onClick={startTour}>
            <Compass size={14} />
            Pokaż mi na ekranie
          </button>
          <button className="sc-chip" onClick={() => window.print()}>
            <Printer size={14} />
            Drukuj
          </button>
        </div>
      </header>
      <div className="seg pm-tabs guide-tabs" role="group" aria-label="Dział">
        {list.map(x => (
          <button
            key={x.id}
            className={x.id === g.id ? "on" : ""}
            aria-pressed={x.id === g.id}
            onClick={() => setPick(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>
      {g.sections.map(sec => (
        <section key={sec.title} className="sc-widget guide-sec">
          <h2>{sec.title}</h2>
          <ol>
            {sec.steps.map(st => (
              <li key={st.t}>
                <b>{st.t}</b>
                <p>
                  {st.d}
                  {st.href && (
                    <>
                      {" "}
                      <Link href={st.href} className="guide-go">
                        Otwórz →
                      </Link>
                    </>
                  )}
                </p>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className="guide-foot">
        Czegoś brakuje albo coś jest niejasne? Pomoc → „Zgłoś błąd lub pomysł”.
      </p>
    </main>
  );
}
