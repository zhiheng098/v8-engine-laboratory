import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
process.chdir(root);

const threeVersion = JSON.parse(fs.readFileSync('node_modules/three/package.json', 'utf8')).version;

await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  outfile: 'dist/bundle.js',
  logLevel: 'warning',
});

const html = fs.readFileSync('src/index.html', 'utf8');
let js = fs.readFileSync('dist/bundle.js', 'utf8');
js = js.replace(/<\/script/gi, '<\\/script');

// MIT requires the copyright + permission notice to travel with the build,
// and esbuild strips package comments when minifying: put it back here.
const banner = `/*!
 * V8 Engine Laboratory — interactive digital twin of a Chevrolet Small-Block 350
 * MIT License · Copyright (c) 2026 the V8 Engine Laboratory contributors
 *
 * Bundled third-party software (all MIT):
 *   three.js r${threeVersion} — Copyright © 2010-2026 three.js authors
 *   OrbitControls / RoomEnvironment / BufferGeometryUtils — part of three.js
 * Full license texts: THIRD_PARTY_NOTICES.md in the source repository.
 */\n`;
js = banner + js;

const marker = '/*__BUNDLE__*/';
if (!html.includes(marker)) throw new Error('bundle marker missing');
const out = html.replace(marker, () => js);
fs.writeFileSync('v8-engine-laboratory.html', out);
const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
console.log(`built v8-engine-laboratory.html  ${kb} KB  (js ${(Buffer.byteLength(js) / 1024).toFixed(0)} KB)`);
