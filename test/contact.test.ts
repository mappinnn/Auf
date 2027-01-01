import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../server/contact/worker';
import wrangler from '../server/contact/wrangler.jsonc?raw';
import { browserName, contact, isEmail, type Letter } from '../src/data/contact';

const HERE = 'http://localhost:5210';
const PLACE = 'https://aufcube.app/api/contact';
const LETTER: Letter = { message: 'Hello,\nthe timer is great.', email: 'sam@example.com', about: 'Auf 2.0.0, Chrome 143, macOS' };

/** The Worker with a mailbox that only remembers. */
function open({ isFree = true, left = Infinity, fails = false, refusesReply = false } = {}) {
  const sent: Parameters<Env['EMAIL']['send']>[0][] = [];
  const keys: string[] = [];
  let total = 0;
  const env: Env = {
    INBOX: 'inbox@example.com',
    LIMIT: { limit: async ({ key }) => (keys.push(key), { success: isFree }) },
    TOTAL: { limit: async () => ({ success: ++total <= left }) },
    EMAIL: {
      send: async (mail) => {
        if (fails) throw Object.assign(new Error('no'), { code: 'E_DELIVERY_FAILED' });
        if (refusesReply && mail.replyTo) throw Object.assign(new Error('no'), { code: 'E_VALIDATION_ERROR' });
        sent.push(mail);
      },
    },
  };
  const ask = (init: RequestInit = {}, headers: Record<string, string> = {}) =>
    worker.fetch(new Request(PLACE, { method: 'POST', ...init, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1', ...headers } }), env);
  const post = (letter: unknown, headers?: Record<string, string>) => ask({ body: JSON.stringify(letter) }, headers);
  /** The body arrives in parts and without a length, as from a script. */
  const stream = (body: ReadableStream<Uint8Array>, headers?: Record<string, string>) => ask({ body, duplex: 'half' } as RequestInit, headers);
  return { sent, keys, ask, post, stream, asked: () => total };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the contact form at Cloudflare', () => {
  it('sends a message on, so that we can reply to it', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 16, 2, 45), toFake: ['Date'] });
    const { post, sent, keys } = open();
    expect((await post(LETTER)).status).toBe(204);
    expect(sent).toEqual([
      {
        from: { email: 'form@aufcube.app', name: 'Auf contact form' },
        to: 'inbox@example.com',
        replyTo: 'sam@example.com',
        subject: 'Auf: message from the contact form, 2026-12-31 16:02:45 UTC',
        text: 'Hello,\nthe timer is great.\n\n--\nEmail: sam@example.com\nAuf 2.0.0, Chrome 143, macOS\n',
      },
    ]);
    expect(keys).toEqual(['192.0.2.1']);
  });

  it('works without an address', async () => {
    const { post, sent } = open();
    expect((await post({ ...LETTER, email: '' })).status).toBe(204);
    expect(sent[0]).not.toHaveProperty('replyTo');
    expect(sent[0].text).toContain('Email: none');
  });

  it('sends the message without an address that the mail service refuses', async () => {
    const { post, sent } = open({ refusesReply: true });
    expect((await post(LETTER)).status).toBe(204);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty('replyTo');
    expect(sent[0].text).toContain('Email: sam@example.com');
  });

  it('keeps the message out of the subject, because Cloudflare logs that', async () => {
    const { post, sent } = open();
    await post({ message: 'Zebra quokka 4711', email: 'sam@example.com', about: 'Pixel' });
    expect(sent[0].subject).toMatch(/^Auf: message from the contact form, \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC$/);
    expect(sent[0].subject).not.toMatch(/zebra|quokka|4711|sam|example|pixel/i);
  });

  it('counts all IPv6 addresses of one home together', async () => {
    const { post, keys } = open();
    for (const end of ['1::5', '9::7']) await post(LETTER, { 'cf-connecting-ip': `2001:db8:1:2:${end}` });
    expect(keys).toEqual(['2001:db8:1:2', '2001:db8:1:2']);
  });

  it('refuses what is empty, too long or not a letter', async () => {
    const { post, ask, sent } = open();
    const wrong = [{ ...LETTER, message: ' \n ' }, { ...LETTER, message: 'a'.repeat(5001) }, { ...LETTER, message: 5 }, { ...LETTER, email: 'sam' }, { ...LETTER, email: 'a@example.com\nBcc: c@example.com' }, { ...LETTER, about: 'a'.repeat(201) }, { message: 'Hi' }, null, 7];
    for (const letter of wrong) expect((await post(letter)).status, JSON.stringify(letter)?.slice(0, 60)).toBe(400);
    expect((await ask({ body: '{' })).status).toBe(400);
    expect((await post({ ...LETTER, more: 'a'.repeat(30_000) })).status).toBe(413);
    expect((await ask({ body: JSON.stringify(LETTER) }, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await ask({ method: 'GET' })).status).toBe(405);
    expect(sent).toEqual([]);
  });

  it('counts bytes, so that the longest message fits in every script', async () => {
    const { post, sent } = open();
    for (const message of ['\u{1f44d}'.repeat(2500), '\u4e2d'.repeat(5000), '"'.repeat(5000)]) expect((await post({ ...LETTER, message })).status).toBe(204);
    expect(sent.map(({ text }) => text.split('\n')[0].length)).toEqual([5000, 5000, 5000]);
    // Fewer than 20,000 characters, but more bytes
    expect((await post({ ...LETTER, more: '\u4e2d'.repeat(7000) })).status).toBe(413);
  });

  it('puts a message together that comes in parts and without a length', async () => {
    const { stream, sent } = open();
    const bytes = new TextEncoder().encode(JSON.stringify({ ...LETTER, message: 'Nice \u{1f44d}' }));
    const parts = new ReadableStream<Uint8Array>({
      start(controller) {
        // One byte at a time also cuts the emoji.
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    expect((await stream(parts)).status).toBe(204);
    expect(sent[0].text).toContain('Nice \u{1f44d}\n');
  });

  it('stops reading as soon as it is too much, whatever the header says', async () => {
    for (const headers of [undefined, { 'content-length': '100' }]) {
      const { stream, sent } = open();
      let given = 0;
      const part = () => ((given += 1000), new Uint8Array(1000).fill(97));
      const cancel = vi.fn();
      const endless = new ReadableStream<Uint8Array>({ pull: (controller) => controller.enqueue(part()), cancel });
      expect((await stream(endless, headers)).status).toBe(413);
      expect(given).toBeLessThan(25_000);
      expect(cancel).toHaveBeenCalledOnce();
      expect(sent).toEqual([]);
    }
  });

  it('refuses what is too long by its header without reading or counting it', async () => {
    const { stream, keys, asked } = open();
    const pull = vi.fn();
    expect((await stream(new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 }), { 'content-length': '20001' })).status).toBe(413);
    expect([pull.mock.calls.length, keys.length, asked()]).toEqual([0, 0, 0]);
  });

  it('only listens to pages of Auf', async () => {
    const { ask, post, sent } = open();
    const question = await ask({ method: 'OPTIONS' }, { origin: HERE });
    expect(question.status).toBe(204);
    expect(question.headers.get('access-control-allow-origin')).toBe(HERE);
    expect((await post(LETTER, { origin: HERE })).headers.get('access-control-allow-origin')).toBe(HERE);
    for (const origin of ['https://example.com', 'http://localhost.example.com', 'null']) {
      const { status, headers } = await post(LETTER, { origin });
      expect([status, headers.get('access-control-allow-origin')]).toEqual([403, null]);
    }
    expect(sent).toHaveLength(1);
  });

  it('stops somebody who sends one after the other', async () => {
    const { post, sent } = open({ isFree: false });
    const { status, headers } = await post(LETTER, { origin: HERE });
    // The page may only read the status with this.
    expect([status, headers.get('access-control-allow-origin')]).toEqual([429, HERE]);
    expect(sent).toEqual([]);
  });

  it('stops thousands of senders together, but only counts what could be a message', async () => {
    const { post, ask, sent, asked } = open({ left: 20 });
    await ask({ method: 'GET' });
    await ask({ body: '{}' }, { 'content-type': 'text/plain' });
    await post(LETTER, { origin: 'https://example.com' });
    for (let i = 0; i < 100; i++) await post([{}, { ...LETTER, message: ' ' }, { ...LETTER, email: 'no' }, null][i % 4], { 'cf-connecting-ip': `192.0.2.${i}` });
    expect(asked()).toBe(0);
    const answers = [];
    for (let i = 0; i < 100; i++) answers.push((await post(LETTER, { origin: HERE, 'cf-connecting-ip': `2001:db8:1:${i.toString(16)}::1` })).status);
    expect(answers).toEqual([...Array(20).fill(204), ...Array(80).fill(429)]);
    expect(sent).toHaveLength(20);
  });

  it("doesn't let one sender use up the limit of everybody", async () => {
    const { post, asked } = open({ isFree: false });
    await post(LETTER);
    expect(asked()).toBe(0);
  });

  it('has both limits at Cloudflare, each with its own counter, and no logs', () => {
    const { ratelimits, observability } = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, ''));
    expect(ratelimits).toEqual([
      { name: 'LIMIT', namespace_id: '5210', simple: { limit: 5, period: 60 } },
      { name: 'TOTAL', namespace_id: '5211', simple: { limit: 20, period: 60 } },
    ]);
    expect(observability).toEqual({ enabled: false });
  });

  it('says when the e-mail fails, and keeps the message out of the logs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await open({ fails: true }).post(LETTER)).status).toBe(502);
    expect(log.mock.calls).toEqual([['Not sent', 'E_DELIVERY_FAILED']]);
  });

  it('is where the pages look for it, and the mailbox stays out of the repository', () => {
    expect(wrangler).toContain(`"${PLACE.replace('https://', '')}"`);
    expect(wrangler).not.toMatch(/@(?!aufcube\.app)|"INBOX"/);
  });
});

describe('the contact form in the browser', () => {
  it('sends the letter and nothing else', async () => {
    const fetch = vi.fn(async (_: string, __: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    expect(await contact.send(LETTER)).toBe(204);
    const [place, init] = fetch.mock.calls[0];
    expect(place).toBe(PLACE);
    expect(JSON.parse(init.body as string)).toEqual(LETTER);
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('notices that there is no connection', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await contact.send(LETTER)).toBe(0);
  });

  it('tells a missing answer from a missing connection', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('signal timed out', 'TimeoutError');
    });
    expect(await contact.send(LETTER)).toBe(408);
  });

  it('knows an address when it sees one', () => {
    for (const good of ['sam@example.com', 'sam.o-neil+auf@example.com', 'jörg@müller.de']) expect(isEmail(good), good).toBe(true);
    for (const bad of ['', 'sam', 'sam@example', '@example.com', 'a b@example.com', 'a@example.com,c@example.com', 'a@example.com\n', '<a@example.com>', 'a@b..de', '.a@example.com', 'a@example.com.', 'a\0@example.com', `${'a'.repeat(250)}@example.com`]) expect(isEmail(bad), bad).toBe(false);
  });

  it('names the browser', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
    expect(browserName(mac)).toBe('Chrome 143, macOS');
    expect(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0')).toBe('Edge 142, Windows');
    expect(browserName('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36')).toBe('Chrome 141, ChromeOS');
    expect(browserName('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36')).toBe('Chrome 143, Android');
    expect(browserName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1')).toBe('Safari 18, iOS');
    expect(browserName('something else')).toBe('');
  });
});
