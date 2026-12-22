import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

// Wynik to jeden plik, kopiowany do „Nuty z nagrania.html”, który działa po dwukliku, bez serwera i internetu.
export default defineConfig({
  plugins: [
    { name: 'bez-przekierowania', transformIndexHtml: (html) => html.replace(/\s*<!-- źródło[^]*?\/źródło -->/, '') },
    viteSingleFile(),
  ],
  assetsInclude: ['**/*.bin', '**/*.wasm'],
  // Zapis nut jest wspólny z aplikacją i leży poza tym folderem.
  server: { fs: { allow: ['..'] } },
  build: { chunkSizeWarningLimit: 10000, assetsInlineLimit: () => true },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
