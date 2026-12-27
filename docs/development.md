# Development

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server on port 5210 |
| `npm test` | Run all tests |
| `npm run typecheck` | Check the types |
| `npm run build` | Check the types and build to `dist` |
| `npx vite preview` | Open the app from `dist` on port 5210, after a build |
| `npm run find-setups -- <case or set>` | Calculate setup moves and print them, for example for `oll2` |
| `npm run dock-app` | Build a Mac app that starts the server and opens the page, and put it in `~/Applications` |

`npm run dock-app` needs a Mac with Apple silicon, macOS 14 or newer and the Xcode command line tools.

## Project structure

| Path | Content |
| --- | --- |
| `src/bluetooth` | Connection to the cube |
| `src/cube` | Cube model, turns and notation |
| `src/scramble` | Scrambles and solver |
| `src/timer` | Timer, steps of a solve and averages |
| `src/algs` | Algorithms and setup moves |
| `src/train` | Algorithm training and spaced repetition |
| `src/cross`, `src/guide`, `src/tactics`, `src/game` | Cross training, guided solve, puzzles and games |
| `src/data` | Database and backups |
| `src/demoCube.ts` | The cube for trying the app without one |
| `src/ui` | Pages and components (Preact) |
| `src/view` | 3D cube, the tunnel and the islands of the games (three.js) |
| `src/music` | Music for the games, calculated in the browser without sound files |
| `src/vendor` | Code from other projects |
| `server` | Vite plugins for backups and the Bluetooth address |
| `mac` | Mac app (Swift) |
| `scripts` | Search for setup moves |
| `test` | Tests, one file per topic |
| `public` | Icons, the manifest and short recordings of the games |

The pages are in `src/ui` and the 3D cube is in `src/view`. The other folders don't import from `src/ui`, so they can be
tested without the pages.

## Tests

The tests run without a cube. They use a simulated cube for the training and a recorded session of a GAN i4 for the
Bluetooth connection.

## Technical notes

### Missing turns

Bluetooth packets can get lost. The cube gives every turn a number, so the app can see that one is missing and requests
it again. A GAN i4 can also send two turns in one packet, for example when you turn a middle layer.

### Cross solutions

The four edges of a cross have 190,080 possible positions. The app calculates the distance to the solved cross for all of
them with a breadth-first search. This is in `src/cross/table.ts`.

### Setup moves

The setup of a case should not give away its algorithm. `scripts/findSetups.ts` searches for setups that are not similar
to a known algorithm for the case, also not reversed, mirrored or from another side. The app uses the results in
`src/algs/setups.json`.
