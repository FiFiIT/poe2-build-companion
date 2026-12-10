# Aktualizacja silnika Path of Building 2

## Stan wyjściowy

[pob-engine.json](../pob-engine.json) śledzi URL upstream, wersję z manifestu, pełny commit i SHA-256 `lua51.dll`. Gitlink podmodułu i ten plik aktualizujemy razem. Numer wersji sam nie identyfikuje rewizji.

| Kopia | Wersja | Pochodzenie |
|---|---|---|
| `vendor/PathOfBuilding-PoE2` | 0.23.1 | Dokładny HEAD `601768bd105869618c3d6581b883e5d7aeec91b2`, taki sam jak gitlink. Oficjalny tag `v0.23.1` wskazuje inny commit, `7d6f530`. |
| `dist/pob-validation/desktop-601768bd` | 0.23.1 | Lokalna kopia desktopowa utworzona z `601768bd105869618c3d6581b883e5d7aeec91b2`. Sprawdzone biblioteka LuaJIT, `CalcDefence.lua` i drzewo `0_5` są zgodne z podmodułem. |
| Zainstalowany desktop PoB | 0.24.0 win32 | Manifest wskazuje 0.24.0. Oficjalny tag odpowiada `473b801a0c64ab8d735f92077334e49134c4c8c5`. Instalacja nie zawiera Git HEAD. Powiązanie z SHA to pochodzenie wydania, a nie odczyt commita instalacji. |
| Izolowane kopie desktop i headless, np. `<prywatny-katalog>/pob-test` | 0.24.0 | Kopie zainstalowanego wydania o tym samym pochodzeniu. Mają identyczną LuaJIT, `CalcDefence.lua` oraz drzewo `0_5` jak instalacja. Kopia headless dodaje wrapper z checkoutu projektu. |
| `dist/engine.js`, `dist/mcp.js` oraz lokalny audit runner | zależna od wybranego silnika | To hosty, które ładują silnik z odpowiedniego katalogu. Zwykły build developerski wskazuje podmoduł, a audit runner wymaga `POB_DIR`. Sam plik JS nie zawiera drugiej kopii PoB. |
| Wydanie Electron | z gitlinku użytego podczas pakowania | `extraResources` kopiuje silnik do `resources/pob`. Przypisuj hash i wersję do każdego zbudowanego artefaktu. |

`CalcDefence.lua` ma SHA-256 `b9957864dda3ab6c914a213402284801a3c15fd37d5127cc1618a9955904d479` w podmodule i `6532ec326b5717727695aa056c9a7a194a0b2cd70a5b2e48a49a6a410c3c23c2` w kopiach 0.24.0. Test odizolowanego profilu potwierdził zgodność obu zestawów na 0.24.0. Test pięciu wariantów fixture potwierdził zgodność kopii z `601768bd`. [Wyniki walidacji](../ROADMAP.md) · [Wydania PoB](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases) · [Commit wydania 0.24.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/commit/473b801a0c64ab8d735f92077334e49134c4c8c5)

### Integracja i ryzyka

| Obszar | Co sprawdzić przy aktualizacji |
|---|---|
| Runtime i pakiet | Windows x64, lokalny Node 22.16.0, Node 24 w workflow GitHub, Electron 45.3.3 i Koffi 3.3.8 w obecnym lockfile. `host.ts` ładuje `runtime/lua51.dll` przez Koffi, używa Lua C ABI i ustawia katalog roboczy na `src`. Sprawdź ABI, zależne DLL, `runtime/lua`, `dkjson`, launcher i ścieżki ASAR. Po spakowaniu uruchom MCP z EXE w trybie `ELECTRON_RUN_AS_NODE=1`. |
| `bridge.lua` | Sprawdź `HeadlessWrapper.lua`, callback `OnFrame`, `loadBuildFromXML`, `GetMiscCalculator`, shape `mainEnv/mainOutput`, aktywne grupy gemów, `CountAllocNodes`, sloty i oznaczenia weapon setów. Brakujące klucze statystyk mogą zmienić ranking bez wyjątku. Porównaj `CombinedDPS`, `TotalDPS`, `TotalEHP`, max hit, rezerwacje i wymagania. |
| Symulacje i TS | Sprawdź `Item:BuildModList`, quality i catalyst, augments, runy, wymagania, przypisania i synchronizację gearu w `applyEquips`. Sprawdź tymczasowy `customModsList`, restart i odtworzenie committed load/equip po timeout, anulowaniu i błędzie. Zachowaj porównanie wyniku wspólnej podmiany i opcji `keep`. |
| Assisted Trade Mode A | `upgradeQuery` korzysta z lokalnego `Data/QueryMods.lua` i generatora PoB. Zweryfikuj shape query, statusy, walutę i wagi. Utrzymaj ręczny import ofert i link do oficjalnej strony. Brak lokalnych danych powinien zakończyć generowanie błędem bez pobierania danych z wewnętrznych endpointów. |
| MCP | Zarejestrowany lokalny serwer startuje z Node i `dist/mcp.js` oraz osobnym `COMPANION_USER_DATA`. Pakiet wskazuje `app.asar/dist/mcp.js`. `POB_DIR` jest przekazywany przez klasę Engine do procesu hosta, a nie traktowany jako przełącznik zarejestrowanego serwera. Do prób ustaw osobną nazwę serwera i katalog danych albo użyj skryptu smoke. Po zmianie plików zrestartuj testowy proces przed sprawdzeniem schematu. |
| CI i zależności | Obecny lokalny `../core` ma HEAD `19578ec5eadb47e4e5b9881979d54f35525e1543`. Workflow pobiera jego domyślną gałąź bez przypięcia SHA, więc ustal i zapisz rewizję używaną w buildzie wydania. Zwykły workflow CI pomija submoduł, a testy natywne wymagają go na Windows. Za pełną weryfikację uznawaj run z rzeczywiście dostępnym silnikiem. |

## Przed aktualizacją

1. Zatrzymaj zapisy w testowanych profilach na czas tworzenia kopii. W prywatnym katalogu kopii poza repo zabezpiecz oryginalne XML-e PoB, lokalne katalogi `COMPANION_USER_DATA`, ustawienia PoB, lokalną konfigurację MCP i działające paczki aplikacji. Zapisz SHA-256 ważnych XML-i i artefaktów. Podczas rollbacku użyj odrębnej kopii sprzed aktualizacji. Zabezpiecz też zależność `../core` wskazywaną przez lockfile.
2. Sprawdź `git status --short`, `git diff`, `git diff --cached`, `git ls-files -o --exclude-standard` oraz `git submodule status`. Kopia Git zawiera zatwierdzoną historię. Niezatwierdzone pliki i zmiany w katalogu roboczym wymagają osobnej prywatnej kopii albo zatwierdzonego snapshotu po przeglądzie. Obecny worktree ma zmiany Assisted Trade i nowe testy, dlatego tag bieżącego HEAD nie jest jeszcze snapshotem aktualnie działającego buildu.
3. Uruchom `node scripts/pob-pre-update.mjs`. Zachowaj ścieżkę wypisanego `report.json`. Skrypt wykonuje regresje, typecheck, build, headless i prawdziwy MCP stdio w izolowanym profilu. Sprawdza import, przeładowanie kopii, obydwa weapon sets, pojedynczą podmianę, zestaw, budżet i odtworzenie baseline. Testy regresyjne sprawdzają wstrzyknięte błędy, anulowania i timeout. Uruchomienie skryptu nadpisuje standardowe **artefakty kompilacji** pod `dist`; przed nim zachowaj wydanie używane do rollbacku.
4. Po osobnym przeglądzie uprawniony operator tworzy snapshot kodu. Dodawaj tylko konkretne sprawdzone ścieżki, przejrzyj nazwę i treść każdego staged pliku oraz gitlink. Trzymaj XML-e postaci, eksporty Trade, logi, bezwzględne ścieżki profili, konfiguracje MCP i sekrety poza Git. Zachowaj śledzone fixture regresyjne.

Przykład kopii Git po zatwierdzeniu snapshotu. Użyj świeżej nazwy tagu i prywatnego katalogu kopii już sprawdzonego przez operatora. Polecenia nie są częścią skryptów.

```powershell
git diff --cached --stat
git diff --cached --check
git diff --cached
# Dopiero po przeglądzie i zgodzie zatwierdź wybrane pliki.
git commit -m "Capture validated pre-PoB-update baseline"
git status --short
git tag -a pob-pre-1.0 -m "Validated baseline before PoB 1.0 update"
git bundle create "$backupDir/companion.bundle" --all
git bundle verify "$backupDir/companion.bundle"
# Jawny ref pozwala uwzględnić odłączony HEAD podmodułu w bundle.
git -C vendor/PathOfBuilding-PoE2 branch backup-pob-pre-1.0 HEAD
git -C vendor/PathOfBuilding-PoE2 bundle create "$backupDir/pob.bundle" --all
git -C vendor/PathOfBuilding-PoE2 bundle verify "$backupDir/pob.bundle"
```

Przechowuj bundle prywatnie, bo pełna historia może zawierać dane usunięte z bieżącego drzewa. Bundle superprojektu zapisuje gitlink, a obiekty PoB znajdują się w osobnym bundle. [Dokumentacja git bundle](https://git-scm.com/docs/git-bundle)

## Izolowana aktualizacja do wskazanego SHA

1. Utwórz sąsiedni worktree z zatwierdzonego tagu i własnym podmodułem. Położenie obok pierwotnego repo zachowuje względną ścieżkę `../core`. Przygotowanie zależności w nowym worktree odbywa się z zatwierdzonego lockfile i po przeglądzie skryptów instalacyjnych. Istniejący checkout i instalacja pozostają źródłem rollbacku.

```powershell
git worktree add -b chore/pob-1.0 ../poe2-companion-pob-update pob-pre-1.0
Set-Location ../poe2-companion-pob-update
git submodule update --init --checkout vendor/PathOfBuilding-PoE2
git -C vendor/PathOfBuilding-PoE2 remote get-url origin
# Użyj oficjalnego, zweryfikowanego taga albo pełnego SHA z upstream.
$pobRef = '<dokładny tag lub pełny SHA>'
git -C vendor/PathOfBuilding-PoE2 fetch origin $pobRef
$pobCommit = git -C vendor/PathOfBuilding-PoE2 rev-parse 'FETCH_HEAD^{commit}'
git -C vendor/PathOfBuilding-PoE2 show --stat $pobCommit
git -C vendor/PathOfBuilding-PoE2 diff --stat HEAD $pobCommit
# Po porównaniu pełnego SHA z oficjalnym źródłem i przeglądzie zmian:
git -C vendor/PathOfBuilding-PoE2 switch --detach $pobCommit
Select-String -Path vendor/PathOfBuilding-PoE2/manifest.xml -Pattern '<Version'
Get-FileHash vendor/PathOfBuilding-PoE2/runtime/lua51.dll
```

2. Uaktualnij `pob-engine.json` danymi z manifestu, pełnym SHA i małymi literami SHA-256 DLL. Przejrzyj diff upstream pod kątem ścieżek z tabeli, popraw integrację, jeśli wymaga tego nowy kontrakt. Dodaj do indeksu tylko zatwierdzone pliki, w tym `git add -- pob-engine.json vendor/PathOfBuilding-PoE2`. Sprawdź ścieżki i gitlink przez `git diff --cached --submodule=log`. Nie zastępuj podmodułu plikami skopiowanymi z instalatora.
3. Zbuduj lokalną kopię desktopowego PoB z tego samego commita, z osobnym folderem `Builds` i bez auto-update. Sprawdź wersję i pochodzenie modułów. Załaduj **ten sam XML** w obu środowiskach. Zachowaj aktywny skill, weapon set, konfigurację przeciwnika, buffy i ustawienia PoB. Po aktualizacji sprawdzaj nowych archetypów na osobnych kopiach. Zmiany DPS względem starej rewizji zapisuj jako obserwacje. Kryterium zgodności dotyczy porównania desktop ↔ headless w nowej rewizji.

## Po aktualizacji i przed wydaniem

1. Uruchom `node scripts/pob-post-update.mjs --smoke-only --previous "<poprzedni report.json>"`. Raport zapisze dwa XML-e i ich hashe, konfigurację podstawową (skill i weapon set), dokładne wartości headless oraz ID ostrzeżeń. Nowe `missing node` blokują zaliczenie. Dla każdego ustal wersję drzewa, źródło krawędzi, istnienie ID w danych i wpływ na alokowane węzły oraz staty. Znane 14 ostrzeżeń dla `0_5` ma wyniki audytu w [ROADMAP.md](../ROADMAP.md).
2. Na desktopie z tego samego commita odczytaj wartości obu wygenerowanych XML-i bez zapisywania lub konwersji. Użyj precyzyjnego odczytu w `Calcs` albo lokalnego odczytu `mainOutput` z natywnego desktopowego procesu testowego. Zapisz odczyty po ustabilizowaniu obliczeń i powtórz import w nowym procesie. Rozbieżny wynik zachowaj z ustawieniami i kolejnością ładowania, a przed wydaniem wyjaśnij różnicę. Przygotuj prywatny plik JSON w formacie poniżej. Hash ma pochodzić z faktycznie wczytanego pliku. Zastąp przykładowe liczby swoimi pomiarami.

```json
{
  "commit": "<pełny commit desktopowego silnika>",
  "cases": {
    "fixture": { "xmlSha256": "<hash XML>", "weaponSet": 2, "skill": "Twister", "CombinedDPS": 1.0, "TotalEHP": 1.0 },
    "alternate": { "xmlSha256": "<hash XML>", "weaponSet": 1, "skill": "Twister", "CombinedDPS": 1.0, "TotalEHP": 1.0 }
  }
}
```

3. Uruchom `node scripts/pob-post-update.mjs --previous "<poprzedni report.json>" --desktop "<katalog kopii PoB>" --readings "<desktop.json>"`. Skrypt wymaga zgodności manifestu, DLL, kluczowych modułów i drzewa, hashy wejściowych, zestawu broni, skilla oraz tolerancji **0,1%** dla DPS/EHP (minimum tolerancji absolutnej 0,001 dla wartości bliskich zeru). Powtarzany run generuje identyczne XML-e z tego samego fixture. Smoke bez odczytów desktopowych pozostaje testem częściowym.
4. W izolowanych profilach przeprowadź dodatkowe próby na kopii lokalnego buildu oraz na co najmniej jednym buildzie używającym nowej mechaniki, jeśli nowa rewizja ją obsługuje. W obu środowiskach sprawdź import, kompletność pasywów i itemów, reload po zapisie kopii, DPS/EHP, atrybuty, Spirit, wymagania i weapon sets. Sprawdź nowe skille i ascendancy na przykładach Shadow, Duelist i aktualnego startera, gdy ich dane są dostępne. Zapisz obsługiwane przypadki i te, które nadal wymagają wsparcia upstream. Sprawdź też pakiet Electron i połączenie z faktycznie zarejestrowaną kopią MCP oraz ręczny przepływ Assisted Trade.
5. Przejrzyj Git, pliki staged i raporty. Po zaakceptowaniu wyników zatwierdź zmiany i utwórz tag release na zweryfikowanym commicie Companion. Tag wydania `v<wersja>` musi odpowiadać `package.json`; jego push uruchamia workflow tworzący draft wydania. Użyj odrębnej nazwy dla lokalnego tagu zapasowego. Zapisz SHA Companion, PoB i core, wersję gry i PoB, SHA-256 binariów oraz status testów. Utrzymuj istniejący tag i stare artefakty do rollbacku. Publikacja draftu i przełączenie MCP następują po odrębnej decyzji.

### Kontrola prywatności paczki

- Przechowuj profile MCP i raporty Trade w prywatnym katalogu poza `dist` i `release`. Nowe raporty ze skryptów walidacyjnych trafiają do ignorowanego `local-validation/`. Istniejące profile mogą pozostać pod dotychczasowymi ścieżkami.
- Electron Builder pakuje wskazane pliki aplikacji z `dist` i zależności produkcyjne. Hook przed pakowaniem wyznacza listę zasobów PoB z plików śledzonych w czystym podmodule. Dodatkowe lokalne pliki podmodułu pozostają poza paczką.
- Po zbudowaniu uruchom `npm run check:package -- release/win-unpacked`. Kontrola sprawdza ASAR, fizyczne rozpakowane pliki, zależności, dane PoB i dodatkowe zasoby. Hook `afterPack` blokuje tworzenie artefaktów przy rozbieżności, a workflow powtarza kontrolę przed utworzeniem draftu wydania. Dla buildów w innym katalogu podaj katalog `win-unpacked` jako argument.

## Rollback

1. Zatrzymaj tylko proces testowego MCP i procesy aplikacji używające wadliwego silnika. Zachowaj raporty i katalogi danych nowej wersji do porównania. Bazowe fixture i oryginalne XML-e PoB pozostają źródłem tylko do odczytu.
2. Przywróć wcześniej zweryfikowaną parę **Companion + PoB**. Najszybciej wrócić do zachowanego pakietu i przypiętego profilu albo uruchomić stary tag w osobnym worktree.

```powershell
git worktree add --detach ../poe2-companion-pob-rollback pob-pre-1.0
Set-Location ../poe2-companion-pob-rollback
git submodule update --init --checkout vendor/PathOfBuilding-PoE2
git submodule status
node scripts/pob-pre-update.mjs
```

3. Gdy upstream jest niedostępny, odczytaj zweryfikowane prywatne bundle przez `git bundle verify`, odtwórz checkout Companion z tagu i pobierz przypięte obiekty PoB z osobnego bundle do jego podmodułu. Porównaj gitlink i `pob-engine.json` przed startem. Jeśli aktualizacja została scalona, przywróć zmiany zwykłym `git revert` po przeglądzie. Zachowaj nowsze branche i tagi do diagnozy.
4. Uruchom starą parę na osobnej kopii ostatniego kompatybilnego profilu, jeśli nowsza wersja zapisała nowy format. Przywróć ścieżki z lokalnej kopii konfiguracji MCP. Sprawdź `get_character`, `get_stats`, reload i jedną podmianę. Porównaj z raportem pre-update tej samej wersji i konfiguracji.
