import { parseAlg, type Move } from './notation';

/** What the letters of an algorithm mean, for somebody who sees them for the first time. */

/** Clockwise is always seen from the outside, which is easy to get wrong for the sides that nobody looks at. */
const SEEN: Partial<Record<Move['name'], string>> = { L: 'from the left', B: 'from behind', D: 'from below', l: 'from the left', b: 'from behind', d: 'from below' };
const LAYERS: Partial<Record<Move['name'], string>> = {
  U: 'the top',
  R: 'the right side',
  F: 'the front',
  D: 'the bottom',
  L: 'the left side',
  B: 'the back',
  u: 'the top two layers',
  r: 'the right two layers',
  f: 'the front two layers',
  d: 'the bottom two layers',
  l: 'the left two layers',
  b: 'the back two layers',
};
/** Layers in the middle and the whole cube, a quarter turn forth and back. */
const WAYS: Partial<Record<Move['name'], [what: string, forth: string, back: string]>> = {
  M: ['the middle layer between left and right', 'down', 'up'],
  E: ['the middle layer between top and bottom', 'to the right', 'to the left'],
  S: ['the middle layer between front and back', 'clockwise', 'anticlockwise'],
  x: ['the whole cube', 'away from you', 'towards you'],
  y: ['the whole cube', 'to the left', 'to the right'],
  z: ['the whole cube', 'clockwise', 'anticlockwise'],
};

/** "the right side clockwise". */
export function describeMove({ name, amount }: Pick<Move, 'name' | 'amount'>): string {
  const ways = WAYS[name];
  if (ways) return `${ways[0]} ${amount === 2 ? 'halfway round' : ways[amount === 1 ? 1 : 2]}`;
  if (amount === 2) return `${LAYERS[name]} halfway round`;
  return `${LAYERS[name]} ${amount === 1 ? 'clockwise' : 'anticlockwise'}${SEEN[name] ? `, seen ${SEEN[name]}` : ''}`;
}

/** "y': turn the whole cube to the right. R: turn the right side clockwise." */
export const explainLetters = (letters: string[]): string => letters.map((text) => `${text}: turn ${describeMove(parseAlg(text)[0])}.`).join(' ');
