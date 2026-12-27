<h1><img src="docs/images/icon.svg" width="40" alt=""> Auf</h1>

Auf is a speedcubing timer and trainer for GAN smart cubes. It connects to the cube over Bluetooth and runs locally in
Chrome.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/timer-dark.webp">
  <img src="docs/images/timer-light.webp" alt="Timer page with a scramble, the cube in 3D and a list of solves">
</picture>

## Features

- Follows the scramble on the cube and shows how to fix a wrong turn
- Starts with the first turn and stops when the cube is solved
- Shows the time for each step of a solve, for layer by layer and CFOP
- Replays every solve in 3D and shows long pauses, wrong turns and shorter ways
- Trains F2L, OLL and PLL (full and 2-look), with reviews based on spaced repetition
- Teaches long algorithms in parts
- Has trainings for the cross and the last layer, guided solves and short puzzles
- Has three games: one for faster scrambles, one for the last layer, and one where you turn to the beat of the music
- Keeps statistics for solves and for every algorithm, and shows how far you are from your goal

During training, the app can be controlled with the cube. For example, U2 goes to the next case. The pages also fit a
narrow window.

## Installation

You need Chrome and [Node.js](https://nodejs.org) 22 (from 22.12), 24 or 26.

```bash
git clone https://github.com/mappinnn/Auf.git
cd Auf
npm install
npm start
```

`npm start` opens http://localhost:5210 in Chrome. This only works on macOS. On Windows and Linux, run `npm run dev` and
open the address yourself.

On a Mac you can also build an app for the Dock with `npm run dock-app`, see [Development](docs/development.md).

## Connecting a cube

1. Close the GAN app on your phone. The cube only accepts one connection.
2. Turn any side to wake up the cube.
3. Click **Connect cube** and select it from the list.

The app needs the Bluetooth address of the cube. On macOS it finds the address itself. On other systems it asks for it
the first time, see the [user guide](docs/guide.md#bluetooth-address).

To try the app without a cube, click **Try without a cube**. You can then turn the cube on the screen with the keyboard.

## Compatibility

| | Tested | Not tested |
| --- | --- | --- |
| Cube | GAN i4 | Other GAN cubes |
| Browser | Chrome | Edge |
| System | macOS | Windows, Linux |

Safari and Firefox don't support Web Bluetooth, so they can't connect to a cube.

## Screenshots

All pictures show sample data.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/solve-wide-dark.webp">
        <img src="docs/images/solve-wide-light.webp" alt="Details of a solve with replay and pauses">
      </picture>
      <p align="center">Details of a solve</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/progress-dark.webp">
        <img src="docs/images/progress-light.webp" alt="Progress page with averages and a graph of 200 solves">
      </picture>
      <p align="center">Progress</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/algorithms-dark.webp">
        <img src="docs/images/algorithms-light.webp" alt="Algorithms page with three picked cases of 2-look OLL">
      </picture>
      <p align="center">Algorithms</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/review-dark.webp">
        <img src="docs/images/review-light.webp" alt="Review of a case with the times of the last weeks">
      </picture>
      <p align="center">Algorithm review</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/guided-dark.webp">
        <img src="docs/images/guided-light.webp" alt="Guided solve with the corner and edge of a pair highlighted">
      </picture>
      <p align="center">Guided solve</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/tunnel-dark.webp">
        <img src="docs/images/tunnel-light.webp" alt="Scramble Tunnel with the next turns and a tunnel of stickers">
      </picture>
      <p align="center">Scramble Tunnel</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/rush-dark.webp">
        <img src="docs/images/rush-light.webp" alt="Case Rush with the next case on the cube and other cubes flying by">
      </picture>
      <p align="center">Case Rush</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/turn-tide-dark.webp">
        <img src="docs/images/turn-tide-light.webp" alt="Turn Tide with a cube on an island and the next turn in the water">
      </picture>
      <p align="center">Turn Tide</p>
    </td>
  </tr>
</table>

## Data

Solves are stored in the browser on your computer. The app also writes a backup to the `backups` folder on every day you
use it. Nothing is sent to other servers.

## Documentation

- [User guide](docs/guide.md): connecting, cube commands, training and backups
- [Development](docs/development.md): commands, project structure and technical notes

## Credits

- [smartcube-web-bluetooth](https://github.com/poliva/smartcube-web-bluetooth) by Pau Oliva, based on work by Andy
  Fedotov, for the GAN protocol and the recorded test session (MIT)
- [cubejs](https://github.com/ldez/cubejs) by Petri Lehtinen and Ludovic Fernandez for the scrambles (MIT)
- [J Perm](https://jperm.net) for the algorithms
- [Archivo](https://github.com/Omnibus-Type/Archivo) by Omnibus-Type for the font (OFL)

Auf is not affiliated with GAN or J Perm. The name comes from AUF (adjust the U face), the last turn of many solves.

## License

[MIT](LICENSE). The code in `src/vendor` has its own licenses. The algorithms come from
[J Perm](https://jperm.net) and are not covered by this license.
