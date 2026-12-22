# Doroszowe Melodie – plan modułu gitary

Status: **etapy G0–G5 mają gotowy kod** na iPhone'a i Androida. Rozpoznawanie sprawdzono tylko na sztucznych strunach, więc odbiór na prawdziwej gitarze czeka na użytkownika. Moduł uczy podstaw gry na zwykłej gitarze klasycznej: budowa instrumentu, strojenie, pierwsze dźwięki, melodie i akordy. Gitary nie da się podłączyć przez MIDI, więc aplikacja słucha jej mikrofonem telefonu.

Dla kogo: dorosły i dzieci, którzy zaczynają od zera i nie zawsze czytają nuty.

## Odstępstwa od planu

- **Bez AudioWorklet:** `Microphone` czyta ostatnie 4096 próbek z `AnalyserNode` ok. 30 razy na sekundę. To prostsze i działa tak samo na obu systemach. Przejdź na worklet tylko wtedy, gdy na telefonie spadnie FPS.
- **G0 z testem w aplikacji:** kafelek „Test mikrofonu” prowadzi przez 30 dźwięków i sam liczy wynik.
- **G1 i G2 razem z G0**, na prośbę użytkownika, żeby testować wszystko za jednym razem.

## Prompt startowy

```text
Wdróż moduł gitary według docs/PLAN-GITARA.md. Najpierw przeczytaj CLAUDE.md i cały ten plan.

- Zacznij od etapu G0. Jego wynik decyduje, czy dalsze etapy mają sens w tej postaci.
- Po etapie G0 zaczekaj na mój wynik z prawdziwą gitarą. Potem idź dalej etapami.
- Moduł pianina ma działać jak dotąd: tylko MIDI, bez mikrofonu.
- Nie pisz, że rozpoznawanie dźwięku działa na iPhonie, dopóki tego nie potwierdzę.
- Pisz do mnie po polsku.
```

## Co zobaczy użytkownik

Na ekranie startowym wybiera się instrument: **Pianino** albo **Gitara**. Gitara ma cztery kafelki:

| Kafelek | Co robi |
| --- | --- |
| **Poznaj gitarę** | 8 krótkich kart: budowa, struny, trzymanie, ręce. Ok. 5 minut |
| **Nastrój** | Stroik: pokazuje, którą strunę dokręcić, a którą poluzować |
| **Ucz się** | Ścieżka lekcji od pustych strun do prostych akordów, z gwiazdkami |
| **Zagraj utwór** | Struny świetlne z efektami, tabulatura lub nuty; tryb Czekaj jak w pianinie |

Przy pierwszym wejściu aplikacja proponuje kolejność: Poznaj gitarę → Nastrój → Ucz się. Niczego nie blokuje.

## Poznaj gitarę

Każda karta to jeden rysunek, najwyżej dwa krótkie zdania i, gdzie się da, zadanie do wykonania. Rysunki to własne SVG w stylu aplikacji.

| Karta | Treść | Zadanie |
| --- | --- | --- |
| 1. Budowa | Główka, klucze, siodełko, gryf, podstrunnica, progi, pudło, otwór rezonansowy, mostek | „Dotknij: gdzie jest mostek?” |
| 2. Struny | Struna 1 jest najcieńsza i leży najniżej, 6 jest najgrubsza i leży najwyżej. Od najgrubszej: **E A D G H e** | Zagraj struny od 6 do 1; aplikacja je zapala |
| 3. Progi | Każdy próg w stronę pudła podnosi dźwięk o pół tonu. „0” to struna pusta | Zagraj 0, 1, 3 na strunie 1 |
| 4. Jak siedzieć | Wcięcie pudła na lewym udzie, lewa stopa na podnóżku, główka mniej więcej na wysokości oczu | Lista: plecy proste, ramiona luźno |
| 5. Lewa ręka | Kciuk za gryfem. Palce 1–4 od wskazującego do małego. Dociskaj opuszką tuż za progiem, nie na nim | Zagraj czysto próg 1, struna 2 |
| 6. Prawa ręka | p = kciuk, i = wskazujący, m = środkowy, a = serdeczny. Graj nad otworem lub tuż za nim | Zagraj i–m na zmianę, 8 razy |
| 7. Tabulatura | Sześć linii to sześć strun, na górze najcieńsza. Cyfra to próg | Zagraj trzy kolejne cyfry |
| 8. Dbanie o gitarę | Tylko struny **nylonowe**: metalowe mogą uszkodzić gitarę klasyczną. Nowe nylonowe rozstrajają się przez kilka dni | – |

Opis dotyczy osoby praworęcznej. Dla dziecka gitara powinna mieć mniejszy rozmiar (1/4, 1/2 lub 3/4); karta 4 o tym wspomina.

## Strojenie

| Struna | Dźwięk | Nr MIDI | Częstotliwość |
| --- | --- | --- | --- |
| 6 (najgrubsza) | E | 40 | 82,41 Hz |
| 5 | A | 45 | 110,00 Hz |
| 4 | D | 50 | 146,83 Hz |
| 3 | G | 55 | 196,00 Hz |
| 2 | H | 59 | 246,94 Hz |
| 1 (najcieńsza) | e | 64 | 329,63 Hz |

- **Tryb domyślny to jedna struna naraz**, od 6 do 1, z rysunkiem główki i podświetlonym kluczem. Przy mocno rozstrojonej gitarze automatyczne zgadywanie struny często się myli.
- Tryb „Auto” wybiera najbliższą strunę. Jest dla lekko rozstrojonej gitary.
- Wskazówka pokazuje odchylenie w centach (1/100 półtonu) i polecenie słowami: **Dokręć**, **Poluzuj**, **Dobrze!**
- Dobrze oznacza ±5 centów przez ok. 1 sekundę. Struna zapala się na cyjanowo i strzela iskrami, a stroik przechodzi do następnej.
- Do dźwięku dochodzimy od dołu: gdy jest za wysoko, trzeba najpierw poluzować, a potem dokręcić.
- **Ochrona struny:** gdy dźwięk jest ponad 2 półtony za wysoko, na ekranie jest duże „Stop, poluzuj”. Nigdy nie proponuj dalszego dokręcania.
- Po szóstej strunie aplikacja prosi o drugie, szybkie przejście, bo napięcie jednej struny zmienia pozostałe.
- „Posłuchaj dźwięku” odtwarza wzorzec. Na ten czas rozpoznawanie jest wstrzymane, żeby aplikacja nie słuchała siebie.

## Ucz się

Lekcja trwa 2–4 minuty i ma jeden nowy element. Każda używa trybu Czekaj: ekran stoi, dopóki nie zabrzmi właściwy dźwięk.

Po poziomie 1 są dwie równoległe ścieżki: **Melodie** (poziomy 2–4) i **Akordy** (5–7). Można je przechodzić na zmianę, w dowolnej kolejności.

| Poziom | Czego uczy | Finał |
| --- | --- | --- |
| 1. Puste struny | E A D G H e, granie i–m, nazwy strun | Rytmiczny wzór na trzech strunach |
| 2. Struna 1 | e, F, G (progi 0, 1, 3) | Melodia z trzech dźwięków |
| 3. Struna 2 | H, C, D (progi 0, 1, 3) | **Oda do radości** (ten sam plik co w pianinie) |
| 4. Struna 3 | G, A (progi 0, 2) | „Panie Janie” lub „Wlazł kotek na płotek” |
| 5. Kciuk | Bas na strunach 4–6, wzór p–i–m–a | Rozłożony akord e-moll |
| 6. Pierwsze akordy | e-moll, a-moll, E, potem C, D, G | Dwa akordy na zmianę |
| 7. Piosenka | Zmiana akordów w tempie | Prosty akompaniament |

- **Akordy najpierw po jednej strunie.** Aplikacja prosi o kolejne struny akordu, pokazuje, która brzmi, a która jest stłumiona, i dopiero potem o całe uderzenie. To dobra nauka i zarazem dużo pewniejsze rozpoznawanie.
- **Gwiazdki:** 1 za ukończenie, 2 za mało pomyłek, 3 za płynną grę. Nie ma kar, żyć ani limitu czasu.
- **Przerwa:** po ok. 10 minutach aplikacja raz przypomina o odpoczynku, bo opuszki początkujących bolą.
- Postęp zapisuje się w telefonie w istniejącym profilu osoby, wspólnym dla pianina i gitary.

## Zagraj utwór: struny świetlne

Odpowiednik spadających nut, w tych samych kolorach i z tymi samymi iskrami.

- Sześć poziomych strun przez cały ekran, najcieńsza na górze, tak jak w tabulaturze. Grubość linii odpowiada strunie.
- Nuty płyną **z prawej do lewej** do pionowej linii uderzenia. Klocek ma numer progu, a po włączeniu także literę (C, D, H…).
- Po trafieniu jest rozbłysk i iskry, a **cała struna drga** jak prawdziwa i gaśnie razem z dźwiękiem. Im głośniej zagrasz, tym szersze drganie.
- Akord to pionowa grupa klocków z nazwą i diagramem palców.
- Pod spodem jest podstrunnica (progi 0–5) z kropką w miejscu docisku i numerem palca. Czeka i pulsuje tak jak klawisz w pianinie.
- Drugi widok to nuty z tabulaturą pod spodem, rysowane przez OSMD, z tym samym kursorem i zielonymi zaliczonymi krokami.
- Zły dźwięk: krótki czerwony błysk i podpowiedź, np. „Słyszę F, szukamy E”.

Mikrofon **nie wie, na której strunie zagrano**: ten sam dźwięk jest w kilku miejscach gryfu. Aplikacja pokazuje zalecane miejsce, ale zalicza każdy prawidłowy dźwięk. Nie udawaj, że sprawdza palce.

## Rozpoznawanie dźwięku

```text
mikrofon ──> AudioWorklet (bufor) ──> PitchDetector ──┬─> Stroik
                                                      └─> GuitarInput ──> WaitMode ──> widoki
```

- `GuitarInput` ma `start()`, `stop()` i te same zdarzenia note on / note off co `MidiInput`. Dzięki temu `WaitMode`, kroki, tempo i menu zostają bez zmian. Nie dodawaj mu `send()`; wydziel mniejszy wspólny interfejs `NoteInput`.
- **Pojedyncze dźwięki:** metoda McLeoda z biblioteki [pitchy](https://www.npmjs.com/package/pitchy) (4.1.0, licencja MIT). Nie używaj `pitchfinder`: ma licencję GPL.
- **Okno analizy:** 4096 próbek (85 ms przy 48 kHz) dla strun 4–6, 2048 dla wyższych. Najniższe E potrzebuje dłuższego okna.
- **Nowe uderzenie:** wykrywaj nagły wzrost energii, nie samą zmianę wysokości. Inaczej druga taka sama nuta nie zostanie zaliczona, a długo brzmiąca struna zaliczy się dwa razy.
- **Aplikacja zna oczekiwany dźwięk**, więc sprawdza „czy to jest to”, a nie „co to jest”. Tolerancja ±40 centów, bo początkujący dociskają krzywo. Pomyłka o oktawę nie jest błędem użytkownika: pomiń ją i nie pokazuj czerwonego.
- **Akordy:** porównaj energię przy oczekiwanych dźwiękach z energią przy sąsiednich półtonach. Musi odróżnić e-moll od E-dur (G i Gis). Gdy pomiar w G4 wypadnie słabo, zostają akordy grane po jednej strunie.
- Gdy gitara jest rozstrojona o więcej niż 25 centów, zaproponuj stroik zamiast zgłaszać błędy.

### Mikrofon na iPhonie

- Zacznij od `getUserMedia` w WebView. Capacitor 8.7 obsługuje jego zgodę, a wymagany jest wpis `NSMicrophoneUsageDescription` w `Info.plist`.
- Wyłącz `echoCancellation`, `noiseSuppression` i `autoGainControl`. Są zrobione pod mowę i niszczą dźwięk gitary.
- **Plan B:** wtyczka z `AVAudioEngine` w trybie `.measurement`, dopisana do `AppDelegate.swift` tak jak wtyczka MIDI.
- Mikrofon włącza się tylko na ekranach gitary i wyłącza przy wyjściu i w tle. Na ekranie jest wtedy ikona mikrofonu.
- Dźwięk jest analizowany w telefonie. Nie zapisuj go i nigdzie nie wysyłaj.

## Utwory

- Źródłem jest MusicXML, tak jak w pianinie. Gdy plik ma numery strun i progów (`<technical>`), użyj ich. Gdy nie ma, wybierz pozycję jak najbliżej progów 0–4.
- **Pułapka oktawy:** nuty gitarowe zapisuje się oktawę wyżej, niż brzmią. Obecny `loadScore` nie uwzględnia ani `<transpose>`, ani klucza z ósemką (sprawdzone: zwraca wysokość zapisaną, 76 zamiast 64). Dodaj to i sprawdź na prawdziwym eksporcie gitary z MuseScore, żeby nie obniżyć dźwięku dwa razy.
- Plik pianina zagrany na gitarze: bierz górny głos. Gdy wychodzi poza zakres (MIDI 40–76), przesuń go o oktawę albo powiedz, że utwór się nie nadaje.
- Dodawaj tylko melodie z domeny publicznej, w wersjach zapisanych samodzielnie.

## Etapy

### Etap G0: czy telefon dobrze słyszy gitarę

Największe ryzyko, więc najpierw i bez ładnego interfejsu.

- [x] Wpis w `Info.plist`, `PitchListener`, ekran diagnostyczny: dźwięk, centy, głośność, opóźnienie.
- [x] Test pomocniczy z syntetyczną struną (algorytm Karplusa–Stronga) dla dźwięków 40–76.

**Użytkownik sprawdza:** gra kolejno progi 0–4 na wszystkich strunach (30 dźwięków) z telefonem ok. 50 cm od gitary, w zwykłym pokoju.

**Dalej idziemy, gdy** co najmniej 28 z 30 dźwięków jest rozpoznanych, a reakcja wydaje się natychmiastowa (cel: do 200 ms). Jeśli nie, najpierw plan B z `AVAudioEngine`.

### Etap G1: stroik

- [x] Ekran „Nastrój” w trybie jednej struny i Auto, ochrona struny, dźwięk wzorcowy.

**Użytkownik sprawdza:** stroi gitarę i porównuje z innym stroikiem lub pianinem.

### Etap G2: poznaj gitarę

- [x] Wybór instrumentu na starcie, 8 kart z rysunkami i zadaniami.

**Użytkownik sprawdza:** dziecko przechodzi karty i potrafi pokazać strunę 1, próg i mostek.

### Etap G3: struny świetlne i poziomy 1–4

- [x] `GuitarInput`, widok strun z efektami, podstrunnica, lekcje z pojedynczymi dźwiękami, gwiazdki, postęp w profilu osoby.
- [x] Poprawna oktawa w `loadScore`, z testem.

**Użytkownik sprawdza:** gra „Odę do radości” w całości; powtórzone nuty zaliczają się po jednym uderzeniu.

### Etap G4: kciuk i akordy

To pełnoprawna część modułu, nie dodatek. Od wyniku testu zależy tylko, czy oceniamy całe uderzenia, czy akordy struna po strunie.

- [x] Poziomy 5–7, diagramy akordów, sprawdzanie struna po strunie, potem całe uderzenie.

**Użytkownik sprawdza:** po 10 uderzeń każdego z sześciu akordów i po 5 celowo błędnych. Całe uderzenia zostają, gdy trafnych ocen jest co najmniej 80%.

### Etap G5: nuty z tabulaturą i odbiór

- [x] Drugi widok, własne pliki, README.

Odstępstwa od planu:

- Osobnego `GuitarInput` nie ma: dźwięki słucha `src/mic/listen.ts`, wspólny z kalimbą i fletem.
- Lekcje są w **Ćwiczenia → Lekcje**, a nie w osobnym kafelku. Kolejność jest dowolna.
- Podstrunnica z palcami jest w lekcjach. W utworze numery progów są na strunach.
- Sam klucz z ósemką nie zmienia wysokości, bo MusicXML zapisuje wtedy już właściwy dźwięk. Przesuwa tylko `<transpose>`.
- Przypomnienia o przerwie po 10 minutach nie ma.

## Kiedy moduł jest gotowy

- [ ] Pianino działa jak dotąd i nie prosi o mikrofon.
- [ ] Da się nastroić gitarę od zera bez innego stroika.
- [ ] Osoba, która nigdy nie trzymała gitary, gra „Odę do radości” po przejściu poziomów 1–3.
- [ ] Aplikacja nie zalicza dźwięków z rozmowy ani uderzeń w pudło.
- [ ] Struny świetlne działają w ok. 60 FPS przy włączonym mikrofonie.

## Ryzyka

| Problem | Co zrobić |
| --- | --- |
| Hałas, rozmowa, telewizor | Próg głośności ustawiany przez 2 sekundy ciszy na starcie; komunikat „Za głośno wokół” |
| Najniższe struny słabo słyszalne w telefonie | Rozpoznawaj po wyższych harmonicznych; telefon bliżej otworu |
| Poprzednia struna jeszcze brzmi | Oceniaj po nowym uderzeniu i oczekiwanym dźwięku |
| Akordy mylone | Zostaw akordy po jednej strunie |
| Spadek FPS | Analiza w AudioWorklet lub Web Workerze, ok. 30 razy na sekundę |

## Poza zakresem

Gitara elektryczna i basowa, inne stroje niż standardowy, barre, ocena rytmu, nagrywanie, wykrywanie palców kamerą, gra na dwa instrumenty naraz.

## Ustalenia z użytkownikiem

- Wszyscy są praworęczni.
- Uczymy i melodii, i akordów. Obie ścieżki są dostępne od początku, bez odblokowywania.
- Będzie ok. 6 osób (dorośli i dzieci), ale bez limitu. Profile są już w aplikacji (`Profiles` w `src/settings.ts`) i są wspólne dla pianina i gitary. Dodaj do profilu postęp gitary, nie twórz osobnych.
