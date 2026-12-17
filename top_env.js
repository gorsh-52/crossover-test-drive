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
const forestEdge = (s, side) => fieldZone(s, side) ? 1e9 : halfAt(s) + 3.8 + noise1(s / 37 + side * 9.1 + TRACK.noiseOff) * 4.5 + noise1(s / 9 + side * 3.3) * 1.2;
const fieldStart = (s, side) => halfAt(s) + 6 + noise1(s / 50 + side * 5.5) * 2;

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
  T.asphalt = tile(S, '#4a4d52', (x, w) => { blobs(x, w, S, 40, ['rgb(60,63,68)', 'rgb(84,86,90)', 'rgb(56,58,62)'], 20, 80, 0.5); dots(x, S, 9000, ['#5b5e63', '#3d4045', '#6a6d72'], 0.5, 1.2, 0.6);
    for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(34,36,40,.25)'; const pw = rnd(20, 50), ph = rnd(14, 30), px = rnd(0, S - pw), py = rnd(0, S - ph); x.beginPath(); x.roundRect ? x.roundRect(px, py, pw, ph, 4) : x.rect(px, py, pw, ph); x.fill(); }
    x.strokeStyle = 'rgba(25,26,28,.6)'; x.lineWidth = 1.2; for (let i = 0; i < 14; i++) { let px = rnd(0, S), py = rnd(0, S); x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += rnd(-14, 14); py += rnd(-14, 14); x.lineTo(px, py); } x.stroke(); } });
  T.gravel = tile(S, '#8f7c5c', (x, w) => { blobs(x, w, S, 50, ['rgb(120,104,78)', 'rgb(160,142,110)', 'rgb(104,90,66)'], 20, 70, 0.5); dots(x, S, 7000, ['#b4a07c', '#6e5e44', '#cbbb98', '#857257'], 0.8, 2.2, 0.8); });
  T.mud = tile(S, '#5a4128', (x, w) => { blobs(x, w, S, 50, ['rgb(70,50,30)', 'rgb(104,78,48)', 'rgb(52,36,22)'], 20, 90, 0.55); dots(x, S, 3000, ['#6e5232', '#3e2c18'], 1, 3, 0.6);
    for (let i = 0; i < 10; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(12, 34); w(q => { q.fillStyle = 'rgba(60,72,70,.75)'; q.beginPath(); q.ellipse(px, py, r * 1.6, r, rnd(0, 3), 0, 7); q.fill(); q.fillStyle = 'rgba(200,220,230,.18)'; q.beginPath(); q.ellipse(px - r * 0.3, py - r * 0.2, r * 0.8, r * 0.35, 0.3, 0, 7); q.fill(); }); } });
  T.deep = tile(S, '#3e2a17', (x, w) => { blobs(x, w, S, 50, ['rgb(50,34,20)', 'rgb(80,58,34)', 'rgb(36,24,14)'], 20, 90, 0.6); for (let i = 0; i < 16; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(14, 40); w(q => { q.fillStyle = 'rgba(48,58,56,.8)'; q.beginPath(); q.ellipse(px, py, r * 1.5, r, rnd(0, 3), 0, 7); q.fill(); }); } });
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
// ---------- земля, обочины, дорога: строками ----------
function drawGround(c, W, H, ppm, s0, carSY, camX, L) {
  ensureEnv();
  const T = TENV.tex, tx = W / 2 - camX * ppm, ty = carSY + s0 * ppm, SX = (X) => W / 2 + (X - camX) * ppm, step = 6;
  const P = (img) => pat(c, img, ppm, tx, ty);
  const pAsph = P(T.asphalt), pGrav = P(T.gravel), pField = [P(T.field[0]), P(T.field[1])], pGr = T.grass.map(P);
  const SP = { asphalt: pAsph, wet: pAsph, gravel: pGrav, mud: P(T.mud), deep: P(T.deep), packed: P(T.packed), deepsnow: P(T.deepsnow), ice: P(T.ice), water: P(T.water) };
  const BAND = 24;
  for (let y0 = 0; y0 < H; y0 += BAND) {
    const [la, lb, fr] = lookAt(s0 + (carSY - y0 - BAND / 2) / ppm);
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
  // полотно по участкам покрытия
  for (const [i0, i1, sf] of runs(r => r.sf)) {
    const [a0, a1] = ext(i0, i1);
    c.fillStyle = SP[sf] || pAsph; band(a0, a1, r => r.c0 - r.RH, r => r.c0 + r.RH);
    if (sf === 'wet') { c.fillStyle = T.wet; band(a0, a1, r => r.c0 - r.RH, r => r.c0 + r.RH); }
    if (sf === 'asphalt' || sf === 'wet') {
      c.strokeStyle = 'rgba(20,20,22,.16)'; c.lineWidth = 0.5 * ppm;
      for (const k of [-1, 1]) for (const ln of [LANE / 2, LANE * 1.5]) for (const o of [-0.8, 0.8]) line(a0, a1, r => r.c0 + k * (Math.min(ln, r.RH - LANE / 2) + o));
      c.strokeStyle = 'rgba(235,235,230,.85)'; c.lineWidth = 0.12 * ppm; line(a0, a1, r => r.c0 - 0.2); line(a0, a1, r => r.c0 + 0.2);
      c.strokeStyle = 'rgba(235,235,230,.7)'; c.lineWidth = 0.1 * ppm; line(a0, a1, r => r.c0 - r.RH + 0.3); line(a0, a1, r => r.c0 + r.RH - 0.3);
      c.setLineDash([3 * ppm, 6 * ppm]); c.lineDashOffset = -((R[a0].s * ppm) % (9 * ppm));   // фаза штриха привязана к метрам дороги, а не к камере c.strokeStyle = 'rgba(235,235,230,.85)'; c.lineWidth = 0.12 * ppm;
      for (const k of [-1, 1]) line(a0, a1, r => r.c0 + k * Math.min(LANE, r.RH - LANE));
      c.setLineDash([]);
    } else if (sf === 'packed' || sf === 'deepsnow' || sf === 'mud' || sf === 'deep' || sf === 'gravel') {
      c.strokeStyle = sf === 'packed' ? 'rgba(150,165,178,.22)' : sf === 'deepsnow' ? 'rgba(170,186,200,.28)' : 'rgba(25,15,6,.32)'; c.lineWidth = 0.44 * ppm;
      for (const k of [-1, 1]) for (const ln of [LANE / 2, LANE * 1.5]) for (const o of [-0.8, 0.8]) line(a0, a1, r => r.c0 + k * Math.min(ln, r.RH - LANE / 2) + o);
    }
  }
  // переход между покрытиями: полосами по 2 м с нарастающей прозрачностью, 10 м в каждую сторону от границы
  const bandRange = (sA, sB) => { let a0 = -1, a1 = -1; for (let i = 0; i < R.length; i++) if (R[i].s <= sB && R[i].s >= sA) { if (a0 < 0) a0 = i; a1 = i; } if (a0 < 0 || a1 <= a0) return; band(a0, a1, r => r.c0 - r.RH, r => r.c0 + r.RH); };
  for (const q of LAYOUT) { const b = q[0]; if (b < R[R.length - 1].s - 12 || b > R[0].s + 12) continue; const A = surfaceAt(b - 11), B = surfaceAt(b + 11); if (A === B || A === 'water' || B === 'water') continue;
    for (let k = 0; k < 5; k++) { c.globalAlpha = 0.12 + 0.13 * k; c.fillStyle = SP[B] || pAsph; bandRange(b - 10 + 2 * k, b - 8 + 2 * k); c.fillStyle = SP[A] || pAsph; c.globalAlpha = 0.64 - 0.13 * k; bandRange(b + 2 * k, b + 2 + 2 * k); }
    c.globalAlpha = 1; }
  // снег ложится пятнами до того, как дорога станет накатом
  for (const [i0, i1, q] of runs(r => r.se > 1.2 && r.se < 1.6 && r.sf !== 'water' ? Math.round((r.se - 1.2) / 0.4 * 5) : -1)) { if (q < 1) continue; const [a0, a1] = ext(i0, i1); c.globalAlpha = q / 6.5; c.fillStyle = SP.packed; band(a0, a1, r => r.c0 - r.RH, r => r.c0 + r.RH); c.globalAlpha = 1; }
  // речки на бродах через всю ширину, с берегами, камышом и рябью
  for (const F of FORDS) {
    const yW0 = carSY - (F.to - s0) * ppm, yW1 = carSY - (F.from - s0) * ppm;
    if (yW1 < -20 * ppm || yW0 > H + 20 * ppm) continue;
    c.fillStyle = 'rgba(96,78,52,.85)'; c.fillRect(0, yW0 - 1.8 * ppm, W, yW1 - yW0 + 3.6 * ppm);
    c.fillStyle = SP.water; c.fillRect(0, yW0, W, yW1 - yW0); if (L < 0.4) { c.fillStyle = 'rgba(0,10,30,.25)'; c.fillRect(0, yW0, W, yW1 - yW0); }
    c.strokeStyle = '#6b7a3a'; c.lineWidth = Math.max(1, ppm * 0.06);
    for (const sb of [F.from, F.to]) { const y = carSY - (sb - s0) * ppm;
      for (let i = -60; i < 60; i += 0.6) { const X = cx(sb) + i; if (Math.abs(i) < halfAt(sb) + 1 || hash(i * 3 + sb) < 0.3) continue; const px = SX(X), h = hash(i * 9 + sb) * 0.9 + 0.3; c.beginPath(); c.moveTo(px, y); c.lineTo(px + 0.2 * ppm, y + (sb === F.from ? -h : h) * ppm); c.stroke(); } }
    c.strokeStyle = 'rgba(200,225,245,.35)'; c.lineWidth = Math.max(1, ppm * 0.05);
    for (let i = 0; i < 18; i++) { const sx = F.from + 1 + hash(i + F.from) * (F.to - F.from - 2), X = camX + (hash(i * 3) - 0.5) * W / ppm + ((GAME.t * 0.6 + i * 1.7) % 6) - 3, y = carSY - (sx - s0) * ppm; c.beginPath(); c.moveTo(SX(X), y); c.lineTo(SX(X + 1.2), y); c.stroke(); }
  }
  // столбики по краям каждые 25 м
  const sA = Math.floor((s0 - (H - carSY) / ppm) / 25) * 25, sB = s0 + carSY / ppm;
  for (let s = sA; s <= sB; s += 25) { if (nearFord(s, 5)) continue; for (const side of [-1, 1]) {
    const X = cx(s) + side * (halfAt(s) + 1.2), px = SX(X), py = carSY - (s - s0) * ppm, w = Math.max(2, 0.16 * ppm);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(px + w * 0.4, py + w * 0.4, w, w * 2.2); c.fillStyle = '#f4f4f0'; c.fillRect(px - w / 2, py - w / 2, w, w); c.fillStyle = '#111'; c.fillRect(px - w / 2, py - w / 2, w, w * 0.4); } }
}
// ---------- лес в глубину: сетка 4 м, плотность по шуму, кусты на кромке, одиночные деревья в полях ----------
const CELL = 4.2;
function collectTrees(W, H, ppm, s0, carSY, camX, padBot = 6) {
  const out = [], sTop = s0 + carSY / ppm + 6, sBot = s0 - (H - carSY) / ppm - padBot, xL = camX - W / 2 / ppm - 6, xR = camX + W / 2 / ppm + 6;
  for (let j = Math.floor(sBot / CELL); j <= Math.ceil(sTop / CELL); j++) for (let i = Math.floor(xL / CELL); i <= Math.ceil(xR / CELL); i++) {
    const h0 = hash(i * 12.9898 + j * 78.233), s = (j + hash(h0 * 7.1)) * CELL, X = (i + hash(h0 * 3.7)) * CELL;
    if (nearFord(s, 4)) continue;
    const stx = settlementAt(s, 25); if (stx && Math.abs(X - cx(s)) < (stx.type === 'town' ? 90 : stx.type === 'village' ? 55 : 25)) continue;
    const d = X - cx(s), side = d >= 0 ? 1 : -1, ad = Math.abs(d), edge = forestEdge(s, side);
    let kind = 0, size;
    if (ad >= edge) { if (h0 > 0.45 + 0.4 * noise2(X / 28, s / 28)) continue; kind = 1; }       // лес, с прогалинами по шуму
    else if (ad >= edge - 2.5 && edge < 1e8) { if (h0 > 0.5) continue; kind = 2; }                 // кусты на опушке
    else if (fieldZone(s, side) && ad > fieldStart(s, side) + 8) { if (h0 > 0.025) continue; kind = 1; } // одиночные деревья в поле
    else continue;
    const se = seasonAt(s), conifer = 0.3 + 0.25 * clamp((se - 1.2) / 0.8, 0, 1) + 0.25 * (noise2(X / 60 + 5, s / 60) - 0.5);
    const hT = hash(h0 * 9.3), type = kind === 2 ? (hT < 0.5 ? 1 : 2) : hT < conifer * 0.65 ? 0 : hT < conifer ? 3 : hT < conifer + (1 - conifer) * 0.55 ? 1 : 2;
    size = kind === 2 ? 1.6 + hash(h0 * 5.5) * 1.2 : type === 0 ? 3.2 + hash(h0 * 5.5) * 2.6 : 4 + hash(h0 * 5.5) * 3.6;
    const [la, lb, lf] = lookAt(s), si = hash(h0 * 2.2) < lf ? lb : la;   // на стыке сезонов деревья вперемешку
    out.push({ X, s, size, type, kind, si, spr: TENV.trees[type][si][Math.floor(hash(h0 * 4.4) * 3)], rot: hash(h0 * 6.6) * 6.28 });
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
