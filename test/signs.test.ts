import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTurns } from '../src/cube/model';
import { SignListener } from '../src/ui/signs';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
});
afterEach(() => vi.useRealTimers());

/** Does turns like "240 U 240 U" after a case, with the pauses in between, and says which signs the app sees. */
function signs(text: string, lineUp = 0): string {
  const seen: string[] = [];
  const listener = new SignListener(({ face }) => face, (face, count) => seen.push(face + count));
  listener.start(lineUp);
  for (const part of text.split(' ')) {
    if (Number(part)) vi.advanceTimersByTime(Number(part));
    else for (const turn of parseTurns(part)) listener.turn(turn);
  }
  vi.advanceTimersByTime(5000);
  return seen.join(' ');
}

describe('turns between two cases', () => {
  it('are a sign however soon they come', () => {
    for (const pause of [20, 120, 240, 390, 410, 900, 3000]) {
      expect(signs(`${pause} U 200 U`)).toBe('U2');
      expect(signs(`${pause} U' 200 U'`)).toBe('U2');
      expect(signs(`${pause} D2`)).toBe('D2');
    }
  });

  it('go on counting if nothing seemed to happen', () => {
    expect(signs('240 U 240 U 240 U 240 U')).toBe('U4');
    expect(signs('240 U 240 U 700 U 200 U')).toBe('U2 U4');
  });

  it('are no sign if the solution runs on into other layers', () => {
    expect(signs('150 R 150 U 150 U')).toBe('');
    expect(signs('150 U 150 U 150 R')).toBe('');
    expect(signs('150 R 150 U 150 U 600 U 200 U')).toBe('U2');
  });

  it('line up the top first if the cube is solved that way', () => {
    expect(signs('600 U 200 U', 2)).toBe('');
    expect(signs('600 U 200 U 500 U 200 U', 2)).toBe('U4');
    expect(signs('200 U 500 U 200 U', 1)).toBe('U3');
    expect(signs("200 U' 200 U 200 U", 1)).toBe('');
    expect(signs('200 U 200 U', 1)).toBe('U2');
    // Later on, nobody lines up the top any more.
    expect(signs('1200 U 200 U', 2)).toBe('U2');
  });
});

describe('a hand that goes on after a sign', () => {
  /** Turns after a sign with R, and which of them still belong to it. `pace` is the pause between the turns of the sign. */
  const echoes = (pace: number, text: string) => {
    const listener = new SignListener(({ face }) => face, () => {});
    const [turn] = parseTurns('R');
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(pace);
      listener.isEcho(turn);
    }
    listener.follow(turn);
    return text.split(' ').flatMap((part) => {
      if (!Number(part)) return parseTurns(part).map((turn) => listener.isEcho(turn));
      vi.advanceTimersByTime(Number(part));
      return [];
    });
  };

  it('means nothing for what came next, also if it is slow', () => {
    expect(echoes(100, '100 R 250 R')).toEqual([true, true]);
    expect(echoes(400, '400 R 600 R')).toEqual([true, true]);
  });

  it('is over with a break, another layer or another direction', () => {
    // Quick hands have finished by then, so this is the first turn of what came next.
    expect(echoes(100, '400 R')).toEqual([false]);
    expect(echoes(900, '750 R')).toEqual([false]);
    expect(echoes(100, "100 R'")).toEqual([false]);
    expect(echoes(100, '100 U 50 R')).toEqual([false, false]);
  });
});
