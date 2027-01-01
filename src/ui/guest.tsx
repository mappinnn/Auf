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
  tell('Guest mode is off. Your own results are back.');
}

/** Nobody can come as a guest while there is one, or while the demo cube is in use. */
export const canEnter = (): boolean => !guest.value && !isDemo.value;
export function enter(): void {
  hush();
  enterGuest();
}

/** Tells on every page that these aren't the user's results. */
export function GuestBar() {
  if (!guest.value) return null;
  const { name } = guest.value;
  return (
    <div class="guest-bar" role="status">
      <Icon name="guest" />
      <p>
        <b>Guest mode</b> <span>These results stay separate from yours.</span>
      </p>
      <input
        type="text"
        aria-label="Guest's name"
        placeholder="Guest's name"
        maxLength={24}
        spellcheck={false}
        value={name}
        onInput={(event) => renameGuest(event.currentTarget.value)}
        onBlur={() => renameGuest(name.trim())}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <button type="button" aria-label="End guest mode" onClick={() => void goodbye()}>
        <span>
          End<span class="on-wide"> guest mode</span>
        </span>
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
    <Dialog
      class="goodbye"
      title={guest.value!.name.trim() ? `Thanks, ${guestName()}` : 'End guest mode?'}
      onClose={close}
      footer={
        <>
          <button
            type="button"
            class="primary"
            onClick={() =>
              void leave(
                chosen.length ? { solves: chosen } : undefined,
                chosen.length ? `Guest mode is off. ${count(chosen.length, 'solve')} moved to your results.` : 'Guest mode is off. Your own results are back.',
              )
            }
          >
            {chosen.length ? `End and keep ${count(chosen.length, 'solve')}` : 'End guest mode'}
          </button>
          <button type="button" onClick={close}>
            Stay in guest mode
          </button>
          <button type="button" class="link push" onClick={() => void leave(guestData(), 'Guest mode is off. All results are yours now.')}>
            Keep everything
          </button>
        </>
      }
    >
      {theirs.length > 0 && <Comparison theirs={theirs} own={ownData().solves} />}
      {solves.value.length > 0 && (
        <section>
          <h3>Was one of these yours?</h3>
          <p class="muted">Select your own solves to move them to your results.</p>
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
              ? `${guestName()} beat your best solve by ${formatTime(away)}.`
              : `${guestName()} was ${formatTime(away)} behind your best solve.`}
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
    ...(attempts.length ? [count(attempts.length, 'attempt')] : []),
    ...(crosses.length ? [`${crosses.length} ${crosses.length === 1 ? 'cross' : 'crosses'}`] : []),
    ...(guided.length ? [count(guided.length, 'guided solve')] : []),
    ...(tactics.length ? [count(tactics.length, 'puzzle')] : []),
    ...(games.length ? [count(games.length, 'round')] : []),
  ];
  const all = [...(left ? [`${left === solves.value.length ? (left === 1 ? 'this' : 'these') : 'the other'} ${left === 1 ? 'solve' : 'solves'}`] : []), ...parts, "your guest's settings"];
  return <p class="muted">This will be deleted: {listOf(all)}.</p>;
}
