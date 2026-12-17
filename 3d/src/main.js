
// Прототип перехода на 3D (ADR-0004): дорога, земля, лес, дома, трафик и своя машина моделью glTF.
// Цель — проверить картинку и кадр на телефоне до переноса всей игры. Физика здесь упрощённая.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { CAR_GLB } from './carmodel.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cv = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
let quality = 1; const setDPR = () => renderer.setPixelRatio(Math.min(devicePixelRatio, quality ? 2 : 1.25));
setDPR(); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fc3e0); scene.fog = new THREE.Fog(0xb8cfe0, 140, 260);
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 400);
scene.add(new THREE.HemisphereLight(0xdcecff, 0x5a6a3a, 1.5));
const sun = new THREE.DirectionalLight(0xfff3df, 3.0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 60, bottom: -40, near: 1, far: 160 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
// отражения на кузове и стёклах: маленькое «небо» (голубой верх, светлый горизонт, земля, солнце) запекается в карту окружения
const envTex = (() => { const es = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 32, 16), col = [];
  for (let i = 0; i < geo.attributes.position.count; i++) { const y = geo.attributes.position.getY(i) / 10;
    const c = y > 0 ? new THREE.Color(0xeef4fa).lerp(new THREE.Color(0x5d8fc4), Math.pow(y, 0.6)) : new THREE.Color(0x8f9a86).lerp(new THREE.Color(0x3c4636), Math.min(1, -y * 3)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  es.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunM = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13, 11) })); sunM.position.set(5.5, 7, 3); es.add(sunM);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.45, 1.5), side: THREE.DoubleSide })); strip.position.set(0, 8.5, 0); strip.rotation.x = Math.PI / 2; es.add(strip);   // длинный блик вдоль крыши и капота
  const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(es, 0.02).texture; pm.dispose(); return t; })();

// трасса: центр дороги по z (вперёд — минус z), плавные повороты
const LEN = 1200, cx = (s) => 7 * Math.sin(s / 90) + 4 * Math.sin(s / 37 + 1);
const HALF = 7.2;
function canvasTex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.repeat.set(...rep); return t; }
const rnd = (a, b) => a + Math.random() * (b - a);
// асфальт с разметкой: две полосы в каждую сторону, двойная сплошная по центру
const asphalt = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#55595e'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd(30, 90) | 0},${rnd(30, 90) | 0},${rnd(30, 95) | 0},.35)`; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
  g.fillStyle = '#e8e8e2'; g.fillRect(w / 2 - 7, 0, 4, h); g.fillRect(w / 2 + 3, 0, 4, h);
  for (const x of [w * 0.25, w * 0.75]) for (let y = 0; y < h; y += 128) g.fillRect(x - 2, y, 4, 64);
  g.fillRect(14, 0, 4, h); g.fillRect(w - 18, 0, 4, h);
});
const grass = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#6b7a3a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${rnd(80, 130) | 0},${rnd(95, 140) | 0},${rnd(40, 70) | 0},.25)`; g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(10, 40), 0, 7); g.fill(); }
  for (let i = 0; i < 2500; i++) { g.fillStyle = ['#d6a33a', '#c0652c', '#e0c25a', '#8a5a2a'][i % 4]; g.fillRect(rnd(0, w), rnd(0, h), 3, 2); }
}, [80, 400]);
const gravel = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#9c8e74'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${rnd(90, 190) | 0},${rnd(80, 170) | 0},${rnd(60, 140) | 0},.6)`; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); } });
// лента вдоль трассы: ширина от -a до b относительно центра
function ribbon(a, b, y, mat, vRep) {
  const N = 600, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) { const s = i / N * LEN, c = cx(s); pos.push(c + a, y, -s, c + b, y, -s); uv.push(0, s / vRep, 1, s / vRep); if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m); return m;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, LEN + 200), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, -LEN / 2); ground.receiveShadow = true; scene.add(ground);
ribbon(-HALF, HALF, 0.01, new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.85 }), 14.4);
const gm = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1 }); gravel.repeat.set(1, 1);
ribbon(-HALF - 2.4, -HALF, 0.005, gm, 3); ribbon(HALF, HALF + 2.4, 0.005, gm, 3);

// лес: стволы, лиственные кроны (несколько сфер), ели конусами — всё instancing, один вызов на тип
const dummy = new THREE.Object3D();
function inst(geo, mat, n, place) { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = true; m.receiveShadow = true; const col = new THREE.Color(); for (let i = 0; i < n; i++) { place(dummy, col, i); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, col); } scene.add(m); return m; }
const trees = []; for (let s = 0; s < LEN; s += 2.2) for (const side of [-1, 1]) { if (Math.random() < 0.35) continue; const d = HALF + 4 + Math.random() * 40; if (Math.random() < 0.3 && d < 12) continue; trees.push({ x: cx(s) + side * d + rnd(-1, 1), z: -s, h: rnd(6, 11), con: Math.random() < 0.35 }); }
const dec = trees.filter(t => !t.con), con = trees.filter(t => t.con);
const autumn = [0xd29a2c, 0xc4562a, 0xe1bf3c, 0x9a3a22, 0x7d8a2e];
inst(new THREE.CylinderGeometry(0.15, 0.25, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5a4128, roughness: 1 }), trees.length, (o, c, i) => { const t = trees[i]; o.position.set(t.x, t.h * 0.3, t.z); o.scale.set(1, t.h * 0.6, 1); o.rotation.set(0, 0, 0); c.set(0x5a4128); });
const crownGeo = new THREE.IcosahedronGeometry(1, 1);
for (let k = 0; k < 3; k++) inst(crownGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), dec.length, (o, c, i) => { const t = dec[i], r = t.h * 0.22; o.position.set(t.x + Math.sin(i * 3 + k * 2) * r * 0.5, t.h * (0.62 + k * 0.12), t.z + Math.cos(i * 5 + k) * r * 0.5); o.scale.setScalar(r * (1 - k * 0.18)); o.rotation.set(i, k, 0); c.set(autumn[(i + k) % autumn.length]).offsetHSL(0, 0, (k - 1) * 0.04); });
for (let k = 0; k < 3; k++) inst(new THREE.ConeGeometry(1, 1, 8), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), con.length, (o, c, i) => { const t = con[i]; o.position.set(t.x, t.h * (0.35 + k * 0.22), t.z); o.scale.set(t.h * (0.3 - k * 0.07), t.h * 0.45, t.h * (0.3 - k * 0.07)); o.rotation.set(0, i, 0); c.set(0x2a4a30).offsetHSL(0, 0, k * 0.03); });
// посёлок: дома с двускатной крышей и окнами
const wallTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e8e0d0'; g.fillRect(0, 0, w, h); g.fillStyle = '#2e3d4f'; for (let y = 30; y < h; y += 80) for (let x = 24; x < w; x += 70) g.fillRect(x, y, 30, 40); });
for (let s = 380; s < 620; s += 26) for (const side of [-1, 1]) { const d = HALF + 10 + rnd(0, 8), x = cx(s) + side * d, w = rnd(7, 10), dd = rnd(8, 11), h = rnd(3.5, 6);
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 })); b.position.set(x, h / 2, -s); b.castShadow = b.receiveShadow = true; scene.add(b);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, w * 0.72, 2.4, 4, 1), new THREE.MeshStandardMaterial({ color: [0x8a3a2a, 0x4a5a6a, 0x6a4a2a][Math.floor(rnd(0, 3))], roughness: 0.8, flatShading: true })); roof.position.set(x, h + 1.2, -s); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, dd / w); roof.castShadow = true; scene.add(roof); }

// машины: модель из Blender (glTF + Draco), своя и трафик — клоны с отдельной краской
const draco = new DRACOLoader().setDecoderPath('draco/');
const loader = new GLTFLoader().setDRACOLoader(draco);
const COLORS = [0x3c4048, 0xb7bcc2, 0x8d1d22, 0x1e3f7a, 0xe6e6e0, 0x2e4a32, 0x101010];
let me = null, myPaint = null; const traffic = [];
function makeCar(src, color) {
  const g = src.clone(true); let paint = null;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material && o.material.name === 'paint') { if (!paint) { paint = o.material.clone(); paint.color.set(color); paint.metalness = 0.55; paint.roughness = 0.32; paint.envMap = envTex; paint.envMapIntensity = 0.55; } o.material = paint; } } });
  const wheels = []; g.traverse(o => { if (o.userData.wheel) wheels.push({ node: o, spin: o.children[0], ...o.userData.wheel }); });
  const root = new THREE.Group(); g.rotation.y = Math.PI / 2; root.add(g); scene.add(root);   // нос модели (+x) смотрит вперёд по дороге (−z)
  return { root, body: g, paint, wheels };
}
// машина ДПС: тот же кроссовер, белый, синяя полоса по борту шейдером по высоте, надпись на дверях, мигалка на крыше
const flashers = [];
function textTex(txt, col, w = 256, h = 64) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.font = `bold ${h * 0.78}px Arial`; x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, w / 2, h / 2 + 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const dpsTex = textTex('ДПС', '#1f4fa8');
function makePolice(src) {
  const p = makeCar(src, 0xf2f4f6);
  p.paint.onBeforeCompile = (sh) => {   // полоса: высота кузова 0.66–0.80 м, только на боковинах
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vLn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vLp.y > 0.66 && vLp.y < 0.80 && abs(vLn.z) > 0.45) diffuseColor.rgb = vec3(0.07, 0.22, 0.62);');
  };
  p.paint.customProgramCacheKey = () => 'police';
  for (const sd of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), new THREE.MeshBasicMaterial({ map: dpsTex, transparent: true, depthWrite: false })); m.position.set(0.1, 0.9, sd * 0.968); if (sd < 0) m.rotation.y = Math.PI; p.body.add(m); }
  const bar = new THREE.Group(); bar.position.set(-0.15, 1.6, 0); p.body.add(bar);
  bar.add(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.07, 1.05, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.5 })));
  const red = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }), blue = new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1050ff, emissiveIntensity: 0 });
  for (const [z, m] of [[0.27, red], [-0.27, blue]]) { const l = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.08, 0.42, 2, 0.02), m); l.position.set(0, 0.05, z); bar.add(l); }
  flashers.push({ red, blue, ph: Math.random() * 6 }); p.police = true; return p;
}
// фура: кабина, решётка, фары, три оси, полуприцеп с тентом
function makeTruck(color) {
  const g = new THREE.Group(), cab = new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.35, envMap: envTex, envMapIntensity: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 }), glass = new THREE.MeshStandardMaterial({ color: 0x0c1218, metalness: 0.2, roughness: 0.05, envMap: envTex, envMapIntensity: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, metalness: 1, roughness: 0.2, envMap: envTex }), lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0.8 });
  const tent = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.85 }), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new RoundedBoxGeometry(2.2, 2.6, 2.45, 3, 0.18), cab, 5.2, 2.0, 0);                    // кабина
  add(new RoundedBoxGeometry(1.0, 0.7, 2.3, 2, 0.15), cab, 5.0, 3.55, 0);                    // спойлер-обтекатель над кабиной
  add(new THREE.BoxGeometry(0.05, 1.0, 2.2), glass, 6.31, 2.55, 0);                          // лобовое
  for (const z of [1.23, -1.23]) add(new THREE.BoxGeometry(1.2, 0.8, 0.04), glass, 5.4, 2.55, z);   // боковые окна
  add(new THREE.BoxGeometry(0.06, 0.9, 1.6), dark, 6.31, 1.35, 0);                           // решётка
  for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.07, 0.04, 1.58), chrome, 6.33, 1.0 + i * 0.18, 0);
  add(new THREE.BoxGeometry(0.3, 0.35, 2.5), dark, 6.2, 0.62, 0);                            // бампер
  for (const z of [0.95, -0.95]) add(new THREE.BoxGeometry(0.06, 0.16, 0.36), lamp, 6.36, 0.86, z);
  add(new THREE.BoxGeometry(6.0, 0.25, 1.0), dark, 4.0, 0.75, 0);                            // рама тягача
  add(new RoundedBoxGeometry(12.6, 3.0, 2.5, 2, 0.06), tent, -2.6, 2.55, 0);                 // полуприцеп
  add(new THREE.BoxGeometry(12.6, 0.3, 2.5), dark, -2.6, 0.95, 0);
  const wheel = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 24); wheel.rotateX(Math.PI / 2);
  for (const x of [5.4, 3.2, 2.1, -5.4, -6.7, -8.0]) for (const z of [1.05, -1.05]) add(wheel, dark, x, 0.52, z);
  for (const z of [1.15, -1.15]) add(new THREE.BoxGeometry(0.04, 0.12, 0.25), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1810, emissiveIntensity: 0.7 }), -8.92, 1.0, z);
  const root = new THREE.Group(); g.rotation.y = Math.PI / 2; root.add(g); scene.add(root); return { root, body: g, truck: true };
}
// колесо катится без проскальзывания: угол = путь / радиус; вперёд по +x модели — поворот вокруг оси колеса (z) в минус
function spinWheels(c, v, steer, dt) { for (const w of c.wheels) { w.spin.rotation.z -= v / w.r * dt; if (w.steer) w.node.rotation.y = -steer; } }
const car = { s: 20, x: 1.8, yaw: 0, v: 0, steer: 0 };   // x — смещение от центра дороги, yaw — угол к направлению дороги
const INP = {}; let camLevel = 1; const CAMS = [{ d: 8, h: 12 }, { d: 11, h: 18 }, { d: 15, h: 26 }];   // три высоты камеры
addEventListener('keydown', e => { const k = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }[e.code]; if (k) INP[k] = true; if (e.code === 'KeyC') camLevel = (camLevel + 1) % 3; if (e.code === 'KeyX') hit(); });
addEventListener('keyup', e => { const k = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }[e.code]; if (k) INP[k] = false; });
document.querySelectorAll('.b').forEach(el => { const k = el.dataset.k; el.onpointerdown = e => { e.preventDefault(); INP[k] = true; el.classList.add('on'); el.setPointerCapture(e.pointerId); }; el.onpointerup = el.onpointercancel = () => { INP[k] = false; el.classList.remove('on'); }; });
document.getElementById('camBtn').onclick = () => { if (orb.on) orb.on = false; else camLevel = (camLevel + 1) % 3; };
// облёт машины: свайп крутит камеру вокруг машины, щипок или колесо приближают, двойной тап возвращает камеру погони
const DMIN = 5.4;   // ближе камера влезает в кузов: полудлина машины 2.4 м плюс запас под угол обзора
const orb = { on: false, yaw: 0, pitch: 0.9, dist: 14, vy: 0, vp: 0 }; const ptrs = new Map(); let pinch0 = 0, dist0 = 14, lastTap = 0;
function orbStart() { if (orb.on) return; const C = CAMS[camLevel]; orb.on = true; orb.yaw = 0; orb.pitch = Math.atan2(C.h, C.d); orb.dist = Math.hypot(C.h, C.d); }
cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (_) {} ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) { const t = e.timeStamp; if (t - lastTap < 350) { orb.on = false; orb.vy = orb.vp = 0; } lastTap = t; }
  if (ptrs.size === 2) { const [p, q] = [...ptrs.values()]; pinch0 = Math.hypot(p.x - q.x, p.y - q.y); orbStart(); dist0 = orb.dist; } });
cv.addEventListener('pointermove', e => { const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 1) { if (!orb.on && Math.hypot(dx, dy) < 2) return; orbStart(); const k = 4 / Math.min(innerWidth, innerHeight);
    orb.vy = -dx * k; orb.vp = dy * k; orb.yaw += orb.vy; orb.pitch = Math.max(0.06, Math.min(1.5, orb.pitch + orb.vp)); }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) orb.dist = Math.max(DMIN, Math.min(40, dist0 * pinch0 / d)); } });
const ptrUp = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; };
cv.addEventListener('pointerup', ptrUp); cv.addEventListener('pointercancel', ptrUp);
cv.addEventListener('wheel', e => { e.preventDefault(); orbStart(); orb.dist = Math.max(DMIN, Math.min(40, orb.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
document.getElementById('qBtn').onclick = (e) => { quality = 1 - quality; setDPR(); resize(); e.target.textContent = quality ? 'HD' : 'SD'; };
document.getElementById('hitBtn').onclick = () => hit();
// смятие: вершины переда сдвигаются назад и вниз по силе удара — настоящая деформация модели, а не картинка
let crush = 0;
function hit() { if (!me) return; crush = Math.min(1, crush + 0.35);
  me.body.traverse(o => { if (!o.isMesh) return; const g = o.geometry; if (!g.userData.orig) { o.geometry = g.clone(); o.geometry.userData.orig = o.geometry.attributes.position.array.slice(); }
    const geo = o.geometry, p = geo.attributes.position, orig = geo.userData.orig; o.updateWorldMatrix(true, false); const m = o.matrix;
    const v = new THREE.Vector3(), w = new THREE.Vector3(), inv = new THREE.Matrix4().copy(m).invert();
    for (let i = 0; i < p.count; i++) { v.set(orig[i * 3], orig[i * 3 + 1], orig[i * 3 + 2]); w.copy(v).applyMatrix4(m); const d = w.x - 1.3;
      if (d > 0) { const k = Math.min(1, d / 1.1); w.x -= crush * 0.6 * Math.pow(k, 1.3); w.y += crush * (0.07 * Math.sin(k * Math.PI) - (w.y > 0.6 ? 0.05 * k : 0)); w.z *= 1 - crush * 0.06 * k; }
      v.copy(w).applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); }
    p.needsUpdate = true; geo.computeVertexNormals(); }); }
const glbBuf = Uint8Array.from(atob(CAR_GLB), c => c.charCodeAt(0)).buffer;   // модель вшита в скрипт: хостинг артефактов не отдаёт .glb
loader.parse(glbBuf, '', (gltf) => {
  const raw = gltf.scene; raw.updateMatrixWorld(true); const byMat = new Map();
  const prep = (o) => { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
  // колёса: центры по шинам; детали у колеса (шина, диск, спицы, гайки) крутятся, суппорт только поворачивается с колесом
  const WH = []; raw.traverse(o => { if (o.isMesh && o.material.name === 'tire') { const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()); WH.push({ c, r: (b.max.y - b.min.y) / 2, front: c.x > 0, parts: new Map(), cal: new Map() }); } });
  const NOT_WHEEL = new Set(['paint', 'trim', 'gap', 'glossb', 'glass']);
  const wheelOf = (o) => { if (NOT_WHEEL.has(o.material.name)) return null; const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    return WH.find(w => Math.hypot(c.x - w.c.x, c.y - w.c.y) < w.r * 1.05 && Math.abs(c.z - w.c.z) < 0.3) || null; };
  const put = (map, o, g) => { const k = o.material.name; if (!map.has(k)) map.set(k, { m: o.material, gs: [] }); map.get(k).gs.push(g); };
  raw.traverse(o => { if (!o.isMesh) return; const w = wheelOf(o), g = prep(o); if (!w) { put(byMat, o, g); return; } g.translate(-w.c.x, -w.c.y, -w.c.z); put(o.material.name === 'caliper' ? w.cal : w.parts, o, g); });
  const src = new THREE.Group(); for (const [k, { m, gs }] of byMat) { const mg = mergeGeometries(gs, false); if (!mg) continue; const mesh = new THREE.Mesh(mg, m); src.add(mesh); }
  // передние колёса — по узлу на колесо (поворот + вращение), задние склеены в один узел на общей оси
  const meshes = (map, shift) => [...map.values()].map(({ m, gs }) => { const mg = mergeGeometries(gs.map(g => shift ? g.clone().translate(shift.x, shift.y, shift.z) : g), false); return new THREE.Mesh(mg, m); });
  const rear = WH.filter(w => !w.front), axleC = rear.reduce((a, w) => a.add(w.c), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, rear.length));
  for (const w of WH.filter(w => w.front)) { const steer = new THREE.Group(), spin = new THREE.Group(); steer.position.copy(w.c); steer.add(spin); meshes(w.parts).forEach(m => spin.add(m)); meshes(w.cal).forEach(m => steer.add(m)); steer.userData.wheel = { steer: true, r: w.r }; src.add(steer); }
  if (rear.length) { const hold = new THREE.Group(), spin = new THREE.Group(); hold.position.copy(axleC); hold.add(spin);
    const merged = new Map(), cal = new Map(); for (const w of rear) { const d = w.c.clone().sub(axleC); for (const [k, v] of w.parts) { if (!merged.has(k)) merged.set(k, { m: v.m, gs: [] }); merged.get(k).gs.push(...v.gs.map(g => g.clone().translate(d.x, d.y, d.z))); } for (const [k, v] of w.cal) { if (!cal.has(k)) cal.set(k, { m: v.m, gs: [] }); cal.get(k).gs.push(...v.gs.map(g => g.clone().translate(d.x, d.y, d.z))); } }
    meshes(merged).forEach(m => spin.add(m)); meshes(cal).forEach(m => hold.add(m)); hold.userData.wheel = { steer: false, r: rear[0].r }; src.add(hold); }
  window.__wheels = WH.length;
  src.traverse(o => { if (o.isMesh) { o.material.envMap = envTex; o.material.envMapIntensity = o.material.name === 'glass' ? 0.9 : 0.6; o.material.needsUpdate = true;
    const n = o.material.name; if (n === 'tail') { o.material.color.setRGB(0.35, 0.01, 0.01); o.material.emissive.setRGB(1, 0.03, 0.02); o.material.emissiveIntensity = 0.9; } if (n === 'tail_dark') { o.material.color.setRGB(0.12, 0.0, 0.0); o.material.emissive.setRGB(0, 0, 0); } if (n === 'head') { o.material.emissive.setRGB(1, 0.98, 0.94); o.material.emissiveIntensity = 1.2; } } });   // в glTF сила свечения из Blender пересвечивает красный в персиковый;   // отражения только на машинах, сцену не пересвечиваем
  me = makeCar(src, 0xb7bcc2);
  for (let i = 0; i < 14; i++) { const dir = i % 2 ? -1 : 1, t = i === 3 ? makePolice(src) : i === 5 || i === 10 ? makeTruck([0x2b4f8a, 0xb02a24][i % 2]) : makeCar(src, COLORS[1 + (i % (COLORS.length - 1))]); t.dir = dir; t.s = 60 + i * 70; t.lane = dir > 0 ? (i % 4 < 2 ? 1 : 0) : (i % 4 < 2 ? 1 : 0); t.v = dir > 0 ? rnd(14, 19) : rnd(15, 21); traffic.push(t); }
  // пост ДПС у дороги: две машины стоят на обочине с мигалками
  for (const [s, dx, yaw] of [[260, 1, 0.15], [272, 1, -0.1]]) { const p = makePolice(src); p.root.position.set(cx(s) + HALF + 2.6 * dx, 0, -s); p.root.rotation.y = yaw; p.parked = true; }
  document.getElementById('load').style.display = 'none';
}, (e) => { document.getElementById('load').textContent = 'Не загрузилась модель: ' + e; });

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w > h ? 34 : 46; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const laneX = (s, dir, lane) => cx(s) + dir * (1.8 + lane * 3.6);
let last = performance.now(), fpsT = 0, fpsN = 0, fps = 0, frameMs = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; const t0 = performance.now();
  // упрощённая езда: разгон, торможение, руль по скорости
  car.v += ((INP.gas ? 6 : 0) - (INP.brake ? 12 : 0) - car.v * 0.03) * dt; car.v = Math.max(0, Math.min(55, car.v));
  car.steer += ((INP.left ? -1 : INP.right ? 1 : 0) * 0.5 - car.steer) * Math.min(1, dt * 6);
  const roadYaw = Math.atan2(cx(car.s + 1) - cx(car.s - 1), 2);
  car.yaw += car.steer * car.v / 2.9 * dt * 0.35; car.yaw *= 1 - dt * 0.4;
  car.s += car.v * Math.cos(car.yaw) * dt; car.x += car.v * Math.sin(car.yaw) * dt; car.x = Math.max(-HALF - 2, Math.min(HALF + 2, car.x)); if (car.s > LEN - 60) { car.s = 20; car.x = 1.8; }
  if (me) { me.root.position.set(cx(car.s) + car.x, 0, -car.s); me.root.rotation.y = -(roadYaw + car.yaw); spinWheels(me, car.v, car.steer * 0.75, dt); }
  for (const f of flashers) { const ph = (now / 1000 * 6 + f.ph) % 2; f.red.emissiveIntensity = ph < 1 ? 2.5 : 0.05; f.blue.emissiveIntensity = ph < 1 ? 0.05 : 2.5; }   // мигалки попеременно
  for (const t of traffic) { if (t.wheels) spinWheels(t, t.v, 0, dt); t.s += t.dir * t.v * dt; if (t.s > LEN - 20) t.s = 30; if (t.s < 20) t.s = LEN - 40; const yaw = Math.atan2(cx(t.s + 1) - cx(t.s - 1), 2); t.root.position.set(laneX(t.s, t.dir, t.lane), 0, -t.s); t.root.rotation.y = -yaw + (t.dir < 0 ? Math.PI : 0); }
  // камера сзади-сверху, три высоты
  if (me && orb.on) { const p = me.root.position; if (!ptrs.size) { orb.yaw += orb.vy; orb.pitch = Math.max(0.06, Math.min(1.5, orb.pitch + orb.vp)); orb.vy *= 0.92; orb.vp *= 0.85; }   // инерция после свайпа
    const a = me.root.rotation.y + orb.yaw, r = orb.dist * Math.cos(orb.pitch);
    camera.position.set(p.x + Math.sin(a) * r, 0.7 + orb.dist * Math.sin(orb.pitch), p.z + Math.cos(a) * r); camera.lookAt(p.x, 0.7, p.z);
    sun.position.set(p.x + 25, 45, p.z + 15); sun.target.position.set(p.x, 0, p.z - 15); }
  else if (me) { const C = CAMS[camLevel], k = Math.min(1, car.v / 40), p = me.root.position; const tx = p.x, tz = p.z - 10 - k * 6;
    camera.position.lerp(new THREE.Vector3(p.x, C.h + k * 3, p.z + C.d + k * 3), Math.min(1, dt * 4)); camera.lookAt(tx, 0, tz);
    sun.position.set(p.x + 25, 45, p.z + 15); sun.target.position.set(p.x, 0, p.z - 15); }
  renderer.render(scene, camera);
  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1; fpsN++; fpsT += dt; if (fpsT > 0.5) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
  document.getElementById('hud').innerHTML = `${Math.round(car.v * 3.6)} км/ч · ${orb.on ? 'облёт · двойной тап — назад' : 'камера ' + (camLevel + 1) + '/3 · свайп крутит машину'}<br>${fps.toFixed(0)} кадр/с · ${frameMs.toFixed(1)} мс · вызовов ${renderer.info.render.calls}`;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.__proto = { orb, me: () => me, flashers, traffic, camY: () => camera.position.y, camDist: () => me ? camera.position.distanceTo(new THREE.Vector3(me.root.position.x, 0.7, me.root.position.z)) : -1,  renderer, scene, car, INP, hit, get fps() { return fps; } };
