import { render } from 'preact';
import { backUpAutomatically } from './data/backup';
import { openStore, resumeGuest } from './data/store';
import './style.css';
import './shell.css';
import './pages.css';
import { App } from './ui/app';
import { resumeCross } from './ui/cross';
import { resumeRuns } from './ui/drill';
import { resumeGuided } from './ui/guided';
import { resumeLesson } from './ui/lesson';
import { resumeTactics } from './ui/tactics';

await openStore();
resumeRuns();
resumeLesson();
resumeCross();
resumeGuided();
resumeTactics();
// The guest comes last, so that what the user had under way is set aside for them.
resumeGuest();
backUpAutomatically();
render(<App />, document.getElementById('app')!);
