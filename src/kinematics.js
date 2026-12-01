// Pure numeric model of the engine. No three.js, no DOM.
// One input drives everything: crank angle theta (0..720 deg) and engine rpm.
import {
  ENGINE, R_CRANK, ROD, PISTON_AREA, CLEARANCE_VOL, DISPLACEMENT_CYL,
  CYLINDERS, FIRE_OFFSET,
} from './params.js';

export const DEG = Math.PI / 180;

export const STROKES = ['INTAKE', 'COMPRESSION', 'POWER', 'EXHAUST'];
export const STROKE_CN = ['进气', '压缩', '做功', '排气'];

// --- slider-crank ---------------------------------------------------------
// Piston displacement from TDC for a crank angle delta (rad, 0 = TDC).
export function pistonTravel(delta) {
  const s = Math.sin(delta);
  return R_CRANK * (1 - Math.cos(delta)) + ROD - Math.sqrt(ROD * ROD - R_CRANK * R_CRANK * s * s);
}
// Distance from crank centre to piston pin along the bore axis.
export function pinDistance(delta) {
  const s = Math.sin(delta);
  return R_CRANK * Math.cos(delta) + Math.sqrt(ROD * ROD - R_CRANK * R_CRANK * s * s);
}
export function cylinderVolume(delta) {
  return CLEARANCE_VOL + PISTON_AREA * pistonTravel(delta);
}

// --- fast tables (0.5 deg) ------------------------------------------------
const STEP = 0.5;
const N360 = Math.round(360 / STEP) + 1;
const N720 = Math.round(720 / STEP) + 1;

export const TAB = {
  step: STEP,
  x: new Float64Array(N360),        // m from TDC
  v: new Float64Array(N360),        // m per rad/s
  aRod: new Float64Array(N360),     // rod angle, rad
  liftIn: new Float64Array(N720),   // m
  liftEx: new Float64Array(N720),   // m
  camIn: new Float64Array(N720),    // cam lobe lift, m
  camEx: new Float64Array(N720),
  pressure: new Float64Array(N720), // Pa  (single-zone model)
  temp: new Float64Array(N720),     // K
  burn: new Float64Array(N720),     // 0..1 mass fraction burned
  volume: new Float64Array(N720),   // m^3
  workPerCyl: 0,
  imep: 0,
  peakPressure: 0,
  peakPressureAngle: 0,
  peakTemp: 0,
};

for (let i = 0; i < N360; i++) {
  const d = i * STEP * DEG;
  const x = pistonTravel(d);
  const s = Math.sin(d);
  TAB.x[i] = x;
  // dx/ddelta
  const root = Math.sqrt(ROD * ROD - R_CRANK * R_CRANK * s * s);
  const dx = R_CRANK * Math.sin(d) + (R_CRANK * R_CRANK * Math.sin(d) * Math.cos(d)) / root;
  TAB.v[i] = dx; // per rad/s
  TAB.aRod[i] = Math.asin((R_CRANK * s) / root);
}
// acceleration table by central difference of velocity (per rad^2/s^2)
TAB.acc = new Float64Array(N360);
for (let i = 0; i < N360; i++) {
  const i0 = (i - 1 + (N360 - 1)) % (N360 - 1);
  const i1 = (i + 1) % (N360 - 1);
  TAB.acc[i] = (TAB.v[i1] - TAB.v[i0]) / (2 * STEP * DEG);
}

function sample(arr, deg) {
  const n = arr.length - 1;
  const f = ((deg % (n * STEP)) + n * STEP) % (n * STEP) / STEP;
  const i = Math.floor(f);
  const t = f - i;
  return arr[i] * (1 - t) + arr[(i + 1) % n] * t;
}
export function sampleTab(arr, deg) { return sample(arr, deg); }

// --- valve events ---------------------------------------------------------
const IVO = ENGINE.ivo;              // -12
const IVC = ENGINE.ivc;              // 228
const EVO = ENGINE.evo;              // 488
const EVC = ENGINE.evc;              // 732
const INT_DUR = IVC - IVO;           // 240
const EXH_DUR = EVC - EVO;           // 244
const LIFT_IN = ENGINE.valveLiftIntake;
const LIFT_EX = ENGINE.valveLiftExhaust;
const CAM_IN = ENGINE.camLobeLiftIntake;
const CAM_EX = ENGINE.camLobeLiftExhaust;

export function camProfile(u) { // u 0..1 across the event
  if (u <= 0 || u >= 1) return 0;
  const s = Math.sin(Math.PI * u);
  return s * s * (1 - 0.12 * Math.cos(Math.PI * (2 * u - 1))); // slightly broader nose
}

export function valveLift(psi, intake) {
  const start = intake ? IVO : EVO;
  const dur = intake ? INT_DUR : EXH_DUR;
  let u = (psi - start) % 720;
  if (u < 0) u += 720;
  if (u > dur) return 0;
  return camProfile(u / dur);
}

for (let i = 0; i < N720; i++) {
  const psi = i * STEP;
  const uIn = ((psi - IVO) % 720 + 720) % 720 / INT_DUR;
  const uEx = ((psi - EVO) % 720 + 720) % 720 / EXH_DUR;
  const li = uIn <= 1 ? camProfile(uIn) : 0;
  const le = uEx <= 1 ? camProfile(uEx) : 0;
  TAB.liftIn[i] = li * LIFT_IN;
  TAB.liftEx[i] = le * LIFT_EX;
  TAB.camIn[i] = li * CAM_IN;
  TAB.camEx[i] = le * CAM_EX;
  TAB.volume[i] = cylinderVolume((psi % 360) * DEG);
}

// --- single-zone cylinder model (simplified, not CFD) ---------------------
// Intake at 0.88 bar, polytropic compression, Wiebe heat release, polytropic
// expansion, blowdown and exhaust at slightly above ambient.
const R_GAS = 287, CV0 = 718;
const P_IN = 0.88e5, T_IN = 330;
const P_EXH = 1.15e5;
const N_COMP = 1.34, N_EXP = 1.30;
// Ignition is 15 deg before firing TDC (psi = 360)
const IGN_PSI = 345;
const BURN_DUR = ENGINE.burnDuration;
const Q_IN_PER_KG = 3.98e6; // J/kg of charge, tuned for ~11 bar IMEP
// effective specific heat rises with temperature (stand-in for dissociation),
// keeps the single-zone peak temperature in a realistic range
const cvAt = (t) => CV0 + 0.50 * Math.max(0, t - 300);

{
  const ivcIdx = Math.round(IVC / STEP);
  const V1 = TAB.volume[ivcIdx];
  const p1 = 0.90e5, t1 = 340;
  const m = (p1 * V1) / (R_GAS * t1);
  const pAt = new Float64Array(N720);
  const tAt = new Float64Array(N720);
  const bAt = new Float64Array(N720);

  // intake & exhaust filler + compression
  for (let i = 0; i < N720; i++) {
    const psi = i * STEP;
    const V = TAB.volume[i];
    if (psi <= IVC) {
      pAt[i] = P_IN * (1 + 0.04 * Math.cos((psi / IVC) * Math.PI));
      tAt[i] = T_IN + 14 * (psi / Math.max(1, IVC));
      bAt[i] = 0;
    } else if (psi <= IGN_PSI) {
      const ratio = V1 / V;
      pAt[i] = p1 * Math.pow(ratio, N_COMP);
      tAt[i] = t1 * Math.pow(ratio, N_COMP - 1);
      bAt[i] = 0;
    }
  }
  // combustion + expansion integrated at table resolution
  let p = pAt[Math.round(IGN_PSI / STEP)];
  let t = tAt[Math.round(IGN_PSI / STEP)];
  const iIgn = Math.round(IGN_PSI / STEP);
  const iEvo = Math.round(EVO / STEP);
  for (let i = iIgn; i < iEvo; i++) {
    if (i > iIgn) {
      const psiA = (i - 0.5) * STEP;
      const u = Math.min(1, Math.max(0, (psiA - IGN_PSI) / BURN_DUR));
      const dxb = u > 0 && u < 1
        ? (1 - Math.exp(-5 * Math.pow(u, 3))) - (1 - Math.exp(-5 * Math.pow(Math.max(0, u - STEP / BURN_DUR), 3)))
        : 0;
      const dQ = dxb * Q_IN_PER_KG * m;
      const dV = TAB.volume[i] - TAB.volume[i - 1];
      t += (dQ - p * dV) / (m * cvAt(t));
      p = (m * R_GAS * t) / TAB.volume[i];
      const xb = 1 - Math.exp(-5 * Math.pow(u, 3));
      bAt[i] = u <= 0 ? 0 : u >= 1 ? 1 : xb;
    }
    pAt[i] = p; tAt[i] = t;
  }
  pAt[iEvo] = p; tAt[iEvo] = t; bAt[iEvo] = 1;
  // expansion already produced by the loop (heat release ends inside it)
  // blowdown 488..540
  const pEvo = pAt[iEvo], tEvo = tAt[iEvo];
  for (let i = iEvo + 1; i < N720; i++) {
    const psi = i * STEP;
    if (psi <= 540) {
      const k = (psi - EVO) / 52;
      pAt[i] = pEvo * Math.pow(P_EXH / pEvo, Math.min(1, k));
      tAt[i] = tEvo * Math.pow(900 / tEvo, Math.min(1, k));
      bAt[i] = 1;
    } else {
      const k = (psi - 540) / 180;
      pAt[i] = P_EXH * (1 - 0.1 * k);
      tAt[i] = 900 - 130 * k;
      bAt[i] = 1;
    }
  }
  for (let i = 0; i < N720; i++) {
    TAB.pressure[i] = pAt[i];
    TAB.temp[i] = tAt[i];
    TAB.burn[i] = bAt[i];
  }
  // indicated work (Pa * m^3) over the closed cycle
  let W = 0;
  for (let i = 1; i < N720; i++) {
    W += 0.5 * (pAt[i] + pAt[i - 1]) * (TAB.volume[i] - TAB.volume[i - 1]);
  }
  TAB.workPerCyl = W;
  TAB.imep = W / DISPLACEMENT_CYL;
  let pp = 0, ppa = 0, pt = 0;
  for (let i = 0; i < N720; i++) {
    if (pAt[i] > pp) { pp = pAt[i]; ppa = i * STEP; }
    if (tAt[i] > pt) pt = tAt[i];
  }
  TAB.peakPressure = pp;
  TAB.peakPressureAngle = ppa;
  TAB.peakTemp = pt;
}

// --- per-cylinder state ---------------------------------------------------
export function cylinderPhase(cyl, theta) {
  let psi = (theta - cyl.fireOffset + 360) % 720;
  if (psi < 0) psi += 720;
  return psi;
}

export function strokeIndex(psi) {
  return Math.min(3, Math.floor(psi / 180));
}

export function cylinderState(cyl, theta, rpm) {
  const psi = cylinderPhase(cyl, theta);
  const delta = ((theta - cyl.fireOffset) % 360 + 360) % 360;
  const V = cylinderVolume(delta * DEG);
  const p = sample(TAB.pressure, psi);
  const T = sample(TAB.temp, psi);
  const liftIn = sample(TAB.liftIn, psi);
  const liftEx = sample(TAB.liftEx, psi);
  const vPerRad = sample(TAB.v, delta);
  const aPerRad2 = sample(TAB.acc, delta);
  const omega = (rpm * 2 * Math.PI) / 60;
  const x = sample(TAB.x, delta);
  const stroke = strokeIndex(psi);
  return {
    id: cyl.id, bank: cyl.bank, station: cyl.station, xCyl: cyl.x,
    fireOffset: cyl.fireOffset, psi, delta, stroke, strokeName: STROKES[stroke],
    pistonX: x, pistonV: vPerRad * omega, pistonA: aPerRad2 * omega * omega,
    volume: V, pressure: p, temp: T,
    liftIn, liftEx,
    valveInOpen: liftIn > 0.0002, valveExOpen: liftEx > 0.0002,
    burn: sample(TAB.burn, psi),
    igniting: psi >= IGN_PSI && psi <= IGN_PSI + ENGINE.burnDuration,
    // pin geometry
    pinAngle: cyl.pinPhase0 - theta,
    pinDist: pinDistance(delta * DEG),
    rodAngle: sample(TAB.aRod, delta) * (cyl.bankSign > 0 ? 1 : 1),
  };
}

export function engineState(theta, rpm) {
  const th = ((theta % 720) + 720) % 720;
  const cyls = CYLINDERS.map((c) => cylinderState(c, th, rpm));
  let active = 0;
  for (const c of cyls) if (c.burn > 0.02 && c.burn < 0.98) active = c.id;

  // next firing event
  const order = ENGINE.firingOrder;
  let nextId = order[0], nextDelta = 0;
  let best = 1e9;
  for (let k = 0; k < 8; k++) {
    const id = order[k];
    let d = (FIRE_OFFSET[id] - th + 720) % 720;
    if (d < 0.5) d += 720;
    if (d < best) { best = d; nextId = id; }
  }
  nextDelta = best;

  const omega = (rpm * 2 * Math.PI) / 60;
  const imep = TAB.imep;
  const fmep = 1.15e5;
  const ve = Math.max(0.5, 1 - Math.pow((rpm - 3200) / 4300, 2));
  const tIndicated = (imep * DISPLACEMENT_CYL * 8) / (4 * Math.PI) * ve;
  const tFriction = (fmep * DISPLACEMENT_CYL * 8) / (4 * Math.PI) * ve;
  const torque = Math.max(0, tIndicated - tFriction);
  const powerKW = (torque * omega) / 1000;
  const fuelKgH = powerKW * ENGINE.bsfc;
  const fuelLh = fuelKgH / ENGINE.fuelDensity;

  return {
    theta: th, rpm, camAngle: th / 2, omega,
    cyls, activeCylinder: active || order[0],
    nextFireId: nextId, nextFireDelta: nextDelta,
    torque, powerKW, powerHP: powerKW * 1.34102,
    torqueLbFt: torque * 0.73756,
    fuelLh, fuelKgH,
    imep: imep,
    peakPressure: TAB.peakPressure,
    peakPressureAngle: TAB.peakPressureAngle,
    coolantC: ENGINE.coolantTempC + 3 * Math.sin(th / 200) * (rpm / 6000),
    oilC: ENGINE.coolantTempC + 12,
    cycle: Math.floor(theta / 720),
    compressionRatio: ENGINE.compressionRatio,
  };
}

export const TIMING = { IVO, IVC, EVO, EVC, INT_DUR, EXH_DUR, IGN_PSI, BURN_DUR };
export const THERMO = { P_IN, P_EXH, N_COMP, N_EXP };


