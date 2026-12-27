import { holdMap, rotateHold, sameHold, type Face, type Hold } from './geometry';
import { applyTurns, invert, simplify, type Facelets, type Turn } from './model';

/** Everything algorithms use: faces, wide turns (r or Rw), slices and whole-cube rotations. */
type MoveName = Face | 'u' | 'r' | 'f' | 'd' | 'l' | 'b' | 'M' | 'E' | 'S' | 'x' | 'y' | 'z';

export interface Move {
  name: MoveName;
  amount: 1 | 2 | 3;
  /** Moves in the same pair of brackets share a number. */
  group: number;
}

/**
 * A smart cube senses only how the outer layers turn against the centres. So a wide turn r is reported
 * as L while the cube turns in your hands, and a slice M as R L'.
 */
const PARTS: Record<string, { turns: [Face, 1 | 3][]; rotation?: ['x' | 'y' | 'z', 1 | 3] }> = {
  r: { turns: [['L', 1]], rotation: ['x', 1] },
  l: { turns: [['R', 1]], rotation: ['x', 3] },
  u: { turns: [['D', 1]], rotation: ['y', 1] },
  d: { turns: [['U', 1]], rotation: ['y', 3] },
  f: { turns: [['B', 1]], rotation: ['z', 1] },
  b: { turns: [['F', 1]], rotation: ['z', 3] },
  M: { turns: [['R', 1], ['L', 3]], rotation: ['x', 3] },
  E: { turns: [['U', 1], ['D', 3]], rotation: ['y', 3] },
  S: { turns: [['F', 3], ['B', 1]], rotation: ['z', 1] },
  x: { turns: [], rotation: ['x', 1] },
  y: { turns: [], rotation: ['y', 1] },
  z: { turns: [], rotation: ['z', 1] },
};

export class NotationError extends Error {}

/** Reads an algorithm such as `y' (R U R') U2 r'`. Understands brackets, repeats like (R U)2, Rw and curly quotes. */
export function parseAlg(text: string): Move[] {
  const moves: Move[] = [];
  let group = 0;
  let openAt = -1;
  let rest = text.replace(/[’‘`´′]/g, "'").trim();
  while (rest) {
    let match: RegExpExecArray | null;
    if ((match = /^[\s,]+/.exec(rest))) {
      // Just spacing.
    } else if ((match = /^[([]/.exec(rest))) {
      if (openAt >= 0) throw new NotationError('Brackets inside brackets are not supported.');
      openAt = moves.length;
      group++;
    } else if ((match = /^[)\]](\d?)/.exec(rest))) {
      if (openAt < 0) throw new NotationError('A closing bracket has no opening bracket.');
      const inside = moves.slice(openAt);
      for (let i = 1; i < Number(match[1] || 1); i++) {
        group++;
        moves.push(...inside.map((move) => ({ ...move, group })));
      }
      openAt = -1;
      group++;
    } else if ((match = /^([URFDLB]w|[URFDLBurfdlbMESxyzXYZ])(2'|'2|2|3'|3|')?/.exec(rest))) {
      // Keyboards of phones like to write a turn of the whole cube with a capital letter.
      const name = (/w|[XYZ]/.test(match[1]) ? match[1][0].toLowerCase() : match[1]) as MoveName;
      const suffix = match[2] ?? '';
      const amount = suffix.includes('2') ? 2 : suffix === "'" || suffix === '3' ? 3 : 1;
      moves.push({ name, amount, group });
    } else {
      throw new NotationError(`"${rest.split(/\s/)[0]}" is not a cube move.`);
    }
    rest = rest.slice(match[0].length);
  }
  if (openAt >= 0) throw new NotationError('A bracket is not closed.');
  return moves;
}

export const formatMove = ({ name, amount }: Move) => name + ['', '', '2', "'"][amount];

export function formatAlg(moves: Move[]): string {
  return moves.map(formatMove).join(' ');
}

export const isRotation = ({ name }: Move) => name === 'x' || name === 'y' || name === 'z';

export interface Resolved {
  /** What the cube reports, in terms of its own faces. */
  turns: Turn[];
  /** For each turn, the index of the move it belongs to. */
  moveOf: number[];
  /** How the cube is held afterwards. */
  hold: Hold;
}

/** Translates an algorithm into the turns a cube reports when somebody holding it like `hold` performs it. */
export function resolve(moves: Move[], hold: Hold): Resolved {
  const turns: Turn[] = [];
  const moveOf: number[] = [];
  let current = hold;
  moves.forEach(({ name, amount }, index) => {
    const { turns: parts, rotation } = PARTS[name] ?? { turns: [[name as Face, 1]] };
    const { toCube } = holdMap(current);
    for (const [face, direction] of parts) {
      turns.push({ face: toCube[face], amount: ((direction * amount) % 4) as Turn['amount'] });
      moveOf.push(index);
    }
    if (rotation) current = rotateHold(current, rotation[0], (rotation[1] * amount) % 4);
  });
  return { turns, moveOf, hold: current };
}

/** The turns that undo an algorithm, as reported by the cube. */
export const inverseOf = (moves: Move[], hold: Hold): Turn[] => invert(simplify(resolve(moves, hold).turns));

export const performAlg = (facelets: Facelets, moves: Move[], hold: Hold): Facelets =>
  applyTurns(facelets, resolve(moves, hold).turns);

/** Length in face turns: a half turn counts once, rotations don't count, slices count as two. */
export const turnCount = (moves: Move[]): number => simplify(resolve(moves, { up: 'U', front: 'F' }).turns).length;

/**
 * How the cube is held after a last wide turn that was done with the layer on the other side. That is the same for the
 * cube, but it ends up tipped over in the hand. Null if the last move is no such turn.
 */
export function holdIfTipped(moves: Move[], start: Hold): Hold | null {
  const last = moves.findLastIndex((move) => !isRotation(move));
  if (last < 0) return null;
  const before = resolve(moves.slice(0, last), start).hold;
  if (sameHold(before, resolve(moves.slice(0, last + 1), start).hold)) return null;
  return resolve(moves.slice(last + 1), before).hold;
}
