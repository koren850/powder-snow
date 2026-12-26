import { minify } from 'terser';
import { defineConfig } from 'tsdown';
import { internalNames } from './internal-names.js';
import manifest from './package.json' with { type: 'json' };

// The script-tag file travels alone, so it carries its own licence notice.
const banner = `/*! powder-snow ${manifest.version} | MIT licence | Copyright (c) 2026 koren850 */`;
const shared = { platform: 'browser', target: 'es2022', tsconfig: 'tsconfig.build.json' } as const;

/**
 * Writes everything but ASCII as escapes: a page that does not say it is UTF-8 would read an emoji in this file as a
 * few odd letters, and let them snow.
 */
const asciiOnly = {
  name: 'ascii-only',
  generateBundle(_options: unknown, bundle: Record<string, { code?: string }>) {
    for (const file of Object.values(bundle)) {
      file.code = file.code?.replace(/[^\0-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);
    }
  },
};

/** A second, slower pass over what the bundler has already made small. It also drops the notes left for bundlers. */
const smaller = {
  name: 'smaller',
  async generateBundle(_options: unknown, bundle: Record<string, { code?: string }>) {
    for (const file of Object.values(bundle)) {
      if (file.code)
        file.code = (
          await minify(file.code, {
            ecma: 2020,
            mangle: false,
            compress: { passes: 3, unsafe_arrows: true, pure_getters: true },
          })
        ).code;
    }
  },
};

/** Leaves out what only a settings panel reads about a setting. A panel uses `powder-snow/settings`, not this file. */
const noPanelInfo = {
  name: 'no-panel-info',
  transform(code: string, id: string) {
    if (!id.endsWith('settings/definitions.ts')) return null;
    return code.replace(/\b(group: '[^']*'|unit: '[^']*'|step: [\d.]+|basic: true),? ?/g, '');
  },
};

export default defineConfig([
  {
    ...shared,
    entry: { index: 'src/index.ts', settings: 'src/settings/index.ts' },
    format: 'esm',
    dts: true,
    sourcemap: true,
    clean: true,
    outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  },
  {
    ...shared,
    entry: { 'powder-snow': 'src/script-tag.ts' },
    format: 'iife',
    globalName: 'PowderSnow',
    minify: {
      compress: true,
      mangle: true,
      mangleProps: { include: new RegExp(`^(?:${internalNames().join('|')})$`) },
    },
    plugins: [noPanelInfo, smaller, asciiOnly],
    dts: false,
    // The ESM build above has already emptied dist.
    clean: false,
    outputOptions: { entryFileNames: 'powder-snow.global.js', banner },
  },
]);
