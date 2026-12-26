/** All sounds of the music are worked out here, so there is nothing to load and nothing that belongs to somebody else. */

const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Straight up to 0.75, then a bend that ends at 0.98. It covers waves that are up to twice as loud. */
const ROUND = Float32Array.from({ length: 4097 }, (_, i) => {
  const loud = Math.abs(i / 2048 - 1) * 2;
  return Math.sign(i - 2048) * (loud < 0.75 ? loud : 0.75 + 0.23 * Math.tanh((loud - 0.75) / 0.23));
});

/** Where a mouth lets sound through, and how loud. */
const VOWELS = {
  ah: [[840, 1], [1220, 0.6], [2800, 0.3], [3700, 0.14]],
  oh: [[500, 1], [860, 0.55], [2700, 0.16], [3500, 0.08]],
  eh: [[570, 1], [1820, 0.5], [2600, 0.32], [3600, 0.16]],
  ee: [[320, 1], [2250, 0.55], [3000, 0.4], [3800, 0.2]],
  oo: [[340, 1], [900, 0.3], [2300, 0.1], [3300, 0.05]],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;
export type Vowel = keyof typeof VOWELS;

/** How loud the tune is, as the player plays it and as the band does. */
const LEAD = 1.25;
const HOOK = 1.6;

export interface Voice {
  volume?: number;
  pan?: number;
  /** Part that goes into the room, and into the echo. */
  room?: number;
  echo?: number;
}

export class Band {
  readonly out: GainNode;
  /** Everything that ducks under the kick. */
  readonly music: GainNode;
  readonly drums: GainNode;
  /** The tune, which is what the player turns. It is gone after a mistake. */
  readonly lead: GainNode;
  private readonly leadFilter: BiquadFilterNode;
  /** The same tune, as the band plays it. After a mistake it goes under for a moment. */
  readonly hook: GainNode;
  private readonly hookFilter: BiquadFilterNode;
  private readonly room: ConvolverNode;
  private readonly echo: DelayNode;
  private readonly noise: AudioBuffer;
  private readonly level: GainNode;
  /** An amplifier that is turned up too far. */
  private readonly dirt: GainNode;
  /** The music goes under water when it gets dangerous. The drums stay clear, because they are the clock. */
  private readonly water: BiquadFilterNode;
  private readonly curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(3.2 * (i / 512 - 1)) / Math.tanh(3.2));

  constructor(readonly ctx: BaseAudioContext, volume = 0.72) {
    const gain = (value: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 8, ratio: 8, attack: 0.004, release: 0.16 });
    // A kick can be through before the limiter has noticed it. What is still too loud after that gets round, not cut off.
    const round = new WaveShaperNode(ctx, { curve: ROUND });
    round.connect(ctx.destination);
    limiter.connect(gain(0.5, round));
    // Less mud, more air.
    const air = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 3200, gain: 7 });
    const mud = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 170, Q: 0.8, gain: -3.5 });
    air.connect(mud).connect(limiter);
    this.level = gain(1, air);
    this.out = gain(volume, this.level);
    this.drums = gain(1.5, this.out);
    this.water = this.filter({ type: 'lowpass', frequency: 18000, Q: 0.6 });
    this.water.connect(this.out);
    this.music = gain(0.8, this.water);
    const amp = new WaveShaperNode(ctx, { curve: this.curve, oversample: '2x' });
    amp.connect(gain(0.62, this.music));
    this.dirt = gain(1, amp);
    this.leadFilter = this.filter({ type: 'lowpass', frequency: 16000, Q: 0.4 });
    this.leadFilter.connect(this.out);
    this.lead = gain(LEAD, this.leadFilter);
    this.hookFilter = this.filter({ type: 'lowpass', frequency: 16000, Q: 0.4 });
    this.hookFilter.connect(this.music);
    this.hook = gain(HOOK, this.hookFilter);
    this.room = new ConvolverNode(ctx, { buffer: roomSound(ctx) });
    this.room.connect(gain(0.55, this.out));
    this.echo = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.35 });
    const back = gain(0.38, this.echo);
    const tone = this.filter({ type: 'lowpass', frequency: 3200 });
    this.echo.connect(tone);
    tone.connect(back);
    tone.connect(gain(0.6, this.out));
    this.noise = noiseSound(ctx);
  }

  /** Its knob is read once per block instead of for every sample. Nobody hears that, and it saves half of the work. */
  private filter(options: BiquadFilterOptions): BiquadFilterNode {
    const node = new BiquadFilterNode(this.ctx, options);
    for (const knob of [node.frequency, node.detune, node.Q, node.gain]) knob.automationRate = 'k-rate';
    return node;
  }

  setEcho(seconds: number, at = this.ctx.currentTime): void {
    this.echo.delayTime.setTargetAtTime(seconds, at, 0.02);
  }

  /** So that all songs are equally loud. */
  setLevel(level: number, at: number): void {
    this.level.gain.setTargetAtTime(level, at, 0.02);
  }

  setDanger(isOn: boolean): void {
    this.water.frequency.setTargetAtTime(isOn ? 900 : 18000, this.ctx.currentTime, 0.25);
  }

  /** The tune is only as good as the player. */
  setLead(isOn: boolean, at = this.ctx.currentTime): void {
    this.lead.gain.setTargetAtTime(isOn ? LEAD : 0.1, at, isOn ? 0.012 : 0.03);
    this.leadFilter.frequency.setTargetAtTime(isOn ? 16000 : 420, at, isOn ? 0.02 : 0.03);
    this.hook.gain.setTargetAtTime(HOOK * (isOn ? 1 : 0.6), at, 0.03);
    this.hookFilter.frequency.setTargetAtTime(isOn ? 16000 : 700, at, 0.04);
  }

  duck(at: number, depth = 0.5, length = 0.24): void {
    const { gain } = this.music;
    gain.setValueAtTime(0.8 * (1 - depth), at);
    gain.linearRampToValueAtTime(0.8, at + length);
  }

  private to(bus: AudioNode, { pan = 0, room = 0, echo = 0 }: Voice): AudioNode {
    const { ctx } = this;
    const entry = ctx.createGain();
    if (pan) {
      const panner = new StereoPannerNode(ctx, { pan });
      entry.connect(panner).connect(bus);
    } else entry.connect(bus);
    for (const [amount, target] of [[room, this.room], [echo, this.echo]] as const) {
      if (!amount) continue;
      const send = ctx.createGain();
      send.gain.value = amount;
      entry.connect(send).connect(target);
    }
    return entry;
  }

  private osc(type: OscillatorType, frequency: number, at: number, length: number, to: AudioNode, detune = 0): OscillatorNode {
    const node = new OscillatorNode(this.ctx, { type, frequency, detune });
    node.connect(to);
    node.start(at);
    node.stop(at + length);
    return node;
  }

  private envelope(at: number, attack: number, peak: number, length: number, to: AudioNode, hold = 0): GainNode {
    const node = this.ctx.createGain();
    node.gain.setValueAtTime(0, at);
    node.gain.linearRampToValueAtTime(peak, at + attack);
    if (hold) node.gain.setValueAtTime(peak, at + attack + hold);
    node.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + length);
    node.connect(to);
    return node;
  }

  private hiss(at: number, length: number, type: BiquadFilterType, frequency: number, q: number, peak: number, to: AudioNode, attack = 0.001): BiquadFilterNode {
    const source = new AudioBufferSourceNode(this.ctx, { buffer: this.noise, loop: true });
    const filter = this.filter({ type, frequency, Q: q });
    source.connect(filter).connect(this.envelope(at, attack, peak, length, to));
    source.start(at, (at * 7.3) % 1.5);
    source.stop(at + attack + length + 0.05);
    return filter;
  }

  // Drums

  kick(at: number, { volume = 1, room = 0 }: Voice = {}, low = 46): void {
    const to = this.to(this.drums, { room });
    const tone = this.osc('sine', 165, at, 0.5, this.envelope(at, 0.002, volume, 0.34, to));
    tone.frequency.setValueAtTime(165, at);
    tone.frequency.exponentialRampToValueAtTime(low, at + 0.075);
    this.hiss(at, 0.012, 'highpass', 2500, 0.5, 0.25 * volume, to);
  }

  clap(at: number, { volume = 0.5, room = 0.35, pan = 0 }: Voice = {}): void {
    const to = this.to(this.drums, { room, pan });
    for (const late of [0, 0.011, 0.022]) this.hiss(at + late, 0.02, 'bandpass', 1500, 0.9, volume * 0.8, to);
    this.hiss(at + 0.03, 0.16, 'bandpass', 1350, 0.7, volume, to);
  }

  snare(at: number, { volume = 0.5, room = 0.15, pan = 0 }: Voice = {}): void {
    const to = this.to(this.drums, { room, pan });
    this.hiss(at, 0.15, 'highpass', 1800, 0.5, volume * 0.7, to);
    this.osc('triangle', 190, at, 0.2, this.envelope(at, 0.001, volume * 0.7, 0.1, to)).frequency.exponentialRampToValueAtTime(130, at + 0.08);
  }

  hat(at: number, { volume = 0.2, pan = 0.2 }: Voice = {}, length = 0.035): void {
    this.hiss(at, length, 'highpass', 8200, 0.6, volume, this.to(this.drums, { pan }));
  }

  shaker(at: number, { volume = 0.12, pan = -0.3 }: Voice = {}): void {
    this.hiss(at, 0.06, 'bandpass', 6200, 0.8, volume, this.to(this.drums, { pan }), 0.018);
  }

  rim(at: number, { volume = 0.3, pan = -0.25, room = 0.2, echo = 0 }: Voice = {}): void {
    const to = this.to(this.drums, { pan, room, echo });
    this.osc('triangle', 1720, at, 0.06, this.envelope(at, 0.001, volume, 0.035, to));
    this.osc('square', 820, at, 0.06, this.envelope(at, 0.001, volume * 0.35, 0.02, to));
  }

  tom(at: number, pitch: number, { volume = 0.5, pan = 0, room = 0.25 }: Voice = {}): void {
    const to = this.to(this.drums, { pan, room });
    const tone = this.osc('sine', pitch * 1.7, at, 0.6, this.envelope(at, 0.002, volume, 0.42, to));
    tone.frequency.setValueAtTime(pitch * 1.7, at);
    tone.frequency.exponentialRampToValueAtTime(pitch, at + 0.09);
  }

  conga(at: number, pitch: number, { volume = 0.28, pan = 0.35, room = 0.1 }: Voice = {}): void {
    const to = this.to(this.drums, { pan, room });
    const tone = this.osc('sine', pitch * 1.25, at, 0.3, this.envelope(at, 0.001, volume, 0.17, to));
    tone.frequency.setValueAtTime(pitch * 1.25, at);
    tone.frequency.exponentialRampToValueAtTime(pitch, at + 0.03);
  }

  /** The room rings on and is cut off all at once. */
  gated(at: number, { volume = 0.4, pan = 0 }: Voice = {}): void {
    const to = this.to(this.drums, { pan });
    this.snare(at, { volume: volume * 0.9, room: 0 });
    const source = new AudioBufferSourceNode(this.ctx, { buffer: this.noise, loop: true });
    const [low, high] = [this.filter({ type: 'highpass', frequency: 520 }), this.filter({ type: 'lowpass', frequency: 5200 })];
    source.connect(low).connect(high).connect(this.envelope(at, 0.004, volume * 0.55, 0.025, to, 0.17));
    source.start(at, (at * 5.1) % 1.5);
    source.stop(at + 0.26);
  }

  crash(at: number, { volume = 0.2, pan = -0.2 }: Voice = {}): void {
    const to = this.to(this.drums, { pan, room: 0.3 });
    this.hiss(at, 1.7, 'highpass', 5600, 0.4, volume, to);
    this.hiss(at, 0.5, 'bandpass', 3900, 1.2, volume * 0.5, to);
  }

  /** The two tones of a drum machine's cowbell, tuned to a note and its fifth. */
  cowbell(at: number, note: number, { volume = 0.25, room = 0.15, echo = 0.1, pan = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const filter = this.filter({ type: 'bandpass', frequency: frequency * 2.1, Q: 0.7 });
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(volume * 0.42, at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    filter.connect(gain).connect(this.to(bus, { room, echo, pan }));
    for (const [times, loud] of [[1, 1], [1.5, 0.55]] as const) {
      const part = this.ctx.createGain();
      part.gain.value = loud;
      part.connect(filter);
      this.osc('square', frequency * times, at, 0.45, part);
    }
  }

  /** A tuned drum between a bass and a wooden block. */
  log(at: number, note: number, { volume = 0.4, room = 0.08, pan = 0, echo = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const to = this.to(bus, { room, pan, echo });
    const long = Math.min(0.55, 0.22 + 22 / frequency);
    const amp = new WaveShaperNode(this.ctx, { curve: this.curve });
    amp.connect(this.envelope(at, 0.003, volume, long, to));
    const push = this.ctx.createGain();
    push.gain.value = 0.55;
    push.connect(amp);
    const tone = this.osc('sine', frequency, at, long + 0.05, push);
    tone.frequency.setValueAtTime(frequency * 2.3, at);
    tone.frequency.exponentialRampToValueAtTime(frequency, at + 0.04);
    this.osc('triangle', frequency * 2, at, 0.12, this.envelope(at, 0.001, volume * 0.3, 0.09, to));
    this.hiss(at, 0.012, 'bandpass', 1900, 1.2, volume * 0.4, to);
  }

  /** Two fingers. */
  snap(at: number, { volume = 0.3, pan = 0, room = 0.35 }: Voice = {}): void {
    const to = this.to(this.drums, { pan, room });
    this.hiss(at, 0.012, 'bandpass', 2900, 2, volume * 0.8, to);
    this.hiss(at + 0.009, 0.075, 'bandpass', 1950, 3.2, volume * 1.5, to);
  }

  /** A drop that falls into water: its tone runs up while it fades. */
  drop(at: number, note: number, { volume = 0.2, pan = 0, room = 0.3, echo = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const tone = this.osc('sine', frequency * 0.55, at, 0.16, this.envelope(at, 0.004, volume, 0.1, this.to(bus, { pan, room, echo })));
    tone.frequency.setValueAtTime(frequency * 0.55, at);
    tone.frequency.exponentialRampToValueAtTime(frequency * 1.5, at + 0.09);
  }

  /** Friends in the back of the room. */
  hey(at: number, { volume = 0.2, room = 0.45, pan = 0 }: Voice = {}, note = 62): void {
    const to = this.to(this.drums, { room, pan });
    for (const [up, side, late] of [[0, -0.5, 0], [4, 0.5, 0.011], [7, 0.1, 0.006], [-5, -0.15, 0.015]] as const) {
      this.chop(at + late, note + up, 0.12, { volume: volume * 0.5, room: 0, echo: 0, pan: side }, ['eh', 'ee'], 1, to, 4);
    }
    this.hiss(at, 0.09, 'bandpass', 1900, 0.8, volume * 0.5, to, 0.01);
  }

  // Low notes

  /** A bass string that is slapped with the thumb. */
  slap(at: number, note: number, length: number, { volume = 0.4 }: Voice = {}, bright = 1500): void {
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 3.5 });
    filter.frequency.setValueAtTime(bright * 1.7, at);
    filter.frequency.exponentialRampToValueAtTime(bright * 0.22, at + 0.13);
    filter.connect(this.envelope(at, 0.003, volume, 0.05, this.music, Math.max(0.01, length - 0.05)));
    this.osc('sawtooth', hertz(note), at, length + 0.12, filter);
    this.osc('square', hertz(note), at, length + 0.12, filter, 5);
    this.osc('sine', hertz(note), at, length + 0.12, this.envelope(at, 0.004, volume * 0.95, 0.05, this.music, Math.max(0.01, length - 0.05)));
    this.hiss(at, 0.012, 'bandpass', 2700, 1.4, volume * 0.35, this.music);
  }

  /** A bass that bounces like a ball. */
  donk(at: number, note: number, length: number, { volume = 0.4 }: Voice = {}): void {
    const frequency = hertz(note);
    const tone = this.osc('sine', frequency, at, length + 0.2, this.envelope(at, 0.002, volume, 0.12, this.music, length * 0.6));
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(frequency * 5, at);
    depth.gain.exponentialRampToValueAtTime(frequency * 0.3, at + 0.09);
    depth.connect(tone.frequency);
    this.osc('sine', frequency * 2, at, length + 0.2, depth);
  }

  /** The bass of a small organ. */
  organ(at: number, note: number, length: number, { volume = 0.36, pan = 0, room = 0.05 }: Voice = {}, bus: AudioNode = this.music): void {
    const to = this.envelope(at, 0.004, volume, 0.05, this.to(bus, { pan, room }), Math.max(0.01, length - 0.04));
    for (const [times, loud] of [[1, 1], [2, 0.5], [3, 0.26], [4, 0.1]] as const) {
      const part = this.ctx.createGain();
      part.gain.value = loud;
      part.connect(to);
      this.osc('sine', hertz(note) * times, at, length + 0.1, part);
    }
    this.hiss(at, 0.008, 'bandpass', 1500, 1, volume * 0.3, to);
  }

  /** A long, dirty kick drum with a pitch. */
  boom(at: number, note: number, length: number, volume = 0.6): void {
    const tone = this.osc('sine', hertz(note), at, length + 0.2, this.envelope(at, 0.004, volume, 0.09, this.dirt, Math.max(0.01, length - 0.08)));
    tone.frequency.setValueAtTime(hertz(note + 17), at);
    tone.frequency.exponentialRampToValueAtTime(hertz(note), at + 0.05);
  }

  bass(at: number, note: number, length: number, { volume = 0.5 }: Voice = {}, bright = 700, q = 5): void {
    const filter = this.filter({ type: 'lowpass', frequency: bright * 0.4, Q: q });
    filter.frequency.setValueAtTime(bright * 1.6, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(90, bright * 0.35), at + Math.min(0.28, length));
    filter.connect(this.envelope(at, 0.005, volume, 0.06, this.music, Math.max(0.01, length - 0.06)));
    this.osc('sawtooth', hertz(note), at, length + 0.15, filter);
    this.osc('square', hertz(note), at, length + 0.15, filter, -7);
    this.osc('sine', hertz(note), at, length + 0.15, this.envelope(at, 0.005, volume * 0.8, 0.06, this.music, Math.max(0.01, length - 0.06)));
  }

  sub(at: number, note: number, length: number, volume = 0.5): void {
    this.osc('sine', hertz(note), at, length + 0.3, this.envelope(at, 0.02, volume, 0.16, this.music, Math.max(0.01, length - 0.1)));
  }

  // Chords

  pad(at: number, notes: number[], length: number, { volume = 0.12, room = 0.5 }: Voice = {}, bright = 900, attack = 0.35, bus: AudioNode = this.music): void {
    const { ctx } = this;
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 0.7 });
    filter.frequency.setValueAtTime(bright * 0.55, at);
    filter.frequency.linearRampToValueAtTime(bright, at + length * 0.6);
    const gain = this.envelope(at, Math.min(attack, length * 0.5), volume, 0.5, this.to(bus, { room }), Math.max(0.01, length - attack));
    filter.connect(gain);
    for (const [i, note] of notes.entries()) {
      for (const detune of [-9, 7]) {
        const panner = new StereoPannerNode(ctx, { pan: (detune > 0 ? 0.6 : -0.6) * (i % 2 ? 1 : 0.6) });
        panner.connect(filter);
        this.osc('sawtooth', hertz(note), at, length + 0.7, panner, detune);
      }
    }
  }

  stab(at: number, notes: number[], length: number, { volume = 0.12, room = 0.25, echo = 0, pan = 0 }: Voice = {}, bright = 2400): void {
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 1.2 });
    filter.frequency.setValueAtTime(bright, at);
    filter.frequency.exponentialRampToValueAtTime(bright * 0.25, at + length + 0.12);
    filter.connect(this.envelope(at, 0.004, volume, 0.12, this.to(this.music, { room, echo, pan }), length));
    for (const note of notes) for (const detune of [-11, 0, 11]) this.osc('sawtooth', hertz(note), at, length + 0.3, filter, detune);
  }

  /** An electric piano. */
  keys(at: number, notes: number[], length: number, { volume = 0.16, room = 0.2, pan = 0, echo = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const to = this.to(bus, { room, pan, echo });
    notes.forEach((note, i) => {
      const frequency = hertz(note);
      const start = at + i * 0.006;
      const gain = this.envelope(start, 0.004, volume, Math.max(0.3, length * 1.4), to, length * 0.2);
      const tone = this.osc('sine', frequency, start, length * 2 + 0.6, gain);
      const body = this.ctx.createGain();
      body.gain.setValueAtTime(frequency * 1.1, start);
      body.gain.exponentialRampToValueAtTime(frequency * 0.12, start + 0.5);
      body.connect(tone.frequency);
      this.osc('sine', frequency, start, length * 2 + 0.6, body);
      this.osc('sine', frequency * 7, start, 0.2, this.envelope(start, 0.002, volume * 0.14, 0.12, to));
    });
  }

  /** Many saws side by side. The pattern opens and closes them in sixteenths. */
  wide(at: number, notes: number[], long: number, pattern: string, { volume = 0.03, room = 0.3 }: Voice = {}, bright = 3000, bus: AudioNode = this.music): void {
    const { ctx } = this;
    const length = pattern.length * long;
    const gate = ctx.createGain();
    gate.gain.setValueAtTime(0, at);
    [...pattern].forEach((sign, i) => {
      const from = at + i * long;
      if (sign === 'x') {
        gate.gain.setValueAtTime(i && pattern[i - 1] !== '.' ? volume * 0.35 : 0, from);
        gate.gain.linearRampToValueAtTime(volume, from + 0.008);
      }
      const isLast = pattern[i + 1] !== '-';
      if (sign !== '.' && isLast) {
        gate.gain.setValueAtTime(volume, from + long * 0.72);
        gate.gain.linearRampToValueAtTime(pattern[i + 1] === 'x' ? volume * 0.35 : 0, from + long * 0.96);
      }
    });
    gate.connect(this.to(bus, { room }));
    const [low, high] = [this.filter({ type: 'highpass', frequency: 190, Q: 0.4 }), this.filter({ type: 'lowpass', frequency: bright, Q: 0.8 })];
    high.frequency.setValueAtTime(bright * 0.6, at);
    high.frequency.linearRampToValueAtTime(bright, at + length);
    high.connect(low).connect(gate);
    for (const pan of [-0.75, 0.75]) {
      const panner = new StereoPannerNode(ctx, { pan });
      panner.connect(high);
      for (const note of notes) for (const detune of pan < 0 ? [-15, 4] : [-5, 14]) this.osc('sawtooth', hertz(note), at, length + 0.1, panner, detune);
    }
  }

  // Tunes

  /** A lead with a little glide and a waver at the end. */
  glide(at: number, note: number, length: number, { volume = 0.16, room = 0.35, echo = 0.3, pan = 0 }: Voice = {}, bright = 3600, bus: AudioNode = this.music, from = note): void {
    const { ctx } = this;
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 1.5 });
    filter.frequency.setValueAtTime(bright, at);
    filter.frequency.exponentialRampToValueAtTime(bright * 0.4, at + length + 0.2);
    filter.connect(this.envelope(at, 0.006, volume, 0.22, this.to(bus, { room, echo, pan }), length));
    const waver = ctx.createGain();
    waver.gain.setValueAtTime(0, at + length * 0.4);
    waver.gain.linearRampToValueAtTime(14, at + length + 0.1);
    this.osc('sine', 5.6, at, length + 0.4, waver);
    for (const [type, down, detune, loud] of [['sawtooth', 0, -7, 1], ['sawtooth', 0, 7, 1], ['square', 12, 0, 0.4]] as const) {
      const part = ctx.createGain();
      part.gain.value = loud * 0.6;
      part.connect(filter);
      const tone = this.osc(type, hertz(note - down), at, length + 0.3, part, detune);
      tone.frequency.setValueAtTime(hertz(from - down), at);
      tone.frequency.exponentialRampToValueAtTime(hertz(note - down), at + 0.045);
      waver.connect(tone.detune);
    }
  }

  /** A saw through a filter that whistles while it closes. */
  acid(at: number, note: number, length: number, { volume = 0.16, room = 0.12, echo = 0.2, pan = 0 }: Voice = {}, bright = 2400, bus: AudioNode = this.music, from = note): void {
    const { ctx } = this;
    const frequency = hertz(note);
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 17 });
    filter.frequency.setValueAtTime(Math.max(bright, frequency * 1.5), at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, frequency * 0.9), at + Math.max(0.12, length));
    const push = ctx.createGain();
    push.gain.value = 0.5;
    const amp = new WaveShaperNode(ctx, { curve: this.curve });
    filter.connect(push).connect(amp).connect(this.envelope(at, 0.003, volume, 0.05, this.to(bus, { room, echo, pan }), length));
    const tone = this.osc('sawtooth', frequency, at, length + 0.1, filter);
    tone.frequency.setValueAtTime(hertz(from), at);
    tone.frequency.exponentialRampToValueAtTime(frequency, at + 0.035);
  }

  /** A single syllable, cut from a song that doesn't exist. The mouth moves from one vowel to another. */
  chop(at: number, note: number, length: number, { volume = 0.3, room = 0.25, echo = 0.2, pan = 0 }: Voice = {}, [first, last]: [Vowel, Vowel] = ['ah', 'oh'], small = 1, bus: AudioNode = this.music, scoop = -2.5): void {
    const { ctx } = this;
    const to = this.envelope(at, 0.008, volume, 0.09, this.to(bus, { room, echo, pan }), length);
    const throat = ctx.createGain();
    VOWELS[first].forEach(([frequency, loud], i) => {
      const [goal, power] = VOWELS[last][i];
      const shape = this.filter({ type: 'bandpass', frequency: frequency * small, Q: 6 + i });
      shape.frequency.setValueAtTime(frequency * small, at + length * 0.2);
      shape.frequency.linearRampToValueAtTime(goal * small, at + length);
      const part = ctx.createGain();
      part.gain.setValueAtTime(loud * 2.6, at);
      part.gain.linearRampToValueAtTime(power * 2.6, at + length);
      throat.connect(shape).connect(part).connect(to);
    });
    const waver = ctx.createGain();
    waver.gain.setValueAtTime(0, at + length * 0.4);
    waver.gain.linearRampToValueAtTime(22, at + length + 0.05);
    this.osc('sine', 5.7, at, length + 0.15, waver);
    for (const [type, detune] of [['sawtooth', -6], ['sawtooth', 7]] as const) {
      const tone = this.osc(type, hertz(note), at, length + 0.15, throat, detune);
      tone.frequency.setValueAtTime(hertz(note + scoop), at);
      tone.frequency.exponentialRampToValueAtTime(hertz(note), at + 0.05);
      waver.connect(tone.detune);
    }
    // The body of the note, and a little breath.
    const body = this.osc('sine', hertz(note), at, length + 0.15, this.envelope(at, 0.01, 0.42, 0.09, to, length));
    body.frequency.setValueAtTime(hertz(note + scoop), at);
    body.frequency.exponentialRampToValueAtTime(hertz(note), at + 0.05);
    this.hiss(at, 0.03, 'bandpass', 5200, 0.8, 0.22, to);
  }

  /** Somebody whistles. */
  whistle(at: number, note: number, length: number, { volume = 0.2, room = 0.35, echo = 0.25, pan = 0 }: Voice = {}, bus: AudioNode = this.music, from = note): void {
    const to = this.envelope(at, 0.022, volume, 0.08, this.to(bus, { room, echo, pan }), length);
    const waver = this.ctx.createGain();
    waver.gain.setValueAtTime(0, at + 0.08);
    waver.gain.linearRampToValueAtTime(26, at + length + 0.05);
    this.osc('sine', 5.4, at, length + 0.15, waver);
    const tone = this.osc('sine', hertz(note), at, length + 0.15, to);
    tone.frequency.setValueAtTime(hertz(from), at);
    tone.frequency.exponentialRampToValueAtTime(hertz(note), at + 0.045);
    waver.connect(tone.detune);
    this.hiss(at, length, 'bandpass', hertz(note), 14, 0.5, to, 0.02);
  }

  /** Wooden bars. */
  mallet(at: number, note: number, { volume = 0.3, room = 0.25, echo = 0.12, pan = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const to = this.to(bus, { room, echo, pan });
    this.osc('sine', frequency, at, 0.6, this.envelope(at, 0.002, volume, 0.42, to));
    this.osc('sine', frequency * 3.94, at, 0.2, this.envelope(at, 0.001, volume * 0.3, 0.09, to));
    this.osc('sine', frequency * 9.3, at, 0.08, this.envelope(at, 0.001, volume * 0.12, 0.03, to));
    this.hiss(at, 0.009, 'bandpass', 2100, 1.2, volume * 0.4, to);
  }

  /** Muted strings of a guitar, brushed once. */
  brush(at: number, notes: number[], length: number, { volume = 0.08, room = 0.12, pan = 0.3, echo = 0 }: Voice = {}): void {
    const high = this.filter({ type: 'highpass', frequency: 700, Q: 0.6 });
    const shape = this.filter({ type: 'bandpass', frequency: 2300, Q: 0.9 });
    shape.frequency.setValueAtTime(3400, at);
    shape.frequency.exponentialRampToValueAtTime(1300, at + length + 0.05);
    high.connect(shape).connect(this.envelope(at, 0.002, volume, 0.05, this.to(this.music, { room, pan, echo }), length));
    notes.forEach((note, i) => this.osc('sawtooth', hertz(note + 12), at + i * 0.004, length + 0.1, high, i % 2 ? 6 : -6));
    this.hiss(at, 0.012, 'highpass', 3000, 0.7, volume * 0.8, high);
  }

  /** Trumpets out of a box. */
  brass(at: number, notes: number[], length: number, { volume = 0.07, room = 0.25, echo = 0, pan = 0 }: Voice = {}, bright = 3600): void {
    const filter = this.filter({ type: 'lowpass', frequency: 500, Q: 1.4 });
    filter.frequency.setValueAtTime(420, at);
    filter.frequency.exponentialRampToValueAtTime(bright, at + 0.035);
    filter.frequency.exponentialRampToValueAtTime(bright * 0.35, at + length + 0.1);
    filter.connect(this.envelope(at, 0.008, volume, 0.08, this.to(this.music, { room, echo, pan }), length));
    for (const note of notes) for (const detune of [-8, 9]) this.osc('sawtooth', hertz(note), at, length + 0.15, filter, detune);
  }

  /** Something like a voice: a buzz through the shape of a mouth. */
  sing(at: number, note: number, length: number, { volume = 0.3, room = 0.35, echo = 0.25, pan = 0 }: Voice = {}, vowel: keyof typeof VOWELS = 'ah', bus: AudioNode = this.music): void {
    const { ctx } = this;
    const gain = this.envelope(at, 0.012, volume, 0.1, this.to(bus, { room, echo, pan }), length);
    const throat = ctx.createGain();
    for (const [frequency, loud] of VOWELS[vowel]) {
      const shape = this.filter({ type: 'bandpass', frequency, Q: 5.5 });
      const part = ctx.createGain();
      part.gain.value = loud * 2.2;
      throat.connect(shape).connect(part).connect(gain);
    }
    const waver = ctx.createGain();
    waver.gain.value = 11;
    this.osc('sine', 5.8, at, length + 0.2, waver);
    for (const detune of [-8, 8]) {
      const tone = this.osc('sawtooth', hertz(note), at, length + 0.2, throat, detune);
      tone.frequency.setValueAtTime(hertz(note - 2), at);
      tone.frequency.exponentialRampToValueAtTime(hertz(note), at + 0.05);
      waver.connect(tone.detune);
    }
    this.osc('sine', hertz(note), at, length + 0.2, this.envelope(at, 0.01, volume * 0.35, 0.1, gain, length));
  }

  pluck(at: number, note: number, length: number, { volume = 0.2, room = 0.2, echo = 0.25, pan = 0 }: Voice = {}, bright = 3200, bus: AudioNode = this.music): void {
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 3 });
    filter.frequency.setValueAtTime(bright, at);
    filter.frequency.exponentialRampToValueAtTime(bright * 0.14, at + length + 0.08);
    filter.connect(this.envelope(at, 0.003, volume, length + 0.1, this.to(bus, { room, echo, pan })));
    this.osc('sawtooth', hertz(note), at, length + 0.2, filter, -6);
    this.osc('square', hertz(note), at, length + 0.2, filter, 6);
  }

  bell(at: number, note: number, length: number, { volume = 0.18, room = 0.6, echo = 0.2, pan = 0 }: Voice = {}, ratio = 3.5, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const to = this.to(bus, { room, echo, pan });
    const tone = this.osc('sine', frequency, at, length + 0.2, this.envelope(at, 0.002, volume, length, to));
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(frequency * 2.2, at);
    depth.gain.exponentialRampToValueAtTime(frequency * 0.05, at + length * 0.6);
    depth.connect(tone.frequency);
    this.osc('sine', frequency * ratio, at, length + 0.2, depth);
    this.osc('sine', frequency * 2, at, length, this.envelope(at, 0.002, volume * 0.3, length * 0.5, to));
  }

  /** A thumb piano. */
  kalimba(at: number, note: number, { volume = 0.3, room = 0.35, echo = 0.18, pan = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const to = this.to(bus, { room, echo, pan });
    this.osc('sine', frequency, at, 1.4, this.envelope(at, 0.003, volume, 0.95, to));
    this.osc('triangle', frequency * 2, at, 0.6, this.envelope(at, 0.002, volume * 0.16, 0.3, to));
    this.osc('sine', frequency * 5.4, at, 0.2, this.envelope(at, 0.001, volume * 0.25, 0.09, to));
    this.hiss(at, 0.015, 'bandpass', 2600, 1.5, volume * 0.35, to);
  }

  /** Metal bars that waver a little. */
  vibes(at: number, note: number, length: number, { volume = 0.2, room = 0.4, echo = 0.15, pan = 0 }: Voice = {}, bus: AudioNode = this.music): void {
    const frequency = hertz(note);
    const waver = this.ctx.createGain();
    waver.gain.value = 1;
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(0.22, at + 0.4);
    depth.connect(waver.gain);
    this.osc('sine', 5.2, at, length + 0.9, depth);
    waver.connect(this.to(bus, { room, echo, pan }));
    this.osc('sine', frequency, at, length + 0.9, this.envelope(at, 0.004, volume, length + 0.7, waver));
    this.osc('sine', frequency * 4, at, 0.7, this.envelope(at, 0.002, volume * 0.22, 0.45, waver));
    this.osc('sine', frequency * 10, at, 0.1, this.envelope(at, 0.001, volume * 0.07, 0.05, waver));
  }

  /** Many bows at once. */
  strings(at: number, notes: number[], length: number, { volume = 0.05, room = 0.7 }: Voice = {}, bright = 2200, attack = 0.5, bus: AudioNode = this.music): void {
    const { ctx } = this;
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 0.4 });
    const soft = this.filter({ type: 'highpass', frequency: 160, Q: 0.4 });
    filter.connect(soft).connect(this.envelope(at, Math.min(attack, length * 0.6), volume, 0.7, this.to(bus, { room }), Math.max(0.01, length - attack)));
    notes.forEach((note, i) => {
      for (const [detune, pan] of [[-7, -0.5], [5, 0.5]] as const) {
        const panner = new StereoPannerNode(ctx, { pan: pan * (i % 2 ? 0.5 : 1) });
        panner.connect(filter);
        const bow = this.osc('sawtooth', hertz(note), at, length + 0.8, panner, detune);
        const wide = ctx.createGain();
        wide.gain.setValueAtTime(0, at);
        wide.gain.linearRampToValueAtTime(7, at + Math.min(1, length * 0.6));
        wide.connect(bow.detune);
        this.osc('sine', 5.1 + i * 0.23 + (detune > 0 ? 0.3 : 0), at, length + 0.8, wide);
      }
    });
  }

  /** Two low saws that rub against each other. */
  reese(at: number, note: number, length: number, volume = 0.3, bright = 420): void {
    const filter = this.filter({ type: 'lowpass', frequency: bright, Q: 1 });
    filter.connect(this.envelope(at, 0.02, volume, 0.08, this.music, Math.max(0.01, length - 0.1)));
    for (const detune of [-14, 13]) this.osc('sawtooth', hertz(note), at, length + 0.2, filter, detune);
    this.osc('sine', hertz(note), at, length + 0.2, this.envelope(at, 0.01, volume * 1.1, 0.08, this.music, Math.max(0.01, length - 0.1)));
  }

  ride(at: number, { volume = 0.1, pan = 0.3 }: Voice = {}): void {
    const to = this.to(this.drums, { pan, room: 0.1 });
    this.hiss(at, 0.28, 'highpass', 6800, 0.8, volume * 0.6, to);
    for (const [frequency, loud] of [[3140, 0.1], [4270, 0.08], [5390, 0.05]] as const) this.osc('square', frequency, at, 0.3, this.envelope(at, 0.001, volume * loud, 0.2, to));
  }

  // Moments

  rise(at: number, length: number, volume = 0.14): void {
    const filter = this.hiss(at, 0.05, 'bandpass', 400, 1.4, volume, this.to(this.out, { room: 0.3 }), length);
    filter.frequency.setValueAtTime(350, at);
    filter.frequency.exponentialRampToValueAtTime(7500, at + length);
  }

  impact(at: number, volume = 0.72): void {
    const to = this.to(this.out, { room: 0.7 });
    const tone = this.osc('sine', 90, at, 1.8, this.envelope(at, 0.003, volume, 1.5, to));
    tone.frequency.setValueAtTime(95, at);
    tone.frequency.exponentialRampToValueAtTime(31, at + 0.6);
    this.hiss(at, 1.3, 'lowpass', 2600, 0.4, volume * 0.35, to).frequency.exponentialRampToValueAtTime(180, at + 1.1);
  }

  /** Counts down to the first turn after an island. */
  tick(at: number, isLast: boolean): void {
    this.osc('triangle', isLast ? 1318.5 : 987.8, at, 0.1, this.envelope(at, 0.001, 0.2, 0.07, this.to(this.out, { room: 0.1 })));
  }

  /** A mistake. */
  dull(at: number): void {
    const tone = this.osc('sine', 150, at, 0.3, this.envelope(at, 0.003, 0.34, 0.2, this.out));
    tone.frequency.exponentialRampToValueAtTime(74, at + 0.16);
  }

  crackle(at: number, length: number, volume = 0.05): void {
    const to = this.to(this.out, {});
    for (let i = 0; i < length * 9; i++) this.hiss(at + Math.random() * length, 0.004, 'bandpass', 1500 + Math.random() * 4500, 2, volume * (0.4 + Math.random()), to);
  }

  /** The record is stopped by hand. */
  stop(at: number, notes: number[]): void {
    const filter = this.filter({ type: 'lowpass', frequency: 3000 });
    filter.frequency.exponentialRampToValueAtTime(140, at + 1);
    filter.connect(this.envelope(at, 0.003, 0.13, 0.95, this.out, 0.1));
    for (const note of notes) {
      const tone = this.osc('sawtooth', hertz(note), at, 1.2, filter);
      tone.detune.setValueAtTime(0, at);
      tone.detune.linearRampToValueAtTime(-4200, at + 1.1);
    }
  }
}

function roomSound(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 2.1);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let soft = 0;
    for (let i = 0; i < length; i++) {
      const part = i / length;
      const dark = 0.25 + 0.6 * part;
      soft = soft * dark + (Math.random() * 2 - 1) * (1 - dark);
      data[i] = soft * (1 - part) ** 2.6 * Math.min(1, i / 180);
    }
  }
  return buffer;
}

function noiseSound(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
