// Overlay UI: live readouts, charts, schematics, part inspector.
import * as THREE from 'three';
import { ENGINE, CYLINDERS, PARAM_ROWS, SOURCES, R_CRANK, ROD, BORE_R, CLEARANCE_VOL } from './params.js';
import { TAB, sampleTab, cylinderPhase, DEG, STROKES, TIMING } from './kinematics.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');

const PART_INFO = {
  block: {
    name: 'Cylinder Block', cn: '气缸体',
    role: 'Cast-iron foundation of the engine. Carries the two 45° cylinder banks, the crankshaft main bearings and all combustion forces.',
    work: 'The 90° V arrangement lets two rods share each crank throw, which is what makes the cross-plane V8 short and stiff.',
    link: 'Liners guide the pistons · main bearings support the crank · deck carries the heads.',
  },
  head: {
    name: 'Cylinder Head + Cover', cn: '气缸盖 / 气门室盖',
    role: 'Closes the combustion chambers, holds the valves, springs, rocker studs and ports.',
    work: 'One head per bank; the OHV rocker gear sits on top under the cover, fed by pushrods from the single camshaft in the valley.',
    link: 'Bolted to the block deck · intake and exhaust ports feed the manifolds.',
  },
  pistons: {
    name: 'Pistons', cn: '活塞',
    role: 'Moving walls of the combustion chamber. Transfer gas pressure to the connecting rod.',
    work: 'Position follows the exact slider-crank solution x = r(1−cosθ) + l − √(l²−r²sin²θ); three rings seal the bore.',
    link: 'Wrist pin connects to the rod small end; skirt runs in the liner.',
  },
  rods: {
    name: 'Connecting Rods', cn: '连杆',
    role: 'Convert the piston’s reciprocating motion into crankshaft rotation.',
    work: 'Big end rides on the crank pin, small end on the wrist pin. The rod angle is asin(r·sinθ / l).',
    link: 'Shares each crank throw with the opposite-bank rod.',
  },
  crank: {
    name: 'Crankshaft', cn: '曲轴',
    role: 'The single state variable of this model: every part is posed from its angle.',
    work: 'Cross-plane throws at 0°/90°/180°/270°, counterweighted between each pair of cylinders; fires every 90° of crank rotation.',
    link: 'Flywheel at the rear, damper at the front, rods on the pins.',
  },
  cam: {
    name: 'Camshaft', cn: '凸轮轴',
    role: 'Opens the valves through lifters, pushrods and rockers.',
    work: 'Turns at exactly half crank speed. Each lobe’s nose reaches the lifter at the valve’s peak-lift crank angle.',
    link: 'Lifter → pushrod → rocker → valve stem.',
  },
  valves: {
    name: 'Valves + Springs', cn: '气门 / 气门弹簧',
    role: 'Seal the chamber and let charge in / exhaust out.',
    work: 'Lift comes from the cam profile × 1.5 rocker ratio; springs close the valve against the seat.',
    link: 'Driven by rockers, sealed on the head seat, opening into the chamber.',
  },
  intake: {
    name: 'Intake System', cn: '进气系统',
    role: 'Distributes air/fuel mixture from the throttle body to all eight cylinders.',
    work: 'Plenum + eight tuned runners; the throttle plate area sets the modelled intake pressure.',
    link: 'Feeds the intake ports on the inner faces of both heads.',
  },
  exhaust: {
    name: 'Exhaust System', cn: '排气系统',
    role: 'Carries burned gas away from each cylinder into the collectors.',
    work: 'Four primary pipes per bank merge into a collector; gas leaves at ~1.1 bar in this model.',
    link: 'Bolted to the outer face of each head.',
  },
};

function chartSetup(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function initUI(app) {
  const { sim, engine } = app;
  const css = getComputedStyle(document.documentElement);
  const C = {
    ink: '#16191c', muted: '#78828d', line: '#e6eaee', grid: '#eef1f4',
    red: '#d3382a', blue: '#2f78c8', orange: '#df6a24', grey: '#aab3bc', green: '#2e8b57',
  };

  // ---------------------------------------------------------- static content
  $('paramTable').innerHTML = PARAM_ROWS.map((r) => `
    <tr><td>${r.label}</td><td>${r.value}<span class="tag-${r.tag === 'published' ? 'pub' : r.tag === 'derived' ? 'der' : 'est'}">${r.tag[0].toUpperCase()}</span></td></tr>
  `).join('');
  $('sources').innerHTML = SOURCES.map((s) => `<div style="margin-bottom:4px"><b style="color:#5a646e">${s.id}</b> · ${s.label}</div>`).join('')
    + '<div style="margin-top:6px">P = published · D = derived · E = estimated. Kinematics are exact slider-crank; gas pressure, torque and fuel flow come from a single-zone model, not CFD and not measured data.</div>';

  const chips = $('chips');
  ENGINE.firingOrder.forEach((id) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.dataset.cyl = id;
    b.innerHTML = `${id}${id === 1 ? '<small>01</small>' : id === 8 ? '<small>08</small>' : id === 4 ? '<small>04</small>' : id === 3 ? '<small>03</small>' : id === 6 ? '<small>06</small>' : id === 5 ? '<small>05</small>' : id === 7 ? '<small>07</small>' : '<small>02</small>'}`;
    b.addEventListener('click', () => app.onSelectCylinder(id, true));
    chips.appendChild(b);
  });
  const pick = $('cylPick');
  for (let i = 1; i <= 8; i++) {
    const b = document.createElement('button');
    b.textContent = i; b.dataset.cyl = i;
    b.addEventListener('click', () => app.onSelectCylinder(i, true));
    pick.appendChild(b);
  }
  const ticks = $('tlTicks');
  [0, 180, 360, 540, 720].forEach((deg) => {
    const s = document.createElement('span');
    s.style.left = `${(deg / 720) * 100}%`;
    s.textContent = `${deg}°`;
    ticks.appendChild(s);
  });

  // events
  $('btnPlay').addEventListener('click', () => app.onPlay());
  $('btnStepFwd').addEventListener('click', () => app.onStep(1));
  $('btnStepBack').addEventListener('click', () => app.onStep(-1));
  $('btnReset').addEventListener('click', () => app.onReset());
  $('btnLoop').addEventListener('click', () => app.onLoop());
  $('btnDemo').addEventListener('click', () => app.onDemo());
  $('rpmSlider').addEventListener('input', (e) => app.onRpm(Number(e.target.value)));
  $('speedSlider').addEventListener('input', (e) => app.onSpeedSlider(Number(e.target.value)));
  $('speedSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.onSpeed(Number(b.dataset.speed), b);
  });
  $('viewBtns').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.onView(b.dataset.view);
  });
  $('camRow').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.onView(b.dataset.view);
  });
  $('cutRow').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.onMode(b.dataset.mode);
  });
  $('sectionSlider').addEventListener('input', (e) => app.onSection(Number(e.target.value)));
  $('partRow').parentElement.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-part]'); if (!b) return;
    app.onPart(b.dataset.part);
  });
  $('resetParts').addEventListener('click', () => app.onShowAll());
  $('toggleLabels').addEventListener('click', () => app.onLabels());
  $('mHide').addEventListener('click', () => app.onHidePart());
  $('mShowAll').addEventListener('click', () => app.onShowAll());
  $('modalClose').addEventListener('click', () => $('partModal').classList.remove('show'));

  const tl = $('tlTrack');
  let dragging = false;
  const seek = (e) => {
    const r = tl.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    app.onSeek(f * 720);
  };
  tl.addEventListener('pointerdown', (e) => { dragging = true; tl.setPointerCapture(e.pointerId); seek(e); });
  tl.addEventListener('pointermove', (e) => { if (dragging) seek(e); });
  tl.addEventListener('pointerup', () => { dragging = false; });
  tl.addEventListener('pointercancel', () => { dragging = false; });

  // 3D picking
  const glCanvas = $('gl');
  let down = null;
  glCanvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  glCanvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 5) return;
    const r = glCanvas.getBoundingClientRect();
    const ndc = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
    const id = app.onPick(ndc);
    if (id) app.onSelectCylinder(id, false);
  });

  // labels
  const labelDefs = [
    { key: 'crank', text: 'CRANKSHAFT', world: [-0.29, -0.035, 0.12] },
    { key: 'cam', text: 'CAMSHAFT', world: [0.245, 0.112, 0.012] },
    { key: 'piston', text: 'PISTON', cyl: true },
    { key: 'rod', text: 'CONNECTING ROD', world: [0.055, 0.06, 0.07] },
    { key: 'intake', text: 'INTAKE MANIFOLD', world: [0.11, 0.345, 0.07] },
    { key: 'exhaust', text: 'EXHAUST HEADER', world: [0.16, 0.085, 0.21] },
    { key: 'fly', text: 'FLYWHEEL', world: [0.30, 0.10, 0.14] },
    { key: 'valve', text: 'VALVES', world: [-0.10, 0.30, 0.12] },
  ];
  const labelEls = labelDefs.map((d) => {
    const el = document.createElement('div');
    el.className = 'lbl tiny';
    el.innerHTML = `<b>${d.text}</b>`;
    el.addEventListener('click', () => app.onPart(d.key === 'rod' ? 'rods' : d.key === 'fly' ? 'crank' : d.key === 'piston' ? 'pistons' : d.key === 'valve' ? 'valves' : d.key));
    $('labels').appendChild(el);
    return { def: d, el };
  });

  // ---------------------------------------------------------- update helpers
  let lastUI = 0;
  let lastVals = {};
  const setText = (id, txt) => {
    if (lastVals[id] === txt) return;
    lastVals[id] = txt;
    const el = $(id); if (el) el.textContent = txt;
  };
  const setHTML = (id, html) => {
    if (lastVals[id] === html) return;
    lastVals[id] = html;
    const el = $(id); if (el) el.innerHTML = html;
  };

  function drawSliderCrank(st, cyl) {
    const cv = $('scCanvas');
    const { ctx, w, h } = chartSetup(cv);
    const cx = w * 0.42, cy = h * 0.74;
    const scale = (h * 0.58) / (R_CRANK + ROD);
    const rpx = R_CRANK * scale, lpx = ROD * scale;
    const bore = BORE_R * scale * 1.15;
    const tdcY = cy - (R_CRANK + ROD) * scale;
    const bdcY = cy - (ROD - R_CRANK) * scale;

    // cylinder walls
    ctx.strokeStyle = '#b9c2cb'; ctx.lineWidth = 5; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(cx - bore, tdcY); ctx.lineTo(cx - bore, cy + 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + bore, tdcY); ctx.lineTo(cx + bore, cy + 4); ctx.stroke();
    ctx.strokeStyle = '#e3e8ed'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - bore, tdcY); ctx.lineTo(cx + bore, tdcY); ctx.stroke();

    // TDC / BDC marks and stroke dimension
    ctx.setLineDash([3, 3]); ctx.strokeStyle = '#dfe4e9';
    ctx.beginPath(); ctx.moveTo(cx - bore - 4, tdcY); ctx.lineTo(cx + bore + 20, tdcY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - bore - 4, bdcY); ctx.lineTo(cx + bore + 20, bdcY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#c9d0d7'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx + bore + 13, tdcY); ctx.lineTo(cx + bore + 13, bdcY); ctx.stroke();
    ctx.fillStyle = '#9aa4ae'; ctx.font = '7px Consolas, monospace';
    ctx.save(); ctx.translate(cx + bore + 17, (tdcY + bdcY) / 2);
    ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center';
    ctx.fillText('STROKE 88.4', 0, 0); ctx.restore();
    ctx.fillStyle = '#9aa4ae'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('TDC', cx - bore - 8, tdcY + 3);
    ctx.fillText('BDC', cx - bore - 8, bdcY + 3);
    ctx.textAlign = 'left';

    // crank circle
    ctx.strokeStyle = '#e7ebef'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, rpx, 0, Math.PI * 2); ctx.stroke();
    const delta = cyl.delta * DEG;
    const pinX = cx + Math.sin(delta) * rpx;
    const pinY = cy - Math.cos(delta) * rpx;
    const pistonY = cy - (R_CRANK * Math.cos(delta) + Math.sqrt(ROD * ROD - R_CRANK * R_CRANK * Math.sin(delta) ** 2)) * scale;

    // rod
    ctx.strokeStyle = '#8d97a2'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pinX, pinY); ctx.lineTo(cx, pistonY); ctx.stroke();
    // piston
    ctx.fillStyle = '#4d5763';
    ctx.fillRect(cx - bore + 2, pistonY - 9, bore * 2 - 4, 16);
    ctx.fillStyle = '#9aa4ae';
    ctx.fillRect(cx - bore + 2, pistonY - 9, bore * 2 - 4, 2.5);
    ctx.strokeStyle = '#30363d'; ctx.lineWidth = 1;
    for (let k = 1; k <= 3; k++) {
      ctx.beginPath(); ctx.moveTo(cx - bore + 2, pistonY - 9 + k * 3.2); ctx.lineTo(cx + bore - 2, pistonY - 9 + k * 3.2); ctx.stroke();
    }
    // crank arm + pin
    ctx.strokeStyle = '#3d4650'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(pinX, pinY); ctx.stroke();
    ctx.fillStyle = '#22262a'; ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(pinX, pinY, 4.4, 0, Math.PI * 2); ctx.fill();
    // angle arc
    ctx.strokeStyle = C.red; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(cx, cy, rpx * 0.55, -Math.PI / 2, -Math.PI / 2 + delta, delta > Math.PI); ctx.stroke();

    // readouts
    ctx.fillStyle = '#3c444c'; ctx.font = '9px Consolas, monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(`θ ${fmt(cyl.delta, 1)}°`, 8, 14);
    ctx.fillStyle = '#8892a0'; ctx.font = '8px Consolas, monospace';
    ctx.fillText(`x ${(cyl.pistonX * 1000).toFixed(1)} mm`, 8, 26);
    ctx.fillText(`β ${(Math.asin(R_CRANK * Math.sin(delta) / ROD) / DEG).toFixed(1)}°`, 8, 38);
  }

  function drawCrossPlane(st, cyl) {
    const cv = $('cpCanvas');
    const { ctx, w, h } = chartSetup(cv);
    const cx = w * 0.5, cy = h * 0.52, R = Math.min(w, h) * 0.245;
    // rotation ring
    ctx.strokeStyle = '#e6eaee'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.62, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#c2cad2';
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.62, -0.62, 0.12); ctx.stroke();
    const ax = cx + Math.cos(0.12) * R * 1.62, ay = cy + Math.sin(0.12) * R * 1.62;
    ctx.fillStyle = '#c2cad2';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - 6, ay - 3); ctx.lineTo(ax - 1, ay - 8); ctx.fill();
    ctx.fillStyle = '#b0b8c0'; ctx.font = '7px Consolas, monospace';
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('ROTATION', w - 8, 11);
    // throw circle
    ctx.strokeStyle = '#eef1f4';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    for (let station = 0; station < 4; station++) {
      const left = CYLINDERS.find((c) => c.station === station && c.bank === 'L');
      const right = CYLINDERS.find((c) => c.station === station && c.bank === 'R');
      const a = (left.pinPhase0 - st.theta) * DEG;
      const px = cx + Math.sin(a) * R, py = cy - Math.cos(a) * R;
      const active = left.id === st.activeCylinder || right.id === st.activeCylinder;
      const sel = left.id === sim.selected || right.id === sim.selected;
      ctx.strokeStyle = active ? 'rgba(211,56,42,.55)' : '#d5dbe2'; ctx.lineWidth = active ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2);
      ctx.fillStyle = active ? C.red : sel ? '#22262a' : '#fff';
      ctx.strokeStyle = active ? C.red : sel ? '#22262a' : '#c6ced7';
      ctx.lineWidth = 1;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = active ? '#fff' : '#3c444c';
      ctx.font = '7.5px Consolas, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${left.id}·${right.id}`, px, py + 0.5);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    ctx.fillStyle = '#8892a0'; ctx.font = '7.5px Consolas, monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('90° THROWS', 8, 12);
    ctx.fillStyle = '#b0b8c0'; ctx.font = '7px Consolas, monospace';
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('ROTATION', w - 8, 11);
  }

  function drawPressure(st, cyl) {
    const cv = $('pChart');
    const { ctx, w, h } = chartSetup(cv);
    const L = 26, R = 6, T = 6, B = 14;
    const pw = w - L - R, ph = h - T - B;
    const yMax = 60;
    const X = (deg) => L + (deg / 720) * pw;
    const Y = (bar) => T + ph - Math.min(1, bar / yMax) * ph;
    // phase bands
    const bands = [['INTAKE', 0, 180, '#eef5fc'], ['COMP.', 180, 360, '#f2f4f6'], ['POWER', 360, 540, '#fdf1ec'], ['EXHAUST', 540, 720, '#f6f1ec']];
    bands.forEach(([label, a, b, col]) => {
      ctx.fillStyle = col; ctx.fillRect(X(a), T, X(b) - X(a), ph);
      ctx.fillStyle = '#b3bcc5'; ctx.font = '7px Consolas, monospace';
      ctx.fillText(label, X(a) + 3, T + ph - 4);
    });
    ctx.strokeStyle = '#e6eaee'; ctx.lineWidth = 1;
    for (let bar = 0; bar <= yMax; bar += 20) {
      ctx.beginPath(); ctx.moveTo(L, Y(bar)); ctx.lineTo(w - R, Y(bar)); ctx.stroke();
      ctx.fillStyle = '#9aa4ae'; ctx.font = '7px Consolas, monospace'; ctx.textAlign = 'right';
      ctx.fillText(String(bar), L - 3, Y(bar) + 2.5);
    }
    ctx.textAlign = 'left';
    ctx.strokeStyle = C.red; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let deg = 0; deg <= 720; deg += 1.5) {
      const p = sampleTab(TAB.pressure, (deg + cyl.fireOffset) % 720) / 1e5;
      const x = X(deg), y = Y(p);
      if (deg === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // current marker
    const psi = cyl.psi;
    const cp = cyl.pressure / 1e5;
    const mx = X(psi), my = Y(cp);
    ctx.strokeStyle = 'rgba(211,56,42,.45)'; ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(mx, T); ctx.lineTo(mx, T + ph); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16191c'; ctx.font = '7.5px Consolas, monospace';
    ctx.fillText(`${cp.toFixed(1)} bar`, Math.min(w - 52, mx + 6), Math.max(9, my - 5));
    // peak
    const pp = TAB.peakPressure / 1e5;
    ctx.strokeStyle = 'rgba(60,70,80,.25)'; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(L, Y(pp)); ctx.lineTo(w - R, Y(pp)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#6b7580'; ctx.font = '7px Consolas, monospace';
    ctx.fillText(`peak ${pp.toFixed(1)} bar`, L + 4, Y(pp) - 3);
    ctx.fillStyle = '#9aa4ae'; ctx.font = '7px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('°CA', w - R, h - 2);
    ctx.textAlign = 'left';
  }

  function drawValves(st, cyl) {
    const cv = $('vChart');
    const { ctx, w, h } = chartSetup(cv);
    const L = 24, R = 6, T = 8, B = 13;
    const pw = w - L - R, ph = h - T - B;
    const vMax = 12.5;
    const X = (deg) => L + (deg / 720) * pw;
    const Y = (mm) => T + ph - Math.min(1, mm / vMax) * ph;
    // overlap band
    const ovA = 720 + ENGINE.ivo, ovB = ENGINE.evc; // 708..732 -> wrap
    ctx.fillStyle = '#f2f0e8';
    ctx.fillRect(X(0), T, X(Math.min(720, ovB)) - X(0), ph);
    ctx.fillRect(X(ovA), T, X(720) - X(ovA), ph);
    ctx.strokeStyle = '#e6eaee';
    for (let mm = 0; mm <= 12; mm += 4) {
      ctx.beginPath(); ctx.moveTo(L, Y(mm)); ctx.lineTo(w - R, Y(mm)); ctx.stroke();
      ctx.fillStyle = '#9aa4ae'; ctx.font = '7px Consolas, monospace'; ctx.textAlign = 'right';
      ctx.fillText(String(mm), L - 3, Y(mm) + 2.5);
    }
    ctx.textAlign = 'left';
    const plot = (arr, color) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let deg = 0; deg <= 720; deg += 1.5) {
        const p = sampleTab(arr, (deg + cyl.fireOffset) % 720) * 1000;
        const x = X(deg), y = Y(p);
        if (deg === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    plot(TAB.liftIn, C.blue);
    plot(TAB.liftEx, C.orange);
    // current line
    const mx = X(cyl.psi);
    ctx.strokeStyle = 'rgba(211,56,42,.5)'; ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(mx, T); ctx.lineTo(mx, T + ph); ctx.stroke(); ctx.setLineDash([]);
    // current dots
    ctx.fillStyle = C.blue; ctx.beginPath(); ctx.arc(mx, Y(cyl.liftIn * 1000), 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.orange; ctx.beginPath(); ctx.arc(mx, Y(cyl.liftEx * 1000), 2.6, 0, Math.PI * 2); ctx.fill();
    // legend
    ctx.font = '7px Consolas, monospace';
    ctx.fillStyle = C.blue; ctx.fillText('INTAKE', w - 92, T + 6);
    ctx.fillStyle = C.orange; ctx.fillText('EXHAUST', w - 50, T + 6);
    ctx.fillStyle = '#9aa4ae'; ctx.fillText('mm', 2, T + 4);
    ctx.fillStyle = '#b0b8c0'; ctx.textAlign = 'center';
    ctx.fillText('OVERLAP', X(360) - 30, h - 3);
  }

  function drawPV(st, cyl) {
    const cv = $('pvChart');
    const { ctx, w, h } = chartSetup(cv);
    const L = 26, R = 8, T = 8, B = 14;
    const pw = w - L - R, ph = h - T - B;
    const vMax = CLEARANCE_VOL + Math.PI * BORE_R * BORE_R * ENGINE.stroke;
    const yMax = 60;
    const X = (v) => L + (v / vMax) * pw;
    const Y = (bar) => T + ph - Math.min(1, bar / yMax) * ph;
    ctx.strokeStyle = '#e6eaee';
    for (let bar = 0; bar <= yMax; bar += 20) {
      ctx.beginPath(); ctx.moveTo(L, Y(bar)); ctx.lineTo(w - R, Y(bar)); ctx.stroke();
      ctx.fillStyle = '#9aa4ae'; ctx.font = '7px Consolas, monospace'; ctx.textAlign = 'right';
      ctx.fillText(String(bar), L - 3, Y(bar) + 2.5);
    }
    ctx.textAlign = 'left';
    const n = 1441;
    ctx.strokeStyle = C.red; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const psi = (i / n) * 720;
      const p = sampleTab(TAB.pressure, psi) / 1e5;
      const v = sampleTab(TAB.volume, psi);
      const x = X(v), y = Y(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // current
    const cx = X(cyl.volume), cyy = Y(cyl.pressure / 1e5);
    ctx.fillStyle = '#22262a'; ctx.beginPath(); ctx.arc(cx, cyy, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(34,38,42,.25)'; ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(cx, T + ph); ctx.lineTo(cx, cyy); ctx.lineTo(L, cyy); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#9aa4ae'; ctx.font = '7px Consolas, monospace';
    ctx.fillText('bar', 2, T + 5);
    ctx.textAlign = 'right'; ctx.fillText('V (cm³)', w - R, h - 2);
    ctx.textAlign = 'left';
    ctx.fillText('TDC', X(CLEARANCE_VOL) + 2, h - 2);
  }

  // ---------------------------------------------------------- main update
  function update(st, s, dt, force) {
    const cyl = st.cyls.find((c) => c.id === s.selected) || st.cyls[0];
    const now = performance.now();
    const throttle = 45; // ms
    const heavy = force || now - lastUI > throttle;
    if (!heavy) return;
    lastUI = now;

    setText('rpmBig', String(Math.round(st.rpm)));
    $('rpmBar').style.width = `${(st.rpm / ENGINE.rpmMax) * 100}%`;
    setText('crankDeg', `${st.theta.toFixed(1)}°`);
    setText('camDeg', `${st.camAngle.toFixed(1)}°`);
    setText('visRpm', (st.rpm * s.speed).toFixed(0));
    setText('speedTxt', speedLabel(s.speed));
    setText('speedCustom', speedLabel(s.speed));
    setText('simTime', `${s.simTime.toFixed(3)} s`);
    if (document.activeElement !== $('speedSlider')) {
      const lo = Math.log10(1 / 240), hi = 0;
      const t = ((Math.log10(Math.max(1 / 240, s.speed)) - lo) / (hi - lo)) * 100;
      $('speedSlider').value = String(Math.max(0, Math.min(100, t)));
    }

    setHTML('scCyl', `CYL ${cyl.id} · ${cyl.bank} BANK`);
    setText('scAngle', `${cyl.delta.toFixed(0)}°`);
    drawSliderCrank(st, cyl);
    drawCrossPlane(st, cyl);

    // right panel
    setText('cylNo', String(cyl.id));
    setText('cylBank', `${cyl.bank === 'L' ? 'LEFT' : 'RIGHT'} BANK · ${['FRONT', '', 'MID', 'REAR'][cyl.station] || 'MID-REAR'}`);
    setText('cylPhase', `${cyl.psi.toFixed(0)}°`);
    setText('strokeName', STROKES[cyl.stroke]);
    setText('cylPressure', (cyl.pressure / 1e5).toFixed(1));
    const sEls = $('strokeList').children;
    for (let i = 0; i < 4; i++) {
      sEls[i].className = i === cyl.stroke ? 'on' : i < cyl.stroke ? 'past' : '';
    }
    setHTML('dPiston', `${(cyl.pistonX * 1000).toFixed(1)}<small>mm</small>`);
    setHTML('dSpeed', `${cyl.pistonV.toFixed(2)}<small>m/s</small>`);
    setHTML('dVol', `${(cyl.volume * 1e6).toFixed(1)}<small>cm³</small>`);
    setHTML('dTemp', `${cyl.temp.toFixed(0)}<small>K</small>`);
    setHTML('dIV', `${(cyl.liftIn * 1000).toFixed(2)}<small>mm</small>`);
    setHTML('dEV', `${(cyl.liftEx * 1000).toFixed(2)}<small>mm</small>`);
    setText('dIgn', cyl.igniting ? 'FIRING' : cyl.psi < 345 ? `${(345 - cyl.psi).toFixed(0)}° BTDC` : '—');
    setHTML('dBurn', `${(cyl.burn * 100).toFixed(0)}<small>%</small>`);

    setText('oTorque', st.torque.toFixed(0));
    setText('oPower', st.powerKW.toFixed(0));
    setText('oFuel', st.fuelLh.toFixed(1));
    setText('oTemp', st.coolantC.toFixed(0));

    drawPressure(st, cyl);
    drawValves(st, cyl);
    drawPV(st, cyl);

    // header / transport state
    $('live').classList.toggle('paused', !s.running);
    setText('liveTxt', s.running ? 'RUNNING' : 'PAUSED');
    $('btnPlay').classList.toggle('on', s.running);
    $('btnLoop').classList.toggle('on', s.loop);
    $('btnDemo').classList.toggle('on', s.demo);

    // chips
    [...$('chips').children].forEach((b) => {
      const id = Number(b.dataset.cyl);
      b.classList.toggle('active', id === st.activeCylinder);
      b.classList.toggle('sel', id === s.selected);
    });
    [...$('cylPick').children].forEach((b) => b.classList.toggle('on', Number(b.dataset.cyl) === s.selected));

    // bottom readouts
    setText('tlAngle', `${st.theta.toFixed(1)}°`);
    setText('tlCam', `${st.camAngle.toFixed(1)}°`);
    setText('tlNext', `CYL ${st.nextFireId} · ${st.nextFireDelta.toFixed(0)}°`);
    setText('tlCycle', String(st.cycle + 1));
    $('tlFill').style.width = `${(st.theta / 720) * 100}%`;
    $('tlThumb').style.left = `calc(${(st.theta / 720) * 100}% - 1px)`;

    updateLabels(st, cyl);
    updatePartModal(st, cyl);
  }

  function speedLabel(sp) {
    if (sp >= 1) return '1 ×';
    const den = Math.round(1 / sp);
    if (Math.abs(den - 1 / sp) < 1e-6) return `1/${den} ×`;
    return `${sp.toFixed(2)} ×`;
  }

  function updateLabels(st, cyl) {
    if (!sim.labels) { labelEls.forEach((l) => l.el.style.display = 'none'); return; }
    const rect = $('gl').getBoundingClientRect();
    const v = new THREE.Vector3();
    labelEls.forEach(({ def, el }) => {
      let wx, wy, wz;
      if (def.cyl) {
        const c = cyl;
        const d = (ENGINE.stroke / 2 + ENGINE.rodLength) - c.pistonX + 0.05;
        wx = c.xCyl + 0.015; wy = d * 0.7071; wz = (c.bank === 'R' ? 1 : -1) * d * 0.7071;
      } else { [wx, wy, wz] = def.world; }
      v.set(wx, wy, wz).project(engine.camera);
      if (v.z > 1) { el.style.display = 'none'; return; }
      const x = (v.x * 0.5 + 0.5) * rect.width;
      const y = (-v.y * 0.5 + 0.5) * rect.height;
      if (x < 30 || x > rect.width - 30 || y < 20 || y > rect.height - 20) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    });
  }

  let modalKey = null;
  function updatePartModal(st, cyl) {
    if (!modalKey) return;
    const live = $('mLive');
    if (modalKey === 'pistons') live.textContent = `CYL ${cyl.id} · ${cyl.strokeName} · ${(cyl.pistonX * 1000).toFixed(1)} mm from TDC · ${cyl.pistonV.toFixed(2)} m/s`;
    else if (modalKey === 'crank') live.textContent = `θ ${st.theta.toFixed(1)}° · ${st.rpm} rpm · throw phase ${(st.theta % 360).toFixed(0)}°`;
    else if (modalKey === 'cam') live.textContent = `cam ${st.camAngle.toFixed(1)}° · half crank speed · lift I ${(cyl.liftIn * 1000).toFixed(2)} mm`;
    else if (modalKey === 'valves') live.textContent = `intake ${(cyl.liftIn * 1000).toFixed(2)} mm · exhaust ${(cyl.liftEx * 1000).toFixed(2)} mm`;
    else live.textContent = `θ ${st.theta.toFixed(1)}° · cycle ${st.cycle + 1} · ${st.rpm} rpm`;
  }

  function showPartModal(key) {
    const info = PART_INFO[key];
    if (!info) return;
    modalKey = key;
    $('mTitle').textContent = info.name;
    $('mSub').textContent = info.cn;
    $('mRole').textContent = info.role;
    $('mWork').textContent = info.work;
    $('mLive').textContent = '';
    $('partModal').classList.add('show');
  }
  function hidePartModal() { modalKey = null; $('partModal').classList.remove('show'); }

  return {
    update, showPartModal, hidePartModal,
    setSpeedButtons(sp) {
      [...$('speedSeg').children].forEach((b) => b.classList.toggle('on', Math.abs(Number(b.dataset.speed) - sp) < 1e-6));
    },
    setViewButtons(view) {
      [...$('viewBtns').children].forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    },
    setModeButtons(mode) {
      [...$('cutRow').children].forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    },
    setPartButtons(part) {
      document.querySelectorAll('#partRow [data-part], .panel3d [data-part]').forEach((b) => {
        b.classList.toggle('on', b.dataset.part === part);
      });
      document.querySelectorAll('.panel3d [data-part]').forEach((b) => {
        b.style.opacity = part && b.dataset.part !== part ? 0.55 : 1;
      });
    },
    setLabelState(on) { $('toggleLabels').classList.toggle('on', on); },
  };
}
