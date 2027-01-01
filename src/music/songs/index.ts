import type { RaceSong, Song, TideSong } from '../song';
import { boiling } from './boiling';
import { boss } from './boss';
import { clockmaker } from './clockmaker';
import { foxwedding } from './foxwedding';
import { gears } from './gears';
import { heartrate } from './heartrate';
import { ice } from './ice';
import { lasttrain } from './lasttrain';
import { showdown } from './showdown';
import { speedrun } from './speedrun';
import { stillonline } from './stillonline';

/** For Turn Tide. They follow the way of the player. */
export const TIDE_SONGS: TideSong[] = [showdown, clockmaker, boss, ice, foxwedding, lasttrain, stillonline];
/** For the games against the clock. They get faster until the time is up. */
export const RACE_SONGS: RaceSong[] = [gears, boiling, heartrate, speedrun];
export const SONGS: Song[] = [...TIDE_SONGS, ...RACE_SONGS];
