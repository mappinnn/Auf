import { signal } from '@preact/signals';
import type { FunctionComponent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { version } from '../../package.json';
import { FACES } from '../cube/geometry';
import { backupState, choosePlace, createBackup, lookForPlaces, places, readBackup, writeBackup } from '../data/backup';
import type { Appearance } from '../data/records';
import { changeSettings, hasSettings, hasUnreadable, importData, isEmpty, place, settings } from '../data/store';
import { trainingHold } from '../train/hold';
import { COLOR_NAMES } from '../view/colors';
import { liveView } from './cube';
import { runs } from './drill';
import { isBusy } from './asides';
import { GoalChoice } from './goalChoice';
import { canEnter, enter, guestName } from './guest';
import { Help } from './help';
import { Choice, Dialog, Icon, Picker, Switch } from './parts';
import { play } from './sound';
import { count, daysAgo, listOf, timeOfDay } from './text';
import { settingsOpen } from './windows';
import { words } from '../words';

const SECTIONS: Record<string, FunctionComponent> = { Solving, Training, Cube, Data: DataSection, Help };
/** The Android app keeps its data in another place, and it has more to say about itself. */
export const setSection = (name: string, section: FunctionComponent): void => void (SECTIONS[name] = section);
const chosen = signal('Solving');
const APPEARANCES: [Appearance, string][] = [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];
/** Where the user can do something about the copies. */
export function openData(): void {
  chosen.value = 'Data';
  settingsOpen.value = true;
}

export function SettingsDialog() {
  if (!settingsOpen.value) return null;
  const Open = SECTIONS[chosen.value];
  return (
    <Dialog class="wide settings-dialog" title="Settings" onClose={() => void (settingsOpen.value = false)}>
      <Choice
        label="Settings for"
        value={chosen.value}
        options={Object.keys(SECTIONS).map((name) => [name, name])}
        onChange={(name) => void (chosen.value = name)}
      />
      <div class="settings-group">
        {place.value === 'guest' && !['Data', 'Help'].includes(chosen.value) && (
          <p class="muted">Changes here only apply to {guestName() === 'Your guest' ? 'your guest' : guestName()}. Your own settings return when you end guest mode.</p>
        )}
        <Open />
        <p class="muted settings-version">Auf {version}</p>
      </div>
    </Dialog>
  );
}

function Solving() {
  const { appearance, inspection, inspectionCalls, sounds } = settings.value;
  return (
    <section>
      <Switch isOn={inspection} onChange={() => changeSettings({ inspection: !inspection })}>
        15-second inspection
        <small>As in competitions: +2 seconds if you take longer than 15 seconds, DNF after 17.</small>
      </Switch>
      <Switch isOn={inspection && inspectionCalls} isOff={!inspection} onChange={() => changeSettings({ inspectionCalls: !inspectionCalls })}>
        Call out 8 and 12 seconds
      </Switch>
      <Switch
        isOn={sounds}
        onChange={() => {
          changeSettings({ sounds: !sounds });
          play('solved');
        }}
      >
        Play sounds
        <small>For new best times, solved cases, games and when your cube disconnects</small>
      </Switch>
      <div class="setting">
        <span>Your goal</span>
        <GoalChoice />
      </div>
      <div class="setting">
        <span>Appearance</span>
        <Choice label="Appearance" value={appearance} options={APPEARANCES} onChange={(value) => changeSettings({ appearance: value })} />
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
          Cross colour
          {isUnderWay && <small>End your {isTraining ? 'training or game' : 'review'} to change this.</small>}
        </span>
        <Picker label="Cross colour" value={cross} isOff={isUnderWay} options={FACES.map((face) => [face, COLOR_NAMES[face]])} onChange={(value) => changeSettings({ cross: value })} />
      </div>
      <Switch isOn={basicGrip} onChange={() => changeSettings({ basicGrip: !basicGrip })}>
        Always use {COLOR_NAMES[up]} on top and {COLOR_NAMES[front]} in front
        <small>
          {basicGrip
            ? 'Hold your cube this way when you start a case or use a cube command such as U2 or R4.'
            : 'Auf detects how you hold your cube, which can occasionally be wrong.'}
        </small>
      </Switch>
    </section>
  );
}

function Cube() {
  const { followRotation, colorBlind } = settings.value;
  return (
    <section>
      <Switch
        isOn={followRotation}
        onChange={() => {
          changeSettings({ followRotation: !followRotation });
          liveView().view.ignoreGyro();
        }}
      >
        The 3D cube follows your hands
        <small>If it doesn't match your cube, open the cube menu at the top.</small>
      </Switch>
      <Switch isOn={colorBlind} onChange={() => changeSettings({ colorBlind: !colorBlind })}>
        Colour blind mode
        <small>Colours that are easier to tell apart</small>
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
            Guest mode
            <small>Let someone else solve without affecting your results</small>
          </span>
          <Icon name="open" />
        </button>
      )}
    </section>
  );
}

export interface Message {
  text: string;
  isProblem: boolean;
}

/** Adds what is in a backup file. Returns what to tell the user. */
export async function restoreBackup(text: string | Promise<string>, onAdded: () => void): Promise<Message> {
  try {
    const { data, settings: theirs, damaged } = readBackup(await text);
    // On a new computer, everything should be as before, also after a few solves. Otherwise the settings here are the newer ones.
    const isNew = isEmpty.value || !hasSettings();
    const { solves, attempts, cards, crosses, guided, tactics, games, algs, isSaved } = await importData(data, isNew);
    if (isNew) changeSettings(theirs);
    const parts = [
      solves && count(solves, 'solve'),
      attempts && count(attempts, 'attempt'),
      cards && count(cards, 'review card'),
      crosses && `${crosses} ${crosses === 1 ? 'cross' : 'crosses'}`,
      guided && count(guided, 'guided solve'),
      tactics && count(tactics, 'puzzle'),
      games && count(games, 'round'),
      algs && count(algs, 'algorithm'),
    ].filter((part) => typeof part === 'string');
    const added = parts.length ? `Added ${listOf(parts)}.` : 'Nothing in this file is new.';
    const about = isNew ? ' Your settings are back too.' : ' Nothing was deleted, and your settings stay as they are.';
    const lost = damaged ? ` ${count(damaged, 'record')} in the file can't be read.` : '';
    const open = isSaved ? '' : ` They aren't saved yet, so ${words.keepOpen}.`;
    onAdded();
    return { text: added + about + lost + open, isProblem: !isSaved };
  } catch (error) {
    return { text: (error as Error).message, isProblem: true };
  }
}

function DataSection() {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const { at, file: path, failed } = backupState.value;
  const isOwn = place.value === 'own';

  const save = () => {
    const url = URL.createObjectURL(new Blob([createBackup()], { type: 'application/json' }));
    const day = new Date().toLocaleDateString('sv-SE');
    Object.assign(document.createElement('a'), { href: url, download: `auf-${day}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const restore = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const chosen = input.files?.[0];
    if (!chosen) return;
    setMessage(await restoreBackup(chosen.text(), () => void writeBackup()));
    input.value = '';
  };

  return (
    <section>
      <h3>Backup</h3>
      <p class="muted">
        Auf saves a backup to the <code>backups</code> folder next to it every day, in case Chrome's data gets deleted.
        {at && ` Last one at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}: `}
        {at && <code>{path}</code>}
      </p>
      {place.value === 'guest' && <p class="muted">End guest mode to save or restore your own data.</p>}
      {place.value === 'demo' && <p class="muted">You're using the demo cube. Disconnect it to save or restore a backup.</p>}
      {failed && <p class="problem">The last automatic backup couldn't be saved. Save one yourself.</p>}
      {hasUnreadable() && <p class="problem">Some data can't be read at the moment. A backup you save now won't have it.</p>}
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
      <h3>Second backup</h3>
      {second && !isChoosing ? (
        <>
          <p class="muted">
            Every backup is also saved to <b>{second.name}</b>
            {second.at ? `, last ${daysAgo(second.at)} at ${timeOfDay(second.at)}.` : '.'} <code>{second.folder}</code>
          </p>
          {second.problem && <p class="problem">{second.problem}</p>}
          {second.isSameDisk && <p class="problem">This folder is on the same disk as the app. If the disk breaks, both backups are gone.</p>}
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
            If this computer breaks, its backups are gone as well. Choose a place in the cloud or on another disk, and every
            backup is saved there too. Until then, everything stays on this computer.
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
