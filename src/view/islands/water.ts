import * as THREE from 'three';
import { MIRROR, WATER } from './mirror';
import { clamp } from './paint';
import { BEND_GLSL } from './road';
import { flow, SEAS, seaLike, WATERS } from './seas';

const SIZE = { wide: 110, long: 92, behind: 16 };
const RINGS = 10;
const LAMPS = 12;
const FLOATS = 22;
/** Seconds that a wave runs. */
const RING_LIFE = 2.8;
/** Units that it runs in a second. */
const RING_PACE = 6.2;
/** Where the haze hides everything. */
const END = 50;
/** The mirror picture is that much coarser. The waves blur it anyway. */
const COARSE = 0.5;
/** So are the waves themselves. They are round, so nobody can tell, and they are half of the work of the whole sea. */
const ROUND = 0.5;

const HASH = `vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy) * 2. - 1.; }`;
const NOISE = `${HASH}
  // Height and slope of soft noise.
  vec3 soft(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
    vec2 ga = hash2(i), gb = hash2(i + vec2(1., 0.)), gc = hash2(i + vec2(0., 1.)), gd = hash2(i + 1.);
    float a = dot(ga, f), b = dot(gb, f - vec2(1., 0.)), c = dot(gc, f - vec2(0., 1.)), d = dot(gd, f - 1.);
    return vec3(a + u.x * (b - a) + u.y * (c - a) + u.x * u.y * (a - b - c + d),
      ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * (a - b - c + d) + vec2(b, c) - a));
  }
  const mat2 LEFT = mat2(.8, .6, -.6, .8), RIGHT = mat2(.5, -.87, .87, .5);
  // Slow swell, waves on it that run across each other, and ripples.
  vec3 wave(vec2 p, float now, float fine) {
    vec3 a = soft(p * .16 + vec2(now * .07, now * .11)); vec3 w = vec3(a.x, a.yz * .16) * 1.1;
    vec2 q = p + a.yz * .7;
    vec3 b = soft(LEFT * q * vec2(.62, .5) + vec2(-now * .25, now * .34)); w += vec3(b.x, (b.yz * vec2(.62, .5)) * LEFT) * .34;
    q += b.yz * .25;
    if (fine <= 0.) return w;
    vec3 c = soft(RIGHT * q * 1.45 + vec2(now * .5, now * .42)); w += vec3(c.x, (c.yz * RIGHT) * 1.45) * .10 * fine;
    vec3 d = soft(LEFT * q * 3.1 + vec2(now * .7, -now * .55)); w += vec3(d.x, (d.yz * LEFT) * 3.1) * .034 * fine;
    return w;
  }
  // Light that the waves gather into a net, as on the ground of a pool.
  float net(vec2 p, float now) {
    vec2 i = p; float c = 1.;
    for (int n = 0; n < 4; n++) {
      float t = now * (1. - 3.5 / float(n + 1));
      i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
      c += 1. / length(vec2(p.x / (sin(i.x + t) / .005), p.y / (cos(i.y + t) / .005)));
    }
    return pow(abs(1.17 - pow(c / 4., 1.4)), 8.);
  }`;

/** A sea in daylight. It mirrors the way, waves run out from every turn, and light breaks on it into little stickers. */
export class Water {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly haze = new THREE.Color();
  private readonly picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 });
  /** The same sea, but only the shape of its waves. */
  readonly swell: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly waved = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly rings = Array.from({ length: RINGS }, () => ({ x: 0, z: 0, age: RING_LIFE, power: 0, color: new THREE.Color() }));
  /** The sea as it is right now. What lies on it takes its colours from here. */
  readonly look = seaLike(SEAS[0]);
  private next = 0;
  private lamps = 0;
  private floats = 0;

  constructor() {
    const list = <T>(length: number, make: () => T) => ({ value: Array.from({ length }, make) });
    const uniforms: Record<string, THREE.IUniform> = {
      now: { value: 0 }, cube: { value: new THREE.Vector2() }, pulse: { value: 0 }, energy: { value: 0 }, danger: { value: 0 }, waves: { value: 1 }, net: { value: 0 }, glancing: { value: 0 },
      picture: { value: this.picture.texture }, size: { value: new THREE.Vector2(1, 1) },
      swell: { value: this.waved.texture }, toSwell: { value: new THREE.Vector2() }, swellEnd: { value: new THREE.Vector2() },
      ...Object.fromEntries(WATERS.map((name) => [name, { value: this.look[name] }])), haze: { value: this.haze },
      rings: list(RINGS, () => new THREE.Vector4()), ringColors: list(RINGS, () => new THREE.Color()), ringCount: { value: 0 },
      spots: list(LAMPS, () => new THREE.Vector4()), spotColors: list(LAMPS, () => new THREE.Color()), spotCount: { value: 0 },
      floats: list(FLOATS, () => new THREE.Vector4()), floatCount: { value: 0 },
    };
    const plane = new THREE.PlaneGeometry(SIZE.wide, SIZE.long, 1, 60);
    plane.rotateX(-Math.PI / 2).translate(0, 0, SIZE.behind - SIZE.long / 2);
    const vertexShader = `
      uniform vec2 cube; varying vec3 vWorld; varying float vAhead; ${BEND_GLSL}
      void main() {
        vec3 at = position + vec3(0., ${WATER}, cube.y); vAhead = cube.y - at.z; at.y += bendAt(vAhead);
        vWorld = at; gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
      }`;
    // How a wave looks that a turn has sent out. They are square like a sticker.
    const ring = `
      vec4 r = rings[i];
      vec2 q = p - r.xy; vec2 q2 = q * q; float l = sqrt(sqrt(dot(q2, q2))) + .001;
      float d = l - r.z, a = r.w;
      // Further away, there is nothing of it.
      if (abs(d) > 3.4) continue;
      float near = exp(-d * d * .8);`;
    this.swell = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms, vertexShader, depthTest: false, depthWrite: false,
      fragmentShader: `
        uniform float now, waves; uniform vec2 cube; uniform vec4 rings[${RINGS}]; uniform int ringCount;
        varying vec3 vWorld; varying float vAhead;
        ${NOISE}
        void main() {
          vec2 p = vWorld.xz; gl_FragColor = vec4(0.);
          if (vAhead + abs(p.x - cube.x) * .42 >= ${END}.) return;
          float away = length(cameraPosition - vWorld), fine = 1. - smoothstep(20., 46., away);
          vec3 w = wave(p, now, fine) * waves;
          for (int i = 0; i < ${RINGS}; i++) {
            if (i >= ringCount) break;
            ${ring}
            vec2 way = q2 * q / (l * l * l);
            w += vec3(cos(d * 3.4), -way * sin(d * 3.4) * 2.) * near * a * .4;
          }
          gl_FragColor = vec4(w, 0.);
          if (fine <= 0.) return;
          // The net of light lies deeper than the waves, so it moves against them.
          vec3 eye = normalize(cameraPosition - vWorld), n = normalize(vec3(-w.y, 1.9, -w.z));
          vec2 down = p - eye.xz / max(eye.y, .3) * .8 + n.xz * 1.4;
          gl_FragColor.a = min(net(mod(down * .62, 6.28318) - 250., now * .55), 2.) * fine;
        }`,
    }));
    this.mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms, vertexShader,
      fragmentShader: `
        uniform float now, pulse, energy, danger, net, glancing; uniform vec2 size, cube, toSwell, swellEnd; uniform vec3 deep, shallow, sky, far, haze; uniform sampler2D picture, swell;
        uniform vec4 rings[${RINGS}]; uniform vec3 ringColors[${RINGS}]; uniform int ringCount; uniform vec4 spots[${LAMPS}]; uniform vec3 spotColors[${LAMPS}]; uniform int spotCount;
        uniform vec4 floats[${FLOATS}]; uniform int floatCount;
        varying vec3 vWorld; varying float vAhead;
        ${HASH}
        float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
        const vec3 SUN = vec3(-.30, .74, -.60);
        // The light that breaks on the waves.
        const vec3 SHINE = vec3(1.);
        void main() {
          vec2 p = vWorld.xz;
          float fog = smoothstep(15., ${END}., vAhead + abs(p.x - cube.x) * .42);
          vec3 end = mix(haze, vec3(dot(haze, vec3(.4))) * vec3(1.5, .2, .27), danger * .84);
          // Nothing of the sea is left there.
          if (fog >= 1.) { gl_FragColor = vec4(end, 1.); return; }
          vec3 eye = normalize(cameraPosition - vWorld);
          float away = length(cameraPosition - vWorld), fine = 1. - smoothstep(20., 46., away);
          // Height and slope of the waves, and the light that they gather.
          vec4 waves = texture2D(swell, min(gl_FragCoord.xy * toSwell, swellEnd)); vec3 w = waves.xyz; float light = waves.w;
          vec3 ringLight = vec3(0.);
          for (int i = 0; i < ${RINGS}; i++) {
            if (i >= ringCount) break;
            ${ring}
            ringLight += ringColors[i] * a * (exp(-d * d * 60.) + .3 * exp(-(d + 1.2) * (d + 1.2) * 34.) + near * .03);
          }
          vec3 n = normalize(vec3(-w.y, 1.9, -w.z));

          // What is in the water: the way, or the sky.
          vec2 uv = gl_FragCoord.xy / size; uv.x = 1. - uv.x;
          vec2 bend = vec2(-n.x, n.z) * (.16 / (1. + away * .05)) * vec2(size.y / size.x, 1.);
          vec4 seen = texture2D(picture, uv + bend) * .5 + texture2D(picture, uv + bend * 1.5) * .3 + texture2D(picture, uv + bend * .55) * .2;
          // A single broken pixel would spread.
          seen = seen.r + seen.g + seen.b + seen.a >= 0. ? min(seen, vec4(12.)) : vec4(0.);
          vec3 back = reflect(-eye, n);
          float low = pow(1. - clamp(back.y, 0., 1.), 1.6);
          vec3 above = mix(sky, far, low * .75);
          float glance = pow(1. - clamp(dot(eye, n), 0., 1.), 3.);
          float through = smoothstep(-.5, .8, w.x * .7 + (n.x * -.5 + n.z * -.6) * 1.1);
          vec3 c = mix(deep, shallow, .03 + through * through * .6);
          c += shallow * light * net * (1. + .5 * pulse);
          c = mix(c, above, .14 + glancing * glance);
          // Tiles stand out against the sky, so they are mirrored more clearly.
          c = mix(c, seen.rgb + c * .15, min(seen.a, 1.) * .62);

          // The nearest edge of something that floats: thin lines run out from it, and it keeps the water below it dark.
          float d = 99.;
          for (int i = 0; i < ${FLOATS}; i++) { if (i >= floatCount) break; vec4 f = floats[i]; d = min(d, box(p - f.xy, f.zw, .4)); }
          float edge = d + w.x * .16;
          float width = fwidth(edge) * 1.1 + .022;
          float line = 0.;
          // The last of them is less than two units away.
          if (edge < 2.1 + width) {
            for (int i = 0; i < 3; i++) {
              float t = fract(now * .16 + float(i) / 3.); float at = .12 + t * 1.7;
              line += smoothstep(width, 0., abs(edge - at)) * (1. - t) * smoothstep(0., .15, t);
            }
          }
          c *= 1. - .34 * exp(-max(d, 0.) * 1.5);
          c += mix(shallow, SHINE, .55) * line * (.5 + .4 * pulse) * fine;

          // A path of light. It breaks into tiny stickers that come and go.
          float cell = .17; vec2 id = floor(p / cell), on = fract(p / cell) - .5;
          vec2 h = hash2(id + 71.) * .5 + .5;
          float hot = max(0., dot(reflect(-eye, normalize(n + vec3(h.x - .5, 0., h.y - .5) * .34)), normalize(SUN)));
          if (hot > .982) {
            float lit = smoothstep(.982, .999, hot) * (.5 + .5 * sin(now * (2. + 3. * h.x) + h.y * 40.)) * step(.3, fract(h.x * 7.3));
            float sticker = smoothstep(.08, -.04, box(on, vec2(.08 + .3 * lit), .08));
            c += 1.1 * SHINE * lit * mix(sticker, .22, smoothstep(13., 30., away)) * (.8 + .5 * pulse * energy) * (1. - .85 * min(seen.a, 1.)) * smoothstep(0., .5, d);
          }
          c += mix(far, SHINE, .25) * pow(max(0., dot(back, normalize(SUN))), 26.) * .15;

          for (int i = 0; i < ${LAMPS}; i++) {
            if (i >= spotCount) break;
            vec2 way = p - spots[i].xy + n.xz * 1.6; float l = spots[i].z / (1. + dot(way, way) * .42);
            c += spotColors[i] * l * (.16 + .4 * through + light * .5);
          }
          c += ringLight * (.30 + .3 * through);
          c = mix(c, vec3(dot(c, vec3(.4))) * vec3(1.5, .2, .27), danger * .84);
          gl_FragColor = vec4(mix(c, end, fog * fog * (3. - 2. * fog)), 1.);
        }`,
    }));
    this.mesh.frustumCulled = this.swell.frustumCulled = false;
    // Most of the work is here, so nothing is spent on water that something else covers.
    this.mesh.renderOrder = 1;
  }

  resize(width: number, height: number): void {
    this.picture.setSize(Math.max(2, Math.round(width * COARSE)), Math.max(2, Math.round(height * COARSE)));
    this.waved.setSize(Math.max(2, Math.ceil(width * ROUND)), Math.max(2, Math.ceil(height * ROUND)));
  }

  /** The size of the picture in which the sea is seen, in pixels. */
  drawnIn(width: number, height: number): void {
    const { waved } = this;
    const { size, toSwell, swellEnd } = this.mesh.material.uniforms;
    const [wide, high] = [Math.ceil(width * ROUND), Math.ceil(height * ROUND)];
    waved.viewport.set(0, 0, wide, high);
    size.value.set(width, height);
    toSwell.value.set(wide / width / waved.width, high / height / waved.height);
    swellEnd.value.set((wide - 0.5) / waved.width, (high - 0.5) / waved.height);
  }

  /** Works out the waves, before the picture. */
  wave(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    renderer.setRenderTarget(this.waved);
    renderer.render(this.swell, camera);
  }

  /** Takes the picture that is seen in the water. */
  mirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, hidden: THREE.Object3D[]): void {
    const { background } = scene;
    const were = hidden.map(({ visible }) => visible);
    for (const thing of hidden) thing.visible = false;
    this.mesh.visible = false;
    scene.background = null;
    MIRROR.mirrored.value = 1;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, camera);
    MIRROR.mirrored.value = 0;
    scene.background = background;
    this.mesh.visible = true;
    hidden.forEach((thing, i) => (thing.visible = were[i]));
  }

  /** A turn sends a wave out. */
  ring(x: number, z: number, power: number, color: THREE.Color): void {
    const ring = this.rings[this.next++ % RINGS];
    Object.assign(ring, { x, z, power, age: 0 });
    ring.color.copy(color);
  }

  begin(): void {
    this.lamps = this.floats = 0;
  }

  /** Light of a tile on the water below it. */
  spot(x: number, z: number, power: number, color: THREE.Color): void {
    if (this.lamps >= LAMPS || power <= 0.02) return;
    const { spots, spotColors } = this.mesh.material.uniforms;
    (spots.value as THREE.Vector4[])[this.lamps].set(x, z, power, 0);
    (spotColors.value as THREE.Color[])[this.lamps++].copy(color);
  }

  /** Something that floats, so the water moves around it. */
  float(x: number, z: number, wide: number, long: number): void {
    if (this.floats < FLOATS) (this.mesh.material.uniforms.floats.value as THREE.Vector4[])[this.floats++].set(x, z, wide / 2, long / 2);
  }

  /** The sea of a round. It comes little by little, unless it is there from the start. */
  private goTo(round: number, part: number): void {
    flow(this.look, SEAS[round % SEAS.length], part);
    this.haze.copy(this.look.sky).lerp(this.look.far, 0.34);
  }

  /** @param pulse from 1 to 0 after each beat */
  tick(seconds: number, { x, z, round, pulse, energy, danger, isNew = false }: { x: number; z: number; round: number; pulse: number; energy: number; danger: number; isNew?: boolean }): void {
    this.goTo(round, isNew ? 1 : 1 - Math.exp(-seconds * 0.9));
    MIRROR.cubeZ.value = z;
    const { uniforms } = this.mesh.material;
    uniforms.now.value += seconds;
    uniforms.pulse.value = pulse;
    uniforms.energy.value = clamp(energy);
    uniforms.waves.value = this.look.waves * (1 + 0.25 * energy);
    uniforms.net.value = this.look.net;
    uniforms.glancing.value = this.look.glance;
    uniforms.danger.value += (danger - uniforms.danger.value) * (1 - Math.exp(-seconds * 3));
    uniforms.cube.value.set(x, z);
    uniforms.spotCount.value = this.lamps;
    uniforms.floatCount.value = this.floats;
    let count = 0;
    for (const ring of this.rings) {
      ring.age += seconds;
      if (ring.age >= RING_LIFE || !ring.power) continue;
      (uniforms.rings.value as THREE.Vector4[])[count].set(ring.x, ring.z, 0.9 + ring.age * RING_PACE, ring.power * (1 - ring.age / RING_LIFE) ** 1.6);
      (uniforms.ringColors.value as THREE.Color[])[count++].copy(ring.color);
    }
    uniforms.ringCount.value = count;
  }

  dispose(): void {
    this.picture.dispose();
    this.waved.dispose();
    this.swell.material.dispose();
  }
}
