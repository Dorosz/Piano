import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // OSMD waży ponad 1 MB i na iPhonie ładuje się z dysku, więc ostrzeżenie nic nie wnosi.
  build: { target: 'safari15', modulePreload: false, chunkSizeWarningLimit: 4000 },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
