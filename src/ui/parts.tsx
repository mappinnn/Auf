import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { place, type PlaceKind } from '../data/store';
import { words } from '../words';
import { liveView } from './cube';

/** Calls the handler for keys pressed on the page, but not while somebody types or a window is open. */
export function useKeys(handler: (key: string, event: KeyboardEvent) => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement;
      if (document.querySelector('dialog[open]') || target.closest('input, select, textarea')) return;
      // These keys press the button that has the focus. Links only listen to Enter.
      if (event.key === ' ' && target.closest('button')) return;
      if (event.key === 'Enter' && target.closest('button, a')) return;
      latest.current(event.key, event);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/** After a click with the mouse, the space bar shouldn't press the same button again. */
export function leaveButton({ detail, currentTarget }: MouseEvent): void {
  if (detail === 0) return;
  // A click on a label moves the focus only afterwards.
  setTimeout(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && (currentTarget as Element).contains(active) && active.matches('button, a, [type=checkbox]')) active.blur();
  });
}

const narrow = window.matchMedia?.('(max-width: 719px)');

/** Whether the page has the shape of a phone, where the sections are at the bottom. */
export function useNarrow(): boolean {
  const [isNarrow, setNarrow] = useState(!!narrow?.matches);
  useEffect(() => {
    const change = () => setNarrow(narrow.matches);
    change();
    narrow.addEventListener('change', change);
    return () => narrow.removeEventListener('change', change);
  }, []);
  return isNarrow;
}

/** The live 3D cube. */
export function LiveCube() {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { host } = liveView();
    place.current!.append(host);
    return () => host.remove();
  }, []);
  return <div class="cube" ref={place} role="img" aria-label="3D view of your cube" />;
}

/** "12" and ".34". */
function splitTime(text: string): [string, string] {
  const at = text.indexOf('.');
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at)];
}

/** Text that changes with every frame while `running`, without redrawing the page. */
export function RunningText({ read, running, class: className, role }: { read: () => string; running: boolean; class: string; role?: 'timer' }) {
  const element = useRef<HTMLDivElement>(null);
  // A layout effect, because the others are only cleaned up after the next frame, when the element is gone.
  useLayoutEffect(() => {
    // Preact doesn't know about changes made here, so the text has to be right again after every redraw.
    const write = () => {
      const parts = splitTime(read());
      // Where there is little room, the size of the clock depends on how long the time is.
      element.current!.style.setProperty('--digits', String(parts[0].length));
      [...element.current!.children].forEach((part, i) => ((part.firstChild as Text).data = parts[i]));
    };
    write();
    if (!running) return;
    let frame = requestAnimationFrame(function tick() {
      write();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });
  return (
    <div class={className} role={role} ref={element}>
      {splitTime(read()).map((part, i) => (
        <span key={i}>{part}</span>
      ))}
    </div>
  );
}

/** How many dialogs are open. */
export const openDialogs = signal(0);

/** What every window above the page has in common. It closes with Esc or a click beside it. */
function useModal(onClose: () => void) {
  const element = useRef<HTMLDialogElement>(null);
  const [level, setLevel] = useState(0);
  useLayoutEffect(() => {
    setLevel(++openDialogs.value);
    return () => void openDialogs.value--;
  }, []);
  useLayoutEffect(() => {
    const dialog = element.current!;
    const usesKeyboard = document.activeElement?.matches(':focus-visible');
    dialog.showModal();
    return () => {
      dialog.close(); // gives the focus back to the button that opened it
      if (!usesKeyboard) (document.activeElement as HTMLElement | null)?.blur();
    };
  }, []);
  const props = {
    ref: element,
    onCancel(event: Event) {
      event.preventDefault();
      onClose();
    },
    onMouseDown(event: MouseEvent) {
      const { left, right, top, bottom } = element.current!.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      if (event.target === element.current && (x < left || x > right || y < top || y > bottom)) onClose();
    },
  };
  return { element, level, props };
}

interface DialogProps {
  title: ComponentChildren;
  /** Next to the title. */
  picture?: ComponentChildren;
  /** Below the title. */
  about?: ComponentChildren;
  onClose: () => void;
  class?: string;
  /** Stays in reach, however long the rest is. */
  footer?: ComponentChildren;
  children: ComponentChildren;
}

/** A window above the page. On a phone, it comes up from the bottom. */
export function Dialog({ title, picture, about, onClose, class: className = '', footer, children }: DialogProps) {
  const id = useId();
  const { level, props } = useModal(onClose);
  return (
    <dialog class={className} aria-labelledby={id} {...props}>
      <header>
        {picture}
        <div>
          <h2 id={id}>{title}</h2>
          {about && <p>{about}</p>}
        </div>
        <button type="button" class="quiet" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </header>
      <div class="dialog-body">{children}</div>
      {footer && <footer>{footer}</footer>}
      {level > 0 && <Toast level={level} />}
    </dialog>
  );
}

/** A button that opens a small window next to it, on a phone at the bottom. */
export function Menu({ text, label, isOff, class: className, children }: { text: ComponentChildren; label?: string; isOff?: boolean; class?: string; children: (close: () => void) => ComponentChildren }) {
  const [button, setButton] = useState<HTMLElement | null>(null);
  const close = () => setButton(null);
  return (
    <>
      <button type="button" class={className} aria-label={label} aria-haspopup="dialog" aria-expanded={!!button} disabled={isOff} onClick={(event) => setButton(event.currentTarget)}>
        {text}
      </button>
      {button && (
        <MenuWindow button={button} label={label} onClose={close}>
          {children(close)}
        </MenuWindow>
      )}
    </>
  );
}

const GAP = 8;

function MenuWindow({ button, label, onClose, children }: { button: HTMLElement; label?: string; onClose: () => void; children: ComponentChildren }) {
  const { element, level, props } = useModal(onClose);
  useLayoutEffect(() => {
    const place = button.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height, style } = element.current!;
    const left = place.left + width > innerWidth - 2 * GAP ? place.right - width : place.left;
    const isAbove = place.bottom + 2 * GAP + height > innerHeight && place.top >= height + 2 * GAP;
    const top = isAbove ? place.top - GAP - height : Math.min(place.bottom + GAP, innerHeight - GAP - height);
    style.left = `${Math.max(GAP, left)}px`;
    style.top = `${Math.max(GAP, top)}px`;
    element.current!.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <dialog class="menu" aria-label={label} {...props}>
      {children}
      {level > 0 && <Toast level={level} />}
    </dialog>
  );
}

/** A line of a menu. */
export function MenuItem({ icon, note, isChosen, onClick, children, end }: { icon?: IconName; note?: string; isChosen?: boolean; onClick: () => void; children: ComponentChildren; end?: ComponentChildren }) {
  return (
    <button type="button" class="menu-item" aria-pressed={isChosen} onClick={onClick}>
      {icon && <Icon name={icon} />}
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
      {end}
      {isChosen && <Icon name="check" />}
    </button>
  );
}

/** One of several, behind a button that shows which one it is. */
export function Picker<T extends string | number>({ label, prefix, value, isOff, options, onChange }: { label: string; prefix?: string; value: T; isOff?: boolean; options: [T, string][]; onChange: (value: T) => void }) {
  const text = options.find(([id]) => id === value)?.[1] ?? '';
  const button = (
    <>
      <span>
        {prefix && `${prefix} `}
        {text}
      </span>
      <Icon name="down" />
    </>
  );
  return (
    <Menu class="picker" label={`${label}: ${text}`} text={button} isOff={isOff}>
      {(close) =>
        options.map(([id, name]) => (
          <MenuItem
            key={id}
            isChosen={id === value}
            onClick={() => {
              close();
              if (id !== value) onChange(id);
            }}
          >
            {name}
          </MenuItem>
        ))
      }
    </Menu>
  );
}

/** Something that is on or off. */
export function Switch({ isOn, isOff, onChange, children }: { isOn: boolean; isOff?: boolean; onChange: () => void; children: ComponentChildren }) {
  return (
    <label class="switch">
      <span>{children}</span>
      <input type="checkbox" role="switch" checked={isOn} disabled={isOff} onChange={onChange} />
    </label>
  );
}

const ICONS = {
  close: 'M4 4l8 8M12 4l-8 8',
  check: 'M3 8.5l3.2 3.2L13 4.8',
  settings: 'M2 4.5h7M12.5 4.5H14M2 11.5h1.5M7 11.5h7M10.7 2.8v3.4M5.2 9.8v3.4',
  play: 'M5 3.2v9.6l7.5-4.8z',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  open: 'M6 3.5L10.5 8 6 12.5',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  review: 'M13 8a5 5 0 1 1-1.5-3.6M13 2.4v2.8h-2.8',
  table: 'M2.5 3.5h11v9h-11zM2.5 6.7h11M6.4 6.7v5.8',
  chart: 'M2.5 12.5l3.6-4.4 2.7 2.3 4.7-6',
  back: 'M10 3.5L5.5 8 10 12.5',
  down: 'M4 6l4 4 4-4',
  bin: 'M3 4.6h10M6.4 4.6V2.8h3.2v1.8M4.4 4.6l.6 8.6h6l.6-8.6M6.9 7.2v3.6M9.1 7.2v3.6',
  off: 'M8 2.2v5.4M4.6 4.5a5 5 0 1 0 6.8 0',
  trophy: 'M5 2.6h6v4.1a3 3 0 0 1-6 0zM5 3.9H2.7c0 2 .9 3.2 2.5 3.4M11 3.9h2.3c0 2-.9 3.2-2.5 3.4M8 9.7v3.5M5.4 13.4h5.2',
  guest: 'M8 8.2a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8zM2.6 13.8c.5-2.6 2.7-3.9 5.4-3.9s4.9 1.3 5.4 3.9',
};

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" class={`icon ${name}`}>
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Two or more options side by side, one of them chosen. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div class="choice" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button type="button" key={id} aria-pressed={id === value} onClick={() => id !== value && onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** One of many. On a phone, the row can be moved sideways. */
export function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [id: T, text: string, note?: string | number][]; onChange: (value: T) => void }) {
  return (
    <div class="chips" role="group" aria-label={label}>
      {options.map(([id, text, note]) => (
        <button type="button" key={id} aria-pressed={id === value} onClick={() => id !== value && onChange(id)}>
          {text}
          {note !== undefined && <small>{note}</small>}
        </button>
      ))}
    </div>
  );
}

/** Leads to the one before or after. At the end it does nothing, but keeps the focus for the way back. */
export function StepButton({ to, label, isEnd, onClick }: { to: 'before' | 'after'; label: string; isEnd: boolean; onClick(): void }) {
  return (
    <button type="button" class="step" aria-label={label} title={label} aria-disabled={isEnd} onClick={() => !isEnd && onClick()}>
      <Icon name={to === 'before' ? 'back' : 'open'} />
    </button>
  );
}

interface Message {
  text: string;
  undo?: () => void;
  /** Whose results it is about. */
  from: PlaceKind;
}

export const message = signal<Message | null>(null);
let timer = 0;
/** Milliseconds that a note stays. To take something back, somebody has to read it and get to the button first. */
const STAYS = 7000;
const STAYS_TO_UNDO = 20_000;

// The results of the demo or a guest are gone when they leave, so there is nothing left to bring back.
place.subscribe((next) => {
  const now = message.peek();
  if (now?.undo && now.from !== next && now.from !== 'own' && next !== 'demo') message.value = null;
});

/** A short note above the page, with a way back if there is one. */
export function tell(text: string, undo?: () => void): void {
  message.value = { text, undo, from: place.value };
  letGo();
}

/** From now on, the note only stays for a while. */
function letGo(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => (message.value = null), message.peek()?.undo ? STAYS_TO_UNDO : STAYS);
}

/** Somebody is on the way to the button. */
const hold = (): void => clearTimeout(timer);

/** The note that is on the screen, to notice another one. */
export const noteNow = (): { text: string } | null => message.value;

/** Takes the note away, because it isn't true any more. */
export const hush = (): void => void (message.value = null);

/**
 * Shows what `tell` says. Nothing outside of an open dialog can be clicked, so every dialog has a place for it as
 * well, and the one on top is used. A click puts the note away, in case something important is behind it.
 */
export function Toast({ level = 0 }: { level?: number }) {
  const { text, undo } = (openDialogs.value === level && message.value) || {};
  // With the keyboard, the button is too far away to get there in time.
  useEffect(() => {
    if (!undo) return;
    const onKey = (event: KeyboardEvent) => {
      const { key, metaKey, ctrlKey, shiftKey, altKey, target } = event;
      if (key.toLowerCase() !== 'z' || metaKey === ctrlKey || shiftKey || altKey) return;
      if ((target as HTMLElement).closest('input:not([type=checkbox], [type=radio]), textarea')) return;
      event.preventDefault();
      hush();
      undo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [undo]);
  return (
    <div class="toast" role="status" data-open={!!text} onClick={hush} onPointerEnter={hold} onPointerLeave={letGo} onFocusIn={hold} onFocusOut={letGo}>
      {text && <span>{text}</span>}
      {undo && (
        <button type="button" title={words.undoKey} onClick={undo}>
          Undo
        </button>
      )}
    </div>
  );
}
