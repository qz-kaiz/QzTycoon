import { defineConfig } from 'vitest/config';

// Room tests boot a server on the fixed @colyseus/testing port, so test files must not run in parallel.
export default defineConfig({ test: { fileParallelism: false } });
