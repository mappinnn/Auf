import { describe, expect, it, vi } from 'vitest';
import { RaceMusic } from '../src/music/race';
import { RACE_SONGS } from '../src/music/songs';
import type { BarOrder, Studio } from '../src/music/studio';

/** The bars that could be heard, and the ones that were missing for good. */
let heard: number[] = [];
let missed: number[] = [];
const speakers = { currentTime: 0 };

vi.mock('../src/music/stage', () => ({
  Stage: class {
    ctx = speakers;
    late: { order: BarOrder; until: number }[] = [];
    constructor(_: unknown, private studio: Studio) {}
    get missing() {
      return this.late.map(({ order }) => order);
    }
    setDrive() {}
    cut() {}
    dull() {}
    play(order: BarOrder, _: number, until: number) {
      if (this.studio.near(order, 0.025)) heard.push(order.bar);
      else this.late.push({ order, until });
    }
    catchUp() {
      this.late = this.late.filter(({ order, until }) => {
        if (this.studio.near(order, 0.025)) return void heard.push(order.bar);
        if (until > speakers.currentTime) return true;
        missed.push(order.bar);
        return false;
      });
    }
  },
}));

/** Needs a while for every bar. */
class SlowStudio {
  private wanted: BarOrder[] = [];
  private readonly clips: { order: BarOrder }[] = [];
  private busy: { order: BarOrder; until: number } | null = null;
  constructor(private readonly seconds: number) {}
  want(orders: BarOrder[]) {
    this.wanted = orders;
  }
  near({ bar, pace }: BarOrder, most: number) {
    return this.clips.find(({ order }) => order.bar === bar && Math.abs(order.pace / pace - 1) <= most)?.order;
  }
  work(now: number) {
    if (this.busy && now >= this.busy.until) {
      this.clips.push(this.busy);
      this.busy = null;
    }
    const order = this.wanted.find((one) => !this.near(one, 0.0001));
    if (!this.busy && order) this.busy = { order, until: now + this.seconds };
  }
}

/** Plays a round in which somebody wins time after 30 seconds, and goes on for a while after it is up. */
function play(song: (typeof RACE_SONGS)[number], { from = 0, overtime = 0, prepared = 6, won = 0 } = {}) {
  [heard, missed, speakers.currentTime] = [[], [], 0];
  const studio = new SlowStudio(0.4);
  studio.want(RaceMusic.opening(song));
  for (let now = -prepared; now < 0; now += 0.05) studio.work(now);
  const music = new RaceMusic(speakers as AudioContext, studio as unknown as Studio, song);
  music.start(60 - from);
  for (let now = 0; now < 60 - from + won + overtime; now += 0.05) {
    speakers.currentTime = now;
    studio.work(now);
    music.update(60 - from - now + (now > 30 ? won : 0), overtime > 0);
  }
}

describe('the music of a round', () => {
  it.each(RACE_SONGS.map((song) => [song.name, song] as const))('%s has no gaps', (_, song) => {
    play(song);
    expect(missed).toEqual([]);
    expect(heard).toEqual(Array.from({ length: song.end }, (_, i) => i));
  });

  it('goes on while somebody finishes a case after the end', () => {
    for (const song of RACE_SONGS) {
      for (const won of [0, 1.5, 3, 4.7, 7]) {
        play(song, { overtime: 6, won });
        expect(missed, `${song.name}, ${won}s won`).toEqual([]);
        expect(heard.filter((bar) => bar === song.end - 1).length).toBeGreaterThan(3);
      }
    }
  });

  it('comes in soon when it is switched on in the middle', () => {
    for (const song of RACE_SONGS) {
      play(song, { from: 23, prepared: 0 });
      expect(missed.length).toBeLessThan(2);
      expect(heard.length).toBeGreaterThan(song.loop[0] / 3);
    }
  });
});
