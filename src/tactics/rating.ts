import type { TacticTry } from '../data/records';
import { dayOf } from '../train/review';
import { THEME_IDS, THEMES, type Theme } from './themes';

/** A rating like in chess: it rises with every puzzle that is solved at the first try, and more with hard ones. */

/** Easy puzzles first. */
export const FIRST_RATING = 700;
const LEAST = 300;

/** The first puzzles change a lot, because the app doesn't know the user yet. */
const weightAfter = (count: number) => (count < 10 ? 80 : count < 30 ? 48 : 28);

/** The rating after a puzzle. */
export function nextRating(rating: number, level: number, solved: boolean, count: number): number {
  const expected = 1 / (1 + 10 ** ((level - rating) / 400));
  return Math.max(LEAST, Math.round(rating + weightAfter(count) * ((solved ? 1 : 0) - expected)));
}

/** The rating after every puzzle. Worked out from all of them, so that it stays right when tries from elsewhere come in. */
export function ratingsOf(tries: TacticTry[]): number[] {
  let rating = FIRST_RATING;
  return tries.map(({ level, solved }, i) => (rating = nextRating(rating, level, solved, i)));
}

export const ratingOf = (tries: TacticTry[]): number => ratingsOf(tries).at(-1) ?? FIRST_RATING;

/** Puzzles are a little easier or harder than the rating, so that no two are alike. */
const SPREAD = 150;
/** Somebody who has just missed a kind of puzzle gets an easier one of it, and the other way round. */
const STEP = 80;

/** Which puzzle comes next. */
export function nextWish(tries: TacticTry[], choice: Theme | 'mix', random = Math.random): { theme: Theme; turns: number } {
  const theme = choice === 'mix' ? nextTheme(tries, random) : choice;
  const last = tries.filter((item) => item.theme === theme).slice(-2);
  const run = last.length === 0 ? 0 : !last.at(-1)!.solved ? -STEP : last.length === 2 && last.every(({ solved }) => solved) ? STEP : 0;
  const target = ratingOf(tries) + run + (random() * 2 - 1) * SPREAD;
  const options = Object.entries(THEMES[theme].levels).map(([turns, level]) => ({ turns: Number(turns), away: Math.abs(level - target) }));
  return { theme, turns: options.reduce((best, option) => (option.away < best.away ? option : best)).turns };
}

/** All kinds take turns, in a different order every time. */
function nextTheme(tries: TacticTry[], random: () => number): Theme {
  const recent = tries.slice(1 - THEME_IDS.length).map(({ theme }) => theme);
  const open = THEME_IDS.filter((theme) => !recent.includes(theme));
  const from = open.length ? open : THEME_IDS;
  return from[Math.floor(random() * from.length)];
}

/** So many puzzles make a day. */
export const DAILY = 5;

/** The same days as for reviews, so a late evening is still today. */
const dayOfTry = ({ date }: TacticTry): number => dayOf(Date.parse(date));

export const triesOn = (tries: TacticTry[], day: number): TacticTry[] => tries.filter((item) => dayOfTry(item) === day);

/** Days in a row with all puzzles done. Today counts as soon as it is complete, and doesn't end the row before. */
export function streakOf(tries: TacticTry[], today: number): number {
  const counts = new Map<number, number>();
  for (const item of tries) counts.set(dayOfTry(item), (counts.get(dayOfTry(item)) ?? 0) + 1);
  const isDone = (day: number) => (counts.get(day) ?? 0) >= DAILY;
  let streak = 0;
  for (let day = isDone(today) ? today : today - 1; isDone(day); day--) streak++;
  return streak;
}
