// Runs a TypeScript file the way Vite would, so that it can import the app's modules.
import { runnerImport } from 'vite';
const [file, ...args] = process.argv.slice(2);
process.argv = [process.argv[0], file, ...args];
await runnerImport(`./${file}`, { configFile: false, logLevel: 'error' });
