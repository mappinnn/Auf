import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { enterGuest, guest, guestData, isDemo, isEmpty, leaveGuest, ownData, place, renameGuest, solves } from '../data/store';
import { bestSingle, formatSolve, formatTime, mean, type Solve } from '../timer/stats';
import { cube } from './cube';
import { Dialog, hush, Icon, tell } from './parts';
import { count, listOf } from './text';

/** Somebody else takes the cube for a while. What they do never mixes with the user's results. */

/** "Anna", or "Your guest" if they didn't tell. */
export const guestName = (): string => guest.value?.name.trim() || 'Your guest';

const isLeaving = signal(false);

/** Asks what to do with the guest's results, if there are any. */
async function goodbye(): Promise<void> {
  if (isDemo.value) await cube.value?.disconnect();
  if (!isEmpty.value) return void (isLeaving.value = true);
  await leaveGuest();
  tell('Welcome back. From now on, everything counts for you again.');
}

/** Nobody can come as a guest while there is one, or while the demo cube is in use. */
export const canEnter = (): boolean => !guest.value && !isDemo.value;
export function enter(): void {
  hush();
  enterGuest();
}

export function GuestButton() {
  if (!canEnter()) return null;
  return (
    <button type="button" class="quiet guest-button" aria-label="Somebody else is solving" title="Somebody else is solving" onClick={enter}>
      <Icon name="guest" />
    </button>
  );
}

/** Tells on every page that these aren't the user's results. */
export function GuestBar() {
  if (!guest.value) return null;
  const { name } = guest.value;
  return (
    <div class="guest-bar" role="status">
      <Icon name="guest" />
      <p>
        <b>{name.trim() || 'A guest'} is solving.</b> <span>Nothing here counts for you.</span>
      </p>
      <input
        type="text"
        aria-label="Name of your guest"
        placeholder="Name of your guest"
        maxLength={24}
        spellcheck={false}
        value={name}
        onInput={(event) => renameGuest(event.currentTarget.value)}
        onBlur={() => renameGuest(name.trim())}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <button type="button" onClick={() => void goodbye()}>
        Back to me
      </button>
    </div>
  );
}

const RECENT = 12;

export function GoodbyeDialog() {
  return isLeaving.value && place.value === 'guest' ? <Goodbye /> : null;
}

function Goodbye() {
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const theirs = solves.value.filter(({ id }) => !mine.has(id));
  const chosen = solves.value.filter(({ id }) => mine.has(id));
  const close = () => void (isLeaving.value = false);
  const leave = async (keep: Parameters<typeof leaveGuest>[0], words: string) => {
    close();
    await leaveGuest(keep);
    tell(words);
  };
  const toggle = (id: string) => {
    const next = new Set(mine);
    if (!next.delete(id)) next.add(id);
    setMine(next);
  };
  return (
    <Dialog title={guest.value!.name.trim() ? `Thanks, ${guestName()}` : 'Thanks for solving'} onClose={close} class="goodbye">
      {theirs.length > 0 && <Comparison theirs={theirs} own={ownData().solves} />}
      {solves.value.length > 0 && (
        <section>
          <h3>Was one of these yours?</h3>
          <p class="muted">Tick the solves that you did yourself. They move over to your statistics.</p>
          <ul class="guest-solves">
            {[...solves.value].reverse().map((solve) => (
              <li key={solve.id}>
                <label>
                  <input type="checkbox" checked={mine.has(solve.id)} onChange={() => toggle(solve.id)} />
                  <b>{formatSolve(solve)}</b>
                  <span>{count(solve.turns, 'turn')}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Others left={theirs.length} />
      <footer>
        <button
          type="button"
          class="primary"
          onClick={() =>
            void leave(
              chosen.length ? { solves: chosen } : undefined,
              chosen.length ? `Welcome back. ${count(chosen.length, 'solve')} moved to your statistics.` : 'Welcome back. From now on, everything counts for you again.',
            )
          }
        >
          {chosen.length ? `Back to me, with ${count(chosen.length, 'solve')}` : 'Back to me'}
        </button>
        <button type="button" onClick={close}>
          Go on as guest
        </button>
        <button type="button" class="link push" onClick={() => void leave(guestData(), 'Welcome back. All of these results are yours now.')}>
          It was all me, keep everything
        </button>
      </footer>
    </Dialog>
  );
}

function Comparison({ theirs, own }: { theirs: Solve[]; own: Solve[] }) {
  const [best, record] = [bestSingle(theirs), bestSingle(own)];
  const recent = own.slice(-RECENT);
  const isFaster = best !== null && record !== null && best < record;
  const away = best !== null && record !== null && Number.isFinite(best) && Number.isFinite(record) ? Math.abs(best - record) : null;
  return (
    <section>
      {away !== null && (
        <p class="lead">
          {away === 0
            ? 'Your best solves are equally fast.'
            : isFaster
              ? `${guestName()} beat your best solve by ${formatTime(away)} seconds.`
              : `${guestName()} was ${formatTime(away)} seconds away from your best solve.`}
        </p>
      )}
      <table class="numbers">
        <thead>
          <tr>
            <td />
            <th scope="col">{guestName()}</th>
            <th scope="col">You</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Solves</th>
            <td>{theirs.length}</td>
            <td>{own.length}</td>
          </tr>
          <tr>
            <th scope="row">Best</th>
            <td>{formatTime(best)}</td>
            <td>{formatTime(record)}</td>
          </tr>
          <tr>
            <th scope="row">Mean{recent.length === RECENT && <small> (your last {RECENT})</small>}</th>
            <td>{formatTime(mean(theirs))}</td>
            <td>{formatTime(mean(recent))}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

/** Everything besides solves goes with the guest. */
function Others({ left }: { left: number }) {
  const { attempts, crosses, guided, tactics, games } = guestData();
  const parts = [
    ...(attempts.length ? [count(attempts.length, 'trained case')] : []),
    ...(crosses.length ? [`${crosses.length} ${crosses.length === 1 ? 'cross' : 'crosses'}`] : []),
    ...(guided.length ? [count(guided.length, 'guided solve')] : []),
    ...(tactics.length ? [count(tactics.length, 'puzzle')] : []),
    ...(games.length ? [count(games.length, 'round')] : []),
  ];
  const all = [...(left ? [`${left === solves.value.length ? (left === 1 ? 'this' : 'these') : 'the other'} ${left === 1 ? 'solve' : 'solves'}`] : []), ...parts, 'the settings from this time'];
  return <p class="muted">Gone when you are back: {listOf(all)}.</p>;
}
