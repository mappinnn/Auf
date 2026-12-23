import type { Facelets, Turn } from '../cube/model';
import type { Quaternion } from '../cube/rotation';

export type CubeEvent =
  | { type: 'turn'; turn: Turn; cubeTime: number | null; hostTime: number | null }
  /** The position the cube itself reports, sent only when no turn is still on its way. */
  | { type: 'state'; facelets: Facelets }
  | { type: 'gyro'; quaternion: Quaternion }
  | { type: 'battery'; level: number }
  | { type: 'disconnect' };

/** Something that behaves like a smart cube: the real one or the demo cube. */
export interface CubeSource {
  readonly name: string;
  readonly isDemo: boolean;
  /** The cube's position when it connected. */
  readonly facelets: Facelets;
  /** Tells the cube that it is solved right now, in case it lost track of its own position. */
  markSolved(): Promise<void>;
  disconnect(): Promise<void>;
}
