# Wspólne granie: kilka telefonów, jeden utwór

Od dwóch do czterech osób w jednym pokoju, każda ze swoim telefonem i instrumentem, gra ten sam utwór. Telefony mogą być różne (iPhone i Android).

## Jak to działa

1. **Połączenie.** Jeden telefon zaprasza, pozostałe dołączają do niego. Rozmawiają bezpośrednio przez domowe Wi‑Fi, bez internetu i serwera. Zapraszający ogłasza się w sieci (Bonjour na iOS, NSD na Androidzie), a gdyby router to blokował, można wpisać jego adres.
2. **Ustalenia.** Wszyscy widzą ten sam ekran: utwór, tempo oraz kto gra na czym i którą partię. Zmienić może każda z nich. Zmiana i dołączenie nowej osoby cofają gotowość wszystkich.
3. **Start.** Wszyscy dotykają „Gotowe”, potem jest odliczanie od 10. Kto się rozmyśli, dotyka „Jeszcze nie”.
4. **Granie.** Każdy widzi tylko swoją partię: pianino klawisze, gitara tabulaturę, kalimba języczki, flet chwyty.
   - „Czekamy na siebie”: utwór staje przy nucie, której ktoś jeszcze nie zagrała.
   - „Równe tempo”: utwór płynie bez przerw, a na końcu widać, ile dźwięków trafił każdy.

## Synchronizacja

- Wspólny zegar to zegar telefonu, który zaprosił. Każdy gość co sekundę mierzy różnicę zegarów i bierze pomiar o najkrótszej drodze tam i z powrotem.
- Start jest umówiony na konkretną chwilę, więc opóźnienie sieci go nie przesuwa.
- W „Równym tempie” pozycja wynika wprost ze wspólnego zegara, więc nie może się rozjechać.
- W „Czekamy na siebie” każdy telefon wysyła, na którą swoją nutę czeka. Pozycja nie może minąć najwcześniejszej z nich. Zapraszający podaje swoją pozycję co 0,4 s, a pozostałe telefony łagodnie wyrównują różnicę.
- Goście rozmawiają tylko z telefonem, który zaprosił, a on przekazuje ich postęp dalej. Gdy odejdzie gość, reszta wraca do ustaleń. Gdy odejdzie zapraszający, spotkanie się kończy.

## Partie

- Melodia i akompaniament z akordów. Pianino gra akordy, gitara, kalimba i flet rozkładają je na pojedyncze dźwięki.
- Z własnego pliku MusicXML melodią jest prawa ręka, a akompaniamentem lewa. Gitara, kalimba i flet dostają po jednym dźwięku naraz, przeniesionym o oktawy do swojej skali. Kalimba w C-dur nie zagra utworu z czarnymi klawiszami, a flet utworu wykraczającego poza skalę C–F.

## Ograniczenia

- Mikrofon słyszy też instrumenty obok. W tym trybie sprawdzamy więc tylko, czy pojawił się oczekiwany dźwięk, i nie pokazujemy pomyłek. Gdy dwie osoby grają ten sam dźwięk, aplikacja może zaliczyć go za wcześnie.
- Jeśli mikrofon nie usłyszy nuty, dotknięcie ekranu puszcza utwór dalej.
- Przy włączonym instrumencie na ekranie mikrofon jest wyłączony, a rozpoznawanie słucha dźwięku z aplikacji. Dotknięcie ekranu nie puszcza wtedy utworu dalej.
- Najwyżej cztery osoby (`MAX_MEMBERS`), bo tyle partii mieści się na ekranie ustaleń. Wszystkie telefony muszą mieć tę samą wersję aplikacji.

## Kod

`src/duet/`: `link.ts` (połączenie), `room.ts` (ustalenia i zegar), `Together.ts` (granie), `parts.ts` (partie), `songs.ts`, `screen.ts`. Część natywna to wyłącznie przesyłanie linii tekstu: `PeerPlugin` w `AppDelegate.swift` i `PeerPlugin.java`, z tymi samymi metodami.
W Chrome tryb działa między kartami tej samej przeglądarki.
