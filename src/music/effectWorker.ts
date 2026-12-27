import { EFFECT_NAMES, makeEffect } from './effects';

// Makes all short sounds once, so that nothing on the page has to wait for them.

const scope = self as unknown as { onmessage: () => void; postMessage(message: unknown, transfer: Transferable[]): void };

scope.onmessage = () => {
  for (const effect of EFFECT_NAMES) {
    const sound = makeEffect(effect);
    scope.postMessage({ effect, sound }, sound.map(({ buffer }) => buffer));
  }
};
