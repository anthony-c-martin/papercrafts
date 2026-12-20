import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

// Injects the list of built files into the service worker so the app works offline.
function precacheManifest(): Plugin {
  return {
    name: 'precache-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const sw = bundle['sw.js'];
      if (!sw || sw.type !== 'chunk') throw new Error('sw.js chunk missing');
      const publicFiles = readdirSync(`${root}public`).filter((name) => !name.startsWith('.'));
      const files = [
        './',
        ...Object.keys(bundle).filter((name) => name !== 'sw.js' && !name.endsWith('.map')),
        ...publicFiles,
      ].map((name) => (name.startsWith('.') ? name : `./${name}`));
      const unique = [...new Set(files)].sort();
      const version = createHash('sha256').update(unique.join('\n')).digest('hex').slice(0, 12);
      sw.code = sw.code
        .replace('__PRECACHE_MANIFEST__', JSON.stringify(unique))
        .replace('__CACHE_VERSION__', JSON.stringify(version));
    },
  };
}

export default defineConfig({
  // Relative base so the build works from any GitHub Pages sub-path.
  base: './',
  plugins: [tailwindcss(), precacheManifest()],
  build: {
    rollupOptions: {
      input: {
        main: `${root}index.html`,
        sw: `${root}src/sw.ts`,
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
});
