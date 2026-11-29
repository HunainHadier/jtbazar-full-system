import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Aliases let backend tests exercise the real customer web modules without
  // pulling browser-only sources into the backend's tsc program.
  resolve: {
    alias: {
      '@frontend-api-client': resolve(process.cwd(), '../front-ecommerce/src/lib/apiClient.ts'),
      '@frontend-auth-session': resolve(process.cwd(), '../front-ecommerce/src/lib/authSession.ts'),
      '@frontend-auth-service': resolve(process.cwd(), '../front-ecommerce/src/services/auth/authService.ts'),
      '@frontend-avatar-url': resolve(process.cwd(), '../front-ecommerce/src/utils/avatarUrl.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
  },
});
