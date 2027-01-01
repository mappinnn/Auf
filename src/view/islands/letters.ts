import * as THREE from 'three';
import { FACES } from '../../cube/geometry';
import { Quads } from './quads';

/** What stands on a tile that hides its letter. */
export const HIDDEN = '?';
/** All 18 turns, and that one. */
const NAMES = [...FACES.flatMap((face) => [face, `${face}'`, `${face}2`]), HIDDEN];
const COLUMNS = 6;
const ROWS = Math.ceil(NAMES.length / COLUMNS);
const CELL = 144;
const [WIDTH, HEIGHT] = [COLUMNS * CELL, ROWS * CELL];
/** Pixels around the edge of a letter in which the texture knows how far away the edge is. */
const SPREAD = 24;
const FAR = 1e9;

const SIZE = CELL * 0.68;
/** Height of a capital letter, compared to the font size. */
const CAPITAL = 0.686;

/** Writes all of them once. Returns four numbers per pixel, and the last one is how much of it is covered. */
function writeNames(): Uint8ClampedArray {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  /** Where the ink begins and ends, without the space around it. */
  const inkOf = (text: string) => {
    const { actualBoundingBoxLeft, actualBoundingBoxRight } = context.measureText(text);
    return [-actualBoundingBoxLeft, actualBoundingBoxRight];
  };
  NAMES.forEach((name, i) => {
    const isPrime = name.endsWith("'");
    const text = isPrime ? name[0] : name;
    // A turn like R2 has to fit on the same tile.
    const size = text.length > 1 ? SIZE * 0.86 : SIZE;
    context.font = `700 ${size}px 'Archivo Variable', sans-serif`;
    context.fontStretch = text.length > 1 ? 'normal' : 'semi-expanded';
    const [from, to] = inkOf(text);
    // An L has room for it above its foot.
    const gap = size * (text === 'L' ? -0.1 : 0.075);
    const prime = size * 0.165;
    // A prime is lighter than the letter, so the middle of both is a little further to the left.
    const left = ((i % COLUMNS) + 0.5) * CELL - (to - from + (isPrime ? (gap + prime) * 0.88 : 0)) / 2;
    const bottom = (Math.floor(i / COLUMNS) + 0.5) * CELL + (size * CAPITAL) / 2;
    context.fillText(text, left - from, bottom);
    if (!isPrime) return;
    // An apostrophe is too small to be read in passing.
    const [x, top] = [left + to - from + gap, bottom - size * CAPITAL];
    context.beginPath();
    context.moveTo(x + prime * 0.2, top);
    context.lineTo(x + prime * 1.2, top);
    context.lineTo(x + prime * 0.7, top + size * 0.32);
    context.lineTo(x, top + size * 0.32);
    context.fill();
  });
  return context.getImageData(0, 0, WIDTH, HEIGHT).data;
}

/** Squared distances to the nearest zero along rows or columns, after Felzenszwalb and Huttenlocher. */
function measure(grid: Float32Array, lines: number, line: number, length: number, step: number): void {
  const values = new Float32Array(length);
  const lowest = new Uint16Array(length);
  const borders = new Float32Array(length + 1);
  for (let n = 0; n < lines; n++) {
    const start = n * line;
    for (let i = 0; i < length; i++) values[i] = grid[start + i * step];
    borders[0] = -FAR;
    borders[1] = FAR;
    lowest[0] = 0;
    for (let i = 1, k = 0; i < length; i++) {
      let border: number;
      do {
        const other = lowest[k];
        border = (values[i] - values[other] + i * i - other * other) / (i - other) / 2;
      } while (border <= borders[k] && --k > -1);
      lowest[++k] = i;
      borders[k] = border;
      borders[k + 1] = FAR;
    }
    for (let i = 0, k = 0; i < length; i++) {
      while (borders[k + 1] < i) k++;
      grid[start + i * step] = values[lowest[k]] + (i - lowest[k]) ** 2;
    }
  }
}

/** They stay the same, so the next game doesn't have to wait for them. */
let drawn: Uint8Array<ArrayBuffer> | null = null;

/** Saves the distance to the edge instead of the letters themselves, so they are sharp at any size and can have edges. */
function measureLetters(): Uint8Array<ArrayBuffer> {
  const pixels = writeNames();
  const outside = new Float32Array(WIDTH * HEIGHT);
  const inside = new Float32Array(WIDTH * HEIGHT);
  for (let i = 0; i < outside.length; i++) {
    const covered = pixels[i * 4 + 3] / 255;
    outside[i] = covered ? Math.max(0, 0.5 - covered) ** 2 : FAR;
    inside[i] = covered === 1 ? FAR : Math.max(0, covered - 0.5) ** 2;
  }
  for (const grid of [outside, inside]) {
    measure(grid, WIDTH, 1, HEIGHT, WIDTH);
    measure(grid, HEIGHT, WIDTH, WIDTH, 1);
  }
  const data = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x;
      const distance = Math.sqrt(inside[i]) - Math.sqrt(outside[i]);
      // The first row of a texture is the one at the bottom.
      data[(HEIGHT - 1 - y) * WIDTH + x] = Math.round(127.5 * (1 + THREE.MathUtils.clamp(distance / SPREAD, -1, 1)));
    }
  }
  return data;
}

function drawLetters(): THREE.DataTexture {
  const data = drawn ?? measureLetters();
  // Before the font is there, they look different.
  if (document.fonts.check("700 20px 'Archivo Variable'")) drawn = data;
  const texture = new THREE.DataTexture(data, WIDTH, HEIGHT, THREE.RedFormat);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Layers of a raised letter. More of them than this can't be told apart. */
const LAYERS = 9;
const SHADOW = new THREE.Color('#06080c');

/** What is written on the tiles. The letters stand out from them, as if both were made in one piece. */
export class Letters {
  readonly mesh: THREE.Mesh;
  private readonly quads: Quads;
  private readonly texture = drawLetters();
  private readonly side = new THREE.Color();

  /** @param most how many letters there are at the same time */
  constructor(most: number) {
    // data: which letter, and whether it is the shadow (0), the side (1) or the top (2)
    this.quads = new Quads(most * (LAYERS + 2), `
      uniform sampler2D letters;
      float inside(vec2 p) {
        vec2 cell = vec2(mod(data.x, ${COLUMNS}.), floor(data.x / ${COLUMNS}.));
        vec2 uv = (clamp(p, -.98, .98) * .5 + .5 + vec2(cell.x, ${ROWS - 1}. - cell.y)) / vec2(${COLUMNS}., ${ROWS}.);
        return (texture2D(letters, uv).r - .5) * ${((4 * SPREAD) / CELL).toFixed(3)} - .008;
      }
      void main() {
        float d = inside(at); float w = max(fwidth(d) * .75, .002);
        float a = data.y < .5 ? smoothstep(-.17, .03, d) * .42 : smoothstep(-w, w, d);
        vec3 c = tint.rgb;
        // The edge at the back catches the light, the one in front doesn't.
        if (data.y > 1.5) c *= 1. + (1. - smoothstep(0., .035, d)) * mix(-.14, .2, smoothstep(.02, -.01, inside(at + vec2(-.012, .03))));
        a *= tint.a; if (a < .004) discard;
        gl_FragColor = vec4(c, a);
      }`, { uniforms: { letters: { value: this.texture } }, additive: false });
    this.mesh = this.quads.mesh;
    this.mesh.renderOrder = 3;
  }

  begin(): void {
    this.quads.begin();
  }

  /**
   * @param place where a layer lies, at a height from 0 to 1
   * @param ground colour of the tile, which shines on the sides of a light letter
   */
  add(place: (height: number) => THREE.Matrix4, name: string, ink: THREE.Color, ground: THREE.Color, alpha: number): void {
    const which = NAMES.indexOf(name);
    this.quads.add(place(0), SHADOW, alpha, which, 0);
    this.side.copy(ink).multiplyScalar(0.5).lerp(ground, ink.g > 0.5 ? 0.3 : 0.04);
    // The layers lie on top of each other, so while the letter fades, each of them is fainter than the top.
    const faint = 1 - (1 - alpha) ** 0.2;
    for (let i = 0; i < LAYERS; i++) this.quads.add(place(i / LAYERS), this.side, faint, which, 1);
    this.quads.add(place(1), ink, alpha, which, 2);
  }

  end(): void {
    this.quads.end();
  }

  dispose(): void {
    this.texture.dispose();
    this.quads.dispose();
  }
}
