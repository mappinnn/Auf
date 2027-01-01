import type { Channel, TideSong } from './song';
import type { RoomName } from './sounds/rooms';

/** What an echo loses of its bright tones, and how loud it is on its other side. */
const ECHO = { bright: 3400, side: 0.35 };

export const decibels = (value: number) => 10 ** (value / 20);

/** The way of a player to the speakers. */
interface Strip {
  input: GainNode;
  isTune: boolean;
  level: number;
  /** The two halves of an echo, and how many sixteenths apart they are. */
  delays: DelayNode[];
  apart: number;
}

/**
 * The players whose sounds come one by one, with their echoes and rooms. It does the same as the `Desk`, but the browser
 * calculates it while the song plays. A sound can then come at any moment.
 */
export class Mixer {
  private strips = new Map<string, Strip>();
  private readonly rooms = new Map<RoomName, ConvolverNode>();
  private song: TideSong | null = null;
  private sixteenth = 0.1;
  private open = 1;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly band: AudioNode,
    private readonly tune: AudioNode,
  ) {}

  /** Another song has other players. What still sounds from the last one goes on. */
  begin(song: TideSong): void {
    this.song = song;
    this.strips = new Map();
  }

  /** Where the sounds of a player go. */
  to(name: string): GainNode {
    const known = this.strips.get(name);
    if (known) return known.input;
    const strip = this.build(this.song!.channels[name], decibels(this.song!.gain));
    this.strips.set(name, strip);
    return strip.input;
  }

  private build({ gain, isTune = false, echo, rooms = {} }: Channel, song: number): Strip {
    const { ctx } = this;
    const level = song * decibels(gain);
    const [input, out] = [new GainNode(ctx, { gain: isTune ? level * this.open : level }), new GainNode(ctx)];
    input.connect(out).connect(isTune ? this.tune : this.band);
    for (const [room, amount] of Object.entries(rooms) as [RoomName, number][]) out.connect(new GainNode(ctx, { gain: amount })).connect(this.room(room));
    return { input, isTune, level, delays: echo ? this.echo(input, out, echo) : [], apart: echo?.sixteenths ?? 0 };
  }

  /** The echo jumps from one side to the other and gets darker. */
  private echo(from: AudioNode, to: AudioNode, { sixteenths, back, gain }: NonNullable<Channel['echo']>): DelayNode[] {
    const { ctx } = this;
    const delayTime = sixteenths * this.sixteenth;
    const delays = [0, 1].map(() => new DelayNode(ctx, { maxDelayTime: 4, delayTime }));
    const dark = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: ECHO.bright, Q: -3 });
    const sides = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
    from.connect(new GainNode(ctx, { gain })).connect(delays[0]);
    delays.forEach((delay, i) => {
      delay.connect(new GainNode(ctx, { gain: back })).connect(delays[1 - i]);
      const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
      delay.connect(split);
      for (const side of [0, 1]) split.connect(new GainNode(ctx, { gain: side === i ? ECHO.side : 1 }), side).connect(sides, 0, side);
    });
    sides.connect(dark).connect(to);
    return delays;
  }

  /** Every room is there once. It stays silent until its answer is known. */
  private room(name: RoomName): ConvolverNode {
    const known = this.rooms.get(name);
    if (known) return known;
    const room = new ConvolverNode(this.ctx, { disableNormalization: true });
    room.connect(this.band);
    this.rooms.set(name, room);
    return room;
  }

  /**
   * Gets one of these rooms ready. The browser needs some milliseconds for that, and everything else waits for it, so it
   * shouldn't happen when the first sound is on its way already. Returns whether there was one left.
   */
  prepare(names: RoomName[], answerOf: (room: RoomName) => AudioBuffer | undefined): boolean {
    const name = names.find((one) => !this.rooms.get(one)?.buffer && answerOf(one));
    if (!name) return false;
    this.room(name).buffer = answerOf(name)!;
    return true;
  }

  /** Tells the rooms how they sound. */
  furnish(answerOf: (room: RoomName) => AudioBuffer | undefined): void {
    for (const [name, room] of this.rooms) if (!room.buffer) room.buffer = answerOf(name) ?? null;
  }

  /** The echoes follow the tempo. */
  setSixteenth(seconds: number, when: number): void {
    if (Math.abs(seconds / this.sixteenth - 1) < 0.001) return;
    this.sixteenth = seconds;
    for (const { delays, apart } of this.strips.values()) for (const { delayTime } of delays) delayTime.setTargetAtTime(apart * seconds, when, 0.02);
  }

  /** @param open how much of the tune can be heard, from 0 to 1 */
  setTune(open: number, now: number, seconds: number): void {
    this.open = open;
    for (const { input, isTune, level } of this.strips.values()) if (isTune) input.gain.setTargetAtTime(level * open, now, seconds);
  }
}
