import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vitest corre sin `globals: true`, así que Testing Library no registra su
// auto-cleanup: lo hacemos aquí para todos los tests.
afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});
