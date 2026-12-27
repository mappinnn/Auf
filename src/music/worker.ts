import { Desk } from './desk';
import { isRace } from './song';
import { SONGS } from './songs';
import type { Stereo } from './sounds/basics';
import type { Order } from './studio';

// Making music takes long, so it happens here. The page stays smooth.
const desks = new Map<string, Desk>();

function deskOf(id: string, isHalf = false): Desk {
  const name = isHalf ? `${id} half` : id;
  let desk = desks.get(name);
  if (!desk) desks.set(name, (desk = new Desk(SONGS.find((song) => song.id === id)!, isHalf)));
  return desk;
}

function make({ song, bar, pace, isHalf, key }: Order): Stereo[] {
  const desk = deskOf(song, isHalf);
  return key === undefined ? desk.bar(bar!, pace!, !isRace(desk.song)) : [desk.turn(key)];
}

self.onmessage = ({ data: { id, order } }: MessageEvent<{ id: string; order: Order }>) => {
  const parts = make(order);
  self.postMessage({ id, parts }, { transfer: parts.flat().map(({ buffer }) => buffer as ArrayBuffer) });
};
