/** The contact form. On the other side, `server/contact` turns every message into an email to us. */
export interface Letter {
  message: string;
  /** Only if the user wants an answer. */
  email: string;
  /** The version of Auf and the device, which helps to find a problem. */
  about: string;
}

export const ADDRESS = 'hello@aufcube.app';
export const LONGEST_MESSAGE = 5000;
/** The request was on its way, but nobody has answered. */
export const NO_ANSWER = 408;

/** One or more words with single dots between them, such as "mail" or "example.com". */
const WORDS = String.raw`[^\s\p{Cc}@<>()[\]\\,;:".]+(\.[^\s\p{Cc}@<>()[\]\\,;:".]+)`;
const EMAIL = new RegExp(`^${WORDS}*@${WORDS}+$`, 'u');
/** Without spaces, line breaks and whatever else could turn it into more than one address. */
export const isEmail = (text: string): boolean => text.length <= 254 && EMAIL.test(text);

/** Such as "Chrome 143, macOS". */
export function browserName(agent: string): string {
  const [, name, version] = /(Edg|OPR|Firefox|Chrome|Version)\/(\d+)/.exec(agent.replace(/Chrome(?=.*(Edg|OPR)\/)/, '')) ?? [];
  const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', Version: 'Safari' };
  // An iPhone also says "like Mac OS X", and Android also says "Linux".
  const system = [['iPhone', 'iOS'], ['iPad', 'iPadOS'], ['Android'], ['Windows'], ['Mac OS', 'macOS'], ['CrOS', 'ChromeOS'], ['Linux']].find(([mark]) => agent.includes(mark))?.at(-1);
  return [name && `${names[name] ?? name} ${version}`, system].filter(Boolean).join(', ');
}

/** The Android app replaces both, because its pages can't go online, see `src/android/app.tsx`. */
export const contact = {
  device: async (): Promise<string> => browserName(navigator.userAgent),

  /** Returns the HTTP status of the answer, or 0 without a connection. */
  async send(letter: Letter): Promise<number> {
    try {
      const { status } = await fetch('https://aufcube.app/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(letter),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(20_000),
      });
      return status;
    } catch (error) {
      return (error as Error).name === 'TimeoutError' ? NO_ANSWER : 0;
    }
  },
};
