import type { Hop, Leg } from '../game/hop';
import { Band } from './band';
import { fitOf, passagesOf, type Passage, type Section } from './score';
import { TRACKS, type Track } from './tracks';
import { pitchAt } from './tunes';

/** Seconds that are planned ahead, because timers are not exact. */
const AHEAD = 0.14;
/** Wireless headphones are late. What takes even longer can't be made up for. */
const MOST_LATENCY = 0.35;
/** With so many right turns in a row, the whole band plays. */
const FULL_STREAK = 30;
const DANGER = 3;
const STEPS = 16;
/** The last turns of a solve are played a whole tone higher. */
const LIFT = 2;
/** So many songs have to come before one is played again. */
const MEMORY = 3;
/** What was played lately, also in the runs before. */
const played: Track[] = [];
const LOUDNESS: Record<Section, number> = { home: 0, intro: 0, quiet: 0, groove: 1, drop: 2, last: 2 };
/** The clocks of the page and of the speakers are read one after the other, so single readings jump a little. */
const CALM = 0.06;
const JUMP = 0.03;

/** Plays the song to a run: it follows the islands, and the tune in it is what the player turns. */
export class Music {
  private readonly band: Band;
  private passages: Passage[] = [];
  private version = -1;
  /** The first beat of the game that isn't planned yet. */
  private planned = 0;
  private tuned = -Infinity;
  private zero: number | null = null;
  private energy = 0;
  private before = 72;
  private passage: Passage | null = null;
  private loudness = 0;
  /** The song of each round. */
  private readonly songs = new Map<number, { track: Track; stretch: 1 | 2 }>();
  private wantsOther = false;
  /** The name of the song that is played right now. */
  song: string | null = null;

  constructor(readonly ctx: BaseAudioContext, private readonly tracks = TRACKS) {
    this.band = new Band(ctx);
  }

  /** Seconds until a sound can be heard. It is sent that much earlier, so that it fits to the picture. */
  private get latency(): number {
    return Math.min(MOST_LATENCY, (this.ctx as AudioContext).outputLatency || 0);
  }
  /** So far ahead, nothing may change any more. */
  get ahead(): number {
    return AHEAD + this.latency;
  }

  /** Every solve has another song. The first one of a run is always a new one, too. */
  private songOf(round: number, legs: Leg[]): { track: Track; stretch: 1 | 2 } {
    const known = this.songs.get(round);
    if (known) return known;
    const index = legs.find((leg) => leg.round === round)?.index ?? 0;
    const fits = this.tracks.map((track) => ({ track, ...fitOf(track.range, index) }));
    const fresh = fits.filter(({ track }) => !played.includes(track));
    const right = fresh.filter(({ far }) => !far);
    const others = fits.filter(({ track }) => track !== played.at(-1)).sort((a, b) => a.far - b.far);
    const { track, stretch } = right[Math.floor(Math.random() * right.length)] ?? others[0] ?? fits[0];
    played.push(track);
    if (played.length > MEMORY) played.shift();
    this.songs.set(round, { track, stretch });
    return { track, stretch };
  }

  /** The player would like to hear something else. It begins with the next bar. */
  skip(): void {
    this.wantsOther = true;
  }

  /** Seconds of the speakers' clock at which the run began. */
  private zeroOf(time: number): number {
    const seen = this.ctx.currentTime - time - this.latency;
    if (this.zero === null || Math.abs(seen - this.zero) > JUMP) this.zero = seen;
    else this.zero += (seen - this.zero) * CALM;
    return this.zero;
  }

  /** Plans everything that has to sound soon. */
  update(hop: Hop, now = performance.now()): void {
    if (hop.phase !== 'play' || hop.isPaused) return;
    const { tempo } = hop;
    const time = hop.time(now);
    const zero = this.zeroOf(time);
    if (hop.version !== this.version) {
      this.version = hop.version;
      this.passages = passagesOf(hop);
    }
    const from = tempo.beatOf(time);
    const until = tempo.beatOf(time + this.ahead);
    // After a moment without music, it goes on from here and doesn't catch up.
    if (this.planned < from - 0.5) this.planned = Math.ceil(from * 4) / 4;
    this.energy += (Math.min(1, hop.streak / FULL_STREAK) - this.energy) * 0.02;
    const when = (beat: number) => Math.max(this.ctx.currentTime, zero + tempo.timeOf(beat));

    while (this.planned < until) {
      const passage = this.passages.find(({ to }) => to > this.planned + 1e-6);
      if (!passage || passage.from > this.planned + 1e-6) {
        // Nobody knows yet how it goes on.
        this.planned += 0.25;
        continue;
      }
      let { stretch } = this.songOf(passage.round, hop.legs);
      if (this.wantsOther && passage.section !== 'home' && Math.abs((this.planned - passage.from) % (4 * stretch)) < 0.01) {
        this.wantsOther = false;
        this.songs.delete(passage.round);
        this.passage = null;
        ({ stretch } = this.songOf(passage.round, hop.legs));
      }
      const at = Math.round(((this.planned - passage.from) / stretch) * 4);
      const next = Math.min(passage.from + ((at + 1) * stretch) / 4, passage.to);
      if (passage.section !== 'home') this.step(hop, passage, at, stretch, when(this.planned), (tempo.timeOf(this.planned + stretch / 4) - tempo.timeOf(this.planned)));
      this.planned = next;
    }
    for (const leg of hop.legs) {
      for (let row = 3; row > 0; row--) {
        const beat = leg.start - row;
        if (beat > this.tuned && beat >= from && beat < until) this.band.tick(when(beat), row === 1);
      }
    }
    for (const [tile, leg] of hop.tilesFrom(Math.max(this.tuned, from) + 1e-6)) {
      if (tile.beat >= until) break;
      const passage = this.passages.find(({ from: start, to }) => tile.beat >= start - 1e-6 && tile.beat < to);
      if (!passage || tile.grade) continue;
      const { track, stretch } = this.songOf(leg.round, hop.legs);
      const pitch = pitchAt(track.melody, passage.bars * 4 + (tile.beat - passage.from) / stretch) + liftOf(passage);
      const pan = tile.face === 'R' ? 0.2 : tile.face === 'L' ? -0.2 : 0;
      track.tune(this.band, { at: when(tile.beat), long: (15 * stretch) / tempo.bpmAt(tile.beat), pitch, before: this.before, energy: this.energy, pan, isBack: tile.way === 3 });
      this.before = pitch;
    }
    this.tuned = Math.max(this.tuned, until - 1e-6);
  }

  private step(hop: Hop, passage: Passage, at: number, stretch: 1 | 2, when: number, long: number): void {
    const { section, part, to, round } = passage;
    if (section === 'home') return;
    const { track } = this.songOf(round, hop.legs);
    const step = at % STEPS;
    if (passage.from !== this.passage?.from || section !== this.passage.section) {
      this.band.setLevel((track.level ?? 1) * (section === 'groove' || section === 'quiet' ? 0.8 : 1), when);
      this.song = track.name;
      this.band.setEcho(long * 3, when);
      this.loudness = LOUDNESS[this.passage?.section ?? 'home'];
      this.passage = passage;
    }
    const next = this.passages[this.passages.indexOf(passage) + 1] as Passage | undefined;
    const left = Math.round(((to - this.planned) / stretch) * 4);
    const up = next && left <= STEPS && LOUDNESS[next.section] > LOUDNESS[section] ? STEPS - left : -1;
    const late = step % 2 ? (track.swing ?? 0) * long : 0;
    track.play(this.band, { at: when + late, long, bar: passage.bars + Math.floor(at / STEPS), step, up, energy: this.energy, part, section, isNew: at < STEPS && LOUDNESS[section] > this.loudness, lift: liftOf(passage) });
    // Without drums, something soft has to keep the beat.
    if ((section === 'intro' || section === 'quiet') && Math.abs(this.planned - Math.round(this.planned)) < 0.01) this.band.rim(when, { volume: Math.round(this.planned) % 4 ? 0.12 : 0.2, pan: 0, room: 0.1 });
    this.band.setDanger(hop.lives <= DANGER);
  }

  /** After a break, the clocks have moved apart. */
  goOn(): void {
    this.zero = null;
  }

  // What the player does

  hit(): void {
    this.band.setLead(true);
  }

  slip(): void {
    this.band.setLead(false);
    this.band.dull(this.ctx.currentTime);
  }

  /** The cube is solved: the song ends on the next beat. */
  home(hop: Hop, round: number, now = performance.now()): void {
    const beat = Math.floor(hop.beat(now) + 0.15) + 1;
    this.songOf(round, hop.legs).track.end(this.band, Math.max(this.ctx.currentTime, this.zeroOf(hop.time(now)) + hop.tempo.timeOf(beat)), LIFT);
  }

  /** All stickers are lost. */
  over(): void {
    this.band.setDanger(true);
    this.band.stop(this.ctx.currentTime, [45, 52, 57, 60, 64]);
  }
}

const liftOf = ({ section }: Passage) => (section === 'last' ? LIFT : 0);
