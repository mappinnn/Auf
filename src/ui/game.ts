import { batch, signal } from '@preact/signals';
import type { GameRound } from '../data/records';
import { addGame, games, place } from '../data/store';
import { bestScore, slowTurns, tunnelRounds } from '../game/pace';
import { Round } from '../game/round';
import { ALL_THE_WAY, HALF_WAY, type Meaning } from '../train/signs';
import { register, replaceOthers } from './asides';
import { confirmHold, cube, expectHold, isReceiving, learnPicture, notice, seenByUser, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { tell } from './parts';
import { closeSong, endSong, raceSong, slipSong, startSong, tuneUp } from './raceMusic';
import { goTo, leaveNow } from './route';
import { scenery, showState } from './scenery';
import { BREATH, Breather, SignListener, STILL } from './signs';
import { play } from './sound';
import { canSolveNow, SCRAMBLE_HOLD, solveAsItIs } from './timer';

/** With so many right turns in a row, the tunnel is at its height. */
const FULL_STREAK = 30;

export interface GameRun {
  round: Round;
  /** The best score before this round. Null if it is the first. */
  best: number | null;
  /** Whose round it is. */
  place: typeof place.value;
  /** The round as it was saved, once it is over. */
  result: GameRound | null;
  /** The hands are still, so turns tell what to do next. */
  isListening: boolean;
}

export const gameRun = signal<GameRun | null>(null);
/** Counts changes of the round. */
const updates = signal(0);
/** The game for a component that has to redraw with every change of it. */
export function watchGame(): GameRun {
  updates.value;
  return gameRun.value!;
}

function update(): void {
  updates.value++;
  const round = gameRun.value?.round;
  if (round) showState({ phase: round.phase, heat: round.streak / FULL_STREAK, points: round.score, isOff: round.isOff });
}

const training = register({
  isGame: true,
  isOpen: () => !!gameRun.value,
  name: () => 'Scramble Tunnel',
  parting: () => '',
  close: endGame,
});

export function startGame(): void {
  batch(() => {
    const parting = replaceOthers(training);
    if (parting) tell(parting);
    goTo('games/now');
    begin();
  });
}

export function endGame(): void {
  batch(() => {
    halt();
    closeSong();
    gameRun.value = null;
    update();
    leaveNow('games', 'games/scramble-tunnel');
  });
}

/** Called when another page takes over. */
export function leaveGame(): void {
  if (gameRun.value?.round.phase === 'play') tell("Your round isn't saved, because you left the game.");
  endGame();
}

let endTimer = 0;

function halt(): void {
  clearTimeout(endTimer);
  breather.stop();
  signs.stop();
  stopDemo();
}

/** Gets a new round ready, which starts with its first turn. */
function begin(): void {
  halt();
  const slow = slowTurns(tunnelRounds(games.value)).map(({ turn }) => turn);
  gameRun.value = { round: new Round(new Set(slow)), best: bestScore(tunnelRounds(games.value)), place: place.value, result: null, isListening: true };
  if (cube.value && isReceiving(gameReceiver)) {
    stopPretending();
    expectHold(SCRAMBLE_HOLD);
    signs.start();
  }
  tuneUp();
  update();
}

export function again(): void {
  if (gameRun.value?.result) batch(begin);
}

/** After a few turns only, the cube isn't mixed yet. */
export function solveScramble(): void {
  if (gameRun.value?.result && cube.value && canSolveNow.value) batch(solveAsItIs);
}

/** Ends the round when its time is up, even if the page can't be seen and nothing is drawn. */
function watchTime(): void {
  clearTimeout(endTimer);
  endTimer = window.setTimeout(finish, gameRun.value!.round.left(performance.now()));
}

function finish(): void {
  const run = gameRun.value!;
  const { round } = run;
  if (!round.check(performance.now())) return watchTime();
  clearTimeout(endTimer);
  endSong();
  // A song has an end of its own.
  if (!raceSong.value) play('over');
  const result: GameRound = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    score: round.score,
    streak: round.longest,
    mistakes: round.mistakes,
    time: Math.round(round.length),
    turns: Object.fromEntries(Object.entries(round.times).map(([turn, [count, total]]) => [turn, [count, Math.round(total)]])),
  };
  batch(() => {
    void addGame(result);
    gameRun.value = { ...run, result, isListening: false };
    breather.wait(BREATH);
    update();
  });
}

const breather = new Breather(() => {
  gameRun.value = { ...gameRun.value!, isListening: true };
  signs.start();
});

/** Mostly another round, sometimes a solve. */
const AFTER_A_ROUND: Meaning = { U: 0.5, F: 0.25, B: 0.1, D: 0.05, R: 0.05, L: 0.05 };

const signs = new SignListener(
  (turn) => seenByUser(turn, SCRAMBLE_HOLD, AFTER_A_ROUND),
  (face, count) => {
    if (face === 'B' && count === ALL_THE_WAY) endGame();
    else if (count < HALF_WAY) return;
    else if (face === 'U') again();
    else if (face === 'F') solveScramble();
  },
);

export const gameReceiver: TurnReceiver = {
  turn(turn, _cubeTime, hostTime) {
    const run = gameRun.value;
    if (!run) return;
    const { round } = run;
    batch(() => {
      if (run.result) {
        if (run.isListening) signs.turn(turn);
        else breather.wait(STILL);
        return;
      }
      const isStart = round.phase === 'ready';
      const answer = round.turn(turn, hostTime ?? performance.now());
      if (!answer) {
        if (round.phase === 'over') finish();
        else signs.turn(turn);
        return;
      }
      if (isStart) {
        signs.stop();
        confirmHold(SCRAMBLE_HOLD);
        startSong({ left: () => round.left(performance.now()), isOpen: () => false });
      }
      if (isStart || answer === 'full') watchTime();
      if (answer === 'right' || answer === 'full') {
        learnPicture(turn, SCRAMBLE_HOLD);
        scenery?.hit(turn.face);
      }
      if (answer === 'full') {
        confirmHold(SCRAMBLE_HOLD);
        scenery?.full();
      }
      if (answer === 'wrong') {
        scenery?.miss();
        slipSong();
        play('broken', !!raceSong.value);
      }
      update();
    });
  },
  moved() {
    const run = gameRun.value;
    if (!run) return;
    batch(() => {
      // A result can stay, unless it belongs to somebody else.
      if (run.result && run.place === place.value) {
        signs.stop();
        if (cube.value) breather.wait(STILL);
        return;
      }
      if (run.round.phase === 'play') {
        if (cube.value) {
          // The cube has corrected its position. The next turns stay the same.
          run.round.forgive();
          return update();
        }
        if (notice.value) notice.value = "The cube disconnected in the middle of your round, so this one isn't saved. Turn a side to wake it, then connect again.";
      }
      begin();
    });
  },
  handOver() {
    if (gameRun.value?.round.phase === 'play') tell("This round isn't saved, because somebody else is playing now.");
    batch(begin);
  },
};
