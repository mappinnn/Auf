/** Chrome has Bluetooth for web pages there, but it's turned off at first. */
const isLinux = /Linux(?!; Android)/.test(navigator.userAgent);

/** What is said differently on a phone. The Android app replaces it before the first page shows, see `src/android`. */
export const words = {
  pickCube: "Pick your cube in Chrome's list. If it's missing, turn a side to wake it.",
  welcome: "Auf needs a 3x3 smart cube with Bluetooth. Turn a side to wake yours, then pick it from the list.",
  noBluetooth: `This browser can't connect to Bluetooth devices. Open this page in Chrome or Edge.${isLinux ? ' On Linux, first enable chrome://flags/#enable-experimental-web-platform-features there.' : ''}`,
  /** The cube disconnects when somebody uses another app. */
  leavingEnds: false,
  connectAgain: 'Turn a side to wake it, then connect again.',
  /** After "GANi4 didn't answer." */
  noAnswer: 'Turn a side to wake it. If your cube is connected to another app, close that app, because a cube only talks to one device. Then connect again.',
  released: 'The cube disconnected. Turn a side to wake it, then connect again.',
  turnDemo: 'Keys: I K right, J F top, H G front, D E left, S L bottom, W O back.',
  /** How to play Turn Tide with the demo cube. */
  hopDemo: 'Keys: I K right, J F top, H G front, D E left, S L bottom, W O back.',
  flashing: 'Flashing lights. Reduce motion in your system settings turns them off.',
  roundDetails: 'Click one for details.',
  reload: "Reload the page, and if that doesn't help, restart Chrome.",
  keepOpen: 'keep this page open',
  update: 'Update Auf, then load this page again.',
  /** The key that does the same as a turn of the cube. */
  orPress: (key: string) => `, or press ${key}`,
  undoKey: 'Or press Cmd+Z or Ctrl+Z',
  cleanLine: '',
  notSaved: 'Keep this page open, the app keeps trying. To be safe, save a backup in the settings and check that there is free space on your disk.',
};
