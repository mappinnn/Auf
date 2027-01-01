import { batch, computed, signal } from '@preact/signals';
import { HOP_RULES, type GameRound } from '../data/records';
import { addGame, changeSettings, games, place, settings } from '../data/store';
import { Hop, isHit, tempoAt, type Grade, type Listener, type Tile } from '../game/hop';
import { bestScore, hopRounds } from '../game/pace';
import { SOLVED_CUBE } from '../game/points';
import { BeatDelay, CubeClock } from '../game/timing';
import { Music, overture } from '../music/music';
import { Setlist } from '../music/setlist';
import { ALL_THE_WAY, HALF_WAY, type Meaning } from '../train/signs';
import type { IslandShow } from '../view/islands/show';
import { confirmHold, cube, expectHold, facelets, hasLeft, isReceiving, learnPicture, seenByUser, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { openGame, registerGame } from './games';
import { tell } from './parts';
import { leaveNow } from './route';
import { BREATH, Breather, SignListener, STILL } from './signs';
import { play } from './sound';
import { areOpen, closeSound, openSpeakers, openStudio, restSpeakers } from './speakers';
import { canSolveNow, SCRAMBLE_HOLD, scrambler, solveAsItIs } from './timer';

/** What the last turn was like, for a moment next to the cube. */
export interface Word {
  grade: Grade | 'stray' | 'cube';
  /** Seconds from the beat, if that matters. */
  off: number | null;
  /** It gave a sticker back, was the last turn of a clean trigger, or nobody could see its letter. */
  extra: 'spare' | 'trigger' | 'blind' | null;
  /** What it has brought. */
  points: number;
  /** Counts them. */
  id: number;
}

export interface HopRun {
  hop: Hop;
  /** The points of the best run before this one. Null if it is the first. */
  best: number | null;
  /** Whose run it is. */
  place: typeof place.value;
  /** The run as it was saved, once it is over. One without a single turn on the beat isn't saved. */
  result: GameRound | null;
  /** The hands are still, so turns tell what to do next. */
  isListening: boolean;
  /** The latest ones, the newest at the end. */
  words: Word[];
  /** The name of the song, and of the one that somebody has asked for. */
  song: string | null;
  coming: string | null;
  /** It has more points than any before. */
  isBest: boolean;
  /** Why the run ended before its time, if the cube was gone. */
  cut: string;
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

const training = registerGame('Turn Tide', () => !!hopRun.value, endHop);

export const startHop = () => openGame(training, begin);

export function endHop(): void {
  batch(() => {
    halt();
    silence();
    hopRun.value = null;
    update();
    leaveNow('games', 'games/turn-tide');
  });
}

/** A run that is under way ends with its result. Everything else goes back to the page of the game. */
export function stopHop(): void {
  const { hop } = hopRun.value!;
  if (hop.phase !== 'play' || !hop.hits) return endHop();
  batch(() => endRun(hop));
}

function endRun(hop: Hop): void {
  // The speakers rest during a break. The song has to end now, or the rest of it would sound in the next run.
  if (hop.isPaused && music) openSpeakers();
  signs.stop();
  hop.stop();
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

let music: Music | null = null;
/** The songs of the next run. */
let setlist: Setlist | null = null;
/** How long the last sounds ring, in milliseconds. */
const RING = 3500;

/** Chooses the first song, and makes its beginning while nobody plays. */
function tuneUp(): void {
  const studio = settings.value.hopMusic ? openStudio() : null;
  setlist = studio && new Setlist();
  if (setlist) studio!.want(overture(setlist));
}

/** The band begins with the run, or joins one that is under way. */
function strikeUp(hop: Hop): void {
  if (!settings.value.hopMusic) return;
  if (!setlist) tuneUp();
  const [studio, speakers] = [openStudio(), openSpeakers()];
  if (!setlist || !studio || !speakers) return;
  music = new Music(speakers, studio, setlist, hop.phase === 'play');
  hop.tempoOf = setlist.tempoOf;
  setlist = null;
}

function silence(): void {
  music = setlist = null;
  closeSound();
}

export function toggleMusic(): void {
  const hopMusic = !settings.value.hopMusic;
  changeSettings({ hopMusic });
  const hop = hopRun.value?.hop;
  if (!hopMusic) {
    silence();
    if (hop) hop.tempoOf = null;
  } else if (hop?.phase !== 'play') tuneUp();
  else {
    strikeUp(hop);
    if (hop.isPaused) restSpeakers();
  }
}

/** Another song, from the next bar on. */
export const nextSong = () => music?.skip(hopRun.value!.hop);

// A run

let clock = new CubeClock();
let delay = new BeatDelay(0);
let lastWord = 0;
/** So many turns can be seen on the scale at once. */
const WORDS = 12;

function say(grade: Word['grade'], { off = null, extra = null, points = 0 }: Partial<Word> = {}): void {
  change({ words: [...hopRun.value!.words, { grade, off, extra, points, id: ++lastWord }].slice(-WORDS) });
}

/** What was special about a right turn. */
function extraOf(tile: Tile): Word['extra'] {
  if (tile.hasSpare) return 'spare';
  if (hopRun.value!.hop.endsTrigger(tile)) return 'trigger';
  return tile.isBlind ? 'blind' : null;
}

/** What the player hears late, or the cube tells late, is always late by about the same. */
function learn(tile: Tile): void {
  const { hop } = hopRun.value!;
  // Whoever has to hurry is late for another reason.
  if (hop.hadTime(tile)) hop.delay = delay.hear(tile.off);
}

const listener: Listener = {
  hit(tile, { points, step }) {
    show?.hit(tile);
    if (step) show?.step(step, tile, hopRun.value!.hop);
    music?.hit();
    say(tile.grade!, { off: tile.off, extra: extraOf(tile), points });
    learn(tile);
  },
  slip(tile, slip) {
    show?.slip(tile);
    music?.slip();
    play('slip', !!music);
    const isTurn = slip === 'early' || slip === 'late';
    say(slip, { off: isTurn ? tile.off : null });
    if (isTurn) learn(tile);
  },
  stray() {
    if (!hopRun.value!.hop.isPaused) say('stray');
  },
  leg(leg, isSolved) {
    const { hop } = hopRun.value!;
    const isHome = hop.leg?.round !== leg.round;
    show?.leg(leg, isHome);
    if (isHome) music?.home(hop);
    if (isSolved) say('cube', { points: SOLVED_CUBE });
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
  hopRun.value = { hop, best: bestScore(hopRounds(games.value)), place: place.value, result: null, isListening: true, words: [], song: null, coming: null, isBest: false, cut: '' };
  show?.begin(hop);
  music = null;
  if (!setlist) tuneUp();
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
    strikeUp(hop);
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
      if (music) openSpeakers();
      music?.goOn();
      hop.goOn();
    } else {
      hop.pause();
      restSpeakers();
      signs.start();
    }
    update();
  });
}

/** What changes on its own while the run goes on. */
function look({ points }: Hop): void {
  const run = hopRun.peek()!;
  const [song, coming] = [music?.song ?? null, music?.coming ?? null];
  if (song !== run.song || coming !== run.coming) change({ song, coming });
  if (run.isBest || run.best === null || points.total <= run.best) return;
  show?.best();
  change({ isBest: true });
}

/** Goes on with every frame. */
export function frame(now: number): Hop | null {
  const hop = hopRun.peek()?.hop;
  if (!hop) return null;
  if (hop.phase === 'play' && !hop.isPaused) {
    const { hits, mistakes, version, phase } = hop;
    // The music needs to know that nothing changes any more shortly before it plays.
    batch(() => hop.update(now, (music?.ahead ?? 0) + 0.06));
    if (areOpen()) music?.update(hop, now);
    look(hop);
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
  const { points } = hop;
  const result: GameRound = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    score: points.total,
    streak: hop.longest,
    mistakes: hop.mistakes,
    time: Math.round(hop.time() * 1000),
    turns: {},
    hop: { hits: hop.hits, solves: hop.solves, bpm: tempoAt(hop.reached?.index ?? 0), slips: slipsOf(hop), perfect: hop.perfect, combo: points.highest, rules: HOP_RULES },
  };
  batch(() => {
    if (hop.hits) void addGame(result);
    if (hop.hits && cube.value && !cube.value.isDemo) changeSettings({ hopDelay: Math.round(delay.value) });
    change({ result: hop.hits ? result : null, isListening: false });
    breather.wait(BREATH);
    restSpeakers(RING);
    tuneUp();
    update();
  });
}

const breather = new Breather(() => {
  change({ isListening: true });
  signs.start();
});

/** Once the cross is done, the rest wouldn't be a whole solve any more. */
export const isSolvable = computed(() => {
  const { phase, leg } = hopRun.value?.hop ?? {};
  return phase === 'over' && !!cube.value && canSolveNow.value && (leg?.kind === 'mix' || leg?.kind === 'cross');
});

/** The cube is well mixed when the run ends, so that a solve can begin. */
export function solveIt(): void {
  if (isSolvable.value) batch(solveAsItIs);
}

/** Mostly another run, sometimes a solve. */
const BETWEEN: Meaning = { U: 0.5, F: 0.25, B: 0.1, D: 0.05, R: 0.05, L: 0.05 };

const signs = new SignListener(
  (turn) => seenByUser(turn, SCRAMBLE_HOLD, BETWEEN),
  (face, count) => {
    const { hop } = hopRun.value!;
    if (face === 'B' && count === ALL_THE_WAY) stopHop();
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
        if (cube.value && run.place === place.value) {
          // The cube has corrected its position, so another way leads on.
          hop.correct(facelets.value);
          show?.show(facelets.value);
          return update();
        }
        // Nobody should lose a run because of the cube or a call. What somebody has reached counts.
        if (hop.hits && run.place === place.value) {
          change({ cut: hasLeft() ? 'You left Auf, so the run ended here.' : 'The cube disconnected, so the run ended here.' });
          return endRun(hop);
        }
      }
      silence();
      begin();
    });
  },
  handOver() {
    if (hopRun.value?.hop.phase === 'play') tell("This run isn't saved, because guest mode was switched on or off.");
    batch(() => {
      silence();
      begin();
    });
  },
};
