import { BAR, INTRO, type Hop } from '../game/hop';
import { isHalf, passagesOf, paceOf, placeAt, type Passage, type Place } from './score';
import { paceIn, type Pick, type Setlist } from './setlist';
import { Sheet } from './sheet';
import type { TideSong } from './song';
import type { Order, Studio } from './studio';
import { Stage } from './stage';

/** Seconds that are planned ahead. Whatever is planned can't change any more. */
const AHEAD = 0.14;
/** More than this is wrong or a speaker without a cable. Then the player has to turn a little earlier. */
const MOST_LATENCY = 0.35;
/** The two clocks are read at slightly different moments, so only a part of a difference counts, */
const CALM = 0.06;
/** unless it is a real one. */
const JUMP = 0.03;
/** With so few lives left, the band sounds as if from the next room. */
const DANGER = 3;
/** So many bars are ready before they are needed. */
const READY = 7;
/** How loud the tone of a turn is, next to the same player in the song. */
const TURN = 0.75;
const SIXTEENTHS = 16;

const sheets = new Map<TideSong, Sheet>();
/** Everything that is written down, to look up the tune. */
export function sheetOf(song: TideSong): Sheet {
  let sheet = sheets.get(song);
  if (!sheet) sheets.set(song, (sheet = new Sheet(song)));
  return sheet;
}

const tonesOf = (song: TideSong): Order[] => sheetOf(song).tones.map((key) => ({ song: song.id, key }));

/** What the first song of a run needs. It is made while the player gets ready, so the run can begin right away. */
export function overture(setlist: Setlist): Order[] {
  const pick = setlist.of(0);
  const passages: Passage[] = [
    { from: 0, to: INTRO, part: 'intro', round: 0 },
    { from: INTRO, to: Infinity, part: 'groove', round: 0 },
  ];
  const orders: Order[] = [];
  let place: Place | null = null;
  for (let beat = 0; beat < INTRO + BAR; beat += pick.beats) {
    place = placeAt(beat, place, passages, pick);
    if (place) orders.push({ song: pick.song.id, bar: place.bar, pace: paceIn(pick, 0), isHalf: isHalf(pick) });
  }
  return [...orders, ...tonesOf(pick.song)];
}

/** The music of Turn Tide. It follows the way, bar by bar. */
export class Music {
  private readonly stage: Stage;
  private passages: Passage[] = [];
  private version = -1;
  /** Seconds of the speakers' clock at which the run began. */
  private zero: number | null = null;
  /** The next bar begins on this beat. */
  private next = 0;
  /** The latest bars, the newest at the end. */
  private readonly places: (Place | null)[] = [];
  /** Up to this beat, the turns have their tones. */
  private tuned = -1;
  private keys: Order[] = [];
  /** The player would like to hear this song instead. */
  private other: Pick | null = null;

  constructor(
    ctx: AudioContext,
    private readonly studio: Studio,
    private readonly setlist: Setlist,
    /** The run is already under way, with a tempo that belongs to no song. */
    private isWaiting = false,
  ) {
    this.stage = new Stage(ctx, studio);
  }

  /** The song that plays. */
  get song(): string | null {
    return this.last?.song.name ?? null;
  }

  /** The one that somebody has asked for, as long as it doesn't play yet. */
  get coming(): string | null {
    return this.other?.song.name ?? null;
  }

  private get last(): Place | null {
    return this.places.findLast((place) => place) ?? null;
  }

  private get latency(): number {
    return Math.min(MOST_LATENCY, this.stage.latency);
  }

  /** Seconds for which the way has to be certain. */
  get ahead(): number {
    return AHEAD + this.latency;
  }

  private zeroOf(time: number): number {
    const seen = this.stage.ctx.currentTime - time - this.latency;
    if (this.zero === null || Math.abs(seen - this.zero) > JUMP) this.zero = seen;
    else this.zero += (seen - this.zero) * CALM;
    return this.zero;
  }

  /** After a break, the clocks have moved apart. */
  goOn(): void {
    this.zero = null;
  }

  private firstOf(hop: Hop, round: number): number {
    return hop.legs.find((leg) => leg.round === round)?.index ?? 0;
  }

  /** The bar of the song for a beat, as far as the way is known. */
  private placeAt(beat: number, before: Place | null, hop: Hop): Place | null {
    if (this.isWaiting) return null;
    const round = this.roundAt(beat);
    return placeAt(beat, before, this.passages, this.setlist.of(round, this.firstOf(hop, round)));
  }

  private orderOf(place: Place, hop: Hop, beat = place.beat): Order {
    return { song: place.song.id, bar: place.bar, pace: paceOf(place, hop.tempo.bpmAt(beat)), isHalf: isHalf(place) };
  }

  /** Plans everything that has to sound soon. */
  update(hop: Hop, now = performance.now()): void {
    if (hop.phase !== 'play' || hop.isPaused) return;
    const { tempo } = hop;
    const time = hop.time(now);
    const zero = this.zeroOf(time);
    const [from, until] = [tempo.beatOf(time), tempo.beatOf(time + this.ahead)];
    const when = (beat: number) => zero + tempo.timeOf(beat);
    this.look(hop);
    this.stage.catchUp();
    // After a moment without music, it goes on from here and doesn't catch up.
    if (this.next < from - BAR) this.next = Math.floor(from / BAR) * BAR;
    let isNew = false;
    while (this.next < until) {
      this.change(hop);
      const before = this.places.at(-1) ?? null;
      const place = this.placeAt(this.next, before, hop);
      if (place) {
        if (place.song !== before?.song || place.round !== before.round) this.begin(place, when(place.beat));
        this.stage.play(this.orderOf(place, hop), when(place.beat), when(place.beat + place.beats));
      }
      this.places.push(place);
      if (this.places.length > 6) this.places.shift();
      this.next += place?.beats ?? BAR / 2;
      isNew = true;
    }
    if (isNew || this.wishedFor !== hop.version) this.wish(hop);
    this.count(hop, from, until, when);
    this.accompany(hop, from, until, when);
    this.tuned = Math.max(this.tuned, until - 1e-6);
    this.stage.setDanger(hop.lives <= DANGER);
  }

  private look(hop: Hop): void {
    if (hop.version === this.version) return;
    this.version = hop.version;
    this.passages = passagesOf(hop);
  }

  private begin({ song }: Place, when: number): void {
    // The end of the last song may still ring.
    this.stage.cut(when, 0.3);
    this.stage.setDrive(song.drive);
    this.stage.setTune(true);
    this.keys = tonesOf(song);
  }

  // What has to be ready

  private wishedFor = -1;
  /** Tells the studio what comes next, as far as anybody knows. */
  private wish(hop: Hop): void {
    this.wishedFor = hop.version;
    const orders: Order[] = [];
    if (this.other) orders.push(...this.preview(hop));
    let [beat, place] = [this.next, this.places.at(-1) ?? null];
    for (let i = 0; i < READY; i++) {
      const next = this.placeAt(beat, place, hop);
      if (next) orders.push(this.orderOf(next, hop));
      beat += next?.beats ?? BAR / 2;
      place = next;
    }
    const { last } = this;
    // Nobody knows when exactly the cube will be solved.
    if (last?.part === 'last' || last?.part === 'quiet') orders.splice(2, 0, ...this.endOf(last, hop));
    this.studio.want([...this.stage.missing, ...orders, ...this.keys]);
  }

  /** The bars at the end of a song. */
  private endOf(place: Place, hop: Hop, beat = this.next): Order[] {
    const [from, to] = place.song.parts.end;
    return Array.from({ length: to - from }, (_, i) => this.orderOf({ ...place, bar: from + i }, hop, beat));
  }

  // Another song

  /** The player would like to hear something else. It begins with a new bar, as soon as it is ready. */
  skip(hop: Hop): void {
    const round = this.roundAt(this.next);
    this.other = this.setlist.other(round, this.firstOf(hop, round));
    this.wish(hop);
  }

  /** The song comes in with the next bar that is ready, and the way takes over its tempo. */
  private join(hop: Hop): void {
    const round = this.roundAt(this.next);
    this.other ??= this.setlist.of(round, this.firstOf(hop, round));
  }

  private roundAt(beat: number): number {
    return this.passages.find(({ to }) => beat < to - 0.01)?.round ?? 0;
  }

  /** The first bars of the other song, wherever the next ones begin. */
  private preview(hop: Hop): Order[] {
    const other = this.other!;
    let place: Place | null = null;
    let beat = Math.ceil(this.next / BAR) * BAR;
    const round = this.roundAt(beat);
    const leg = hop.legs.find(({ tiles }) => tiles.some((tile) => !tile.grade && tile.beat >= beat));
    const pace = paceIn(other, (leg?.index ?? 0) - this.firstOf(hop, round));
    const orders: Order[] = [];
    for (let i = 0; i < 2; i++) {
      place = placeAt(beat, place, this.passages, other);
      if (place) orders.push({ song: other.song.id, bar: place.bar, pace, isHalf: isHalf(other) });
      beat += other.beats;
    }
    return orders;
  }

  private change(hop: Hop): void {
    if (this.isWaiting) this.join(hop);
    if (!this.other || this.next % BAR || !hop.canRetune(this.next)) return;
    const [first] = this.preview(hop);
    if (first && !this.studio.get(first)) return this.wish(hop);
    this.setlist.set(this.roundAt(this.next), this.other);
    this.other = null;
    this.isWaiting = false;
    hop.retune(this.next);
    this.look(hop);
  }

  // Turns

  /** Three beats before each part of a solve, somebody counts. */
  private count(hop: Hop, from: number, until: number, when: (beat: number) => number): void {
    for (const { start } of hop.legs) {
      for (let left = 3; left > 0; left--) {
        const beat = start - left;
        if (beat > this.tuned && beat >= from && beat < until) this.stage.count(when(beat), left === 1);
      }
    }
  }

  /** Every turn has a tone of the tune. */
  private accompany(hop: Hop, from: number, until: number, when: (beat: number) => number): void {
    for (const [tile] of hop.tilesFrom(Math.max(this.tuned, from) + 1e-6)) {
      if (tile.beat >= until) break;
      const place = this.places.findLast((one) => one && one.beat <= tile.beat + 0.01);
      if (!place || tile.grade || tile.beat >= place.beat + place.beats) continue;
      const key = sheetOf(place.song).toneAt(place.bar, ((tile.beat - place.beat) / place.beats) * SIXTEENTHS);
      if (key !== null) this.stage.turn({ song: place.song.id, key }, when(tile.beat), TURN);
    }
  }

  // What the player does

  hit(): void {
    this.stage.setTune(true);
  }

  slip(): void {
    this.stage.setTune(false);
    this.stage.dull();
  }

  /** The cube is solved: the song ends on the next beat. */
  home(hop: Hop, now = performance.now()): void {
    const { last } = this;
    if (!last) return;
    const time = hop.time(now);
    const beat = Math.floor(hop.tempo.beatOf(time) + 0.15) + 1;
    const when = (at: number) => this.zeroOf(time) + hop.tempo.timeOf(at);
    this.stage.cut(when(beat));
    this.endOf(last, hop, beat).forEach((order, i) => this.stage.play(order, when(beat + i * last.beats), when(beat + (i + 1) * last.beats)));
  }

  /** All stickers are lost. */
  over(): void {
    this.stage.slowDown();
  }
}
