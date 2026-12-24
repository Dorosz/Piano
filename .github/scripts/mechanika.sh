#!/bin/bash
# Czy zmiana dotyczy mechaniki? Sam wygląd nie wymaga gry na kilku telefonach w emulatorze i symulatorze.
# Potrzebuje fetch-depth: 2; HEAD^1 to stan sprzed zmiany (w PR i po scaleniu).
set -euo pipefail
wynik=nie
if [ "${GITHUB_EVENT_NAME:-}" = workflow_dispatch ]; then
  wynik=tak
else
  zmiany=$(git diff --name-only HEAD^1 HEAD)
  if grep -E '^(src/(duet|library|practice|score|songs|midi|mic)/|src/emulator/(emulator|touch)\.ts|src/(files|desktop|web)\.ts|src/sw\.js|index\.html|vite\.config|ios/|android/|package|capacitor\.config|\.github/scripts/(wspolne-granie|bez-wifi|mikrofon|przegladarka|safari|gosc))' <<< "$zmiany"; then wynik=tak; fi
fi
echo "Test wspólnego grania: $wynik"
echo "mechanika=$wynik" >> "${GITHUB_OUTPUT:-/dev/null}"
