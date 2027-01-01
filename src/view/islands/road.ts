import type { Hop, Leg, Tile } from '../../game/hop';
import { clamp, smooth } from './paint';

/** The way from one beat to the next. Every beat is as long as any other, so distance is time. */
export const STEP = 2.6;
/** A turn clockwise leads a little to the right, the other way round to the left. */
const SIDE = 0.62;
const WIDEST = 1.9;
/** Beats that are drawn in front of the cube. */
export const AHEAD = 11;
/** The world bends up in front of the cube, so that letters far away can be read. */
const BEND = 0.0085;

/** How high something lies that is so far ahead of the cube. The sea has the same formula. */
export const bendAt = (ahead: number) => BEND * Math.max(0, ahead) ** 2;
export const slopeAt = (ahead: number) => Math.atan(2 * BEND * Math.max(0, ahead));
export const BEND_GLSL = `float bendAt(float ahead) { return ${BEND} * pow(max(0., ahead), 2.); }`;

/** Somewhere the cube lands. */
export interface Stop {
  beat: number;
  x: number;
  /** Null for a stone, where nothing has to be turned. */
  tile: Tile | null;
  /** Of an island: the leg after it, and which of its three rows this is. */
  island: { leg: Leg | null; row: number } | null;
}

/** Everything that lies on the way, one stop for each beat and each turn. */
export function stopsOf(hop: Hop): Stop[] {
  const stops: Stop[] = [];
  let x = 0;
  const island = (centre: number, leg: Leg | null) => {
    for (const row of [0, 1, 2]) stops.push({ beat: centre + row - 1, x: 0, tile: null, island: { leg, row } });
  };
  /** Stones on every beat that is still empty. They lead back to the middle. */
  const fill = (until: number) => {
    const last = stops.at(-1)!;
    const first = Math.floor(last.beat + 1);
    const from = last.x;
    // From a half turn, the cube jumps over the next beat.
    const far = last.tile && !last.tile.way ? 1 : 0;
    for (let beat = first + far; beat < until; beat++) stops.push({ beat, x: from * (1 - clamp((beat - last.beat) / Math.max(1, until - last.beat))), tile: null, island: null });
  };
  island(0, null);
  for (const leg of hop.legs) {
    if (leg !== hop.legs[0] && leg.start - 3 > stops.at(-1)!.beat) {
      fill(leg.start - 3);
      island(leg.start - 2, leg);
    }
    x = stops.at(-1)!.x;
    for (const tile of leg.tiles) {
      fill(tile.beat);
      x = clamp(x + (tile.way === 3 ? -SIDE : SIDE), -WIDEST, WIDEST);
      stops.push({ beat: tile.beat, x, tile, island: null });
    }
  }
  fill(stops.at(-1)!.beat + AHEAD + 4);
  return stops;
}

/** Where the cube is between two stops. */
export function placeOf(stops: Stop[], beat: number): { index: number; x: number; part: number; long: number } {
  let index = stops.findIndex((stop) => stop.beat > beat) - 1;
  if (index === -2) index = stops.length - 1;
  index = Math.max(0, index);
  const [from, to] = [stops[index], stops[Math.min(stops.length - 1, index + 1)]];
  const long = Math.max(0.01, to.beat - from.beat);
  const part = clamp((beat - from.beat) / long);
  return { index, part, long, x: from.x + (to.x - from.x) * part };
}

/** How high the cube is on the way. The further it jumps, the higher. */
export const heightOf = ({ part, long }: { part: number; long: number }) => 4 * part * (1 - part) * (0.35 + Math.min(long, 1) * 0.95 + Math.max(0, long - 1) * 1.5);

/** Something on the way, as it is drawn. */
export interface Laid {
  stop: Stop;
  /** When it came up, in seconds. */
  born: number;
  /** Half a beat away from another tile, only a small one fits. */
  isSmall: boolean;
  /** What lies right before it. */
  before?: Stop;
}

/** Beats after which nobody asks for something behind the cube any more. */
const KEPT = 10;
/** Seconds in which the cube finds to a way that has changed, at least. */
const GLIDE = 0.16;

/** So that a stop is the same one, even if it was laid out again. */
const keyOf = ({ beat, x, tile, island }: Stop) => `${beat}|${x.toFixed(1)}|${tile?.name ?? (island ? 'island' : '')}`;

/** The way in front of the cube. After a mistake it is another one, and the cube goes over to it without a jump. */
export class Road {
  laid: Laid[] = [];
  /** What isn't on the way any more. It sinks. */
  gone: { laid: Laid; since: number }[] = [];
  private stops: Stop[] = [];
  /** When each stop came up. */
  private born = new Map<string, { since: number; beat: number }>();
  private version = -1;
  /** How far the cube is still away from its new way, and since when it goes there. */
  private off = { x: 0, y: 0, since: 0, long: GLIDE };

  begin(): void {
    this.laid = [];
    this.gone = [];
    this.stops = [];
    this.born.clear();
    this.version = -1;
    this.off = { x: 0, y: 0, since: 0, long: GLIDE };
  }

  /**
   * Lays the way anew if it has changed. What was there already stays, the rest sinks. Returns whether it was.
   *
   * @param now in seconds
   */
  lay(hop: Hop, beat: number, now: number): boolean {
    if (hop.version === this.version) return false;
    const isFirst = this.version < 0;
    this.version = hop.version;
    const [old, oldLaid] = [this.stops, this.laid];
    const was = old.length ? this.at(beat, now) : null;
    // A stone that the cube has passed stays where it is, although the way from there leads somewhere else.
    const passed = new Map(old.flatMap((stop) => (!stop.tile && !stop.island && stop.beat <= beat ? [[stop.beat, stop] as const] : [])));
    const stops = stopsOf(hop)
      .filter((stop) => stop.beat > beat - KEPT)
      .map((stop) => (stop.tile || stop.island ? stop : (passed.get(stop.beat) ?? stop)));
    this.stops = stops.length ? stops : old;
    const kept = new Set(this.stops.map(keyOf));
    for (const laid of oldLaid) {
      const { stop } = laid;
      if (stop.beat > beat + 0.1 && stop.beat < beat + AHEAD && !kept.has(keyOf(stop))) this.gone.push({ laid, since: now });
    }
    for (const [key, one] of this.born) if (one.beat < beat - KEPT) this.born.delete(key);
    this.laid = this.stops.map((stop, i) => {
      const key = keyOf(stop);
      const [before, after] = [this.stops[i - 1], this.stops[i + 1]];
      const since = this.born.get(key)?.since ?? (isFirst ? -99 : now + Math.max(0, stop.beat - beat) * 0.05);
      this.born.set(key, { since, beat: stop.beat });
      return { stop, born: since, before, isSmall: [before, after].some((other) => other && Math.abs(other.beat - stop.beat) < 0.9) };
    });
    if (!was) return true;
    const place = placeOf(this.stops, beat);
    const lands = ((1 - place.part) * place.long * 60) / hop.tempo.bpmAt(beat);
    this.off = { x: was.x - place.x, y: was.y - heightOf(place), since: now, long: Math.max(GLIDE, lands) };
    return true;
  }

  /** Where the cube is: to the side, and how high above the way. */
  at(beat: number, now: number): ReturnType<typeof placeOf> & { y: number } {
    if (!this.stops.length) return { index: 0, x: 0, y: 0, part: 0, long: 1 };
    const place = placeOf(this.stops, beat);
    const { x, y, since, long } = this.off;
    const left = smooth(long, 0, now - since);
    return { ...place, x: place.x + x * left, y: Math.max(0, heightOf(place) + y * left) };
  }

  /** Where something lies on the way. */
  xAt(beat: number): number {
    return this.stops.length ? placeOf(this.stops, beat).x : 0;
  }
}
