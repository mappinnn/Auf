import type { ComponentChildren } from 'preact';
import { Icon } from './parts';
import { goUp, isPlain, NAMES, page, parent, SECTION_NAMES, sectionOf, type Page } from './route';

/** What the pages have in common. */

/** Leads to the page above, which is as the user left it. */
export function UpLink({ class: className }: { class: string }) {
  const above = parent.value;
  if (!above) return null;
  return (
    <a
      class={className}
      href={`#${above}`}
      onClick={(event) => {
        if (!isPlain(event)) return;
        event.preventDefault();
        goUp();
      }}
    >
      <Icon name="back" />
      {NAMES[above]}
    </a>
  );
}

/** The title of a page, what it is about, and buttons for all of it. */
export function PageHead({ title = NAMES[page.value], end, children }: { title?: string; end?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="page-head">
      <UpLink class="up-link" />
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {end}
    </div>
  );
}

/** A line that leads to another page. */
export function GoLink({ to, title, children }: { to: Page; title: string; children?: ComponentChildren }) {
  return (
    <a class="go panel" href={`#${to}`}>
      <span>
        <b>{title}</b>
        {children && <small>{children}</small>}
      </span>
      <Icon name="open" />
    </a>
  );
}

/** What somebody reads once. */
export function HowItWorks({ children }: { children: ComponentChildren }) {
  return (
    <details class="panel how">
      <summary>
        How it works
        <Icon name="down" />
      </summary>
      <div>{children}</div>
    </details>
  );
}

/** What a training is about, what the user can choose for it, and one button. */
export function Hero({ title = NAMES[page.value], text, picture, start, end, children }: { title?: string; text: string; picture: ComponentChildren; start: ComponentChildren; end?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <>
      <UpLink class="up-link" />
      <section class="panel hero">
        <div class="hero-text">
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
        <div class="hero-picture">{picture}</div>
        {children && <div class="hero-choice">{children}</div>}
        <div class="actions start">
          {start}
          {end}
        </div>
      </section>
    </>
  );
}

export interface Figure {
  name: string;
  value: ComponentChildren;
  note?: ComponentChildren;
  tone?: 'good' | 'bad';
  /** Shows where the number comes from. */
  onOpen?: () => void;
}

/** The most important numbers of a page in one row. */
export function Figures({ list }: { list: Figure[] }) {
  return (
    <dl class="key-figures" style={{ '--count': list.length }}>
      {list.map(({ name, value, note, tone, onOpen }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>
            {onOpen ? (
              <button type="button" class="link" title={`Details of your ${name.toLowerCase()}`} onClick={onOpen}>
                {value}
              </button>
            ) : (
              value
            )}
          </dd>
          {note && <dd class={`note ${tone ?? ''}`}>{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** "Progress, Solves". Some names say little without their section. */
export const fullName = (path: Page): string => (path.includes('/') ? `${SECTION_NAMES[sectionOf(path)]}, ${NAMES[path]}` : NAMES[path]);
