import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FACELETS, type Face } from '../../cube/geometry';
import { SOLVED, type Facelets, type Turn } from '../../cube/model';
import { reflects } from './mirror';
import { COLORS, LIGHTS, NORMALS, tileGeometry } from './paint';

const TURN_SECONDS = 0.12;

/**
 * A glossy cube whose stickers can light up. Pieces never leave their place for good: a turn swings a layer around, then
 * puts it back and paints the stickers anew, so the picture always is what the real cube looks like.
 */
export class HopCube {
  readonly group = new THREE.Group();
  /** Light of the stickers without a flash. */
  shine = 0.1;
  private readonly pieces: { group: THREE.Group; at: THREE.Vector3 }[] = [];
  private readonly stickers: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly heat = new Float32Array(54);
  private readonly pivot = new THREE.Group();
  private turning: { face: Face; angle: number; part: number; next: Facelets; pieces: THREE.Group[] } | null = null;

  constructor() {
    const box = new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.11);
    const plastic = reflects(new THREE.MeshStandardMaterial({ color: '#101214', roughness: 0.35, metalness: 0.05 }));
    const square = tileGeometry(0.86, 0.15, 0.05, 0.022);
    const at = new Map<string, THREE.Group>();
    for (const { face, piece } of FACELETS) {
      let group = at.get(piece.join());
      if (!group) {
        group = new THREE.Group();
        group.position.set(...piece);
        group.add(new THREE.Mesh(box, plastic));
        at.set(piece.join(), group);
        this.pieces.push({ group, at: group.position.clone() });
        this.group.add(group);
      }
      const sticker = new THREE.Mesh(square, reflects(new THREE.MeshStandardMaterial({ roughness: 0.3 })));
      sticker.position.copy(NORMALS[face]).multiplyScalar(0.478);
      sticker.quaternion.setFromUnitVectors(NORMALS.F, NORMALS[face]);
      group.add(sticker);
      this.stickers.push(sticker);
    }
    this.group.add(this.pivot);
    this.show(SOLVED);
  }

  show(facelets: Facelets): void {
    if (this.turning) this.group.add(...this.turning.pieces);
    this.turning = null;
    this.stickers.forEach(({ material }, i) => {
      material.color.copy(COLORS[facelets[i] as Face]);
      material.emissive.copy(LIGHTS[facelets[i] as Face]);
    });
  }

  /** @param next what the cube looks like afterwards */
  turn({ face, amount }: Turn, next: Facelets): void {
    if (this.turning) this.show(this.turning.next);
    const pieces = this.pieces.filter(({ at }) => at.dot(NORMALS[face]) > 0.5).map(({ group }) => group);
    this.pivot.quaternion.identity();
    this.pivot.add(...pieces);
    this.turning = { face, angle: (amount === 3 ? 1 : -amount) * (Math.PI / 2), part: 0, next, pieces };
  }

  /** The stickers of a layer light up. */
  flash(face: Face, strength: number): void {
    FACELETS.forEach(({ piece }, i) => {
      if (new THREE.Vector3(...piece).dot(NORMALS[face]) > 0.5) this.heat[i] = Math.max(this.heat[i], strength);
    });
  }

  flashAll(strength: number): void {
    this.heat.fill(strength);
  }

  tick(seconds: number): void {
    const { turning } = this;
    if (turning) {
      turning.part = Math.min(1, turning.part + seconds / TURN_SECONDS);
      this.pivot.quaternion.setFromAxisAngle(NORMALS[turning.face], turning.angle * (1 - (1 - turning.part) ** 3));
      if (turning.part === 1) this.show(turning.next);
    }
    for (let i = 0; i < 54; i++) {
      this.heat[i] *= Math.exp(-seconds * 5);
      this.stickers[i].material.emissiveIntensity = this.shine + this.heat[i];
    }
  }
}

/** Soft boxes in the dark, which can be seen in everything that is glossy. */
export function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#070b14');
  const lights = [
    { color: '#cfdcff', power: 6, at: [-4, 7, -3], size: [5, 5] },
    { color: '#ffffff', power: 2.5, at: [6, 4, 5], size: [3, 5] },
    { color: '#5fd0ff', power: 2, at: [-7, 1, 5], size: [2, 6] },
  ] as const;
  for (const { color, power, at, size } of lights) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    panel.position.set(at[0], at[1], at[2]);
    panel.lookAt(0, 0, 0);
    scene.add(panel);
  }
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.03);
  generator.dispose();
  return texture;
}
