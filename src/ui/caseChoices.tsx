import { computed } from '@preact/signals';
import type { RushSet } from '../data/records';
import { changeSettings, settings } from '../data/store';
import type { LayerKind } from '../train/layer';
import { Choice } from './parts';

type Part = 'f2l' | 'oll' | 'pll' | 'both';

const PARTS: [Part, string][] = [['f2l', 'F2L'], ['oll', 'OLL'], ['pll', 'PLL'], ['both', 'OLL + PLL']];
const KINDS: [LayerKind, string][] = [['two', '2-look'], ['full', 'Full']];

/** Which cases come up in Case Rush. */
const chosen = computed((): { part: Part; kind: LayerKind } => {
  const { rush, rushKind } = settings.value;
  // There is only one set of pairs. Whoever comes back from it finds the same algorithms as before.
  if (rush === 'f2l') return { part: rush, kind: rushKind };
  const [kind, part = 'both'] = rush.split('-') as [LayerKind, Part | undefined];
  return { part, kind };
});

function choose(change: Partial<typeof chosen.value>): void {
  const { part, kind } = { ...chosen.value, ...change };
  changeSettings({ rushKind: kind, rush: (part === 'f2l' ? part : part === 'both' ? kind : `${kind}-${part}`) as RushSet });
}

/** For the cube, which can't point at one of them. */
export function chooseNext(): void {
  const at = PARTS.findIndex(([part]) => part === chosen.value.part);
  choose({ part: PARTS[(at + 1) % PARTS.length][0] });
}

export const CasesChoice = () => <Choice label="Cases" value={chosen.value.part} options={PARTS} onChange={(part) => choose({ part })} />;

/** Only the last layer has two ways to solve it. */
export const hasKinds = computed(() => chosen.value.part !== 'f2l');
export const KindChoice = () => <Choice label="Algorithms" value={chosen.value.kind} options={KINDS} onChange={(kind) => choose({ kind })} />;
