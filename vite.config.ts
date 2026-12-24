import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

/** Dopisuje do `sw.js` listę wszystkich plików, żeby strona działała bez internetu. */
const offline = {
  name: 'offline',
  apply: 'build' as const,
  writeBundle({ dir }: { dir?: string }) {
    const files = readdirSync(dir!, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name)).filter((f) => !f.endsWith('sw.js')).sort();
    const version = createHash('sha256');
    for (const f of files) version.update(f.slice(dir!.length)).update(readFileSync(f));
    const list = files.map((f) => f.slice(dir!.length + 1).replaceAll('\\', '/')).filter((f) => f !== 'index.html');
    writeFileSync(join(dir!, 'sw.js'), `const VERSION = '${version.digest('hex').slice(0, 12)}', FILES = ${JSON.stringify(['./', ...list])};\n${readFileSync('src/sw.js', 'utf8')}`);
  },
};

export default defineConfig({
  base: './',
  plugins: [offline],
  // OSMD waży ponad 1 MB i na iPhonie ładuje się z dysku, więc ostrzeżenie nic nie wnosi.
  build: { target: 'safari15', modulePreload: false, chunkSizeWarningLimit: 4000 },
  // Testy dźwięku dużo liczą, a Mac w CI bywa pięć razy wolniejszy.
  test: { environment: 'jsdom', testTimeout: 120_000, include: ['tests/**/*.test.ts'] },
});
