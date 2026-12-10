# Instrukcje projektu

- Kontekst postaci, cele aplikacji i stan integracji opisuje [PROJECT.md](PROJECT.md). Najbliższy priorytet to działające MVP na istniejącej postaci przed przejściem na Shadow.
- Kontynuuj z bieżącego stanu repozytorium. Nie reinstaluj zależności ani narzędzi i nie odtwarzaj repozytoriów ani konfiguracji bez polecenia użytkownika.
- Najpierw wykorzystuj istniejące funkcje i komponenty. Wprowadzaj małe, łatwe do utrzymania zmiany i dokumentuj je. Pisz testy dla nowych funkcji.
- Używaj zweryfikowanych obliczeń PoB, gdy są dostępne. W pozostałych przypadkach wyraźnie oznacz szacunki DPS i brakujące dane.
- Przestrzegaj zasad GGG API i unikaj zabronionej automatyzacji. Przed uruchomieniem niezaufanego kodu przeanalizuj ryzyka bezpieczeństwa.
- Assisted Trade generuje kryteria lokalnie, a użytkownik wyszukuje oferty w oficjalnej przeglądarkowej witrynie Trade. Pozyskiwanie danych pozostaje poza oceną i rankingiem PoB. Utrzymuj automatyczne wywołania wewnętrznych endpointów Trade poza działającym workflow. Ceny z ręcznie sprawdzonych ofert i szacunki zawsze oznaczaj według pochodzenia.
- Assisted Trade (Mode A) jest domyślnym i wymaganym workflow Trade Optimizer. Priorytety to kryteria dla konkretnej postaci, import paczki ręcznie wybranych przedmiotów i cen, rzeczywiste podmiany w PoB oraz optymalizacja zestawu pod łączny budżet. Ranking uwzględnia DPS, przeżywalność, mobilność i koszt. Pełna automatyzacja Trade pozostaje poza zakresem do potwierdzenia oficjalnie wspieranej ścieżki GGG.
- Symulacje PoB wykonuj sekwencyjnie na tym samym stanie buildu. Po utracie pewności co do stanu odtwórz ostatni poprawny import i jawne zmiany wyposażenia przed kolejną kalkulacją. Zachowuj wpisaną jakość i ujawniaj domyślne wartości PoB przy niekompletnym wejściu.
- Utrzymuj `ROADMAP.md` z zadaniami ukończonymi i oczekującymi. Aktualizuj status wraz z postępem prac.
- Komunikuj się po polsku, zachowując angielską terminologię techniczną. Krytycznie oceniaj proponowane rozwiązania i kwestionuj założenia bez potwierdzenia.
