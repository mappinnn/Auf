import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Width of the line. */
const LINE = 0.08;
/** How far each box stands out, and how much of it can be seen: a clear line, and light that fades around it. */
const SHELLS = [[LINE, 1], ...Array.from({ length: 11 }, (_, i) => [LINE + 0.026 * (i + 1), 0.105 - 0.008 * i])];
/** Width of a cube. */
const CUBE = 2.97;
const FADE_IN = 0.22;
const FADE_OUT = 0.12;

/**
 * A line of light around a cube, to say that it is held right. It consists of larger boxes of which only the far sides are
 * drawn, so the cube hides everything but the edge.
 */
export class Outline {
  readonly group = new THREE.Group();
  private readonly shells: { material: THREE.MeshBasicMaterial; opacity: number }[];
  private isOn = false;
  /** From 0 to 1. */
  private light = 0;

  /** @param prepare changes the materials for scenes that draw everything in their own way */
  constructor(prepare = <T extends THREE.Material>(material: T): T => material) {
    this.shells = SHELLS.map(([out, opacity]) => {
      const size = CUBE + 2 * out;
      const material = prepare(new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
      this.group.add(new THREE.Mesh(new RoundedBoxGeometry(size, size, size, 4, 0.1 + out), material));
      return { material, opacity };
    });
    this.group.visible = false;
  }

  show(isOn: boolean, color: THREE.Color): void {
    this.isOn = isOn;
    if (isOn) for (const { material } of this.shells) material.color.copy(color);
  }

  /** Goes on by so many seconds. Returns whether there is more to come. */
  tick(seconds: number, isCalm: boolean): boolean {
    const goal = this.isOn ? 1 : 0;
    if (this.light === goal) return false;
    const step = isCalm ? 1 : seconds / (this.isOn ? FADE_IN : FADE_OUT);
    this.light = this.isOn ? Math.min(1, this.light + step) : Math.max(0, this.light - step);
    const { light, group } = this;
    group.visible = light > 0;
    // It closes around the cube.
    group.scale.setScalar(this.isOn ? 1 + 0.16 * (1 - light) ** 2 : 1);
    for (const { material, opacity } of this.shells) material.opacity = opacity * light;
    return light !== goal;
  }
}
