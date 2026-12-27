import { FACELETS, type Face, type Hold } from '../cube/geometry';
import { applyTurns, SOLVED, type Facelets } from '../cube/model';
import { parseAlg, resolve } from '../cube/notation';
import { CROSS_VIEWS } from '../cube/pieces';
import { settings } from '../data/store';
import { trainingHold } from '../train/hold';
import { CubePicture } from './casePicture';

/** What each training is about, as a cube in the colours of the user. */

const isCentre = (i: number) => i % 9 === 4;

/** How many layers above the cross a sticker lies: 0 next to it, 2 at the other end. */
const heightOf = (i: number, cross: Face): number => {
  const [x, y, z] = FACELETS[i].piece;
  return 1 - { U: y, D: -y, R: x, L: -x, F: z, B: -z }[cross];
};

const after = (alg: string, hold: Hold): Facelets => applyTurns(SOLVED, resolve(parseAlg(alg), hold).turns);

/** The parts of a solve with pairs, each as far as the cube is done after it. */
export function PartPicture({ part, size }: { part: 'cross' | 'pairs' | 'oll' | 'pll'; size?: number }) {
  const { cross } = settings.value;
  const hold = trainingHold(cross);
  const edges = new Set(CROSS_VIEWS[cross].crossEdges.flatMap(({ stickers }) => stickers));
  const isLit = {
    cross: (i: number) => edges.has(i) || isCentre(i),
    pairs: (i: number) => heightOf(i, cross) < 2 || isCentre(i),
    oll: (i: number) => heightOf(i, cross) < 2 || isCentre(i) || FACELETS[i].face === hold.up,
    pll: () => true,
  }[part];
  return <CubePicture facelets={SOLVED} hold={part === 'cross' ? { up: cross, front: hold.front } : hold} isLit={isLit} size={size} />;
}

/** Everything is solved but the last layer. */
export function LayerPicture({ size }: { size?: number }) {
  const hold = trainingHold(settings.value.cross);
  return <CubePicture facelets={after("R U R' U R U2 R' U R U R' U' R' F R2 U' R' U' R U R' F'", hold)} hold={hold} size={size} />;
}

/** A cross and two pairs, with the next pair on its way. */
export function PairPicture({ size }: { size?: number }) {
  const { cross } = settings.value;
  const hold = trainingHold(cross);
  const facelets = after("R U R'", hold);
  // The top has nothing to do with it.
  return <CubePicture facelets={facelets} hold={hold} isLit={(i) => facelets[i] !== hold.up || isCentre(i)} size={size} />;
}

export function PuzzlePicture({ size }: { size?: number }) {
  const hold = trainingHold(settings.value.cross);
  return <CubePicture facelets={after("R U2 F' L D2 B R' U F2 D' L2 B' U'", hold)} hold={hold} size={size} />;
}
