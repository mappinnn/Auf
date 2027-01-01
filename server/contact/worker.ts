import { isEmail, LONGEST_MESSAGE } from '../../src/data/contact';

interface Limit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * The other side of the contact form, a Cloudflare Worker at https://aufcube.app/api/contact. It sends every message on
 * as an e-mail, and neither stores nor logs it. Cloudflare's mail service keeps the sender, the recipient, the subject
 * and the time of every e-mail for about 31 days, so the message must never be in the subject.
 */
export interface Env {
  EMAIL: { send(message: { from: { email: string; name: string }; to: string; replyTo?: string; subject: string; text: string }): Promise<unknown> };
  /** For everybody on their own. */
  LIMIT: Limit;
  /** For everybody together, because one person can have thousands of addresses. */
  TOTAL: Limit;
  /** The mailbox. It has to be a verified destination address at Cloudflare. */
  INBOX: string;
}

const LONGEST_ABOUT = 200;
/** In bytes. A character takes three at most, and the rest is for the email address, the device and JSON itself. */
const LONGEST_REQUEST = 4 * LONGEST_MESSAGE;

/** The web version runs on the user's own computer. The Android app isn't a page, so it doesn't name any origin. */
const isAuf = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

/** Somebody at home has a whole block of IPv6 addresses, and its first half says which one. */
const placeOf = (address: string) => (address.includes(':') ? address.split(':').slice(0, 4).join(':') : address);

/** The time keeps mail programs from putting all messages into one conversation. */
const subjectAt = (time: Date) => `Auf: message from the contact form, ${time.toISOString().slice(0, 19).replace('T', ' ')} UTC`;

const text = (value: unknown, longest: number) => (typeof value === 'string' && value.length <= longest ? value.trim() : null);

/** Null as soon as it is too long. The header with the length can be missing or wrong, so this counts for itself. */
async function read(request: Request): Promise<string | null> {
  const decoder = new TextDecoder();
  let [body, length] = ['', 0];
  // Leaving the loop also cancels the rest.
  for await (const part of request.body ?? []) {
    length += part.byteLength;
    if (length > LONGEST_REQUEST) return null;
    body += decoder.decode(part, { stream: true });
  }
  return body + decoder.decode();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin');
    const headers = new Headers({ 'cache-control': 'no-store', vary: 'origin' });
    const answer = (status: number) => new Response(null, { status, headers });

    if (origin !== null) {
      if (!isAuf(origin)) return answer(403);
      headers.set('access-control-allow-origin', origin);
    }
    if (request.method === 'OPTIONS') {
      headers.set('access-control-allow-methods', 'POST');
      headers.set('access-control-allow-headers', 'content-type');
      headers.set('access-control-max-age', '86400');
      return answer(204);
    }
    if (request.method !== 'POST') {
      headers.set('allow', 'POST, OPTIONS');
      return answer(405);
    }
    // A form on another website can't send this type without asking first.
    if (request.headers.get('content-type') !== 'application/json') return answer(415);
    if (Number(request.headers.get('content-length')) > LONGEST_REQUEST) return answer(413);
    if (!(await env.LIMIT.limit({ key: placeOf(request.headers.get('cf-connecting-ip') ?? '') })).success) return answer(429);

    const body = await read(request);
    if (body === null) return answer(413);
    let letter;
    try {
      letter = JSON.parse(body);
    } catch {
      return answer(400);
    }
    const message = text(letter?.message, LONGEST_MESSAGE);
    const email = text(letter?.email, 254);
    const about = text(letter?.about, LONGEST_ABOUT);
    if (!message || email === null || about === null || (email && !isEmail(email))) return answer(400);
    // Only now, or requests without a message could use it up for everybody.
    if (!(await env.TOTAL.limit({ key: 'all' })).success) return answer(429);

    const mail = {
      from: { email: 'form@aufcube.app', name: 'Auf contact form' },
      to: env.INBOX,
      subject: subjectAt(new Date()),
      text: `${message}\n\n--\nEmail: ${email || 'none'}\n${about}\n`,
    };
    const reasonOf = (error: unknown) => (error as { code?: string }).code ?? 'unknown';
    try {
      await env.EMAIL.send(email ? { ...mail, replyTo: email } : mail).catch((error) => {
        // An address that the mail service doesn't take must not cost the message. It is in the text as well.
        if (!email || reasonOf(error) !== 'E_VALIDATION_ERROR') throw error;
        return env.EMAIL.send(mail);
      });
    } catch (error) {
      // Only the reason, never the message.
      console.error('Not sent', reasonOf(error));
      return answer(502);
    }
    return answer(204);
  },
};
