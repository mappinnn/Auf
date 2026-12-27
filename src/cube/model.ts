import { FACES, OPPOSITE, TURNS, holdMap, type Face, type Hold } from './geometry';

export { FACES, type Face } from './geometry';

/** One turn of an outer layer. `amount` counts clockwise quarter turns: 3 means counterclockwise. */
export interface Turn {
  face: Face;
  amount: 1 | 2 | 3;
}

/** Colours of all 54 stickers, face by face in `FACES` order. */
export type Facelets = string;

export const SOLVED: Facelets = FACES.map((face) => face.repeat(9)).join('');

export const isOpposite = (a: Face, b: Face) => OPPOSITE[a] === b;

export const formatTurn = ({ face, amount }: Turn) => face + ['', '', '2', "'"][amount];

export const formatTurns = (turns: Turn[]) => turns.map(formatTurn).join(' ');

/** Reads face turns only. `notation.ts` reads complete algorithms. */
export function parseTurns(text: string): Turn[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const match = /^([URFDLB])(2?)('?)$/.exec(token);
      if (!match) throw new Error(`"${token}" is not a face turn`);
      return { face: match[1] as Face, amount: match[2] ? 2 : match[3] ? 3 : 1 };
    });
}

export function invert(turns: Turn[]): Turn[] {
  return turns.map(({ face, amount }) => ({ face, amount: (4 - amount) as Turn['amount'] })).reverse();
}

/**
 * Adds a turn to a sequence and merges what belongs together: R R becomes R2, R R' disappears.
 * Opposite layers don't affect each other, so R L R' becomes L.
 */
export function appendTurn(turns: Turn[], turn: Turn): Turn[] {
  const last = turns.length - 1;
  let at = -1;
  if (turns[last]?.face === turn.face) at = last;
  else if (last > 0 && isOpposite(turns[last].face, turn.face) && turns[last - 1].face === turn.face) at = last - 1;
  if (at < 0) return [...turns, turn];

  const amount = (turns[at].amount + turn.amount) % 4;
  const result = turns.slice();
  if (amount === 0) result.splice(at, 1);
  else result[at] = { face: turn.face, amount: amount as Turn['amount'] };
  return result;
}

export const simplify = (turns: Turn[]) => turns.reduce(appendTurn, [] as Turn[]);

/**
 * The turns as somebody made them, from the quarter turns that the cube tells. Two in a row the same way are a half
 * turn, also with only the opposite layer in between. Unlike in `simplify`, turns that were taken back stay.
 */
export function asMade(quarters: Turn[]): Turn[] {
  const made: Turn[] = [];
  for (const turn of quarters) {
    const last = made.length - 1;
    const at = last > 0 && isOpposite(made[last].face, turn.face) ? last - 1 : last;
    const before = made[at];
    if (before?.face === turn.face && before.amount === turn.amount && turn.amount !== 2) made[at] = { face: turn.face, amount: 2 };
    else made.push(turn);
  }
  return made;
}

export function applyTurn(facelets: Facelets, { face, amount }: Turn): Facelets {
  const from = TURNS[face][amount];
  let result = '';
  for (let i = 0; i < 54; i++) result += facelets[from[i]];
  return result;
}

export const applyTurns = (facelets: Facelets, turns: Turn[]): Facelets => turns.reduce(applyTurn, facelets);

/** The cube as its holder sees it: positions and colours named after the holder's faces. */
export function seenFrom(facelets: Facelets, hold: Hold): Facelets {
  const { stickers, toHolder } = holdMap(hold);
  let result = '';
  for (let i = 0; i < 54; i++) result += toHolder[facelets[stickers[i]] as Face] ?? facelets[stickers[i]];
  return result;
}
