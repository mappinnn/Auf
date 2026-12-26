import { describe, expect, it } from 'vitest';
import { seeded } from './hopPlayers';
import { applyTurns, SOLVED } from '../src/cube/model';
import { Hop, levelOf, mixTurns } from '../src/game/hop';
import { solveInLegs } from '../src/game/legs';
import { fitOf, passagesOf } from '../src/music/score';
import { TRACKS } from '../src/music/tracks';
import { chordAt, noteAt, pitchAt } from '../src/music/tunes';

describe('the songs', () => {
  it('have an own name, eight bars and a hook in each of them', () => {
    expect(new Set(TRACKS.map(({ name }) => name)).size).toBe(TRACKS.length);
    for (const { melody } of TRACKS) {
      expect(melody.chords).toHaveLength(8);
      expect(melody.hook).toHaveLength(8);
      for (const bar of melody.hook) {
        expect(bar.length).toBeGreaterThan(3);
        bar.forEach(([step, , long], i) => expect(step + long).toBeLessThanOrEqual(bar[i + 1]?.[0] ?? 16));
      }
    }
  });

  // A long note right above a note of the chord sounds like a mistake.
  it('have no wrong notes', () => {
    for (const { name, melody } of TRACKS) {
      for (let bar = 0; bar < 8; bar++) {
        const chord = chordAt(melody, bar);
        for (let step = 0; step < 16; step++) {
          const note = noteAt(melody, bar, step);
          if (!note || (note[2] < 3 && step % 8)) continue;
          const above = chord.map((pitch) => (note[1] - pitch + 120) % 12);
          expect(above.includes(1) && !above.includes(0), `${name}, bar ${bar + 1}, step ${step}, note ${note[1]}`).toBe(false);
        }
      }
    }
  });

  it('give every turn the note that the hook has there', () => {
    const [{ melody }] = TRACKS;
    const [[, first], [second, next]] = melody.hook[0];
    expect(pitchAt(melody, 0)).toBe(first);
    expect(pitchAt(melody, (second - 1) / 4)).toBe(first);
    expect(pitchAt(melody, second / 4)).toBe(next);
    expect(pitchAt(melody, 8 * 4)).toBe(first);
  });

  it('leave a choice at every speed that people reach', () => {
    for (let index = 0; index < 30; index++) expect(TRACKS.filter(({ range }) => !fitOf(range, index).far).length, `${levelOf(index + 4).bpm} BPM`).toBeGreaterThan(1);
    expect(TRACKS.filter(({ range }) => !fitOf(range, 0).far).length).toBeGreaterThan(2);
  });

  it('follow the way without a gap', async () => {
    for (const from of [SOLVED, applyTurns(SOLVED, mixTurns(seeded(9), 14))]) {
      const hop = new Hop(from, async (facelets) => solveInLegs(facelets), { hit() {}, slip() {}, stray() {}, leg() {}, over() {} }, seeded(3));
      hop.start(0, 0);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      hop.update(10);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      const passages = passagesOf(hop);
      expect(passages[0]).toMatchObject({ from: 0, to: hop.legs[0].start, section: 'intro' });
      passages.slice(1).forEach(({ from }, i) => expect(from).toBe(passages[i].to));
      // The band is there from the first turn on.
      expect(passages[1].section).not.toBe('intro');
      const rounds = new Set(hop.legs.map(({ round }) => round)).size;
      expect(passages.filter(({ section }) => section === 'home')).toHaveLength(rounds - 1);
    }
  });
});
