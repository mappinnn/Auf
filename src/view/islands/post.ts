import * as THREE from 'three';

/** How a scene is finished: light that spills over, and the edges of the picture. */
export interface Finish {
  bloom: number;
  /** Only what is brighter than this shines. */
  threshold: number;
  vignette: number;
  grain: number;
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const LEVELS = 6;

const pass = (fragmentShader: string, uniforms: Record<string, unknown>, more: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([key, value]) => [key, { value }])), depthTest: false, depthWrite: false, toneMapped: false, ...more });

/** Draws a scene with light that glows. */
export class Post {
  private readonly picture: THREE.WebGLRenderTarget;
  private readonly levels: THREE.WebGLRenderTarget[];
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly whole = new THREE.Vector2(1, 1);
  /** The part of the picture that is drawn, and where its last pixels lie. */
  private readonly part = new THREE.Vector2(1, 1);
  private readonly end = new THREE.Vector2(1, 1);
  private scale = 1;
  private time = 0;

  private readonly down = pass(
    `varying vec2 vUv; uniform sampler2D map; uniform vec2 texel, part, end; uniform float threshold; uniform bool isFirst;
    // One invalid pixel would turn into a bright spot here.
    vec3 at(vec2 o) { vec3 c = texture2D(map, min((vUv + o * texel) * part, end)).rgb; if (!(c.r + c.g + c.b >= 0.)) c = vec3(0.); c = min(c, vec3(24.)); if (isFirst) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(threshold * .8, threshold * 1.6, l) ; c /= 1. + l * .12; } return c; }
    void main() {
      vec3 c = at(vec2(0.)) * .125;
      c += (at(vec2(-1., -1.)) + at(vec2(1., -1.)) + at(vec2(-1., 1.)) + at(vec2(1., 1.))) * .125;
      c += (at(vec2(-2., 0.)) + at(vec2(2., 0.)) + at(vec2(0., -2.)) + at(vec2(0., 2.))) * .0625;
      c += (at(vec2(-2., -2.)) + at(vec2(2., -2.)) + at(vec2(-2., 2.)) + at(vec2(2., 2.))) * .03125;
      gl_FragColor = vec4(c, 1.);
    }`,
    { map: null, texel: new THREE.Vector2(), part: new THREE.Vector2(1, 1), end: new THREE.Vector2(1, 1), threshold: 1, isFirst: false },
  );
  private readonly up = pass(
    `varying vec2 vUv; uniform sampler2D map; uniform vec2 texel; uniform float strength;
    void main() {
      vec3 c = texture2D(map, vUv).rgb * 4.;
      for (int i = 0; i < 4; i++) { float s = i < 2 ? 1. : -1.; float t = i % 2 == 0 ? 1. : -1.; c += texture2D(map, vUv + vec2(s, t) * texel).rgb; }
      c += (texture2D(map, vUv + vec2(texel.x, 0.)).rgb + texture2D(map, vUv - vec2(texel.x, 0.)).rgb + texture2D(map, vUv + vec2(0., texel.y)).rgb + texture2D(map, vUv - vec2(0., texel.y)).rgb) * 2.;
      gl_FragColor = vec4(c / 16. * strength, 1.);
    }`,
    { map: null, texel: new THREE.Vector2(), strength: 1 },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true },
  );
  private readonly last = pass(
    `varying vec2 vUv; uniform sampler2D map, glow; uniform vec2 part, end; uniform float bloom, vignette, grain, time, aspect;
    float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main() {
      vec3 c = texture2D(map, min(vUv * part, end)).rgb + texture2D(glow, vUv).rgb * bloom;
      vec2 e = (vUv - .5) * vec2(mix(1., aspect, .35), 1.); c *= 1. - vignette * smoothstep(.12, .85, dot(e, e) * 2.);
      // Stickers keep their colour. Only what is brighter than the screen runs into white.
      float most = max(c.r, max(c.g, c.b));
      if (most > .8) { float to = .8 + .2 * (1. - exp(-(most - .8) / .45)); c = mix(c * (to / most), vec3(to), smoothstep(1.4, 7., most) * .8); }
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (noise(gl_FragCoord.xy) - .5) * (grain + 1.2 / 255.);
      gl_FragColor = vec4(c, 1.);
    }`,
    { map: null, glow: null, part: new THREE.Vector2(1, 1), end: new THREE.Vector2(1, 1), bloom: 0, vignette: 0, grain: 0, time: 0, aspect: 1 },
  );

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    // Three numbers in 32 bits instead of four in 64. That is half of the work wherever a picture is stored or read.
    const type = renderer.extensions.has('EXT_color_buffer_float') ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType };
    this.picture = new THREE.WebGLRenderTarget(4, 4, { ...type, samples: 4, resolveDepthBuffer: false });
    this.levels = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, { ...type, depthBuffer: false }));
    this.quad.frustumCulled = false;
  }

  /** @param width and height in real pixels */
  setSize(width: number, height: number): void {
    this.picture.setSize(width, height);
    this.levels.forEach((level, i) => level.setSize(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))));
    const { uniforms } = this.last;
    uniforms.aspect.value = width / height;
    uniforms.part.value = this.part;
    uniforms.end.value = this.end;
    this.scaleTo(this.scale);
  }

  /**
   * Draws the scene with fewer pixels, and the rest of the screen is worked out from them. It only fills a corner of the
   * same picture, so nothing has to be made anew, and it can change from one frame to the next.
   *
   * @param scale from 0 to 1, for the width and the height
   */
  scaleTo(scale: number): void {
    const { width, height, viewport } = this.picture;
    this.scale = scale;
    viewport.set(0, 0, Math.round(width * scale), Math.round(height * scale));
    this.part.set(viewport.z / width, viewport.w / height);
    this.end.set((viewport.z - 0.5) / width, (viewport.w - 0.5) / height);
  }

  /** The pixels of the scene that are really drawn. */
  get drawn(): { width: number; height: number } {
    const { z: width, w: height } = this.picture.viewport;
    return { width, height };
  }

  /** Gets its programs ready, without holding anything up. */
  async prepare(): Promise<void> {
    const passes = new THREE.Scene().add(...[this.down, this.up, this.last].map((material) => new THREE.Mesh(this.quad.geometry, material)));
    await this.renderer.compileAsync(passes, this.camera);
  }

  private draw(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, clears = true): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.autoClear = clears;
    this.renderer.render(this.quad, this.camera);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, finish: Finish, seconds: number): void {
    const { renderer, levels, down, up, last } = this;
    this.time = (this.time + seconds) % 10;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, camera);

    let from = this.picture;
    levels.forEach((level, i) => {
      down.uniforms.map.value = from.texture;
      down.uniforms.texel.value.set(1 / from.width, 1 / from.height);
      down.uniforms.part.value = i ? this.whole : this.part;
      down.uniforms.end.value = i ? this.whole : this.end;
      down.uniforms.isFirst.value = i === 0;
      down.uniforms.threshold.value = finish.threshold;
      this.draw(down, level);
      from = level;
    });
    for (let i = LEVELS - 1; i > 0; i--) {
      up.uniforms.map.value = levels[i].texture;
      up.uniforms.texel.value.set(1 / levels[i].width, 1 / levels[i].height);
      up.uniforms.strength.value = 0.86;
      this.draw(up, levels[i - 1], false);
    }
    const { uniforms } = last;
    uniforms.map.value = this.picture.texture;
    uniforms.glow.value = levels[0].texture;
    uniforms.bloom.value = finish.bloom * 0.34;
    uniforms.vignette.value = finish.vignette;
    uniforms.grain.value = finish.grain;
    uniforms.time.value = this.time;
    this.draw(last, null);
    renderer.autoClear = true;
  }

  dispose(): void {
    this.picture.dispose();
    this.levels.forEach((level) => level.dispose());
    for (const material of [this.down, this.up, this.last]) material.dispose();
    this.quad.geometry.dispose();
  }
}
