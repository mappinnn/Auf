import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { backup } from './server/backup.ts';
import { cubeAddress } from './server/cubeAddress.ts';
import { onlyAuf } from './server/onlyAuf.ts';

/** The server never sends these files: the backups, and what Vite keeps to itself anyway. */
const PRIVATE = ['**/backups/**', '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**'];

const POLICY = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
/** The web version may also reach the contact form, and the server tells it when a file has changed. */
const WEB_POLICY = `${POLICY}; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' ws://localhost:5210 https://aufcube.app; frame-ancestors 'none'`;
const HEADERS = { 'Content-Security-Policy': WEB_POLICY, 'X-Frame-Options': 'DENY' };

export default defineConfig({
  plugins: [onlyAuf(), cubeAddress(), backup(fileURLToPath(new URL('./backups', import.meta.url)))],
  // The browser keeps solves for this exact address, so never switch to another port.
  // Pages from other local servers may not read anything here, because the backups are in this folder.
  server: { port: 5210, strictPort: true, cors: false, watch: { ignored: ['**/backups/**'] }, fs: { deny: PRIVATE }, headers: HEADERS },
  preview: { port: 5210, strictPort: true, cors: false, headers: HEADERS },
  worker: { format: 'es' },
  // Most of it is three.js. It comes from the same computer, so its size doesn't matter.
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  // Some tests compute a lot, which takes longer while the computer is busy.
  test: { testTimeout: 120_000 },
});
