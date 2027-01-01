import type { IncomingMessage } from 'node:http';
import type { Connect, Plugin } from 'vite';

/** Another website may only link to Auf. It can't read or load anything from here, and it can't show Auf inside of itself. */
export function isForeign({ headers }: Pick<IncomingMessage, 'headers'>): boolean {
  const from = headers['sec-fetch-site'];
  if (from !== 'cross-site' && from !== 'same-site') return false;
  return headers['sec-fetch-mode'] !== 'navigate' || headers['sec-fetch-dest'] !== 'document';
}

/** Vite can open files in an editor through an address. Nobody needs that here, however it is written. */
const isForEditor = (url = '') => /open-in-editor/i.test(url);

const guard: Connect.NextHandleFunction = (request, response, next) => {
  if (isForeign(request) || isForEditor(request.url)) return void response.writeHead(403).end();
  next();
};

export function onlyAuf(): Plugin {
  return {
    name: 'only-auf',
    configureServer: (server) => void server.middlewares.use(guard),
    configurePreviewServer: (server) => void server.middlewares.use(guard),
  };
}
