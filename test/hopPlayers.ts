import { FACES, type Face } from '../src/cube/geometry';
import type { Hop, Tile, Way } from '../src/game/hop';

/** The same seed always gives the same numbers. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (random: () => number) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/** Milliseconds of a very fast hand. Assumptions about fingers, not measurements. */
const FLICK: Record<Face, number> = { R: 95, U: 88, F: 132, L: 115, D: 132, B: 218 };
const AFTER_B = 70;

export interface Skill {
  name: string;
  /** How many times as long as the fastest hand somebody takes for a turn. */
  slowness: number;
  /** Seconds to read a letter and to find the side, and how many letters ahead somebody reads. */
  reading: number;
  /** Spread around the beat in milliseconds. */
  spread: number;
  /** Part of the turns that are wrong without any hurry. */
  slips: number;
  /** Part of the blind tiles that somebody has forgotten. */
  forgets: number;
}
export const SKILLS: Skill[] = [
  { name: 'New', slowness: 5.6, reading: 0.62, spread: 80, slips: 0.03, forgets: 0.16 },
  { name: 'Average', slowness: 3.2, reading: 0.4, spread: 55, slips: 0.016, forgets: 0.1 },
  { name: 'Fast', slowness: 1.9, reading: 0.26, spread: 38, slips: 0.008, forgets: 0.05 },
  { name: 'Very fast', slowness: 1.2, reading: 0.17, spread: 28, slips: 0.005, forgets: 0.03 },
];

/** Milliseconds between the two parts of a half turn. It is one movement, so nobody waits for a beat in between. */
const DOUBLE = { least: 70, part: 0.45 };
/** A trigger is one movement, too. Hands know it, and nobody reads its letters one by one. */
const TRIGGER = 0.5;

/** Plays like a person: around the beat, slower where it is hard, and wrong now and then. */
export class Player {
  private free = -9;
  private last: Face | null = null;
  private drift = 0;
  private planned: { tile: Tile; at: number; face: Face; way: Way } | null = null;
  /** The second part of a half turn, which follows on its own. */
  private rest: { at: number; face: Face; way: Way } | null = null;

  /** @param late how many milliseconds later than the hand the app hears of a turn */
  constructor(readonly skill: Skill, private readonly random: () => number, private readonly late?: number) {}

  /** Between the two parts of a half turn. */
  get isHalfway(): boolean {
    return !!this.rest;
  }

  play(hop: Hop, now: number): void {
    if (hop.phase !== 'play') return;
    const time = hop.time(now);
    if (this.rest) {
      if (time < this.rest.at) return;
      const { face, way, at } = this.rest;
      this.rest = null;
      this.free = at;
      return this.turn(hop, face, way, now);
    }
    const tile = hop.next;
    if (!tile) return;
    if (this.planned?.tile !== tile) this.planned = this.plan(tile, time);
    const { planned } = this;
    if (time < planned.at) return;
    this.free = planned.at;
    this.last = planned.face;
    this.planned = null;
    if (isDouble(tile) && planned.face === tile.face) this.rest = { at: planned.at + this.double(tile.face), face: planned.face, way: planned.way };
    this.turn(hop, planned.face, planned.way, now);
  }

  private turn(hop: Hop, face: Face, amount: Way, now: number): void {
    hop.turn({ face, amount }, now + (this.late ?? hop.delay));
  }

  private double(face: Face): number {
    return (DOUBLE.least + FLICK[face] * DOUBLE.part * this.skill.slowness) / 1000;
  }

  private plan(tile: Tile, time: number) {
    const { skill, random } = this;
    const isFluent = !!tile.trigger;
    const hand = ((isFluent ? TRIGGER : 1) * FLICK[tile.face] * skill.slowness + (this.last === 'B' ? AFTER_B : 0)) / 1000;
    const needed = (isFluent ? hand : Math.max(hand, skill.reading)) * (0.85 + random() * 0.3);
    this.drift = this.drift * 0.85 + normal(random) * skill.spread * 0.00035;
    // The middle of a half turn is on the beat.
    const wanted = tile.time - (isDouble(tile) ? this.double(tile.face) / 2 : 0) + this.drift + (normal(random) * skill.spread) / 1000;
    const at = Math.max(wanted, this.free + needed, time);
    const hurry = Math.max(0, at - wanted) / 0.1;
    const right: Way = tile.way ?? tile.begun?.way ?? (random() < 0.8 ? 1 : 3);
    if (random() >= skill.slips * (1 + hurry * 4) + (tile.isBlind ? skill.forgets : 0)) return { tile, at, face: tile.face, way: right };
    return random() < 0.6 && !isDouble(tile) ? { tile, at, face: tile.face, way: (4 - right) as Way } : { tile, at, face: FACES[Math.floor(random() * 6)], way: (random() < 0.5 ? 1 : 3) as Way };
  }
}
const isDouble = ({ way, begun }: Tile) => !way && !begun;
