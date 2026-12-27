import { PICTURE_HOLD, pictureOf, type AlgCase } from '../algs/library';
import { FACELETS, holdMap, type Face, type Hold } from '../cube/geometry';
import { applyTurns, SOLVED, type Facelets } from '../cube/model';
import { inverseOf, parseAlg } from '../cube/notation';
import { settings } from '../data/store';
import { trainingHold } from '../train/hold';
import { COLOR_NAMES, FACE_COLORS } from '../view/colors';
import { showCase } from './windows';

/** J Perm names groups for a white cross. */
export const groupName = (name: string): string => name.replace('white', COLOR_NAMES[settings.value.cross]);

const BLANK = 'var(--blank)';

/** F2L from the front right corner, last layer from above. */
export function CasePicture({ item, size = 88 }: { item: AlgCase; size?: number }) {
  const { toCube } = holdMap(trainingHold(settings.value.cross));
  const stickers = pictureOf(item);
  const fill = (i: number) => (stickers[i] === '.' ? BLANK : FACE_COLORS[toCube[stickers[i] as Face]]);
  return (
    <svg class="case-picture" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      {item.stage === 'f2l' ? <CornerView fill={fill} /> : <TopView item={item} fill={fill} showArrows={size > 50} />}
    </svg>
  );
}

/**
 * The cube from a corner above the front, with everything grey that doesn't matter.
 *
 * @param isLit whether a sticker keeps its colour
 */
export function CubePicture({ facelets, hold, isLit = () => true, size = 96, class: className = '' }: { facelets: Facelets; hold: Hold; isLit?: (index: number) => boolean; size?: number; class?: string }) {
  const { stickers } = holdMap(hold);
  const fill = (i: number) => (isLit(stickers[i]) ? FACE_COLORS[facelets[stickers[i]] as Face] : BLANK);
  return (
    <svg class={`case-picture ${className}`} viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <CornerView fill={fill} />
    </svg>
  );
}

type Fill = (index: number) => string;

function CornerView({ fill }: { fill: Fill }) {
  // The three visible faces as parallelograms: where they start and which way rows and columns go.
  const [w, h] = [42 / 3, 24 / 3];
  const down = 47 / 3;
  const faces: { first: number; origin: [number, number]; right: [number, number]; below: [number, number] }[] = [
    { first: 0, origin: [50, 3], right: [w, h], below: [-w, h] }, // U, seen with the back corner on top
    { first: 18, origin: [8, 27], right: [w, h], below: [0, down] }, // F
    { first: 9, origin: [50, 51], right: [w, -h], below: [0, down] }, // R
  ];
  return (
    <g stroke="var(--cube)" stroke-width="2" stroke-linejoin="round">
      {faces.flatMap(({ first, origin, right, below }) =>
        Array.from({ length: 9 }, (_, i) => {
          const [row, column] = [Math.floor(i / 3), i % 3];
          const x = origin[0] + right[0] * column + below[0] * row;
          const y = origin[1] + right[1] * column + below[1] * row;
          const points = [
            [x, y],
            [x + right[0], y + right[1]],
            [x + right[0] + below[0], y + right[1] + below[1]],
            [x + below[0], y + below[1]],
          ];
          return <polygon key={first + i} points={points.map((p) => p.map((n) => n.toFixed(2)).join()).join(' ')} fill={fill(first + i)} />;
        }),
      )}
    </g>
  );
}

function TopView({ item, fill, showArrows }: { item: AlgCase; fill: Fill; showArrows: boolean }) {
  const [start, cell] = [17, 22];
  const showSides = item.stage !== 'oll-edges';
  return (
    <>
      <rect x={start - 1} y={start - 1} width={cell * 3 + 2} height={cell * 3 + 2} rx="5" fill="var(--cube)" />
      {FACELETS.map(({ face, piece: [x, y, z] }, i) => {
        if (y !== 1) return null;
        const [column, row] = [x + 1, z + 1];
        if (face === 'U') {
          return (
            <rect key={i} x={start + column * cell + 1} y={start + row * cell + 1} width={cell - 2} height={cell - 2} rx="3" fill={fill(i)} />
          );
        }
        if (!showSides || fill(i) === BLANK) return null;
        // Side stickers as thin bars around the top.
        const isFrontOrBack = face === 'F' || face === 'B';
        const [bx, by] = isFrontOrBack
          ? [start + column * cell + 2, face === 'B' ? 5 : 88]
          : [face === 'L' ? 5 : 88, start + row * cell + 2];
        return (
          <rect key={i} x={bx} y={by} width={isFrontOrBack ? cell - 4 : 7} height={isFrontOrBack ? 7 : cell - 4} rx="2"
            fill={fill(i)} stroke="var(--cube)" stroke-width="1" />
        );
      })}
      {showArrows && (item.stage === 'pll' || item.stage === 'pll-corners') && <Arrows item={item} centre={(n) => start + (n + 0.5) * cell} />}
    </>
  );
}

type Place = [x: number, z: number];

/** The colours of every piece in the top layer, or the faces it sits between. */
function topPieces(read: (index: number) => string): { place: Place; colors: string }[] {
  const colors = new Map<string, string[]>();
  FACELETS.forEach(({ piece: [x, y, z] }, i) => {
    if (y === 1) colors.set(`${x},${z}`, [...(colors.get(`${x},${z}`) ?? []), read(i)]);
  });
  return [...colors].map(([place, list]) => ({ place: place.split(',').map(Number) as Place, colors: list.sort().join('') }));
}

const HOMES = topPieces((i) => FACELETS[i].face);
const turned = ([x, z]: Place, times: number): Place => (times === 0 ? [x, z] : turned([-z, x], times - 1));

/** Which pieces of the last layer change places, and where to. */
export function swaps(item: AlgCase): [from: Place, to: Place][] {
  const facelets = applyTurns(SOLVED, inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD));
  const pieces = topPieces((i) => facelets[i]).filter(({ colors }) => item.stage === 'pll' || colors.length === 3);
  // Some algorithms leave the whole layer turned, which is no part of the case. So the fewest arrows win.
  // Of as many, the usual drawing has them split evenly (three and three in G perms) or on edges (H perm).
  const effort = (list: [Place, Place][]) => {
    const edges = list.filter(([[x, z]]) => x === 0 || z === 0).length;
    const corners = list.length - edges;
    return list.length * 100 + Math.max(edges, corners) * 10 + corners;
  };
  const options = [0, 1, 2, 3].map((times) =>
    pieces.flatMap(({ place, colors }): [Place, Place][] => {
      const home = turned(HOMES.find((other) => other.colors === colors)!.place, times);
      return home[0] === place[0] && home[1] === place[1] ? [] : [[place, home]];
    }),
  );
  return options.reduce((best, option) => (effort(option) < effort(best) ? option : best));
}

/** Where the pieces of the last layer have to go. */
function Arrows({ item, centre }: { item: AlgCase; centre: (cell: number) => number }) {
  const at = ([x, z]: Place) => [centre(x + 1), centre(z + 1)];
  return (
    <g stroke="#15191c" fill="#15191c" stroke-width="2.4" stroke-linecap="round">
      {swaps(item).map(([from, to]) => {
        const [[x1, y1], [x2, y2]] = [at(from), at(to)];
        const length = Math.hypot(x2 - x1, y2 - y1);
        const [dx, dy] = [(x2 - x1) / length, (y2 - y1) / length];
        const [sx, sy, ex, ey] = [x1 + dx * 3, y1 + dy * 3, x2 - dx * 4, y2 - dy * 4];
        const head = [
          [ex, ey],
          [ex - dx * 7 - dy * 4, ey - dy * 7 + dx * 4],
          [ex - dx * 7 + dy * 4, ey - dy * 7 - dx * 4],
        ];
        return (
          <g key={from.join()}>
            <line x1={sx} y1={sy} x2={ex - dx * 5} y2={ey - dy * 5} />
            <polygon points={head.map((p) => p.map((n) => n.toFixed(1)).join()).join(' ')} stroke="none" />
          </g>
        );
      })}
    </g>
  );
}

/** A case with its picture. A tap shows everything about it. */
export function CaseLink({ item, size = 40 }: { item: AlgCase; size?: number }) {
  return (
    <button type="button" class="case-link" onClick={() => showCase(item.id)}>
      <CasePicture item={item} size={size} />
      {item.label}
    </button>
  );
}
