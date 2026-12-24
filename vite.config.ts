import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        // modele AI nigdy nie wchodzą do wersji produkcyjnej (żyją w folderze użytkownika)
        name: 'figura-no-bundled-models',
        apply: 'build' as const,
        closeBundle() {
          fs.rmSync(path.resolve(import.meta.dirname, 'dist/models'), { recursive: true, force: true });
        },
      },
    ],
    // W przeglądarce (GitHub Pages) program leży pod /Figura/ (ukośniki na początku i na końcu są ważne).
    // W Tauri (zmienna TAURI_ENV_PLATFORM ustawia sam Tauri) zasoby są w katalogu głównym, więc ścieżki względne.
    base: process.env.TAURI_ENV_PLATFORM ? './' : '/Figura/',
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});