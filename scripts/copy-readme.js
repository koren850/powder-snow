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

function withAbsoluteLinks(text) {
  return text
    .replace(
      /(!?)(\[(?:[^\]]|\](?!\())*\])\((?![a-z]+:|#)([^)\s]+)([^)]*)\)/g,
      (_, bang, label, path, title) => `${bang}${label}(${absolute(path, bang === '!')}${title})`,
    )
    .replace(
      /\b(src|srcset|href)="(?![a-z]+:|#)([^"]+)"/g,
      (_, attribute, path) => `${attribute}="${absolute(path, attribute !== 'href')}"`,
    );
}

// Examples stay as they are: the paths in them belong to the reader's own page.
const readme = readFileSync(source, 'utf8')
  .split(/(^```[^]*?^```$)/m)
  .map((part) => (part.startsWith('```') ? part : withAbsoluteLinks(part)))
  .join('');

writeFileSync(copy, readme);
