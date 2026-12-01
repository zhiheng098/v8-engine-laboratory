# Third-party notices

The single-file build `v8-engine-laboratory.html` bundles the following
open-source software. Their licenses apply to those portions of the file.

---

## three.js

- Version: r180 (`three@0.180.0`)
- Project: https://github.com/mrdoob/three.js
- Used modules: core `three`, `OrbitControls`, `RoomEnvironment`,
  `BufferGeometryUtils` (all part of the three.js distribution)
- License: MIT

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

## Build-time only (not shipped)

- **esbuild** — MIT — https://github.com/evanw/esbuild
- **playwright** — Apache-2.0 — https://github.com/microsoft/playwright
  (used only by the local capture / QA scripts)

## Reference data

Engine dimensions are taken from public Chevrolet Performance documentation
and standard Small-Block Chevrolet dimensions. See `src/params.js` (`SOURCES`)
and the parameter table inside the simulator. No proprietary drawings, CAD
files or copyrighted artwork are included.
