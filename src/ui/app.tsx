import type { ComponentChild } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { version } from '../../package.json';
import { guest, place, storageProblem } from '../data/store';
import { AddressDialog } from './addressDialog';
import { AlgorithmsPage } from './algorithmsPage';
import { AllAlgorithmsPage, SessionReportPage, SessionsPage } from './algorithmsTab';
import { isBusy, trainingNow } from './asides';
import { BackupNote } from './backupNote';
import { CaseDialog } from './caseDialog';
import { CrossPage } from './crossScreen';
import { notice } from './cube';
import { CubeMenu } from './cubeMenu';
import { DeckPage } from './deckPage';
import { run, runs, waitingReviews } from './drill';
import { GamePage, GamesPage } from './gamePage';
import { GoodbyeDialog, GuestBar, guestName } from './guest';
import { GuidedPage } from './guidedScreen';
import { LastLayerPage } from './lastLayerPage';
import { Logo } from './logo';
import { startAt } from './moving';
import { GameNow, ReviewNow, TrainingNow } from './nowPages';
import { fullName, UpLink } from './pageParts';
import { Icon, Toast } from './parts';
import { ProgressPage } from './progressPage';
import { ReviewPage } from './reviewPage';
import { follow, isNow, isPlain, page, pageOf, parent, SECTION_NAMES, section, SECTIONS, type Page, type Section } from './route';
import { RoundDialog } from './roundDialog';
import { SettingsDialog } from './settingsDialog';
import { SolveDialog } from './solveDialog';
import { AllSolvesPage, LayerCasesPage } from './solvesTab';
import { TacticsPage } from './tacticsScreen';
import { session } from './timer';
import { TimerPage } from './timerPage';
import { TrainPage } from './trainPage';
import { settingsOpen } from './windows';

const PAGES: Record<Page, () => ComponentChild> = {
  timer: () => <TimerPage />,
  train: () => <TrainPage />,
  'train/algorithms': () => <AlgorithmsPage />,
  'train/last-layer': () => <LastLayerPage />,
  'train/cross': () => <CrossPage />,
  'train/guided': () => <GuidedPage />,
  'train/puzzles': () => <TacticsPage />,
  'train/now': () => <TrainingNow />,
  review: () => <ReviewPage />,
  'review/deck': () => <DeckPage />,
  'review/now': () => <ReviewNow />,
  games: () => <GamesPage />,
  'games/turn-tide': () => <GamePage id="turn-tide" />,
  'games/scramble-tunnel': () => <GamePage id="scramble-tunnel" />,
  'games/case-rush': () => <GamePage id="case-rush" />,
  'games/now': () => <GameNow />,
  'progress/goal': () => <ProgressPage tab="progress/goal" />,
  'progress/solves': () => <ProgressPage tab="progress/solves" />,
  'progress/solves/all': () => <AllSolvesPage />,
  'progress/solves/cases': () => <LayerCasesPage />,
  'progress/algorithms': () => <ProgressPage tab="progress/algorithms" />,
  'progress/algorithms/all': () => <AllAlgorithmsPage />,
  'progress/algorithms/sessions': () => <SessionsPage />,
  'progress/algorithms/sessions/report': () => <SessionReportPage />,
};

/** Starts every page where it should start, and puts its name into the title of the window. */
export function usePage(): void {
  const path = page.value;
  const drawn = useRef(path);
  useLayoutEffect(() => {
    scrollTo(0, startAt);
    // The link that led here is gone with its page. Whoever uses the keyboard goes on at the title of the new one.
    if (drawn.current !== path && !isNow(path) && document.activeElement === document.body) {
      const title = document.querySelector<HTMLElement>('.content h1');
      if (title) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    }
    drawn.current = path;
  }, [path]);
  const title = [...(guest.value ? [guestName()] : []), ...(path === 'timer' ? [] : [fullName(path)]), 'Auf'].join(' · ');
  useEffect(() => void (document.title = title), [title]);
}

/** Whether a training or a game is on the screen, and nothing else matters. */
export const isRunning = (): boolean => !!run.value || (page.value === 'train/now' && !!trainingNow()) || (page.value === 'games/now' && isBusy());

/** Whether nobody is solving, training or playing at the moment, so that the app can do something that takes a while. */
export const isAtRest = (): boolean => session.phase !== 'solving' && !isRunning();

export function App() {
  usePage();
  return (
    <div class="app" data-guest={guest.value ? place.value : undefined} data-running={isRunning()}>
      <header class="top" data-below={!!parent.value}>
        <span class="brand">
          <Logo size={26} />
          <span>
            Auf{' '}
            <span class="version" title="The version you are using">
              {version}
            </span>
          </span>
        </span>
        <UpLink class="up" />
        <nav aria-label="Pages">
          <SectionLinks />
        </nav>
        <div class="connection">
          <CubeMenu />
          <button type="button" class="quiet" aria-label="Settings" onClick={() => void (settingsOpen.value = true)}>
            <Icon name="settings" />
          </button>
        </div>
      </header>
      <Content />
      <nav class="tabs" aria-label="Pages">
        <SectionLinks hasIcons />
      </nav>
      <Windows />
    </div>
  );
}

/** The page, below what there is to say on every page. */
export function Content() {
  const path = page.value;
  return (
    <>
      <GuestBar />
      {storageProblem.value && (
        <p class="banner" role="alert">
          {storageProblem.value}
        </p>
      )}
      {!storageProblem.value && !isRunning() && <BackupNote />}
      {notice.value && path !== 'timer' && !isRunning() && (
        <p class="notice" role="status">
          {notice.value}
        </p>
      )}
      {/* The tabs of the progress share their head, so it stays where it is. */}
      <div class="content" key={path.split('/').length === 2 && section.value === 'progress' ? 'progress' : path}>
        {PAGES[path]()}
      </div>
    </>
  );
}

/** Everything that can open above the page. */
export function Windows() {
  return (
    <>
      <SolveDialog />
      <RoundDialog />
      <CaseDialog />
      <SettingsDialog />
      <AddressDialog />
      <GoodbyeDialog />
      <Toast />
    </>
  );
}

const ICONS: Record<Section, string> = {
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.6 2M9.5 2.5h5',
  train: 'M5.5 3.5h13a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17',
  review: 'M20 12a8 8 0 1 1-2.6-5.9M20.5 3v4.2h-4.2M8.8 12.2l2.3 2.3 4.2-4.6',
  games: 'M8 7h8a5 5 0 0 1 4.9 4l.7 3.6a2.8 2.8 0 0 1-4.9 2.4L15 15H9l-1.7 2a2.8 2.8 0 0 1-4.9-2.4L3.1 11A5 5 0 0 1 8 7zM8.3 9.6v3M6.8 11.1h3M15.4 12.2h.01M17.4 10.2h.01',
  progress: 'M3.5 17.5l5.6-6 3.8 3.4L20.5 7M15.5 6.8h5v5',
};

/** The five sections, in the header or at the bottom of a phone. */
export function SectionLinks({ hasIcons = false }: { hasIcons?: boolean }) {
  const waiting = trainingNow();
  return SECTIONS.map((id) => {
    const target = () => pageOf(id, (id === 'train' && trainingNow() !== null) || (id === 'review' && !!runs.value.review));
    return (
      <a
        key={id}
        href={`#${target()}`}
        aria-label={id === 'review' && waitingReviews.value > 0 ? `${SECTION_NAMES[id]}, ${waitingReviews.value} for today` : undefined}
        aria-current={section.value === id ? 'page' : undefined}
        onClick={(event) => {
          if (!isPlain(event)) return;
          event.preventDefault();
          const to = target();
          if (to === page.value) scrollTo({ top: 0, behavior: 'smooth' });
          else follow(to);
        }}
      >
        {hasIcons && (
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" class="icon">
            <path d={ICONS[id]} />
          </svg>
        )}
        {SECTION_NAMES[id]}
        {id === 'review' && waitingReviews.value > 0 && <span class="badge">{waitingReviews.value}</span>}
        {id === 'train' && waiting !== null && page.value !== 'train/now' && (
          <span class="waiting" role="img" aria-label="Your training is waiting" title={`Your training is waiting: ${waiting}`} />
        )}
      </a>
    );
  });
}
