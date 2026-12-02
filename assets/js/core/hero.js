// Hero scene — a living DL-StarSystem rendered with three.js.
//
// Five data nodes D1…D5 form a complete bidirectional graph: every ordered pair
// (Di → Dj) is an interlink, drawn as a curved filament along which data pulses
// travel. 27 satellite nodes complete a 32-node cluster system around them, and
// a particle nebula swirls in the background. Hovering (or tapping) a data node
// makes it the inference target D_T: its 4 incoming interlinks light up.

import * as THREE from 'three';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from 'three-addons';
import { clamp, lerp, damp, rng, prefersReducedMotion, isSmall, motionPaused, onMotionChange } from './utils.js';

const NODE_COLORS = [0x4df3ff, 0x8c6bff, 0xff4fd8, 0xc3ff4a, 0xffb547];
const NODE_NAMES = ['D1', 'D2', 'D3', 'D4', 'D5'];

const NEBULA_VERT = /* glsl */`
  uniform float uTime; uniform float uPixel; uniform float uScroll;
  attribute float aSeed; attribute float aSize;
  varying float vAlpha; varying vec3 vColor;
  vec3 palette(float t) {
    vec3 a = vec3(0.302, 0.953, 1.0), b = vec3(0.549, 0.420, 1.0), c = vec3(1.0, 0.31, 0.847);
    return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0);
  }
  void main() {
    vec3 p = position;
    float r = length(p.xz);
    // slow differential rotation around Y (inner arms turn faster)
    float rot = uTime * (0.025 + 0.06 / (1.0 + r * 0.25));
    float cr = cos(rot), sr = sin(rot);
    p.xz = mat2(cr, -sr, sr, cr) * p.xz;
    p.y += sin(uTime * 0.4 + aSeed * 40.0 + r) * 0.08;
    p *= 1.0 + uScroll * 0.6;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixel * (12.0 / -mv.z);
    float twinkle = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed * 1.7) + aSeed * 30.0);
    vAlpha = twinkle * smoothstep(26.0, 6.0, -mv.z) * (1.0 - uScroll * 0.8);
    vColor = palette(fract(aSeed * 0.83 + r * 0.035));
  }
`;
const NEBULA_FRAG = /* glsl */`
  varying float vAlpha; varying vec3 vColor;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float a = smoothstep(0.5, 0.0, d);
    a = pow(a, 2.2);
    gl_FragColor = vec4(vColor, a * vAlpha * 0.85);
  }
`;

const NODE_VERT = /* glsl */`
  uniform float uPixel; uniform float uTime;
  attribute float aSize; attribute vec3 aColor; attribute float aGlow; attribute float aPhase;
  varying vec3 vColor; varying float vGlow;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float breathe = 1.0 + 0.08 * sin(uTime * 1.6 + aPhase);
    gl_PointSize = aSize * breathe * uPixel * (14.0 / -mv.z);
    vColor = aColor; vGlow = aGlow;
  }
`;
const NODE_FRAG = /* glsl */`
  varying vec3 vColor; varying float vGlow;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    float core = smoothstep(0.32, 0.0, d);
    float halo = smoothstep(1.0, 0.0, d);
    float ring = smoothstep(0.03, 0.0, abs(d - 0.62)) * 0.55;
    vec3 col = vColor * (halo * 0.55 * vGlow + ring) + vec3(1.0) * core;
    float a = clamp(core + halo * 0.6 * vGlow + ring, 0.0, 1.0);
    gl_FragColor = vec4(col, a);
  }
`;

const EDGE_VERT = /* glsl */`
  attribute float aS; attribute vec3 aColor;
  varying float vS; varying vec3 vColor;
  void main() { vS = aS; vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const EDGE_FRAG = /* glsl */`
  uniform float uTime; uniform float uSpeed; uniform float uActive; uniform float uOffset; uniform float uBase;
  varying float vS; varying vec3 vColor;
  void main() {
    float phase = fract(vS * 1.0 - uTime * uSpeed + uOffset);
    float pulse = smoothstep(0.0, 0.06, phase) * smoothstep(0.2, 0.06, phase);
    float tail = exp(-phase * 7.0) * 0.6;
    float a = uBase + (pulse * 1.4 + tail * 0.4) * (0.25 + uActive * 1.2);
    a *= smoothstep(0.0, 0.08, vS) * smoothstep(1.0, 0.9, vS);
    gl_FragColor = vec4(vColor * (0.6 + uActive * 0.9), a);
  }
`;

export function initHero(section, { onReady, onTarget } = {}) {
  const canvas = section.querySelector('.hero__canvas');
  const labelsLayer = section.querySelector('.hero__labels');
  const reduced = prefersReducedMotion();
  const small = isSmall();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    section.classList.add('no-webgl');
    onReady?.();
    return { destroy() {}, setTarget() {} };
  }
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x04050a, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04050a, 0.035);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 0.6, small ? 17 : 13.5);
  const world = new THREE.Group();
  scene.add(world);

  const R = rng(24);

  // ------------------------------------------------------------- data nodes
  const nodes = [];
  const radius = 3.6;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const p = new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius * 0.82, (R() - 0.5) * 2.4);
    nodes.push({ p, color: new THREE.Color(NODE_COLORS[i]), name: NODE_NAMES[i], glow: 1, size: 3.4 });
  }
  // ------------------------------------------------------------- satellites (32-node cluster system)
  const sats = [];
  for (let k = 0; k < 27; k++) {
    const host = k % 5;
    const h = nodes[host].p;
    const dir = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    const dist = 1.1 + R() * 1.7;
    sats.push({ p: h.clone().addScaledVector(dir, dist), host, color: nodes[host].color.clone().lerp(new THREE.Color(0xffffff), 0.25) });
  }

  const allPts = [...nodes.map((n) => ({ p: n.p, c: n.color, s: n.size, g: 1 })), ...sats.map((s) => ({ p: s.p, c: s.color, s: 1.25, g: 0.55 }))];
  const nodeGeo = new THREE.BufferGeometry();
  const np = new Float32Array(allPts.length * 3), nc = new Float32Array(allPts.length * 3);
  const ns = new Float32Array(allPts.length), ng = new Float32Array(allPts.length), nph = new Float32Array(allPts.length);
  allPts.forEach((o, i) => {
    np.set([o.p.x, o.p.y, o.p.z], i * 3); nc.set([o.c.r, o.c.g, o.c.b], i * 3);
    ns[i] = o.s; ng[i] = o.g; nph[i] = R() * 6.28;
  });
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(np, 3));
  nodeGeo.setAttribute('aColor', new THREE.BufferAttribute(nc, 3));
  nodeGeo.setAttribute('aSize', new THREE.BufferAttribute(ns, 1));
  nodeGeo.setAttribute('aGlow', new THREE.BufferAttribute(ng, 1));
  nodeGeo.setAttribute('aPhase', new THREE.BufferAttribute(nph, 1));
  const nodeMat = new THREE.ShaderMaterial({
    vertexShader: NODE_VERT, fragmentShader: NODE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPixel: { value: renderer.getPixelRatio() * 10 }, uTime: { value: 0 } },
  });
  const nodePoints = new THREE.Points(nodeGeo, nodeMat);
  world.add(nodePoints);

  // ------------------------------------------------------------- interlinks (20 directed curved filaments)
  const edges = [];
  const SEG = 72;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      if (i === j) continue;
      const a = nodes[i].p, b = nodes[j].p;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const d = b.clone().sub(a);
      const side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 0, 1)).normalize();
      const ctrl = mid.clone().addScaledVector(side, d.length() * 0.16).add(new THREE.Vector3(0, 0, (i - j) * 0.18));
      const curve = new THREE.QuadraticBezierCurve3(a, ctrl, b);
      const pts = curve.getPoints(SEG);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const s = new Float32Array(pts.length), col = new Float32Array(pts.length * 3);
      pts.forEach((_, k) => {
        const t = k / (pts.length - 1); s[k] = t;
        const c = nodes[i].color.clone().lerp(nodes[j].color, t);
        col.set([c.r, c.g, c.b], k * 3);
      });
      geo.setAttribute('aS', new THREE.BufferAttribute(s, 1));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.ShaderMaterial({
        vertexShader: EDGE_VERT, fragmentShader: EDGE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uSpeed: { value: 0.16 + R() * 0.1 }, uActive: { value: 0 }, uOffset: { value: R() }, uBase: { value: 0.07 } },
      });
      const line = new THREE.Line(geo, mat);
      world.add(line);
      edges.push({ from: i, to: j, mat, active: 0 });
    }
  }
  // satellite tethers
  const tetherPos = [];
  sats.forEach((s) => { tetherPos.push(s.p.x, s.p.y, s.p.z, nodes[s.host].p.x, nodes[s.host].p.y, nodes[s.host].p.z); });
  const tetherGeo = new THREE.BufferGeometry();
  tetherGeo.setAttribute('position', new THREE.Float32BufferAttribute(tetherPos, 3));
  const tethers = new THREE.LineSegments(tetherGeo, new THREE.LineBasicMaterial({ color: 0x8c6bff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(tethers);

  // ------------------------------------------------------------- nebula
  const COUNT = small ? 5200 : 11000;
  const neb = new Float32Array(COUNT * 3), seeds = new Float32Array(COUNT), sizes = new Float32Array(COUNT);
  for (let k = 0; k < COUNT; k++) {
    const arm = k % 3;
    const t = Math.pow(R(), 0.7);
    const r = 0.8 + t * 14;
    const a = arm * (Math.PI * 2 / 3) + r * 0.42 + (R() - 0.5) * 0.9;
    const spread = 0.35 + t * 1.6;
    neb[k * 3] = Math.cos(a) * r + (R() - 0.5) * spread;
    neb[k * 3 + 1] = (R() - 0.5) * (0.6 + t * 2.4);
    neb[k * 3 + 2] = Math.sin(a) * r + (R() - 0.5) * spread - 4;
    seeds[k] = R(); sizes[k] = 0.4 + Math.pow(R(), 4) * 2.4;
  }
  const nebGeo = new THREE.BufferGeometry();
  nebGeo.setAttribute('position', new THREE.BufferAttribute(neb, 3));
  nebGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  nebGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const nebMat = new THREE.ShaderMaterial({
    vertexShader: NEBULA_VERT, fragmentShader: NEBULA_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixel: { value: renderer.getPixelRatio() * 2.2 }, uScroll: { value: 0 } },
  });
  const nebula = new THREE.Points(nebGeo, nebMat);
  nebula.rotation.x = -0.42;
  scene.add(nebula);

  // ------------------------------------------------------------- post-processing
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), small ? 0.75 : 1.05, 0.62, 0.02);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ------------------------------------------------------------- labels (DOM)
  const labels = nodes.map((n, i) => {
    const elx = document.createElement('button');
    elx.type = 'button';
    elx.className = 'hero__label';
    elx.style.setProperty('--c', `#${n.color.getHexString()}`);
    elx.innerHTML = `<i></i><span>${n.name}</span>`;
    elx.setAttribute('aria-label', `Make ${n.name} the inference target`);
    elx.dataset.cursor = 'infer';
    elx.addEventListener('mouseenter', () => { setTarget(i); wake(2500); });
    elx.addEventListener('focus', () => { setTarget(i); wake(2500); });
    // a click (or Enter) also says the new target to a screen reader (app.js; the HUD itself is not live)
    elx.addEventListener('click', () => { setTarget(i, true, true); wake(2500); });
    labelsLayer?.append(elx);
    return elx;
  });

  // ------------------------------------------------------------- interaction
  let target = -1, autoTarget = 0, lastUser = -1e9;
  function setTarget(i, user = true, say = false) {
    target = i;
    if (user) lastUser = performance.now();
    labels.forEach((l, k) => l.classList.toggle('is-target', k === i));
    pillsAt = 0; // the target's pill is wider
    onTarget?.(i, NODE_NAMES[i], NODE_NAMES.filter((_, k) => k !== i), { user, say });
  }
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => {
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  const raycaster = new THREE.Raycaster();
  raycaster.params.Points.threshold = 0.45;
  const ndc = new THREE.Vector2();
  const onCanvasMove = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(nodePoints).find((h) => h.index < 5);
    if (hit) { setTarget(hit.index); canvas.style.cursor = 'pointer'; } else canvas.style.cursor = '';
    wake(1200);
  };
  canvas.addEventListener('pointermove', onCanvasMove);

  // ------------------------------------------------------------- loop
  let w = 1, h = 1, running = false, visible = true, raf = 0, last = performance.now(), t0 = last, scroll = 0, offsetX = 0, offsetY = 0, labelAlpha = 1;
  // Labels give way to the text: a pill that would lie on the eyebrow, the title, the lede, the buttons or the HUD
  // fades out (and takes no pointer) until the star turns it clear again; a focused one stays. The text's boxes
  // (relative to the hero) are measured on resize and once a second at most, the pills' sizes when they change.
  const shown = labels.map(() => 1);
  let blocks = [], blocksAt = -1e9, pills = [], pillsAt = 0;
  const content = section.querySelector('.hero__content');
  const measureBlocks = (now) => {
    blocksAt = now;
    if (!content) { blocks = []; return; }
    const o = section.getBoundingClientRect();
    const bar = document.querySelector('.nav:not(.is-hidden) .nav__right, .nav:not(.is-hidden) .brand');
    blocks = Array.from(content.querySelectorAll('.hero__eyebrow > *, .hero__word, .hero__lede, .hero__actions > *, .hero__hud > *'))
      .concat(bar ? Array.from(document.querySelectorAll('.nav .brand, .nav .nav__center, .nav .nav__right')) : []) // the bar's controls too
      .map((n) => n.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ l: r.left - o.left - 6, t: r.top - o.top - 6, r: r.right - o.left + 6, b: r.bottom - o.top + 6 }));
  };
  const onText = (x, y, k) => {
    const [lw, lh] = pills[k] || [70, 22];
    const l = x + 14, t = y - 14, r = l + lw, b = t + lh; // .hero__label: margin -14px 0 0 14px
    return blocks.some((q) => l < q.r && r > q.l && t < q.b && b > q.t);
  };
  // motion paused (core/pause.js): the star rests, and moves only for a moment after the visitor points at it
  let wakeUntil = 0;
  const awake = () => !motionPaused() || performance.now() < wakeUntil;
  function wake(ms) {
    if (!motionPaused()) return;
    wakeUntil = Math.max(wakeUntil, performance.now() + ms);
    play();
  }
  function resize() {
    blocksAt = -1e9;
    const r = section.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w * 0.5, h * 0.5);
    camera.aspect = w / h;
    const wide = w / h;
    // keep the star clear of the headline: shift it right on wide screens, into the top third on portrait ones
    camera.position.z = wide > 1.15 ? 13.5 : wide > 0.8 ? 17 : 27;
    camera.updateProjectionMatrix();
    offsetX = wide > 1.15 ? Math.min(4.2, (wide - 1.0) * 5.2) : 0;
    offsetY = wide > 1.15 ? 0.9 : wide > 0.8 ? 3.2 : 5.0;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(section);
  resize();

  const v = new THREE.Vector3();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = Math.max(0, now - t0) / 1000; // the first frame's time can precede t0 (no target -1, "undefined" in the HUD)

    // auto-cycle the inference target when the visitor is idle (not while motion is paused)
    if (now - lastUser > 5200 && !motionPaused()) {
      const idx = Math.floor(t / 3.2) % 5;
      if (idx !== autoTarget || target < 0) { autoTarget = idx; setTarget(idx, false); }
    }

    pointer.x = damp(pointer.x, pointer.tx, 3, dt);
    pointer.y = damp(pointer.y, pointer.ty, 3, dt);
    world.rotation.y = damp(world.rotation.y, pointer.x * 0.35 + Math.sin(t * 0.12) * 0.25, 2.5, dt);
    world.rotation.x = damp(world.rotation.x, pointer.y * 0.22, 2.5, dt);
    camera.position.y = lerp(0.6, -2.2, scroll);
    camera.lookAt(0, lerp(0, -1.2, scroll), 0);
    world.position.set(offsetX, offsetY + scroll * 1.5, 0);

    nodeMat.uniforms.uTime.value = t;
    nebMat.uniforms.uTime.value = t;
    nebMat.uniforms.uScroll.value = scroll;
    for (const e of edges) {
      const want = target < 0 ? 0.25 : e.to === target ? 1 : e.from === target ? 0.18 : 0.04;
      e.active = damp(e.active, want, 5, dt);
      e.mat.uniforms.uActive.value = e.active;
      e.mat.uniforms.uTime.value = t;
      e.mat.uniforms.uBase.value = 0.035 + e.active * 0.12;
    }
    bloom.strength = (small ? 0.75 : 1.05) * (1 - scroll * 0.6);

    composer.render();

    // project labels (once they have faded out with the scroll, they are left alone until they return)
    const alpha = clamp(1 - scroll * 2.2);
    if (labelsLayer && (alpha > 0 || labelAlpha > 0)) {
      if (now - blocksAt > 1000) measureBlocks(now);
      if (!pillsAt) { pillsAt = now; pills = labels.map((l) => [l.offsetWidth, l.offsetHeight]); }
      nodes.forEach((n, i) => {
        v.copy(n.p).applyMatrix4(world.matrixWorld).project(camera);
        const L = labels[i];
        // a pill near the right edge stays whole (it was cut there on landscape phones)
        const x = Math.min((v.x * 0.5 + 0.5) * w, w - (pills[i]?.[0] || 70) - 20), y = (-v.y * 0.5 + 0.5) * h;
        const clear = document.activeElement === L || !onText(x, y, i);
        shown[i] = running ? damp(shown[i], clear ? 1 : 0, 9, dt) : clear ? 1 : 0;
        const o = alpha * shown[i];
        L.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        L.style.opacity = o.toFixed(3);
        L.style.pointerEvents = o < 0.35 ? 'none' : '';
      });
    }
    labelAlpha = alpha;
  }
  function loop(now) {
    if (!running) return;
    frame(now);
    if (!awake()) { pause(); return; }
    raf = requestAnimationFrame(loop);
  }
  function play() {
    if (running || !visible || document.hidden) return;
    if (reduced || !awake()) { frame(performance.now()); return; }
    running = true; last = performance.now(); raf = requestAnimationFrame(loop);
  }
  const offMotion = onMotionChange((paused) => { if (!paused) play(); });
  function pause() { running = false; cancelAnimationFrame(raf); }
  const io = new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; visible ? play() : pause(); });
  io.observe(section);
  const onVis = () => (document.hidden ? pause() : play());
  document.addEventListener('visibilitychange', onVis);

  // first frame → ready
  frame(performance.now());
  requestAnimationFrame(() => onReady?.());
  setTarget(0, false);
  play();

  return {
    setScroll(p) { scroll = clamp(p); if (!running) frame(performance.now()); },
    setTarget,
    destroy() {
      pause(); ro.disconnect(); io.disconnect(); offMotion();
      window.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointermove', onCanvasMove);
      document.removeEventListener('visibilitychange', onVis);
      renderer.dispose();
    },
  };
}
