import { signal } from '@preact/signals';

export const PAGES = ['timer', 'goal', 'train', 'review', 'statistics'] as const;
export type Page = (typeof PAGES)[number];

const read = (): Page => PAGES.find((page) => location.hash === `#${page}`) ?? 'timer';

export const page = signal<Page>(read());

export function goTo(next: Page): void {
  location.hash = next;
  page.value = next; // the event below comes only after other work
}

window.addEventListener('hashchange', () => void (page.value = read()));

/** What the train page shows. */
export type TrainArea = 'algorithms' | 'cross' | 'guided' | 'tactics' | 'game';
export const trainArea = signal<TrainArea>('algorithms');
