import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['src/services/**', 'src/context/**'],
      reporter: ['text'],
      thresholds: {
        lines: 60,
        'src/services/**': { lines: 60 },
        'src/context/**': { lines: 60 },
      },
    },
  },
});
