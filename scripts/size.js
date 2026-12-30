// Fails when the download grows past the budget in docs/architecture.md, section 7.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGET_BYTES = 62_500; // 62.5 kB gzipped
// The script-tag file is the whole library in one minified piece, without the help texts.
const bundle = new URL('../packages/powder-snow/dist/powder-snow.global.js', import.meta.url);

const size = gzipSync(readFileSync(bundle), { level: 9 }).length;
console.log(`powder-snow: ${size} bytes gzipped (budget ${BUDGET_BYTES})`);
if (size > BUDGET_BYTES) process.exit(1);
