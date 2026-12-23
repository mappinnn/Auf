/** Where every sticker sits in space, and what turns and whole-cube rotations do to them. */

/** Face letters in Kociemba order, the order the cube uses for its facelets. */
export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
export type Face = (typeof FACES)[number];

/** x points right, y up, z towards the viewer. */
export type Vec = readonly [number, number, number];

export const NORMAL: Record<Face, Vec> = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
};

export const OPPOSITE: Record<Face, Face> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const combine = (v: Vec, x: Vec, y: Vec, z: Vec): Vec => [
  v[0] * x[0] + v[1] * y[0] + v[2] * z[0],
  v[0] * x[1] + v[1] * y[1] + v[2] * z[1],
  v[0] * x[2] + v[1] * y[2] + v[2] * z[2],
];

export const faceOf = (normal: Vec): Face => FACES.find((face) => dot(NORMAL[face], normal) === 1)!;

export interface Facelet {
  face: Face;
  /** Position of the piece, each coordinate -1, 0 or 1. */
  piece: Vec;
}

function pieceAt(face: Face, row: number, column: number): Vec {
  const [y, x] = [1 - row, column - 1];
  switch (face) {
    case 'U': return [x, 1, -y];
    case 'R': return [1, y, -x];
    case 'F': return [x, y, 1];
    case 'D': return [x, -1, y];
    case 'L': return [-1, y, x];
    case 'B': return [-x, y, -1];
  }
}

/** All 54 stickers, in the order of a facelet string. */
export const FACELETS: Facelet[] = FACES.flatMap((face) =>
  Array.from({ length: 9 }, (_, i) => ({ face, piece: pieceAt(face, Math.floor(i / 3), i % 3) })),
);

const keyOf = (piece: Vec, face: Face) => `${piece.map((n) => n + 0).join()}${face}`;
const INDEX = new Map(FACELETS.map(({ face, piece }, i) => [keyOf(piece, face), i]));
const indexOf = (piece: Vec, face: Face) => INDEX.get(keyOf(piece, face))!;

/** For each sticker position, where the sticker comes from. */
export type Permutation = readonly number[];

const compose = (first: Permutation, then: Permutation): Permutation => then.map((i) => first[i]);

function quarterTurn(face: Face): Permutation {
  const axis = NORMAL[face];
  // Clockwise as seen from outside.
  const rotate = (v: Vec): Vec => {
    const along = dot(v, axis);
    const side = cross(v, axis);
    return [side[0] + axis[0] * along, side[1] + axis[1] * along, side[2] + axis[2] * along];
  };
  const from = FACELETS.map((_, i) => i);
  FACELETS.forEach(({ face: sticker, piece }, i) => {
    if (dot(piece, axis) === 1) from[indexOf(rotate(piece), faceOf(rotate(NORMAL[sticker])))] = i;
  });
  return from;
}

/** `TURNS[face][amount]` for 1, 2 or 3 clockwise quarter turns. */
export const TURNS = Object.fromEntries(
  FACES.map((face) => {
    const once = quarterTurn(face);
    const twice = compose(once, once);
    return [face, [[], once, twice, compose(twice, once)]];
  }),
) as unknown as Record<Face, Permutation[]>;

/** How somebody holds the cube: the centre colour that points up and the one that faces them. */
export interface Hold {
  up: Face;
  front: Face;
}

export const rightOf = ({ up, front }: Hold): Face => faceOf(cross(NORMAL[up], NORMAL[front]));

/** All 24 ways to hold a cube. */
export const HOLDS: Hold[] = FACES.flatMap((up) =>
  FACES.filter((front) => front !== up && front !== OPPOSITE[up]).map((front) => ({ up, front })),
);

export const sameHold = (a: Hold, b: Hold) => a.up === b.up && a.front === b.front;

interface HoldMap {
  /** From the holder's point of view to the cube's own face. R means "the face on my right". */
  toCube: Record<Face, Face>;
  /** The reverse. */
  toHolder: Record<Face, Face>;
  /** For each sticker position the holder sees, its index on the cube. */
  stickers: Permutation;
}

const HOLD_MAPS = new Map<string, HoldMap>();
for (const hold of HOLDS) {
  const [x, y, z] = [NORMAL[rightOf(hold)], NORMAL[hold.up], NORMAL[hold.front]];
  const toCube = Object.fromEntries(FACES.map((face) => [face, faceOf(combine(NORMAL[face], x, y, z))]));
  HOLD_MAPS.set(hold.up + hold.front, {
    toCube: toCube as Record<Face, Face>,
    toHolder: Object.fromEntries(FACES.map((face) => [toCube[face], face])) as Record<Face, Face>,
    stickers: FACELETS.map(({ face, piece }) => indexOf(combine(piece, x, y, z), toCube[face])),
  });
}

export const holdMap = (hold: Hold): HoldMap => HOLD_MAPS.get(hold.up + hold.front)!;

/** Turns the whole cube like a turn of the holder's R (x), U (y) or F (z) face. */
export function rotateHold(hold: Hold, axis: 'x' | 'y' | 'z', amount: number): Hold {
  let { up, front } = hold;
  for (let i = 0; i < amount; i++) {
    if (axis === 'x') [up, front] = [front, OPPOSITE[up]];
    else if (axis === 'y') front = rightOf({ up, front });
    else up = OPPOSITE[rightOf({ up, front })];
  }
  return { up, front };
}
