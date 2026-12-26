import { FACES, OPPOSITE, type Face } from '../cube/geometry';
import { applyTurn, applyTurns, formatTurn, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import type { Leg as Plan } from './legs';
import { Tempo } from './tempo';

/** Mistakes that somebody can make, one for each sticker of a face. */
export const LIVES = 9;
export const BAR = 4;
/** The three rows of an island take a beat each, and with the last tile before them they fill a bar. */
const CROSSING = 4;
/** At home, there is time for a look at the solved cube. */
const AT_HOME = 8;
/** Beats before the first turn. */
const INTRO = 8;

/** Seconds around the beat. */
export const PERFECT = 0.065;
/** What is further away was turned at the wrong moment. The first islands are patient, later ones less so. */
const goodOf = (index: number) => Math.max(0.11, 0.19 - 0.0035 * index);
/** A right turn that comes even later still counts as made, so nothing has to be made up for. */
const TOO_LATE = 0.12;
/** A half turn begins before its beat and ends after it. */
const HALF_TURN = 0.2;
/** Its second part has to follow within this time. */
const SECOND_PART = 0.7;
/** After a half turn, the hand needs a beat to get back. */
const AFTER_HALF = 1;
/** Seconds before a turn in which nobody has to hurry. */
const ENOUGH_TIME = 0.5;
/** After a mistake, the way goes on this many seconds later. */
const LEAD = 1.25;
/** After a break, the hands have to find the cube again. */
const PAUSE_LEAD = 2;
/** And after a turn in a break. */
const SHORT_LEAD = 0.8;
/** But such turns can't put it off for ever. */
const MOST_DELAY = 8;

/** The first island is this fast, and every other one a little faster. */
const FIRST_BPM = 96;
const MORE_BPM = 2.2;
const MOST_BPM = 190;
/** Turns per second, by the number of islands. It grows slowly at first, so everybody gets into it. */
const paceOf = (index: number) => 0.9 + 0.052 * index + 0.0015 * index ** 2;
/** Beats of a bar on which the turns are, for each number of them. */
const PATTERNS = [[], [0], [0, 2], [0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 2.5, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]];
const MIX_TURNS = 10;

/** What a cube reports. A half turn arrives as two of these. */
export type Way = 1 | 3;
export type Slip = 'early' | 'late' | 'missed' | 'wrong';
export type Grade = 'perfect' | 'good' | Slip;

/** One turn on one beat. */
export interface Tile {
  beat: number;
  /** In seconds since the song began. */
  time: number;
  face: Face;
  /** Null for a half turn, which may go either way. */
  way: Way | null;
  /** The first part of a half turn, and when it came. The cube tells both parts one after the other. */
  begun: { way: Way; time: number } | null;
  /** Nothing had to be turned for a moment before it. */
  isFirst: boolean;
  /** A spare sticker lies on it, for whoever turns it on the beat. */
  hasSpare: boolean;
  /** Such as "R'" or "U2". */
  name: string;
  grade: Grade | null;
  /** Seconds between the turn and the beat, negative if it came too early. */
  off: number;
  hitAt: number;
}

export interface Leg {
  kind: Plan['kind'];
  name: string;
  /** Counts the solves. */
  round: number;
  /** Counts the legs. */
  index: number;
  bpm: number;
  perBar: number;
  /** Seconds around the beat that are good enough. */
  good: number;
  /** The beat of its first turn. */
  start: number;
  tiles: Tile[];
}

export interface Listener {
  hit(tile: Tile): void;
  slip(tile: Tile, slip: Slip): void;
  /** A turn in a break. It costs nothing, but the way is another one now. */
  stray(): void;
  /** A part is done. */
  leg(leg: Leg): void;
  over(): void;
}

export type Solver = (from: Facelets) => Promise<Plan[] | null>;

export const isHit = ({ grade }: Tile): boolean => grade === 'perfect' || grade === 'good';
const isFull = (beat: number) => Math.ceil(beat / BAR - 1e-6) * BAR;

/** How fast a leg is. The tempo and the number of turns both grow, so most turns stay on full beats. */
export function levelOf(index: number): Pick<Leg, 'bpm' | 'perBar' | 'good'> {
  const bpm = Math.min(MOST_BPM, Math.round(FIRST_BPM + MORE_BPM * index));
  return { bpm, perBar: Math.min(8, (paceOf(index) * 60 * BAR) / bpm), good: goodOf(index) };
}

/** Puts turns on beats, from a beat on. */
export function spread(turns: Turn[], from: number, perBar: number): Omit<Tile, 'time'>[] {
  const left = turns.map((turn) => ({ face: turn.face, way: turn.amount === 2 ? null : turn.amount, name: formatTurn(turn) }));
  const tiles: Omit<Tile, 'time'>[] = [];
  let owed = 0;
  for (let bar = Math.floor(from / BAR); left.length; bar++) {
    owed += perBar;
    let count = Math.min(8, Math.max(1, Math.round(owed)));
    owed -= count;
    // Nobody wants a bar with a single turn at the end.
    if (count < BAR && left.length === count + 1) count++;
    for (const slot of PATTERNS[count]) {
      const beat = bar * BAR + slot;
      const last = tiles.at(-1);
      if (beat < from || !left.length || (last && !last.way && beat - last.beat < AFTER_HALF)) continue;
      tiles.push({ ...left.shift()!, beat, begun: null, isFirst: !last, hasSpare: false, grade: null, off: 0, hitAt: 0 });
    }
  }
  return tiles;
}

/** Turns that mix a solved cube well enough. */
export function mixTurns(random: () => number, count = MIX_TURNS): Turn[] {
  const turns: Turn[] = [];
  while (turns.length < count) {
    const face = FACES[Math.floor(random() * 6)];
    const [before, last] = [turns.at(-2)?.face, turns.at(-1)?.face];
    // No side twice, also not with only the opposite one in between.
    if (face === last || (face === before && last === OPPOSITE[face])) continue;
    turns.push({ face, amount: random() < 0.5 ? 1 : 3 });
  }
  return turns;
}

/** Nothing to solve, apart from a top that isn't lined up. That may be left from the turns that started the run. */
const isSolved = (facelets: Facelets) => facelets === SOLVED || ([1, 2, 3] as const).some((amount) => applyTurn(facelets, { face: 'U', amount }) === SOLVED);

/** The turns that these tiles still need. */
const turnsOf = (tiles: Tile[]): Turn[] => tiles.map(({ face, way, begun }) => ({ face, amount: begun?.way ?? way ?? 2 }));

/**
 * A run over the islands. The cube hops one step per beat, and every tile is a turn that has to come right when it
 * lands there. Each island is a part of a solve, a little faster than the one before. After a solve, the cube is mixed
 * and the next one begins, until all stickers are lost.
 */
export class Hop {
  phase: 'ready' | 'play' | 'over' = 'ready';
  lives = LIVES;
  streak = 0;
  longest = 0;
  /** Turns on the beat. */
  hits = 0;
  perfect = 0;
  mistakes = 0;
  solves = 0;
  /** Everything from the first leg on, also what is done. */
  legs: Leg[] = [];
  readonly tempo = new Tempo(FIRST_BPM);
  /** Goes up when tiles have moved. */
  version = 0;
  /** Milliseconds between a turn and the moment when the app hears of it. */
  delay = 0;
  isPaused = false;
  /** How far the right quarter turns were from the beat, in seconds. A half turn takes too long to tell. */
  readonly offs: number[] = [];
  facelets: Facelets;
  private at = 0;
  private startedAt = 0;
  private pausedAt = 0;
  private endedAt = 0;
  private isAsking = false;
  /** Up to this beat, the tempo is already used by the music. */
  private latest = 0;
  /** The last beat on which the way may go on after turns in a break. */
  private limit = 0;

  constructor(
    facelets: Facelets,
    private readonly solve: Solver,
    private readonly listener: Listener,
    private readonly random: () => number = Math.random,
  ) {
    this.facelets = facelets;
  }

  /** Seconds since the first beat, negative before it. */
  time(now = performance.now()): number {
    if (this.phase === 'ready') return 0;
    return ((this.phase === 'over' ? this.endedAt : this.isPaused ? this.pausedAt : now) - this.startedAt) / 1000;
  }

  beat(now = performance.now()): number {
    return this.tempo.beatOf(this.time(now));
  }

  start(now = performance.now(), wait = 0.35): void {
    this.phase = 'play';
    this.startedAt = now + wait * 1000;
    void this.ask(this.facelets);
  }

  pause(now = performance.now()): void {
    if (this.isPaused || this.phase !== 'play') return;
    this.isPaused = true;
    this.pausedAt = now;
  }

  goOn(now = performance.now()): void {
    if (!this.isPaused) return;
    this.isPaused = false;
    this.startedAt += now - this.pausedAt;
    if (this.leg) this.goOnWith(turnsOf(this.leg.tiles.filter(({ grade }) => !grade)), now, PAUSE_LEAD, true);
  }

  /** The part that is being solved, or comes next. */
  get leg(): Leg | undefined {
    return this.legs[this.at];
  }

  /** What to turn next. */
  get next(): Tile | undefined {
    for (let i = this.at; i < this.legs.length; i++) {
      const tile = this.legs[i].tiles.find(({ grade }) => !grade);
      if (tile) return tile;
    }
    return undefined;
  }

  /** Every tile from a beat on, with the leg it belongs to. */
  *tilesFrom(beat: number): Generator<[Tile, Leg]> {
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      if ((leg.tiles.at(-1)?.beat ?? leg.start) < beat) continue;
      for (const tile of leg.tiles) if (tile.beat >= beat) yield [tile, leg];
    }
  }

  /** Whether there was so much time for a turn that its moment tells how late somebody hears and turns. */
  hadTime(tile: Tile): boolean {
    const tiles = this.legs.find((leg) => leg.tiles.includes(tile))?.tiles ?? [];
    return !!tile.way && tile.time - (tiles[tiles.indexOf(tile) - 1]?.time ?? -Infinity) > ENOUGH_TIME;
  }

  // The way

  /** Finds the way from a position, and puts it in place of everything that isn't done. */
  private async ask(from: Facelets): Promise<void> {
    this.isAsking = true;
    const round = this.legs[this.at]?.round ?? this.legs.at(-1)?.round ?? 0;
    // Until then, there is nothing to turn.
    this.legs = this.legs.slice(0, this.at + 1).filter(({ tiles }) => tiles.some(({ grade }) => grade));
    for (const leg of this.legs) leg.tiles = leg.tiles.filter(({ grade }) => grade);
    this.at = this.legs.length;
    this.version++;
    // In the middle of a solve, the last turn of the top still counts.
    const plans = isSolved(from) && !this.legs.length ? await this.solveMixed(from) : await this.solve(from);
    this.isAsking = false;
    if (this.phase !== 'play') return;
    // Somebody has turned in the meantime.
    if (this.facelets !== from) return this.ask(this.facelets);
    if (!plans) return this.finish();
    this.add(plans, round);
    this.place(this.at, Math.max(this.at ? 0 : INTRO, isFull(this.tempo.beatOf(this.time() + LEAD))));
  }

  private async solveMixed(from: Facelets = SOLVED): Promise<Plan[] | null> {
    const turns = mixTurns(this.random);
    const plans = await this.solve(applyTurns(from, turns));
    return plans && [{ kind: 'mix', name: '', turns }, ...plans];
  }

  /** Has the next round ready before it is needed. */
  private async extend(): Promise<void> {
    this.isAsking = true;
    const last = this.legs.at(-1)!;
    const plans = await this.solveMixed();
    this.isAsking = false;
    if (this.phase !== 'play' || !plans || this.legs.at(-1) !== last) return;
    const from = this.legs.length;
    this.add(plans, last.round + 1);
    this.place(from, this.after(last));
  }

  private add(plans: Plan[], round: number): void {
    for (const { kind, name, turns } of plans) {
      const index = (this.legs.at(-1)?.index ?? -1) + 1;
      const level = levelOf(index);
      this.legs.push({ kind, name, round, index, ...level, start: 0, tiles: spread(turns, 0, level.perBar).map((tile) => ({ ...tile, time: 0 })) });
    }
  }

  /** The first beat of the leg after this one. */
  private after(leg: Leg): number {
    const end = leg.tiles.at(-1)?.beat ?? leg.start;
    const isHome = leg === this.legs.findLast(({ round }) => round === leg.round);
    return isFull(end + (isHome ? AT_HOME : CROSSING));
  }

  /** Puts a leg and everything after it on their beats. What is done keeps its place. */
  private place(from: number, start: number, turns?: Turn[]): void {
    const { legs, tempo } = this;
    tempo.forget(this.latest);
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (i < from) {
        // It stays where it is, but its tempo may still lie ahead.
        if (leg.start - BAR > this.latest) tempo.change(leg.start - BAR, leg.bpm);
        continue;
      }
      const isRest = i === from && !!turns;
      const beat = i === from ? start : this.after(legs[i - 1]);
      const done = isRest ? leg.tiles.filter(({ grade }) => grade) : [];
      if (!isRest || !done.length) leg.start = beat;
      // The three beats before the first turn have its tempo already.
      if (!isRest || !done.length) tempo.change(Math.max(this.latest, leg.start - BAR), leg.bpm);
      const rest = spread(turns && isRest ? turns : turnsOf(leg.tiles), beat, leg.perBar);
      leg.tiles = [...done, ...rest.map((tile) => ({ ...tile, time: tempo.timeOf(tile.beat) }))];
    }
    this.putSpares();
    this.version++;
  }

  /** The rest of a leg has changed. It begins anew after a moment, and everything else moves with it. */
  private goOnWith(turns: Turn[], now: number, lead: number, isSlip: boolean): void {
    const leg = this.legs[this.at];
    const soon = this.tempo.beatOf(this.time(now) + lead);
    // Every second beat is good enough to begin on.
    const planned = leg.tiles.find(({ grade }) => !grade)?.beat ?? leg.start;
    let start = Math.ceil(soon / 2) * 2;
    if (isSlip) this.limit = start + MOST_DELAY;
    else start = Math.min(Math.max(start, planned), Math.max(this.limit, planned));
    if (turns.length) this.place(this.at, start, turns);
    else {
      leg.tiles = leg.tiles.filter(({ grade }) => grade);
      this.version++;
      this.finishLeg();
      if (this.legs[this.at]) this.place(this.at, Math.max(isFull(soon), this.at ? this.after(this.legs[this.at - 1]) : 0));
    }
  }

  /** As long as stickers are lost, a spare one lies on the last turn of every part. */
  private putSpares(): void {
    for (const { tiles } of this.legs.slice(this.at)) tiles.forEach((tile, i) => !tile.grade && (tile.hasSpare = this.lives < LIVES && i === tiles.length - 1));
  }

  // Turns

  /** Until when a turn still belongs to a tile. */
  private deadline(tile: Tile): number {
    const { tiles, good } = this.legs[this.at];
    const next = tiles[tiles.indexOf(tile) + 1]?.time ?? Infinity;
    if (tile.begun) return Math.min(tile.begun.time + SECOND_PART, next);
    return tile.time + Math.min(good + TOO_LATE, (next - tile.time) / 2);
  }

  turn(turn: Turn, now = performance.now()): void {
    this.facelets = applyTurn(this.facelets, turn);
    if (this.phase !== 'play') return;
    const tile = this.next;
    // The way isn't there yet, or it is just being worked out anew.
    if (!tile) return;
    const time = this.time(now) - this.delay / 1000;
    const off = time - tile.time;
    const leg = this.legs[this.at];
    const { good } = leg;
    const rest = turnsOf(leg.tiles.filter(({ grade }) => !grade));
    const back: Turn = { face: turn.face, amount: (4 - turn.amount) as Turn['amount'] };
    if (this.isPaused || (tile.isFirst && !tile.begun && off < -good - (tile.way ? TOO_LATE : HALF_TURN))) {
      this.goOnWith(simplify([back, ...rest]), this.isPaused ? this.pausedAt : now, SHORT_LEAD, false);
      return this.listener.stray();
    }
    const way = tile.way ?? tile.begun?.way;
    if (turn.face !== tile.face || (way && turn.amount !== way)) {
      this.fail(tile, 'wrong', time);
      if (this.phase === 'play') this.goOnWith(simplify([back, ...rest]), now, LEAD, true);
      return;
    }
    if (!tile.way && !tile.begun) {
      tile.begun = { way: turn.amount as Way, time };
      return;
    }
    if (tile.begun) {
      // A half turn is one movement. It is right if the beat falls into it, or close to it.
      const from = tile.begun.time - tile.time;
      tile.off = from <= 0 && off >= 0 ? 0 : from > 0 ? from : off;
    } else {
      tile.off = off;
      this.offs.push(off);
    }
    const far = Math.abs(tile.off);
    if (far > good) this.fail(tile, tile.off < 0 ? 'early' : 'late', time);
    else {
      Object.assign(tile, { grade: far <= PERFECT ? 'perfect' : 'good', hitAt: time });
      this.hits++;
      if (far <= PERFECT) this.perfect++;
      this.longest = Math.max(this.longest, ++this.streak);
      if (tile.hasSpare) this.lives++;
      this.listener.hit(tile);
      this.putSpares();
    }
    if (this.phase === 'play' && leg.tiles.every(({ grade }) => grade)) this.finishLeg();
  }

  private fail(tile: Tile, slip: Slip, time: number): void {
    Object.assign(tile, { grade: slip, hitAt: time });
    this.streak = 0;
    this.mistakes++;
    this.lives--;
    this.putSpares();
    this.listener.slip(tile, slip);
    if (this.lives <= 0) this.finish(time);
  }

  private finishLeg(): void {
    const leg = this.legs[this.at++];
    if (this.legs[this.at]?.round !== leg.round) this.solves++;
    this.limit = 0;
    this.listener.leg(leg);
  }

  private finish(time = this.time()): void {
    this.endedAt = this.startedAt + time * 1000;
    this.phase = 'over';
    this.listener.over();
  }

  /** The cube has corrected its position, so the way has to be found again. */
  correct(facelets: Facelets): void {
    this.facelets = facelets;
    if (this.phase === 'play' && !this.isAsking) void this.ask(facelets);
  }

  /**
   * Goes on with the time.
   *
   * @param ahead seconds for which the music is planned already
   */
  update(now = performance.now(), ahead = 0.2): void {
    if (this.phase !== 'play' || this.isPaused) return;
    const time = this.time(now);
    this.latest = Math.max(this.latest, this.tempo.beatOf(time + ahead));
    const tile = this.next;
    if (tile && time - this.delay / 1000 > this.deadline(tile)) {
      const rest = turnsOf(this.legs[this.at].tiles.filter(({ grade }) => !grade));
      this.fail(tile, 'missed', time);
      if (this.phase === 'play') this.goOnWith(rest, now, LEAD, true);
    }
    if (!this.isAsking && this.legs.length && this.at >= this.legs.length - 3) void this.extend();
  }
}
