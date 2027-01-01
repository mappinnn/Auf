Bluetooth protocols of MoYu, QiYi, GoCube and Giiker cubes, taken from
https://github.com/poliva/smartcube-web-bluetooth (commit 2077416, MIT, see LICENSE.txt), the same
place as the GAN files next door.

Only what reads and writes the messages is here. Every driver talks to a `SmartCubeLink` instead of
Web Bluetooth, and `src/bluetooth/others.ts` does the rest for all of them: connecting, the battery
level, lost turns and marking a cube as solved. So these things are gone from the originals: the
search for the address, the protocol registry, timers that ask for the battery level, the hardware
info, 2x2 cubes, and positions that are only computed from the turns.

What works differently from the originals:

- `moyu32.ts`: if more than five turns get lost, it asks for the position. The original only goes on
  with the last five. The clock counts from one message about turns to the next, so that neither a
  position in between nor a slow connection changes it.
- `moyu-mhc.ts`: the motion sensor is left out, because no recording shows how its axes lie. The
  position is asked for again, after a short pause, if a turn gets in between.
- `qiyi.ts`: reads the position that the cube sends with every turn, not only the first one. The
  time counts as a number without a sign, and both layers of a slice can have the same. If the cube
  says that it is solved, that counts more than its stickers. That, and how to ask for the position,
  comes from https://codeberg.org/Flying-Toast/qiyi_smartcube_protocol and was never tried with a
  real cube. The same notes describe how to tell the cube that it is solved. Auf doesn't do that yet.
- `giiker.ts`: tells only positions. Which side was turned follows from the difference.

The battery level is limited to 100% in `others.ts` instead of in every driver.

The recordings in `test/fixtures/other-cubes.json` come from the folder `captures` of the same
repository. They are shorter: only the messages from the cube, and few of its motion sensor.
