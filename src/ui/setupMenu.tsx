import { changeSettings, settings } from '../data/store';
import { Choice, Icon, Menu, Switch } from './parts';

/** How cases appear. The button tells what is set, and the choice is behind it. */
export function SetupMenu({ hasAngle = true }: { hasAngle?: boolean }) {
  const { showAlg, trainAnyAngle, setup } = settings.value;
  const [where, how] = [setup === 'cube' ? 'On my cube' : 'On screen only', showAlg ? 'algorithms shown' : 'from memory'];
  return (
    <Menu
      class="picker"
      label={`How cases appear: ${where}, ${how}`}
      text={
        <>
          <span>
            {where}
            {/* From memory is what everybody expects. */}
            <span class={showAlg ? undefined : 'on-wide'}>, {how}</span>
          </span>
          <Icon name="down" />
        </>
      }
    >
      {() => (
        <div class="menu-options">
          <h2>Where cases appear</h2>
          <Choice
            label="Where cases appear"
            value={setup}
            options={[['cube', 'On my cube'], ['screen', 'On screen only']]}
            onChange={(value) => changeSettings({ setup: value })}
          />
          <p class="muted">
            {setup === 'cube'
              ? 'The app shows you how to set up each case on your cube.'
              : 'No setup. Pretend your cube looks like the one on the screen.'}
          </p>
          <Switch isOn={showAlg} onChange={() => changeSettings({ showAlg: !showAlg })}>
            Show algorithms
          </Switch>
          {hasAngle && (
            <Switch isOn={trainAnyAngle} onChange={() => changeSettings({ trainAnyAngle: !trainAnyAngle })}>
              Any angle
              <small>Turns the top layer at random, as in a real solve</small>
            </Switch>
          )}
        </div>
      )}
    </Menu>
  );
}
