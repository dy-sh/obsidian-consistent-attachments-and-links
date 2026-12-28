import { copyFileSync, mkdirSync } from 'node:fs';

import { context } from 'esbuild';

const isWatching = process.argv.includes('--watch');

mkdirSync('dist', { recursive: true });
copyFileSync('manifest.json', 'dist/manifest.json');
copyFileSync('styles.css', 'dist/styles.css');

const build = await context({
  bundle: true,
  entryPoints: ['src/main.ts'],
  external: ['obsidian'],
  format: 'cjs',
  logLevel: 'info',
  outfile: 'dist/main.js',
  sourcemap: isWatching ? 'inline' : false,
  target: 'es2022'
});

if (isWatching) {
  await build.watch();
} else {
  await build.rebuild();
  await build.dispose();
}
