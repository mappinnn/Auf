import type { Strike } from './band';
import { decibels, Mixer } from './mixer';
import type { TideSong } from './song';
import { RATE } from './sounds/basics';
import { block } from './sounds/drums';
import type { RoomName } from './sounds/rooms';
import type { BarOrder, Order, SoundOrder, Studio } from './studio';

/** How loud the bars go into the last machine, which holds back whatever is louder than the rest. */
const HOLD = { threshold: -13, ratio: 2, attack: 0.012, release: 0.16 };
const LIMIT = { threshold: -2, ratio: 20, attack: 0.001, release: 0.09 };
/** Decibels at the end. The songs are then as loud as other music. */
const FINAL = 5;
/** Both machines look ahead by so many seconds. */
const LATE = 0.012;
/** The curve that rounds off loud peaks covers this much. */
const WIDEST = 4;

/** Hertz. Everything is open, or somebody holds a hand over the band. */
const OPEN = 20_000;
const DANGER = 1700;
const COVERED = 420;
/** How loud the band still is when it steps back after a mistake, */
const BACK = 0.4;
/** and while a turn sounds. It needs a moment to come forward again. */
const DIP = { rest: 0.55, seconds: 0.075 };
/** The tune in the back leaves out what a turn plays. So much of it stays, from so many sixteenths before the turn until so many after it. */
const GATE = { rest: 0.2, before: 1.4, after: 1.5 };
/** What stays of the tune when the player makes a mistake. */
const LOST = 0.04;
/** Seconds by which the sound of a turn may be late. Later than that, silence is better. */
const TOO_LATE = 0.03;

/** These machines also make everything louder. This takes it back. */
const lifted = ({ threshold, ratio }: { threshold: number; ratio: number }) => threshold * (1 - 1 / ratio) * 0.6;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** When it begins, if it belongs to a turn. */
  turn: number | null;
}
/** Something that should sound soon or already, but isn't ready. */
interface Late {
  order: Order;
  until: number;
  start(): boolean;
}
interface How {
  offset?: number;
  rate?: number;
  volume?: number;
  pan?: number;
  isTurn?: boolean;
}

/** Everything that one turn causes, in seconds of the speakers' clock. */
export interface Struck {
  when: number;
  sixteenth: number;
  /** Sixteenths until the next turn. */
  free: number;
  sounds: { strike: Strike; order: SoundOrder }[];
}

/** Plays bars and whatever else belongs to a song. */
export class Stage {
  private readonly band: GainNode;
  private readonly tune: GainNode;
  /** The bars go through these two. They step back whenever somebody turns, and forward if nobody does for a while. */
  private readonly back: GainNode;
  private readonly soft: GainNode;
  private readonly open: GainNode[];
  /** The sounds of the turns go through this. */
  private readonly mixer: Mixer;
  private readonly cover: BiquadFilterNode;
  private readonly rounded: WaveShaperNode;
  private readonly tick: AudioBuffer;
  private readonly voices = new Set<Voice>();
  private late: Late[] = [];
  private isInDanger = false;
  private openness = 1;

  constructor(
    readonly ctx: BaseAudioContext,
    private readonly studio: Studio,
  ) {
    const gain = (value: number) => new GainNode(ctx, { gain: value });
    [this.band, this.tune, this.back, this.soft] = [gain(1), gain(1), gain(1), gain(1)];
    this.open = [gain(1), gain(1)];
    this.cover = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN, Q: 0.5 });
    this.rounded = new WaveShaperNode(ctx);
    const all: AudioNode[] = [
      new BiquadFilterNode(ctx, { type: 'highpass', frequency: 28, Q: -3 }),
      new BiquadFilterNode(ctx, { type: 'peaking', frequency: 280, Q: 0.8, gain: 20 * Math.log10(0.88) }),
      new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 8000, gain: 1.2 }),
      new DynamicsCompressorNode(ctx, { ...HOLD, knee: 0 }),
      gain(decibels(lifted(HOLD)) / WIDEST),
      this.rounded,
      gain(decibels(FINAL)),
      new DynamicsCompressorNode(ctx, { ...LIMIT, knee: 0 }),
      gain(decibels(lifted(LIMIT))),
    ];
    this.setDrive();
    this.band.connect(this.cover).connect(all[0]);
    this.tune.connect(all[0]);
    this.back.connect(this.open[0]).connect(this.band);
    this.soft.connect(this.open[1]).connect(this.tune);
    this.mixer = new Mixer(ctx, this.band, all[0]);
    all.reduce((from, to) => from.connect(to)).connect(ctx.destination);
    const tick = block(1150, { long: 0.03 });
    this.tick = new AudioBuffer({ length: tick.length, sampleRate: RATE });
    this.tick.copyToChannel(tick, 0);
  }

  /** Seconds from the plan to the ear. */
  get latency(): number {
    const { baseLatency = 0, outputLatency = 0 } = this.ctx as AudioContext;
    return (outputLatency || baseLatency) + LATE;
  }

  /** How hard a song is pushed. */
  setDrive(drive = 0): void {
    const curve = new Float32Array(8193);
    curve.forEach((_, i) => {
      const x = (i / 4096 - 1) * WIDEST;
      curve[i] = drive ? Math.tanh(x * drive) / drive : x;
    });
    this.rounded.curve = curve;
  }

  // Bars

  /** @param until when the next bar begins */
  play(order: BarOrder, when: number, until: number): void {
    this.plan({ order, until: until - 0.1, start: () => this.start(order, when) });
  }

  /** What isn't ready yet comes in as soon as it is. */
  private plan(one: Late): void {
    if (!one.start()) this.late.push(one);
  }

  /** What somebody should hurry up with. */
  get missing(): Order[] {
    return this.late.map(({ order }) => order);
  }

  catchUp(): void {
    const now = this.ctx.currentTime + 0.01;
    this.late = this.late.filter(({ until, start }) => now < until && !start());
    this.mixer.furnish(this.answerOf);
  }

  private readonly answerOf = (room: RoomName) => this.studio.get({ room })?.[0];

  /** Gets one of the rooms ready that will be needed. Returns whether there was one left. */
  prepare(rooms: RoomName[]): boolean {
    return this.mixer.prepare(rooms, this.answerOf);
  }

  private start(order: BarOrder, when: number): boolean {
    const { ctx, studio } = this;
    const best = studio.get(order) ? order : studio.near(order, 0.025);
    if (!best) return false;
    const at = Math.max(when, ctx.currentTime + 0.005);
    const rate = order.pace / best.pace;
    const offset = Math.max(0, at - when) * rate;
    studio.get(best)!.forEach((buffer, i) => {
      if (offset < buffer.duration) this.sound(buffer, i ? this.soft : this.back, at, { offset, rate });
    });
    return true;
  }

  private sound(buffer: AudioBuffer, to: AudioNode, at: number, { offset = 0, rate = 1, volume = 1, pan = 0, isTurn = false }: How = {}): void {
    const { ctx } = this;
    const voice: Voice = { source: new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate }), gain: new GainNode(ctx, { gain: volume }), turn: isTurn ? at : null };
    if (offset) {
      voice.gain.gain.setValueAtTime(0, at);
      voice.gain.gain.linearRampToValueAtTime(volume, at + 0.02);
    }
    voice.source.connect(voice.gain);
    (pan ? voice.gain.connect(new StereoPannerNode(ctx, { pan })) : voice.gain).connect(to);
    voice.source.onended = () => this.forget(voice);
    voice.source.start(at, offset);
    this.voices.add(voice);
  }

  private forget(voice: Voice): void {
    voice.gain.disconnect();
    this.voices.delete(voice);
  }

  /** Everything that was planned so far is over at a certain time. */
  cut(when: number, seconds = 0.05): void {
    this.late = [];
    const at = Math.max(when, this.ctx.currentTime);
    for (const { source, gain } of this.voices) {
      gain.gain.setTargetAtTime(0, at, seconds / 4);
      source.stop(at + seconds * 2);
    }
  }

  /** Like a tape that somebody holds. */
  slowDown(seconds = 1.1): void {
    this.takeBack();
    this.late = [];
    const now = this.ctx.currentTime;
    for (const { source, gain } of this.voices) {
      source.playbackRate.setValueAtTime(source.playbackRate.value, now);
      source.playbackRate.linearRampToValueAtTime(0.02, now + seconds);
      gain.gain.setTargetAtTime(0, now + seconds * 0.7, seconds / 10);
      source.stop(now + seconds * 1.4);
    }
  }

  // Turns

  /** A song begins. */
  begin(song: TideSong): void {
    this.setDrive(song.drive);
    this.mixer.begin(song);
    this.setTune(true);
  }

  /** A turn lies ahead. The band makes room for it. */
  strike(song: TideSong, { when, sixteenth, free, sounds }: Struck): void {
    const now = this.ctx.currentTime;
    this.mixer.setSixteenth(sixteenth, when);
    for (const { strike, order } of sounds) {
      const at = when + strike.late;
      if (at > now - TOO_LATE) this.plan({ order, until: at + TOO_LATE, start: () => this.hit(song, strike, order, at) });
    }
    this.back.gain.setTargetAtTime(DIP.rest, when, 0.002);
    this.back.gain.setTargetAtTime(1, when + 0.01, DIP.seconds);
    this.soft.gain.setTargetAtTime(GATE.rest, Math.max(now, when - GATE.before * sixteenth), 0.003);
    if (free > GATE.before + GATE.after) this.soft.gain.setTargetAtTime(1, when + GATE.after * sixteenth, 0.008);
  }

  private hit(song: TideSong, { channel, volume, pan }: Strike, order: SoundOrder, at: number): boolean {
    const [buffer] = this.studio.get(order) ?? [];
    if (!buffer) return false;
    const side = Math.max(-1, Math.min(1, pan + (song.channels[channel].pan ?? 0)));
    // A panner makes a sound with a single side quieter in the middle.
    const lost = side && buffer.numberOfChannels === 1 ? Math.SQRT2 : 1;
    this.sound(buffer, this.mixer.to(channel), Math.max(at, this.ctx.currentTime), { volume: volume * lost, pan: side, isTurn: true });
    return true;
  }

  /** The way has changed, so the turns that were planned don't come any more. What sounds already goes on. */
  takeBack(): void {
    const now = this.ctx.currentTime;
    this.late = this.late.filter(({ order }) => !('sound' in order));
    for (const voice of this.voices) {
      if (voice.turn === null || voice.turn <= now) continue;
      voice.source.onended = null;
      voice.source.stop();
      this.forget(voice);
    }
    for (const { gain } of [this.back, this.soft]) {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(1, now, DIP.seconds);
    }
  }

  /** Where nobody turns for a while, the band steps forward. */
  setOpen(much: number): void {
    if (much === this.openness) return;
    this.openness = much;
    for (const { gain } of this.open) gain.setTargetAtTime(much, this.ctx.currentTime, 0.12);
  }

  // Everything else

  /** Counts the beats before the first turn. */
  count(when: number, isLast: boolean): void {
    this.sound(this.tick, this.band, Math.max(when, this.ctx.currentTime), { rate: isLast ? 1.35 : 1, volume: 0.1 });
  }

  /** The tune goes on only as long as the player does. */
  setTune(isOn: boolean): void {
    const [much, now] = [isOn ? 1 : LOST, this.ctx.currentTime];
    this.tune.gain.setTargetAtTime(much, now, 0.02);
    this.mixer.setTune(much, now, 0.02);
  }

  setDanger(isInDanger: boolean): void {
    if (isInDanger === this.isInDanger) return;
    this.isInDanger = isInDanger;
    this.cover.frequency.setTargetAtTime(this.brightest, this.ctx.currentTime, 0.2);
  }

  private get brightest(): number {
    return this.isInDanger ? DANGER : OPEN;
  }

  /** Something went wrong, so the band sounds as if from the next room for a moment. It also steps back, which leaves room for a short sound. */
  dull(seconds = 0.35): void {
    const now = this.ctx.currentTime;
    const { gain } = this.band;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(BACK, now, 0.012);
    gain.setTargetAtTime(1, now + seconds, 0.12);
    const { frequency } = this.cover;
    frequency.cancelScheduledValues(now);
    frequency.setTargetAtTime(COVERED, now, 0.012);
    frequency.setTargetAtTime(this.brightest, now + seconds, 0.12);
  }
}
