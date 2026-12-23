import { defineConfig } from 'tsdown';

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
    minify: true,
    dts: false,
    // The ESM build above has already emptied dist.
    clean: false,
    outputOptions: { entryFileNames: 'powder-snow.global.js' },
  },
]);
