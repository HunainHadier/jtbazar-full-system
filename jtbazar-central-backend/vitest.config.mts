import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Aliases let backend tests exercise the real customer web modules without
  // pulling browser-only sources into the backend's tsc program.
  resolve: {
    alias: {
      '@frontend-api-client': resolve(process.cwd(), '../front-ecommerce/src/lib/apiClient.ts'),
      '@customer-api-client': resolve(process.cwd(), '../front-ecommerce/src/lib/apiClient.ts'),
      '@customer-catalog-service': resolve(process.cwd(), '../front-ecommerce/src/services/products/catalogService.ts'),
      '@vendor-api-client': resolve(process.cwd(), '../jt-vendor-dashboard/src/lib/apiClient.ts'),
      '@admin-api-client': resolve(process.cwd(), '../admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/apiClient.ts'),
      '@customer-realtime-client': resolve(process.cwd(), '../front-ecommerce/src/lib/realtime.ts'),
      '@vendor-realtime-client': resolve(process.cwd(), '../jt-vendor-dashboard/src/lib/realtime.ts'),
      '@admin-realtime-client': resolve(process.cwd(), '../admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/realtime.ts'),
      'socket.io-client': resolve(process.cwd(), '../front-ecommerce/node_modules/socket.io-client'),
      '@frontend-auth-session': resolve(process.cwd(), '../front-ecommerce/src/lib/authSession.ts'),
      '@frontend-auth-service': resolve(process.cwd(), '../front-ecommerce/src/services/auth/authService.ts'),
      '@frontend-avatar-url': resolve(process.cwd(), '../front-ecommerce/src/utils/avatarUrl.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts', '../jt-vendor-dashboard/tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    // Financial tests boot the full Express app; allow for slow local disks
    // without masking real failures with an indefinitely long wait.
    testTimeout: 15_000,
  },
});
