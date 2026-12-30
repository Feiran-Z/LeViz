import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { offlineShell } from './scripts/offline-shell.mjs';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/LeViz/' : '/',
  plugins: [react(), tailwindcss(), offlineShell()],
  build: {
    manifest: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));
