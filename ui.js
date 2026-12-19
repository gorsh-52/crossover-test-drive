// ===== Интерфейс: загрузка слоёв, гараж, панель приборов, финиш, цикл =====
const ART = {};
const FRAME = { x0: -2.55, w: 5.0, top: 1.72, h: 1.5 };   // кадр слоёв относительно середины передней базы
const AXLES = [-1.4725, 1.4725];                          // задняя и передняя оси, база 2945 мм
let tinted = {};  // кэш перекраски по цвету
GAME.color = store('p3_color') || COLORS[3][1];

async function loadArt() {
  const [sg, sm, wh, tg, tm] = await Promise.all([loadImg(ASSETS.side_grey), loadImg(ASSETS.side_mask), loadImg(ASSETS.wheel), loadImg(ASSETS.top_grey), loadImg(ASSETS.top_mask)]);
  Object.assign(ART, { sideGrey: sg, sideMask: maskToAlpha(sm), wheel: wh, topGrey: tg, topMask: maskToAlpha(tm) });
  // кадр слоёв: x от FRAME.x0 до FRAME.x0 + FRAME.w м, сбоку 300 px/м, сверху 200 px/м
  ART.sideDirt = makeDirt(sg, AXLES.map(a => (a - FRAME.x0) * 300));
  ART.topDirt = makeDirt(tg, AXLES.map(a => (a - FRAME.x0) * 200));
  ART.roofProfile = roofProfile(sg);
  // повреждения по зонам: u — доля длины от кормы к носу, v — доля высоты (сбоку) или ширины (сверху, 0 — левый борт)
  ART.sideZ = { front: makeZoneDamage(sg, (u, v) => u > 0.77, 1), rear: makeZoneDamage(sg, (u, v) => u < 0.19, 1), right: makeZoneDamage(sg, (u, v) => u > 0.17 && u < 0.8 && v > 0.3, 0),
    roof: makeZoneDamage(sg, (u, v) => u > 0.12 && u < 0.72 && v < 0.3, 0), under: makeZoneDamage(sg, (u, v) => v > 0.78, 0) };
  ART.topZ = { front: makeZoneDamage(tg, (u, v) => u > 0.77, 1), rear: makeZoneDamage(tg, (u, v) => u < 0.19, 1), left: makeZoneDamage(tg, (u, v) => u > 0.17 && u < 0.8 && v < 0.4, 0),
    right: makeZoneDamage(tg, (u, v) => u > 0.17 && u < 0.8 && v > 0.6, 0), roof: makeZoneDamage(tg, (u, v) => u > 0.2 && u < 0.62 && v > 0.3 && v < 0.7, 0) };
  ART.crack = makeCrack();
}
function getTinted(color) {
  if (!tinted[color]) tinted[color] = { side: tintBody(ART.sideGrey, ART.sideMask, color), top: tintBody(ART.topGrey, ART.topMask, color) };
  return tinted[color];
}
// верхняя кромка кузова по столбцам для снега на крыше (только над крышей)
function roofProfile(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, out = [];
  for (let px = 0; px < c.width; px += 4) {
    const m = px / 300 + FRAME.x0; if (m < -2.15 || m > 0.15) continue;
    for (let py = 0; py < c.height; py++) if (d[(py * c.width + px) * 4 + 3] > 200) { out.push([px, py]); break; }
  }
  return out;
}

function buildGarage() {
  const box = document.getElementById('swatches'); box.innerHTML = '';
  COLORS.forEach(([name, c]) => {
    const b = document.createElement('button'); b.className = 'sw' + (c === GAME.color ? ' sel' : ''); b.style.background = c; b.title = name; b.setAttribute('aria-label', name);
    b.onclick = () => { GAME.color = c; store('p3_color', c); document.querySelectorAll('.sw').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); document.getElementById('colorName').textContent = name; drawPreview(); };
    box.appendChild(b);
  });
  document.getElementById('colorName').textContent = (COLORS.find(x => x[1] === GAME.color) || COLORS[3])[0];
  drawPreview();
}
function drawPreview() {
  const cv = document.getElementById('preview'); if (!cv || !ART.sideGrey) return;
  const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth * dpr, h = cv.clientHeight * dpr; cv.width = w; cv.height = h;
  const x = cv.getContext('2d'), k = Math.min(w / FRAME.w, h / 1.6) * 0.95, ox = (w - FRAME.w * k) / 2, oy = (h - 1.5 * k) / 2;
  x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(w / 2, oy + 1.5 * k, 2.3 * k, 0.06 * k, 0, 0, 7); x.fill();
  x.drawImage(getTinted(GAME.color).side, ox, oy, FRAME.w * k, 1.5 * k);
  for (const wx of AXLES) x.drawImage(ART.wheel, ox + (wx - FRAME.x0 - 0.4) * k, oy + (1.72 - 0.37 - 0.4) * k, 0.8 * k, 0.8 * k);
}
function startGame() {
  AUDIO.init(); AUDIO.setMute(GAME.muted);
  resetGame(); GAME.running = true;
  document.getElementById('start').style.display = 'none'; document.getElementById('finish').style.display = 'none';
  say('Поехали! Полный привод, автомат', 1.8);
}
function finishGame() {
  const ft = document.getElementById('finTitle');
  if (GAME.lost) {
    ft.textContent = 'Сход';
    document.getElementById('res').innerHTML = GAME.reason + '<br>Проехали <b>' + Math.max(0, Math.floor(car.x)) + ' из ' + TRACK_LEN + ' м</b> за ' + fmt(GAME.t) + '<br>Повреждения: <b>' + Math.round(GAME.dmg * 100) + '%</b>';
    document.getElementById('finish').style.display = 'flex'; return;
  }
  ft.textContent = 'Финиш';
  const total = GAME.t + GAME.pen, key = 'p3_best_' + VIEW + (typeof TRACK !== 'undefined' && TRACK.seed ? '_' + TRACK.seed : ''), best = parseFloat(store(key)) || Infinity, rec = total < best;
  if (rec) store(key, total);
  document.getElementById('res').innerHTML = 'Время: <b>' + fmt(GAME.t) + '</b><br>Штрафы: <b>+' + GAME.pen + ' с</b><br>Бензин в баке: <b>' + Math.round(GAME.fuel) + '%</b> · повреждения <b>' + Math.round(GAME.dmg * 100) + '%</b><br>Итог: <b>' + fmt(total) + '</b>' + (rec ? '<br><span class="rec">Новый рекорд!</span>' : '<br>Рекорд: ' + fmt(best));
  document.getElementById('finish').style.display = 'flex';
}
function goFull() { try { const d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen; if (f) { const p = f.call(d); if (p && p.catch) p.catch(() => say('Полный экран недоступен', 2)); } } catch (e) {} }

function drawHUD(c, W, H, u) {
  c.save(); c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,.42)'; c.fillRect(0, 0, W, 4.4 * u);
  c.fillStyle = '#fff'; c.textAlign = 'left'; c.font = '600 ' + 1.45 * u + 'px system-ui';
  c.fillText('⏱ ' + fmt(GAME.t) + (GAME.pen ? '  +' + GAME.pen + ' с' : ''), 1.2 * u, 1.35 * u);
  c.font = 1.1 * u + 'px system-ui';
  c.fillText(Math.floor(car.x) + ' / ' + TRACK_LEN + ' м · ' + SURF[surfaceAt(car.x)].name, 1.2 * u, 3.1 * u);
  // передача и тахометр
  c.textAlign = 'center'; c.font = '800 ' + 2.5 * u + 'px system-ui'; c.fillText(car.gear + 1, W / 2 - 9.5 * u, 2.2 * u);
  const bw = 15 * u, bx = W / 2 - 7.5 * u, by = 1.0 * u, bh = 0.7 * u, r = car.rpm / 8000;
  c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(bx, by, bw, bh);
  c.fillStyle = 'rgba(220,40,40,.6)'; c.fillRect(bx + bw * 6500 / 8000, by, bw * 1500 / 8000, bh);
  if (MANUAL && car.gear < 6) { const [lo, hi] = SHIFT_WIN[car.gear]; c.fillStyle = 'rgba(80,220,110,.75)'; c.fillRect(bx + bw * lo / 8000, by - 0.25 * u, bw * (hi - lo) / 8000, bh + 0.5 * u); }
  c.fillStyle = car.rpm >= 6500 ? '#ff4d4d' : '#7fd3ff'; c.fillRect(bx, by, bw * Math.min(1, r), bh);
  c.font = 1.0 * u + 'px system-ui'; c.fillStyle = '#ddd';
  const win = MANUAL && car.gear < 6 ? '  ·  ↑ ' + SHIFT_WIN[car.gear][0] + '–' + SHIFT_WIN[car.gear][1] : '';
  c.fillText(Math.round(Math.min(car.rpm, 8000) / 100) * 100 + ' об/мин' + win, W / 2, 2.7 * u);
  c.fillStyle = car.drive === 'awd' ? '#9dff8a' : '#ffd36b'; c.font = '700 ' + 1.05 * u + 'px system-ui';
  c.fillText(car.drive === 'awd' ? 'ПОЛНЫЙ' : 'ПЕРЕДНИЙ', W / 2, 3.75 * u);
  // скорость, сутки, погода
  c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = '800 ' + 2.1 * u + 'px system-ui'; c.fillText(Math.round(kmh()), W - 5.6 * u, 1.6 * u);
  c.font = 1.0 * u + 'px system-ui'; c.fillText('км/ч', W - 1.2 * u, 1.8 * u);
  c.fillText(phaseName() + ' ' + clock() + ' · ' + W_NAME[ENV.weather] + ' · ' + seasonName(car.x), W - 1.2 * u, 3.4 * u);
  hudBars(c, 1.2 * u, 4.4 * u + 0.8 * u, 13 * u, u); hudAlerts(c, W - 6 * u, 6.2 * u, u);
  if (GAME.overT > 0) { c.fillStyle = '#ff4d4d'; c.textAlign = 'center'; c.font = '800 ' + 1.5 * u + 'px system-ui'; c.fillText('ПЕРЕКРУТ ' + (5 - GAME.overT).toFixed(1) + ' с', W / 2, 5.6 * u); }
  if (car.stall > 0) { c.fillStyle = '#ff6b6b'; c.textAlign = 'left'; c.font = '700 ' + 1.1 * u + 'px system-ui'; c.fillText('ЗАГЛОХ ' + car.stall.toFixed(1), W / 2 + 8 * u, 2.2 * u); }
  if (GAME.msgT > 0) {
    c.textAlign = 'center'; c.font = '700 ' + 1.6 * u + 'px system-ui'; const w = c.measureText(GAME.msg).width + 3 * u;
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(W / 2 - w / 2, 10.6 * u, w, 2.9 * u); c.fillStyle = '#fff'; c.fillText(GAME.msg, W / 2, 12.05 * u);
  }
  c.restore();
}

let cv, ctx, W, H, DPR;
function resize() { DPR = Math.min(2, devicePixelRatio || 1); const r = cv.getBoundingClientRect(), w = r.width || innerWidth, h = r.height || innerHeight; W = cv.width = Math.round(w * DPR); H = cv.height = Math.round(h * DPR); }
async function boot(update, render) {
  cv = document.getElementById('cv'); ctx = cv.getContext('2d'); resize(); addEventListener('resize', () => { resize(); drawPreview(); }); if (window.visualViewport) visualViewport.addEventListener('resize', () => { resize(); drawPreview(); });
  bindButtons(); syncMute(); syncTrkBtn(); resetGame();
  await loadArt(); buildGarage();
  // первый кадр строит текстуры земли: показываем это на экране загрузки, а не замороженным гаражом
  if (typeof ensureEnv === 'function') { const h = document.querySelector('#loading h1'); if (h) h.textContent = 'Готовим трассу…'; await new Promise(r => setTimeout(r, 30)); ensureEnv(); render(ctx, W, H); }
  document.getElementById('loading').style.display = 'none';
  let last = performance.now();
  (function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt); render(ctx, W, H);
    if (GAME.running && !GAME.done) AUDIO.update(car, surfaceAt(car.x)); else AUDIO.silence();
    requestAnimationFrame(loop);
  })(last);
}

// полоски бензина и повреждений
function hudBars(c, x, y, w, u) {
  c.save(); c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = '600 ' + 0.95 * u + 'px system-ui';
  const bar = (yy, label, v, col) => {
    c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(x - 0.4 * u, yy - 0.8 * u, w + 0.8 * u, 1.6 * u);
    c.fillStyle = '#fff'; c.fillText(label, x, yy); const bx = x + 5.2 * u, bw = w - 5.2 * u;
    c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(bx, yy - 0.35 * u, bw, 0.7 * u); c.fillStyle = col; c.fillRect(bx, yy - 0.35 * u, bw * clamp(v, 0, 1), 0.7 * u);
  };
  bar(y, '⛽ ' + Math.round(GAME.fuel) + '%', GAME.fuel / 100, GAME.fuel < 15 ? '#ff5a4d' : '#ffd36b');
  bar(y + 1.8 * u, '🔧 ' + Math.round(GAME.dmg * 100) + '%', GAME.dmg, GAME.dmg > 0.6 ? '#ff5a4d' : '#ff9a4d');
  hudZones(c, x + w + 1.0 * u, y - 0.6 * u, 0.62 * u);
  const warn = []; if (GAME.flat) warn.push('пробито колесо'); if (GAME.leak && GAME.heat > 0.15) warn.push('мотор греется: заглохнет на 100%, сейчас ' + Math.round(GAME.heat * 100) + '%'); if (GAME.suspBroken) warn.push('сломана подвеска: не быстрее 60');
  if (warn.length) { c.font = '700 ' + 0.95 * u + 'px system-ui'; c.textAlign = 'left'; const tx = '⚠ ' + warn.join(' · '), tw = Math.min(c.measureText(tx).width + 0.8 * u, 40 * u);
    c.fillStyle = 'rgba(120,20,10,.75)'; c.fillRect(x - 0.4 * u, y + 2.7 * u, tw, 1.5 * u); c.fillStyle = '#ffd9cf'; c.fillText(tx, x, y + 3.45 * u); }
  c.restore();
}
// дым из-под капота при сильных повреждениях: координаты в экранных пикселях
function smokeStep(c, x, y, ppm, dt) {
  const zf = GAME.zones.front, sc = zf < 0.6 ? [235, 238, 240] : zf < 0.85 ? [130, 130, 135] : [70, 70, 74];
  if (zf > 0.35 && GAME.running && Math.random() < (zf - 0.3) * 1.6) GAME.smoke.push({ x, y, vx: (Math.random() - 0.5) * 0.4 * ppm, vy: -(0.6 + Math.random() * 0.6) * ppm, r: 0.25 * ppm, a: 0.5, life: 1.6, col: sc });
  for (const p of GAME.smoke) { p.x += p.vx * dt; p.y += p.vy * dt; p.r += 0.5 * ppm * dt; p.life -= dt; }
  GAME.smoke = GAME.smoke.filter(p => p.life > 0).slice(-60);
  for (const p of GAME.smoke) { const k = p.col || [90, 90, 95]; c.fillStyle = `rgba(${k[0]},${k[1]},${k[2]},${0.26 * p.life / 1.6})`; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill(); }
}

// вмятины, заломы и царапины только в своей зоне кузова
function makeZoneDamage(grey, region, crease) {
  const W = grey.width, H = grey.height, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const at = () => { for (let k = 0; k < 40; k++) { const px = Math.random() * W, py = Math.random() * H; if (region(px / W, py / H)) return [px, py]; } return null; };
  // вмятины: крупные, мягкие, с бликом по верхней кромке
  for (let i = 0; i < 14; i++) { const p = at(); if (!p) break; const [px, py] = p, r = (28 + Math.random() * 45) * W / 1500, rot = (Math.random() - 0.5) * 0.6;
    x.save(); x.translate(px, py); x.rotate(rot); x.scale(1.7, 1);
    const g = x.createRadialGradient(0, r * 0.15, 0, 0, 0, r); g.addColorStop(0, 'rgba(0,0,0,.38)'); g.addColorStop(0.7, 'rgba(0,0,0,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.5 * W / 1500; x.beginPath(); x.arc(0, 0, r * 0.75, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); x.restore(); }
  // ободранная краска до грунта
  for (let i = 0; i < 6; i++) { const p = at(); if (!p) break; const [px, py] = p; x.fillStyle = 'rgba(150,150,145,.7)'; x.beginPath();
    for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28, rr = (6 + Math.random() * 16) * W / 1500; x.lineTo(px + Math.cos(a) * rr * 2, py + Math.sin(a) * rr); } x.fill(); }
  if (crease) for (let i = 0; i < 26; i++) { const p = at(); if (!p) break; let [px, py] = p; x.strokeStyle = 'rgba(10,10,12,.7)'; x.lineWidth = 2 * W / 1500; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 4; k++) { px += (Math.random() - 0.5) * 50 * W / 1500; py += (Math.random() - 0.2) * 40 * W / 1500; x.lineTo(px, py); } x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1; x.stroke(); }
  const sa = (Math.random() - 0.5) * 0.3;
  for (let i = 0; i < 90; i++) { const p = at(); if (!p) break; const [px, py] = p, l = (25 + Math.random() * 110) * W / 1500, a = sa + (Math.random() - 0.5) * 0.15;
    x.strokeStyle = Math.random() < 0.6 ? 'rgba(235,235,235,.6)' : 'rgba(15,15,15,.55)'; x.lineWidth = Math.max(1, W / 1500); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  x.globalCompositeOperation = 'destination-in'; x.drawImage(grey, 0, 0);
  return c;
}
// трещины на стекле: звезда от точки удара
function makeCrack() {
  const N = 160, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); x.strokeStyle = 'rgba(235,245,250,.9)'; x.lineCap = 'round';
  for (let i = 0; i < 11; i++) { let a = i / 11 * 6.28 + Math.random() * 0.4, px = N / 2, py = N / 2; x.lineWidth = 1.4; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 6; k++) { a += (Math.random() - 0.5) * 0.5; px += Math.cos(a) * 12; py += Math.sin(a) * 12; x.lineTo(px, py); } x.stroke(); }
  for (let r = 14; r < 60; r += 15) { x.lineWidth = 0.8; x.beginPath(); for (let a = 0; a < 6.3; a += 0.4) x.lineTo(N / 2 + Math.cos(a) * r * (0.8 + Math.random() * 0.4), N / 2 + Math.sin(a) * r * (0.8 + Math.random() * 0.4)); x.stroke(); }
  return c;
}
// смятые перед и зад: крайние полосы кузова сжимаются, слои рисуем одинаково
function crumpleDraw(c, img, dx, dy, dw, dh, fCut, rCut, uF = 0.82, uR = 0.15, roofCut = 0, vR = 0.36) {
  const iw = img.width, ih = img.height;
  // вмятины в боках: вырезаем контур посередине (локально: x вдоль машины, y поперёк, слева — dy)
  const dL = (GAME.zones.left || 0) * 0.2 * dh, dR = (GAME.zones.right || 0) * 0.2 * dh, dent = dL > 0.5 || dR > 0.5;
  if (dent) { c.save(); c.beginPath(); c.moveTo(dx, dy); c.lineTo(dx + dw * 0.28, dy); c.lineTo(dx + dw * 0.5, dy + dL); c.lineTo(dx + dw * 0.74, dy); c.lineTo(dx + dw, dy);
    c.lineTo(dx + dw, dy + dh); c.lineTo(dx + dw * 0.74, dy + dh); c.lineTo(dx + dw * 0.5, dy + dh - dR); c.lineTo(dx + dw * 0.28, dy + dh); c.lineTo(dx, dy + dh); c.closePath(); c.clip(); }
  const cols = [[0, uR, dx + rCut, Math.max(1, uR * dw - rCut)], [uR, uF, dx + uR * dw, (uF - uR) * dw], [uF, 1, dx + uF * dw, Math.max(1, (1 - uF) * dw - fCut)]];
  for (const [u0, u1, x, w] of cols) {
    if (roofCut > 0.5) {
      c.drawImage(img, u0 * iw, 0, (u1 - u0) * iw, vR * ih, x, dy + roofCut, w, Math.max(1, vR * dh - roofCut));
      c.drawImage(img, u0 * iw, vR * ih, (u1 - u0) * iw, (1 - vR) * ih, x, dy + vR * dh, w, (1 - vR) * dh);
    } else c.drawImage(img, u0 * iw, 0, (u1 - u0) * iw, ih, x, dy, w, dh);
  }
  if (dent) c.restore();
}
const zoneCol = (v) => v < 0.05 ? 'rgba(120,200,120,.85)' : `hsla(${Math.round(110 - 110 * clamp(v, 0, 1))},85%,52%,.95)`;
// схема машины на панели: цвет зоны — её повреждения
function hudZones(c, x, y, s) {
  const z = GAME.zones; c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(-0.4 * s, -0.4 * s, 2.8 * s, 5.4 * s);
  const r = (zx, zy, w, h, v) => { c.fillStyle = zoneCol(v); c.fillRect(zx * s, zy * s, w * s, h * s); };
  r(0.2, 0, 1.6, 0.9, z.front); r(0.2, 3.7, 1.6, 0.9, z.rear); r(0, 1.0, 0.35, 2.6, z.left); r(1.65, 1.0, 0.35, 2.6, z.right); r(0.45, 1.5, 1.1, 1.6, z.roof);
  c.strokeStyle = zoneCol(z.under); c.lineWidth = 0.22 * s; c.strokeRect(0.5 * s, 1.1 * s, 1.0 * s, 2.4 * s);
  c.restore();
}

// значок зоны камеры и погони: в зоне до камеры — «📷 60», при погоне — расстояние до полиции
function hudAlerts(c, x, y, u) {
  const z = ZONES.find(z => car.x > z.from - 320 && car.x < z.cam + 5 && !GAME.cams[z.cam]); const P = GAME.police;
  c.save(); c.textBaseline = 'middle'; c.textAlign = 'center'; c.font = '800 ' + 1.15 * u + 'px system-ui'; let yy = y;
  if (z) { const blink = car.x > z.from && (GAME.t % 0.6) < 0.3 && kmh() > z.limit; c.fillStyle = blink ? 'rgba(220,40,40,.9)' : 'rgba(30,60,120,.85)'; c.fillRect(x - 4.4 * u, yy - 0.9 * u, 8.8 * u, 1.8 * u);
    c.fillStyle = '#fff'; c.fillText('📷 ' + z.limit + ' · ' + Math.max(0, Math.round(z.cam - car.x)) + ' м', x, yy); yy += 2.1 * u; }
  if (P.state === 'chase') { const bl = (GAME.t % 0.4) < 0.2; c.fillStyle = bl ? 'rgba(200,30,30,.9)' : 'rgba(30,60,200,.9)'; c.fillRect(x - 4.4 * u, yy - 0.9 * u, 8.8 * u, 1.8 * u);
    c.fillStyle = '#fff'; c.fillText('🚓 погоня · ' + Math.max(0, Math.round(car.x - P.x)) + ' м', x, yy); }
  c.restore();
}

// машина ДПС сверху в локальных координатах, нос вверх; m — единиц на метр
function drawPoliceRoof(c, m, flash) {
  const L = 4.8 * m, Wd = 1.85 * m, y0 = -L / 2;
  c.fillStyle = '#f2f3f1'; c.beginPath(); if (c.roundRect) c.roundRect(-Wd / 2, y0, Wd, L, 0.4 * m); else c.rect(-Wd / 2, y0, Wd, L); c.fill();
  c.fillStyle = '#1e4fa8'; c.fillRect(-Wd / 2, y0 + 1.6 * m, 0.22 * m, 2.4 * m); c.fillRect(Wd / 2 - 0.22 * m, y0 + 1.6 * m, 0.22 * m, 2.4 * m); c.fillRect(-Wd / 2, y0 + 0.5 * m, Wd, 0.25 * m);
  c.fillStyle = 'rgba(22,30,40,.9)'; c.fillRect(-Wd * 0.42, y0 + 1.0 * m, Wd * 0.84, 0.6 * m); c.fillRect(-Wd * 0.4, y0 + 3.6 * m, Wd * 0.8, 0.45 * m);
  c.fillStyle = flash ? '#ff2a2a' : '#5a1010'; c.fillRect(-Wd * 0.38, y0 + 2.2 * m, Wd * 0.36, 0.3 * m);
  c.fillStyle = flash ? '#0e2a6a' : '#2a6aff'; c.fillRect(Wd * 0.02, y0 + 2.2 * m, Wd * 0.36, 0.3 * m);
  c.fillStyle = '#fff4d6'; c.fillRect(-Wd * 0.44, y0, Wd * 0.2, 0.12 * m); c.fillRect(Wd * 0.24, y0, Wd * 0.2, 0.12 * m);
}
// где стоит или едет полиция: при погоне — за нами, иначе у каждой ещё не пройденной камеры
function policeSpots() {
  const P = GAME.police, out = [];
  for (const z of ZONES) if (!(P.zone === z.cam && P.state !== 'idle') && !(P.joined && P.joined.has(z.cam))) out.push({ s: z.cam + 8, chase: false });
  return out;
}
