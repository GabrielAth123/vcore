/* AFM hero: a passport, the AFM certificate whose number rolls into place, and a brass stamp that seals it. three.js r186, GSAP from the page. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const hero = document.querySelector('.afm-hero');
const canvas = document.querySelector('.afm-hero__canvas');
const stage = document.querySelector('.afm-hero__stage');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gsap = window.gsap;
let resolveReady; window.__ready = new Promise(r => (resolveReady = r));

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) { hero.classList.add('--no3d'); resolveReady({ webgl: false }); throw e; }

renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
const CAM = new THREE.Vector3(0.3, 7.0, 5.6);
const LOOK = new THREE.Vector3(0.2, 0, 0.35);

// warm key light (the office is 2700 K) and a cool fill from the side
const key = new THREE.DirectionalLight(0xffe2bf, 2.4);
key.position.set(-3.5, 7, 3.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
key.shadow.radius = 6; key.shadow.bias = -0.0004;
scene.add(key);
const fill = new THREE.DirectionalLight(0xc9d2ff, 0.45); fill.position.set(4, 3, -2); scene.add(fill);
scene.add(new THREE.AmbientLight(0xfff4e6, 0.35));

const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.42 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const desk = new THREE.Group(); scene.add(desk);
const maxAniso = renderer.capabilities.getMaxAnisotropy();

/* ---------- textures drawn on canvases (fonts from the site) ---------- */
const GOLD = '#F5CB5C', INK = '#252323', PAPER = '#F5F1ED', SAND = '#DAD2BC', TAUPE = '#A99985';
function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return { c, ctx: c.getContext('2d'), t };
}

// certificate: 1024 x 1448 (A4)
const cert = canvasTex(1024, 1448);
const FINAL = '123456789';
const state = { digits: '000000000', locked: 0, seal: 0 };
function drawCert() {
  const g = cert.ctx, W = 1024;
  g.fillStyle = PAPER; g.fillRect(0, 0, W, 1448);
  // fine border
  g.strokeStyle = SAND; g.lineWidth = 3; g.strokeRect(46, 46, W - 92, 1448 - 92);
  // header bars (text lines, deliberately unreadable)
  g.fillStyle = '#cfc6b8'; roundRect(g, 110, 130, 360, 26, 13);
  g.fillStyle = '#e2dbcf'; roundRect(g, 110, 176, 560, 16, 8); roundRect(g, 110, 206, 480, 16, 8);
  // label and number
  g.fillStyle = '#8a8277'; g.font = '700 46px Manrope'; g.textBaseline = 'alphabetic';
  letterSpaced(g, 'AFM', 110, 420, 10);
  g.fillStyle = INK; g.font = '500 132px "EB Garamond"';
  const shown = state.digits;
  let x = 104;
  for (let i = 0; i < 9; i++) {
    const ch = shown[i];
    g.fillStyle = i < state.locked ? INK : 'rgba(37,35,35,.38)';
    g.fillText(ch, x, 580);
    x += g.measureText(ch).width - 2 + (i === 2 || i === 5 ? 30 : 0);
  }
  // gold rule under the number
  g.fillStyle = GOLD; g.fillRect(110, 630, 220, 6);
  // body lines
  g.fillStyle = '#e2dbcf';
  [720, 760, 800, 840, 880].forEach((y, i) => roundRect(g, 110, y, [700, 640, 690, 520, 600][i], 16, 8));
  g.fillStyle = '#ebe5da';
  [960, 1000, 1040].forEach((y, i) => roundRect(g, 110, y, [460, 520, 380][i], 14, 7));
  // signature scribble
  g.strokeStyle = 'rgba(37,35,35,.75)'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath();
  g.moveTo(130, 1250); g.bezierCurveTo(170, 1170, 210, 1290, 250, 1220); g.bezierCurveTo(280, 1170, 300, 1270, 345, 1230); g.bezierCurveTo(380, 1200, 400, 1250, 450, 1235);
  g.stroke();
  g.fillStyle = '#d8d0c3'; g.fillRect(120, 1275, 360, 3);
  // seal: gold ring and tick, drawn as the stamp lifts
  if (state.seal > 0) {
    const cx = 770, cy = 1210, r = 118;
    g.save(); g.globalAlpha = Math.min(1, state.seal * 1.4);
    g.strokeStyle = GOLD; g.lineWidth = 14;
    g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.seal); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, r - 26, 0, Math.PI * 2); g.stroke();
    if (state.seal > 0.55) {
      const p = (state.seal - 0.55) / 0.45;
      g.lineWidth = 18; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
      const a = [cx - 46, cy + 2], b = [cx - 12, cy + 38], c = [cx + 52, cy - 34];
      g.moveTo(...a);
      if (p < 0.4) g.lineTo(a[0] + (b[0] - a[0]) * p / 0.4, a[1] + (b[1] - a[1]) * p / 0.4);
      else { g.lineTo(...b); const q = (p - 0.4) / 0.6; g.lineTo(b[0] + (c[0] - b[0]) * q, b[1] + (c[1] - b[1]) * q); }
      g.stroke();
    }
    g.restore();
  }
  cert.t.needsUpdate = true;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
function letterSpaced(g, s, x, y, sp) { for (const ch of s) { g.fillText(ch, x, y); x += g.measureText(ch).width + sp; } }

// passport cover: 640 x 900
const pass = canvasTex(640, 900);
function drawPassport() {
  const g = pass.ctx;
  g.fillStyle = '#2b2f3a'; g.fillRect(0, 0, 640, 900);
  // subtle grain
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * 640, Math.random() * 900, 2, 2); }
  g.strokeStyle = 'rgba(245,203,92,.85)'; g.fillStyle = 'rgba(245,203,92,.9)';
  g.lineWidth = 6; g.beginPath(); g.arc(320, 400, 96, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3;
  g.beginPath(); g.ellipse(320, 400, 44, 96, 0, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(224, 400); g.lineTo(416, 400); g.moveTo(236, 352); g.lineTo(404, 352); g.moveTo(236, 448); g.lineTo(404, 448); g.stroke();
  g.font = '700 46px Manrope'; g.textAlign = 'center';
  letterSpacedCenter(g, 'PASSPORT', 320, 650, 12);
  g.fillRect(300, 730, 40, 26);
  pass.t.needsUpdate = true;
}
function letterSpacedCenter(g, s, cx, y, sp) {
  g.textAlign = 'left'; let w = 0; for (const ch of s) w += g.measureText(ch).width + sp; w -= sp; letterSpaced(g, s, cx - w / 2, y, sp);
}

/* ---------- objects ---------- */
// certificate (thin box, printed top)
const paperSide = new THREE.MeshStandardMaterial({ color: 0xece6db, roughness: 0.9 });
const paperTop = new THREE.MeshStandardMaterial({ map: cert.t, roughness: 0.85 });
const certMesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.012, 2.97), [paperSide, paperSide, paperTop, paperSide, paperSide, paperSide]);
certMesh.castShadow = true; certMesh.receiveShadow = true;
const certG = new THREE.Group(); certG.add(certMesh); desk.add(certG);

// a second sheet underneath, slightly turned, so it reads as a file of papers
const sheet2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.01, 2.97), new THREE.MeshStandardMaterial({ color: 0xe9e2d6, roughness: 0.9 }));
sheet2.position.set(0.18, 0.005, 0.08); sheet2.rotation.y = -0.09; sheet2.castShadow = true; sheet2.receiveShadow = true; desk.add(sheet2);

// passport
const coverSide = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.6 });
const coverTop = new THREE.MeshStandardMaterial({ map: pass.t, roughness: 0.55, metalness: 0.05 });
const pages = new THREE.MeshStandardMaterial({ color: 0xf1ebe0, roughness: 0.95 });
const passMesh = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.1, 1.7, 3, 0.03), coverSide);
passMesh.castShadow = true; passMesh.receiveShadow = true;
const passTop = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.65), coverTop);
passTop.rotation.x = -Math.PI / 2; passTop.position.y = 0.051;
const passPages = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.07, 1.66), pages); passPages.position.x = 0.04;
const passG = new THREE.Group(); passG.add(passMesh, passTop, passPages); desk.add(passG);

// brass stamp with a walnut handle
const brass = new THREE.MeshStandardMaterial({ color: 0xd9ad4a, metalness: 0.9, roughness: 0.28 });
const walnut = new THREE.MeshStandardMaterial({ color: 0x5b3b25, roughness: 0.45, metalness: 0.0 });
const stampG = new THREE.Group();
const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.12, 64), brass); sBase.position.y = 0.06;
const sNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.34, 48), walnut); sNeck.position.y = 0.29;
const sKnob = new THREE.Mesh(new THREE.SphereGeometry(0.2, 48, 32), walnut); sKnob.position.y = 0.58; sKnob.scale.y = 0.9;
const sRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 16, 64), brass); sRing.rotation.x = Math.PI / 2; sRing.position.y = 0.14;
[sBase, sNeck, sKnob, sRing].forEach(m => { m.castShadow = true; m.receiveShadow = true; stampG.add(m); });
desk.add(stampG);

/* ---------- layout: rest positions ---------- */
const REST = {
  cert: { x: 0.25, y: 0.02, z: 0.05, ry: 0.06 },
  pass: { x: -1.25, y: 0.08, z: 0.75, ry: 0.32 },
  stamp: { x: 1.75, y: 0, z: 1.35, ry: 0 },
};
// paper point where the seal sits (canvas 770,1210 of 1024x1448) in certificate space
const SEAL_LOCAL = new THREE.Vector3((770 / 1024 - 0.5) * 2.1, 0.012, (1210 / 1448 - 0.5) * 2.97);

function place(o, r) { o.position.set(r.x, r.y, r.z); o.rotation.set(0, r.ry, 0); }

/* ---------- size and camera ---------- */
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // keep the whole desk in view on narrow boxes
  const k = camera.aspect < 1 ? 1 / camera.aspect : 1;
  camera.position.copy(CAM).multiplyScalar(0.95 * Math.pow(k, 0.85));
  camera.lookAt(LOOK);
  camera.updateProjectionMatrix();
  render();
}

/* ---------- pointer parallax and scroll tilt ---------- */
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', e => { pointer.tx = e.clientX / innerWidth - 0.5; pointer.ty = e.clientY / innerHeight - 0.5; });
let scrollTilt = 0;

function render() { renderer.render(scene, camera); }

let visible = true, t0 = performance.now();
new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(stage);
function loop(now) {
  requestAnimationFrame(loop);
  if (!visible) return;
  const t = (now - t0) / 1000;
  pointer.x += (pointer.tx - pointer.x) * 0.05; pointer.y += (pointer.ty - pointer.y) * 0.05;
  desk.rotation.y = pointer.x * 0.18 + Math.sin(t * 0.35) * 0.02;
  desk.rotation.x = pointer.y * 0.08 + scrollTilt * 0.35;
  desk.position.y = -scrollTilt * 0.6;
  render();
}

/* ---------- the intro: paper lands, number rolls, stamp seals ---------- */
function intro() {
  place(certG, REST.cert); place(passG, REST.pass); place(stampG, REST.stamp);
  if (reduce || !gsap) { state.digits = FINAL; state.locked = 9; state.seal = 1; drawCert(); return; }

  certG.position.y = 2.6; certG.rotation.set(-0.5, 0.6, 0.18);
  passG.position.y = 1.8; passG.rotation.set(0.4, -0.3, -0.2);
  stampG.position.set(SEAL_LOCAL.x + REST.cert.x, 3.2, SEAL_LOCAL.z + REST.cert.z); stampG.rotation.set(0, 0, 0);

  const tl = gsap.timeline({ delay: 0.35 });
  tl.to(passG.position, { y: REST.pass.y, duration: 1.0, ease: 'bounce.out' }, 0)
    .to(passG.rotation, { x: 0, y: REST.pass.ry, z: 0, duration: 1.0, ease: 'power3.out' }, 0)
    .to(certG.position, { y: REST.cert.y, duration: 1.2, ease: 'power3.out' }, 0.25)
    .to(certG.rotation, { x: 0, y: REST.cert.ry, z: 0, duration: 1.3, ease: 'power3.out' }, 0.25);

  // number: each digit spins, then locks left to right
  const roll = { p: 0 };
  tl.to(roll, { p: 1, duration: 1.8, ease: 'none', onUpdate() {
    const locked = Math.floor(roll.p * 9.999);
    let s = '';
    for (let i = 0; i < 9; i++) s += i < locked ? FINAL[i] : String(Math.floor(Math.random() * 10));
    state.digits = s; state.locked = locked; drawCert();
  }, onComplete() { state.digits = FINAL; state.locked = 9; drawCert(); } }, 1.15);

  // stamp: comes down on the seal spot, presses, lifts and goes to the side
  const sealY = REST.cert.y + 0.012;
  tl.to(stampG.position, { y: sealY + 0.9, duration: 0.7, ease: 'power3.out' }, 2.7)
    .to(stampG.position, { y: sealY, duration: 0.22, ease: 'power4.in' }, 3.45)
    .to(stampG.scale, { y: 0.9, x: 1.04, z: 1.04, duration: 0.08, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 3.67)
    .add(() => { gsap.to(state, { seal: 1, duration: 0.9, ease: 'power2.out', onUpdate: drawCert }); }, 3.75)
    .to(stampG.position, { y: sealY + 1.1, duration: 0.5, ease: 'power3.out' }, 3.9)
    .to(stampG.position, { x: REST.stamp.x, z: REST.stamp.z, duration: 0.9, ease: 'power3.inOut' }, 4.25)
    .to(stampG.position, { y: REST.stamp.y, duration: 0.6, ease: 'power3.in' }, 4.6);
  window.__afmIntro = tl;
}

/* ---------- start ---------- */
Promise.all([
  document.fonts.load('700 40px Manrope'), document.fonts.load('500 120px "EB Garamond"'),
]).catch(() => {}).then(() => {
  drawCert(); drawPassport();
  resize();
  addEventListener('resize', resize);
  intro();
  if (gsap && window.ScrollTrigger) {
    ScrollTrigger.create({ trigger: hero, start: 'top top', end: 'bottom top', scrub: true, onUpdate: s => { scrollTilt = s.progress; } });
  }
  requestAnimationFrame(loop);
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  resolveReady({ webgl: true, renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown' });
});
