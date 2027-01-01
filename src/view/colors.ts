import { computed, signal } from '@preact/signals';
import type { Face } from '../cube/geometry';

type FaceColors = Record<Face, string>;

/** Sticker colours. Everything else on the page stays neutral, so colour always means a cube face. */
export const USUAL_COLORS: FaceColors = {
  U: '#f7f7f4',
  R: '#d3202e',
  F: '#0f9d50',
  D: '#f7cf1d',
  L: '#f47b20',
  B: '#1f5fd0',
};

/**
 * For the colour blind mode. Red is darker and green has more blue in it, so without red, green or blue cones, no two
 * sides look alike. The usual green looks like orange or red then. With all cones, every colour still has its name.
 */
export const CLEAR_COLORS: FaceColors = {
  U: '#f7f7f4',
  R: '#b80810',
  F: '#10c485',
  D: '#ffdb14',
  L: '#e66b05',
  B: '#1a54e0',
};

export const isColorBlind = signal(false);
export const faceColors = computed(() => (isColorBlind.value ? CLEAR_COLORS : USUAL_COLORS));

export const COLOR_NAMES: Record<Face, string> = {
  U: 'white',
  R: 'red',
  F: 'green',
  D: 'yellow',
  L: 'orange',
  B: 'blue',
};
