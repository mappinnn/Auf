import * as THREE from 'three';
import type { Face } from '../../cube/geometry';
import { LIGHTS, NORMALS } from './paint';

const HALF = 1.72;
const ROUND = 0.42;
const WIDE = 0.4;
const STEPS = 7;

/** A band of arrows around the layer that comes next. It runs the way the layer has to be turned. */
export class Belt {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private face: Face | null = null;

  constructor() {
    // Around a square with round corners, clockwise for somebody who looks at the face.
    const line: [number, number][] = [];
    for (let corner = 0; corner < 4; corner++) {
      for (let i = 0; i <= STEPS; i++) {
        const angle = Math.PI / 2 - (corner + i / STEPS) * (Math.PI / 2);
        const [x, y] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][corner];
        line.push([x * (HALF - ROUND) + Math.cos(angle) * ROUND, y * (HALF - ROUND) + Math.sin(angle) * ROUND]);
      }
    }
    line.push(line[0]);
    const [places, ways, faces]: [number[], number[], number[]] = [[], [], []];
    let length = 0;
    line.forEach(([x, y], i) => {
      if (i) length += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]);
      places.push(x, y, 1 - WIDE, x, y, 1 + WIDE);
      ways.push(length, -1, length, 1);
      if (i) faces.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    geometry.setAttribute('along', new THREE.Float32BufferAttribute(ways, 2));
    geometry.setIndex(faces);
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { tint: { value: new THREE.Color() }, alpha: { value: 0 }, way: { value: 1 }, moved: { value: 0 }, repeat: { value: 12 / length } },
      vertexShader: 'attribute vec2 along; varying vec2 on; void main() { on = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 on; uniform vec3 tint; uniform float alpha, way, moved, repeat;
        void main() {
          float t = fract((on.x * way) * repeat - moved + abs(on.y) * .34); float w = fwidth(on.x) * repeat * 1.2;
          float arrow = smoothstep(.0, w, t) * (1. - smoothstep(.46, .46 + w, t));
          float edge = 1. - smoothstep(.82, .96, abs(on.y));
          gl_FragColor = vec4(mix(tint * 1.1, vec3(1.25), arrow), alpha * edge * (.3 + .7 * arrow)); if (gl_FragColor.a < .01) discard;
        }`,
    }));
    this.mesh.renderOrder = 4;
  }

  /**
   * @param way 1 for clockwise, 3 for the other way round, null if both are right
   * @param alpha from 0 to 1
   */
  show(face: Face | null, way: 1 | 3 | null, alpha: number, seconds: number, isStill: boolean): void {
    const { uniforms } = this.mesh.material;
    this.mesh.visible = !!face && alpha > 0.01;
    if (!face) return;
    if (face !== this.face) {
      this.face = face;
      this.mesh.quaternion.setFromUnitVectors(NORMALS.F, NORMALS[face]);
      if (face === 'B') this.mesh.quaternion.setFromAxisAngle(NORMALS.U, Math.PI);
      uniforms.tint.value.copy(LIGHTS[face]);
    }
    uniforms.way.value = way === 3 ? -1 : 1;
    uniforms.alpha.value = alpha;
    if (!isStill) uniforms.moved.value = (uniforms.moved.value + seconds * 2.2) % 1;
  }
}
