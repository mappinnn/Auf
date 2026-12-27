import { signal } from '@preact/signals';
import { changeSettings, settings } from '../data/store';
import { chooseRaceSong, RaceMusic } from '../music/race';
import type { RaceSong } from '../music/song';
import { closeSound, openSpeakers, openStudio, restSpeakers } from './speakers';

// The music of Scramble Tunnel and Case Rush. The song gets faster until the time is up.

/** The song of this round. Null without music. */
export const raceSong = signal<RaceSong | null>(null);
let music: RaceMusic | null = null;
/** How the round goes on. */
let round: Round | null = null;
let timer = 0;

interface Round {
  /** Milliseconds. */
  left(): number;
  /** Whether it may go on when the time is up. */
  isOpen(): boolean;
}

/** How often the next bars are planned, and how long the last hit rings, in milliseconds. */
const EVERY = 50;
const RING = 4000;

/** Chooses a song, and makes its first bars while the player gets ready. */
export function tuneUp(): void {
  stopSong();
  const studio = settings.value.gameMusic ? openStudio() : null;
  raceSong.value = studio && chooseRaceSong();
  if (raceSong.value) studio!.want(RaceMusic.opening(raceSong.value));
}

/** The song never changes in the middle of a round. */
export const anotherSong = () => void (round || tuneUp());

/** The clock starts, and the song with it. */
export function startSong(next: Round): void {
  round = next;
  const [studio, speakers] = raceSong.value ? [openStudio(), openSpeakers()] : [];
  if (!studio || !speakers) return;
  music = new RaceMusic(speakers, studio, raceSong.value!);
  music.start(round.left() / 1000);
  timer = window.setInterval(() => music?.update(round!.left() / 1000, round!.isOpen()), EVERY);
}

function halt(): void {
  clearInterval(timer);
  music = round = null;
}

/** Something went wrong. */
export const slipSong = () => music?.slip();

/** The time is up. */
export function endSong(): void {
  if (music) {
    music.end();
    restSpeakers(RING);
  }
  halt();
}

/** The round is over without an end. */
export function stopSong(): void {
  if (music) {
    music.stop();
    restSpeakers(1000);
  }
  halt();
}

/** Nobody plays any more. */
export function closeSong(): void {
  halt();
  raceSong.value = null;
  closeSound();
}

export function toggleSong(): void {
  const { gameMusic } = settings.value;
  const now = round;
  changeSettings({ gameMusic: !gameMusic });
  if (gameMusic) closeSong();
  else tuneUp();
  // A round that is under way gets the song from here on, or goes on without it.
  if (now) startSong(now);
}
