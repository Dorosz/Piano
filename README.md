# Doroszowe Melodie

Darmowa aplikacja na iPhone'a, Androida i laptop z Windows do nauki gry na Rolandzie FP-30X, na gitarze klasycznej, kalimbie i szkolnym flecie. Pokazuje utwór jako spadające nuty albo pięciolinię i czeka, aż zagrasz właściwe klawisze. Klawisze czyta przez MIDI (USB lub Bluetooth), nigdy przez mikrofon. Dźwięk wydaje samo pianino. Mikrofonu używają tylko gitara, kalimba i flet. Bez instrumentu zagrasz na [narysowanym na ekranie](#instrument-na-ekranie). Wszędzie działa ten sam kod, więc funkcje są takie same.

## W przeglądarce, bez instalacji

Otwórz [dorosz.github.io/Piano](https://dorosz.github.io/Piano/) (wielkość liter ma znaczenie). Strona jest darmowa, a po pierwszym otwarciu ma działać też bez internetu. Nowa wersja włącza się po zamknięciu i ponownym otwarciu strony.

| | Safari na iPhonie | Chrome na Androidzie | Chrome lub Edge na Windows |
|---|---|---|---|
| Gitara, kalimba, flet (mikrofon) | tak | tak | tak |
| Pianino przez USB | **nie**, tylko w aplikacji | tak | tak |
| Pianino przez Bluetooth | nie | lepiej w aplikacji | lepiej w aplikacji |
| Wspólne granie i **Synchronizuj** | kod | kod | kod |

- **iPhone:** w Safari dotknij **Udostępnij → Do ekranu początkowego** i otwieraj aplikację tą ikoną. Zrób to przed dodaniem utworów: Safari kasuje dane stron nieużywanych przez tydzień, a ikona ma własną listę utworów. Najwygodniej grać z telefonem poziomo.
- **Android:** w menu Chrome wybierz **Dodaj do ekranu głównego**.
- **Łączenie kodem:** kto zaprasza, widzi sześć cyfr. Pozostali wybierają **Dołącz** i je wpisują. Przeglądarka i zainstalowana aplikacja też połączą się w ten sposób. Najpewniej działa to w jednej sieci Wi‑Fi. Z różnych domów też można spróbować, ale internet z sieci komórkowej, sieci firmowe i VPN często nie wpuszczają takich połączeń.
- **Prywatność:** utwory i nagrania zostają na urządzeniu. Do połączenia służy publiczny serwer PeerJS, który widzi adresy sieciowe urządzeń. Granie i utwory idą szyfrowane, zawsze wprost między urządzeniami.

**Dla właściciela repozytorium:** stronę publikuje [Actions → Przeglądarka](https://github.com/Dorosz/Piano/actions/workflows/przegladarka.yml). Raz trzeba włączyć [Settings → Pages](https://github.com/Dorosz/Piano/settings/pages) → **Source: GitHub Actions**.

## Instalacja na Windows

Działa na 64-bitowym Windows 10 i 11. Nie wymaga praw administratora ani internetu podczas grania.

1. Zaloguj się na GitHubie i otwórz [Actions → Windows](https://github.com/Dorosz/Piano/actions/workflows/windows.yml?query=branch%3Amain).
2. Wejdź w najnowsze zielone uruchomienie, na dole pobierz **DoroszoweMelodie-Windows** i rozpakuj ZIP.
3. Uruchom `DoroszoweMelodie-Setup.exe`. Aplikacja zainstaluje się sama, a na pulpicie pojawi się skrót.
4. Gdy Windows pokaże „System Windows ochronił ten komputer”, kliknij **Więcej informacji → Uruchom mimo to**. Plik nie ma płatnego podpisu, więc uruchamiaj tylko pobrany stąd.

**Pianino:** kabel USB-B z pianina do laptopa. Jeśli aplikacja go nie widzi, zainstaluj [sterownik Roland FP-30X](https://www.roland.com/global/support/by_product/fp-30x/updates_drivers/) i zamknij inne programy, które używają pianina. Przez Bluetooth: **Ustawienia → Połącz przez Bluetooth**. Nie paruj go w ustawieniach Windows i rozłącz je najpierw z telefonem.

**Razem z telefonami:** przy pierwszym **Wspólnym graniu** lub **Synchronizuj** dotknij **Odblokuj połączenia** i zgódź się w okienku Windows. Bez tego zapora nie wpuści telefonów. Wystarczy raz. Przez **Synchronizuj** przeniesiesz też na laptop utwory z telefonu.

F11 włącza pełny ekran. Nową wersję instaluj na starej, utwory i nagrania zostaną.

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
- **Bluetooth:** w aplikacji wybierz **Ustawienia → Połącz przez Bluetooth**, potem **FP-30X MIDI**. Nie paruj MIDI w Ustawieniach iOS.

## Instalacja na Androidzie za darmo

1. Na telefonie otwórz w Chrome [Actions → Android](https://github.com/Dorosz/Piano/actions/workflows/android.yml?query=branch%3Amain) i zaloguj się na GitHubie.
2. Wejdź w najnowsze zielone uruchomienie i na dole pobierz **DoroszoweMelodie-Android**. Jeśli strona go nie pokazuje, włącz w menu Chrome **Wersja na komputer**.
3. W aplikacji Pliki otwórz pobrany ZIP, wypakuj go i dotknij `DoroszoweMelodie.apk`.
4. Zezwól na instalację z tego źródła, gdy Android o to zapyta, i wybierz **Zainstaluj**.

Możesz też pobrać plik na PC i przegrać go na telefon kablem. Aplikacja nie wygasa. Nową wersję instaluj na starej, bez usuwania: profile zostaną.

Play Protect może ostrzec, że nie zna twórcy. W 2027 roku Google [rozszerza te ograniczenia na cały świat](https://developer.android.com/developer-verification/guides/faq): wtedy trzeba będzie raz włączyć w telefonie instalowanie od niezweryfikowanych twórców albo instalować przez `adb`.

Plik jest podpisany jawnym kluczem testowym z tego repo. Instaluj więc tylko `.apk` pobrany stąd.

**Pianino:** USB przez kabel USB-B → USB-C albo **Ustawienia → Połącz przez Bluetooth** w aplikacji. Zgódź się na urządzenia w pobliżu, a pianino wybierz z listy w aplikacji, nie w ustawieniach Bluetooth telefonu. Następnym razem połączy się samo.

## Utwory

Każdy instrument ma na starcie przyciski **Graj**, **Utwory** i **Podgląd**.

- **Kolędy, pieśni, piosenki dla dzieci i pieśni patriotyczne** są wbudowane w aplikację, mają słowa i akordy. Nic nie trzeba pobierać osobno. Wszystkie należą do domeny publicznej, a na liście przy każdym utworze jest autor albo źródło.
- **Klasyka** to 34 najbardziej znane utwory: Bach, Beethoven, Chopin, Mozart, Vivaldi i inni. Większość ma pełny zapis na dwie ręce, a przy tytule jest podpis: łatwe, średnie albo trudne. Zacznij od „Menueta G-dur”, „Musette” albo „Preludium A-dur”. Trudny utwór można ćwiczyć jedną ręką, wolniej i po kawałku. Skąd są nuty: [źródła](src/songs/ZRODLA-KLASYKA.md).
- **Lista utworów:** ikona z tekstem oznacza słowa, ikona chwytu akordy. Gwiazdka dodaje utwór do ulubionych tej osoby. Szukać można bez polskich liter.
- **Podgląd:** cały tekst ze wszystkimi zwrotkami i akordami albo całe nuty.
- **Drukuj** (w **Podglądzie**): kartki A4 w PDF na wybrany instrument, ze słowami pod nutami i dalszymi zwrotkami na końcu. Pianino ma obie ręce, gitara tabulaturę i chwyty akordów, kalimba cyfry języczków, a flet chwyty pod każdą nutą. **Z literami, dla dzieci** daje większe nuty i nazwę (C, D, E…) pod każdą z nich. Na telefonie plik można wysłać do drukarki albo na komputer. Utwór, który nie mieści się w skali kalimby lub fletu, da się wydrukować tylko na pozostałe instrumenty.
- **Słowa podczas gry:** nad klawiszami przesuwa się tekst z zaznaczoną sylabą. Wyłączysz je przez **Zmień → Słowa**.
- **Gitara** gra melodię, całe uderzenia akordów albo akordy palcami. Widok to struny albo nuty z tabulaturą. **Kalimba** i **flet** grają melodię. Gdy utwór nie mieści się na instrumencie, aplikacja przesuwa go do pasującej tonacji. Jeśli mikrofon nie słyszy dźwięku, dotknij ekranu.
- **Trudne miejsca:** aplikacja pamięta takty, w których były pomyłki lub długie szukanie, i przed następną grą proponuje je poćwiczyć. Fragment zaczyna się w 60% tempa i przyspiesza do 80% i 100% po każdym czystym przejściu.

**Ćwiczenia → Dźwiękowe memory:** aplikacja gra krótką melodię, a Ty ją powtarzasz. Po każdej udanej próbie dochodzi jeden dźwięk. Są trzy poziomy, trzy życia i rekord każdej osoby. Najtrudniej jest z opcją **Tylko ze słuchu**.

## Gitara

Po lewej stronie ekranu startowego wybierz **Gitara**. Poza [utworami](#utwory) są tu:

- **Poznaj gitarę:** 8 kart o budowie, strunach, trzymaniu i pierwszych dźwiękach, z zadaniami.
- **Nastrój:** stroik pokazuje strunę, klucz i kierunek kręcenia.
- **Ćwiczenia → Rozgrzewka:** pięć krótkich ćwiczeń na obie ręce.
- **Ćwiczenia → Lekcje:** 18 krótkich lekcji od pustych strun, przez „Odę do radości” i „Panie Janie”, do sześciu akordów i akompaniamentu piosenki. Gwiazdki: 1 za ukończenie, 2 za mało pomyłek, 3 za czystą i płynną grę.
- **Ćwiczenia → Test mikrofonu:** 30 dźwięków, które sprawdzają, jak telefon słyszy gitarę. Jeśli wynik jest słaby, lekcje mogą mylić dźwięki: przysuń telefon do gitary na ok. 50 cm i ścisz otoczenie.

Przy akordzie aplikacja mówi, którą strunę sprawdzić. Ocena całego uderzenia trwa ok. pół sekundy i była sprawdzana tylko na sztucznych strunach.

Dźwięk jest analizowany w telefonie. Aplikacja go nie nagrywa i nie wysyła.

## Kalimba

Po lewej stronie ekranu startowego wybierz **Kalimba**. Moduł jest dla kalimby z 17 języczkami w stroju C-dur (najdłuższy, pośrodku, to C).

- **Poznaj kalimbę:** 10 kart: co to za instrument, jak trzymać i szarpać, kciuki na zmianę, cyfry zamiast nut, akordy, efekt „ła-ła”.
- **Ćwiczenia → Rozgrzewka:** ćwiczenia na oba kciuki.
- **Ćwiczenia → Pierwsze melodie:** cztery znane melodie z cyframi. **Posłuchaj** gra przykład.
- **Nastrój:** stroik mówi, w którą stronę przesunąć języczek.

## Flet

Po lewej stronie ekranu startowego wybierz **Flet**. Moduł jest dla zwykłego szkolnego fletu prostego (sopranowego).

- **Mój flet:** wybierz system **niemiecki** albo **barokowy**, bo różnią się chwytem na F i Fis. Porównaj czwarty i piąty otwór z przodu, licząc od ustnika: piąty mniejszy to niemiecki, czwarty mniejszy to barokowy.
- **Poznaj flet:** 12 kart: budowa, trzymanie, pierwszy dźwięk H, język „tu”, H-A-G, wysokie C i D, nuty, prawa ręka, Fis i B, uchylony kciuk, czyszczenie.
- **Ćwiczenia → Rozgrzewka:** sześć ćwiczeń z chwytem narysowanym przy każdym dźwięku.
- **Ćwiczenia → Pierwsze melodie:** sześć melodii, od trzech dźwięków do całej oktawy.
- **Nastrój:** stroik radzi, czy dmuchać lżej i czy wysunąć głowicę. Zimny flet brzmi niżej, więc najpierw go ogrzej.

## Wspólne granie

Dwie osoby z dwoma telefonami grają jeden utwór, każda na swoim instrumencie. Telefony mogą być różne, ale muszą być w tej samej sieci Wi‑Fi. Internet nie jest potrzebny. Gdy ktoś gra [w przeglądarce](#w-przeglądarce-bez-instalacji), łączycie się kodem i wtedy internet jest potrzebny na chwilę łączenia.

1. Na wszystkich telefonach (od dwóch do czterech) wybierz **Wspólne granie**. Na jednym dotknij **Zaproś**, na pozostałych **Dołącz** i wybierz imię pierwszej osoby. iPhone zapyta o dostęp do sieci lokalnej: zezwól.
2. Ustalcie utwór, tempo oraz kto gra na czym i którą partię. Zmieniać może każdy. Gdy dołączy kolejna osoba, zgody zbieracie od nowa.
3. Wszyscy dotknijcie **Gotowe**. Po odliczaniu od 10 zaczynacie razem.

- **Czekamy na siebie:** utwór staje, dopóki wszyscy nie zagrają swoich nut. Dobre na początek.
- **Równe tempo:** utwór płynie bez przerw, a na końcu widać, ile dźwięków trafił każdy.

Do wyboru są „Cicha noc”, „Pada śnieg”, „We Wish You a Merry Christmas”, „Oda do radości”, **Wbudowane utwory…** i **Własny plik…**. Inną kolędę zapisz w MusicXML z melodią na górnej pięciolinii i akompaniamentem na dolnej.

Gdy telefony się nie widzą, wpisz adres pokazany na telefonie, który zaprasza. Sieci dla gości często blokują takie połączenia, wtedy pomoże hotspot z jednego z telefonów. Gdy mikrofon nie usłyszy gitary, kalimby lub fletu, dotknij ekranu, a utwór ruszy dalej. Komu brakuje instrumentu, ten włącza **Instrument na ekranie**.

Szczegóły są w [planie](docs/PLAN-WSPOLNE-GRANIE.md).

## Instrument na ekranie

Gdy nie masz instrumentu pod ręką, włącz przycisk **Pianino na ekranie**, **Gitara na ekranie**, **Kalimba na ekranie** lub **Flet na ekranie**. Jest w menu i na górze każdego ekranu, a wybór zapamiętuje się osobno dla każdej osoby. Działa w kartach, rozgrzewkach, melodiach, stroikach, utworach, nagraniach i we wspólnym graniu, więc jedna osoba może grać na prawdziwej gitarze, a druga na pianinie w telefonie.

- **Pianino:** w utworach dotykaj klawiszy pod nutami, na innych ekranach klawiatury na dole. Im niżej na klawiszu, tym głośniej. Strzałki przesuwają klawiaturę o oktawę, jest też pedał.
- **Gitara:** struna 1 jest u góry, a kolumna 0 to struny puste. Przeciągnij palcem w pionie, żeby zagrać kilka strun.
- **Kalimba:** dotykaj języczków, także dwoma kciukami naraz.
- **Flet:** każdy klawisz to dźwięk z narysowanym chwytem. Brzmi, dopóki trzymasz palec.

Telefon sam wydaje wtedy dźwięk, a mikrofon jest wyłączony. Gitara na ekranie nie zastąpi „Testu mikrofonu” na prawdziwej gitarze.

## Wygląd instrumentów

W **Ustawieniach** wybierz **Wygląd instrumentów**: **Prosty** albo **Realistyczny**. Realistyczny pokazuje białe i czarne klawisze z cieniami, drewniany gryf z metalowymi progami, stalowe języczki na drewnie i flet z palcami na otworach. Ćwiczenia działają tak samo. Jeśli starszy telefon zwalnia, wróć do prostego. Każda osoba ma własny wybór.

## Brzmienie pianina

W **Ustawieniach** wybierz brzmienie z listy: fortepian koncertowy, miękki lub jasny, pianino, pianino ragtime, elektryczne, elektryczne z lat 80. albo klawesyn. Od razu usłyszysz akord na próbę. Każda osoba ma własny wybór.

- **Pianino na ekranie i „Moje nagrania” bez pianina:** telefon gra nagranymi dźwiękami prawdziwych instrumentów. „Miękki” i „Pianino” to przefiltrowany fortepian koncertowy.
- **Podłączony FP-30X:** aplikacja przełącza jego własne brzmienie o podobnym charakterze. Jeśli zmienia się tylko akord na próbę, a klawisze grają po staremu, przytrzymaj na pianinie **[Function]** i naciśnij klawisz **A1** (tryb „Internal”).

Autorzy i licencje dźwięków: [public/sounds/LICENCJE.txt](public/sounds/LICENCJE.txt).

## Poznaj pianino

25 kart w menu pianina: budowa, białe i czarne klawisze, postawa, palce, nuty w obu kluczach, rytm, głośność, legato, staccato, gama, akordy i pedał. Dalsze karty to pauzy, takt i metrum, kropka i łuk, krzyżyk i bemol, półton i cały ton, budowa akordów i septym, melodia z akordami oraz triola. Po krótkim opisie od razu jest zadanie na klawiaturze, a aplikacja sprawdza je przez MIDI.

**Ćwiczenia → Rozgrzewka** to dziewięć krótkich ćwiczeń: pięć palców, obie ręce, gama i akordy. Aplikacja czeka na właściwe klawisze i mierzy czas.

## Punkty i powtarzanie

- **Punkty i serie** (**Zmień** pod utworem, na początku wyłączone): im więcej klawiszy pod rząd bez pomyłki, tym więcej punktów i mocniejsze iskry. Pomyłka przerywa serię, ale nie zabiera punktów. Na końcu są gwiazdki i Twój rekord.
- **Powtarzaj** (podczas gry): wybierz takty, a fragment będzie wracał coraz szybciej, aż zagrasz go czysto w pełnym tempie.
- **Poćwicz trudne miejsce** (po utworze): aplikacja sama wybiera takty, w których było najwięcej pomyłek i czekania, także w poprzednich dniach.

## Moje nagrania

W menu pianina wybierz **Moje nagrania → Nagraj** i graj, co chcesz. Aplikacja zapamiętuje przez MIDI każdy klawisz, jego siłę, długość i pedał. Nagranie rusza od pierwszego klawisza i zapisuje się samo, także gdy wyjdziesz z ekranu.

- **Odtwórz:** pianino samo zagra Twój utwór. Bez pianina zagra telefon, [wybranym brzmieniem](#brzmienie-pianina).
- **Ćwicz ten utwór:** ustawia nagranie jako utwór do nauki.
- **Nuty do druku (PDF):** strona A4 z tytułem i imieniem, do druku lub wysłania nauczycielowi.
- **MusicXML:** nuty do poprawienia w MuseScore. **MIDI:** wierna kopia gry z siłą i pedałem.

Zapis nutowy to przybliżenie, bo przy swobodnej grze program musi zgadnąć tempo i takty. Najlepiej wychodzi przy równej grze. Gdy się nie zgadza, zmień tempo, metrum albo przesuń takt pod przyciskami.

### Gitara, kalimba i flet

Wybierz instrument, potem **Ćwiczenia → Moje nagrania → Nagraj**. Tu słucha mikrofon, więc graj blisko urządzenia i w ciszy. Nagranie zamienia się w nuty, a gitara dostaje pod nimi tabulaturę. Odtwarzanie, **Ćwicz ten utwór**, druk, MusicXML i MIDI działają tak samo jak przy pianinie.

- **Gitara:** tylko melodie z pojedynczych dźwięków. Całych uderzeń akordów aplikacja nie zapisuje. Najpierw nastrój gitarę.
- **Kalimba:** może być kilka języczków naraz. Ten sam języczek szarpnięty dwa razy bardzo szybko (częściej niż co ok. 0,3 s) może zapisać się raz.
- **Flet:** powtarzane dźwięki zaczynaj językiem („tu, tu”), inaczej zapiszą się jako jeden długi.

Nagrania są tylko w telefonie i znikają razem z aplikacją. Ważne udostępnij sobie jako plik.

## Osoby

Dotknij imienia u góry ekranu startowego. Zobaczysz listę osób i dodasz kolejne, bez limitu. Każda ma własny utwór, widok, rękę, tempo i ustawienie liter. Dane są tylko w telefonie.

## Litery przy nutach

Pod utworem dotknij **Zmień** i włącz **Litery przy nutach**. Na pięciolinii nazwy są pod nutami, a w widoku spadających nut na paskach. Nazwy są polskie: H to biały klawisz przed C, a B to czarny klawisz na lewo od H. W akordzie litery są ułożone jak nuty, od najwyższej do najniższej.

## Skąd wziąć nuty do ćwiczeń

Aplikacja czyta MusicXML: `.musicxml`, `.xml` i `.mxl`. Najwygodniej przygotować je w darmowym [MuseScore Studio](https://musescore.org).

| Masz | Co zrobić |
| --- | --- |
| Projekt MuseScore (`.mscz`) | Otwórz, potem **Plik → Eksportuj → MusicXML** |
| Plik MIDI (`.mid`) | Otwórz w MuseScore, popraw zapis i podział na ręce, wyeksportuj do MusicXML |
| PDF zapisany z programu do nut | [Nuty z PDF](#z-pliku-pdf-na-komputerze) w narzędziu z tego repozytorium |
| Skan lub zdjęcie | Odczytaj darmowym [Audiveris](https://github.com/Audiveris/audiveris/releases), popraw błędy w MuseScore, wyeksportuj |
| Nic | W MuseScore utwórz nowy utwór na **Fortepian** i wpisz nuty |

Żeby plik dobrze działał:

- Użyj instrumentu **Fortepian** z dwiema pięcioliniami. Górna to prawa ręka, dolna to lewa.
- Wpisz tempo na początku. Bez niego aplikacja przyjmie 80 uderzeń na minutę. Zmiany tempa w środku utworu są pomijane.
- Na początek wybierz 8–16 taktów. Długi utwór podziel na kilka plików.
- Powtórki są rozwijane, a przednutki pomijane.

### Cała paczka utworów naraz

**Dodaj plik** przyjmuje też paczkę `.zip` z wieloma plikami MusicXML. Foldery w paczce stają się działami na liście **Utwory**, np. „Kolędy” albo „Z lekcji”. Ponowne dodanie poprawionej paczki podmienia utwory o tym samym tytule w tym samym dziale. Cały dział usuniesz jednym przyciskiem.

Nuty kupione lub z kursu trzymaj tylko u siebie: dodaj je do telefonu, ale nie do tego repozytorium.

### Wgraj plik na iPhone'a

1. Wyślij plik na telefon, np. przez iCloud Drive albo e-mail, i zapisz go w aplikacji **Pliki**.
2. W Doroszowych Melodiach wybierz **Utwory → Dodaj plik** i wskaż plik.

### Wgraj plik na Androida

1. Przenieś plik na telefon jednym z tych sposobów:
   - **Kabel USB:** podłącz telefon do komputera, na telefonie w powiadomieniu o USB wybierz **Przesyłanie plików**, a w Eksploratorze Windows skopiuj plik do folderu **Download** (Pobrane).
   - **Dysk Google:** wrzuć plik na [drive.google.com](https://drive.google.com). Nie musisz go potem pobierać na telefon.
   - **E-mail lub komunikator:** wyślij plik do siebie i na telefonie wybierz **Pobierz**.
2. W Doroszowych Melodiach wybierz **Utwory → Dodaj plik**. Otworzy się systemowe okno wyboru.
3. Wskaż plik. Jeśli go nie widać, otwórz menu **☰** i wybierz **Pobrane** albo **Dysk**.

Plik zostaje na liście **Utwory** na stałe, dla wszystkich osób na tym telefonie. Każda osoba może grać co innego.

### Wspólna biblioteka na kilku telefonach

Wystarczy, że plik doda jedna osoba. Telefony muszą być w tej samej sieci Wi‑Fi.

1. Przy utworach, które mają trafić do innych, zostaw włączone **Wspólny**. Dodane pliki mają to włączone od razu, a utwory z nagrań włączasz samodzielnie.
2. Na obu telefonach wybierz **Utwory → Synchronizuj**. Telefony znajdą się same i wymienią brakujące wspólne utwory w obie strony. Kolejny telefon może dołączyć w tym samym czasie.

Po dodaniu nowych plików zrób to jeszcze raz: przejdą tylko nowe. Usunięcie utworu działa tylko na tym telefonie, na którym go usuniesz, i synchronizacja go tam nie przywróci. Możesz wtedy dodać go ponownie z pliku.

Drugi sposób to **Wspólne granie**: gdy ktoś wybierze własny utwór, zostanie on na liście u wszystkich, którzy dołączyli.

Utwory są tylko w telefonach. Usunięcie aplikacji usuwa też listę, więc zachowaj pliki na komputerze.

Do tego publicznego repozytorium nie dodawaj utworów chronionych prawem autorskim.

### Z nagrania (MP3) na komputerze

„Nuty z nagrania” to osobne narzędzie: jeden plik HTML, bez instalacji i bez internetu. Nagranie nie opuszcza komputera.

1. Otwórz [konwerter/Nuty z nagrania.html](konwerter/Nuty%20z%20nagrania.html) na GitHubie i kliknij **Download raw file** (strzałka w dół). Jeśli masz pobrane całe repozytorium, plik już leży w folderze `konwerter`.
2. Kliknij plik dwukrotnie, otworzy się w Chrome lub Edge, i upuść nagranie samego pianina.
3. Wpisz fragment (np. od 0:45 do 1:15) i wybierz poziom: łatwy, średni albo pełny.
4. Porównaj **Posłuchaj nut** z **Posłuchaj nagrania**. Zbędną nutę usuniesz kliknięciem.
5. Jeśli takty zaczynają się w złym miejscu, otwórz **Rytm się nie zgadza?**.
6. **Zapisz plik do ćwiczeń**, wgraj go na telefon tak jak wyżej i wybierz **Utwory → Dodaj plik**.

Masz film zamiast MP3? Program czyta też MP4. Swój film z YouTube pobierzesz w [YouTube Studio](https://studio.youtube.com): **Treści → ⋮ przy filmie → Pobierz**.

Gdy nagranie da się tylko odtworzyć na stronie:

1. Otwórz film w drugiej karcie Chrome lub Edge i ustaw go na początku.
2. W narzędziu kliknij **Nagraj dźwięk z karty przeglądarki**, wybierz kartę z filmem i zostaw włączone udostępnianie dźwięku.
3. Odtwórz film, a na końcu wróć do narzędzia i kliknij **Zakończ nagrywanie**.

Nagrywaj tylko to, do czego masz prawo, i na własny użytek. Regulamin YouTube nie pozwala kopiować cudzych filmów bez zgody, więc przy lekcjach z kursu najlepiej poproś autora o pliki.

Wynik to przybliżenie. Śpiew, perkusja i inne instrumenty bardzo go psują. Dokładniejsze poprawki zrobisz w MuseScore.

### Z pliku PDF na komputerze

W tym samym narzędziu otwórz zakładkę **Nuty z PDF** i wgraj plik. Program odczyta melodię, takty, słowa, akordy i dalsze zwrotki. Porównaj wynik z PDF-em i zapisz plik do ćwiczeń.

Działa z PDF-ami zapisanymi z programu do nut, z jedną melodią na pięciolinii, na przykład z [zasobnika nutowego](https://liturgia.wiara.pl/doc/418520.Nutowy-zasobnik/3). Skanów i zdjęć nie czyta. Plik jest tylko dla Ciebie, więc możesz tak przygotować także pieśni, których nie wolno dodać do publicznego repozytorium.

### Z tekstu z akordami

W tym samym narzędziu otwórz zakładkę **Akordy i śpiewnik**. Wklej tekst z akordami nad słowami lub na końcu wierszy albo wgraj nagranie, z którego program odczyta akordy. Dostaniesz śpiewnik z chwytami na gitarę i pianino do druku oraz prosty akompaniament do ćwiczenia w aplikacji.

Akordy z nagrania sprawdź ze słuchu: rozpoznawanie było sprawdzane głównie na sztucznych dźwiękach.

Kod jest w `konwerter/` (`npm ci`, `npm run dev`, `npm test`). `npm run build` odświeża gotowy plik. Nuty rozpoznaje model [Basic Pitch](https://github.com/spotify/basic-pitch-ts) firmy Spotify (Apache-2.0).

## Co sprawdzić na iPhonie, Androidzie i Windows

- [ ] Klawisze działają przez USB.
- [ ] Klawisze działają przez Bluetooth.
- [ ] Własny plik MusicXML wczytuje się z aplikacji Pliki.
- [ ] Oba widoki działają, także po zmianie w trakcie utworu.
- [ ] Utwór czeka na właściwe klawisze i rusza po ich zagraniu.
- [ ] „Test MIDI” gra akord C-dur, także w słuchawkach wpiętych do pianina.
- [ ] Ekran nie gaśnie podczas grania.
- [ ] „Diagnostyka” pokazuje około 60 FPS przy spadających nutach.
- [ ] „Poznaj pianino”: zadania „Cicho i głośno” oraz „Pedał” reagują na grę.
- [ ] „Punkty i serie”: efekty są płynne (około 60 FPS).
- [ ] „Moje nagrania” na gitarze, kalimbie i flecie: nuty zgadzają się z tym, co było zagrane.
- [ ] „Moje nagrania”: pianino odtwarza nagranie z tą samą siłą i pedałem, a PDF da się wysłać.
- [ ] Gitara: „Test mikrofonu” rozpoznaje co najmniej 28 z 30 dźwięków.
- [ ] Gitara: lekcje „Em” i „6. Em i Am na zmianę” zaliczają dobre uderzenia, a odrzucają zły chwyt.
- [ ] Gitara: stroik zgadza się z innym stroikiem lub pianinem.
- [ ] Kalimba: „Melodie” rozpoznają szarpane języczki, a stroik radzi właściwy kierunek.
- [ ] Flet: rozgrzewka słyszy każdy dźwięk i powtórzenia „tu, tu”, a chwyty zgadzają się z Twoim fletem.
- [ ] Wspólne granie: telefony znajdują się same, a odliczanie na wszystkich jest równe, także przy trzech osobach.
- [ ] Brzmienie pianina: telefon i FP-30X zmieniają dźwięk po wyborze z listy.
- [ ] Utwory: plik dodany na jednym telefonie dociera na drugi przez **Synchronizuj**, także między iPhone'em i Androidem.
- [ ] Gitara, kalimba i flet: utwór czeka na dźwięk z mikrofonu i rusza po zagraniu.
- [ ] Dźwiękowe memory: mikrofon nie słyszy przykładu z głośnika jako odpowiedzi.
- [ ] Instrument na ekranie: pianino, gitara, kalimba i flet grają z głośnika i reagują bez wyraźnego opóźnienia, także kilkoma palcami.
- [ ] Wspólne granie: mikrofon słyszy gitarę, gdy obok gra pianino.

Gdy coś nie działa, włącz **Diagnostykę** i zobacz tabelę problemów w [docs/PLAN.md](docs/PLAN.md). Kolory i iskry zmienia się w `src/views/theme.ts`.
