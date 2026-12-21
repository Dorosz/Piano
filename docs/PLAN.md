# PianoTrainer – plan MVP dla agenta

Dec 21, 2026 · @Klaudiusz AI

Aplikacja na iPhone’a uczy grać na Rolandzie FP-30X: czyta klawisze przez MIDI i pokazuje utwór jako spadające nuty albo pięciolinię. MVP ma sprawdzić, czy to działa technicznie.

## Zmiany względem pierwotnego planu

- **Capacitor 8.7, nie 9.** Wersja 9 wymaga Xcode 27, Node 24 i innego punktu startowego (SwiftUI). Plan opisuje linię 8.x, więc przy niej zostajemy. Nie podnoś `@capacitor/*` do 9 bez migracji.
- **Etapy bez czekania.** Użytkownik poprosił o samodzielne PR-y i scalanie. Testy na pianinie i iPhonie robi na końcu, z listy w README.
- **Wybór pliku na iOS** robi wtyczka (`pickFile`), bo iOS nie zna rozszerzenia `.musicxml` i zwykłe pole pliku mogłoby takie pliki wyszarzyć.
- **`Score.xml`** trzyma źródłowy MusicXML, bo pięciolinia rysuje się z tego samego pliku.
- **`View.mount`** dostaje też kroki i rękę, a `PracticeState` ma `expectedKeys` (klawisze, na które utwór czeka).
- **Litery przy nutach** (dodane na prośbę użytkownika): przełącznik w menu, nazwy polskie (H i B), w obu widokach.
- **Nazwa aplikacji** to „Doroszowe Melodie”; „PianoTrainer” zostaje nazwą techniczną.
- **Osoby** (dodane na prośbę użytkownika): dowolna liczba profili w `settings.ts`, każdy z własnymi ustawieniami i utworem. Z tych samych profili skorzysta gitara.
- **Workflow** działa też na pull requestach i na końcu ma dodatkowy krok: start aplikacji w symulatorze i sprawdzenie, że wtyczka Swift odpowiada.
- **`UISceneStoryboardFile`** usunięte z `Info.plist`: z tym kluczem iOS tworzy drugi, zbędny widok ([dokumentacja 8.5](https://capacitorjs.com/docs/updating/8-5)).

## Prompt startowy

Wklej ten tekst jako pierwszą wiadomość w nowej sesji. Reszta dokumentu to specyfikacja, do której prompt odsyła.

```text
Zbuduj MVP aplikacji PianoTrainer według planu:
https://claude.ai/artifact/VqQLTnLP3hXuQr5R8xkhy8

Przeczytaj cały plan, zanim napiszesz kod. Jeśli nie możesz otworzyć linku,
poszukaj docs/PLAN.md w repo. Jeśli tego pliku też nie ma, poproś mnie o niego.

W skrócie: aplikacja na iPhone'a do nauki gry na Rolandzie FP-30X. Czyta klawisze
przez MIDI (USB i Bluetooth), nigdy przez mikrofon. Wczytuje MusicXML i pokazuje
utwór w jednym z dwóch widoków wybieranych w menu: spadające nuty ze świetlnymi
efektami albo pięciolinia. W obu działa ten sam tryb Czekaj: utwór stoi,
dopóki nie zagram właściwych klawiszy.

Zasady:
- To MVP na mój prywatny użytek. Ma działać jak najszybciej, bez dodatkowych funkcji.
- Nie mam Maca. Wersję iOS buduje wyłącznie GitHub Actions.
- Idź etapami z planu. Po każdym etapie zrób commit, napisz mi, co dokładnie mam
  sprawdzić na pianinie lub iPhonie, i zaczekaj na mój wynik.
- Testy automatyczne tylko dla WaitMode i odczytu MusicXML, kilka sztuk.
- Nie masz mojego pianina ani telefonu. Nie pisz, że MIDI, Bluetooth lub iPhone
  działa, dopóki ja tego nie potwierdzę.
- Jeśli plan nie zgadza się z aktualną wersją biblioteki, wierz dokumentacji i typom
  biblioteki, popraw docs/PLAN.md i powiedz mi, co zmieniłeś.
- Pisz do mnie po polsku.

Zacznij od etapu 0. Jeśli nie wiesz, którego repo użyć, zapytaj tylko o to.
```

## Kiedy MVP jest gotowe

MVP jest gotowe, gdy użytkownik potwierdzi na iPhonie z FP-30X wszystkie punkty:

- [ ] Aplikacja odbiera klawisze przez USB.
- [ ] Aplikacja odbiera klawisze przez Bluetooth.
- [ ] Użytkownik wczytuje własny plik MusicXML z aplikacji Pliki.
- [ ] W menu wybiera widok: spadające nuty albo pięciolinia.
- [ ] W obu widokach utwór czeka na właściwe klawisze i rusza po ich zagraniu.
- [ ] Przycisk „Test MIDI” gra akord C-dur na pianinie i słychać go w słuchawkach wpiętych do pianina.
- [ ] Ekran nie gaśnie podczas grania.

## Decyzje techniczne

| Obszar | Wybór | Dlaczego |
| --- | --- | --- |
| Aplikacja | Vite + TypeScript, bez frameworka UI | Dwa ekrany; większość pracy da się sprawdzić w Chrome na PC |
| Powłoka iOS | Capacitor 8.5 lub nowszy, zależności przez SPM | [SPM jest domyślny w wersji 8](https://ionic.io/blog/announcing-capacitor-8), a [8.5 dodaje cykl życia scen wymagany przez Xcode 27](https://capacitorjs.com/docs/updating/8-5) |
| MIDI na PC | Web MIDI w Chrome | Nie wymaga budowania aplikacji |
| MIDI na iPhonie | Własna wtyczka Swift na CoreMIDI | [Safari na iOS nie obsługuje Web MIDI](https://caniuse.com/mdn-api_midiinput) |
| Pięciolinia i odczyt MusicXML | OpenSheetMusicDisplay (OSMD) | Kursor przesuwa się krokami, bez odtwarzania dźwięku, więc pasuje do trybu Czekaj |
| Spadające nuty | Canvas 2D, bez biblioteki | Prostokąty i do 1200 drobnych cząsteczek; WebGL dopiero, gdy pomiar pokaże za mało klatek |
| Dźwięk | Gra samo pianino; aplikacja nie odtwarza dźwięku | Brak opóźnień i pomyłek w rozpoznawaniu |
| Zapis ustawień | localStorage w `try/catch` | Wystarczy dla widoku, ręki i tempa |

Mikrofon nie jest używany nigdzie. Nie dodawaj uprawnienia do niego.

## Architektura

Oba widoki tylko rysują stan. Logika grania jest jedna i nie wie, który widok jest włączony.

```text
MusicXML ──> loadScore ──> Score ──┐
                                   v
FP-30X ──> MidiInput ────────> WaitMode ──> stan + zdarzenia ──┬─> FallingView (canvas)
           (Web / iOS / mock)                                  └─> SheetView (OSMD)
```

### Pliki

```text
src/
  main.ts                 start, przełączanie ekranów
  settings.ts             widok, ręka, tempo
  midi/MidiInput.ts       wspólny interfejs i wybór adaptera
  midi/WebMidiAdapter.ts
  midi/NativeMidiAdapter.ts
  midi/MockAdapter.ts     klawiatura komputera zamiast pianina (?mock=1)
  score/types.ts
  score/loadScore.ts      MusicXML -> Score
  practice/WaitMode.ts    czysta logika, bez DOM
  views/View.ts
  views/FallingView.ts
  views/particles.ts
  views/SheetView.ts
  views/theme.ts          wszystkie kolory i parametry efektów
  ui/menu.ts
  ui/debug.ts             log MIDI, licznik FPS, Test MIDI
public/songs/oda-do-radosci.musicxml
ios/                      projekt Capacitor, commitowany do repo
.github/workflows/ios.yml
docs/PLAN.md
CLAUDE.md
```

### Typy

Czas w całej aplikacji liczymy w ćwierćnutach (`beat`).

```ts
type Hand = 'R' | 'L';
interface NoteEvent { id: number; midi: number; startBeat: number; durationBeats: number; hand: Hand }
interface Step { index: number; beat: number; notes: NoteEvent[] }   // nuty zaczynające się razem
interface Score { title: string; bpm: number; notes: NoteEvent[]; measureBeats: number[] }

interface MidiInput {
  start(): Promise<void>;
  onNoteOn(cb: (midi: number, velocity: number) => void): void;
  onNoteOff(cb: (midi: number) => void): void;
  onDevicesChanged(cb: (names: string[]) => void): void;
  send(bytes: number[]): Promise<void>;
  showBluetoothPairing?(): Promise<void>;   // tylko iOS
}

interface PracticeState {
  playheadBeat: number; stepIndex: number;
  hitNoteIds: Set<number>; pressedKeys: Set<number>; finished: boolean;
}

interface View {
  mount(el: HTMLElement, score: Score): Promise<void>;
  render(state: PracticeState, dtMs: number): void;
  onHit(note: NoteEvent): void;
  onWrong(midi: number): void;
  unmount(): void;
}
```

### Odczyt MusicXML

`loadScore` przechodzi iteratorem OSMD przez utwór i zbiera nuty. Nazwy pól sprawdź w typach zainstalowanej wersji.

- Pozycja i długość: ułamek całej nuty × 4 = ćwierćnuty.
- Wysokość: `halfTone + 12` powinno dać numer MIDI. Test: C4 (środkowe C) = 60.
- Nuty związane łukiem (tie) to jedno naciśnięcie o łącznej długości.
- Pomijaj pauzy i przednutki (grace notes).
- Ręka: górna pięciolinia = prawa, dolna = lewa. Przy jednej pięciolinii wszystko to prawa ręka.
- Brak tempa w pliku: przyjmij 80 BPM.
- Obsłuż `.musicxml`, `.xml` i `.mxl`. Przy błędzie pokaż zrozumiały komunikat.

## Tryb Czekaj

Utwór płynie w swoim tempie do najbliższego kroku i zatrzymuje się, dopóki użytkownik nie zagra wszystkich nut tego kroku.

- **Zaliczenie kroku:** każda oczekiwana nuta musi dostać nowe naciśnięcie po zaliczeniu poprzedniego kroku. Kolejność nut w akordzie jest dowolna.
- **Powtórzona nuta:** przytrzymany klawisz nie zalicza kolejnej takiej samej nuty.
- **Zły klawisz:** zdarzenie `onWrong`, bez cofania i bez kasowania już trafionych nut.
- **Za wczesne naciśnięcie:** liczy się. Krok jest zaliczony, a utwór płynie dalej bez zatrzymania.
- **Ręka:** prawa, lewa lub obie. Nuty drugiej ręki są widoczne, ale przygaszone i niewymagane.
- **Tempo:** 50, 75 lub 100% tempa z pliku.
- **Start:** pozycja zaczyna się 4 ćwierćnuty przed pierwszym krokiem.

```text
tick(dt):
  cel = finished ? koniecUtworu : steps[stepIndex].beat
  v   = bpm * tempo / 60000            // ćwierćnuty na ms
  jeśli playhead < beat ostatniego zaliczonego kroku: v = v * 4   // dogonienie
  playhead = min(playhead + dt * v, cel)
```

Testy jednostkowe: pojedyncza nuta, akord w dowolnej kolejności, powtórzona nuta, zły klawisz, tylko prawa ręka.

## Widok: spadające nuty

Wzór to [film kanału Rousseau](https://youtu.be/NPBCbTZWnq0). Kolory i układ poniżej odczytano ze zrzutu ekranu z 0:32. Ruch iskier jest oszacowany z jednej klatki, więc potwierdza go użytkownik po etapie 5.

Najważniejsze cechy wzoru:

- Tło jest całkiem czarne, a jedyne światło pochodzi od nut i trafień.
- Kolor paska zależy od wysokości na ekranie: ciemna zieleń u góry, jasny cyjan tuż nad klawiaturą.
- W miejscu trafienia pojawia się prawie biały rozbłysk, a wciśnięty klawisz świeci na cyjanowo.
- Iskry to drobny pył, który unosi się w skręconych obłokach i powoli gaśnie. Nie są to duże krople ani konfetti.

### Układ

- Ekran poziomy. Klawiatura na dole zajmuje ok. 26% wysokości, nad nią jest cienka, jasna linia uderzenia.
- Klawiatura wygląda jak prawdziwa: przygaszone białe klawisze, czarne krótsze i węższe. Bez rąk i bez napisów z filmu.
- Zakres klawiszy dopasowany do utworu: od C do C, najmniej 3 oktawy. Film pokazuje całą klawiaturę, ale na telefonie paski byłyby zbyt wąskie.
- Pasek leży dokładnie nad swoim klawiszem. Nad białym ma prawie jego szerokość, nad czarnym ok. 65% tej szerokości. Rogi są lekko zaokrąglone.
- Bardzo słabe pionowe linie co oktawę, przy każdym C, i podpis C na klawiszu.
- Uwzględnij wycięcie ekranu (safe area).

### Ruch

```text
pxPerBeat = wysokośćObszaru / 4                              // widać 4 ćwierćnuty naprzód
dółPaska  = liniaUderzenia - (note.startBeat - playheadBeat) * pxPerBeat
wysokość  = note.durationBeats * pxPerBeat - 3
```

Pasek staje dolną krawędzią na linii i czeka. Po zagraniu wsuwa się pod klawiaturę zgodnie z długością nuty.

### Efekty

| Element | Zachowanie | Wartość startowa |
| --- | --- | --- |
| Tło | Jednolite | `#000000` |
| Linie oktaw | Ledwo widoczne | `#141716` |
| Pasek | Gradient według położenia na ekranie, wspólny dla wszystkich pasków | góra `#264F31`, 35% `#408060`, 55% `#529F89`, 80% `#68C9C2`, linia `#BEE6E8` |
| Poświata paska | Wąska, w kolorze paska, mocniejsza przy linii | 6–10 px, 35% krycia |
| Trafienie | Prawie biały rozbłysk na linii z miękką, szeroką poświatą | `#EEF0F0`, promień ok. 2 szerokości klawisza |
| Wciśnięty właściwy klawisz | Świeci, najmocniej u góry; słaby odblask na sąsiednich | `#8EFBF7` |
| Iskry przy trafieniu | Pył wylatuje z linii w górę i skręca | 40 punktów po 1–2 px, życie 1,5–2,5 s |
| Iskry przy przytrzymaniu | Obłok rośnie, dopóki klawisz jest wciśnięty i pasek trwa | 1–2 punkty na klatkę |
| Oczekiwany klawisz | Delikatne pulsowanie | `#68C9C2`, 40% krycia |
| Nuty niewymaganej ręki | Ten sam gradient, przygaszony, bez iskier | 25% krycia |
| Zły klawisz | Czerwony błysk klawisza | `#EF4444`, 250 ms |

Obie ręce mają ten sam kolor, tak jak w filmie. W `theme.ts` zostaw osobne gradienty dla prawej i lewej ręki, na razie z tymi samymi wartościami.

Ruch iskry: start w górę z małym rozrzutem na boki, potem hamowanie i dryf w wolnozmiennym polu szumu. Sąsiednie iskry skręcają razem, dlatego tworzą obłoki. Bez grawitacji.

Iskry wywołuje prawdziwe naciśnięcie klawisza, a nie sam upływ czasu.

### Wydajność

- Cel: stałe 60 klatek na sekundę na iPhonie.
- Poświatę narysuj raz do małych obrazków poza ekranem i używaj ich z `globalCompositeOperation = 'lighter'`. Nie używaj `shadowBlur` w każdej klatce.
- Stała pula 1200 cząsteczek, bez tworzenia obiektów w pętli rysowania.
- Ogranicz `devicePixelRatio` do 2.
- Rysuj tylko paski widoczne na ekranie.

## Widok: pięciolinia

OSMD rysuje zapis w jednej poziomej linii, a widok przewija się tak, by kursor był w lewej trzeciej części ekranu.

- Kursor przesuwaj, aż jego pozycja dojdzie do `step.beat`. Nie zakładaj, że jeden krok to jedno `cursor.next()`, bo kursor zatrzymuje się też na pauzach.
- Zaliczony krok robi się zielony. W MVP wystarczy pokolorować cały akord.
- Zły klawisz: czerwony błysk na małej klawiaturze pod nutami.
- Klawiaturę rysuje ten sam kod co w widoku spadających nut.
- OSMD musi rysować w widocznym kontenerze o znanej szerokości. Inicjalizuj go dopiero po pokazaniu widoku.

## Menu

Menu to jeden ekran startowy. Ustawienia zapamiętują się między uruchomieniami.

| Pole | Opcje | Domyślnie |
| --- | --- | --- |
| Utwór | Przykładowy / Wczytaj plik | Przykładowy |
| Widok | Spadające nuty / Pięciolinia | Spadające nuty |
| Ręka | Prawa / Lewa / Obie | Prawa |
| Tempo | 50 / 75 / 100% | 75% |
| Pianino | Stan połączenia, Połącz przez Bluetooth, Test MIDI | – |

Podczas grania widoczne są tylko: Od początku, Zmień widok, Menu. Zmiana widoku zachowuje miejsce w utworze. Log MIDI i licznik FPS włącza przełącznik „Diagnostyka”.

## Wtyczka MIDI na iOS

Wtyczka jest mała: odbiera zdarzenia, wysyła bajty i otwiera systemowe okno parowania Bluetooth.

- Klasa: `@objc(MidiPlugin) public class MidiPlugin: CAPPlugin, CAPBridgedPlugin`, `jsName = "Midi"`.
- Rejestracja: podklasa `CAPBridgeViewController`, w `capacitorDidLoad()` wywołaj `bridge?.registerPluginInstance(MidiPlugin())` ([dokumentacja](https://capacitorjs.com/docs/ios/custom-code)).
- Od Capacitora 8.5 tę podklasę [tworzy się w `SceneDelegate`](https://capacitorjs.com/docs/updating/8-5), a nie w storyboardzie.
- **Nie dodawaj nowych plików Swift do projektu.** Bez Xcode wymaga to ręcznej edycji `project.pbxproj`. Dopisz obie klasy do istniejącego `AppDelegate.swift`.

| Metoda lub zdarzenie | Działanie |
| --- | --- |
| `start()` | Tworzy klienta i porty, podłącza wszystkie źródła, wyłącza wygaszanie ekranu (`isIdleTimerDisabled`) |
| `listDevices()` | Nazwy źródeł i wyjść |
| `send({ bytes })` | Wysyła komunikat do wyjść FP-30X |
| `showBluetoothPairing()` | Otwiera `CABTMIDICentralViewController` z przyciskiem Gotowe |
| zdarzenie `midi` | `{ status, data1, data2 }` |
| zdarzenie `devicesChanged` | Lista nazw po podłączeniu lub odłączeniu |

Na co uważać:

- Note on z siłą 0 oznacza note off.
- Odfiltruj komunikaty systemowe, np. active sensing i clock.
- CoreMIDI wywołuje kod na własnym wątku. `notifyListeners` wołaj z głównego.
- Po zmianie urządzeń podłącz nowe źródła, ale żadnego dwa razy.
- Przy USB i Bluetooth naraz ignoruj drugi note on tego samego klawisza w ciągu 30 ms.
- W `Info.plist` dodaj `NSBluetoothAlwaysUsageDescription` i ustaw tylko orientację poziomą.
- „Test MIDI” wysyła C-E-G (60, 64, 67) na kanale 1 i po sekundzie note off.

## Budowanie bez Maca

GitHub Actions tworzy niepodpisany plik `.ipa`, a użytkownik podpisuje go i instaluje przez Sideloadly na Windows. Przy darmowym Apple ID trzeba to powtarzać co 7 dni.

```yaml
name: iOS
on:
  workflow_dispatch:
  push:
    branches: [main]
    paths: ['src/**', 'public/**', 'ios/**', 'package*.json', 'index.html', '.github/workflows/ios.yml']
concurrency:
  group: ios
  cancel-in-progress: true
jobs:
  build:
    runs-on: macos-26
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run build
      - run: npx cap sync ios
      - name: Build bez podpisu
        run: >
          xcodebuild build -project ios/App/App.xcodeproj -scheme App
          -configuration Release -sdk iphoneos
          -destination 'generic/platform=iOS' -derivedDataPath build
          CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO
      - name: Pakowanie IPA
        run: |
          mkdir Payload
          cp -R build/Build/Products/Release-iphoneos/App.app Payload/
          zip -qry PianoTrainer.ipa Payload
      - uses: actions/upload-artifact@v4
        with: { name: PianoTrainer, path: PianoTrainer.ipa }
```

Ten plik to nieuruchomiony szkic. Błędy kompilacji czytaj przez `gh run view --log-failed`. Projekt iOS utwórz raz poleceniem `npx cap add ios` i dodaj do repo. Jeśli polecenie nie zadziała poza macOS, uruchom je jednorazowo w Actions i pobierz wynik.

## Etapy

Największe ryzyko, czyli iPhone i MIDI, sprawdzamy w etapie 2, zanim powstanie reszta. Po każdym etapie agent zatrzymuje się i czeka na wynik użytkownika.

### Etap 0: repo

- [ ] Zapisz ten plan jako `docs/PLAN.md`.
- [ ] Utwórz `CLAUDE.md`: cel, komendy, zasady z promptu, aktualny etap, link do `docs/PLAN.md`. Aktualizuj go po każdym etapie, by kolejna sesja wiedziała, gdzie skończyć i zacząć.
- [ ] Szkielet Vite + TypeScript, działające `npm run dev` i `npm run build`.

### Etap 1: MIDI w Chrome

- [ ] `MidiInput`, `WebMidiAdapter`, `MockAdapter`, klawiatura na ekranie, log, Test MIDI.

**Użytkownik sprawdza:** pianino podłączone przez USB do PC. Klawisze podświetlają się na ekranie, a Test MIDI gra akord.

### Etap 2: iPhone

- [ ] Capacitor, wtyczka Swift, `NativeMidiAdapter`, workflow, plik `.ipa`.

**Użytkownik sprawdza:** instalacja przez Sideloadly, klawisze przez USB, potem przez Bluetooth, Test MIDI, ekran nie gaśnie.

### Etap 3: spadające nuty

- [ ] „Oda do radości”, 8 taktów: melodia w prawej ręce, proste akordy w lewej. Wygeneruj plik samodzielnie.
- [ ] `loadScore`, `WaitMode` z testami, `FallingView` z prostymi paskami bez efektów.

**Użytkownik sprawdza:** gra cały utwór prawą ręką, potem obiema.

### Etap 4: pięciolinia i menu

- [ ] `SheetView`, menu z wyborem widoku, wczytywanie własnego pliku, zapamiętane ustawienia.

**Użytkownik sprawdza:** oba widoki na iPhonie, zmianę widoku w trakcie utworu i jeden własny plik MusicXML.

### Etap 5: efekty

- [ ] Poświata, błysk, iskry i pulsowanie klawisza według tabeli efektów.

**Użytkownik sprawdza:** podobieństwo do filmu i licznik FPS na iPhonie. Kolory i liczbę iskier agent poprawia w `theme.ts`.

### Etap 6: odbiór

- [ ] Krótkie README: uruchomienie w Chrome, pobranie `.ipa`, instalacja.
- [ ] Lista „Kiedy MVP jest gotowe” przejdzie w całości na iPhonie.

## Ryzyka i plan B

| Problem | Co zrobić |
| --- | --- |
| Pianina nie widać przez USB | Sprawdź kabel (musi przesyłać dane) i ustawienie sterownika USB w instrukcji FP-30X. W innych modelach Rolanda iOS [wymaga trybu GENERIC](https://support.roland.com/hc/en-us/articles/208221823-JUNO-DS61-JUNO-DS76-JUNO-DS88-How-Do-I-Connect-the-JUNO-DS-to-an-iOS-Device) |
| Chrome nie widzi pianina | Zamknij inne programy MIDI i sprawdź sterownik Rolanda dla Windows |
| Bluetooth nie łączy | „FP-30X MIDI” paruj w aplikacji, [nie w Ustawieniach iOS](https://manualshive.com/en/manual/roland/fp-30x/1480875?page=7) |
| JS zgłasza „plugin is not implemented” | Sprawdź, czy `SceneDelegate` tworzy podklasę, a nie zwykły `CAPBridgeViewController` |
| Wtyczka nadal się nie rejestruje | Przenieś ją do lokalnego pakietu npm z `Package.swift` |
| Mniej niż 50 FPS | Najpierw mniej iskier i `devicePixelRatio` 1,5, potem PixiJS |
| OSMD źle czyta plik | Otwórz go w MuseScore i wyeksportuj ponownie do MusicXML |

## Poza zakresem MVP

Te funkcje powstaną później: ocena rytmu i punkty, metronom, akompaniament drugiej ręki, nauka akordów, ćwiczenia czytania nut, import plików MIDI, statystyki, biblioteka utworów. Powtórki w zapisie nutowym też mogą poczekać.

## Co przygotowuje użytkownik

- [ ] Repo na GitHubie z włączonymi Actions. W prywatnym repo minuty macOS szybko zużywają limit. Do publicznego nie dodawaj plików z utworami chronionymi prawem autorskim.
- [ ] Node.js i Chrome na PC.
- [ ] Kabel USB-B do PC i do iPhone’a (USB-C lub przejściówka do Lightning).
- [ ] Sideloadly i Apple ID.
- [ ] Na iPhonie włączony Tryb dewelopera. Opcja pojawia się po pierwszej instalacji takiej aplikacji.

## Źródła

- [Capacitor: aktualizacja do 8.5](https://capacitorjs.com/docs/updating/8-5)
- [Capacitor: własny kod na iOS](https://capacitorjs.com/docs/ios/custom-code)
- [Film wzorcowy: Rousseau, River Flows in You](https://www.youtube.com/watch?v=NPBCbTZWnq0) (wygląd odczytany ze zrzutu ekranu z 0:32)
