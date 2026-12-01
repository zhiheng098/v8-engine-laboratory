import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const file = 'file:///' + path.join(root, '..', 'v8-engine-laboratory.html').replace(/\\/g, '/');
const shots = path.join(root, 'shots');
fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto(file, { waitUntil: 'load' });
await page.waitForFunction(() => typeof window.__render === 'function', { timeout: 20000 });
await page.waitForTimeout(1500);

const angles = process.argv[2] ? process.argv[2].split(',').map(Number) : [0, 180, 360, 540, 720];
const states = {};
for (const a of angles) {
  await page.evaluate((deg) => window.__render(deg), a);
  await page.waitForTimeout(250);
  const st = await page.evaluate(() => window.__state());
  states[a] = st;
  await page.screenshot({ path: path.join(shots, `angle-${a}.png`) });
}

// check deterministic: same angle twice gives same state
await page.evaluate(() => window.__render(123.4));
const s1 = await page.evaluate(() => window.__state());
await page.evaluate(() => window.__render(500));
await page.evaluate(() => window.__render(123.4));
const s2 = await page.evaluate(() => window.__state());

const summary = {
  file,
  logs: logs.slice(0, 40),
  states,
  deterministic: JSON.stringify(s1) === JSON.stringify(s2),
  s1,
};
fs.writeFileSync(path.join(shots, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ logs: summary.logs, deterministic: summary.deterministic, theta0: states[0]?.theta, active0: states[0]?.active, torque: states[0]?.torque }, null, 2));
await browser.close();
