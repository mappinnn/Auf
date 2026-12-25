import { FACES, OPPOSITE, type Face } from '../cube/geometry';

/** A piece of the tunnel is as long as it is wide, like a cube that is seen from inside. */
export const SECTION = 12;
/** How far the walls are from the middle. */
const RADIUS = SECTION / 2;

/** Where a sticker is: which wall, which column and row on it, and how many sections came before. */
interface Spot {
  wall: number;
  lane: number;
  row: number;
  section: number;
  /** A triangle that points the other way. */
  isFlipped: boolean;
}

/** What the tunnel is made of for a while. */
export interface Look {
  name: string;
  /** So many points lead there. */
  from: number;
  shape: 'square' | 'triangle' | 'cube';
  walls: number;
  /** Stickers side by side on a wall, and one behind the other in a section. */
  lanes: number;
  rows: number;
  /** How much of its colour every sticker shows without a streak, from 0 to 1. */
  light: number;
  /** What the tunnel does besides flying by. */
  move?: 'layers' | 'spiral' | 'breath' | 'shine';
  paint(spot: Spot, random: () => number): Face;
}

/** The sides of a cube that is flown through from front to back, the floor first. */
const SIDES: Face[] = ['D', 'R', 'U', 'L', 'F', 'B'];
const anyFace = (_: Spot, random: () => number): Face => FACES[Math.floor(random() * FACES.length)];

/** One after the other, the more points there are. Early ones follow each other quickly, so that every round sees some. */
export const LOOKS: Look[] = [
  { name: 'Scrambled', from: 0, shape: 'square', walls: 4, lanes: 3, rows: 3, light: 0, paint: anyFace },
  {
    name: 'Checkerboard',
    from: 10,
    shape: 'square',
    walls: 4,
    lanes: 3,
    rows: 3,
    light: 0.55,
    paint: ({ wall, lane, row, section }) => ((lane + row + section) % 2 ? OPPOSITE[SIDES[wall]] : SIDES[wall]),
  },
  { name: 'Turning layers', from: 20, shape: 'square', walls: 4, lanes: 3, rows: 3, light: 0.55, move: 'layers', paint: ({ wall }) => SIDES[wall] },
  {
    name: 'Pyraminx',
    from: 32,
    shape: 'triangle',
    walls: 3,
    lanes: 3,
    rows: 2,
    light: 0.5,
    paint: ({ wall, isFlipped, section }) => (['F', 'R', 'B', 'D'] as const)[(wall + (isFlipped ? 1 : 0) + section) % 4],
  },
  { name: 'Open space', from: 45, shape: 'cube', walls: 1, lanes: 9, rows: 1, light: 0.5, paint: anyFace },
  {
    name: 'Five by five',
    from: 60,
    shape: 'square',
    walls: 4,
    lanes: 5,
    rows: 5,
    light: 0.5,
    // Squares in squares, as cubers like to make them.
    paint: ({ wall, lane, row }) => SIDES[(wall + Math.max(Math.abs(lane - 2), Math.abs(row - 2))) % 4],
  },
  { name: 'Megaminx', from: 75, shape: 'square', walls: 5, lanes: 3, rows: 4, light: 0.5, move: 'spiral', paint: ({ wall, section }) => SIDES[(wall + section) % 6] },
  {
    name: 'Corkscrew',
    from: 90,
    shape: 'square',
    walls: 4,
    lanes: 3,
    rows: 3,
    light: 0.55,
    move: 'spiral',
    paint: ({ wall, lane, row, section }) => SIDES[(wall * 3 + lane + section * 3 + row) % 6],
  },
  { name: 'Two by two', from: 110, shape: 'square', walls: 4, lanes: 2, rows: 2, light: 0.6, move: 'breath', paint: anyFace },
  { name: 'Solved', from: 130, shape: 'square', walls: 4, lanes: 3, rows: 3, light: 1, move: 'shine', paint: ({ wall }) => SIDES[wall] },
];

/** Whoever gets even further sees the looks again, except for the first one. */
const AGAIN_AFTER = 15;
const LAST = LOOKS.length - 1;

/** Counts the looks that a player has come through. */
export function stageOf(points: number): number {
  const reached = LOOKS.findLastIndex(({ from }) => points >= from);
  return reached < LAST ? Math.max(0, reached) : LAST + Math.floor((points - LOOKS[LAST].from) / AGAIN_AFTER);
}

export const lookOf = (stage: number): Look => LOOKS[stage <= LAST ? stage : 1 + ((stage - LAST - 1) % LAST)];

export interface Tile {
  shape: Look['shape'];
  /** Which way it is from the middle, and how far. The floor has the angle 0. */
  angle: number;
  out: number;
  /** Its middle on the wall, and along the tunnel from where the section begins. */
  across: number;
  along: number;
  width: number;
  depth: number;
  isFlipped: boolean;
  row: number;
  color: Face;
  /** With so much energy, it begins to show its colour. */
  from: number;
  /** Shines in white, because something new begins here. */
  isGate: boolean;
}

/** Part of a sticker's place that it fills. */
const FILLED = 0.92;
const FILLED_TRIANGLE = 0.84;

/** Everything in one section of the tunnel. */
export function tilesOf(look: Look, section: number, isGate = false, random: () => number = Math.random): Tile[] {
  const { shape, walls, lanes, rows, paint } = look;
  const spread = (from: number, to: number) => from + random() * (to - from);
  if (shape === 'cube') {
    // Far enough from the middle to fly past the player's own cube.
    const cubes = Array.from({ length: lanes }, (_, lane): Tile => {
      const size = spread(1.7, 3.1);
      return {
        shape, angle: ((lane + random()) / lanes) * 2 * Math.PI, out: spread(6.5, 14), across: 0, along: random() * SECTION, width: size, depth: size,
        isFlipped: false, row: 0, color: paint({ wall: 0, lane, row: 0, section, isFlipped: false }, random), from: random() * 0.4, isGate: false,
      };
    });
    // Without walls, a ring of stickers shows where it begins.
    return isGate ? [...tilesOf(LOOKS[0], section, true, random).filter(({ row }) => row === 0), ...cubes] : cubes;
  }

  const width = (2 * RADIUS * Math.tan(Math.PI / walls)) / lanes;
  const depth = SECTION / rows;
  const from = () => (look.light ? random() * 0.35 : random());
  const tiles: Tile[] = [];
  for (let wall = 0; wall < walls; wall++) {
    for (let row = 0; row < rows; row++) {
      for (let lane = 0; lane < lanes; lane++) {
        for (const isFlipped of shape === 'triangle' && lane < lanes - 1 ? [false, true] : [false]) {
          const filled = shape === 'triangle' ? FILLED_TRIANGLE : FILLED;
          tiles.push({
            shape,
            angle: (wall / walls) * 2 * Math.PI,
            out: RADIUS,
            across: (lane - (lanes - 1) / 2 + (isFlipped ? 0.5 : 0)) * width,
            along: (row + 0.5) * depth,
            width: width * filled,
            depth: depth * filled,
            isFlipped,
            row,
            color: paint({ wall, lane, row, section, isFlipped }, random),
            from: from(),
            isGate: isGate && row === 0,
          });
        }
      }
    }
  }
  return tiles;
}
