import * as THREE from 'three';
import { FACES } from '../../cube/geometry';
import { Quads } from './quads';

/** All 18 turns, and the numbers of the countdown. */
const NAMES = [...FACES.flatMap((face) => [face, `${face}'`, `${face}2`]), '1', '2', '3'];
const COLUMNS = 6;
const ROWS = Math.ceil(NAMES.length / COLUMNS);
const CELL = 256;

/** Draws all of them once, white on nothing. */
function drawLetters(): THREE.CanvasTexture {
  const canvas = Object.assign(document.createElement('canvas'), { width: COLUMNS * CELL, height: ROWS * CELL });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  NAMES.forEach((name, i) => {
    const [x, y] = [(i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL];
    const [letter, more] = name;
    context.font = "800 176px 'Archivo Variable', sans-serif";
    const wide = context.measureText(letter).width;
    const extra = more === '2' ? 74 : more ? 38 : 0;
    const left = x + CELL / 2 - (wide + extra) / 2;
    context.fillText(letter, left, y + 191);
    if (more === '2') {
      context.font = "800 122px 'Archivo Variable', sans-serif";
      context.fillText('2', left + wide + 3, y + 191);
    } else if (more) {
      // A plain apostrophe is too small to be read in passing.
      context.beginPath();
      context.moveTo(left + wide + 7, y + 56);
      context.lineTo(left + wide + 46, y + 56);
      context.lineTo(left + wide + 29, y + 128);
      context.lineTo(left + wide + 5, y + 128);
      context.fill();
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

/** What is written on the tiles. */
export class Letters {
  readonly mesh: THREE.Mesh;
  private readonly quads: Quads;
  private readonly texture = drawLetters();

  constructor(most: number) {
    // data: which letter
    this.quads = new Quads(most, `
      uniform sampler2D letters;
      void main() {
        vec2 cell = vec2(mod(data.x, ${COLUMNS}.), floor(data.x / ${COLUMNS}.));
        vec2 uv = (at * .499 + .5 + vec2(cell.x, ${ROWS - 1}. - cell.y)) / vec2(${COLUMNS}., ${ROWS}.);
        float a = texture2D(letters, uv).a * tint.a; if (a < .004) discard;
        gl_FragColor = vec4(tint.rgb, a);
      }`, { uniforms: { letters: { value: this.texture } }, additive: false });
    this.mesh = this.quads.mesh;
    this.mesh.renderOrder = 3;
  }

  begin(): void {
    this.quads.begin();
  }

  add(matrix: THREE.Matrix4, name: string, ink: THREE.Color, alpha: number): void {
    this.quads.add(matrix, ink, alpha, NAMES.indexOf(name));
  }

  end(): void {
    this.quads.end();
  }

  dispose(): void {
    this.texture.dispose();
    this.quads.dispose();
  }
}
