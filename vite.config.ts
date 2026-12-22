import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // OSMD waży ponad 1 MB i na iPhonie ładuje się z dysku, więc ostrzeżenie nic nie wnosi.
  build: { target: 'safari15', modulePreload: false, chunkSizeWarningLimit: 4000 },
  // Testy dźwięku dużo liczą, a Mac w CI bywa pięć razy wolniejszy.
  test: { environment: 'jsdom', testTimeout: 120_000, include: ['tests/**/*.test.ts'] },
});
