# Doroszowe Melodie

Aplikacja na iPhone'a, Androida i Windows do nauki gry na Rolandzie FP-30X, gitarze klasycznej, kalimbie (17 języczków) i szkolnym flecie prostym. Czyta klawisze przez MIDI (USB i Bluetooth), pokazuje MusicXML jako spadające nuty albo pięciolinię i czeka na właściwe klawisze. Specyfikacja i odstępstwa: [docs/PLAN.md](docs/PLAN.md).

Nazwa widoczna dla użytkownika to „Doroszowe Melodie”. „PianoTrainer” zostaje tylko jako nazwa techniczna (plik `.ipa`, identyfikator, klucze zapisu).

## Komendy

- `npm run dev` – aplikacja w Chrome; `?mock=1` zamienia klawiaturę komputera w pianino (Z–M = C3–H3, Q–P = C4–E5)
- `npm run build` – typy i build do `dist/`
- `npm test` – testy WaitMode (z punktami i powtarzaniem), odczytu MusicXML, rozpoznawania dźwięków, nagrań i wspólnego grania
- `npx cap sync` – kopiuje `dist/` do projektów iOS i Android (robi to też Actions)
- `konwerter/` – osobne narzędzie na komputer (nagranie lub PDF → MusicXML, akordy → śpiewnik; jeden plik HTML) z własnym `package.json` i tymi samymi komendami
- `konwerter/Nuty z nagrania.html` – zbudowany konwerter gotowy do dwukliku. Po zmianie w `konwerter/`, `src/score/` lub `src/notation/` uruchom `npm run build` w `konwerter/` i dodaj ten plik do commita; CI sprawdza, czy jest aktualny
- `windows/` – okno Windows (Electron) z własnym `package.json`; `npm start` po `npm run build` w katalogu głównym. Instalator buduje tylko Actions (`windows.yml` → artefakt `DoroszoweMelodie-Windows`)
- `src/notation/` – zamiana swobodnej gry na nuty; używają jej „Moje nagrania” i konwerter, więc po zmianie uruchom testy w obu miejscach

## Zasady

- MVP na prywatny użytek: bez dodatkowych funkcji i bez płatnych usług.
- Użytkownik nie ma Maca. Wersje na telefony buduje tylko GitHub Actions (`ios.yml` → artefakt `PianoTrainer`, `android.yml` → artefakt `DoroszoweMelodie-Android`).
- Funkcje na iPhonie i Androidzie mają być identyczne, więc piszemy je raz w TypeScript. Natywne są tylko MIDI, wybór i udostępnianie pliku oraz połączenie telefonów. Wtyczki `Midi` i `Peer` w `AppDelegate.swift` mają te same metody i zdarzenia co `MidiPlugin.java` i `PeerPlugin.java`, zmieniaj je razem.
- Windows używa tego samego kodu przez `src/desktop.ts`. `windows/peer.cjs` i `mdns.cjs` mają te same metody i zdarzenia co wtyczki `Peer`, zmieniaj je razem. USB czyta Web MIDI, a Bluetooth `DesktopMidiAdapter.ts`. Zaporę odblokowuje `windows/firewall.cjs`. Adresu `melodie://aplikacja/` nie zmieniaj, bo zniknęłyby zapisane utwory. Electron nie ma `prompt`, więc podstawia je `desktop.ts`.
- Wersja przeglądarkowa to ta sama aplikacja na GitHub Pages (`przegladarka.yml`, https://dorosz.github.io/Piano/). Różnice przeglądarek są w `src/web.ts`, praca bez internetu w `src/sw.js`, a listę plików dopisuje `vite.config.ts`. Przeglądarki łączą się sześciocyfrowym kodem przez WebRTC (`src/duet/rtc.ts`) i publiczny serwer PeerJS; aplikacje mają kod obok adresu. `przegladarka.mjs` sprawdza w CI dwie przeglądarki, a `safari.mjs` Safari w symulatorze iPhone'a.
- Pianino nigdy nie używa mikrofonu. Mikrofon (`src/mic/`) włączają tylko ekrany gitary, kalimby i fletu (także ich nagrania) oraz wspólne granie, gdy ktoś gra na jednym z nich ([docs/PLAN-GITARA.md](docs/PLAN-GITARA.md)).
- „Moje nagrania” gitary, kalimby i fletu zapisuje z mikrofonu `src/recorder/transcriber.ts`; to jedna pięciolinia (`oneHand`), bez uderzeń akordów.
- Instrument na ekranie jest w `src/emulator/`: pianino wysyła klawisze tą samą drogą co MIDI, a `Microphone` słucha pozostałych instrumentów z aplikacji zamiast mikrofonu. Nowy ekran podaje instrument w `screenFrame`.
- Brzmienia pianina są w `src/piano/sounds.ts`: próbki w `public/sounds/` (z licencjami) i numery brzmień FP-30X z „FP-30X MIDI Implementation”. FP-30X gra nimi tylko na kanale MIDI 4.
- Ekran startowy jest w `src/ui/home.ts`: każdy instrument ma jedną główną kartę i cztery kafelki w tych samych miejscach. Ustawienia utworu, aplikacji i wybór osoby to osobne ekrany w `src/ui/pages.ts`; nie dokładaj ich na start.
- `src/mic/boost.ts` wzmacnia ciche mikrofony, bo progi rozpoznawania są stałe.
- Karty nauki korzystają z `src/ui/cards.ts`, rozgrzewki z `src/ui/trainer.ts`, stroiki z `src/mic/tuner.ts`; treść jest w `src/piano/`, `src/guitar/`, `src/kalimba/` i `src/flute/`.
- Lekcje gitary są w `src/guitar/lessons.ts`, całe uderzenie akordu ocenia `src/mic/ChordListener.ts`, a tabulaturę zapisuje `src/guitar/tab.ts`.
- Chwyty fletu są w `src/flute/fingering.ts`, sprawdzone z tabelami woodwind.org i dolmetsch.com. Dźwięk fletu trwa, więc ma własny `FluteListener`.
- Wspólne granie jest w `src/duet/` ([docs/PLAN-WSPOLNE-GRANIE.md](docs/PLAN-WSPOLNE-GRANIE.md)). Od 2 do 4 telefonów; goście łączą się z zapraszającym, a on przekazuje wiadomości. W Chrome działa między kartami. `.github/scripts/wspolne-granie.mjs` udaje w CI drugi i trzeci telefon; po zmianie wiadomości w `room.ts` zmień też ten skrypt i `VERSION`.
- Wbudowane pieśni są w `src/songs/data.ts` w zwięzłym zapisie (`codec.ts`). Każda ma `origin` z autorem lub najstarszym źródłem; bez udokumentowanej domeny publicznej tekstu i melodii pieśni nie dodajemy. Działy są w `CATEGORIES` (`index.ts`). „Dla dzieci” to zabawy ludowe i „Śpiewnik dla dzieci” Noskowskiego i Konopnickiej ze skanu Mazowieckiej Biblioteki Cyfrowej, „Patriotyczne” sprawdzono z nagraniami melodii ze Śpiewnika Niepodległości; akordy są nasze, bo tamte opracowania mają licencję niekomercyjną. „Klasyka” (`classics.ts`) to pełny zapis na dwie ręce w formacie z `piece.ts`, przerobiony z nut Mutopii; źródła i licencje są w `ZRODLA-KLASYKA.md` i trzeba je dopisać przy każdym nowym utworze.
- Słowa, akordy i zwrotki z MusicXML czyta `src/score/text.ts`. `src/practice/fit.ts` dopasowuje utwór do instrumentu, a `src/mic/listen.ts` słucha go w odtwarzaczu i we wspólnym graniu.
- Druk jest w `src/print/`: `pdf.ts` robi z nut OSMD kartki A4 (używają go też „Moje nagrania”), a `song.ts` układa utwór na instrument. Cyfry kalimby i chwyty fletu rysuje w miejscu wierszy tekstu, w których `lineXml` z `src/guitar/tab.ts` zostawia numer MIDI.
- Trudne takty liczy `src/practice/trouble.ts` (pamięć osoby w `settings.trouble`), dźwiękowe memory jest w `src/memory/`.
- „Nuty z PDF” w konwerterze (`pdf.ts`, `readSheet.ts`) czytają tylko PDF-y z programu do nut, nie skany.
- Lista utworów jest w `src/library/`: IndexedDB, wspólna dla osób na telefonie, a osoba pamięta tylko `songId`. Przekazywanie między telefonami (`share.ts`) używa tego samego `Link` co wspólne granie; oba telefony naraz są widoczne i szukają (`browse(keep)`), mają nazwę od `SHARE_MARK` i wymieniają utwory z `shared`. Własny utwór we wspólnym graniu niesie `xml` i zapisuje się u wszystkich. Paczkę `.zip` czyta `pack.ts`: folder to dział (`group`), a ten sam tytuł w dziale podmienia starszą wersję. Nuty z kursów użytkownika są tylko w takich paczkach, nigdy w repo.
- Test wspólnego grania (emulator, symulator, kilka kart) uruchamiaj tylko, gdy zmienia się mechanika, a nie sam wygląd. W CI decyduje o tym `.github/scripts/mechanika.sh`; gdy ważny plik zmieni miejsce, popraw tam listę.
- Wygląd instrumentów: prosty (domyślny) albo realistyczny (`settings.realistic`). Realistyczny rysuje `src/views/real.ts` obrazkami z `public/real/` wyrenderowanymi w Blenderze; zmieniając rysowanie instrumentu, sprawdź oba.
- Karty „Jak siedzieć” mają czarno-białe rysunki z `public/pictures/`. To decyzja użytkownika, nie zmieniaj ich stylu.
- Nie dodawaj nowych plików Swift: wtyczki i kontroler są w `ios/App/App/AppDelegate.swift`.
- Testy automatyczne tylko dla WaitMode i trudnych miejsc, odczytu MusicXML, wbudowanych pieśni, rozpoznawania dźwięków, nagrań, wspólnego grania i zapisu w konwerterze.
- Nie pisz, że MIDI, Bluetooth, mikrofon, iPhone lub Android działa, dopóki użytkownik tego nie potwierdzi.
- Ważniejsze kamienie milowe: osobny PR, po zielonym CI scalany samodzielnie.
- Z użytkownikiem rozmawiaj po polsku. Kolory i parametry efektów są tylko w `src/views/theme.ts`.
- Repo jest publiczne: nie dodawaj utworów chronionych prawem autorskim.

## Stan

- [x] Etapy 0–2: szkielet, MIDI w Chrome, projekt iOS i `.ipa` (kod gotowy, niepotwierdzony na sprzęcie)
- [x] Etapy 3–4: spadające nuty, pięciolinia, menu (sprawdzone w Chromium z `?mock=1`)
- [x] Etap 5: efekty (wygląd i FPS na iPhonie czekają na ocenę użytkownika)
- [ ] Etap 6: README gotowe; odbiór na FP-30X i iPhonie według listy w README
- [x] Konwerter nagrań (sprawdzony w Chromium na nagraniu pianina)
- [x] Android: `.apk`; pianino na telefonie działa (potwierdzone przez użytkownika)
- [x] Gitara G0–G2: rozpoznawanie, stroik, karty, test mikrofonu (sprawdzone na syntetycznych strunach)
- [x] Moje nagrania: zapis gry, odtwarzanie, PDF, MusicXML, MIDI (sprawdzone w Chromium z `?mock=1`)
- [x] „Poznaj pianino”, punkty i serie, powtarzanie fragmentu (sprawdzone w Chromium)
- [x] Rozgrzewki i kalimba (sprawdzone w Chromium na sztucznych dźwiękach)
- [x] Wspólne granie (sprawdzone między kartami Chromium; prawdziwe telefony czekają na użytkownika)
- [x] Instrument na ekranie w każdym module (sprawdzony w Chromium; dotyk na telefonach czeka na użytkownika)
- [x] Flet i wspólne granie do 4 osób (sprawdzone w Chromium na sztucznych dźwiękach; prawdziwy flet i telefony czekają na użytkownika)
- [x] Brzmienia pianina (sprawdzone w Chromium; FP-30X i głośniki telefonów czekają na użytkownika)
- [x] Lista utworów i przekazywanie ich między telefonami (sprawdzone między kartami Chromium; prawdziwe telefony czekają na użytkownika)
- [x] Realistyczny wygląd instrumentów i rysunki postawy (sprawdzone w Chromium; wygląd i płynność na telefonach czekają na użytkownika)
- [x] Kolędy i pieśni, słowa, podgląd, ulubione, granie utworów na wszystkich instrumentach, trudne miejsca i dźwiękowe memory (sprawdzone w Chromium; telefony i prawdziwe instrumenty czekają na użytkownika)
- [x] Działy „Dla dzieci” i „Patriotyczne” (sprawdzone w Chromium)
- [x] Dział „Klasyka” (sprawdzony w Chromium)
- [x] Nuty z PDF w konwerterze (sprawdzone w Chromium)
- [x] Wersja na Windows (sprawdzona w Electronie na Linuksie i w Actions na Windows; FP-30X przez USB i Bluetooth oraz telefony czekają na użytkownika)
- [x] Nagrywanie dźwięku z karty i pliki MP4 w konwerterze (sprawdzone w Chromium)
- [x] Paczki utworów `.zip` z działami i 9 dalszych kart „Poznaj pianino” (sprawdzone w Chromium)
- [x] Gitara G3–G5: lekcje z gwiazdkami, całe uderzenia akordów, nuty z tabulaturą (sprawdzone w Chromium i na sztucznych strunach; prawdziwa gitara czeka na użytkownika)
- [x] Wersja przeglądarkowa i łączenie kodem (sprawdzone w Chromium; prawdziwe telefony czekają na użytkownika)
- [x] Nagrywanie gitary, kalimby i fletu (sprawdzone w Chromium na sztucznych dźwiękach; prawdziwe instrumenty czekają na użytkownika)
- [x] Druk utworów na każdy instrument (sprawdzony w Chromium na wszystkich wbudowanych utworach; drukowanie z telefonu czeka na użytkownika)
