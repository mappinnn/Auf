import * as THREE from 'three';
import { FACES, NORMAL, type Face } from '../../cube/geometry';
import { FACE_COLORS } from '../colors';

const paint = (hex: string) => new THREE.Color(hex);
const each = <T>(make: (face: Face) => T) => Object.fromEntries(FACES.map((face) => [face, make(face)])) as Record<Face, T>;

export const COLORS = each((face) => paint(FACE_COLORS[face]));
/** As light instead of paint: brighter, and blue isn't lost in the dark. */
export const LIGHTS: Record<Face, THREE.Color> = {
  U: paint('#f4f6ff'), R: paint('#ff2b40'), F: paint('#14d870'), D: paint('#ffd91a'), L: paint('#ff7a1c'), B: paint('#2f7bff'),
};
export const NORMALS = each((face) => new THREE.Vector3(...NORMAL[face]));

export const clamp = (value: number, from = 0, to = 1) => Math.min(to, Math.max(from, value));
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The part of the way to its goal that something goes in this time, whatever the frame rate. */
export const ease = (seconds: number, pace: number) => 1 - Math.exp(-seconds * pace);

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
