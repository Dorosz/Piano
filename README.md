# Doroszowe Melodie

Darmowa aplikacja na iPhone'a do nauki gry na Rolandzie FP-30X. Pokazuje utwór jako spadające nuty albo pięciolinię i czeka, aż zagrasz właściwe klawisze. Klawisze czyta przez MIDI (USB lub Bluetooth), nigdy przez mikrofon. Dźwięk wydaje samo pianino.

## Uruchomienie w Chrome na PC

Potrzebujesz [Node.js](https://nodejs.org) 22 lub nowszego.

```bash
npm install
npm run dev
```

Otwórz w Chrome adres `http://localhost:5173` i zezwól na MIDI. Pianino podłącz kablem USB.

Bez pianina: `http://localhost:5173/?mock=1`. Klawisze Z–M to C3–H3, a Q–P to C4–E5.

## Instalacja na iPhonie za darmo

Nie potrzebujesz Maca ani płatnego konta Apple. Potrzebujesz PC z Windows, kabla do iPhone'a i zwykłego Apple ID.

### 1. Pobierz plik `.ipa`

1. Zaloguj się na GitHubie i otwórz [Actions → iOS](https://github.com/Dorosz/Piano/actions/workflows/ios.yml?query=branch%3Amain).
2. Wejdź w najnowsze zielone uruchomienie.
3. Na dole, w sekcji **Artifacts**, pobierz **PianoTrainer** i rozpakuj ZIP. W środku jest `PianoTrainer.ipa`.

Jeśli artefakt wygasł, kliknij **Run workflow** i poczekaj na nowy.

### 2. Zainstaluj przez Sideloadly

1. Zainstaluj [Sideloadly](https://sideloadly.io) oraz iTunes i iCloud pobrane ze strony Apple. Wersje z Microsoft Store zwykle z Sideloadly nie działają.
2. Podłącz iPhone'a kablem, odblokuj go i wybierz **Zaufaj**.
3. Przeciągnij `PianoTrainer.ipa` do Sideloadly, wpisz Apple ID i kliknij **Start**. Możesz założyć do tego osobne, darmowe Apple ID.
4. Na iPhonie: **Ustawienia → Ogólne → VPN i zarządzanie urządzeniem** → swoje Apple ID → **Zaufaj**.
5. Na iPhonie: **Ustawienia → Prywatność i ochrona → Tryb dewelopera** → włącz i uruchom telefon ponownie. Opcja pojawia się po pierwszej instalacji takiej aplikacji.

### 3. Odnawiaj co 7 dni

Darmowy podpis działa 7 dni. Potem powtórz punkt 3 z tym samym plikiem i tym samym Apple ID, nie usuwając aplikacji. Zapamiętany utwór i ustawienia zostają. Darmowe konto pozwala mieć na telefonie do 3 takich aplikacji.

### 4. Połącz pianino

- **USB:** kabel USB-B z pianina do iPhone'a (USB-C albo przejściówka do Lightning). Kabel musi przesyłać dane.
- **Bluetooth:** w aplikacji wybierz **Połącz przez Bluetooth**, potem **FP-30X MIDI**. Nie paruj MIDI w Ustawieniach iOS.

## Osoby

U góry menu dodasz dowolną liczbę osób przyciskiem **+ Dodaj osobę**. Każda ma własny utwór, widok, rękę, tempo i ustawienie liter. Dane są tylko w telefonie.

## Litery przy nutach

W menu włącz **Litery przy nutach**. Na pięciolinii nazwy są pod nutami, a w widoku spadających nut na paskach. Nazwy są polskie: H to biały klawisz przed C, a B to czarny klawisz na lewo od H. W akordzie litery są ułożone jak nuty, od najwyższej do najniższej.

## Skąd wziąć nuty do ćwiczeń

Aplikacja czyta MusicXML: `.musicxml`, `.xml` i `.mxl`. Najwygodniej przygotować je w darmowym [MuseScore Studio](https://musescore.org).

| Masz | Co zrobić |
| --- | --- |
| Projekt MuseScore (`.mscz`) | Otwórz, potem **Plik → Eksportuj → MusicXML** |
| Plik MIDI (`.mid`) | Otwórz w MuseScore, popraw zapis i podział na ręce, wyeksportuj do MusicXML |
| Skan lub PDF | Odczytaj darmowym [Audiveris](https://github.com/Audiveris/audiveris/releases), popraw błędy w MuseScore, wyeksportuj |
| Nic | W MuseScore utwórz nowy utwór na **Fortepian** i wpisz nuty |

Żeby plik dobrze działał:

- Użyj instrumentu **Fortepian** z dwiema pięcioliniami. Górna to prawa ręka, dolna to lewa.
- Wpisz tempo na początku. Bez niego aplikacja przyjmie 80 uderzeń na minutę. Zmiany tempa w środku utworu są pomijane.
- Na początek wybierz 8–16 taktów. Długi utwór podziel na kilka plików.
- Powtórki są rozwijane, a przednutki pomijane.

Gotowy plik wyślij na iPhone'a, np. przez iCloud Drive lub e-mail, i zapisz w aplikacji **Pliki**. W aplikacji wybierz **Wczytaj plik…**. Aplikacja zapamięta ostatni plik.

Do tego publicznego repozytorium nie dodawaj utworów chronionych prawem autorskim.

### Z nagrania (MP3) na komputerze

„Nuty z nagrania” to osobne narzędzie: jeden plik HTML, bez instalacji i bez internetu. Nagranie nie opuszcza komputera.

1. Pobierz artefakt **NutyZNagrania** z najnowszego zielonego uruchomienia [Konwerter](https://github.com/Dorosz/Piano/actions/workflows/konwerter.yml?query=branch%3Amain) i rozpakuj ZIP.
2. Otwórz `Nuty z nagrania.html` w Chrome lub Edge i upuść nagranie samego pianina.
3. Wpisz fragment (np. od 0:45 do 1:15) i wybierz poziom: łatwy, średni albo pełny.
4. Porównaj **Posłuchaj nut** z **Posłuchaj nagrania**. Zbędną nutę usuniesz kliknięciem.
5. Jeśli takty zaczynają się w złym miejscu, otwórz **Rytm się nie zgadza?**.
6. **Zapisz plik do ćwiczeń**, przenieś go na iPhone'a i wybierz **Wczytaj plik…**.

Wynik to przybliżenie. Śpiew, perkusja i inne instrumenty bardzo go psują. Dokładniejsze poprawki zrobisz w MuseScore.

Kod jest w `konwerter/` (`npm ci`, `npm run dev`, `npm test`, `npm run build`). Nuty rozpoznaje model [Basic Pitch](https://github.com/spotify/basic-pitch-ts) firmy Spotify (Apache-2.0).

## Co sprawdzić na pianinie i iPhonie

- [ ] Klawisze działają przez USB.
- [ ] Klawisze działają przez Bluetooth.
- [ ] Własny plik MusicXML wczytuje się z aplikacji Pliki.
- [ ] Oba widoki działają, także po zmianie w trakcie utworu.
- [ ] Utwór czeka na właściwe klawisze i rusza po ich zagraniu.
- [ ] „Test MIDI” gra akord C-dur, także w słuchawkach wpiętych do pianina.
- [ ] Ekran nie gaśnie podczas grania.
- [ ] „Diagnostyka” pokazuje około 60 FPS przy spadających nutach.

Gdy coś nie działa, włącz **Diagnostykę** i zobacz tabelę problemów w [docs/PLAN.md](docs/PLAN.md). Kolory i iskry zmienia się w `src/views/theme.ts`.
