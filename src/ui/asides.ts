import { batch } from '@preact/signals';
import { place, type PlaceKind } from '../data/store';
import { closeWindows } from './windows';

const DEPTH: Record<PlaceKind, number> = { own: 0, guest: 1, demo: 2 };

/** Somebody who loads the page again goes on with what they were doing. After so long, they start something new. */
export const KEEP = 12 * 60 * 60 * 1000;

/** Something that is under way, such as a training, and belongs to whoever is solving at the moment. */
export interface Aside<T> {
  read(): T;
  /** Stops what is going on. The page shows somebody else's results already. */
  stop(): void;
  write(value: T): void;
  /** What a guest or the demo cube begins with. */
  fresh(kind: PlaceKind, before: T): T;
  /** What goes on afterwards. */
  back(kept: T, latest: T, from: PlaceKind): T;
}

/** Results of the user, a guest and the demo cube never mix, so each has its own training. Returns what the user has under way. */
export function keepApart<T>({ read, stop, write, fresh, back }: Aside<T>): () => T {
  const kept: { kind: PlaceKind; value: T }[] = [];
  let now = place.peek();
  place.subscribe((next) => {
    if (next === now) return;
    const before = now;
    now = next;
    batch(() => {
      stop();
      const latest = read();
      if (DEPTH[next] > DEPTH[before]) {
        kept.push({ kind: before, value: latest });
        write(fresh(next, latest));
      } else {
        write(back(kept.pop()!.value, latest, before));
      }
    });
  });
  return () => (kept.length ? kept[0].value : read());
}

/** Only one training at a time, because all of them use the same cube. Whoever starts one closes the others. */
export interface Training {
  isOpen(): boolean;
  /** What to tell when another one takes its place. Empty if nothing gets lost. */
  parting(): string;
  close(): void;
}

const trainings: Training[] = [];

export function register(training: Training): Training {
  trainings.push(training);
  return training;
}

/** Closes every other training and the windows in front of the page. Returns what to tell about the trainings. */
export function replaceOthers(mine: Training): string {
  const others = trainings.filter((other) => other !== mine && other.isOpen());
  closeWindows();
  const words = others.map((other) => other.parting()).filter(Boolean);
  others.forEach((other) => other.close());
  return words.join(' ');
}

/** Whether a training is under way, shown or waiting. */
export const isTraining = (): boolean => trainings.some((training) => training.isOpen());
