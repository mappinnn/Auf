import { useEffect } from 'preact/hooks';
import { formatMove } from '../cube/notation';
import { isInDeck } from '../data/deck';
import { attempts } from '../data/store';
import { FACE_NAMES } from '../train/setup';
import { COLOR_NAMES } from '../view/colors';
import { CasePicture } from './casePicture';
import { cube, notice, playDemo, receiveTurns } from './cube';
import { NoCube, SignButton } from './drillScreen';
import { needsLetters } from './facts';
import { currentCase, drill, endLessons, isWaiting, leaveLesson, lessonReceiver, next, repeat, restart, reveal, watchLesson } from './lesson';
import { HeldCube, HoldNote } from './holdHint';
import { Icon, leaveButton, useKeys } from './parts';
import { changeReviews } from './reviews';
import { Letters } from './turns';

/** An algorithm, learned part by part. */
export function LessonScreen() {
  watchLesson();
  const asks = drill.phase === 'case' && !drill.started;
  useEffect(() => {
    const stop = receiveTurns(lessonReceiver);
    return () => {
      stop();
      leaveLesson();
    };
  }, []);
  useKeys((key, event) => {
    if (!cube.value) return;
    const letter = key.toLowerCase();
    if (key === ' ') event.preventDefault(); // the page would scroll
    if (isWaiting()) {
      if (key === ' ' || letter === 'n') next();
      if (letter === 'r') repeat();
    } else if (key === ' ') {
      if (!isOpen()) reveal();
      else if (drill.started) restart();
    } else if (letter === 'n') next();
  });
  return (
    <div class="workspace lesson" onClick={leaveButton}>
      <main>
        {cube.value ? <Task /> : <NoCube />}
        <HeldCube ask={asks ? drill.hold : null} />
        <p class="hint" role="status">
          {notice.value}
        </p>
        <div class="actions">{cube.value && isWaiting() ? <AfterPart /> : <DuringRun />}</div>
      </main>
    </div>
  );
}

/** Every turn of this run can be read. */
const isOpen = () => drill.revealed || (watchLesson().lesson.isShown && watchLesson().lesson.part === 0);

function Task() {
  const { cases, at, lesson } = watchLesson();
  const item = currentCase();
  const { part, parts, times, right, isKnown } = lesson;
  return (
    <section class="strip">
      <header class="lesson-head">
        <CasePicture item={item} size={56} />
        <div>
          <h1>{item.label}</h1>
          <p class="muted">
            {parts.length > 1 ? `Part ${part + 1} of ${parts.length}` : 'Short enough to learn at once'}
            {cases.length > 1 && `, algorithm ${at + 1} of ${cases.length}`}
          </p>
        </div>
      </header>
      <Parts />
      <p class={`strip-note ${drill.phase === 'case' && drill.revealed && drill.guide!.fix.length ? 'warn' : ''}`} role="status">
        <Note />
      </p>
      <ol class="runs" aria-label={`${Math.min(right, times)} of ${times} correct tries from memory`} data-known={isKnown}>
        {Array.from({ length: times }, (_, i) => (
          <li key={i} class={i < right ? 'on' : ''}>
            {i < right && <Icon name="check" />}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The whole algorithm. What has to come from memory is only a dot until it was turned. */
function Parts() {
  const { lesson, last } = watchLesson();
  const { part, parts, isShown, before } = lesson;
  // Between two runs, all of the last one is there to read.
  const steps = drill.phase === 'case' ? drill.guide!.steps : null;
  const isOff = !!steps && drill.guide!.fix.length > 0;
  let index = 0;
  return (
    <ol class="lesson-parts" aria-label="Parts of the algorithm" data-right={!!steps || last === 'right'}>
      {parts.map((moves, i) => (
        <li key={i} data-state={i < part ? 'known' : i === part ? 'now' : 'later'} aria-current={i === part ? 'step' : undefined}>
          <ol>
            {moves.map((move) => {
              const at = index++;
              const state = i > part ? '' : steps ? steps[at].state : 'done';
              const isReadable = i <= part && (drill.revealed || state === 'done' || (isShown && at >= before));
              return (
                <li key={at} class={`${state === 'next' && isOff ? '' : state} ${isReadable ? '' : 'dot'}`}>
                  {isReadable ? formatMove(move) : <span class="hidden-text">{i > part ? 'later' : 'from memory'}</span>}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

function Note() {
  const { lesson, last, isTipped } = watchLesson();
  const { part, before, isShown, isLast, isKnown, right, times } = lesson;
  const { phase, guide, started, revealed, asking, hold } = drill;
  if (isKnown) return isLast ? 'You know the whole algorithm.' : 'This works from memory. Turn the top halfway round for the next part.';
  if (phase !== 'case') return last === 'right' ? 'Right!' : 'Now without looking.';
  if (asking) return `Keep turning the ${FACE_NAMES[asking.face]} to ${asking.wish === 'again' ? 'start again' : 'go on with the next part'}, or turn it back.`;
  if (revealed && guide!.fix.length) return null;
  if (started) {
    const isReadable = revealed || (isShown && guide!.steps.findIndex(({ state }) => state === 'next') >= before);
    if (isReadable && needsLetters(attempts.value.length)) return <Letters steps={guide!.steps} />;
    return isShown || revealed ? 'Turn along.' : 'Every correct turn shows up.';
  }
  const way = `with ${COLOR_NAMES[hold.up]} on top and ${COLOR_NAMES[hold.front]} in front`;
  // Some parts leave the cube tipped over, and every run begins in the same way.
  const turnBack = isTipped && `Hold the cube ${way} again. `;
  if (last === 'wrong') return <>{turnBack}From the start again.</>;
  if (isShown && part === 0) return last ? <>{turnBack}Here it is once more.</> : <HoldNote {...hold}>Pretend your cube looks like this one.</HoldNote>;
  if (isShown) return <>{turnBack}Begin from memory, then turn along with the new part.</>;
  if (right === 0) return <>{turnBack}Now from memory.</>;
  return (
    <>
      {turnBack}
      {right === times - 1 ? 'Once more from memory.' : 'And again from memory.'}
    </>
  );
}

function DuringRun() {
  const { lesson } = watchLesson();
  const { phase, started, guide, knowsSides } = drill;
  const isRun = !!cube.value && phase === 'case';
  return (
    <>
      {isRun && !isOpen() && (
        <SignButton sign="L4" onClick={reveal}>
          Show it
        </SignButton>
      )}
      {isRun && started && (
        <SignButton sign="D4" onClick={restart}>
          Start again
        </SignButton>
      )}
      {isRun && cube.value?.isDemo && (
        <button type="button" onClick={() => playDemo(drill.inHand(guide!.remaining))}>
          Turn it for me
        </button>
      )}
      {cube.value && (
        <SignButton sign={knowsSides ? 'R4' : null} onClick={next}>
          {lesson.isLast ? 'Skip' : 'Next part'}
        </SignButton>
      )}
      <button type="button" onClick={endLessons}>
        End
      </button>
    </>
  );
}

function AfterPart() {
  const { lesson, cases, at } = watchLesson();
  const { id } = currentCase();
  return (
    <>
      <SignButton sign="U2" isMain onClick={next}>
        {!lesson.isLast ? 'Next part' : at + 1 < cases.length ? 'Next algorithm' : cases.length > 1 ? 'Train them' : 'Train it'}
      </SignButton>
      <SignButton sign="D2" onClick={repeat}>
        Repeat
      </SignButton>
      {lesson.isLast && !isInDeck(id) && (
        <button type="button" onClick={() => changeReviews([id], true, `${currentCase().label} added to your reviews.`)}>
          Add to reviews
        </button>
      )}
      <SignButton sign={drill.knowsSides ? 'B4' : null} onClick={endLessons}>
        End
      </SignButton>
    </>
  );
}
