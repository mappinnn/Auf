import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SOLVED } from '../src/cube/model';
import { Hop, isHit, type Tile } from '../src/game/hop';
import { solveInLegs } from '../src/game/legs';
import { Music, overture } from '../src/music/music';
import { Setlist } from '../src/music/setlist';
import type { TideSong } from '../src/music/song';
import { TIDE_SONGS } from '../src/music/songs';
import type { Struck } from '../src/music/stage';
import type { BarOrder, Order, Studio } from '../src/music/studio';
import { Player, seeded, SKILLS } from './hopPlayers';

const speakers = { currentTime: 0 };
/** Turns whose sounds are planned, and what has been heard. */
let planned: { song: string; when: number; sounds: Struck['sounds'] }[] = [];
let struck: { song: string; when: number }[] = [];
let bars: { song: string; bar: number; when: number; until: number }[] = [];
let silent = 0;
/** The song whose channels are open. */
let onStage = '';
/** The least seconds that the first turn after a change of song had for its sounds. */
let lead = Infinity;
/** What the button shows while another song is coming. */
let coming: { name: string | null; song: string | undefined }[] = [];
let isOpen: { much: number; at: number }[] = [];
/** The rooms that are ready, and when they became that. */
let rooms = new Map<string, number>();
/** Everything that the studio was asked for, and when. */
let asked = new Map<string, number>();
const idOf = (order: Order) => JSON.stringify('sound' in order ? [order.song, order.sound] : 'room' in order ? order : [order.song, order.bar, order.pace.toFixed(4)]);

vi.mock('../src/music/stage', () => ({
  Stage: class {
    ctx = speakers;
    latency = 0.03;
    missing = [];
    catchUp() {}
    prepare(names: string[]) {
      const name = names.find((one) => !rooms.has(one));
      if (name) rooms.set(name, speakers.currentTime);
      return Boolean(name);
    }
    begin({ id }: TideSong) {
      onStage = id;
    }
    cut() {}
    count() {}
    setTune() {}
    setDanger() {}
    dull() {}
    slowDown() {}
    setOpen(much: number) {
      if (isOpen.at(-1)?.much !== much) isOpen.push({ much, at: speakers.currentTime });
    }
    play(order: BarOrder, when: number, until: number) {
      bars.push({ song: order.song, bar: order.bar, when, until });
    }
    strike({ id }: TideSong, { when, sounds }: Struck) {
      if (id !== onStage) throw new Error(`${id} isn't on stage`);
      planned.push({ song: id, when, sounds });
    }
    takeBack() {
      planned = planned.filter(({ when }) => when <= speakers.currentTime);
    }
  },
}));

const studio = {
  want: (orders: Order[]) => orders.forEach((order) => asked.has(idOf(order)) || asked.set(idOf(order), speakers.currentTime)),
  get: () => [],
};

const settle = () => new Promise<void>((done) => setImmediate(done));

/** Somebody plays with music. */
async function play(seed: number, skill: number, { seconds = 150, skipAt = Infinity, startAt = 0 } = {}) {
  const setlist = new Setlist(seeded(seed));
  studio.want(overture(setlist));
  let music = null as Music | null;
  const tiles = new Map<Tile, number>();
  const listener = {
    hit: () => music?.hit(),
    slip: () => music?.slip(),
    stray() {},
    leg: ({ round }: { round: number }) => void (hop.leg?.round !== round && music?.home(hop, now)),
    over: () => music?.over(),
  };
  const hop = new Hop(SOLVED, async (from) => solveInLegs(from), listener, seeded(seed));
  const player = new Player(SKILLS[skill], seeded(seed + 50));
  let now = 0;
  // The game looks at the clock when a way is found.
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const strikeUp = () => {
    music = new Music(speakers as AudioContext, studio as unknown as Studio, setlist, hop.phase === 'play');
    hop.tempoOf = setlist.tempoOf;
  };
  if (!startAt) strikeUp();
  hop.start(0, 0);
  for (; now < seconds * 1000 && hop.phase === 'play'; now += 10) {
    speakers.currentTime = now / 1000;
    if (!music && now >= startAt * 1000) strikeUp();
    if (now === skipAt * 1000) music!.skip(hop);
    hop.update(now, (music?.ahead ?? 0) + 0.06);
    music?.update(hop, now);
    for (const one of planned.filter(({ when }) => when <= speakers.currentTime)) {
      const isChange = struck.length > 0 && struck.at(-1)!.song !== one.song;
      struck.push(one);
      if (isChange) for (const { order } of one.sounds) lead = Math.min(lead, one.when - (asked.get(idOf(order)) ?? Infinity));
      for (const { order } of one.sounds) if (!((asked.get(idOf(order)) ?? Infinity) <= one.when - 0.1)) silent++;
    }
    if (music && coming.at(-1)?.name !== music.coming) coming.push({ name: music.coming, song: bars.at(-1)?.song });
    planned = planned.filter(({ when }) => when > speakers.currentTime);
    player.play(hop, now);
    await settle();
    for (const tile of hop.legs.flatMap((leg) => leg.tiles)) if (isHit(tile) && !tiles.has(tile)) tiles.set(tile, tile.time);
  }
  clock.mockRestore();
  return { hop, hits: [...tiles.values()] };
}

beforeEach(() => {
  [planned, struck, bars, silent, lead, coming, isOpen, asked, rooms, speakers.currentTime] = [[], [], [], 0, Infinity, [], [], new Map(), new Map(), 0];
});

describe('the music of Turn Tide', () => {
  it.each([[1, 3], [2, 2], [3, 1], [4, 0]])('plays every turn exactly once, also after mistakes (run %i)', async (seed, skill) => {
    const { hop, hits } = await play(seed, skill);
    expect(hits.length).toBeGreaterThan(10);
    if (skill < 3) expect(hop.mistakes).toBeGreaterThan(0);
    // The latency of the speakers is taken off everywhere.
    const heard = struck.map(({ when }) => when + 0.03);
    for (const time of hits) {
      if (time > hop.time(speakers.currentTime * 1000) - 0.2) continue;
      expect(heard.filter((one) => Math.abs(one - time) < 0.02), `turn at ${time}`).toHaveLength(1);
    }
    // A turn that was missed has sounded, too. But nothing sounds for turns that a mistake has moved away.
    expect(heard.length).toBeLessThanOrEqual(hits.length + hop.mistakes + 4);
    heard.sort((a, b) => a - b).slice(1).forEach((one, i) => expect(one - heard[i]).toBeGreaterThan(0.1));
  });

  it('asks for every sound in time', async () => {
    await play(2, 2);
    expect(struck.length).toBeGreaterThan(20);
    expect(silent).toBe(0);
  });

  it('never leaves a gap between two bars of a song', async () => {
    await play(1, 3, { seconds: 90 });
    // The end begins on the next beat, in the middle of a bar.
    const { id, parts } = TIDE_SONGS.find((song) => song.id === bars[0].song)!;
    const own = bars.filter(({ song, bar }) => song === id && bar < parts.end[0]);
    own.slice(1).forEach(({ when }, i) => when - own[i].until < 1 && expect(when).toBeCloseTo(own[i].until, 1));
    expect(own.length).toBeGreaterThan(20);
  });

  it('lets the band step forward only while nobody turns', async () => {
    const { hits } = await play(1, 3, { seconds: 90 });
    const stretches = isOpen.flatMap(({ much, at }, i) => (much > 1 ? [[at, isOpen[i + 1]?.at ?? speakers.currentTime]] : []));
    expect(stretches.length).toBeGreaterThan(3);
    for (const [from, to] of stretches) expect(hits.filter((time) => time > from + 0.05 && time < to - 0.05)).toEqual([]);
  });

  it('goes over to another song, and every turn follows', async () => {
    const { hits, hop } = await play(5, 3, { seconds: 40, skipAt: 14 });
    const songs = [...new Set(bars.map(({ song }) => song))];
    expect(songs.length).toBeGreaterThan(1);
    const heard = struck.map(({ when }) => when + 0.03);
    for (const time of hits) if (time < hop.time(speakers.currentTime * 1000) - 0.2) expect(heard.filter((one) => Math.abs(one - time) < 0.02), `turn at ${time}`).toHaveLength(1);
    const change = bars.find(({ song }) => song === songs[1])!.when;
    for (const { song, when } of struck) if (when < 39) expect(song).toBe(when < change - 0.01 ? songs[0] : songs[1]);
  });

  // Its turns move with its tempo, and their sounds have to be made after that.
  it.each([[1, 3], [2, 3], [3, 2], [4, 3], [5, 1], [6, 3]])('leaves enough time for the first turn of another song (run %i)', async (seed, skill) => {
    await play(seed, skill, { seconds: 24, skipAt: 9 + seed });
    expect(new Set(struck.map(({ song }) => song)).size).toBeGreaterThan(1);
    expect(lead).toBeGreaterThan(0.6);
    // The button names the song until it plays.
    const [{ name }, end] = coming.slice(coming.findIndex((one) => one.name));
    expect(end).toEqual({ name: null, song: TIDE_SONGS.find((song) => song.name === name)!.id });
  });

  // The browser needs some milliseconds for that, in which nothing moves.
  it('gets its rooms ready while nobody has to turn', async () => {
    const { hits } = await play(1, 3, { seconds: 90 });
    expect(rooms.size).toBeGreaterThan(0);
    const all = [...rooms.values()].sort((a, b) => a - b);
    for (const at of all) expect(hits.filter((time) => time > at && time < at + 0.7), `room at ${at}`).toEqual([]);
    all.slice(1).forEach((at, i) => expect(at - all[i]).toBeGreaterThan(0.09));
    const { channels } = TIDE_SONGS.find((song) => song.id === bars[0].song)!;
    for (const room of Object.values(channels).flatMap(({ rooms: own = {} }) => Object.keys(own))) expect(rooms.get(room)).toBeLessThan(struck[0].when);
  });

  it('can come in while somebody plays', async () => {
    await play(6, 3, { seconds: 30, startAt: 12 });
    expect(struck.length).toBeGreaterThan(5);
    expect(struck.every(({ when }) => when > 11.9)).toBe(true);
  });
});
