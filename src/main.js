import * as THREE from 'three';
import { createEngine } from './engine3d.js';
import { engineState } from './kinematics.js';
import { ENGINE, CYLINDERS } from './params.js';
import { initUI } from './ui.js';

window.__THREE = THREE;

const canvas = document.getElementById('gl');
const stage = document.getElementById('stage');
const engine = createEngine(canvas);

const sim = {
  theta: 0, rpm: ENGINE.rpmDefault, speed: 1 / 60, running: true, loop: true, demo: false,
  simTime: 0, selected: 1, labels: true, mode: 'GLASS', view: 'HERO', part: null,
};

let ui = null;
let pendingView = null;
const demoTimer = { t: 0, step: 0 };
const DEMO_VIEWS = ['HERO', 'CYLINDER', 'FRONT', 'SIDE', 'TOP'];
const DEMO_MODES = ['GLASS', 'SECTION', 'XRAY', 'SOLID'];

const app = {
  sim, engine,
  onPlay() {
    sim.running = !sim.running;
    sim.demo = false;
    if (sim.running && sim.theta >= 720) sim.theta = 0;
  },
  onStep(dir) {
    sim.running = false;
    sim.demo = false;
    sim.theta = ((sim.theta + dir) % 720 + 720) % 720;
  },
  onReset() {
    sim.theta = 0; sim.simTime = 0; sim.running = false; sim.demo = false;
    engine.setView('HERO'); sim.view = 'HERO'; ui.setViewButtons('HERO');
  },
  onLoop() { sim.loop = !sim.loop; },
  onDemo() {
    sim.demo = !sim.demo;
    if (sim.demo) { sim.demoTimer = 0; demoTimer.step = 0; sim.running = true; }
  },
  onRpm(v) {
    sim.rpm = v;
    document.getElementById('rpmSlider').value = String(v);
    document.getElementById('rpmVal').textContent = String(v);
  },
  onSpeed(v, btn) {
    sim.speed = v;
    ui.setSpeedButtons(v);
    [...document.getElementById('speedSeg').children].forEach((b) => b.classList.toggle('on', b === btn));
  },
  onSpeedSlider(t) {
    const lo = Math.log10(1 / 240), hi = 0;
    sim.speed = Math.pow(10, lo + (t / 100) * (hi - lo));
    ui.setSpeedButtons(sim.speed);
  },
  onView(v) {
    sim.view = v;
    engine.setView(v);
    ui.setViewButtons(v);
    sim.demo = false;
  },
  onMode(m) {
    sim.mode = m;
    engine.setMode(m);
    ui.setModeButtons(m);
    document.getElementById('sectionSlider').parentElement.style.display = m === 'SECTION' ? 'flex' : 'none';
  },
  onSection(v) { engine.setSectionOffset(v); },
  onPart(key) {
    if (key === sim.part) key = null;
    sim.part = key;
    engine.setFocus(key);
    ui.setPartButtons(key);
    if (key) ui.showPartModal(key); else ui.hidePartModal();
    sim.demo = false;
  },
  onLabels() {
    sim.labels = !sim.labels;
    ui.setLabelState(sim.labels);
  },
  onHidePart() {
    if (!sim.part) return;
    engine.setPartVisible(sim.part, false);
    ui.hidePartModal();
  },
  onShowAll() {
    engine.showAllParts();
    engine.setFocus(null);
    sim.part = null;
    ui.setPartButtons(null);
    ui.hidePartModal();
  },
  onSeek(deg) {
    sim.running = false;
    sim.demo = false;
    sim.theta = ((deg % 720) + 720) % 720;
  },
  onSelectCylinder(id, focusCamera) {
    sim.selected = id;
    engine.setSelected(id);
    if (focusCamera) {
      engine.setView('CYLINDER');
      sim.view = 'CYLINDER';
      ui.setViewButtons('CYLINDER');
    }
  },
  onPick(ndc) {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), engine.camera);
    return engine.pick(rc);
  },
};

ui = initUI(app);
document.getElementById('sectionSlider').parentElement.style.display = 'none';
ui.setLabelState(true);

// --------------------------------------------------------------- resize
function resize() {
  const r = stage.getBoundingClientRect();
  engine.resize(Math.max(2, r.width), Math.max(2, r.height));
}
new ResizeObserver(resize).observe(stage);
window.addEventListener('resize', resize);
resize();

// --------------------------------------------------------------- loop
let last = performance.now();
let uiClock = 0;
let perf = { t: 0, n: 0, done: false };
function frame(now) {
  const dt = Math.min(0.06, Math.max(0, (now - last) / 1000));
  last = now;

  // one-shot quality probe: drop resolution/shadow size if the GPU is weak
  if (!perf.done) {
    perf.t += dt; perf.n++;
    if (perf.t > 2.5) {
      perf.done = true;
      if (perf.n / perf.t < 34) engine.setQuality('low');
    }
  }

  if (sim.running) {
    const degPerSec = sim.rpm * 6 * sim.speed;   // crank degrees per real second
    sim.theta += degPerSec * dt;
    sim.simTime += dt * sim.speed;
    if (sim.theta >= 720) {
      if (sim.loop) sim.theta %= 720;
      else { sim.theta = 720; sim.running = false; }
    }
  }
  if (sim.demo) {
    demoTimer.t += dt;
    if (demoTimer.t > 7) {
      demoTimer.t = 0;
      demoTimer.step++;
      const view = DEMO_VIEWS[demoTimer.step % DEMO_VIEWS.length];
      engine.setView(view); sim.view = view; ui.setViewButtons(view);
      if (demoTimer.step % 2 === 1) {
        const mode = DEMO_MODES[(demoTimer.step >> 1) % DEMO_MODES.length];
        app.onMode(mode);
      }
    }
  }

  const st = engineState(sim.theta, sim.rpm);
  engine.poseEngine(sim.theta, sim.rpm);
  engine.tickCamera(dt);
  engine.render();
  ui.update(st, sim, dt, false);

  rafId = requestAnimationFrame(frame);
}

// deterministic entry points for QA
window.__render = function renderAt(t) {
  sim.running = false;
  sim.theta = ((Number(t) % 720) + 720) % 720;
  const st = engineState(sim.theta, sim.rpm);
  engine.poseEngine(sim.theta, sim.rpm);
  engine.render();
  ui.update(st, sim, 0, true);
  return window.__state();
};
// one deterministic tick: used by the demo recorder (fixed dt, no wall clock)
window.__frame = function frameAt(t, dt) {
  sim.theta = ((Number(t) % 720) + 720) % 720;
  const st = engineState(sim.theta, sim.rpm);
  engine.poseEngine(sim.theta, sim.rpm);
  engine.tickCamera(dt || 0);
  engine.render();
  ui.update(st, sim, 0, true);
  return st;
};
window.__state = function state() {
  const st = engineState(sim.theta, sim.rpm);
  return {
    theta: +st.theta.toFixed(2), cam: +st.camAngle.toFixed(2), rpm: st.rpm,
    torque: +st.torque.toFixed(1), powerKW: +st.powerKW.toFixed(1), imepBar: +(st.imep / 1e5).toFixed(2),
    active: st.activeCylinder, nextFire: st.nextFireId, nextFireDelta: +st.nextFireDelta.toFixed(1),
    cyls: st.cyls.map((c) => ({
      id: c.id, psi: +c.psi.toFixed(1), stroke: c.strokeName,
      pistonMM: +(c.pistonX * 1000).toFixed(2), pressureBar: +(c.pressure / 1e5).toFixed(2),
      liftInMM: +(c.liftIn * 1000).toFixed(2), liftExMM: +(c.liftEx * 1000).toFixed(2),
    })),
    selected: sim.selected,
  };
};
window.__setSeek = (deg) => { sim.theta = deg; };
window.__app = Object.assign(app, { ui });

let rafId = 0;
window.__stopLoop = () => cancelAnimationFrame(rafId);

rafId = requestAnimationFrame(frame);

