import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { include: ['test/unit/**/*.test.ts'], name: 'unit' } },
      { test: { hookTimeout: 60_000, include: ['test/obsidian/**/*.test.ts'], maxWorkers: 3, name: 'obsidian', testTimeout: 60_000 } }
    ]
  }
});
