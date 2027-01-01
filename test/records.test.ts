import { expect, it, vi } from 'vitest';
import { SOLVED } from '../src/cube/model';
import { findRoute } from '../src/scramble/solver';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

it('needs a finished solve before there can be a new best', async () => {
  const app = await openTraining('records');
  const { newRecords, receiver, session } = await import('../src/ui/timer');
  await app.cube.connect();
  const close = app.cube.receiveTurns(receiver);
  const solve = async () => {
    await vi.waitFor(() => expect(session.phase).toBe('scrambling'), 8000);
    // Quick turns, or the clock of the cube gets so far ahead that it looks like a long inspection.
    app.turn([...session.tracker!.remaining], 20);
    app.turn(findRoute(session.facelets, SOLVED), 20);
    await sleep();
    return app.store.solves.value.at(-1)!.id;
  };
  await app.store.changeSolve(await solve(), { penalty: 'dnf' });
  const second = await solve();
  expect(newRecords.value).toEqual([]);
  await app.store.changeSolve(second, { time: 90_000 });
  await solve();
  expect(newRecords.value).toEqual(['single']);
  close();
});
