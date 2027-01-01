import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { caseById } from '../algs/library';
import { attemptsByCase } from '../data/cases';
import type { Attempt } from '../data/records';
import { formatTime } from '../timer/stats';
import { attemptTime, isFromMemory, isTest, recentTime } from '../train/insights';
import { groupsOf, type Layer } from '../train/layer';
import { Difference } from './breakdown';
import { CasePicture } from './casePicture';
import { bestLayers } from './drill';
import { OUTCOMES } from './insights';
import { usualBefore } from './layers';
import { Icon } from './parts';

export function AttemptRow({ attempt, children }: { attempt: Attempt; children?: ComponentChildren }) {
  const item = caseById(attempt.caseId)!;
  return (
    <div class="row attempt">
      <CasePicture item={item} size={40} />
      <span>
        <b>{item.label}</b>
        <small class={isFromMemory(attempt) ? 'good' : isTest(attempt) ? 'bad' : 'muted'}>
          {isFromMemory(attempt) && <Icon name="check" />}
          {OUTCOMES[attempt.outcome]}
        </small>
      </span>
      <span class="attempt-time">
        <b>{formatTime(attemptTime(attempt))}</b>
        {children}
      </span>
    </div>
  );
}

/** Each case of a last layer with its time. What is left of the total are the pauses in between. */
export function LayerCases({ attempts, time }: { attempts: Attempt[]; time?: number }) {
  const pauses = time === undefined ? 0 : time - attempts.reduce((sum, attempt) => sum + attemptTime(attempt), 0);
  return (
    <ol class="layer-cases">
      {attempts.map((attempt) => {
        const usual = recentTime((attemptsByCase.value.get(attempt.caseId) ?? []).filter(({ date }) => date < attempt.date));
        return (
          <li key={attempt.id}>
            <AttemptRow attempt={attempt}>{usual !== null && isFromMemory(attempt) && <Difference time={attemptTime(attempt)} usual={usual} />}</AttemptRow>
          </li>
        );
      })}
      {pauses > 0 && (
        <li class="layer-pauses">
          <span>Between the cases</span>
          <b>{formatTime(pauses)}</b>
        </li>
      )}
    </ol>
  );
}

const PAGE = 12;

/** One line for each last layer, newest first. It unfolds to its cases, or is `isOpen` from the start. */
export function LayerList({ list, isOpen = false }: { list: Attempt[]; isOpen?: boolean }) {
  const [most, setMost] = useState(PAGE);
  const groups = groupsOf(list).map((group, i) => ({ ...group, name: `Last layer ${i + 1}` }));
  return (
    <>
      <ol class="layer-list" reversed>
        {groups
          .slice(-most)
          .reverse()
          .map(({ id, name, attempts, layer }) => (
            <li key={id}>
              <details open={isOpen}>
                <summary>
                  <span>
                    <b>{name}</b>
                    <small>{attempts.map(({ caseId }) => caseById(caseId)!.name).join(', ')}</small>
                  </span>
                  <span class="attempt-time">{layer ? <LayerTime layer={layer} /> : <small class="muted">Not finished</small>}</span>
                  <Icon name="down" />
                </summary>
                <LayerCases attempts={attempts} time={layer?.time} />
              </details>
            </li>
          ))}
      </ol>
      {groups.length > most && (
        <button type="button" onClick={() => setMost(groups.length)}>
          Show all {groups.length}
        </button>
      )}
    </>
  );
}

function LayerTime({ layer }: { layer: Layer }) {
  const usual = usualBefore(layer);
  return (
    <>
      <b>{formatTime(layer.time)}</b>
      {bestLayers.value.has(layer.id) ? (
        <span class="difference good">New best</span>
      ) : !layer.isClean ? (
        <span class="difference">with help</span>
      ) : (
        usual !== null && <Difference time={layer.time} usual={usual} />
      )}
    </>
  );
}
