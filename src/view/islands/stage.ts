import * as THREE from 'three';
import type { Hop } from '../../game/hop';
import { Rest } from '../rest';
import { Pace } from './pace';
import { Post } from './post';
import { IslandShow } from './show';

/** After a break, nothing jumps ahead. */
const LONGEST_STEP = 0.05;
/** More pixels than this for each one of the page can't be told apart. */
const SHARPEST = 2;
/** The coarsest picture on a sharp screen, and pixels for each one of the page on any other. */
const [COARSEST, LEAST] = [0.5, 0.75];

/** Draws the islands into a page, as long as it is there. */
export class IslandStage {
  readonly show: IslandShow;
  // The scene is drawn into a picture first, so the page itself needs neither depth nor smooth edges.
  private readonly renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false, depth: false, stencil: false });
  private readonly post: Post;
  private readonly pace: Pace;
  private readonly resizing = new ResizeObserver(() => this.resize());
  private readonly sharpness = Math.min(devicePixelRatio, SHARPEST);
  private last = 0;
  private frame = 0;
  private isReady = false;
  private isGone = false;
  /** Pictures of the screen in which nothing was drawn yet, in seconds. */
  private readonly idle: number[] = [];
  private isSkipped = false;
  private readonly rest = new Rest();

  /** @param onFrame gets the run on, and tells what to draw */
  constructor(private readonly host: HTMLElement, private readonly onFrame: (now: number) => Hop | null) {
    // The last step brings the light into the colours of the screen.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(this.sharpness);
    this.post = new Post(this.renderer);
    this.show = new IslandShow(this.renderer);
    this.pace = new Pace(Math.max(COARSEST, LEAST / this.sharpness));
    host.append(this.renderer.domElement);
    this.resizing.observe(host);
    this.resize();
    this.frame = requestAnimationFrame(this.draw);
    // Without that it would still work, only not as smoothly.
    void Promise.allSettled([this.post.prepare(), this.show.prepare(this.renderer)]).then(() => {
      this.isReady = true;
      this.stir();
    });
    // The browser may have thrown the picture away in the meantime.
    document.addEventListener('visibilitychange', this.stir);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.stir);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height || this.isGone) return;
    this.renderer.setSize(width, height);
    this.post.setSize(Math.round(width * this.sharpness), Math.round(height * this.sharpness));
    this.show.resize(width, height, this.sharpness);
    this.stir();
  }

  /** Something has changed that has to be seen, also during a pause. */
  readonly stir = (): void => this.rest.stir();

  /** @param at when the screen shows its picture. By the clock itself, every step would be a little longer or shorter. */
  private readonly draw = (at: number) => {
    this.frame = requestAnimationFrame(this.draw);
    const hop = this.onFrame(performance.now());
    if (!this.isReady) {
      if (this.last) this.idle.push((at - this.last) / 1000);
      this.last = at;
      return;
    }
    if (!hop || !this.host.clientWidth) return;
    if (!this.rest.wants(hop.phase !== 'play' ? 'waits' : hop.isPaused ? 'paused' : 'plays')) return;
    this.isSkipped = this.pace.isHalved && !this.isSkipped;
    if (this.isSkipped) return;
    if (this.idle.length) this.rehearse();
    const passed = (at - this.last) / 1000;
    this.last = at;
    if (this.rest.isLively()) this.pace.frame(passed);
    this.paint(Math.min(passed, LONGEST_STEP), hop, at);
  };

  /** Everything is drawn once before it can be seen. */
  private rehearse(): void {
    this.pace.learn(this.idle);
    this.idle.length = 0;
    this.show.rehearse(this.renderer, () => this.render(0));
  }

  private paint(seconds: number, hop: Hop, at: number): void {
    this.post.scaleTo(this.pace.scale);
    this.show.drawnIn(this.post.drawn);
    this.show.tick(seconds, hop, at);
    this.render(seconds);
  }

  private render(seconds: number): void {
    this.show.mirror(this.renderer);
    this.post.render(this.show.scene, this.show.camera, this.show.finish, seconds);
  }

  dispose(): void {
    this.isGone = true;
    cancelAnimationFrame(this.frame);
    this.resizing.disconnect();
    document.removeEventListener('visibilitychange', this.stir);
    this.show.dispose();
    this.post.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
