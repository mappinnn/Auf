import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { version } from '../../package.json';
import { ADDRESS, contact, isEmail, LONGEST_MESSAGE, NO_ANSWER } from '../data/contact';
import { Dialog, tell } from './parts';
import { PrivacyDialog } from './privacy';

/** Both stay if somebody closes the window: the text, and that it is on its way already. */
const draft = signal({ message: '', email: '' });
const isSending = signal(false);

function problemOf(status: number): string {
  if (!status) return 'No connection. Check your internet and try again.';
  if (status === NO_ANSWER) return "We didn't get an answer in time, so your message may not have arrived.";
  if (status === 429) return 'Too many messages at once. Wait a minute and try again.';
  return `Something went wrong. Try again later or email ${ADDRESS}.`;
}

export function ContactDialog({ onClose }: { onClose: () => void }) {
  const [about, setAbout] = useState(`Auf ${version}`);
  const [isSent, setSent] = useState(false);
  const [problem, setProblem] = useState('');
  const [isPrivacyOpen, setPrivacyOpen] = useState(false);
  const isOpen = useRef(true);
  useEffect(() => {
    // Without an answer, the form works just as well.
    contact.device().then((device) => setAbout([`Auf ${version}`, device].filter(Boolean).join(', ')), () => {});
    return () => void (isOpen.current = false);
  }, []);
  const { message, email } = draft.value;

  const send = async (event: Event) => {
    event.preventDefault();
    if (isSending.value) return;
    // The fields as they are now, not as they were when the page was last drawn.
    const letter = { message: draft.value.message.trim(), email: draft.value.email.trim(), about };
    if (!letter.message) return setProblem('Enter a message first.');
    if (letter.email && !isEmail(letter.email)) return setProblem('Check your email address.');
    setProblem('');
    isSending.value = true;
    const status = await contact.send(letter);
    isSending.value = false;
    const isDone = status >= 200 && status < 300;
    if (isDone) draft.value = { message: '', email: '' };
    if (!isOpen.current) return tell(isDone ? 'Your message has been sent.' : "Your message couldn't be sent. It's still in the contact form.");
    setSent(isDone);
    if (!isDone) setProblem(problemOf(status));
  };

  return (
    <Dialog title="Contact us" onClose={onClose}>
      {isPrivacyOpen && <PrivacyDialog onClose={() => setPrivacyOpen(false)} />}
      {isSent ? (
        <>
          <p role="status">Thanks! We've received your message.</p>
          <div class="actions start">
            <button type="button" class="primary" onClick={onClose}>
              Done
            </button>
          </div>
        </>
      ) : (
        <form class="contact-form" noValidate onSubmit={(event) => void send(event)}>
          <label for="contact-message">Message</label>
          <textarea
            id="contact-message"
            value={message}
            maxLength={LONGEST_MESSAGE}
            placeholder="How can we help?"
            disabled={isSending.value}
            onInput={(event) => void (draft.value = { ...draft.value, message: event.currentTarget.value })}
          />
          {message.length >= LONGEST_MESSAGE && <p class="muted">A message can have up to {LONGEST_MESSAGE} characters.</p>}
          <label for="contact-email">
            Your email <small>(optional)</small>
          </label>
          <input
            id="contact-email"
            type="email"
            inputmode="email"
            autocomplete="email"
            value={email}
            aria-describedby="contact-email-use"
            disabled={isSending.value}
            onInput={(event) => void (draft.value = { ...draft.value, email: event.currentTarget.value })}
          />
          <p class="muted" id="contact-email-use">
            We only use it to reply to you.
          </p>
          <p class="muted">
            Also sent: {about}.{' '}
            <button type="button" class="link" onClick={() => setPrivacyOpen(true)}>
              Privacy policy
            </button>
          </p>
          {problem && (
            <p class="problem" role="alert">
              {problem}
            </p>
          )}
          <div class="actions start">
            <button type="submit" class="primary" disabled={isSending.value}>
              {isSending.value ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
