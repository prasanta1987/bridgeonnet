import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ensureHttpsCert } from './scripts/ensure-cert.mjs';

export default defineConfig(({ command }) => {
  const httpsConfig = command === 'serve' ? ensureHttpsCert() : undefined;

  return {
    plugins: [react()],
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
