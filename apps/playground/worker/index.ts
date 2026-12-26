/**
 * Serves the playground on Cloudflare and notes each visit. Only the page itself passes through here (`run_worker_first`
 * in wrangler.jsonc); its scripts and styles are served without it. No cookies, and no IP address is noted.
 */
import { visitOf } from './visit';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  fetch(request: Request & { cf?: { country?: string } }, env: Env): Promise<Response> {
    const isPage = request.method === 'GET' && new URL(request.url).pathname === '/';
    // eslint-disable-next-line no-console -- Cloudflare keeps what is logged: this is the note
    if (isPage) console.log({ message: 'visit', ...visitOf(request, request.cf?.country) });
    return env.ASSETS.fetch(request);
  },
};
