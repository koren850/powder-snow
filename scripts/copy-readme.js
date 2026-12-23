// Puts the repository's README next to the package before it is packed, so that the npm page shows it.
import { readFileSync, writeFileSync } from 'node:fs';

const REPOSITORY = 'https://github.com/koren850/powder-snow';
const source = new URL('../README.md', import.meta.url);
const copy = new URL('../packages/powder-snow/README.md', import.meta.url);

// Relative links work on GitHub but not on npm, so they are made absolute: images to the file itself.
function absolute(path, isImage) {
  const clean = path.replace(/^\.\//, '');
  return `${REPOSITORY}/${isImage ? 'raw' : 'blob'}/main/${clean}`;
}

const readme = readFileSync(source, 'utf8')
  .replace(
    /(!?)(\[(?:[^\]]|\](?!\())*\])\((?![a-z]+:|#)([^)\s]+)([^)]*)\)/g,
    (_, bang, text, path, title) => `${bang}${text}(${absolute(path, bang === '!')}${title})`,
  )
  .replace(
    /\b(src|srcset|href)="(?![a-z]+:|#)([^"]+)"/g,
    (_, attribute, path) => `${attribute}="${absolute(path, attribute !== 'href')}"`,
  );

writeFileSync(copy, readme);
