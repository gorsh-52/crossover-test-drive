// Сцена игры на three.js (ADR-0004). Логика игры не меняется: физика, трасса, трафик, полиция и панель живут в своих файлах,
// здесь только отрисовка мира. Координаты: three (x, y, z) = (X поперёк, высота, −s вдоль трассы).
// Земля — та же карта, что рисовал Canvas 2D (полотно, разметка, поля, дворы), натянутая текстурой на плоскость двумя плитками:
// ближняя чёткая, дальняя крупная. Объёмное — деревья, дома, знаки, машины — модели сцены.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CAR_GLB } from './carmodel.js';
import { DRACO_WASM, DRACO_JS } from './dracodata.js';
import { variantGeo, BY_KIND } from './lowcars.js';

const GLX = { ok: false, err: null, stats: {}, trkNow: { value: 0 }, scale: Math.min(1, 1600 / Math.max(screen.width, screen.height) / (devicePixelRatio || 1) * 1.6) };
window.GL3D = GLX;
const b64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let renderer, scene, camera, sun, hemi, envTex, glCv, src = null, me = null, pvCar = null;

// ---------- окружение для отражений: голубой верх, светлый горизонт, земля, солнце ----------
function makeEnv() {
  const es = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 32, 16), col = [];
  for (let i = 0; i < geo.attributes.position.count; i++) { const y = geo.attributes.position.getY(i) / 10;
    const c = y > 0 ? new THREE.Color(0xeef4fa).lerp(new THREE.Color(0x5d8fc4), Math.pow(y, 0.6)) : new THREE.Color(0x8f9a86).lerp(new THREE.Color(0x3c4636), Math.min(1, -y * 3)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  es.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunM = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13, 11) })); sunM.position.set(5.5, 7, 3); es.add(sunM);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.45, 1.5), side: THREE.DoubleSide })); strip.position.set(0, 8.5, 0); strip.rotation.x = Math.PI / 2; es.add(strip);
  const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(es, 0.02).texture; pm.dispose(); return t;
}

// ---------- машины: шаблон из модели, копии с краской, колёса, смятие ----------
const paintCache = new Map();
function paintMat(color) {
  const key = String(color); if (paintCache.has(key)) return paintCache.get(key);
  const m = src.userData.paint.clone(); m.color.set(color); m.metalness = 0.55; m.roughness = 0.32; m.envMap = envTex; m.envMapIntensity = 0.55; paintCache.set(key, m); return m;
}
function makeCar(color, own = false) {
  const g = src.clone(true);
  const paint = own ? src.userData.paint.clone() : paintMat(color); if (own) { paint.color.set(color); paint.metalness = 0.55; paint.roughness = 0.32; paint.envMap = envTex; paint.envMapIntensity = 0.55; }
  let tail = null;
  g.traverse(o => { if (!o.isMesh) return; o.userData.me = own; o.castShadow = true; o.receiveShadow = !own;
    if (o.material.name === 'paint') o.material = paint;
    if (own && o.material.name === 'tail') { tail = tail || o.material.clone(); o.material = tail; }
  });
  // своя машина: у каждого материала кузова своя копия с шейдером вмятин (гараж и шаблон модели не задеваются)
  if (own) { const mm = new Map(); g.traverse(o => { if (!o.isMesh || o.parent !== g) return; let m2 = mm.get(o.material);
    if (!m2) { m2 = (o.material === paint || o.material === tail) ? o.material : o.material.clone(); dentPatch(m2); mm.set(o.material, m2); } o.material = m2; }); }
  const wheels = []; g.traverse(o => { if (o.userData.wheel) wheels.push({ node: o, spin: o.children[0], ...o.userData.wheel }); });
  const root = new THREE.Group(); g.rotation.y = Math.PI / 2; root.add(g); scene.add(root);
  return { root, body: g, paint, wheels, tail };
}
// ---------- повреждения своей машины: шейдер гнёт кузов по вмятинам GAME.dents и зонам GAME.zones ----------
// Вмятина — сфера влияния вокруг точки удара: вершины внутри уходят внутрь кузова, с неровностью и мелким смятием;
// в смятых местах нормаль граневая (металл ломается гранями), краска темнее и с царапинами до металла, стекло в трещинах, фары гаснут.
const DENT_N = 16;
const DU = { uDirt: { value: 0 }, uSnow: { value: 0 }, uRearSign: { value: 1 }, uCutA: { value: Array.from({ length: 4 }, () => new THREE.Vector4(9, 9, 9, 0)) }, uCutB: { value: Array.from({ length: 4 }, () => new THREE.Vector4(9, 9, 9, 0)) }, uDC: { value: Array.from({ length: DENT_N }, () => new THREE.Vector4()) }, uDD: { value: Array.from({ length: DENT_N }, () => new THREE.Vector4()) }, uDN: { value: 0 }, uZ: { value: new THREE.Vector4() }, uRoof: { value: 0 } };
const DENT_VH = `uniform vec4 uDC[${DENT_N}]; uniform vec4 uDD[${DENT_N}]; uniform int uDN; uniform vec4 uZ; uniform float uRoof; varying float vDentW; varying vec3 vObj;
float dh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`;
const DENT_VB = `{ vec3 p0 = transformed; vObj = p0; vec3 p = p0; float w = 0.0;
  if (p0.x > 1.3) { float k = min(1.0, (p0.x - 1.3) / 1.1); p.x -= uZ.x * 0.85 * pow(k, 1.3); p.y += uZ.x * (0.06 * sin(k * 3.1416) - (p0.y > 0.6 ? 0.05 * k : 0.0)); w += uZ.x * k * 0.5; }
  if (p0.x < -1.3) { float k = min(1.0, (-p0.x - 1.3) / 1.1); p.x += uZ.y * 0.7 * pow(k, 1.3); w += uZ.y * k * 0.5; }
  if (p0.z < -0.45) { float k = min(1.0, (-p0.z - 0.45) / 0.5); p.z += uZ.z * 0.3 * k; w += uZ.z * k * 0.35; }
  if (p0.z > 0.45) { float k = min(1.0, (p0.z - 0.45) / 0.5); p.z -= uZ.w * 0.3 * k; w += uZ.w * k * 0.35; }
  if (p0.y > 1.15) p.y -= uRoof * 0.3 * min(1.0, (p0.y - 1.15) / 0.45);
  for (int i = 0; i < ${DENT_N}; i++) { if (i >= uDN) break; vec4 c = uDC[i]; vec4 d = uDD[i]; vec3 q = p0 - c.xyz; float dd = dot(q, q) / (c.w * c.w);
    if (dd < 1.0) { float f = 1.0 - dd; f *= f; float n = 0.75 + 0.45 * sin(dot(p0, vec3(9.1, 7.3, 8.7)) + c.w * 31.0) * sin(dot(p0, vec3(-6.1, 11.3, 5.2)));
      p += d.xyz * (d.w * f * n);
      // складки металла поперёк удара: волна по нормали поверхности, на капоте и крыше читается сверху
      #ifndef DENT_GLASS
      p += objectNormal * sin(dot(p0, normalize(d.xyz + vec3(0.0, 0.0, 0.001))) * 15.0 + c.w * 7.0) * 0.1 * d.w * f;
      #endif
      w += f * min(1.0, d.w * 6.0); } }
  float cw = clamp(w, 0.0, 1.0);
  #ifndef DENT_GLASS
  p += (vec3(dh(p0), dh(p0 + 3.1), dh(p0 + 7.7)) - 0.5) * 0.018 * cw;
  #endif
  transformed = p; vDentW = cw; }`;
function dentPatch(m) {
  const kind = m.name === 'paint' ? 'PAINT' : m.name === 'glass' ? 'GLASS' : /head|lens|tail/.test(m.name) ? 'LAMP' : 'BODY';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, DU); if (kind === 'GLASS') sh.vertexShader = '#define DENT_GLASS\n' + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + DENT_VH).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DENT_VB);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDentW; varying vec3 vObj; uniform vec4 uCutA[4]; uniform vec4 uCutB[4]; uniform float uDirt; uniform float uSnow; uniform float uRearSign; float dh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); } float dnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dh(i), dh(i + vec3(1,0,0)), f.x), mix(dh(i + vec3(0,1,0)), dh(i + vec3(1,1,0)), f.x), f.y), mix(mix(dh(i + vec3(0,0,1)), dh(i + vec3(1,0,1)), f.x), mix(dh(i + vec3(0,1,1)), dh(i + vec3(1,1,1)), f.x), f.y), f.z); }')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfor (int i = 0; i < 4; i++) { if (all(greaterThan(vObj, uCutA[i].xyz)) && all(lessThan(vObj, uCutB[i].xyz))) discard; }')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n{ vec3 fdN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, fdN, 0.45 * smoothstep(0.12, 0.55, vDentW))); }');
    if (kind === 'PAINT') f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { float dw = smoothstep(0.05, 0.6, vDentW); diffuseColor.rgb *= 1.0 - 0.3 * dw;
        // царапины — редкие тонкие полосы вдоль кузова, только в глубине вмятины
        float ln = fract(vObj.y * 19.0 + sin(vObj.x * 1.7 + vObj.z * 2.3) * 0.6), scr = smoothstep(0.35, 0.7, vDentW) * step(0.94, ln) * step(0.6, fract(sin(floor(vObj.y * 19.0) * 91.7) * 437.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.59, 0.6), scr * 0.8); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.8, smoothstep(0.1, 0.6, vDentW));')
      // грязь снизу кузова пятнами и матовая, снег на горизонтальных поверхностях сверху (раньше было только в 2D)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 wN = inverseTransformDirection(normal, viewMatrix); float nz = dnoise(vObj * 3.1) * 0.65 + dnoise(vObj * 9.0 + 7.3) * 0.35;   /* плавный шум вместо квадратных клеток (баг 18.12: «пиксельная грязь») */
        float rear = smoothstep(-0.6, 2.0, vObj.z * uRearSign);
        float low = 1.0 - smoothstep(0.35, 1.0, vObj.y), dA = clamp(uDirt * (1.4 * low + 0.2 + 0.9 * rear * (0.4 + low)) - nz * 0.55, 0.0, 1.0) * step(0.001, uDirt);   /* сзади грязи больше: летит из-под колёс */
        float sA = clamp(uSnow * (1.3 * smoothstep(0.55, 0.85, wN.y) * smoothstep(0.9, 1.2, vObj.y) + 0.8 * rear * smoothstep(0.3, 0.8, vObj.y)) * (1.0 - smoothstep(0.1, 0.4, vDentW)) - nz * 0.35, 0.0, 1.0);   /* снег налипает и на корму */
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.25, 0.17), dA * 0.9); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.97), sA);
        roughnessFactor = mix(roughnessFactor, 0.95, max(dA, sA)); metalnessFactor = mix(metalnessFactor, 0.0, max(dA, sA)); }`);
    if (kind === 'GLASS') f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { // закалённое стекло бьётся мелкой мозаикой: ячейки ~4 см разной яркости
        float gm = smoothstep(0.08, 0.3, vDentW); float r = fract(sin(dot(floor(vObj * 25.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45 + 0.4 * r), gm * 0.75); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, smoothstep(0.08, 0.3, vDentW));');
    if (kind === 'LAMP') f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float lb = smoothstep(0.05, 0.2, vDentW); totalEmissiveRadiance *= 1.0 - lb; diffuseColor.rgb *= 1.0 - 0.6 * lb; }');
    sh.fragmentShader = f; };
  m.customProgramCacheKey = () => 'dent' + kind; m.needsUpdate = true; m.userData.dentKind = kind;
}
let dentKey = '';
function updateDents() {
  const D = GAME.dents || [], Z = GAME.zones, key = D.map(d => d.k.toFixed(3)).join(',') + '|' + ['front', 'rear', 'left', 'right', 'roof'].map(k => (Z[k] || 0).toFixed(3)).join(',');
  if (key === dentKey) return; dentKey = key;
  DU.uDN.value = Math.min(DENT_N, D.length);
  D.slice(0, DENT_N).forEach((d, i) => { const n = Math.hypot(d.dx, d.dy, d.dz) || 1;
    DU.uDC.value[i].set(d.x, d.y, d.z, 0.28 + 0.75 * Math.sqrt(d.k));           // радиус: от царапины 0,3 м до смятого угла 1 м
    DU.uDD.value[i].set(d.dx / n, d.dy / n, d.dz / n, Math.min(0.42, 0.03 + d.k * 0.45)); });   // глубина до 42 см
  DU.uZ.value.set(Z.front || 0, Z.rear || 0, Z.left || 0, Z.right || 0); DU.uRoof.value = Z.roof || 0;
}
// ---------- отлетающие детали ----------
// Деталь — настоящие треугольники кузова из её области: они вырезаются из машины (у своей — шейдер не рисует область,
// у трафика — треугольники удаляются из сетки) и летят отдельным телом: кувыркаются, падают, отскакивают и лежат на дороге.
const PART_BOX = { bumperF: [[1.98, 0.05, -1.1], [2.7, 0.8, 1.1]], bumperR: [[-2.7, 0.05, -1.1], [-2.05, 0.83, 1.1]], mirrorL: [[0.25, 0.92, -1.35], [1.55, 1.38, -1.0]], mirrorR: [[0.25, 0.92, 1.0], [1.55, 1.38, 1.35]] };
const PARTS3 = []; let ownCut = {}, beams = null;
function launchPart(group, body, cLocal, out, carVel) {
  body.updateMatrixWorld(true); const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); body.matrixWorld.decompose(pos, q, sc);
  group.position.copy(body.localToWorld(cLocal.clone())); group.quaternion.copy(q); group.scale.copy(sc); scene.add(group);
  const o = out.clone().applyQuaternion(q).setY(0).normalize();
  const v = carVel.clone().multiplyScalar(0.75).addScaledVector(o, 2.5 + Math.random() * 2.5); v.y = 2 + Math.random() * 2.5;
  PARTS3.push({ g: group, v, w: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 9), rest: false });
  GLX.stats.parts = (GLX.stats.parts || 0) + 1;
}
function stepParts(dt) {
  const dq = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = PARTS3.length - 1; i >= 0; i--) { const p = PARTS3[i];
    if (Math.abs(-p.g.position.z - car.x) > 220) { scene.remove(p.g); PARTS3.splice(i, 1); continue; }
    if (p.rest) continue;
    p.v.y -= 9.8 * dt; p.g.position.addScaledVector(p.v, dt); e.set(p.w.x * dt, p.w.y * dt, p.w.z * dt); dq.setFromEuler(e); p.g.quaternion.multiply(dq);
    if (p.g.position.y < 0.1) { p.g.position.y = 0.1; if (p.v.y < 0) p.v.y = -p.v.y * 0.28; p.v.x *= 0.62; p.v.z *= 0.62; p.w.multiplyScalar(0.55);
      if (p.v.length() < 0.5) { p.rest = true; p.g.position.y = 0.06; } } }
}
// треугольники сетки, центр которых в коробке (в координатах кузова), — в отдельную геометрию
function cutTris(geo, M, a, b, keepOut) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, names = Object.keys(g.attributes).filter(n => n !== 'normal'), inn = {}, rest = {};
  names.forEach(n => { inn[n] = []; rest[n] = []; }); const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) { c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(P, i + k).applyMatrix4(M)); c.multiplyScalar(1 / 3);
    const isIn = c.x > a[0] && c.x < b[0] && c.y > a[1] && c.y < b[1] && c.z > a[2] && c.z < b[2], dst = isIn ? inn : rest;
    for (const n of names) { const A = g.attributes[n], sz = A.itemSize; for (let k = 0; k < 3; k++) for (let j = 0; j < sz; j++) dst[n].push(A.array[(i + k) * sz + j]); } }
  const mk = (src) => { const ng = new THREE.BufferGeometry(); for (const n of names) ng.setAttribute(n, new THREE.Float32BufferAttribute(src[n], g.attributes[n].itemSize)); ng.computeVertexNormals(); return ng; };
  return { part: inn.position.length ? mk(inn) : null, rest: keepOut ? mk(rest) : null, n: inn.position.length / 9 };
}
function detachOwn(key) {
  const box = PART_BOX[key]; if (!box || ownCut[key]) return; ownCut[key] = true;
  const grp = new THREE.Group(), ctr = new THREE.Vector3(), M = new THREE.Matrix4(); let tris = 0; const geos = [];
  me.body.traverse(o => { if (!o.isMesh || o.parent !== me.body || !o.material.userData.dentKind) return; o.updateMatrix(); M.copy(o.matrix);
    const r = cutTris(o.geometry, M, box[0], box[1], false); if (!r.part) return; r.part.applyMatrix4(M); tris += r.n; geos.push([r.part, o.material]); });
  if (!tris) return;
  const bb = new THREE.Box3(); geos.forEach(([g]) => { g.computeBoundingBox(); bb.union(g.boundingBox); }); bb.getCenter(ctr);
  for (const [g, m] of geos) { g.translate(-ctr.x, -ctr.y, -ctr.z); const pm = m.clone(); pm.onBeforeCompile = () => {}; const mesh = new THREE.Mesh(g, pm); mesh.castShadow = true; grp.add(mesh); }
  const i = Object.keys(PART_BOX).indexOf(key); DU.uCutA.value[i].set(box[0][0], box[0][1], box[0][2], 1); DU.uCutB.value[i].set(box[1][0], box[1][1], box[1][2], 1);
  if (key.startsWith('bumper')) { if (!beams) { beams = {}; for (const [k, x] of [['bumperF', 2.0], ['bumperR', -2.05]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 1.25), new THREE.MeshStandardMaterial({ color: 0x55595e, metalness: 0.6, roughness: 0.5 })); /* балка — серый металл, не чёрная палка */ b.position.set(x, 0.5, 0); b.visible = false; me.body.add(b); beams[k] = b; } } beams[key].visible = true; }
  const fw = new THREE.Vector3(Math.sin(LAT.psi) * car.vx, 0, -Math.cos(LAT.psi) * car.vx);
  launchPart(grp, me.body, ctr, ctr.clone().setY(0).normalize(), fw); grp.userData.own = true;
}
function updateOwnParts() {
  const P = GAME.parts || {};
  if (Object.keys(ownCut).length && !Object.keys(P).length) {   // новый заезд: машина снова целая
    ownCut = {}; DU.uCutA.value.forEach(v => v.set(9, 9, 9, 0)); DU.uCutB.value.forEach(v => v.set(9, 9, 9, 0)); if (beams) Object.values(beams).forEach(b => (b.visible = false));
    for (let i = PARTS3.length - 1; i >= 0; i--) if (PARTS3[i].g.userData.own) { scene.remove(PARTS3[i].g); PARTS3.splice(i, 1); } }
  for (const k of Object.keys(P)) if (!ownCut[k]) detachOwn(k);
}
// трафик: бампер отрывается, когда перед или зад смят больше чем наполовину
function detachTraffic(t, v, zone) {
  v.cut = v.cut || {}; if (v.cut[zone] || !v.dmgMeshes || !v.bbox) return; v.cut[zone] = true;
  const bb = v.bbox, h = bb.max.y - bb.min.y, a = zone === 'front' ? [bb.max.x - 0.38, bb.min.y + 0.12 * h, -9] : [-9, bb.min.y + 0.12 * h, -9], b = zone === 'front' ? [9, bb.min.y + 0.42 * h, 9] : [bb.min.x + 0.38, bb.min.y + 0.42 * h, 9];
  const grp = new THREE.Group(), ctr = new THREE.Vector3(), geos = [];
  for (const D of v.dmgMeshes) { const r = cutTris(D.o.geometry, D.M, a, b, true); if (!r.part) continue; r.part.applyMatrix4(D.M); geos.push([r.part, D.o.material]);
    // в машине остаются только треугольники вне области, базовые массивы для вмятин обновляются вместе с сеткой
    const g = r.rest; g.applyMatrix4(new THREE.Matrix4()); D.o.geometry = g; D.base = g.attributes.position.array.slice(); D.col = g.attributes.color && g.attributes.color.array.slice(); D.glow = g.attributes.aGlow && g.attributes.aGlow.array.slice();
    const nb = g.attributes.normal.array.slice(), nm = new THREE.Matrix3().getNormalMatrix(D.M), nv = new THREE.Vector3(); for (let i = 0; i < nb.length; i += 3) { nv.set(nb[i], nb[i + 1], nb[i + 2]).applyMatrix3(nm).normalize(); nb[i] = nv.x; nb[i + 1] = nv.y; nb[i + 2] = nv.z; } D.nrm = nb; }
  if (!geos.length) return;
  const B3 = new THREE.Box3(); geos.forEach(([g]) => { g.computeBoundingBox(); B3.union(g.boundingBox); }); B3.getCenter(ctr);
  for (const [g, m] of geos) { g.translate(-ctr.x, -ctr.y, -ctr.z); const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; grp.add(mesh); }
  if (!v.beam) { v.beam = {}; } const beam = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, (bb.max.z - bb.min.z) * 0.65), new THREE.MeshStandardMaterial({ color: 0x55595e, metalness: 0.6, roughness: 0.5 })); beam.position.set(zone === 'front' ? bb.max.x - 0.3 : bb.min.x + 0.3, bb.min.y + 0.3 * h, 0); v.body.add(beam);
  const y = tYaw(t), vel = new THREE.Vector3(Math.sin(y) * (t.vNow || 0) * (t.dir || 1), 0, -Math.cos(y) * (t.vNow || 0) * (t.dir || 1));
  launchPart(grp, v.body, ctr, new THREE.Vector3(zone === 'front' ? 1 : -1, 0, 0), vel);
}
function spinWheels(c, v, steer, dt) { for (const w of c.wheels) { w.spin.rotation.z -= v / w.r * dt; if (w.steer) w.node.rotation.y = -steer; } }
// ДПС: белая, синяя полоса по борту шейдером по высоте, надпись на дверях, мигалка
const flashers = [];
function textTex(txt, col, w = 256, h = 64, bg = null) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } x.font = `bold ${h * 0.62}px Arial`; x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, w / 2, h / 2 + 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
let dpsTex = null, policePaint = null;
// легковые трафика: свои силуэты (lowcars.js), краска по цвету, колёса крутятся
let wheelMat = null;
// кузов одной сеткой: части красятся цветом вершин, фары и фонари светятся по атрибуту aGlow; так одна машина — 1 вызов кузова + 4 колеса
let lowMat = null; const lowGeoCache = new Map();
function lowCarMat() {
  if (lowMat) return lowMat;
  lowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25, envMap: envTex, envMapIntensity: 0.4 });
  lowMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = max(aGlow, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;'); };
  lowMat.customProgramCacheKey = () => 'lowcar'; return lowMat;
}
function lowCarGeo(variant, color) {
  const key = variant + '|' + new THREE.Color(color).getHexString(); let g = lowGeoCache.get(key); if (g) return g;
  const G = variantGeo(variant), parts = [];
  for (const [k, col, glow] of [['paint', new THREE.Color(color), 0], ['glass', new THREE.Color(0x0e151c), -1], ['dark', new THREE.Color(0x15171a), 0], ['chrome', new THREE.Color(0xcfd3d6), 0], ['head', new THREE.Color(0xfff4e0), 0.8], ['tail', new THREE.Color(0xd0201a), 0.7]]) {
    if (!G[k]) continue; const p = (G[k].index ? G[k].toNonIndexed() : G[k].clone()); for (const a of Object.keys(p.attributes)) if (a !== 'position' && a !== 'normal') p.deleteAttribute(a);
    if (!p.attributes.normal) p.computeVertexNormals(); const n = p.attributes.position.count, c = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } p.setAttribute('color', new THREE.BufferAttribute(c, 3)); p.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1)); parts.push(p); }
  g = mergeGeometries(parts, false); g.computeBoundingSphere(); lowGeoCache.set(key, g); return g;
}
// фары трафика ночью: неяркое пятно на асфальте перед машиной (прозрачная плоскость с градиентом), настоящих источников света нет —
// так фары видно, но они не слепят и не нагружают отрисовку
let headPoolMat = null;
function headPool(body, frontX, width) {
  if (!headPoolMat) { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
    // два вытянутых пятна, каждое гаснет до нуля внутри холста: прозрачные края, никакого прямоугольника
    for (const cxp of [44, 84]) { x.save(); x.translate(cxp, 18); x.scale(1, 3.0); const g = x.createRadialGradient(0, 0, 1, 0, 0, 27); g.addColorStop(0, 'rgba(255,240,205,0.85)'); g.addColorStop(0.5, 'rgba(255,236,200,0.3)'); g.addColorStop(1, 'rgba(255,236,200,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 27, 0, 7); x.fill(); x.restore(); }
    x.globalCompositeOperation = 'destination-in'; const m = x.createLinearGradient(0, 2, 0, 24); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = m; x.fillRect(0, 0, 128, 128); x.globalCompositeOperation = 'source-over';
    GLX.headTexCv = c;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    headPoolMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width * 2.6, 12).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), headPoolMat); m.position.set(frontX + 5.2, 0.04, 0); m.renderOrder = 3; m.userData.wheel = true; body.add(m); return m;
}
function makeLowCar(variant, color, paintOverride) {
  if (!paintOverride) {
    const G = variantGeo(variant), g = new THREE.Group(), body = new THREE.Mesh(lowCarGeo(variant, color), lowCarMat()); body.castShadow = true; g.add(body);
    if (!wheelMat) wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
    const wheels = G.wheels.map(([x, z]) => { const w = new THREE.Mesh(G.wheel, wheelMat); w.userData.wheel = true; w.position.set(x, G.V.R, z); g.add(w); return { node: w, spin: w, steer: false, r: G.V.R }; });
    headPool(g, G.V.L / 2, G.V.W);
    g.rotation.y = Math.PI / 2; const root = new THREE.Group(); root.add(g); scene.add(root); return { root, body: g, wheels, V: G.V };
  }
  const G = variantGeo(variant), g = new THREE.Group(), add = (geo, m) => { if (!geo) return null; const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  if (!wheelMat) wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
  add(G.paint, paintOverride || colMat(color)); add(G.glass, M.glass); add(G.dark, M.dark); add(G.chrome, M.chrome); add(G.head, M.lamp); add(G.tail, M.tail);
  const wheels = G.wheels.map(([x, z]) => { const w = new THREE.Mesh(G.wheel, wheelMat); w.position.set(x, G.V.R, z); w.castShadow = true; g.add(w); return { node: w, spin: w, steer: false, r: G.V.R }; });
  headPool(g, G.V.L / 2, G.V.W);
  g.rotation.y = Math.PI / 2; const root = new THREE.Group(); root.add(g); scene.add(root); return { root, body: g, wheels, V: G.V };
}
let policeLowMat = null;
function makePoliceLow() {
  if (!policeLowMat) { policeLowMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, metalness: 0.35, roughness: 0.38, envMap: envTex, envMapIntensity: 0.5 });
    policeLowMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vLn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vLp.y > 0.62 && vLp.y < 0.78 && abs(vLn.z) > 0.45) diffuseColor.rgb = vec3(0.07, 0.22, 0.62);'); };
    policeLowMat.customProgramCacheKey = () => 'policeLow'; if (!dpsTex) dpsTex = textTex('ДПС', '#1f4fa8'); }
  const p = makeLowCar('sedan', 0xffffff, policeLowMat), V = p.V, roofY = Math.max(V.cab[1][1], V.cab[2][1]);
  for (const sd of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), new THREE.MeshBasicMaterial({ map: dpsTex, transparent: true, depthWrite: false })); m.position.set(0.1, 0.86, sd * (V.W / 2 + 0.09)); if (sd < 0) m.rotation.y = Math.PI; p.body.add(m); }
  const bar = new THREE.Group(); bar.position.set(-0.15, roofY + 0.09, 0); p.body.add(bar);
  bar.add(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.07, 1.05, 2, 0.02), M.dark));
  const red = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }), blue = new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1050ff, emissiveIntensity: 0 });
  for (const [z, m] of [[0.27, red], [-0.27, blue]]) { const l = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.08, 0.42, 2, 0.02), m); l.position.set(0, 0.05, z); bar.add(l); }
  p.flash = { red, blue, ph: Math.random() * 6 }; flashers.push(p.flash); p.police = true; return p;
}
// грузовые: фура, автобус, фургон — простые объёмы с окнами, фарами и колёсами
const M = {};
function mats() {
  M.dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x0c1218, metalness: 0.2, roughness: 0.05, envMap: envTex, envMapIntensity: 0.9 });
  M.chrome = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, metalness: 1, roughness: 0.2, envMap: envTex });
  M.lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0.8 });
  M.tail = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1810, emissiveIntensity: 0.7 });
  M.tent = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.85 });
  M.wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 20); M.wheelGeo.rotateX(Math.PI / 2);
}
const colMats = new Map();
function colMat(col) { if (!colMats.has(col)) colMats.set(col, new THREE.MeshStandardMaterial({ color: col, metalness: 0.35, roughness: 0.4, envMap: envTex, envMapIntensity: 0.5 })); return colMats.get(col); }
function makeHeavy(kind, len, wid, hgt, col, col2) {
  const g = new THREE.Group(), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const body = colMat(col);
  if (kind === 'truck') {   // тягач + полуприцеп, длина фуры приходит из трафика
    const cabL = 2.3, trL = len - cabL - 0.4;
    add(new RoundedBoxGeometry(cabL, 2.6, wid, 3, 0.18), body, len / 2 - cabL / 2, 2.0, 0);
    add(new THREE.BoxGeometry(0.05, 1.0, wid - 0.3), M.glass, len / 2 + 0.01, 2.55, 0);
    add(new THREE.BoxGeometry(0.06, 0.9, wid - 0.8), M.dark, len / 2 + 0.01, 1.35, 0);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.07, 0.04, wid - 0.85), M.chrome, len / 2 + 0.03, 1.0 + i * 0.2, 0);
    for (const z of [wid / 2 - 0.35, -wid / 2 + 0.35]) add(new THREE.BoxGeometry(0.06, 0.16, 0.36), M.lamp, len / 2 + 0.04, 0.86, z);
    add(new RoundedBoxGeometry(trL, hgt - 0.9, wid, 2, 0.06), col2 ? colMat(col2) : M.tent, -len / 2 + trL / 2, 0.9 + (hgt - 0.9) / 2, 0);
    for (const x of [len / 2 - 1.0, len / 2 - 3.2, -len / 2 + 2.2, -len / 2 + 1.0]) for (const z of [wid / 2 - 0.4, -wid / 2 + 0.4]) add(M.wheelGeo, M.dark, x, 0.52, z);
  } else {                  // автобус, микроавтобус, фургон
    add(new RoundedBoxGeometry(len, hgt - 0.35, wid, 3, kind === 'bus' ? 0.25 : 0.2), body, 0, 0.35 + (hgt - 0.35) / 2, 0);
    const winY = 0.35 + (hgt - 0.35) * 0.66, winH = (hgt - 0.35) * (kind === 'van' ? 0.3 : 0.36);
    add(new THREE.BoxGeometry(0.05, winH * 1.1, wid - 0.25), M.glass, len / 2 - 0.02, winY, 0);
    if (kind !== 'van') for (const z of [wid / 2 + 0.005, -wid / 2 - 0.005]) add(new THREE.BoxGeometry(len - 1.2, winH, 0.02), M.glass, -0.2, winY, z);
    else for (const z of [wid / 2 + 0.005, -wid / 2 - 0.005]) add(new THREE.BoxGeometry(0.9, winH, 0.02), M.glass, len / 2 - 0.8, winY, z);
    for (const z of [wid / 2 - 0.3, -wid / 2 + 0.3]) { add(new THREE.BoxGeometry(0.05, 0.14, 0.32), M.lamp, len / 2, 0.7, z); add(new THREE.BoxGeometry(0.05, 0.18, 0.22), M.tail, -len / 2, 0.8, z); }
    const wr = kind === 'bus' ? 0.52 : 0.38, wg = kind === 'bus' ? M.wheelGeo : (M.wheelS = M.wheelS || (() => { const q = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 18); q.rotateX(Math.PI / 2); return q; })());
    for (const x of kind === 'bus' ? [len / 2 - 2.2, -len / 2 + 2.6] : [len / 2 - 0.9, -len / 2 + 0.9]) for (const z of [wid / 2 - 0.3, -wid / 2 + 0.3]) add(wg, M.dark, x, wr, z);
  }
  headPool(g, len / 2, wid);
  g.rotation.y = Math.PI / 2; const root = new THREE.Group(); root.add(g); scene.add(root); return { root, body: g, wheels: [] };
}

// ---------- загрузка модели ----------
function loadCar(onReady) {
  const draco = new DRACOLoader().setDecoderPath('embedded/');
  const wasm = b64(DRACO_WASM).buffer;   // декодер вшит в страницу: игра — один файл
  draco._loadLibrary = (url, type) => Promise.resolve(type === 'arraybuffer' ? wasm.slice(0) : DRACO_JS);
  const loader = new GLTFLoader().setDRACOLoader(draco);
  loader.parse(b64(CAR_GLB).buffer, '', (gltf) => {
    const raw = gltf.scene; raw.updateMatrixWorld(true); const byMat = new Map();
    const prep = (o) => { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
    const WH = []; raw.traverse(o => { if (o.isMesh && o.material.name === 'tire') { const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()); WH.push({ c, r: (b.max.y - b.min.y) / 2, front: c.x > 0, parts: new Map(), cal: new Map() }); } });
    const NOT_WHEEL = new Set(['paint', 'trim', 'gap', 'glossb', 'glass']);
    const wheelOf = (o) => { if (NOT_WHEEL.has(o.material.name)) return null; const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); return WH.find(w => Math.hypot(c.x - w.c.x, c.y - w.c.y) < w.r * 1.05 && Math.abs(c.z - w.c.z) < 0.3) || null; };
    const put = (map, o, g) => { const k = o.material.name; if (!map.has(k)) map.set(k, { m: o.material, gs: [] }); map.get(k).gs.push(g); };
    raw.traverse(o => { if (!o.isMesh) return; const w = wheelOf(o), g = prep(o); if (!w) { put(byMat, o, g); return; } g.translate(-w.c.x, -w.c.y, -w.c.z); put(o.material.name === 'caliper' ? w.cal : w.parts, o, g); });
    src = new THREE.Group(); for (const [k, { m, gs }] of byMat) { const mg = mergeGeometries(gs, false); if (!mg) continue; const mesh = new THREE.Mesh(mg, m); src.add(mesh); if (k === 'paint') src.userData.paint = m; }
    const meshes = (map) => [...map.values()].map(({ m, gs }) => new THREE.Mesh(mergeGeometries(gs, false), m));
    const rear = WH.filter(w => !w.front), axleC = rear.reduce((a, w) => a.add(w.c), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, rear.length));
    for (const w of WH.filter(w => w.front)) { const steer = new THREE.Group(), spin = new THREE.Group(); steer.position.copy(w.c); steer.add(spin); meshes(w.parts).forEach(m => spin.add(m)); meshes(w.cal).forEach(m => steer.add(m)); steer.userData.wheel = { steer: true, r: w.r }; src.add(steer); }
    if (rear.length) { const hold = new THREE.Group(), spin = new THREE.Group(); hold.position.copy(axleC); hold.add(spin); const merged = new Map(), cal = new Map();
      for (const w of rear) { const d = w.c.clone().sub(axleC); for (const [mp, out] of [[w.parts, merged], [w.cal, cal]]) for (const [k, v] of mp) { if (!out.has(k)) out.set(k, { m: v.m, gs: [] }); out.get(k).gs.push(...v.gs.map(g => g.clone().translate(d.x, d.y, d.z))); } }
      meshes(merged).forEach(m => spin.add(m)); meshes(cal).forEach(m => hold.add(m)); hold.userData.wheel = { steer: false, r: rear[0].r }; src.add(hold); }
    src.traverse(o => { if (!o.isMesh) return; o.material.envMap = envTex; o.material.envMapIntensity = o.material.name === 'glass' ? 0.9 : 0.6; o.material.needsUpdate = true; const n = o.material.name;
      if (n === 'tail') { o.material.color.setRGB(0.35, 0.01, 0.01); o.material.emissive.setRGB(1, 0.03, 0.02); o.material.emissiveIntensity = 0.6; }
      if (n === 'tail_dark') { o.material.color.setRGB(0.12, 0, 0); o.material.emissive.setRGB(0, 0, 0); }
      if (n === 'head') { o.material.emissive.setRGB(1, 0.98, 0.94); o.material.emissiveIntensity = 1.2; } });
    onReady();
  }, (e) => { GLX.err = 'модель: ' + e; });
}

// ---------- земля: карта Canvas 2D текстурой, две плитки ----------
// ---------- детали покрытия в шейдере земли ----------
// Картинка земли рисуется канвасом (до 12 пикселей на метр), поэтому вблизи асфальт мылится. Шейдер добавляет по мировым координатам:
// зерно асфальта и щебня (две частоты, свет играет на микрорельефе), мокрый асфальт темнее и глаже, лужи-зеркала по крупному шуму,
// в дождь по лужам расходятся круги от капель. Асфальт шейдер узнаёт по цвету: тёмный и почти серый.
const GROUND_U = { uWet: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 } };
const GROUND_GLSL = `
float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
float gfbm(vec2 p) { return 0.6 * gn(p) + 0.3 * gn(p * 2.03 + 7.1) + 0.1 * gn(p * 4.1 + 3.3); }`;
function groundPatch(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GROUND_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uWet; uniform float uRain; uniform float uTime; float gAsph, gGrain, gPud;' + GROUND_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = mx > 0.001 ? (mx - mn) / mx : 0.0, lum = dot(c, vec3(0.299, 0.587, 0.114));
          gAsph = (1.0 - smoothstep(0.1, 0.24, sat)) * smoothstep(0.012, 0.035, lum) * (1.0 - smoothstep(0.22, 0.4, lum));
          vec2 w = vWp.xz; gGrain = (gn(w * 9.0) - 0.5) * 0.5 + (gn(w * 33.0) - 0.5) * 0.5;
          diffuseColor.rgb *= 1.0 + gGrain * (0.08 + 0.14 * gAsph);
          gPud = smoothstep(0.6, 0.68, gfbm(w * 0.16 + 3.7)) * smoothstep(0.35, 0.8, uWet) * (0.35 + 0.65 * gAsph);
          float wetA = uWet * (0.5 + 0.5 * gAsph);
          diffuseColor.rgb *= 1.0 - 0.3 * wetA - 0.3 * gPud; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.97, 0.8 - gGrain * 0.2, gAsph); /* сухой асфальт матовее: под фонарями бликовал белым, освещённая зона начиналась резкой границей */ roughnessFactor = mix(roughnessFactor, 0.3, uWet * (0.5 + 0.5 * gAsph)); roughnessFactor = mix(roughnessFactor, 0.04, gPud);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { vec2 w = vWp.xz; float e = 0.015; vec2 gr = vec2(gn((w + vec2(e, 0.0)) * 33.0) - gn((w - vec2(e, 0.0)) * 33.0), gn((w + vec2(0.0, e)) * 33.0) - gn((w - vec2(0.0, e)) * 33.0));
          vec3 pn = vec3(-gr.x * 0.1 * gAsph * (1.0 - gPud), 1.0, -gr.y * 0.1 * gAsph * (1.0 - gPud));   /* зерно асфальта в нормали слабее: в свете фар искрило белым шумом */
          // круги от капель в лужах: в каждой клетке 0,6 м своё время удара
          if (uRain > 0.01 && gPud > 0.05) { for (int k = 0; k < 2; k++) { vec2 q = w / 0.6 + float(k) * 0.5, ci = floor(q), f = fract(q) - 0.5 - (vec2(gh(ci), gh(ci + 3.1)) - 0.5) * 0.5;
              float ph = fract(uTime * 1.3 + gh(ci + 7.7)), d = length(f), ring = sin((d - ph * 0.5) * 60.0) * smoothstep(0.5, 0.0, abs(d - ph * 0.5) * 6.0) * (1.0 - ph);
              pn.xz += normalize(f + 1e-4) * ring * 0.25 * uRain * gPud; } }
          normal = normalize((viewMatrix * vec4(normalize(pn), 0.0)).xyz); }`);
  };
  mat.customProgramCacheKey = () => 'groundDetail';
}
function makeTile(order) {
  const cv = document.createElement('canvas'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 2 }); groundPatch(mat);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true; mesh.renderOrder = order; scene.add(mesh);
  if (order === 2) mat.transparent = true;   // ближняя с прозрачными краями поверх дальней
  return { cv, tex, mesh, sA: -1e9, sB: -1e9, cX: 0, ppm: 0, track: null, fade: order === 2 };
}
let tileFar, tileNear, baseGround = null;
// насыпь трамплина: та же текстура, что у дороги под ней — из ближней и дальней плиток по мировым координатам (своя заливка читалась плоским прямоугольником)
const RAMP_U = { uNear: { value: null }, uFar: { value: null }, uNA: { value: new THREE.Vector4() }, uFA: { value: new THREE.Vector4() } };
let rampMat = null;
function rampMaterial() {
  if (rampMat) return rampMat;
  rampMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  rampMat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, RAMP_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw; uniform sampler2D uNear; uniform sampler2D uFar; uniform vec4 uNA; uniform vec4 uFA;')
      .replace('#include <map_fragment>', `{ float s = -vRw.z; vec2 un = vec2((vRw.x - uNA.z + uNA.w) / (2.0 * uNA.w), (s - uNA.x) / (uNA.y - uNA.x)), uf = vec2((vRw.x - uFA.z + uFA.w) / (2.0 * uFA.w), (s - uFA.x) / (uFA.y - uFA.x));
        vec4 f = texture2D(uFar, clamp(uf, 0.0, 1.0)); vec4 n = texture2D(uNear, clamp(un, 0.0, 1.0)); float inN = step(0.0, un.x) * step(un.x, 1.0) * step(0.0, un.y) * step(un.y, 1.0);
        diffuseColor.rgb *= mix(f.rgb, n.rgb, n.a * inN); }`); };
  rampMat.customProgramCacheKey = () => 'rampTiles';
  return rampMat;
}
function syncRampTiles() { if (!tileNear || !tileFar) return; RAMP_U.uNear.value = tileNear.tex; RAMP_U.uFar.value = tileFar.tex; RAMP_U.uNA.value.set(tileNear.sA, tileNear.sB, tileNear.cX, tileNear.halfX || 40); RAMP_U.uFA.value.set(tileFar.sA, tileFar.sB, tileFar.cX, tileFar.halfX || 140); }
const GRASS = { 0: '#7d7a3e', 1: '#6e6a44', 2: '#c9d0cc', 3: '#e6ecef', 4: '#4f8a34', 5: '#6e8a3e' };
function drawTile(T, sA, sB, cX, halfX, ppm) {
  const t0 = performance.now(); try { drawTile0(T, sA, sB, cX, halfX, ppm); } finally { const ms = performance.now() - t0; GLX.stats.tileMs = Math.max(GLX.stats.tileMs || 0, Math.round(ms)); } }
function drawTile0(T, sA, sB, cX, halfX, ppm) {
  const W = Math.round(2 * halfX * ppm), H = Math.round((sB - sA) * ppm);
  if (T.cv.width !== W || T.cv.height !== H) { T.cv.width = W; T.cv.height = H; T.tex.dispose(); }
  const c = T.cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0);
  TILT.glGround = true;
  try { drawGround(c, W, H, ppm, sB, 0, cX, 1); drawObjectsFlat(c, W, H, ppm, sB, 0, cX, sA, sB); flatExtras(c, W, H, ppm, sB, 0, cX, sA, sB); }
  finally { TILT.glGround = false; }
  // ближняя плитка растворяется к дальнему и ближнему краю (и по бокам): стык с мутной дальней не виден прямой линией (баг 18.12)
  if (T.fade) { c.globalCompositeOperation = 'destination-in'; const fz = Math.min(H * 0.25, 22 * ppm), fx = Math.min(W * 0.2, 8 * ppm);
    let gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(fz / H, 'rgba(0,0,0,1)'); gr.addColorStop(1 - fz * 0.4 / H, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    gr = c.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(fx / W, 'rgba(0,0,0,1)'); gr.addColorStop(1 - fx / W, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; }
  T.tex.needsUpdate = true; T.sA = sA; T.sB = sB; T.cX = cX; T.ppm = ppm; T.halfX = halfX; T.track = TRACK;
  T.mesh.scale.set(2 * halfX, sB - sA, 1); T.mesh.position.set(cX, 0, -(sA + sB) / 2);
  GLX.stats.tiles = (GLX.stats.tiles || 0) + 1;
}
function updateGround(P) {
  const q = TILT.q || 0;
  // дальняя: от 60 м сзади до 280 м впереди, ±120 м; перестраиваем, когда уехали на 70 м или сменилась трасса
  // мокрый асфальт рисуется в плитке: когда дорога намокла или высохла, плитки перерисовываем сразу
  const wetK = ENV.wet > 0.35 ? 1 : 0; if (wetK !== GLX.wetK || TRK.dirty) { GLX.wetK = wetK; TRK.dirty = 0; tileFar.track = tileNear.track = null; }
  // едем назад по трассе — плитки и лес строятся позади машины, иначе дорога за кормой мутная и пустая
  const back = (LAT.backK || 0) > 0.5, need = (T, behind, ahead, step) => T.track !== TRACK || T.back !== back || (back ? T.sB - car.x > ahead + step || car.x > T.sB - step / 3 : car.x - T.sA > behind + step || car.x < T.sA + step / 3);
  if (need(tileFar, 60, 60, 80) || Math.abs(P.camX - tileFar.cX) > 50) {
    tileFar.back = back; if (back) drawTile(tileFar, car.x - 570, car.x + 60, P.camX, 140, [3.2, 2.9, 2.6][q]); else drawTile(tileFar, car.x - 60, car.x + 570, P.camX, 140, [3.2, 2.9, 2.6][q]); rebuildTrees(); }
  // за плитками до горизонта — трава текущего сезона, иначе на пологой камере край земли виден
  baseGround.position.set(car.x * 0 + LAT.X, -0.03, -car.x - 300); const lk = lookAt(Math.min(TRACK_LEN, car.x + 300)); baseGround.material.color.set(GRASS[lk[lk[2] > 0.5 ? 1 : 0]] || GRASS[0]);
  // ближняя: чёткая, от 25 м сзади до 85 м впереди, ±36 м; перестраиваем каждые 25 м
  if (need(tileNear, 25, 25, 45) || Math.abs(LAT.X - tileNear.cX) > 20) {
    tileNear.back = back; if (back) drawTile(tileNear, car.x - 115, car.x + 25, LAT.X, 40, [12, 10, 8][q]); else drawTile(tileNear, car.x - 25, car.x + 115, LAT.X, 40, [12, 10, 8][q]); }
}

// ---------- деревья: породы и сезоны, instancing ----------
const TREE_MAX = 5000, CHUNK = 40, chunks = new Map();
let TG = null, tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpC = new THREE.Color();
// деревья кусками по 40 м вдоль трассы: каждый кусок — свои instancing-сетки, их отсекает и камера, и тень; тень дают только ближние
function makeTrees() {
  const trunkG = new THREE.CylinderGeometry(0.06, 0.1, 1, 6); trunkG.translate(0, 0.5, 0);
  // крона из трёх долей с неровной поверхностью, снизу темнее: объём без лишних треугольников
  // крона: 4 доли; вблизи икосаэдр с подразбиением (320 треугольников), вдали без него (80)
  const crownOf = (det) => { const lobes = []; for (const [x, y, z, r] of [[0, 0.05, 0, 0.82], [0.42, -0.18, 0.2, 0.58], [-0.36, -0.1, -0.28, 0.62], [0.05, 0.42, -0.1, 0.55]]) { const g = new THREE.IcosahedronGeometry(r * (det ? 1 : 1.06), det); g.translate(x, y, z); lobes.push(g); }
    const cg = mergeGeometries(lobes, false), p = cg.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.1 * Math.sin(p.getX(i) * 9.1 + p.getY(i) * 6.3 + p.getZ(i) * 4.7); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); const sh = 0.62 + 0.38 * clamp((p.getY(i) + 0.8) / 1.5, 0, 1); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh; }
    cg.setAttribute('color', new THREE.BufferAttribute(col, 3)); cg.computeVertexNormals(); return cg; };
  const crownG = crownOf(1), crownLoG = crownOf(0);
  // самые дальние кроны (дальше 260 м и лес за 86 м от дороги): одна доля без подразбиения, 20 треугольников
  const crownLo2 = (() => { const g = new THREE.IcosahedronGeometry(0.95, 0).toNonIndexed(), p = g.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const sh = 0.62 + 0.38 * clamp((p.getY(i) + 0.8) / 1.5, 0, 1); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g; })();
  const coneLo2 = new THREE.ConeGeometry(0.78, 2.3, 5); coneLo2.translate(0, 0.25 + 1.15, 0);
  const cones = []; for (const [r, y0, hgt] of [[0.75, 0.25, 1.0], [0.6, 0.85, 0.9], [0.42, 1.4, 0.8], [0.22, 1.9, 0.55]]) { const c = new THREE.ConeGeometry(r, hgt, 8); c.translate(0, y0 + hgt / 2, 0); cones.push(c); }
  const coneG = mergeGeometries(cones, false);
  const coneLo = []; for (const [r, y0, hgt] of [[0.75, 0.25, 1.2], [0.5, 1.1, 1.0], [0.26, 1.8, 0.7]]) { const c = new THREE.ConeGeometry(r, hgt, 5); c.translate(0, y0 + hgt / 2, 0); coneLo.push(c); }
  const coneLoG = mergeGeometries(coneLo, false);
  // голые ветви: зимой и поздней осенью вместо кроны, иначе голые деревья выглядели как камни
  const br = []; for (let k = 0; k < 7; k++) { const a = k * 2.4, up = 0.55 + (k % 3) * 0.15, c = new THREE.CylinderGeometry(0.012, 0.03, 0.75, 4); c.translate(0, 0.375, 0); c.rotateZ(0.65 - (k % 2) * 0.2); c.rotateY(a); c.translate(0, up, 0); br.push(c); }
  { const top = new THREE.CylinderGeometry(0.01, 0.035, 0.6, 4); top.translate(0, 1.15, 0); br.push(top); }
  const branchG = mergeGeometries(br, false), branchLoG = mergeGeometries(br.filter((_, i) => i % 2 === 0), false);
  const trunkLoG = new THREE.CylinderGeometry(0.06, 0.1, 1, 4); trunkLoG.translate(0, 0.5, 0);
  const mat = (rough, vc) => new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0, flatShading: true, vertexColors: !!vc, colorWrite: false, depthWrite: false });   // только тень: видимое дерево — спрайт
  TG = { trunkG, crownG, coneG, branchG, lo: { trunk: trunkLoG, crown: crownLoG, cone: coneLoG, branch: branchLoG }, lo2: { trunk: trunkLoG, crown: crownLo2, cone: coneLo2, branch: branchLoG }, trunkM: mat(0.9), crownM: mat(0.85, true), coneM: mat(0.85), branchM: mat(0.9) };
}
// цвета крон по виду сезона: 0 осень, 1 поздняя осень, 2 первый снег, 3 зима, 4 лето, 5 весна
// зимой на крышах снег (жалоба 18.12: «зима, а на домах нет снега»): цвет крыши уходит в снежный по сезону у дома, на переходе — частично
const roofCol = (o, base = o.roof) => { const k = sstep((seasonAt(o.s) - 1.35) / 0.3); if (k <= 0) return base; return '#' + new THREE.Color(base).lerp(new THREE.Color(0xeef3f6), 0.85 * k).getHexString(); };
const LEAF = { 0: ['#d9a032', '#c8642a', '#b9452a', '#a8b040', '#e0b84a'], 1: ['#8a6a3a', '#7a5a32', '#6e5a3a'], 2: ['#b8b4a8', '#a89c88'], 3: ['#7a6a5c', '#6a5c50'], 4: ['#5a9a3c', '#4c8a32', '#6aa848', '#3e7a2c'], 5: ['#a8d468', '#94c45a', '#f2e8ec', '#b8dc70'] };
const CONIFER = { 0: '#2f5a36', 1: '#2c5232', 2: '#6a8a7a', 3: '#9fb4b2', 4: '#2e6234', 5: '#346a3a' };
// ---------- деревья-спрайты, как в версии v16 (19.12, Илья: «вот такой лес точно топ, только разрешение поднять») ----------
// Крона каждой породы и сезона рисуется стопкой из 16 срезов (как в 2D-версии), под три угла взгляда, в 112 px вместо 64.
// В сцене дерево — карточка, повёрнутая к камере, с опорой у корня; между углами взгляда плавный переход в шейдере.
// Тени дают прежние угловатые деревья рядом с машиной: их не видно (цвет и глубина не пишутся), но в карту теней они попадают.
const SPR = { S: 128, bins: [0.3, 0.55, 0.8], cw: 0, ch: 0, ab: 0, W: 0, H: 0, tex: null, slot: new Map(), track: null, mat: null, U: null };
function sprDraw(q, x0, y0, t, e) {
  const S = SPR.S, se = Math.sin(e), ce = Math.cos(e), sh = treeShape(t), ax = x0 + SPR.cw / 2, ay = y0 + SPR.ch - SPR.ab, spr = t.spr;
  const tmp = sprDraw.tmp || (sprDraw.tmp = document.createElement('canvas')); tmp.width = tmp.height = S; const tq = tmp.getContext('2d');
  if (sh.z0 > 0.05) { q.strokeStyle = t.type === 1 ? '#d8d2c4' : '#4a3626'; q.lineWidth = Math.max(1.5, S * 0.05); q.lineCap = 'round'; q.beginPath(); q.moveTo(ax, ay); q.lineTo(ax, ay - sh.Hn * 0.8 * ce * S); q.stroke(); }
  const N = 16;
  for (let i = 0; i < N; i++) { const u = i / (N - 1), z = sh.z0 + (sh.Hn - sh.z0) * u, r = Math.max(0.05, sh.prof(u)) * 0.525;
    tq.globalCompositeOperation = 'copy'; tq.drawImage(spr.img, 0, 0, S, S); tq.globalCompositeOperation = 'source-atop'; tq.fillStyle = `rgba(0,0,0,${(1 - u) * 0.45})`; tq.fillRect(0, 0, S, S);
    if (u > 0.7) { tq.fillStyle = `rgba(255,250,220,${(u - 0.7) * 0.25})`; tq.fillRect(0, 0, S, S); }
    const dw = 2 * r * S; q.save(); q.translate(ax, ay - z * ce * S); q.scale(1, se); q.rotate(i * 0.9); q.drawImage(tmp, -dw / 2, -dw / 2, dw, dw); q.restore(); }
}
function sprAtlas() {
  if (SPR.track === TRACK) return; SPR.track = TRACK; ensureEnv();
  const S = SPR.S; SPR.cw = Math.ceil(S * 1.05) + 8; let above = 0, below = 0;
  for (const e of SPR.bins) { const se = Math.sin(e), ce = Math.cos(e); below = Math.max(below, 4 + S * se * 0.52 + S * se * 0.53); above = Math.max(above, S * (2.18 * ce + se * 0.53) + 6); }
  SPR.ab = Math.ceil(below); SPR.ch = Math.ceil(above + below);
  const sis = [...new Set(STG)], combos = []; for (let type = 0; type < 4; type++) for (const si of sis) for (let v = 0; v < 3; v++) for (const kind of (type === 1 || type === 2 ? [1, 2] : [1])) combos.push({ type, si, v, kind });
  const perRow = Math.max(1, Math.floor(4096 / (SPR.cw * 3))), rows = Math.ceil(combos.length / perRow);
  const cv = document.createElement('canvas'); cv.width = SPR.W = perRow * SPR.cw * 3; cv.height = SPR.H = rows * SPR.ch; const q = cv.getContext('2d'); SPR.slot.clear();
  combos.forEach((c, k) => { const col = k % perRow, row = Math.floor(k / perRow), t = { type: c.type, kind: c.kind, spr: TENV.trees[c.type][c.si][c.v] };
    SPR.bins.forEach((e, b) => sprDraw(q, (col * 3 + b) * SPR.cw, row * SPR.ch, t, e));
    SPR.slot.set(c.type + ':' + c.si + ':' + c.v + ':' + c.kind, [col * 3 * SPR.cw / SPR.W, 1 - (row + 1) * SPR.ch / SPR.H]); });
  if (SPR.tex) SPR.tex.dispose(); SPR.tex = new THREE.CanvasTexture(cv); SPR.tex.colorSpace = THREE.SRGBColorSpace; SPR.tex.anisotropy = 4;
  if (SPR.mat) { SPR.mat.map = SPR.tex; SPR.soft.map = SPR.tex; SPR.soft.needsUpdate = true; SPR.U.uCell.value.set(SPR.cw / SPR.W, SPR.ch / SPR.H); SPR.U.uPx.value.set(SPR.cw, SPR.ch); SPR.U.uAb.value = SPR.ab; SPR.mat.needsUpdate = true; }
  GLX.stats.sprAtlas = SPR.W + '×' + SPR.H;
}
function sprMaterial() {
  if (SPR.mat) return SPR.mat;
  SPR.U = { uCell: { value: new THREE.Vector2(SPR.cw / SPR.W, SPR.ch / SPR.H) }, uPx: { value: new THREE.Vector2(SPR.cw, SPR.ch) }, uAb: { value: SPR.ab }, uBins: { value: new THREE.Vector2(SPR.bins[0], SPR.bins[1] - SPR.bins[0]) } };
  const m = new THREE.MeshBasicMaterial({ map: SPR.tex, alphaTest: 0.42, side: THREE.DoubleSide, fog: true });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, SPR.U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBase; attribute float aSz; attribute vec2 aUV; uniform vec2 uCell; uniform vec2 uPx; uniform float uAb; uniform vec2 uBins; varying vec2 vS0; varying vec2 vS1; varying float vSw; varying float vFade;')
      .replace('#include <project_vertex>', `vec4 mvPosition = viewMatrix * vec4(aBase, 1.0);
        mvPosition.xy += vec2(position.x * uPx.x, (position.y + 0.5) * uPx.y - uAb) * aSz;
        gl_Position = projectionMatrix * mvPosition;
        float hN = aSz * uPx.y * projectionMatrix[1][1] / max(1.0, -mvPosition.z); vFade = clamp((2.6 - hN) / 0.6, 0.0, 1.0);   // тает только дерево, влезшее в камеру (выше экрана); раньше таял лес при подъезде — Илье не понравилось 19.12
        float el = atan(cameraPosition.y - aBase.y, length(cameraPosition.xz - aBase.xz)), fb = clamp((el - uBins.x) / uBins.y, 0.0, 2.0), b0 = min(floor(fb), 1.0);
        vSw = fb - b0; vec2 cu = vec2(position.x + 0.5, position.y + 0.5);
        vS0 = aUV + vec2((b0 + cu.x) * uCell.x, cu.y * uCell.y); vS1 = aUV + vec2((b0 + 1.0 + cu.x) * uCell.x, cu.y * uCell.y);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS0; varying vec2 vS1; varying float vSw; varying float vFade; uniform float uSoft;')
      .replace('#include <map_fragment>', 'diffuseColor *= mix(texture2D(map, vS0), texture2D(map, vS1), vSw); diffuseColor.a *= vFade; if (uSoft > 0.5 ? (diffuseColor.a >= 0.6 || diffuseColor.a < 0.02) : diffuseColor.a < 0.6) discard;'); };
  m.customProgramCacheKey = () => 'sprTrees';
  // второй проход — мягкие края кроны полупрозрачными: с одним жёстким порогом края были рваными, с серой бахромой (скрин Ильи 19.12)
  SPR.soft = m.clone(); SPR.soft.alphaTest = 0; SPR.soft.transparent = true; SPR.soft.depthWrite = false; SPR.soft.onBeforeCompile = (sh) => { m.onBeforeCompile(sh); sh.uniforms.uSoft = { value: 1 }; }; SPR.soft.customProgramCacheKey = () => 'sprTreesSoft';
  m.alphaTest = 0; const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.uniforms.uSoft = { value: 0 }; };
  return (SPR.mat = m);
}
function sprMesh(list) {
  const n = list.length; if (!n) return null; const base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const aB = new Float32Array(n * 3), aS = new Float32Array(n), aU = new Float32Array(n * 2); let x0 = 1e9, x1 = -1e9, s0 = 1e9, s1 = -1e9;
  list.forEach((t, i) => { const v = Math.max(0, TENV.trees[t.type][t.si].indexOf(t.spr)), sl = SPR.slot.get(t.type + ':' + t.si + ':' + v + ':' + (t.kind === 2 ? 2 : 1)) || [0, 0];
    aB.set([t.X, 0, -t.s], i * 3); aS[i] = t.size * 1.1 * 1.2 / SPR.S;   /* крупнее на 20%: в v16 деревья читались выше машины */ aU.set(sl, i * 2); x0 = Math.min(x0, t.X); x1 = Math.max(x1, t.X); s0 = Math.min(s0, t.s); s1 = Math.max(s1, t.s); });
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(aB, 3)); g.setAttribute('aSz', new THREE.InstancedBufferAttribute(aS, 1)); g.setAttribute('aUV', new THREE.InstancedBufferAttribute(aU, 2)); g.instanceCount = n;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, 6, -(s0 + s1) / 2), Math.hypot(x1 - x0, s1 - s0) / 2 + 16);
  const m = new THREE.Mesh(g, sprMaterial()), ms = new THREE.Mesh(g, SPR.soft); ms.renderOrder = 2; m.add(ms); m.userData.lod = 2; m.renderOrder = 1; m.dispose = () => g.dispose(); return m;
}
// wide: деревья дальше 30 м от дороги (до 150 м), только упрощённые и без тени — чтобы на пологой камере лес не обрывался по бокам
function buildChunk(ci, wide = false) {
  const c0 = ci * CHUNK, c1 = c0 + CHUNK, mid = c0 + CHUNK / 2, cX = cx(Math.max(0, Math.min(TRACK_LEN, mid)));
  // дальше 30 м от дороги — широкие куски: упрощённые деревья без теней, один меш на вид; густой лес у чащи иначе съедал бюджет
  let list = collectTrees(wide ? 300 : 160, CHUNK, 1, c1, 0, cX, 0); list = list.filter(t => (Math.abs(t.X - cX) > 30) === wide);
  const bufs = { trunk: [], crown: [], cone: [], branch: [] };
  const mk = (k) => ({ setMatrixAt: (i, m) => (bufs[k][i] = [m.clone(), null]), setColorAt: (i, c) => (bufs[k][i][1] = c.clone()) }), trunkIM = mk('trunk');
  const crownIM = mk('crown'), coneIM = mk('cone'), branchIM = mk('branch');
  let nt = 0, nc = 0, nk = 0, nb = 0; const h01 = (x) => { const s = Math.sin(x * 127.1) * 43758.5453; return s - Math.floor(s); };
  for (const t of list) { if (nt >= TREE_MAX) break; if (t.s < c0 || t.s >= c1) continue;
    const conifer = t.type === 0, pine = t.type === 3, birch = t.type === 2 && t.kind !== 2, bush = t.kind === 2, sz = t.size, r = h01(t.X * 3.1 + t.s * 1.7);
    const Hh = conifer ? sz * 2.4 : pine ? sz * 2.6 : sz * (bush ? 0.9 : 1.6);
    // ствол
    const tH = conifer ? Hh * 0.25 : pine ? Hh * 0.72 : bush ? 0.2 : Hh * 0.45, tR = conifer ? sz * 0.5 : pine ? sz * 0.6 : sz * 0.45;
    tmpP.set(t.X, 0, -t.s); tmpQ.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.rot); tmpS.set(tR, tH, tR); tmpM.compose(tmpP, tmpQ, tmpS); trunkIM.setMatrixAt(nt, tmpM);
    trunkIM.setColorAt(nt, tmpC.set(birch ? '#e8e4dc' : '#4a3626')); nt++;
    if (conifer) { const s = Hh / 2.45; tmpS.set(sz * 0.62 * (0.9 + r * 0.2), s, sz * 0.62 * (0.9 + r * 0.2)); tmpM.compose(tmpP, tmpQ, tmpS); coneIM.setMatrixAt(nk, tmpM); coneIM.setColorAt(nk, tmpC.set(CONIFER[t.si] || CONIFER[0]).offsetHSL(0, 0, (r - 0.5) * 0.06)); nk++; continue; }
    const bare = !pine && !bush && (t.si === 3 || t.si === 2 || (t.si === 1 && r < 0.4));
    if (bare) { tmpP.set(t.X, tH * 0.85, -t.s); tmpS.set(sz * 1.1, Hh * 0.62, sz * 1.1); tmpM.compose(tmpP, tmpQ, tmpS); branchIM.setMatrixAt(nb, tmpM); branchIM.setColorAt(nb, tmpC.set(t.si === 2 ? '#7a6e64' : '#5a4a3c')); nb++; continue; }
    const _b = 0, cr = pine ? sz * 0.55 : bush ? sz * 0.5 : birch ? sz * 0.48 : sz * 0.62, cy = pine ? Hh * 0.82 : bush ? sz * 0.45 : Hh * 0.62;
    const pal = pine ? [CONIFER[t.si] || CONIFER[0]] : bush && (t.si === 2 || t.si === 3) ? ['#dfe6ea', '#d2dbe0'] : LEAF[t.si] || LEAF[0], col = pal[Math.floor(r * pal.length)];   // кусты зимой под снегом
    tmpP.set(t.X, cy, -t.s); tmpS.set(cr, cr * (birch ? 1.35 : 1.05), cr); tmpM.compose(tmpP, tmpQ, tmpS); crownIM.setMatrixAt(nc, tmpM);
    crownIM.setColorAt(nc, tmpC.set(col).offsetHSL(0, 0, (r - 0.5) * 0.08)); nc++;
  }
  const ch = { ci, meshes: [] }; sprAtlas(); { const sm = sprMesh(list.filter(t => t.s >= c0 && t.s < c1).slice(0, TREE_MAX)); if (sm) { scene.add(sm); ch.meshes.push(sm); } }
  for (const [k, geo, m] of [['trunk', TG.trunkG, TG.trunkM], ['crown', TG.crownG, TG.crownM], ['cone', TG.coneG, TG.coneM], ['branch', TG.branchG, TG.branchM]]) {
    const arr = bufs[k].filter(Boolean); if (!arr.length) continue;
    for (const lod of wide ? [] : [0]) {   /* угловатые деревья остались только для теней рядом с машиной */ const im = new THREE.InstancedMesh(lod >= 2 ? TG.lo2[k] : lod ? TG.lo[k] : geo, m, arr.length); im.userData.lod = lod;
      arr.forEach(([mm, cc], i) => { im.setMatrixAt(i, mm); if (cc) im.setColorAt(i, cc); }); im.computeBoundingSphere(); im.castShadow = !lod; im.receiveShadow = !lod; im.visible = !!lod; scene.add(im); ch.meshes.push(im); } }
  ch.n = bufs.trunk.filter(Boolean).length; return ch;
}
let treeTrack = null;
const wideChunks = new Map();
function rebuildTrees() {
  if (treeTrack !== TRACK) { for (const M of [chunks, wideChunks]) { for (const [, ch] of M) ch.meshes.forEach(m => { scene.remove(m); m.dispose(); }); M.clear(); } treeTrack = TRACK; }
  const a = Math.floor(tileFar.sA / CHUNK), b = Math.floor(tileFar.sB / CHUNK);
  for (const [ci, ch] of chunks) if (ci < a || ci > b) { ch.meshes.forEach(m => { scene.remove(m); m.dispose(); }); chunks.delete(ci); }
  for (let ci = a; ci <= b; ci++) if (!chunks.has(ci)) chunks.set(ci, buildChunk(ci));
  const wa = tileFar.back ? Math.floor((car.x - 300) / CHUNK) : a, wb = tileFar.back ? b : Math.floor((car.x + 300) / CHUNK);
  for (const [ci, ch] of wideChunks) if (ci < wa || ci > wb) { ch.meshes.forEach(m => { scene.remove(m); m.dispose(); }); wideChunks.delete(ci); }
  for (let ci = wa; ci <= wb; ci++) if (!wideChunks.has(ci)) wideChunks.set(ci, buildChunk(ci, true));
  GLX.stats.trees = [...chunks.values()].reduce((s, c) => s + c.n, 0);
}
// вблизи (кусок в пределах ~70 м от машины) — подробные кроны с тенью, до 260 м упрощённые, дальше самые простые
function treeShadows() { for (const [ci, ch] of chunks) { const d = ci * CHUNK + CHUNK / 2 - car.x, lv = d > -45 && d < 75 ? 0 : d < 260 ? 1 : 3; for (const m of ch.meshes) m.visible = m.userData.lod === 2 || m.userData.lod === lv; } }
// ---------- постройки: дома, пятиэтажки, магазины, будка, остановки, фонари, заборы, конусы ----------
let fenceFallMesh = null;
let staticGroup = null, staticTrack = null, lampHeads = [], signObjs = [], fenceList = [], fenceMesh = null, fenceSeqDone = -1, poleList = [], poleMesh = null, poleSeqDone = -1;
// фонарный столб: светлый, толще, с основанием (тёмный тонкий читался чёрным крючком); сбитый лежит по ходу удара
function poleGeo(o, fallen) { const geos = [], sd = Math.sign(o.d); boxC(geos, 0.2, 7, 0.2, 0, 3.5, 0, '#9aa1a8'); boxC(geos, 0.3, 0.9, 0.3, 0, 0.45, 0, '#7d848c'); boxC(geos, 1.5, 0.14, 0.16, -sd * 0.7, 6.95, 0, '#9aa1a8'); boxC(geos, 0.5, 0.12, 0.25, -sd * 1.4, 6.85, 0, fallen ? '#8a8a84' : '#dedad0');
  const g = mergeGeometries(geos, false); if (fallen) { const ang = Math.atan2(fallen.dirX, -fallen.dirS); g.rotateX(-1.45); g.rotateY(ang + objYaw(o)); g.translate(0, 0.25, 0); } return place(g, o); }
function buildPoles() {
  if (poleMesh) { staticGroup.remove(poleMesh); poleMesh.geometry.dispose(); poleMesh = null; }
  const K = GAME.poleKnock || new Map(), parts = poleList.map(o => poleGeo(o, K.get(o) || null));
  if (parts.length) { poleMesh = new THREE.Mesh(mergeGeometries(parts, false), staticMat()); poleMesh.castShadow = poleMesh.receiveShadow = true; staticGroup.add(poleMesh); }
  poleSeqDone = GAME.poleSeq || 0; GLX.stats.polesDown = K.size;
}
function updatePoles() { if (staticGroup && (GAME.poleSeq || 0) !== poleSeqDone) { buildPoles(); buildLampHeads(); } }
// секция забора p (по 4 м, отсчёт от меньшего s) в координатах объекта: вдоль забора ось z, z = −(s − o.s)
function fencePanelGeo(o, p, fallen = 0) {
  const geos = [], H = 1.25, z1 = o.w / 2 - p * FENCE_PANEL, z0 = Math.max(-o.w / 2, z1 - FENCE_PANEL), L = z1 - z0, zc = (z0 + z1) / 2;
  for (const y of [0.45, 1.0]) boxC(geos, 0.06, 0.1, L, 0, y, zc, '#7a5a3a');
  for (let z = Math.ceil(z0 / 2) * 2; z < z1 - 0.01; z += 2) boxC(geos, 0.12, H, 0.12, 0, H / 2, z, '#5a4028');
  for (let z = z0 + 0.25; z < z1; z += 0.25) boxC(geos, 0.03, 1.1, 0.12, 0.05, 0.6, z, '#8a6a42');
  const m = mergeGeometries(geos, false); if (fallen) m.rotateZ(fallen * 1.45); return m;
}
let lampHeadMesh = null;
function buildLampHeads() {   // светящиеся плашки только у стоящих фонарей
  if (lampHeadMesh) { staticGroup.remove(lampHeadMesh); lampHeadMesh.geometry.dispose(); lampHeadMesh = null; }
  const K = GAME.poleKnock || new Map(), live = lampHeads.filter(h => !K.has(h.o)); if (!live.length) return;
  const hg = live.map(({ v }) => { const g = new THREE.BoxGeometry(0.52, 0.13, 0.27); g.translate(v.x, v.y - 0.005, v.z); return g; });
  GLX.lampMat = GLX.lampMat || new THREE.MeshStandardMaterial({ color: 0xdedad0, emissive: 0xffe2a0, emissiveIntensity: 0 }); lampHeadMesh = new THREE.Mesh(mergeGeometries(hg, false), GLX.lampMat); staticGroup.add(lampHeadMesh);
}
function buildFences() { const t0 = performance.now(); buildFences0(); GLX.stats.fenceMs = Math.round((performance.now() - t0) * 10) / 10; }
function buildFences0() {
  // один общий меш на трассу строится один раз; сбитая секция гасится схлопыванием её вершин (обновляется только её кусок буфера),
  // упавшие секции — в маленьком отдельном меше. Раньше на каждую секцию пересобирались все заборы: 50–80 мс, рывок FPS (баг 18.12)
  if (!fenceMesh || fenceMesh.userData.track !== TRACK) {
    if (fenceMesh) { staticGroup.remove(fenceMesh); fenceMesh.geometry.dispose(); }
    const parts = [], ranges = new Map(); let v = 0;
    for (const o of fenceList) { const n = Math.max(1, Math.ceil(o.w / FENCE_PANEL)); for (let p = 0; p < n; p++) { const geo = place(fencePanelGeo(o, p), o); ranges.set(o, (ranges.get(o) || []).concat([[v, geo.attributes.position.count]])); v += geo.attributes.position.count; parts.push(geo); } }
    fenceMesh = parts.length ? new THREE.Mesh(mergeGeometries(parts, false), staticMat()) : new THREE.Mesh(new THREE.BufferGeometry(), staticMat()); fenceMesh.castShadow = fenceMesh.receiveShadow = true;
    fenceMesh.userData = { track: TRACK, ranges, hidden: new Set() }; staticGroup.add(fenceMesh); if (fenceFallMesh) { staticGroup.remove(fenceFallMesh); fenceFallMesh = null; } }
  const K = GAME.fenceKnock || new Map(), U = fenceMesh.userData, P = fenceMesh.geometry.attributes.position;
  for (const [o, set] of K) for (const p of set) { const key = o.s + ':' + o.d + ':' + p; if (U.hidden.has(key)) continue; U.hidden.add(key); const r = (U.ranges.get(o) || [])[p]; if (!r || !P) continue;
    const x = P.getX(r[0]), y = P.getY(r[0]), z = P.getZ(r[0]); for (let i = r[0]; i < r[0] + r[1]; i++) P.setXYZ(i, x, y, z); P.addUpdateRange(r[0] * 3, r[1] * 3); P.needsUpdate = true; }
  if (fenceFallMesh) { staticGroup.remove(fenceFallMesh); fenceFallMesh.geometry.dispose(); fenceFallMesh = null; }
  const fall = (GAME.fenceFall || []).slice(-40).map(f => place(fencePanelGeo(f.o, f.p, -f.side * Math.sign(f.o.d || 1)), f.o));
  if (fall.length) { fenceFallMesh = new THREE.Mesh(mergeGeometries(fall, false), staticMat()); fenceFallMesh.castShadow = true; staticGroup.add(fenceFallMesh); }
  fenceSeqDone = GAME.fenceSeq || 0; GLX.stats.fencePanels = (U.ranges.size ? [...U.ranges.values()].reduce((s, r) => s + r.length, 0) : 0) - U.hidden.size + fall.length;
}
function updateFences() { if (staticGroup && (GAME.fenceSeq || 0) !== fenceSeqDone) buildFences(); }
function winTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,0)'; x.clearRect(0, 0, 64, 64); x.fillStyle = '#e8e4da'; x.fillRect(12, 10, 40, 42); x.fillStyle = '#2c3a48'; x.fillRect(15, 13, 34, 36); x.fillStyle = '#e8e4da'; x.fillRect(30, 13, 3, 36);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let WIN = null, winMat = null;
// коробка с цветом вершин в координатах объекта: x поперёк дороги, z вдоль (−s), y вверх
function boxC(geos, lx, ly, lz, x, y, z, col) { const g = new THREE.BoxGeometry(lx, ly, lz).toNonIndexed(); g.translate(x, y, z); paintG(g, col); geos.push(g); }
function paintG(g, col) { const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; }
function gable(geos, lx, lz, y0, rh, along, col) {   // двускатная крыша: конёк вдоль дороги (along) или поперёк
  const hw = (along ? lx : lz) / 2 + 0.3, hl = (along ? lz : lx) / 2 + 0.3, P = [[-hw, 0, -hl], [hw, 0, -hl], [0, rh, -hl], [-hw, 0, hl], [hw, 0, hl], [0, rh, hl]];
  const idx = [0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3];
  // поперёк дороги оси x и z меняются местами — это зеркало, поэтому обход треугольников разворачиваем, иначе грани смотрят внутрь (баг 18.12: «крыши с ума сошли»)
  const pos = []; for (let t = 0; t < idx.length; t += 3) for (const k of along ? [0, 1, 2] : [0, 2, 1]) { const p = P[idx[t + k]]; pos.push(...(along ? [p[0], y0 + p[1], p[2]] : [p[2], y0 + p[1], p[0]])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); paintG(g, col); geos.push(g);
}
function facade(wg, lx, lz, y0, floors, fh, sides) {   // окна панелями перед стенами, UV по числу окон
  for (const [nx, nz] of sides) { const len = nx ? lz : lx, cols = Math.max(1, Math.round(len / 3.2)), q = new THREE.PlaneGeometry(len - 0.6, floors * fh);
    const uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cols, uv.getY(i) * floors);
    if (nx) q.rotateY(nx > 0 ? Math.PI / 2 : -Math.PI / 2); else if (nz < 0) q.rotateY(Math.PI);
    q.translate(nx * (lx / 2 + 0.03), y0 + floors * fh / 2, nz * (lz / 2 + 0.03)); wg.push(q); }
}
function place(g, o, yawExtra = 0) { const X = objX(o), yaw = objYaw(o); g.rotateY(-yaw - yawExtra); g.translate(X, 0, -o.s); return g; }
let staticMatC = null; const staticMat = () => staticMatC || (staticMatC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02, flatShading: false }));
// ---------- декор у трассы (top_decor.js): стога, пастбища, камыш, скалы, валуны, брёвна, болото, ж/д, ЛЭП, остановки, церковь, техника ----------
function dPrep(g, col) { if (g.index) g = g.toNonIndexed(); return paintG(g, col); }
function dCyl(geos, rT, rB, h, x, y, z, col, seg = 8) { const g = dPrep(new THREE.CylinderGeometry(rT, rB, h, seg), col); g.translate(x, y + h / 2, z); geos.push(g); return g; }
// балка между двумя точками (для решётчатых опор и вышек)
function dBeam(geos, a, b, t, col) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); const g = dPrep(new THREE.BoxGeometry(t, L, t), col);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); geos.push(g); }
// раскраска по вершинам: fn(x, y, z, nx, ny, nz) -> цвет
function dPaintBy(g, fn) { const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.set(fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i))); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; }
// неровный камень: икосаэдр со сдвинутыми вершинами (одинаковые точки сдвигаются одинаково, щелей нет)
function dRock(sx, sy, sz, seed, det = 0) { const g = new THREE.IcosahedronGeometry(1, det).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + 0.4 * hash(x * 3.1 + y * 5.7 + z * 7.3 + seed * 13); p.setXYZ(i, x * k * sx, Math.max(-0.15, y) * k * sy, z * k * sz); }
  g.computeVertexNormals(); return g; }
const dSnowy = (s) => seasonAt(s) >= 1.6;
function decorGeo(o) {
  const geos = [], snow = dSnowy(o.s), sd = o.seed || 0, lk = lookHere(o.s);
  const wood = '#6e5238', grass = lk === 4 ? '#6a8a34' : lk === 5 ? '#7a9a44' : lk === 0 ? '#8a8a3a' : '#7a7448';
  if (o.t === 'stog') { const r = o.w / 2, g = new THREE.SphereGeometry(1, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(); g.scale(r, o.h, r);
    const hay = lk === 5 ? '#8a7c5a' : lk === 4 ? '#c8a650' : '#a89058'; dPaintBy(g, (x, y) => snow && y > o.h * 0.55 ? '#eef2f4' : y < 0.4 ? '#6a5a3a' : hay); geos.push(g);
    dBeam(geos, [0, o.h * 0.8, 0], [0, o.h + 0.6, 0], 0.08, '#5a4630'); }
  else if (o.t === 'roll') { const g = dPrep(new THREE.CylinderGeometry(0.75, 0.75, 1.4, 12), '#c8aa58'); g.rotateZ(Math.PI / 2); g.translate(0, 0.75, 0);
    dPaintBy(g, (x, y, z, nx) => Math.abs(nx) > 0.9 ? '#dcc278' : snow && y > 1.2 ? '#eef2f4' : lk === 5 ? '#8a7c5a' : '#c8aa58'); geos.push(g); }
  else if (o.t === 'pfence') { const along = o.w > o.l, L = Math.max(o.w, o.l), col = o.metal ? '#3a3e44' : wood, n = Math.max(1, Math.round(L / 2.5));
    for (let i = 0; i <= n; i++) { const t = -L / 2 + L * i / n; boxC(geos, o.metal ? 0.06 : 0.12, o.h, o.metal ? 0.06 : 0.12, along ? 0 : t, o.h / 2, along ? t : 0, col); }
    for (const y of o.metal ? [o.h * 0.9, o.h * 0.25] : [o.h * 0.85, o.h * 0.45]) boxC(geos, along ? 0.06 : L, o.metal ? 0.04 : 0.1, along ? L : 0.06, 0, y, 0, col);
    if (o.metal) for (let t = -L / 2; t < L / 2; t += 0.18) boxC(geos, 0.025, o.h * 0.7, 0.025, along ? 0 : t, o.h * 0.57, along ? t : 0, col); }
  else if (o.t === 'animal') { const L = o.w, Wd = o.l, Hh = o.h, cow = o.sp === 'cow', horse = o.sp === 'horse', col = o.col, legH = Hh * (horse ? 0.5 : 0.42);
    boxC(geos, Wd, Hh - legH - (horse ? 0.15 : 0), L * 0.72, 0, legH + (Hh - legH) / 2 - 0.05, 0, col);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) boxC(geos, Wd * 0.2, legH, Wd * 0.2, x * Wd * 0.3, legH / 2, z * L * 0.28, cow && col === '#f0ece4' ? '#d8d2c8' : col);
    if (horse) { dBeam(geos, [0, Hh * 0.78, -L * 0.3], [0, Hh * 1.05, -L * 0.45], 0.3, col); boxC(geos, 0.26, 0.28, 0.6, 0, Hh * 1.0, -L * 0.6, col); }
    else { boxC(geos, Wd * 0.55, Hh * 0.32, L * 0.24, 0, Hh * 0.72, -L * 0.46, cow ? col : '#e8e4dc'); if (cow && col === '#f0ece4') boxC(geos, Wd * 1.02, Hh * 0.25, L * 0.25, 0, Hh * 0.7, L * 0.1, '#2a2420'); }
    if (o.sp === 'goat') for (const x of [-1, 1]) dBeam(geos, [x * 0.08, Hh * 0.9, -L * 0.5], [x * 0.12, Hh * 1.12, -L * 0.42], 0.04, '#8a7a60'); }
  else if (o.t === 'reed') { const n = 5 + Math.floor(sd * 5), dry = lk !== 4 && lk !== 5;
    for (let i = 0; i < n; i++) { const a = hash(sd * 50 + i) * 6.28, rr = hash(sd * 70 + i * 3) * o.l * 0.5, x = Math.cos(a) * rr, z = Math.sin(a) * rr * o.w / o.l, h = o.h * (0.7 + 0.5 * hash(i + sd * 9));
      dBeam(geos, [x, 0, z], [x + 0.08 * Math.cos(a), h, z + 0.08 * Math.sin(a)], 0.04, snow ? '#b8a878' : dry ? '#a89058' : '#5a7a2a'); if (i % 2 === 0) dCyl(geos, 0.05, 0.05, 0.22, x + 0.07 * Math.cos(a), h - 0.25, z + 0.07 * Math.sin(a), '#5a3a22', 5); } }
  else if (o.t === 'cliff') { const g = dRock(o.l / 2, o.h, o.w / 2, sd, 1), face = o.face;
    dPaintBy(g, (x, y, z, nx, ny) => snow && ny > 0.55 ? '#eef2f4' : ny > 0.6 ? grass : x * face > 0 && ny < 0.5 ? (hash(x * 3 + y * 7) > 0.5 ? '#8a8680' : '#76726a') : ny > 0.3 ? grass : '#6a5a44'); geos.push(g); }
  else if (o.t === 'rock') { const g = dRock(o.w / 2, o.h, o.l / 2, sd); g.rotateY(o.rot || 0); const base = hash(sd * 9) > 0.5 ? '#8c8a84' : '#7a766e';
    dPaintBy(g, (x, y, z, nx, ny) => snow && ny > 0.6 ? '#eef2f4' : ny < -0.2 ? '#5a5650' : (lk === 5 || lk === 4) && ny > 0.8 && hash(x * 9 + z * 7) > 0.6 ? '#6a7a3a' : base); geos.push(g); }
  else if (o.t === 'log') { const g = dPrep(new THREE.CylinderGeometry(o.rr, o.rr * 1.1, o.w, 9), '#5a4632'); g.rotateX(Math.PI / 2); g.translate(0, o.rr, 0);
    dPaintBy(g, (x, y, z, nx, ny, nz) => Math.abs(nz) > 0.9 ? '#b0905e' : snow && ny > 0.6 ? '#e8eef0' : '#5a4632'); geos.push(g);
    for (let i = 0; i < 3; i++) { const z = (hash(sd * 30 + i) - 0.5) * o.w * 0.7, sgn = i % 2 ? 1 : -1; dBeam(geos, [0, o.rr, z], [sgn * 0.9, o.rr + 0.5, z - 0.4], 0.07, '#4a3a2a'); } }
  else if (o.t === 'stump') { const g = dPrep(new THREE.CylinderGeometry(0.32, 0.42, o.h, 9), '#5a4632'); g.translate(0, o.h / 2, 0); dPaintBy(g, (x, y, z, nx, ny) => ny > 0.9 ? (snow ? '#eef2f4' : '#b0905e') : '#5a4632'); geos.push(g); }
  else if (o.t === 'hummock') { const g = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(); g.scale(o.w / 2, o.h, o.l / 2); paintG(g, snow ? '#e6ecef' : lk === 4 || lk === 5 ? '#5e7a2e' : '#7a6a34'); geos.push(g); }
  else if (o.t === 'deadtree') { const col = '#7a746a'; dBeam(geos, [0, 0, 0], [0.2, o.h, 0.1], 0.26, col);
    for (let i = 0; i < 4; i++) { const y = o.h * (0.45 + 0.13 * i), a = hash(sd * 40 + i) * 6.28; dBeam(geos, [0.2 * y / o.h, y, 0.1 * y / o.h], [Math.cos(a) * 1.6, y + 0.9, Math.sin(a) * 1.6], 0.09, col); } }
  else if (o.t === 'overpass') { const H = o.h, L = o.l, conc = '#a8a8a2';
    boxC(geos, L, 0.9, o.w, 0, H + 0.45, 0, conc); boxC(geos, L, 0.25, o.w * 0.92, 0, H - 0.12, 0, '#8a8a84');
    for (const z of [-o.w / 2 + 0.2, o.w / 2 - 0.2]) boxC(geos, L, 0.9, 0.25, 0, H + 1.35, z, conc);
    boxC(geos, L, 0.18, 3.2, 0, H + 0.99, 0, '#7c7870'); for (const z of [-0.76, 0.76]) boxC(geos, L, 0.12, 0.08, 0, H + 1.14, z, '#5a5048'); }
  else if (o.t === 'pier') { boxC(geos, o.l, o.h, o.w, 0, o.h / 2, 0, '#9a9a94'); boxC(geos, o.l + 0.3, 0.3, o.w + 0.3, 0, o.h - 0.15, 0, '#b0b0aa'); }
  else if (o.t === 'embank') { const g = new THREE.BoxGeometry(o.l, o.h, 4, 1, 1, 1).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setZ(i, p.getZ(i) * o.w / 4); g.translate(0, o.h / 2, 0); g.computeVertexNormals();
    dPaintBy(g, (x, y, z, nx, ny) => y > o.h - 0.05 ? '#7c7870' : snow ? '#e8eef2' : grass); geos.push(g);
    for (const z of [-0.76, 0.76]) boxC(geos, o.l, 0.12, 0.08, 0, o.h + 0.1, z, '#5a5048'); for (let x = -o.l / 2; x < o.l / 2; x += 0.62) boxC(geos, 0.22, 0.06, 2.4, x, o.h + 0.02, 0, '#4a3a2a'); }
  else if (o.t === 'barrier') { boxC(geos, 0.3, o.h, 0.3, 0, o.h / 2, 0, '#e8e8e4'); boxC(geos, 0.5, 0.5, 0.5, 0, o.h - 0.1, 0, '#c8c8c4');
    for (let k = 0, n = Math.ceil(o.arm); k < n; k++) boxC(geos, 0.12, Math.min(1, o.arm - k), 0.12, 0.15, o.h + 0.3 + k + Math.min(1, o.arm - k) / 2, 0, k % 2 ? '#e8e8e4' : '#c82a1e'); }
  else if (o.t === 'xsign') { boxC(geos, 0.1, o.h, 0.1, 0, o.h / 2, 0, '#9aa1a8'); for (const a of [0.7, -0.7]) { const g = dPrep(new THREE.BoxGeometry(1.4, 0.22, 0.04), '#f0f0ec'); g.rotateZ(a); g.translate(0, o.h - 0.5, 0.06); geos.push(g); const r = dPrep(new THREE.BoxGeometry(0.5, 0.23, 0.05), '#c82a1e'); r.rotateZ(a); r.translate(0, o.h - 0.5, 0.065); geos.push(r); } }
  else if (o.t === 'pylon') { const H = o.h, b = 2.1, t = 0.6, col = '#8a9096';
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) dBeam(geos, [x * b, 0, z * b], [x * t, H - 2, z * t], 0.16, col);
    for (let y = 3; y < H - 3; y += 3.4) { const k = b - (b - t) * y / (H - 2), k2 = b - (b - t) * (y + 3.4) / (H - 2); for (const [x1, z1, x2, z2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) dBeam(geos, [x1 * k, y, z1 * k], [x2 * k2, y + 3.4, z2 * k2], 0.07, col); }
    for (const y of [H - 3, H - 0.4]) dBeam(geos, [0, y, -4.2], [0, y, 4.2], 0.22, col); dBeam(geos, [0, H - 2, 0], [0, H + 1.2, 0], 0.18, col);
    for (const z of [-3.2, 0, 3.2]) boxC(geos, 0.14, 0.9, 0.14, 0, H - 3.5, z, '#d8d8d0'); }
  else if (o.t === 'wpole') { dCyl(geos, 0.1, 0.14, o.h, 0, 0, 0, '#5a4636', 6); boxC(geos, 1.3, 0.1, 0.1, 0, o.h - 0.4, 0, '#5a4636'); for (const x of [-0.3, 0.3]) boxC(geos, 0.07, 0.16, 0.07, x, o.h - 0.25, 0, '#e8e8e0'); }
  else if (o.t === 'tower') { const H = o.h, col = '#a8acb0';
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) dBeam(geos, [x * 1.4, 0, z * 1.4], [x * 0.35, H, z * 0.35], 0.14, (x + z) % 2 ? col : col);
    for (let y = 2.5; y < H; y += 2.8) { const k = 1.4 - 1.05 * y / H; boxC(geos, k * 2, 0.07, 0.07, 0, y, k, col); boxC(geos, k * 2, 0.07, 0.07, 0, y, -k, col); boxC(geos, 0.07, 0.07, k * 2, k, y, 0, col); boxC(geos, 0.07, 0.07, k * 2, -k, y, 0, col); }
    for (let y = H - 8; y < H; y += 2) boxC(geos, 0.8, 1, 0.8, 0, y + 0.5, 0, (Math.round(y / 2) % 2) ? '#e8e8e4' : '#c82a1e');
    for (const [x, z] of [[0.6, 0], [-0.6, 0], [0, 0.6]]) boxC(geos, 0.3, 1.6, 0.12, x, H - 2.5, z, '#d8dcdf'); }
  else if (o.t === 'well') { for (const [x, z, lx, lz] of [[0, -0.6, 1.4, 0.2], [0, 0.6, 1.4, 0.2], [-0.6, 0, 0.2, 1.4], [0.6, 0, 0.2, 1.4]]) boxC(geos, lx, 0.8, lz, x, 0.4, z, wood);
    for (const z of [-0.6, 0.6]) boxC(geos, 0.12, 2.1, 0.12, 0, 1.05, z, wood); gable(geos, 1.0, 1.6, 2.0, 0.5, true, snow ? '#e8eef2' : '#5a4a3a'); dCyl(geos, 0.08, 0.08, 1.3, 0, 1.55, 0, '#4a3a2a', 6); }
  else if (o.t === 'pump') { boxC(geos, 0.22, o.h, 0.22, 0, o.h / 2, 0, '#2a5a8a'); boxC(geos, 0.5, 0.1, 0.12, -0.25, o.h - 0.35, 0, '#2a5a8a'); dBeam(geos, [0.1, o.h, 0], [0.5, o.h + 0.3, 0], 0.06, '#2a2a2a'); }
  else if (o.t === 'shelter') { const sg = o.side; boxC(geos, 1.8, 0.12, o.w + 0.4, 0, o.h, 0, '#5a6a7a'); boxC(geos, 0.06, o.h - 0.3, o.w, sg * 0.75, (o.h - 0.3) / 2 + 0.2, 0, '#9ab4c8');
    for (const z of [-o.w / 2, o.w / 2]) { boxC(geos, 1.5, o.h - 0.3, 0.06, sg * 0.05, (o.h - 0.3) / 2 + 0.2, z, '#9ab4c8'); boxC(geos, 0.1, o.h, 0.1, -sg * 0.75, o.h / 2, z, '#5a6a7a'); }
    boxC(geos, 0.45, 0.08, o.w - 0.6, sg * 0.4, 0.48, 0, wood); }
  else if (o.t === 'busign') { boxC(geos, 0.08, o.h, 0.08, 0, o.h / 2, 0, '#9aa1a8'); boxC(geos, 0.05, 0.6, 0.6, 0, o.h - 0.3, 0, '#1e5aa8'); boxC(geos, 0.06, 0.3, 0.38, 0, o.h - 0.3, 0, '#f0f0ec'); }
  else if (o.t === 'church') { const wall = '#ece8e0', roof = snow ? '#e8eef2' : '#4a6a5a', sg = o.side;
    boxC(geos, o.l, o.h, o.w, 0, o.h / 2, 0, wall); gable(geos, o.l, o.w, o.h, 2.2, true, roof);
    const apse = dPrep(new THREE.CylinderGeometry(o.l * 0.38, o.l * 0.38, o.h * 0.75, 12, 1, false, 0, Math.PI), wall); apse.rotateY(Math.PI / 2); apse.translate(0, o.h * 0.375, -o.w / 2); geos.push(apse);
    const onion = (x, y, z, r, col) => { dCyl(geos, r * 0.75, r * 0.75, r * 1.4, x, y, z, wall, 10); const g = new THREE.SphereGeometry(r, 12, 8).toNonIndexed(); g.scale(1, 1.15, 1); g.translate(x, y + r * 1.4 + r * 0.9, z); paintG(g, col); geos.push(g);
      const c2 = dPrep(new THREE.ConeGeometry(r * 0.45, r * 1.1, 10), col); c2.translate(x, y + r * 1.4 + r * 2.4, z); geos.push(c2); boxC(geos, 0.08, r * 1.3, 0.08, x, y + r * 1.4 + r * 3.4, z, '#d8b040'); boxC(geos, 0.5, 0.07, 0.07, x, y + r * 1.4 + r * 3.6, z, '#d8b040'); };
    onion(0, o.h + 1.4, -o.w * 0.1, 1.6, o.dome);
    boxC(geos, 3.2, o.h + 6, 3.2, 0, (o.h + 6) / 2, o.w / 2 + 1.6, wall); for (const y of [o.h + 3.5]) for (const [x, z] of [[0, 1.62], [1.62, 0], [-1.62, 0]]) boxC(geos, z ? 0.9 : 0.05, 1.3, z ? 0.05 : 0.9, x, y, o.w / 2 + 1.6 + z, '#3a3a3a');
    onion(0, o.h + 6, o.w / 2 + 1.6, 0.9, o.dome);
    for (const x of [-o.l / 2 - 0.02, o.l / 2 + 0.02]) for (const z of [-2.4, 0, 2.4]) boxC(geos, 0.05, 1.6, 0.7, x, o.h * 0.55, z, '#3a4048'); }
  else if (o.t === 'cemetery') { for (let z = -o.w / 2 + 1.2; z < o.w / 2 - 0.8; z += 2.2) for (let x = -o.l / 2 + 1.5; x < o.l / 2 - 1; x += 2) { if (hash(x * 3 + z * 7 + sd * 11) < 0.25) continue; const c = hash(x + z * 5) > 0.5 ? '#3a3632' : '#5a5a5e';
    boxC(geos, 0.08, 1.1, 0.08, x, 0.55, z, c); boxC(geos, 0.5, 0.07, 0.07, x, 0.85, z, c); boxC(geos, 0.7, 0.15, 1.4, x, 0.07, z + 0.8, snow ? '#e8eef2' : '#5a5038'); } }
  else if (o.t === 'tractor') { const rust = hash(sd * 3) > 0.5 ? '#8a4a2a' : '#7a5a3a', wheel = '#2a2a2a';
    boxC(geos, 1.1, 1.0, 2.2, 0, 1.2, -0.7, rust); boxC(geos, 1.3, 1.3, 1.3, 0, 2.0, 0.9, '#6a3a22'); boxC(geos, 1.32, 0.7, 1.0, 0, 2.2, 0.9, '#2a3034');
    for (const x of [-0.85, 0.85]) { const g = dPrep(new THREE.CylinderGeometry(0.8, 0.8, 0.45, 12), wheel); g.rotateZ(Math.PI / 2); g.translate(x, 0.7, 1.0); geos.push(g); const f = dPrep(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 10), wheel); f.rotateZ(Math.PI / 2); f.translate(x * 0.85, 0.35, -1.4); geos.push(f); }
    dBeam(geos, [0.3, 1.7, -1.3], [0.3, 2.6, -1.3], 0.12, '#3a3a3a'); }
  else if (o.t === 'rustbus') { const rust = '#7a5a3a'; boxC(geos, o.l, o.h - 0.4, o.w, 0, (o.h - 0.4) / 2 + 0.25, 0, rust); boxC(geos, o.l + 0.04, 0.8, o.w - 1.6, 0, o.h - 0.9, 0.2, '#2a2e30');
    boxC(geos, o.l * 0.9, 0.15, o.w * 0.95, 0, o.h - 0.1, 0, '#6a4a2e'); for (let z = -o.w / 2 + 1; z < o.w / 2; z += 1.6) boxC(geos, o.l + 0.06, 0.5, 0.25, 0, 0.9, z, hash(z + sd) > 0.5 ? '#8a5a32' : '#5a4028'); }
  if (!geos.length) return null;
  const g = mergeGeometries(geos, false); return place(g, o, o.rot || 0);
}
// провода: цепная линия между опорами, тонкими линиями
function decorWires(D) {
  const pos = [];
  for (const w of D.items) { if (w.t !== 'wires') continue; const P = w.pts.map(o => new THREE.Vector3(objX(o), 0, -o.s));
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dir = new THREE.Vector3().subVectors(b, a); dir.y = 0; dir.normalize(); const perp = new THREE.Vector3(-dir.z, 0, dir.x);
      for (let k = 0; k < w.n; k++) { const off = (k - (w.n - 1) / 2) * w.gap; let prev = null;
        for (let t = 0; t <= 1.0001; t += 1 / 14) { const p = new THREE.Vector3().lerpVectors(a, b, t).addScaledVector(perp, off); p.y = w.hgt - w.sag * 4 * t * (1 - t); if (prev) pos.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); prev = p; } } } }
  if (!pos.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2c30, transparent: true, opacity: 0.85 }));
}
// посевы: объёмная полоса с текстурой сверху и стеблями сбоку, вдоль поля по изгибу дороги
let cropMats = null;
function cropMaterials() {
  if (cropMats) return cropMats; const T = decorTextures(), mk = (img) => { const t = new THREE.CanvasTexture(img); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }); };
  const side = (base, stalk, top) => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 140; i++) { x.fillStyle = stalk[i % stalk.length]; x.fillRect(hash(i * 1.3) * 256, 20 + hash(i * 2.1) * 30, 2 + hash(i) * 2, 110); }
    for (let i = 0; i < 90; i++) { x.fillStyle = top[i % top.length]; x.beginPath(); x.ellipse(hash(i * 4.7) * 256, 10 + hash(i * 3.3) * 40, 6 + hash(i) * 8, 4 + hash(i * 2) * 5, 0, 0, 7); x.fill(); } return c; };
  cropMats = { sunflower: [mk(T.sunflower), mk(side('#2e4a18', ['#4e7a26', '#3a5a1c'], ['#4e6a26', '#f2c21a', '#e8b010']))], sunflowerDry: [mk(T.sunflowerDry), mk(side('#3a2e1c', ['#6a5432', '#5a4628'], ['#4a3a20', '#2e2416']))],
    corn: [mk(T.corn), mk(side('#2a4a18', ['#5a8a2e', '#3c6420'], ['#4a7428', '#6a9a3a']))], cornDry: [mk(T.cornDry), mk(side('#7a6a3a', ['#b8a060', '#9a8448'], ['#c8b070', '#a08a4c']))] };
  return cropMats;
}
function decorCrops(D, group) {
  for (const q of D.decals) { if (q.t !== 'crop') continue;
    for (let a = q.s0; a < q.s1;) { const st = cropStage(a); let b = a; while (b < q.s1 && cropStage(b) === st) b += 2; b = Math.min(b, q.s1); if (st) {
      const key = q.type === 'corn' ? (st === 'summer' ? 'corn' : 'cornDry') : (st === 'summer' ? 'sunflower' : 'sunflowerDry'), M = cropMaterials()[key], H = q.type === 'corn' ? (st === 'summer' ? 2.3 : 2.0) : (st === 'summer' ? 1.7 : 1.4);
      const top = [], tuv = [], sid = [], suv = [], sg = q.side, X = (s, d) => cx(s) + sg * d;
      const dA = (s) => fieldStart(s, sg) + 1.5, dB = (s) => Math.min(forestEdge(s, sg) - 4, fieldStart(s, sg) + 80);
      const quad = (arr, uv, p, u) => { for (const i of [0, 1, 2, 0, 2, 3]) { arr.push(...p[i]); uv.push(...u[i]); } };
      for (let s = a; s < b; s += 3) { const s2 = Math.min(b, s + 3), P = (ss, d, y) => [X(ss, d), y, -ss];
        const pa = P(s, dA(s), H), pb = P(s, dB(s), H), pc = P(s2, dB(s2), H), pd = P(s2, dA(s2), H);
        quad(top, tuv, sg > 0 ? [pa, pd, pc, pb] : [pa, pb, pc, pd], (sg > 0 ? [pa, pd, pc, pb] : [pa, pb, pc, pd]).map(p => [p[0] / 16, p[2] / 16]));
        const ga = P(s, dA(s), 0), gd = P(s2, dA(s2), 0), L0 = s / 6, L1 = s2 / 6; quad(sid, suv, sg > 0 ? [ga, pa, pd, gd] : [ga, gd, pd, pa], sg > 0 ? [[L0, 0], [L0, 1], [L1, 1], [L1, 0]] : [[L0, 0], [L1, 0], [L1, 1], [L0, 1]]); }
      for (const ss of [a, b]) { const ga = [X(ss, dA(ss)), 0, -ss], gb = [X(ss, dB(ss)), 0, -ss], ta = [X(ss, dA(ss)), H, -ss], tb = [X(ss, dB(ss)), H, -ss], w = (dB(ss) - dA(ss)) / 6; quad(sid, suv, [ga, gb, tb, ta], [[0, 0], [w, 0], [w, 1], [0, 1]]); }
      for (const [arr, uv, m] of [[top, tuv, M[0]], [sid, suv, M[1]]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, m); m.side = THREE.DoubleSide; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); } }
      a = b; } }
}
function buildStatic() {
  if (staticGroup) { scene.remove(staticGroup); staticGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  staticGroup = new THREE.Group(); staticTrack = TRACK; lampHeads = []; signObjs = []; fenceList = []; poleList = [];
  if (!WIN) { WIN = winTex(); winMat = new THREE.MeshStandardMaterial({ map: WIN, transparent: true, alphaTest: 0.3, roughness: 0.3, metalness: 0.1, emissive: 0xffd890, emissiveMap: WIN, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2 }); }
  const all = [], wins = [];
  for (const o of TRACK.objects) {
    const geos = [], wg = [];
    if (o.t === 'house') { boxC(geos, o.l, o.h, o.w, 0, o.h / 2, 0, o.wall); gable(geos, o.l, o.w, o.h, o.rh, !o.ridge, roofCol(o)); facade(wg, o.l, o.w, 0.6, 1, o.h - 1.1, [[0, 1], [0, -1], [1, 0], [-1, 0]]); }
    else if (o.t === 'shed') { boxC(geos, o.l, o.h, o.w, 0, o.h / 2, 0, o.wall); boxC(geos, o.l + 0.4, 0.15, o.w + 0.4, 0, o.h + 0.07, 0, roofCol(o)); }
    else if (o.t === 'block' || o.t === 'shop' || o.t === 'booth') {
      const hE = Math.min(o.h, o.t === 'block' ? 27 : o.h); boxC(geos, o.l, hE, o.w, 0, hE / 2, 0, o.wall || '#d8d2c4'); boxC(geos, o.l + 0.3, 0.4, o.w + 0.3, 0, hE + 0.2, 0, roofCol(o, o.roof || '#6a6e72'));
      const floors = o.floors || 1, fh = (hE - 0.6) / floors; facade(wg, o.l, o.w, 0.5, floors, fh, [[0, 1], [0, -1], [1, 0], [-1, 0]]);
      if (o.t === 'shop' && o.sign) { const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(o.w - 1, 8), 1.1), new THREE.MeshBasicMaterial({ map: textTex(o.sign, '#ffffff', 512, 72, '#2b5fb0') })); const side = -Math.sign(o.d); m.position.set(side * (o.l / 2 + 0.05), hE - 0.9, 0); m.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; const grp = new THREE.Group(); grp.add(m); grp.rotation.y = -objYaw(o); grp.position.set(objX(o), 0, -o.s); staticGroup.add(grp); }
    }
    else if (o.t === 'stop') { boxC(geos, 1.6, 0.12, o.w, 0, o.h, 0, '#5a6a7a'); boxC(geos, 0.08, o.h - 0.3, o.w, -Math.sign(o.d) * -0.7, (o.h - 0.3) / 2, 0, '#9ab4c8'); for (const z of [-o.w / 2 + 0.2, o.w / 2 - 0.2]) boxC(geos, 0.08, o.h, 0.08, 0.7 * Math.sign(o.d), o.h / 2, z, '#3a3e44'); boxC(geos, 0.5, 0.45, o.w - 1, -0.3 * Math.sign(-o.d), 0.22, 0, '#7a5a3a'); }
    else if (o.t === 'lamp') { poleList.push(o); const sd = Math.sign(o.d), v = new THREE.Vector3(-sd * 1.4, 6.85, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -objYaw(o)); v.x += objX(o); v.z -= o.s; lampHeads.push({ v, s: o.s, o }); continue; }   // фонари — отдельным мешем: их можно снести
    else if (o.t === 'fence') { fenceList.push(o); continue; }   // заборы — отдельным мешем из секций по 4 м, их можно сбить
    else if (o.t === 'cone') { const g = new THREE.ConeGeometry(0.22, 0.6, 10).toNonIndexed(); g.translate(0, 0.3, 0); paintG(g, '#ff6a1a'); geos.push(g); const b = new THREE.CylinderGeometry(0.135, 0.165, 0.12, 10).toNonIndexed(); b.translate(0, 0.33, 0); paintG(b, '#ffffff'); geos.push(b); }
    if (!geos.length && !wg.length) continue;
    if (geos.length) all.push(place(mergeGeometries(geos, false), o));
    if (wg.length) wins.push(place(mergeGeometries(wg, false), o));
  }
  if (TRACK.decor) for (const o of TRACK.decor.items) { if (o.t === 'wires' || o.t === 'rim') continue; const g = decorGeo(o); if (g) all.push(g); }
  lampHeads = lampHeads.filter(Boolean);
  if (all.length) { const m = new THREE.Mesh(mergeGeometries(all, false), staticMat()); m.castShadow = true; m.receiveShadow = true; staticGroup.add(m); }
  fenceMesh = null; buildFences();
  if (wins.length) { const m = new THREE.Mesh(mergeGeometries(wins, false), winMat); staticGroup.add(m); }
  // головы фонарей — светящиеся плашки
  poleMesh = null; buildPoles(); lampHeadMesh = null; buildLampHeads();
  // насыпи трамплинов: лента по дороге с профилем sin², бока до земли; цвет — покрытие под ней
  GLX.stats.ramps = 0;
  for (const j of TRACK.jumps) { const pos = [], col = [], s0 = j.at - 0.5, s1 = j.at + j.len + 0.5, N = Math.ceil((s1 - s0) / 0.4), base = new THREE.Color(SURF_TOP[surfaceAt(j.at + j.len / 2)] || '#9a8461'), side = new THREE.Color(0.92, 0.92, 0.9);
    const P = (s, k) => { const w = halfAt(s) + 0.6; return [cx(s) + k * w, Math.max(0.02, jumpH(s) + 0.02), -s]; }, quad = (a, b, c2, d, cl) => { for (const v of [a, b, c2, a, c2, d]) { pos.push(...v); col.push(cl.r, cl.g, cl.b); } };
    for (let i = 0; i < N; i++) { const sa = s0 + i * (s1 - s0) / N, sb = s0 + (i + 1) * (s1 - s0) / N, aL = P(sa, -1), aR = P(sa, 1), bL = P(sb, -1), bR = P(sb, 1);
      // поверхность насыпи — клетками поперёк с разбросом тона и колеями, а не одной заливкой (иначе плоский прямоугольник)
      // тон плавный по вершинам (клетки с разным тоном читались «мозаикой с сеткой», осмотр кадров 18.12): мягкий шум и колеи гауссом
      const M = 16, at = (k, s) => { const w = halfAt(s) + 0.6; return [cx(s) + k * w, Math.max(0.02, jumpH(s) + 0.02), -s]; };
      const tone = (k, s) => { const sh = 1 + clamp(jumpSlope(s) * 1.4, -0.35, 0.3); return new THREE.Color(sh, sh, sh); };   // верх насыпи берёт текстуру дороги из плиток земли, вершины дают только свет по уклону
      for (let m = 0; m < M; m++) { const kA = -1 + 2 * m / M, kB = -1 + 2 * (m + 1) / M, vs = [[kA, sa], [kB, sa], [kB, sb], [kA, sb]];
        for (const q of [0, 1, 2, 0, 2, 3]) { const [k, ss] = vs[q], p = at(k, ss), cl = tone(k, ss); pos.push(...p); col.push(cl.r, cl.g, cl.b); } }
      const hA = aL[1] * 2.2 + 0.3, hB = bL[1] * 2.2 + 0.3; quad([aL[0] - hA, 0.02, aL[2]], aL, bL, [bL[0] - hB, 0.02, bL[2]], side); quad(aR, [aR[0] + hA, 0.02, aR[2]], [bR[0] + hB, 0.02, bR[2]], bR, side); }   // бока насыпи — откосом наружу с текстурой земли: отвесная стенка из-под камеры читалась чёрной нитью вдоль трамплина (стенд 19.12, трасса 1001)
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gg.computeVertexNormals();
    const m = new THREE.Mesh(gg, rampMaterial()); m.castShadow = m.receiveShadow = true; staticGroup.add(m); GLX.stats.ramps++; }
  if (TRACK.decor) { const w = decorWires(TRACK.decor); if (w) staticGroup.add(w); decorCrops(TRACK.decor, staticGroup); }
  buildSigns(); scene.add(staticGroup); GLX.stats.static = all.length;
}
// знаки: столб и щит с картинкой по виду знака
const signTexCache = new Map();
function signTex(kd, nm, lim) {
  const key = kd + '|' + (nm || '') + '|' + (lim || ''); if (signTexCache.has(key)) return signTexCache.get(key);
  const wide = kd === 'town' || kd === 'townEnd' || kd === 'camwarn' || kd === 'jump' || kd === 'ford', c = document.createElement('canvas'); c.width = wide ? 512 : 256; c.height = 256; const x = c.getContext('2d'), W = c.width, H = 256;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  if (kd === 'cam') { x.fillStyle = '#2b5fb0'; x.fillRect(8, 8, W - 16, H - 16); x.fillStyle = '#fff'; x.fillRect(W * 0.25, H * 0.35, W * 0.5, H * 0.3); x.beginPath(); x.arc(W / 2, H / 2, H * 0.1, 0, 7); x.fillStyle = '#2b5fb0'; x.fill(); }
  else if (kd === 'town' || kd === 'townEnd') { x.fillStyle = '#fff'; x.fillRect(6, 40, W - 12, H - 80); x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(10, 44, W - 20, H - 88); x.fillStyle = '#111'; x.font = '700 70px Arial'; x.fillText(nm || '', W / 2, H / 2, W - 40); if (kd === 'townEnd') { x.strokeStyle = '#d0202a'; x.lineWidth = 14; x.beginPath(); x.moveTo(20, H - 50); x.lineTo(W - 20, 50); x.stroke(); } }
  else if (kd === 'camwarn') { x.fillStyle = '#2b5fb0'; x.fillRect(6, 50, W - 12, H - 100); x.fillStyle = '#fff'; x.font = '700 64px Arial'; x.fillText('КАМЕРА', W / 2, H / 2); }
  else if (kd === 'jump' || kd === 'ford') { x.fillStyle = '#f2c230'; x.fillRect(6, 50, W - 12, H - 100); x.fillStyle = '#111'; x.font = '800 66px Arial'; x.fillText(kd === 'jump' ? 'ТРАМПЛИН' : 'БРОД', W / 2, H / 2); }
  else { x.fillStyle = '#fff'; x.beginPath(); x.arc(W / 2, H / 2, H * 0.44, 0, 7); x.fill(); x.lineWidth = 26; x.strokeStyle = kd === 'limit' ? '#d0202a' : '#333'; x.stroke();
    if (kd === 'limit') { x.fillStyle = '#111'; x.font = '800 110px Arial'; x.fillText(String(lim || 60), W / 2, H / 2 + 6); } else { x.strokeStyle = '#333'; x.lineWidth = 12; for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(W / 2 - 70 + k * 16, H / 2 + 70); x.lineTo(W / 2 + 70 + k * 16, H / 2 - 70); x.stroke(); } } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; signTexCache.set(key, { t, wide }); return signTexCache.get(key);
}
function buildSigns() {
  const poleG = new THREE.CylinderGeometry(0.05, 0.05, 3.0, 6); poleG.translate(0, 1.5, 0); const poleM = new THREE.MeshStandardMaterial({ color: 0x8a8e94, metalness: 0.6, roughness: 0.4 });
  for (const [s, kd, nm] of signList()) {
    if (s < 0 || s > TRACK_LEN) continue; const lim = kd === 'limit' ? (ZONES.find(z => z.from === s) || { limit: 60 }).limit : null, st = signTex(kd, nm, lim);
    const grp = new THREE.Group(), pole = new THREE.Mesh(poleG, poleM); pole.castShadow = true; grp.add(pole);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(st.wide ? 1.8 : 0.9, 0.9), new THREE.MeshStandardMaterial({ map: st.t, roughness: 0.5, side: THREE.DoubleSide })); face.position.set(0, 3.25, 0); face.castShadow = true; grp.add(face);
    grp.position.set(signX(s), 0, -s); grp.rotation.y = -Math.atan((cx(s + 1) - cx(s - 1)) / 2); staticGroup.add(grp); signObjs.push({ grp, kd, s });
  }
}
// канистры
let canIM = null;
let canRing = null;
function makeCans() { const g = new RoundedBoxGeometry(0.36, 0.48, 0.18, 2, 0.03); g.translate(0, 0.26, 0); canIM = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xd8261b, roughness: 0.35, metalness: 0.3, emissive: 0x801008, emissiveIntensity: 0.35 }), 64); canIM.castShadow = true; canIM.count = 0;
  // позиции канистр меняются каждый кадр: сфера отсечения, посчитанная один раз, прятала их из кадра — отсечение выключено
  canIM.frustumCulled = false; scene.add(canIM);
  // светлое кольцо на земле вокруг канистры, пульсирует: канистру видно издалека и ночью
  canRing = new THREE.InstancedMesh(new THREE.RingGeometry(0.55, 0.8, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.75, depthWrite: false }), 64); canRing.frustumCulled = false; canRing.renderOrder = 4; canRing.count = 0; scene.add(canRing); }
function updateCans() { let n = 0; for (const can of CANS) { if (GAME.cans[can[0]] || Math.abs(can[0] - car.x) > 300 || n >= 64) continue; tmpP.set(cx(can[0]) + can[1], 0, -can[0]); tmpQ.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (can[0] % 7) * 0.4 + GAME.t * 1.5); tmpS.set(1.6, 1.6, 1.6); tmpM.compose(tmpP, tmpQ, tmpS); canIM.setMatrixAt(n, tmpM);
    const pr = 1 + 0.25 * Math.sin(GAME.t * 4 + can[0]); tmpP.y = 0.04; tmpQ.identity(); tmpS.set(pr, 1, pr); tmpM.compose(tmpP, tmpQ, tmpS); canRing.setMatrixAt(n++, tmpM); }
  canIM.count = canRing.count = n; canIM.instanceMatrix.needsUpdate = canRing.instanceMatrix.needsUpdate = true; }

// ---------- трафик и полиция: пул моделей ----------
const tMap = new Map(); let spotCars = new Map();
const LIGHT_KINDS = { sedan: 1, hatch: 1, suv: 1, pickup: 1 };
function vehicleFor(t) {
  let v = tMap.get(t); if (v) return v;
  if (t.police) { v = makePoliceLow(); v.body.scale.set((t.len || 4.55) / v.V.L, 0.94, (t.wid || 1.78) / v.V.W); }
  else if (LIGHT_KINDS[t.kind]) { if (!t.variant) { const opts = BY_KIND[t.kind] || ['sedan']; t.variant = opts[Math.floor(Math.random() * opts.length)]; }   // силуэт выбирается один раз на машину
    v = makeLowCar(t.variant, t.col); v.body.scale.set(t.len / v.V.L, 0.94, t.wid / v.V.W); }
  else v = makeHeavy(t.kind, t.len, t.wid, tHeight(t), t.col, t.kind === 'truck' ? t.col2 : null);
  tMap.set(t, v); return v;
}
// ---------- повреждения трафика: кузов мнётся там, куда пришёлся удар ----------
// На первом ударе кузов машины мельчится до треугольников ~16 см (иначе на длинной грани нечему гнуться), дальше каждая вмятина
// сдвигает вершины внутрь с неровностью; нормали граневые — металл ломается гранями. В вмятине бьются фары, трескается стекло, краска до металла.
const tessCache = new Map();
function tessellate(geo, maxL) {
  const key = geo.uuid + ':' + maxL; if (tessCache.has(key)) return tessCache.get(key);
  const g = geo.index ? geo.toNonIndexed() : geo, names = ['position', ...Object.keys(g.attributes).filter(n => n !== 'position' && n !== 'uv' && n !== 'uv1' && n !== 'normal')], A = names.map(n => g.attributes[n]);
  const out = names.map(() => []), P = g.attributes.position, m2 = maxL * maxL, tri = (a, b, c, depth) => {
    const L = (u, v) => (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2, e = [L(a[0], b[0]), L(b[0], c[0]), L(c[0], a[0])], mx = Math.max(...e);
    if (mx <= m2 || depth > 9) { for (let k = 0; k < names.length; k++) out[k].push(...a[k], ...b[k], ...c[k]); return; }
    const mid = (u, v) => u.map((x, k) => x.map((y, j) => (y + v[k][j]) / 2));
    if (e[0] === mx) { const m = mid(a, b); tri(a, m, c, depth + 1); tri(m, b, c, depth + 1); }
    else if (e[1] === mx) { const m = mid(b, c); tri(a, b, m, depth + 1); tri(a, m, c, depth + 1); }
    else { const m = mid(c, a); tri(a, b, m, depth + 1); tri(m, b, c, depth + 1); } };
  const vert = (i) => A.map(at => { const r = []; for (let j = 0; j < at.itemSize; j++) r.push(at.array[i * at.itemSize + j]); return r; });
  for (let i = 0; i < P.count; i += 3) tri(vert(i), vert(i + 1), vert(i + 2), 0);
  const ng = new THREE.BufferGeometry(); names.forEach((n, k) => ng.setAttribute(n, new THREE.Float32BufferAttribute(out[k], A[k].itemSize)));
  ng.computeVertexNormals(); tessCache.set(key, ng); return ng;
}
function dentVehicle(v, pt, dir, depth, rad) {
  v.body.updateMatrixWorld(true);
  if (!v.dmgMeshes) { v.dmgMeshes = []; const inv = new THREE.Matrix4().copy(v.body.matrixWorld).invert();
    v.body.traverse(o => { if (!o.isMesh || o.userData.wheel || o.isInstancedMesh || o.material.transparent) return;
      const g = tessellate(o.geometry, 0.16).clone(); o.geometry = g; o.castShadow = true;
      const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);   // из координат сетки в координаты кузова
      const nb = g.attributes.normal.array.slice(), nm = new THREE.Matrix3().getNormalMatrix(M), nv = new THREE.Vector3();   // нормали в координатах кузова — для складок
      for (let i = 0; i < nb.length; i += 3) { nv.set(nb[i], nb[i + 1], nb[i + 2]).applyMatrix3(nm).normalize(); nb[i] = nv.x; nb[i + 1] = nv.y; nb[i + 2] = nv.z; }
      v.dmgMeshes.push({ o, M, Mi: M.clone().invert(), nrm: nb, base: g.attributes.position.array.slice(), col: g.attributes.color && g.attributes.color.array.slice(), glow: g.attributes.aGlow && g.attributes.aGlow.array.slice() }); });
    v.dents = []; }
  v.dents.push({ pt: pt.clone(), dir: dir.clone().normalize(), depth, rad, seed: Math.random() * 10 });
  const q = new THREE.Vector3(), r = new THREE.Vector3();
  for (const D of v.dmgMeshes) { const g = D.o.geometry, P = g.attributes.position, C = g.attributes.color, G = g.attributes.aGlow;
    for (let i = 0; i < P.count; i++) {
      q.set(D.base[i * 3], D.base[i * 3 + 1], D.base[i * 3 + 2]).applyMatrix4(D.M); const p0x = q.x, p0y = q.y, p0z = q.z; let w = 0;
      for (const d of v.dents) { const dx = p0x - d.pt.x, dy = p0y - d.pt.y, dz = p0z - d.pt.z, dd = (dx * dx + dy * dy + dz * dz) / (d.rad * d.rad); if (dd >= 1) continue;
        const f = (1 - dd) ** 2, n = 0.75 + 0.45 * Math.sin(p0x * 9.1 + p0y * 7.3 + p0z * 8.7 + d.seed) * Math.sin(-p0x * 6.1 + p0y * 11.3 + p0z * 5.2);
        q.addScaledVector(d.dir, d.depth * f * n);
        if (D.nrm) { const ph = Math.sin((p0x * d.dir.x + p0y * d.dir.y + p0z * d.dir.z) * 15 + d.seed) * 0.06 * d.depth * f; q.x += D.nrm[i * 3] * ph; q.y += D.nrm[i * 3 + 1] * ph; q.z += D.nrm[i * 3 + 2] * ph; }
        w += f * Math.min(1, d.depth * 6); }
      if (w > 0) { const h = (k) => { const x = Math.sin(p0x * 127.1 + p0y * 311.7 + p0z * 74.7 + k) * 43758.5; return x - Math.floor(x) - 0.5; }; const cw = Math.min(1, w);
        q.x += h(1) * 0.015 * cw; q.y += h(2) * 0.015 * cw; q.z += h(3) * 0.015 * cw; }
      r.copy(q).applyMatrix4(D.Mi); P.setXYZ(i, r.x, r.y, r.z);
      if (C && D.col) { const cw = Math.min(1, w), b0 = D.col[i * 3], b1 = D.col[i * 3 + 1], b2 = D.col[i * 3 + 2], lum = 0.3 * b0 + 0.6 * b1 + 0.1 * b2, glow = D.glow ? D.glow[i] : 0;
        let c0 = b0, c1 = b1, c2 = b2;
        if (glow > 0) { if (cw > 0.12) { c0 *= 0.25; c1 *= 0.25; c2 *= 0.25; G.array[i] = 0; } else G.array[i] = glow; }   // разбитая фара гаснет
        else if (glow < 0) { if (cw > 0.12) { const cr = Math.sin(p0x * 31 + p0z * 23) * Math.sin(p0y * 29 + p0x * 7) > 0.55; c0 = c1 = c2 = cr ? 0.5 : 0.18; } }   // стекло: матовое в трещинах
        else if (cw > 0.05 && lum > 0.02) { const k = 1 - 0.3 * cw, ln = ((p0y * 19 + Math.sin(p0x * 1.7 + p0z * 2.3) * 0.6) % 1 + 1) % 1, scr = cw > 0.35 && ln > 0.9 && Math.sin(Math.floor(p0y * 19) * 91.7) > -0.3;
          c0 = scr ? 0.32 : b0 * k; c1 = scr ? 0.33 : b1 * k; c2 = scr ? 0.34 : b2 * k; }
        C.setXYZ(i, c0, c1, c2); } }
    P.needsUpdate = true; if (C) C.needsUpdate = true; if (G) G.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); }
  GLX.stats.dentedCars = (GLX.stats.dentedCars || 0) + (v.dents.length === 1 ? 1 : 0);
}
// новая вмятина у машины трафика: точка — ближайшее к нашей машине место кузова, если мы рядом, иначе середина задетой зоны
const ZK = ['front', 'rear', 'left', 'right'];
function trafficDamage(t, v) {
  const D = t.dmg || {}; v.lastD = v.lastD || { front: 0, rear: 0, left: 0, right: 0 };
  for (const z of ZK) { const dz = (D[z] || 0) - v.lastD[z]; if (dz < 0.012) continue; v.lastD[z] = D[z] || 0;
    if (!v.bbox) { v.body.updateMatrixWorld(true); const bb = new THREE.Box3(); const inv = new THREE.Matrix4().copy(v.body.matrixWorld).invert();
      v.body.traverse(o => { if (o.isMesh && !o.userData.wheel) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))); } }); v.bbox = bb; }
    const bb = v.bbox, near = Math.hypot(LAT.X - tPos(t), car.x - t.s) < t.len / 2 + 4, yMid = Math.min(bb.max.y * 0.55, 1.1), pt = new THREE.Vector3(), dir = new THREE.Vector3();
    if (near) { v.body.updateMatrixWorld(true); pt.set(LAT.X, 0.7, -car.x); v.body.worldToLocal(pt); pt.clamp(bb.min, bb.max); }
    else pt.set(z === 'front' ? bb.max.x : z === 'rear' ? bb.min.x : (bb.min.x + bb.max.x) / 2 + (Math.random() - 0.5) * (bb.max.x - bb.min.x) * 0.5, yMid, z === 'left' ? bb.min.z : z === 'right' ? bb.max.z : (Math.random() - 0.5) * (bb.max.z - bb.min.z) * 0.5);
    // зона говорит, в какую грань пришёлся удар; у «лево/право» трафика ось z кузова смотрит вправо от его хода
    if (z === 'front') { pt.x = bb.max.x; dir.set(-1, -0.1, -pt.z * 0.2); } else if (z === 'rear') { pt.x = bb.min.x; dir.set(1, -0.1, -pt.z * 0.2); }
    else if (z === 'left') { pt.z = bb.min.z; dir.set(0, -0.05, 1); } else { pt.z = bb.max.z; dir.set(0, -0.05, -1); }
    pt.y = clamp(pt.y, 0.45, yMid + 0.2);
    dentVehicle(v, pt, dir, Math.min(0.5, 0.05 + dz * 1.3), Math.min(1.3, 0.4 + Math.sqrt(dz) * 1.1)); }
  if (v.V || v.police) for (const z of ['front', 'rear']) if ((D[z] || 0) > 0.5) detachTraffic(t, v, z);
}
function updateTraffic(dt) {
  const seen = new Set();
  for (const t of traffic) { const v = vehicleFor(t); seen.add(t); const yaw = tYaw(t);
    v.root.position.set(tPos(t), 0, -t.s); v.root.rotation.y = -yaw;
    const D = t.dmg || {}; v.root.rotation.z = (D.left - D.right || 0) * 0.04; v.body.position.x = 0;
    if (v.wheels.length) spinWheels(v, t.crashed ? 0 : (t.vNow || 0), 0, dt);
    trafficDamage(t, v);
    v.root.visible = Math.abs(t.s - car.x) < 320;
    if (v.flash) v.chase = t.police && GAME.police && GAME.police.state === 'chase'; }
  for (const [t, v] of tMap) if (!seen.has(t)) { scene.remove(v.root); tMap.delete(t); const i = flashers.indexOf(v.flash); if (i >= 0) flashers.splice(i, 1); }
  // стоящая полиция у камер
  const want = new Set();
  for (const sp of policeSpots()) { if (Math.abs(sp.s - car.x) > 320) continue; const key = sp.s; want.add(key); let v = spotCars.get(key); if (!v) { v = makePoliceLow(); v.body.scale.set(4.55 / v.V.L, 0.94, 1.78 / v.V.W); spotCars.set(key, v); }
    const X = cx(sp.s) + halfAt(sp.s) + 2.4; v.root.position.set(X, 0, -sp.s); v.root.rotation.y = -Math.atan((cx(sp.s + 1) - cx(sp.s - 1)) / 2); v.chase = false; }
  for (const [k, v] of spotCars) if (!want.has(k)) { scene.remove(v.root); spotCars.delete(k); const i = flashers.indexOf(v.flash); if (i >= 0) flashers.splice(i, 1); }
  // мигалки: у погони — красный и синий попеременно, у стоящих — редкое синее
  const ph = GAME.t * 6;
  for (const [, v] of [...tMap, ...spotCars]) if (v.flash) { const on = v.chase; const p = (ph + v.flash.ph) % 2; v.flash.red.emissiveIntensity = on ? (p < 1 ? 3 : 0.05) : 0; v.flash.blue.emissiveIntensity = on ? (p < 1 ? 0.05 : 3) : 0; }
}

// ---------- следы шин, брызги, дым ----------
let skidMesh = null, skidN = -1, ptsMesh = null;
// следы колёс: геометрия на весь кольцевой буфер создана один раз; в кадре дописываются только новые отрезки
// (загрузка в видеокарту — только изменённый кусок), бледнение по возрасту считает шейдер
let trkMesh = null, trkDone = 0; const TRK_COL = [[0, 0, 0, 0], [0.13, 0.09, 0.05, 0.55], [0.05, 0.03, 0.015, 0.6], [0.4, 0.46, 0.55, 0.6], [0.035, 0.065, 0.015, 0.45]];   // альбедо темнее покрытия: след освещается как земля и вечером темнеет вместе с ней
function updateTracks() {
  if (!trkMesh) { const n = TRK_MAX * 6, g = new THREE.BufferGeometry();
    const nrm = new Float32Array(n * 3); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    for (const [k, sz] of [['position', 3], ['color', 4], ['aT', 1]]) { const a = new THREE.BufferAttribute(new Float32Array(n * sz), sz); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
    m.onBeforeCompile = (sh) => { sh.uniforms.uNow = GLX.trkNow; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aT; uniform float uNow; varying float vFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = clamp(1.0 - (uNow - aT) / 40.0, 0.0, 1.0);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;'); };
    m.customProgramCacheKey = () => 'tracks'; trkMesh = new THREE.Mesh(g, m); trkMesh.renderOrder = 4; trkMesh.frustumCulled = false; trkMesh.receiveShadow = true; scene.add(trkMesh); }
  GLX.trkNow.value = GAME.t;
  if (TRK.n < trkDone) { trkDone = 0; const P = trkMesh.geometry.attributes.position; P.array.fill(0); P.needsUpdate = true; }   // новый заезд
  if (TRK.n === trkDone) return;
  const from = Math.max(trkDone, TRK.n - TRK_MAX), P = trkMesh.geometry.attributes.position, C = trkMesh.geometry.attributes.color, T = trkMesh.geometry.attributes.aT, w = 0.11;
  // ленточка: начало отрезка с нормалью конца предыдущего, поэтому соседние отрезки сходятся краем, а не перехлёстом
  let lo = 1e9, hi = -1;
  for (let q = from; q < TRK.n; q++) { const i = q % TRK_MAX, x1 = TRK.X1[i], s1 = TRK.S1[i], x2 = TRK.X2[i], s2 = TRK.S2[i], ax = TRK.N1[i * 2] * w, as = TRK.N1[i * 2 + 1] * w, bx = TRK.N2[i * 2] * w, bs = TRK.N2[i * 2 + 1] * w, col = TRK_COL[TRK.k[i]];
    const V = [[x1 + ax, s1 + as], [x1 - ax, s1 - as], [x2 - bx, s2 - bs], [x1 + ax, s1 + as], [x2 - bx, s2 - bs], [x2 + bx, s2 + bs]];
    for (let v = 0; v < 6; v++) { const o = i * 6 + v; P.array[o * 3] = V[v][0]; P.array[o * 3 + 1] = 0.03; P.array[o * 3 + 2] = -V[v][1]; C.array.set(col, o * 4); T.array[o] = TRK.t[i]; }
    lo = Math.min(lo, i); hi = Math.max(hi, i); }
  for (const A of [P, C, T]) { A.clearUpdateRanges(); A.addUpdateRange(lo * 6 * A.itemSize, (hi - lo + 1) * 6 * A.itemSize); A.needsUpdate = true; }
  trkDone = TRK.n; GLX.stats.tracks = Math.min(TRK.n, TRK_MAX);
}
function updateSkids() {
  if (SKIDS.length === skidN && skidN >= 0) return; skidN = SKIDS.length;
  const pos = [], col = [], w = 0.12;
  for (let i = 1; i < SKIDS.length; i++) { const p = SKIDS[i]; let j = i - 1; while (j >= 0 && j >= i - 6 && SKIDS[j].q !== p.q) j--; if (j < 0 || SKIDS[j].q !== p.q) continue; const o = SKIDS[j];
    const dx = p.X - o.X, ds = p.s - o.s, L = Math.hypot(dx, ds) || 1, nx = -ds / L * w, ns = dx / L * w, a = 0.55 * Math.min(p.a, o.a);
    const A = [o.X + nx, -(o.s + ns)], B = [o.X - nx, -(o.s - ns)], C = [p.X - nx, -(p.s - ns)], D = [p.X + nx, -(p.s + ns)];
    for (const q of [A, B, C, A, C, D]) { pos.push(q[0], 0.025, q[1]); col.push(0.07, 0.07, 0.08, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  if (skidMesh) { skidMesh.geometry.dispose(); skidMesh.geometry = g; }
  else { skidMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 })); skidMesh.renderOrder = 5; skidMesh.frustumCulled = false; scene.add(skidMesh); }
}
function dotTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
const parseCol = (s) => { if (Array.isArray(s)) return [s[0] / 255, s[1] / 255, s[2] / 255]; const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(String(s)); if (m) return [m[1] / 255, m[2] / 255, m[3] / 255]; tmpC.set(s); return [tmpC.r, tmpC.g, tmpC.b]; };
// осколки после удара: стекло, пластик и краска разлетаются, падают на асфальт и лежат, пока логика их не уберёт
let debrisIM = null; const DEB_MAX = 220, dM = new THREE.Matrix4(), dQ = new THREE.Quaternion(), dE = new THREE.Euler(), dS = new THREE.Vector3(), dP = new THREE.Vector3(), dC = new THREE.Color();
function updateDebris(dt) {
  if (!debrisIM) { debrisIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 0.66), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3, envMap: envTex, envMapIntensity: 0.6 }), DEB_MAX);
    debrisIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); debrisIM.frustumCulled = false; debrisIM.castShadow = false; scene.add(debrisIM); }
  const L = GAME.debris || []; let n = 0;
  for (const p of L) { if (n >= DEB_MAX) break;
    if (p.y3 === undefined) { p.y3 = 0.5 + Math.random() * 0.5; p.vy3 = 1.5 + Math.random() * 3.5; p.tilt = Math.random() * 6; }
    if (p.y3 > 0.012 || p.vy3 > 0) { p.vy3 -= 9.8 * dt; p.y3 = Math.max(0.012, p.y3 + p.vy3 * dt); if (p.y3 <= 0.012) { p.vy3 = 0; p.tilt = 0; } }
    const sz = p.sz * Math.min(1, p.life * 1.5);
    dE.set(p.tilt, p.rot, p.tilt * 0.7); dQ.setFromEuler(dE); dS.set(sz, sz, sz); dP.set(p.X, p.y3, -p.s); dM.compose(dP, dQ, dS); debrisIM.setMatrixAt(n, dM);
    const glass = typeof p.col === 'string' && p.col.startsWith('rgba'); dC.set(glass ? '#cfe6f2' : p.col); debrisIM.setColorAt(n, dC); n++; }
  debrisIM.count = n; debrisIM.instanceMatrix.needsUpdate = true; if (debrisIM.instanceColor) debrisIM.instanceColor.needsUpdate = true; GLX.stats.debris = n;
}
// ---------- листья на дороге осенью ----------
// Лежат там же, где в 2D (те же хэши по метру трассы), но крупнее, чтобы их было видно сверху. Машина на скорости поднимает
// именно те листья, по которым проехала: лист исчезает с асфальта и взлетает из-под колёс; случайных листьев из ниоткуда нет.
let leafIM = null; const leafTaken = new Set(); let leafTrack = null;
const LEAF_COL = ['#e2b23a', '#d6752b', '#b8452a', '#c99a32'];
function leafAt(s, k) {
  const se = seasonAt(s), lk = lookAt(s); if (se > 1.5 || lk[lk[2] > 0.5 ? 1 : 0] >= 4) return null;
  if (hash(s * 3.1 + k) > 0.55 * (1.5 - se) * 1.6) return null;
  return { X: cx(s) + (hash(s * 7.7 + k) - 0.5) * (halfAt(s) * 2 + 2), s: s + hash(s + k * 9), rot: hash(s * k + 1) * 3, col: LEAF_COL[(k + (s & 1)) % 4] };
}
function updateLeaves(dt) {
  if (!leafIM) { leafIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }), 900); leafIM.frustumCulled = false; leafIM.renderOrder = 3; leafIM.receiveShadow = true; leafIM.count = 0; scene.add(leafIM); }
  if (leafTrack !== TRACK || car.x < 1) { leafTaken.clear(); leafTrack = TRACK; }
  let n = 0; const v = car.vx, hx = Math.sin(LAT.psi), hy = Math.cos(LAT.psi);
  for (let s = Math.floor(car.x - 20); s <= car.x + 150 && n < 900; s++) for (let k = 0; k < 5; k++) {
    const id = s * 8 + k; if (leafTaken.has(id)) continue; const L = leafAt(s, k); if (!L) continue;
    // проехали по листу: он взлетает из-под машины
    const dS = L.s - car.x, dX = L.X - LAT.X, fwd = dS * hy + dX * hx, lat = dX * hy - dS * hx;
    if (v > 8 && Math.abs(fwd) < 2.6 && Math.abs(lat) < 1.3) { leafTaken.add(id); tLeaves.push({ s: L.s, X: L.X, vs: v * 0.4, vX: (Math.random() - 0.5) * 6, rot: L.rot, vr: (Math.random() - 0.5) * 10, life: 1.5, col: L.col }); continue; }
    tmpP.set(L.X, 0.05, -L.s); tmpQ.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, L.rot); tmpS.set(1, 1, 1); tmpM.compose(tmpP, tmpQ, tmpS); leafIM.setMatrixAt(n, tmpM); leafIM.setColorAt(n, tmpC.set(L.col)); n++; }
  leafIM.count = n; leafIM.instanceMatrix.needsUpdate = true; if (leafIM.instanceColor) leafIM.instanceColor.needsUpdate = true; GLX.stats.leaves = n;
}
// придорожные столбики: белые с чёрной полосой, метр высотой, каждые 25 м по обе стороны; сбитый лежит на обочине
let postIM = null, postBandIM = null;
function updatePosts() {
  if (!postIM) { const geo = new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(0, 0.5, 0), band = new THREE.BoxGeometry(0.125, 0.22, 0.125).translate(0, 0.82, 0);
    postIM = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }), 64); postBandIM = new THREE.InstancedMesh(band, new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5, emissive: 0x000000 }), 64);
    for (const m of [postIM, postBandIM]) { m.frustumCulled = false; m.castShadow = true; m.count = 0; scene.add(m); } }
  let n = 0; const P = GAME.posts || {};
  for (let s = Math.floor((car.x - 40) / 25) * 25; s <= car.x + 420 && n < 64; s += 25) { if (nearFord(s, 5) || s < 0 || s > TRACK_LEN) continue;
    for (const side of [-1, 1]) { const k = P[s * side], X = cx(s) + side * (halfAt(s) + 1.2), road = Math.atan((cx(s + 1) - cx(s - 1)) / 2);
      tmpP.set(X + (k ? side * 0.5 : 0), k ? 0.06 : 0, -s); if (k) tmpQ.setFromEuler(new THREE.Euler(-Math.PI / 2 * k.dir, road, side * 0.3)); else tmpQ.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -road);
      tmpS.set(1, 1, 1); tmpM.compose(tmpP, tmpQ, tmpS); postIM.setMatrixAt(n, tmpM); postBandIM.setMatrixAt(n, tmpM); n++; } }
  postIM.count = postBandIM.count = n; postIM.instanceMatrix.needsUpdate = postBandIM.instanceMatrix.needsUpdate = true; GLX.stats.posts = n;
}
function updateParticles() {
  const pos = [], col = [], size = [];
  for (const p of tSpray) { pos.push(p.X, 0.25, -p.s); const c = parseCol(p.col); col.push(c[0], c[1], c[2], Math.min(1, p.life * 2.5) * (p.a || 1) * 0.9); size.push(p.r * 2.2); }
  for (const p of SMOKE3) { pos.push(p.X, p.z, -p.s); const c = p.col, a = Math.min(1, (2.2 - p.life) * 3) * p.life / 2.2; col.push(c[0] / 255, c[1] / 255, c[2] / 255, 0.16 * a); size.push(p.r * 2.4); }   // клуб появляется и тает, каждый почти прозрачный
  for (const p of tLeaves) { pos.push(p.X, 0.15 + Math.sin(Math.min(1, (1.5 - p.life) / 1.5) * Math.PI) * 1.3, -p.s); const c = parseCol(p.col); col.push(c[0], c[1], c[2], Math.min(1, p.life)); size.push(0.25); }
  if (!ptsMesh) {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: dotTex() }, scale: { value: 800 } },
      vertexShader: 'attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < 0.01) discard; }' });
    ptsMesh = new THREE.Points(new THREE.BufferGeometry(), mat); ptsMesh.frustumCulled = false; ptsMesh.renderOrder = 6; scene.add(ptsMesh); }
  const g = ptsMesh.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  ptsMesh.material.uniforms.scale.value = renderer.domElement.height * 0.9;
}

// ---------- свет, ночь, погода ----------
let headL = [], lampLights = [];
function setupLights() {
  hemi = new THREE.HemisphereLight(0xdcecff, 0x5a6a3a, 1.5); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff2dc, 3.0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 80; sc.bottom = -60; sc.near = 1; sc.far = 220; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  for (const sd of [-1, 1]) { const l = new THREE.SpotLight(0xfff4e0, 0, 70, 0.36, 0.75, 1.2);   /* ближний свет: верх конуса в мягкой полутени — задний борт фуры впереди не горит розовым прямоугольником */ scene.add(l, l.target); headL.push(l); }
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 34, 1.6); scene.add(l); lampLights.push(l); }
}
const SKY_D = new THREE.Color(0x9cc4e8), SKY_N = new THREE.Color(0x0c1428), FOG_D = new THREE.Color(0xdbe8f1), FOG_N = new THREE.Color(0x1a2234);
let skyCv = null, skyTex = null, skyKey = '';
const FOG_GREY = new THREE.Color(0x9aa2aa), SKY_GREY = new THREE.Color(0x7d8791);
function skyTexture(night, fogCol, wetSky = 0, topCol = null) {   // вертикальный градиент: сверху небо фазы суток, к горизонту цвет тумана
  const key = night.toFixed(2) + fogCol.getHexString() + wetSky.toFixed(2) + (topCol ? topCol.getHexString() : ''); if (key === skyKey) return skyTex; skyKey = key;
  if (!skyCv) { skyCv = document.createElement('canvas'); skyCv.width = 4; skyCv.height = 256; skyTex = new THREE.CanvasTexture(skyCv); skyTex.colorSpace = THREE.SRGBColorSpace; }
  const x = skyCv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256), top = (topCol ? topCol.clone() : SKY_D.clone().lerp(SKY_N, night)).lerp(SKY_GREY, 0.85 * wetSky);
  g.addColorStop(0, '#' + top.clone().multiplyScalar(0.85).getHexString()); g.addColorStop(0.55, '#' + top.getHexString()); g.addColorStop(1, '#' + fogCol.getHexString()); x.fillStyle = g; x.fillRect(0, 0, 4, 256); skyTex.needsUpdate = true; return skyTex;
}
// ---------- горизонт: полоса дальнего леса ----------
// Кольцо радиусом 540 м вокруг камеры с силуэтами крон: за краем земли видна стена леса в дымке, а не пустая равнина.
let treeline = null, tlKey = '';
function updateTreeline(night, wet, fogW = 0) {
  if (!treeline) {
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 128; const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(6, 1); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.03, side: THREE.BackSide, fog: false, depthWrite: true });   /* без тумана: в дождь туман красил полосу в белёсый «картон» светлее неба (скрин Ильи 19.12); дымку даёт тёмный тон */
    treeline = new THREE.Mesh(new THREE.CylinderGeometry(540, 540, 30, 96, 1, true), m); treeline.renderOrder = -2; treeline.userData.cv = cv; treeline.userData.tex = tex; scene.add(treeline); }
  const lk = lookAt(Math.min(TRACK_LEN, car.x + 400)), look = lk[lk[2] > 0.5 ? 1 : 0], key = look + (night > 0.5 ? 'n' : 'd');
  if (key !== tlKey) { tlKey = key; const cv = treeline.userData.cv, x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height);
    const leaf = (LEAF[look] || LEAF[0]).filter(c => new THREE.Color(c).getHSL({}).l < 0.7), con = CONIFER[look] || CONIFER[0]; let sd = 7; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    x.fillStyle = con; x.fillRect(0, 108, cv.width, 20);   // сплошная полоса подлеска, чтобы между кронами не просвечивало небо
    for (let i = 0; i < 520; i++) { const px = r() * cv.width, conif = r() < 0.45, h = 34 + r() * 50, w = conif ? 10 + r() * 8 : 18 + r() * 22; x.fillStyle = conif ? con : leaf[Math.floor(r() * leaf.length)];
      x.globalAlpha = 1; x.beginPath(); if (conif) { x.moveTo(px - w / 2, 128); x.lineTo(px, 128 - h); x.lineTo(px + w / 2, 128); } else x.ellipse(px, 128 - h * 0.6, w / 2, h * 0.45, 0, 0, 7), x.rect(px - w / 2, 128 - h * 0.6, w, h * 0.6); x.fill();
      // дальние кроны темнее снизу
      x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(px - w / 2, 128 - h * 0.25, w, h * 0.25); }
    treeline.userData.tex.needsUpdate = true; }
  treeline.position.set(camera.position.x, 13, camera.position.z);
  // в тумане полоса за пределом видимости: тает вместе с дальним планом, а не стоит чёткой тёмной стеной над туманным полем (стенд 19.12, трасса 1001 на 130)
  treeline.material.opacity = clamp(1 - 1.4 * fogW, 0, 1); treeline.visible = treeline.material.opacity > 0.03;
  // материал без освещения: ночью и в сумерках полосу гасим вместе со светом, иначе ночью стояла яркая «картонка» (осмотр кадров 18.12)
  const k = (1 - 0.86 * night) * (1 - 0.4 * wet) * 0.72; treeline.material.color.setRGB(k * (1 - 0.1 * night), k * (1 - 0.05 * night), k * 1.04);   // дальний лес темнее ближнего и чуть синее: воздушная перспектива
  if (SPR.mat) { const kt = Math.pow(clamp((SPR.L ?? 1) * 1.15, 0.05, 1), 1.3) * (1 - 0.15 * wet); SPR.mat.color.setRGB(kt * (1 - 0.12 * night), kt * (1 - 0.04 * night), kt); SPR.soft.color.copy(SPR.mat.color); }   // спрайты деревьев без освещения: гасим вместе со светом
}
// ---------- мокрый асфальт ----------
// Блестит: у плиток земли меньше шероховатость, тёмный асфальт отражает небо. Кругов от капель на земле нет: сверху они выглядели как мишени.
function updateRain(dt) {
  for (const T of [tileFar, tileNear]) { const m = T.mesh.material; m.roughness = 0.95 - 0.55 * Math.min(1, ENV.wet); m.envMap = envTex; m.envMapIntensity = 0.9 * Math.min(1, ENV.wet); }   // сухая земля небо не отражает: иначе снег и вечерний свет белеют
  GROUND_U.uWet.value = Math.min(1, ENV.wet); GROUND_U.uRain.value = Math.min(1, rainAmt()); GROUND_U.uTime.value = GAME.t;
}
// ---------- палитра суток ----------
// Опорные точки по часам: верх неба, горизонт (он же цвет дымки), цвет солнца, небо и земля для рассеянного света, утренний туман.
// Утро — розово-персиковый горизонт, низкое солнце справа, лёгкая дымка; день — голубое небо, высокое белое солнце;
// вечер — оранжевый закат, низкое солнце слева, длинные тени; ночь — тёмно-синее небо, лунный свет.
const PAL = [
  [0.0, 0x070d1c, 0x1a2234, 0x9fb4ff, 0x2a3550, 0x10141c, 0], [4.8, 0x0b1328, 0x2a3048, 0x9fb4ff, 0x2f3a58, 0x12161e, 0.3],
  [6.2, 0x6f8cc0, 0xe9c3cc, 0xffd6b8, 0xc4d2f0, 0x4a4c48, 1], [7.7, 0x8db6e6, 0xeed8dc, 0xffe6cc, 0xd4e0f4, 0x55584a, 0.85],
  [10.5, 0x7fb0e6, 0xdbe8f1, 0xfff2dc, 0xdcecff, 0x5a6a3a, 0], [15.0, 0x7fb0e6, 0xdbe8f1, 0xfff2dc, 0xdcecff, 0x5a6a3a, 0],
  [16.8, 0x6c8fc4, 0xf3c28e, 0xffc078, 0xe8d6c0, 0x6a5a38, 0], [17.8, 0x3d4f7a, 0xf08a4b, 0xff8a45, 0xc9a08a, 0x4a3a2a, 0.15],
  [19.2, 0x141c38, 0x3a3048, 0x9fb4ff, 0x3a3a58, 0x14161e, 0], [24.0, 0x070d1c, 0x1a2234, 0x9fb4ff, 0x2a3550, 0x10141c, 0]];
const palTmp = new THREE.Color(), PALOUT = { top: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color(), hs: new THREE.Color(), hg: new THREE.Color(), mist: 0 };
function palette(t) {
  let i = 0; while (i < PAL.length - 2 && PAL[i + 1][0] <= t) i++; const A = PAL[i], B = PAL[i + 1], k = clamp((t - A[0]) / (B[0] - A[0]), 0, 1);
  ['top', 'hor', 'sun', 'hs', 'hg'].forEach((n, j) => PALOUT[n].setHex(A[j + 1]).lerp(palTmp.setHex(B[j + 1]), k)); PALOUT.mist = A[6] + (B[6] - A[6]) * k; return PALOUT;
}
function updateLights(P, L) {
  const night = clamp(1 - L * 1.6, 0, 1); SPR.L = L;
  const pal = palette(ENV.tod), el = sunElev();
  // низкое солнце утром и вечером светит по касательной и почти не освещает землю сверху: добавляем ему и небу силы, чтобы фазы были цветными, а не тёмными
  const low = el > 0 ? 1 - Math.min(1, el / 0.55) : 0;
  sun.intensity = (3.0 * L) * (1 + 0.9 * low) + 0.25 * night + (ENV.bolt || 0) * 2.5; /* молния подсвечивает сцену */ sun.color.copy(pal.sun); hemi.intensity = (0.35 + 1.15 * L) * (1 + 0.35 * low); hemi.color.copy(pal.hs); hemi.groundColor.copy(pal.hg);
  // солнце идёт с востока (справа от трассы) на запад: утром и вечером низко, тени длинные и в разные стороны; ночью свет луны сверху
  const a = (ENV.tod - 6) / 12 * Math.PI, dir = el > -0.05 ? new THREE.Vector3(Math.cos(a) * 0.9, Math.max(0.45, el * 1.1), 0.45) : new THREE.Vector3(0.3, 0.85, 0.4);
  dir.normalize(); sun.target.position.set(LAT.X, 0, -car.x - 20); sun.position.copy(sun.target.position).addScaledVector(dir, 90);

  // туман: дымка у края видимости, сильнее в тумане, дожде и снегопаде
  const fogW = ENV.weather === 'fog' ? ENV.wInt : isPrecip() ? ENV.wInt * (ENV.weather === 'storm' ? 0.3 : 0.2) : 0;
  // видимость до 420 м: на пологой камере дорогу видно далеко, дымка только у горизонта
  // дальность до 620 м: дымка набирается с 190 м; на 540 м стоит невысокая полоса дальнего леса в дымке, за ней земли не видно; в непогоду ближе
  const far = 620 * (1 - 0.65 * fogW), wetSky = (isPrecip() || ENV.weather === 'fog') ? ENV.wInt * (ENV.weather === 'storm' ? 1.2 : 1) : 0;
  // утром лёгкий туман ближе к машине; цвет дымки — горизонт фазы суток, в непогоду серее
  const mist = pal.mist * (1 - wetSky), farM = far * (1 - 0.35 * mist);
  scene.fog.color.copy(pal.hor).lerp(FOG_GREY, 0.7 * wetSky * (1 - night)); scene.fog.near = farM * (0.32 - 0.22 * fogW - 0.18 * mist); scene.fog.far = farM;
  // в дождь и снег пасмурно: солнце слабее, тени мягче, небо серое
  sun.intensity *= 1 - 0.45 * wetSky;
  updateTreeline(night, wetSky, fogW);
  scene.background = skyTexture(night, scene.fog.color, wetSky, pal.top);
  // фары своей машины ночью
  const on = night > 0.25 && GAME.lightsF > 0, fw = [Math.sin(LAT.psi), Math.cos(LAT.psi)], rt = [Math.cos(LAT.psi), -Math.sin(LAT.psi)];
  headL.forEach((l, i) => { const sd = i ? 1 : -1, x = LAT.X + fw[0] * 2.3 + rt[0] * sd * 0.7, s = car.x + fw[1] * 2.3 + rt[1] * sd * 0.7;
    l.intensity = on ? (GAME.lightsF === 1 && i ? 0 : 520) * night : 0; l.position.set(x, 0.85, -s); l.target.position.set(x + fw[0] * 16, -0.6, -(s + fw[1] * 16)); });
  // фонари в посёлках: светятся головы, ближние четыре дают свет на дорогу
  if (GLX.lampMat) GLX.lampMat.emissiveIntensity = night * 2.2;
  if (headPoolMat) headPoolMat.opacity = 0.42 * clamp((night - 0.15) / 0.5, 0, 1);   // фары трафика неяркие и только в темноте
  if (winMat) winMat.emissiveIntensity = night * 0.55;
  const near = lampHeads.filter(h => Math.abs(h.s - car.x) < 90 && !(GAME.poleKnock && GAME.poleKnock.has(h.o))).sort((a, b) => Math.abs(a.s - car.x - 15) - Math.abs(b.s - car.x - 15)).slice(0, 4);
  lampLights.forEach((l, i) => { const h = near[i]; if (h && night > 0.2) { l.position.copy(h.v); l.position.y -= 0.3; l.intensity = 260 * night * [1, 1, 0.75, 0.5][i]; } else l.intensity = 0; });
  // пятна света под всеми фонарями до горизонта: настоящих источников четыре, и за ними улица обрывалась в темноту прямой границей
  // (детектор швов стенда, въезд в город на 1001). Пятно — плоская подложка со светлым краем к центру, тёплый цвет, складывается со светом
  lampPools(night);
}
let lampPoolIM = null;
function lampPools(night) {
  if (!lampPoolIM) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let k = 0; k <= 10; k++) { const r = k / 10; g.addColorStop(r, `rgba(255,205,140,${(Math.exp(-r * r * 2) * (1 - r)).toFixed(3)})`); }   /* гаусс: пятна соседних фонарей сливаются в ровный свет, без полос поперёк улицы */ x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    lampPoolIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10, fog: true }), 96);
    lampPoolIM.frustumCulled = false; lampPoolIM.renderOrder = 3; lampPoolIM.count = 0; scene.add(lampPoolIM); }
  const on = clamp((night - 0.2) / 0.4, 0, 1); lampPoolIM.material.opacity = 0.11 * on; let n = 0;
  if (on > 0) for (const h of lampHeads) { if (n >= 96) break; if (h.s < car.x - 60 || h.s > car.x + 420 || (GAME.poleKnock && GAME.poleKnock.has(h.o))) continue;
    tmpP.set(h.v.x, 0.05, h.v.z); tmpQ.identity(); tmpS.set(90, 1, 90); tmpM.compose(tmpP, tmpQ, tmpS); lampPoolIM.setMatrixAt(n++, tmpM); }
  lampPoolIM.count = n; lampPoolIM.instanceMatrix.needsUpdate = true;
}

// ---------- камера: та же, что у Canvas 2D (TCAM), со смещённым центром кадра ----------
function updateCamera(W, H, P) {
  const C = TCAM, Hf = 2 * Math.max(C.Hc, H - C.Hc);
  camera.fov = 2 * Math.atan(Hf / 2 / C.f) * 180 / Math.PI; camera.aspect = W / Hf; camera.near = 0.5; camera.far = 1000;
  camera.setViewOffset(W, Hf, 0, Hf / 2 - C.Hc, W, H);
  camera.position.set(C.camX, C.h, -C.camS); camera.rotation.set(-P.th, 0, 0);
  camera.updateProjectionMatrix();
}

// ---------- своя машина ----------
let zonesKey = '';
function updateMe(dt) {
  if (!me) { me = makeCar(GAME.color || '#b7bcc2', true); me.color = GAME.color;
    // тень своей машины отбрасывает упрощённый кузов (несколько сотен треугольников) вместо модели в 190 тыс.: в проходе тени деталей не видно
    me.root.traverse(o => { if (o.isMesh) o.castShadow = false; });
    const G = variantGeo('suv'), sm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), px = new THREE.Group();
    for (const k of ['paint', 'glass', 'dark']) if (G[k]) { const m = new THREE.Mesh(G[k], sm); m.castShadow = true; m.renderOrder = -1; px.add(m); }
    px.rotation.y = Math.PI / 2; px.scale.set(4.68 / G.V.L, 1.0, 1.9 / G.V.W); me.root.add(px); }
  if (me.color !== GAME.color) { me.paint.color.set(GAME.color); me.color = GAME.color; }
  const hAir = Math.max(0, car.y - ground(car.x) - 0.62), Z = GAME.zones;
  // на трамплине машина едет по видимой насыпи и наклоняется по ней; холмов в 3D нет, поэтому их наклон из тангажа вычитаем
  DU.uDirt.value = GAME.dirt || 0; DU.uSnow.value = GAME.snowRoof || 0;
  me.root.position.set(LAT.X, jumpH(car.x) + hAir - (Z.under || 0) * 0.12, -car.x); me.root.rotation.order = 'YXZ'; me.root.rotation.y = -LAT.psi; me.root.rotation.x = clamp((car.th || 0) - Math.atan(slope(car.x) - jumpSlope(car.x)), -0.6, 0.6) * Math.cos(LAT.psi);
  spinWheels(me, car.vx, LAT.delta || 0, dt);
  updateDents(); updateOwnParts();
  // разбитые фары и фонари гаснут целиком (GAME.lightsF/R из логики повреждений)
  me.body.traverse(o => { if (o.isMesh && o.parent === me.body && o.material.userData.dentKind === 'LAMP' && o.material !== me.tail) o.material.emissiveIntensity = (/tail/.test(o.material.name) ? GAME.lightsR : GAME.lightsF) > 0 ? (o.material.userData.e0 ??= o.material.emissiveIntensity) : 0; });
  if (me.tail) me.tail.emissiveIntensity = GAME.lightsR === 0 ? 0 : INP.brake && GAME.running ? 2.2 : 0.6;
}


// ---------- гараж: та же модель, что в заезде, крутится и вращается пальцем ----------
let pv = null;
function setupPreview() {
  const old = document.getElementById('preview'); if (!old) return;
  const cv = document.createElement('canvas'); cv.id = 'preview3d'; cv.className = old.className; cv.style.cssText = 'display:block;margin:0 auto;width:min(80vw,600px);height:min(24vh,220px);touch-action:none';
  old.style.display = 'none'; old.parentNode.insertBefore(cv, old);
  let r2; try { r2 = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { old.style.display = ''; cv.remove(); return; }
  r2.outputColorSpace = THREE.SRGBColorSpace; r2.toneMapping = THREE.ACESFilmicToneMapping; r2.setClearColor(0x000000, 0);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xeef4ff, 0x404040, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(3, 6, 4); sc.add(d);
  const g = src.clone(true), paint = src.userData.paint.clone(); paint.envMap = envTex; paint.metalness = 0.55; paint.roughness = 0.3; paint.envMapIntensity = 0.7;
  g.traverse(o => { if (o.isMesh && o.material.name === 'paint') o.material = paint; });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(2.7, 40), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 })); shadow.rotation.x = -Math.PI / 2; shadow.scale.set(1, 0.48, 1); shadow.position.y = 0.01;
  const turn = new THREE.Group(); turn.add(g, shadow); sc.add(turn); pvCar = g;
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50); cam.position.set(6.2, 2.4, 6.2); cam.lookAt(0, 0.6, 0);
  let ang = -0.6, drag = null, vel = 0.25;
  cv.addEventListener('pointerdown', e => { drag = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
  cv.addEventListener('pointermove', e => { if (drag === null) return; const dx = e.clientX - drag; drag = e.clientX; ang += dx * 0.012; vel = dx * 0.012 * 60; });
  const up = () => { drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  let last = performance.now();
  const loop = () => { requestAnimationFrame(loop); const st = document.getElementById('start'); if (!st || st.style.display === 'none') return;
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { r2.setPixelRatio(dpr); r2.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    if (drag === null) { vel += (0.25 - vel) * Math.min(1, dt * 2); ang += vel * dt; }
    paint.color.set(GAME.color || '#b7bcc2'); turn.rotation.y = ang; r2.render(sc, cam); };
  loop(); pv = { cv, sc };
}

// ---------- кадр ----------
let lastT = 0, inited = false;
GLX.frame = function (W, H, P) {
  if (!GLX.ok) return false;
  const now = performance.now(), dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 1 / 60; lastT = now;
  // разрешение под скорость устройства: кадр дольше 19 мс полторы секунды — рисуем мельче (до 55%), быстрее 13 мс три секунды — крупнее
  const fdt = now - (GLX.prevNow || now); GLX.prevNow = now; if (fdt > 0 && fdt < 200) GLX.ema = (GLX.ema || 16) * 0.95 + fdt * 0.05;
  GLX.slowT = GLX.ema > 19 ? (GLX.slowT || 0) + dt : 0; GLX.fastT = GLX.ema < 13 ? (GLX.fastT || 0) + dt : 0;
  if (GLX.slowT > 1.5 && GLX.scale > 0.71) { GLX.scale = Math.max(0.7, GLX.scale * 0.88); GLX.slowT = 0; }
  if (GLX.fastT > 3 && GLX.scale < 1) { GLX.scale = Math.min(1, GLX.scale * 1.12); GLX.fastT = 0; }
  if (GLX.lockScale) GLX.scale = GLX.lockScale;   // снимки-эталоны: разрешение не зависит от скорости машины, на которой идёт тест
  const rw = Math.round(W * GLX.scale), rh = Math.round(H * GLX.scale);
  if (renderer.domElement.width !== rw || renderer.domElement.height !== rh) renderer.setSize(rw, rh, false);
  if (staticTrack !== TRACK) { buildStatic(); tileFar.track = null; tileNear.track = null; }
  updateGround(P); syncRampTiles(); treeShadows(); updateCamera(W, H, P); updateLights(P, P.L);
  updateMe(dt); updateTraffic(dt); updateCans(); updateSkids(); emitSmoke3D([], null); updateParticles(); updateDebris(dt); stepParts(dt); updateRain(dt); updateLeaves(dt); updatePosts(); updateTracks(); updateFences(); updatePoles();
  renderer.render(scene, camera);
  const ri = renderer.info.render; GLX.stats.calls = ri.calls; GLX.stats.tris = ri.triangles;
  return true;
};
GLX.setQuality = (hi) => renderer && renderer.setPixelRatio(1);
// для тестов: точка мира на экран той же камерой и сводка по сцене
GLX.project = (X, s, y = 0) => { const v = new THREE.Vector3(X, y, -s).project(camera), cv = document.getElementById('cv'), W = cv.width, H = cv.height; return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, z: v.z }; };
GLX.breakdown = () => { const out = {}; const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  scene.traverse(o => { if (!o.isMesh || !o.visible) return; const g = o.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    if (o.frustumCulled !== false) { if (!g.boundingSphere) g.computeBoundingSphere(); const sp = (o.isInstancedMesh && o.boundingSphere ? o.boundingSphere : g.boundingSphere).clone().applyMatrix4(o.matrixWorld); if (!fr.intersectsSphere(sp)) return; }
    const k = o.isInstancedMesh ? (o.geometry === TG.crownG ? 'crown' : o.geometry === TG.trunkG ? 'trunk' : o.geometry === TG.coneG ? 'cone' : o.geometry === TG.branchG ? 'branch' : 'inst') : ((o.userData.me ? 'me' : o.parent && o.parent.parent && o.parent.parent.isGroup ? 'cars' : 'other'));
    out[k] = (out[k] || 0) + Math.round(t); }); return out; };
GLX.meInfo = () => { const out = []; me.body.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; out.push([o.name, o.material.name, o.parent === me.body, o.matrix.elements.map(v => +v.toFixed(2)).join(','), [b.min.x, b.max.x, b.min.y, b.max.y, b.min.z, b.max.z].map(v => +v.toFixed(2)), o.geometry.attributes.position.count, !!o.geometry.index]); } }); return { n: out.length, bodyScale: me.body.scale.toArray(), bodyRot: me.body.rotation.toArray().slice(0, 3), list: out.slice(0, 60) }; };
GLX.shot = (p, t, fov = 35) => { const W = renderer.domElement.width, H = renderer.domElement.height; camera.clearViewOffset(); camera.fov = fov; camera.aspect = W / H; camera.position.set(p[0], p[1], p[2]); camera.lookAt(t[0], t[1], t[2]); camera.updateProjectionMatrix(); renderer.render(scene, camera); };
// для теста «гараж = игра»: треугольники машины в гараже и в заезде (своя машина или шаблон, из которого она строится)
const trisOf = (o) => { let n = 0; o && o.traverse(m => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }); return Math.round(n); };
GLX.modelInfo = () => ({ previewTris: trisOf(pvCar), templateTris: trisOf(src), gameTris: me ? trisOf(me.body) : null });
GLX.sizes = () => { const out = { me: null, t: [] }; const sz = (o) => { const b = new THREE.Box3(), v = new THREE.Vector3(); o.updateWorldMatrix(true, true); o.traverse(m => { if (m.isMesh && m.material !== headPoolMat && m.visible && !(m.material && m.material.blending === THREE.AdditiveBlending)) b.expandByObject(m, true); }); b.getSize(v); return [v.z, v.x, v.y].map(x => +x.toFixed(2)); };   // без пятна фар и подсветки
  if (me) out.me = sz(me.body); for (const t of traffic) { const v = tMap.get(t); if (v) out.t.push([t.police ? 'police' : t.variant || t.kind, t.len, t.wid, sz(v.body)]); } return out; };
// для теста точности теней: маленькая карта теней провоцирует «шумные тени», как на телефоне
GLX.DU = DU;
GLX.shadowsOn = (on) => { renderer.shadowMap.enabled = on; scene.traverse(o => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; }); };
GLX.roofCheck = () => { const out = []; for (const along of [true, false]) { const geos = []; gable(geos, 8, 6, 3, 2, along, '#888'); const p = geos[0].attributes.position; let bad = 0; for (let t = 0; t < p.count; t += 3) { const a = new THREE.Vector3().fromBufferAttribute(p, t), b = new THREE.Vector3().fromBufferAttribute(p, t + 1), c = new THREE.Vector3().fromBufferAttribute(p, t + 2), n = b.clone().sub(a).cross(c.clone().sub(a)), cen = a.clone().add(b).add(c).multiplyScalar(1 / 3).sub(new THREE.Vector3(0, 3 + 2 / 3, 0)); if (n.dot(cen) <= 0) bad++; } out.push(bad); } return out; };
GLX.shadowTest = (mode) => { const small = /small/.test(mode); sun.shadow.mapSize.set(small ? 512 : 2048, small ? 512 : 2048); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } const back = /back/.test(mode); scene.traverse(o => { if (o.isMesh && o.castShadow && o.material && !Array.isArray(o.material)) o.material.shadowSide = back ? THREE.BackSide : null; }); scene.traverse(o => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; }); };
GLX.debug = () => ({ fenceMs: GLX.stats.fenceMs || 0, polesDown: GLX.stats.polesDown || 0, dirtU: DU.uDirt.value, snowU: DU.uSnow.value, ramps: GLX.stats.ramps || 0, fencePanels: GLX.stats.fencePanels || 0, trkMode: TRK_MODE, tracksN: Math.min(TRK.n, TRK_MAX), tracksNew: TRK.n, headPool: headPoolMat ? headPoolMat.opacity : -1, postsN: GLX.stats.posts || 0, sunDir: sun ? sun.position.clone().sub(sun.target.position).normalize().toArray().map(v => +v.toFixed(2)) : null, fogCol: scene.fog ? scene.fog.color.getHexString() : '', leavesN: GLX.stats.leaves || 0, leavesTaken: leafTaken.size, treelineR: treeline ? treeline.geometry.parameters.radiusTop : 0, groundRough: tileNear ? tileNear.mesh.material.roughness : 1, sunI: sun.intensity, partsN: PARTS3.length, ownCut: Object.keys(ownCut), dentN: DU.uDN.value, headE: (() => { let e = -1; me && me.body.traverse(o => { if (o.isMesh && o.material.name === 'head') e = Math.max(e, o.material.emissiveIntensity); }); return e; })(), pvDent: (() => { let n = 0; pv && pv.sc && pv.sc.traverse(o => { if (o.isMesh && o.material.userData.dentKind) n++; }); return n; })(), dented: GLX.stats.dentedCars || 0, debrisN: GLX.stats.debris || 0, tkinds: traffic.map(t => { const v = tMap.get(t); return !v ? null : v.police ? 'police' : v.V ? t.variant : 'heavy:' + t.kind; }), tplClones: (() => { let n = 0; scene.traverse(o => { if (o.isMesh && o.userData.me === false) n++; }); return n; })(), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, trees: GLX.stats.trees || 0, chunks: chunks.size, staticN: GLX.stats.static || 0, signs: signObjs.length,
  lamps: lampLights.filter(l => l.intensity > 0).length, head: headL.reduce((a, l) => a + l.intensity, 0), flash: flashers.map(f => [f.red.emissiveIntensity, f.blue.emissiveIntensity]), cans: canIM.count,
  skidVerts: skidMesh ? skidMesh.geometry.attributes.position.count : 0, traffic: tMap.size, spot: spotCars.size, tileFar: [tileFar.sA, tileFar.sB, tileFar.cX, tileFar.halfX], tileNear: [tileNear.sA, tileNear.sB, tileNear.cX, tileNear.halfX],
  meXY: me ? [me.root.position.x, -me.root.position.z] : null, fogFar: scene.fog.far, bg: scene.fog.color.getHexString() });
function init() {
  if (/[?&]gl=0/.test(location.search)) return;   // запасной путь: старая отрисовка
  try {
    const cv = document.getElementById('cv'); if (!cv) return;
    glCv = document.createElement('canvas'); glCv.id = 'gl'; glCv.style.cssText = 'display:block;position:fixed;inset:0;width:100%;height:100%';
    cv.parentNode.insertBefore(glCv, cv); cv.style.background = 'transparent';
    renderer = new THREE.WebGLRenderer({ canvas: glCv, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { GLX.err = 'WebGL: ' + e; if (glCv) glCv.remove(); return; }
  renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xdbe8f1, 120, 300); camera = new THREE.PerspectiveCamera(50, 1, 0.5, 700);
  envTex = makeEnv(); mats(); setupLights(); tileFar = makeTile(1); tileNear = makeTile(2); baseGround = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: 0x7d7a3e, roughness: 1 })); baseGround.rotation.x = -Math.PI / 2; baseGround.receiveShadow = false; scene.add(baseGround); makeTrees(); makeCans();
  loadCar(() => { GLX.ok = true; try { setupPreview(); } catch (e) { GLX.err = 'гараж: ' + e; } });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
