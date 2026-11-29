import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ---------------------------------- config --------------------------------- */

export const FOG_COLOR = 0xb4beb7;
export const CARRIAGE_Z = -10;

const Z_START = 12;        // near edge of the recycled band (just behind the camera)
const Z_SPAN = 170;        // depth of the recycled band
const SLEEPER_GAP = 0.68;
const RAIL_X = 0.72;       // half track gauge
const RAIL_LEN = 460;

export const LANE_W = 3.6;                 // spacing between the three tracks
export const LANES = [-LANE_W, 0, LANE_W];
const TRACK_HALF = LANE_W + RAIL_X + 1.35; // ballast half width
const PLATFORM_X = 8.2;                    // station platform centre
const PLATFORM_SPAN = Z_SPAN;
const PLATFORM_GAP = PLATFORM_SPAN / 4;    // four stations in the band
const BOARD_SPEED = 4.2;                   // m/s, slow enough to let people on
const BOARD_REACH = 4.6;                   // metres of platform edge to stop along

const mod = (x, m) => ((x % m) + m) % m;

/* --------------------------------- textures -------------------------------- */

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTexture(canvas, { rx = 1, ry = 1, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}

function makeSkyTexture() {
  const w = 512, h = 256;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.00, '#55635f');
  grad.addColorStop(0.22, '#74827c');
  grad.addColorStop(0.40, '#9daaa2');
  grad.addColorStop(0.49, '#c6d0c4');
  grad.addColorStop(0.53, '#e4e6d6');
  grad.addColorStop(0.57, '#e0cbaa');
  grad.addColorStop(0.62, '#b9bdb0');
  grad.addColorStop(0.75, '#8b968c');
  grad.addColorStop(1.00, '#2e3530');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // soft dawn banding, warmer and heavier towards the horizon
  for (let i = 0; i < 60; i++) {
    const y = h * (0.18 + Math.random() * 0.36);
    const x = Math.random() * w;
    const rw = 40 + Math.random() * 140;
    const rh = 1.2 + Math.random() * 4.5;
    const warm = y > h * 0.44;
    g.fillStyle = warm
      ? `rgba(255,224,182,${0.03 + Math.random() * 0.07})`
      : `rgba(196,212,206,${0.03 + Math.random() * 0.05})`;
    g.beginPath();
    g.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2);
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// the clear blue day the dawn grows into, for the environment reflections
function makeDaySkyTexture() {
  const w = 512, h = 256;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.00, '#2f6fc4');
  grad.addColorStop(0.35, '#5f9fd8');
  grad.addColorStop(0.52, '#a8cfe8');
  grad.addColorStop(0.60, '#dcecf2');
  grad.addColorStop(1.00, '#c9d8cf');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  for (let i = 0; i < 50; i++) {
    const y = h * (0.1 + Math.random() * 0.4);
    const x = Math.random() * w;
    const rw = 50 + Math.random() * 150;
    const rh = 1.5 + Math.random() * 5;
    g.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.08})`;
    g.beginPath();
    g.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2);
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeWoodTexture() {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');

  g.fillStyle = '#3b332b';
  g.fillRect(0, 0, s, s);

  const boards = 8;
  const bw = s / boards;

  for (let i = 0; i < boards; i++) {
    const v = 44 + Math.random() * 26;
    g.fillStyle = `rgb(${Math.round(v + 9)},${Math.round(v)},${Math.round(v - 7)})`;
    g.fillRect(i * bw, 0, bw - 1, s);

    for (let k = 0; k < 110; k++) {
      const x = i * bw + Math.random() * (bw - 2);
      const y = Math.random() * s;
      const len = 10 + Math.random() * 70;
      const a = 0.04 + Math.random() * 0.13;
      g.fillStyle = Math.random() < 0.55
        ? `rgba(16,13,10,${a})`
        : `rgba(126,110,90,${a * 0.7})`;
      g.fillRect(x, y, 1 + Math.random() * 1.4, len);
    }

    g.fillStyle = 'rgba(10,8,7,0.85)';
    g.fillRect(i * bw + bw - 1.6, 0, 1.6, s);
  }

  // weathering / grime
  for (let k = 0; k < 70; k++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 8 + Math.random() * 58;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, Math.random() < 0.62 ? 'rgba(14,12,10,0.17)' : 'rgba(150,132,110,0.08)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  return c;
}

function makeGroundTexture() {
  const s = 256;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');

  g.fillStyle = '#a8a8a8';
  g.fillRect(0, 0, s, s);

  for (let k = 0; k < 520; k++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 3 + Math.random() * 26;
    const v = Math.random() < 0.5 ? 255 : 40;
    const a = 0.03 + Math.random() * 0.09;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${v},${v},${v},${a})`);
    rg.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  return c;
}

// the colour of the ground: moss, dry grass and wet dark patches
function makeGroundColorTexture() {
  const s = 256;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');

  g.fillStyle = '#c3cabe';
  g.fillRect(0, 0, s, s);

  for (let k = 0; k < 260; k++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 8 + Math.random() * 46;
    const pick = Math.random();
    const col = pick < 0.42 ? '24,32,24' : pick < 0.78 ? '96,108,86' : '176,186,166';
    const a = 0.05 + Math.random() * 0.16;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${col},${a})`);
    rg.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  for (let k = 0; k < 5000; k++) {
    const v = 60 + Math.random() * 140;
    g.fillStyle = `rgba(${Math.round(v)},${Math.round(v + 4)},${Math.round(v - 2)},${0.03 + Math.random() * 0.06})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1, 1);
  }

  return c;
}

function makeBallastTexture() {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');

  g.fillStyle = '#2b2d29';
  g.fillRect(0, 0, s, s);

  for (let k = 0; k < 7000; k++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const w = 1 + Math.random() * 3;
    const h = 1 + Math.random() * 3;
    const v = 30 + Math.random() * 70;
    g.fillStyle = `rgba(${Math.round(v)},${Math.round(v * 1.02)},${Math.round(v * 0.95)},${0.35 + Math.random() * 0.5})`;
    g.fillRect(x, y, w, h);
  }

  return c;
}

function makeCloudTexture() {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  g.clearRect(0, 0, s, s);
  g.globalCompositeOperation = 'lighter';

  for (let i = 0; i < 130; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 18 + Math.random() * 96;
    const a = 0.04 + Math.random() * 0.11;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(255,255,255,${a})`);
    rg.addColorStop(0.5, `rgba(255,255,255,${a * 0.42})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  return c;
}

function makeGlowTexture() {
  const s = 128;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  rg.addColorStop(0.0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.18, 'rgba(255,226,180,0.72)');
  rg.addColorStop(0.45, 'rgba(255,186,116,0.20)');
  rg.addColorStop(1.0, 'rgba(255,170,90,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, s, s);
  return c;
}

function makeShadowTexture() {
  const s = 128;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  rg.addColorStop(0.0, 'rgba(0,0,0,0.72)');
  rg.addColorStop(0.55, 'rgba(0,0,0,0.30)');
  rg.addColorStop(1.0, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, s, s);
  return c;
}

function makeWindowTexture() {
  const w = 64, h = 96;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.00, '#ffd9a4');
  grad.addColorStop(0.45, '#f0b165');
  grad.addColorStop(1.00, '#8d5620');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  for (let k = 0; k < 26; k++) {
    g.fillStyle = `rgba(40,24,10,${0.10 + Math.random() * 0.4})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 6, 6 + Math.random() * 34);
  }

  // mullions + grime border
  g.fillStyle = 'rgba(18,12,8,0.92)';
  g.fillRect(0, 0, w, 3);
  g.fillRect(0, h - 3, w, 3);
  g.fillRect(0, 0, 3, h);
  g.fillRect(w - 3, 0, 3, h);
  g.fillRect(w / 2 - 1, 0, 2, h);

  return c;
}

/* -------------------------------- geometry --------------------------------- */

function buildTreeGeometry(rand, trunkLen, depth) {
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  function branch(origin, dir, len, rad, d) {
    const seg = new THREE.CylinderGeometry(
      Math.max(0.012, rad * 0.62),
      Math.max(0.016, rad),
      len,
      d > 1 ? 5 : 4,
      1,
      true
    );
    q.setFromUnitVectors(up, dir);
    pos.copy(origin).addScaledVector(dir, len * 0.5);
    seg.applyMatrix4(new THREE.Matrix4().compose(pos, q, one));
    parts.push(seg);

    if (d <= 0 || rad < 0.02) return;

    const n = 2 + (rand() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const axis = new THREE.Vector3(rand() - 0.5, rand() * 0.25, rand() - 0.5);
      if (axis.lengthSq() < 1e-4) axis.set(0, 0, 1);
      axis.normalize();
      const nd = dir.clone().applyAxisAngle(axis, 0.26 + rand() * 0.6);
      nd.y += 0.1;
      nd.normalize();
      branch(
        origin.clone().addScaledVector(dir, len),
        nd,
        len * (0.6 + rand() * 0.2),
        rad * (0.6 + rand() * 0.14),
        d - 1
      );
    }
  }

  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), trunkLen, 0.26, depth);
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function buildTuftGeometry(rand) {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(0.17, 0.6, 1, 1);
    p.translate(0, 0.3, 0);
    p.rotateY((i / 3) * Math.PI + rand() * 0.5);
    p.rotateZ((rand() - 0.5) * 0.22);
    parts.push(p);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

// a waiting passenger: coat, legs and head, merged into one silhouette
function buildPassengerGeometry() {
  const parts = [];

  const coat = new THREE.CylinderGeometry(0.16, 0.21, 1.0, 6, 1);
  coat.translate(0, 0.92, 0);
  parts.push(coat);

  const legs = new THREE.CylinderGeometry(0.12, 0.14, 0.44, 5, 1);
  legs.translate(0, 0.22, 0);
  parts.push(legs);

  const head = new THREE.SphereGeometry(0.115, 6, 5);
  head.translate(0, 1.54, 0);
  parts.push(head);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/* ------------------------------- the carriage ------------------------------- */

function buildCarriage(tex) {
  const group = new THREE.Group();
  const wheels = [];

  const L = 11.0;
  const W = 2.9;
  const FLOOR = 1.45;
  const BODY_H = 2.45;

  const wood = new THREE.MeshStandardMaterial({
    map: tex.wood,
    color: 0xa89e92,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.5
  });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x252a2b,
    roughness: 0.55,
    metalness: 0.75,
    envMapIntensity: 0.7
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x2d3132,
    roughness: 0.8,
    metalness: 0.2,
    envMapIntensity: 0.45
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x120d08,
    emissive: 0xffffff,
    emissiveMap: tex.window,
    emissiveIntensity: 2.1,
    roughness: 1,
    metalness: 0
  });

  // ---- underframe + bogies
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, 0.3, L * 0.97), metal);
  frame.position.y = FLOOR - 0.16;
  group.add(frame);

  const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.12, 14);
  for (const bz of [-L * 0.33, L * 0.33]) {
    const bogie = new THREE.Group();
    const bf = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.26, 1.7), metal);
    bf.position.y = 0.78;
    bogie.add(bf);

    for (const wz of [-0.62, 0.62]) {
      for (const wx of [-RAIL_X, RAIL_X]) {
        const axle = new THREE.Group();
        axle.position.set(wx, 0.77, wz);
        axle.rotation.z = Math.PI / 2;
        const wheel = new THREE.Mesh(wheelGeo, metal);
        axle.add(wheel);
        bogie.add(axle);
        wheels.push(wheel);
      }
    }
    bogie.position.z = bz;
    group.add(bogie);
  }

  // buffer beams
  for (const s of [-1, 1]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, 0.34, 0.24), metal);
    beam.position.set(0, FLOOR - 0.34, s * (L / 2 - 0.02));
    group.add(beam);
  }

  // ---- body
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, BODY_H, L), wood);
  body.position.y = FLOOR + BODY_H / 2;
  group.add(body);

  // waist rail
  const waist = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.1, L * 0.99), metal);
  waist.position.y = FLOOR + 0.72;
  group.add(waist);

  // ---- windows (both sides)
  const winGeo = new THREE.PlaneGeometry(0.72, 0.88);
  const frameGeo = new THREE.BoxGeometry(0.06, 1.02, 0.9);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -L * 0.35 + (i * (L * 0.7)) / 4;
      const y = FLOOR + 1.62;

      const fr = new THREE.Mesh(frameGeo, metal);
      fr.position.set(s * (W / 2 - 0.03), y, z);
      group.add(fr);

      const win = new THREE.Mesh(winGeo, windowMat);
      win.position.set(s * (W / 2 + 0.012), y, z);
      win.rotation.y = s * Math.PI * 0.5;
      group.add(win);
    }
  }

  // ---- roof: curved shell
  const roofR = 2.2;
  const roofDelta = 0.62;
  const roofGeo = new THREE.CylinderGeometry(roofR, roofR, L * 1.005, 26, 1, true, Math.PI - roofDelta, roofDelta * 2);
  roofGeo.rotateX(Math.PI / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.material.side = THREE.DoubleSide;
  const roofEdgeY = roofR * Math.cos(roofDelta);
  roof.position.y = FLOOR + BODY_H - roofEdgeY;
  group.add(roof);

  const roofApex = FLOOR + BODY_H + (roofR - roofEdgeY);

  // roof end boards, so the open cylinder shell reads as a solid roof
  for (const s of [-1, 1]) {
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 0.13), roofMat);
    fascia.position.set(0, FLOOR + BODY_H + 0.2, s * (L / 2 - 0.02));
    group.add(fascia);
  }

  // ---- clerestory
  const clereH = 0.52;
  const clere = new THREE.Mesh(new THREE.BoxGeometry(1.5, clereH, L * 0.7), roofMat);
  clere.position.y = roofApex + clereH * 0.5 - 0.16;
  group.add(clere);

  const clereWinGeo = new THREE.PlaneGeometry(0.34, 0.2);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -L * 0.3 + (i * (L * 0.6)) / 5;
      const w = new THREE.Mesh(clereWinGeo, windowMat);
      w.position.set(s * 0.755, clere.position.y + 0.03, z);
      w.rotation.y = s * Math.PI * 0.5;
      group.add(w);
    }
  }

  const clereRoof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.09, L * 0.73), roofMat);
  clereRoof.position.y = clere.position.y + clereH * 0.5 + 0.04;
  group.add(clereRoof);

  // ---- stove chimney
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.78, 8), metal);
  chimney.position.set(0.62, clereRoof.position.y + 0.39, -L * 0.2);
  group.add(chimney);

  // ---- roof vents, so the roofline reads as more than one shape
  for (let i = 0; i < 5; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.3), roofMat);
    vent.position.set(0, clereRoof.position.y + 0.11, -L * 0.26 + i * (L * 0.13));
    group.add(vent);
  }

  // ---- footboards along both sides
  for (const s of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, L * 0.92), metal);
    board.position.set(s * (W / 2 + 0.08), FLOOR - 0.26, 0);
    group.add(board);
  }

  // ---- end platforms + railings
  for (const s of [-1, 1]) {
    const plat = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 0.1, 1.1), metal);
    plat.position.set(0, FLOOR - 0.06, s * (L / 2 + 0.5));
    group.add(plat);

    for (const px of [-W * 0.36, 0, W * 0.36]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.92, 0.05), metal);
      post.position.set(px, FLOOR + 0.44, s * (L / 2 + 1.0));
      group.add(post);
    }
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(W * 0.74, 0.05, 0.05), metal);
    topRail.position.set(0, FLOOR + 0.9, s * (L / 2 + 1.0));
    group.add(topRail);

    const endWindow = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.8), windowMat);
    endWindow.position.set(0, FLOOR + 1.62, s * (L / 2 + 0.02));
    if (s < 0) endWindow.rotation.y = Math.PI;
    group.add(endWindow);
  }

  // ---- headlamp (front right corner)
  const lampPos = new THREE.Vector3(W * 0.5 + 0.16, FLOOR + 0.42, -L / 2 - 0.34);

  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.3, 10), metal);
  lampBody.rotation.x = Math.PI / 2;
  lampBody.position.copy(lampPos);
  group.add(lampBody);

  const lampLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.19, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 2.5, 1.2) })
  );
  lampLens.position.set(lampPos.x, lampPos.y, lampPos.z - 0.16);
  lampLens.rotation.y = Math.PI;
  group.add(lampLens);

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex.glow,
      color: 0xffc98c,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      fog: false
    })
  );
  glowSprite.position.set(lampPos.x, lampPos.y, lampPos.z - 0.2);
  glowSprite.scale.setScalar(3.0);
  group.add(glowSprite);

  // ---- beam cone
  const beamDir = new THREE.Vector3(0.16, -0.2, -1).normalize();
  const coneLen = 26;
  const coneGeo = new THREE.ConeGeometry(6.4, coneLen, 22, 1, true);
  coneGeo.translate(0, -coneLen / 2, 0);

  const coneMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffc079) },
      uStrength: { value: 0.24 }
    },
    vertexShader: `
      varying float vT;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vT = clamp(1.0 + position.y / ${coneLen.toFixed(1)} * 1.0, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      varying float vT;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float axial = pow(clamp(vT, 0.0, 1.0), 2.2);
        float edge = smoothstep(0.0, 0.75, abs(dot(normalize(vN), normalize(vV))));
        float a = axial * (0.35 + 0.65 * edge) * uStrength;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });

  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.copy(lampPos);
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), beamDir);
  cone.renderOrder = 3;
  group.add(cone);

  // ---- rear marker lamp
  const rearLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.1, 0.5) })
  );
  rearLamp.position.set(W * 0.42, FLOOR + 0.55, L / 2 + 1.05);
  group.add(rearLamp);

  const rearGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex.glow,
      color: 0xffb877,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
      fog: false
    })
  );
  rearGlow.position.copy(rearLamp.position);
  rearGlow.scale.setScalar(1.3);
  group.add(rearGlow);

  // ---- contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 15),
    new THREE.MeshBasicMaterial({
      map: tex.shadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      color: 0x000000,
      fog: true
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.055;
  shadow.renderOrder = 1;
  group.add(shadow);

  return {
    group,
    wheels,
    lampPos,
    glowSprite,
    rearGlow,
    beamCone: cone,
    beamDir,
    mats: { window: windowMat, rear: rearLamp.material }
  };
}

/* -------------------------------- the world -------------------------------- */

export function buildWorld(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.019);

  const skyTex = makeSkyTexture();
  const dayTex = makeDaySkyTexture();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envDawn = pmrem.fromEquirectangular(skyTex);
  const envDay = pmrem.fromEquirectangular(dayTex);
  scene.environment = envDawn.texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  skyTex.dispose();
  dayTex.dispose();
  let envIsDay = false;

  /* ---- a live sky dome: dawn eases into a blue day with a gold sun ---- */
  const skyUniforms = {
    uTop: { value: new THREE.Color(0x5c6a66) },
    uMid: { value: new THREE.Color(0xa3aea7) },
    uHorizon: { value: new THREE.Color(0xe4e6d6) },
    uSunDir: { value: new THREE.Vector3(0, 0.1, -1) },
    uSunGlow: { value: 0 }
  };

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform float uSunGlow;
        varying vec3 vDir;

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);

          vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.32, h));
          sky = mix(sky, uTop, smoothstep(0.26, 1.0, h));

          // the one sun: a gold disc with a soft halo, down the line
          float sunAmt = dot(dir, normalize(uSunDir));
          float disc = smoothstep(0.99955, 0.99985, sunAmt);
          float halo = pow(max(sunAmt, 0.0), 320.0);
          sky += (disc * 2.4 + halo * 0.55) * vec3(1.0, 0.78, 0.46) * uSunGlow;

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    })
  );
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  /* ---- lights ---- */
  const hemi = new THREE.HemisphereLight(0xccd6ce, 0x2a2e2a, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xe2e9df, 1.5);
  sun.position.set(-34, 24, -26);
  scene.add(sun);

  // a warm rim from behind, so the coach and the trees read as drawn shapes
  const rim = new THREE.DirectionalLight(0xf0bd86, 0.5);
  rim.position.set(-14, 8, -30);
  scene.add(rim);

  /* ---- the two skies the world moves between ---- */
  const skyDawn = {
    top: new THREE.Color(0x5c6a66),
    mid: new THREE.Color(0xa3aea7),
    hor: new THREE.Color(0xe4e6d6),
    fog: new THREE.Color(0xb4beb7),
    hemiSky: new THREE.Color(0xccd6ce),
    hemiGround: new THREE.Color(0x2a2e2a),
    key: new THREE.Color(0xe2e9df),
    rim: new THREE.Color(0xf0bd86)
  };
  const skyDay = {
    top: new THREE.Color(0x3d8fd8),
    mid: new THREE.Color(0x8fc4e8),
    hor: new THREE.Color(0xdcecf5),
    fog: new THREE.Color(0xd6e8f2),
    hemiSky: new THREE.Color(0xc2e2ff),
    hemiGround: new THREE.Color(0x4d5142),
    key: new THREE.Color(0xfff0cf),
    rim: new THREE.Color(0xffd28a)
  };

  // blend the whole world between the two skies, 0 dawn and 1 full day
  function setDay(t) {
    skyUniforms.uTop.value.copy(skyDawn.top).lerp(skyDay.top, t);
    skyUniforms.uMid.value.copy(skyDawn.mid).lerp(skyDay.mid, t);
    skyUniforms.uHorizon.value.copy(skyDawn.hor).lerp(skyDay.hor, t);

    scene.fog.color.copy(skyDawn.fog).lerp(skyDay.fog, t);
    scene.background = scene.fog.color;

    hemi.color.copy(skyDawn.hemiSky).lerp(skyDay.hemiSky, t);
    hemi.groundColor.copy(skyDawn.hemiGround).lerp(skyDay.hemiGround, t);
    sun.color.copy(skyDawn.key).lerp(skyDay.key, t);
    rim.color.copy(skyDawn.rim).lerp(skyDay.rim, t);

    // the one sun climbs out of the fog with the morning, ahead down the line,
    // and the key light rises with it so the shading agrees with the sky
    const el = 0.02 + 0.17 * t;
    const az = -0.16;
    skyUniforms.uSunDir.value.set(
      Math.sin(az) * Math.cos(el),
      Math.sin(el),
      -Math.cos(az) * Math.cos(el)
    );
    skyUniforms.uSunGlow.value = t;
    sun.position.set(-12 - 18 * t, 7 + 19 * t, -34 - 21 * t);
  }

  const glowTex = canvasTexture(makeGlowTexture(), { srgb: true, aniso });
  const shadowTex = canvasTexture(makeShadowTexture(), { srgb: true, aniso });
  const windowTex = canvasTexture(makeWindowTexture(), { srgb: true, aniso });

  /* ---- the railway: rails, sleepers, ground cover, stations and coach ----
     it slides sideways as one piece, so the tracks interchange under you ---- */
  const railway = new THREE.Group();
  scene.add(railway);

  /* ---- static ground that follows the camera along Z ---- */
  const staticGroup = new THREE.Group();
  scene.add(staticGroup);

  const groundTex = canvasTexture(makeGroundTexture(), { rx: 100, ry: 100, srgb: false, aniso });
  const groundColTex = canvasTexture(makeGroundColorTexture(), { rx: 48, ry: 48, srgb: true, aniso });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700),
    new THREE.MeshStandardMaterial({
      color: 0x60695c,
      roughness: 0.62,
      metalness: 0.2,
      map: groundColTex,
      roughnessMap: groundTex,
      envMapIntensity: 0.9
    })
  );
  ground.rotation.x = -Math.PI / 2;
  staticGroup.add(ground);

  const ballastTex = canvasTexture(makeBallastTexture(), { rx: 6, ry: 60, srgb: true, aniso });
  const ballast = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_HALF * 2, RAIL_LEN),
    new THREE.MeshStandardMaterial({
      color: 0x585d54,
      roughness: 0.92,
      metalness: 0.06,
      map: ballastTex,
      envMapIntensity: 0.4
    })
  );
  ballast.rotation.x = -Math.PI / 2;
  ballast.position.y = 0.022;
  railway.add(ballast);

  // rails: dark web + polished head
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x6a706c,
    roughness: 0.28,
    metalness: 0.9,
    envMapIntensity: 1.1
  });
  const railWebMat = new THREE.MeshStandardMaterial({
    color: 0x2a2c29,
    roughness: 0.8,
    metalness: 0.5,
    envMapIntensity: 0.4
  });
  // the polished strip along the top of each rail, catching the pale dawn
  const railShineMat = new THREE.MeshStandardMaterial({
    color: 0xe9efe4,
    roughness: 0.07,
    metalness: 1,
    envMapIntensity: 2.4
  });
  for (const laneX of LANES) {
    for (const rx of [laneX - RAIL_X, laneX + RAIL_X]) {
      const web = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, RAIL_LEN), railWebMat);
      web.position.set(rx, 0.245, 0);
      railway.add(web);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.03, RAIL_LEN), railMat);
      head.position.set(rx, 0.325, 0);
      railway.add(head);

      const shine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.005, RAIL_LEN), railShineMat);
      shine.position.set(rx, 0.343, 0);
      railway.add(shine);
    }
  }

  /* ---- recycling helper ---- */
  const scrollers = [];

  function addScroller(mesh, baseZ, span) {
    mesh.frustumCulled = false;
    railway.add(mesh);
    scrollers.push({ mesh, baseZ, span, arr: mesh.instanceMatrix.array });
  }

  // wind in the vertex shader: a cheap sway for the grass and the bare trees
  const windUniform = { value: 0 };
  const gustUniform = { value: 0.5 };

  function makeWind(material, amount) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = windUniform;
      shader.uniforms.uGust = gustUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWind;\nuniform float uGust;')
        .replace(
          '#include <begin_vertex>',
          [
            '#include <begin_vertex>',
            '#ifdef USE_INSTANCING',
            '  float wPhase = instanceMatrix[3].x * 0.27 + instanceMatrix[3].z * 0.13;',
            '#else',
            '  float wPhase = position.x * 0.27 + position.z * 0.13;',
            '#endif',
            'float wH = max(transformed.y, 0.0);',
            'float wAmp = 0.55 + uGust;',
            `transformed.x += sin(uWind * 1.15 + wPhase) * wH * ${amount.toFixed(3)} * wAmp;`,
            `transformed.z += cos(uWind * 0.83 + wPhase * 1.7) * wH * ${(amount * 0.45).toFixed(3)} * wAmp;`
          ].join('\n')
        );
    };
    material.customProgramCacheKey = () => `wind${amount.toFixed(3)}`;
    return material;
  }

  /* ---- sleepers, one recycled row per track ---- */
  const sleeperCount = Math.ceil(Z_SPAN / SLEEPER_GAP) + 1;
  const sleeperGeo = new THREE.BoxGeometry(2.55, 0.14, 0.26);
  const sleeperMat = new THREE.MeshStandardMaterial({
    color: 0x2f2a24,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.35
  });

  for (const laneX of LANES) {
    const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
    const sleeperZ = new Float32Array(sleeperCount);
    const dummy = new THREE.Object3D();
    const phase = Math.random() * SLEEPER_GAP;
    for (let i = 0; i < sleeperCount; i++) {
      const z = Z_START - i * SLEEPER_GAP - phase;
      sleeperZ[i] = z;
      dummy.position.set(laneX + (Math.random() - 0.5) * 0.06, 0.092, z);
      dummy.rotation.set(0, (Math.random() - 0.5) * 0.05, 0);
      dummy.scale.set(1, 1, 0.9 + Math.random() * 0.2);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    addScroller(sleepers, sleeperZ, Z_SPAN);
  }
  sleeperGeo.dispose();

  /* ---- crossover rails between the tracks: the visible interchange ---- */
  const crossoverCount = 12;
  const crossGeo = new THREE.BoxGeometry(0.085, 0.03, 8.8);
  const crossMesh = new THREE.InstancedMesh(crossGeo, railMat, crossoverCount);
  const crossZ = new Float32Array(crossoverCount);
  {
    const dummy = new THREE.Object3D();
    const angle = Math.atan2(LANE_W, 8.8);
    for (let i = 0; i < crossoverCount; i++) {
      const pair = i % 2 === 0 ? -1 : 1;       // between lanes 0-1, or 1-2
      const dir = i % 4 < 2 ? 1 : -1;           // which way the points face
      const z = Z_START - (i / crossoverCount) * Z_SPAN - Math.random() * 3;
      crossZ[i] = z;
      dummy.position.set(pair * LANE_W * 0.5, 0.31, z);
      dummy.rotation.set(0, dir * angle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crossMesh.setMatrixAt(i, dummy.matrix);
    }
  }
  addScroller(crossMesh, crossZ, Z_SPAN);
  crossGeo.dispose();

  /* ---- grass tufts ---- */
  const tuftRand = Math.random;
  const tuftGeo = buildTuftGeometry(tuftRand);
  const tuftCount = 620;
  const tufts = new THREE.InstancedMesh(
    tuftGeo,
    makeWind(
      new THREE.MeshStandardMaterial({
        color: 0x3d443c,
        roughness: 0.96,
        metalness: 0,
        side: THREE.DoubleSide,
        envMapIntensity: 0.3
      }),
      0.11
    ),
    tuftCount
  );
  const tuftZ = new Float32Array(tuftCount);
  {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tuftCount; i++) {
      let x = (Math.random() - 0.5) * 46;
      if (Math.abs(x) < TRACK_HALF + 0.8) x = Math.sign(x || 1) * (TRACK_HALF + 0.8 + Math.random() * 3.5);
      const z = Z_START - Math.random() * Z_SPAN;
      tuftZ[i] = z;
      const s = 0.55 + Math.random() * 1.15;
      dummy.position.set(x, 0.01, z);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.set(s, s * (0.7 + Math.random() * 0.8), s);
      dummy.updateMatrix();
      tufts.setMatrixAt(i, dummy.matrix);
    }
  }
  addScroller(tufts, tuftZ, Z_SPAN);

  /* ---- bare trees ---- */
  const treeMat = makeWind(
    new THREE.MeshStandardMaterial({
      color: 0x181c1b,
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.22
    }),
    0.02
  );

  const treeRand = Math.random;
  const variants = [
    buildTreeGeometry(treeRand, 4.4, 3),
    buildTreeGeometry(treeRand, 5.6, 4),
    buildTreeGeometry(treeRand, 3.6, 3)
  ];

  for (let v = 0; v < variants.length; v++) {
    const count = 34;
    const mesh = new THREE.InstancedMesh(variants[v], treeMat, count);
    const baseZ = new Float32Array(count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * (PLATFORM_X + 3.4 + Math.pow(Math.random(), 0.7) * 28);
      const z = Z_START - Math.random() * Z_SPAN;
      baseZ[i] = z;
      const s = 0.75 + Math.random() * 1.05;
      dummy.position.set(x, 0, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.06, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.06);
      dummy.scale.set(s, s * (0.85 + Math.random() * 0.5), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    addScroller(mesh, baseZ, Z_SPAN);
  }

  /* ---- puddles ---- */
  const puddleCount = 26;
  const puddleGeo = new THREE.CircleGeometry(1, 14);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddles = new THREE.InstancedMesh(
    puddleGeo,
    new THREE.MeshStandardMaterial({
      color: 0x14181a,
      roughness: 0.06,
      metalness: 1,
      envMapIntensity: 1.6
    }),
    puddleCount
  );
  puddles.material.polygonOffset = true;
  puddles.material.polygonOffsetFactor = -2;
  const puddleZ = new Float32Array(puddleCount);
  {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < puddleCount; i++) {
      let x = (Math.random() - 0.5) * 34;
      if (Math.abs(x) < TRACK_HALF + 1.0) x += Math.sign(x || 1) * (TRACK_HALF + 1.0);
      const z = Z_START - Math.random() * Z_SPAN;
      puddleZ[i] = z;
      const sx = 1.2 + Math.random() * 4.2;
      const sz = 1.0 + Math.random() * 3.4;
      dummy.position.set(x, 0.05, z);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.set(sx, 1, sz);
      dummy.updateMatrix();
      puddles.setMatrixAt(i, dummy.matrix);
    }
  }
  addScroller(puddles, puddleZ, Z_SPAN);

  /* ---- motes drifting in the lamp light ---- */
  const moteCount = 240;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteBase = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const x = (Math.random() - 0.5) * 30;
    const y = 0.4 + Math.random() * 3.4;
    const z = Z_START - Math.random() * Z_SPAN;
    motePos[i * 3] = x;
    motePos[i * 3 + 1] = y;
    motePos[i * 3 + 2] = z;
    moteBase[i * 3] = x;
    moteBase[i * 3 + 1] = y;
    moteBase[i * 3 + 2] = z;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      color: 0xe6ece2,
      size: 0.09,
      map: glowTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: true
    })
  );
  motes.frustumCulled = false;
  scene.add(motes);

  /* ---- drifting ground mist ---- */
  const cloudBase = makeCloudTexture();
  const mistLayers = [];
  for (let i = 0; i < 4; i++) {
    const tex = canvasTexture(cloudBase, { rx: 1.4, ry: 1.4, srgb: true, aniso: 1 });
    tex.offset.set(Math.random(), Math.random());

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshBasicMaterial({
        map: tex,
        color: 0xe2e9e2,
        transparent: true,
        depthWrite: false,
        opacity: 0.24 - i * 0.035,
        fog: true
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.35 + i * 0.7;
    mesh.renderOrder = 4;
    scene.add(mesh);
    mistLayers.push({
      mesh,
      tex,
      drift: 0.0035 + i * 0.0022,
      baseY: mesh.position.y,
      baseOpacity: 0.24 - i * 0.035
    });
  }

  /* ---- clouds drifting across the day sky ---- */
  const cloudTex = canvasTexture(makeCloudTexture(), { rx: 1, ry: 1, srgb: true, aniso: 1 });
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cloudTex,
        color: 0xf4f8f6,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        fog: false
      })
    );
    const w = 90 + Math.random() * 120;
    sprite.scale.set(w, w * 0.42, 1);
    sprite.position.set(-130 + Math.random() * 260, 26 + Math.random() * 34, -140 - Math.random() * 70);
    scene.add(sprite);
    clouds.push({ sprite, drift: 0.4 + Math.random() * 0.6 });
  }

  /* ---- a flock that crosses the line, flapping ---- */
  const birdGeo = (() => {
    const parts = [];
    for (const s of [-1, 1]) {
      const wing = new THREE.PlaneGeometry(0.85, 0.12);
      wing.rotateZ(s * 0.34);
      wing.translate(s * 0.34, 0.05, 0);
      parts.push(wing);
    }
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  })();

  const birdCount = 9;
  const birds = new THREE.InstancedMesh(
    birdGeo,
    new THREE.MeshBasicMaterial({
      color: 0x232a2c,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      fog: true
    }),
    birdCount
  );
  birds.frustumCulled = false;
  scene.add(birds);

  const birdPhase = [];
  for (let i = 0; i < birdCount; i++) birdPhase.push(Math.random() * Math.PI * 2);
  const birdDummy = new THREE.Object3D();
  birdDummy.scale.setScalar(0);
  birdDummy.updateMatrix();
  for (let i = 0; i < birdCount; i++) birds.setMatrixAt(i, birdDummy.matrix);
  birds.instanceMatrix.needsUpdate = true;

  /* ---- station platforms, with people waiting on both sides ---- */
  const platformMat = new THREE.MeshStandardMaterial({
    color: 0x5c6058,
    roughness: 0.94,
    metalness: 0.04,
    envMapIntensity: 0.3
  });
  const copingMat = new THREE.MeshStandardMaterial({
    color: 0x767a70,
    roughness: 0.82,
    metalness: 0.06,
    envMapIntensity: 0.45
  });
  const passengerMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f1e,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.2
  });
  const passengerGeo = buildPassengerGeometry();
  const lampHeadGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.7) });

  const stations = [];
  const lanterns = [];
  const stationCount = 4;
  const stationGap = PLATFORM_SPAN / stationCount;

  for (let i = 0; i < stationCount; i++) {
    const group = new THREE.Group();
    group.position.set(0, 0, Z_START - 8 - i * stationGap);
    railway.add(group);

    const sides = [];

    for (const side of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 8.6), platformMat);
      slab.position.set(side * PLATFORM_X, 0.2, 0);
      group.add(slab);

      const coping = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 8.7), copingMat);
      coping.position.set(side * (PLATFORM_X - 1.5), 0.42, 0);
      group.add(coping);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.1, 6), copingMat);
      post.position.set(side * (PLATFORM_X + 1.3), 1.55, -3.0);
      group.add(post);

      const head = new THREE.Mesh(lampHeadGeo, lampHeadMat);
      head.position.set(side * (PLATFORM_X + 1.3), 3.18, -3.0);
      group.add(head);

      const lantern = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffc98c,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.5,
          fog: false
        })
      );
      lantern.position.copy(head.position);
      lantern.scale.setScalar(1.9);
      group.add(lantern);
      lanterns.push({ sprite: lantern, phase: Math.random() * Math.PI * 2 });

      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 2.2), passengerMat);
      bench.position.set(side * (PLATFORM_X + 0.9), 0.6, 2.7);
      group.add(bench);

      const passengers = [];
      for (const pz of [2.3, 0.7, -1.0, -2.6]) {
        const p = new THREE.Mesh(passengerGeo, passengerMat);
        const homeX = side * (PLATFORM_X - 0.35);
        p.position.set(homeX, 0.4, pz);
        p.rotation.y = side * -Math.PI * 0.5 + (Math.random() - 0.5) * 0.7;
        p.userData = {
          phase: Math.random() * Math.PI * 2,
          yaw: p.rotation.y,
          homeX,
          homeZ: pz,
          doorX: side * (LANE_W + 1.55),
          walk: 0,
          walking: false
        };
        group.add(p);
        passengers.push(p);
      }

      const waiting = 2 + Math.floor(Math.random() * 2);
      for (let k = 0; k < passengers.length; k++) passengers[k].visible = k < waiting;

      sides.push({ side, waiting, passengers });
    }

    stations.push({ group, baseZ: group.position.z, prevZ: group.position.z, sides });
  }

  /* ---- the carriage ---- */
  const woodTex = canvasTexture(makeWoodTexture(), { rx: 3, ry: 1, srgb: true, aniso });
  const carriage = buildCarriage({
    wood: woodTex,
    glow: glowTex,
    shadow: shadowTex,
    window: windowTex
  });
  carriage.group.position.set(0, 0, CARRIAGE_Z);
  railway.add(carriage.group);

  // headlamp spotlight + warm interior light
  const spot = new THREE.SpotLight(0xffc07a, 260, 80, 0.34, 0.85, 1.25);
  spot.position.copy(carriage.lampPos);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.copy(carriage.lampPos).addScaledVector(carriage.beamDir, 20);
  carriage.group.add(spot);
  carriage.group.add(spotTarget);
  spot.target = spotTarget;

  // a lens streak through the headlamp, for the illustrated glow
  const streak = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc07a,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    })
  );
  streak.position.copy(carriage.lampPos);
  streak.scale.set(7.5, 1.1, 1);
  carriage.group.add(streak);

  const inner = new THREE.PointLight(0xffb268, 14, 22, 1.4);
  inner.position.set(0, 2.9, 0);
  carriage.group.add(inner);

  const spotBase = spot.intensity;
  const glowBase = 0.85;

  // mood: each stage sets fog, hemisphere light and lamp strength, and they ease towards it
  const target = { fog: scene.fog.density, hemi: hemi.intensity, lamp: 1 };
  let lampLevel = 1;
  let flashLevel = 0;

  function setMood(m) {
    target.fog = m.fog;
    target.hemi = m.hemi;
    target.lamp = m.lamp;
  }

  function flash() {
    flashLevel = 1;
  }

  /* ---- animation ---- */
  let boardTimer = 0;

  // suspension: heave, roll and pitch each sit on a spring-damper, so the body
  // settles into a movement instead of snapping to it
  function makeSpring(stiffness, damping) {
    return { p: 0, v: 0, k: stiffness, c: damping };
  }

  function stepSpring(s, target, dt) {
    // integrate in 120 Hz chunks, so a long frame can never make the body ring
    let left = Math.min(dt, 0.2);
    while (left > 0) {
      const h = Math.min(left, 1 / 120);
      const a = (target - s.p) * s.k - s.v * s.c;
      s.v += a * h;
      s.p += s.v * h;
      left -= h;
    }
    return s.p;
  }

  const heaveS = makeSpring(95, 14);
  const rollS = makeSpring(80, 12);
  const pitchS = makeSpring(65, 10);

  function refillStation(st) {
    for (const s of st.sides) {
      s.waiting = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < s.passengers.length; i++) {
        const p = s.passengers[i];
        const u = p.userData;
        p.visible = i < s.waiting;
        u.walking = false;
        u.walk = 0;
        p.position.set(u.homeX, 0.4, u.homeZ);
        p.rotation.set(0, u.yaw, 0);
      }
    }
  }

  function update(dt, time, sim) {
    const travel = sim.travel;
    const speed = sim.speed;
    const accel = sim.accel || 0;
    const gust = sim.gust === undefined ? 0.5 : sim.gust;
    const day = THREE.MathUtils.clamp(sim.day || 0, 0, 1);

    const ease = 1 - Math.exp(-dt * 0.9);
    setDay(day);

    // the reflections wake with the sky: dawn env early, blue-day env later
    const wantDay = day >= 0.5;
    if (wantDay !== envIsDay) {
      envIsDay = wantDay;
      scene.environment = (wantDay ? envDay : envDawn).texture;
    }

    scene.fog.density += (target.fog * (1 - 0.62 * day) * (0.9 + 0.2 * gust) - scene.fog.density) * ease;
    hemi.intensity += (target.hemi * (1 + 0.35 * day) - hemi.intensity) * ease;
    sun.intensity += (1.5 + 1.0 * day - sun.intensity) * ease;
    rim.intensity += (0.5 - 0.18 * day - rim.intensity) * ease;
    scene.environmentIntensity = 0.85 + 0.3 * day;
    lampLevel += (target.lamp - lampLevel) * ease;
    flashLevel *= Math.exp(-dt * 6);

    // recycle the band
    for (const s of scrollers) {
      const arr = s.arr;
      const zArr = s.baseZ;
      const n = zArr.length;
      for (let i = 0; i < n; i++) {
        arr[i * 16 + 14] = Z_START - mod(Z_START - zArr[i] - travel, s.span);
      }
      s.mesh.instanceMatrix.needsUpdate = true;
    }

    // the ground never moves: it is wide enough to fill the fog on its own, so
    // looking around cannot drag it out from under the rails

    // the coach's position and the railway slide come from the fixed-step sim,
    // so the switch is simulated rather than eased by the frame rate
    const group = carriage.group;
    group.position.x = sim.laneX || 0;
    railway.position.x = sim.railX || 0;
    const lateralV = sim.laneVel || 0;

    // rail-joint rumble: faster means a quicker, still tiny heave
    const sf = Math.min(1, speed / 9);
    const heave = sf * (
      Math.sin(time * (2.1 + speed * 0.52)) * 0.013 +
      Math.sin(time * (3.7 + speed * 0.81) + 1.4) * 0.005
    );

    group.position.y = stepSpring(heaveS, heave, dt);
    group.rotation.z = stepSpring(rollS, THREE.MathUtils.clamp(lateralV * 0.085, -0.05, 0.05), dt);
    group.rotation.x = stepSpring(pitchS, THREE.MathUtils.clamp(-accel * 0.012, -0.03, 0.03), dt);
    group.rotation.y = THREE.MathUtils.clamp(lateralV * 0.022, -0.028, 0.028);

    for (let i = 0; i < carriage.wheels.length; i++) {
      carriage.wheels[i].rotation.y = -travel / 0.45;
    }

    // lamp flicker
    const flick = 0.87
      + 0.075 * Math.sin(time * 9.1) * Math.sin(time * 2.3 + 1.1)
      + 0.045 * Math.sin(time * 23.7);
    const lampGain = lampLevel * (1 + flashLevel) * (1 - 0.45 * day);
    spot.intensity = spotBase * flick * lampGain;
    carriage.glowSprite.material.opacity = Math.min(1, glowBase * flick * (0.7 + 0.3 * lampLevel) + flashLevel * 0.5);
    carriage.glowSprite.scale.setScalar(2.7 + flick * 0.6 + flashLevel * 0.8);
    streak.material.opacity = (0.2 * flick * (0.6 + 0.4 * lampLevel) + flashLevel * 0.45) * (1 - 0.45 * day);
    streak.scale.set(6.5 + flick * 1.8 + flashLevel * 4, 1.0 + flick * 0.3, 1);
    carriage.beamCone.material.uniforms.uStrength.value = (0.2 * flick + 0.04) * lampGain;

    inner.intensity = 14 * (0.94 + 0.06 * Math.sin(time * 3.7)) * (1 - 0.4 * day);

    // the small glowing bits settle down as the sun takes over, so nothing
    // keeps burning at night brightness under a blue sky
    const glowDay = 1 - 0.55 * day;
    carriage.mats.window.emissiveIntensity = 2.1 * glowDay;
    carriage.mats.rear.color.setRGB(2.2 * glowDay, 1.1 * glowDay, 0.5 * glowDay);
    carriage.rearGlow.material.opacity = 0.5 * glowDay;
    lampHeadMat.color.setRGB(2.2 * glowDay, 1.4 * glowDay, 0.7 * glowDay);

    // mist drift
    for (let i = 0; i < mistLayers.length; i++) {
      const m = mistLayers[i];
      m.tex.offset.x = time * m.drift;
      m.tex.offset.y = Math.sin(time * 0.03 + i * 1.7) * 0.06;
      m.mesh.position.x = Math.sin(time * 0.045 + i * 2.1) * 6;
      m.mesh.position.z = CARRIAGE_Z - 34 + Math.cos(time * 0.037 + i) * 8;
      m.mesh.position.y = m.baseY + Math.sin(time * 0.11 + i) * 0.12;
      m.mesh.material.opacity = m.baseOpacity * (1 - 0.85 * day);
    }

    // clouds drift across the day sky
    for (const c of clouds) {
      c.sprite.material.opacity = 0.04 + 0.32 * day;
      c.sprite.position.x += c.drift * dt;
      if (c.sprite.position.x > 170) c.sprite.position.x = -170;
    }

    // a flock crosses the line, flapping
    birds.material.opacity = day > 0.02 ? 0.3 + 0.5 * day : 0;
    if (day > 0.02) {
      const flockT = (time * 0.024) % 1;
      const flockX = -120 + flockT * 270;
      // fade the flock out at both ends of its crossing, so the loop back to
      // the start is never a visible teleport
      const edge = THREE.MathUtils.smoothstep(flockT, 0, 0.08)
        * (1 - THREE.MathUtils.smoothstep(flockT, 0.92, 1));
      const flockY = 11 + day * 7;
      for (let i = 0; i < birdCount; i++) {
        const ph = birdPhase[i];
        birdDummy.position.set(
          flockX + Math.sin(ph) * 7,
          flockY + Math.sin(time * 0.5 + ph) * 2.4 + (i % 3) * 0.9,
          -76 - Math.cos(ph) * 6
        );
        birdDummy.rotation.set(0, 0, Math.sin(time * 6 + ph) * 0.5);
        birdDummy.scale.set(
          edge,
          edge * (0.6 + Math.abs(Math.sin(time * 6 + ph)) * 0.8),
          edge
        );
        birdDummy.updateMatrix();
        birds.setMatrixAt(i, birdDummy.matrix);
      }
      birds.instanceMatrix.needsUpdate = true;
    }

    // wind through the grass tufts and the bare branches, gusting as it likes
    windUniform.value = time;
    gustUniform.value = gust;

    // the platform lamps breathe, and their glow drifts with the lamp level
    for (const l of lanterns) {
      const f = 0.86 + 0.14 * Math.sin(time * 2.1 + l.phase) * Math.sin(time * 5.3 + l.phase * 1.7);
      l.sprite.material.opacity = 0.42 * f * (0.8 + 0.2 * lampLevel) * (1 - 0.5 * day);
      l.sprite.scale.setScalar(1.8 + f * 0.4);
    }

    // motes hanging in the light
    const mp = moteGeo.attributes.position;
    for (let i = 0; i < moteCount; i++) {
      mp.array[i * 3] = moteBase[i * 3] + Math.sin(time * 0.42 + i * 0.7) * 1.7;
      mp.array[i * 3 + 1] = moteBase[i * 3 + 1] + Math.sin(time * 0.27 + i * 1.3) * 0.55;
      mp.array[i * 3 + 2] = moteBase[i * 3 + 2] + Math.cos(time * 0.33 + i * 0.9) * 1.3;
    }
    mp.needsUpdate = true;

    /* ---- stations: recycle the band, board anyone waiting on our side ---- */
    sim.boardedNow = 0;
    boardTimer = Math.max(0, boardTimer - dt);
    const boardSide = sim.lane === 0 ? -1 : sim.lane === 2 ? 1 : 0;

    for (const st of stations) {
      const z = Z_START - mod(Z_START - st.baseZ - travel, PLATFORM_SPAN);
      if (z < st.prevZ - 40) refillStation(st);
      st.prevZ = z;
      st.group.position.z = z;

      // waiting people breathe, shuffle, and turn to watch the coach come in;
      // the ones being taken on walk to the door and step up into it
      for (const s of st.sides) {
        for (const p of s.passengers) {
          if (!p.visible) continue;
          const u = p.userData;

          if (u.walking) {
            u.walk = Math.min(1, u.walk + dt / 0.95);
            const k = u.walk;
            const step = k * k * (3 - 2 * k);
            p.position.x = u.homeX + (u.doorX - u.homeX) * step;
            p.position.y = 0.4 + step * 0.62;
            p.position.z = u.homeZ + Math.sin(step * Math.PI) * 0.3 * s.side;
            p.rotation.y = u.yaw;
            p.rotation.z = Math.sin(step * Math.PI) * 0.16 * s.side;
            if (k >= 1) {
              p.visible = false;
              u.walking = false;
              u.walk = 0;
              p.position.set(u.homeX, 0.4, u.homeZ);
              p.rotation.set(0, u.yaw, 0);
            }
            continue;
          }

          const watch = THREE.MathUtils.clamp(1 - Math.abs(z - CARRIAGE_Z) / 30, 0, 1);
          p.position.y = 0.4 + Math.sin(time * 1.3 + u.phase) * 0.015;
          p.position.z = u.homeZ + Math.sin(time * 0.7 + u.phase) * 0.07;
          p.rotation.y = u.yaw + watch * Math.sin(time * 0.9 + u.phase) * 0.35;
        }
      }

      if (sim.paused || !boardSide || boardTimer > 0 || speed >= BOARD_SPEED) continue;
      if (Math.abs(z - CARRIAGE_Z) > BOARD_REACH) continue;

      const platform = st.sides.find((s) => s.side === boardSide);
      if (!platform || platform.waiting <= 0) continue;

      platform.waiting -= 1;
      const guest = platform.passengers[platform.waiting];
      if (guest) {
        guest.userData.walking = true;
        guest.userData.walk = 0;
        guest.visible = true;
      }
      sim.boarded += 1;
      sim.boardedNow += 1;
      boardTimer = 0.45;
    }
  }

  return { scene, update, setMood, flash, carriage: carriage.group, railway };
}
