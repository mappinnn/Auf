import * as THREE from 'three';
import { fromSensor, type Quaternion } from '../cube/rotation';
import { FACELETS, FACES, NORMAL, type Face, type Hold } from '../cube/geometry';
import { SOLVED, type Facelets, type Turn } from '../cube/model';
import { FACE_COLORS } from './colors';
import { Outline } from './outline';

const TURN_MS = 110;
/** Enough of an angle to see the top and the right side besides the front. */
const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.48, -0.58, 0));
const FIELD_OF_VIEW = 26;
const DISTANCE = 12.4;
/** The gyro may drift this far before a position known for sure corrects it. */
const DRIFT = 40;

/** Pieces that don't matter at the moment fade towards this grey. */
const FADED = new THREE.Color('#7d8488');
const FADE = 0.8;

/** The colours of a piece, whatever way round it is. */
const pieceKey = (colors: string[]) => [...colors].sort().join('');
/** For every sticker, all stickers of the same piece. */
const TOGETHER = FACELETS.map(({ piece }) => FACELETS.flatMap((other, i) => (other.piece.join() === piece.join() ? [i] : [])));

const NORMALS = Object.fromEntries(FACES.map((face) => [face, new THREE.Vector3(...NORMAL[face])])) as Record<
  Face,
  THREE.Vector3
>;

/** Turns the cube the way somebody holds it. */
function rotationOf({ up, front }: Hold): THREE.Quaternion {
  const right = new THREE.Vector3().crossVectors(NORMALS[up], NORMALS[front]);
  const matrix = new THREE.Matrix4().makeBasis(right, NORMALS[up], NORMALS[front]);
  return new THREE.Quaternion().setFromRotationMatrix(matrix).invert();
}

export function roundedSquare(size: number, radius: number): THREE.ShapeGeometry {
  const half = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half + radius, -half);
  shape.lineTo(half - radius, -half).quadraticCurveTo(half, -half, half, -half + radius);
  shape.lineTo(half, half - radius).quadraticCurveTo(half, half, half - radius, half);
  shape.lineTo(-half + radius, half).quadraticCurveTo(-half, half, -half, half - radius);
  shape.lineTo(-half, -half + radius).quadraticCurveTo(-half, -half, -half + radius, -half);
  return new THREE.ShapeGeometry(shape, 6);
}

/** Something around the cube that never stands still. */
export interface Backdrop {
  readonly group: THREE.Object3D;
  readonly fog: THREE.Fog;
  /** Goes on by so many seconds. It also tells where the cube and the camera are. */
  tick(seconds: number, camera: THREE.PerspectiveCamera, cube: THREE.Object3D, size: { width: number; height: number }): void;
  dispose(): void;
}
/** After a break, a backdrop doesn't jump ahead. */
const LONGEST_STEP = 0.05;

interface Animation {
  pivot: THREE.Group;
  pieces: THREE.Object3D[];
  axis: THREE.Vector3;
  angle: number;
  start: number;
  next: Facelets;
}

/**
 * Draws the cube. Pieces never leave their place for good: a turn swings a layer around, then puts it
 * back and recolours the stickers. That way the picture can't drift away from the real position.
 */
export class CubeView {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 200);
  private readonly cube = new THREE.Group();
  private readonly pieces: THREE.Group[] = [];
  private readonly stickers: THREE.Mesh[] = [];
  private readonly materials: Record<string, THREE.Material>;
  private readonly faded: Record<string, THREE.Material>;
  /** The pieces to look at, by their colours. Null if all of them matter. */
  private lit: Set<string> | null = null;
  private shown: Facelets = SOLVED;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  private animation: Animation | null = null;
  private backdrop: Backdrop | null = null;
  private tickedAt = 0;
  private readonly orientation = new THREE.Quaternion();
  /** How the cube is supposed to be held. */
  private hold = new THREE.Quaternion();
  /** Leads from the gyro's frame to the viewer's. */
  private gyroToViewer: THREE.Quaternion | null = null;
  private reading: THREE.Quaternion | null = null;
  private readonly resizing = new ResizeObserver(() => this.resize());
  private frame = 0;
  private readonly ring = new Outline();
  private ringAt = 0;

  constructor(private readonly host: HTMLElement) {
    this.materials = Object.fromEntries(
      FACES.map((face) => [face, new THREE.MeshLambertMaterial({ color: FACE_COLORS[face], fog: false })]),
    );
    this.faded = Object.fromEntries(
      FACES.map((face) => [face, new THREE.MeshLambertMaterial({ color: new THREE.Color(FACE_COLORS[face]).lerp(FADED, FADE) })]),
    );
    this.build();
    this.cube.add(this.ring.group);
    this.resetOrientation();
    this.cube.quaternion.copy(this.orientation);
    this.scene.add(this.cube, new THREE.HemisphereLight('#ffffff', '#c4c8cc', 2.7));
    const light = new THREE.DirectionalLight('#ffffff', 1.1);
    light.position.set(2, 5, 7);
    this.scene.add(light);
    this.camera.position.z = DISTANCE;

    host.append(this.renderer.domElement);
    // After the graphics card was busy with something else, the picture is empty.
    this.renderer.domElement.addEventListener('webglcontextrestored', () => this.draw());
    this.resizing.observe(host);
    this.enableDragging();
    this.show(SOLVED);
  }

  /** Shows a position without animation. */
  show(facelets: Facelets): void {
    this.endAnimation();
    this.shown = facelets;
    this.paint();
  }

  /** Fades everything except these pieces and the centres. Each is given by its colours. */
  highlight(pieces: Face[][] | null): void {
    const next = pieces && new Set(pieces.map(pieceKey));
    if (next === this.lit || (next && this.lit && pieceKey([...next]) === pieceKey([...this.lit]))) return;
    this.lit = next;
    // While a layer is turning, the new look comes with the end of the turn.
    if (!this.animation) this.paint();
  }

  private paint(): void {
    const { shown, lit } = this;
    this.stickers.forEach((sticker, i) => {
      const isLit = !lit || TOGETHER[i].length === 1 || lit.has(pieceKey(TOGETHER[i].map((at) => shown[at])));
      sticker.material = (isLit ? this.materials : this.faded)[shown[i]];
    });
    this.draw();
  }

  /** Puts something around the cube, or takes it away again. */
  setBackdrop(backdrop: Backdrop | null): void {
    if (this.backdrop) {
      this.scene.remove(this.backdrop.group);
      this.backdrop.dispose();
    }
    this.backdrop = backdrop;
    this.scene.fog = backdrop?.fog ?? null;
    this.tickedAt = performance.now();
    if (backdrop) this.scene.add(backdrop.group);
    else {
      const { camera, cube } = this;
      camera.fov = FIELD_OF_VIEW;
      camera.position.set(0, 0, DISTANCE);
      camera.quaternion.identity();
      camera.clearViewOffset();
      cube.position.set(0, 0, 0);
      cube.scale.setScalar(1);
      cube.visible = true;
      this.resize();
    }
    this.draw();
  }

  /** Puts a line of light around the cube, or takes it away again. */
  outline(isOn: boolean): void {
    this.ring.show(isOn, new THREE.Color(getComputedStyle(this.host).getPropertyValue('--held').trim() || '#4bd388'));
    this.ringAt = performance.now();
    this.draw();
  }

  /** Shows a position from another side at once, because the clock is running from the first moment. */
  place(facelets: Facelets, hold: Hold): void {
    this.reading = null;
    this.hold = rotationOf(hold);
    this.resetOrientation();
    this.cube.quaternion.copy(this.orientation);
    this.show(facelets);
  }

  /** Animates a turn. `next` is the position after it. */
  turn({ face, amount }: Turn, next: Facelets): void {
    if (this.animation) this.show(this.animation.next); // the real cube is faster than the animation
    if (this.reducedMotion.matches) return this.show(next);

    const axis = NORMALS[face];
    const pieces = this.pieces.filter((piece) => piece.position.dot(axis) > 0.5);
    const pivot = new THREE.Group();
    this.cube.add(pivot);
    pivot.add(...pieces);
    const angle = (amount === 3 ? 1 : -amount) * (Math.PI / 2);
    this.animation = { pivot, pieces, axis, angle, start: performance.now(), next };
    this.draw();
  }

  /** Follows the real cube's rotation. The first reading counts as the expected way to hold it. */
  followGyro(rotation: Quaternion): void {
    const { x, y, z, w } = fromSensor(rotation);
    this.reading = new THREE.Quaternion(x, y, z, w).normalize();
    this.gyroToViewer ??= this.hold.clone().multiply(this.reading.clone().invert());
    this.orientation.copy(TILT).multiply(this.gyroToViewer).multiply(this.reading);
    this.draw();
  }

  /** Forgets the gyro, for example when the cube disconnects or the picture should stay still. */
  ignoreGyro(): void {
    this.reading = null;
    this.resetOrientation();
  }

  /** Sets how the cube should be held from now on. */
  expectHold(hold: Hold): void {
    this.hold = rotationOf(hold);
    if (!this.reading) this.resetOrientation();
  }

  /** The turns just proved how the cube is held. Corrects the picture if the gyro has drifted away. */
  confirmHold(hold: Hold): void {
    this.hold = rotationOf(hold);
    if (!this.reading || !this.gyroToViewer) return this.resetOrientation();
    this.turnTo(hold);
  }

  /** Shows the cube as it is really held, unless it looks nearly like that already. How it should be held stays the same. */
  turnTo(hold: Hold, near = DRIFT): void {
    if (!this.reading || !this.gyroToViewer) return;
    const held = rotationOf(hold);
    if (this.gyroToViewer.clone().multiply(this.reading).angleTo(held) <= THREE.MathUtils.degToRad(near)) return;
    this.gyroToViewer = held.clone().multiply(this.reading.clone().invert());
    this.orientation.copy(TILT).multiply(held);
    this.draw();
  }

  resetOrientation(): void {
    this.gyroToViewer = this.reading ? this.hold.clone().multiply(this.reading.clone().invert()) : null;
    this.orientation.copy(TILT).multiply(this.hold);
    this.draw();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizing.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private build(): void {
    const body = new THREE.BoxGeometry(0.97, 0.97, 0.97);
    const plastic = new THREE.MeshLambertMaterial({ color: '#17191b', fog: false });
    const square = roundedSquare(0.88, 0.13);
    const at = new Map<string, THREE.Group>();

    for (const { face, piece: position } of FACELETS) {
      const id = position.join();
      let piece = at.get(id);
      if (!piece) {
        piece = new THREE.Group();
        piece.position.set(...position);
        piece.add(new THREE.Mesh(body, plastic));
        at.set(id, piece);
        this.pieces.push(piece);
        this.cube.add(piece);
      }
      const sticker = new THREE.Mesh(square, this.materials[face]);
      sticker.position.copy(NORMALS[face]).multiplyScalar(0.49);
      sticker.quaternion.setFromUnitVectors(NORMALS.F, NORMALS[face]);
      piece.add(sticker);
      this.stickers.push(sticker);
    }
  }

  private endAnimation(): void {
    if (!this.animation) return;
    const { pivot, pieces } = this.animation;
    this.cube.add(...pieces);
    this.cube.remove(pivot);
    this.animation = null;
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  /** Renders only while something moves, so an idle page uses no power. A backdrop always moves. */
  private draw(): void {
    this.frame ||= requestAnimationFrame(this.render);
  }

  private readonly render = () => {
    this.frame = 0;
    if (this.animation) {
      const { pivot, axis, angle, start, next } = this.animation;
      const progress = Math.min((performance.now() - start) / TURN_MS, 1);
      pivot.quaternion.setFromAxisAngle(axis, angle * (1 - (1 - progress) ** 2));
      if (progress === 1) this.show(next);
      else this.draw();
    }
    if (this.cube.quaternion.angleTo(this.orientation) > 0.002) {
      this.cube.quaternion.slerp(this.orientation, 0.35);
      this.draw();
    }
    const at = performance.now();
    if (this.ring.tick(Math.min((at - this.ringAt) / 1000, LONGEST_STEP), this.reducedMotion.matches)) this.draw();
    this.ringAt = at;
    if (this.backdrop) {
      const now = performance.now();
      const { clientWidth: width, clientHeight: height } = this.host;
      if (width && height) this.backdrop.tick(Math.min((now - this.tickedAt) / 1000, LONGEST_STEP), this.camera, this.cube, { width, height });
      this.tickedAt = now;
      this.draw();
    }
    this.renderer.render(this.scene, this.camera);
  };

  private enableDragging(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (event) => canvas.setPointerCapture(event.pointerId));
    canvas.addEventListener('pointermove', (event) => {
      if (!canvas.hasPointerCapture(event.pointerId)) return;
      const spin = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(event.movementY * 0.01, event.movementX * 0.01, 0),
      );
      this.orientation.premultiply(spin);
      // The next reading of the gyro has to go on from the new angle.
      this.gyroToViewer?.premultiply(TILT.clone().invert().multiply(spin).multiply(TILT));
      this.draw();
    });
    canvas.addEventListener('dblclick', () => this.resetOrientation());
  }
}
