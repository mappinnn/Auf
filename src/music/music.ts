import { BAR, INTRO, isHit, type Hop, type Tile } from '../game/hop';
import { Band, type Bar, type Strike } from './band';
import { passagesOf, paceOf, placeAt, type Passage, type Place } from './score';
import { paceIn, type Pick, type Setlist } from './setlist';
import type { TideSong } from './song';
import type { RoomName } from './sounds/rooms';
import type { BarOrder, Order, Studio } from './studio';
import { Stage } from './stage';

/** Seconds that are planned ahead. Whatever is planned can't change any more. */
const AHEAD = 0.14;
/** Turns are planned earlier, because the band makes room for them. If the way changes, they are taken back. */
const SOON = 0.36;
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
/** The way takes over the tempo of another song so many seconds before that one begins. Its turns move, and they need other sounds then. */
const LEAD = 0.7;
/** Without a turn for so many beats, the band steps forward: from a beat after the last one until shortly before the next. */
const PAUSE = 3.5;
const BEFORE = 0.9;
const SIXTEENTHS = 16;
/** Seconds without a turn in which there is time to get a room ready, and seconds between two of them. */
const CALM_FOR = 0.8;
const BETWEEN = 0.1;

const bands = new Map<TideSong, Band>();
/** Knows what a turn sounds like. The sounds themselves are made in the studio. */
function bandOf(song: TideSong): Band {
  const band = bands.get(song) ?? new Band(song);
  bands.set(song, band);
  return band;
}

const roomsOf = ({ channels }: TideSong): RoomName[] => [...new Set(Object.values(channels).flatMap(({ rooms = {} }) => Object.keys(rooms) as RoomName[]))];

/** A bar that comes soon, with its turns and their sounds. */
interface Planned {
  place: Place;
  bar: Bar;
  tiles: Tile[];
  strikes: Strike[][];
}

/** What the first song of a run needs. It is made while the player gets ready, so the run can begin right away. */
export function overture(setlist: Setlist): Order[] {
  const pick = setlist.of(0);
  bandOf(pick.song);
  const passages: Passage[] = [
    { from: 0, to: INTRO, part: 'intro', round: 0 },
    { from: INTRO, to: Infinity, part: 'groove', round: 0 },
  ];
  const orders: Order[] = [];
  let place: Place | null = null;
  for (let beat = 0; beat < INTRO + BAR; beat += pick.beats) {
    place = placeAt(beat, place, passages, pick);
    if (place) orders.push({ song: pick.song.id, bar: place.bar, pace: paceIn(pick, 0) });
  }
  return [...orders, ...roomsOf(pick.song).map((room) => ({ room }))];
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
  /** The one that plays and the ones after it. */
  private planned: Planned[] = [];
  /** Up to this beat, somebody has counted, and the turns are planned. */
  private counted = -1;
  private struck = -1;
  /** The player would like to hear this song instead. */
  private other: Pick | null = null;
  /** What has to be ready before the way changes for it. */
  private opening: Order[] = [];
  /** The way has its tempo already, but its first bar still lies ahead. */
  private joining: Pick | null = null;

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
    return (this.other ?? this.joining)?.song.name ?? null;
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

  private orderOf(place: Place, hop: Hop, beat = place.beat): BarOrder {
    return { song: place.song.id, bar: place.bar, pace: paceOf(place, hop.tempo.bpmAt(beat)) };
  }

  /** Plans everything that has to sound soon. */
  update(hop: Hop, now = performance.now()): void {
    if (hop.phase !== 'play' || hop.isPaused) return;
    const { tempo } = hop;
    const time = hop.time(now);
    const zero = this.zeroOf(time);
    const [from, until] = [tempo.beatOf(time), tempo.beatOf(time + this.ahead)];
    const when = (beat: number) => zero + tempo.timeOf(beat);
    this.look(hop, time);
    this.stage.catchUp();
    // After a moment without music, it goes on from here and doesn't catch up.
    if (this.next < from - BAR) this.next = Math.floor(from / BAR) * BAR;
    this.change(hop, time);
    let isNew = false;
    while (this.next < until) {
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
    this.prepare(hop, time);
    this.count(hop, from, until, when);
    const soon = tempo.beatOf(time + SOON + this.latency);
    // The channels of another song open with its first bar, so its turns have to wait for that.
    this.strike(this.joining ? Math.min(soon, this.next - 0.01) : soon, when);
    this.stage.setOpen(this.isFree(hop, tempo.beatOf(time + this.latency)) ? this.last!.song.open : 1);
    this.stage.setDanger(hop.lives <= DANGER);
  }

  private look(hop: Hop, time: number): void {
    if (hop.version === this.version) return;
    this.version = hop.version;
    this.passages = passagesOf(hop);
    this.stage.takeBack();
    this.struck = hop.tempo.beatOf(time + this.latency);
  }

  private begin({ song }: Place, when: number): void {
    this.joining = null;
    // The end of the last song may still ring.
    this.stage.cut(when, 0.3);
    this.stage.begin(song);
  }

  // What has to be ready

  private wishedFor = -1;
  /** The rooms of the songs that come soon. */
  private rooms: RoomName[] = [];
  private preparedAt = -Infinity;
  /** Tells the studio what comes next, as far as anybody knows. */
  private wish(hop: Hop): void {
    this.wishedFor = hop.version;
    // A turn at the end of the last bar may not have sounded yet.
    const places = this.places.slice(-2).filter((place) => place !== null);
    const now = places.length;
    let [beat, place] = [this.next, this.places.at(-1) ?? null];
    for (let i = 0; i < READY; i++) {
      place = this.placeAt(beat, place, hop);
      if (place) places.push(place);
      beat += place?.beats ?? BAR / 2;
    }
    this.planned = places.map((one) => this.turnsIn(one, hop));
    // Without its sound, a turn would be silent. The band can still come in later.
    const orders = this.planned.map((one, i) => [...this.soundsOf(one), ...(i < now ? [] : [this.orderOf(one.place, hop)])]);
    const { last } = this;
    // Nobody knows when exactly the cube will be solved.
    if (last?.part === 'last' || last?.part === 'quiet') orders.splice(now + 2, 0, this.endOf(last, hop));
    const songs = new Set(places.map(({ song }) => song));
    const [first = [], second = []] = this.other ? this.preview(hop, this.other) : [];
    this.opening = first;
    const [early, soon] = [this.other ? roomsOf(this.other.song) : [], [...songs].flatMap(roomsOf)];
    this.rooms = [...early, ...soon];
    this.studio.want([...this.stage.missing, ...first, ...second, ...early.map((room) => ({ room })), ...orders.flat(), ...soon.map((room) => ({ room }))]);
  }

  /** Gets the rooms ready while nobody has to turn. Only somebody who wants another song right now can't wait for that. */
  private prepare({ next }: Hop, time: number): void {
    if (!this.other && next && next.time - time < CALM_FOR) return;
    if (time - this.preparedAt >= BETWEEN && this.stage.prepare(this.rooms)) this.preparedAt = time;
  }

  /** Where the turns of a bar are, and what they sound like. */
  private turnsIn(place: Place, { legs, tempo }: Hop, sixteenth = (tempo.timeOf(place.beat + place.beats) - tempo.timeOf(place.beat)) / SIXTEENTHS): Planned {
    const band = bandOf(place.song);
    const tiles = legs.flatMap((leg) => leg.tiles).filter(({ beat }) => beat >= place.beat - 0.01);
    const bar = band.read(place, tiles, sixteenth);
    return { place, bar, tiles, strikes: band.strikes(bar) };
  }

  private soundsOf({ place, bar, strikes }: Planned): Order[] {
    return strikes.flat().map(({ id }) => ({ song: place.song.id, sound: id, from: bar }));
  }

  /** The bars at the end of a song. */
  private endOf(place: Place, hop: Hop, beat = this.next): BarOrder[] {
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
    this.other = this.setlist.of(round, this.firstOf(hop, round));
  }

  private roundAt(beat: number): number {
    return this.passages.find(({ to }) => beat < to - 0.01)?.round ?? 0;
  }

  /** The first two bars of the other song and their turns, wherever the next ones begin. */
  private preview(hop: Hop, other: Pick): Order[][] {
    let place: Place | null = null;
    let beat = Math.ceil(this.next / BAR) * BAR;
    const round = this.roundAt(beat);
    const leg = hop.legs.find(({ tiles }) => tiles.some((tile) => !tile.grade && tile.beat >= beat));
    const pace = paceIn(other, (leg?.index ?? 0) - this.firstOf(hop, round));
    return [0, 1].map(() => {
      place = placeAt(beat, place, this.passages, other);
      beat += other.beats;
      // The turns will move a little with the other tempo, but most of them keep their sounds.
      return place ? [{ song: other.song.id, bar: place.bar, pace }, ...this.soundsOf(this.turnsIn(place, hop, 15 / other.song.bpm / pace))] : [];
    });
  }

  /** The way takes over the tempo of the other song, from the next bar on. */
  private change(hop: Hop, time: number): void {
    if (this.isWaiting && !this.other) {
      this.join(hop);
      this.wish(hop);
    }
    if (!this.other || this.next % BAR || hop.tempo.timeOf(this.next) < time + LEAD || !hop.canRetune(this.next)) return;
    if (this.opening.some((order) => !this.studio.get(order))) return;
    this.setlist.set(this.roundAt(this.next), this.other);
    [this.joining, this.other, this.isWaiting] = [this.other, null, false];
    hop.retune(this.next);
    this.look(hop, time);
  }

  // Turns

  /** Three beats before each part of a solve, somebody counts. */
  private count(hop: Hop, from: number, until: number, when: (beat: number) => number): void {
    for (const { start } of hop.legs) {
      for (let left = 3; left > 0; left--) {
        const beat = start - left;
        if (beat > this.counted && beat >= from && beat < until) this.stage.count(when(beat), left === 1);
      }
    }
    this.counted = Math.max(this.counted, until - 1e-6);
  }

  /** Every turn plays its part of the song. */
  private strike(until: number, when: (beat: number) => number): void {
    for (const { place, bar, tiles, strikes } of this.planned) {
      const orders = { song: place.song.id, from: bar };
      strikes.forEach((own, i) => {
        const [{ beat, grade }, { free }] = [tiles[i], bar.spots[i]];
        if (beat <= this.struck || beat >= until || (grade && !isHit(tiles[i]))) return;
        this.stage.strike(place.song, { when: when(beat), sixteenth: bar.sixteenth, free, sounds: own.map((strike) => ({ strike, order: { ...orders, sound: strike.id } })) });
      });
    }
    this.struck = Math.max(this.struck, until - 1e-6);
  }

  /** Whether nobody has to turn for a while, in the middle of a song. */
  private isFree({ legs }: Hop, beat: number): boolean {
    const part = this.places.at(-1)?.part;
    if (!part || part === 'intro') return false;
    const beats = legs.flatMap(({ tiles }) => tiles).map((tile) => tile.beat);
    const [last, next] = [beats.findLast((one) => one <= beat) ?? Infinity, beats.find((one) => one > beat) ?? Infinity];
    return next - last >= PAUSE && beat > last + 1 && beat < next - BEFORE;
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
    // Its solve is over before it could begin, so it plays in the next one.
    this.other ??= this.joining;
    this.joining = null;
    if (!last) return;
    const time = hop.time(now);
    const beat = Math.floor(hop.tempo.beatOf(time) + 0.15) + 1;
    const when = (at: number) => this.zeroOf(time) + hop.tempo.timeOf(at);
    // Until the next solve, no other bar plays.
    this.places.push(null);
    this.stage.cut(when(beat));
    this.endOf(last, hop, beat).forEach((order, i) => this.stage.play(order, when(beat + i * last.beats), when(beat + (i + 1) * last.beats)));
  }

  /** All stickers are lost. */
  over(): void {
    this.stage.slowDown();
  }
}
