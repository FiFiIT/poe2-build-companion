# Walidacja PoB i MCP

## Wyniki headless PoB

Fixture to Deadeye 100 z repozytorium. Wszystkie warianty zachowują main skill Twister i weapon set 2. Silnik pochodzi z podmodułu `601768bd`. Wyniki dotyczą `CombinedDPS` i `TotalEHP`.

| Plik XML | Zmiana | Combined DPS | Effective Hit Pool |
|---|---|---:|---:|
| `baseline.xml` | Oryginalny fixture | 471 810,098 | 7 119,335 |
| `boots.xml` | Vengeance Trail → Beast Span, jakość 20% | 471 810,098 | 6 717,135 |
| `weapon.xml` | Tangletongue → Skysliver w Weapon 1 Swap | 184 323,397 | 7 119,335 |
| `support.xml` | Pinpoint Critical → Rapid Attacks II w grupie Twister | 550 485,159 | 7 119,335 |
| `passive.xml` | Usunięcie Attack Critical Damage (2936) z aktywnego spec i Weapon Set 2 | 444 763,691 | 7 119,335 |

- Po obu wywołaniach `compare` cały wynik `overview` był identyczny z baseline. Warianty support i passive ładowano jako niezależne kopie XML. Po ponownym załadowaniu baseline cały wynik `load` był identyczny, a bajty oryginalnego fixture pozostały bez zmian. `equip` uruchomiono tylko na tymczasowym stanie silnika.
- Wariant broni dał identyczne DPS i EHP w `compare` oraz po pełnym imporcie XML. Support i passive zweryfikowano przez import alternatywnego XML. Companion nie udostępnia dedykowanej operacji symulacji zamiany gemu ani pasywów. PoB ma wewnętrzne operacje alokacji oraz override `addNodes` i `removeNodes`.
- Pierwszy XML butów bez jawnej jakości zwrócił EHP **6 704,957** wobec **6 717,135** w `compare` i `equip`, czyli różnicę **0,181%**. Bridge normalizuje jakość przed kalkulacją. Dodanie `Quality: +20%` do XML wyrównało EHP i Energy Shield (307) bez zmiany kodu silnika. To różnica danych wejściowych. Domyślna normalizacja nadal ma znaczenie przy wycenie ofert bez jawnej jakości.
- Usunięcie węzła obniżyło DPS, a licznik pasywów Companion pozostał na 123. Jest to zagregowany licznik obejmujący większe użycie z dwóch weapon sets. Sprawdzenie dostępności punktów per set wymaga odczytu osobnych liczników.
- Przy ładowaniu drzewa upstream zgłosił 14 komunikatów `missing node`. Silnik uruchomił się i obliczył wszystkie warianty. Wpływ tych komunikatów na graf pasywów pozostaje niezweryfikowany.

## Ręczne porównanie z desktopowym PoB

Zainstalowany desktopowy PoB ma identyczny `lua51.dll`, ale jego `Modules/CalcDefence.lua` różni się w obliczeniach spell block. Do porównania przygotowano lokalną kopię desktopową z dokładnie tego samego podmodułu co headless. Folder `dist/pob-validation/desktop-601768bd` zawiera EXE, dane silnika i pięć XML w `Builds`. Pliki są lokalnymi artefaktami ignorowanymi przez Git.

1. W PowerShell w katalogu repo uruchom kopię testową poniższym poleceniem. Repozytoryjny manifest włącza tryb dev, a kopia używa własnego folderu `Builds`.

   ```powershell
   $validationDir = (Resolve-Path .\dist\pob-validation\desktop-601768bd).Path
   Start-Process -FilePath (Join-Path $validationDir 'Path of Building-PoE2.exe') -WorkingDirectory $validationDir
   ```

2. Na liście buildów otwórz kolejno `baseline`, `boots`, `weapon`, `support` i `passive`. Używaj zapisanych w XML ustawień, aktywnego zestawu broni 2 i głównego skilla Twister. Zostaw `Configuration` bez zmian. Jeśli UI proponuje konwersję drzewa lub zmianę ustawień, pomiń ją.
3. Dla każdego buildu przepisz **Combined DPS** i **Effective Hit Pool** z panelu statystyk. Użyj precyzyjniejszej wartości z tooltipa lub zakładki `Calcs`, jeśli panel pokazuje skrót. Przy pasywach zapisz również liczbę punktów dla obu weapon sets.
4. Porównamy każdą wartość według wzoru `abs(desktop - headless) / abs(headless) × 100%`. Kryterium wynosi **≤ 0,1%** dla każdej metryki. Jeżeli dany odczyt jest zaokrąglony zbyt mocno, podeślij zrzut lub dokładniejsze dane z `Calcs`.
5. Otwórz ponownie `baseline` i potwierdź oba odczyty. Zamykaj warianty bez zapisu. Nie otwieraj do tej próby własnej postaci.

## Passive tree

| Dane | Już dostępne w PoB | Stan Companion |
|---|---|---|
| Allocated node IDs | `build.spec.allocNodes`, indeksowane po ID, oraz `allocMode` | Bridge wybiera tylko ascendancy notables i keystones. Pełny odczyt wymaga rozszerzenia bridge i MCP. |
| Nazwy i opisy | `dn`, `name`, `sd` i w wybranych przypadkach `reminderText` | Bridge zwraca nazwę i opis wybranych węzłów. MCP zwraca ich nazwy. |
| Modifiers | `node.modList` zasilane przez `PassiveTreeClass:ProcessStats` | Brak strukturalnego eksportu. Tekst `sd` może być dostępny dla wybranych węzłów. |
| Połączenia | `linkedId` dla ID i `linked` dla obiektów w aktywnym spec | Brak eksportu. Dynamiczne ścieżki i warunki alokacji wymagają uwzględnienia stanu buildu. |
| Unallocated nodes | `build.spec.nodes` zestawione z `build.spec.allocNodes` | Brak eksportu. Przy odczycie trzeba odróżniać węzły dostępne do alokacji od nieprzydzielonych. |
| Ascendancy nodes | `ascendancyName`, typ oraz oznaczenie startu | Aktualny MCP zwraca przydzielone notables, bez pełnego drzewa ascendancy. |
| Jewel sockets | `spec.tree.sockets`, typ `Socket`, `containJewelSocket` i powiązanie ze slotami itemów | Companion zwraca wyposażone jewels. Brak listy pustych socketów i ich powiązań w MCP. |
| Passive point availability | `CountAllocNodes()` podaje zużycie w kategoriach. `buildMode:EstimatePlayerProgress()` wylicza limity i stan weapon sets z danymi buildu. | MCP zwraca zagregowane wartości zużycia. Odczyt osobnych limitów i dostępnych punktów wymaga rozszerzenia bridge. |

Punkty wejścia w kodzie to `Classes/PassiveSpec.lua`, `Classes/PassiveTree.lua`, `Modules/Build.lua` i `Modules/CalcSetup.lua` w podmodule oraz `src/engine/bridge.lua` i `src/mcp/tools.ts` w Companion.

## Bezpośrednie MCP w Codex

`codex mcp get poe2-build-companion` potwierdził wpis globalny w konfiguracji bieżącego użytkownika. Wpis uruchamia `node.exe dist/mcp.js` przez stdio i przekazuje `COMPANION_USER_DATA` wskazujące na `dist/mcp-validation-profile`. Profil zawiera wyłącznie Deadeye. Ta aktywna sesja nie udostępnia zarejestrowanych narzędzi Companion.

W IDE wybierz **Restart extension** w ustawieniach MCP i otwórz sesję Codexa w tym projekcie. Poproś o bezpośrednie wywołanie `get_character` i `get_stats` z serwera `poe2-build-companion`. Sprawdzenie zaliczymy po zobaczeniu faktycznego MCP tool call w sesji i odpowiedzi z Deadeye/Twister. `dist` zawiera zarówno wygenerowane entry pointy, jak i profil testowy, więc usunięcie folderu wymaga przygotowania obu przed ponownym testem.
