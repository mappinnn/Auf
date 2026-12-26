import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { backup } from './server/backup.ts';
import { cubeAddress } from './server/cubeAddress.ts';

/** The server never sends these files: the backups, and what Vite keeps to itself anyway. */
const PRIVATE = ['**/backups/**', '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**'];

export default defineConfig({
  plugins: [cubeAddress(), backup(fileURLToPath(new URL('./backups', import.meta.url)))],
  // The browser keeps solves for this exact address, so never switch to another port.
  // Pages from other local servers may not read anything here, because the backups are in this folder.
  server: { port: 5210, strictPort: true, cors: false, watch: { ignored: ['**/backups/**'] }, fs: { deny: PRIVATE } },
  preview: { port: 5210, strictPort: true, cors: false },
  worker: { format: 'es' },
  // Most of it is three.js. It comes from the same computer, so its size doesn't matter.
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  // Some tests compute a lot, which takes longer while the computer is busy.
  test: { testTimeout: 120_000 },
});
