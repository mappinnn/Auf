import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FACELETS, type Face } from '../../cube/geometry';
import { SOLVED, type Facelets, type Turn } from '../../cube/model';
import { faceColors } from '../colors';
import { reflects } from './mirror';
import { COLORS, LIGHTS, NORMALS, tileGeometry } from './paint';

const TURN_SECONDS = 0.12;

/** Where a piece or a sticker belongs, and which piece moves it. */
interface Part {
  piece: THREE.Vector3;
  home: THREE.Matrix4;
}

/** Every sticker has a light of its own, besides its colour. */
function glows<T extends THREE.MeshStandardMaterial>(material: T): T {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = `attribute vec3 light; varying vec3 vLight;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;')}`;
    shader.fragmentShader = `varying vec3 vLight;\n${shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vLight;')}`;
  };
  material.customProgramCacheKey = () => 'mirror, glows';
  return material;
}

/**
 * A glossy cube whose stickers can light up. Pieces never leave their place for good: a turn swings a layer around, then
 * puts it back and paints the stickers anew, so the picture always is what the real cube looks like.
 *
 * All pieces are drawn at once, and so are all stickers. One by one, they would be most of the work of a frame.
 */
export class HopCube {
  readonly group = new THREE.Group();
  /** Light of the stickers without a flash. */
  shine = 0.1;
  private readonly pieces: Part[] = [];
  private readonly stickers: Part[] = [];
  private readonly plastic: THREE.InstancedMesh;
  private readonly paint: THREE.InstancedMesh;
  private readonly light = new THREE.InstancedBufferAttribute(new Float32Array(54 * 3), 3);
  private readonly heat = new Float32Array(54);
  private readonly swing = new THREE.Quaternion();
  private readonly swung = new THREE.Matrix4();
  private readonly helper = new THREE.Matrix4();
  private shown: Facelets = SOLVED;
  /** What its stickers are painted with. */
  private colors = faceColors.peek();
  private turning: { face: Face; angle: number; part: number; next: Facelets } | null = null;

  constructor() {
    const ONE = new THREE.Vector3(1, 1, 1);
    const seen = new Set<string>();
    for (const { face, piece: at } of FACELETS) {
      const piece = new THREE.Vector3(...at);
      if (!seen.has(at.join())) this.pieces.push({ piece, home: new THREE.Matrix4().setPosition(piece) });
      seen.add(at.join());
      const turned = new THREE.Quaternion().setFromUnitVectors(NORMALS.F, NORMALS[face]);
      this.stickers.push({ piece, home: new THREE.Matrix4().compose(piece.clone().addScaledVector(NORMALS[face], 0.478), turned, ONE) });
    }
    const box = new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.11);
    this.plastic = new THREE.InstancedMesh(box, reflects(new THREE.MeshStandardMaterial({ color: '#101214', roughness: 0.35, metalness: 0.05 })), this.pieces.length);
    const square = tileGeometry(0.86, 0.15, 0.05, 0.022);
    this.light.setUsage(THREE.DynamicDrawUsage);
    square.setAttribute('light', this.light);
    this.paint = new THREE.InstancedMesh(square, glows(reflects(new THREE.MeshStandardMaterial({ roughness: 0.3 }))), this.stickers.length);
    for (const mesh of [this.plastic, this.paint]) mesh.frustumCulled = false;
    this.group.add(this.plastic, this.paint);
    this.show(SOLVED);
  }

  show(facelets: Facelets): void {
    this.turning = null;
    this.shown = facelets;
    this.colors = faceColors.peek();
    this.stickers.forEach((_, i) => this.paint.setColorAt(i, COLORS[facelets[i] as Face]));
    this.paint.instanceColor!.needsUpdate = true;
    this.place();
  }

  /** @param next what the cube looks like afterwards */
  turn({ face, amount }: Turn, next: Facelets): void {
    if (this.turning) this.show(this.turning.next);
    this.turning = { face, angle: (amount === 3 ? 1 : -amount) * (Math.PI / 2), part: 0, next };
  }

  /** Puts everything where it belongs, and swings the layer that is turning. */
  private place(): void {
    const { turning, swung, helper } = this;
    if (turning) swung.makeRotationFromQuaternion(this.swing.setFromAxisAngle(NORMALS[turning.face], turning.angle * (1 - (1 - turning.part) ** 3)));
    for (const [mesh, parts] of [[this.plastic, this.pieces], [this.paint, this.stickers]] as const) {
      parts.forEach(({ piece, home }, i) => {
        const isTurning = turning && piece.dot(NORMALS[turning.face]) > 0.5;
        mesh.setMatrixAt(i, isTurning ? helper.multiplyMatrices(swung, home) : home);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The stickers of a layer light up. */
  flash(face: Face, strength: number): void {
    this.stickers.forEach(({ piece }, i) => {
      if (piece.dot(NORMALS[face]) > 0.5) this.heat[i] = Math.max(this.heat[i], strength);
    });
  }

  flashAll(strength: number): void {
    this.heat.fill(strength);
  }

  tick(seconds: number): void {
    const { turning, heat, light } = this;
    if (this.colors !== faceColors.peek()) this.show(this.shown);
    if (turning) {
      turning.part = Math.min(1, turning.part + seconds / TURN_SECONDS);
      if (turning.part === 1) this.show(turning.next);
      else this.place();
    }
    const cools = Math.exp(-seconds * 5);
    for (let i = 0; i < heat.length; i++) {
      heat[i] *= cools;
      const { r, g, b } = LIGHTS[this.shown[i] as Face];
      const power = this.shine + heat[i];
      light.setXYZ(i, r * power, g * power, b * power);
    }
    light.needsUpdate = true;
  }
}

/** Soft boxes in the dark, which can be seen in everything that is glossy. */
export function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#101c2a');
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
