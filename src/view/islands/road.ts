import type { Hop, Leg, Tile } from '../../game/hop';
import { clamp } from './paint';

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
