/** The battery level is asked for again after five minutes, or after 30 seconds if there was no answer. */
const CHECK = 5 * 60_000;
const RETRY = 30_000;

export function createBatteryCheck(ask: () => void) {
  let next = 0;
  return {
    /** Only called when the cube is in use, so that it can fall asleep when nobody turns it. */
    check() {
      const now = performance.now();
      if (now < next) return;
      next = now + RETRY;
      ask();
    },
    answered: () => void (next = performance.now() + CHECK),
  };
}
