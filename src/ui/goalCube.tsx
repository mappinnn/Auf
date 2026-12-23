import { STICKERS } from '../timer/goal';

/** The cube of the icon, seen from the corner. Its stickers get their colours one by one on the way to the goal. */

const X = Math.sqrt(3) / 2;
const SIZE = 100;
/** The corner in front is in the middle. Each face goes from there in two directions. */
const FACES = [
  { color: '#ffd21f', dark: '#465158', a: [-X, -0.5], b: [X, -0.5] },
  { color: '#0aa14f', dark: '#323c42', a: [-X, -0.5], b: [0, 1] },
  { color: '#ff7a1a', dark: '#222a2e', a: [X, -0.5], b: [0, 1] },
] as const;

const GAP = 0.1;

const stickers = FACES.flatMap(({ color, dark, a, b }, face) =>
  Array.from({ length: 9 }, (_, i) => {
    const [m, n] = [i % 3, Math.floor(i / 3)];
    const point = (u: number, v: number) => [a[0] * u + b[0] * v, a[1] * u + b[1] * v].map((value) => ((value * SIZE) / 3).toFixed(2)).join();
    const [from, to] = [GAP, 1 - GAP];
    return {
      color,
      dark,
      // The corner in front comes last, as in the icon.
      order: (m + n + 1) * 10 + Math.abs(m - n) + face / 3,
      points: [point(m + from, n + from), point(m + to, n + from), point(m + to, n + to), point(m + from, n + to)].join(' '),
    };
  }),
).sort((p, q) => q.order - p.order);

const outline = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * 60 - 90) * (Math.PI / 180)), Math.sin((i * 60 - 90) * (Math.PI / 180))].map((v) => (v * SIZE).toFixed(2)).join()).join(' ');

/** @param showsNext marks the sticker that comes next */
export function GoalCube({ count, size, showsNext = false }: { count: number; size: number; showsNext?: boolean }) {
  return (
    <svg class="goal-cube" viewBox="-108 -108 216 216" width={size} height={size} role="img" aria-label={`${count} of ${STICKERS} stickers have their colour`}>
      <polygon points={outline} class="goal-body" />
      {stickers.map(({ color, dark, points }, i) => {
        const fill = i < count ? color : dark;
        return <polygon key={points} points={points} fill={fill} stroke={fill} class={showsNext && i === count ? 'next' : i < count ? 'lit' : ''} style={{ '--color': color, '--i': i }} />;
      })}
    </svg>
  );
}
