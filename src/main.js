import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildWorld, CARRIAGE_Z, LANES } from './world.js';
import { Game } from './game.js';

/* --------------------------------- renderer -------------------------------- */

const canvas = document.getElementById('view');
const titleBlock = document.getElementById('titleBlock');

const MAX_DPR = 1.6;
const TARGET_FPS = 60;

// quality ladder: one pixel-ratio cap per step, so the scene can shed cost to
// hold 60 fps and climb back when there is headroom
const DEVICE_DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);
const QUALITY_STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
const BLOOM_STEPS = [0.85, 0.78, 0.72, 0.66, 0.6, 0.54];
let quality = 0;
let dpr = DEVICE_DPR * QUALITY_STEPS[0];

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(dpr);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.4, 460);
camera.position.set(6, 4.2, 3);

const world = buildWorld(renderer);
const scene = world.scene;

/* ------------------------------- post process ------------------------------ */

const GrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.045 },
    uVignette: { value: 0.75 },
    uBlur: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uBlur;
    uniform vec2 uRes;
    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 center = vec2(0.5, 0.56);
      float amt = uBlur * 0.055;
      vec3 col;

      if (amt > 0.0004) {
        vec3 sum = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 6; i++) {
          float f = float(i) / 5.0;
          vec2 uv = vUv - (vUv - center) * f * amt;
          float w = 1.0 - f * 0.55;
          sum += texture2D(tDiffuse, uv).rgb * w;
          wsum += w;
        }
        col = sum / wsum;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      vec2 d = vUv - 0.5;

      // grade: cool grey-green shadows, warm amber highlights, a touch more contrast
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 tint = mix(vec3(0.90, 1.01, 0.98), vec3(1.07, 1.01, 0.90), smoothstep(0.12, 0.8, lum));
      col *= tint;
      col = mix(vec3(lum), col, 1.08);
      col = max(col, 0.0);
      col = pow(col, vec3(0.97, 1.0, 1.03));

      // halation: the lamps bleed a little warm light into the fog
      col += vec3(1.0, 0.72, 0.42) * max(lum - 0.55, 0.0) * 0.3;

      // a whisper of chromatic spread at the edges, like an old lens
      vec2 ca = d * length(d) * 0.006;
      col.r = mix(col.r, texture2D(tDiffuse, vUv + ca).r, 0.55);
      col.b = mix(col.b, texture2D(tDiffuse, vUv - ca).b, 0.55);

      float vig = 1.0 - smoothstep(0.24, 0.95, length(d * vec2(1.12, 1.0)));
      col *= mix(1.0, vig, uVignette);

      float g = hash21(vUv * uRes + vec2(uTime * 91.7, uTime * 47.3));
      col += (g - 0.5) * uGrain;

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

// a multisampled target: the composer bypasses the canvas antialias, so
// without this every edge in the frame jaggies
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(
  window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: 4 }
));
composer.setPixelRatio(dpr);
composer.setSize(window.innerWidth, window.innerHeight);

composer.addPass(new RenderPass(scene, camera));

const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.85,
  0.58,
  0.56
);
composer.addPass(bloom);

composer.addPass(new OutputPass());

const grain = new ShaderPass(GrainShader);
grain.uniforms.uRes.value.set(window.innerWidth, window.innerHeight);
composer.addPass(grain);

/* ---------------------------------- camera --------------------------------- */

const camState = { yaw: 0.42, pitch: 0.12, dist: 16.5, yawT: 0.42, pitchT: 0.12 };

// Tall screens get a wider vertical FOV (capped) and a longer dolly, so the carriage still fits.
function fitCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  const tall = aspect < 1;
  const vfov = tall
    ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(23)) / aspect)), 46, 78)
    : 46;
  camera.aspect = aspect;
  camera.fov = vfov;
  camState.dist = tall ? 23 : 18;
  camera.updateProjectionMatrix();
}
fitCamera();
const pivot = new THREE.Vector3();

function updateCamera(dt, time) {
  const damping = 1 - Math.pow(0.0016, dt);
  camState.yaw += (camState.yawT - camState.yaw) * damping;
  camState.pitch += (camState.pitchT - camState.pitch) * damping;

  const yaw = camState.yaw + Math.sin(time * 0.07) * 0.045;
  const pitch = camState.pitch + Math.sin(time * 0.05 + 1.2) * 0.015;
  const ride = Math.min(1, speed / MAX_SPEED);
  const bob = Math.sin(time * 0.9) * 0.032
    + Math.sin(time * 0.37 + 0.7) * 0.024
    + Math.sin(time * (7.5 + speed * 0.7)) * 0.01 * ride;

  pivot.set(
    world.carriage.position.x + world.railway.position.x,
    2.2,
    CARRIAGE_Z - 1.6
  );
  const cp = Math.cos(pitch);

  camera.position.set(
    pivot.x + Math.sin(yaw) * cp * camState.dist,
    pivot.y + Math.sin(pitch) * camState.dist + bob,
    pivot.z + Math.cos(yaw) * cp * camState.dist
  );
  camera.lookAt(pivot.x, pivot.y - 0.5, pivot.z);
}

/* --------------------------------- controls -------------------------------- */

let lookId = null;
let lastX = 0;
let lastY = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (lookId !== null) return;
  lookId = e.pointerId;
  lastX = e.clientX;
  lastY = e.clientY;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookId) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  camState.yawT = THREE.MathUtils.clamp(camState.yawT - dx * 0.0038, -0.55, 1.25);
  camState.pitchT = THREE.MathUtils.clamp(camState.pitchT + dy * 0.0026, -0.08, 0.6);
});

function endLook(e) {
  if (e.pointerId !== lookId) return;
  lookId = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
}
canvas.addEventListener('pointerup', endLook);
canvas.addEventListener('pointercancel', endLook);
canvas.addEventListener('pointerleave', endLook);

/* --------------------------------- throttle -------------------------------- */

let throttle = 0.3;

const throttleEl = document.getElementById('throttle');
const trackEl = throttleEl.querySelector('.track');
const fillEl = throttleEl.querySelector('.fill');
const knobEl = throttleEl.querySelector('.knob');

function setThrottle(v) {
  throttle = THREE.MathUtils.clamp(v, 0, 1);
  const pct = throttle * 100;
  fillEl.style.height = pct + '%';
  knobEl.style.bottom = pct + '%';
  throttleEl.setAttribute('aria-valuenow', String(Math.round(pct)));
}

setThrottle(throttle);

let draggingThrottle = false;

function throttleFromEvent(e) {
  const r = trackEl.getBoundingClientRect();
  if (r.height <= 0) return;
  setThrottle(1 - (e.clientY - r.top) / r.height);
}

trackEl.addEventListener('pointerdown', (e) => {
  draggingThrottle = true;
  try { trackEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  throttleFromEvent(e);
  e.preventDefault();
});

trackEl.addEventListener('pointermove', (e) => {
  if (draggingThrottle) throttleFromEvent(e);
});

function endThrottle(e) {
  draggingThrottle = false;
  try { trackEl.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
}
trackEl.addEventListener('pointerup', endThrottle);
trackEl.addEventListener('pointercancel', endThrottle);

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
    setThrottle(throttle + 0.07);
    e.preventDefault();
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    setThrottle(throttle - 0.07);
    e.preventDefault();
  } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    setLane(sim.lane - 1);
    e.preventDefault();
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    setLane(sim.lane + 1);
    e.preventDefault();
  }
});

/* ----------------------------------- lanes --------------------------------- */

// the carriage runs on three tracks; lane 0 is the left one beside its platform
const sim = {
  speed: 0,
  travel: 0,
  soundOn: false,
  lane: 1,
  laneChanges: 0,
  boarded: 0,
  boardedNow: 0,
  paused: false,
  camera
};

function setLane(lane) {
  const next = THREE.MathUtils.clamp(lane, 0, 2);
  if (next === sim.lane) return;
  sim.lane = next;
  sim.laneChanges += 1;
}

document.getElementById('laneL').addEventListener('click', () => setLane(sim.lane - 1));
document.getElementById('laneR').addEventListener('click', () => setLane(sim.lane + 1));

/* ---------------------------------- audio ---------------------------------- */

function createDrone() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;

  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 360;
  filter.Q.value = 0.7;
  filter.connect(master);

  const voices = [43.65, 65.41, 87.31, 130.81];
  const oscs = [];
  voices.forEach((f, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 3 ? 'triangle' : 'sine';
    osc.frequency.value = f * (1 + (i - 1.5) * 0.0009);
    const g = ctx.createGain();
    g.gain.value = i === 3 ? 0.05 : 0.2;
    osc.connect(g);
    g.connect(filter);
    osc.start();
    oscs.push(osc);
  });

  // slow breathing of the cutoff
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 130;
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);
  lfo.start();

  // gentle detune drift
  const lfo2 = ctx.createOscillator();
  lfo2.type = 'sine';
  lfo2.frequency.value = 0.043;
  const lfo2Gain = ctx.createGain();
  lfo2Gain.gain.value = 0.7;
  lfo2.connect(lfo2Gain);
  lfo2Gain.connect(oscs[1].frequency);
  lfo2.start();

  return {
    set(on) {
      if (ctx.state === 'suspended') ctx.resume();
      master.gain.setTargetAtTime(on ? 0.15 : 0.0, ctx.currentTime, 0.7);
    }
  };
}

const soundBtn = document.getElementById('sound');
let drone = null;
let soundOn = false;

soundBtn.addEventListener('click', () => {
  soundOn = !soundOn;
  if (!drone) drone = createDrone();
  if (!drone) return;
  soundBtn.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
  soundBtn.setAttribute('aria-pressed', String(soundOn));
  drone.set(soundOn);
});

/* ----------------------------------- loop ---------------------------------- */

let travel = 0;
let speed = 0.9;
let accel = 0;
let time = 0;

// the coach has weight: it pulls away and brakes on smooth ramps, never in jumps
const MAX_SPEED = 10.5;
const MAX_PULL = 1.5;   // m/s^2 of traction at a standstill
const MAX_BRAKE = 1.9;  // m/s^2 of braking

/* ---------------------------- the simulator ---------------------------- */

// everything that moves is integrated on a fixed 60 Hz clock, whatever the
// display does, and drawn between steps, so the ride is smooth and identical
const SIM_DT = 1 / 60;
const SIM_MAX_STEPS = 4;

let simAccum = 0;
let simTime = 0;
let laneX = 0;      // coach offset across the tracks, in metres
let laneVel = 0;    // how fast it is crossing, in m/s
let railX = 0;      // how far the railway has slid the other way
let gust = 0.5;     // living wind, 0 calm to 1 gusting

// the state at the previous step, so the render can interpolate between steps
let prevTravel = 0;
let prevLaneX = 0;
let prevRailX = 0;
let prevSpeed = 0.9;

function stepSim(h) {
  simTime += h;

  // tractive effort falls away with speed, like a real motor
  const target = game.waiting ? 0 : throttle * MAX_SPEED;
  let force = 0;

  if (target > speed + 0.02) {
    force = MAX_PULL * (1 - 0.55 * (speed / MAX_SPEED));
  } else if (target < speed - 0.02) {
    // the brake fades as the coach comes down to walking pace
    force = -MAX_BRAKE * Math.min(1, 0.2 + speed * 0.9);
  }

  // rolling and air resistance always work against motion
  if (speed > 0.01) {
    force -= 0.09 + 0.03 * speed + 0.004 * speed * speed;
  }

  accel += (force - accel) * Math.min(1, h * 8);
  speed = Math.max(0, speed + accel * h);
  if (speed < 0.005 && target === 0) {
    speed = 0;
    accel = 0;
  }
  travel += speed * h;

  // the coach swings onto the chosen track on a damped spring
  laneVel += ((LANES[sim.lane] - laneX) * 11 - laneVel * 6.2) * h;
  laneX += laneVel * h;

  // the railway slides the other way, so the rails stay under the wheels
  railX += (LANES[sim.lane] * -0.62 - railX) * Math.min(1, h * 2.8);

  // wind gusts on two slow periods, so the weather lives on its own
  gust = 0.5 + 0.3 * Math.sin(simTime * 0.23) + 0.2 * Math.sin(simTime * 0.07 + 1.7);
}

const clock = new THREE.Clock();

let perfFrames = 0;
let perfAccum = 0;
let refresh = 0;
let lockedRuns = 0;

function applyQuality() {
  dpr = DEVICE_DPR * QUALITY_STEPS[quality];
  bloom.strength = BLOOM_STEPS[quality];
  resize();
}

// hold a locked 60 fps: learn the display's own cadence, then step the ladder
// down whenever frames are being missed, and back up after a stretch of headroom
function governor(dt) {
  if (time > 1) {
    const sample = THREE.MathUtils.clamp(dt, 1 / 144, 1 / 30);
    // drift back up slowly, so one stray fast frame can never pin refresh low
    // forever and brick the ladder at its blurriest step
    refresh = refresh ? Math.min(sample, refresh * (1 + dt)) : sample;
  }

  perfFrames++;
  perfAccum += dt;
  if (perfFrames < 45) return;

  const avg = perfAccum / perfFrames;
  perfFrames = 0;
  perfAccum = 0;
  if (!refresh) return;

  if (avg > refresh * 1.25) {
    lockedRuns = 0;
    if (quality < QUALITY_STEPS.length - 1) {
      quality++;
      applyQuality();
    }
  } else if (avg < refresh * 1.08) {
    lockedRuns++;
    if (lockedRuns >= 3 && quality > 0) {
      quality--;
      lockedRuns = 0;
      applyQuality();
    }
  } else {
    lockedRuns = 0;
  }
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  fitCamera();
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  grain.uniforms.uRes.value.set(w, h);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 220));

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  time += dt;

  // fixed 60 Hz simulation: catch up in equal steps, then draw between them, so
  // speed, distance and the switch dynamics never depend on the frame rate
  prevTravel = travel;
  prevLaneX = laneX;
  prevRailX = railX;
  prevSpeed = speed;

  simAccum += dt;
  let steps = 0;
  while (simAccum >= SIM_DT && steps < SIM_MAX_STEPS) {
    stepSim(SIM_DT);
    simAccum -= SIM_DT;
    steps++;
  }

  const alpha = THREE.MathUtils.clamp(simAccum / SIM_DT, 0, 1);
  if (steps >= SIM_MAX_STEPS) simAccum = 0;   // drop the backlog after a stall

  sim.speed = prevSpeed + (speed - prevSpeed) * alpha;
  sim.accel = accel;
  sim.travel = prevTravel + (travel - prevTravel) * alpha;
  sim.laneX = prevLaneX + (laneX - prevLaneX) * alpha;
  sim.laneVel = laneVel;
  sim.railX = prevRailX + (railX - prevRailX) * alpha;
  sim.time = simTime;
  sim.gust = gust;
  sim.soundOn = soundOn;
  sim.paused = game.waiting;

  world.update(dt, time, sim);
  updateCamera(dt, time);
  game.update(dt, sim);

  grain.uniforms.uTime.value = time;
  grain.uniforms.uBlur.value = THREE.MathUtils.clamp((speed - 2.2) / 9, 0, 1) * 0.8;

  bloom.strength = BLOOM_STEPS[quality];

  composer.render();

  // 60 fps governor: hold the frame budget by scaling resolution and bloom
  governor(dt);

  requestAnimationFrame(tick);
}

setTimeout(() => titleBlock.classList.add('gone'), 4200);

/* ----------------------------------- game ---------------------------------- */

const game = new Game({
  onMood: (mood) => world.setMood(mood),
  onFlash: () => world.flash(),
  onComplete: () => showAd()
});

/* ------------------------------------ ads ---------------------------------- */

// Google AdSense. Set your publisher ID (ca-pub-XXXXXXXXXXXXXXXX) and the ad
// units' slot IDs.
// - slot: the display unit inside the mission report card
// - bannerSlot: the small mobile banner (320x50) pinned to the top
// Until the client ID and a slot are set, nothing loads and both stay hidden.
const ADSENSE = { client: 'ca-pub-4854876269185064', slot: '3297776749', bannerSlot: '9249649412' };
const adSlot = document.getElementById('adSlot');
const adBanner = document.getElementById('adBanner');
let adScriptAdded = false;

function loadAdsScript() {
  if (adScriptAdded) return;
  adScriptAdded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE.client)}`;
  document.head.appendChild(s);
}

function mountAd(host, slot, size) {
  // a fresh <ins> each time, since an ad unit can only be filled once
  host.replaceChildren();
  const ins = document.createElement('ins');
  ins.className = 'adsbygoogle';
  ins.style.display = 'block';
  if (size) {
    ins.style.width = size[0] + 'px';
    ins.style.height = size[1] + 'px';
  } else {
    ins.dataset.adFormat = 'auto';
    ins.dataset.fullWidthResponsive = 'true';
  }
  ins.dataset.adClient = ADSENSE.client;
  ins.dataset.adSlot = slot;
  host.appendChild(ins);
  host.hidden = false;

  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch (_) { /* ad blocked or not ready */ }
}

function showAd() {
  if (!ADSENSE.client || !ADSENSE.slot) return;
  loadAdsScript();
  mountAd(adSlot, ADSENSE.slot, null);
}

function showBanner() {
  if (!ADSENSE.client || !ADSENSE.bannerSlot) return;
  loadAdsScript();
  document.body.classList.add('ad-banner-on');
  mountAd(adBanner, ADSENSE.bannerSlot, [320, 50]);
}

// the small top banner, once the page has settled
setTimeout(showBanner, 1200);

resize();
tick();
