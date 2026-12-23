import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { backup } from './server/backup.ts';
import { cubeAddress } from './server/cubeAddress.ts';

export default defineConfig({
  plugins: [cubeAddress(), backup(fileURLToPath(new URL('./backups', import.meta.url)))],
  // The browser keeps solves for this exact address, so never switch to another port.
  // Pages from other local servers may not read anything here, because the backups are in this folder.
  server: { port: 5210, strictPort: true, cors: false, watch: { ignored: ['**/backups/**'] } },
  preview: { port: 5210, strictPort: true, cors: false },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  // Some tests compute a lot, which takes longer while the computer is busy.
  test: { testTimeout: 120_000 },
});
