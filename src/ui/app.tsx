import { useEffect } from 'preact/hooks';
import { version } from '../../package.json';
import { guest, place, storageProblem } from '../data/store';
import { AddressDialog } from './addressDialog';
import { Battery } from './battery';
import { CaseDialog } from './caseDialog';
import { isTraining } from './asides';
import { canConnect, connect, connecting, cube, disconnect, notice } from './cube';
import { openReviews, run } from './drill';
import { GoalPage } from './goalPage';
import { GoodbyeDialog, GuestBar, GuestButton, guestName } from './guest';
import { Logo } from './logo';
import { Icon, Toast } from './parts';
import { ReviewPage } from './reviewPage';
import { page, type Page } from './route';
import { RoundDialog } from './roundDialog';
import { SettingsDialog } from './settingsDialog';
import { SolveDialog } from './solveDialog';
import { StatisticsPage } from './statisticsPage';
import { TimerPage } from './timerPage';
import { TrainPage } from './trainPage';
import { settingsOpen } from './windows';

const NAMES: Record<Page, string> = { timer: 'Timer', goal: 'Goal', train: 'Train', review: 'Review', statistics: 'Statistics' };
const CONTENT: Record<Page, () => preact.ComponentChild> = {
  timer: () => <TimerPage />,
  goal: () => <GoalPage />,
  train: () => <TrainPage />,
  review: () => <ReviewPage />,
  statistics: () => <StatisticsPage />,
};

export function App() {
  useEffect(() => {
    scrollTo(0, 0);
  }, [page.value]);
  const title = [...(guest.value ? [guestName()] : []), ...(page.value === 'timer' ? [] : [NAMES[page.value]]), 'Auf'].join(' · ');
  useEffect(() => void (document.title = title), [title]);
  return (
    <div class="app" data-guest={guest.value ? place.value : undefined}>
      <header class="top">
        <span class="brand">
          <Logo size={26} />
          <span>
            Auf{' '}
            <span class="version" title="The version you are using">
              {version}
            </span>
          </span>
        </span>
        <nav aria-label="Pages">
          {(Object.keys(NAMES) as Page[]).map((id) => (
            <a key={id} href={`#${id}`} aria-current={page.value === id ? 'page' : undefined}>
              {NAMES[id]}
              {id === 'review' && openReviews.value > 0 && <span class="badge">{openReviews.value}</span>}
              {id === 'train' && isTraining() && page.value !== 'train' && (
                <span class="waiting" role="img" aria-label="Your training is waiting" title="Your training is waiting" />
              )}
            </a>
          ))}
        </nav>
        <div class="connection">
          {cube.value ? (
            <>
              <span class="cube-name">{cube.value.name}</span>
              <Battery />
              <button type="button" onClick={disconnect}>
                Disconnect
              </button>
            </>
          ) : (
            canConnect && (
              <button type="button" disabled={connecting.value} onClick={() => void connect()}>
                {connecting.value ? 'Connecting' : 'Connect cube'}
              </button>
            )
          )}
          <GuestButton />
          <button type="button" class="quiet" aria-label="Settings" onClick={() => void (settingsOpen.value = true)}>
            <Icon name="settings" />
          </button>
        </div>
      </header>
      <GuestBar />
      {storageProblem.value && (
        <p class="banner" role="alert">
          {storageProblem.value}
        </p>
      )}
      {notice.value && page.value !== 'timer' && !run.value && !(page.value === 'train' && isTraining()) && (
        <p class="notice" role="status">
          {notice.value}
        </p>
      )}
      <div class="content" key={page.value}>
        {CONTENT[page.value]()}
      </div>
      <SolveDialog />
      <RoundDialog />
      <CaseDialog />
      <SettingsDialog />
      <AddressDialog />
      <GoodbyeDialog />
      <Toast />
    </div>
  );
}
