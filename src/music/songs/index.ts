import type { RaceSong, Song, TideSong } from '../song';
import { blindfold } from './blindfold';
import { boiling } from './boiling';
import { boss } from './boss';
import { clockmaker } from './clockmaker';
import { gears } from './gears';
import { heartrate } from './heartrate';
import { lockup } from './lockup';
import { showdown } from './showdown';
import { sledgehammer } from './sledgehammer';
import { speedrun } from './speedrun';
import { subten } from './subten';

/** For Turn Tide. They follow the way of the player. */
export const TIDE_SONGS: TideSong[] = [showdown, clockmaker, boss, blindfold, subten, lockup, sledgehammer];
/** For the games against the clock. They get faster until the time is up. */
export const RACE_SONGS: RaceSong[] = [gears, boiling, heartrate, speedrun];
export const SONGS: Song[] = [...TIDE_SONGS, ...RACE_SONGS];
