import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@lemon-pairing/protocol': new URL(
        '../../libs/protocol/src/index.ts',
        import.meta.url,
      ).pathname,
    },
  },
  test: {
    include: ['apps/companion/src/**/*.test.ts'],
    environment: 'node',
  },
});
