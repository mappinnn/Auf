import { describe, expect, it } from 'vitest';
import { applyTurns, SOLVED } from '../src/cube/model';
import { BAR, Hop, levelOf, LIVES, mixTurns, tempoAt } from '../src/game/hop';
import { solveInLegs } from '../src/game/legs';
import { Desk } from '../src/music/desk';
import { barsOf, keyOf, read, repeat } from '../src/music/notation';
import { chooseRaceSong, goOn } from '../src/music/race';
import { paceOf, passagesOf, placeAt, type Place } from '../src/music/score';
import { fitOf, paceIn, Setlist } from '../src/music/setlist';
import { Sheet } from '../src/music/sheet';
import { isRace, RACE } from '../src/music/song';
import { RACE_SONGS, SONGS, TIDE_SONGS } from '../src/music/songs';
import { bothSides, withSeed } from '../src/music/sounds/basics';
import { Player, seeded, SKILLS } from './hopPlayers';

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe('written music', () => {
  it('has names, lengths and marks', () => {
    expect([keyOf('C4'), keyOf('F#3'), keyOf('Bb5')]).toEqual([60, 54, 82]);
    expect(read("A4/4' r/4 C5+E5/8! | A4/16")).toMatchObject([
      [
        { step: 0, long: 4, keys: [69], isShort: true },
        { step: 8, long: 8, keys: [72, 76], isShort: false },
      ],
      [{ step: 0, long: 16 }],
    ]);
    expect(read(repeat('A4/16 | B4/16', 2))).toHaveLength(4);
    expect(read(barsOf('A4/16 | B4/16 | C5/16', 1, 3)).map(([{ keys }]) => keys)).toEqual([[71], [72]]);
  });

  it('has to fill its bars', () => {
    expect(() => read('A4/4 B4/4')).toThrow();
    expect(() => read('H4/16')).toThrow();
  });
});

describe('the songs', () => {
  it('have an own name each', () => {
    for (const key of ['id', 'name', 'seed'] as const) expect(new Set(SONGS.map((song) => song[key])).size).toBe(SONGS.length);
    expect([TIDE_SONGS.length, RACE_SONGS.length]).toEqual([7, 4]);
  });

  it.each(TIDE_SONGS.map((song) => [song.name, song] as const))('%s has something to play in every part, and a tone for every turn', (_, song) => {
    const sheet = new Sheet(song);
    const { intro, groove, drop, quiet, last, end } = song.parts;
    for (const [from, to] of [intro, groove, drop, quiet, last, end]) {
      expect(to).toBeGreaterThan(from);
      for (let bar = from; bar < to; bar++) expect(sheet.hits[bar] ?? [], `bar ${bar}`).not.toHaveLength(0);
    }
    for (let bar = groove[0]; bar < last[1]; bar++) expect(sheet.toneAt(bar, 0), `bar ${bar}`).not.toBeNull();
    // Turns play the tune, not the same tone again and again.
    for (const [from, to] of [groove, drop, last]) {
      const tones = Array.from({ length: (to - from) * 4 }, (_, i) => sheet.toneAt(from + Math.floor(i / 4), (i % 4) * 4));
      expect(new Set(tones).size).toBeGreaterThan(3);
    }
    // Whoever stops to turn hears that something is missing.
    const tune = (from: number, to: number) => sheet.sung.filter(({ channel, bar }) => song.channels[channel].isTune && bar >= from && bar < to).length;
    expect(tune(...drop)).toBeGreaterThan(8);
    expect(tune(...last)).toBeGreaterThan(8);
  });

  it.each(TIDE_SONGS.map((song) => [song.name, song] as const))('%s has a clear hit wherever the cube lands', (_, song) => {
    const { groove, drop, last } = song.parts;
    // In the first solve, a hop can take two beats. Then the snare isn't between two hops.
    const isEverHalf = fitOf(song, 0).beats < BAR;
    for (const [isHalf, steps] of [[false, [0, 4, 8, 12]], ...(isEverHalf ? [[true, [0, 8]] as const] : [])] as const) {
      const { hits } = new Sheet(song, isHalf);
      const on = (bar: number, step: number, names: string[]) => (hits[bar] ?? []).filter((hit) => names.includes(hit.channel) && hit.step === step && hit.volume > 0.45);
      // A trick at the end of a part may stop the whole band for a moment.
      for (const bar of [groove, drop, last].flatMap(([from, to]) => Array.from({ length: to - from - 1 }, (_, i) => from + i))) {
        for (const step of steps) expect(on(bar, step, ['kick', 'snare', 'rim', 'bass', 'left', 'clock']), `bar ${bar}, step ${step}`).not.toHaveLength(0);
        if (isHalf) expect([...on(bar, 4, ['snare']), ...on(bar, 12, ['snare'])], `bar ${bar}`).toHaveLength(0);
      }
    }
  });

  it.each(RACE_SONGS.map((song) => [song.name, song] as const))('%s gets faster and ends after a minute', (_, song) => {
    const sheet = new Sheet(song);
    expect(sheet.secondsTo(song.end)).toBeCloseTo(RACE, 6);
    for (let bar = 1; bar < song.end; bar++) expect(sheet.speed(bar)).toBeGreaterThanOrEqual(sheet.speed(bar - 1) - 1e-9);
    expect(sheet.speed(song.end - 1)).toBeGreaterThan(sheet.speed(0) * 1.25);
    expect(song.loop[0]).toBeLessThan(song.loop[1]);
    expect(song.loop[1]).toBeLessThan(song.end);
    expect(sheet.hits[song.end].length).toBeGreaterThan(0);
  });

  it.each(SONGS.map((song) => [song.name, song] as const))('%s can be heard', (_, song) => {
    const desk = new Desk(song);
    const bar = isRace(song) ? song.loop[0] : song.parts.last[0] + 1;
    const parts = desk.bar(bar, 1.05, !isRace(song));
    expect(parts).toHaveLength(isRace(song) ? 1 : 2);
    for (const sides of parts) {
      for (const side of sides) {
        const loudest = side.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
        expect(loudest).toBeGreaterThan(0.01);
        expect(loudest).toBeLessThan(4);
        expect(side.every(Number.isFinite)).toBe(true);
      }
    }
    if (isRace(song)) return;
    const [left] = desk.turn(desk.sheet.toneAt(bar, 0)!);
    expect(left.reduce((most, x) => Math.max(most, Math.abs(x)), 0)).toBeGreaterThan(0.01);
  });

  // A few values that aren't numbers would silence the whole band.
  it('can be played at any speed', () => {
    for (const song of SONGS) {
      const sheet = new Sheet(song);
      for (const pace of [0.82, 1.13]) {
        // A sound of every player is enough. The long lines are made anew for every speed.
        const hits = sheet.hits.flatMap((bar) => bar ?? []).filter(({ channel }, i, all) => all.findIndex((hit) => hit.channel === channel) === i || ['trumpet', 'whistle', 'harmonica', 'lead'].includes(channel));
        for (const hit of hits) {
          const secondsAt = (step: number) => sheet.secondsAt(hit.bar, hit.bar, step) / pace;
          const sides = bothSides(withSeed(hit.seed, () => hit.take((sixteenths) => secondsAt(hit.step + sixteenths) - secondsAt(hit.step))));
          for (const side of sides) expect(side.every(Number.isFinite), `${song.name}, ${hit.channel}, bar ${hit.bar}, pace ${pace}`).toBe(true);
        }
      }
    }
  });

  it('always sound the same', () => {
    const [one, two] = [0, 0].map(() => new Desk(TIDE_SONGS[2]).bar(12, 1, true)[0][0]);
    expect(one).toEqual(two);
  });
});

describe('the songs of a run', () => {
  it('leave a choice at every speed that people reach', () => {
    for (let index = 0; index < 45; index += 3) {
      const near = TIDE_SONGS.map((song) => fitOf(song, index)).filter(({ far, middle }) => far <= 1.5 && middle <= 1.3);
      expect(near.length, `leg ${index}`).toBeGreaterThan(index < 30 ? 4 : 2);
    }
  });

  it('get faster from part to part, and never far away from how they were written', () => {
    for (const song of TIDE_SONGS) {
      for (let first = 0; first < 40; first += 8) {
        const paces = Array.from({ length: 9 }, (_, done) => paceIn(fitOf(song, first), done));
        paces.slice(1).forEach((pace, i) => expect(pace).toBeGreaterThan(paces[i]));
        expect(paces[0]).toBeGreaterThan(0.8);
      }
    }
    for (let run = 0; run < 40; run++) {
      const setlist = new Setlist(seeded(run));
      for (let round = 0; round < 4; round++) expect(paceIn(setlist.of(round, round * 9), 8)).toBeLessThan(1.28);
    }
  });

  it('are fast enough for every turn', () => {
    for (let round = 0; round < 12; round++) {
      const setlist = new Setlist(seeded(round));
      const first = round * 9;
      for (let index = first; index < first + 9; index++) {
        const { pace } = levelOf(index, setlist.tempoOf({ round, index, first }));
        expect(pace, `leg ${index}`).toBeGreaterThan(levelOf(index).pace * 0.93);
      }
    }
  });

  it('are different ones for a while', () => {
    const names: string[] = [];
    for (let run = 0; run < 8; run++) {
      const setlist = new Setlist(seeded(run));
      for (let round = 0; round < 4; round++) names.push(setlist.of(round, round * 9).song.name);
    }
    names.forEach((name, i) => expect(names.slice(Math.max(0, i - 3), i)).not.toContain(name));
  });

  it('stay different ones when somebody asks for others', () => {
    for (let run = 0; run < 200; run++) {
      const setlist = new Setlist(seeded(run));
      // The game always knows the song of the next solve already.
      for (let round = 0; round < 5; round++) {
        setlist.of(round + 1, (round + 1) * 9);
        for (let times = 0; times < run % 5; times++) setlist.set(round, setlist.other(round, round * 9));
      }
      const names = [0, 1, 2, 3, 4].map((round) => setlist.of(round).song.name);
      names.slice(1).forEach((name, i) => expect(name).not.toBe(names[i]));
    }
  });

  it('can be changed', () => {
    const setlist = new Setlist(seeded(4));
    const { song } = setlist.of(0);
    const other = setlist.other(0, 0);
    expect(other.song).not.toBe(song);
    expect(setlist.of(0).song).toBe(song);
    setlist.set(0, other);
    expect(setlist.of(0).song).toBe(other.song);
  });
});

/** A run with music, in which somebody plays. */
class Run {
  now = 0;
  readonly setlist: Setlist;
  readonly hop: Hop;

  constructor(seed: number, from = SOLVED) {
    this.setlist = new Setlist(seeded(seed));
    const listener = { hit() {}, slip() {}, stray() {}, leg() {}, over() {} };
    this.hop = new Hop(from, async (facelets) => solveInLegs(facelets), listener, seeded(seed));
    this.hop.tempoOf = this.setlist.tempoOf;
  }

  async start() {
    this.hop.start(0, 0);
    await settle();
  }

  choice(round: number) {
    return this.setlist.of(round, this.hop.legs.find((leg) => leg.round === round)?.index ?? 0);
  }
}

describe('a song on the way', () => {
  it('follows the parts of a solve without a gap', async () => {
    for (const from of [SOLVED, applyTurns(SOLVED, mixTurns(seeded(9), 14))]) {
      const { hop } = await started(3, from);
      hop.update(10);
      await settle();
      const passages = passagesOf(hop);
      expect(passages[0]).toMatchObject({ from: 0, to: hop.legs[0].start, part: 'intro' });
      passages.slice(1).forEach(({ from: start }, i) => expect(start).toBe(passages[i].to));
      // The band is there from the first turn on.
      expect(passages[1].part).not.toBe('intro');
      const rounds = new Set(hop.legs.map(({ round }) => round)).size;
      expect(passages.filter(({ part }) => part === 'end')).toHaveLength(rounds - 1);
    }
  });

  it('has every bar in its place, also after mistakes', async () => {
    for (const [seed, skill] of [[1, 0], [2, 1], [5, 2], [7, 3]]) {
      const run = await started(seed);
      const { hop } = run;
      const player = new Player(SKILLS[skill], seeded(seed));
      const places: (Place | null)[] = [];
      let next = 0;
      for (let i = 0; i < 25_000 && hop.phase === 'play'; i++) {
        run.now += 10;
        hop.update(run.now, 0.25);
        const passages = passagesOf(hop);
        while (next < hop.beat(run.now + 200)) {
          const round = passages.find(({ to }) => next < to - 0.01)?.round ?? 0;
          const place = placeAt(next, places.at(-1) ?? null, passages, run.choice(round));
          places.push(place);
          if (place) {
            // Nothing changes the tempo in the middle of a bar.
            expect(hop.tempo.bpmAt(next)).toBe(hop.tempo.bpmAt(next + place.beats - 0.01));
            expect(paceOf(place, hop.tempo.bpmAt(next))).toBeGreaterThan(0.8);
            expect(paceOf(place, hop.tempo.bpmAt(next))).toBeLessThan(1.38);
            const [from, to] = place.song.parts[place.part];
            expect(place.bar).toBeGreaterThanOrEqual(from);
            expect(place.bar).toBeLessThan(to);
          }
          next += place?.beats ?? BAR / 2;
        }
        player.play(hop, run.now);
        await settle();
      }
      expect(places.length).toBeGreaterThan(20);
      // An intro and the quiet part always lead to what comes after them.
      places.forEach((place, i) => {
        const after = places[i + 1];
        if (place && after && place.part === 'intro' && after.part !== 'intro') expect(place.bar).toBe(place.song.parts.intro[1] - 1);
      });
      expect(new Set(places.map((place) => place?.part)).size).toBeGreaterThan(2);
    }
  });

  it('waits for its next bar if the way comes late', () => {
    const [song] = TIDE_SONGS;
    const passages = [{ from: 0, to: 16, part: 'intro', round: 0 }] as const;
    expect(placeAt(2, null, [...passages], { song, beats: 4 })).toBeNull();
    expect(placeAt(4, null, [...passages], { song, beats: 4 })?.beat).toBe(4);
    // Two beats are a whole bar here.
    expect(placeAt(2, null, [...passages], { song, beats: 2 })?.beat).toBe(2);
  });

  it('leaves the turns per second as they are', async () => {
    const run = await started(6);
    const quiet = new Hop(SOLVED, async (facelets) => solveInLegs(facelets), { hit() {}, slip() {}, stray() {}, leg() {}, over() {} }, seeded(6));
    quiet.start(0, 0);
    await settle();
    expect(run.hop.legs.map(({ pace }) => pace.toFixed(6))).toEqual(quiet.legs.map(({ pace }) => pace.toFixed(6)));
    expect(quiet.legs.map(({ bpm }) => bpm)).toEqual(quiet.legs.map(({ index }) => tempoAt(index)));
    // Every part begins with a bar.
    for (const { start } of run.hop.legs) expect(start % BAR).toBe(0);
  });

  it('gives way to another one in the middle of a part', async () => {
    const run = await started(8);
    const { hop, setlist } = run;
    hop.update(10);
    const leg = hop.legs[0];
    const bar = leg.start + BAR;
    const before = leg.tiles.filter(({ beat }) => beat < bar).map(({ beat, time, name }) => ({ beat, time, name }));
    const all = leg.tiles.map(({ name }) => name);
    const other = setlist.other(0, 0);
    setlist.set(0, other);
    hop.retune(bar);
    expect(leg.tiles.slice(0, before.length)).toMatchObject(before);
    expect(leg.tiles.map(({ name }) => name)).toEqual(all);
    expect(hop.tempo.bpmAt(bar)).toBeCloseTo((other.song.bpm * other.beats * paceIn(other, 0)) / BAR);
    const tiles = hop.legs.flatMap((one) => one.tiles);
    tiles.slice(1).forEach(({ beat, time }, i) => {
      expect(beat).toBeGreaterThan(tiles[i].beat);
      expect(time).toBeCloseTo(hop.tempo.timeOf(beat));
    });
    expect(hop.lives).toBe(LIVES);
  });
});

async function started(seed: number, from = SOLVED) {
  const run = new Run(seed, from);
  await run.start();
  return run;
}

describe('a race', () => {
  /** Plays a round in which time is won now and then. Returns the bars, and by how much the last hit misses the end. */
  function play(sheet: Sheet, wins: [at: number, seconds: number][]) {
    const bars: number[] = [];
    const paces: number[] = [];
    let [bar, now] = [0, 0];
    for (;;) {
      const end = RACE + wins.filter(([at]) => at <= now).reduce((sum, [, seconds]) => sum + seconds, 0);
      const left = end - now;
      if (left < 0.15) return { bars, paces, off: left };
      const step = goOn(sheet, bar, left);
      bars.push(step.bar);
      paces.push(step.pace);
      now += sheet.secondsOf(step.bar) / step.pace;
      bar = step.bar + 1;
      // The next bar is cut off by the last hit. That sounds right if it comes on a beat.
      if (now > end + 0.01) {
        const beat = sheet.secondsOf(step.bar) / step.pace / 4;
        const over = (now - end) / beat;
        return { bars, paces, off: Math.abs(over - Math.round(over)) * beat };
      }
    }
  }

  it.each(RACE_SONGS.map((song) => [song.name, song] as const))('%s plays from the first to the last bar', (_, song) => {
    const { bars, paces, off } = play(new Sheet(song), []);
    expect(bars).toEqual(Array.from({ length: song.end }, (_, i) => i));
    for (const pace of paces) expect(pace).toBeCloseTo(1);
    expect(off).toBeCloseTo(0);
  });

  it.each(RACE_SONGS.map((song) => [song.name, song] as const))('%s still ends on the beat with every bonus', (_, song) => {
    const sheet = new Sheet(song);
    const random = seeded(5);
    let missed = 0;
    for (let round = 0; round < 200; round++) {
      const seconds = round % 2 ? 1 : 3;
      const wins = Array.from({ length: Math.floor(random() * 14) }, (): [number, number] => [random() * 66, seconds]);
      const { bars, paces, off } = play(sheet, wins);
      for (const pace of paces) expect(Math.abs(pace - 1)).toBeLessThanOrEqual(0.121);
      expect(bars.at(-1)).toBeLessThan(song.end);
      if (off > 0.06) missed++;
    }
    expect(missed / 200).toBeLessThan(0.05);
  });

  it('repeats its last bar as long as somebody still solves', () => {
    const [song] = RACE_SONGS;
    expect(goOn(new Sheet(song), song.end, -2)).toEqual({ bar: song.end - 1, pace: 1 });
  });

  it('has another song than the two before', () => {
    const songs = Array.from({ length: 12 }, () => chooseRaceSong());
    songs.forEach((song, i) => expect(songs.slice(Math.max(0, i - 2), i)).not.toContain(song));
  });
});
