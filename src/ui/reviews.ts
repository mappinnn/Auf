import { askInReviews } from '../data/deck';
import { hush, noteNow, tell } from './parts';

/** The last note about the reviews. */
let note: object | null = null;

/** Adds cases to the reviews or takes them out. With a text, the user can take it back. */
export function changeReviews(ids: string[], isWanted: boolean, text = ''): void {
  const undo = askInReviews(ids, isWanted);
  if (note && note === noteNow()) hush(); // It is about an earlier change.
  if (!text) return;
  tell(text, undo);
  note = noteNow();
}
