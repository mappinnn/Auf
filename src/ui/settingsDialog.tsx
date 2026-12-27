import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { version } from '../../package.json';
import { FACES } from '../cube/geometry';
import { backupState, choosePlace, createBackup, lookForPlaces, places, readBackup, writeBackup } from '../data/backup';
import { changeSettings, importData, isEmpty, place, settings } from '../data/store';
import { trainingHold } from '../train/hold';
import { COLOR_NAMES } from '../view/colors';
import { liveView } from './cube';
import { runs } from './drill';
import { isBusy } from './asides';
import { GoalChoice } from './goalChoice';
import { canEnter, enter, guestName } from './guest';
import { Choice, Dialog, Icon, Picker, Switch } from './parts';
import { play } from './sound';
import { count, daysAgo, timeOfDay } from './text';
import { settingsOpen } from './windows';

const GROUPS = { solving: Solving, training: Training, cube: Cube, data: DataSection };
type Group = keyof typeof GROUPS;
const group = signal<Group>('solving');

export function SettingsDialog() {
  if (!settingsOpen.value) return null;
  const Open = GROUPS[group.value];
  return (
    <Dialog class="wide settings-dialog" title="Settings" onClose={() => void (settingsOpen.value = false)}>
      <Choice
        label="Settings for"
        value={group.value}
        options={[['solving', 'Solving'], ['training', 'Training'], ['cube', 'Cube'], ['data', 'Data']]}
        onChange={(value) => void (group.value = value)}
      />
      <div class="settings-group">
        {place.value === 'guest' && group.value !== 'data' && (
          <p class="muted">What you change here is only for {guestName() === 'Your guest' ? 'your guest' : guestName()}. Your own settings are back when you are.</p>
        )}
        <Open />
        <p class="muted settings-version">Auf {version}</p>
      </div>
    </Dialog>
  );
}

function Solving() {
  const { inspection, inspectionCalls, sounds } = settings.value;
  return (
    <section>
      <Switch isOn={inspection} onChange={() => changeSettings({ inspection: !inspection })}>
        15 seconds of inspection
      </Switch>
      <Switch isOn={inspection && inspectionCalls} isOff={!inspection} onChange={() => changeSettings({ inspectionCalls: !inspectionCalls })}>
        Say when 8 and 12 seconds are over
      </Switch>
      <Switch
        isOn={sounds}
        onChange={() => {
          changeSettings({ sounds: !sounds });
          play('solved');
        }}
      >
        Play sounds
        <small>For a new best time, for solved and missed cases, in the games and when the cube disconnects. A cross with closed eyes always has them.</small>
      </Switch>
      <div class="setting">
        <span>Your goal</span>
        <GoalChoice />
      </div>
    </section>
  );
}

function Training() {
  const { cross, basicGrip } = settings.value;
  const { up, front } = trainingHold(cross);
  const isTraining = isBusy();
  const isUnderWay = isTraining || !!runs.value.review;
  return (
    <section>
      <div class="setting">
        <span>
          Colour of your cross
          {isUnderWay && <small>End your {isTraining ? 'training' : 'review'} to change this.</small>}
        </span>
        <Picker label="Colour of your cross" value={cross} isOff={isUnderWay} options={FACES.map((face) => [face, COLOR_NAMES[face]])} onChange={(value) => changeSettings({ cross: value })} />
      </div>
      <Switch isOn={basicGrip} onChange={() => changeSettings({ basicGrip: !basicGrip })}>
        Always count {COLOR_NAMES[up]} as top and {COLOR_NAMES[front]} as front
        <small>
          {basicGrip
            ? 'Hold the cube like this when you start a case and when you use commands like U2 or R4.'
            : 'The app works out how you hold the cube. This can go wrong now and then.'}
        </small>
      </Switch>
    </section>
  );
}

function Cube() {
  const { followRotation } = settings.value;
  return (
    <section>
      <Switch
        isOn={followRotation}
        onChange={() => {
          changeSettings({ followRotation: !followRotation });
          liveView().view.ignoreGyro();
        }}
      >
        The 3D cube follows my hands
        <small>If it doesn't match your cube, tap the name or the battery of your cube at the top. There you can reset the view or mark the cube as solved.</small>
      </Switch>
      {canEnter() && (
        <button
          type="button"
          class="setting"
          onClick={() => {
            settingsOpen.value = false;
            enter();
          }}
        >
          <span>
            Somebody else is solving
            <small>Then nothing counts for you</small>
          </span>
          <Icon name="open" />
        </button>
      )}
    </section>
  );
}

function DataSection() {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; isProblem: boolean } | null>(null);
  const { at, file: path, failed } = backupState.value;
  const isOwn = place.value === 'own';

  const save = () => {
    const url = URL.createObjectURL(new Blob([createBackup()], { type: 'application/json' }));
    const day = new Date().toLocaleDateString('sv-SE');
    Object.assign(document.createElement('a'), { href: url, download: `cube-timer-${day}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const restore = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const chosen = input.files?.[0];
    if (!chosen) return;
    try {
      const { data, settings: theirs, damaged } = readBackup(await chosen.text());
      // On a new computer, everything should be as before. Otherwise the settings here are the newer ones.
      const isNew = isEmpty.value;
      const { solves, attempts, cards, crosses, guided, tactics, games, algs, isSaved } = await importData(data);
      if (isNew) changeSettings(theirs);
      const parts = [count(solves, 'solve'), count(attempts, 'trained case'), count(cards, 'review card'), ...(crosses ? [`${crosses} ${crosses === 1 ? 'cross' : 'crosses'}`] : []), ...(guided ? [count(guided, 'guided solve')] : []), ...(tactics ? [count(tactics, 'puzzle')] : []), ...(games ? [count(games, 'round')] : []), ...(algs ? [count(algs, 'algorithm')] : [])];
      const added = `Added ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}.`;
      const about = isNew ? ' Your settings are back too.' : ' Nothing was deleted, and your settings stay as they are.';
      const lost = damaged ? ` ${count(damaged, 'record')} in the file can't be read.` : '';
      const open = isSaved ? '' : " They aren't saved yet, so keep this page open.";
      setMessage({ text: added + about + lost + open, isProblem: !isSaved });
      void writeBackup();
    } catch (error) {
      setMessage({ text: (error as Error).message, isProblem: true });
    }
    input.value = '';
  };

  return (
    <section>
      <h3>Backup</h3>
      <p class="muted">
        The app writes a backup to the <code>backups</code> folder next to it every day, in case Chrome's data gets deleted.
        {at && ` Last one at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}: `}
        {at && <code>{path}</code>}
      </p>
      {place.value === 'guest' && <p class="muted">{guestName()} is solving. You can save and restore your own data when you are back.</p>}
      {place.value === 'demo' && <p class="muted">You're using the demo cube. Disconnect it to save or restore a backup.</p>}
      {failed && <p class="problem">The last automatic copy couldn't be written. Save a backup yourself.</p>}
      <div class="actions start">
        <button type="button" disabled={isEmpty.value || !isOwn} onClick={save}>
          Save backup
        </button>
        <button type="button" disabled={!isOwn} onClick={() => file.current!.click()}>
          Restore backup
        </button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={restore} />
      </div>
      {message && (
        <p class={message.isProblem ? 'problem' : 'muted'} role="status">
          {message.text}
        </p>
      )}
      <SecondPlace />
    </section>
  );
}

/** A copy on another disk or in the cloud, for the day this computer breaks. */
function SecondPlace() {
  const { second } = backupState.value;
  const [isChoosing, setChoosing] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [own, setOwn] = useState('');
  useEffect(() => void lookForPlaces(), []);
  if (second === undefined) return null;

  const choose = async (folder: string | null) => {
    setBusy(true);
    const wrong = await choosePlace(folder);
    setBusy(false);
    setProblem(wrong);
    if (!wrong) setChoosing(false);
  };
  return (
    <div class="second-place">
      <h3>Second place</h3>
      {second && !isChoosing ? (
        <>
          <p class="muted">
            Every copy also goes to <b>{second.name}</b>
            {second.at ? `, last ${daysAgo(second.at)} at ${timeOfDay(second.at)}.` : '.'} <code>{second.folder}</code>
          </p>
          {second.problem && <p class="problem">{second.problem}</p>}
          {second.isSameDisk && <p class="problem">This folder is on the same disk as the app. If the disk breaks, both copies are gone.</p>}
          <div class="actions start">
            <button type="button" onClick={() => setChoosing(true)}>
              Change
            </button>
            <button type="button" disabled={isBusy} onClick={() => void choose(null)}>
              Stop using it
            </button>
          </div>
        </>
      ) : (
        <>
          <p class="muted">
            If this computer breaks, its copies are gone as well. Choose a place in the cloud or on another disk, and every
            copy goes there too. Until then, everything stays on this computer.
          </p>
          <ul class="places">
            {places.value.map(({ name, folder }) => (
              <li key={folder}>
                <span>
                  <b>{name}</b>
                  <code>{folder}</code>
                </span>
                <button type="button" disabled={isBusy} onClick={() => void choose(folder)}>
                  Use this
                </button>
              </li>
            ))}
          </ul>
          <form
            class="own-place"
            onSubmit={(event) => {
              event.preventDefault();
              void choose(own);
            }}
          >
            <label for="own-place">Another folder</label>
            <div>
              <input id="own-place" type="text" placeholder="/Volumes/My disk" spellcheck={false} value={own} onInput={(event) => setOwn(event.currentTarget.value)} />
              <button type="submit" disabled={isBusy || !own.trim()}>
                Use this
              </button>
            </div>
          </form>
          {problem && (
            <p class="problem" role="alert">
              {problem}
            </p>
          )}
          {second && (
            <button type="button" class="link" onClick={() => setChoosing(false)}>
              Keep {second.name}
            </button>
          )}
        </>
      )}
    </div>
  );
}
