import * as THREE from 'three';
import { BEND_GLSL } from './road';

/** How far the water lies below the top of the tiles. */
export const WATER = -0.95;

/** The same for everything that can be seen in the water. */
export const MIRROR = { mirrored: { value: 0 }, cubeZ: { value: 0 } };

/**
 * The water bends up with the way, so a mirrored camera would show the wrong picture. Instead, every point goes as far
 * below the water as it is above it. Left and right change places too, or everything would be seen from its back.
 */
export const MIRROR_GLSL = `uniform float mirrored, cubeZ; varying float vAbove; ${BEND_GLSL}
  vec4 mirror(vec4 world) {
    float surface = ${WATER} + bendAt(cubeZ - world.z); vAbove = 1.;
    if (mirrored > .5) { vAbove = world.y - surface; world.y = 2. * surface - world.y; }
    vec4 at = projectionMatrix * viewMatrix * world; if (mirrored > .5) at.x = -at.x; return at;
  }`;

/** Makes a material of three.js ready for the picture in the water. */
export function reflects<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, MIRROR);
    shader.vertexShader = `${MIRROR_GLSL}\n${shader.vertexShader}`
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        if (mirrored > .5) { vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; transformedNormal -= 2. * dot(transformedNormal, up) * up; }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 inWorld = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          inWorld = instanceMatrix * inWorld;
        #endif
        gl_Position = mirror(modelMatrix * inWorld);`);
    shader.fragmentShader = `varying float vAbove;\n${shader.fragmentShader.replace('void main() {', 'void main() { if (vAbove < 0.) discard;')}`;
  };
  material.customProgramCacheKey = () => 'mirror';
  return material;
}
