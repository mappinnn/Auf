import { vi } from 'vitest';

/**
 * As much of a browser's page as Preact needs to draw into it. So tests can read what stands on a page and click on it,
 * without a browser. Nothing has a size, and styles don't count.
 */

type Listener = (event: object) => void;

class FakeNode {
  parentNode: FakeElement | null = null;
  constructor(readonly nodeType: number) {}

  get ownerDocument(): Document {
    return document;
  }

  get nextSibling(): FakeNode | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }

  get isConnected(): boolean {
    return this.parentNode?.isConnected ?? false;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }
}

class FakeText extends FakeNode {
  constructor(public data: string) {
    super(3);
  }

  get textContent(): string {
    return this.data;
  }
}

export class FakeElement extends FakeNode {
  readonly childNodes: FakeNode[] = [];
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, unknown> = { setProperty() {}, removeProperty() {}, cssText: '' };
  readonly listeners = new Map<string, Listener[]>();
  readonly clientWidth = 800;
  readonly clientHeight = 600;
  readonly scrollTop = 0;
  disabled = false;
  value: unknown = '';
  onclick = null;
  onchange = null;
  oninput = null;
  onkeydown = null;
  onpointerenter = null;
  onpointerleave = null;

  constructor(readonly localName: string, private readonly isRoot = false) {
    super(1);
  }

  get isConnected(): boolean {
    return this.isRoot || super.isConnected;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get children(): FakeElement[] {
    return this.childNodes.filter((node) => node instanceof FakeElement);
  }

  insertBefore(node: FakeNode, before: FakeNode | null): FakeNode {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : -1;
    this.childNodes.splice(at < 0 ? this.childNodes.length : at, 0, node);
    node.parentNode = this;
    return node;
  }

  appendChild = (node: FakeNode) => this.insertBefore(node, null);
  append = (...nodes: FakeNode[]) => nodes.forEach(this.appendChild);

  removeChild(node: FakeNode): FakeNode {
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
    return node;
  }

  contains(node: FakeNode | null): boolean {
    return !!node && (node === this || this.contains(node.parentNode));
  }

  setAttribute(name: string, value: unknown): void {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute = (name: string): string | null => this.attributes.get(name) ?? null;
  hasAttribute = (name: string): boolean => this.attributes.has(name);
  toggleAttribute = (name: string, isOn: boolean): void => (isOn ? this.setAttribute(name, '') : this.removeAttribute(name));

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((one) => one !== listener));
  }

  getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  play = async (): Promise<void> => {};
  pause(): void {}
  load(): void {}
  scrollIntoView(): void {}
  focus(): void {}
  showModal(): void {}
  close(): void {}
  querySelector = (): null => null;
  querySelectorAll = (): FakeElement[] => [];

  /** Everything in it, itself included. */
  get all(): FakeElement[] {
    return [this, ...this.children.flatMap((child) => child.all)];
  }

  /** What stands in it. Between two parts there is a space, whatever they look like. */
  get text(): string {
    return this.childNodes.map((node) => (node instanceof FakeElement ? node.text : (node as FakeText).data)).join(' ').replace(/\s+/g, ' ').trim();
  }

  get textContent(): string {
    return this.childNodes.map((node) => (node as FakeText).textContent).join('');
  }

  set textContent(text: string) {
    this.childNodes.length = 0;
    if (text) this.appendChild(new FakeText(text));
  }

  /** As if somebody clicked on it. Everything around it hears that as well. */
  click(): void {
    if (this.disabled) throw new Error(`"${this.text}" can't be clicked`);
    this.fire('click');
  }

  fire(type: string): void {
    const event = { type, target: this, button: 0, timeStamp: performance.now(), preventDefault() {}, stopPropagation() {} };
    for (let at: FakeElement | null = this; at; at = at.parentNode) for (const listener of at.listeners.get(type) ?? []) listener.call(at, { ...event, currentTarget: at });
  }
}

/** Puts it in place of the browser's own. Before any module of the app is loaded, because some of them keep an element. */
export function stubPage(): FakeElement {
  const root = new FakeElement('html', true);
  const body = new FakeElement('body');
  root.append(body);
  const make = (name: string) => new FakeElement(name);
  vi.stubGlobal('document', {
    hidden: false,
    title: '',
    body,
    documentElement: root,
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
    createElement: make,
    createElementNS: (_: string, name: string) => make(name),
    createTextNode: (text: string) => new FakeText(text),
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
  });
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => setTimeout(() => callback(performance.now()), 5));
  vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  vi.stubGlobal('scrollTo', () => {});
  return body;
}
