/** What is noted about a visit: enough to see who comes by and from where, and nothing that tells one person apart. */

export interface Visit {
  country: string; // two letters, as Cloudflare places the visitor
  from: string; // the site that linked here, or 'direct'
  device: 'phone or tablet' | 'computer' | 'bot';
  client: string; // the browser, or the name that a bot gives itself
}

const BOT = /[\w.-]*(?:bot|crawl|spider|slurp|preview|headless|curl|wget|python|externalhit)[\w.-]*/i;

// In this order, because most browsers also claim to be Chrome, and Chrome to be Safari.
const BROWSERS = [
  ['Edge', /\bEdg/],
  ['Opera', /\bOPR\//],
  ['Samsung Internet', /\bSamsungBrowser\//],
  ['Firefox', /\b(?:Firefox|FxiOS)\//],
  ['Chrome', /\b(?:Chrome|CriOS)\//],
  ['Safari', /\bSafari\//],
] as const;

function siteOf(referrer: string | null, ownHost: string): string {
  if (!referrer || !URL.canParse(referrer)) return 'direct';
  const { host } = new URL(referrer); // without the path, which can say more than we want to know
  return host === ownHost || !host ? 'direct' : host;
}

export function visitOf(request: Request, country = 'unknown'): Visit {
  const agent = request.headers.get('user-agent') ?? '';
  const from = siteOf(request.headers.get('referer'), new URL(request.url).host);
  const bot = agent.match(BOT)?.[0];
  if (bot) return { country, from, device: 'bot', client: bot.slice(0, 40) };
  const client = BROWSERS.find(([, pattern]) => pattern.test(agent))?.[0] ?? 'other';
  return { country, from, device: /Mobi|Android/.test(agent) ? 'phone or tablet' : 'computer', client };
}
