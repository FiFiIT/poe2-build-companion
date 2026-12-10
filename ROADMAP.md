# Roadmap

Preferowany league starter w Path of Exile 2 1.0 to **Warrior / Warbringer / Shockwave Totems**. Decyzja pozostaje otwarta do startu ligi. Cel to efektywny mapping, generowanie currency i progres na zainwestowany Divine Orb. Deadeye pozostaje buildem walidacyjnym, a aplikacja zachowuje niezależność od klasy.

## MVP na istniejącej postaci

- [x] Wstępny audyt bezpieczeństwa i architektury.
- [x] Pierwsza instalacja zależności Companion i `../core` z lockfile, z wyłączonymi install scripts.
- [x] Build aplikacji, typecheck i 88 unit tests.
- [x] Import repozytoryjnego fixture Deadeye 100 do headless PoB oraz odczyt gear, skills i podsumowania passive tree.
- [x] Symulacja podmiany Boots przez MCP. Dla testowych Beast Span wynik to 0% zmiany DPS i −5,6% EHP. Ponowny odczyt potwierdził przywrócenie baseline.
- [x] Handshake i wywołania MCP przez lokalny klient testowy stdio. Dane odczytano z odizolowanego profilu.
- [x] Zweryfikować headless baseline, podmianę Boots i broni oraz warianty support gem i passive node. Potwierdzono odtworzenie baseline i wyjaśniono różnicę EHP wynikającą z jakości butów.
- [x] Przygotować pięć wariantów XML i kopię desktopowego PoB z tej samej rewizji co headless.
- [x] Ustalić możliwości silnika i aktualny zakres odczytu passive tree przez Companion. Szczegóły są w raporcie walidacji.
- [x] Zarejestrować serwer MCP w konfiguracji Codexa bieżącego użytkownika z odizolowanym profilem Deadeye.
- [x] Potwierdzić bezpośrednie wywołania `get_character` i `get_stats` z serwera `poe2-build-companion` w sesji Codexa. Oba zwróciły dane buildu Ranger (Deadeye) na poziomie 100 z Twister. Combined DPS 471 810 i Effective Hit Pool 7 119 zgadzają się z [baseline headless](docs/mvp-pob-validation.md) po zaokrągleniu do liczb całkowitych (2026-12-10).

## MCP — możliwości potwierdzone 2026-12-10

- [x] `get_character`, `get_stats`, `get_skill_details` i `get_defence_details` dostarczają dane do analizy wyposażenia i modów, jeweli, skill/support gems, ascendancy, keystones, DPS, crit, odporności, max hit i recovery.
- [x] `what_if` sprawdza tymczasowe mody PoB i zwraca zmiany DPS/EHP oraz statów. Przykład kontrolny: domknięcie Fire/Cold/Chaos dało 7 119 → 8 382 EHP (+17,7%) przy tym samym DPS. Mody nierozpoznane przez parser są raportowane osobno.
- [x] Udokumentowano granice odczytu. MCP pokazuje deficyt Spirit i wymagania atrybutów (w fixture −226 wolnego Spirit i 103/157 Strength), ale nie przypisuje przyczyn do gemów i itemów ani nie potwierdza wykonalnej rezerwacji per weapon set. Brakuje pełnych ustawień PoB, grafu alokacji, dostępnych punktów per set i dedykowanych symulacji pasywów lub podmiany gemów. Combined DPS zależy od konfiguracji PoB i nie mierzy faktycznego uptime buffów, ailmentów ani trafień podczas rotacji.

## Faza 1 — walidacja obliczeń

- [x] Przygotowano [procedurę aktualizacji i rollbacku PoB](docs/POB_UPDATE_GUIDE.md), śledzenie wersji w `pob-engine.json` i skrypty pre/post-update. Pre-update oraz pełną bramkę post-update przećwiczono na obecnym `601768bd`: 114 testów, typecheck, build, smoke MCP, reload, Assisted Trade i porównanie obu weapon sets z natywnym desktopem. Nie pojawiły się nowe ID ostrzeżeń. Gitlink pozostał na dotychczasowym SHA.
- [ ] Przy aktualizacji do PoE 2 1.0 ponowić desktop/headless na dokładnym SHA kandydata, sprawdzić nowe mechaniki i zanotować stabilność powtórzonych odczytów. W próbie procedury jeden odczyt desktopowy Twister w set 2 dał 455 481,061 DPS. Kolejny proces odtworzył 471 810,098 DPS przy wielokrotnym załadowaniu tego samego XML; przyczyna pojedynczej różnicy pozostaje nieustalona. Rozbieżny wynik blokuje zaliczenie danego przebiegu.

- [x] Po serii `what_if` bezpośredni `get_stats` ponownie zwrócił baseline Twister: 471 810 Combined DPS i 7 119 EHP. Potwierdza odtworzenie tych metryk po udanych wywołaniach.
- [x] Zlokalizowano źródło rozbieżności quality. W tej rewizji parser PoB może najpierw ustawić brakujące quality na 0, a kolejne `NormaliseQuality()` w bridge może podbić quality kwalifikującego się itemu do domyślnej wartości PoB (standardowo 20%).

- [x] Pięć wariantów w kopii desktopowego PoB `601768bd` spełnia tolerancję 0,1% dla Combined DPS i Effective Hit Pool. Maksymalna różnica względem zapisanych wartości headless wyniosła mniej niż 0,00001%. Liczniki weapon sets: 24/24 w baseline oraz wariantach Boots, Weapon i Support, 24/22 po zmianie Passive. [Procedura i baseline](docs/mvp-pob-validation.md)
- [x] Zlokalizowano 14 wiszących połączeń w danych drzewa `0_5`: jedno z RANGER, cztery z TEMPLAR, trzy z SIX, trzy z DUELIST i trzy z MARAUDER. Docelowych ID nie ma w grafie i silnik pomija te połączenia przed zapisaniem sąsiedztwa. Jedyna krawędź wychodząca z przydzielonego węzła proemce to RANGER 50459 → 24665. Desktop i headless mają identyczne dane drzewa i kod obsługi. Usunięcie tych 14 odwołań w izolowanym teście wyciszyło komunikaty i pozostawiło identyczny pełny wynik `load` obu weapon sets, w tym 126 alokacji, sprzęt i staty. Kopię danych po teście przywrócono.
- [x] Zachować quality z wejścia. Usunięto dodatkową normalizację w bridge. Testy headless potwierdzają brak pola, jawne 0%, 7%, 20% oraz zachowanie quality i corruption. Brak podanej jakości jest oznaczany, gdy PoB przyjmuje wartość domyślną. Wynik rozbieżny z jawną jakością powoduje błąd. Wartości w raporcie walidacji opisują wcześniejszą normalizację.
- [x] Zabezpieczyć stan symulacji. Silnik wykonuje jedno żądanie naraz. MCP kolejkuje również wybór buildu z kalkulacją i odbiera anulowanie po ID. Po timeout, anulowaniu trwającej kalkulacji lub błędzie rollbacku proces PoB jest zastępowany, a przed kolejną kalkulacją odtwarzany jest ostatni poprawny import i jawne podmiany wyposażenia.
- [x] Potwierdzić pełny odczyt `overview` po wstrzykniętym wyjątku w kalkulacji, błędzie rollbacku, anulowaniu w kolejce lub podczas obliczeń, timeout i konkurujących symulacjach. Testy headless sprawdzają też zachowanie ostatniej jawnej podmiany po restarcie i zgodność pojedynczego `compare` z oceną paczki.

## Faza 2 — Trade Integration

**Decyzja architektoniczna:** Assisted Trade (Mode A) jest domyślnym i wymaganym workflow Trade Optimizer. Rozwijamy lokalne kryteria dla postaci, ręczny import paczek itemów z cenami, faktyczne podmiany w PoB i ranking według DPS, przeżywalności, mobilności oraz kosztu. Pozyskiwanie danych rynkowych pozostaje odrębne od oceny i rankingu. Pełna automatyzacja Trade jest poza zakresem do potwierdzenia oficjalnie wspieranej ścieżki GGG.

- [x] Audyt statyczny przepływu Trade w aplikacji, Companion MCP i `../core` oraz porównanie z publiczną dokumentacją GGG (2026-12-10). Stan implementacji poniżej. Aktualne oferty pozostają bez weryfikacji live.
- [x] Testy lokalne `test/upgrades.test.ts` i `test/mcp.test.ts`: 42/42. Pokrywają m.in. ranking, filtrowanie budżetu i reakcje przepływu Trade na testowe limity; nie potwierdzają zachowania serwisu live.
- [x] Assisted Trade MVP. Desktop przygotowuje ważone linki, a MCP `search_upgrades` przyjmuje jawną ligę, budżet i walutę oraz przygotowuje kryteria albo ocenia paczki ręcznie skopiowanych itemów. Kalkulacja i ranking działają na dostarczonych kandydatach, niezależnie od źródła ofert.
- [x] Ranking Assisted Trade po DPS, EHP, najsłabszym max hit, movement speed i ważonym zysku na jednostkę waluty budżetu. Wynik pokazuje niedobory odporności i atrybutów także wtedy, gdy były obecne w baseline. Ceny z ofert widzianych przez użytkownika i szacunki mają osobne oznaczenia. Dla innej waluty status względem budżetu i opłacalność są nieznane.
- [x] Odłączono automatyczne wywołania search/fetch Trade z desktopu i MCP. Generator PoB wymaga lokalnych danych modów. Smoke test zbudowanego MCP przy wyłączonym `fetch` potwierdził kryteria, ocenę paczki i niezmieniony baseline. Cały zestaw lokalny: 107/107 testów.
- [x] Rozszerzyć Mode A o optymalizację kilku podmian pod jeden łączny budżet. `search_upgrades` z `budget_scope: "total"` ocenia w osobnym procesie PoB wszystkie mieszczące się w budżecie kombinacje do limitu 64, uwzględniając pozostawienie aktualnego itemu w slocie. Wycenia każdą kombinację wspólną kalkulacją i zachowuje pochodzenie cen. Testy headless na Deadeye potwierdziły zgodność zestawu z rzeczywistym założeniem dwóch itemów w instancji testowej oraz niezmieniony baseline po błędzie, anulowaniu i timeout.
- [x] Zweryfikować Assisted Trade E2E przez zbudowany MCP na Deadeye 100 z Twister. Przy wyłączonym `fetch` MCP wygenerował kryteria dla dwóch slotów, ocenił oba itemy osobno oraz trzy kombinacje w budżecie 10 Divine. Łączna próbna podmiana dała 438 847,519 Combined DPS i 6 362,553 EHP przy baseline 471 810,098 DPS i 7 119,335 EHP. Ponowny `get_stats` zwrócił identyczną odpowiedź jak przed symulacją. Pełny zestaw regresji: 113/113, typecheck i build poprawne.
- [ ] Uruchomić smoke test desktopowego Assisted Trade po udostępnieniu binarki Electron. W obecnym checkoutcie launcher nie znalazł binarki, a próba jej automatycznego pobrania zakończyła się błędem.

### Stan wcześniejszej ścieżki automatycznej z audytu

| Funkcja | Istniejąca implementacja | Luka MCP / status |
|---|---|---|
| Wyszukiwanie aktualnych ofert dla ligi | Klient ma parametr ligi; aplikacja bierze ligę buildu lub pierwszą ligę z listy | `search_upgrades` istnieje, wybiera ligę z buildu lub fallbacku. Brak jawnego wyboru ligi i potwierdzenia działania live zgodną ścieżką |
| Budżet i waluta | Maksymalna cena w przeliczeniu na Exalted i ponowna kontrola względem kursu poe.ninja; cena bez obsługiwanego przelicznika może przejść | MCP ma budżet per item w Divine lub Exalted jako jednostkę budżetu; brak twardego odrzucenia cen nieprzeliczalnych i osobnego filtra waluty oferty |
| Wymagane mody | Automatyczne minimum movement speed na Boots, filtry oparte na wagach PoB, opcja desktopowa `wornMinimum` | Brak dowolnych wymaganych modów i progów od użytkownika; `wornMinimum` poza MCP |
| Status sprzedawcy | Bridge wybiera `securable` lub `available`; generator PoB ma też tryby online | MCP wystawia `instant_buyout_only`. Brak osobnego filtra online |
| Mody pobranych przedmiotów | Parser przenosi m.in. explicit, implicit, enchant, rune, fractured, crafted i desecrated do tekstu PoB, z quality gdy występuje w danych | Kompletność względem live i zachowanie wszystkich właściwości wymagają walidacji; MCP zwraca skrót kandydata |
| Podmiana przedmiotu w PoB | `evaluate` liczy podmianę w konkretnym slocie na podstawie przedmiotu z oferty | Już używane wewnątrz `search_upgrades`. `evaluate_item` przyjmuje tekst itemu niezależnie od Trade |
| Ranking | Zmiana DPS/EHP i ranking według ważonego zysku, blokad i ceny przy remisie; wewnętrznie liczony zysk na Divine | MCP zwraca delty i cenę. Brak sortowania oraz ekspozycji wskaźnika zysku na Divine |
| Linki ofert | Link do wyników wyszukiwania i link do zapytania zawężonego do konta sprzedawcy i bazy, gdy dane są dostępne | Linki są zwracane w MCP; brak gwarancji trafienia w unikalną ofertę według ID |

**Zgodność GGG.** Automatyczny klient Trade korzysta z wewnętrznego `/api/trade2`, którego operacji search/fetch brak w publicznym API Reference. Publiczne Currency Exchange daje historyczne agregaty. GGG wspiera zasoby z API Reference i Data Exports, zabrania reverse engineeringu pozostałych endpointów i wymaga publicznego OAuth od aplikacji desktopowych korzystających z API. Anonimowe wywołania i limiter nie potwierdzają zgodności istniejącej ścieżki. Audyt wykonano bez wywołań wewnętrznych endpointów. [Zasady GGG](https://www.pathofexile.com/developer/docs#available-resources) · [API Reference](https://www.pathofexile.com/developer/docs/reference#currency-exchange)

- [ ] Wrócić do planowania automatycznego dostępu do ofert po potwierdzeniu oficjalnie wspieranej ścieżki GGG.
- [ ] Dla wspieranej ścieżki zweryfikować dynamiczne `X-Rate-Limit-Policy`, `X-Rate-Limit-Rules`, limity i stan wszystkich zgłaszanych reguł oraz 429/`Retry-After`. Obecny klient ma osobne limitery search/fetch, czyta reguły i stan IP i obsługuje 429, ale nie rozpoznaje współdzielonych polityk ani pełnego zestawu reguł; `loadStats` omija limiter. Sprawdzić również równoległe wywołania desktop/MCP i zatrzymywanie po błędach 4xx. [Rate limits GGG](https://www.pathofexile.com/developer/docs#rate-limits)
- [ ] Po potwierdzeniu wspieranej ścieżki sprawdzić E2E ligę, budżet, wymagane mody, status sprzedawcy, kompletność modów, kalkulację podmiany, opłacalność i linki. Dopiero wtedy rozszerzyć kontrakt MCP o potwierdzone brakujące opcje.

## Faza 3 — planowane narzędzia MCP

- [ ] `validate_build` — wymagania atrybutów, rezerwacja, weapon sets i spójność konfiguracji.
- [ ] `get_build_configuration` — ustawienia przeciwnika, skilli, buffów, charges i ailmentów użyte w obliczeniach.
- [ ] `get_passive_tree` — węzły, alokacje, połączenia, sockety i liczniki punktów per weapon set.
- [ ] `simulate_passive_path` — koszt punktów, wykonalność ścieżki i zmiana statów.
- [ ] `simulate_support_gem` — porównanie supportów w wybranej grupie z zachowaniem baseline.
- [ ] `price_check_item` — przyszły Item Price Checker. Istniejące `price_item` używa poe.ninja do cen nazwanych pozycji i walut.

### Przyszły Item Price Checker — po MVP

- [ ] Oceniać wartość dropu dla aktualnej postaci oraz dla innych klas i popularnych buildów. Analizować synergie modów ze skillami i archetypami, z uwzględnieniem potencjalnego popytu na buildy Shadow i Duelist niezależnie od wybranego startera. Brak korzyści dla aktualnego buildu nie przekreśla wartości rynkowej.
- [ ] Uwzględniać aktualny popyt, rzadkość i jakość kombinacji modów oraz potencjał craftingu. Rekomendować założenie, sprzedaż, crafting lub odrzucenie przedmiotu.
- [ ] Szacować wartość na podstawie ręcznie dostarczonych porównywalnych ofert Trade. Korzystać z rzeczywistych danych, gdy są dostępne, podawać źródło i odróżniać potwierdzone obserwacje, ceny ofertowe, szacunki wartości i hipotezy o popycie.
- [ ] Utrzymać niezależność od klasy oraz Assisted Trade Mode A zgodny z zasadami GGG. Zachować bieżące priorytety walidacji PoB i Assisted Trade MVP.

### Przyszły Campaign Assistant — po MVP

- [ ] Generować regex do wyszukiwania u vendorów na podstawie buildu oraz wskazywać progi poziomów istotne dla baz wyposażenia.
- [ ] Podpowiadać, kiedy sprawdzić ofertę vendora przed wydaniem crafting currency, oraz wskazywać ukrytych vendorów kampanii.
- [ ] Śledzić stałe nagrody kampanii i gwarantowane wartościowe nagrody.
- [ ] Wykrywać broń, pozostałe wyposażenie i flaski, które odstają od etapu progresji postaci.
- [ ] Przy rekomendowaniu alternatywnych skill i support gems uwzględniać potrzebę ponownego wycięcia gemu oraz koszt w goldzie.
- [ ] Proponować zmiany loot filtera na podstawie potrzeb postaci i udokumentowanego popytu rynkowego.
- [ ] Zaprojektować mechanizmy niezależne od klasy i świadome wersji patcha. Przed implementacją rekomendacji zweryfikować mechaniki, progi, koszty, vendorów i nagrody na podstawie aktualnych danych gry dla obsługiwanej wersji. Oznaczać brakujące lub niepotwierdzone dane.

Campaign Assistant pozostaje poza bieżącym MVP. Priorytetem jest walidacja PoB i Assisted Trade Mode A.

## Przejście na build docelowy

### Walidacja rzeczywistej postaci — proemce

- [x] Odnaleziono zapis `proemce - AI Test.xml` w folderze PoB pod OneDrive. Kopia w izolowanym profilu ma identyczny SHA-256. Fixture Deadeye 100 pozostaje źródłem regresji.
- [x] Odizolowany MCP na kopii lokalnego desktopowego PoB 0.24.0 odczytał Ranger/Deadeye 96, Tornado Shot, weapon set 1. Moduł `CalcDefence.lua` i `lua51.dll` zgodne bajtowo z instalacją desktopową. Surowe wyniki headless: 22 017,1567 Combined DPS, 21 728,4270 Hit DPS, 11 883,8453 EHP i 21,48% crit chance. Po użyciu formatu desktopowego crit multiplier wyświetla się jako 402%, a MCP zaokrągla mnożnik do 4,03×. Pozostałe wartości zgadzają się z podanym baseline. Wersja repozytoryjna 0.23.1 odczytała ten build i zwróciła identyczny zaokrąglony wynik `get_stats`; moduły obu wersji różnią się, więc jest to potwierdzenie zgodności dla tej próbki.
- [x] Potwierdzono ponowny odczyt po zapisie na kopii: ten sam proces MCP wykrył XML zapisany przez PoB z testowym poziomem 95, a po przywróceniu kopii zwrócił identyczne dane jak na poziomie 96. Profil: `dist/mcp-proemce-profile/companion.json`. Oryginał pod OneDrive pozostał źródłem tylko do odczytu.
- [x] Audyt headless załadował wszystkie 126 zapisanych ID z drzewa `0_5` i 23 przypisania itemów (17 wyposażenia i 6 jeweli). PoB raportuje 117 punktów pasywnych, 6 ascendancy i 0 weapon-set points. Ponownie wystąpiło 14 komunikatów `missing node` podczas budowy połączeń; żadne zapisane ID alokacji nie zniknęło. Wpływ na pełny graf nadal otwarty. MCP pokazuje podsumowanie pasywów; porównanie ID pochodzi z lokalnej diagnostyki PoB.
- [x] Zidentyfikowano ostrzeżenia PoB: −35 wolnego Spirit, przekroczone limity Idol of Sirrius oraz Farrul’s Rune of the Chase. W kopii widnieją po trzy takie augmenty odpowiednio w rękawicach i butach przy limicie 1 w danych PoB. Należy potwierdzić stan faktycznego wyposażenia przed użyciem tych wartości do decyzji zakupowych. Ustawienie przeciwnika w obliczeniach: Pinnacle.
- [x] Zweryfikowano symulacje MCP na kopii. Oddzielny wariant z weapon set 2 dał 93 187 Combined DPS Tornado Shot i 11 722 EHP wobec 22 017 DPS i 11 884 EHP w set 1. `what_if` z +30 pp. Chaos Resistance i +2 pp. Cold Resistance podniósł EHP do 13 101 przy niezmienionym DPS. Test podmiany Ring 2 potwierdził podwojenie zmiany przez Kalandra’s Touch i wykrył spadek Lightning Resistance przy zbyt dużej zamianie suffixu.
- [x] Uruchomiono natywną kopię desktopowego PoB 0.24.0 z oboma zapisami proemce. Set 1: 22 017,156661 Combined DPS / 11 883,845278 EHP. Set 2: 93 186,665757 / 11 721,783548. Wyniki odpowiadają headless/MCP. W kopii desktopowej 0.23.1 set 1 dał 20 742,870309 DPS, więc do porównań zakupowych proemce używamy 0.24.0.
- [x] Sesja Assisted Trade przygotowana dla Standard, weapon set 2 i 20 Divine łącznie. MCP generuje kryteria dla aktywnego łuku i odrzuca slot łuku nieaktywnego zestawu. W próbie kontrolnej z dwiema słabszymi podmianami ranking wskazał „zachowaj wyposażenie” przy koszcie 0 Divine i przywróconym baseline. Pomiar lokalny: 14 ms na dwie podmiany indywidualne i 2,17–2,31 s na trzy kombinacje ze startem osobnego procesu PoB. Jedno wywołanie wspólnego budżetu obejmuje też pojedyncze podmiany. Regresje: 114/114, typecheck i build poprawne.
- [x] Powtórzono tę samą paczkę na weapon set 1. Próbna podmiana Ring 2 zmieniła Combined DPS o −39,74% na set 1 i −30,39% na set 2. Kolejność słabszych kombinacji różniła się między zestawami, a w obu na pierwszym miejscu pozostał bieżący sprzęt. W set 1 nieaktywny `Weapon 1 Swap` został odrzucony. Czasy: 11 ms dla dwóch pojedynczych podmian, 1,99–2,03 s dla trzech kombinacji.
- [x] Ocenić rzeczywiste oferty Ring 2 w sesji Standard. MCP policzył 40 ręcznie dostarczonych ofert po 1 Divine w weapon set 2, bez błędów wejścia. W trybie łącznego budżetu 20 Divine ponownie porównano 16 kandydatów z pozostawieniem obecnego sprzętu. Wygrało zachowanie Kraken Band za 0 Divine. Ponowny odczyt potwierdził identyczny baseline.
- [x] Zweryfikować Assisted Trade z rzeczywistymi ofertami na dwa sloty. Na proemce w weapon set 2 MCP policzył wszystkie 20 zbroi osobno oraz 48 wariantów z shortlisty (36 par zbroja + Ring 2 i 12 pojedynczych podmian), przy łącznym budżecie 20 Divine. Wygrało zachowanie Golem Shelter i Kraken Band za 0 Divine. Brak błędów kalkulacji, a odczyt buildu po symulacjach pozostał identyczny. Ceny pochodzą z przeklejonych ofert.

- [ ] Po starcie ligi potwierdzić wybór startera i zweryfikować jego obsługę w PoB 2 dla Path of Exile 2 1.0. Preferowany wariant do sprawdzenia to Warrior / Warbringer / Shockwave Totems.
- [ ] Optymalizować wybrany build pod mapping, generowanie currency i progres na zainwestowany Divine Orb.
