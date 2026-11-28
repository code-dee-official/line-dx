// Assemble the static playground site into ./site (used by GitHub Pages and `npm run playground`).
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'tsup';

const root = new URL('..', import.meta.url).pathname;
const site = join(root, 'site');

rmSync(site, { recursive: true, force: true });
mkdirSync(join(site, 'lib'), { recursive: true });
mkdirSync(join(site, 'examples'), { recursive: true });

cpSync(join(root, 'playground'), site, { recursive: true });
for (const file of readdirSync(join(root, 'dist'))) {
  if (file.endsWith('.js') && file !== 'cli.js') cpSync(join(root, 'dist', file), join(site, 'lib', file));
}
cpSync(join(root, 'dist', 'studio'), join(site, 'lib', 'studio'), { recursive: true });
await build({
  entry: { qr: join(root, 'playground', 'qr.js') },
  outDir: site,
  format: ['esm'],
  platform: 'browser',
  target: 'es2020',
  noExternal: [/.*/],
  splitting: false,
  minify: true,
  clean: false,
  config: false,
});
cpSync(join(root, 'examples'), join(site, 'examples'), { recursive: true });
cpSync(join(root, '.github', 'assets', 'logo.svg'), join(site, 'logo.svg'));
console.log('Playground built → site/');
