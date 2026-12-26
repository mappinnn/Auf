import { batch, signal } from '@preact/signals';
import { SOLVED } from '../cube/model';
import type { GameRound } from '../data/records';
import { addGame, changeSettings, games, place, settings } from '../data/store';
import { Hop, isHit, type Grade, type Listener, type Tile } from '../game/hop';
import { bestScore, hopRounds } from '../game/pace';
import { BeatDelay, CubeClock } from '../game/timing';
import { Music } from '../music/music';
import { ALL_THE_WAY, HALF_WAY, type Meaning } from '../train/signs';
import type { IslandShow } from '../view/islands/show';
import { register, replaceOthers } from './asides';
import { confirmHold, cube, expectHold, facelets, isReceiving, learnPicture, notice, seenByUser, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { tell } from './parts';
import { goTo, trainArea } from './route';
import { BREATH, Breather, SignListener, STILL } from './signs';
import { SCRAMBLE_HOLD, scrambler, solveAsItIs } from './timer';

/** What the last turn was like, for a moment next to the cube. */
export interface Word {
  grade: Grade | 'stray';
  /** Seconds from the beat, if that matters. */
  off: number | null;
  /** It gave a sticker back. */
  hasSpare: boolean;
  /** Counts them. */
  id: number;
}

export interface HopRun {
  hop: Hop;
  /** The longest run before this one, in seconds. Null if it is the first. */
  best: number | null;
  /** Whose run it is. */
  place: typeof place.value;
  /** The run as it was saved, once it is over. One without a single turn on the beat isn't saved. */
  result: GameRound | null;
  /** The hands are still, so turns tell what to do next. */
  isListening: boolean;
  /** The latest ones, the newest at the end. */
  words: Word[];
  /** The name of the song. */
  song: string | null;
}

export const hopRun = signal<HopRun | null>(null);
/** Counts changes of the run. */
const updates = signal(0);
/** The run for a component that has to redraw with every change of it. */
export function watchHop(): HopRun {
  updates.value;
  return hopRun.value!;
}

const update = () => void updates.value++;
const change = (changes: Partial<HopRun>) => void (hopRun.value = { ...hopRun.value!, ...changes });

const training = register({
  isOpen: () => !!hopRun.value,
  parting: () => '',
  close: endHop,
});

export function startHop(): void {
  batch(() => {
    const parting = replaceOthers(training);
    if (parting) tell(parting);
    trainArea.value = 'game';
    goTo('train');
    begin();
  });
}

export function endHop(): void {
  batch(() => {
    halt();
    closeSound();
    hopRun.value = null;
    update();
  });
}

/** Called when another page takes over. */
export function leaveHop(): void {
  if (hopRun.value?.hop.phase === 'play') tell("Your run isn't saved, because you left the game.");
  endHop();
}

function halt(): void {
  breather.stop();
  signs.stop();
  stopDemo();
}

// What can be seen and heard

let show: IslandShow | null = null;
/** The picture belongs to the screen, which comes and goes. */
export function showOn(next: IslandShow | null): void {
  show = next;
  if (next && hopRun.value) next.begin(hopRun.value.hop);
}

let speakers: AudioContext | null = null;
let music: Music | null = null;
let quiet = 0;
/** How long the last sounds ring, in milliseconds. */
const RING = 3500;

function openSound(): void {
  clearTimeout(quiet);
  music = null;
  if (!settings.value.hopMusic) return;
  try {
    speakers ??= new AudioContext({ latencyHint: 'interactive' });
    void speakers.resume();
    music = new Music(speakers);
  } catch (error) {
    console.warn('No sound', error);
  }
}

/** An open connection to the speakers would keep them awake. */
function restSound(after = 0): void {
  clearTimeout(quiet);
  quiet = window.setTimeout(() => void speakers?.suspend(), after);
}

function closeSound(): void {
  clearTimeout(quiet);
  void speakers?.close();
  speakers = music = null;
}

export function toggleMusic(): void {
  const hopMusic = !settings.value.hopMusic;
  changeSettings({ hopMusic });
  if (hopRun.value?.hop.phase !== 'play') return;
  if (!hopMusic) closeSound();
  else {
    openSound();
    if (hopRun.value.hop.isPaused) restSound();
  }
}

/** Another song, from the next bar on. */
export const nextSong = () => music?.skip();

// A run

let clock = new CubeClock();
let delay = new BeatDelay(0);
let lastWord = 0;
/** So many turns can be seen on the scale at once. */
const WORDS = 12;

function say(grade: Word['grade'], off: number | null = null, hasSpare = false): void {
  change({ words: [...hopRun.value!.words, { grade, off, hasSpare, id: ++lastWord }].slice(-WORDS) });
}

/** What the player hears late, or the cube tells late, is always late by about the same. */
function learn(tile: Tile): void {
  const { hop } = hopRun.value!;
  // Whoever has to hurry is late for another reason.
  if (hop.hadTime(tile)) hop.delay = delay.hear(tile.off);
}

const listener: Listener = {
  hit(tile) {
    show?.hit(tile);
    music?.hit();
    say(tile.grade!, tile.off, tile.hasSpare);
    learn(tile);
  },
  slip(tile, slip) {
    show?.slip(tile);
    music?.slip();
    const isTurn = slip === 'early' || slip === 'late';
    say(slip, isTurn ? tile.off : null);
    if (isTurn) learn(tile);
  },
  stray() {
    if (!hopRun.value!.hop.isPaused) say('stray');
  },
  leg(leg) {
    const { hop } = hopRun.value!;
    const isHome = hop.leg?.round !== leg.round;
    show?.leg(leg, isHome);
    if (isHome) music?.home(hop, leg.round);
  },
  over() {
    show?.over();
    music?.over();
    finish();
  },
};

/** Gets a new run ready. It starts when the player says so. */
function begin(): void {
  halt();
  const hop = new Hop(facelets.value, (from) => scrambler.legs(from), listener);
  hopRun.value = { hop, best: bestScore(hopRounds(games.value)), place: place.value, result: null, isListening: true, words: [], song: null };
  show?.begin(hop);
  if (cube.value && isReceiving(hopReceiver)) {
    stopPretending();
    expectHold(SCRAMBLE_HOLD);
    signs.start();
  }
  update();
}

export function go(): void {
  const run = hopRun.value;
  if (!cube.value || !run || run.hop.phase === 'play') return;
  batch(() => {
    if (run.hop.phase === 'over') begin();
    signs.stop();
    confirmHold(SCRAMBLE_HOLD);
    const { hop } = hopRun.value!;
    clock = new CubeClock();
    delay = new BeatDelay(cube.value!.isDemo ? 0 : settings.value.hopDelay);
    hop.delay = delay.value;
    openSound();
    hop.start();
    update();
  });
}

export function togglePause(): void {
  const hop = hopRun.value?.hop;
  if (hop?.phase !== 'play') return;
  batch(() => {
    if (hop.isPaused) {
      signs.stop();
      clearTimeout(quiet);
      void speakers?.resume();
      music?.goOn();
      hop.goOn();
    } else {
      hop.pause();
      restSound();
      signs.start();
    }
    update();
  });
}

/** Goes on with every frame. */
export function frame(now: number): Hop | null {
  const hop = hopRun.peek()?.hop;
  if (!hop) return null;
  if (hop.phase === 'play' && !hop.isPaused) {
    const { hits, mistakes, version, phase } = hop;
    // The music needs to know that nothing changes any more shortly before it plays.
    batch(() => hop.update(now, (music?.ahead ?? 0) + 0.06));
    if (speakers?.state === 'running') music?.update(hop, now);
    const song = music?.song ?? null;
    if (song !== hopRun.peek()!.song) change({ song });
    if (hits !== hop.hits || mistakes !== hop.mistakes || version !== hop.version || phase !== hop.phase) update();
  }
  return hop;
}

/** How often each kind of turn came up, and how often it went wrong. */
function slipsOf({ legs }: Hop): Record<string, [number, number]> {
  const slips: Record<string, [number, number]> = {};
  for (const tile of legs.flatMap(({ tiles }) => tiles)) {
    if (!tile.grade) continue;
    const [count, wrong] = slips[tile.name] ?? [0, 0];
    slips[tile.name] = [count + 1, wrong + Number(!isHit(tile))];
  }
  return slips;
}

function finish(): void {
  const { hop } = hopRun.value!;
  const seconds = hop.time();
  const result: GameRound = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    score: Math.max(1, Math.round(seconds)),
    streak: hop.longest,
    mistakes: hop.mistakes,
    time: Math.round(seconds * 1000),
    turns: {},
    hop: { hits: hop.hits, solves: hop.solves, bpm: Math.round(hop.tempo.bpmAt(hop.beat())), slips: slipsOf(hop) },
  };
  batch(() => {
    if (hop.hits) void addGame(result);
    if (hop.hits && cube.value && !cube.value.isDemo) changeSettings({ hopDelay: Math.round(delay.value) });
    change({ result: hop.hits ? result : null, isListening: false });
    breather.wait(BREATH);
    restSound(RING);
    update();
  });
}

const breather = new Breather(() => {
  change({ isListening: true });
  signs.start();
});

/** The cube is somewhere in the middle of a solve. */
export function solveIt(): void {
  if (hopRun.value?.hop.phase === 'over' && cube.value && facelets.value !== SOLVED) batch(solveAsItIs);
}

/** Mostly another run, sometimes a solve. */
const BETWEEN: Meaning = { U: 0.5, F: 0.25, B: 0.1, D: 0.05, R: 0.05, L: 0.05 };

const signs = new SignListener(
  (turn) => seenByUser(turn, SCRAMBLE_HOLD, BETWEEN),
  (face, count) => {
    const { hop } = hopRun.value!;
    if (face === 'B' && count === ALL_THE_WAY) endHop();
    else if (count < HALF_WAY) return;
    else if (face === 'U') (hop.phase === 'play' ? togglePause : go)();
    else if (face === 'F') solveIt();
  },
);

// Nobody can play without seeing the way.
document.addEventListener('visibilitychange', () => {
  const hop = hopRun.peek()?.hop;
  if (document.hidden && hop?.phase === 'play' && !hop.isPaused) togglePause();
});

export const hopReceiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    const run = hopRun.value;
    if (!run) return;
    const { hop, isListening } = run;
    batch(() => {
      const isPlaying = hop.phase === 'play';
      hop.turn(turn, clock.at(cubeTime, hostTime ?? performance.now()));
      show?.turned(turn, facelets.value);
      if (isPlaying && !hop.isPaused) learnPicture(turn, SCRAMBLE_HOLD);
      else if (isListening) signs.turn(turn);
      else breather.wait(STILL);
      update();
    });
  },
  moved() {
    const run = hopRun.value;
    if (!run) return;
    const { hop } = run;
    batch(() => {
      // A result can stay, unless it belongs to somebody else.
      if (hop.phase === 'over' && run.place === place.value) {
        signs.stop();
        if (cube.value) breather.wait(STILL);
        return;
      }
      if (hop.phase === 'play') {
        if (cube.value) {
          // The cube has corrected its position, so another way leads on.
          hop.correct(facelets.value);
          show?.show(facelets.value);
          return update();
        }
        if (notice.value) notice.value = "The cube disconnected in the middle of your run, so this one isn't saved. Turn a side to wake it, then connect again.";
      }
      closeSound();
      begin();
    });
  },
  handOver() {
    if (hopRun.value?.hop.phase === 'play') tell("This run isn't saved, because somebody else is playing now.");
    batch(() => {
      closeSound();
      begin();
    });
  },
};
