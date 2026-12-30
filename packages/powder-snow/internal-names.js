/**
 * The property names that only the library itself uses, which the script-tag file may shorten. A name is left alone when
 * it is part of the public API or the settings, when anything in the browser or the language has it too, or when the
 * code also has it as a string, as in a look-up by name.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const SOURCE = new URL('src/', import.meta.url);
const PUBLIC = [
  'index.ts',
  'api/types.ts',
  'page/options.ts',
  'settings/definitions.ts',
  'settings/presets.ts',
  'settings/resolve.ts',
];
const HELP = join('settings', 'help.ts'); // sentences for a panel, which the script-tag file does not have
const SHORTEST = 2; // letters; a shorter name gains nothing
const WORD = /[A-Za-z_]\w*/g;

// A string, or else a comment: matched in one go, so that neither is mistaken for the start of the other.
const STRING_OR_COMMENT = /('(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/.*$/gm;

/** Code without its comments, so that a word or an apostrophe in one cannot change what is built. */
const withoutComments = (code) => code.replace(STRING_OR_COMMENT, (_, string = ' ') => string);

const read = (file) => withoutComments(readFileSync(new URL(file, SOURCE), 'utf8'));

/** Every word in TypeScript's own descriptions of the language and the browser. */
function hostNames() {
  const folder = dirname(createRequire(import.meta.url).resolve('typescript'));
  const files = readdirSync(folder).filter((file) => /^lib\..*\.d\.ts$/.test(file));
  return files.flatMap((file) => withoutComments(readFileSync(join(folder, file), 'utf8')).match(WORD) ?? []);
}

export function internalNames() {
  const all = readdirSync(SOURCE, { recursive: true })
    .filter((file) => file.endsWith('.ts') && file !== HELP)
    .map(read)
    .join('\n');
  // Not the names of files: './bonds' looks nothing up.
  const strings = (all.match(/'(?!\.)[^'\n]*'|`[^`]*`/g) ?? []).flatMap((text) => text.match(WORD) ?? []);
  const kept = new Set([...PUBLIC.flatMap((file) => read(file).match(WORD)), ...hostNames(), ...strings]);
  const properties = new Set([...all.matchAll(/[.\s{(,](\w+)\??(?=[:(,;\s}).[!])/g)].map((match) => match[1]));
  return [...properties].filter((name) => name.length >= SHORTEST && /^[a-z]\w*$/.test(name) && !kept.has(name));
}
