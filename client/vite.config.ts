import { defineConfig } from 'vite';
declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700, // vendor-three is ~650 kB minified on its own (it is its own cached chunk)
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // three.js changes rarely: its own long-cacheable chunk.
            { name: 'vendor-three', test: /node_modules[\\/]three[\\/]/, priority: 20 },
            { name: 'vendor-net', test: /node_modules[\\/](@colyseus|@gamestdio|msgpackr|httpie|ws)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
});
