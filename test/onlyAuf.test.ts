import { describe, expect, it, vi } from 'vitest';
import type { UserConfig } from 'vite';
import makeConfig from '../vite.config';
import { onlyAuf } from '../server/onlyAuf';

/** What the server says to a request before anything else sees it. */
function ask(url: string, headers: Record<string, string> = {}, place: 'configureServer' | 'configurePreviewServer' = 'configureServer'): number {
  const use = vi.fn();
  (onlyAuf()[place] as (server: object) => void)({ middlewares: { use } });
  let status = 200;
  const response = { writeHead: (code: number) => ((status = code), response), end() {} };
  const next = vi.fn();
  use.mock.calls[0][0]({ url, headers }, response, next);
  expect(next).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  return status;
}

const from = (site: string, mode: string, dest: string) => ({ 'sec-fetch-site': site, 'sec-fetch-mode': mode, 'sec-fetch-dest': dest });

describe('the server of the web version', () => {
  it('gives the app everything it needs', () => {
    expect(ask('/', from('none', 'navigate', 'document'))).toBe(200);
    expect(ask('/src/main.tsx', from('same-origin', 'cors', 'script'))).toBe(200);
    expect(ask('/package.json')).toBe(200);
  });

  it('lets another website link to Auf, but not read, load or frame it', () => {
    for (const site of ['cross-site', 'same-site']) {
      expect(ask('/', from(site, 'navigate', 'document'))).toBe(200);
      expect(ask('/', from(site, 'navigate', 'iframe'))).toBe(403);
      expect(ask('/src/main.tsx', from(site, 'no-cors', 'script'))).toBe(403);
      expect(ask('/icon.svg', from(site, 'no-cors', 'image'), 'configurePreviewServer')).toBe(403);
    }
  });

  it('opens no file in an editor, however the address is written', () => {
    for (const url of ['/__open-in-editor?file=a', '/__OPEN-IN-EDITOR?file=a', '//__open-in-editor?file=a']) {
      expect(ask(url, from('cross-site', 'navigate', 'document')), url).toBe(403);
      expect(ask(url, from('same-origin', 'cors', 'empty')), url).toBe(403);
    }
  });

  it('allows the page nothing from elsewhere, except for the contact form', () => {
    // With the Android app in the same folder, it depends on what is built.
    const made = makeConfig as UserConfig | ((env: { mode: string; command: string }) => UserConfig);
    const config = typeof made === 'function' ? made({ mode: 'development', command: 'serve' }) : made;
    for (const { headers } of [config.server!, config.preview!]) {
      expect(headers!['X-Frame-Options']).toBe('DENY');
      const policy = Object.fromEntries((headers!['Content-Security-Policy'] as string).split('; ').map((rule) => [rule.split(' ')[0], rule.split(' ').slice(1)]));
      expect(policy).toMatchObject({ 'default-src': ["'self'"], 'object-src': ["'none'"], 'base-uri': ["'none'"], 'frame-ancestors': ["'none'"] });
      expect(policy['connect-src']).toEqual(["'self'", 'ws://localhost:5210', 'https://aufcube.app']);
      expect(policy['script-src']).toBeUndefined();
    }
  });
});
