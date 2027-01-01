import * as THREE from 'three';
import { MIRROR, MIRROR_GLSL } from './mirror';
import { upload } from './paint';

/** Flat things that are drawn by a formula, so they stay sharp at any size. Each has a place, a colour and four numbers. */
export class Quads {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly uniforms: Record<string, THREE.IUniform>;
  private count = 0;
  private readonly buffers: THREE.InstancedBufferAttribute[];

  /** @param paint GLSL that sets `gl_FragColor`. It knows `at` (-1 to 1), `tint` (with alpha) and `data`. */
  constructor(private readonly most: number, paint: string, { uniforms = {}, additive = true, depthTest = true, ...more }: { uniforms?: Record<string, THREE.IUniform>; additive?: boolean } & THREE.ShaderMaterialParameters = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(2, 2);
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    this.buffers = ([['place', 16], ['color4', 4], ['values', 4]] as const).map(([name, size]) => {
      const buffer = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size);
      buffer.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, buffer);
      return buffer;
    });
    this.uniforms = { ...uniforms, ...MIRROR };
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        // They are flat, so there is no back that has to be drawn before the front.
        transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide, forceSinglePass: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: this.uniforms, ...more,
        vertexShader: `${MIRROR_GLSL} attribute mat4 place; attribute vec4 color4; attribute vec4 values; varying vec2 at; varying vec4 tint; varying vec4 data;
          void main() { at = position.xy; tint = color4; data = values; gl_Position = mirror(modelMatrix * place * vec4(position, 1.)); }`,
        fragmentShader: `varying vec2 at; varying vec4 tint; varying vec4 data;
          float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
          ${paint}`,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  begin(): void {
    this.count = 0;
  }

  add(matrix: THREE.Matrix4, color: THREE.Color, alpha: number, a = 0, b = 0, c = 0, d = 0): void {
    if (this.count >= this.most || alpha <= 0) return;
    const i = this.count++;
    const [place, tint, data] = this.buffers;
    matrix.toArray(place.array, i * 16);
    tint.setXYZW(i, color.r, color.g, color.b, alpha);
    data.setXYZW(i, a, b, c, d);
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) for (const buffer of this.buffers) upload(buffer, this.count);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
