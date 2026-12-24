// A small static server for the end-to-end tests: the fixtures and the built library, nothing else.
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const SERVED = [join(PACKAGE, 'dist') + sep, join(PACKAGE, 'e2e', 'fixtures') + sep];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.map': 'application/json' };
// With E2E_FILE=script-tag the same tests run against the script-tag file, whose internal names are shortened.
const SCRIPT_TAG_AS_MODULE = `await new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = '/dist/powder-snow.global.js';
  script.onload = resolve;
  script.onerror = reject;
  document.head.append(script);
});
export const { createSnow, PRESET_NAMES } = window.PowderSnow;`;
const port = Number(process.env.E2E_PORT ?? 4817);

createServer((request, response) => {
  if (process.env.E2E_FILE === 'script-tag' && request.url === '/dist/index.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' }).end(SCRIPT_TAG_AS_MODULE);
    return;
  }
  const file = normalize(join(PACKAGE, new URL(request.url, 'http://localhost').pathname));
  if (!SERVED.some((folder) => file.startsWith(folder)) || !existsSync(file)) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1');
