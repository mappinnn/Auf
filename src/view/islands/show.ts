import * as THREE from 'three';
import { FACES } from '../../cube/geometry';
import type { Facelets, Turn } from '../../cube/model';
import type { Hop, Leg, Tile } from '../../game/hop';
import { STEPS } from '../../game/points';
import { Outline } from '../outline';
import { Belt } from './belt';
import { HopCube, studio } from './cube';
import { reflects } from './mirror';
import { clamp, COLORS, ease, LIGHTS, smooth } from './paint';
import type { Finish } from './post';
import { AHEAD, bendAt, Road, STEP, type Laid, type Stop } from './road';
import { Sparks } from './sparks';
import { Steps } from './steps';
import { Tiles, type Spot } from './tiles';
import { Water } from './water';

const FIELD_OF_VIEW = 40;
const CUBE = 0.5;
/** Half of the cube, so that it stands on a tile. */
const STAND = 1.5 * CUBE;
/**
 * How far the camera stands to the right of the way. So the cube never hides the tile that comes next, and its right side
 * can be seen, as in the other pictures of the app.
 */
const ASIDE = { wide: 0.6, tall: 0.36 };
/** How much of the cube's way to the side the camera goes along with. A narrow picture has no room for the rest. */
const FOLLOW = { wide: 0.55, tall: 0.92 };
const PLOT = 2.42;
const TILE = 2.02;
const SMALL = 1.24;
const STONE = 0.95;
/** Beats behind the cube that are still there. */
const BEHIND = 4;
const DANGER = 3;
/** On a tall screen, the cube makes room for the buttons below it, by this part of the height. */
const LIFT = 0.07;
/** Beside a narrow result there is no room for the cube. */
const WIDE = 760;

/** A blind tile turns over between these beats before the cube lands. On a tall screen, it comes into sight later. */
const TURNS_OVER = { wide: [2.7, 2.2], tall: [2, 1.5] } as const;
/** Beats in which the frame closes, */
const CLOSES = 1;
/** and those of the first turn after a break, so that nobody misses it. */
const CLOSES_FIRST = 3;

/** How high a spare sticker floats. */
const SPARE = 1.7;
/** Seconds that it takes to the others. */
const PICKED = 0.75;
const RIPPLE = new THREE.Color('#5f7ab8');
const LOST = new THREE.Color('#ff3b4a');
/** Bright enough to shine. */
const HELD = new THREE.Color('#4bd388').multiplyScalar(1.35);

/** Seconds in which something sinks that isn't on the way any more. */
const SINKS = 0.9;

/** What is drawn right now. */
interface Moment {
  hop: Hop;
  beat: number;
  /** Seconds since the first beat. */
  time: number;
  next: Tile | undefined;
  /** How many seconds a beat takes. */
  beatLasts: number;
}

/** Seconds after the end until the cube comes back. */
const RETURN = 1.5;

/** The cube hops over the sea, one step per beat, from island to island. */
export class IslandShow {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 400);
  readonly finish: Finish = { bloom: 0.26, threshold: 1.15, vignette: 0.04, grain: 0.016 };

  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly cube = new HopCube();
  private readonly belt = new Belt();
  private readonly ring = new Outline(reflects);
  private readonly sea = new Water();
  private readonly tiles = new Tiles(this.sea.look);
  private readonly sparks = new Sparks(320);
  private readonly steps = new Steps();
  private readonly light = new THREE.PointLight('#ffffff', 0, 18, 1.6);
  private readonly road = new Road();
  /** What isn't seen in the water. */
  private readonly unseen: THREE.Object3D[];
  private now = 0;
  private index = 0;
  private sway = 0;
  private energy = 0;
  private wobble = 0;
  private overFor = -1;
  private aside = 0;
  /** Spare stickers that were picked up, on their way to the others. */
  private picked: { from: THREE.Vector3; since: number }[] = [];
  private isNew = true;
  private size = { width: 1, height: 1 };

  /** Gets the place right above the cube, in pixels of the page. */
  follow: ((x: number, y: number) => void) | null = null;
  private readonly point = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    const { scene, cube } = this;
    scene.environment = studio(renderer);
    scene.background = this.sea.haze;
    renderer.setClearColor(0x000000, 0);
    const key = new THREE.DirectionalLight('#ffffff', 2.5);
    key.position.set(-4, 10, 5);
    cube.group.scale.setScalar(CUBE);
    cube.group.add(this.belt.mesh, this.ring.group);
    scene.add(this.sea.mesh, this.tiles.group, cube.group, this.light, this.sparks.mesh, this.steps.mesh, key);
    // They are always in sight, and the camera isn't in its place yet when everything is drawn for the first time.
    for (const thing of [cube.group, this.steps.mesh]) thing.traverse((one) => (one.frustumCulled = false));
    this.unseen = [...this.tiles.flats, this.belt.mesh, this.steps.mesh];
  }

  /** A new run, which waits on its first island. */
  begin(hop: Hop): void {
    this.cube.show(hop.facelets);
    this.road.begin();
    this.picked = [];
    this.index = 0;
    this.sway = this.energy = this.wobble = 0;
    this.overFor = -1;
    this.isNew = true;
    this.sparks.clear();
    this.steps.clear();
  }

  resize(width: number, height: number, sharpness: number): void {
    this.size = { width, height };
    this.sea.resize(Math.round(width * sharpness), Math.round(height * sharpness));
    this.camera.aspect = width / height;
  }

  /** The size of the picture in which it is drawn, in pixels. */
  drawnIn({ width, height }: { width: number; height: number }): void {
    this.sea.drawnIn(width, height);
  }

  /** Gets the programs of everything ready that can ever be seen, without holding anything up. */
  async prepare(renderer: THREE.WebGLRenderer): Promise<void> {
    await Promise.all([this.scene, this.sea.swell].map((part) => renderer.compileAsync(part, this.camera)));
  }

  /**
   * Draws everything once that only comes up later, such as the light after a turn or the first step of the combo. The
   * graphics card needs a moment for each kind of thing, and in the middle of a run that would be a stall.
   */
  rehearse(renderer: THREE.WebGLRenderer, draw: () => void): void {
    this.steps.prepare(renderer);
    this.tiles.rehearse();
    this.sparks.rehearse();
    const later = [this.ring.group, this.belt.mesh, this.steps.mesh];
    const were = later.map(({ visible }) => visible);
    for (const thing of later) thing.visible = true;
    draw();
    later.forEach((thing, i) => (thing.visible = were[i]));
  }

  /** The waves, and what is seen in the water, have to be there before the picture. */
  mirror(renderer: THREE.WebGLRenderer): void {
    this.sea.wave(renderer, this.camera);
    this.sea.mirror(renderer, this.scene, this.camera, this.unseen);
  }

  /** The position has changed without a turn. */
  show(facelets: Facelets): void {
    this.cube.show(facelets);
  }

  /** Puts a glow around the cube, or takes it away again. */
  outline(isOn: boolean): void {
    this.ring.show(isOn, HELD);
  }

  turned(turn: Turn, next: Facelets): void {
    if (this.calm.matches) this.cube.show(next);
    else this.cube.turn(turn, next);
  }

  // What happens

  private at(beat: number): { x: number; z: number } {
    return { x: this.road.xAt(beat), z: -beat * STEP };
  }

  hit(tile: Tile): void {
    const isPerfect = tile.grade === 'perfect';
    const { x, z } = this.at(tile.beat);
    const color = LIGHTS[tile.face];
    this.cube.flash(tile.face, isPerfect ? 1.1 : 0.5);
    this.light.color.copy(color);
    this.light.intensity = isPerfect ? 30 : 14;
    this.light.position.set(x, 0.8, z);
    if (tile.hasSpare) this.picked.push({ from: new THREE.Vector3(x, SPARE, z), since: this.now });
    if (this.calm.matches) return;
    this.sea.ring(x, z, isPerfect ? 1 : 0.5, color);
    this.sparks.burst({ count: isPerfect ? 12 : 4, color: COLORS[tile.face], at: new THREE.Vector3(x, 0.2, z), wide: 0.9, up: 5.4, spread: 2, size: 0.17, life: 0.9 });
  }

  /** The combo has gone up. */
  step(combo: number, tile: Tile, hop: Hop): void {
    const { width, height } = this.size;
    this.steps.show(combo, hop, hop.beat(), height > width);
    this.cube.flashAll(0.8 + combo * 0.2);
    if (this.calm.matches) return;
    const { x, z } = this.at(tile.beat);
    this.sea.ring(x, z, 1 + combo * 0.1, LIGHTS[tile.face]);
    this.sparks.burst({ count: 8 + combo * 6, color: COLORS[tile.face], at: new THREE.Vector3(x, 0.3, z), wide: 1.4, up: 9, spread: 3.6, size: 0.22, life: 1.5 });
  }

  slip(tile: Tile): void {
    const { x, z } = this.at(tile.beat);
    this.wobble = 1;
    this.steps.fade();
    if (!this.calm.matches) this.sea.ring(x, z, 0.9, LOST);
  }

  /** More points than ever before. */
  best(): void {
    this.cube.flashAll(1.8);
    if (this.calm.matches) return;
    const { x, z } = this.cube.group.position;
    FACES.forEach((face, i) => this.sea.ring(x + Math.cos(i) * 2, z + Math.sin(i) * 2, 1.4, LIGHTS[face]));
  }

  leg(leg: Leg, isHome: boolean): void {
    this.cube.flashAll(isHome ? 1.8 : 0.8);
    if (!isHome || this.calm.matches) return;
    const { x, z } = this.at((leg.tiles.at(-1)?.beat ?? leg.start) + 1);
    FACES.forEach((face, i) => {
      this.sea.ring(x + Math.cos(i) * 2, z + Math.sin(i) * 2, 1.4, LIGHTS[face]);
      this.sparks.burst({ count: 26, color: COLORS[face], at: new THREE.Vector3(x, 0.3, z), wide: 2.6, up: 11, spread: 4.5, size: 0.24, life: 2 });
    });
  }

  over(): void {
    this.overFor = 0;
    this.steps.fade();
  }

  // Every frame

  /** @param at the moment that is drawn, in milliseconds */
  tick(seconds: number, hop: Hop, at = performance.now()): void {
    this.now += seconds;
    // Before the start and after the end, the cube stays where it is.
    const beat = hop.beat(at);
    if (this.road.lay(hop, beat, this.now)) this.index = this.road.at(beat, this.now).index;
    if (this.overFor >= 0) this.overFor += seconds;
    const isOver = this.overFor >= 0;
    const { index, x, y, part, long } = this.road.at(beat, this.now);
    const z = -beat * STEP;
    const lands = index !== this.index && hop.phase === 'play';
    this.index = index;
    if (lands) this.land(this.road.laid[index].stop);
    this.energy += (clamp((hop.points.combo - 1) / STEPS.length) - this.energy) * ease(seconds, 1.4);
    this.wobble = Math.max(0, this.wobble - seconds * 1.9);
    this.light.intensity *= Math.exp(-seconds * 4.5);
    const { width, height } = this.size;
    this.sway += (x * (height > width ? FOLLOW.tall : FOLLOW.wide) - this.sway) * ease(seconds, 3);

    const isCalm = this.calm.matches;
    const waits = hop.phase !== 'play';
    const hopping = waits ? 0.1 + 0.1 * Math.sin(this.now * 2.2) : y * (isCalm ? 0.4 : 1);
    const squash = waits ? 0 : Math.exp(-part * long * 13);
    const { group } = this.cube;
    const sinks = isOver ? Math.max(0, this.overFor - 0.25) : 0;
    // It goes down, and comes up again for the result, just as the real one looks now.
    const back = smooth(RETURN, RETURN + 1.1, this.overFor);
    if (back) {
      group.position.set(x, STAND + 0.7 + Math.sin(this.now * 1.4) * 0.12 - (1 - back) * 5, z - RETURN);
      group.rotation.set(0, (this.overFor - RETURN) * 0.35, 0);
    } else {
      group.position.set(x, STAND + hopping - squash * 0.05 - sinks ** 2 * 9, z);
      group.rotation.set(sinks * 0.9, 0, Math.sin(this.now * 38) * this.wobble * 0.1 + sinks * 0.7);
    }
    group.scale.set(CUBE * (1 + squash * 0.05), CUBE * (1 - squash * 0.1), CUBE * (1 + squash * 0.05));
    group.visible = sinks < 1.4 || back > 0;

    this.paint(hop, beat, hop.time(at));
    this.steps.tick(seconds, hop, { beat, camera: this.camera, isCalm });
    const next = isOver ? undefined : hop.next;
    const ahead = next ? next.beat - beat : 99;
    // As soon as a turn is done, the band shows the next one.
    const near = next && hop.phase === 'play' && !next.isBlind ? smooth(4, 2.6, ahead) * (0.62 + 0.38 * smooth(1, 0, ahead)) : 0;
    this.belt.show(next?.face ?? null, next?.way ?? next?.begun?.way ?? null, near, seconds, isCalm);

    this.cube.tick(seconds);
    this.ring.tick(seconds, isCalm);
    this.sparks.tick(seconds);
    const round = hop.reached?.round ?? 0;
    const pulse = waits ? 0.25 : Math.exp(-(beat - Math.floor(beat)) * 3.2);
    this.sea.tick(seconds, { x, z, round, pulse: isCalm ? 0.3 : pulse, energy: this.energy, danger: hop.phase === 'play' && hop.lives <= DANGER ? 1 - (hop.lives - 1) / DANGER / 1.5 : isOver ? 0.9 * (1 - smooth(1, 2.6, this.overFor)) : 0, isNew: this.isNew });
    this.isNew = false;
    this.moveCamera(seconds, z);
    const point = this.point.set(this.sway, STAND * 2 + 1.9, z).project(this.camera);
    this.follow?.(((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height);
  }

  private land(stop: Stop): void {
    if (this.calm.matches || stop.tile) return;
    this.sea.ring(stop.x, -stop.beat * STEP, stop.island ? 0.3 : 0.14, RIPPLE);
  }

  private paint(hop: Hop, beat: number, time: number): void {
    const { tiles, sea, road, now } = this;
    const moment = { hop, beat, time, next: hop.next, beatLasts: 60 / hop.tempo.bpmAt(beat) };
    tiles.begin();
    sea.begin();
    for (const laid of road.laid) this.put(laid, moment, 0, false);
    road.gone = road.gone.filter(({ since }) => now - since < SINKS);
    for (const { laid, since } of road.gone) this.put(laid, moment, smooth(0, SINKS - 0.1, now - since), true);
    // A spare sticker flies to the others, which are at the top.
    this.picked = this.picked.filter(({ since }) => now - since < PICKED);
    for (const { from, since } of this.picked) {
      const part = (now - since) / PICKED;
      const goal = new THREE.Vector3(0, 0.84, 0.9).unproject(this.camera);
      tiles.spare(from.clone().lerp(goal, part ** 2).add(new THREE.Vector3(0, Math.sin(part * Math.PI) * 1.4, 0)), now * 9, 1.15);
    }
    tiles.end();
  }

  /** Draws one thing on the way, with its light on the water. */
  private put({ stop, born, isSmall, before }: Laid, moment: Moment, sink: number, isGone: boolean): void {
    const ahead = stop.beat - moment.beat;
    if (ahead > AHEAD || ahead < -BEHIND) return;
    const { now, sea, tiles } = this;
    const byBeat = clamp((AHEAD - ahead) / 1.8);
    const byBirth = clamp((now - born) * 2.6);
    const rise = 1 - (1 - Math.min(byBeat, byBirth)) ** 3;
    const falls = this.overFor >= 0 ? smooth(0, 1.3, this.overFor - Math.abs(ahead) * 0.05) : 0;
    const up = rise * (1 - sink) * (1 - falls) * smooth(-BEHIND, -BEHIND + 1.6, ahead);
    const spot = { x: stop.x, z: -stop.beat * STEP, ahead: ahead * STEP, down: (1 - up) * 4 };
    const since = -ahead * moment.beatLasts;
    if (stop.tile) this.putTile(stop.tile, spot, moment, { up, isGone, size: isSmall ? SMALL : TILE, before });
    else if (stop.island) this.putIsland(stop.island.leg, spot, moment, up, since);
    else {
      if (up > 0.6) sea.float(stop.x, spot.z, STONE, STONE);
      tiles.stone(spot, up, since);
    }
  }

  private putTile(tile: Tile, spot: Spot & { down: number }, { hop, beat, time, next }: Moment, { up, isGone, size, before }: { up: number; isGone: boolean; size: number; before?: Stop }): void {
    const { now, sea, tiles } = this;
    const ahead = tile.beat - beat;
    const since = Math.max(0, time - tile.hitAt);
    const isLost = !!tile.grade && tile.grade !== 'perfect' && tile.grade !== 'good';
    const lost = isLost ? smooth(0, 0.9, since) : 0;
    spot.down += lost * 2.4;
    const isNext = tile === next && !isGone && hop.phase === 'play';
    const near = clamp(1 - ahead / 5);
    const [from, to] = TURNS_OVER[this.camera.aspect < 1 ? 'tall' : 'wide'];
    const over = tile.isBlind && !tile.grade ? clamp((from - ahead) / (from - to)) : 0;
    if (tile.trigger && before && !isLost && !isGone) tiles.ribbon({ ...spot, x: before.x, z: -before.beat * STEP, ahead: (before.beat - beat) * STEP }, spot, size, up);
    tiles.turn(spot, tile, { size, isNext, near, up: up * (1 - lost), since, over });
    if (tile.hasSpare && !tile.grade && !isGone && up > 0.5) {
      tiles.spare(new THREE.Vector3(spot.x, bendAt(spot.ahead) - spot.down + SPARE + Math.sin(now * 2.6 + tile.beat) * 0.12, spot.z), Math.sin(now * 2.2 + tile.beat) * 0.55, up * 1.1);
      tiles.column(spot, 0.32 * up);
    }
    const wide = size * (tile.way ? 1 : 1.26);
    if (up > 0.6 && !isLost) sea.float(spot.x, spot.z, wide, wide);
    if (isNext) {
      const open = ahead / (tile.isFirst ? CLOSES_FIRST : CLOSES);
      if (open <= 1 && open > -0.35) tiles.frame(spot, size, Math.max(0, open));
      if (!over) sea.spot(spot.x, spot.z, 0.35 + 0.4 * near, LIGHTS[tile.face]);
    } else if (tile.grade && !isLost) {
      const isPerfect = tile.grade === 'perfect';
      // It goes down with its tile, also at the end, when no time goes by any more.
      sea.spot(spot.x, spot.z, up * (0.18 + Math.exp(-since * 3.2) * (isPerfect ? 1.3 : 0.6)), LIGHTS[tile.face]);
      if (!this.calm.matches && since < 0.7) tiles.beam(spot, size, tile.face, up * (1 - since / 0.7) ** 2 * (isPerfect ? 0.85 : 0.3));
    }
  }

  /** @param leg the one that comes after it */
  private putIsland(leg: Leg | null, spot: Spot, { hop }: Moment, up: number, since: number): void {
    const { now, sea, tiles } = this;
    const before = leg && hop.legs[hop.legs.indexOf(leg) - 1];
    const isHome = !!before && before.round !== leg.round;
    // It lights up row by row, as soon as the cube is there. The one of a solved cube shines from far away.
    const isThere = !leg || spot.ahead <= 0.02 * STEP;
    const light = isThere ? 0.12 + Math.exp(-Math.max(0, since) * 1.6) * (hop.phase === 'ready' ? 0 : 0.7) + (isHome ? 0.5 : 0) : isHome ? 0.5 + 0.12 * Math.sin(now * 3) : 0.05;
    if (up > 0.6) sea.float(0, spot.z, PLOT * 3, PLOT);
    for (const column of [0, 1, 2]) tiles.plot({ ...spot, x: (column - 1) * PLOT }, PLOT * 0.95, light, up);
    if (isThere && spot.ahead > -3 * STEP) sea.spot(0, spot.z, isHome ? 0.5 : 0.2, RIPPLE);
  }

  private moveCamera(seconds: number, z: number): void {
    const { camera } = this;
    const { width, height } = this.size;
    const isTall = height > width;
    const isOver = this.overFor >= 0;
    // The result covers the left side of a wide picture.
    this.aside += (Number(isOver && width > WIDE) - this.aside) * ease(seconds, 2.4);
    const shake = this.calm.matches ? 0 : this.wobble ** 2 * 0.14;
    const { high, back, look, turned } = isTall ? { high: 15.6, back: 10.4, look: 4.6, turned: ASIDE.tall } : { high: 11.8, back: 9.8, look: 4.9, turned: ASIDE.wide };
    const x = this.sway;
    camera.position.set(x + Math.sin(turned) * back + Math.sin(this.now * 47) * shake, high, z - look * 0.5 + Math.cos(turned) * back);
    this.tiles.lean = turned * 0.72;
    camera.lookAt(x, bendAt(look) * 0.5, z - look);
    // The road starts in the lower left corner, so more of it fits. In a narrow picture, the cube is close to the edge anyway.
    const shift = this.aside * width * 0.16 + (isTall ? 0.09 : -0.04) * width;
    camera.setViewOffset(width, height, -shift, isTall ? LIFT * height : 0, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  dispose(): void {
    this.tiles.dispose();
    this.sea.dispose();
    this.steps.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((object) => {
      const { geometry, material } = object as THREE.Mesh;
      geometry?.dispose();
      for (const one of Array.isArray(material) ? material : material ? [material] : []) one.dispose();
      (object as THREE.InstancedMesh).isInstancedMesh && (object as THREE.InstancedMesh).dispose();
    });
  }
}
