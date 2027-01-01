GAN Bluetooth protocol files, copied from
https://github.com/poliva/smartcube-web-bluetooth (commit 2077416, MIT, see LICENSE.txt).

Two things changed:

- The keys for first generation cubes are removed from `gan-cube-definitions.ts`, because the app
  does not support these cubes.
- `gan-cube-protocol.ts` waits for 64 turns instead of 16 before it gives up on a lost one and
  disconnects (`MAX_WAITING_MOVES`). Sixteen turns are only three seconds of a solve, and a slow
  connection can take that long to bring the lost turn back.

That repository is a maintained fork of `gan-web-bluetooth`. It is used here instead of the npm
package because it also decodes packets that carry two turns at once, which a GAN i4 sends for
slice moves.
