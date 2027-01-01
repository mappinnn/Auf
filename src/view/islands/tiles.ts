import * as THREE from 'three';
import { isHit, type Tile } from '../../game/hop';
import type { Face } from '../../cube/geometry';
import { HIDDEN, Letters } from './letters';
import { reflects } from './mirror';
import { clamp, COLORS, LIGHTS, NOTHING, smooth, tileGeometry, upload } from './paint';
import { Quads } from './quads';
import { bendAt, slopeAt } from './road';
import type { Sea } from './seas';

const THICK = 0.42;
const MOST = 160;
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const X = new THREE.Vector3(1, 0, 0);
const WHITE = new THREE.Color('#ffffff');
const DARK = new THREE.Color('#2a3246');
/** Letters have a touch of the colour of their tile. */
const INKS: Record<Face, THREE.Color> = {
  U: DARK, R: new THREE.Color('#ffeef0'), F: new THREE.Color('#eafff3'), D: new THREE.Color('#463100'), L: new THREE.Color('#fff2e8'), B: new THREE.Color('#ecf3ff'),
};
/** How far they stand out from it. */
const RAISED = 0.13;
/** The same as the stickers that are left, at the top of the screen. */
const LOST = new THREE.Color('#9d84ff');
/** How much wider than its tiles the ribbon of a trigger is. */
const RIBBON = 1.34;
const RIBBON_DOWN = 0.2;
const UP = new THREE.Vector3(0, 1, 0);
/** White is brighter than the other colours, and would drown its letter. */
const DIM = { U: 0.5, R: 1, F: 1, D: 0.75, L: 1, B: 1 };

/** Where something lies on the way: to the side, and how far ahead of the cube. */
export interface Spot {
  x: number;
  z: number;
  /** Units ahead of the cube, negative behind it. */
  ahead: number;
  /** Below its usual height. */
  down?: number;
}

/**
 * All tiles on the way. A colour of the cube always means a turn. Everything else has the colour of the sea: the beats
 * without a turn, and the islands. Some tiles are special: a half turn lies on a second, wider tile, a ribbon holds the turns of a trigger together,
 * a blind tile turns over before the cube lands, and a spare sticker floats above the tile it is on.
 */
export class Tiles {
  readonly group = new THREE.Group();
  /** What lies flat on the tiles can't be seen in the water. */
  readonly flats: THREE.Object3D[];
  private readonly slabs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly spares: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly tops: Quads;
  private readonly frames: Quads;
  private readonly beams: Quads;
  private readonly letters = new Letters(24);
  private readonly helper = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly under = new THREE.Color();
  private readonly yaw = new THREE.Quaternion();
  private count = 0;
  /** Spare stickers are turned towards the camera. */
  lean = 0;

  /** @param sea the colours of the sea as it is right now */
  constructor(private readonly sea: Sea) {
    const slab = tileGeometry(1, 0.17, THICK, 0.045);
    slab.rotateX(-Math.PI / 2).translate(0, -THICK, 0);
    this.slabs = new THREE.InstancedMesh(slab, reflects(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.05 })), MOST);
    this.slabs.setColorAt(0, new THREE.Color());
    this.slabs.frustumCulled = false;
    const sticker = tileGeometry(0.92, 0.2, 0.16, 0.05);
    sticker.translate(0, 0, -0.08);
    this.spares = new THREE.InstancedMesh(sticker, reflects(new THREE.MeshStandardMaterial({ color: LOST, emissive: LOST, emissiveIntensity: 0.55, roughness: 0.25 })), 6);
    this.spares.frustumCulled = false;
    // data: brightness of the edge, light of the whole tile, length compared to its width
    this.tops = new Quads(MOST, `
      void main() {
        vec2 p = at * vec2(1., data.z); float d = box(p, vec2(.93, data.z - .07), .3); float w = fwidth(d) * 1.2; if (d > w) discard;
        float body = 1. - smoothstep(-w, w, d); float rim = smoothstep(-.13, -.03, d);
        gl_FragColor = vec4(tint.rgb * (rim * data.x + data.y * (.62 + rim * .9)) * body * tint.a, 1.);
      }`);
    // data: thickness of the line
    this.frames = new Quads(6, `
      void main() {
        float d = box(at, vec2(.97), .32); float w = fwidth(d);
        float line = smoothstep(-data.x - w, -data.x + w, d) * (1. - smoothstep(-w, w, d));
        gl_FragColor = vec4(tint.rgb, line * tint.a); if (gl_FragColor.a < .01) discard;
      }`, { additive: false, depthTest: false });
    this.frames.mesh.renderOrder = 5;
    // The water shows them as well, so where they are faint, they must not hide it.
    this.beams = new Quads(16, 'void main() { float h = (at.y + 1.) * .5; gl_FragColor = vec4(tint.rgb, 1.) * exp(-at.x * at.x * 5.) * pow(max(0., 1. - h), 2.2) * tint.a; }', { premultipliedAlpha: true });
    this.flats = [this.tops.mesh, this.letters.mesh, this.frames.mesh];
    this.group.add(this.slabs, this.spares, ...this.flats, this.beams.mesh);
  }

  begin(): void {
    this.count = this.spares.count = 0;
    for (const part of [this.tops, this.frames, this.beams, this.letters]) part.begin();
  }

  /** Puts the helper on the way, where the world is bent. */
  private put({ x, z, ahead, down = 0 }: Spot, above = 0): THREE.Object3D {
    const { helper } = this;
    const slope = slopeAt(ahead);
    helper.position.set(x, bendAt(ahead) - down + above * Math.cos(slope), z + above * Math.sin(slope));
    helper.quaternion.setFromAxisAngle(X, slope);
    return helper;
  }

  private slab(spot: Spot, wide: number, long: number, color: THREE.Color): void {
    if (this.count >= MOST) return;
    const helper = this.put(spot);
    helper.scale.set(wide, 1, long);
    helper.updateMatrix();
    this.slabs.setMatrixAt(this.count, helper.matrix);
    this.slabs.setColorAt(this.count++, color);
  }

  private flat(spot: Spot, wide: number, long: number, above: number): THREE.Matrix4 {
    const helper = this.put(spot, above);
    helper.quaternion.multiply(FLAT);
    helper.scale.set(wide / 2, long / 2, 1);
    helper.updateMatrix();
    return helper.matrix;
  }

  /**
   * A turn.
   *
   * @param isNext whether it is the one to do now
   * @param near from 0 to 1 on the way there: how much its letter stands out
   * @param up from 0 to 1: how much of it is there
   * @param over from 0 to 1: how far it has turned over, so that nobody sees its letter any more
   */
  turn(spot: Spot, tile: Tile, { size, isNext, near, up, since, over }: { size: number; isNext: boolean; near: number; up: number; since: number; over: number }): void {
    if (up <= 0.01) return;
    if (over > 0) return this.blind(spot, tile, size, up, over);
    const { face } = tile;
    const isDone = isHit(tile);
    const isLost = !!tile.grade && !isDone;
    const { color } = this;
    color.copy(COLORS[face]);
    // White must not look like a tile without a turn.
    if (isLost) color.lerp(this.sea.stone, 0.86).multiplyScalar(0.55);
    else if (isDone) color.multiplyScalar(0.55 + 0.6 * Math.exp(-since * 3));
    else color.multiplyScalar(isNext ? 0.92 + 0.08 * DIM[face] : 0.92 + near * 0.05);
    if (!tile.way) {
      // Two turns, two tiles.
      const wide = size * 1.26;
      const under = { ...spot, down: (spot.down ?? 0) + 0.3 };
      this.slab(under, wide, wide, this.under.copy(color).multiplyScalar(0.42));
      this.tops.add(this.flat(under, wide, wide, 0.012), LIGHTS[face], up * DIM[face] * (isLost ? 0.2 : 1), isNext ? 1 : 0.55, 0.05, 1);
    }
    this.slab(spot, size, size, color);
    const glow = isDone ? 0.16 + Math.exp(-since * 4.5) * (tile.grade === 'perfect' ? 1.3 : 0.6) : isNext ? 0.24 : 0;
    this.tops.add(this.flat(spot, size, size, 0.012), LIGHTS[face], up * (isDone ? 1 : DIM[face]), isLost ? 0.05 : isNext ? 1.1 : isDone ? 0.5 : 0.3, glow, 1);
    if (isLost || (isDone && since > 0.25)) return;
    // After its turn, a letter goes down like a key.
    const height = isDone ? 1 - since / 0.25 : 1;
    this.write(spot, size, tile.name, this.under.copy(INKS[face]).multiplyScalar(isNext ? 1 : 0.9), COLORS[face], height * smooth(0.4, 0.9, up), height);
  }

  /** It turns over like a card, and its back is dark. */
  private blind(spot: Spot, tile: Tile, size: number, up: number, over: number): void {
    const { face } = tile;
    const isBack = over > 0.5;
    const { night } = this.sea;
    const long = size * Math.max(0.06, Math.abs(Math.cos(over * Math.PI)));
    this.slab(spot, size, long, this.color.copy(isBack ? night : COLORS[face]).multiplyScalar(isBack ? 1 : 0.92));
    this.tops.add(this.flat(spot, size, long, 0.012), isBack ? WHITE : LIGHTS[face], up * (isBack ? 1 : DIM[face]), isBack ? 0.9 : 0.4, 0, long / size);
    this.write(spot, size, isBack ? HIDDEN : tile.name, isBack ? WHITE : INKS[face], isBack ? night : COLORS[face], smooth(0.5, 0, Math.min(over, 1 - over)), 1);
  }

  /** The ribbon below a trigger, from one tile to the next. */
  ribbon(from: Spot, to: Spot, size: number, up: number): void {
    if (up <= 0.01 || this.count >= MOST) return;
    const [x, z] = [to.x - from.x, to.z - from.z];
    const wide = size * RIBBON;
    const down = Math.max(from.down ?? 0, to.down ?? 0) + RIBBON_DOWN;
    const helper = this.put({ x: from.x + x / 2, z: from.z + z / 2, ahead: (from.ahead + to.ahead) / 2, down });
    helper.quaternion.multiply(this.yaw.setFromAxisAngle(UP, Math.atan2(x, z)));
    helper.scale.set(wide, 1, Math.hypot(x, z) + wide);
    helper.updateMatrix();
    this.slabs.setMatrixAt(this.count, helper.matrix);
    this.slabs.setColorAt(this.count++, this.color.copy(this.sea.ribbon).multiplyScalar(0.35 + 0.75 * up));
  }

  /** A beat on which nothing has to be turned. */
  stone(spot: Spot, up: number, since: number): void {
    if (up <= 0.01) return;
    const light = since >= 0 ? Math.exp(-since * 5) : 0;
    this.slab(spot, 0.95, 0.95, this.color.copy(this.sea.stone).multiplyScalar(0.9 + light));
    this.tops.add(this.flat(spot, 0.95, 0.95, 0.012), this.sea.line, up, 0.16 + light * 0.5, light * 0.2, 1);
  }

  /** One tile of an island. There is nothing to turn, so it has none of the cube's colours. */
  plot(spot: Spot, size: number, light: number, up: number): void {
    if (up <= 0.01) return;
    this.slab(spot, size, size, this.color.copy(this.sea.stone).lerp(this.sea.pearl, clamp(light) * 0.75).multiplyScalar(1 + light * 0.5));
    this.tops.add(this.flat(spot, size, size, 0.012), this.sea.line, up, 0.2 + light * 0.5, light * 0.12, 1);
  }

  /** A sticker that somebody has lost. It sways above its tile until it is picked up. */
  spare(at: THREE.Vector3, turned: number, size: number): void {
    const { helper, spares } = this;
    if (spares.count >= 6) return;
    helper.position.copy(at);
    helper.rotation.set(-0.62, this.lean + turned, 0, 'YXZ');
    helper.scale.setScalar(size);
    helper.updateMatrix();
    spares.setMatrixAt(spares.count++, helper.matrix);
  }

  /** A thin light under it, so it is seen from far away. */
  column(spot: Spot, strength: number): void {
    const helper = this.put(spot, 1.5);
    helper.quaternion.identity();
    helper.scale.set(0.7, 1.6, 1);
    helper.updateMatrix();
    this.beams.add(helper.matrix, LOST, strength);
  }

  /** It lies straight on its tile and is a little longer than wide, because it is seen from the side. */
  private write(spot: Spot, size: number, name: string, ink: THREE.Color, ground: THREE.Color, alpha: number, height = 1): void {
    // Seen from in front, what stands out seems to be further back.
    const front = { ...spot, z: spot.z + RAISED * 0.45, ahead: spot.ahead - RAISED * 0.45 };
    this.letters.add((part) => this.flat(front, size, size * 1.1, 0.02 + part * height * RAISED), name, ink, ground, alpha);
  }

  /** The frame that closes around the next tile. It fits exactly when the turn has to come. */
  frame(spot: Spot, size: number, open: number): void {
    const scale = size * (1.04 + open * 1.5);
    this.frames.add(this.flat(spot, scale, scale, 0.06), WHITE, clamp((1 - open) * 3) * (0.55 + 0.45 * (1 - open)), (0.13 * size) / scale + 0.02);
  }

  /** Light that shoots up after a turn. */
  beam(spot: Spot, size: number, face: Face, strength: number): void {
    const helper = this.put(spot, 2.4);
    helper.quaternion.identity();
    helper.scale.set(size * 0.7, 2.5, 1);
    helper.updateMatrix();
    this.beams.add(helper.matrix, LIGHTS[face], strength);
  }

  /** Shows one of everything that nobody can see, until the next frame. */
  rehearse(): void {
    this.begin();
    this.slabs.setMatrixAt(this.count++, NOTHING);
    this.spares.setMatrixAt(this.spares.count++, NOTHING);
    for (const part of [this.tops, this.frames, this.beams]) part.add(NOTHING, WHITE, 1);
    this.letters.add(() => NOTHING, HIDDEN, WHITE, WHITE, 1);
    this.end();
  }

  end(): void {
    this.slabs.count = this.count;
    upload(this.slabs.instanceMatrix, this.count);
    upload(this.slabs.instanceColor!, this.count);
    this.spares.visible = this.spares.count > 0;
    if (this.spares.visible) upload(this.spares.instanceMatrix, this.spares.count);
    for (const part of [this.tops, this.frames, this.beams, this.letters]) part.end();
  }


  dispose(): void {
    this.letters.dispose();
  }
}
