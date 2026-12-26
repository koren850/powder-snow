// Enforces "who may import what" from docs/architecture.md, section 6.1.
// Paths are relative to packages/powder-snow/src, without extension. An entry ending in "/" means the whole folder.
import path from 'node:path';

const SOURCE_FOLDER = '/packages/powder-snow/src/';
const SHARED = ['model', 'math', 'geometry'];
const SIMULATION = [...SHARED, 'snow/', 'physics/'];

// The first row whose `from` matches the importing file applies. `typesOnly` allows `import type` only.
const ALLOWED = [
  { from: ['math', 'geometry', 'errors'], values: ['math'], typesOnly: ['model'] },
  { from: ['color'], values: [] },
  { from: ['model'], values: [], typesOnly: ['settings/'] },
  { from: ['settings/'], values: ['settings/', 'errors', 'math'] },
  { from: ['snow/'], values: [...SHARED, 'snow/'] },
  { from: ['physics/air/'], values: [...SHARED, 'snow/', 'physics/air/'] },
  { from: ['physics/'], values: SIMULATION },
  {
    from: ['interaction/hand', 'interaction/snow-grab'],
    values: [...SIMULATION, 'interaction/snow-grab'],
    typesOnly: ['interaction/hand'],
  },
  // listen() is handed a Hand, so it needs that one type.
  {
    from: ['interaction/listen', 'interaction/mouse', 'interaction/touch', 'interaction/session'],
    values: ['model', 'math', 'errors', 'interaction/mouse', 'interaction/touch', 'interaction/session'],
    typesOnly: ['interaction/hand'],
  },
  { from: ['world'], values: [...SIMULATION, 'settings/', 'errors', 'interaction/hand'] },
  { from: ['render/'], values: ['render/', 'color', 'model', 'math', 'geometry', 'settings/'], typesOnly: ['world'] },
  { from: ['page/'], values: ['page/', 'color', 'model', 'math', 'errors'] },
  { from: ['index', 'script-tag', 'api/'], values: [''] },
];

function matches(file, entry) {
  if (entry === '') return true;
  if (!entry.endsWith('/')) return file === entry;
  return file.startsWith(entry) || file === entry.slice(0, -1);
}

function isTypeOnly(node) {
  if (node.importKind === 'type' || node.exportKind === 'type') return true;
  const specifiers = node.specifiers ?? [];
  return specifiers.length > 0 && specifiers.every((one) => one.importKind === 'type' || one.exportKind === 'type');
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      forbidden: '"{{from}}" may not import "{{target}}" (docs/architecture.md, section 6.1).',
      dependency: 'The library has no runtime dependencies, so it cannot import "{{target}}".',
      unknown: '"{{from}}" is not in the import table of eslint/module-boundaries.js.',
    },
  },
  create(context) {
    const filename = context.filename.split(path.sep).join('/');
    const from = filename.split(SOURCE_FOLDER)[1]?.replace(/\.ts$/, '');
    if (from === undefined) return {};
    const row = ALLOWED.find((candidate) => candidate.from.some((entry) => matches(from, entry)));

    function check(node) {
      const source = node.source;
      if (!source) return;
      if (!row) return context.report({ node, messageId: 'unknown', data: { from } });
      if (!String(source.value).startsWith('.')) {
        return context.report({ node, messageId: 'dependency', data: { target: source.value } });
      }
      const target = path.posix.join(path.posix.dirname(from), String(source.value));
      const allowed = [...row.values, ...(isTypeOnly(node) ? (row.typesOnly ?? []) : [])];
      if (!allowed.some((entry) => matches(target, entry))) {
        context.report({ node, messageId: 'forbidden', data: { from, target } });
      }
    }

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};
