import { RATE } from '../music/sounds/basics';
import { Studio } from '../music/studio';

// The music of a game is made in the studio and goes to the speakers. Both are only there as long as the game is.

let studio: Studio | null = null;
let context: AudioContext | null = null;
let quiet = 0;

/** Null if this browser has no way to make music. */
export function openStudio(): Studio | null {
  try {
    return (studio ??= new Studio());
  } catch (error) {
    console.warn('No music', error);
    return null;
  }
}

/** Needs a click or a key somewhere on the page before, which connecting the cube always is. */
export function openSpeakers(): AudioContext | null {
  clearTimeout(quiet);
  try {
    context ??= new AudioContext({ latencyHint: 'interactive', sampleRate: RATE });
    void context.resume();
    return context;
  } catch (error) {
    console.warn('No sound', error);
    return null;
  }
}

/** The speakers need a moment to wake up. They call themselves running before that, but their clock still stands. */
export const areOpen = (): boolean => context?.state === 'running' && context.currentTime > 0;

/** An open connection to the speakers would keep them awake. */
export function restSpeakers(after = 0): void {
  clearTimeout(quiet);
  quiet = window.setTimeout(() => void context?.suspend(), after);
}

export function closeSound(): void {
  clearTimeout(quiet);
  studio?.close();
  void context?.close();
  studio = context = null;
}
