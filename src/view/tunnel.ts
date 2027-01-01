import { effect } from '@preact/signals';
import * as THREE from 'three';
import { FACELETS, FACES, NORMAL, type Face } from '../cube/geometry';
import { faceColors } from './colors';
import { roundedSquare, type Backdrop } from './cubeView';
import { lookOf, SECTION, stageOf, tilesOf, type Look, type Tile } from './looks';

const SECTIONS = 12;
const LENGTH = SECTIONS * SECTION;
/** Where the tunnel ends behind the camera. */
const NEAR = 20 + SECTION;
const DARK = new THREE.Color('#1a1f23');
const WHITE = new THREE.Color('#eef2ff');
const COLORS = Object.fromEntries(FACES.map((face) => [face, new THREE.Color()])) as Record<Face, THREE.Color>;
effect(() => FACES.forEach((face) => COLORS[face].set(faceColors.value[face])));
/** How much of their colour the walls show at most. The cube has to stay the brightest. */
const TINT = 0.4;
/** With a whole face of stickers on each side, the most that a section can have. */
const MOST = { square: 4 * 25, triangle: 3 * 2 * 5, cube: 9 };
type Shape = Look['shape'];
const SHAPES: Shape[] = ['square', 'triangle', 'cube'];

/** Units per second. */
const SLOWEST = 9;
const FASTEST = 71;
/** While something wrong has to be put right, or if the user wants little motion. */
const CRAWL = 1.2;
const WAVE_SPEED = 78;
const MOST_WAVES = 10;
const STREAKS = 90;
/** Beside a narrow result there is no room for the cube, so it stays in the middle. */
const WIDE = 760;
const ASIDE = 230;
/** Seconds in which the next cube arrives, and how far it comes from. */
const ARRIVAL = 0.22;
const FAR_AWAY = 15;

const random = (from: number, to: number) => from + Math.random() * (to - from);
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The part of the way to its goal that something goes in this time. */
const ease = (seconds: number, pace: number) => 1 - Math.exp(-seconds * pace);

interface Section {
  /** Counts how often it has flown by and come back at the far end. */
  lap: number;
  stage: number;
  tiles: Tile[];
}

/**
 * The cube flies through a tunnel of stickers. The longer the streak, the faster and more colourful it gets, and every
 * few points it looks different.
 */
export class Tunnel implements Backdrop {
  readonly group = new THREE.Group();
  readonly fog = new THREE.Fog('#0a0c0f', 24, 125);

  /** What the game is doing. */
  phase: 'ready' | 'play' | 'over' = 'ready';
  /** From 0 to 1: how well it goes at the moment. */
  heat = 0;
  /** How far the player has come. */
  points = 0;
  isOff = false;
  /** The next cube isn't there yet. */
  isAway = false;

  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly meshes: Record<Shape, THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>;
  private readonly lines: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Sprite;
  private readonly sections: Section[] = Array.from({ length: SECTIONS }, () => ({ lap: 0, stage: 0, tiles: [] }));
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
  /** From 1 to 0 while the next cube is on its way. */
  private away = 0;
  /** What comes next at the far end. */
  private stage = 0;
  /** Sections that were built. */
  private built = 0;
  /** From 0 to 1 after everything was replaced at once. */
  private light = 0;

  /** @param size of the player's cube */
  constructor(private readonly size = 1) {
    const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
    const flat = () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.meshes = {
      square: new THREE.InstancedMesh(roundedSquare(1, 0.147), flat(), SECTIONS * MOST.square),
      triangle: new THREE.InstancedMesh(roundedTriangle(0.1), flat(), SECTIONS * MOST.triangle),
      cube: new THREE.InstancedMesh(smallCube(), new THREE.MeshBasicMaterial({ vertexColors: true }), SECTIONS * MOST.cube),
    };
    this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1), new THREE.MeshBasicMaterial({ ...light, color: '#dfe8ff', opacity: 0 }), STREAKS);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ ...light, map: softLight(), fog: false }));
    this.glow.position.z = -4;
    // They move all the time, so nothing is known about where they are.
    for (const mesh of this.all) mesh.frustumCulled = false;
    for (const shape of SHAPES) this.meshes[shape].setColorAt(0, DARK);
    this.group.add(...this.all, this.glow);
    this.replaceAll();
  }

  private get all() {
    return [...Object.values(this.meshes), this.lines];
  }

  /** A turn: its colour runs down the tunnel. */
  hit(face: Face): void {
    this.addWaves([{ at: 6, color: COLORS[face], width: 5, light: 1 }]);
  }

  /** Something is complete: all six colours, one behind the other. */
  full(): void {
    this.addWaves(FACES.map((face, i) => ({ at: 14 + i * 9, color: COLORS[face], width: 5.5, light: 1.25 })));
    this.rush(60, 0.35);
  }

  /** Something went wrong: the flight stops. */
  miss(): void {
    this.waves = [];
    if (this.calm.matches) return;
    this.speed = -SLOWEST;
    this.shake = 0.5;
  }

  /** Another cube comes flying in. */
  arrive(): void {
    if (!this.calm.matches) this.away = 1;
  }

  private addWaves(waves: Tunnel['waves']): void {
    if (this.calm.matches) return;
    this.waves = [...this.waves, ...waves].slice(-MOST_WAVES);
  }

  private rush(speed: number, shake: number): void {
    if (this.calm.matches) return;
    this.speed += speed;
    this.shake = Math.max(this.shake, shake);
  }

  get isBusy(): boolean {
    return this.phase === 'play';
  }

  tick(seconds: number, camera: THREE.PerspectiveCamera, cube: THREE.Object3D, { width, height }: { width: number; height: number }): void {
    this.now += seconds;
    const isCalm = this.calm.matches;
    const goal = this.phase === 'play' ? (this.isOff ? 0 : clamp(0.1 + this.heat)) : 0.12;
    this.energy += (goal - this.energy) * ease(seconds, this.isOff ? 7 : 1.8);
    const speed = this.isOff || isCalm ? CRAWL : SLOWEST + this.energy * (FASTEST - SLOWEST);
    this.speed += (speed - this.speed) * ease(seconds, 2.6);
    this.way += this.speed * seconds;
    for (const wave of this.waves) wave.at -= seconds * WAVE_SPEED;
    this.waves = this.waves.filter(({ at }) => at > -LENGTH);
    this.below += ((this.phase === 'ready' ? 1 : 0) - this.below) * ease(seconds, 5);
    this.aside += ((this.phase === 'over' ? 1 : 0) - this.aside) * ease(seconds, 5);
    this.shake = Math.max(0, this.shake - seconds);
    this.away = isCalm ? 0 : clamp(this.away + ((this.isAway ? 1 : -1) * seconds) / ARRIVAL);
    this.light = Math.min(1, this.light + seconds * 1.6);

    this.changeLook();
    this.paintWalls();
    this.paintLines();
    this.group.rotation.z = isCalm ? 0 : Math.sin(this.now * 0.11) * 0.22;
    this.glow.scale.setScalar(13 + this.energy * 9);
    this.glow.material.opacity = this.isOff ? 0.15 : 0.45 + this.energy * 0.55;

    const drift = isCalm ? 0 : 1;
    const { now, shake } = this;
    cube.position.set(Math.sin(now * 0.9) * 0.12 * drift, 0.35 + Math.sin(now * 1.3) * 0.1 * drift - this.below * 0.75, -(this.away ** 2) * FAR_AWAY);
    cube.scale.setScalar(this.size * (1 - this.below * 0.2));
    cube.visible = !this.isAway || (!isCalm && this.away < 1);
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

  /** A new look comes flying in from the far end. A new round begins with the first one at once. */
  private changeLook(): void {
    const stage = stageOf(this.points);
    if (stage !== this.stage) {
      const goesOn = stage > this.stage && this.phase === 'play';
      this.stage = stage;
      // At a crawl, it would never arrive.
      if (!goesOn || this.calm.matches) return this.replaceAll();
      this.waves = [];
      this.rush(95, 0.25);
    }
    this.sections.forEach((section, i) => {
      const lap = Math.floor((i * SECTION + this.way) / LENGTH);
      if (lap > section.lap) this.build(section);
      section.lap = lap;
    });
  }

  private build(section: Section, isFirst = false): void {
    const { stage } = this;
    const isGate = !isFirst && this.sections.every((other) => other.stage !== stage);
    Object.assign(section, { stage, tiles: tilesOf(lookOf(stage), this.built++, isGate) });
  }

  private replaceAll(): void {
    this.light = 0;
    // The far ones first, because that is the order in which they are built later on.
    this.sections.forEach((section, i) => {
      this.build(section, true);
      section.lap = Math.floor((i * SECTION + this.way) / LENGTH);
    });
  }

  private paintWalls(): void {
    const { helper, meshes, waves, energy, isOff, light: shown } = this;
    const now = this.calm.matches ? 0 : this.now;
    const color = new THREE.Color();
    const used: Record<Shape, number> = { square: 0, triangle: 0, cube: 0 };
    this.sections.forEach((section, i) => {
      const { move, light } = lookOf(section.stage);
      const start = around(i * SECTION + this.way, LENGTH) - LENGTH + NEAR;
      for (const tile of section.tiles) {
        const { shape, color: own, from, isGate, row } = tile;
        const z = start - tile.along;
        const [x, y] = this.bend(z);
        const spin = move === 'layers' ? turned(now * 0.42 + z * 0.012 + row * 0.33) * (row % 2 ? 1 : -1) : move === 'spiral' ? z * 0.018 + now * 0.28 : 0;
        const size = move === 'breath' ? 1.12 + Math.sin(z * 0.09 + now * 1.9) * 0.2 : 1;
        const angle = tile.angle + spin;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const [across, out] = [tile.across * size, tile.out * size];
        const at = used[shape]++;
        const place = meshes[shape].instanceMatrix.array;
        if (shape === 'cube') {
          helper.position.set(x + out * sin, y - out * cos, z);
          helper.rotation.set(now * 0.7 + tile.angle * 5, now * 0.9 + tile.along, 0);
          helper.scale.setScalar(tile.width);
          helper.updateMatrix();
          helper.matrix.toArray(place, at * 16);
        } else {
          const [width, depth] = [tile.width * size * (tile.isFlipped ? -1 : 1), tile.depth * (tile.isFlipped ? -1 : 1)];
          // Its width goes along the wall, its height down the tunnel, and it faces the middle.
          place.set([cos * width, sin * width, 0, 0, 0, 0, -depth, 0, -sin, cos, 0, 0, x + across * cos + out * sin, y + across * sin - out * cos, z, 1], at * 16);
        }

        let strength = isOff ? 0 : light + (1 - light) * smooth(from, from + 0.3, energy * 1.15);
        if (move === 'shine' && !isOff) strength += 0.5 * Math.max(0, Math.sin(z * 0.16 + now * 3.2 + tile.angle)) ** 6;
        if (shape === 'cube') color.setScalar(0.16 + strength * 0.44);
        else color.copy(DARK).lerp(COLORS[own], strength * TINT);
        if (isGate) color.lerp(WHITE, 0.85);
        for (const wave of waves) {
          const near = Math.exp(-(((z - wave.at) / wave.width) ** 2)) * wave.light;
          if (near > 0.02) color.lerp(wave.color, Math.min(1, near));
        }
        if (shown < 1) color.multiplyScalar(shown);
        color.toArray(meshes[shape].instanceColor!.array, at * 3);
      }
    });
    for (const shape of SHAPES) {
      const mesh = meshes[shape];
      mesh.count = used[shape];
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = mesh.visible;
    }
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
      helper.position.set(seed.x * 5.4 + x, seed.y * 5.4 + y, z);
      helper.quaternion.identity();
      helper.scale.set(1, 1, 1 + fast * 9 * seed.length);
      helper.updateMatrix();
      lines.setMatrixAt(i, helper.matrix);
    });
    lines.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of this.all) {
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

/** A layer rests for most of the time and then makes a quarter turn. Whole numbers are quarter turns. */
function turned(time: number): number {
  const quarters = Math.floor(time);
  return (quarters + smooth(0, 0.3, time - quarters)) * (Math.PI / 2);
}

/** As wide and as high as 1, pointing up. */
function roundedTriangle(radius: number): THREE.ShapeGeometry {
  const corners = [new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0, 0.5)];
  const shape = new THREE.Shape();
  corners.forEach((corner, i) => {
    const towards = (other: THREE.Vector2) => corner.clone().add(other.clone().sub(corner).setLength(radius));
    const [from, to] = [towards(corners[(i + 2) % 3]), towards(corners[(i + 1) % 3])];
    if (i === 0) shape.moveTo(from.x, from.y);
    else shape.lineTo(from.x, from.y);
    shape.quadraticCurveTo(corner.x, corner.y, to.x, to.y);
  });
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 4);
}

/** A scrambled cube that is simple enough to have a hundred of them. Sides that face different ways are not as bright. */
function smallCube(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const add = (face: Face, centre: THREE.Vector3, half: number, color: THREE.Color) => {
    const normal = new THREE.Vector3(...NORMAL[face]);
    const side = new THREE.Vector3(normal.y, normal.z, normal.x);
    const up = new THREE.Vector3().crossVectors(normal, side);
    const corner = (a: number, b: number) => centre.clone().addScaledVector(side, a * half).addScaledVector(up, b * half);
    const shade = 1 - 0.18 * Math.abs(normal.x) - 0.36 * Math.abs(normal.z);
    for (const point of [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, -1), corner(1, 1), corner(-1, 1)]) {
      positions.push(...point.toArray());
      colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  };
  const black = new THREE.Color('#0b0d0f');
  for (const face of FACES) add(face, new THREE.Vector3(...NORMAL[face]).multiplyScalar(0.5), 0.5, black);
  FACELETS.forEach(({ face, piece }, i) => {
    const centre = new THREE.Vector3(...piece).addScaledVector(new THREE.Vector3(...NORMAL[face]), 0.52);
    // Any order without a pattern will do.
    add(face, centre.divideScalar(3), 0.14, COLORS[FACES[(i * 7 + Math.floor(i / 5) * 3) % 6]]);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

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
