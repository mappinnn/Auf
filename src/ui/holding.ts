import { computed, signal } from '@preact/signals';
import { sameHold, type Hold } from '../cube/geometry';
import type { Asked, Holding } from '../cube/holdCheck';
import { holdingNow, liveView, showHeld, teachHold } from './cube';

/** How the page wants the cube to be held before something starts. */
let asked: Asked | null = null;
/** This is how the picture shows the cube. Null as long as nobody knows how it is held. */
let shown: Hold | null = null;
/** How far the user is with that. Null if nobody asks, or if the cube has no sensor. */
export const holding = signal<Holding | null>(null);
/** The cube is held right, so it can start. */
export const isHeld = computed(() => !!holding.value?.top && holding.value.front);

/** So often, in milliseconds, the app looks at how the cube is held. */
const EVERY = 100;
let timer: ReturnType<typeof setInterval>;

/** Watches how the cube is held until the returned function is called. */
export function askForHold(next: Asked): () => void {
  clearInterval(timer);
  asked = next;
  shown = null;
  look(null);
  timer = setInterval(() => look(holding.peek()), EVERY);
  return () => {
    // Another page may have asked for something else already.
    if (asked !== next) return;
    clearInterval(timer);
    asked = null;
    tell(null);
  };
}

function look(before: Holding | null): void {
  const now = holdingNow(asked!, before);
  const { up, front } = asked!;
  const held = now?.front && front ? { up, front } : now?.seen;
  // Only when it changes, because the picture can also be turned with the mouse.
  if (held && !(shown && sameHold(held, shown)) && showHeld(held)) shown = held;
  if (JSON.stringify(now) !== JSON.stringify(before)) tell(now);
}

function tell(now: Holding | null): void {
  const wasHeld = isHeld.peek();
  holding.value = now;
  if (isHeld.peek() !== wasHeld) liveView().view.outline(!wasHeld);
}

/** The user says that the cube is held as the page asks for, whatever the app believes. */
export function resetView(): void {
  if (asked?.front) teachHold({ up: asked.up, front: asked.front });
  liveView().view.resetOrientation();
}
