import { effect } from '@preact/signals';
import * as THREE from 'three';
import { fromSensor, type Quaternion } from '../cube/rotation';
import { FACELETS, FACES, NORMAL, type Face, type Hold } from '../cube/geometry';
import { SOLVED, type Facelets, type Turn } from '../cube/model';
import { faceColors } from './colors';
import { Outline } from './outline';
import { Rest } from './rest';

const TURN_MS = 110;
/** Enough of an angle to see the top and the right side besides the front. */
const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.48, -0.58, 0));
const FIELD_OF_VIEW = 26;
const DISTANCE = 12.4;
/** The gyro may drift this far before a position known for sure corrects it. */
const DRIFT = 40;
/** So many pixels make a touch a swipe. */
const SWIPE = 14;

/** Pieces that don't matter at the moment are grey, without any hint of their colours. */
const GREY = '#7d8488';

/** One for each side. The view gives them their colours. */
const paints = () =>
  Object.fromEntries(FACES.map((face) => [face, new THREE.MeshLambertMaterial({ fog: false })])) as Record<Face, THREE.MeshLambertMaterial>;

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

/** Something around the cube that keeps moving. */
export interface Backdrop {
  /** Somebody plays in it. If not, it may stand still after a while. */
  readonly isBusy: boolean;
  readonly group: THREE.Object3D;
  readonly fog: THREE.Fog;
  /** Goes on by so many seconds. It also tells where the cube and the camera are. */
  tick(seconds: number, camera: THREE.PerspectiveCamera, cube: THREE.Object3D, size: { width: number; height: number }): void;
  dispose(): void;
}
/** After a break, a backdrop doesn't jump ahead. */
const LONGEST_STEP = 0.05;
/** A turn of the whole cube that wakes a backdrop up, in radians. */
const MOVED = 0.09;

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
  private readonly materials = paints();
  private readonly stopPainting: () => void;
  private readonly grey = new THREE.MeshLambertMaterial({ color: GREY, fog: false });
  /** The pieces to look at, by their colours. Null if all of them matter. */
  private lit: Set<string> | null = null;
  private shown: Facelets = SOLVED;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  private animation: Animation | null = null;
  private backdrop: Backdrop | null = null;
  private tickedAt = 0;
  private readonly rest = new Rest();
  /** Something else than the backdrop has changed since the last picture. */
  private isStale = false;
  /** Where the cube was when it last moved for real. A cube on the table also reports its rotation all the time. */
  private readonly lay = new THREE.Quaternion();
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
  /** Lets fingers turn layers: a swipe over a sticker calls this, one beside the cube still turns the view. */
  onSwipe: ((turn: Turn) => void) | null = null;

  constructor(private readonly host: HTMLElement) {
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
    this.stopPainting = effect(() => {
      for (const face of FACES) this.materials[face].color.set(faceColors.value[face]);
      this.draw();
    });
  }

  /** Shows a position without animation. */
  show(facelets: Facelets): void {
    this.endAnimation();
    this.shown = facelets;
    this.paint();
  }

  /** Only these pieces and the centres keep their full colour. Each is given by its colours. */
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
      sticker.material = isLit ? this.materials[shown[i] as Face] : this.grey;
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

  /** Puts a glow around the cube, or takes it away again. */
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
    if (this.orientation.angleTo(this.lay) < MOVED) return this.ask();
    this.lay.copy(this.orientation);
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
    this.stopPainting();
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

  /** Everything is where it belongs, without a movement. */
  private settle(): void {
    if (this.animation) this.show(this.animation.next);
    this.cube.quaternion.copy(this.orientation);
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

  /** Renders only while something moves, so an idle page uses no power. */
  private draw(): void {
    this.isStale = true;
    this.ask();
  }

  private ask(): void {
    this.frame ||= requestAnimationFrame(this.render);
  }

  private readonly render = () => {
    this.frame = 0;
    // Another page is open, or a game with its own cube. The picture is drawn again as soon as it comes back.
    if (!this.host.isConnected) return this.settle();
    if (this.isStale) this.rest.stir();
    this.isStale = false;
    if (this.backdrop) {
      this.frame = requestAnimationFrame(this.render);
      if (!this.rest.wants(this.backdrop.isBusy ? 'plays' : 'waits')) return;
    }
    if (this.animation) {
      const { pivot, axis, angle, start, next } = this.animation;
      const progress = Math.min((performance.now() - start) / TURN_MS, 1);
      pivot.quaternion.setFromAxisAngle(axis, angle * (1 - (1 - progress) ** 2));
      if (progress === 1) this.show(next);
      else this.draw();
    }
    if (this.cube.quaternion.angleTo(this.orientation) > 0.002) {
      this.cube.quaternion.slerp(this.orientation, 0.35);
      this.ask();
    }
    const at = performance.now();
    if (this.ring.tick(Math.min((at - this.ringAt) / 1000, LONGEST_STEP), this.reducedMotion.matches)) this.draw();
    this.ringAt = at;
    if (this.backdrop) {
      const now = performance.now();
      const { clientWidth: width, clientHeight: height } = this.host;
      if (width && height) this.backdrop.tick(Math.min((now - this.tickedAt) / 1000, LONGEST_STEP), this.camera, this.cube, { width, height });
      this.tickedAt = now;
    }
    this.renderer.render(this.scene, this.camera);
  };

  private enableDragging(): void {
    const canvas = this.renderer.domElement;
    /** The sticker under the finger, and where it was touched. Null once the layer has turned. */
    let touched: { sticker: number; x: number; y: number } | null = null;
    let isTurning = false;
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      const sticker = this.onSwipe ? this.stickerAt(event) : null;
      isTurning = sticker !== null;
      touched = sticker === null ? null : { sticker, x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!canvas.hasPointerCapture(event.pointerId)) return;
      if (isTurning) {
        if (!touched) return;
        const [x, y] = [event.clientX - touched.x, event.clientY - touched.y];
        if (Math.hypot(x, y) < SWIPE) return;
        const turn = this.turnBySwipe(touched.sticker, x, y);
        touched = null;
        // Outer layers only: the middle ones of a smart cube don't exist for its sensors.
        if (turn) this.onSwipe?.(turn);
        return;
      }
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

  private stickerAt({ clientX, clientY }: PointerEvent): number | null {
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    const at = new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(at, this.camera);
    // The black parts between the stickers belong to them, because fingers are big.
    const hit = ray.intersectObjects(this.pieces)[0];
    if (!hit?.face) return null;
    const piece = this.pieces.find((group) => group.children.includes(hit.object))!;
    const normal = hit.face.normal.clone().applyQuaternion(hit.object.quaternion);
    const sticker = FACELETS.findIndex(({ face, piece: position }) => NORMALS[face].dot(normal) > 0.9 && piece.position.distanceTo(new THREE.Vector3(...position)) < 0.1);
    return sticker < 0 ? null : sticker;
  }

  /** The turn that moves this sticker in the direction of the finger. Null for a middle layer. */
  private turnBySwipe(sticker: number, x: number, y: number): Turn | null {
    const { face, piece } = FACELETS[sticker];
    const normal = NORMALS[face];
    const swipe = new THREE.Vector3(x, -y, 0).normalize();
    const along = (axis: THREE.Vector3) => axis.clone().cross(normal).applyQuaternion(this.cube.quaternion).dot(swipe);
    const [side] = FACES.filter((other) => Math.abs(NORMALS[other].dot(normal)) < 0.5).sort((a, b) => along(NORMALS[b]) - along(NORMALS[a]));
    // Seen from this side, the sticker moves counterclockwise. If it is in the opposite layer, that one turns clockwise.
    const depth = NORMALS[side].dot(new THREE.Vector3(...piece));
    if (Math.abs(depth) < 0.5) return null;
    return depth > 0 ? { face: side, amount: 3 } : { face: FACES.find((other) => NORMALS[other].dot(NORMALS[side]) < -0.5)!, amount: 1 };
  }
}
