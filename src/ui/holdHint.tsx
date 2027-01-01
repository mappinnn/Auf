import type { ComponentChildren } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import { rightOf, type Hold } from '../cube/geometry';
import type { Asked } from '../cube/holdCheck';
import { COLOR_NAMES, faceColors } from '../view/colors';
import { cube } from './cube';
import { askForHold, isHeld } from './holding';
import { LiveCube } from './parts';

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

/** The cube as it should be held, for a page where the big one is busy with something else. */
function HoldPicture({ up, front }: Hold) {
  const colors = { up, front, right: rightOf({ up, front }) };
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <polygon class="body" points={outline} />
      {SIDES.flatMap(({ side, at }) =>
        CELLS.map(([column, row]) => {
          const [x, y, half] = [column * 0.63, row * 0.63, 0.22];
          const points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => project(at(x + a * half, y + b * half))).join(' ');
          const fill = faceColors.value[colors[side]];
          return <polygon key={side + column + row} class="sticker" points={points} fill={fill} stroke={fill} />;
        }),
      )}
      <polygon class="ring" points={outline} />
    </svg>
  );
}

/** Watches how the cube is held as long as something waits for that. A green glow around the cube says that it can start. */
export function useHold(ask: Asked | null): void {
  const [up, front] = cube.value && ask ? [ask.up, ask.front] : [null, null];
  useLayoutEffect(() => (up ? askForHold({ up, front }) : undefined), [up, front]);
}

/** The live cube, with a green glow around it as soon as it is held as the page asks for. */
export function HeldCube({ ask, children }: { ask: Asked | null; children?: ComponentChildren }) {
  useHold(ask);
  return (
    <div class="board">
      <LiveCube />
      {children}
    </div>
  );
}

/** How to hold the cube, as a picture and in words. */
export function HoldCard({ up, front, children }: Hold & { children: ComponentChildren }) {
  useHold({ up, front });
  return (
    <div class="hold-card" data-ready={isHeld.value} role="status">
      <HoldPicture up={up} front={front} />
      <span>
        <HoldNote up={up} front={front}>
          {children}
        </HoldNote>
      </span>
    </div>
  );
}

/** How to hold the cube, in words. It stays until the first turn, because only the glow says whether it is held right. */
export function HoldNote({ up, front, children }: Hold & { children?: ComponentChildren }) {
  return (
    <>
      Hold {COLOR_NAMES[up]} on top, {COLOR_NAMES[front]} in front. {children}
    </>
  );
}
