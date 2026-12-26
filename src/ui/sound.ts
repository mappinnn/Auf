/** Short sounds for moments in which nobody looks at the screen. They are made here, so there is nothing to load. */

let audio: AudioContext | null = null;
let quiet = 0;
/** When the last tone is over, in seconds of the audio clock. */
let end = 0;

interface Tone {
  /** Hertz. */
  pitch: number;
  /** Seconds after the start. */
  at: number;
  length: number;
  volume: number;
}

const SOUNDS = {
  /** Two bright tones upwards. */
  solved: [
    { pitch: 659.25, at: 0, length: 0.22, volume: 0.22 },
    { pitch: 987.77, at: 0.11, length: 0.5, volume: 0.24 },
  ],
  /** One low, soft tone, which nobody has to be afraid of. */
  missed: [
    { pitch: 233.08, at: 0, length: 0.26, volume: 0.26 },
    { pitch: 174.61, at: 0.16, length: 0.5, volume: 0.26 },
  ],
} satisfies Record<string, Tone[]>;

export type Sound = keyof typeof SOUNDS;

export const play = (sound: Sound): Promise<void> => playTones(SOUNDS[sound]);

/** Semitones of a scale in which any two tones sound well together. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19];
const CHORD = [12, 16, 19, 24];
const semitones = (steps: number) => 293.66 * 2 ** (steps / 12);

/** One tone for each right turn in a row. They climb until `full` of them are there, which gets a chord. */
export function playStreak(streak: number, full: number): Promise<void> {
  const at = (streak - 1) % full;
  const tone = { pitch: semitones(SCALE[at % SCALE.length]), at: 0, length: 0.22, volume: 0.13 };
  const chord = CHORD.map((steps, i) => ({ pitch: semitones(steps), at: 0.05 + i * 0.06, length: 0.6, volume: 0.1 }));
  return playTones(at === full - 1 ? [tone, ...chord] : [tone]);
}

/** Needs a click or a key somewhere on the page before, which connecting the cube always is. */
async function playTones(tones: Tone[]): Promise<void> {
  try {
    audio ??= new AudioContext();
    clearTimeout(quiet);
    await audio.resume();
    const start = audio.currentTime + 0.01;
    for (const { pitch, at, length, volume } of tones) {
      const [tone, gain] = [audio.createOscillator(), audio.createGain()];
      tone.type = 'triangle';
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(0, start + at);
      gain.gain.linearRampToValueAtTime(volume, start + at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
      tone.connect(gain).connect(audio.destination);
      tone.start(start + at);
      tone.stop(start + at + length);
      end = Math.max(end, start + at + length);
    }
    // An open connection to the speakers would keep them awake. Another tone may have come while this one was waiting.
    clearTimeout(quiet);
    quiet = window.setTimeout(() => void audio?.suspend(), (end - audio.currentTime) * 1000 + 300);
  } catch (error) {
    console.warn('No sound', error);
  }
}
