import { clock } from './clock';

/** "a, b and c". */
export const listOf = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));

/** "1 solve", "12 solves". */
export const count = (number: number, noun: string): string => `${number} ${number === 1 ? noun : noun.endsWith('try') ? `${noun.slice(0, -1)}ies` : `${noun}s`}`;

export const percent = (part: number, whole: number): string => (whole ? `${Math.round((part / whole) * 100)}%` : '-');

const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const SHORT_DATE_AND_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "22 Dec", with the year if it is another one. */
export function shortDate(date: string | Date): string {
  const day = new Date(date);
  return (day.getFullYear() === new Date().getFullYear() ? SHORT_DATE : SHORT_DATE_AND_YEAR).format(day);
}

const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const timeOfDay = (date: string): string => TIME.format(new Date(date));
/** "22 Dec, 09:21". */
export const formatDate = (date: string): string => `${shortDate(date)}, ${timeOfDay(date)}`;

export const isSameDay = (a: string, b: string): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/** "22 Dec, 09:21 to 09:45". */
export function period(from: string, to: string): string {
  if (!isSameDay(from, to)) return `${formatDate(from)} to ${formatDate(to)}`;
  return timeOfDay(from) === timeOfDay(to) ? formatDate(from) : `${formatDate(from)} to ${timeOfDay(to)}`;
}

/** "today", "yesterday" or "3 days ago". */
export function daysAgo(date: string): string {
  const midnight = (time: number | string) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(clock.value) - midnight(date)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

/** "40s", "12 min", "2 h" or "1 h 5 min". */
export function practiceTime(ms: number): string {
  if (Math.round(ms / 1000) < 60) return `${Math.round(ms / 1000)}s`;
  const minutes = Math.round(ms / 60_000);
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return hours ? `${hours} h${rest ? ` ${rest} min` : ''}` : `${rest} min`;
}

/** "12,350". */
export const inThousands = (number: number): string => Math.round(number).toLocaleString('en');

/** "18.4s". */
export const inSeconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

/** "0:42" or "3:05", for something that goes on for as long as possible. */
export function lasting(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "12s", "12.5s" or "1:05", as exact as the distance between two such labels needs it. */
export function axisTime(ms: number, step: number): string {
  const digits = step % 1000 === 0 ? 0 : step % 100 === 0 ? 1 : 2;
  const seconds = Number((ms / 1000).toFixed(digits));
  if (seconds < 60) return `${seconds.toFixed(digits)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - minutes * 60).toFixed(digits).padStart(digits ? digits + 3 : 2, '0')}`;
}

/** "a second" or "0.3s", for how long a stop is at least. */
export const shortStop = (ms: number): string => (ms === 1000 ? 'a second' : axisTime(ms, 100));

export const capital = (text: string): string => text[0].toUpperCase() + text.slice(1);

/** "0.4s faster", or null if nobody would notice. */
export function describeChange(change: number): string | null {
  if (Math.abs(change) < 50) return null;
  return `${(Math.abs(change) / 1000).toFixed(1)}s ${change < 0 ? 'faster' : 'slower'}`;
}
