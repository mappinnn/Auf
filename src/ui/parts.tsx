import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { place, type PlaceKind } from '../data/store';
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
const dialogs = signal(0);

/** A window above the page. Closes with Esc or a click beside it. */
export function Dialog({ title, onClose, class: className = '', children }: { title: ComponentChildren; onClose: () => void; class?: string; children: ComponentChildren }) {
  const element = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [level, setLevel] = useState(0);
  useLayoutEffect(() => {
    setLevel(++dialogs.value);
    return () => void dialogs.value--;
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
  return (
    <dialog
      ref={element}
      class={className}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        const { left, right, top, bottom } = element.current!.getBoundingClientRect();
        const { clientX: x, clientY: y } = event;
        if (event.target === element.current && (x < left || x > right || y < top || y > bottom)) onClose();
      }}
    >
      <div class="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" class="quiet" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
      {level > 0 && <Toast level={level} />}
    </dialog>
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
  guest: 'M8 8.2a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8zM2.6 13.8c.5-2.6 2.7-3.9 5.4-3.9s4.9 1.3 5.4 3.9',
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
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

/** Leads to the one before or after. At the end it does nothing, but keeps the focus for the way back. */
export function StepButton({ isEnd, onClick, children }: { isEnd: boolean; onClick(): void; children: ComponentChildren }) {
  return (
    <button type="button" aria-disabled={isEnd} onClick={() => !isEnd && onClick()}>
      {children}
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

// The results of the demo or a guest are gone when they leave, so there is nothing left to bring back.
place.subscribe((next) => {
  const now = message.peek();
  if (now?.undo && now.from !== next && now.from !== 'own' && next !== 'demo') message.value = null;
});

/** A short note above the page, with a way back if there is one. */
export function tell(text: string, undo?: () => void): void {
  message.value = { text, undo, from: place.value };
  clearTimeout(timer);
  timer = window.setTimeout(() => (message.value = null), 7000);
}

/** The note that is on the screen, to notice another one. */
export const noteNow = (): object | null => message.value;

/** Takes the note away, because it isn't true any more. */
export const hush = (): void => void (message.value = null);

/**
 * Shows what `tell` says. Nothing outside of an open dialog can be clicked, so every dialog has a place for it as
 * well, and the one on top is used. A click puts the note away, in case something important is behind it.
 */
export function Toast({ level = 0 }: { level?: number }) {
  const { text, undo } = (dialogs.value === level && message.value) || {};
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
    <div class="toast" role="status" data-open={!!text} onClick={hush}>
      {text && <span>{text}</span>}
      {undo && (
        <button type="button" title="Or press Cmd+Z or Ctrl+Z" onClick={undo}>
          Undo
        </button>
      )}
    </div>
  );
}
