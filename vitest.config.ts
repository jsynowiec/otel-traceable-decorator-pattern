// ABOUTME: Vitest configuration for the @Traceable decorator test suite.
// ABOUTME: Targets the tests/ directory with Node environment and global test APIs.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
  },
});
