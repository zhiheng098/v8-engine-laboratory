# V8 Engine Laboratory

**A working 90° cross-plane V8 you can take apart in your browser.**

Real slider-crank kinematics · live four-stroke cycle · instrument-grade telemetry · **one 790 KB offline HTML file**.

[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f.svg)](LICENSE)
[![Single file](https://img.shields.io/badge/delivery-single%20HTML-d3382a.svg)](#quick-start)
[![Offline](https://img.shields.io/badge/network-none-2f78c8.svg)](#quick-start)
[![three.js](https://img.shields.io/badge/three.js-r180-8b96a2.svg)](https://threejs.org)
[![Live demo](https://img.shields.io/badge/demo-online-2f78c8.svg)](https://zhanghen098.github.io/v8-engine-laboratory/)

![V8 Engine Laboratory](media/hero.png)


## Watch it run

![Demo — cutaway, cylinder tracking and playback control](media/demo.gif)

<sub>Captured frame-by-frame from the actual simulator — every motion in this clip is computed live, nothing is keyframed or edited. Full 17-second clip: **[media/demo.mp4](media/demo.mp4)**.</sub>

---

## What this is

Most “3D engine” demos are puppets: a few cylinders sliding up and down, a crank that spins at whatever speed looks nice, and gauges filled with random numbers.

This is not that. **Every visible part and every number on the page is derived from one state variable — the crankshaft angle θ.** The pistons sit on the exact slider-crank solution, the camshaft turns at exactly half the crank speed, the valves follow the cam profile, and the pressure gauge is the same array that draws the indicator diagram. Pause the engine and the whole laboratory freezes mid-stroke; drag the timeline and everything lands on the same angle together.

It is built to answer a simple question properly: *what actually happens inside a V8, and why?*

## Quick start

1. Download **`v8-engine-laboratory.html`** from this repository.
2. Double-click it.
3. That’s it — no server, no build step, no CDN, no network access at runtime.

**Live demo:** **https://zhanghen098.github.io/v8-engine-laboratory/** — the included
GitHub Actions workflow redeploys the simulator on every push to `main`.

Tested in Chrome / Edge (Chromium 120+), 1600×900 and 1920×1080, with graceful
scaling down to 1366×768.

---

## What you can do

| Area | What it gives you |
|---|---|
| **3D engine** | Cast-iron V8 with two 45° banks, eight glass liners, one camshaft in the valley, 16 valves, pushrods, rockers, intake plenum and runners, headers, spark plugs, distributor and HT leads, flywheel and damper. |
| **Cutaways** | `SOLID` · `SECTION` (draggable cutting plane) · `GLASS` · `XRAY`, so you can go from a complete engine to a bare crankshaft train without losing context. |
| **Part isolation** | Focus any subsystem (block, heads, pistons, rods, crank, cam, valvetrain, intake, exhaust), dim the rest, or hide it behind a single button. |
| **Cylinder tracking** | Click a cylinder in 3D, click its number, or click a firing-order chip. The right panel, the charts, the highlight ring and the camera all follow that cylinder. |
| **Telemetry** | Crank/cam angle, active cylinder, stroke, torque, power, IMEP, fuel flow, coolant, piston position/velocity/acceleration, chamber pressure and temperature, valve lift. |
| **Instrumentation** | Live pressure–crank-angle trace, valve-lift diagram with overlap band, P–V indicator diagram, plus 2D slider-crank and cross-plane crank schematics. |
| **Playback** | Play/pause, ±1° single step, 0–720° timeline scrub, loop, auto-tour, seven speed presets from 1/120× to 1× plus a continuous logarithmic speed slider. |
| **Labels** | Toggleable part callouts with click-to-inspect cards (function, principle, connections, live state). |

### Controls

| Action | Input |
|---|---|
| Orbit | Left-drag |
| Pan | Right-drag |
| Zoom | Mouse wheel |
| Camera | `HERO` `FRONT` `SIDE` `TOP` `CYLINDER` |
| Cutaway | `SOLID` `SECTION` `GLASS` `XRAY` + `PLANE` slider |
| Pick a cylinder | Click it in 3D, or click a firing-order chip |
| Playback | Transport buttons, timeline drag, speed presets / slider |
| Reset view | `SHOW ALL / 全部显示` |

---

## The machine

Reference engine: **Chevrolet Small-Block 350** (350 HO crate architecture) — 90° cross-plane V8, OHV pushrod, naturally aspirated.

| Parameter | Value | Provenance |
|---|---|---|
| Layout | 90° cross-plane V8, OHV, 16 valves | **published** |
| Displacement | 5.735 L (350 cu in) | **published** |
| Bore × stroke | 101.6 × 88.39 mm (4.000 × 3.480 in) | **published** |
| Connecting rod | 144.78 mm (5.700 in) | **published** |
| Crank radius | 44.20 mm | **derived** |
| Compression ratio | 9.1 : 1 | **published** |
| Bore pitch / deck height | 111.76 mm / 229.2 mm | **published** |
| Firing order | 1-8-4-3-6-5-7-2 | **published** |
| Valve lift I / E | 11.05 / 11.68 mm | **estimated** |
| Valve events | IVO 12° BTDC · IVC 48° ABDC · EVO 52° BBDC · EVC 12° ATDC | **estimated** |
| Ignition | 15° BTDC | **estimated** |
| Rocker ratio | 1.5 : 1 | **published** |

**published** = stated in public manufacturer documentation · **derived** = computed from published values · **estimated** = engineering estimate for this simplified model.

The full source list (S1–S5) is embedded in the simulator under *SPECIFICATION → MODEL NOTES*, and lives in [`src/params.js`](src/params.js).

---

## How it works

```
                         ┌──────────────────────────┐
        θ (crank angle)  │  one engine state object  │
        ───────────────► │  engineState(θ, rpm)      │
                         └────────────┬─────────────┘
                                      │
        ┌─────────────────┬───────────┼────────────┬──────────────────┐
        ▼                 ▼           ▼            ▼                  ▼
   crankshaft        pistons &     camshaft     cylinder           dashboard,
   & rods            slider-crank  @ θ/2        thermodynamics     charts,
                     solution      → valve lift → P, T, burn        schematics
```

### Kinematics (exact, not keyframed)

Piston travel from TDC, with crank radius *r* and rod length *l*:

```
x(θ) = r(1 − cos θ) + l − √(l² − r² sin²θ)
β(θ) = asin(r sin θ / l)          // rod angle
v = ω · dx/dθ,  a = ω² · d²x/dθ²
```

Each of the eight cylinders gets its phase from the published firing order, so the
90° firing cadence and the 720° four-stroke cycle emerge from the data rather than
from eight hand-tuned animations. The crank throws come out at 0°/90°/270°/180° —
the cross-plane layout — with two rods sharing each pin.

### Valvetrain

The camshaft rotates at **θ/2**. Sixteen cam lobes are built from a profile function
and phased so each nose meets its lifter at the valve’s peak-lift angle. Lift then
travels through lifter → pushrod → 1.5:1 rocker → valve, and the spring compresses
with it. The same lift table drives the 3D valves and the valve-timing chart, so the
two can never drift apart.

### Thermodynamics (single-zone, clearly labelled)

- intake at 0.88 bar, polytropic compression (n = 1.34)
- Wiebe heat release starting 15° BTDC over ~50°
- polytropic expansion, blowdown and exhaust at ~1.1 bar
- temperature-dependent specific heat as a stand-in for dissociation

This produces the chamber pressure, temperature, indicated work, IMEP, torque, power
and fuel-flow figures. **It is a teaching model, not CFD and not measured data.**

### Rendering

- three.js r180, PBR materials, one HDR-style procedural environment, soft shadows
- ~98k triangles, ~500 draw calls, instanced gas particles
- automatic quality fallback: if the first 2.5 s average below ~34 fps, the page drops
  pixel ratio and shadow resolution instead of stuttering
- every frame is a pure function of (θ, rpm); `window.__render(angle)` reproduces any
  frame exactly, which is how the demo above was recorded

---

## Screenshots

| Section cutaway | Cylinder close-up |
|---|---|
| ![Section](media/section.png) | ![Cylinder](media/cylinder.png) |

| Telemetry panel | Mechanism schematics |
|---|---|
| ![Telemetry](media/telemetry.png) | ![Schematics](media/schematics.png) |

---

## Accuracy and honest limitations

**What is exact**

- Slider-crank geometry for all eight cylinders (verified: rod length error 0.0000 mm
  across 145 crank angles × 8 rods).
- Camshaft speed ratio exactly 0.500.
- Firing order and 90° firing intervals, verified angle by angle.
- 720° cycle closure (state at 720° is identical to 0°), deterministic rendering.

**What is simplified**

- Cylinder pressure/temperature: single-zone model, no flow, no flame propagation,
  no knock, no emissions.
- Valve lift, timing and ignition advance are typical Small-Block estimates, not
  measured cam-card data.
- Rocker geometry preserves the 1.5:1 ratio and the linkage motion, but the arm
  layout is schematic.
- Gas visualisation is a particle metaphor for the four strokes — not a CFD result.
- Torque, power and fuel consumption are model outputs and are labelled `SIM` in the UI.
- Friction and thermal inertia are lumped constants; coolant/oil temperatures are
  steady-state placeholders.

If you need real numbers, use a dyno. If you need to *understand* the mechanism, this
is built for you.

---

## Build from source

Requires Node.js 18+.

```bash
npm install          # three, esbuild, playwright
npm run build        # → v8-engine-laboratory.html (single file, ~790 KB)
```

`build.mjs` bundles `src/main.js` with esbuild and inlines the result into
`src/index.html`, including the MIT notice for the bundled three.js.

Project layout:

```
src/
  params.js        engine data + provenance (published / derived / estimated)
  kinematics.js    slider-crank, cam profile, valve timing, thermodynamics
  engine3d.js      three.js scene, materials, cutaways, camera, picking
  ui.js            panels, charts, 2D schematics, part inspector
  main.js          state machine, playback clock, public QA hooks
  index.html       layout + CSS (bundle marker for the build)
build.mjs          single-file packager
media/             README assets (screenshots, demo)
v8-engine-laboratory.html   committed build — this is the deliverable
```

QA and capture scripts (Playwright) live in `test/` and are development tools; they
are not needed to use the simulator.

---

## License

[MIT](LICENSE) © 2026 V8 Engine Laboratory contributors.

The bundled build contains **three.js** (MIT); the full notice is in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and is embedded in the HTML itself.

Engine dimensions come from public Chevrolet Performance documentation and standard
Small-Block Chevrolet specs. No proprietary drawings, CAD data or copyrighted artwork
are included — every mesh in the scene is generated from code.

---

## 中文简介

**这是一台可以拆开看的 V8。** 一个约 790 KB 的离线 HTML 文件，双击即开，无需服务器与网络。

- **真实运动学**：八个活塞全部按曲柄滑块精确解运动，曲轴 720° 一个完整四冲程循环，凸轮轴恒为曲轴一半转速，点火顺序 1-8-4-3-6-5-7-2。
- **同一状态驱动**：3D 零件、仪表数字、压力曲线、气门升程图、P-V 示功图、左侧机构示意图全部来自同一个曲轴角状态，暂停/拖动/改转速后依然严格同步。
- **工程仪表台**：实时缸压、缸温、活塞位移/速度、气门升程、扭矩功率油耗（标注为模型估算）、可拖动剖切、四种透视模式、部件隔离与零件说明。
- **1/60 慢放**：真实 2400 rpm，屏幕等效 40 rpm，界面同时显示真实转速 / 视觉倍速 / 模拟时间。
- **参数有出处**：缸径 101.6 mm、行程 88.39 mm、连杆 144.78 mm、压缩比 9.1:1、90° V 角等来自公开资料；升程与配气相位为典型值估算，页面内已逐项标注 P/D/E。

**构建**：`npm install && npm run build`。**许可**：MIT（内含 three.js，同样 MIT）。

---

## Acknowledgements

- [three.js](https://threejs.org) — MIT
- Chevrolet Performance public engine datasheets for the reference dimensions
- Built in the spirit of single-file, offline-first machine explainers
