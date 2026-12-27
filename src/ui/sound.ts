import { settings } from '../data/store';
import { EFFECT_NAMES, makeEffect, type Effect } from '../music/effects';
import { RATE, type Stereo } from '../music/sounds/basics';

// Short sounds for moments in which nobody looks at the screen. They are made here, so there is nothing to load.

const buffers = new Map<Effect, AudioBuffer>();
let isMaking = false;
let audio: AudioContext | null = null;
let quiet = 0;
/** When the last sound is over, in seconds of the audio clock. */
let end = 0;

function keep(effect: Effect, sound: Stereo): AudioBuffer {
  const buffer = new AudioBuffer({ length: sound[0].length, numberOfChannels: 2, sampleRate: RATE });
  sound.forEach((side, i) => buffer.copyToChannel(side, i));
  buffers.set(effect, buffer);
  return buffer;
}

const openAudio = () => (audio ??= new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }));

/** Makes all sounds in the background and gets the speakers ready, so that the first one isn't late. */
export function prepareSounds(): void {
  if (isMaking) return;
  isMaking = true;
  try {
    void openAudio().suspend();
    const worker = new Worker(new URL('../music/effectWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { effect, sound } }: MessageEvent<{ effect: Effect; sound: Stereo }>) => {
      keep(effect, sound);
      if (buffers.size === EFFECT_NAMES.length) worker.terminate();
    };
    worker.postMessage('all');
  } catch (error) {
    // Then each one is made when it is needed.
    console.warn('No sounds in advance', error);
  }
}

/** So much louder while a song plays. More would be too loud together with the song. */
const OVER_MUSIC = 1.7;

/** Plays a sound, unless the user has turned them off. */
export function play(effect: Effect, isOverMusic = false): void {
  if (settings.value.sounds) void playAlways(effect, isOverMusic ? OVER_MUSIC : 1);
}

/** For somebody with closed eyes, who can't do without it. Needs a click or a key somewhere on the page before, which connecting the cube always is. */
export async function playAlways(effect: Effect, volume = 1): Promise<void> {
  try {
    const audio = openAudio();
    clearTimeout(quiet);
    await audio.resume();
    const buffer = buffers.get(effect) ?? keep(effect, makeEffect(effect));
    const source = new AudioBufferSourceNode(audio, { buffer });
    source.connect(new GainNode(audio, { gain: volume })).connect(audio.destination);
    source.start();
    end = Math.max(end, audio.currentTime + buffer.duration);
    // An open connection to the speakers would keep them awake. Another sound may have come while this one was waiting.
    clearTimeout(quiet);
    quiet = window.setTimeout(() => void audio.suspend(), (end - audio.currentTime) * 1000 + 300);
  } catch (error) {
    console.warn('No sound', error);
  }
}
