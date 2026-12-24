import { defineConfig } from 'tsdown';
import { internalNames } from './internal-names.js';
import manifest from './package.json' with { type: 'json' };

// The script-tag file travels alone, so it carries its own licence notice.
const banner = `/*! powder-snow ${manifest.version} | MIT licence | Copyright (c) 2026 koren850 */`;
const shared = { platform: 'browser', target: 'es2022', tsconfig: 'tsconfig.build.json' } as const;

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
    dts: false,
    // The ESM build above has already emptied dist.
    clean: false,
    outputOptions: { entryFileNames: 'powder-snow.global.js', banner },
  },
]);
