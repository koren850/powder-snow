// Stops a release whose tag does not name the version in the package, such as v0.2.0 on a 0.1.0 package.
import { readFileSync } from 'node:fs';

const manifest = new URL('../packages/powder-snow/package.json', import.meta.url);
const { version } = JSON.parse(readFileSync(manifest, 'utf8'));
const tag = process.argv[2];

if (tag !== `v${version}`) {
  console.error(`The tag is "${tag}" but the package is version ${version}; expected "v${version}".`);
  process.exit(1);
}
