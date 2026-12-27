import { afterEach, expect, it, vi } from 'vitest';
import { areOpen, closeSound, openSpeakers } from '../src/ui/speakers';

const speakers = { state: 'running', currentTime: 0, resume: async () => {}, close: async () => {} };

afterEach(() => {
  closeSound();
  vi.unstubAllGlobals();
});

it('only counts speakers as open once their clock moves, or the first bar would come too late', () => {
  vi.stubGlobal('AudioContext', function () {
    return speakers;
  });
  expect(areOpen()).toBe(false);
  openSpeakers();
  expect(areOpen()).toBe(false);
  speakers.currentTime = 0.003;
  expect(areOpen()).toBe(true);
  speakers.state = 'suspended';
  expect(areOpen()).toBe(false);
});
