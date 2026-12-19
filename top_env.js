// ===== Окружение вида сверху: текстуры земли и покрытий, лес в глубину, поля, обочины, река =====
const TEX_R = 16;                                   // пикселей на метр в текстурах
const smooth = (t) => t * t * (3 - 2 * t);
const noise1 = (x) => { const i = Math.floor(x), f = x - i; return hash(i) + (hash(i + 1) - hash(i)) * smooth(f); };
const noise2 = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), fx = smooth(x - i), fy = smooth(y - j);
  const h = (a, b) => hash(a * 57.3 + b * 131.9);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * fx, b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * fx;
  return a + (b - a) * fy;
};
// поле вместо леса на отдельных участках; кромка леса неровная
const fieldZone = (s, side) => s > 120 && s < TRACK_LEN - 40 && noise1(s / 230 + side * 31.7 + TRACK.noiseOff) > 0.66 && !nearFord(s, 60) && !settlementAt(s, 40);
const forestEdge = (s, side) => fieldZone(s, side) ? halfAt(s) + 58 + noise1(s / 41 + side * 7.7) * 10 : halfAt(s) + 3.8 + noise1(s / 37 + side * 9.1 + TRACK.noiseOff) * 4.5 + noise1(s / 9 + side * 3.3) * 1.2;
const fieldStart = (s, side) => halfAt(s) + 6 + noise1(s / 50 + side * 5.5) * 2;
// дальше от дороги лес без прогалин, а в 34 м за опушкой — чаща, в которую не проехать (в посёлке — за его деревьями)
const DENSE_AFTER = 26, THICKET_AFTER = 34;
function thicketAt(s, side) { const stx = settlementAt(s, 25), clr = stx ? (stx.type === 'town' ? 90 : stx.type === 'village' ? 55 : 25) : 0; return Math.max(forestEdge(s, side) + THICKET_AFTER, clr + 12); }

let TENV = null;
function tile(size, base, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  // всё рисуем с переносом через край, чтобы плитка стыковалась без шва
  const wrap = (draw) => { for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { x.save(); x.translate(dx, dy); draw(x); x.restore(); } };
  fn(x, wrap, size); return c;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// лужа в грязи: неровная (из нескольких кругов), тёмная мутная вода, вокруг мокрый тёмный ободок, блик неба узкой дугой.
// Ровные серые эллипсы читались кляксами (осмотр кадров 18.12)
function puddle(q, px, py, r, rnd, deep) {
  const parts = []; for (let k = 0; k < 6; k++) { const a = rnd(0, 6.3), d = rnd(0, r * 0.7); parts.push([px + Math.cos(a) * d * 1.5, py + Math.sin(a) * d, r * rnd(0.45, 0.8)]); }
  const fill = (col, grow) => { q.fillStyle = col; q.beginPath(); for (const [x, y, rr] of parts) { q.moveTo(x + rr + grow, y); q.ellipse(x, y, rr * 1.3 + grow, rr + grow, 0, 0, 6.3); } q.fill(); };
  fill(deep ? 'rgba(28,18,10,.45)' : 'rgba(36,24,13,.4)', r * 0.28); fill(deep ? 'rgba(46,40,32,.9)' : 'rgba(58,52,42,.85)', 0);
  q.strokeStyle = 'rgba(190,205,215,.22)'; q.lineWidth = Math.max(1, r * 0.08); q.beginPath(); q.ellipse(px - r * 0.2, py - r * 0.15, r * 0.7, r * 0.3, -0.25, 3.5, 5.3); q.stroke();
}
function blobs(x, wrap, S, n, cols, r0, r1, a) {
  for (let i = 0; i < n; i++) { const px = Math.random() * S, py = Math.random() * S, r = rnd(r0, r1), col = pick(cols);
    wrap(q => { const g = q.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, col.replace(')', `,${a})`).replace('rgb', 'rgba')); g.addColorStop(1, col.replace(')', ',0)').replace('rgb', 'rgba')); q.fillStyle = g; q.fillRect(px - r, py - r, 2 * r, 2 * r); }); }
}
function strokes(x, S, n, cols, l0, l1, w, a, ang) {
  x.lineCap = 'round';
  for (let i = 0; i < n; i++) { const px = Math.random() * S, py = Math.random() * S, l = rnd(l0, l1), t = ang ?? Math.random() * 6.28;
    x.strokeStyle = pick(cols); x.globalAlpha = a * rnd(0.5, 1); x.lineWidth = w;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(t) * l, py + Math.sin(t) * l); x.stroke(); }
  x.globalAlpha = 1;
}
function dots(x, S, n, cols, r0, r1, a, ell) {
  for (let i = 0; i < n; i++) { x.fillStyle = pick(cols); x.globalAlpha = a * rnd(0.6, 1); x.beginPath();
    if (ell) x.ellipse(Math.random() * S, Math.random() * S, rnd(r0, r1) * 1.7, rnd(r0, r1) * 0.8, Math.random() * 3, 0, 7); else x.arc(Math.random() * S, Math.random() * S, rnd(r0, r1), 0, 7);
    x.fill(); }
  x.globalAlpha = 1;
}
function buildTextures() {
  const S = 512, LEAF = ['#e2b23a', '#d6752b', '#b8452a', '#c99a32', '#e8c55a'];
  const T = {};
  T.grass = [
    tile(S, '#6c7634', (x, w) => { blobs(x, w, S, 70, ['rgb(96,108,42)', 'rgb(128,134,62)', 'rgb(88,96,38)', 'rgb(140,128,64)'], 30, 110, 0.5); strokes(x, S, 9000, ['#4f5a22', '#8b9446', '#a5a058', '#5e6a2a'], 2, 6, 1.2, 0.55); dots(x, S, 1400, LEAF, 1.4, 3, 0.9, true); }),
    tile(S, '#6d6340', (x, w) => { blobs(x, w, S, 70, ['rgb(118,104,64)', 'rgb(92,86,50)', 'rgb(130,112,70)', 'rgb(84,90,48)'], 30, 110, 0.5); strokes(x, S, 9000, ['#8c7a4c', '#5a5232', '#a48f5a', '#6b6a3c'], 2, 7, 1.2, 0.55); dots(x, S, 2200, ['#9a6a2e', '#7a4e22', '#b8842e', '#8a5a26'], 1.4, 3, 0.9, true); }),
    tile(S, '#d4dce1', (x, w) => { blobs(x, w, S, 60, ['rgb(150,140,110)', 'rgb(120,112,84)', 'rgb(180,170,140)'], 10, 45, 0.45); blobs(x, w, S, 50, ['rgb(236,242,246)', 'rgb(200,212,222)'], 40, 120, 0.6); strokes(x, S, 1800, ['#7a6c4a', '#8f8058'], 2, 5, 1, 0.5); }),
    tile(S, '#edf2f5', (x, w) => { blobs(x, w, S, 70, ['rgb(214,224,234)', 'rgb(255,255,255)', 'rgb(200,214,228)'], 40, 140, 0.6); dots(x, S, 900, ['#ffffff', '#cfdbe6'], 0.6, 1.4, 0.8); }),
    // лето: сочная трава, редкие полевые цветы
    tile(S, '#4f8a34', (x, w) => { blobs(x, w, S, 70, ['rgb(72,130,48)', 'rgb(98,152,58)', 'rgb(60,112,40)', 'rgb(110,160,70)'], 30, 110, 0.5); strokes(x, S, 9000, ['#3c6e26', '#6fa848', '#88b85a', '#4a7e2e'], 2, 6, 1.2, 0.55); dots(x, S, 600, ['#f2e14c', '#ffffff', '#c99ee0'], 1.2, 2.4, 0.9, true); }),
    // весна: молодая трава, проталины и лужи, одуванчики
    tile(S, '#6e8a3e', (x, w) => { blobs(x, w, S, 70, ['rgb(118,150,62)', 'rgb(140,168,74)', 'rgb(98,124,52)'], 30, 110, 0.5); blobs(x, w, S, 26, ['rgb(104,84,56)', 'rgb(88,72,48)'], 20, 70, 0.55); blobs(x, w, S, 10, ['rgb(70,90,100)'], 14, 40, 0.6); strokes(x, S, 7000, ['#9cc25a', '#5e7e32', '#b4d070'], 2, 5, 1.1, 0.55); dots(x, S, 500, ['#ffd83a', '#f6e27a'], 1.1, 2.2, 0.95, true); })
  ];
  T.field = [
    tile(S, '#6e5434', (x, w) => { for (let i = 0; i < S; i += 12) { x.fillStyle = i % 24 ? 'rgba(60,40,20,.35)' : 'rgba(150,120,80,.22)'; x.fillRect(i, 0, 6, S); } blobs(x, w, S, 40, ['rgb(90,70,40)', 'rgb(130,104,66)'], 30, 90, 0.4); strokes(x, S, 2500, ['#c9b070', '#a89058'], 3, 7, 1.2, 0.45, Math.PI / 2); }),
    tile(S, '#e9eef1', (x, w) => { for (let i = 0; i < S; i += 12) { x.fillStyle = i % 24 ? 'rgba(150,160,170,.22)' : 'rgba(120,110,90,.12)'; x.fillRect(i, 0, 5, S); } blobs(x, w, S, 50, ['rgb(255,255,255)', 'rgb(208,220,230)'], 40, 120, 0.55); })
  ];
  T.asphalt = tile(S, '#4a4d52', (x, w) => { blobs(x, w, S, 40, ['rgb(62,65,70)', 'rgb(80,82,86)', 'rgb(56,58,62)'], 20, 80, 0.35); dots(x, S, 26000, ['#5b5e63', '#3d4045', '#6a6d72', '#77797c'], 0.35, 0.8, 0.55);
    for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(34,36,40,.25)'; const pw = rnd(20, 50), ph = rnd(14, 30), px = rnd(0, S - pw), py = rnd(0, S - ph); x.beginPath(); x.roundRect ? x.roundRect(px, py, pw, ph, 4) : x.rect(px, py, pw, ph); x.fill(); }
    x.strokeStyle = 'rgba(22,23,26,.45)'; x.lineWidth = 0.8; for (let i = 0; i < 10; i++) { let px = rnd(0, S), py = rnd(0, S); x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += rnd(-14, 14); py += rnd(-14, 14); x.lineTo(px, py); } x.stroke(); } });
  T.gravel = tile(S, '#8f7c5c', (x, w) => { blobs(x, w, S, 50, ['rgb(120,104,78)', 'rgb(160,142,110)', 'rgb(104,90,66)'], 20, 70, 0.5); dots(x, S, 7000, ['#b4a07c', '#6e5e44', '#cbbb98', '#857257'], 0.8, 2.2, 0.8); });
  T.mud = tile(S, '#5a4128', (x, w) => { blobs(x, w, S, 50, ['rgb(70,50,30)', 'rgb(104,78,48)', 'rgb(52,36,22)'], 20, 90, 0.55); dots(x, S, 3000, ['#6e5232', '#3e2c18'], 1, 3, 0.6);
    for (let i = 0; i < 8; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(12, 30); w(q => puddle(q, px, py, r, rnd, 0)); } });
  T.deep = tile(S, '#3e2a17', (x, w) => { blobs(x, w, S, 50, ['rgb(50,34,20)', 'rgb(80,58,34)', 'rgb(36,24,14)'], 20, 90, 0.6); for (let i = 0; i < 12; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(14, 36); w(q => puddle(q, px, py, r, rnd, 1)); } });
  T.packed = tile(S, '#dbe2e7', (x, w) => { blobs(x, w, S, 50, ['rgb(200,210,218)', 'rgb(236,242,246)', 'rgb(186,196,204)'], 20, 90, 0.55); dots(x, S, 2500, ['#c4ced6', '#f4f7f9'], 0.6, 1.6, 0.7); });
  T.deepsnow = tile(S, '#f2f6f9', (x, w) => { blobs(x, w, S, 60, ['rgb(222,232,240)', 'rgb(255,255,255)'], 30, 120, 0.6); });
  T.ice = tile(S, '#b8d3e3', (x, w) => { blobs(x, w, S, 40, ['rgb(160,196,216)', 'rgb(220,236,244)'], 30, 110, 0.6); strokes(x, S, 260, ['#eaf4fa', '#9cc0d6'], 20, 80, 1.5, 0.6); });
  T.water = tile(S, '#3a6c96', (x, w) => { blobs(x, w, S, 50, ['rgb(46,92,130)', 'rgb(70,124,166)', 'rgb(34,72,108)'], 30, 110, 0.55); strokes(x, S, 500, ['#8fb8d8', '#5f90b8'], 10, 30, 1.2, 0.5, 0); });
  T.wet = 'rgba(16,20,26,.38)';
  return T;
}
// ---------- спрайты деревьев: 4 породы × 4 сезона × 3 варианта, с тенями ----------
const TREE_PX = 128;
function crownCanvas(type, season, seed) {
  const N = TREE_PX, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), R = N * 0.44, cx0 = N / 2, cy0 = N / 2;
  let sd = seed * 97.3; const r = () => { sd += 1; return hash(sd); };
  const lit = (px, py, rr, light, dark) => { const g = x.createRadialGradient(px - rr * 0.35, py - rr * 0.4, rr * 0.1, px, py, rr); g.addColorStop(0, light); g.addColorStop(1, dark); x.fillStyle = g; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill(); };
  const branches = (col, snow) => {
    x.lineCap = 'round';
    const n = 7 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + r() * 0.5, L = R * (0.75 + r() * 0.25);
      x.strokeStyle = col; x.lineWidth = 3.2; x.beginPath(); x.moveTo(cx0, cy0); const ex = cx0 + Math.cos(a) * L, ey = cy0 + Math.sin(a) * L; x.lineTo(ex, ey); x.stroke();
      for (let k = 0; k < 4; k++) { const t = 0.35 + k * 0.17, bx = cx0 + Math.cos(a) * L * t, by = cy0 + Math.sin(a) * L * t, b = a + (k % 2 ? 0.6 : -0.6) + (r() - 0.5) * 0.4, l = L * (0.3 + r() * 0.25);
        x.lineWidth = 1.4; x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + Math.cos(b) * l, by + Math.sin(b) * l); x.stroke();
        if (snow && k % 2 === 0) { x.strokeStyle = 'rgba(250,252,255,.75)'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(bx - 1, by - 1.2); x.lineTo(bx + Math.cos(b) * l - 1, by + Math.sin(b) * l - 1.2); x.stroke(); x.strokeStyle = col; } }
      if (snow) { x.strokeStyle = 'rgba(250,252,255,.8)'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(cx0 - 1, cy0 - 1.5); x.lineTo(ex - 1, ey - 1.5); x.stroke(); }
    }
  };
  if (type === 0 || type === 3) {                       // ель и сосна
    if (type === 0) {
      for (let L = 0; L < 4; L++) {
        const rr = R * (1 - L * 0.24), pts = 16 + Math.floor(r() * 4), rot = r() * 6.28;
        const g = x.createRadialGradient(cx0 - rr * 0.3, cy0 - rr * 0.35, rr * 0.1, cx0, cy0, rr); g.addColorStop(0, L % 2 ? '#3d6b46' : '#335d3c'); g.addColorStop(1, '#14291a');
        x.fillStyle = g; x.beginPath();
        for (let i = 0; i <= pts * 2; i++) { const a = rot + i / (pts * 2) * 6.283, q = i % 2 ? 0.62 + r() * 0.1 : 1 - r() * 0.08; x.lineTo(cx0 + Math.cos(a) * rr * q, cy0 + Math.sin(a) * rr * q); }
        x.fill();
        if (season === 2 || season === 3) {             // снег на верхних лапах
          const k = season === 2 ? 0.45 : 0.85; x.fillStyle = `rgba(248,251,253,${k})`;
          for (let i = 0; i < pts; i++) { const a = rot + i / pts * 6.283; if (Math.cos(a + 0.8) < -0.2 && season === 2) continue; x.beginPath(); x.ellipse(cx0 + Math.cos(a) * rr * 0.7, cy0 + Math.sin(a) * rr * 0.7, rr * 0.16, rr * 0.08, a, 0, 7); x.fill(); }
        }
      }
    } else {
      for (let i = 0; i < 11; i++) { const a = r() * 6.28, d = R * 0.5 * Math.sqrt(r()), rr = R * (0.32 + r() * 0.16); lit(cx0 + Math.cos(a) * d, cy0 + Math.sin(a) * d, rr, '#4f7a3e', '#1b3a20'); }
      x.strokeStyle = 'rgba(120,160,90,.35)'; x.lineWidth = 1; for (let i = 0; i < 160; i++) { const a = r() * 6.28, d = R * 0.85 * Math.sqrt(r()), px = cx0 + Math.cos(a) * d, py = cy0 + Math.sin(a) * d, t = r() * 6.28; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(t) * 4, py + Math.sin(t) * 4); x.stroke(); }
      if (season === 2 || season === 3) { x.fillStyle = `rgba(248,251,253,${season === 2 ? 0.5 : 0.85})`; for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = R * 0.45 * Math.sqrt(r()); x.beginPath(); x.arc(cx0 + Math.cos(a) * d - 4, cy0 + Math.sin(a) * d - 4, R * (0.14 + r() * 0.1), 0, 7); x.fill(); } }
    }
    return c;
  }
  const birch = type === 1;
  const PAL = birch ? [['#f6d665', '#b8861c'], ['#efc848', '#a8741a'], ['#ffe27a', '#c49526']] : [['#f08a3c', '#8e2c18'], ['#e0602e', '#7a2414'], ['#f4a548', '#9c4a1c'], ['#d4422a', '#6e1a12']];
  const LATE = [['#b88a46', '#5e3e1c'], ['#a2743a', '#4e3218']];
  const twig = birch ? '#8c867a' : '#4a3626';
  const GREEN = birch ? [['#a6cf62', '#4e7c26'], ['#92c056', '#426e20']] : [['#6fa443', '#2c5a1e'], ['#5d9438', '#244e18'], ['#82b450', '#36622a']];
  const YOUNG = [['#c8e67e', '#7aa83c'], ['#b6dc6a', '#6a9a32']], BLOSSOM = [['#fff4f6', '#e0b8c4'], ['#ffffff', '#d8d0d6']];
  if (season === 0 || season === 1 || season === 4 || season === 5) {
    if (season === 1 || season === 5) branches(twig, false);
    const n = { 0: 34, 1: 13, 4: 38, 5: 22 }[season], blossom = season === 5 && type === 2 && seed % 3 === 0;   // весной часть лиственных цветёт
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = R * 0.62 * Math.sqrt(r()), rr = R * (season === 0 || season === 4 ? 0.24 + r() * 0.16 : 0.14 + r() * 0.12);
      const P2 = { 0: PAL, 1: LATE, 4: GREEN, 5: blossom ? BLOSSOM : YOUNG }[season], p = P2[Math.floor(r() * P2.length)];
      lit(cx0 + Math.cos(a) * d, cy0 + Math.sin(a) * d, rr, p[0], p[1]);
    }
    if (season === 0 || season === 4) { const g = x.createRadialGradient(cx0 - R * 0.4, cy0 - R * 0.4, 0, cx0, cy0, R * 1.1); g.addColorStop(0, 'rgba(255,255,220,.18)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.18)'); x.fillStyle = g; x.globalCompositeOperation = 'source-atop'; x.fillRect(0, 0, N, N); x.globalCompositeOperation = 'source-over'; }
  } else branches(twig, season === 3 || r() < 0.5);
  return c;
}
function shadowOf(img) {
  const N = img.width, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  const m = document.createElement('canvas'); m.width = m.height = N; const mx = m.getContext('2d'); mx.drawImage(img, 0, 0); mx.globalCompositeOperation = 'source-in'; mx.fillStyle = '#000'; mx.fillRect(0, 0, N, N);
  x.globalAlpha = 0.09; for (let dx = -3; dx <= 3; dx += 1.5) for (let dy = -3; dy <= 3; dy += 1.5) x.drawImage(m, dx, dy);
  return c;
}
// кроны рисуются при первом появлении, а не на старте
function buildTrees() {
  const T = [];
  for (let type = 0; type < 4; type++) { T[type] = []; for (let s = 0; s < 6; s++) { T[type][s] = []; for (let v = 0; v < 3; v++) { const seed = type * 100 + s * 10 + v, o = { _i: null, _s: null, get img() { return this._i || (this._i = crownCanvas(type, s, seed)); }, get sh() { return this._s || (this._s = shadowOf(this.img)); } }; T[type][s].push(o); } } }
  return T;
}
function ensureEnv() { if (!TENV) TENV = { tex: buildTextures(), trees: buildTrees(), pat: new Map() }; }
function pat(c, img, ppm, tx, ty) {
  let p = TENV.pat.get(img); if (!p) { p = c.createPattern(img, 'repeat'); TENV.pat.set(img, p); }
  const k = ppm / TEX_R; p.setTransform(new DOMMatrix([k, 0, 0, k, tx, ty])); return p;
}
let PATCH_L = null;
const patchLayer = (w, h) => { if (!PATCH_L) PATCH_L = document.createElement('canvas'); if (PATCH_L.width !== w || PATCH_L.height !== h) { PATCH_L.width = w; PATCH_L.height = h; } return PATCH_L; };
// ---------- земля, обочины, дорога: строками ----------
// речка поперёк трассы: брод (через дорогу) или под мостом (дорога рисуется поверх)
function drawRiver(c, F, W, H, ppm, s0, carSY, camX, SX, SP, L) {
  const yW0 = carSY - (F.to - s0) * ppm, yW1 = carSY - (F.from - s0) * ppm;
  if (yW1 < -20 * ppm || yW0 > H + 20 * ppm) return;
  // берега извилистые: край воды и грязевой полосы гуляет по шуму, у края вода светлее — отмель (раньше был ровный синий прямоугольник)
  const Xw = (px) => camX + (px - W / 2) / ppm, edge = (px, k) => (0.75 * Math.sin(Xw(px) / 5.3 + F.from * k) + 0.35 * Math.sin(Xw(px) / 1.9 + F.to * k) + 0.5 * (noise1(Xw(px) / 3.1 + F.from * 0.37 * k) - 0.5)) * ppm;
  const band = (top, bot) => { c.beginPath(); for (let px = -8; px <= W + 8; px += 6) c.lineTo(px, top(px)); for (let px = W + 8; px >= -8; px -= 6) c.lineTo(px, bot(px)); c.closePath(); c.fill(); };
  c.fillStyle = 'rgba(96,78,52,.85)'; band(px => yW0 - (2.2 * ppm + Math.abs(edge(px, 3))), px => yW1 + 2.2 * ppm + Math.abs(edge(px, 5)));
  c.fillStyle = 'rgba(122,104,74,.9)'; band(px => yW0 - (0.6 * ppm + edge(px, 1) * 0.5), px => yW1 + 0.6 * ppm + edge(px, 2) * 0.5);
  c.fillStyle = SP.water; band(px => yW0 + edge(px, 1), px => yW1 - edge(px, 2));
  c.fillStyle = 'rgba(190,215,225,.22)'; band(px => yW0 + edge(px, 1), px => yW0 + edge(px, 1) + 1.1 * ppm); band(px => yW1 - edge(px, 2) - 1.1 * ppm, px => yW1 - edge(px, 2));
  if (L < 0.4) { c.fillStyle = 'rgba(0,10,30,.25)'; band(px => yW0 + edge(px, 1), px => yW1 - edge(px, 2)); }
  c.strokeStyle = '#6b7a3a'; c.lineWidth = Math.max(1, ppm * 0.06);
  for (const sb of [F.from, F.to]) { const y = carSY - (sb - s0) * ppm;
    for (let i = -60; i < 60; i += 0.6) { const X = cx(sb) + i; if (Math.abs(i) < halfAt(sb) + 1 || hash(i * 3 + sb) < 0.3) continue; const px = SX(X), h = hash(i * 9 + sb) * 0.9 + 0.3; c.beginPath(); c.moveTo(px, y); c.lineTo(px + 0.2 * ppm, y + (sb === F.from ? -h : h) * ppm); c.stroke(); } }
  c.strokeStyle = 'rgba(200,225,245,.35)'; c.lineWidth = Math.max(1, ppm * 0.05);
  for (let i = 0; i < 18; i++) { const sx = F.from + 1 + hash(i + F.from) * (F.to - F.from - 2), X = camX + (hash(i * 3) - 0.5) * W / ppm + ((GAME.t * 0.6 + i * 1.7) % 6) - 3, y = carSY - (sx - s0) * ppm; c.beginPath(); c.moveTo(SX(X), y); c.lineTo(SX(X + 1.2), y); c.stroke(); }
  }
function drawGround(c, W, H, ppm, s0, carSY, camX, L) {
  ensureEnv();
  const T = TENV.tex, tx = W / 2 - camX * ppm, ty = carSY + s0 * ppm, SX = (X) => W / 2 + (X - camX) * ppm, step = 6;
  const P = (img) => pat(c, img, ppm, tx, ty);
  const pAsph = P(T.asphalt), pGrav = P(T.gravel), pField = [P(T.field[0]), P(T.field[1])], pGr = T.grass.map(P);
  const SP = { asphalt: pAsph, wet: pAsph, gravel: pGrav, mud: P(T.mud), deep: P(T.deep), packed: P(T.packed), deepsnow: P(T.deepsnow), ice: P(T.ice), water: P(T.water) };
  const BAND = 24;
  for (let y0 = 0; y0 < H; y0 += BAND) {
    const sB = s0 + (carSY - y0 - BAND / 2) / ppm; let [la, lb, fr] = lookAt(sB);
    // на переходе в зиму трава белеет там же, где снег ложится на дорогу (по холоду), а не равномерно на весь этап:
    // иначе у брода на дороге уже снег, а вокруг осенняя земля (осмотр кадров 18.12)
    if ((LOOK_COLD[la] < 1.4) !== (LOOK_COLD[lb] < 1.4)) { const k = sstep((seasonAt(sB) - 1.2) / 0.45); fr = LOOK_COLD[lb] > LOOK_COLD[la] ? k : 1 - k; }
    c.fillStyle = pGr[la]; c.fillRect(0, y0, W, BAND);
    if (fr > 0.02) { c.globalAlpha = fr; c.fillStyle = pGr[lb]; c.fillRect(0, y0, W, BAND); c.globalAlpha = 1; }
  }
  // выборка по строкам, дальше всё рисуем контурами: одна заливка на участок вместо тысячи прямоугольников
  const R = [];
  // строки привязаны к метрам трассы (а не к пикселям экрана) и к точным границам покрытий — края не дрожат при движении
  { const sTop = s0 + (carSY + step) / ppm, sBot = s0 + (carSY - H - 2 * step) / ppm, ds = ppm > 14 ? 0.5 : ppm > 6 ? 1 : 2, ss = [];
    for (let s = Math.ceil(sTop / ds) * ds; s > sBot; s -= ds) ss.push(s);
    for (const q of LAYOUT) for (const b of [q[0], q[1]]) if (b < sTop && b > sBot) ss.push(b + 0.002, b - 0.002);
    ss.sort((a, b) => b - a);
    for (const s of ss) R.push({ y: carSY - (s - s0) * ppm, s, c0: cx(s), RH: halfAt(s), sf: surfaceAt(s), se: seasonAt(s) }); }
  const runs = (key) => { const out = []; let st = 0; for (let i = 1; i <= R.length; i++) if (i === R.length || key(R[i]) !== key(R[st])) { out.push([st, i - 1, key(R[st])]); st = Math.max(0, i - 1) === i - 1 ? i : i; } return out; };
  const band = (i0, i1, fa, fb) => { c.beginPath(); for (let i = i0; i <= i1; i++) c.lineTo(SX(fa(R[i])), R[i].y); for (let i = i1; i >= i0; i--) c.lineTo(SX(fb(R[i])), R[i].y); c.closePath(); c.fill(); };
  const line = (i0, i1, f) => { c.beginPath(); for (let i = i0; i <= i1; i++) c.lineTo(SX(f(R[i])), R[i].y); c.stroke(); };
  // неровная колея: вилянье ±0,25 м, сила следа меняется кусками по 3 м (местами колея пропадает),
  // а примерно раз в 40 м из неё уходит в сторону и гаснет короткий след, будто кто-то объезжал
  const rutK = (s, seed) => { const n = 0.5 + 0.3 * Math.sin(s / 11 + seed * 1.7) + 0.25 * Math.sin(s / 4.3 + seed * 3.1) + 0.2 * (hash(Math.floor(s / 3) + seed * 101) - 0.5); return clamp((n - 0.28) * 1.6, 0, 1); };
  const rutW = (s, seed) => 0.16 * Math.sin(s / 9 + seed) + 0.07 * Math.sin(s / 3.1 + seed * 2.3);
  const rutLine = (i0, i1, f, seed, rgb, a, w) => { c.lineWidth = w; c.lineCap = 'butt'; c.lineJoin = 'round';
    const X = (r, e) => SX(f(r) + rutW(r.s, seed) + e), q = (r) => Math.round(rutK(r.s, seed) * 6) / 6;
    for (let i = i0; i < i1;) { const k = q(R[i]); let j = i; while (j < i1 && q(R[j + 1]) === k) j++; if (j === i) j = i + 1;   // сплошной кусок одной силы
      if (k > 0.04) { c.strokeStyle = rgb + (a * k).toFixed(3) + ')'; c.beginPath(); for (let n = i; n <= j; n++) c.lineTo(X(R[n], 0), R[n].y); c.stroke(); }
      i = j; }
    const sLo = Math.min(R[i0].s, R[i1].s), sHi = Math.max(R[i0].s, R[i1].s);   // сбои в сторону: раз в ~40 м след уходит на 0,9 м за 9 м и гаснет
    for (let b = Math.floor(sLo / 40) - 1; b <= Math.floor(sHi / 40); b++) { if (hash(b * 7 + seed * 5) >= 0.55) continue; const bs = b * 40 + hash(b + seed * 13) * 30, side = hash(b * 3 + seed) > 0.5 ? 1 : -1;
      for (let n = i0; n < i1; n++) { const d = R[n].s - bs, d1 = R[n + 1].s - bs; if ((d < 0 || d > 9) && (d1 < 0 || d1 > 9)) continue; const e = (x) => side * 0.9 * (clamp(x, 0, 9) / 9) ** 1.5;
        c.strokeStyle = rgb + (a * 0.8 * (1 - clamp(Math.min(d, d1), 0, 9) / 9)).toFixed(3) + ')'; c.beginPath(); c.moveTo(SX(f(R[n]) + rutW(bs, seed) + e(d)), R[n].y); c.lineTo(SX(f(R[n + 1]) + rutW(bs, seed) + e(d1)), R[n + 1].y); c.stroke(); } } };
  const ext = (i0, i1) => [Math.max(0, i0 - 1), Math.min(R.length - 1, i1 + 1)];
  // поля
  for (const side of [-1, 1]) for (const [i0, i1, on] of runs(r => fieldZone(r.s, side) ? (r.se >= 1.6 ? 2 : 1) : 0)) {
    if (!on) continue; const [a0, a1] = ext(i0, i1);
    c.fillStyle = pField[on - 1]; band(a0, a1, r => r.c0 + side * fieldStart(r.s, side), r => r.c0 + side * (W / ppm + 60));
    c.strokeStyle = 'rgba(70,60,30,.35)'; c.lineWidth = 0.6 * ppm; line(a0, a1, r => r.c0 + side * fieldStart(r.s, side));
  }
  // кювет, обочина, снежный вал
  for (const side of [-1, 1]) {
    c.lineWidth = 1.4 * ppm;
    for (const [i0, i1, w] of runs(r => r.se >= 1.6 ? 1 : 0)) { const [a0, a1] = ext(i0, i1);
      c.strokeStyle = w ? 'rgba(120,140,160,.22)' : 'rgba(30,36,14,.30)'; line(a0, a1, r => r.c0 + side * (r.RH + 2.6 + noise1(r.s / 11 + side) * 0.8));
      if (w) { c.fillStyle = '#f7fafc'; band(a0, a1, r => r.c0 + side * (r.RH + 0.15), r => r.c0 + side * (r.RH + 1.3));
        c.strokeStyle = 'rgba(130,150,170,.35)'; c.lineWidth = 0.35 * ppm; line(a0, a1, r => r.c0 + side * (r.RH + 0.3)); c.lineWidth = 1.4 * ppm; }
      else { c.fillStyle = pGrav; band(a0, a1, r => r.c0 + side * r.RH, r => r.c0 + side * (r.RH + 0.9 + noise1(r.s / 3 + side * 7) * 0.7)); }
    }
  }
  // речка под мостом: до полотна, дорога ложится поверх
  if (typeof BRIDGES !== 'undefined') for (const F of BRIDGES) drawRiver(c, F, W, H, ppm, s0, carSY, camX, SX, SP, L);
  // полотно по участкам покрытия
  for (const [i0, i1, sf] of runs(r => r.sf)) {
    const [a0, a1] = ext(i0, i1);
    // край полотна неровный: асфальт крошится в щебень обочины, грунтовка расплывается в траву
    const jag = (r, k) => sf === 'asphalt' || sf === 'wet' ? 0.09 * (noise1(r.s * 1.7 + k * 13.1) - 0.5) * 2 : sf === 'mud' || sf === 'deep' || sf === 'deepsnow' ? 0.7 * (noise1(r.s * 0.33 + k * 7.3) - 0.5) * 2 + 0.25 * (noise1(r.s * 1.7 + k * 13.1) - 0.5) * 2 + 0.2 : 0.25 * (noise1(r.s * 1.7 + k * 13.1) - 0.5) * 2;   // грязь расползается на обочину неровно, край не повторяет кромку дороги линейкой
    c.fillStyle = SP[sf] || pAsph; band(a0, a1, r => r.c0 - r.RH + jag(r, -1), r => r.c0 + r.RH + jag(r, 1));
    if (sf === 'wet') { c.fillStyle = T.wet; band(a0, a1, r => r.c0 - r.RH, r => r.c0 + r.RH); }
    if (sf === 'asphalt' || sf === 'wet') {
      // накатанная колея: по ходу колёс асфальт темнее и глаже, между колёс — светлая полоса с масляными пятнами
      c.lineCap = 'round';
      for (const k of [-1, 1]) for (const ln of [LANE / 2, LANE * 1.5]) { const lc = r => r.c0 + k * Math.min(ln, r.RH - LANE / 2);
        c.strokeStyle = 'rgba(18,19,22,.13)'; c.lineWidth = 0.8 * ppm; for (const o of [-0.82, 0.82]) line(a0, a1, r => lc(r) + o);
        c.strokeStyle = 'rgba(14,15,18,.10)'; c.lineWidth = 0.35 * ppm; for (const o of [-0.82, 0.82]) line(a0, a1, r => lc(r) + o);
        c.strokeStyle = 'rgba(30,28,24,.10)'; c.lineWidth = 0.5 * ppm; line(a0, a1, lc); }
      c.lineCap = 'butt';
      c.strokeStyle = 'rgba(240,240,234,.9)'; c.lineWidth = 0.13 * ppm; line(a0, a1, r => r.c0 - 0.17); line(a0, a1, r => r.c0 + 0.17);
      c.strokeStyle = 'rgba(240,240,234,.8)'; c.lineWidth = 0.16 * ppm; line(a0, a1, r => r.c0 - r.RH + 0.35); line(a0, a1, r => r.c0 + r.RH - 0.35);
      c.setLineDash([3 * ppm, 6 * ppm]); c.lineDashOffset = -((R[a0].s * ppm) % (9 * ppm));   /* фаза штриха привязана к метрам дороги, а не к камере */ c.strokeStyle = 'rgba(235,235,230,.85)'; c.lineWidth = 0.12 * ppm;
      for (const k of [-1, 1]) line(a0, a1, r => r.c0 + k * Math.min(LANE, r.RH - LANE));
      c.setLineDash([]);
    } else if (sf === 'packed' || sf === 'deepsnow' || sf === 'mud' || sf === 'deep' || sf === 'gravel') {
      // колеи: продавленные полосы под колёсами, у снега — голубоватые укатанные; трава посередине и по краям на летней грунтовке
      const snow = sf === 'packed' || sf === 'deepsnow', lanes = (r) => [-1, 1].map(k => r.c0 + k * Math.min(LANE / 2 + 0.3, r.RH - LANE / 2));
      if (sf === 'gravel' && R[a0].se < 1.2) { c.fillStyle = pGr[lookAt(R[a0].s)[0]]; c.globalAlpha = 0.55; band(a0, a1, r => r.c0 - 0.55 + jag(r, 3) * 0.6, r => r.c0 + 0.55 + jag(r, 4) * 0.6); c.globalAlpha = 1; }
      // накатанная колея есть только в вариантах «неровная колея»; она виляет, местами пропадает и сбивается в сторону
      if (TRK_MODE !== 'cars') { c.lineCap = 'round';
        const col = snow ? ['rgba(140,160,182,', 0.30] : sf === 'gravel' ? ['rgba(70,52,30,', 0.30] : ['rgba(25,15,6,', 0.38];
        for (const k of [0, 1]) for (const o of [-0.85, 0.85]) { const seed = k * 7.3 + (o > 0 ? 3.1 : 0);
          rutLine(a0, a1, r => lanes(r)[k] + o, seed, col[0], col[1], 0.62 * ppm);
          if (snow) rutLine(a0, a1, r => lanes(r)[k] + o + 0.12, seed, 'rgba(200,220,238,', 0.35, 0.16 * ppm); }
        c.globalAlpha = 1; c.lineCap = 'butt'; }
    }
  }
  // переход между покрытиями и сезонами (баг 18.12: прямые полосы и ступенька на стыке): в зоне 24 м новое покрытие ложится пятнами
  // по шуму — клетки 0,7 м поперёк и строка вдоль, доля растёт плавно; захватывает и обочину. Граница ищется по строкам, поэтому ловит и смену сезона
  const patch = (i0, i1, fill, aFn, wx, under = true) => { c.fillStyle = fill;
    // 1) плавная подложка: строками, доля без шума — без видимых ступенек; 2) поверх неровные круглые пятна разного размера
    // подложка — один контур по форме дороги с неровным краем, доля задаётся вертикальным градиентом маски: прямоугольники по строкам
    // давали лесенку на изгибах и прямые края поперёк обочины (осмотр кадров 18.12: «грязь тёмными прямоугольниками»)
    if (under) { const a0 = Math.max(0, i0), a1 = Math.min(R.length - 1, i1); if (a1 > a0) { let any = false; for (let i = a0; i <= a1; i++) if (aFn(null, R[i]) >= 0.02) { any = true; break; }
      if (any) { const L = patchLayer(c.canvas.width, c.canvas.height), lc = L.getContext('2d'); lc.setTransform(c.getTransform()); lc.clearRect(-1e4, -1e4, 2e4, 2e4); lc.globalCompositeOperation = 'source-over';
        const edge = (r, k) => r.c0 + k * (r.RH + wx * (0.55 + 0.45 * noise1(r.s * 0.9 + k * 17.3)));
        lc.fillStyle = fill; lc.beginPath(); for (let i = a0; i <= a1; i++) lc.lineTo(SX(edge(R[i], -1)), R[i].y); for (let i = a1; i >= a0; i--) lc.lineTo(SX(edge(R[i], 1)), R[i].y); lc.closePath(); lc.fill();
        const yA = R[a0].y, yB = R[a1].y, g = lc.createLinearGradient(0, yA, 0, yB), span = (yB - yA) || 1;
        for (let i = a0; i <= a1; i++) g.addColorStop(clamp((R[i].y - yA) / span, 0, 1), 'rgba(0,0,0,' + clamp(aFn(null, R[i]), 0, 1).toFixed(3) + ')');
        lc.globalCompositeOperation = 'destination-in'; lc.fillStyle = g; lc.fillRect(-1e4, Math.min(yA, yB) - 2, 2e4, Math.abs(yB - yA) + 4); lc.globalCompositeOperation = 'source-over';
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(L, 0, 0); c.restore(); } } }
    const sTop = R[Math.max(0, i0)].s, sBot = R[Math.min(R.length - 1, i1)].s;
    for (let s = Math.floor(sBot / 0.6) * 0.6; s < sTop; s += 0.6) { const r = { s, c0: cx(s), RH: halfAt(s), se: seasonAt(s) }, hw = r.RH + wx;
      for (let X = -hw; X < hw; X += 0.6) { const jx = X + (hash(X * 3.1 + s * 7.7) - 0.5) * 0.55, js = s + (hash(X * 5.3 + s * 1.9) - 0.5) * 0.55, a = aFn(jx, r) - aFn(null, r) * 0.6; if (a < 0.08) continue;
        const rad = (0.18 + 0.42 * hash(X * 9.7 + s * 3.3)) * Math.min(1, a + 0.4); c.globalAlpha = Math.min(0.7, a); c.beginPath(); c.ellipse(SX(r.c0 + jx), carSY - (js - s0) * ppm, rad * ppm * 1.25, rad * ppm, hash(s + X) * 3, 0, 6.3); c.fill(); } }
    c.globalAlpha = 1; };
  const blot = (X, s) => X === null ? 0 : (noise2(X / 1.7 + 3.1, s / 2.2) - 0.5) * 1.6 + (hash(Math.floor(X / 0.7) * 7.7 + Math.floor(s * 2) * 1.3) - 0.5) * 0.35;
  for (let i = 1; i < R.length; i++) { const A = R[i].sf, B = R[i - 1].sf; if (A === B || A === 'water' || B === 'water') continue;   // R по убыванию s: A ниже (ближе), B выше
    if (baseSurf(R[i].s) === baseSurf(R[i - 1].s)) continue;   // смена только по сезону: её сглаживает снежный слой, иначе поверх белого ложился тёмный асфальт (шов на 2400 м)
    const sb = (R[i].s + R[i - 1].s) / 2, iTop = R.findIndex(r => r.s < sb + 12), iBot = R.findIndex(r => r.s < sb - 12); const top = Math.max(0, iTop), bot = iBot < 0 ? R.length - 1 : iBot;
    const isA = (x) => x === 'asphalt' || x === 'wet';
    if (isA(A) !== isA(B)) {   // асфальт кончается или начинается: край у асфальта настоящий, но рваный; щебень и грязь натащены колёсами на 8 м асфальта.
      // Растушёвка асфальта по грунту давала тёмную полосу шире дороги (осмотр кадров 18.12)
      const asNear = isA(A), dIn = (r) => asNear ? sb - r.s : r.s - sb, dOut = (r) => -dIn(r), dirt = asNear ? B : A, asph = asNear ? A : B;
      const iA = asNear ? i : top, iB = asNear ? Math.max(i, R.findIndex(r => r.s < sb - 9) < 0 ? R.length - 1 : R.findIndex(r => r.s < sb - 9)) : i;
      const jA = asNear ? Math.max(0, R.findIndex(r => r.s < sb + 2)) : i, jB = asNear ? i : (R.findIndex(r => r.s < sb - 2) < 0 ? R.length - 1 : R.findIndex(r => r.s < sb - 2));
      patch(Math.min(iA, iB), Math.max(iA, iB), SP[dirt] || pGrav, (X, r) => X === null ? 0 : clamp(0.85 - dIn(r) / 8 + blot(X + 13, r.s) * 0.7, 0, 0.75), 0.4, false);   // грунт на асфальте
      patch(Math.min(jA, jB), Math.max(jA, jB), SP[asph] || pAsph, (X, r) => X === null ? 0 : clamp(1 - dOut(r) / 1.4 + blot(X + 29, r.s) * 1.1, 0, 1) * (dOut(r) > -0.05 ? 1 : 0), 0.2, false);   // рваный край асфальта
      continue; }
    const tOf = (s) => (s - (sb - 12)) / 24;
    patch(i, bot, SP[B] || pAsph, (X, r) => clamp(tOf(r.s) * 2 - 0.0 + blot(X, r.s) * 0.9, 0, 1) * (tOf(r.s) > 0 ? 1 : 0) * clamp(tOf(r.s) * 3, 0, 1), 1.1);       // пятна нового покрытия до границы
    patch(top, i, SP[A] || pAsph, (X, r) => clamp((1 - tOf(r.s)) * 2 - 1 + blot(X === null ? null : X + 40, r.s) * 0.9, 0, 1) * clamp((1 - tOf(r.s)) * 3, 0, 1), 1.1); }   // и старого после
  // снег ложится пятнами до того, как дорога станет накатом: доля растёт с сезоном плавно, без ступенек прозрачности
  { const k0 = R.findIndex(r => r.se > 1.2 && r.se < 1.6 && r.sf !== 'water'); if (k0 >= 0) { let k1 = k0; while (k1 < R.length - 1 && R[k1].se > 1.2 && R[k1].se < 1.6) k1++;
    patch(Math.max(0, k0 - 4), Math.min(R.length - 1, k1 + 1), SP.packed, (X, r) => clamp((r.se - 1.2) / 0.4 * 1.6 - 0.3 + blot(X === null ? null : X + 90, r.s) * 0.8, 0, 1), 1.4); } }   // на 4 строки за границу: полоса асфальта рисуется с запасом в строку и оставляла тёмный шов
  // речки на бродах через всю ширину, с берегами, камышом и рябью
  for (const F of FORDS) drawRiver(c, F, W, H, ppm, s0, carSY, camX, SX, SP, L);
  if (typeof drawDecorGround === 'function') drawDecorGround(c, W, H, ppm, s0, carSY, camX, SP, L);   // пруды, болото, овраг, рельсы, кармашки, посевы
  // столбики по краям каждые 25 м (в 3D они объёмные и сбиваются, в картинку земли не рисуем)
  if (TILT.glGround) return;
  const sA = Math.floor((s0 - (H - carSY) / ppm) / 25) * 25, sB = s0 + carSY / ppm;
  for (let s = sA; s <= sB; s += 25) { if (nearFord(s, 5)) continue; for (const side of [-1, 1]) {
    const X = cx(s) + side * (halfAt(s) + 1.2), px = SX(X), py = carSY - (s - s0) * ppm, w = Math.max(2, 0.16 * ppm);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(px + w * 0.4, py + w * 0.4, w, w * 2.2); c.fillStyle = '#f4f4f0'; c.fillRect(px - w / 2, py - w / 2, w, w); c.fillStyle = '#111'; c.fillRect(px - w / 2, py - w / 2, w, w * 0.4); } }
}
// ---------- лес в глубину: сетка 4 м, плотность по шуму, кусты на кромке, одиночные деревья в полях ----------
const CELL = 4.2;
// дерево или куст в клетке сетки (i по X, j по s) — одно и то же для картинки и для столкновений; null, если клетка пустая
function treeInCell(i, j) {
  const h0 = hash(i * 12.9898 + j * 78.233), s = (j + hash(h0 * 7.1)) * CELL, X = (i + hash(h0 * 3.7)) * CELL;
  if (nearFord(s, 4)) return null;
  const stx = settlementAt(s, 25); if (stx && Math.abs(X - cx(s)) < (stx.type === 'town' ? 90 : stx.type === 'village' ? 55 : 25)) return null;
  const d = X - cx(s), side = d >= 0 ? 1 : -1, ad = Math.abs(d), edge = forestEdge(s, side);
  if (typeof decorClear === 'function' && decorClear(s, d)) return null;   // вырубка под пруд, болото, просеку ЛЭП, железную дорогу
  let kind = 0;
  if (ad >= edge) { if (h0 > (ad > edge + DENSE_AFTER ? 0.9 : 0.45 + 0.4 * noise2(X / 28, s / 28))) return null; kind = 1; }       // лес: у дороги с прогалинами по шуму, дальше густой
  else if (ad >= edge - 2.5) { if (h0 > 0.5) return null; kind = 2; }                 // кусты на опушке
  else if (fieldZone(s, side) && ad > fieldStart(s, side) + 8) { if (h0 > 0.025) return null; kind = 1; } // одиночные деревья в поле
  else return null;
  const se = seasonAt(s), conifer = 0.3 + 0.25 * clamp((se - 1.2) / 0.8, 0, 1) + 0.25 * (noise2(X / 60 + 5, s / 60) - 0.5);
  const hT = hash(h0 * 9.3), type = kind === 2 ? (hT < 0.5 ? 1 : 2) : hT < conifer * 0.65 ? 0 : hT < conifer ? 3 : hT < conifer + (1 - conifer) * 0.55 ? 1 : 2;
  const size = kind === 2 ? 1.6 + hash(h0 * 5.5) * 1.2 : type === 0 ? 3.2 + hash(h0 * 5.5) * 2.6 : 4 + hash(h0 * 5.5) * 3.6;
  return { X, s, size, type, kind, h0 };
}
function collectTrees(W, H, ppm, s0, carSY, camX, padBot = 6) {
  const out = [], sTop = s0 + carSY / ppm + 6, sBot = s0 - (H - carSY) / ppm - padBot, xL = camX - W / 2 / ppm - 6, xR = camX + W / 2 / ppm + 6;
  for (let j = Math.floor(sBot / CELL); j <= Math.ceil(sTop / CELL); j++) for (let i = Math.floor(xL / CELL); i <= Math.ceil(xR / CELL); i++) {
    const t = treeInCell(i, j); if (!t) continue; const h0 = t.h0;
    const [la, lb, lf] = lookAt(t.s), si = hash(h0 * 2.2) < lf ? lb : la;   // на стыке сезонов деревья вперемешку
    out.push({ X: t.X, s: t.s, size: t.size, type: t.type, kind: t.kind, si, spr: TENV.trees[t.type][si][Math.floor(hash(h0 * 4.4) * 3)], rot: hash(h0 * 6.6) * 6.28 });
  }
  out.sort((a, b) => a.size - b.size);
  return out;
}
function drawTreeShadows(c, list, W, ppm, s0, carSY, camX, alpha = 1, sun = 0.32) {
  c.globalAlpha = alpha;
  for (const t of list) { const px = W / 2 + (t.X - camX) * ppm, py = carSY - (t.s - s0) * ppm, d = t.size * ppm * 1.1; c.drawImage(t.spr.sh, px - d / 2 + t.size * sun * ppm, py - d / 2 + t.size * sun * ppm, d, d); }
  c.globalAlpha = 1;
}
function drawTreeCrowns(c, list, W, ppm, s0, carSY, camX) {
  for (const t of list) {
    const px = W / 2 + (t.X - camX) * ppm, py = carSY - (t.s - s0) * ppm, d = t.size * ppm * 1.1;
    c.drawImage(t.spr.img, px - d / 2, py - d / 2, d, d);
  }
}
