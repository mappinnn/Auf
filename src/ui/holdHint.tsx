import type { ComponentChildren } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import type { Face, Hold } from '../cube/geometry';
import type { Asked } from '../cube/holdCheck';
import { COLOR_NAMES, FACE_COLORS } from '../view/colors';
import { cube } from './cube';
import { askForHold, holding, isHeld } from './holding';
import { Icon, LiveCube } from './parts';

/** Seen like the big cube: a little from above, and a little from the right. */
const VIEW = { pitch: 0.48, yaw: 0.58 };
const [cosPitch, sinPitch, cosYaw, sinYaw] = [Math.cos(VIEW.pitch), Math.sin(VIEW.pitch), Math.cos(VIEW.yaw), Math.sin(VIEW.yaw)];
/** Where a point of the cube is in the picture. Its edges are 2 long. */
const project = ([x, y, z]: number[]) => [x * cosYaw - z * sinYaw, -(y * cosPitch - (x * sinYaw + z * cosYaw) * sinPitch)].map((n) => (n * 32 + 50).toFixed(1)).join();
const outline = [[-1, 1, -1], [1, 1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, 1]].map(project).join(' ');

/** For each side, the place of something that is `a` to the right of its middle and `b` below it. */
const SIDES = [
  { side: 'up', at: (a: number, b: number) => [a, 1, b] },
  { side: 'front', at: (a: number, b: number) => [a, -b, 1] },
  { side: 'right', at: (a: number, b: number) => [1, -b, -a] },
] as const;
const CELLS = Array.from({ length: 9 }, (_, i) => [(i % 3) - 1, Math.floor(i / 3) - 1]);

/** The cube as it should be held. Only the two sides that count have a colour. */
function HoldPicture({ up, front }: Asked) {
  const colors = { up: FACE_COLORS[up], front: front && FACE_COLORS[front], right: null };
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <polygon class="body" points={outline} />
      {SIDES.flatMap(({ side, at }) =>
        CELLS.map(([column, row]) => {
          const [x, y, half] = [column * 0.63, row * 0.63, 0.22];
          const points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => project(at(x + a * half, y + b * half))).join(' ');
          const fill = colors[side] ?? 'var(--blank)';
          return <polygon key={side + column + row} class="sticker" points={points} fill={fill} stroke={fill} />;
        }),
      )}
      <polygon class="ring" points={outline} />
    </svg>
  );
}

function Part({ face, where, isRight, children }: { face: Face; where: string; isRight: boolean; children?: ComponentChildren }) {
  const name = COLOR_NAMES[face];
  return (
    <li data-right={isRight}>
      <i>{isRight && <Icon name="check" />}</i>
      <span>
        {name[0].toUpperCase() + name.slice(1)} {where}
        {children}
      </span>
    </li>
  );
}

/** Shows how to hold the cube before something starts, and what is right already. A green line says that it can start. */
export function HoldHint({ up, front, isQuiet = false }: Asked & { isQuiet?: boolean }) {
  useLayoutEffect(() => askForHold({ up, front }), [up, front]);
  const now = holding.value;
  // Whoever has read it once only needs it again when something is wrong.
  if (isQuiet && !now) return null;
  return (
    <div class="hold-hint" data-ready={isHeld.value} data-quiet={isQuiet}>
      <HoldPicture up={up} front={front} />
      <ul>
        <Part face={up} where="on top" isRight={!!now?.top} />
        {front && (
          <Part face={front} where="in front" isRight={!!now?.front}>
            {now?.isLevel && <small>Tilt it up a little</small>}
          </Part>
        )}
      </ul>
    </div>
  );
}

/** The live cube, with a hint next to it as long as the page asks for a hold. */
export function HeldCube({ ask, isQuiet, children }: { ask: Asked | null; isQuiet?: boolean; children?: ComponentChildren }) {
  return (
    <div class="board">
      <LiveCube />
      {ask && cube.value && <HoldHint {...ask} isQuiet={isQuiet} />}
      {children}
    </div>
  );
}

/** What to do before the first turn, in words. As soon as the cube is held right, it says what comes next. */
export function HoldNote({ up, front, how, children }: Hold & { how?: string; children: ComponentChildren }) {
  if (!isHeld.value) return <>{how ?? `Hold the cube with ${COLOR_NAMES[up]} on top and ${COLOR_NAMES[front]} in front.`}</>;
  return (
    <>
      <span class="held">Ready.</span> {children}
    </>
  );
}
