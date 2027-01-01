import { batch, computed, signal } from '@preact/signals';
import { crossOf, type AlgCase } from '../algs/library';
import type { Hold } from '../cube/geometry';
import { applyTurn, SOLVED, type Facelets, type Turn } from '../cube/model';
import { isApart } from '../cube/pieces';
import { algsOf, attemptsByCase, chosenAlg } from '../data/cases';
import type { GameRound, RushSet } from '../data/records';
import { addGame, games, place, settings } from '../data/store';
import { casesOf, FEWEST, knownCases, rushPool } from '../game/cases';
import { bestScore, rushRounds } from '../game/pace';
import { OVERTIME, Rush } from '../game/rush';
import type { DrillResult } from '../train/drill';
import { trainingHold } from '../train/hold';
import { randomTarget, type TopTurns } from '../train/setup';
import { ALL_THE_WAY, HALF_WAY, type Meaning } from '../train/signs';
import { chooseNext } from './caseChoices';
import { cube, highlight, isReceiving, lookAt, lost, noteLost, pretend, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { Hands } from './hands';
import { openGame, registerGame } from './games';
import { tell } from './parts';
import { closeSong, endSong, raceSong, slipSong, startSong, tuneUp } from './raceMusic';
import { leaveNow } from './route';
import { scenery, showState } from './scenery';
import { BREATH, Breather, SignListener, STILL } from './signs';
import { play } from './sound';
import { closeWindows, showCase, shownCase, shownRound } from './windows';

export interface RushRun {
  round: Rush;
  set: RushSet;
  /** Only cases come up that the user knows. */
  isKnown: boolean;
  /** The best score of its kind before this round. Null if it is the first. */
  best: number | null;
  /** Whose round it is. */
  place: typeof place.value;
  /** What the countdown says. Null if there is none. */
  countdown: number | null;
  /** What went wrong with the last try, until the next turn. */
  note: string;
  /** The round as it was saved, once it is over. One without a solved case isn't saved. */
  result: GameRound | null;
  /** The hands are still, so turns tell what to do next. */
  isListening: boolean;
}

export const rushRun = signal<RushRun | null>(null);
/** Counts changes of the round. */
const updates = signal(0);
/** The game for a component that has to redraw with every change of it. */
export function watchRush(): RushRun {
  updates.value;
  return rushRun.value!;
}

/** The case that the last turn has solved. */
let solved: DrillResult | null = null;
function takeSolved(): DrillResult | null {
  const result = solved;
  solved = null;
  return result;
}
const hands = new Hands({ onDone: (result) => void (solved = result) });
export const { drill } = hands;
/** How the current case looks at its start. */
let start: Facelets = SOLVED;
/** How the cube is held at the start of every case of this round. */
let hold: Hold;

/** Which cases can come up, and which of them the user has solved before. */
export const rushCases = computed(() => {
  const all = casesOf(settings.value.rush);
  const known = knownCases(all, games.value, attemptsByCase.value);
  // With hardly any known cases, there would be nothing left to find.
  const canChoose = known.length >= FEWEST && known.length < all.length;
  const isKnown = canChoose && settings.value.rushKnown;
  return { all, known, canChoose, isKnown, chosen: isKnown ? known : all };
});

/** A solved case is worth as much as so many turns in the other game. */
export const POINTS = 8;
/** With so many cases in a row, the tunnel is at its height. */
const FULL_STREAK = 9;

function update(): void {
  updates.value++;
  const run = rushRun.value;
  if (!run) return;
  const { round, countdown } = run;
  showState({
    phase: countdown === null ? round.phase : 'play',
    heat: 0.15 + round.streak / FULL_STREAK,
    points: round.score * POINTS,
    isOff: drill.phase === 'case' && drill.revealed,
    isAway: countdown !== null,
  });
}

const change = (changes: Partial<RushRun>) => void (rushRun.value = { ...rushRun.value!, ...changes });

const training = registerGame('Case Rush', () => !!rushRun.value, endRush);

export const startRush = () => openGame(training, begin);

export function endRush(): void {
  batch(() => {
    halt();
    closeSong();
    rushRun.value = null;
    update();
    leaveNow('games', 'games/case-rush');
  });
}

/** Called when another page takes over. */
export function leaveRush(): void {
  if (rushRun.value?.round.phase === 'play') tell("Your round isn't saved, because you left the game.");
  lost.value = '';
  endRush();
  stopPretending();
}

let endTimer = 0;
let judgeTimer = 0;
/** For the countdown and the moment between two cases. */
let nextTimer = 0;

function halt(): void {
  clearTimeout(endTimer);
  clearTimeout(judgeTimer);
  clearTimeout(nextTimer);
  nextTimer = 0;
  breather.stop();
  signs.stop();
  stopDemo();
  highlight(null);
  drill.stop();
}

/** A round with the chosen cases. */
function newRound(): Pick<RushRun, 'round' | 'set' | 'isKnown' | 'best'> {
  const { rush: set } = settings.value;
  const { chosen, isKnown } = rushCases.value;
  const earlier = rushRounds(games.value, set);
  return { round: new Rush(rushPool(chosen, earlier, attemptsByCase.value)), set, isKnown, best: bestScore(rushRounds(games.value, set, isKnown)) };
}

/** Gets a new round ready. */
function begin(): void {
  halt();
  hold = trainingHold(settings.value.cross);
  rushRun.value = { ...newRound(), place: place.value, countdown: null, note: '', result: null, isListening: true };
  if (cube.value && isReceiving(rushReceiver)) {
    drill.hold = hold;
    // The cube may have been put down since the last round.
    drill.grip = null;
    pretend(SOLVED, hold);
    signs.start();
  }
  tuneUp();
  update();
}

const COUNTDOWN = 3;
const COUNT = 700;

/** Counts down to the first case, because the clock runs as soon as it is there. */
export function go(): void {
  const run = rushRun.value;
  if (!cube.value || !run || run.countdown !== null || run.round.phase === 'play') return;
  batch(() => {
    if (run.round.phase === 'over') begin();
    signs.stop();
    lost.value = '';
    closeWindows();
    count(COUNTDOWN);
  });
}

function count(left: number): void {
  batch(() => {
    if (left) {
      change({ countdown: left });
      play('count');
      nextTimer = window.setTimeout(count, COUNT, left - 1);
    } else {
      nextTimer = 0;
      change({ countdown: null });
      const { round } = rushRun.value!;
      round.start(performance.now());
      play('go', !!raceSong.value);
      startSong({ left: () => round.left(performance.now()), isOpen: isTurning });
      watchTime();
      present();
    }
    update();
  });
}

const taskFor = (item: AlgCase) => ({ item, alg: chosenAlg(item), known: algsOf(item), showAlg: false, isRetry: false });

/** The current case comes up from any side, like in a solve. */
function present(): void {
  const item = rushRun.value!.round.current!;
  start = randomTarget(item, chosenAlg(item), hold, Math.floor(Math.random() * 4) as TopTurns);
  lookAt(item, hold);
  hands.show(taskFor(item), start, hold);
  scenery?.arrive();
}

/** After the last turn of a case, its cube stays for so many milliseconds. */
const SWAP = 170;
/** Whoever also lines up the top does it right away. Nobody finds the next case that quickly. */
const TAIL = 300;
/** Quarter turns of the top that still belong to the last case, and until when. */
let tail = { left: 0, until: 0 };

function swap(): void {
  nextTimer = window.setTimeout(() => {
    nextTimer = 0;
    batch(() => {
      present();
      update();
    });
  }, SWAP);
}

/** How often the top still has to be turned until the cube is done. */
function lineUp({ facelets, hold }: typeof drill): number {
  return [1, 2, 3].find((amount) => applyTurn(facelets, { face: hold.up, amount } as Turn) === SOLVED) ?? 0;
}

function isTail(turn: Turn): boolean {
  const now = performance.now();
  const isTop = drill.seen(turn).face === 'U';
  // Between two cases, nobody can have seen the next one yet.
  const isPart = nextTimer !== 0 || (tail.left !== 0 && isTop && now <= tail.until);
  if (!isPart) tail.left = 0;
  else if (isTop && tail.left) tail = { left: (tail.left + 4 - turn.amount) % 4, until: now + TAIL };
  return isPart;
}

function finishCase(result: DrillResult): void {
  const { round } = rushRun.value!;
  const isHelped = result.outcome === 'helped';
  tail = { left: lineUp(drill), until: performance.now() + SWAP + TAIL };
  const answer = round.solve(performance.now(), isHelped, result);
  if (answer === 'helped') change({ note: "Solved with help, so this one doesn't count." });
  else scenery?.full();
  goOn();
}

/** The next case is up, or the round is over. */
function goOn(): void {
  if (rushRun.value!.round.phase === 'over') return finish();
  watchTime();
  swap();
}

export function skip(): void {
  const run = rushRun.value;
  if (!run || drill.phase !== 'case') return;
  batch(() => {
    drill.stop();
    run.round.skip(performance.now());
    scenery?.miss();
    change({ note: '' });
    goOn();
    update();
  });
}

export function reveal(): void {
  drill.reveal();
  if (drill.isLost) putBack();
  // The extra seconds are only for somebody who still turns from memory.
  if (rushRun.value!.round.isOvertime(performance.now())) return checkTime();
  update();
}

/** So far from its start, the algorithm on the screen wouldn't solve the case any more, and the way back is too long. */
function putBack(): void {
  hands.show(taskFor(rushRun.value!.round.current!), start, hold);
  drill.reveal();
  change({ note: 'Here is the case from its start again.' });
}

/** The same case from its beginning, because the last try went wrong. */
export function restart(note = ''): void {
  const run = rushRun.value;
  if (!run || drill.phase !== 'case' || !drill.started) return;
  batch(() => {
    const { round } = run;
    const wasRevealed = drill.revealed;
    round.miss();
    scenery?.miss();
    slipSong();
    play('broken', !!raceSong.value);
    change({ note });
    if (round.check(performance.now())) return finish();
    hands.show(taskFor(round.current!), start, hold);
    if (wasRevealed) drill.reveal();
    update();
  });
}

/** After this pause, a finished algorithm that didn't solve the case won't do it any more. */
const PAUSE = 450;
/** The same for turns that the app can't make sense of. */
const LONG_PAUSE = 1500;

const TOP_FIRST = ['', 'U', 'U2', "U'"];

/** Nobody has to tell the app that a try went wrong. It notices when the hands stop. */
function judge(isLong = false): void {
  if (drill.phase !== 'case' || !drill.started) return;
  const { rightTop, revealed } = drill;
  // There are many ways to solve a pair, also in several steps and with a look in between, so it never starts over by itself.
  const isPair = rushRun.value!.round.current!.stage === 'f2l';
  if (isPair && isLong) {
    // Many algorithms take another pair out for a moment.
    if (!revealed && drill.isAstray && isApart(drill.facelets, crossOf(hold))) change({ note: 'Something else came apart. Turn back, or start again with D4.' });
    return;
  }
  if (rightTop !== null && !revealed && !isPair) return restart(`Right algorithm, wrong angle. Start again ${rightTop ? `with ${TOP_FIRST[rightTop]} first` : 'without turning the top first'}.`);
  if (isLong) {
    if ((drill.shouldBeSolved || drill.isAstray) && !revealed) restart("That didn't solve it, so here it is again.");
  } else judgeTimer = window.setTimeout(judge, LONG_PAUSE - PAUSE, true);
}

/** Ends the round when its time is up, even if nobody turns any more. */
function watchTime(): void {
  clearTimeout(endTimer);
  const { round } = rushRun.value!;
  const now = performance.now();
  endTimer = window.setTimeout(checkTime, round.isOvertime(now) ? OVERTIME : round.left(now));
}

/** Whoever is in the middle of a case may finish it. */
const isTurning = () => drill.phase === 'case' && drill.started && !drill.revealed;

function checkTime(): void {
  const { round } = rushRun.value!;
  batch(() => {
    if (round.check(performance.now(), isTurning())) finish();
    else {
      watchTime();
      update();
    }
  });
}

function finish(): void {
  const { round, set, isKnown } = rushRun.value!;
  halt();
  endSong();
  // A song has an end of its own.
  if (!raceSong.value) play('over');
  const { score, longest, mistakes, length, times, missed, tries } = round;
  const result: GameRound = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    score,
    streak: longest,
    mistakes,
    time: Math.round(length),
    turns: {},
    rush: { set, ...(isKnown && { known: true as const }), cases: Object.fromEntries(Object.entries(times).map(([id, [count, total]]) => [id, [count, Math.round(total)]])), missed, tries },
  };
  batch(() => {
    if (score) void addGame(result);
    change({ result: score ? result : null, note: '', isListening: false });
    breather.wait(BREATH);
    update();
  });
}

const breather = new Breather(() => {
  change({ isListening: true });
  signs.start();
});

/** Opens the details of the round that has just ended, and closes them again. */
export function toggleDetails(): void {
  shownRound.value = shownRound.value ? '' : (rushRun.value?.result?.id ?? '');
}

/** Before and after a round, the user mostly wants to play. */
const BETWEEN: Meaning = { U: 0.62, F: 0.14, B: 0.12, D: 0.04, R: 0.04, L: 0.04 };

const signs = new SignListener(
  (turn) => drill.seen(turn, BETWEEN).face,
  (face, count) => {
    const isEnd = face === 'B' && count === ALL_THE_WAY;
    if (face === 'U' && count >= HALF_WAY) go();
    else if ((face === 'F' && count === HALF_WAY && rushRun.value!.round.phase === 'over') || (isEnd && (shownRound.value || shownCase.value))) {
      // The window of a case is in front of the round.
      if (shownCase.value) showCase('');
      else toggleDetails();
      // The same layer once more is a new command.
      signs.start();
    } else if (isEnd) endRush();
    else if (face === 'F' && count === HALF_WAY) {
      chooseNext();
      signs.start();
    }
  },
);

// The colour of the cross can change in another tab. A round that is under way keeps its own.
computed(() => settings.value.cross).subscribe(() => {
  const run = rushRun.peek();
  if (run?.round.phase === 'ready' && run.countdown === null) batch(begin);
});

// The start screen lets the player choose other cases.
computed(() => [settings.value.rush, settings.value.rushKnown].join()).subscribe(() => {
  const run = rushRun.peek();
  if (run?.round.phase === 'ready' && run.countdown === null) batch(() => (change(newRound()), update()));
});

export const rushReceiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    const run = rushRun.value;
    if (!run) return;
    batch(() => {
      const { round, countdown, isListening } = run;
      if (round.phase !== 'play') {
        if (countdown !== null) return;
        if (isListening) signs.turn(turn);
        else breather.wait(STILL);
        return;
      }
      if (signs.isEcho(turn) || isTail(turn)) return;
      clearTimeout(judgeTimer);
      if (run.note) change({ note: '' });
      const { hold: before, revealed: wasRevealed } = drill;
      hands.turn(turn, cubeTime, hostTime);
      round.begin(performance.now());
      if (drill.lastTurn) scenery?.hit(drill.lastTurn.face);
      const result = takeSolved();
      const { wantsSkip, wantsAgain } = drill;
      if (result) finishCase(result);
      else if (wantsSkip || wantsAgain) {
        if (wantsSkip) skip();
        else restart();
        signs.follow(turn);
      } else if (!wasRevealed && drill.revealed && drill.isLost) {
        putBack();
        signs.follow(turn);
      } else {
        hands.turnPicture(before);
        judgeTimer = window.setTimeout(judge, PAUSE);
      }
      update();
    });
  },
  rotated(rotation, at) {
    if (hands.rotated(rotation, at)) update();
  },
  moved() {
    const run = rushRun.value;
    if (!run) return;
    batch(() => {
      const isOver = run.round.phase === 'over';
      // A result can stay, unless it belongs to somebody else.
      if (isOver && run.place === place.value) {
        signs.stop();
        if (cube.value) breather.wait(STILL);
        return;
      }
      if (cube.value && run.countdown !== null) return;
      if (run.round.phase === 'play') {
        // The cases are only on the screen, so it doesn't matter how the real cube looks.
        if (cube.value) return;
        noteLost('round');
      }
      begin();
    });
  },
  handOver() {
    if (rushRun.value?.round.phase === 'play') tell("This round isn't saved, because guest mode was switched on or off.");
    batch(begin);
  },
};

