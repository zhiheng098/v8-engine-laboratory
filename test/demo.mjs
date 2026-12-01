// Deterministic demo recorder: drives the page frame by frame (rAF loop stopped),
// writes a JPEG sequence under media/frames, then ffmpeg turns it into mp4 + gif.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const file = 'file:///' + path.join(root, '..', 'v8-engine-laboratory.html').replace(/\\/g, '/');
const outDir = path.join(root, '..', 'media', 'frames');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const W = 1440, H = 810, FPS = 24, DUR = 17;
const TOTAL = Math.round(FPS * DUR);

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.setDefaultTimeout(20000);
await page.goto(file, { waitUntil: 'load' });
await page.waitForFunction(() => typeof window.__frame === 'function');
await page.waitForTimeout(1500);

await page.evaluate(() => {
  const { sim, engine, ui } = window.__app;
  window.__stopLoop();
  sim.running = false; sim.demo = false; sim.theta = 0; sim.rpm = 2400;
  sim.speed = 1 / 60; sim.selected = 1; sim.mode = 'GLASS'; sim.part = null;
  sim.simTime = 0;
  engine.setMode('GLASS'); engine.setFocus(null); engine.setSelected(1); engine.setView('HERO');
  ui.setModeButtons('GLASS'); ui.setViewButtons('HERO'); ui.setPartButtons(null);
  document.getElementById('sectionSlider').parentElement.style.display = 'none';
});

const timeline = [
  [2.6, () => window.__app.onMode('SECTION')],
  [5.4, () => window.__app.onMode('XRAY')],
  [6.8, () => window.__app.onMode('GLASS')],
  [7.0, () => window.__app.onSelectCylinder(5, true)],
  [9.8, () => window.__app.onView('HERO')],
  [10.2, () => { window.__app.onMode('XRAY'); window.__app.onPart('pistons'); }],
  [11.9, () => { window.__app.onPart(null); window.__app.onMode('GLASS'); }],
  [12.2, () => { window.__app.sim.speed = 0.1; window.__app.ui.setSpeedButtons(0.1); }],
  [13.8, () => { window.__app.sim.speed = 1 / 60; window.__app.ui.setSpeedButtons(1 / 60); }],
  [14.0, () => { window.__app.onRpm(4200); window.__app.onView('SIDE'); }],
  [15.8, () => { window.__app.onRpm(2400); window.__app.onView('HERO'); }],
];

let theta = 0;
let applied = 0;
const t0 = Date.now();
for (let i = 0; i < TOTAL; i++) {
  const t = i / FPS;
  const dt = 1 / FPS;

  if (applied < timeline.length && timeline[applied][0] <= t) {
    await page.evaluate(timeline[applied][1]);
    applied++;
  }

  const rate = await page.evaluate(() => ({ rpm: window.__app.sim.rpm, speed: window.__app.sim.speed }));
  theta = (theta + rate.rpm * 6 * rate.speed * dt) % 720;

  if (t > 2.9 && t < 5.2) {
    const k = Math.min(1, Math.max(0, (t - 2.9) / 2.0));
    const v = -0.03 + k * 0.09;
    await page.evaluate((val) => {
      window.__app.onSection(val);
      document.getElementById('sectionSlider').value = String(val);
    }, v);
  }

  await page.evaluate(({ th, d }) => window.__frame(th, d), { th: theta, d: dt });
  await page.screenshot({ path: path.join(outDir, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 });
  if (i % 24 === 0) console.log(`frame ${i}/${TOTAL}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
await browser.close();
console.log('frames done:', TOTAL, 'in', ((Date.now() - t0) / 1000).toFixed(0), 's');
