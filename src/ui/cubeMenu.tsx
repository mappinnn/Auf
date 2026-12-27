import { place } from '../data/store';
import { Battery } from './battery';
import { battery, canConnect, connect, connecting, cube, disconnect, markSolved } from './cube';
import { canEnter, enter } from './guest';
import { resetView } from './holding';
import { Menu, MenuItem, noteNow, tell } from './parts';
import { page } from './route';

/** The cube in the header, and everything that has to do with it. */
export function CubeMenu() {
  if (!cube.value) {
    // The timer has a larger button for it.
    if (!canConnect || page.value === 'timer') return null;
    return (
      <button type="button" class="primary" disabled={connecting.value} onClick={() => void connect()}>
        {connecting.value ? 'Connecting' : 'Connect cube'}
      </button>
    );
  }
  const { name, isDemo } = cube.value;
  const level = battery.value;
  return (
    <Menu
      class="cube-chip"
      label={`Your cube: ${name}${level === null ? '' : `, battery ${level}%`}`}
      text={
        <>
          <i />
          <span class={isDemo ? undefined : 'cube-name'}>{name}</span>
          <Battery />
        </>
      }
    >
      {(close) => {
        const then = (act: () => void) => () => {
          close();
          act();
        };
        return (
          <>
            <p class="menu-title">
              <b>{name}</b>
              <small>{isDemo ? 'On screen, for trying things out' : level === null ? 'Connected' : `Connected, battery ${level}%`}</small>
            </p>
            <MenuItem icon="review" note="While you hold the cube the way the app asks for" onClick={then(resetView)}>
              Reset view
            </MenuItem>
            <MenuItem icon="check" note="If the colours don't match your cube. Solve it first" onClick={then(() => void mark())}>
              Mark as solved
            </MenuItem>
            <hr />
            {canEnter() && (
              <MenuItem icon="guest" note="Then nothing counts for you" onClick={then(enter)}>
                Somebody else is solving
              </MenuItem>
            )}
            <MenuItem icon="off" onClick={then(() => void disconnect())}>
              {place.value === 'demo' ? 'Put it away' : 'Disconnect'}
            </MenuItem>
          </>
        );
      }}
    </Menu>
  );
}

async function mark(): Promise<void> {
  const before = noteNow();
  const isDone = await markSolved();
  if (!isDone) return tell("Your cube didn't answer. Turn a side and try again.");
  // A training may have told already what this means for it.
  if (noteNow() === before) tell('Your cube counts as solved now.');
}
