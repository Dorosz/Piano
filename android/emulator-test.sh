#!/bin/bash
# Uruchamiane przez .github/workflows/android.yml.
adb install -r android/app/build/outputs/apk/debug/app-debug.apk || exit 1
adb logcat -c
adb shell am start -n pl.dorosz.pianotrainer/.MainActivity
for i in $(seq 1 45); do
  adb logcat -d > app.log
  grep -q "PianoTrainer: utwór" app.log && grep -q "PianoTrainer: MIDI" app.log && break
  sleep 2
done
sleep 3
# „Wspólne granie”: komputer udaje drugi telefon.
adb forward tcp:9222 "localabstract:webview_devtools_remote_$(adb shell pidof pl.dorosz.pianotrainer | tr -d '\r')"
adb forward tcp:47474 tcp:47474
node .github/scripts/wspolne-granie.mjs android && duet=ok || duet=blad
adb exec-out screencap -p > ekran.png
# Stroik gitary: czy mikrofon się włącza. Dźwięku emulator nie ma, więc rozpoznawania to nie sprawdza.
adb shell pm grant pl.dorosz.pianotrainer android.permission.RECORD_AUDIO
node .github/scripts/mikrofon.mjs && mikrofon=ok || mikrofon=blad
adb exec-out screencap -p > ekran-stroik.png
# Adres i komunikat: najpierw w Wi‑Fi, potem tylko z siecią operatora.
node .github/scripts/bez-wifi.mjs jest && wifi=ok || wifi=blad
adb shell svc data enable
adb shell svc wifi disable
sleep 8
adb shell ip -o -4 addr
node .github/scripts/bez-wifi.mjs brak || wifi=blad
adb exec-out screencap -p > ekran-bez-wifi.png
adb logcat -d > app.log
grep -E "PianoTrainer:|AndroidRuntime|FATAL" app.log | tail -n 40
# Emulator może nie mieć MIDI, więc wystarczy odpowiedź wtyczki. Awaria aplikacji to błąd.
grep -q "PianoTrainer: MIDI" app.log && grep -q "PianoTrainer: utwór" app.log && ! grep -q "FATAL EXCEPTION" app.log && [ "$duet" = ok ] && [ "$wifi" = ok ] && [ "$mikrofon" = ok ]
