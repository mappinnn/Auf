/** What a puzzle asks for. */
export type Theme = 'cross' | 'pair' | 'insert' | 'solve';

export interface ThemeInfo {
  name: string;
  /** What to train with it. */
  about: string;
  /** How hard it is by the number of turns, without a look at the position. These are estimates. */
  levels: Record<number, number>;
}

export const THEMES: Record<Theme, ThemeInfo> = {
  cross: {
    name: 'Cross',
    about: 'See the whole way of the cross edges',
    levels: { 2: 600, 3: 850, 4: 1150, 5: 1500, 6: 1850 },
  },
  pair: {
    name: 'Make a pair',
    about: 'Bring a corner and its edge together on top',
    levels: { 3: 650, 4: 950, 5: 1250, 6: 1600 },
  },
  insert: {
    name: 'Fill a slot',
    about: 'Put a corner and its edge into their slot',
    levels: { 3: 700, 4: 1000, 5: 1300, 6: 1550, 7: 1800 },
  },
  solve: {
    name: 'Solve the cube',
    about: 'The whole cube, only a few turns away',
    levels: { 2: 750, 3: 1100, 4: 1500, 5: 1950 },
  },
};

export const THEME_IDS = Object.keys(THEMES) as Theme[];
