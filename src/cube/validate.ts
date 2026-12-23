import Cube from '../vendor/cubejs/cube.js';
import type { Facelets } from './model';

/** Whether a position can be reached by turning a solved cube. Protects against misread data. */
export function isRealCube(facelets: Facelets): boolean {
  if (!/^[URFDLB]{54}$/.test(facelets)) return false;
  const cube = Cube.fromString(facelets);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return (
    cube.asString() === facelets &&
    new Set(cube.cp).size === 8 &&
    new Set(cube.ep).size === 12 &&
    sum(cube.co) % 3 === 0 &&
    sum(cube.eo) % 2 === 0 &&
    isEven(cube.cp) === isEven(cube.ep)
  );
}

function isEven(order: number[]): boolean {
  let swaps = 0;
  for (let i = 0; i < order.length; i++) for (let j = 0; j < i; j++) if (order[j] > order[i]) swaps++;
  return swaps % 2 === 0;
}
