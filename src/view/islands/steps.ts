import * as THREE from 'three';
import { STEPS } from '../../game/points';
import type { Hop } from '../../game/hop';
import { clamp, smooth } from './paint';
import { bendAt, slopeAt, STEP } from './road';

const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const [X, UP] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
/** Pixels of its picture. */
const [WIDTH, HEIGHT] = [832, 512];
/** Height of the number and of the line below it, in pixels. */
const [LARGE, SMALL] = [230, 54];
/** Height of a capital letter, compared to the font size. */
const CAPITAL = 0.686;
/** Turned towards the camera, just as the letters on the tiles. */
const LEAN = 0.5;
/** Above the water and the islands. */
const ABOVE = 0.1;

/** Beside the road, a few beats ahead of the cube. How large the number is, in units of the world. */
const WIDE = { x: 6.2, ahead: 3.8, size: 2.1, down: 1.2 };
/** On an island, on the side that the cube leaves free. */
const TALL = { x: 1.1, size: 1.5, down: -0.1 };
/** A narrow picture may not show that side yet. Then it lies further to the left, up to here, */
const LEFTMOST = -1.2;
/** or it waits, but not longer than this many beats before the cube is there. */
const LATEST = 1.4;
/** Beats between the cube and it, so that there is time to read. The island ends one beat before the next turn. */
const [AHEAD, MIDDLE, FAR_END] = [2.4, 2, 1.2];
/** Where its text ends on the right and at the top, and how much of the picture it may take up. The score is above it. */
const [END, TOP, EDGE, SCORE] = [new THREE.Vector3(1.3, -0.8, 0), new THREE.Vector3(0.6, 0.9, 0), 0.94, 0.7];
/** Seconds until it has faded, beside the road and after a mistake. */
const STAYS = 3.4;
const FADES = 0.45;

/** "×3" and "25 in a row". */
function draw(combo: number): THREE.CanvasTexture {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const context = canvas.getContext('2d')!;
  context.textAlign = 'center';
  context.fontStretch = 'expanded';
  const write = (text: string, height: number, bottom: number, color: string) => {
    context.font = `800 ${height / CAPITAL}px 'Archivo Variable', sans-serif`;
    context.fillStyle = color;
    // A dark edge, so that it can be read on bright water.
    context.shadowColor = 'rgb(4 8 12 / 0.85)';
    for (const blur of [26, 8]) {
      context.shadowBlur = blur;
      context.fillText(text, WIDTH / 2, bottom);
    }
    context.shadowColor = 'transparent';
    context.fillText(text, WIDTH / 2, bottom);
  };
  write(`×${combo}`, LARGE, 60 + LARGE, '#fff');
  write(`${STEPS[combo - 2]} in a row`, SMALL, HEIGHT - 48, '#c9d6ea');
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The step that the combo has reached. It lies in the world, and the cube hops past it. */
interface Sign {
  /** Its place on the way. Without one, it comes with the island after a leg. */
  beat: number | null;
  /** The index of the leg in which it was reached. */
  leg: number;
  /** How far it lies from the middle of the road. */
  x: number;
  since: number;
  left: number;
}

export class Steps {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly pictures = STEPS.map((_, i) => draw(i + 2));
  private readonly yaw = new THREE.Quaternion().setFromAxisAngle(UP, LEAN);
  private sign: Sign | null = null;
  private isTall = false;
  private readonly point = new THREE.Vector3();

  constructor() {
    // Bright enough to shine a little.
    const color = new THREE.Color('#fff').multiplyScalar(1.12);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH / LARGE, HEIGHT / LARGE), new THREE.MeshBasicMaterial({ color, map: this.pictures[0], transparent: true, depthWrite: false, fog: false }));
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** Sends all of its pictures to the graphics card before the first one is needed. */
  prepare(renderer: THREE.WebGLRenderer): void {
    for (const picture of this.pictures) renderer.initTexture(picture);
  }

  /** @param isTall such a screen has no room beside the road */
  show(combo: number, { leg }: Hop, beat: number, isTall: boolean): void {
    this.mesh.material.map = this.pictures[combo - 2];
    this.isTall = isTall;
    this.sign = { beat: isTall ? null : beat + WIDE.ahead, leg: leg!.index, x: isTall ? TALL.x : WIDE.x, since: 0, left: isTall ? Infinity : STAYS };
  }

  /** The combo is gone, or the run. */
  fade(): void {
    if (!this.sign?.since) return this.clear();
    this.sign.left = Math.min(this.sign.left, FADES);
  }

  clear(): void {
    this.sign = null;
    this.mesh.visible = false;
  }

  tick(seconds: number, hop: Hop, { beat, camera, isCalm }: { beat: number; camera: THREE.Camera; isCalm: boolean }): void {
    const { sign, mesh } = this;
    mesh.visible = false;
    if (!sign) return;
    if ((sign.left -= seconds) <= 0) return this.clear();
    const { size, down } = this.isTall ? TALL : WIDE;
    if (sign.beat === null) {
      // On the way to the island, there is something to turn, so it only comes up when the leg is done.
      if ((hop.leg?.index ?? 0) <= sign.leg) return;
      const start = hop.legs.find(({ index }) => index === sign.leg + 1)?.start ?? -Infinity;
      const at = Math.min(Math.max(start - MIDDLE, beat + AHEAD), start - FAR_END);
      if (at < beat) return this.clear();
      mesh.scale.setScalar(size);
      let { x } = TALL;
      const fits = () => (this.lay(x, down, at, beat), this.isSeen(camera));
      while (!fits() && x > LEFTMOST) x -= 0.1;
      if (x <= LEFTMOST && at - beat > LATEST) return;
      Object.assign(sign, { beat: at, x });
    }
    const at = sign.beat!;
    if (at < beat - 4) return this.clear();
    this.lay(sign.x, down, at, beat);
    mesh.scale.setScalar(size);
    sign.since += seconds;
    mesh.visible = true;
    if (!isCalm) mesh.scale.multiplyScalar(1 + 0.35 * (1 - clamp(sign.since / 0.16)) ** 2);
    mesh.material.opacity = smooth(0, 0.12, sign.since) * smooth(0, FADES, sign.left) * smooth(-3.4, -2, at - beat);
  }

  private lay(x: number, down: number, at: number, beat: number): void {
    const { position, quaternion } = this.mesh;
    position.set(0, 0, down).applyQuaternion(this.yaw);
    const ahead = (at - beat) * STEP - position.z;
    position.set(x + position.x, bendAt(ahead) + ABOVE, position.z - at * STEP);
    quaternion.setFromAxisAngle(X, slopeAt(ahead)).multiply(this.yaw).multiply(FLAT);
  }

  /** All of it can be seen, and nothing lies on it. */
  private isSeen(camera: THREE.Camera): boolean {
    this.mesh.updateMatrixWorld();
    const see = (corner: THREE.Vector3) => this.point.copy(corner).applyMatrix4(this.mesh.matrixWorld).project(camera);
    return see(END).x < EDGE && see(TOP).y < SCORE;
  }

  dispose(): void {
    for (const picture of this.pictures) picture.dispose();
  }
}
