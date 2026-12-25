import { formatAlg, isRotation, parseAlg, type Move } from '../cube/notation';

/** So many turns can be remembered at once, but fewer than the least are hardly a part. */
const [LEAST, IDEAL, MOST] = [2, 4, 6];
/** Whoever wrote the algorithm put turns in brackets that belong together. */
const CUT_IN_BRACKETS = 6;
/** Sequences that many algorithms share. Whoever has met one of them before already knows that part. */
const TRIGGERS = new Set([
  "R U R'", "R U' R'", "R U2 R'", "R U R' U", "R U R' U'", "U R U' R'", "R U' R' U'", "R' U' R U", "R' U' R U'", "L' U' L U",
  "R' F R F'", "F R U R' U' F'", "f R U R' U' f'",
]);
const KNOWN = 3;

const sizeOf = (moves: Move[]) => moves.filter((move) => !isRotation(move)).length;

/** How badly these moves work as a part, or null if they are too many or too few. */
function costOf(moves: Move[], next: Move | undefined): number | null {
  const size = sizeOf(moves);
  if (size < LEAST || size > MOST) return null;
  // Whoever turns the whole cube does it for the turns after that.
  if (next && isRotation(moves.at(-1)!)) return null;
  if (TRIGGERS.has(formatAlg(moves))) return -KNOWN;
  // Turns before the first brackets have no group of their own.
  const isCut = !!next && next.group > 0 && next.group === moves.at(-1)!.group;
  return (size - IDEAL) ** 2 + (isCut ? CUT_IN_BRACKETS : 0);
}

/** Splits an algorithm into parts of a few turns each, preferably where one thought ends and the next begins. */
export function splitAlg(alg: string): Move[][] {
  const moves = parseAlg(alg);
  if (sizeOf(moves) <= MOST) return [moves];
  /** For every number of moves, the best way to split them. */
  const best: ({ cost: number; parts: Move[][] } | null)[] = [{ cost: 0, parts: [] }];
  for (let end = 1; end <= moves.length; end++) {
    best[end] = null;
    for (let from = 0; from < end; from++) {
      const before = best[from];
      const part = moves.slice(from, end);
      const cost = costOf(part, moves[end]);
      if (!before || cost === null) continue;
      const total = before.cost + cost;
      if (total < (best[end]?.cost ?? Infinity)) best[end] = { cost: total, parts: [...before.parts, part] };
    }
  }
  return best[moves.length]?.parts ?? [moves];
}
