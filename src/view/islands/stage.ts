import * as THREE from 'three';
import type { Hop } from '../../game/hop';
import { Post } from './post';
import { IslandShow } from './show';

/** After a break, nothing jumps ahead. */
const LONGEST_STEP = 0.05;
/** A frame at 60 per second may take a little longer before the picture gets coarser. */
const SLOW = 1 / 52;
/** A frame counts for this much at most, in seconds. */
const LONGEST_WAIT = 0.12;

/** Draws the islands into a page, as long as it is there. */
export class IslandStage {
  readonly show: IslandShow;
  /** The latest frames, in seconds. Only for measuring. */
  readonly frames: number[] = [];
  private readonly renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
  private readonly post: Post;
  private readonly resizing = new ResizeObserver(() => this.resize());
  private last = 0;
  private sharpness = Math.min(devicePixelRatio, 2);
  private slowFor = 0;
  private frame = 0;

  /** @param onFrame gets the run on, and tells what to draw */
  constructor(private readonly host: HTMLElement, private readonly onFrame: (now: number) => Hop | null) {
    // The last step brings the light into the colours of the screen.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.post = new Post(this.renderer);
    this.show = new IslandShow(this.renderer);
    host.append(this.renderer.domElement);
    this.resizing.observe(host);
    this.resize();
    this.frame = requestAnimationFrame(this.draw);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setPixelRatio(this.sharpness);
    this.renderer.setSize(width, height);
    this.post.setSize(Math.round(width * this.sharpness), Math.round(height * this.sharpness));
    this.show.resize(width, height, this.sharpness);
  }

  private readonly draw = () => {
    this.frame = requestAnimationFrame(this.draw);
    const now = performance.now();
    const passed = (now - this.last) / 1000;
    this.last = now;
    const hop = this.onFrame(now);
    if (!hop || !this.host.clientWidth) return;
    const seconds = Math.min(passed, LONGEST_STEP);
    this.show.tick(seconds, hop);
    this.show.mirror(this.renderer);
    this.post.render(this.show.scene, this.show.camera, this.show.finish, seconds);
    this.keepUp(passed);
    this.frames.push(passed);
    if (this.frames.length > 600) this.frames.splice(0, 300);
  };

  /** Draws fewer pixels if the computer is too slow. */
  private keepUp(seconds: number): void {
    if (document.hidden) return;
    // A single long break says nothing, many of them do.
    this.slowFor = Math.max(0, this.slowFor + (seconds > SLOW ? Math.min(seconds, LONGEST_WAIT) : -seconds * 0.5));
    if (this.slowFor < 1.5 || this.sharpness <= 1) return;
    this.sharpness = Math.max(1, this.sharpness * 0.8);
    this.slowFor = 0;
    this.resize();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizing.disconnect();
    this.show.dispose();
    this.post.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
