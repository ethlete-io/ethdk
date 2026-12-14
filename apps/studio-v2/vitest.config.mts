import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: { name: 'studio-v2', include: [], passWithNoTests: true },
});
