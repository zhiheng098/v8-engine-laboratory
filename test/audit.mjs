import { chromium } from "playwright";
import path from "node:path";
const root = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")));
const file = "file:///" + path.join(root, "..", "v8-engine-laboratory.html").replace(/\\/g, "/");
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await p.goto(file, { waitUntil: "load" });
await p.waitForTimeout(1200);
const audit = await p.evaluate(() => {
  const { engine } = window.__app;
  const V = window.__THREE.Vector3;
  const rows = [];
  let maxRodErr = 0, minPistonY = 9, maxPistonY = -9, camRatio = [];
  for (let a = 0; a <= 720; a += 5) {
    window.__render(a);
    const camRot = engine.G.cam.rotation.x;
    const crankRot = engine.G.crank.rotation.x;
    camRatio.push({ a, crank: +crankRot.toFixed(3), cam: +camRot.toFixed(3), ratio: +(camRot / (crankRot || 1)).toFixed(3) });
    for (let i = 0; i < 8; i++) {
      const piston = engine.G.pistons.children[i];
      const rod = engine.G.rods.children[i];
      const d = new V().copy(piston.position).sub(rod.position).length();
      maxRodErr = Math.max(maxRodErr, Math.abs(d - 0.14478));
    }
  }
  window.__render(0);
  const p1 = engine.G.pistons.children[0].position.toArray();
  window.__render(360);
  const p2 = engine.G.pistons.children[0].position.toArray();
  window.__render(720);
  const p3 = engine.G.pistons.children[0].position.toArray();
  return {
    maxRodLengthErrorMM: +(maxRodErr * 1000).toFixed(4),
    pistonAt0: p1.map(v => +v.toFixed(4)),
    pistonAt360: p2.map(v => +v.toFixed(4)),
    pistonAt720: p3.map(v => +v.toFixed(4)),
    wrapIdentical: JSON.stringify(p1) === JSON.stringify(p3),
    camAt0: camRatio[0], camAt360: camRatio.find(r => r.a === 360), camAt720: camRatio.find(r => r.a === 720),
  };
});
console.log(JSON.stringify(audit, null, 1));
await b.close();
