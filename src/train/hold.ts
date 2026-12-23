import { OPPOSITE, type Face, type Hold } from '../cube/geometry';

/** The way cases are held in training: cross at the bottom and green in front, if possible. */
export function trainingHold(cross: Face): Hold {
  const up = OPPOSITE[cross];
  return { up, front: up === 'F' || up === 'B' ? 'U' : 'F' };
}
