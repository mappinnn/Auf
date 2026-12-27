import { SIXTEENTHS } from './notation';
import { Sheet, type Hit } from './sheet';
import { isRace, type Channel, type Song, type Trick } from './song';
import { bothSides, clamp, count, fade, Filter, filter, RATE, withSeed, type Mono, type Stereo } from './sounds/basics';
import { roomOf, type RoomName } from './sounds/rooms';

const ECHOES = 5;
/** What is quieter than this can't be heard any more. */
const QUIET = 0.0004;

const decibels = (value: number) => 10 ** (value / 20);
const both = (length: number): Stereo => [new Float32Array(length), new Float32Array(length)];

/** Mixes a song, one bar at a time. A bar comes with everything that still sounds after it. */
export class Desk {
  readonly sheet: Sheet;

  constructor(
    readonly song: Song,
    isHalf = false,
  ) {
    this.sheet = new Sheet(song, isHalf);
  }

  /**
   * @param pace how much faster than written it is
   * @param isSplit whether the tune comes for itself, after everything else
   */
  bar(bar: number, pace: number, isSplit: boolean): Stereo[] {
    const { song } = this;
    const hits = this.sheet.hits[bar] ?? [];
    const names = Object.keys(song.channels).filter((name) => hits.some(({ channel }) => channel === name));
    const [tune, band] = [names.filter((name) => song.channels[name].isTune), names.filter((name) => !song.channels[name].isTune)];
    const growth = isRace(song) ? -(song.growth ?? 0) * Math.max(0, 1 - bar / song.end) : 0;
    const gain = decibels(song.gain + growth);
    return (isSplit ? [band, tune] : [names]).map((group) => this.mix(hits.filter(({ channel }) => group.includes(channel)), bar, pace, gain));
  }

  /** What a turn sounds like in a song for Turn Tide. */
  turn(key: number): Stereo {
    const { song } = this;
    if (isRace(song)) throw new Error(`Nobody turns to ${song.name}`);
    const { channel, make } = song.turn;
    const hit: Hit = { channel, bar: 0, step: 0, late: 0, volume: 1, pan: 0, take: () => make(key), seed: key };
    return this.mix([hit], 0, 1, decibels(song.gain), true);
  }

  /** Seconds from the start of a bar to another place. */
  private at(from: number, bar: number, step: number, pace: number): number {
    return this.sheet.secondsAt(from, bar, step) / pace;
  }

  private mix(hits: Hit[], bar: number, pace: number, gain: number, isAlone = false): Stereo {
    const { channels } = this.song;
    const sixteenth = this.at(bar, bar, 1, pace);
    const sounds = hits.map((hit) => {
      const start = this.at(bar, bar, hit.step, pace);
      const long = (sixteenths: number) => this.at(bar, bar, hit.step + sixteenths, pace) - start;
      const [left, right] = bothSides(withSeed(hit.seed, () => hit.take(long)));
      return { ...hit, from: Math.max(0, count(start + hit.late)), left, right };
    });
    const echo = Math.max(0, ...hits.map(({ channel }) => channels[channel].echo?.sixteenths ?? 0)) * sixteenth * ECHOES;
    const dry = Math.max(1, ...sounds.map(({ from, left }) => from + left.length)) + count(echo);
    const rooms = new Map<RoomName, Stereo>();
    const [out, above] = [both(dry), both(dry)];

    for (const name of new Set(hits.map(({ channel }) => channel))) {
      const channel = channels[name];
      const data = both(dry);
      for (const { channel: own, from, left, right, volume, pan } of sounds) {
        if (own !== name) continue;
        const side = ((clamp(pan + (channel.pan ?? 0), -1, 1) + 1) * Math.PI) / 4;
        const [l, r] = [volume * Math.cos(side) * Math.SQRT2, volume * Math.sin(side) * Math.SQRT2];
        for (let i = 0; i < left.length; i++) {
          data[0][from + i] += left[i] * l;
          data[1][from + i] += right[i] * r;
        }
      }
      if (channel.cut && !isAlone) this.cut(data, channel.cut, bar);
      this.level(data, channel, gain * decibels(channel.gain), bar, pace, isAlone);
      if (channel.echo) this.echo(data, channel.echo, sixteenth);
      for (const [room, amount] of Object.entries(channel.rooms ?? {}) as [RoomName, number][]) {
        const sent = rooms.get(room) ?? both(dry);
        rooms.set(room, sent);
        for (const i of [0, 1]) for (let j = 0; j < dry; j++) sent[i][j] += data[i][j] * amount;
      }
      const to = channel.isAbove ? above : out;
      for (const i of [0, 1]) for (let j = 0; j < dry; j++) to[i][j] += data[i][j];
    }

    const all = both(dry + Math.max(0, ...[...rooms.keys()].map((name) => roomOf(name).length)));
    out.forEach((side, i) => all[i].set(side));
    for (const [name, sent] of rooms) roomOf(name).play(sent, all);
    if (!isAlone) for (const trick of this.sheet.tricks) this.trick(all, trick, bar, pace);
    above.forEach((side, i) => side.forEach((x, j) => (all[i][j] += x)));
    return trim(all);
  }

  /** Moves the filter of a channel while the bar goes on. */
  private cut(data: Stereo, points: NonNullable<Channel['cut']>, bar: number): void {
    const long = count(this.sheet.secondsOf(bar));
    const frequencyAt = (place: number) => {
      const i = Math.max(0, points.findLastIndex(([from]) => from <= place));
      const [[from, start], next] = [points[i], points[i + 1]];
      return next ? start * (next[1] / start) ** ((place - from) / (next[0] - from)) : start;
    };
    for (const side of data) {
      const [one, two] = [new Filter(1000, 1.1), new Filter(1000)];
      for (let i = 0; i < side.length; i++) {
        if (i % 32 === 0) {
          const frequency = frequencyAt(bar + i / long);
          one.set(frequency);
          two.set(frequency * 1.2);
        }
        side[i] = two.low(one.low(side[i]));
      }
    }
  }

  /** How loud a channel is, also while it makes room for another one. */
  private level(data: Stereo, { duck }: Channel, gain: number, bar: number, pace: number, isAlone: boolean): void {
    const long = data[0].length;
    const levels = new Float32Array(long).fill(gain);
    if (duck && !isAlone) {
      const fall = count(duck.seconds);
      for (let b = bar; b < this.sheet.hits.length && this.at(bar, b, 0, pace) * RATE < long; b++) {
        for (const hit of this.sheet.hits[b] ?? []) {
          if (hit.channel !== duck.under) continue;
          const from = count(this.at(bar, b, hit.step, pace) + hit.late - 0.004);
          const depth = duck.depth * Math.min(1, hit.volume * 1.15);
          for (let i = Math.max(0, -from); i < fall && from + i < long; i++) {
            const open = 1 - depth * Math.min(1, i / 150) * (1 - i / fall) ** 1.6;
            levels[from + i] = Math.min(levels[from + i], gain * open);
          }
        }
      }
    }
    for (const side of data) for (let i = 0; i < long; i++) side[i] *= levels[i];
  }

  /** The echo jumps from one side to the other and gets darker. */
  private echo(data: Stereo, { sixteenths, back, gain }: NonNullable<Channel['echo']>, sixteenth: number): void {
    const wet = both(data[0].length);
    for (let k = 1; k <= ECHOES; k++) {
      const at = count(k * sixteenths * sixteenth);
      const much = gain * back ** (k - 1);
      data.forEach((side, i) => {
        const amount = much * ((k + i) % 2 ? 0.35 : 1);
        for (let j = 0; j + at < side.length; j++) wet[i][j + at] += side[j] * amount;
      });
    }
    wet.forEach((side, i) => filter(side, 'low', 3400).forEach((x, j) => (data[i][j] += x)));
  }

  /** What is left of earlier bars takes part in a trick, too. Only a bar itself can hang. */
  private trick(data: Stereo, { kind, bar: where, step, sixteenths, slice }: Trick, bar: number, pace: number): void {
    if (where < bar || (kind === 'hang' && where > bar)) return;
    const [from, to] = [count(this.at(bar, where, step, pace)), count(this.at(bar, where, step + sixteenths, pace))];
    if (from >= data[0].length) return;
    const long = to - from;
    const soft = count(0.004);
    const piece = count(this.at(bar, bar, slice, pace));
    for (const side of data) {
      const before = side.slice(from, to);
      let at = 0;
      for (let i = 0; i < before.length; i++) {
        if (kind === 'gone') side[from + i] *= Math.max(0, 1 - i / soft, 1 - (long - i) / soft);
        else if (kind === 'hang') {
          const place = i % piece;
          side[from + i] = before[place] * Math.min(1, place / 90, (piece - place) / 90);
        } else {
          const whole = Math.floor(at);
          side[from + i] = (before[whole] + ((before[whole + 1] ?? 0) - before[whole]) * (at - whole)) * (1 - (i / long) ** 6);
          at += (1 - i / long) ** 1.2;
        }
      }
    }
  }
}

/** Without the silence at the end. */
function trim(data: Stereo): Stereo {
  let end = data[0].length;
  while (end > SIXTEENTHS && Math.abs(data[0][end - 1]) < QUIET && Math.abs(data[1][end - 1]) < QUIET) end--;
  return data.map((side): Mono => fade(side.slice(0, end), 0.02)) as Stereo;
}
