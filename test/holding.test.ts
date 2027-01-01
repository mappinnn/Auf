import { Euler, Quaternion } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { Hold } from '../src/cube/geometry';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

const SCRAMBLE: Hold = { up: 'U', front: 'F' };
const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

async function open(name: string, connect = true) {
  const app = await openTraining(`holding-${name}`);
  if (connect) await app.cube.connect();
  const holding = await import('../src/ui/holding');
  const { view } = app.cube.liveView();
  const outline = vi.spyOn(view, 'outline');
  const turnTo = vi.spyOn(view, 'turnTo');
  /** Holds the cube still for so long, with its front tilted up. */
  const take = async (hold: Hold, tilt = 25, milliseconds = 550) => {
    for (let i = 0; i < milliseconds; i += 50) {
      app.hold(hold, new Quaternion(), new Quaternion().setFromEuler(new Euler((-tilt * Math.PI) / 180, 0, 0)));
      await sleep(50);
    }
  };
  const ask = (asked: Parameters<typeof holding.askForHold>[0]) => {
    const stop = holding.askForHold(asked);
    stops.push(stop);
    return stop;
  };
  return { app, holding, outline, turnTo, take, ask };
}

it('lights up the cube while it is held right', async () => {
  const { holding, outline, take, ask } = await open('light');
  const stop = ask(SCRAMBLE);
  await take({ up: 'D', front: 'F' });
  expect(holding.holding.value).toMatchObject({ top: false, front: false });
  expect(outline).not.toHaveBeenCalled();
  await take(SCRAMBLE);
  expect(holding.isHeld.value).toBe(true);
  expect(outline.mock.calls).toEqual([[true]]);
  await take({ up: 'U', front: 'R' });
  expect(holding.holding.value).toMatchObject({ top: true, front: false });
  expect(outline.mock.calls).toEqual([[true], [false]]);
  await take(SCRAMBLE);
  stop();
  expect(holding.holding.value).toBeNull();
  expect(outline.mock.calls).toEqual([[true], [false], [true], [false]]);
});

it('shows on the big cube how it is really held', async () => {
  const { turnTo, take, ask } = await open('picture');
  ask(SCRAMBLE);
  await take({ up: 'D', front: 'R' }, 25, 700);
  expect(turnTo.mock.calls.map(([hold]) => hold)).toEqual([{ up: 'D', front: 'R' }]);
  await take(SCRAMBLE, 25, 700);
  expect(turnTo.mock.calls.at(-1)![0]).toEqual(SCRAMBLE);
});

it('leaves the big cube alone while it shows a case that the real cube has not', async () => {
  const { app, turnTo, take, ask } = await open('pretend');
  app.store.changeSettings({ setup: 'screen' });
  app.goTo('train');
  app.training.trainCases(['oll-27']);
  app.show();
  await app.ready();
  ask(app.drill.hold);
  turnTo.mockClear();
  await take(SCRAMBLE);
  expect(turnTo).not.toHaveBeenCalled();
});

it('says nothing without a sensor, and is always ready with the demo cube', async () => {
  const { app, holding, ask } = await open('none');
  ask(SCRAMBLE);
  await sleep(150);
  expect(holding.holding.value).toBeNull();
  app.cube.startDemo();
  await sleep(150);
  expect(holding.isHeld.value).toBe(true);
});

it('believes the user who resets the view', async () => {
  const { holding, take, ask } = await open('reset');
  ask(SCRAMBLE);
  await take({ up: 'U', front: 'R' });
  expect(holding.holding.value).toMatchObject({ top: true, front: false });
  holding.resetView();
  await take({ up: 'U', front: 'R' });
  expect(holding.isHeld.value).toBe(true);
});

it('listens to the page that asked last', async () => {
  const { holding, take, ask } = await open('last');
  const first = ask({ up: 'D', front: 'F' });
  ask(SCRAMBLE);
  first();
  await take(SCRAMBLE);
  expect(holding.isHeld.value).toBe(true);
});
