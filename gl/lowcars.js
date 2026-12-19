// Машины трафика: свои лёгкие модели, не копия машины игрока. Кузов — выдавленный боковой силуэт с вырезами арок
// и скруглёнными кромками, сверху остеклённая кабина и крыша в цвет. Семь силуэтов: седан, классика, универсал,
// хэтчбек, маленький внедорожник, большой рамный внедорожник, пикап. Геометрия строится один раз на силуэт,
// у машин общая, краска своя по цвету. ~2–3 тыс. треугольников на машину против ~100 тыс. у машины игрока.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const VARIANTS = {
  sedan:   { L: 4.55, W: 1.78, R: 0.32, xf: 1.38, xr: -1.32, bev: 0.07, top: [[-2.27, 0.70], [-2.22, 0.92], [-1.6, 0.98], [-1.05, 1.0], [1.05, 0.98], [1.95, 0.86], [2.27, 0.70]], cab: [[-1.25, 0.98], [-0.75, 1.40], [0.45, 1.42], [1.15, 0.98]] },
  classic: { L: 4.13, W: 1.62, R: 0.30, xf: 1.25, xr: -1.18, bev: 0.025, top: [[-2.06, 0.60], [-2.06, 0.93], [-1.1, 0.95], [1.15, 0.95], [2.06, 0.90], [2.06, 0.60]], cab: [[-1.1, 0.95], [-0.85, 1.40], [0.45, 1.40], [0.95, 0.95]], chrome: true },
  wagon:   { L: 4.6, W: 1.78, R: 0.32, xf: 1.38, xr: -1.32, bev: 0.06, top: [[-2.3, 0.70], [-2.3, 0.98], [1.05, 0.98], [1.95, 0.86], [2.3, 0.70]], cab: [[-2.2, 0.98], [-2.12, 1.42], [0.45, 1.44], [1.15, 0.98]] },
  hatch:   { L: 3.95, W: 1.72, R: 0.30, xf: 1.25, xr: -1.2, bev: 0.08, top: [[-1.97, 0.70], [-1.97, 0.95], [1.0, 0.98], [1.75, 0.85], [1.97, 0.68]], cab: [[-1.88, 0.95], [-1.72, 1.45], [0.35, 1.47], [1.05, 0.98]] },
  niva:    { L: 3.74, W: 1.68, R: 0.36, xf: 1.12, xr: -1.08, bev: 0.04, top: [[-1.87, 0.75], [-1.87, 1.02], [0.95, 1.05], [1.87, 0.98], [1.87, 0.72]], cab: [[-1.8, 1.02], [-1.78, 1.62], [0.35, 1.64], [0.95, 1.05]] },
  uaz:     { L: 4.75, W: 1.9, R: 0.40, xf: 1.45, xr: -1.3, bev: 0.05, top: [[-2.37, 0.80], [-2.37, 1.12], [1.15, 1.15], [2.37, 1.08], [2.37, 0.78]], cab: [[-2.28, 1.12], [-2.26, 1.88], [0.55, 1.90], [1.2, 1.15]], spare: true },
  suv:     { L: 4.5, W: 1.85, R: 0.36, xf: 1.35, xr: -1.3, bev: 0.1, top: [[-2.25, 0.78], [-2.22, 1.02], [1.0, 1.06], [1.95, 0.96], [2.25, 0.78]], cab: [[-2.08, 1.02], [-1.85, 1.58], [0.35, 1.62], [1.1, 1.06]] },
  pickup:  { L: 5.1, W: 1.85, R: 0.38, xf: 1.65, xr: -1.5, bev: 0.06, top: [[-2.55, 0.80], [-2.55, 1.08], [0.9, 1.10], [2.0, 1.0], [2.55, 0.80]], cab: [[-0.62, 1.10], [-0.56, 1.75], [0.4, 1.77], [1.0, 1.10]], bed: true },
};
// какие силуэты подходят типу машины из трафика
export const BY_KIND = { sedan: ['sedan', 'classic', 'wagon', 'sedan'], hatch: ['hatch', 'niva', 'hatch'], suv: ['suv', 'uaz', 'niva'], pickup: ['pickup'] };

function vcol(g, col) { const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function clean(g) { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; }
function extrude(shape, depth, bev, z0) { const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, depth - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, z0 - depth / 2 + bev); return clean(g); }
function box(lx, ly, lz, x, y, z) { const g = new THREE.BoxGeometry(lx, ly, lz); g.translate(x, y, z); return clean(g); }

const cache = new Map();
export function variantGeo(name) {
  if (cache.has(name)) return cache.get(name);
  const V = VARIANTS[name], { L, W, R, xf, xr, bev } = V, sill = R * 0.92, Ra = R + 0.07;
  // нижний кузов: низ с арками колёс, верх — линия капота, пояса и багажника
  const sh = new THREE.Shape(); sh.moveTo(-L / 2, sill + 0.12);
  for (const [x, y] of V.top) sh.lineTo(x, y);
  sh.lineTo(L / 2, sill + 0.1); sh.lineTo(xf + Ra, sill); sh.lineTo(xf + Ra, R); sh.absarc(xf, R, Ra, 0, Math.PI, false); sh.lineTo(xf - Ra, sill);
  sh.lineTo(xr + Ra, sill); sh.lineTo(xr + Ra, R); sh.absarc(xr, R, Ra, 0, Math.PI, false); sh.lineTo(xr - Ra, sill); sh.lineTo(-L / 2, sill); sh.closePath();
  const paint = [extrude(sh, W, bev, 0)];
  // кабина: стекло чуть уже кузова, крыша в цвет поверх
  const cs = new THREE.Shape(); V.cab.forEach(([x, y], i) => i ? cs.lineTo(x, y) : cs.moveTo(x, y)); cs.closePath();
  const glass = [extrude(cs, W - 0.16, Math.min(bev, 0.05), 0)];
  const c = V.cab, roofY = Math.max(c[1][1], c[2][1]), rs = new THREE.Shape(); rs.moveTo(c[1][0] + 0.06, roofY - 0.02); rs.lineTo(c[2][0] - 0.04, roofY - 0.02); rs.lineTo(c[2][0] - 0.08, roofY + 0.04); rs.lineTo(c[1][0] + 0.1, roofY + 0.04); rs.closePath();
  paint.push(extrude(rs, W - 0.12, 0.02, 0));
  // стойки: между окнами, чтобы кабина не была стеклянным аквариумом
  const bx = (c[1][0] + c[2][0]) / 2; paint.push(box(0.1, roofY - c[0][1], W - 0.14, bx, (roofY + c[0][1]) / 2, 0));
  if (V.bed) { const x0 = -L / 2 + 0.05, x1 = c[0][0] - 0.05, top = V.top[1][1] + 0.27; for (const z of [W / 2 - 0.05, -W / 2 + 0.05]) paint.push(box(x1 - x0, 0.3, 0.06, (x0 + x1) / 2, top - 0.12, z)); paint.push(box(0.06, 0.3, W - 0.1, x0, top - 0.12, 0)); }
  const dark = [], chrome = [], head = [], tail = [];
  const bump = (x, w) => (V.chrome ? chrome : dark).push(box(0.12, 0.16, W - 0.06, x, sill + 0.12, 0));
  bump(L / 2 - 0.02, 0); bump(-L / 2 + 0.02, 0);
  dark.push(box(0.04, 0.16, W * 0.42, L / 2 + 0.005, V.top[V.top.length - 2][1] - 0.12, 0));   // решётка
  const yF = V.top[V.top.length - 2][1] - 0.1, yR = V.top[1][1] - 0.12;
  for (const z of [W / 2 - 0.2, -W / 2 + 0.2]) { head.push(box(0.05, 0.1, 0.26, L / 2 + 0.01, yF, z)); tail.push(box(0.05, 0.12, 0.24, -L / 2 - 0.01, yR, z)); }
  if (V.spare) dark.push(clean(new THREE.CylinderGeometry(R * 0.95, R * 0.95, 0.24, 14).rotateZ(Math.PI / 2).translate(-L / 2 - 0.14, 0.95, 0)));
  // колесо: шина и светлый диск, одна геометрия на колесо, крутится целиком
  const tire = vcol(clean(new THREE.CylinderGeometry(R, R, 0.22, 16).rotateX(Math.PI / 2)), '#1b1c1e');
  const rim = vcol(clean(new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.235, 12).rotateX(Math.PI / 2)), '#b8bcc0');
  const wheel = mergeGeometries([tire, rim], false);
  const out = { V, paint: mergeGeometries(paint, false), glass: mergeGeometries(glass, false), dark: dark.length ? mergeGeometries(dark, false) : null, chrome: chrome.length ? mergeGeometries(chrome, false) : null,
    head: mergeGeometries(head, false), tail: mergeGeometries(tail, false), wheel, wheels: [[xf, W / 2 - 0.13], [xf, -W / 2 + 0.13], [xr, W / 2 - 0.13], [xr, -W / 2 + 0.13]] };
  for (const k of ['paint', 'glass', 'dark', 'chrome', 'head', 'tail']) if (out[k]) out[k].computeVertexNormals();
  cache.set(name, out); return out;
}
