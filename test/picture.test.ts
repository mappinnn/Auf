import { expect, it } from 'vitest';
import { setById } from '../src/algs/library';
import { swaps } from '../src/ui/casePicture';

it('draws every PLL case with its usual number of arrows', () => {
  const counts = Object.fromEntries(setById('pll').cases.map((item) => [item.name, swaps(item)])) as Record<string, ReturnType<typeof swaps>>;
  const edges = (name: string) => counts[name].filter(([[x, z]]) => x === 0 || z === 0).length;
  for (const name of ['Ua', 'Ub', 'Aa', 'Ab']) expect(counts[name], name).toHaveLength(3);
  for (const name of ['H', 'Z', 'E', 'F', 'T', 'Y', 'V', 'Ja', 'Jb', 'Ra', 'Rb', 'Na', 'Nb']) expect(counts[name], name).toHaveLength(4);
  for (const name of ['Ga', 'Gb', 'Gc', 'Gd']) {
    expect(counts[name], name).toHaveLength(6);
    expect(edges(name), name).toBe(3);
  }
  expect(edges('H')).toBe(4);
  expect(edges('Z')).toBe(4);
  expect(edges('E')).toBe(0);
  // An arrow into every place that has one leaving it.
  for (const [name, list] of Object.entries(counts)) {
    expect(list.map(([, to]) => to.join()).sort(), name).toEqual(list.map(([from]) => from.join()).sort());
  }
  // The second look of 2-look PLL only has edges left.
  for (const item of setById('pll2').cases.filter(({ stage }) => stage === 'pll')) {
    expect(swaps(item), item.label).toEqual(counts[item.name]);
  }
});
