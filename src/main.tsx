import { render } from 'preact';
import { backUpAutomatically, lookForBackup, writeBackup } from './data/backup';
import { start } from './start';
import './style.css';
import './shell.css';
import './pages.css';
import { App, isAtRest } from './ui/app';
import { readAhead } from './ui/readAhead';

const app = document.getElementById('app')!;
// Rarely, the browser takes long to open its storage or never does. A white page would say nothing about it.
const slow = setTimeout(() => {
  render(<p class="notice">Auf is still opening your saved data. If this message stays, restart Chrome. Nothing is deleted.</p>, app);
}, 4000);
await start();
clearTimeout(slow);
// Every copy has all solves in it, so there is one a minute at most.
backUpAutomatically(60_000, isAtRest, writeBackup, 4000);
render(<App />, app);
void lookForBackup();
readAhead();
