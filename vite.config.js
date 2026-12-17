import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ensureHttpsCert } from './scripts/ensure-cert.mjs';

function readSwVersion() {
  try {
    const swText = fs.readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
    const match = swText.match(/CACHE_VERSION\s*=\s*['"]([^'"]+)['"]/);
    return match ? match[1] : 'v1.0';
  } catch {
    return 'v1.0';
  }
}

export default defineConfig(({ command }) => {
  const httpsConfig = command === 'serve' ? ensureHttpsCert() : undefined;
  const appVersion = readSwVersion();

  return {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion)
    },
    server: {
      host: true,
      port: 5173,
      https: httpsConfig
    },
    preview: {
      host: true,
      port: 4173,
      https: httpsConfig
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
            firebase: ['firebase/app', 'firebase/auth', 'firebase/database']
          }
        }
      }
    }
  };
});
