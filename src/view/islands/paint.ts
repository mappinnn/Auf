import { effect } from '@preact/signals';
import * as THREE from 'three';
import { FACES, NORMAL, type Face } from '../../cube/geometry';
import { faceColors, isColorBlind } from '../colors';

const each = <T>(make: (face: Face) => T) => Object.fromEntries(FACES.map((face) => [face, make(face)])) as Record<Face, T>;

export const COLORS = each(() => new THREE.Color());
/** As light instead of paint: brighter, and blue isn't lost in the dark. */
export const LIGHTS = each(() => new THREE.Color());
const USUAL_LIGHTS: Record<Face, string> = { U: '#f4f6ff', R: '#ff2b40', F: '#14d870', D: '#ffd91a', L: '#ff7a1c', B: '#2f7bff' };
const CLEAR_LIGHTS: Record<Face, string> = { ...USUAL_LIGHTS, R: '#d80f18', F: '#1fe6a4' };
effect(() => {
  for (const face of FACES) {
    COLORS[face].set(faceColors.value[face]);
    LIGHTS[face].set((isColorBlind.value ? CLEAR_LIGHTS : USUAL_LIGHTS)[face]);
  }
});
export const NORMALS = each((face) => new THREE.Vector3(...NORMAL[face]));

export const clamp = (value: number, from = 0, to = 1) => Math.min(to, Math.max(from, value));
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The part of the way to its goal that something goes in this time, whatever the frame rate. */
export const ease = (seconds: number, pace: number) => 1 - Math.exp(-seconds * pace);

/** The place of something that is drawn without being seen. */
export const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);

/** Sends the first ones of a list to the graphics card. The rest of it isn't used. */
export function upload(list: THREE.BufferAttribute, count: number): void {
  list.clearUpdateRanges();
  list.addUpdateRange(0, count * list.itemSize);
  list.needsUpdate = true;
}

export function roundedSquare(size: number, radius: number): THREE.Shape {
  const half = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half + radius, -half);
  shape.lineTo(half - radius, -half).absarc(half - radius, -half + radius, radius, -Math.PI / 2, 0);
  shape.lineTo(half, half - radius).absarc(half - radius, half - radius, radius, 0, Math.PI / 2);
  shape.lineTo(-half + radius, half).absarc(-half + radius, half - radius, radius, Math.PI / 2, Math.PI);
  shape.lineTo(-half, -half + radius).absarc(-half + radius, -half + radius, radius, Math.PI, Math.PI * 1.5);
  return shape;
}

/** A thin tile with soft edges, facing +z. */
export function tileGeometry(size: number, radius: number, depth: number, bevel: number): THREE.ExtrudeGeometry {
  const shape = roundedSquare(size - 2 * bevel, Math.max(0.01, radius - bevel));
  return new THREE.ExtrudeGeometry(shape, { depth: depth - bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 5 });
}
