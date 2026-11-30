/* =====================================================================
   HYDRAULIC RAM PUMP 3D  —  main.js
   ---------------------------------------------------------------------
   A science-fair explainer built with Three.js.

   MODE 1 "Build It"     : exploded view -> step-by-step assembly.
   MODE 2 "How It Works" : looping animation of the 4-stage pump cycle.

   UNITS: 1 Three.js unit = 1 foot. Every part is modeled at its true
   size, so a 3/4" pipe really is tiny next to the 7-foot drive pipe.

   The file is organized top-to-bottom:
     1. Setup (renderer, scene, camera, lights, ground)
     2. Materials + small geometry helpers
     3. Part builders (bucket, valves, tees, pipes ...)
     4. Layout (where each part goes, based on drop & lift height)
     5. Build-mode data (parts list, steps, captions)
     6. How-it-works simulation (particles, valves, pressure wave)
     7. User interface wiring
     8. Animation loop
   ===================================================================== */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }; // ease in/out
const DEG = Math.PI / 180;

/* =====================================================================
   1. SETUP
   ===================================================================== */
const container = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true; // needed for the cutaway view
container.appendChild(renderer.domElement);

// A second renderer draws HTML labels that float next to 3D objects.
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.className = 'label-layer';
document.body.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x121a26);
scene.fog = new THREE.Fog(0x121a26, 35, 80);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(-1, 6, 16);

// OrbitControls = drag to rotate, scroll to zoom, right-drag to pan.
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-1.5, 2.5, 0.8);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495; // don't go under the floor
controls.minDistance = 0.5;
controls.maxDistance = 45;

// ---- Soft lighting: sky/ground fill + one shadow-casting "sun" ----
scene.add(new THREE.HemisphereLight(0xdcecff, 0x223042, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(6, 16, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 10, top: 18, bottom: -6, near: 1, far: 50 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x9cc8ff, 0.6);
fill.position.set(-8, 6, -6);
scene.add(fill);

// ---- Ground + 1-foot grid ----
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: 0x1c2532, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(40, 40, 0x4a5d78, 0x2a3647); // 40 ft, 1 ft squares
grid.position.y = 0.002;
scene.add(grid);

/* =====================================================================
   2. MATERIALS + GEOMETRY HELPERS
   ===================================================================== */
// Real-world sizes, converted from inches to feet.
const IN = 1 / 12;
const R34 = (1.05 * IN) / 2;      // 3/4" PVC pipe outside radius (1.05" OD)
const R34_IN = (0.824 * IN) / 2;  // 3/4" PVC inside radius
const RFIT = (1.32 * IN) / 2;     // 3/4" fitting (tee) hub radius
const R15 = (1.9 * IN) / 2;       // 1-1/2" PVC outside radius (1.9" OD)
const R15_IN = (1.61 * IN) / 2;   // 1-1/2" PVC inside radius
const RTUBE = (0.625 * IN) / 2;   // 1/2" ID vinyl tube, 5/8" OD
const PY = 0.43;                  // height of the pump centerline (sits on 2 bricks)

// Colors/finishes for each kind of material. Every mesh gets its OWN
// copy of the material so we can make one part glow without the others.
const MAT_DEFS = {
  pvc: { color: 0xf6f6f1, roughness: 0.42 },       // white PVC fittings
  pipe: { color: 0xf2f2ec, roughness: 0.36 },      // white PVC pipe (goes see-through in How mode)
  valve: { color: 0x8a919a, roughness: 0.55 },     // gray valve bodies
  valveDark: { color: 0x4d545d, roughness: 0.6 },
  flapper: { color: 0xff9a1f, roughness: 0.45 },   // orange so the moving flappers stand out
  arrow: { color: 0x0b1f3a, roughness: 0.6 },      // the printed flow arrows
  handle: { color: 0xd8342c, roughness: 0.5 },
  clear: { color: 0xcdeeff, roughness: 0.08, transparent: true, opacity: 0.3, depthWrite: false },
  bucket: { color: 0xff8c2e, roughness: 0.65 },
  nylon: { color: 0xece4cf, roughness: 0.5 },
  cup: { color: 0xd8342c, roughness: 0.5 },
  wood: { color: 0x9b7048, roughness: 0.8 },
  alum: { color: 0xc4cad1, roughness: 0.35, metalness: 0.6 },
  brick: { color: 0x9c4a35, roughness: 0.9 },
  rubber: { color: 0x161616, roughness: 0.9 },
};

const allMeshes = []; // every part mesh (used when switching modes)

function makeMat(kind) {
  const m = new THREE.MeshStandardMaterial({ metalness: 0, ...MAT_DEFS[kind] });
  m.userData.baseOpacity = m.opacity;
  return m;
}

/** Create a mesh. `clip:true` means it gets sliced in the cutaway view. */
function mesh(geo, kind, { clip = false, shadow = true } = {}) {
  const m = new THREE.Mesh(geo, makeMat(kind));
  m.castShadow = shadow;
  m.receiveShadow = true;
  m.userData.kind = kind;
  m.userData.clip = clip;
  if (clip) m.material.side = THREE.DoubleSide; // so we can see inside once sliced
  allMeshes.push(m);
  return m;
}

// Cylinders: Three.js cylinders stand up along Y. cylX lays one along X.
const cylY = (r, h, seg = 24, rBottom = r, open = false) =>
  new THREE.CylinderGeometry(r, rBottom, h, seg, 1, open);
const cylX = (r, h, seg = 24) => new THREE.CylinderGeometry(r, r, h, seg).rotateZ(Math.PI / 2);

/** A flat arrow shape (like the arrow molded onto a check valve). Points +X. */
function arrowGeo(len, w) {
  const s = new THREE.Shape();
  const head = len * 0.4, shaft = w * 0.42;
  s.moveTo(-len / 2, -shaft / 2);
  s.lineTo(len / 2 - head, -shaft / 2);
  s.lineTo(len / 2 - head, -w / 2);
  s.lineTo(len / 2, 0);
  s.lineTo(len / 2 - head, w / 2);
  s.lineTo(len / 2 - head, shaft / 2);
  s.lineTo(-len / 2, shaft / 2);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

/** Box stretched between two points (used for ladder rails). */
function beam(a, b, w, d, kind) {
  const len = a.distanceTo(b);
  const m = mesh(new THREE.BoxGeometry(w, len, d), kind);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

/** A path made of straight lines with rounded corners (for the drive pipe). */
function roundedPath(points, r) {
  const path = new THREE.CurvePath();
  let prev = points[0].clone();
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dIn = p.clone().sub(points[i - 1]).normalize();
    const dOut = points[i + 1].clone().sub(p).normalize();
    const a = p.clone().addScaledVector(dIn, -r);
    const b = p.clone().addScaledVector(dOut, r);
    path.add(new THREE.LineCurve3(prev, a));
    path.add(new THREE.QuadraticBezierCurve3(a, p.clone(), b));
    prev = b;
  }
  path.add(new THREE.LineCurve3(prev, points[points.length - 1].clone()));
  return path;
}

/** Pre-sampled curve so particles can look up positions quickly. */
class PathLUT {
  constructor(curve, n = 400) {
    this.n = n;
    this.pts = [];
    this.tans = [];
    for (let i = 0; i <= n; i++) {
      this.pts.push(curve.getPointAt(i / n));
      this.tans.push(curve.getTangentAt(i / n).normalize());
    }
    this.length = curve.getLength();
  }
  sample(u, outP, outT) {
    const f = clamp(u, 0, 1) * this.n;
    const i = Math.min(Math.floor(f), this.n - 1);
    const t = f - i;
    outP.lerpVectors(this.pts[i], this.pts[i + 1], t);
    if (outT) outT.lerpVectors(this.tans[i], this.tans[i + 1], t).normalize();
    return outP;
  }
}

/* =====================================================================
   3. PART BUILDERS
   Each returns a THREE.Group centered on the part's own origin.
   ===================================================================== */

/** 5-gallon bucket. Origin = center of the bottom. */
function makeBucket() {
  const g = new THREE.Group();
  const wall = mesh(new THREE.CylinderGeometry(0.5, 0.43, 1.21, 48, 1, true), 'bucket');
  wall.material.side = THREE.DoubleSide;
  wall.position.y = 0.605;
  g.add(wall);
  const bottom = mesh(new THREE.CircleGeometry(0.43, 48).rotateX(-Math.PI / 2), 'bucket');
  bottom.position.y = 0.01;
  g.add(bottom);
  for (const y of [1.21, 1.06]) {
    const rim = mesh(new THREE.TorusGeometry(y > 1.1 ? 0.505 : 0.49, 0.02, 8, 48).rotateX(Math.PI / 2), 'bucket');
    rim.position.y = y;
    g.add(rim);
  }
  const handle = mesh(new THREE.TorusGeometry(0.5, 0.008, 6, 32, Math.PI), 'alum');
  handle.position.y = 1.12;
  handle.rotation.y = Math.PI / 2;
  g.add(handle);
  return g;
}

/** Bulkhead fitting: passes through the bucket wall. Local -X = inside the bucket. */
function makeBulkhead() {
  const g = new THREE.Group();
  const flange = mesh(cylX(0.11, 0.025), 'valveDark', { clip: true });
  flange.position.x = -0.075;
  const gasket = mesh(cylX(0.105, 0.012), 'rubber');
  gasket.position.x = -0.058;
  const body = mesh(cylX(0.06, 0.17), 'valveDark', { clip: true });
  body.position.x = -0.0;
  const nut = mesh(cylX(0.1, 0.045, 6), 'valveDark', { clip: true });
  nut.position.x = 0.0;
  const socket = mesh(cylX(0.064, 0.07), 'valveDark', { clip: true });
  socket.position.x = 0.09;
  g.add(flange, gasket, body, nut, socket);
  return g;
}

/** 3/4" PVC ball valve with red handle (handle in line with pipe = open). */
function makeBallValve() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const end = mesh(cylX(0.064, 0.1), 'valve', { clip: true });
    end.position.x = s * 0.1;
    const nut = mesh(cylX(0.074, 0.04, 8), 'valve', { clip: true });
    nut.position.x = s * 0.06;
    g.add(end, nut);
  }
  g.add(mesh(new THREE.SphereGeometry(0.08, 24, 16), 'valve', { clip: true }));
  const stem = mesh(cylY(0.014, 0.06), 'valveDark');
  stem.position.y = 0.09;
  const handle = mesh(new THREE.BoxGeometry(0.22, 0.022, 0.05), 'handle');
  handle.position.set(0.06, 0.125, 0);
  g.add(stem, handle);
  return g;
}

/** A plain straight pipe along X (or Y if vertical=true). */
function makePipe(r, len, vertical = false) {
  const g = new THREE.Group();
  g.add(mesh(vertical ? cylY(r, len) : cylX(r, len), 'pipe'));
  return g;
}

/** 3/4" tee: run along X, branch pointing up (+Y). */
function makeTee() {
  const g = new THREE.Group();
  g.add(mesh(cylX(RFIT, 0.22), 'pvc', { clip: true }));
  const branch = mesh(cylY(RFIT, 0.11), 'pvc', { clip: true });
  branch.position.y = 0.055;
  g.add(branch);
  for (const x of [-0.104, 0.104]) {
    const lip = mesh(cylX(RFIT + 0.004, 0.014), 'pvc', { clip: true });
    lip.position.x = x;
    g.add(lip);
  }
  const lipTop = mesh(cylY(RFIT + 0.004, 0.014), 'pvc', { clip: true });
  lipTop.position.y = 0.104;
  g.add(lipTop);
  return g;
}

/**
 * SWING CHECK VALVE. In its own local frame, the allowed flow direction
 * (the printed arrow) is +X.
 *   - A round SEAT sits across the flow path.
 *   - A FLAPPER hangs from a hinge at the top of the seat, on the
 *     downstream side. Flow in the arrow direction swings it open;
 *     flow backward slams it shut against the seat.
 * We keep a reference to the hinge ("pivot") so we can animate it.
 */
function makeCheckValve() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const end = mesh(cylX(0.062, 0.09), 'valve', { clip: true });
    end.position.x = s * 0.095;
    const ring = mesh(cylX(0.068, 0.016), 'valve', { clip: true });
    ring.position.x = s * 0.134;
    g.add(end, ring);
  }
  const bodyGeo = new THREE.SphereGeometry(0.075, 28, 18);
  bodyGeo.scale(1.25, 1, 1);
  g.add(mesh(bodyGeo, 'valve', { clip: true }));
  const bonnet = mesh(cylY(0.05, 0.06, 6), 'valveDark', { clip: true });
  bonnet.position.y = 0.072;
  g.add(bonnet);

  // seat ring (the flapper closes against this)
  const seat = mesh(new THREE.TorusGeometry(0.036, 0.007, 10, 28), 'valveDark', { clip: true });
  seat.rotation.y = Math.PI / 2;
  seat.position.x = -0.022;
  g.add(seat);

  // flapper on a hinge pin
  const pivot = new THREE.Group();
  pivot.position.set(-0.012, 0.038, 0);
  const disc = mesh(cylX(0.038, 0.009), 'flapper');
  disc.position.y = -0.038;
  const pin = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 8).rotateX(Math.PI / 2), 'valveDark');
  pivot.add(disc, pin);
  g.add(pivot);

  // printed flow-direction arrow on the front face
  const arrow = mesh(arrowGeo(0.13, 0.055), 'arrow', { shadow: false });
  arrow.material.side = THREE.DoubleSide;
  arrow.position.z = 0.078;
  g.add(arrow);

  g.userData.pivot = pivot;
  return g;
}

/** 1-1/2" x 3/4" reducer bushing: narrow bottom goes into Tee B, wide top takes the 1-1/2" pipe. */
function makeBushing() {
  const g = new THREE.Group();
  const low = mesh(cylY(0.05, 0.07), 'pvc', { clip: true });
  low.position.y = -0.05;
  const high = mesh(cylY(R15 + 0.012, 0.1), 'pvc', { clip: true });
  high.position.y = 0.035;
  g.add(low, high);
  return g;
}

function makeCap() {
  const g = new THREE.Group();
  g.add(mesh(cylY(R15 + 0.012, 0.12), 'pvc', { clip: true }));
  const top = mesh(new THREE.SphereGeometry(R15 + 0.012, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.18), 'pvc', { clip: true });
  top.position.y = 0.06 - (R15 + 0.012) * Math.cos(Math.PI * 0.18);
  g.add(top);
  return g;
}

/** 3/4" male adapter: slip socket + hex + male threads, along X. */
function makeMaleAdapter() {
  const g = new THREE.Group();
  const socket = mesh(cylX(0.052, 0.08), 'pvc', { clip: true });
  socket.position.x = -0.03;
  const hex = mesh(cylX(0.064, 0.03, 6), 'pvc', { clip: true });
  hex.position.x = 0.025;
  const thread = mesh(cylX(0.046, 0.05, 16), 'pvc', { clip: true });
  thread.position.x = 0.05;
  g.add(socket, hex, thread);
  return g;
}

/** 1/2" hose barb x 3/4" female thread. The ridges grip the vinyl tube. */
function makeBarb() {
  const g = new THREE.Group();
  const hex = mesh(cylX(0.062, 0.08, 6), 'nylon', { clip: true });
  hex.position.x = -0.05;
  const spigot = mesh(cylX(0.019, 0.1), 'nylon', { clip: true });
  spigot.position.x = 0.04;
  g.add(hex, spigot);
  for (const x of [0.02, 0.05, 0.08]) {
    const cone = mesh(new THREE.CylinderGeometry(0.019, 0.027, 0.025, 16).rotateZ(-Math.PI / 2), 'nylon', { clip: true });
    cone.position.x = x;
    g.add(cone);
  }
  return g;
}

function makeCup() {
  const g = new THREE.Group();
  const wall = mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.33, 32, 1, true), 'cup');
  wall.material.side = THREE.DoubleSide;
  wall.position.y = 0.165;
  const bottom = mesh(new THREE.CircleGeometry(0.11, 32).rotateX(-Math.PI / 2), 'cup');
  bottom.position.y = 0.005;
  g.add(wall, bottom);
  return g;
}

/* ---------- static scenery (not on the parts list) ---------- */
const scenery = new THREE.Group();
scene.add(scenery);

// two bricks under the pump
for (let i = 0; i < 2; i++) {
  const b = mesh(new THREE.BoxGeometry(0.667, 0.185, 0.333), 'brick');
  b.position.set(0.32, 0.0925 + i * 0.1875, 0);
  scenery.add(b);
}

const tableGroup = new THREE.Group();
const ladderGroup = new THREE.Group();
scenery.add(tableGroup, ladderGroup);

function clearGroup(g) {
  while (g.children.length) {
    const c = g.children.pop();
    c.geometry?.dispose();
    const i = allMeshes.indexOf(c);
    if (i >= 0) allMeshes.splice(i, 1);
  }
}

/** Wooden table whose top is at height h (so the bucket sits on it). */
function buildTable(h, cx) {
  clearGroup(tableGroup);
  const top = mesh(new THREE.BoxGeometry(2.4, 0.1, 2.0), 'wood');
  top.position.set(cx, h - 0.05, 0);
  tableGroup.add(top);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = mesh(new THREE.BoxGeometry(0.12, h - 0.1, 0.12), 'wood');
    leg.position.set(cx + sx * 1.05, (h - 0.1) / 2, sz * 0.85);
    tableGroup.add(leg);
  }
}

/** Aluminum step ladder, tall enough that its top step is at height H. */
const LADDER_X = 3.4;
function buildLadder(H) {
  clearGroup(ladderGroup);
  const xf = LADDER_X, xt = xf + 0.1 * H, xr = xt + 0.18 + 0.22 * H;
  for (const z of [-0.42, 0.42]) {
    ladderGroup.add(beam(V(xf, 0, z), V(xt, H, z), 0.1, 0.04, 'alum'));       // front rail
    ladderGroup.add(beam(V(xt + 0.18, H, z * 0.9), V(xr, 0, z * 1.05), 0.08, 0.035, 'alum')); // rear leg
  }
  for (let y = 0.9; y < H - 0.3; y += 0.95) {
    const rung = mesh(new THREE.BoxGeometry(0.16, 0.04, 0.84), 'alum');
    rung.position.set(xf + (xt - xf) * (y / H), y, 0);
    ladderGroup.add(rung);
  }
  const cap = mesh(new THREE.BoxGeometry(0.55, 0.08, 1.0), 'alum');
  cap.position.set(xt + 0.1, H + 0.04, 0);
  ladderGroup.add(cap);
  return { xt };
}

/* =====================================================================
   4. LAYOUT
   Computes where everything goes from the two numbers students can
   change: DROP height (bucket outlet above the pump) and LIFT height
   (tube outlet above the pump).
   ===================================================================== */
const state = {
  mode: 'build',
  step: 0,
  drop: 3,
  lift: 8,
  supply: 4,
  cutaway: true,
  autoCam: true,
};
let L = null; // current layout

function computeLayout() {
  const D = state.drop;
  const out = {};
  // ---- the pump (fixed on the bricks) ----
  out.teeA = V(0, PY, 0);
  out.c2 = V(0, PY + 0.143, 0);          // 2" connector up to the waste valve
  out.wasteValve = V(0, PY + 0.31, 0);
  out.c3 = V(0.143, PY, 0);              // Tee A -> delivery valve
  out.deliveryValve = V(0.31, PY, 0);
  out.c4 = V(0.483, PY, 0);              // delivery valve -> Tee B
  out.teeB = V(0.63, PY, 0);
  out.bushing = V(0.63, PY + 0.165, 0);
  out.chamber = V(0.63, PY + 1.2, 0);    // 2-ft air chamber (PY+0.2 .. PY+2.2)
  out.cap = V(0.63, PY + 2.225, 0);
  out.maleAdapter = V(0.775, PY, 0);
  out.barb = V(0.915, PY, 0);

  // ---- the drive pipe: 7 ft total, short level ends + straight slope ----
  const slopeLen = 7 - 0.7;
  const run = Math.sqrt(slopeLen * slopeLen - D * D); // Pythagoras!
  const lowCorner = V(-0.4, PY, 0);
  const upCorner = V(-0.4 - run, PY + D, 0);
  const pipeEnd = V(-0.06, PY, 0);
  const pipeStart = V(upCorner.x - 0.35, PY + D, 0);
  out.drivePath = roundedPath([pipeStart, upCorner, lowCorner, pipeEnd], 0.22);
  out.drivePipe = out.drivePath.getPointAt(0.5);

  // ---- the bucket end ----
  const xw = pipeStart.x - 0.45;          // outside of the bucket wall
  out.bulkhead = V(xw + 0.05, PY + D, 0);
  out.c1 = V(xw + 0.185, PY + D, 0);      // bulkhead -> ball valve
  out.ballValve = V(xw + 0.35, PY + D, 0);
  out.bucket = V(xw - 0.44, PY + D - 0.15, 0); // bottom center of bucket
  out.tableTop = PY + D - 0.15;

  // particles follow this path: inside bucket -> through valve -> drive pipe -> Tee A center
  out.flowPath = roundedPath([V(xw - 0.15, PY + D, 0), upCorner, lowCorner, V(0, PY, 0)], 0.22);
  // delivery path: Tee A -> delivery valve -> Tee B -> up into the air chamber
  out.deliveryPath = roundedPath([V(0, PY, 0), V(0.63, PY, 0), V(0.63, PY + 1.6, 0)], 0.06);

  // ---- ladder, cup, and the clear tube ----
  const H = PY + state.lift - 0.45; // ladder top-step height
  out.ladderH = H;
  const xt = LADDER_X + 0.1 * H;
  out.ladderTopX = xt;
  out.cup = V(xt + 0.1, H + 0.08, 0);
  const tubeTop = PY + state.lift;
  const railX = (y) => LADDER_X + 0.1 * y - 0.07;
  const pts = [
    V(0.94, PY, 0), V(1.3, PY, 0), V(1.75, 0.16, 0.12), V(2.4, 0.04, 0.32),
    V(LADDER_X - 0.3, 0.05, 0.47), V(railX(0.4), 0.4, 0.48),
  ];
  for (const f of [0.25, 0.5, 0.75]) pts.push(V(railX(H * f), H * f, 0.48));
  pts.push(V(railX(H - 0.1), H - 0.1, 0.48), V(xt + 0.02, tubeTop + 0.28, 0.32),
    V(xt + 0.1, tubeTop + 0.16, 0.06), V(xt + 0.1, tubeTop, 0));
  out.tubePath = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  out.tubing = out.tubePath.getPointAt(0.5);
  out.tubeTop = V(xt + 0.1, tubeTop, 0);
  return out;
}

/* =====================================================================
   5. BUILD-MODE DATA: parts, list, steps
   ===================================================================== */

// Every 3D part: label text, which step installs it, and where it floats
// in the exploded view. "cut" parts move to a staging row after step 1.
const PART_INFO = {
  bucket: { name: '5-Gallon Bucket', size: '12" dia × 14.5" tall', price: '$5', step: 2, exploded: V(-7.7, 4.4, 1.2), make: makeBucket },
  bulkhead: { name: 'Bulkhead Fitting', size: '3/4" w/ gasket', price: '$9', step: 2, exploded: V(-6.3, 2.7, 2.6), make: makeBulkhead },
  c1: { name: '4 × Connectors', size: '3/4" PVC × 2" each', price: 'cut from stick', step: 3, cut: true, exploded: V(-3.3, 1.0, 2.6), staged: V(-4.0, 0.35, 3.1), make: () => makePipe(R34, 0.167) },
  ballValve: { name: 'Ball Valve', size: '3/4" PVC', price: '$6', step: 3, exploded: V(-4.7, 1.9, 2.6), make: makeBallValve },
  drivePipe: { name: 'Drive Pipe', size: '3/4" PVC × 7 ft', price: '$5 stick', step: 4, cut: true, make: null },
  teeA: { name: 'Tee A', size: '3/4" PVC slip', price: '$1', step: 5, exploded: V(-1.4, 1.3, 2.6), make: makeTee },
  c2: { name: 'Connector', size: '3/4" PVC × 2"', price: 'cut', step: 5, cut: true, exploded: V(-3.0, 1.0, 2.6), staged: V(-3.5, 0.35, 3.1), make: () => makePipe(R34, 0.167, true) },
  wasteValve: { name: 'Waste Valve', size: '3/4" swing check', price: '$12', step: 5, exploded: V(-1.4, 2.7, 2.6), make: makeCheckValve },
  c3: { name: 'Connector', size: '3/4" PVC × 2"', price: 'cut', step: 6, cut: true, exploded: V(-2.7, 1.0, 2.6), staged: V(-3.0, 0.35, 3.1), make: () => makePipe(R34, 0.167) },
  deliveryValve: { name: 'Delivery Valve', size: '3/4" swing check', price: '$12', step: 6, exploded: V(0.2, 2.0, 2.6), make: makeCheckValve },
  c4: { name: 'Connector', size: '3/4" PVC × 2"', price: 'cut', step: 7, cut: true, exploded: V(-2.4, 1.0, 2.6), staged: V(-2.5, 0.35, 3.1), make: () => makePipe(R34, 0.167) },
  teeB: { name: 'Tee B', size: '3/4" PVC slip', price: '$1', step: 7, exploded: V(1.8, 1.3, 2.6), make: makeTee },
  bushing: { name: 'Reducer Bushing', size: '1-1/2" × 3/4"', price: '$2', step: 7, exploded: V(1.8, 2.7, 2.6), make: makeBushing },
  chamber: { name: 'Air Chamber', size: '1-1/2" PVC × 2 ft', price: '$5', step: 7, exploded: V(3.4, 2.5, 2.6), make: () => makePipe(R15, 2.0, true) },
  cap: { name: 'Cap', size: '1-1/2" PVC', price: '$2', step: 7, exploded: V(3.4, 4.4, 2.6), make: makeCap },
  maleAdapter: { name: 'Male Adapter', size: '3/4" slip × MPT', price: '$1', step: 8, exploded: V(5.0, 1.3, 2.6), make: makeMaleAdapter },
  barb: { name: 'Barb Fitting', size: '1/2" barb × 3/4" FPT', price: '$3', step: 8, exploded: V(5.0, 2.7, 2.6), make: makeBarb },
  tubing: { name: 'Clear Vinyl Tubing', size: '1/2" ID × 10 ft', price: '$7', step: 8, make: null },
  cup: { name: 'Cup', size: 'catches the water', price: '$0', step: 8, exploded: V(6.4, 2.0, 2.6), make: makeCup },
};

// The shopping list shown in the sidebar (checked off when installed).
const PARTS_LIST = [
  { name: '3/4" PVC pipe, 10-ft stick', note: 'drive pipe + four 2" connectors', price: 5, step: 1, parts: ['drivePipe', 'c1', 'c2', 'c3', 'c4'] },
  { name: 'PVC primer & cement', price: 9, step: 1, parts: [] },
  { name: '5-gallon bucket', price: 5, step: 2, parts: ['bucket'] },
  { name: '3/4" bulkhead fitting', price: 9, step: 2, parts: ['bulkhead'] },
  { name: 'Teflon (PTFE) tape', price: 1, step: 2, parts: [] },
  { name: '3/4" PVC ball valve', price: 6, step: 3, parts: ['ballValve'] },
  { name: '3/4" PVC tee (Tee A)', price: 1, step: 5, parts: ['teeA'] },
  { name: '3/4" swing check valve', note: 'waste valve', price: 12, step: 5, parts: ['wasteValve'] },
  { name: '3/4" swing check valve', note: 'delivery valve', price: 12, step: 6, parts: ['deliveryValve'] },
  { name: '3/4" PVC tee (Tee B)', price: 1, step: 7, parts: ['teeB'] },
  { name: '1-1/2" × 3/4" reducer bushing', price: 2, step: 7, parts: ['bushing'] },
  { name: '1-1/2" PVC pipe, 2 ft', note: 'air chamber', price: 5, step: 7, parts: ['chamber'] },
  { name: '1-1/2" PVC cap', price: 2, step: 7, parts: ['cap'] },
  { name: '3/4" male adapter', price: 1, step: 8, parts: ['maleAdapter'] },
  { name: '1/2" barb × 3/4" FPT', price: 3, step: 8, parts: ['barb'] },
  { name: '1/2" clear vinyl tubing, 10 ft', price: 7, step: 8, parts: ['tubing'] },
  { name: 'Hose clamp', price: 2, step: 8, parts: [] },
  { name: 'Cup, table & ladder', note: 'you probably have these', price: 0, step: 8, parts: ['cup'] },
];
const TOTAL_COST = PARTS_LIST.reduce((s, p) => s + p.price, 0);

// The 8 build steps (+ step 0 = exploded view).
const STEPS = [
  {
    title: 'Meet the parts',
    text: `Every part of the ram pump is floating apart so you can see it. The whole build costs about $${TOTAL_COST}. Press <b>Next Step</b> (or the → key) to assemble it.`,
    tip: '<b>Fun fact:</b> a ram pump has only TWO moving parts — the two check-valve flappers. It runs 24/7 with no electricity, powered only by falling water.',
    parts: [],
  },
  {
    title: 'Cut the pipe pieces',
    text: 'From the 10-ft stick of 3/4" PVC, cut one <b>7-ft drive pipe</b> and four <b>2-inch connectors</b>. Use a PVC cutter or hacksaw, then sand off the burrs.',
    tip: '<b>Tip:</b> Measure twice, cut once! Square cuts seal better. Dry-fit every joint before you glue anything.',
    parts: ['drivePipe', 'c1', 'c2', 'c3', 'c4'],
  },
  {
    title: 'Bucket bulkhead fitting',
    text: 'Drill a hole about 2" above the bottom of the bucket. Push the bulkhead through from the <b>inside</b> (rubber gasket inside), then tighten the nut on the outside. Set the bucket on the table.',
    tip: '<b>Tip:</b> Leaving 2" below the hole lets sand and dirt settle out instead of going into the pump. Wrap threads with Teflon tape.',
    parts: ['bucket', 'bulkhead'],
  },
  {
    title: 'Ball valve',
    text: 'Glue a 2" connector into the bulkhead, then glue the <b>ball valve</b> onto it. This is your on/off switch for the whole pump.',
    tip: '<b>Tip:</b> Handle lined up with the pipe = OPEN. Handle across the pipe = CLOSED. Keep it closed until the build is finished.',
    parts: ['c1', 'ballValve'],
  },
  {
    title: 'Drive pipe',
    text: 'Glue the <b>7-ft drive pipe</b> into the ball valve so it slopes straight down to where the pump sits on the bricks.',
    tip: '<b>Why rigid PVC?</b> A long, stiff, straight pipe holds a big "slug" of moving water — that is where the pump gets its energy. A floppy hose would stretch and absorb the hammer. Keep it straight, and let the ends meet the fittings level.',
    parts: ['drivePipe'],
  },
  {
    title: 'Tee A + waste valve',
    text: 'Glue <b>Tee A</b> on the end of the drive pipe with its branch pointing straight <b>up</b>. Glue a 2" connector in the top, then attach the swing check valve <b>BACKWARD</b> — its arrow points <b>down</b> into the tee.',
    tip: '<b>Why backward?</b> Upside down, gravity lets the flapper hang open, so water pours out. When the water gets fast enough it drags the flapper shut — SLAM — and that starts each pump cycle.',
    parts: ['teeA', 'c2', 'wasteValve'],
    warn: '⚠ Install BACKWARD — arrow points DOWN!',
  },
  {
    title: 'Delivery valve',
    text: 'Glue a 2" connector into the side of Tee A and attach the second check valve with its arrow pointing <b>AWAY</b> from the drive pipe (toward the air chamber).',
    tip: '<b>One-way door:</b> water can push into the air chamber, but it can never flow back out toward the drive pipe.',
    parts: ['c3', 'deliveryValve'],
    warn: '➜ Arrow points AWAY from the drive pipe',
  },
  {
    title: 'Tee B + air chamber',
    text: 'Join <b>Tee B</b> to the delivery valve with the last 2" connector, branch pointing up. Glue in the <b>reducer bushing</b>, the <b>2-ft piece of 1-1/2" pipe</b>, and <b>cap</b> the top.',
    tip: '<b>Air spring:</b> the trapped air acts like a spring — it soaks up each hard pulse and pushes water out smoothly. The cap must be airtight!',
    parts: ['c4', 'teeB', 'bushing', 'chamber', 'cap'],
  },
  {
    title: 'Outlet barb + clear tubing',
    text: 'Thread the barb fitting onto the <b>male adapter</b> (Teflon tape!) and glue the adapter into the side of Tee B. Push the <b>clear tubing</b> onto the barb, clamp it, and run it up the ladder to the cup.',
    tip: '<b>Start it up:</b> open the ball valve, then push the waste flapper down a few times until it starts clacking by itself. Water will climb the tube — no electricity!',
    parts: ['maleAdapter', 'barb', 'tubing', 'cup'],
  },
];

/* ---------- create all parts ---------- */
const parts = {}; // id -> part object

function makeLabel(html, cls) {
  const div = document.createElement('div');
  div.className = cls;
  div.innerHTML = html;
  return new CSS2DObject(div);
}

function createParts() {
  for (const [id, info] of Object.entries(PART_INFO)) {
    const group = info.make ? info.make() : new THREE.Group();
    if (id === 'wasteValve') group.rotation.z = -Math.PI / 2; // arrow (+X) now points DOWN (-Y)
    const p = { id, ...info, group, meshes: [], phase: Math.random() * 6.28 };
    // floating label (name, size, price)
    p.label = makeLabel(
      `<b>${info.name}</b><span class="sz">${info.size}</span><span class="pr">${info.price}</span>`,
      'part-label'
    );
    group.add(p.label);
    parts[id] = p;
    scene.add(group);
  }

  // Drive pipe & tubing are curved tubes built from the layout path.
  parts.drivePipe.group.add(mesh(new THREE.BufferGeometry(), 'pipe'));
  const tube = mesh(new THREE.BufferGeometry(), 'clear', { shadow: false });
  parts.tubing.group.add(tube);

  // Label heights: just above each part's bounding box.
  for (const p of Object.values(parts)) {
    p.group.traverse((o) => { if (o.isMesh) p.meshes.push(o); });
    if (p.id === 'drivePipe' || p.id === 'tubing') continue;
    const box = new THREE.Box3().setFromObject(p.group);
    const top = box.max.y - p.group.position.y;
    p.label.position.set(0, top + 0.12, 0);
    if (p.id === 'wasteValve') p.label.position.set(-0.32, 0, 0); // rotated group: local -x = world up
  }
  parts.tubing.label.position.set(1.0, 0.8, 0);
  parts.teeB.label.position.set(0, -0.2, 0);     // below, so it doesn't cover the bushing label
  parts.bushing.label.position.x = 0.4;
  parts.chamber.label.position.set(0.45, 0.5, 0);  // beside the pipe, not on top under the cap
}

/** (Re)build everything that depends on drop/lift height. */
function relayout(snap = false) {
  L = computeLayout();
  for (const p of Object.values(parts)) p.base = L[p.id].clone();

  // Drive pipe tube geometry, centered on its own midpoint
  const dp = parts.drivePipe;
  const dGeo = new THREE.TubeGeometry(L.drivePath, 200, R34, 16, false);
  dGeo.translate(-L.drivePipe.x, -L.drivePipe.y, -L.drivePipe.z);
  dp.meshes[0].geometry.dispose();
  dp.meshes[0].geometry = dGeo;
  dp.label.position.set(0, 0.2, 0);
  dp.exploded = V(-2.9, 3.4 + state.drop / 2, 1.5);
  dp.staged = V(-2.9, 0.45 + state.drop / 2, 3.3);

  // Clear tubing geometry
  const tb = parts.tubing;
  const tGeo = new THREE.TubeGeometry(L.tubePath, 360, RTUBE, 12, false);
  tGeo.translate(-L.tubing.x, -L.tubing.y, -L.tubing.z);
  tb.meshes[0].geometry.dispose();
  tb.meshes[0].geometry = tGeo;
  tb.exploded = L.tubing.clone().add(V(1.8, 0.5, 1.8));

  buildTable(L.tableTop, L.bucket.x);
  buildLadder(L.ladderH);
  rebuildHowGeometry();

  if (snap) for (const p of Object.values(parts)) p.group.position.copy(targetFor(p));
}

/** Where should a part be right now? (exploded / staged / installed) */
function targetFor(p) {
  if (state.mode === 'how' || state.step >= p.step) return p.base;
  if (p.cut && state.step >= 1) return p.staged;
  return p.exploded;
}
const isInstalled = (p) => state.mode === 'how' || state.step >= p.step;

/* =====================================================================
   6. HOW-IT-WORKS SIMULATION
   One pump cycle is split into 4 stages. `sim.p` goes 0 -> 1 through a
   cycle, then wraps around. Everything (valves, particles, pressure)
   is calculated from `p`, so step-through and pause are easy.
   ===================================================================== */
const STAGES = [
  {
    start: 0, end: 0.42, name: 'Acceleration',
    text: 'Water falls from the bucket and <b>speeds up</b> in the long drive pipe. The waste valve flapper is hanging open, so the water just pours out of it. The moving water is storing <b>kinetic energy</b> (½·m·v²) — watch the particles turn from blue to white as they speed up.',
    tip: '<b>Physics:</b> gravity accelerates the water column. Seven feet of 3/4" pipe holds about 1.6 lb of water — a heavy, fast-moving "slug".',
  },
  {
    start: 0.42, end: 0.52, name: 'Slam! (Water Hammer)',
    text: 'When the water is fast enough, it <b>drags the waste flapper shut</b> — SLAM! The moving water can\'t stop instantly, so its momentum turns into a huge <b>pressure spike</b>. A shock wave races back up the pipe (in real life at about 4,000 ft/s, the speed of sound in water). Watch the gauge jump.',
    tip: '<b>Physics:</b> this is "water hammer" — the same bang you hear when a faucet shuts off fast. Momentum (m·v) can\'t just disappear, so pressure skyrockets.',
  },
  {
    start: 0.52, end: 0.76, name: 'Delivery',
    text: 'The spike is higher than the pressure in the air chamber, so it <b>pushes the delivery valve open</b>. A slug of water bursts into the chamber and <b>squeezes the trapped air</b> like a spring.',
    tip: '<b>Physics:</b> Boyle\'s Law — squeeze air into half the space and its pressure doubles (P₁V₁ = P₂V₂). The air is storing energy.',
  },
  {
    start: 0.76, end: 1.0, name: 'Recoil + Reset',
    text: 'The water column runs out of momentum, so the <b>delivery valve swings shut</b>. The squeezed air <b>expands and pushes water up the clear tube</b> in a steady stream. Pressure in the drive pipe drops, the waste flapper <b>falls open</b> by gravity, and the cycle starts again.',
    tip: '<b>Energy trade:</b> a LOT of water falling a little way lifts a LITTLE water a long way. A real pump repeats this about once per second.',
  },
];
const stageOf = (p) => STAGES.findIndex((s) => p >= s.start && p < s.end);

const sim = {
  p: 0,
  playing: true,
  speed: 1,
  period: 4.0,     // seconds per cycle at 1x (slow motion; real pumps ~1 s)
  stepMode: false,
  stopAt: null,
  peak: 0,
};

/** Speed of the water in the drive pipe (0 = still, 1 = fastest). */
function driveVelocity(p) {
  if (p < 0.42) return 0.12 + 0.88 * (1 - Math.exp(-p / 0.12)) / (1 - Math.exp(-0.42 / 0.12));
  if (p < 0.52) return 1 - 0.45 * ((p - 0.42) / 0.1);            // slows as it hits the closed valve
  if (p < 0.76) { const k = (p - 0.52) / 0.24; return 0.55 * (1 - k) * (1 - k); } // pours into chamber, stops
  const k = (p - 0.76) / 0.24;                                   // brief backflow (recoil), then restarts
  return -0.15 * Math.sin(Math.PI * Math.min(1, k / 0.6)) + (k > 0.6 ? 0.12 * ((k - 0.6) / 0.4) : 0);
}
/** Waste flapper angle: 80° = hanging open, 0° = shut against its seat. */
function wasteAngle(p) {
  if (p < 0.4) return 80 - 22 * smooth(p / 0.4);   // flow starts lifting it
  if (p < 0.425) return 58 * (1 - smooth((p - 0.4) / 0.025)); // SNAP shut
  if (p < 0.84) return 0;
  const k = (p - 0.84) / 0.1;                        // falls open by gravity, small bounce
  return k >= 1 ? 80 : 80 * smooth(k) + 6 * Math.sin(k * Math.PI);
}
/** Delivery flapper angle: 0° = closed, 60° = pushed open. */
function deliveryAngle(p) {
  if (p < 0.52 || p > 0.78) return 0;
  if (p < 0.55) return 60 * smooth((p - 0.52) / 0.03);
  if (p < 0.73) return 60 - 15 * ((p - 0.55) / 0.18);
  return 45 * (1 - smooth((p - 0.73) / 0.05));
}
/** Height of water inside the air chamber (ft). */
const CH_BOTTOM = PY + 0.25, CH_LEN = 1.93;
function chamberWater(p) {
  const h0 = 0.62, rise = 0.32;
  if (p < 0.52) return h0;
  if (p < 0.76) return h0 + rise * smooth((p - 0.52) / 0.24);
  return h0 + rise * (1 - smooth((p - 0.76) / 0.24));
}
/** Pressure at the pump (psi), for the gauge. */
function pressureAt(p) {
  const stat = 0.433 * state.drop;              // 1 ft of water = 0.433 psi
  const del = 0.433 * state.lift + 1.0;         // needed to push water up the tube
  const peak = Math.min(38, Math.max(del * 1.9, stat + 14));
  if (p < 0.42) return stat * (1 - 0.55 * smooth(p / 0.42));
  if (p < 0.52) {
    const k = (p - 0.42) / 0.1;
    return k < 0.15 ? lerp(stat * 0.45, peak, k / 0.15) : lerp(peak, del * 1.1, smooth((k - 0.15) / 0.85));
  }
  if (p < 0.76) return lerp(del * 1.1, del, (p - 0.52) / 0.24);
  const k = (p - 0.76) / 0.24;
  return k < 0.35 ? lerp(del, stat * 0.2, k / 0.35) : lerp(stat * 0.2, stat, (k - 0.35) / 0.65);
}
/** The science-fair formula. */
function deliveredFlow() {
  return state.supply * (state.drop / state.lift) * 0.6;
}

/* ---------- How-mode 3D objects ---------- */
const how = new THREE.Group();
how.visible = false;
scene.add(how);

const waterMat = (op, color = 0x2f8cff) =>
  new THREE.MeshStandardMaterial({ color, transparent: true, opacity: op, depthWrite: false, roughness: 0.2 });

const bucketWater = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.432, 1.0, 40), waterMat(0.55));
const driveWater = new THREE.Mesh(new THREE.BufferGeometry(), waterMat(0.25));
const tubeWater = new THREE.Mesh(new THREE.BufferGeometry(), waterMat(0.5));
const chamberW = new THREE.Mesh(cylY(R15_IN * 0.97, 1, 24), waterMat(0.6));
const airPocket = new THREE.Mesh(
  cylY(R15_IN * 0.95, 1, 24),
  new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x88ccff, emissiveIntensity: 0.3, transparent: true, opacity: 0.22, depthWrite: false })
);
const cupWater = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.112, 0.1, 24), waterMat(0.7));
how.add(bucketWater, driveWater, tubeWater, chamberW, airPocket, cupWater);

// Pressure-wave ring that travels back up the drive pipe
const waveRing = new THREE.Mesh(
  new THREE.TorusGeometry(R34 + 0.02, 0.014, 10, 40),
  new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
);
const waveGlow = new THREE.Mesh(
  new THREE.TorusGeometry(R34 + 0.05, 0.035, 10, 40),
  new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })
);
const slamFlash = new THREE.PointLight(0xffc060, 0, 3);
slamFlash.position.set(0, PY + 0.2, 0.2);
how.add(waveRing, waveGlow, slamFlash);

// Labels shown only in How mode
const anno = {
  waste: makeLabel('Waste valve', 'anno'),
  delivery: makeLabel('Delivery valve', 'anno'),
  chamber: makeLabel('Air chamber', 'anno'),
  air: makeLabel('Air pocket', 'anno'),
  drive: makeLabel('Drive pipe (7 ft)', 'anno'),
  hammer: makeLabel('WATER HAMMER!', 'anno hammer'),
  tube: makeLabel('To the cup ↑', 'anno'),
};
for (const a of Object.values(anno)) how.add(a);

/* ---------- particles (instanced spheres = fast) ---------- */
const SLOW = new THREE.Color(0x2f8fff), MID = new THREE.Color(0x6cc4ff), FAST = new THREE.Color(0xffffff);
const tmpC = new THREE.Color();
/** Water color from speed 0..1: deep blue -> light blue -> white. */
function speedColor(s) {
  s = clamp(s, 0, 1);
  return s < 0.4 ? tmpC.copy(SLOW).lerp(MID, s / 0.4) : tmpC.copy(MID).lerp(FAST, (s - 0.4) / 0.6);
}

function makeParticles(n, r) {
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  for (let i = 0; i < n; i++) im.setColorAt(i, SLOW);
  how.add(im);
  return im;
}
const dummy = new THREE.Object3D();
function setParticle(im, i, pos, scale, color) {
  dummy.position.copy(pos);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  im.setMatrixAt(i, dummy.matrix);
  if (color) im.setColorAt(i, color);
}
/** Random point in a small disk (so particles fill the pipe, not a single line). */
function diskOffset(rMax) {
  const r = Math.sqrt(Math.random()) * rMax, a = Math.random() * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
}
/** Two directions perpendicular to tangent t. */
const _up = V(0, 1, 0), _x = V(1, 0, 0), _n = V(), _b = V();
function perp(t) {
  _n.crossVectors(t, Math.abs(t.y) < 0.9 ? _up : _x).normalize();
  _b.crossVectors(t, _n).normalize();
}

// A) water in the drive pipe
const DRIVE_N = 280;
const driveP = { im: makeParticles(DRIVE_N, 0.013), u: [], off: [] };
for (let i = 0; i < DRIVE_N; i++) { driveP.u.push(Math.random()); driveP.off.push(diskOffset(0.019)); }
// B) water spilling out of the waste valve
const SPILL_N = 260;
const spillP = { im: makeParticles(SPILL_N, 0.014), list: [], acc: 0 };
for (let i = 0; i < SPILL_N; i++) spillP.list.push({ alive: false, p: V(), v: V() });
// C) water pushed through the delivery valve into the air chamber
const DEL_N = 150;
const delP = { im: makeParticles(DEL_N, 0.012), list: [], acc: 0 };
for (let i = 0; i < DEL_N; i++) delP.list.push({ alive: false, u: 0, off: [0, 0] });
// D) water climbing the clear tube
const TUBE_N = 240;
const tubeP = { im: makeParticles(TUBE_N, 0.009), u: [], off: [] };
for (let i = 0; i < TUBE_N; i++) { tubeP.u.push(Math.random()); tubeP.off.push(diskOffset(0.008)); }

let driveLUT, delLUT, tubeLUT;

function rebuildHowGeometry() {
  driveLUT = new PathLUT(L.flowPath, 500);
  delLUT = new PathLUT(L.deliveryPath, 200);
  tubeLUT = new PathLUT(L.tubePath, 600);

  driveWater.geometry.dispose();
  driveWater.geometry = new THREE.TubeGeometry(L.flowPath, 200, R34_IN * 0.95, 10, false);
  tubeWater.geometry.dispose();
  tubeWater.geometry = new THREE.TubeGeometry(L.tubePath, 360, RTUBE * 0.7, 8, false);

  bucketWater.position.set(L.bucket.x, L.bucket.y + 0.52, 0);
  cupWater.position.set(L.cup.x, L.cup.y + 0.06, 0);
  chamberW.position.x = airPocket.position.x = 0.63;

  anno.waste.position.set(0, PY + 0.62, 0);
  anno.delivery.position.set(0.31, PY - 0.2, 0);
  anno.chamber.position.set(0.63, PY + 2.5, 0);
  anno.drive.position.copy(driveLUT.sample(0.62, V())).add(V(0, 0.25, 0));
  anno.tube.position.copy(tubeLUT.sample(0.55, V())).add(V(-0.45, 0, 0));
}

const _p = V(), _t = V(), _q = V();
const WASTE_TOP = V(0, PY + 0.45, 0);

function updateHow(dt) {
  // ---- advance the cycle clock ----
  let simDt = 0;
  if (sim.playing) {
    simDt = dt * sim.speed;
    let np = sim.p + simDt / sim.period;
    if (sim.stopAt !== null) {
      // step-through mode: stop at the end of the current stage
      const target = sim.stopAt < sim.p ? sim.stopAt + 1 : sim.stopAt;
      if (np >= target) {
        np = target;
        sim.playing = false;
        sim.stopAt = null;
        updatePlayButton();
      }
    }
    sim.p = np % 1;
  }
  const p = sim.p;
  const v = driveVelocity(p);
  const stage = stageOf(p);

  // ---- valve flappers ----
  parts.wasteValve.group.userData.pivot.rotation.z = wasteAngle(p) * DEG;
  parts.deliveryValve.group.userData.pivot.rotation.z = deliveryAngle(p) * DEG;

  // ---- A) drive pipe particles ----
  const du = (v * 6.0 * simDt) / driveLUT.length; // 6 ft/s at full speed (slow-mo)
  const col = speedColor(Math.abs(v));
  for (let i = 0; i < DRIVE_N; i++) {
    let u = driveP.u[i] + du;
    if (u > 1) u -= 1;
    if (u < 0) u += 1;
    driveP.u[i] = u;
    driveLUT.sample(u, _p, _t);
    perp(_t);
    const [a, b] = driveP.off[i];
    _p.addScaledVector(_n, a).addScaledVector(_b, b);
    setParticle(driveP.im, i, _p, 1, col);
  }
  driveP.im.instanceMatrix.needsUpdate = true;
  driveP.im.instanceColor.needsUpdate = true;

  // ---- B) waste spill: shoots out the top of the open waste valve ----
  const wasteOpen = wasteAngle(p) > 25 && p < 0.42;
  if (wasteOpen) spillP.acc += 140 * v * simDt;
  for (const s of spillP.list) {
    if (spillP.acc < 1) break;
    if (s.alive) continue;
    s.alive = true;
    spillP.acc -= 1;
    s.p.copy(WASTE_TOP).add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04));
    const sp = 0.8 + 1.6 * v;
    s.v.set((Math.random() - 0.5) * 0.9, sp * (0.8 + Math.random() * 0.4), (Math.random() - 0.5) * 0.9);
  }
  spillP.acc = Math.min(spillP.acc, 5);
  spillP.list.forEach((s, i) => {
    if (s.alive && simDt > 0) {
      s.v.y -= 9 * simDt;
      s.p.addScaledVector(s.v, simDt);
      if (s.p.y < 0.02) s.alive = false;
    }
    setParticle(spillP.im, i, s.p, s.alive ? 1 : 0, speedColor(s.v.length() / 3));
  });
  spillP.im.instanceMatrix.needsUpdate = true;
  spillP.im.instanceColor.needsUpdate = true;

  // ---- C) delivery: water squirts through the delivery valve into the chamber ----
  const level = chamberWater(p);
  const surfaceY = CH_BOTTOM + level;
  if (p >= 0.52 && p < 0.75) delP.acc += 110 * simDt;
  for (const d of delP.list) {
    if (delP.acc < 1) break;
    if (d.alive) continue;
    d.alive = true;
    delP.acc -= 1;
    d.u = Math.random() * 0.05;
    d.off = diskOffset(0.016);
  }
  delP.acc = Math.min(delP.acc, 5);
  delP.list.forEach((d, i) => {
    if (d.alive) {
      d.u += (3.2 * simDt) / delLUT.length;
      delLUT.sample(d.u, _p, _t);
      if (_p.y > surfaceY || d.u >= 1) d.alive = false;
      perp(_t);
      _p.addScaledVector(_n, d.off[0]).addScaledVector(_b, d.off[1]);
    }
    setParticle(delP.im, i, _p, d.alive ? 1 : 0, speedColor(0.85));
  });
  delP.im.instanceMatrix.needsUpdate = true;
  delP.im.instanceColor.needsUpdate = true;

  // ---- air chamber: water level + compressed air pocket ----
  chamberW.scale.y = level;
  chamberW.position.y = CH_BOTTOM + level / 2;
  const air = CH_LEN - level;
  airPocket.scale.y = air;
  airPocket.position.y = CH_BOTTOM + level + air / 2;
  const squeeze = (CH_LEN - 0.62) / air;          // Boyle's law: P ∝ 1/V
  airPocket.material.opacity = 0.16 + 0.35 * (squeeze - 1) * 2.2;
  airPocket.material.emissiveIntensity = 0.25 + (squeeze - 1) * 2.5;
  anno.air.position.set(0.63 + 0.3, CH_BOTTOM + level + air / 2, 0);
  anno.air.element.textContent = squeeze > 1.03 ? `Air squeezed! ×${squeeze.toFixed(2)} pressure` : 'Air pocket';

  // ---- D) clear tube: steady stream (air chamber smooths the pulses) ----
  const q = deliveredFlow();
  const recoilBoost = stage === 3 ? 0.35 * Math.sin(((p - 0.76) / 0.24) * Math.PI) : 0;
  const tubeSpeed = (0.35 + 1.6 * clamp(q / 2, 0.05, 1)) * (1 + recoilBoost); // ft/s (slow-mo)
  const tdu = (tubeSpeed * simDt) / tubeLUT.length;
  const tcol = speedColor(tubeSpeed / 2.6);
  for (let i = 0; i < TUBE_N; i++) {
    let u = tubeP.u[i] + tdu;
    if (u > 1) u -= 1;
    tubeP.u[i] = u;
    tubeLUT.sample(u, _p, _t);
    perp(_t);
    _p.addScaledVector(_n, tubeP.off[i][0]).addScaledVector(_b, tubeP.off[i][1]);
    setParticle(tubeP.im, i, _p, 1, tcol);
  }
  tubeP.im.instanceMatrix.needsUpdate = true;
  tubeP.im.instanceColor.needsUpdate = true;

  // ---- pressure wave ring (water hammer) ----
  const waveK = (p - 0.42) / 0.14;
  const waveOn = waveK >= 0 && waveK <= 1;
  waveRing.visible = waveGlow.visible = waveOn;
  anno.hammer.visible = waveOn;
  if (waveOn) {
    const u = 1 - waveK * 0.97;
    driveLUT.sample(u, _p, _t);
    for (const r of [waveRing, waveGlow]) {
      r.position.copy(_p);
      r.quaternion.setFromUnitVectors(V(0, 0, 1), _t);
    }
    const s = 1 + 0.5 * Math.sin(waveK * Math.PI * 6);
    waveRing.scale.setScalar(s);
    waveGlow.scale.setScalar(s * 1.2);
    waveRing.material.opacity = 1 - waveK * 0.5;
    waveGlow.material.opacity = 0.4 * (1 - waveK * 0.6);
    anno.hammer.position.copy(_p).add(V(0, 0.32, 0));
  }
  slamFlash.intensity = p > 0.42 && p < 0.47 ? 3 * (1 - (p - 0.42) / 0.05) : 0;

  // ---- UI: gauge, stage, caption ----
  const psi = pressureAt(p);
  sim.peak = Math.max(sim.peak * (1 - dt * 0.15), psi);
  updateGauge(psi, sim.peak);
  setStageUI(stage, p);
}

/* =====================================================================
   7. USER INTERFACE
   ===================================================================== */
const $ = (id) => document.getElementById(id);
const capKicker = $('cap-kicker'), capTitle = $('cap-title'), capText = $('cap-text'), capTip = $('cap-tip');

/* ---------- parts list ---------- */
const listEls = [];
function buildPartsList() {
  const ul = $('parts-list');
  PARTS_LIST.forEach((item) => {
    const li = document.createElement('li');
    li.innerHTML = `<input type="checkbox" tabindex="-1"><span class="name">${item.name}${item.note ? `<span class="note">${item.note}</span>` : ''}</span><span class="price">$${item.price}</span>`;
    // hovering an item makes its 3D parts glow
    li.addEventListener('mouseenter', () => (hoverParts = new Set(item.parts)));
    li.addEventListener('mouseleave', () => (hoverParts = null));
    ul.appendChild(li);
    listEls.push(li);
  });
  $('cost-total').textContent = `$${TOTAL_COST}`;
  const dots = $('dots');
  STEPS.forEach((_, i) => {
    const d = document.createElement('span');
    d.title = i === 0 ? 'Exploded view' : `Step ${i}`;
    d.addEventListener('click', () => setStep(i));
    dots.appendChild(d);
  });
}
let hoverParts = null;

/* ---------- warning callouts in 3D ---------- */
const callWaste = makeLabel('⬇ Arrow DOWN — flapper hangs open', 'callout');
const callDelivery = makeLabel('Arrow ➜ away from drive pipe', 'callout');
// The waste valve group is rotated -90°: local (x, y) maps to world (y, -x).
callWaste.position.set(-0.12, -0.75, 0);     // = world: 0.75 ft left, 0.12 ft up
callDelivery.position.set(0, -0.22, 0);

/* ---------- build mode: go to a step ---------- */
let activeParts = new Set();
function setStep(s) {
  state.step = clamp(s, 0, STEPS.length - 1);
  const step = STEPS[state.step];
  activeParts = new Set(step.parts);

  capKicker.textContent = state.step === 0 ? 'Exploded view' : `Step ${state.step} of ${STEPS.length - 1}`;
  capTitle.textContent = step.title;
  capText.innerHTML = step.text;
  capTip.innerHTML = step.tip;
  $('btn-back').disabled = state.step === 0;
  $('btn-next').innerHTML = state.step === STEPS.length - 1 ? 'See it work &#9654;' : 'Next Step &#9654;';

  // warning banner + 3D callouts
  const w = $('warning');
  w.classList.toggle('hidden', !step.warn);
  w.classList.toggle('danger', state.step === 5);
  if (step.warn) w.textContent = step.warn;
  callWaste.visible = state.step === 5;
  callDelivery.visible = state.step === 6;

  // parts list check boxes + running cost
  let spent = 0;
  PARTS_LIST.forEach((item, i) => {
    const done = state.step >= item.step;
    listEls[i].classList.toggle('done', done);
    listEls[i].classList.toggle('active', item.step === state.step && state.step > 0);
    listEls[i].querySelector('input').checked = done;
    if (done) spent += item.price;
  });
  $('cost-installed').textContent = `$${spent}`;
  $('cost-fill').style.width = `${(100 * spent) / TOTAL_COST}%`;

  [...$('dots').children].forEach((d, i) => {
    d.className = i === state.step ? 'current' : i < state.step ? 'done' : '';
  });

  updatePartLabels();
  updateViewOffset();
  if (state.autoCam) flyToStep(state.step);
}

function updatePartLabels() {
  for (const p of Object.values(parts)) {
    const isConnector = /^c\d$/.test(p.id);
    let show = state.mode === 'build' && (!isInstalled(p) || (activeParts.has(p.id) && !isConnector));
    // one label covers all four connectors while they wait to be installed
    if (isConnector && p.id !== 'c1') show = false;
    if (p.id === 'c1' && state.step >= 1 && state.step < 3) show = true;
    p.label.visible = show;
    p.label.element.classList.toggle('active', activeParts.has(p.id));
  }
  const showAnno = state.mode === 'how';
  for (const a of Object.values(anno)) a.visible = showAnno;
  if (state.mode === 'build') { callWaste.visible = state.step === 5; callDelivery.visible = state.step === 6; }
  else callWaste.visible = callDelivery.visible = false;
}

/* ---------- camera moves ---------- */
const camTween = { active: false, pos: V(), target: V() };
const VIEW_DIR = V(0.22, 0.3, 1).normalize();
function flyTo(target, dist, dir = VIEW_DIR) {
  camTween.active = true;
  camTween.target.copy(target);
  camTween.pos.copy(target).addScaledVector(dir, dist);
}
controls.addEventListener('start', () => (camTween.active = false)); // user grabbed the mouse

/**
 * The UI panels cover the left side and the bottom of the screen. We shift
 * the camera's "center point" into the open area so the model isn't hidden.
 */
const viewArea = { dx: 0, dy: 0, fw: 1, fh: 1 };
function updateViewOffset() {
  const W = window.innerWidth, H = window.innerHeight;
  const cap = $('caption').getBoundingClientRect();
  const left = state.mode === 'build' && W > 900 ? $('parts-panel').getBoundingClientRect().right : 0;
  const top = 70;
  const bottom = cap.height > 0 ? cap.top : H;
  viewArea.dx = left / 2;                 // shift right by half the left panel
  viewArea.dy = (H - bottom - top) / 2;   // shift up by half the caption (minus the top bar)
  viewArea.fw = (W - left) / W;           // fraction of the screen that is free
  viewArea.fh = (bottom - top) / H;
  camera.setViewOffset(W, H, -viewArea.dx, viewArea.dy, W, H);
}

function overviewView() {
  const left = L.bucket.x - 1.0;
  const right = Math.max(L.ladderTopX + 1.4, state.mode === 'build' && state.step < 8 ? 7.6 : 0);
  const top = Math.max(L.bucket.y + 1.6, PY + state.lift + 0.6, state.mode === 'build' && state.step < 2 ? 5.2 : 0);
  const w = right - left, h = top + 0.4;
  const vfov = camera.fov * DEG;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const dist = Math.max(w / (2 * Math.tan(hfov / 2) * viewArea.fw), h / (2 * Math.tan(vfov / 2) * viewArea.fh)) * 1.0 + 1.5;
  return { target: V((left + right) / 2, h / 2 - 0.2, 0.6), dist };
}
function flyToStep(s) {
  const o = overviewView();
  const views = {
    0: o,
    1: { target: V(-3.2, 1.6, 2.4), dist: 7.5 },
    2: { target: L.bucket.clone().add(V(0.4, 0.5, 0)), dist: 5 },
    3: { target: L.ballValve.clone(), dist: 2.4 },
    4: { target: L.drivePipe.clone(), dist: Math.max(9, o.dist * 0.65) },
    5: { target: V(0, PY + 0.25, 0), dist: 2.0 },
    6: { target: V(0.25, PY + 0.1, 0), dist: 1.9 },
    7: { target: V(0.6, PY + 1.25, 0), dist: 6.2 },
    8: o,
  };
  const v = views[s];
  flyTo(v.target, v.dist);
}
function flyToView(name) {
  if (name === 'overview') { const o = overviewView(); flyTo(o.target, o.dist); }
  if (name === 'pump') flyTo(V(0.2, PY + 0.95, 0), 3.6);
  if (name === 'valves') flyTo(V(0.2, PY + 0.18, 0), 1.25);
  if (name === 'top') flyTo(L.tubeTop.clone().add(V(0, -0.2, 0)), 3.2);
}

/* ---------- mode switching ---------- */
function setMode(mode) {
  state.mode = mode;
  document.body.className = `mode-${mode}`;
  document.querySelectorAll('.mode-switch button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  how.visible = mode === 'how';
  applyMaterials();
  updatePartLabels();
  updateViewOffset();
  if (mode === 'how') {
    $('warning').classList.add('hidden');
    for (const p of Object.values(parts)) p.group.position.copy(p.base); // snap together
    flyToView('pump');
    lastStage = -1;
  } else {
    setStep(state.step);
    // valves at rest: waste flapper hangs open, delivery closed
    parts.wasteValve.group.userData.pivot.rotation.z = 80 * DEG;
    parts.deliveryValve.group.userData.pivot.rotation.z = 0;
  }
}

/** X-ray pipes and slice fittings in How mode; normal look in Build mode. */
const clipPlane = new THREE.Plane(V(0, 0, -1), 0); // keeps the back half (z < 0)
function applyMaterials() {
  const howMode = state.mode === 'how';
  for (const m of allMeshes) {
    const mat = m.material, k = m.userData.kind;
    let op = mat.userData.baseOpacity;
    if (howMode && k === 'pipe') op = 0.2;
    if (howMode && k === 'bucket') op = 0.45;
    const transparent = op < 1;
    if (mat.transparent !== transparent) {
      mat.transparent = transparent;
      mat.depthWrite = !transparent;
      mat.needsUpdate = true;
    }
    mat.opacity = op;
    mat.clippingPlanes = howMode && state.cutaway && m.userData.clip ? [clipPlane] : null;
  }
}

/* ---------- gauge ---------- */
const GAUGE_MAX = 40;
const gaugeAngle = (psi) => -120 + (240 * clamp(psi, 0, GAUGE_MAX)) / GAUGE_MAX;
function polar(deg, r) {
  const a = (deg - 90) * DEG;
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
}
function buildGauge() {
  const g = $('gauge-ticks');
  let svg = `<path d="M ${polar(-120, 78).join(' ')} A 78 78 0 1 1 ${polar(120, 78).join(' ')}" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="7"/>`;
  for (let psi = 0; psi <= GAUGE_MAX; psi += 2) {
    const a = gaugeAngle(psi), major = psi % 10 === 0;
    const [x1, y1] = polar(a, major ? 64 : 70), [x2, y2] = polar(a, 75);
    svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${major ? '#e8eef6' : '#6c7f98'}" stroke-width="${major ? 2 : 1}"/>`;
    if (major) { const [tx, ty] = polar(a, 52); svg += `<text x="${tx}" y="${ty + 3}" text-anchor="middle" class="tick-label">${psi}</text>`; }
  }
  g.innerHTML = svg;
  $('gauge-red').setAttribute('d', `M ${polar(gaugeAngle(25), 78).join(' ')} A 78 78 0 0 1 ${polar(120, 78).join(' ')}`);
}
function updateGauge(psi, peak) {
  $('gauge-needle').setAttribute('transform', `rotate(${gaugeAngle(psi)} 100 100)`);
  $('gauge-peak').setAttribute('transform', `rotate(${gaugeAngle(peak)} 100 100)`);
  $('psi-out').textContent = psi.toFixed(1);
}

/* ---------- stage caption ---------- */
let lastStage = -1;
function setStageUI(stage, p) {
  $('cycle-fill').style.width = `${p * 100}%`;
  if (stage === lastStage) return;
  lastStage = stage;
  const s = STAGES[stage];
  capKicker.textContent = `Stage ${stage + 1} of 4`;
  capTitle.textContent = s.name;
  capText.innerHTML = s.text;
  capTip.innerHTML = s.tip;
  document.querySelectorAll('#stage-bar li').forEach((li) => li.classList.toggle('active', +li.dataset.stage === stage));
}

/* ---------- output readout ---------- */
function updateOutput() {
  const q = deliveredFlow();
  $('drop-out').textContent = `${state.drop.toFixed(state.drop % 1 ? 2 : 1)} ft`;
  $('lift-out').textContent = `${state.lift.toFixed(1)} ft`;
  $('supply-out').textContent = `${state.supply.toFixed(1)} gal/min`;
  $('q-out').textContent = q.toFixed(2);
  $('q-hr').textContent = Math.round(q * 60).toLocaleString();
  $('q-day').textContent = Math.round(q * 1440).toLocaleString();
  $('formula').innerHTML = `${state.supply.toFixed(1)} &times; (${state.drop} &divide; ${state.lift}) &times; 0.6`;
  $('q-note').textContent = state.lift <= state.drop * 1.5
    ? 'Note: the formula is only a rough guide when lift is close to the drop.'
    : `Lifts water ${(state.lift / state.drop).toFixed(1)}× higher than it falls!`;
  $('q-note').style.color = state.lift <= state.drop * 1.5 ? '' : 'var(--ok)';
}

function updatePlayButton() {
  $('btn-play').innerHTML = sim.playing ? '&#10074;&#10074; Pause' : '&#9654; Play';
}

/** Step-through: play from here to the end of the current (or next) stage. */
function nextStage() {
  const eps = 0.0005;
  const ends = STAGES.map((s) => s.end - eps);
  let target = ends.find((e) => e > sim.p + 1e-4);
  if (target === undefined) target = ends[0];
  sim.stopAt = target;
  sim.playing = true;
  updatePlayButton();
}

function wireUI() {
  document.querySelectorAll('.mode-switch button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => flyToView(b.dataset.view)));
  $('btn-full').addEventListener('click', toggleFullscreen);

  $('btn-next').addEventListener('click', () => (state.step === STEPS.length - 1 ? setMode('how') : setStep(state.step + 1)));
  $('btn-back').addEventListener('click', () => setStep(state.step - 1));
  $('autocam').addEventListener('change', (e) => { state.autoCam = e.target.checked; });

  $('btn-play').addEventListener('click', () => {
    sim.playing = !sim.playing;
    sim.stopAt = null;
    updatePlayButton();
  });
  $('btn-cut').addEventListener('click', () => {
    state.cutaway = !state.cutaway;
    $('btn-cut').textContent = `Cutaway: ${state.cutaway ? 'ON' : 'OFF'}`;
    $('btn-cut').classList.toggle('on', state.cutaway);
    applyMaterials();
  });
  $('speed').addEventListener('input', (e) => {
    sim.speed = +e.target.value;
    $('speed-out').textContent = `${sim.speed.toFixed(2)}×`;
  });
  $('stepmode').addEventListener('change', (e) => {
    sim.stepMode = e.target.checked;
    $('btn-stage').disabled = !sim.stepMode;
    if (sim.stepMode) { sim.playing = false; sim.stopAt = null; updatePlayButton(); }
  });
  $('btn-stage').addEventListener('click', nextStage);

  for (const id of ['drop', 'lift', 'supply']) {
    $(id).addEventListener('input', (e) => {
      state[id] = +e.target.value;
      if (id !== 'supply') relayout(true);
      updateOutput();
    });
  }

  // Keyboard shortcuts (handy when presenting)
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'range') return;
    if (state.mode === 'build') {
      if (e.key === 'ArrowRight') setStep(state.step + 1);
      if (e.key === 'ArrowLeft') setStep(state.step - 1);
    } else {
      if (e.key === ' ') { e.preventDefault(); sim.stepMode ? nextStage() : $('btn-play').click(); }
      if (e.key === 'ArrowRight' && sim.stepMode) nextStage();
      if (e.key.toLowerCase() === 'c') $('btn-cut').click();
    }
    if (e.key === '1') setMode('build');
    if (e.key === '2') setMode('how');
    if (e.key.toLowerCase() === 'f') toggleFullscreen();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
    updateViewOffset();
  });
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
}

/* =====================================================================
   8. ANIMATION LOOP
   ===================================================================== */
const clock = new THREE.Clock();
let time = 0;

function updateParts(dt) {
  const k = 1 - Math.exp(-dt * 4.5); // smooth "ease toward target" each frame
  for (const p of Object.values(parts)) {
    _q.copy(targetFor(p));
    if (!isInstalled(p) && !(p.cut && state.step >= 1)) _q.y += Math.sin(time * 1.3 + p.phase) * 0.05; // gentle float
    p.group.position.lerp(_q, k);

    // glow: pulse the active step's parts (or hovered list item) blue
    const glow = state.mode === 'build' && (activeParts.has(p.id) || hoverParts?.has(p.id));
    const intensity = glow ? 0.35 + 0.3 * Math.sin(time * 5) : 0;
    for (const m of p.meshes) {
      m.material.emissive.setHex(glow ? 0x2a8cff : 0x000000);
      m.material.emissiveIntensity = intensity;
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  time += dt;

  updateParts(dt);
  if (state.mode === 'how') updateHow(dt);

  if (camTween.active) {
    const k = 1 - Math.exp(-dt * 3);
    camera.position.lerp(camTween.pos, k);
    controls.target.lerp(camTween.target, k);
    if (camera.position.distanceTo(camTween.pos) < 0.01) camTween.active = false;
  }
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

/* ---------- start everything ---------- */
function init() {
  createParts();
  parts.wasteValve.group.add(callWaste);
  parts.deliveryValve.group.add(callDelivery);
  relayout(true);
  parts.wasteValve.group.userData.pivot.rotation.z = 80 * DEG; // hangs open
  buildPartsList();
  buildGauge();
  wireUI();
  updateOutput();
  setMode('build');
  // start the camera at the overview immediately
  const o = overviewView();
  controls.target.copy(o.target);
  camera.position.copy(o.target).addScaledVector(VIEW_DIR, o.dist);
  camTween.active = false;
  $('loading').classList.add('gone');
  animate();
}
init();

// expose a few things for debugging in the browser console
window.ramPump = { state, sim, parts, setStep, setMode, scene, camera };
