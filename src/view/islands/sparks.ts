import * as THREE from 'three';
import { reflects } from './mirror';
import { NOTHING, roundedSquare, upload } from './paint';

interface Spark {
  at: THREE.Vector3;
  speed: THREE.Vector3;
  color: THREE.Color;
  age: number;
  life: number;
  size: number;
  spin: THREE.Vector3;
  turn: THREE.Euler;
}
export interface Burst {
  count: number;
  color: THREE.Color;
  at: THREE.Vector3;
  /** How far around that they start. */
  wide: number;
  up: number;
  spread: number;
  size: number;
  life: number;
}

const GRAVITY = 6;
const DRAG = 0.9;
const any = () => Math.random() * 2 - 1;

/** Little stickers that fly up and fall down again. */
export class Sparks {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pool: Spark[] = [];
  private next = 0;
  private readonly helper = new THREE.Object3D();

  constructor(private readonly most: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(roundedSquare(1, 0.2), 3), reflects(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false })), most);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.count = 0;
  }

  burst({ count, color, at, wide, up, spread, size, life }: Burst): void {
    for (let i = 0; i < count; i++) {
      const spark: Spark = {
        at: at.clone().add(new THREE.Vector3(any() * wide, 0, any() * wide)),
        speed: new THREE.Vector3(any() * spread, up * (0.5 + Math.random() * 0.8), any() * spread),
        color: color.clone().multiplyScalar(0.9 + Math.random() * 0.9),
        age: 0, life: life * (0.5 + Math.random()), size: size * (0.6 + Math.random() * 0.8),
        spin: new THREE.Vector3(any(), any(), any()).multiplyScalar(9), turn: new THREE.Euler(any() * 3, any() * 3, any() * 3),
      };
      if (this.pool.length < this.most) this.pool.push(spark);
      else this.pool[this.next++ % this.most] = spark;
    }
  }

  /** Shows one that nobody can see, until the next frame. */
  rehearse(): void {
    this.mesh.setMatrixAt(0, NOTHING);
    this.mesh.count = 1;
    this.mesh.visible = true;
  }

  tick(seconds: number): void {
    const { helper, mesh } = this;
    const drag = Math.exp(-DRAG * seconds);
    let count = 0;
    for (const spark of this.pool) {
      if (spark.age >= spark.life) continue;
      spark.age += seconds;
      spark.speed.y -= GRAVITY * seconds;
      spark.speed.multiplyScalar(drag);
      spark.at.addScaledVector(spark.speed, seconds);
      spark.turn.x += spark.spin.x * seconds;
      spark.turn.y += spark.spin.y * seconds;
      helper.position.copy(spark.at);
      helper.rotation.copy(spark.turn);
      helper.scale.setScalar(spark.size * Math.min(1, Math.max(0, 1 - spark.age / spark.life) * 3));
      helper.updateMatrix();
      mesh.setMatrixAt(count, helper.matrix);
      mesh.setColorAt(count++, spark.color);
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (!count) return;
    upload(mesh.instanceMatrix, count);
    upload(mesh.instanceColor!, count);
  }

  clear(): void {
    this.pool.length = 0;
  }
}
