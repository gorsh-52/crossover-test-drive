// ===== Вид сбоку =====
const CG = { x: AXLES[1] - CAR.a, y: 0.62 };        // ЦТ в координатах кадра
const IMG = { left: FRAME.x0 - CG.x, top: FRAME.top - CG.y, w: FRAME.w, h: FRAME.h };
const SEAS = {
  grass: ['#8a8a3c', '#6f6a40', '#d9e0e4', '#eef3f6'], soil: ['#5d4a33', '#4f3f2c', '#cfd8de', '#e3eaef'],
  hills: ['#7d8ea0', '#6e7c8b', '#b9c7d3', '#cfdae3'], forest: ['#7a6a2c', '#5c4a2c', '#8e9ba3', '#a7b4bc']
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixHex = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
const seasCol = (arr, s) => { const i = Math.min(2, Math.floor(s)); return mixHex(arr[i], arr[i + 1], clamp(s - i, 0, 1)); };
const SURF_COL = { asphalt: '#46494e', wet: '#2c2f33', gravel: '#8f7a58', mud: '#5a4128', deep: '#3d2a17', packed: '#dfe5ea', deepsnow: '#f3f7fa', ice: '#bcd6e6', water: '#6d5a3d' };

let camY = 0, leaves = [], flakes = [], drops = [], spray = [], stars = [];
for (let i = 0; i < 120; i++) stars.push([Math.random(), Math.random() * 0.55, Math.random()]);

function skyColors() {
  const e = sunElev(), d = clamp((e + 0.1) / 0.4, 0, 1), dusk = Math.exp(-(((e - 0.02) / 0.16) ** 2));
  let top = mixHex('#070b1a', '#4f8fd8', d), hor = mixHex('#1b2440', '#cfe6f3', d);
  if (dusk > 0.05) { top = mixHex(top.startsWith('rgb') ? rgbToHex(top) : top, '#3b4f7a', dusk * 0.7); hor = mixHex(rgbToHex(hor), '#f2a65a', dusk * 0.8); }
  const over = ['cloudy', 'rain', 'snow', 'fog'].includes(ENV.weather) ? ENV.wInt : 0;
  if (over > 0) { const g = d > 0.3 ? ['#8e979f', '#c3c9ce'] : ['#2a2f37', '#3a4048']; top = mixHex(rgbToHex(top), g[0], over * 0.75); hor = mixHex(rgbToHex(hor), g[1], over * 0.75); }
  return [top, hor];
}
function rgbToHex(c) { if (c[0] === '#') return c; const m = c.match(/\d+/g).map(Number); return '#' + m.map(v => v.toString(16).padStart(2, '0')).join(''); }

function drawTree(c, type, x, y, h, s, seed) {
  const crown = s < 1 ? 1 : s < 1.6 ? 0.45 : 0;
  c.save(); c.translate(x, y);
  if (type === 0) {               // ель
    c.fillStyle = '#3a2a1c'; c.fillRect(-h * 0.03, -h * 0.15, h * 0.06, h * 0.15);
    for (let i = 0; i < 4; i++) {
      const w = h * (0.36 - i * 0.07), yb = -h * (0.12 + i * 0.2), yt = yb - h * 0.32;
      c.fillStyle = i % 2 ? '#1f3b2a' : '#24422f'; c.beginPath(); c.moveTo(-w, yb); c.lineTo(0, yt); c.lineTo(w, yb); c.closePath(); c.fill();
      if (s >= 1.6) { c.fillStyle = 'rgba(240,246,250,.92)'; c.beginPath(); c.moveTo(-w * 0.55, yb - h * 0.12); c.lineTo(0, yt); c.lineTo(w * 0.55, yb - h * 0.12); c.quadraticCurveTo(0, yb - h * 0.06, -w * 0.55, yb - h * 0.12); c.fill(); }
    }
  } else {
    const birch = type === 1;
    c.strokeStyle = birch ? '#e9e6dc' : '#4a3626'; c.lineWidth = Math.max(1, h * 0.05); c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -h * 0.75); c.stroke();
    c.lineWidth = Math.max(1, h * 0.022);
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (hash(seed + i) - 0.5) * 1.8, yy = -h * (0.4 + i * 0.08); c.beginPath(); c.moveTo(0, yy); c.lineTo(Math.cos(a) * h * 0.3, yy + Math.sin(a) * h * 0.3); c.stroke(); }
    if (birch) { c.strokeStyle = '#222'; c.lineWidth = Math.max(1, h * 0.015); for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(-h * 0.025, -h * 0.14 * i); c.lineTo(h * 0.02, -h * 0.14 * i - 2); c.stroke(); } }
    if (crown > 0) {
      const cols = birch ? ['#e2b23a', '#d4a12b', '#eec65a'] : ['#d6752b', '#b8452a', '#e09a3a'];
      const late = s >= 1 ? 0.6 : 0;
      for (let i = 0; i < 14 * crown + 2; i++) {
        const rx = (hash(seed * 3 + i) - 0.5) * h * 0.55, ry = -h * (0.55 + hash(seed * 7 + i) * 0.4), rr = h * (0.08 + hash(seed + i * 5) * 0.08);
        c.fillStyle = late ? mixHex(cols[i % 3], '#7a5a2e', late) : cols[i % 3]; c.globalAlpha = 0.9;
        c.beginPath(); c.arc(rx, ry, rr, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
    } else if (s >= 1.6) { c.strokeStyle = 'rgba(245,248,250,.8)'; c.lineWidth = Math.max(1, h * 0.012); c.beginPath(); c.moveTo(-h * 0.2, -h * 0.55); c.lineTo(h * 0.2, -h * 0.6); c.stroke(); }
  }
  c.restore();
}

function render(c, W, H) {
  const ppm = Math.min(W * 0.2 / 4.84, H / 9), anchorX = W * 0.35, u = H / 40;
  const s = seasonAt(car.x), L = daylight(), sky = skyColors();
  camY += ((car.y - 0.8) - camY) * 0.08;
  const baseY = H * 0.70;
  const SX = (x) => anchorX + (x - car.x) * ppm, SY = (y) => baseY - (y - camY) * ppm;
  // небо
  const g = c.createLinearGradient(0, 0, 0, H * 0.7); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const night = 1 - clamp((sunElev() + 0.1) / 0.35, 0, 1);
  if (night > 0.1) { c.fillStyle = '#fff'; stars.forEach(([x, y, b]) => { c.globalAlpha = night * (0.4 + 0.6 * b) * (1 - ENV.wInt * 0.9); c.fillRect(x * W, y * H, 1.5 * DPR, 1.5 * DPR); }); c.globalAlpha = 1; }
  const ang = (ENV.tod - 6) / 12 * Math.PI, sunX = W * (0.5 - 0.42 * Math.cos(ang)), sunY = H * (0.62 - 0.5 * Math.sin(ang));
  if (sunElev() > -0.1) { const gl = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, H * 0.12); gl.addColorStop(0, `rgba(255,240,200,${0.9 * (1 - ENV.wInt * 0.8)})`); gl.addColorStop(1, 'rgba(255,240,200,0)'); c.fillStyle = gl; c.fillRect(0, 0, W, H); }
  else { const mx = W * (0.5 + 0.42 * Math.cos(ang)), my = H * (0.62 + 0.5 * Math.sin(ang)); c.fillStyle = `rgba(235,240,255,${0.9 - ENV.wInt * 0.6})`; c.beginPath(); c.arc(mx, my, H * 0.025, 0, 7); c.fill(); }
  // облака
  const cloudA = 0.25 + 0.6 * (ENV.weather === 'clear' ? 0 : ENV.wInt);
  c.fillStyle = L > 0.4 ? `rgba(255,255,255,${cloudA * 0.8})` : `rgba(80,90,105,${cloudA})`;
  for (let i = 0; i < 9; i++) { const cx = ((i * 263 - car.x * 2 * ppm * 0.02) % (W * 1.4) + W * 1.4) % (W * 1.4) - W * 0.2, cy = H * (0.08 + hash(i) * 0.18); for (let j = 0; j < 5; j++) { c.beginPath(); c.arc(cx + j * H * 0.05, cy + Math.sin(j * 2 + i) * H * 0.015, H * (0.04 + hash(i * 9 + j) * 0.03), 0, 7); c.fill(); } }
  // дальние холмы
  c.fillStyle = mixHex(rgbToHex(seasCol(SEAS.hills, s)), '#20283a', 1 - L);
  c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 10) { const wx = x / ppm * 0.5 + car.x * 0.05; c.lineTo(x, H * 0.48 - (Math.sin(wx / 9) * 0.6 + Math.sin(wx / 4.1 + 2) * 0.3 + 1) * H * 0.07); } c.lineTo(W, H); c.fill();
  // лес силуэтом
  c.fillStyle = mixHex(rgbToHex(seasCol(SEAS.forest, s)), '#141a22', (1 - L) * 0.9);
  c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 6) { const wx = x / ppm + car.x * 0.15; c.lineTo(x, H * 0.55 - (0.5 + Math.abs(Math.sin(wx * 1.3)) * 0.6 + hash(Math.floor(wx * 2)) * 0.4) * H * 0.05); } c.lineTo(W, H); c.fill();
  // туман прячет дальний план
  const fog = ENV.weather === 'fog' ? ENV.wInt : (ENV.weather === 'rain' || ENV.weather === 'snow') ? ENV.wInt * 0.3 : 0;
  if (fog > 0) { c.fillStyle = L > 0.4 ? `rgba(220,225,230,${fog * 0.6})` : `rgba(60,66,75,${fog * 0.6})`; c.fillRect(0, 0, W, H); }
  // деревья: средний и ближний планы
  const dim = (1 - L) * 0.85;
  for (const [k, sc, spacing, yb] of [[0.35, 0.45, 6, 0.6], [0.7, 0.85, 10, 0.66]]) {
    const ppmL = ppm * sc, camU = car.x * k, u0 = Math.floor((camU - anchorX / ppmL) / spacing) - 1, u1 = Math.ceil((camU + (W - anchorX) / ppmL) / spacing) + 1;
    for (let i = u0; i <= u1; i++) {
      if (hash(i * 1.7 + k) < 0.25) continue;
      const type = s >= 1.6 ? (hash(i + 3) < 0.55 ? 0 : (hash(i) < 0.5 ? 1 : 2)) : (hash(i + 3) < 0.25 ? 0 : (hash(i) < 0.55 ? 1 : 2));
      const ux = i * spacing + (hash(i * 5.3) - 0.5) * spacing * 0.6, x = anchorX + (ux - camU) * ppmL;
      drawTree(c, type, x, H * yb + (hash(i) - 0.5) * H * 0.03, (8 + hash(i * 2.1) * 7) * ppmL, s, i);
    }
    if (dim > 0.02) { c.fillStyle = `rgba(6,10,22,${dim * 0.55})`; c.fillRect(0, 0, W, H); }
  }
  // земля и дорога по столбцам
  const x0 = car.x - anchorX / ppm - 2, step = 3;
  for (let sx = 0; sx <= W + step; sx += step) {
    const x = x0 + sx / ppm + 2, y = SY(ground(x)), sf = surfaceAt(x);
    c.fillStyle = seasCol(SEAS.soil, s); c.fillRect(sx, y, step + 1, H - y);
    c.fillStyle = SURF_COL[sf]; c.fillRect(sx, y, step + 1, (sf === 'deepsnow' ? 0.5 : 0.38) * ppm);
    if (sf === 'wet' || sf === 'ice' || sf === 'deep') { c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(sx, y, step + 1, 0.04 * ppm); }
  }
  // разметка и столбики
  for (let x = Math.floor((car.x - anchorX / ppm) / 6) * 6; x < car.x + (W - anchorX) / ppm; x += 6) {
    const sf = surfaceAt(x); if (sf === 'asphalt' || sf === 'wet') { c.fillStyle = 'rgba(240,240,240,.75)'; c.fillRect(SX(x), SY(ground(x)) + 0.05 * ppm, 3 * ppm, 0.06 * ppm); }
  }
  for (let x = Math.floor((car.x - anchorX / ppm) / 25) * 25; x < car.x + (W - anchorX) / ppm; x += 25) {
    const px = SX(x), py = SY(ground(x)); c.fillStyle = '#f2f2f2'; c.fillRect(px - 0.05 * ppm, py - 1.0 * ppm, 0.1 * ppm, 1.0 * ppm); c.fillStyle = '#111'; c.fillRect(px - 0.05 * ppm, py - 0.85 * ppm, 0.1 * ppm, 0.15 * ppm);
  }
  // вода в броде
  for (const F of FORDS) {
    const wl = SY(waterLevel(F)), f0 = SX(F.from), f1 = SX(F.to);
    if (f1 < 0 || f0 > W) continue;
    c.fillStyle = L > 0.4 ? 'rgba(60,120,180,.62)' : 'rgba(20,40,70,.7)'; c.beginPath(); c.moveTo(f0, wl);
    for (let x = F.from; x <= F.to; x += 0.25) c.lineTo(SX(x), Math.max(wl, SY(ground(x)))); c.lineTo(f1, wl); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = DPR; for (let i = 0; i < 3; i++) { const xx = F.from + 2 + i * 3 + Math.sin(GAME.t * 2 + i) * 0.6; c.beginPath(); c.moveTo(SX(xx), wl + 1); c.lineTo(SX(xx + 1.2), wl + 1); c.stroke(); }
    // камыш по берегам
    c.strokeStyle = L > 0.4 ? '#6b7a3a' : '#2a3018'; c.lineWidth = Math.max(1, ppm * 0.03);
    for (const bx of [F.from - 1.5, F.to + 0.3]) for (let i = 0; i < 8; i++) { const x = bx + i * 0.15, gy = SY(ground(x)); c.beginPath(); c.moveTo(SX(x), gy); c.lineTo(SX(x + 0.1), gy - (0.6 + hash(i + bx) * 0.6) * ppm); c.stroke(); }
  }
  // знаки
  const signs = []; ZONES.forEach(z => signs.push([z.from, 'limit'], [z.cam, 'cam'], [z.to, 'end']));
  ZONES.forEach(z => signs.push([z.from - 300, 'txt', 'КАМЕРА 300 м']));
  signs.push([840, 'txt', 'ГРЯЗЬ'], [450, 'txt', 'ТРАМПЛИН 150 м'], ...FORDS.flatMap(F => [[F.from - 120, 'txt', 'БРОД 120 м'], [F.from - 50, 'txt', 'БРОД 50 м']]), [2390, 'txt', 'ГОЛОЛЁД'], [TRACK_LEN, 'txt', 'ФИНИШ'], [6, 'txt', 'СТАРТ']);
  signs.forEach(([x, kd, t]) => { const px = SX(x); if (px > -60 && px < W + 60) drawSign(c, px, SY(ground(x)), ppm, kd, t); });
  // канистры с бензином
  for (const [cs] of CANS) { if (GAME.cans[cs] > 0) continue; const px = SX(cs), py = SY(ground(cs)); if (px < -40 || px > W + 40) continue;
    c.fillStyle = '#c8281e'; c.fillRect(px - 0.2 * ppm, py - 0.5 * ppm, 0.4 * ppm, 0.5 * ppm); c.fillStyle = '#7a1510'; c.fillRect(px - 0.12 * ppm, py - 0.62 * ppm, 0.2 * ppm, 0.1 * ppm);
    c.fillStyle = '#ffd36b'; c.font = '700 ' + 0.3 * ppm + 'px system-ui'; c.textAlign = 'center'; c.fillText('⛽', px, py - 0.9 * ppm); }
  // листья и брызги за машиной: на земле и в полёте
  updateParticles(1 / 60, s, ppm);
  drawLeaves(c, SX, SY, ppm);
  // полиция: у камер стоит, при погоне едет за нами
  for (const sp of policeSpots()) { const px = SX(sp.s); if (px < -6 * ppm || px > W + 6 * ppm) continue; drawPoliceSide(c, SX, SY, ppm, sp.s, sp.chase); }
  // машина
  drawCar(c, SX, SY, ppm);
  drawSpray(c, SX, SY, ppm);
  // осадки
  drawPrecip(c, W, H, ppm);
  if (fog > 0) { c.fillStyle = L > 0.4 ? `rgba(225,230,235,${fog * 0.18})` : `rgba(50,55,65,${fog * 0.2})`; c.fillRect(0, 0, W, H); }
  drawNight(c, W, H, SX, SY, ppm, L);
  if (ENV.flash > 0) { c.fillStyle = `rgba(255,255,255,${ENV.flash * 2})`; c.fillRect(0, 0, W, H); }
  drawHUD(c, W, H, u);
}
function drawSign(c, px, gy, ppm, kind, txt) {
  c.fillStyle = '#777'; c.fillRect(px - 0.05 * ppm, gy - 2.4 * ppm, 0.1 * ppm, 2.4 * ppm);
  const y = gy - 2.6 * ppm, r = 0.42 * ppm; c.textAlign = 'center'; c.textBaseline = 'middle';
  if (kind === 'limit') { c.fillStyle = '#fff'; c.beginPath(); c.arc(px, y, r, 0, 7); c.fill(); c.lineWidth = 0.09 * ppm; c.strokeStyle = '#d0202a'; c.stroke(); c.fillStyle = '#111'; c.font = '800 ' + 0.4 * ppm + 'px system-ui'; c.fillText('60', px, y); }
  else if (kind === 'end') { c.fillStyle = '#fff'; c.beginPath(); c.arc(px, y, r, 0, 7); c.fill(); c.strokeStyle = '#333'; c.lineWidth = 0.05 * ppm; c.stroke(); c.beginPath(); c.moveTo(px - r * .7, y + r * .7); c.lineTo(px + r * .7, y - r * .7); c.stroke(); }
  else if (kind === 'cam') { c.fillStyle = '#2b5fb0'; c.fillRect(px - r, y - r, 2 * r, 2 * r); c.fillStyle = '#fff'; c.fillRect(px - r * .55, y - r * .3, r * .9, r * .6); }
  else { c.font = '700 ' + 0.3 * ppm + 'px system-ui'; const w = c.measureText(txt).width + 0.3 * ppm; c.fillStyle = '#f2c230'; c.fillRect(px - w / 2, y - 0.3 * ppm, w, 0.6 * ppm); c.fillStyle = '#111'; c.fillText(txt, px, y); }
}
function drawCar(c, SX, SY, ppm) {
  const body = getTinted(GAME.color).side;
  // тень
  c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(SX(car.x), SY(ground(car.x)) + 0.02 * ppm, 2.3 * ppm, 0.12 * ppm, 0, 0, 7); c.fill();
  const wheelAt = (i, ang) => { const [wx, wy] = car.wheel[i]; c.save(); c.translate(SX(wx), SY(wy)); if (GAME.flat && i === 0) { c.translate(0, 0.05 * ppm); c.scale(1.04, 0.84); } c.rotate(ang); c.drawImage(ART.wheel, -0.4 * ppm, -0.4 * ppm, 0.8 * ppm, 0.8 * ppm); c.restore(); };
  c.save(); c.translate(SX(car.x), SY(car.y)); c.rotate(-car.th);
  // кузов, грязь и повреждения рисуем одинаково: смятый перед и зад сжимают крайние полосы
  const Z = GAME.zones, dx0 = IMG.left * ppm, dy0 = -IMG.top * ppm, dw = IMG.w * ppm, dh = IMG.h * ppm, fC = Z.front * 0.45 * ppm, rC = Z.rear * 0.35 * ppm, roofC = Z.roof * 0.24 * ppm;
  const sag = Z.under * 0.05 * ppm;                                   // просевшая подвеска
  c.translate(0, sag);
  const layer = (img, a) => { if (a <= 0.01) return; c.globalAlpha = Math.min(1, a); crumpleDraw(c, img, dx0, dy0, dw, dh, fC, rC, 0.82, 0.15, roofC); c.globalAlpha = 1; };
  layer(body, 1); layer(ART.sideDirt, GAME.dirt * 1.1);
  for (const k of ['front', 'rear', 'right', 'roof', 'under']) layer(ART.sideZ[k], Z[k] * 1.4);
  // трещины на лобовом, разбитые фары и фонари
  const crackA = clamp(Math.max((Z.front - 0.3) / 0.4, (Z.roof - 0.2) / 0.4), 0, 1);
  if (crackA > 0) { c.globalAlpha = crackA; const cw = 0.7 * ppm; c.drawImage(ART.crack, (0.62 - CG.x) * ppm - cw / 2, -(1.3 - CG.y) * ppm - cw / 2, cw, cw); c.globalAlpha = 1; }
  const lamp = (x0, y0, w, h, n) => { if (n >= 2) return; c.fillStyle = 'rgba(25,25,28,.85)'; c.fillRect((x0 - CG.x) * ppm, -(y0 - CG.y) * ppm, w * ppm, h * ppm); c.strokeStyle = 'rgba(220,235,245,.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo((x0 - CG.x) * ppm, -(y0 - CG.y) * ppm); c.lineTo((x0 + w - CG.x) * ppm, -(y0 - h - CG.y) * ppm); c.stroke(); };
  lamp(2.0 - Z.front * 0.45, 0.94, 0.36, 0.09, GAME.lightsF); lamp(-2.52 + Z.rear * 0.35, 1.1, 0.38, 0.07, GAME.lightsR);
  if (GAME.snowRoof > 0.02) {
    const t = GAME.snowRoof * 0.09, pts = ART.roofProfile.map(([px, py]) => [(px / 300 + IMG.left) * ppm, (-IMG.top + py / 300) * ppm]);
    if (pts.length > 2) {
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      pts.forEach(([x, y], i) => c.lineTo(x, y - t * ppm * (0.75 + 0.25 * Math.sin(i * 1.7))));
      for (let i = pts.length - 1; i >= 0; i--) c.lineTo(pts[i][0], pts[i][1] + 0.5);
      const sg = c.createLinearGradient(0, pts[0][1] - t * ppm, 0, pts[0][1]); sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, '#cfd9e2');
      c.fillStyle = sg; c.fill();
    }
  }
  // стоп-сигналы и фары на кузове
  if (INP.brake && GAME.running && GAME.lightsR > 0) { c.fillStyle = 'rgba(255,30,30,.9)'; c.fillRect((-2.5 + Z.rear * 0.35 - CG.x) * ppm, -(1.09 - CG.y) * ppm, 0.38 * ppm, 0.05 * ppm); }
  c.restore();
  wheelAt(1, -car.aR); wheelAt(0, -car.aF);
  const cs = Math.cos(car.th), sn = Math.sin(car.th), hx = 1.6 - CG.x, hy = 0.95 - CG.y;
  smokeStep(c, SX(car.x + hx * cs - hy * sn), SY(car.y + hx * sn + hy * cs), ppm, 1 / 60);
  if (GAME.running && car.y - ground(car.x) < 0.34 && speed(car) > 4) for (let i = 0; i < 4; i++) GAME.debris.push({ x: car.x + (Math.random() - 0.5) * 2, y: ground(car.x) + 0.05, vx: car.vx * (0.3 + Math.random() * 0.4) - 2, vy: 1 + Math.random() * 2, rot: 0, vr: 0, col: '#ffb43a', sz: 0.05, life: 0.35, spark: true });
  for (const p of GAME.debris) { p.vy -= 9.8 / 60; p.x += p.vx / 60; p.y += p.vy / 60; p.rot += p.vr / 60; p.life -= 1 / 60; const gy = ground(p.x); if (p.y < gy) { p.y = gy; p.vy *= -0.3; p.vx *= 0.6; p.vr *= 0.5; } }
  GAME.debris = GAME.debris.filter(p => p.life > 0 && Math.abs(p.x - car.x) < 50).slice(-160);
  for (const p of GAME.debris) { c.save(); c.translate(SX(p.x), SY(p.y)); c.rotate(p.rot); c.globalAlpha = Math.min(1, p.life * 2); c.fillStyle = p.col;
    if (p.spark) { c.fillRect(-0.12 * ppm, -0.015 * ppm, 0.24 * ppm, 0.03 * ppm); } else c.fillRect(-p.sz * ppm / 2, -p.sz * ppm / 3, p.sz * ppm, p.sz * ppm * 0.66); c.restore(); }
  c.globalAlpha = 1;
}
// осколки при ударе: стекло, пластик, краска — из места удара
function spawnDebris(x, zone) {
  const cs = Math.cos(car.th), sn = Math.sin(car.th), P = { front: [2.3, 0.6], rear: [-2.5, 0.7], roof: [-0.5, 1.6], right: [0, 0.8], left: [0, 0.8], under: [0, 0.3] }[zone] || [0, 0.6];
  const wx = car.x + (P[0] - CG.x) * cs - (P[1] - CG.y) * sn, wy = car.y + (P[0] - CG.x) * sn + (P[1] - CG.y) * cs, n = Math.min(40, 6 + x * 90);
  for (let i = 0; i < n; i++) GAME.debris.push({ x: wx, y: wy, vx: car.vx * 0.5 + (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 20,
    col: Math.random() < 0.4 ? 'rgba(215,235,245,.9)' : Math.random() < 0.5 ? '#1c1c1e' : GAME.color, sz: 0.04 + Math.random() * 0.1, life: 2 + Math.random() * 2 });
}
function updateParticles(dt, s, ppm) {
  // листья: падают осенью, лежат на дороге, взлетают за машиной
  if (s < 1.7 && leaves.length < 170 && Math.random() < 0.35 * (1.7 - s)) {
    leaves.push({ x: car.x + (Math.random() - 0.3) * 40, y: ground(car.x) + 6 + Math.random() * 6, vx: ENV.wind * (0.5 + Math.random()), vy: -0.8 - Math.random() * 0.6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 6, col: ['#e2b23a', '#d6752b', '#b8452a', '#c99a32'][Math.floor(Math.random() * 4)], ground: false, life: 30 });
  }
  const v = speed(car);
  for (const p of leaves) {
    const gy = ground(p.x);
    if (p.ground) {
      const dx = p.x - car.x;
      if (v > 9 && dx > -7 && dx < 2.5) { p.ground = false; p.vx = car.vx * (0.4 + Math.random() * 0.5); p.vy = 2 + Math.random() * 3 * (v / 20); p.vr = (Math.random() - 0.5) * 14; }
      p.life -= dt;
    } else {
      p.vy -= 1.2 * dt; p.vy = Math.max(p.vy, -1.6); p.vx += (ENV.wind - p.vx) * dt * 0.8;
      p.x += p.vx * dt + Math.sin(p.rot) * 0.02; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.y <= gy + 0.02) { p.y = gy + 0.02; p.ground = true; p.vx = 0; p.vy = 0; }
    }
  }
  leaves = leaves.filter(p => p.life > 0 && Math.abs(p.x - car.x) < 60);
  // брызги из-под колёс
  const sf = surfaceAt(car.x), loose = ['mud', 'deep', 'deepsnow', 'packed', 'gravel', 'water'].includes(sf) || (sf === 'wet');
  const sl = Math.abs(car.drive === 'awd' ? Math.max(car.slipF, car.slipR) : car.slipF);
  if (loose && (v > 3 || sl > 0.3) && GAME.running) {
    const n = Math.min(6, 1 + sl * 8 + v / 10);
    for (let i = 0; i < n; i++) {
      const wi = Math.random() < 0.5 ? 0 : 1, [wx, wy] = car.wheel[wi];
      const col = sf === 'deepsnow' || sf === 'packed' ? '#f4f8fb' : sf === 'water' || sf === 'wet' ? 'rgba(200,225,245,.8)' : sf === 'gravel' ? '#9b8662' : '#4a3520';
      spray.push({ x: wx - 0.35, y: wy - 0.3, vx: -(1 + Math.random() * 3) - sl * 3 + car.vx * 0.3, vy: 1 + Math.random() * 2.5, life: 0.6 + Math.random() * 0.5, col, r: 0.03 + Math.random() * 0.05 });
    }
  }
  for (const p of spray) { p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  spray = spray.filter(p => p.life > 0 && p.y > ground(p.x) - 0.2).slice(-260);
}
function drawLeaves(c, SX, SY, ppm) {
  for (const p of leaves) { c.save(); c.translate(SX(p.x), SY(p.y)); c.rotate(p.rot); c.fillStyle = p.col; c.globalAlpha = Math.min(1, p.life / 3); c.beginPath(); c.ellipse(0, 0, 0.07 * ppm, 0.035 * ppm, 0, 0, 7); c.fill(); c.restore(); }
  c.globalAlpha = 1;
}
function drawSpray(c, SX, SY, ppm) { for (const p of spray) { c.fillStyle = p.col; c.globalAlpha = Math.min(1, p.life * 2); c.beginPath(); c.arc(SX(p.x), SY(p.y), p.r * ppm, 0, 7); c.fill(); } c.globalAlpha = 1; }
function drawPrecip(c, W, H, ppm) {
  const dt = 1 / 60, vx = car.vx;
  if (ENV.weather === 'snow' && ENV.wInt > 0.05) {
    while (flakes.length < 260 * ENV.wInt) flakes.push({ x: Math.random() * W, y: Math.random() * H, z: 0.3 + Math.random() * 0.9, ph: Math.random() * 6 });
    c.fillStyle = 'rgba(255,255,255,.9)';
    for (const f of flakes) { f.y += (40 + 50 * f.z) * dt * DPR; f.x += (Math.sin(GAME.t * 1.5 + f.ph) * 15 - vx * ppm * 0.15 * f.z + ENV.wind * 10) * dt; if (f.y > H) { f.y = -5; f.x = Math.random() * W; } if (f.x < -10) f.x += W + 20; if (f.x > W + 10) f.x -= W + 20; c.beginPath(); c.arc(f.x, f.y, (1 + f.z * 1.6) * DPR, 0, 7); c.fill(); }
  } else flakes.length = Math.max(0, flakes.length - 5);
  if (ENV.weather === 'rain' && ENV.wInt > 0.05) {
    while (drops.length < 220 * ENV.wInt) drops.push({ x: Math.random() * W, y: Math.random() * H, z: 0.4 + Math.random() * 0.8 });
    c.strokeStyle = 'rgba(200,215,230,.55)'; c.lineWidth = DPR;
    const ang = -0.15 - vx * 0.012;
    for (const d of drops) { d.y += 700 * d.z * dt * DPR; d.x += Math.sin(ang) * 700 * d.z * dt * DPR - vx * ppm * 0.1 * dt; if (d.y > H) { d.y = -20; d.x = Math.random() * W; } if (d.x < -20) d.x += W + 40; c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x + Math.sin(ang) * 18 * d.z * DPR, d.y + 18 * d.z * DPR); c.stroke(); }
  } else drops.length = Math.max(0, drops.length - 5);
}
let darkCv = null;
function drawNight(c, W, H, SX, SY, ppm, L) {
  const a = (1 - L) * 0.62; if (a < 0.03) return;
  const beam = GAME.lightsF / 2;
  if (!darkCv) darkCv = document.createElement('canvas');
  const w = Math.ceil(W / 2), h = Math.ceil(H / 2); if (darkCv.width !== w) { darkCv.width = w; darkCv.height = h; }
  const d = darkCv.getContext('2d'); d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h); d.fillStyle = `rgba(3,6,18,${a})`; d.fillRect(0, 0, w, h);
  // свет фар вперёд по дороге
  const cs = Math.cos(car.th), sn = Math.sin(car.th), lx = car.x + (2.36 - CG.x) * cs - (0.86 - CG.y) * sn, ly = car.y + (2.36 - CG.x) * sn + (0.86 - CG.y) * cs;
  const hx = SX(lx) / 2, hy = SY(ly) / 2, far = 30;
  d.globalCompositeOperation = 'destination-out';
  const gr = d.createRadialGradient(hx, hy, 2, hx, hy, far * ppm / 2); gr.addColorStop(0, `rgba(0,0,0,${beam})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = gr; d.beginPath(); d.moveTo(hx, hy - 0.1 * ppm / 2);
  d.lineTo(SX(lx + far) / 2, SY(ground(lx + far) + 2.5) / 2); d.lineTo(SX(lx + far) / 2, SY(ground(lx + far) - 1) / 2); d.lineTo(hx, hy + 0.15 * ppm / 2); d.closePath(); d.fill();
  const g2 = d.createRadialGradient(SX(car.x) / 2, SY(car.y) / 2, 0, SX(car.x) / 2, SY(car.y) / 2, 3.2 * ppm / 2); g2.addColorStop(0, 'rgba(0,0,0,.55)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = g2; d.fillRect(0, 0, w, h);
  c.drawImage(darkCv, 0, 0, W, H);
  // свечение фар и фонарей
  c.globalCompositeOperation = 'lighter';
  const gl = c.createRadialGradient(SX(lx), SY(ly), 0, SX(lx), SY(ly), 0.6 * ppm); gl.addColorStop(0, `rgba(255,250,230,${a * beam})`); gl.addColorStop(1, 'rgba(255,250,230,0)'); c.fillStyle = gl; c.fillRect(SX(lx) - ppm, SY(ly) - ppm, 2 * ppm, 2 * ppm);
  const tx = car.x + (-2.42 - CG.x) * cs - (1.1 - CG.y) * sn, ty = car.y + (-2.42 - CG.x) * sn + (1.1 - CG.y) * cs;
  const tg = c.createRadialGradient(SX(tx), SY(ty), 0, SX(tx), SY(ty), (INP.brake ? 0.9 : 0.45) * ppm); tg.addColorStop(0, `rgba(255,30,20,${a * GAME.lightsR / 2})`); tg.addColorStop(1, 'rgba(255,30,20,0)'); c.fillStyle = tg; c.fillRect(SX(tx) - ppm, SY(ty) - ppm, 2 * ppm, 2 * ppm);
  c.globalCompositeOperation = 'source-over';
}
function update(dt) {
  stepGame(dt, { thr: INP.gas ? 1 : 0, brk: INP.brake ? 1 : 0 });
}
bindKeys({ ArrowRight: 'gas', KeyD: 'gas', ArrowLeft: 'brake', KeyA: 'brake' }, { ArrowUp: 'up', KeyE: 'up', ArrowDown: 'down', KeyQ: 'down', Digit1: 'drive', Digit2: 'drive', Space: 'drive', KeyM: 'mute', KeyR: 'restart' });
boot(update, render);

function drawPoliceSide(c, SX, SY, ppm, x, chase) {
  const gy = ground(x), th = Math.atan(slope(x)), img = getTinted('#f2f3f1').side, fl = chase && (GAME.t % 0.4) < 0.2;
  c.save(); c.translate(SX(x), SY(gy + 0.62)); c.rotate(-th);
  c.drawImage(img, IMG.left * ppm, -IMG.top * ppm, IMG.w * ppm, IMG.h * ppm);
  c.fillStyle = '#1e4fa8'; c.fillRect((-1.6 - CG.x) * ppm, -(0.78 - CG.y) * ppm, 3.4 * ppm, 0.12 * ppm);
  c.fillStyle = '#1e4fa8'; c.font = '800 ' + 0.26 * ppm + 'px system-ui'; c.textAlign = 'center'; c.fillText('ДПС', (-0.2 - CG.x) * ppm, -(0.9 - CG.y) * ppm);
  c.fillStyle = chase ? (fl ? '#ff2a2a' : '#5a1010') : '#7a2020'; c.fillRect((-0.9 - CG.x) * ppm, -(1.66 - CG.y) * ppm, 0.4 * ppm, 0.1 * ppm);
  c.fillStyle = chase ? (fl ? '#0e2a6a' : '#2a6aff') : '#203a7a'; c.fillRect((-0.5 - CG.x) * ppm, -(1.66 - CG.y) * ppm, 0.4 * ppm, 0.1 * ppm);
  c.restore();
  for (const wx of [-1.4725, 1.4725]) { c.save(); c.translate(SX(x + wx), SY(ground(x + wx) + 0.37)); c.rotate(chase ? -x / 0.37 : 0); c.drawImage(ART.wheel, -0.4 * ppm, -0.4 * ppm, 0.8 * ppm, 0.8 * ppm); c.restore(); }
  if (chase) { c.save(); c.globalCompositeOperation = 'lighter'; const px = SX(x - 0.7), py = SY(gy + 1.7), g = c.createRadialGradient(px, py, 0, px, py, 1.6 * ppm); g.addColorStop(0, fl ? 'rgba(255,40,40,.7)' : 'rgba(40,90,255,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(px - 1.6 * ppm, py - 1.6 * ppm, 3.2 * ppm, 3.2 * ppm); c.restore(); }
}
