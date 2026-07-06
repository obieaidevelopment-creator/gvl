import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Pure lib tests + the flow glue's handler/executor tests (Jira mocked).
    include: ['src/**/*.test.js'],
  },
});
