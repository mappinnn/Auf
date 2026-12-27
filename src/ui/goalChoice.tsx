import { LEAST_GOAL, MOST_GOAL } from '../data/records';
import { changeSettings, settings } from '../data/store';
import { roundTime } from './goal';
import { Picker } from './parts';

export const GOALS = [180, 150, 120, 105, 90, 75, 60, 50, 45, 40, 35, 30, 25, 20, 15, 12, 10, 9, 8, 7, 6, 5, 4, 3].map((seconds) => seconds * 1000).filter((goal) => goal >= LEAST_GOAL && goal <= MOST_GOAL);

/** Which time the user wants to reach. */
export function GoalChoice({ prefix }: { prefix?: string }) {
  const { goal } = settings.value;
  const options = GOALS.includes(goal) ? GOALS : [...GOALS, goal].sort((a, b) => b - a);
  return (
    <Picker label="Goal" prefix={prefix} value={goal} options={options.map((option) => [option, roundTime(option)])} onChange={(value) => changeSettings({ goal: value })} />
  );
}
