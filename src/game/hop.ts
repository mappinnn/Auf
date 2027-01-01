import { FACES, OPPOSITE, type Face } from '../cube/geometry';
import { applyTurn, applyTurns, formatTurn, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { tidy, type Leg as Plan } from './legs';
import { Points, type Gain } from './points';
import { Tempo } from './tempo';
import { blindIn, tideOf, triggerFor, triggersIn, type Tide } from './tides';

/** Mistakes that somebody can make, one for each sticker of a face. */
export const LIVES = 9;
export const BAR = 4;
/** The three rows of an island take a beat each, and with the last tile before them they fill a bar. */
const CROSSING = 4;
/** At home, there is time for a look at the solved cube. A fast song needs more beats for its end. */
const homeOf = (bpm: number) => (bpm > 120 ? 12 : 8);
/** Beats before the first turn. */
export const INTRO = 8;

/** Seconds around the beat. */
export const PERFECT = 0.065;
/** What is further away was turned at the wrong moment. The first islands are patient, later ones less so. */
const goodOf = (index: number) => Math.max(0.1, 0.18 - 0.004 * index);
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

/** So many right turns in a row bring a lost sticker back. */
export const ROW = 15;

/** The first island is this fast, and every other one a little faster. */
const FIRST_BPM = 96;
const MORE_BPM = 2.6;
const MOST_BPM = 190;
/** Turns per second, by the number of islands. A solve has eight of them. */
const paceOf = (index: number) => 1.1 + 0.09 * index + 0.0025 * index ** 2;
/** Beats of a bar on which the turns are, for each number of them. */
const PATTERNS = [[], [0], [0, 2], [0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 2.5, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]];
const MOST_PER_BAR = PATTERNS.length - 1;
/** With so many turns in a bar, all of them are as quick as a trigger. */
const DENSE = 7;
/** Beats between the turns of a trigger, and seconds that they need at least. They get shorter from island to island. */
const HALF_BEAT = 0.5;
const quickOf = (index: number) => Math.max(0.15, 0.23 - 0.004 * index);
/** Beats for which a tile has to be in sight before it can go dark. */
const IN_SIGHT = 4;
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
  /** Its place in a trigger, beginning with 0. Null for a turn of its own. */
  trigger: number | null;
  /** Its letter goes dark before the cube lands. */
  isBlind: boolean;
  /** Whoever has made no mistake until there gets a sticker back. */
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
  /** Turns per second. */
  pace: number;
  /** Seconds around the beat that are good enough. */
  good: number;
  /** The beat of its first turn. */
  start: number;
  /** The beat on which its tempo begins. */
  from: number;
  tiles: Tile[];
  tide: Tide;
  /** Triggers in it, at most. */
  triggers: number;
  /** The blind tiles, by the number of turns after them. */
  blind: Set<number>;
}

export interface Listener {
  hit(tile: Tile, gain: Gain): void;
  slip(tile: Tile, slip: Slip): void;
  /** A turn in a break. It costs nothing, but the way is another one now. */
  stray(): void;
  /** A part is done, and maybe the cube is solved with it. */
  leg(leg: Leg, isSolved: boolean): void;
  over(): void;
}

export type Solver = (from: Facelets) => Promise<Plan[] | null>;

/** Beats per minute for a leg. `first` is the index of the first leg of its solve. */
export type TempoOf = (leg: { round: number; index: number; first: number }) => number;

export const isHit = ({ grade }: Tile): boolean => grade === 'perfect' || grade === 'good';
const isFull = (beat: number) => Math.ceil(beat / BAR - 1e-6) * BAR;

/** The tempo without a song. It grows together with the number of turns, so most turns stay on full beats. */
export const tempoAt = (index: number): number => Math.min(MOST_BPM, Math.round(FIRST_BPM + MORE_BPM * index));

/** With any slower tempo, not all turns of a leg would find a place in its bars. */
export const leastTempo = (index: number): number => Math.min(MOST_BPM, (paceOf(index) * 60 * BAR) / MOST_PER_BAR);

/** How fast a leg is. The turns per second are the same with every tempo. */
export function levelOf(index: number, bpm = tempoAt(index)): Pick<Leg, 'bpm' | 'perBar' | 'pace' | 'good'> {
  const perBar = Math.min(MOST_PER_BAR, (paceOf(index) * 60 * BAR) / bpm);
  return { bpm, perBar, pace: (perBar * bpm) / 60 / BAR, good: goodOf(index) };
}

type Place = Omit<Tile, 'time'>;

/**
 * Beats of a bar for the next turns, if there is a trigger among them. It begins on a full beat and leaves the hands half
 * a beat to get ready for the next one. Everything counts in half beats.
 *
 * @param count how many turns the bar should have
 * @param busy half beats at its beginning that are taken
 */
function slotsWith(triggers: Map<number, number>, turns: Turn[], from: number, count: number, busy: number): number[] {
  const parts: { long: number; room: number; least: number }[] = [];
  let taken = 0;
  while (taken < count && from + taken < turns.length) {
    const long = triggers.get(from + taken) ?? 1;
    // A trigger stays in one piece, so it rather waits for the next bar.
    if (long > 1 && taken && taken + long > count) break;
    parts.push(long > 1 ? { long, room: 4, least: 4 } : { long, room: 2, least: turns[from + taken].amount === 2 ? 2 : 1 });
    taken += long;
  }
  const isFull = () => busy + parts.reduce((sum, { room }) => sum + room, 0) > 2 * BAR;
  // Single turns move together, the last ones first.
  for (const part of [...parts].reverse()) if (isFull()) part.room = part.least;
  while (isFull()) parts.pop();
  let at = busy;
  return parts.flatMap(({ long, room }) => {
    const slots = Array.from({ length: long }, (_, i) => (at + i) * HALF_BEAT);
    at += room;
    return slots;
  });
}

/** Puts turns on beats, from a beat on. */
export function spread(turns: Turn[], from: number, perBar: number, { triggers: most = 0, tide = tideOf(0) }: Partial<Pick<Leg, 'triggers' | 'tide'>> = {}): Place[] {
  const triggers = triggersIn(turns, { ...tide, triggers: most });
  const tiles: Place[] = [];
  const put = (beat: number) => {
    const turn = turns[tiles.length];
    const way = turn.amount === 2 ? null : turn.amount;
    tiles.push({ face: turn.face, way, name: formatTurn(turn), beat, begun: null, isFirst: !tiles.length, trigger: null, isBlind: false, hasSpare: false, grade: null, off: 0, hitAt: 0 });
  };
  /** The first beat on which the next turn can be. */
  const free = () => {
    const last = tiles.at(-1);
    return last && !last.way ? last.beat + AFTER_HALF : from;
  };
  let owed = 0;
  for (let bar = Math.floor(from / BAR); tiles.length < turns.length; bar++) {
    owed += perBar;
    const left = turns.length - tiles.length;
    let count = Math.min(MOST_PER_BAR, Math.max(1, Math.round(owed)));
    // Nobody wants a bar with a single turn at the end.
    if (count < BAR && left === count + 1) count++;
    const isQuick = count < DENSE && [...triggers.keys()].some((first) => first >= tiles.length && first < tiles.length + count);
    if (isQuick) {
      const before = tiles.length;
      const busy = Math.max(0, Math.ceil((free() - bar * BAR) / HALF_BEAT));
      for (const slot of slotsWith(triggers, turns, before, count, busy)) put(bar * BAR + slot);
      // What had no room comes later, but never much more at once.
      owed = Math.min(owed - (tiles.length - before), 1);
      continue;
    }
    owed -= count;
    for (const slot of PATTERNS[count]) {
      const beat = bar * BAR + slot;
      if (tiles.length < turns.length && beat >= free()) put(beat);
    }
  }
  for (const [first, long] of triggers) {
    const own = tiles.slice(first, first + long);
    if (own.at(-1)!.beat - own[0].beat <= (long - 1) * HALF_BEAT + 1e-6) own.forEach((tile, i) => (tile.trigger = i));
  }
  return tiles;
}

/** Turns that mix a solved cube well enough, with a trigger among them. */
export function mixTurns(random: () => number, count = MIX_TURNS): Turn[] {
  const turns: Turn[] = [];
  const trigger = 2 + Math.floor(random() * 4);
  while (turns.length < count) {
    if (turns.length === trigger) {
      turns.push(...triggerFor(random, turns.at(-1)!.face));
      continue;
    }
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
  readonly points = new Points();
  longest = 0;
  /** Turns on the beat. */
  hits = 0;
  perfect = 0;
  mistakes = 0;
  solves = 0;
  /** Everything from the first leg on, also what is done. */
  legs: Leg[] = [];
  readonly tempo = new Tempo(FIRST_BPM);
  /** Every song has its own tempo. Without music, the tempo only depends on the way. */
  tempoOf: TempoOf | null = null;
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
  /** The cube has corrected its position while the way was being worked out. */
  private isCorrected = false;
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
    this.tempo.change(0, this.levelFor(0, 0).bpm);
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

  /** Somebody has had enough, although there are stickers left. */
  stop(now = performance.now()): void {
    if (this.phase !== 'play') return;
    this.finish(this.time(now));
    this.isPaused = false;
  }

  /** Right turns since the last mistake. */
  get streak(): number {
    return this.points.row;
  }

  /** The part that is being solved, or comes next. */
  get leg(): Leg | undefined {
    return this.legs[this.at];
  }

  /** How far the run has got, also while a new way is worked out. */
  get reached(): Leg | undefined {
    return this.leg ?? this.legs.at(-1);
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
    this.isCorrected = false;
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
    for (;;) {
      const turns = mixTurns(this.random);
      const plans = await this.solve(applyTurns(from, turns));
      if (!plans) return null;
      const legs = tidy([{ kind: 'mix', name: '', turns }, ...plans]);
      // Now and then, the solution is the mix turned back, and nothing would be left to play.
      if (legs.length) return legs;
    }
  }

  /** Has the next round ready before it is needed. */
  private async extend(): Promise<void> {
    this.isAsking = true;
    this.isCorrected = false;
    const last = this.legs.at(-1)!;
    // Usually, the solve before it is still under way. After a break it may be done, and the cube turned further.
    const from = this.next ? SOLVED : this.facelets;
    const plans = await this.solveMixed(from);
    this.isAsking = false;
    if (this.isCorrected && this.phase === 'play') return this.ask(this.facelets);
    if (this.phase !== 'play' || !plans || this.legs.at(-1) !== last) return;
    if (!this.next && this.facelets !== from) return this.extend();
    const first = this.legs.length;
    this.add(plans, last.round + 1);
    this.place(first, Math.max(this.after(last), isFull(this.tempo.beatOf(this.time() + LEAD))));
  }

  private add(plans: Plan[], round: number): void {
    const tide = tideOf(round);
    for (const { kind, name, turns } of plans) {
      const index = (this.legs.at(-1)?.index ?? -1) + 1;
      const part = index - (this.legs.find((leg) => leg.round === round)?.index ?? index);
      const blind = blindIn(turns, tide, part, this.random);
      const tiles = spread(turns, 0, 1).map((tile) => ({ ...tile, time: 0 }));
      this.legs.push({ kind, name, round, index, ...this.levelFor(index, round), start: 0, from: 0, tiles, tide, blind });
    }
  }

  private levelFor(index: number, round: number) {
    const first = this.legs.find((leg) => leg.round === round)?.index ?? index;
    const level = levelOf(index, this.tempoOf?.({ round, index, first }));
    return { ...level, triggers: (HALF_BEAT * 60) / level.bpm < quickOf(index) ? 0 : tideOf(round).triggers };
  }

  /** Whether another song can begin with this bar: not in a trigger, and not before the hand is back from a half turn. */
  canRetune(bar: number): boolean {
    const tiles = this.legs.slice(this.at).flatMap((leg) => leg.tiles);
    const next = tiles.findIndex(({ beat }) => beat >= bar);
    const before = tiles[next - 1];
    return !before || !(tiles[next].trigger || (!before.way && bar - before.beat < AFTER_HALF));
  }

  /** Another song has another tempo, from the beginning of a bar on. Turns before it stay where they are. */
  retune(bar: number): void {
    const isLater = ({ grade, beat }: Tile) => !grade && beat >= bar;
    const from = this.legs.findIndex(({ tiles }, i) => i >= this.at && tiles.some(isLater));
    if (from < 0) return;
    for (const leg of this.legs.slice(from)) Object.assign(leg, this.levelFor(leg.index, leg.round));
    const { tiles, start, bpm } = this.legs[from];
    const done = tiles.filter((tile) => !isLater(tile));
    this.tempo.forget(bar);
    this.tempo.change(bar, bpm);
    this.latest = Math.max(this.latest, bar);
    this.place(from, done.length ? bar : start, { done, turns: turnsOf(tiles.filter(isLater)) });
  }

  /** The first beat of the leg after this one. */
  private after(leg: Leg): number {
    const end = leg.tiles.at(-1)?.beat ?? leg.start;
    const isHome = leg === this.legs.findLast(({ round }) => round === leg.round);
    // With a faster song, the hands get the same time to rest.
    return isFull(end + (isHome ? homeOf(leg.bpm) : CROSSING * Math.max(1, leg.bpm / tempoAt(leg.index))));
  }

  /** Puts a leg and everything after it on their beats. What is done keeps its place. */
  private place(from: number, start: number, rest?: { done: Tile[]; turns: Turn[] }): void {
    const { legs, tempo } = this;
    tempo.forget(this.latest);
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (i < from) {
        // It stays where it is, but its tempo may still lie ahead.
        if (leg.from > this.latest) tempo.change(leg.from, leg.bpm);
        continue;
      }
      const beat = i === from ? start : this.after(legs[i - 1]);
      const { done, turns } = (i === from && rest) || { done: [], turns: turnsOf(leg.tiles) };
      if (!done.length) {
        leg.start = beat;
        // The three beats before the first turn have its tempo already. Within a bar, the tempo never changes.
        leg.from = isFull(Math.max(this.latest, beat - BAR));
        tempo.change(leg.from, leg.bpm);
      }
      const tiles = spread(turns, beat, leg.perBar, leg).map((tile, at) => {
        // After a mistake, the next tiles are too close to be learned by heart.
        const isSeen = !done.length || tile.beat - beat >= IN_SIGHT;
        const isBlind = isSeen && tile.trigger === null && leg.blind.has(turns.length - 1 - at);
        return { ...tile, isBlind, time: tempo.timeOf(tile.beat) };
      });
      leg.tiles = [...done, ...tiles];
    }
    this.putSpares();
    this.version++;
  }

  /** The rest of a leg has changed. It begins anew after a moment, and everything else moves with it. */
  private goOnWith(turns: Turn[], now: number, lead: number, isSlip: boolean): void {
    const leg = this.legs[this.at];
    const soon = this.tempo.beatOf(this.time(now) + lead);
    const planned = leg.tiles.find(({ grade }) => !grade)?.beat ?? leg.start;
    // A leg begins with a bar. To go on with it, every second beat is good enough.
    let start = leg.tiles.some(({ grade }) => grade) ? Math.ceil(soon / 2) * 2 : isFull(soon);
    if (isSlip) this.limit = start + MOST_DELAY;
    else start = Math.min(Math.max(start, planned), Math.max(this.limit, planned));
    if (turns.length) this.place(this.at, start, { done: leg.tiles.filter(({ grade }) => grade), turns });
    else {
      leg.tiles = leg.tiles.filter(({ grade }) => grade);
      this.version++;
      this.finishLeg();
      if (this.legs[this.at]) this.place(this.at, Math.max(isFull(soon), this.at ? this.after(this.legs[this.at - 1]) : 0));
    }
  }

  /** As long as stickers are lost, a spare one lies where the row of right turns is long enough. */
  private putSpares(): void {
    let [row, lost] = [this.streak, LIVES - this.lives];
    for (const tile of this.legs.slice(this.at).flatMap(({ tiles }) => tiles)) {
      if (tile.grade) continue;
      tile.hasSpare = ++row % ROW === 0 && lost > 0;
      if (tile.hasSpare) lost--;
    }
  }

  /** Whether a turn has finished a trigger without a mistake. */
  endsTrigger(tile: Tile): boolean {
    return this.triggerUntil(tile).length > 0;
  }

  /** The turns of the trigger that ends with this one, if all of them were right. */
  private triggerUntil(tile: Tile): Tile[] {
    const tiles = this.leg?.tiles ?? [];
    const at = tiles.indexOf(tile);
    if (!tile.trigger || (tiles[at + 1]?.trigger ?? 0) > tile.trigger) return [];
    const trigger = tiles.slice(at - tile.trigger, at + 1);
    return trigger.every(isHit) ? trigger : [];
  }

  /** Right turns that are still missing for the next spare sticker. Null if none is lost. */
  get untilSpare(): number | null {
    return this.lives < LIVES && this.lives > 0 ? ROW - (this.streak % ROW) : null;
  }

  // Turns

  /** Until when a turn still belongs to a tile. */
  private deadline(tile: Tile): number {
    const { tiles, good } = this.legs[this.at];
    const next = tiles[tiles.indexOf(tile) + 1]?.time ?? Infinity;
    if (tile.begun) return Math.min(tile.begun.time + SECOND_PART, next);
    // A turn in time may still be on its way from the cube.
    return tile.time + Math.min(good + TOO_LATE, (next - tile.time) * 0.9);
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
      // It may have been the last turn of the part, only too late. Then there is nothing to wait for.
      if (this.leg === leg) this.listener.stray();
      return;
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
      const gain = this.points.hit(tile, this.triggerUntil(tile));
      this.longest = Math.max(this.longest, this.streak);
      if (tile.hasSpare) this.lives++;
      this.listener.hit(tile, gain);
      this.putSpares();
    }
    if (this.phase === 'play' && leg.tiles.every(({ grade }) => grade)) this.finishLeg();
  }

  private fail(tile: Tile, slip: Slip, time: number): void {
    Object.assign(tile, { grade: slip, hitAt: time });
    this.points.slip(time);
    this.mistakes++;
    this.lives--;
    this.putSpares();
    this.listener.slip(tile, slip);
    if (this.lives <= 0) this.finish(time);
  }

  private finishLeg(): void {
    const leg = this.legs[this.at++];
    const isHome = this.legs[this.at]?.round !== leg.round;
    // It only counts if somebody has played for it, so not in a break.
    const isEarned = isHome && !this.isPaused && this.legs.some(({ round, tiles }) => round === leg.round && tiles.some(isHit));
    if (isEarned) {
      this.solves++;
      this.points.solved();
    }
    this.limit = 0;
    this.listener.leg(leg, isEarned);
  }

  private finish(time = this.time()): void {
    this.endedAt = this.startedAt + time * 1000;
    this.phase = 'over';
    this.listener.over();
  }

  /** The cube has corrected its position, so the way has to be found again. */
  correct(facelets: Facelets): void {
    this.facelets = facelets;
    if (this.phase !== 'play') return;
    if (this.isAsking) this.isCorrected = true;
    else void this.ask(facelets);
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
