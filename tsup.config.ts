import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      'flex/index': 'src/flex/index.ts',
      'liff/index': 'src/liff/index.ts',
      'render/index': 'src/render/index.ts',
      'devtools/index': 'src/devtools/index.ts',
      'studio/index': 'src/studio/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
    treeshake: true,
    splitting: true,
    target: 'es2020',
    external: ['@line/liff'],
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    banner: { js: '#!/usr/bin/env node' },
    define: { __LINE_DX_VERSION__: JSON.stringify(version) },
    sourcemap: false,
    clean: false,
    dts: false,
  },
  {
    entry: { 'live/server': 'src/live/server.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    clean: false,
    splitting: false,
    dts: true,
  },
]);
