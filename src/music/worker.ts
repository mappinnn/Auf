import { Band } from './band';
import { Desk } from './desk';
import { Sheet } from './sheet';
import { isRace, type RaceSong, type TideSong } from './song';
import { SONGS } from './songs';
import { bothSides, type Mono, type Sound } from './sounds/basics';
import { roomOf } from './sounds/rooms';
import type { Order } from './studio';

// Making music takes long, so it happens here. The page stays smooth.
const [desks, bands] = [new Map<string, Desk>(), new Map<string, Band>()];

function known<T>(all: Map<string, T>, id: string, make: () => T): T {
  const one = all.get(id) ?? make();
  all.set(id, one);
  return one;
}
const deskOf = (song: RaceSong) => known(desks, song.id, () => new Desk(new Sheet(song)));
const bandOf = (song: TideSong) => known(bands, song.id, () => new Band(song));

/** The band may need its sound again, so this is a copy. One side is enough if both are the same. */
function copyOf(sound: Sound): Mono[] {
  const [left, right] = bothSides(sound);
  return left.every((x, i) => x === right[i]) ? [left.slice()] : [left.slice(), right.slice()];
}

function make(order: Order): Mono[][] {
  if ('room' in order) return [copyOf(roomOf(order.room).answer)];
  const song = SONGS.find(({ id }) => id === order.song)!;
  if ('sound' in order) return [copyOf(bandOf(song as TideSong).sound(order.sound, order.from))];
  return isRace(song) ? deskOf(song).bar(order.bar, order.pace, false) : bandOf(song).bar(order.bar, order.pace);
}

self.onmessage = ({ data: { id, order } }: MessageEvent<{ id: string; order: Order }>) => {
  const parts = make(order);
  self.postMessage({ id, parts }, { transfer: parts.flat().map(({ buffer }) => buffer as ArrayBuffer) });
};
