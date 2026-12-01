// High-resolution stills for the README.
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const root = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const file = 'file:///' + path.join(root, '..', 'v8-engine-laboratory.html').replace(/\\/g, '/');
const out = path.join(root, '..', 'media');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.5 });
page.setDefaultTimeout(20000);
await page.goto(file, { waitUntil: 'load' });
await page.waitForFunction(() => typeof window.__render === 'function');
await page.waitForTimeout(1500);
await page.evaluate(() => { window.__stopLoop(); window.__app.sim.running = false; });

// 1. hero — default GLASS view at firing TDC
await page.evaluate(() => window.__render(0));
await page.screenshot({ path: path.join(out, 'hero.png') });
console.log('saved hero.png');

// 2. section cutaway
await page.evaluate(() => {
  window.__app.onMode('SECTION');
  window.__app.onSection(0.015);
});
await page.evaluate(() => window.__render(95));
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, 'section.png') });
console.log('saved section.png');

// 3. cylinder close-up, power stroke
await page.evaluate(() => {
  window.__app.onMode('GLASS');
  window.__app.onSelectCylinder(5, true);
});
await page.waitForTimeout(1100);
await page.evaluate(() => window.__render(400));
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, 'cylinder.png') });
console.log('saved cylinder.png');

// 4. telemetry panel crop
await page.evaluate(() => {
  window.__app.onView('HERO');
  window.__app.onSelectCylinder(1, false);
});
await page.waitForTimeout(1100);
await page.evaluate(() => window.__render(30));
const rb = await page.locator('aside.right').boundingBox();
await page.screenshot({ path: path.join(out, 'telemetry.png'), clip: rb });
console.log('saved telemetry.png');

// 5. schematics panel crop
const lb = await page.locator('aside.left').boundingBox();
await page.screenshot({ path: path.join(out, 'schematics.png'), clip: lb });
console.log('saved schematics.png');

await browser.close();
