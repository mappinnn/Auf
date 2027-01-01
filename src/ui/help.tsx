import { useState } from 'preact/hooks';
import { ContactDialog } from './contact';
import { Icon } from './parts';
import { PrivacyDialog } from './privacy';

/** How to reach us, and where to read more. The Android app has more rows, see `src/android/help.tsx`. */
export function HelpRows() {
  const [isWriting, setWriting] = useState(false);
  const [isPrivacyOpen, setPrivacyOpen] = useState(false);
  return (
    <>
      {isWriting && <ContactDialog onClose={() => setWriting(false)} />}
      {isPrivacyOpen && <PrivacyDialog onClose={() => setPrivacyOpen(false)} />}
      <button type="button" class="setting" onClick={() => setWriting(true)}>
        <span>
          Contact us
          <small>Questions, ideas or problems</small>
        </span>
        <Icon name="open" />
      </button>
      <a class="setting" href="https://github.com/mappinnn/Auf/blob/main/docs/guide.md" target="_blank" rel="noreferrer">
        <span>User guide</span>
        <Icon name="open" />
      </a>
      <a class="setting" href="https://github.com/mappinnn/Auf" target="_blank" rel="noreferrer">
        <span>Source code</span>
        <Icon name="open" />
      </a>
      <button type="button" class="setting" onClick={() => setPrivacyOpen(true)}>
        <span>Privacy policy</span>
        <Icon name="open" />
      </button>
    </>
  );
}

export const HelpNote = () => <p class="muted">Auf is free and open source. It is an independent app and not affiliated with any cube brand.</p>;

export function Help() {
  return (
    <section>
      <HelpRows />
      <HelpNote />
    </section>
  );
}
