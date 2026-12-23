import { computed, signal } from '@preact/signals';
import { dayOf } from '../train/review';

/** The current time for everything that changes by itself while the page is open. Good to 20 seconds. */
export const clock = signal(Date.now());
export const updateClock = () => void (clock.value = Date.now());
setInterval(updateClock, 20_000);
// A sleeping computer doesn't count seconds.
document.addEventListener('visibilitychange', updateClock);

/** Number of the day for practice, which begins at 4 in the morning. */
export const practiceDay = computed(() => dayOf(clock.value));
/** The calendar day, for filters and charts. */
export const calendarDay = computed(() => new Date(clock.value).toDateString());
