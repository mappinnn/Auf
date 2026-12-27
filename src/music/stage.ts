import { block } from './sounds/drums';
import { RATE } from './sounds/basics';
import type { Studio, Order } from './studio';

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
/** How loud the band still is when it steps back. */
const BACK = 0.4;

const decibels = (value: number) => 10 ** (value / 20);
/** These machines also make everything louder. This takes it back. */
const lifted = ({ threshold, ratio }: { threshold: number; ratio: number }) => threshold * (1 - 1 / ratio) * 0.6;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}
/** A bar that should sound already, but isn't ready. */
interface Late {
  order: Order;
  when: number;
  until: number;
}

/** Plays bars and whatever else belongs to a song. */
export class Stage {
  private readonly band: GainNode;
  private readonly tune: GainNode;
  private readonly cover: BiquadFilterNode;
  private readonly rounded: WaveShaperNode;
  private readonly tick: AudioBuffer;
  private readonly voices = new Set<Voice>();
  private late: Late[] = [];
  private isInDanger = false;

  constructor(
    readonly ctx: BaseAudioContext,
    private readonly studio: Studio,
  ) {
    const gain = (value: number) => new GainNode(ctx, { gain: value });
    [this.band, this.tune] = [gain(1), gain(1)];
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
  play(order: Order, when: number, until: number): void {
    if (!this.start(order, when)) this.late.push({ order, when, until });
  }

  /** The bars that somebody should hurry up with. */
  get missing(): Order[] {
    return this.late.map(({ order }) => order);
  }

  /** Bars that weren't ready in time come in as soon as they are. */
  catchUp(): void {
    const now = this.ctx.currentTime + 0.01;
    this.late = this.late.filter(({ order, when, until }) => now < until - 0.1 && !this.start(order, when));
  }

  private start(order: Order, when: number): boolean {
    const { ctx } = this;
    const clip = this.studio.get(order) ?? this.studio.near(order, 0.025);
    if (!clip) return false;
    const at = Math.max(when, ctx.currentTime + 0.005);
    const rate = order.pace! / clip.order.pace!;
    const offset = Math.max(0, at - when) * rate;
    clip.parts.forEach((buffer, i) => {
      if (offset < buffer.duration) this.sound(buffer, i ? this.tune : this.band, at, { offset, rate });
    });
    return true;
  }

  private sound(buffer: AudioBuffer, to: AudioNode, at: number, { offset = 0, rate = 1, volume = 1 }: { offset?: number; rate?: number; volume?: number } = {}): void {
    const { ctx } = this;
    const voice: Voice = { source: new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate }), gain: new GainNode(ctx, { gain: volume }) };
    if (offset) {
      voice.gain.gain.setValueAtTime(0, at);
      voice.gain.gain.linearRampToValueAtTime(volume, at + 0.02);
    }
    voice.source.connect(voice.gain).connect(to);
    voice.source.onended = () => {
      voice.gain.disconnect();
      this.voices.delete(voice);
    };
    voice.source.start(at, offset);
    this.voices.add(voice);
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
    this.late = [];
    const now = this.ctx.currentTime;
    for (const { source, gain } of this.voices) {
      source.playbackRate.setValueAtTime(source.playbackRate.value, now);
      source.playbackRate.linearRampToValueAtTime(0.02, now + seconds);
      gain.gain.setTargetAtTime(0, now + seconds * 0.7, seconds / 10);
      source.stop(now + seconds * 1.4);
    }
  }

  // Everything else

  /** The sound of a turn. */
  turn(order: Order, when: number, volume: number): void {
    const [buffer] = this.studio.get(order)?.parts ?? [];
    if (buffer) this.sound(buffer, this.tune, Math.max(when, this.ctx.currentTime), { volume });
  }

  /** Counts the beats before the first turn. */
  count(when: number, isLast: boolean): void {
    this.sound(this.tick, this.band, Math.max(when, this.ctx.currentTime), { rate: isLast ? 1.35 : 1, volume: 0.1 });
  }

  /** The tune goes on only as long as the player does. */
  setTune(isOn: boolean): void {
    this.tune.gain.setTargetAtTime(isOn ? 1 : 0.04, this.ctx.currentTime, 0.02);
  }

  setDanger(isInDanger: boolean): void {
    if (isInDanger === this.isInDanger) return;
    this.isInDanger = isInDanger;
    this.cover.frequency.setTargetAtTime(this.open, this.ctx.currentTime, 0.2);
  }

  private get open(): number {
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
    frequency.setTargetAtTime(this.open, now + seconds, 0.12);
  }
}
