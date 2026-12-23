import type { Face } from '../cube/geometry';

/** Sticker colours. Everything else on the page stays neutral, so colour always means a cube face. */
export const FACE_COLORS: Record<Face, string> = {
  U: '#f7f7f4',
  R: '#d3202e',
  F: '#0f9d50',
  D: '#f7cf1d',
  L: '#f47b20',
  B: '#1f5fd0',
};

export const COLOR_NAMES: Record<Face, string> = {
  U: 'white',
  R: 'red',
  F: 'green',
  D: 'yellow',
  L: 'orange',
  B: 'blue',
};
