// What a frame costs: 60 balls in a storm, and a hand ploughing deep snow, at 1 and 2 device pixels per CSS pixel.
//
//   npm run bench
//   npm run bench -- --against ../other-checkout     before and after, in alternating rounds
//   npm run bench -- --source ../other-checkout      measure another checkout with this script's scenes
//   npm run bench -- --rounds 12 --json times.json
//
// Every round replays the same frames, so each frame's time is the best of all rounds: what a busy machine adds goes
// away, what the library does stays. Chrome draws on the processor here (no GPU), so that drawing can be timed.
// Without --against it fails when the 95th percentile of a whole frame is over the budget; with it, when that of the
// step or of the drawing is more than 15 % worse than the other checkout's.
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { rolldown } from 'rolldown';

const BUDGET_MS = 4; // main-thread time per frame (architecture, section 7)
const STEP_SHARE_MS = 1.5; // of it for the simulation,
const DRAW_SHARE_MS = 2.5; // and for drawing
const WORSE = 1.15; // times the other checkout's time; runs of the same code differ by a few per cent
const NOISE_MS = 0.2; // and by this much, which matters for the smallest times
const SCENES = ['storm', 'plough'];
const RATIOS = [1, 2];
const HERE = fileURLToPath(new URL('..', import.meta.url));
// A secure, isolated page gets a timer precise to 5 µs rather than 100 µs. Nothing is fetched: all is answered here.
const ADDRESS = 'https://bench.invalid/';
const ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };
const PAGE = '<!doctype html><style>body{margin:0}canvas{width:1440px;height:900px}</style><canvas></canvas>';

const { values: options } = parseArgs({
  options: {
    source: { type: 'string', default: HERE },
    against: { type: 'string' },
    rounds: { type: 'string', default: '6' },
    json: { type: 'string' },
  },
});

/** The scenes of this checkout, built with the library of `checkout`. */
async function bundle(checkout) {
  const library = resolve(checkout, 'packages/powder-snow/src');
  if (!existsSync(library)) throw new Error(`no library under ${library}`);
  const ours = resolve(HERE, 'packages/powder-snow/src');
  const build = await rolldown({
    input: join(HERE, 'packages/powder-snow/test/bench/page.ts'),
    platform: 'browser',
    logLevel: 'silent',
    plugins: [
      {
        name: 'library-of-another-checkout',
        async resolveId(id, importer) {
          if (!importer || !id.startsWith('../../src/')) return null;
          return this.resolve(join(library, id.slice('../../src/'.length)), importer);
        },
      },
    ],
  });
  if (library !== ours && !existsSync(join(library, 'world.ts'))) throw new Error(`no world.ts in ${library}`);
  const { output } = await build.generate({ format: 'iife' });
  await build.close();
  return output[0].code;
}

async function openPage(browser, script, ratio) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: ratio });
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', headers: ISOLATED, body: PAGE }));
  await page.goto(ADDRESS);
  await page.addScriptTag({ content: script });
  return page;
}

/** The smaller of the two times of every frame. */
function best(so, far) {
  return so ? so.map((time, frame) => Math.min(time, far[frame])) : far;
}

function percentile(times, share) {
  const sorted = [...times].sort((first, second) => first - second);
  return sorted[Math.floor(share * (sorted.length - 1))];
}

function summary({ step, draw, balls }) {
  const frame = step.map((time, i) => time + draw[i]);
  return {
    'step p50': percentile(step, 0.5),
    'step p95': percentile(step, 0.95),
    'draw p50': percentile(draw, 0.5),
    'draw p95': percentile(draw, 0.95),
    'frame p95': percentile(frame, 0.95),
    balls,
  };
}

const sources = [{ name: 'this', checkout: options.source }];
if (options.against) sources.push({ name: 'against', checkout: options.against });
for (const source of sources) source.script = await bundle(source.checkout);

// Without a GPU, drawing costs processor time that can be measured, and reading a pixel back does not stall on one.
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
const rows = [];
try {
  for (const ratio of RATIOS) {
    for (const source of sources) source.page = await openPage(browser, source.script, ratio);
    for (const scene of SCENES) {
      const kept = sources.map(() => ({ step: null, draw: null, balls: 0 }));
      // The first round only warms the compiler up.
      for (let round = 0; round <= Number(options.rounds); round++) {
        for (const [index, source] of sources.entries()) {
          const times = await source.page.evaluate((name) => window.bench(name), scene);
          if (round === 0) continue;
          const so = kept[index];
          Object.assign(so, { step: best(so.step, times.step), draw: best(so.draw, times.draw), balls: times.balls });
        }
      }
      for (const [index, source] of sources.entries()) {
        rows.push({ source: source.name, scene, ratio, ...summary(kept[index]) });
      }
    }
    for (const source of sources) await source.page.context().close();
  }
} finally {
  await browser.close();
}

const shown = (value) => (typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(2) : String(value));
const columns = Object.keys(rows[0]);
const lines = [columns, ...rows.map((row) => columns.map((column) => shown(row[column])))];
const widths = columns.map((_, i) => Math.max(...lines.map((line) => line[i].length)));
for (const line of lines) process.stdout.write(`${line.map((cell, i) => cell.padStart(widths[i])).join('  ')}\n`);
process.stdout.write(`ms; budget ${BUDGET_MS} a frame (step ${STEP_SHARE_MS}, draw ${DRAW_SHARE_MS})\n`);
if (options.json) writeFileSync(options.json, `${JSON.stringify(rows, null, 2)}\n`);
const ours = rows.filter((row) => row.source === 'this');
const over = ours.filter((row) => row['frame p95'] > BUDGET_MS);
for (const row of over) process.stdout.write(`OVER BUDGET: ${row.scene} at DPR ${row.ratio}\n`);

const worse = ours.flatMap((row) => {
  const other = rows.find((one) => one.source === 'against' && one.scene === row.scene && one.ratio === row.ratio);
  if (!other) return [];
  return ['step p95', 'draw p95']
    .filter((column) => row[column] > other[column] * WORSE + NOISE_MS)
    .map((column) => `WORSE: ${row.scene} at DPR ${row.ratio}, ${column}\n`);
});
for (const line of worse) process.stdout.write(line);
process.exit((options.against ? worse : over).length > 0 ? 1 : 0);
