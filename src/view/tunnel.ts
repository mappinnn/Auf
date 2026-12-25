import * as THREE from 'three';
import { FACES, type Face } from '../cube/geometry';
import { FACE_COLORS } from './colors';
import { roundedSquare, type Backdrop } from './cubeView';

/** Size of a sticker, with the gap around it. Three of them make one side of the tunnel. */
const CELL = 4;
const HALF = CELL * 1.5;
const ROWS = 34;
const LENGTH = ROWS * CELL;
/** Where the tunnel begins, behind the camera. */
const NEAR = 20;
const DARK = new THREE.Color('#1a1f23');
const COLORS = Object.fromEntries(FACES.map((face) => [face, new THREE.Color(FACE_COLORS[face])])) as Record<Face, THREE.Color>;
/** How much of their colour the walls show at most. The cube has to stay the brightest. */
const TINT = 0.4;
const WALLS = [
  { normal: new THREE.Vector3(0, 1, 0), along: new THREE.Vector3(1, 0, 0) },
  { normal: new THREE.Vector3(0, -1, 0), along: new THREE.Vector3(1, 0, 0) },
  { normal: new THREE.Vector3(1, 0, 0), along: new THREE.Vector3(0, 1, 0) },
  { normal: new THREE.Vector3(-1, 0, 0), along: new THREE.Vector3(0, 1, 0) },
].map((wall) => ({ ...wall, turned: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), wall.normal) }));

/** Units per second. */
const SLOWEST = 9;
const FASTEST = 71;
/** While a wrong turn has to go back, or if the user wants little motion. */
const CRAWL = 1.2;
const WAVE_SPEED = 78;
const MOST_WAVES = 10;
/** With so many right turns in a row, everything is at its height. */
const FULL_STREAK = 30;
const STREAKS = 90;
/** Beside a narrow result there is no room for the cube, so it stays in the middle. */
const WIDE = 760;
const ASIDE = 230;

const random = (from: number, to: number) => from + Math.random() * (to - from);
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The part of the way to its goal that something goes in this time. */
const ease = (seconds: number, pace: number) => 1 - Math.exp(-seconds * pace);

interface Tile {
  wall: (typeof WALLS)[number];
  lane: number;
  row: number;
  color: THREE.Color;
  /** From how much energy on it shows its colour. */
  from: number;
}

/** The cube flies through a tunnel of stickers. The longer the streak, the faster and more colourful it gets. */
export class Tunnel implements Backdrop {
  readonly group = new THREE.Group();
  readonly fog = new THREE.Fog('#0a0c0f', 24, 125);

  /** What the game is doing. */
  phase: 'ready' | 'play' | 'over' = 'ready';
  streak = 0;
  isOff = false;

  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly walls: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly lines: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Sprite;
  private readonly tiles: Tile[];
  private readonly lineSeeds = Array.from({ length: STREAKS }, () => ({ x: random(-1, 1), y: random(-1, 1), z: Math.random(), length: random(0.6, 1.6) }));
  private readonly helper = new THREE.Object3D();
  /** Colours that run down the tunnel. */
  private waves: { at: number; color: THREE.Color; width: number; light: number }[] = [];
  private now = 0;
  private way = 0;
  private speed = SLOWEST;
  /** From 0 to 1. */
  private energy = 0.1;
  private shake = 0;
  /** From 0 to 1: how far the cube has made room for the title, and the picture for the result. */
  private below = 1;
  private aside = 0;

  constructor() {
    const lanes = [-1, 0, 1];
    this.tiles = Array.from({ length: ROWS }, (_, row) =>
      WALLS.flatMap((wall) => lanes.map((lane) => ({ wall, lane, row, color: COLORS[FACES[Math.floor(Math.random() * 6)]], from: Math.random() }))),
    ).flat();
    this.walls = new THREE.InstancedMesh(roundedSquare(CELL * 0.92, CELL * 0.135), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), this.tiles.length);
    const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
    this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1), new THREE.MeshBasicMaterial({ ...light, color: '#dfe8ff', opacity: 0 }), STREAKS);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ ...light, map: softLight(), fog: false }));
    this.glow.position.z = -4;
    // They move all the time, so nothing is known about where they are.
    for (const mesh of [this.walls, this.lines]) mesh.frustumCulled = false;
    this.group.add(this.walls, this.lines, this.glow);
  }

  /** A right turn: its colour runs down the tunnel. */
  hit(face: Face): void {
    this.addWaves([{ at: 6, color: COLORS[face], width: 5, light: 1 }]);
  }

  /** A face is full: all six colours, one behind the other. */
  full(): void {
    this.addWaves(FACES.map((face, i) => ({ at: 14 + i * 9, color: COLORS[face], width: 5.5, light: 1.25 })));
    if (this.calm.matches) return;
    this.speed += 60;
    this.shake = 0.35;
  }

  /** A wrong turn: the flight stops. */
  miss(): void {
    this.waves = [];
    if (this.calm.matches) return;
    this.speed = -SLOWEST;
    this.shake = 0.5;
  }

  private addWaves(waves: Tunnel['waves']): void {
    if (this.calm.matches) return;
    this.waves = [...this.waves, ...waves].slice(-MOST_WAVES);
  }

  tick(seconds: number, camera: THREE.PerspectiveCamera, cube: THREE.Object3D, { width, height }: { width: number; height: number }): void {
    this.now += seconds;
    const isCalm = this.calm.matches;
    const goal = this.phase === 'play' ? (this.isOff ? 0 : clamp(0.1 + this.streak / FULL_STREAK)) : 0.12;
    this.energy += (goal - this.energy) * ease(seconds, this.isOff ? 7 : 1.8);
    const speed = this.isOff || isCalm ? CRAWL : SLOWEST + this.energy * (FASTEST - SLOWEST);
    this.speed += (speed - this.speed) * ease(seconds, 2.6);
    this.way += this.speed * seconds;
    for (const wave of this.waves) wave.at -= seconds * WAVE_SPEED;
    this.waves = this.waves.filter(({ at }) => at > -LENGTH);
    this.below += ((this.phase === 'ready' ? 1 : 0) - this.below) * ease(seconds, 5);
    this.aside += ((this.phase === 'over' ? 1 : 0) - this.aside) * ease(seconds, 5);
    this.shake = Math.max(0, this.shake - seconds);

    this.paintWalls();
    this.paintLines();
    this.group.rotation.z = isCalm ? 0 : Math.sin(this.now * 0.11) * 0.22;
    this.glow.scale.setScalar(13 + this.energy * 9);
    this.glow.material.opacity = this.isOff ? 0.15 : 0.45 + this.energy * 0.55;

    const drift = isCalm ? 0 : 1;
    const { now, shake } = this;
    cube.position.set(Math.sin(now * 0.9) * 0.12 * drift, 0.35 + Math.sin(now * 1.3) * 0.1 * drift - this.below * 0.75, 0);
    cube.scale.setScalar(1 - this.below * 0.2);
    camera.fov = width < height ? 50 : 37;
    camera.position.set(Math.sin(now * 0.4) * 0.4 * drift, 0.3 + Math.cos(now * 0.33) * 0.25 * drift, 18.5);
    camera.lookAt(0, -0.75, 0);
    camera.position.x += Math.sin(now * 71) * shake * 0.35;
    camera.position.y += Math.cos(now * 63) * shake * 0.25;
    camera.setViewOffset(width, height, width > WIDE ? -this.aside * ASIDE : 0, 0, width, height);
  }

  /** The tunnel winds, so there is always something to see at its end. */
  private bend(z: number): [x: number, y: number] {
    const far = (NEAR - z) / LENGTH;
    const now = this.calm.matches ? 0 : this.now;
    return [Math.sin(now * 0.31 + far * 2.2) * far * far * 26, Math.cos(now * 0.23 + far * 1.7) * far * far * 15];
  }

  private paintWalls(): void {
    const { helper, walls, waves, energy, isOff } = this;
    const color = new THREE.Color();
    this.tiles.forEach(({ wall, lane, row, color: own, from }, i) => {
      const z = around(row * CELL + this.way, LENGTH) - LENGTH + NEAR;
      const [x, y] = this.bend(z);
      helper.position.copy(wall.normal).multiplyScalar(-HALF).addScaledVector(wall.along, lane * CELL);
      helper.position.add({ x, y, z });
      helper.quaternion.copy(wall.turned);
      helper.scale.setScalar(1);
      helper.updateMatrix();
      walls.setMatrixAt(i, helper.matrix);

      color.copy(DARK).lerp(own, isOff ? 0 : smooth(from, from + 0.3, energy * 1.15) * TINT);
      for (const wave of waves) {
        const near = Math.exp(-(((z - wave.at) / wave.width) ** 2)) * wave.light;
        if (near > 0.02) color.lerp(wave.color, Math.min(1, near));
      }
      walls.setColorAt(i, color);
    });
    walls.instanceMatrix.needsUpdate = true;
    walls.instanceColor!.needsUpdate = true;
  }

  /** Lines of light that get longer with the speed. */
  private paintLines(): void {
    const { helper, lines } = this;
    const fast = clamp((this.speed - 22) / 60);
    lines.material.opacity = fast * 0.5;
    lines.visible = fast > 0;
    if (!lines.visible) return;
    this.lineSeeds.forEach((seed, i) => {
      const z = NEAR - around(seed.z * STREAKS - this.way * 1.7, STREAKS);
      const [x, y] = this.bend(z);
      helper.position.set(seed.x * HALF * 0.9 + x, seed.y * HALF * 0.9 + y, z);
      helper.quaternion.identity();
      helper.scale.set(1, 1, 1 + fast * 9 * seed.length);
      helper.updateMatrix();
      lines.setMatrixAt(i, helper.matrix);
    });
    lines.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.walls, this.lines]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.glow.material.map!.dispose();
    this.glow.material.dispose();
  }
}

/** The rest of a division, which is never negative here. */
const around = (value: number, length: number) => ((value % length) + length) % length;

function softLight(): THREE.CanvasTexture {
  const size = 256;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgb(170 185 255 / 0.34)');
  gradient.addColorStop(0.35, 'rgb(130 140 220 / 0.12)');
  gradient.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
