// Engine parameter database.
// Every value carries a provenance tag:
//   published  - stated in a public manufacturer / reference document
//   derived    - computed from other published values
//   estimated  - engineering estimate for a simplified model (clearly flagged)
//
// Primary reference engine: Chevrolet Small-Block 350 (350 HO crate, P/N 19367082)
//   - 90 degree cross-plane V8, OHV pushrod, 2 valves per cylinder, 16 valves
//   - Bore 4.00 in x stroke 3.48 in, 350 cu in, compression 9.1:1
//   - Firing order 1-8-4-3-6-5-7-2
// Datasheet values are from chevrolet.com performance-parts documents;
// rod length / bore pitch / deck height are standard published SBC dimensions.

export const ENGINE = {
  id: 'sbc350ho',
  name: 'Chevrolet Small-Block 350',
  variant: '350 HO crate engine (P/N 19367082)',
  config: '90° cross-plane V8 · OHV pushrod · naturally aspirated',

  // --- core geometry (metres) ---
  bore: 0.1016,              // 4.000 in      published
  stroke: 0.08839,           // 3.480 in      published
  rodLength: 0.14478,        // 5.700 in      published (SBC 350)
  cylinderSpacing: 0.11176,  // 4.400 in      published (SBC bore pitch)
  deckHeight: 0.2292,        // 9.025 in      published (SBC)
  vAngleDeg: 90,             // published
  compressionRatio: 9.1,     // published (350 HO datasheet)
  cylinders: 8,
  valvesPerCylinder: 2,
  firingOrder: [1, 8, 4, 3, 6, 5, 7, 2],  // published

  // --- valvetrain ---
  rockerRatio: 1.5,          // published (SBC stamped rocker 1.5:1)
  valveLiftIntake: 0.01105,  // 0.435 in   estimated (typical 350 HO hydraulic cam)
  valveLiftExhaust: 0.01168, // 0.460 in   estimated
  valveHeadIntake: 0.04928,  // 1.940 in   published
  valveHeadExhaust: 0.0381,  // 1.500 in   published
  // Seat-to-seat valve events, crank degrees, 0 = intake TDC
  ivo: -12,                  // 12 deg BTDC  estimated
  ivc: 228,                  // 48 deg ABDC  estimated
  evo: 488,                  // 52 deg BBDC  estimated
  evc: 732,                  // 12 deg ATDC  estimated -> 24 deg overlap
  camLobeLiftIntake: 0,      // filled below (derived)
  camLobeLiftExhaust: 0,

  // --- running / reference values ---
  rpmDefault: 2400,          // per brief
  rpmIdle: 800,
  rpmMax: 6000,
  ignitionAdvance: 12,       // deg BTDC   estimated (initial timing)
  burnDuration: 52,          // deg        estimated (simplified Wiebe)
  peakTorqueNm: 515,         // 380 lb-ft @ 3200 rpm published (L48-class)
  peakPowerKW: 224,          // 300 hp gross @ 4800 rpm published

  // --- estimated mass / thermal ---
  pistonMassKg: 0.62,        // estimated
  fuelDensity: 0.745,        // kg/L published
  bsfc: 0.32,                // kg/kWh     estimated (brake specific fuel consumption)
  coolantTempC: 90,          // estimated steady state
};

ENGINE.camLobeLiftIntake = ENGINE.valveLiftIntake / ENGINE.rockerRatio;   // derived
ENGINE.camLobeLiftExhaust = ENGINE.valveLiftExhaust / ENGINE.rockerRatio; // derived

// --- derived geometry ---------------------------------------------------
export const R_CRANK = ENGINE.stroke / 2;                       // 0.044195 m
export const ROD = ENGINE.rodLength;
export const BORE_R = ENGINE.bore / 2;
export const PISTON_AREA = Math.PI * BORE_R * BORE_R;
export const DISPLACEMENT_CYL = PISTON_AREA * ENGINE.stroke;     // m^3
export const DISPLACEMENT_TOTAL = DISPLACEMENT_CYL * ENGINE.cylinders;
export const CLEARANCE_VOL = DISPLACEMENT_CYL / (ENGINE.compressionRatio - 1);
export const COMPRESSION_HEIGHT = 0.0391;                        // 1.54 in published SBC piston
export const PIN_DIAMETER = 0.0234;                              // 0.927 in published SBC

// Crank throw / rod-journal layout, derived from the published firing order.
// Each crank throw carries two rods, one per bank. The right-bank cylinder on a
// throw reaches TDC 90 crank degrees after the left one (90 deg bank angle),
// so the throw phase follows from the right-hand cylinder's firing offset.
// Cylinder numbering: left bank 1,3,5,7 and right bank 2,4,6,8, front to rear.
export const CYLINDERS = [];
for (let station = 0; station < 4; station++) {
  const left = station * 2 + 1;   // 1,3,5,7
  const right = station * 2 + 2;  // 2,4,6,8
  CYLINDERS.push({ id: left, bank: 'L', bankSign: -1, station, group: station });
  CYLINDERS.push({ id: right, bank: 'R', bankSign: +1, station, group: station });
}
// Firing (compression TDC) offsets in crank degrees over the 720 cycle.
export const FIRE_OFFSET = { 1: 0, 8: 90, 4: 180, 3: 270, 6: 360, 5: 450, 7: 540, 2: 630 };
for (const c of CYLINDERS) {
  c.fireOffset = FIRE_OFFSET[c.id];
  // pin phase at crank angle 0: right-hand cylinder of the station sets the throw
  const rightId = c.station * 2 + 2;
  c.pinPhase0 = 45 + FIRE_OFFSET[rightId];  // deg, measured +Y toward +Z
  c.x = (c.station - 1.5) * ENGINE.cylinderSpacing; // along crank axis (X)
}

export const SOURCES = [
  { id: 'S1', label: 'Chevrolet Performance 350 HO base engine datasheet (19367082): 4.00 x 3.48 in, 9.1:1, 16 valves, OHV' },
  { id: 'S2', label: 'Chevrolet Performance circle-track crate engine specs: 4.000 in x 3.480 in (101.6 x 88.39 mm)' },
  { id: 'S3', label: '1970 Chevrolet vehicle information kit: 350 V8, 90° V-8 OHV, firing order 1-8-4-3-6-5-7-2, banks 1-3-5-7 / 2-4-6-8' },
  { id: 'S4', label: 'Chevrolet Performance 350 HO deluxe datasheet: valve sizes 1.94 / 1.50 in, 62 cc chamber' },
  { id: 'S5', label: 'Standard Small-Block Chevrolet dimensions: 5.700 in connecting rod, 4.400 in bore pitch, 9.025 in deck height, 1.5:1 rocker' },
];

export const PARAM_ROWS = [
  { label: 'V angle', value: '90°', tag: 'published', src: 'S3' },
  { label: 'Layout', value: 'Cross-plane V8, OHV', tag: 'published', src: 'S3' },
  { label: 'Displacement', value: '5.735 L (350 cu in)', tag: 'published', src: 'S1' },
  { label: 'Bore × stroke', value: '101.6 × 88.39 mm', tag: 'published', src: 'S1' },
  { label: 'Connecting rod', value: '144.78 mm (5.700 in)', tag: 'published', src: 'S5' },
  { label: 'Crank radius', value: '44.20 mm (stroke/2)', tag: 'derived', src: 'S1' },
  { label: 'Compression ratio', value: '9.1 : 1', tag: 'published', src: 'S1' },
  { label: 'Cylinder pitch', value: '111.76 mm (4.400 in)', tag: 'published', src: 'S5' },
  { label: 'Valves', value: '16 · 2 per cylinder', tag: 'published', src: 'S1' },
  { label: 'Valve lift I / E', value: '11.05 / 11.68 mm', tag: 'estimated', src: '—' },
  { label: 'Camshaft speed', value: '½ crankshaft', tag: 'derived', src: '—' },
  { label: 'Firing order', value: '1-8-4-3-6-5-7-2', tag: 'published', src: 'S3' },
  { label: 'Ignition', value: '12° BTDC', tag: 'estimated', src: '—' },
  { label: 'Valve events', value: 'IVO 12° BTDC · IVC 48° ABDC', tag: 'estimated', src: '—' },
];
