# Wspólne granie: dwa telefony, jeden utwór

Dwie osoby w jednym pokoju, każda ze swoim telefonem i instrumentem, grają ten sam utwór. Telefony mogą być różne (iPhone i Android).

## Jak to działa

1. **Połączenie.** Jeden telefon zaprasza, drugi dołącza. Rozmawiają bezpośrednio przez domowe Wi‑Fi, bez internetu i serwera. Zapraszający ogłasza się w sieci (Bonjour na iOS, NSD na Androidzie), a gdyby router to blokował, można wpisać jego adres.
2. **Ustalenia.** Obie osoby widzą ten sam ekran: utwór, tempo oraz kto gra na czym i którą partię. Zmienić może każda z nich. Zmiana cofa gotowość obu.
3. **Start.** Oboje dotykają „Gotowe”, potem jest odliczanie od 10. Kto się rozmyśli, dotyka „Jeszcze nie”.
4. **Granie.** Każdy widzi tylko swoją partię: pianino klawisze, gitara tabulaturę, kalimba języczki.
   - „Czekamy na siebie”: utwór staje przy nucie, której któraś osoba jeszcze nie zagrała.
   - „Równe tempo”: utwór płynie bez przerw, a na końcu widać, ile dźwięków trafił każdy.

## Synchronizacja

- Wspólny zegar to zegar telefonu, który zaprosił. Drugi co sekundę mierzy różnicę zegarów i bierze pomiar o najkrótszej drodze tam i z powrotem.
- Start jest umówiony na konkretną chwilę, więc opóźnienie sieci go nie przesuwa.
- W „Równym tempie” pozycja wynika wprost ze wspólnego zegara, więc nie może się rozjechać.
- W „Czekamy na siebie” każdy telefon wysyła, na którą swoją nutę czeka. Pozycja nie może minąć wcześniejszej z dwóch. Zapraszający podaje swoją pozycję co 0,4 s, a drugi telefon łagodnie wyrównuje różnicę.

## Partie

- Melodia i akompaniament z akordów. Pianino gra akordy, gitara i kalimba rozkładają je na pojedyncze dźwięki.
- Z własnego pliku MusicXML melodią jest prawa ręka, a akompaniamentem lewa. Gitara i kalimba dostają po jednym dźwięku naraz, przeniesionym o oktawy do swojej skali. Kalimba w C-dur nie zagra utworu z czarnymi klawiszami.

## Ograniczenia

- Mikrofon gitary i kalimby słyszy też pianino. W tym trybie sprawdzamy więc tylko, czy pojawił się oczekiwany dźwięk, i nie pokazujemy pomyłek. Gdy obie osoby grają ten sam dźwięk, aplikacja może zaliczyć go za wcześnie.
- Jeśli mikrofon nie usłyszy nuty, dotknięcie ekranu puszcza utwór dalej.
- Przy włączonym instrumencie na ekranie mikrofon jest wyłączony, a rozpoznawanie słucha dźwięku z aplikacji. Dotknięcie ekranu nie puszcza wtedy utworu dalej.
- Dwa telefony. Więcej osób wymagałoby zmiany ekranu ustaleń, ale nie sposobu synchronizacji.

## Kod

`src/duet/`: `link.ts` (połączenie), `room.ts` (ustalenia i zegar), `Together.ts` (granie), `parts.ts` (partie), `songs.ts`, `screen.ts`. Część natywna to wyłącznie przesyłanie linii tekstu: `PeerPlugin` w `AppDelegate.swift` i `PeerPlugin.java`, z tymi samymi metodami.
W Chrome tryb działa między dwiema kartami tej samej przeglądarki.
