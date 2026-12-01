// Three.js scene for the V8: geometry, materials, cutaway, camera, picking.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ENGINE, R_CRANK, BORE_R, CYLINDERS } from './params.js';
import { DEG, TAB, sampleTab, cylinderPhase } from './kinematics.js';

const DECK = ENGINE.deckHeight;
const BANK = Math.PI / 4;
const X_STATION = [-1.5, -0.5, 0.5, 1.5].map((k) => k * ENGINE.cylinderSpacing);
const BLOCK_LEN = 0.515;
const PITCH = ENGINE.cylinderSpacing;
const VALVE_Z = 0.030;
const ROCKER_ARM = 0.045;   // valve arm, 1.5 : 1 with the pushrod arm
const PUSH_ARM = 0.030;
const CAM_Y = 0.105;

const COL = {
  block: 0x2b2f34, head: 0x343940, cover: 0x23272c, liner: 0xcfe0ee,
  piston: 0xc6ccd3, ring: 0x3b4249, rod: 0x8f979f, crank: 0x9aa1a9,
  web: 0x848c94, cam: 0x7d858e, valve: 0xd3d8de, spring: 0x59626c,
  intake: 0x8b939c, exhaust: 0x8a7b70, accent: 0xd63b2c, plug: 0xd9dde2, pan: 0x272b30,
};

function mat(opts) { const m = new THREE.MeshStandardMaterial(opts); m.userData.baseColor = m.color.clone(); return m; }
export const MATS = {
  block: mat({ color: COL.block, metalness: 0.55, roughness: 0.52 }),
  head: mat({ color: COL.head, metalness: 0.55, roughness: 0.5 }),
  cover: mat({ color: COL.cover, metalness: 0.4, roughness: 0.62 }),
  pan: mat({ color: COL.pan, metalness: 0.5, roughness: 0.6 }),
  liner: mat({ color: COL.liner, metalness: 0.15, roughness: 0.08, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
  piston: mat({ color: COL.piston, metalness: 0.82, roughness: 0.28 }),
  ring: mat({ color: COL.ring, metalness: 0.7, roughness: 0.45 }),
  rod: mat({ color: COL.rod, metalness: 0.9, roughness: 0.26 }),
  crank: mat({ color: COL.crank, metalness: 0.92, roughness: 0.22 }),
  web: mat({ color: COL.web, metalness: 0.9, roughness: 0.3 }),
  cam: mat({ color: COL.cam, metalness: 0.92, roughness: 0.22 }),
  valve: mat({ color: COL.valve, metalness: 0.95, roughness: 0.16 }),
  spring: mat({ color: COL.spring, metalness: 0.75, roughness: 0.4 }),
  intake: mat({ color: COL.intake, metalness: 0.85, roughness: 0.32 }),
  exhaust: mat({ color: 0x6e6259, metalness: 0.7, roughness: 0.46 }),
  plug: mat({ color: COL.plug, metalness: 0.6, roughness: 0.3 }),
  accent: mat({ color: COL.accent, metalness: 0.3, roughness: 0.45 }),
};
const SHELL_MATS = [MATS.block, MATS.head, MATS.cover, MATS.pan, MATS.intake, MATS.exhaust, MATS.liner];
MATS.block.userData.shellKey = 'block';
MATS.head.userData.shellKey = 'head';
MATS.cover.userData.shellKey = 'cover';
MATS.pan.userData.shellKey = 'pan';
MATS.intake.userData.shellKey = 'intake';
MATS.exhaust.userData.shellKey = 'exhaust';
MATS.liner.userData.shellKey = 'liner';
const SHELL_OPACITY = {
  SOLID: { block: 1, head: 1, cover: 1, pan: 1, intake: 1, exhaust: 1 },
  GLASS: { block: 0.84, head: 0.38, cover: 0.45, pan: 0.70, intake: 0.78, exhaust: 0.85 },
  XRAY: { block: 0.05, head: 0.05, cover: 0.04, pan: 0.05, intake: 0.05, exhaust: 0.05 },
  SECTION: { block: 1, head: 1, cover: 0.85, pan: 1, intake: 1, exhaust: 1 },
};

function cylMesh(rTop, rBot, h, material, seg = 28, open = false) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), material);
  m.castShadow = true; m.receiveShadow = true; return m;
}
function boxMesh(w, h, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.castShadow = true; m.receiveShadow = true; return m;
}
function tubeMesh(points, radius, material, seg = 22, radial = 10) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, radius, radial, false);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true; m.receiveShadow = true; return m;
}
function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function bankProfileMesh(points, depth, material, bevel = 0.003) {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => { if (i === 0) shape.moveTo(z, y); else shape.lineTo(z, y); });
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1, curveSegments: 12,
  });
  g.rotateY(Math.PI / 2);
  g.translate(-depth / 2, 0, 0);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
export function bankWorld(side, x, y, z) {
  const c = Math.cos(BANK), s = Math.sin(BANK);
  return new THREE.Vector3(x, y * c - z * s, side * (y * s + z * c));
}

export function createEngine(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef1f4);
  scene.fog = new THREE.Fog(0xeef1f4, 2.4, 5.0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 12);
  camera.position.set(-0.98, 0.45, 1.06);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0.05, 0.13, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.32;
  controls.maxDistance = 2.4;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.minPolarAngle = 0.10;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.screenSpacePanning = true;
  controls.zoomSpeed = 0.8;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9cdd3, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(0.95, 1.3, 0.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.2; key.shadow.camera.far = 3.2;
  key.shadow.camera.left = -0.7; key.shadow.camera.right = 0.7;
  key.shadow.camera.top = 0.7; key.shadow.camera.bottom = -0.7;
  key.shadow.bias = -0.0012; key.shadow.normalBias = 0.01;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8f4, 0.85);
  fill.position.set(-1.0, 0.6, -0.6); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  rim.position.set(-0.4, 0.95, -1.0); scene.add(rim);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ color: 0x2b3038, opacity: 0.17 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.148;
  ground.receiveShadow = true;
  ground.material.polygonOffset = true;
  ground.material.polygonOffsetFactor = -1;
  scene.add(ground);

  const stage = new THREE.Group();
  scene.add(stage);

  const G = {
    block: new THREE.Group(), head: new THREE.Group(), cover: new THREE.Group(), pan: new THREE.Group(),
    crank: new THREE.Group(), pistons: new THREE.Group(), rods: new THREE.Group(), cam: new THREE.Group(),
    valves: new THREE.Group(), valvetrain: new THREE.Group(), intake: new THREE.Group(),
    exhaust: new THREE.Group(), ignition: new THREE.Group(),
  };
  Object.values(G).forEach((g) => stage.add(g));

  const banks = [new THREE.Group(), new THREE.Group()];
  banks[0].rotation.x = -BANK; banks[0].userData.side = -1;
  banks[1].rotation.x = BANK; banks[1].userData.side = 1;
  banks.forEach((b) => stage.add(b));
  const headGroups = [new THREE.Group(), new THREE.Group()];
  const coverGroups = [new THREE.Group(), new THREE.Group()];
  const blockGroups = [new THREE.Group(), new THREE.Group()];
  blockGroups.forEach((g, i) => banks[i].add(g));

  // ------------------------------------------------------------------ block
  const linerMats = [];
  for (let s = 0; s < 2; s++) {
    const bank = banks[s];
    const side = s === 0 ? -1 : 1;
    const deckShape = roundedRect(BLOCK_LEN, 0.158, 0.014);
    for (const x of X_STATION) {
      const hole = new THREE.Path();
      hole.absarc(x, 0, BORE_R + 0.0035, 0, Math.PI * 2, true);
      deckShape.holes.push(hole);
    }
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.016, bevelEnabled: false, curveSegments: 28 });
    deckGeo.rotateX(-Math.PI / 2);
    const deck = new THREE.Mesh(deckGeo, MATS.block);
    deck.position.y = DECK - 0.016;
    deck.castShadow = true; deck.receiveShadow = true;
    blockGroups[s].add(deck);

    for (const zs of [-1, 1]) {
      const wall = boxMesh(BLOCK_LEN, 0.070, 0.010, MATS.block);
      wall.position.set(0, 0.087, zs * 0.0792);
      blockGroups[s].add(wall);
      const rail = boxMesh(BLOCK_LEN, 0.012, 0.016, MATS.block);
      rail.position.set(0, 0.120, zs * 0.0792);
      blockGroups[s].add(rail);
    }
    for (const xs of [-1, 1]) {
      const wall = boxMesh(0.010, 0.168, 0.158, MATS.block);
      wall.position.set(xs * (BLOCK_LEN / 2 - 0.005), (DECK - 0.016 + 0.048) / 2, 0);
      blockGroups[s].add(wall);
    }
    // ribs between the bores
    for (const rx of [-0.1118, 0, 0.1118]) {
      const rib = boxMesh(0.026, 0.150, 0.150, MATS.block);
      rib.position.set(rx, 0.132, 0);
      blockGroups[s].add(rib);
    }
    for (let i = 0; i < 4; i++) {
      const cylId = s === 0 ? i * 2 + 1 : i * 2 + 2;
      const linerMat = MATS.liner.clone();
      linerMat.userData.baseColor = linerMat.color.clone();
      linerMat.userData.shellKey = 'liner';
      linerMats.push({ id: cylId, mat: linerMat });
      const liner = cylMesh(BORE_R + 0.0045, BORE_R + 0.0045, 0.176, linerMat, 32, true);
      liner.position.set(X_STATION[i], 0.136, 0);
      liner.castShadow = false;
      bank.add(liner);
      const sleeveTop = cylMesh(BORE_R + 0.0065, BORE_R + 0.0065, 0.012, MATS.block, 32, true);
      sleeveTop.position.set(X_STATION[i], DECK - 0.022, 0);
      blockGroups[s].add(sleeveTop);
    }
    const rib = boxMesh(0.016, 0.13, 0.014, MATS.block);
    rib.position.set(0, 0.13, side * 0.084);
    blockGroups[s].add(rib);

    const head = headGroups[s];
    const headBody = bankProfileMesh([
      [-0.073, 0], [0.073, 0], [0.068, 0.020], [0.058, 0.044], [-0.058, 0.044], [-0.068, 0.020],
    ], 0.498, MATS.head);
    headBody.position.y = DECK;
    head.add(headBody);
    // spring seats / rocker pedestals on the exposed head top
    for (let i = 0; i < 4; i++) {
      for (const zs of [-1, 1]) {
        const seat = cylMesh(0.019, 0.021, 0.010, MATS.head, 16);
        seat.position.set(X_STATION[i], DECK + 0.048, zs * 0.030);
        head.add(seat);
        const boss = cylMesh(0.0075, 0.0075, 0.012, MATS.head, 10);
        boss.position.set(X_STATION[i] + zs * 0.052, DECK + 0.043, zs * 0.058);
        head.add(boss);
      }
    }
    for (let i = 0; i < 4; i++) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.043, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), MATS.head);
      dome.scale.set(1, 0.42, 1);
      dome.position.set(X_STATION[i], DECK + 0.001, 0);
      dome.rotation.x = Math.PI;
      head.add(dome);
    }
    // intake / exhaust port stubs on the head faces
    for (let i = 0; i < 4; i++) {
      const inPort = cylMesh(0.024, 0.024, 0.02, MATS.intake, 16);
      inPort.rotation.x = Math.PI / 2;
      inPort.position.set(X_STATION[i], DECK + 0.03, -0.079);
      head.add(inPort);
      const exPort = cylMesh(0.021, 0.021, 0.02, MATS.exhaust, 16);
      exPort.rotation.x = Math.PI / 2;
      exPort.position.set(X_STATION[i], DECK + 0.026, 0.079);
      head.add(exPort);
    }
    head.position.set(0, 0, 0);
    bank.add(head);

    const cover = coverGroups[s];
    // exposed-valvetrain display engine: no rocker cover, only the rail studs
    for (let i = 0; i < 4; i++) {
      for (const zs of [-1, 1]) {
        const stud = cylMesh(0.0028, 0.0028, 0.012, MATS.valve, 6);
        stud.position.set(X_STATION[i] + zs * 0.058, DECK + 0.050, zs * 0.058);
        cover.add(stud);
      }
    }
    cover.position.set(0, 0, 0);
    bank.add(cover);
  }

  // ------------------------------------------------------- crankcase + pan
  {
    const caseTop = boxMesh(0.53, 0.012, 0.19, MATS.block);
    caseTop.position.set(0, 0.052, 0);
    G.block.add(caseTop);
    for (let i = -2; i <= 2; i++) {
      const x = i * PITCH;
      const b = boxMesh(0.015, 0.125, 0.182, MATS.block);
      b.position.set(x, -0.008, 0);
      G.block.add(b);
      const bearing = new THREE.Mesh(new THREE.TorusGeometry(0.0375, 0.008, 8, 24), MATS.crank);
      bearing.rotation.y = Math.PI / 2;
      bearing.position.set(x, 0, 0);
      G.block.add(bearing);
      const capBolt1 = cylMesh(0.006, 0.006, 0.01, MATS.valve, 8);
      capBolt1.rotation.z = Math.PI / 2;
      capBolt1.position.set(x, -0.055, 0.045);
      G.block.add(capBolt1);
      const capBolt2 = capBolt1.clone();
      capBolt2.position.z = -0.045;
      G.block.add(capBolt2);
    }
    const panShape = new THREE.Shape();
    panShape.moveTo(-0.096, -0.072); panShape.lineTo(0.096, -0.072);
    panShape.lineTo(0.072, -0.132); panShape.lineTo(-0.072, -0.132);
    panShape.lineTo(-0.096, -0.072);
    const panGeo = new THREE.ExtrudeGeometry(panShape, { depth: 0.5, bevelEnabled: false });
    panGeo.rotateY(Math.PI / 2);
    const pan = new THREE.Mesh(panGeo, MATS.pan);
    pan.position.x = -0.25;
    pan.castShadow = true; pan.receiveShadow = true;
    G.pan.add(pan);

    // front timing cover
    const cover = bankProfileMesh([
      [-0.132, -0.086], [0.132, -0.086], [0.132, 0.185], [0.072, 0.212], [-0.072, 0.212], [-0.132, 0.185],
    ], 0.018, MATS.block, 0.003);
    cover.position.x = -0.266;
    G.block.add(cover);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bolt = cylMesh(0.005, 0.005, 0.008, MATS.valve, 8);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(-0.276, Math.cos(a) * 0.10 + 0.06, Math.sin(a) * 0.098);
      G.block.add(bolt);
    }
  }

  // ------------------------------------------------------------------ crank
  {
    for (let i = -2; i <= 2; i++) {
      const j = cylMesh(0.0315, 0.0315, 0.042, MATS.crank, 24);
      j.rotation.z = Math.PI / 2;
      j.position.set(i * PITCH, 0, 0);
      G.crank.add(j);
    }
    const nose = cylMesh(0.024, 0.03, 0.07, MATS.crank, 20);
    nose.rotation.z = Math.PI / 2; nose.position.set(-0.295, 0, 0);
    G.crank.add(nose);
    const damper = cylMesh(0.068, 0.068, 0.026, MATS.crank, 40);
    damper.rotation.z = Math.PI / 2; damper.position.set(-0.318, 0, 0);
    G.crank.add(damper);

    CYLINDERS.filter((c) => c.bank === 'L').forEach((c) => {
      const grp = new THREE.Group();
      const pin = cylMesh(0.026, 0.026, 0.064, MATS.crank, 24);
      pin.rotation.z = Math.PI / 2; pin.position.set(0, R_CRANK, 0);
      grp.add(pin);
      for (const xs of [-1, 1]) {
        const web = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.017, 40), MATS.web);
        web.rotation.z = Math.PI / 2;
        web.position.set(xs * 0.033, -0.021, 0);
        web.castShadow = true; web.receiveShadow = true;
        grp.add(web);
        const arm = boxMesh(0.017, 0.12, 0.052, MATS.web);
        arm.position.set(xs * 0.033, 0.014, 0);
        grp.add(arm);
      }
      grp.position.x = c.x;
      grp.rotation.x = c.pinPhase0 * DEG;
      G.crank.add(grp);
    });

    const fly = new THREE.Group();
    const disc = cylMesh(0.155, 0.155, 0.022, MATS.crank, 48);
    disc.rotation.z = Math.PI / 2; fly.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.011, 10, 60), MATS.web);
    ring.rotation.y = Math.PI / 2; fly.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const hole = cylMesh(0.015, 0.015, 0.024, MATS.web, 12);
      hole.rotation.z = Math.PI / 2;
      hole.position.set(0, Math.cos(a) * 0.105, Math.sin(a) * 0.105);
      fly.add(hole);
    }
    fly.position.x = 0.286;
    G.crank.add(fly);
  }

  // ------------------------------------------------------------ pistons + rods
  const pistonProto = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(BORE_R - 0.0015, BORE_R - 0.0015, 0.058, 30), MATS.piston);
    body.position.y = 0.006;
    body.castShadow = true; body.receiveShadow = true;
    pistonProto.add(body);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(BORE_R - 0.002, BORE_R - 0.005, 0.007, 30), MATS.piston);
    crown.position.y = 0.0355;
    crown.castShadow = true;
    pistonProto.add(crown);
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(BORE_R - 0.0022, 0.0022, 6, 30), MATS.ring);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.027 - k * 0.011;
      pistonProto.add(ring);
    }
    const boss = cylMesh(0.0115, 0.0115, BORE_R * 1.55, MATS.piston, 14);
    boss.rotation.z = Math.PI / 2;
    boss.position.y = -0.012;
    pistonProto.add(boss);
  }

  const rodGeo = (() => {
    const s = new THREE.Shape();
    const L = ENGINE.rodLength;
    const big = 0.036, small = 0.0185;
    s.absarc(0, 0, big, Math.PI / 2, Math.PI * 1.5, false);
    s.absarc(L, 0, small, Math.PI * 1.5, Math.PI / 2, false);
    s.lineTo(big * 0.62, -big);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.019, bevelEnabled: true, bevelSize: 0.0022, bevelThickness: 0.0022, bevelSegments: 1, curveSegments: 16 });
    g.translate(0, 0, -0.0095);
    return g;
  })();
  const rodBigRing = new THREE.TorusGeometry(0.030, 0.009, 8, 24);
  const rodSmallRing = new THREE.TorusGeometry(0.0145, 0.006, 8, 18);

  const rodMeshes = [];
  for (let i = 0; i < 8; i++) {
    const pg = pistonProto.clone(true);
    pg.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    G.pistons.add(pg);
    const rg = new THREE.Group();
    const body = new THREE.Mesh(rodGeo, MATS.rod);
    body.castShadow = true; body.receiveShadow = true;
    rg.add(body);
    const bigRing = new THREE.Mesh(rodBigRing, MATS.rod);
    bigRing.rotation.y = Math.PI / 2; rg.add(bigRing);
    const smallRing = new THREE.Mesh(rodSmallRing, MATS.rod);
    smallRing.rotation.y = Math.PI / 2;
    smallRing.position.x = ENGINE.rodLength; rg.add(smallRing);
    G.rods.add(rg);
    rodMeshes.push({ piston: pg, rod: rg });
  }

  // ------------------------------------------------------------- camshaft
  G.cam.position.y = CAM_Y;
  const camLobes = [];
  {
    const shaft = cylMesh(0.019, 0.019, 0.56, MATS.cam, 24);
    shaft.rotation.z = Math.PI / 2;
    G.cam.add(shaft);
    CYLINDERS.forEach((c) => {
      for (const intake of [true, false]) {
        const dir = intake ? 1 : -1;
        const shape = new THREE.Shape();
        const base = 0.021, lift = intake ? ENGINE.camLobeLiftIntake : ENGINE.camLobeLiftExhaust;
        const N = 56;
        for (let k = 0; k <= N; k++) {
          const a = (k / N) * Math.PI * 2;
          const bump = Math.max(0, Math.cos(a - Math.PI / 2));
          const r = base + lift * bump * bump;
          const px = Math.cos(a) * r, py = Math.sin(a) * r;
          if (k === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
        }
        const g = new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: false, curveSegments: 8 });
        g.rotateY(Math.PI / 2);
        const lobe = new THREE.Mesh(g, MATS.cam);
        lobe.castShadow = true;
        lobe.position.set(c.x + dir * (ROCKER_ARM + PUSH_ARM), 0, 0);
        lobe.userData.peak = intake ? (ENGINE.ivo + ENGINE.ivc) / 2 : (ENGINE.evo + ENGINE.evc) / 2;
        G.cam.add(lobe);
        camLobes.push(lobe);
      }
    });
    const snout = cylMesh(0.022, 0.028, 0.03, MATS.cam, 20);
    snout.rotation.z = Math.PI / 2; snout.position.x = -0.278;
    G.cam.add(snout);
  }
  // lobe phase: nose meets the lifter at peak cam angle (cam runs at half crank)
  for (const lobe of camLobes) lobe.rotation.x = (lobe.userData.peak / 2) * DEG;

  // ------------------------------------------------------------ valvetrain
  const valveSets = [];
  const pushSets = [];
  {
    const springGeo = (() => {
      const parts = [];
      for (let i = 0; i < 9; i++) {
        const t = new THREE.TorusGeometry(0.0132, 0.0014, 5, 14);
        t.rotateX(Math.PI / 2);
        t.translate(0, i * 0.0038, 0);
        parts.push(t);
      }
      return mergeGeometries(parts);
    })();
    const retainerGeo = new THREE.CylinderGeometry(0.0145, 0.011, 0.006, 16);
    const rockerArmGeo = new THREE.BoxGeometry(ROCKER_ARM + PUSH_ARM, 0.008, 0.017);

    for (const c of CYLINDERS) {
      const bankIdx = c.bank === 'L' ? 0 : 1;
      const bank = banks[bankIdx];
      const head = headGroups[bankIdx];
      for (const intake of [true, false]) {
        const dir = intake ? 1 : -1;
        const z = intake ? -VALVE_Z : VALVE_Z;
        // valve
        const g = new THREE.Group();
        const stem = cylMesh(0.0042, 0.0042, 0.095, MATS.valve, 12);
        stem.position.y = 0.0475; g.add(stem);
        const headDisc = cylMesh(intake ? 0.0246 : 0.019, intake ? 0.022 : 0.017, 0.007, MATS.valve, 24);
        headDisc.position.y = -0.002; g.add(headDisc);
        const retainer = new THREE.Mesh(retainerGeo, MATS.valve);
        retainer.position.y = 0.086; g.add(retainer);
        const spring = new THREE.Mesh(springGeo, MATS.spring);
        spring.position.y = 0.044; g.add(spring);
        g.position.set(c.x, DECK + 0.006, z);
        head.add(g);
        valveSets.push({ id: c.id, intake, group: g, spring });

        // rocker (pivot at stud, valve pad over the valve stem, pushrod pad outboard)
        const rocker = new THREE.Group();
        const arm = new THREE.Mesh(rockerArmGeo, MATS.valve);
        arm.position.x = (-dir * ROCKER_ARM + dir * PUSH_ARM) / 2;
        arm.castShadow = true;
        rocker.add(arm);
        const padA = cylMesh(0.009, 0.009, 0.015, MATS.valve, 10);
        padA.position.x = -dir * ROCKER_ARM; rocker.add(padA);
        const padB = cylMesh(0.007, 0.007, 0.015, MATS.valve, 10);
        padB.position.x = dir * PUSH_ARM; rocker.add(padB);
        rocker.position.set(c.x + dir * ROCKER_ARM, DECK + 0.092, z);
        head.add(rocker);
        const stud = cylMesh(0.0042, 0.0042, 0.055, MATS.valve, 8);
        stud.position.set(c.x + dir * ROCKER_ARM, DECK + 0.078, z);
        head.add(stud);

        // lifter + pushrod (in the valley, staggered along the cam)
        const lifterX = c.x + dir * (ROCKER_ARM + PUSH_ARM);
        const lifter = cylMesh(0.0115, 0.0115, 0.034, MATS.cam, 16);
        lifter.position.set(lifterX, 0.142, 0);
        bank.add(lifter);
        const push = cylMesh(0.0042, 0.0042, 1, MATS.valve, 10);
        bank.add(push);
        pushSets.push({ id: c.id, intake, rocker, lifter, push, lifterX, dir, z, bankIdx });
      }
    }
  }

  // ------------------------------------------------------- intake manifold
  {
    const plenum = boxMesh(0.33, 0.056, 0.108, MATS.intake);
    plenum.position.set(0.02, 0.318, 0);
    G.intake.add(plenum);
    const lid = boxMesh(0.30, 0.012, 0.098, MATS.intake);
    lid.position.set(0.02, 0.349, 0);
    G.intake.add(lid);
    const tb = cylMesh(0.035, 0.035, 0.05, MATS.intake, 24);
    tb.rotation.z = Math.PI / 2; tb.position.set(-0.196, 0.318, 0);
    G.intake.add(tb);
    const tb2 = cylMesh(0.029, 0.035, 0.02, MATS.intake, 24);
    tb2.rotation.z = Math.PI / 2; tb2.position.set(-0.228, 0.318, 0);
    G.intake.add(tb2);
    const tplate = cylMesh(0.026, 0.026, 0.004, MATS.accent, 20);
    tplate.rotation.z = Math.PI / 2; tplate.position.set(-0.238, 0.318, 0);
    G.intake.add(tplate);
    for (const c of CYLINDERS) {
      const side = c.bank === 'L' ? -1 : 1;
      const port = bankWorld(side, c.x, DECK + 0.03, -0.082);
      const runner = tubeMesh([
        new THREE.Vector3(c.x * 0.9, 0.33, side * 0.038),
        new THREE.Vector3(c.x * 0.95, 0.315, side * 0.082),
        new THREE.Vector3(c.x, 0.285, side * 0.118),
        port,
      ], 0.017, MATS.intake, 22, 10);
      G.intake.add(runner);
    }
  }
  // ------------------------------------------------------- exhaust headers
  {
    for (const c of CYLINDERS) {
      const side = c.bank === 'L' ? -1 : 1;
      const port = bankWorld(side, c.x, DECK + 0.026, 0.082);
      const runner = tubeMesh([
        port,
        bankWorld(side, c.x, DECK - 0.03, 0.10),
        bankWorld(side, c.x + 0.015, 0.09, 0.150),
        new THREE.Vector3(c.x + 0.02, 0.024, side * 0.186),
      ], 0.0135, MATS.exhaust, 22, 10);
      G.exhaust.add(runner);
    }
    for (const side of [-1, 1]) {
      const collector = cylMesh(0.030, 0.030, 0.155, MATS.exhaust, 20);
      collector.rotation.z = Math.PI / 2;
      collector.position.set(0.135, 0.024, side * 0.186);
      G.exhaust.add(collector);
      const pipe = cylMesh(0.023, 0.023, 0.09, MATS.exhaust, 16);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0.235, 0.024, side * 0.186);
      G.exhaust.add(pipe);
    }
  }

  // ------------------------------------------------------------ spark plugs
  const flames = [];
  {
    const glowTex = makeGlowTexture();
    for (const c of CYLINDERS) {
      const bankIdx = c.bank === 'L' ? 0 : 1;
      const side = c.bank === 'L' ? -1 : 1;
      const bank = banks[bankIdx];
      const plug = cylMesh(0.0085, 0.0085, 0.055, MATS.plug, 12);
      plug.rotation.x = Math.PI / 2.6 * side;
      plug.position.set(c.x, DECK + 0.05, side * 0.082);
      bank.add(plug);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xff8a3d, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
      }));
      spr.scale.setScalar(0.05);
      spr.position.copy(bankWorld(side, c.x, DECK + 0.012, 0));
      stage.add(spr);
      flames.push({ id: c.id, sprite: spr });
    }
  }

  // ------------------------------------------------------------ particles
  const PART_PER_CYL = 30;
  const particleMesh = (() => {
    const geo = new THREE.SphereGeometry(0.0036, 6, 4);
    const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthWrite: false });
    const inst = new THREE.InstancedMesh(geo, m, PART_PER_CYL * 8);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PART_PER_CYL * 8 * 3), 3);
    inst.frustumCulled = false;
    stage.add(inst);
    return inst;
  })();
  const pSeeds = [];
  for (let ci = 0; ci < 8; ci++) {
    for (let p = 0; p < PART_PER_CYL; p++) {
      pSeeds.push({
        r: 0.18 + 0.72 * Math.sqrt(frac(Math.sin(ci * 91.7 + p * 12.9898) * 43758.5453)),
        a: frac(Math.sin(ci * 33.3 + p * 78.233) * 12345.678) * Math.PI * 2,
        h: frac(Math.sin(ci * 7.13 + p * 39.346) * 24634.6345),
        spin: 0.6 + frac(Math.sin(ci * 4.7 + p * 9.2) * 8912.3) * 0.8,
      });
    }
  }

  // ------------------------------------------------------------ pick volumes
  for (const c of CYLINDERS) {
    const pick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.058, 0.23, 12),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 }),
    );
    pick.position.set(c.x, 0.14, 0);
    pick.userData.cyl = c.id;
    banks[c.bank === 'L' ? 0 : 1].add(pick);
  }

  // ------------------------------------------------- selected-cylinder ring
  const selRings = [];
  {
    const ringGeo = new THREE.TorusGeometry(BORE_R + 0.011, 0.0028, 6, 44);
    for (const c of CYLINDERS) {
      const s = c.bank === 'L' ? -1 : 1;
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xd3382a, transparent: true, opacity: 0.95, depthWrite: false }));
      ring.position.copy(bankWorld(s, c.x, DECK + 0.0015, 0));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, Math.cos(BANK), s * Math.sin(BANK)));
      stage.add(ring);
      selRings.push({ id: c.id, ring });
    }
  }
  function refreshSelection() {
    for (const r of selRings) r.ring.visible = r.id === state.selectedCyl;
  }

  // ------------------------------------------------------------ ignition leads
  {
    const dist = new THREE.Group();
    const body = cylMesh(0.022, 0.026, 0.045, MATS.cover, 20);
    body.position.set(0, 0.325, 0);
    dist.add(body);
    const cap = cylMesh(0.030, 0.028, 0.014, MATS.cover, 20);    cap.position.set(0, 0.352, 0);
    dist.add(cap);
    dist.position.x = 0.235;
    G.ignition.add(dist);
    for (const c of CYLINDERS) {
      const s = c.bank === 'L' ? -1 : 1;
      const plug = bankWorld(s, c.x, DECK + 0.050, s * 0.086);
      const wire = tubeMesh([
        plug,
        bankWorld(s, c.x, DECK + 0.070, s * 0.108),
        new THREE.Vector3(c.x * 0.45 + 0.13, DECK + 0.115, s * 0.118),
        new THREE.Vector3(0.235, DECK + 0.098, s * 0.055),
        new THREE.Vector3(0.235, 0.350, s * 0.018),
      ], 0.0028, MATS.accent, 30, 6);
      G.ignition.add(wire);
    }
  }

  // ------------------------------------------------------------ state / modes
  const state = { theta: 0, rpm: 2400, mode: 'GLASS', sectionOffset: 0.02, selectedCyl: 1, focus: null, labels: true };
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.02);
  clipPlane.constant = state.sectionOffset;
  const shellSet = new Set([...SHELL_MATS, ...linerMats.map((l) => l.mat)]);

  function applyShellMode() {
    const useClip = state.mode === 'SECTION';
    const table = SHELL_OPACITY[state.mode] || SHELL_OPACITY.SOLID;
    for (const m of shellSet) {
      m.clippingPlanes = useClip ? [clipPlane] : null;
      if (m.userData.shellKey === 'liner') {
        m.transparent = true;
        m.opacity = state.mode === 'XRAY' ? 0.10 : 0.26;
        m.depthWrite = false;
        m.needsUpdate = true;
        continue;
      }
      const key = m.userData.shellKey;
      const op = table[key] ?? 1;
      m.opacity = op;
      m.transparent = op < 0.999;
      m.depthWrite = op > 0.9;
      m.side = op < 0.9 ? THREE.DoubleSide : THREE.FrontSide;
      m.needsUpdate = true;
    }
    const hidden = state.mode === 'XRAY';
    blockGroups.forEach((g) => { g.visible = !hidden; });
    G.block.visible = !hidden;
    G.pan.visible = !hidden;
    G.intake.visible = !hidden;
    G.exhaust.visible = !hidden;
    headGroups.forEach((g) => { g.visible = !hidden; });
    coverGroups.forEach((g) => { g.visible = !hidden; });
    clipPlane.constant = state.sectionOffset;
  }

  const partMats = {
    block: [MATS.block, MATS.pan], head: [MATS.head, MATS.cover],
    pistons: [MATS.piston, MATS.ring], rods: [MATS.rod],
    crank: [MATS.crank, MATS.web], cam: [MATS.cam],
    valves: [MATS.valve, MATS.spring], intake: [MATS.intake], exhaust: [MATS.exhaust],
  };
  const partGroups = {
    block: [...blockGroups, G.block, G.pan], head: [...headGroups, ...coverGroups], pistons: [G.pistons], rods: [G.rods],
    crank: [G.crank], cam: [G.cam], valves: [G.valves, G.valvetrain],
    intake: [G.intake], exhaust: [G.exhaust],
  };
  const GREY = new THREE.Color(0xd9dee3);
  function setFocus(part) {
    state.focus = part;
    for (const key of Object.keys(partMats)) {
      const on = !part || key === part;
      for (const m of partMats[key]) {
        m.color.copy(m.userData.baseColor);
        if (!on) m.color.lerp(GREY, 0.86);
        m.emissive.setHex(on && part ? 0x2a1206 : 0x000000);
        m.emissiveIntensity = on && part ? 1.0 : 0;
      }
    }
  }
  function setMode(mode) { state.mode = mode; applyShellMode(); }
  function setSectionOffset(v) { state.sectionOffset = v; clipPlane.constant = v; }
  function setPartVisible(key, visible) {
    for (const g of partGroups[key] || []) g.visible = visible;
  }
  function showAllParts() {
    for (const k of Object.keys(partGroups)) for (const g of partGroups[k]) g.visible = true;
    applyShellMode();
  }

  // ------------------------------------------------------------ pose
  const v3a = new THREE.Vector3(), v3b = new THREE.Vector3(), v3c = new THREE.Vector3();
  const Y_AXIS = new THREE.Vector3(0, 1, 0), X_AXIS = new THREE.Vector3(1, 0, 0);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const nVec = {
    L: new THREE.Vector3(0, Math.cos(BANK), -Math.sin(BANK)),
    R: new THREE.Vector3(0, Math.cos(BANK), Math.sin(BANK)),
  };
  const cylById = Object.fromEntries(CYLINDERS.map((c) => [c.id, c]));

  function poseEngine(theta, rpm) {
    const thRad = theta * DEG;
    G.crank.rotation.x = -thRad;
    G.cam.rotation.x = -thRad / 2;

    for (const vs of valveSets) {
      const psi = cylinderPhase(cylById[vs.id], theta);
      const lift = sampleTab(vs.intake ? TAB.liftIn : TAB.liftEx, psi);
      vs.group.position.y = DECK + 0.006 - lift;
      vs.spring.scale.y = Math.max(0.5, 1 - lift / 0.016);
    }
    for (const ps of pushSets) {
      const psi = cylinderPhase(cylById[ps.id], theta);
      const lift = sampleTab(ps.intake ? TAB.liftIn : TAB.liftEx, psi);
      const camLift = lift / ENGINE.rockerRatio;
      const a = Math.asin(Math.min(1, lift / ROCKER_ARM));
      ps.rocker.rotation.z = ps.dir * a;
      const lifterY = 0.150 + camLift;
      ps.lifter.position.y = lifterY;
      const pivotX = cylById[ps.id].x + ps.dir * ROCKER_ARM;
      const topX = pivotX + ps.dir * PUSH_ARM * Math.cos(a);
      const topY = DECK + 0.092 + PUSH_ARM * Math.sin(a);
      v3a.set(ps.lifterX, lifterY + 0.017, 0);
      v3b.set(topX, topY, ps.z);
      const len = v3a.distanceTo(v3b);
      ps.push.position.copy(v3a).add(v3b).multiplyScalar(0.5);
      ps.push.scale.y = Math.max(0.01, len);
      ps.push.quaternion.setFromUnitVectors(Y_AXIS, v3c.copy(v3b).sub(v3a).normalize());
    }

    CYLINDERS.forEach((c, i) => {
      const rad = (((theta - c.fireOffset) % 360) + 360) % 360 * DEG;
      const pinA = (c.pinPhase0 - theta) * DEG;
      const pin = v3a.set(c.x, R_CRANK * Math.cos(pinA), R_CRANK * Math.sin(pinA));
      const n = nVec[c.bank];
      const d = R_CRANK * Math.cos(rad) + Math.sqrt(ROD_SQ - R_CRANK * R_CRANK * Math.sin(rad) * Math.sin(rad));
      const pinPos = v3b.copy(n).multiplyScalar(d).setX(c.x);
      const pistonGrp = rodMeshes[i].piston;
      pistonGrp.position.copy(pinPos);
      pistonGrp.quaternion.setFromUnitVectors(Y_AXIS, n);
      const rod = rodMeshes[i].rod;
      rod.position.copy(pin);
      rod.quaternion.setFromUnitVectors(X_AXIS, v3c.copy(pinPos).sub(pin).normalize());
    });

    updateParticles(theta);
    // liner tint: selected cylinder in red, the firing cylinder in flame orange
    for (const l of linerMats) {
      const p = cylinderPhase(cylById[l.id], theta);
      const b = sampleTab(TAB.burn, p);
      if (l.id === state.selectedCyl) {
        l.mat.color.setHex(0xffb9a8);
        l.mat.emissive.setHex(0x5a1208);
      } else if (b > 0.03 && b < 0.985) {
        l.mat.color.setHex(0xffd2b4);
        l.mat.emissive.setHex(0x7a2606);
      } else {
        l.mat.color.copy(l.mat.userData.baseColor);
        l.mat.emissive.setHex(0x000000);
      }
    }
    for (const f of flames) {
      const psi = cylinderPhase(cylById[f.id], theta);
      const burn = sampleTab(TAB.burn, psi);
      const sinceIgn = psi >= 345 ? psi - 345 : 999;
      const flash = psi >= 345 && sinceIgn < 9 ? 1 - sinceIgn / 9 : 0;
      const power = psi >= 360 && psi < 470 ? Math.max(0, 1 - (psi - 360) / 110) : 0;
      const op = Math.max(flash * 0.95, power * 0.5 * burn);
      f.sprite.material.opacity = op;
      f.sprite.scale.setScalar(0.035 + 0.06 * Math.max(flash, power));
    }
  }
  const ROD_SQ = ENGINE.rodLength * ENGINE.rodLength;

  const C_INTAKE = new THREE.Color(0x3f8fd8);
  const C_COMP = new THREE.Color(0xb9c3cc);
  const C_WARM = new THREE.Color(0xe0a06a);
  const C_FLAME = new THREE.Color(0xffd08a);
  const C_BURN = new THREE.Color(0xff4a1e);
  const C_EXH = new THREE.Color(0xd97b33);
  const colorBase = new THREE.Color();

  function updateParticles(theta) {
    let k = 0;
    for (const c of CYLINDERS) {
      const psi = cylinderPhase(c, theta);
      const stroke = Math.min(3, Math.floor(psi / 180));
      const rad = (((theta - c.fireOffset) % 360) + 360) % 360 * DEG;
      const n = nVec[c.bank];
      const d = R_CRANK * Math.cos(rad) + Math.sqrt(ROD_SQ - R_CRANK * R_CRANK * Math.sin(rad) * Math.sin(rad));
      const crown = v3a.copy(n).multiplyScalar(d + 0.039).setX(c.x);
      const topY = DECK + 0.020;
      const h = Math.max(0.004, topY - (d + 0.039));
      const burn = sampleTab(TAB.burn, psi);
      for (let p = 0; p < PART_PER_CYL; p++, k++) {
        const s = pSeeds[k];
        let yf = s.h;
        if (stroke === 0) yf = 0.2 + 0.8 * frac(s.h + psi / 250);
        if (stroke === 3) yf = frac(s.h + psi / 160) * 0.95;
        const ang = s.a + psi * 0.012 * s.spin;
        const rr = s.r * (BORE_R - 0.005) * (0.5 + 0.5 * Math.sin(yf * Math.PI));
        dummy.position.set(
          crown.x + Math.cos(ang) * rr,
          crown.y + n.y * (h * yf),
          crown.z + n.z * (h * yf) + Math.sin(ang) * rr * 0.9,
        );
        const pop = stroke === 0 ? 1 : stroke === 1 ? 0.75 + 0.35 * (1 - yf) : stroke === 2 ? 1.15 : 0.7;
        dummy.scale.setScalar(pop * (stroke === 3 ? Math.max(0.05, 1 - yf) : 1));
        dummy.updateMatrix();
        particleMesh.setMatrixAt(k, dummy.matrix);
        if (stroke === 0) colorBase.copy(C_INTAKE);
        else if (stroke === 1) colorBase.copy(C_COMP).lerp(C_WARM, 0.35 * (1 - yf));
        else if (stroke === 2) colorBase.copy(C_FLAME).lerp(C_BURN, Math.min(1, burn + 0.15));
        else colorBase.copy(C_EXH);
        particleMesh.setColorAt(k, colorBase);
      }
    }
    particleMesh.instanceMatrix.needsUpdate = true;
    if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------ camera presets
  const PRESETS = {
    HERO: { pos: [-0.98, 0.45, 1.06], tgt: [0.05, 0.13, 0] },
    FRONT: { pos: [1.02, 0.26, 0.03], tgt: [0, 0.16, 0] },
    SIDE: { pos: [0.04, 0.3, 0.94], tgt: [0, 0.15, 0] },
    TOP: { pos: [0.06, 0.99, 0.13], tgt: [0, 0.14, 0] },
  };
  let camTween = null;
  function setView(name) {
    let preset = PRESETS[name];
    if (name === 'CYLINDER') {
      const c = cylById[state.selectedCyl] || CYLINDERS[0];
      const s = c.bank === 'L' ? -1 : 1;
      const tgt = bankWorld(s, c.x, 0.16, 0);
      const pos = tgt.clone().add(new THREE.Vector3(0.55, 0.33, s * 0.62));
      preset = { pos: pos.toArray(), tgt: tgt.toArray() };
    }
    if (!preset) return;
    camTween = {
      p0: camera.position.clone(), p1: new THREE.Vector3(...preset.pos),
      t0: controls.target.clone(), t1: new THREE.Vector3(...preset.tgt), t: 0,
    };
  }
  function tickCamera(dt) {
    if (!camTween) return;
    camTween.t = Math.min(1, camTween.t + dt / 0.7);
    const e = 1 - Math.pow(1 - camTween.t, 3);
    camera.position.lerpVectors(camTween.p0, camTween.p1, e);
    controls.target.lerpVectors(camTween.t0, camTween.t1, e);
    if (camTween.t >= 1) camTween = null;
  }

  function resize(w, h) {
    lastSize = [w, h];
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  let lastSize = [1, 1];
  let quality = 'high';
  function setQuality(q) {
    if (q === quality) return;
    quality = q;
    if (q === 'low') {
      renderer.setPixelRatio(1);
      key.shadow.mapSize.set(512, 512);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    } else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
      key.shadow.mapSize.set(1024, 1024);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    }
    resize(lastSize[0], lastSize[1]);
  }
  function render() {
    controls.update();
    renderer.render(scene, camera);
  }
  function pick(raycaster) {
    const hits = raycaster.intersectObjects(banks, true);
    for (const h of hits) {
      let o = h.object;
      while (o) { if (o.userData && o.userData.cyl) return o.userData.cyl; o = o.parent; }
    }
    return null;
  }
  function setSelected(id) { state.selectedCyl = id; refreshSelection(); }

  // trim the shadow pass: the valvetrain and ignition leads are small and numerous
  for (const vs of valveSets) vs.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  for (const ps of pushSets) {
    ps.rocker.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    ps.lifter.castShadow = false;
    ps.push.castShadow = false;
  }
  G.ignition.traverse((o) => { if (o.isMesh) o.castShadow = false; });

  applyShellMode();
  setFocus(null);
  refreshSelection();

  return {
    scene, camera, renderer, controls, state, G, banks, MATS, partGroups,
    setMode, setSectionOffset, setFocus, setView, poseEngine, tickCamera, resize, render, pick, setSelected,
    setPartVisible, showAllParts, PRESETS, setQuality,
  };
}

function frac(x) { return x - Math.floor(x); }

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,190,120,0.85)');
  g.addColorStop(0.6, 'rgba(255,90,30,0.25)');
  g.addColorStop(1, 'rgba(255,60,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

