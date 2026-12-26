import { describe, expect, it } from 'vitest';
import { visitOf } from '../worker/visit';

const PAGE = 'https://snow.example/';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile Safari/604.1';

/** A plain object, because `new Request` leaves out headers that a page may not set. */
const visit = (agent: string, referer?: string) =>
  visitOf({ url: PAGE, headers: new Map(Object.entries({ 'user-agent': agent, referer })) } as never, 'IL');

describe('what is noted about a visit', () => {
  it('names the browser and the kind of device', () => {
    expect(visit(CHROME)).toEqual({ country: 'IL', from: 'direct', device: 'computer', client: 'Chrome' });
    expect(visit(`${CHROME} Edg/143.0`).client).toBe('Edge');
    expect(visit(IPHONE)).toMatchObject({ device: 'phone or tablet', client: 'Safari' });
    expect(visit('')).toMatchObject({ device: 'computer', client: 'other' });
  });

  it('tells bots apart by the name they give', () => {
    expect(visit('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toMatchObject({
      device: 'bot',
      client: 'Googlebot',
    });
    expect(visit('curl/8.7.1')).toMatchObject({ device: 'bot', client: 'curl' });
  });

  it('keeps the site that linked here, but not the page', () => {
    expect(visit(CHROME, 'https://github.com/someone/private?q=1').from).toBe('github.com');
    expect(visit(CHROME, PAGE).from).toBe('direct');
    expect(visit(CHROME, 'not an address').from).toBe('direct');
  });
});
