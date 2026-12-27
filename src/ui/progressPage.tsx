import { AlgorithmsTab } from './algorithmsTab';
import { WhoseResults } from './filters';
import { GoalTab } from './goalTab';
import { NAMES } from './route';
import { SolvesTab } from './solvesTab';

const TABS = {
  'progress/goal': GoalTab,
  'progress/solves': SolvesTab,
  'progress/algorithms': AlgorithmsTab,
};
type TabId = keyof typeof TABS;

/** The way to the goal, the solves and the algorithms side by side. */
export function ProgressPage({ tab }: { tab: TabId }) {
  const Tab = TABS[tab];
  return (
    <main class="page progress">
      <div class="page-head progress-head">
        <div>
          <h1>Progress</h1>
        </div>
        <nav class="choice" aria-label="Progress">
          {(Object.keys(TABS) as TabId[]).map((id) => (
            <a key={id} href={`#${id}`} aria-current={id === tab ? 'page' : undefined}>
              {NAMES[id]}
            </a>
          ))}
        </nav>
      </div>
      <div class="progress-body" key={tab}>
        <WhoseResults />
        <Tab />
      </div>
    </main>
  );
}
