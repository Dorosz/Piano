# Doroszowe Melodie

Aplikacja na iPhone'a i Androida do nauki gry na Rolandzie FP-30X i na gitarze klasycznej. Czyta klawisze przez MIDI (USB i Bluetooth), pokazuje MusicXML jako spadające nuty albo pięciolinię i czeka na właściwe klawisze. Specyfikacja i odstępstwa: [docs/PLAN.md](docs/PLAN.md).

Nazwa widoczna dla użytkownika to „Doroszowe Melodie”. „PianoTrainer” zostaje tylko jako nazwa techniczna (plik `.ipa`, identyfikator, klucze zapisu).

## Komendy

- `npm run dev` – aplikacja w Chrome; `?mock=1` zamienia klawiaturę komputera w pianino (Z–M = C3–H3, Q–P = C4–E5)
- `npm run build` – typy i build do `dist/`
- `npm test` – testy WaitMode (z punktami i powtarzaniem), odczytu MusicXML, rozpoznawania gitary i nagrań
- `npx cap sync` – kopiuje `dist/` do projektów iOS i Android (robi to też Actions)
- `konwerter/` – osobne narzędzie na komputer (nagranie → MusicXML, jeden plik HTML) z własnym `package.json` i tymi samymi komendami
- `src/notation/` – zamiana swobodnej gry na nuty; używają jej „Moje nagrania” i konwerter, więc po zmianie uruchom testy w obu miejscach

## Zasady

- MVP na prywatny użytek: bez dodatkowych funkcji i bez płatnych usług.
- Użytkownik nie ma Maca. Wersje na telefony buduje tylko GitHub Actions (`ios.yml` → artefakt `PianoTrainer`, `android.yml` → artefakt `DoroszoweMelodie-Android`).
- Funkcje na iPhonie i Androidzie mają być identyczne, więc piszemy je raz w TypeScript. Natywne są tylko MIDI, wybór i udostępnianie pliku; wtyczki `AppDelegate.swift` i `MidiPlugin.java` mają te same metody i zdarzenia, zmieniaj je razem.
- Pianino nigdy nie używa mikrofonu. Mikrofon włączają tylko ekrany gitary, `src/guitar/` ([docs/PLAN-GITARA.md](docs/PLAN-GITARA.md)).
- Karty nauki obu instrumentów korzystają z `src/ui/cards.ts`; treść jest w `src/piano/cards.ts` i `src/guitar/cards.ts`.
- Nie dodawaj nowych plików Swift: wtyczka i kontroler są w `ios/App/App/AppDelegate.swift`.
- Testy automatyczne tylko dla WaitMode, odczytu MusicXML, rozpoznawania gitary, nagrań i zapisu w konwerterze.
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
- [x] Android: `.apk` i start w emulatorze (niepotwierdzony na telefonie)
- [x] Gitara G0–G2: rozpoznawanie, stroik, karty, test mikrofonu (sprawdzone na syntetycznych strunach)
- [x] Moje nagrania: zapis gry, odtwarzanie, PDF, MusicXML, MIDI (sprawdzone w Chromium z `?mock=1`)
- [x] „Poznaj pianino”, punkty i serie, powtarzanie fragmentu (sprawdzone w Chromium)
- [ ] Gitara G3–G5: dopiero po wyniku „Testu mikrofonu” na prawdziwej gitarze
