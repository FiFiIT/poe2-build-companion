# PoE2 AI Build Companion

## Strategia ligi

| Pole | Wartość |
|---|---|
| Gra | Path of Exile 2, wersja 1.0 |
| Preferowany league starter | Warrior / Warbringer / Shockwave Totems |
| Decyzja o starterze | Otwarta do startu ligi |
| Platforma | PC / Steam |
| Tryb | Softcore Trade |
| Cel ekonomiczny | Maksymalizować efektywność mappingu, generowanie currency i progres postaci na zainwestowany Divine Orb |

Popularne buildy, w szczególności Shadow i Duelist, są potencjalnym źródłem popytu niezależnie od wyboru startera. Popyt i ceny oceniamy na podstawie dostępnych danych rynkowych. Companion pozostaje niezależny od klasy i archetypu.

## Cele aplikacji

- Uzyskać dostęp do aktualnego equipment, skills, passive tree i ascendancy postaci.
- Używać Path of Building 2 jako calculation engine.
- Obliczać zmiany DPS i defensywy po wymianie equipment.
- W Assisted Trade przygotowywać kryteria wyszukiwania dla buildu, oceniać ręcznie wybrane oferty i optymalizować ulepszenia w zadanym budżecie.
- Oceniać dropped items i szacować ich wartość rynkową.
- Optymalizować passive skill allocation i identyfikować synergie między skills i equipment.
- Porównywać aktualną postać z reference builds.
- Udostępniać odpowiednie funkcje przez MCP.

## Trade Optimizer — decyzja architektoniczna

**Assisted Trade (Mode A) to domyślny i wymagany workflow.** Companion generuje kryteria właściwe dla postaci. Użytkownik wyszukuje oferty w oficjalnej witrynie Trade, wybiera kandydatów i przekazuje paczkę pełnych danych itemów oraz cen. PoB symuluje faktyczne podmiany względem aktualnego wyposażenia. Priorytetem jest optymalizacja kilku podmian pod jeden łączny budżet i ranking uwzględniający DPS, przeżywalność, mobilność oraz koszt.

Pozyskiwanie danych rynkowych ma osobną granicę od symulacji i rankingu. Ocena korzysta z dostarczonych kandydatów i zachowuje pochodzenie cen. Pełna automatyzacja Trade pozostaje poza zakresem do czasu potwierdzenia oficjalnie wspieranej przez GGG ścieżki integracji.

### Preferowany interfejs Assisted Trade

Użytkownik preferuje lokalny raport HTML w UTF-8 z klikalnymi linkami do oficjalnej wyszukiwarki Trade. Każdy raport powinien korzystać z aktualnego snapshotu postaci, aktywnego weapon setu, wybranej ligi i dostępnego budżetu. Linki powinny zawierać filtry dopasowane do tych danych.

Raport ma podawać limit całej sesji i limity wyszukiwań, zalecane kryteria oraz kolejność ważności modów dla każdego slotu. Powinien wyjaśniać, dlaczego warto porównać dany slot, jakich korzyści można oczekiwać i jakie kompromisy sprawdzić. Szacunki powinny być oznaczone. Instrukcja przesłania kandydata powinna wskazywać slot, pełny tekst itemu oraz cenę i walutę, z opcjonalnym linkiem do oferty. Zachowujemy obecny układ i ręczny workflow Mode A bez automatyzacji przeglądarki.

## Przyszły Item Price Checker

- Ocenić użyteczność dropu dla aktualnej postaci oraz jego potencjał dla innych klas i popularnych buildów. Uwzględnić synergie modów ze skillami i archetypami, w tym popularnymi buildami Shadow i Duelist. Brak korzyści dla aktualnej postaci nie wystarcza do uznania przedmiotu za bezwartościowy.
- Uwzględnić aktualny popyt, rzadkość i jakość kombinacji modów oraz potencjał craftingu. Rekomendacja ma wskazywać, kiedy założyć, sprzedać, craftować lub odrzucić przedmiot.
- Szacować wartość rynkową na podstawie ręcznie dostarczonych porównywalnych ofert Trade. Korzystać z rzeczywistych danych, gdy są dostępne, i jawnie oznaczać pochodzenie, potwierdzone obserwacje, szacunki i hipotezy. Cena ofertowa jest obserwacją, a końcowa wycena pozostaje szacunkiem.
- Zachować Assisted Trade Mode A i zgodność z zasadami GGG. Realizacja jest poza bieżącym zakresem MVP.

## Stan projektu

- Według informacji użytkownika Path of Building 2 jest zainstalowany. Repozytorium Build Companion i sąsiednie `../core` są obecne.
- Pierwsze pobranie podmodułu PoB zakończyło się connection timeoutem. Bieżący checkout zawiera podmoduł w rewizji `601768bd` oraz plik `runtime/lua51.dll`. Uruchomienie headless engine pozostaje do weryfikacji.
- Wymagany wstępny audyt bezpieczeństwa i architektury został wykonany statycznie. Weryfikacja runtime pozostaje otwarta.
- Bieżący podmoduł deklaruje passive tree do `0_5`. Obsługa Shadow/Infiltrator i poprawność obliczeń dla 1.0 pozostają niepotwierdzone.

## Najbliższy etap

Kontynuować walidację obliczeń i symulacji PoB oraz Assisted Trade Mode A na istniejącej postaci zgodnie z [ROADMAP.md](ROADMAP.md). Po decyzji o starterze potwierdzić jego obsługę i zgodność wyników w PoB. Kontynuować z bieżącego checkoutu i istniejących instalacji zgodnie z [AGENTS.md](AGENTS.md).
