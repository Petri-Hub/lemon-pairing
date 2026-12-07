import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['libs/protocol/test/**/*.test.ts'],
    environment: 'node',
  },
});
