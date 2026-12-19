// ===== Вид сверху под углом 60°: земля проецируется построчно из буфера сверху, деревья и машины — объёмные =====
// три высоты камеры над машиной вместо вида строго сверху: ниже — крупнее машина, выше — дальше видно дорогу
// все три ниже и положе прежних: дальше видно дорогу (17.12.2026: «первую пониже, вторую пониже, третью значительно ниже»)
// 19.12 Илья: камеру ниже во всех режимах; режим 2 (по умолчанию) — как прежний режим 1, остальные ниже в той же пропорции
const CAM_LV = [{ hMul: 0.21, deg: 26, name: 'низко' }, { hMul: 0.29, deg: 29, name: 'средне' }, { hMul: 0.42, deg: 33, name: 'высоко' }];   // 19.12, второй раз: «все камеры ещё ниже»
const TILT = { deg: 60, lvl: clamp(+(store('p3_camlvl2') ?? 1) || 0, 0, 2)   /* новый ключ: у всех заново режим 2 по умолчанию */, o: null };
let TCAM = null;                                                  // параметры камеры текущего кадра
function tiltProj(X, s, z) {
  const C = TCAM, dx = X - C.camX, dy = s - C.camS, dz = z - C.h, zc = dy * C.cos - dz * C.sin, yc = dy * C.sin + dz * C.cos;
  return zc > 0.5 ? { x: C.W / 2 + dx * C.f / zc, y: C.Hc - yc * C.f / zc, k: C.f / zc, zc } : null;
}
// следы шин на твёрдом покрытии: резкое торможение (даже с ABS резина оставляет след), занос, ручник.
// Точки лежат в мире и рисуются в буфер земли; у каждого колеса своя непрерывная линия
let SKIDS = [], skidSeq = 0, skidOn = [false, false, false, false];
const SKID_SURF = { asphalt: 1, wet: 0.7, packed: 0.45 };
function emitSkids(dt, air) {
  const v = car.vx, decel = GAME.vPrev !== undefined ? (GAME.vPrev - v) / Math.max(dt, 1e-3) : 0; GAME.vPrev = v;
  const k = SKID_SURF[ENVT.surface(car.x)] || 0, brake = INP.brake && v > 4 && decel > 5.5 ? clamp((decel - 5.5) / 3, 0.35, 0.8) : 0;
  const lat = clamp(((GAME.skidLat || 0) - 0.25) / 0.5, 0, 1), hand = INP.hand && v > 3 ? 0.85 : 0;
  const fw = [Math.sin(LAT.psi), Math.cos(LAT.psi)], rt = [Math.cos(LAT.psi), -Math.sin(LAT.psi)];
  [[1.42, -0.8], [1.42, 0.8], [-1.38, -0.8], [-1.38, 0.8]].forEach(([fx, rx], i) => {
    const a = air ? 0 : k * Math.max(brake * (i < 2 ? 1 : 0.6), lat, i >= 2 ? hand : 0);
    if (a < 0.08) { skidOn[i] = false; return; }
    if (!skidOn[i]) { skidOn[i] = true; skidSeq++; }
    SKIDS.push({ X: LAT.X + fw[0] * fx + rt[0] * rx, s: car.x + fw[1] * fx + rt[1] * rx, a, w: i, q: skidSeq * 4 + i });
  });
  if (SKIDS.length > 2400 || (SKIDS.length && SKIDS[0].s < car.x - 140)) SKIDS = SKIDS.filter(p => p.s > car.x - 140).slice(-2000);
}
// ---------- следы колёс на мягком: снег, грунт, грязь, трава ----------
// Кольцевой буфер на 4000 отрезков: новый отрезок пишется поверх самого старого, ничего не пересобирается и не выделяется в кадре.
// Отрезок появляется, когда колесо прошло 0,6 м (у трафика 1 м); трафик оставляет следы только в 160 м от нас.
// Вид следа по покрытию: снег — голубоватая продавленная колея, грунт и грязь — тёмная, трава — примятая. На асфальте следов нет
// (там свои следы торможения). Следы бледнеют за 40 с; отрисовка — один вызов на все отрезки.
const TRK_MAX = 4000, TRK = { X1: new Float32Array(TRK_MAX), S1: new Float32Array(TRK_MAX), X2: new Float32Array(TRK_MAX), S2: new Float32Array(TRK_MAX), N1: new Float32Array(TRK_MAX * 2), N2: new Float32Array(TRK_MAX * 2), k: new Uint8Array(TRK_MAX), t: new Float32Array(TRK_MAX), n: 0, ids: 0, last: new Map() };
const TRK_KIND = { gravel: 1, mud: 2, deep: 2, packed: 3, deepsnow: 3, grass: 4, snowfield: 3, water: 0, asphalt: 0, wet: 0, ice: 0 };
// покрытие под точкой (а не под машиной): дорога, обочина или поле за ней
function softAt(X, s) { const d = Math.abs(X - cx(s)), h = halfAt(s), se = seasonAt(s); if (d <= h) return surfaceAt(s); if (d <= h + 2.2) return se >= 1.6 ? 'packed' : 'gravel'; return se >= 1.6 ? 'snowfield' : 'grass'; }
function trackPoint(key, X, s, step) {
  const L = TRK.last.get(key); if (!L) { TRK.last.set(key, [X, s, 0, 0, 0]); return; }
  const dx = X - L[0], ds = s - L[1], d2 = dx * dx + ds * ds; if (d2 < step * step) return;
  const prevOk = L[4] === TRK.n, d = Math.sqrt(d2), nx = -ds / d, ns = dx / d;   // нормаль отрезка; начало берёт нормаль конца предыдущего — край общий
  const sx = prevOk ? L[2] : nx, ss = prevOk ? L[3] : ns; L[0] = X; L[1] = s; L[2] = nx; L[3] = ns; L[4] = -1; if (d2 > 9) return;   // разрыв (телепорт, новый заезд) — без отрезка через полтрассы
  const kind = TRK_KIND[softAt(X, s)] || 0; if (!kind) return;
  const i = TRK.n % TRK_MAX; TRK.X1[i] = X - dx; TRK.S1[i] = s - ds; TRK.X2[i] = X; TRK.S2[i] = s; TRK.N1[i * 2] = sx; TRK.N1[i * 2 + 1] = ss; TRK.N2[i * 2] = nx; TRK.N2[i * 2 + 1] = ns; TRK.k[i] = kind; TRK.t[i] = GAME.t; TRK.n++; L[4] = TRK.n;
}
// вариант следов (выбор в гараже): cars — только следы машин, mix — неровная колея и следы машин, cheap — только неровная колея
let TRK_MODE = (() => { try { return localStorage.getItem('p3_trk') || 'mix'; } catch (e) { return 'mix'; } })();
const TRK_MODES = ['cars', 'mix', 'cheap'], TRK_MODE_NAME = { cars: 'только следы машин', mix: 'колея + следы машин', cheap: 'только колея (легче всего)' };
function setTrkMode(m) { TRK_MODE = m || TRK_MODES[(TRK_MODES.indexOf(TRK_MODE) + 1) % 3]; try { localStorage.setItem('p3_trk', TRK_MODE); } catch (e) {} resetTracks(); TRK.dirty = 1; syncTrkBtn(); }
function syncTrkBtn() { const b = document.getElementById('trkBtn'); if (b) b.textContent = 'Следы: ' + TRK_MODE_NAME[TRK_MODE]; }
function emitTracks(air) {
  if (TRK_MODE === 'cheap') return;
  if (!air) { const fw = [Math.sin(LAT.psi), Math.cos(LAT.psi)], rt = [Math.cos(LAT.psi), -Math.sin(LAT.psi)];
    [[1.42, -0.8], [1.42, 0.8], [-1.38, -0.8], [-1.38, 0.8]].forEach(([fx, rx], i) => trackPoint('me' + i, LAT.X + fw[0] * fx + rt[0] * rx, car.x + fw[1] * fx + rt[1] * rx, 0.6)); }
  for (const t of traffic) { if (Math.abs(t.s - car.x) > 160) continue; if (!t.trkId) { t.trkId = 'c' + (++TRK.ids); t.trkSeed = TRK.ids * 2.39; }
    const y = tYaw(t), fx = Math.sin(y), fs = Math.cos(y), X = tPos(t) + 0.14 * Math.sin(t.s / 8 + t.trkSeed) + 0.06 * Math.sin(t.s / 2.7 + t.trkSeed * 3), half = (t.wid || 1.8) / 2 - 0.15, back = -(t.len || 4.5) / 2 + 1.0;
    for (const sd of [-1, 1]) trackPoint(t.trkId + sd, X + fx * back + fs * sd * half, t.s + fs * back - fx * sd * half, 1.0); }
}
function resetTracks() { TRK.n = 0; TRK.last.clear(); }
function drawTracks(c, ppm, SX, SYs, sA, sB) {   // 2D: те же отрезки линиями, только видимые
  const n = Math.min(TRK.n, TRK_MAX), col = ['', 'rgba(60,44,26,', 'rgba(36,24,12,', 'rgba(120,140,165,', 'rgba(40,60,22,'];
  c.lineCap = 'round'; c.lineWidth = Math.max(1, 0.22 * ppm);
  for (let j = 0; j < n; j++) { const s1 = TRK.S1[j]; if (s1 < sA - 2 || s1 > sB + 2) continue; const a = 0.5 * Math.max(0, 1 - (GAME.t - TRK.t[j]) / 40); if (a < 0.02) continue;
    c.strokeStyle = col[TRK.k[j]] + a + ')'; c.beginPath(); c.moveTo(SX(TRK.X1[j]), SYs(s1)); c.lineTo(SX(TRK.X2[j]), SYs(TRK.S2[j])); c.stroke(); }
}
function drawSkids(c, ppm, SX, SYs, sA, sB) {
  c.lineCap = 'round'; c.lineWidth = Math.max(1, 0.24 * ppm);
  for (let i = 1; i < SKIDS.length; i++) { const p = SKIDS[i]; let j = i - 1; while (j >= 0 && j >= i - 6 && SKIDS[j].q !== p.q) j--; if (j < 0 || SKIDS[j].q !== p.q) continue; const o = SKIDS[j];   // предыдущая точка того же колеса: 4 колеса пишут вперемешку
    if (p.s < sA - 2 || p.s > sB + 2) continue; c.strokeStyle = `rgba(18,18,20,${0.55 * Math.min(p.a, o.a)})`; c.beginPath(); c.moveTo(SX(o.X), SYs(o.s)); c.lineTo(SX(p.X), SYs(p.s)); c.stroke(); }
}
// многоугольник в мире → на экран с обрезкой по ближней плоскости камеры: точка у самой плоскости проецируется
// за край экрана, и стена дома, уходящая под камеру, превращалась в тёмный клин на полэкрана
const NEAR = 1.5;
function tiltPoly(P3) {
  const C = TCAM, cam = P3.map(([X, s, z]) => { const dx = X - C.camX, dy = s - C.camS, dz = z - C.h; return [dx, dy * C.sin + dz * C.cos, dy * C.cos - dz * C.sin]; });
  const out = [];
  for (let i = 0; i < cam.length; i++) { const a = cam[i], b = cam[(i + 1) % cam.length], ina = a[2] >= NEAR, inb = b[2] >= NEAR;
    if (ina) out.push(a);
    if (ina !== inb) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); } }
  return out.length >= 3 ? out.map(([x, y, z]) => ({ x: C.W / 2 + x * C.f / z, y: C.Hc - y * C.f / z })) : null;
}
// плоское: старт и финиш, листья, трамплин, канистры, брызги, осколки, тени машин — рисуется в буфер сверху
function flatExtras(c, W, H, ppm, s0, carSY, camX, sA, sB) {
  const SX = (X) => W / 2 + (X - camX) * ppm, SYs = (s) => carSY - (s - s0) * ppm;
  if (!TILT.glGround) { drawTracks(c, ppm, SX, SYs, sA, sB); drawSkids(c, ppm, SX, SYs, sA, sB); }
  for (const sl of [6, TRACK_LEN]) { const y = SYs(sl); if (y > -20 && y < H + 20) { const RH = halfAt(sl); for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#111' : '#fff'; c.fillRect(SX(cx(sl) - RH) + i * RH * 2 * ppm / 12, y - 0.3 * ppm, RH * 2 * ppm / 12 + 1, 0.6 * ppm); } } }
  if (!TILT.glGround) for (let s = Math.floor(sA); s <= sB; s++) { const se = seasonAt(s), lk = lookAt(s); if (se > 1.5 || lk[lk[2] > 0.5 ? 1 : 0] >= 4) continue;   // листья на дороге только осенью
    for (let k = 0; k < 3; k++) { if (hash(s * 3.1 + k) > 0.55 * (1.5 - se)) continue; const X = cx(s) + (hash(s * 7.7 + k) - 0.5) * (halfAt(s) * 2 + 2), y = SYs(s + hash(s + k * 9));
      c.fillStyle = ['#e2b23a', '#d6752b', '#b8452a', '#c99a32'][k + (s & 1)]; c.beginPath(); c.ellipse(SX(X), y, 0.09 * ppm, 0.05 * ppm, hash(s * k + 1) * 3, 0, 7); c.fill(); } }
  for (const J of TRACK.jumps) for (let k = 0; k < 5; k++) { const sx = J.at - 12 - k * 9, y = SYs(sx); if (y < -20 || y > H + 20) continue; const RH = halfAt(sx);
    // предупреждающие полосы: жёлтая краска, стёртая колёсами и с рваным краем; чёрные полосы читались провалами (осмотр кадров 18.12)
    for (let X = -RH + 0.3; X < RH - 0.3; X += 0.35) { const wear = Math.abs(Math.abs(X) - LANE / 2 - 0.0) < 0.5 || Math.abs(Math.abs(X) - LANE * 1.5) < 0.5 ? 0.45 : 1, a = (0.55 + 0.3 * hash(X * 7.1 + k * 3.3)) * wear * (0.8 - 0.1 * k / 4);
      c.fillStyle = `rgba(236,190,40,${a.toFixed(3)})`; const h = (0.7 + 0.25 * hash(X * 3.7 + k)) * ppm; c.fillRect(SX(cx(sx) + X), y - h, 0.37 * ppm, h); } }
  if (!TILT.glGround) for (const J of TRACK.jumps) for (let sx = J.at - 4; sx < J.at + J.len + 4; sx += 1) {   /* в 3D уклон насыпи светит солнце; в плитке эти полосы ложились на насыпь вторым слоем */ const y = SYs(sx); if (y < -10 || y > H + 10) continue; const k = (sx - J.at) / J.len; c.fillStyle = k < 0.5 ? `rgba(255,255,255,${0.10 + 0.25 * k})` : `rgba(0,0,0,${0.35 * (k - 0.5)})`; c.fillRect(SX(cx(sx) - halfAt(sx)), y - ppm / 2, 2 * halfAt(sx) * ppm, ppm + 1); }
  if (!TILT.glGround) for (const can of CANS) { if (GAME.cans[can[0]]) continue; const y = SYs(can[0]); if (y < -30 || y > H + 30) continue; const x = SX(cx(can[0]) + can[1]);
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x - 0.3 * ppm + 3, y - 0.4 * ppm + 3, 0.6 * ppm, 0.8 * ppm); c.fillStyle = '#d02a1f'; c.fillRect(x - 0.3 * ppm, y - 0.4 * ppm, 0.6 * ppm, 0.8 * ppm); c.fillStyle = '#ffd36b'; c.fillRect(x - 0.1 * ppm, y - 0.55 * ppm, 0.2 * ppm, 0.15 * ppm); }
  if (TILT.glGround) { c.globalAlpha = 1; return; }
  tSpray.forEach(p => { c.fillStyle = p.col; c.globalAlpha = Math.min(1, p.life * 2.5) * (p.a || 1); c.beginPath(); c.arc(SX(p.X), SYs(p.s), p.r * ppm, 0, 7); c.fill(); });
  tLeaves.forEach(p => { c.save(); c.translate(SX(p.X), SYs(p.s)); c.rotate(p.rot); c.fillStyle = p.col; c.globalAlpha = Math.min(1, p.life); c.beginPath(); c.ellipse(0, 0, 0.1 * ppm, 0.05 * ppm, 0, 0, 7); c.fill(); c.restore(); });
  for (const p of GAME.debris) { c.save(); c.translate(SX(p.X), SYs(p.s)); c.rotate(p.rot); c.globalAlpha = Math.min(1, p.life); c.fillStyle = p.col; c.fillRect(-p.sz * ppm / 2, -p.sz * ppm / 3, p.sz * ppm, p.sz * ppm * 0.66); c.restore(); }
  c.globalAlpha = 1;
  // тени машин на земле, со сдвигом от солнца
  const shadow = (X, s, yaw, len, wid, hgt) => { c.save(); c.translate(SX(X + hgt * 0.25), SYs(s - hgt * 0.25)); c.rotate(yaw); c.fillStyle = 'rgba(0,0,0,.32)'; c.fillRect(-wid / 2 * ppm, -len / 2 * ppm, wid * ppm, len * ppm); c.restore(); };
  for (const t of traffic) shadow(tPos(t), t.s, tYaw(t), t.len, t.wid, tHeight(t));
  const hAir = Math.max(0, car.y - ground(car.x) - 0.62); shadow(LAT.X + hAir * 0.4, car.x - hAir * 0.4, LAT.psi, 4.84, 1.95, 1.4);
}
const tHeight = (t) => ({ sedan: 1.45, hatch: 1.5, suv: 1.72, pickup: 1.8, van: 2.2, minibus: 2.5, bus: 3.1, truck: 3.8 })[t.kind] || 1.5;
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return `rgb(${r * k | 0},${g * k | 0},${b * k | 0})`; };
// коробка с видимыми гранями и крышей; roofFn рисует крышу в метрах, нос вверх
function drawBox3D(c, X, s, z0, yaw, len, wid, hgt, col, roofFn, faceFn) {
  const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)], C = TCAM;
  const P = (fx, rx, z) => tiltProj(X + fw[0] * fx * len / 2 + rt[0] * rx * wid / 2, s + fw[1] * fx * len / 2 + rt[1] * rx * wid / 2, z);
  const faces = [['rear', -1, null, 0.62], ['front', 1, null, 0.85], ['left', null, -1, 0.75], ['right', null, 1, 0.75]];
  for (const [name, fx, rx, br] of faces) {
    const nx = fx !== null ? fw[0] * fx : rt[0] * rx, ns = fx !== null ? fw[1] * fx : rt[1] * rx;
    const cxF = X + nx * (fx !== null ? len : wid) / 2, csF = s + ns * (fx !== null ? len : wid) / 2;
    if (nx * (C.camX - cxF) + ns * (C.camS - csF) <= 0) continue;
    const W3 = (fx2, rx2, z) => [X + fw[0] * fx2 * len / 2 + rt[0] * rx2 * wid / 2, s + fw[1] * fx2 * len / 2 + rt[1] * rx2 * wid / 2, z];
    const p3 = fx !== null ? [W3(fx, -1, z0), W3(fx, 1, z0), W3(fx, 1, z0 + hgt), W3(fx, -1, z0 + hgt)] : [W3(1, rx, z0), W3(-1, rx, z0), W3(-1, rx, z0 + hgt), W3(1, rx, z0 + hgt)];
    const pts = p3.map(q => tiltProj(q[0], q[1], q[2]));
    if (pts.every(p => p && p.zc >= NEAR)) { c.fillStyle = shade(col, br); c.beginPath(); pts.forEach(p => c.lineTo(p.x, p.y)); c.closePath(); c.fill(); if (faceFn) faceFn(name, pts); }
    else { const cp = tiltPoly(p3); if (cp) { c.fillStyle = shade(col, br); c.beginPath(); cp.forEach(p => c.lineTo(p.x, p.y)); c.closePath(); c.fill(); } }   // у камеры — обрезанная стена без мелких деталей
  }
  // крыша кусками по длине: в каждом куске своя раскладка от его центра, обрезка по точному контуру куска.
  // Одна раскладка от центра длинного дома в перспективе врёт на концах, и крыша вылезала за стены огромной плитой
  const zt = z0 + hgt, segN = Math.min(8, Math.max(1, Math.ceil(len / 6))), sl = len / segN;
  for (let i = 0; i < segN; i++) { const o = -len / 2 + (i + 0.5) * sl, CX = X + fw[0] * o, CS = s + fw[1] * o;
    const corn = [[sl / 2, -1], [sl / 2, 1], [-sl / 2, 1], [-sl / 2, -1]].map(([a, b]) => [CX + fw[0] * a + rt[0] * b * wid / 2, CS + fw[1] * a + rt[1] * b * wid / 2, zt]);
    const poly = tiltPoly(corn); if (!poly) continue;
    const R = tiltProj(CX, CS, zt), Ex = tiltProj(CX + rt[0], CS + rt[1], zt), Ey = tiltProj(CX - fw[0], CS - fw[1], zt);
    c.save(); c.beginPath(); poly.forEach(p => c.lineTo(p.x, p.y)); c.closePath();
    if (!R || !Ex || !Ey || R.zc < NEAR * 3) { c.fillStyle = shade(col, 1); c.fill(); c.restore(); continue; }   // у самой камеры — просто контур
    c.clip(); c.setTransform(Ex.x - R.x, Ex.y - R.y, Ey.x - R.x, Ey.y - R.y, R.x, R.y); c.translate(0, o); roofFn(c); c.restore(); }
}
// плоскость на высоте z в локальных метрах машины (нос вверх)
function planeAt(c, X, s, yaw, z, fn) {
  const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)];
  const R = tiltProj(X, s, z), Ex = tiltProj(X + rt[0], s + rt[1], z), Ey = tiltProj(X - fw[0], s - fw[1], z); if (!R || !Ex || !Ey) return;
  c.setTransform(Ex.x - R.x, Ex.y - R.y, Ey.x - R.x, Ey.y - R.y, R.x, R.y); fn(c); c.setTransform(1, 0, 0, 1, 0, 0);
}
// квадрилатерал по четырём точкам корпуса на заданных высотах
function quad(c, pts, fill) { if (pts.some(p => !p)) return; c.fillStyle = fill; c.beginPath(); pts.forEach(p => c.lineTo(p.x, p.y)); c.closePath(); c.fill(); }
// G — призрак лучшего заезда: та же машина без повреждений, грязи и колёсных эффектов
function drawMyCar3D(c, G) {
  const hAir = G ? 0 : Math.max(0, car.y - ground(car.x) - 0.62), yaw = G ? G.yaw : LAT.psi, X = G ? G.X : LAT.X, s = G ? G.x : car.x, z0 = 0.32 + hAir - GAME.zones.under * 0.12, zS = 1.0 + hAir - GAME.zones.under * 0.12, zR = 1.62 + hAir - GAME.zones.under * 0.12 - GAME.zones.roof * 0.6;
  const Z = GAME.zones, col = GAME.color, fC = Z.front * 0.85, rC = Z.rear * 0.7;   // смятие заметнее: перед до 85 см, зад до 70
  const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)];
  const L = (fx, rx, z) => tiltProj(X + fw[0] * fx + rt[0] * rx, s + fw[1] * fx + rt[1] * rx, z);
  // нижний кузов: до линии плеча
  const front = 2.38 - fC, rear = -2.46 + rC, wb = 0.95;
  const faceVis = (nx, ns, px, ps) => nx * (TCAM.camX - px) + ns * (TCAM.camS - ps) > 0;
  // колёса: шины под кузовом, передние поворачиваются вместе с рулём, крутятся полосками протектора
  // колёса на 10% крупнее, чуть выступают из-под кузова; на внешней грани светлый диск со спицами, передние поворачиваются с рулём
  for (const [ax, sd] of [[1.47, -1], [1.47, 1], [-1.48, -1], [-1.48, 1]]) {
    const wx = X + fw[0] * ax + rt[0] * sd * 0.83, ws = s + fw[1] * ax + rt[1] * sd * 0.83, wy = yaw + (ax > 0 ? (LAT.delta || 0) : 0), spin = (car.aF || 0) % 6.283;
    drawBox3D(c, wx, ws, hAir + Math.max(0, 0.02 - GAME.zones.under * 0.05), wy, 0.79, 0.3, 0.75, '#18191b', (cc) => { cc.fillStyle = '#222326'; cc.fillRect(-0.15, -0.395, 0.3, 0.79); }, (name, pts) => { if (name !== 'left' && name !== 'right') return; const [a1, b1, c1, d1] = pts;
      const cxp = (a1.x + b1.x + c1.x + d1.x) / 4, cyp = (a1.y + b1.y + c1.y + d1.y) / 4, rx = Math.hypot(b1.x - a1.x, b1.y - a1.y) * 0.33, ry = Math.hypot(d1.x - a1.x, d1.y - a1.y) * 0.33, ang = Math.atan2(b1.y - a1.y, b1.x - a1.x);
      if (rx < 0.8 || ry < 0.8) return;
      c.save(); c.translate(cxp, cyp); c.rotate(ang); c.fillStyle = '#c7ccd1'; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 7); c.fill();
      c.strokeStyle = '#8b9096'; c.lineWidth = Math.max(1, rx * 0.16); for (let k = 0; k < 5; k++) { const a = spin + k * 1.2566; c.beginPath(); c.moveTo(Math.cos(a) * rx * 0.25, Math.sin(a) * ry * 0.25); c.lineTo(Math.cos(a) * rx * 0.92, Math.sin(a) * ry * 0.92); c.stroke(); }
      c.fillStyle = '#5d6268'; c.beginPath(); c.ellipse(0, 0, rx * 0.22, ry * 0.22, 0, 0, 7); c.fill(); c.restore();
    });
  }
  // контур нижнего кузова: перед и зад укорочены, бока вдавлены посередине по ударам; углы скруглены фасками,
  // корма к плечу заваливается вперёд (inR), чтобы зад под скатом крыши не был отрубленной стенкой
  const dL = Z.left * 0.5, dR = Z.right * 0.5, mid = -0.05, cxm = (front + rear) / 2, chF = 0.22, chR = 0.3, inR = 0.26, inF = 0.1;
  const P = [[front, -wb + chF], [front, wb - chF], [front - chF, wb], [mid, wb - dR], [rear + chR, wb], [rear, wb - chR], [rear, -wb + chR], [rear + chR, -wb], [mid, -wb + dL], [front - chF, -wb]];
  const topX = (a) => a <= rear + chR + 0.01 ? a + inR * (a === rear ? 1 : 0.6) : a >= front - chF - 0.01 ? a - inF * (a === front ? 1 : 0.6) : a;
  const PT = P.map(([a, b]) => [topX(a), b * (Math.abs(b) > wb - 0.01 ? 0.97 : 1)]);
  const rearAt = (z) => rear + inR * (z - z0) / (zS - z0);
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length, [a1, b1] = P[i], [a2, b2] = P[j], name = a1 === front && a2 === front ? 'front' : a1 === rear && a2 === rear ? 'rear' : 'side';
    const ex = a2 - a1, ey = b2 - b1, nl = Math.hypot(ex, ey) || 1, mx = (a1 + a2) / 2, my = (b1 + b2) / 2;
    let lnx = ey / nl, lny = -ex / nl; if (lnx * (mx - cxm) + lny * my < 0) { lnx = -lnx; lny = -lny; }
    const nx = fw[0] * lnx + rt[0] * lny, ns = fw[1] * lnx + rt[1] * lny;
    if (!faceVis(nx, ns, X + fw[0] * mx + rt[0] * my, s + fw[1] * mx + rt[1] * my) && name !== 'rear') continue;
    if (name === 'rear' && !faceVis(nx, ns, X + fw[0] * mx + rt[0] * my, s + fw[1] * mx + rt[1] * my)) continue;
    quad(c, [L(a1, b1, z0), L(a2, b2, z0), L(PT[j][0], PT[j][1], zS), L(PT[i][0], PT[i][1], zS)], shade(col, name === 'rear' ? 0.62 : name === 'front' ? 0.85 : Math.abs(lnx) > 0.3 ? 0.66 : 0.72));
    if (name === 'rear') {                                    // фонари: светодиодная полоса через всю корму, по краям шире
      const on = INP.brake && GAME.running, lit = GAME.lightsR, colL = (k) => lit > k ? (on ? '#ff2a1a' : '#b3141a') : '#1c1c1e';
      const zT = zS - 0.05, zB = zS - 0.13, zM = zS - 0.075, w0 = wb - chR - 0.02;
      for (const [k, sd] of [[0, -1], [1, 1]]) quad(c, [L(rearAt(zB), sd * w0, zB), L(rearAt(zB), sd * 0.5, zB + 0.03), L(rearAt(zT), sd * 0.5, zT), L(rearAt(zT), sd * w0, zT)], colL(k));
      quad(c, [L(rearAt(zM - 0.012), -0.5, zM - 0.012), L(rearAt(zM - 0.012), 0.5, zM - 0.012), L(rearAt(zT), 0.5, zT), L(rearAt(zT), -0.5, zT)], lit > 1 ? colL(1) : '#1c1c1e');
    }
    if (name === 'front') for (const [k, sd] of [[0, -1], [1, 1]]) quad(c, [L(front, sd * 0.7, zS - 0.16), L(front, sd * 0.36, zS - 0.16), L(front - inF * 0.8, sd * 0.36, zS - 0.06), L(front - inF * 0.8, sd * 0.7, zS - 0.06)], GAME.lightsF > k ? '#fff4d6' : '#1c1c1e');
  }
  // крышка нижнего кузова на уровне плеча: без неё между кормой и спрайтом просвечивала земля
  { const pts = PT.map(([a, b]) => L(a, b, zS)); if (pts.every(Boolean)) { c.fillStyle = shade(col, 0.9); c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.fill(); } }
  // плоскость плеча: весь спрайт сверху (капот, багажник), потом кабина со стёклами и крыша
  const sprite = (cc, clip) => { cc.rotate(-Math.PI / 2); if (clip) { cc.beginPath(); cc.rect(-1.78, -0.66, 2.0, 1.32); cc.clip(); }
    // спрайт плеча вписан в верх кузова: корма заваливается вперёд, иначе спрайт нависал над задней стенкой и закрывал фонари
    const x0 = -2.46 + inR - 0.04, x1 = 2.38 - inF + 0.04;
    const lay = (img, a) => { if (a <= 0.01) return; cc.globalAlpha = Math.min(1, a); crumpleDraw(cc, img, x0, -1.1, x1 - x0, 2.2, fC, rC); cc.globalAlpha = 1; };
    if (clip) roofPaint(cc); else lay(getTinted(col).top, 1); lay(ART.topDirt, GAME.dirt * 0.8); for (const k of ['front', 'rear', 'left', 'right', 'roof']) lay(ART.topZ[k], Z[k] * 1.4); };
  planeAt(c, X, s, yaw, zS, (cc) => { cc.save(); sprite(cc, false); cc.restore(); });
  // крыша в цвет кузова: панорамный люк и серебристые рейлинги (в спрайте вся крыша чёрная и машина читалась чёрным ящиком)
  function roofPaint(cc) { const rr = (x, y, w, h, r) => { cc.beginPath(); if (cc.roundRect) cc.roundRect(x, y, w, h, r); else cc.rect(x, y, w, h); };
    cc.fillStyle = shade(col, 0.96); rr(-1.74, -0.64, 1.94, 1.28, 0.22); cc.fill();
    const g = cc.createLinearGradient(-1.3, 0, -0.05, 0); g.addColorStop(0, '#0d1116'); g.addColorStop(0.6, '#1b232c'); g.addColorStop(1, '#2a3440'); cc.fillStyle = g; rr(-1.28, -0.4, 1.2, 0.8, 0.08); cc.fill();
    cc.fillStyle = 'rgba(255,255,255,.08)'; rr(-1.2, -0.34, 0.5, 0.2, 0.05); cc.fill();
    cc.fillStyle = '#d4d8dc'; for (const sd of [-1, 1]) { rr(-1.58, sd * 0.55 - 0.025, 1.56, 0.05, 0.025); cc.fill(); } }
  // кабина: усечённая коробка, грани — тёмное стекло; задняя дверь положе, как скат крыши у кроссовера
  const cb = [[0.9, -0.8 + dL * 0.6], [-2.12, -0.78 + dL * 0.4], [-2.12, 0.78 - dR * 0.4], [0.9, 0.8 - dR * 0.6]], ct = [[0.22, -0.66 + dL * 0.5], [-1.72, -0.64 + dL * 0.3], [-1.72, 0.64 - dR * 0.3], [0.22, 0.66 - dR * 0.5]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a = cb[i], b = cb[j], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const ex = b[0] - a[0], ey = b[1] - a[1], nl = Math.hypot(ex, ey), lnx = ey / nl, lny = -ex / nl;   // наружная нормаль в локальных
    const nx = fw[0] * lnx + rt[0] * lny, ns = fw[1] * lnx + rt[1] * lny;
    if (!faceVis(nx, ns, X + fw[0] * mx + rt[0] * my, s + fw[1] * mx + rt[1] * my)) continue;
    quad(c, [L(a[0], a[1], zS), L(b[0], b[1], zS), L(ct[j][0], ct[j][1], zR), L(ct[i][0], ct[i][1], zR)], 'rgba(44,58,74,.95)'); }
  planeAt(c, X, s, yaw, zR, (cc) => { cc.save(); sprite(cc, true); { const g = cc.createLinearGradient(-1.78, -0.66, 0.22, 0.66); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(0.5, 'rgba(255,255,255,.04)'); g.addColorStop(1, 'rgba(255,255,255,.12)'); cc.fillStyle = g; cc.fillRect(-1.78, -0.66, 2.0, 1.32); }   // блик на чёрной панорамной крыше, иначе кузов читается чёрным ящиком
    if (GAME.snowRoof > 0.02) { cc.globalAlpha = Math.min(1, GAME.snowRoof * 1.2); cc.fillStyle = '#f6f9fb'; cc.fillRect(-1.75, -0.62, 1.95, 1.24); cc.globalAlpha = 1; }
    const crackA = clamp(Math.max((Z.front - 0.3) / 0.4, (Z.roof - 0.2) / 0.4), 0, 1); if (crackA > 0) { cc.globalAlpha = crackA; cc.drawImage(ART.crack, 0.0, -0.45, 0.9, 0.9); cc.globalAlpha = 1; } cc.restore(); });
  return L(1.8, 0, zS + 0.1);
}
function render3d(c, W, H) {
  if (!(window.GL3D && GL3D.ok)) treeWarmStep(GAME.running ? 3 : 12);   // спрайты деревьев нужны только 2D
  // качество подстраивается под телефон: если кадр дольше 24 мс, проецируем реже и буфер мельче
  const now = performance.now(); if (TILT.last) { const iv = now - TILT.last; TILT.ema = TILT.ema ? TILT.ema * 0.95 + iv * 0.05 : iv; if (TILT.ema > 24 && TILT.q < 2) { TILT.q++; TILT.ema = 17; } else if (TILT.ema < 15 && TILT.q > 0) { TILT.q--; TILT.ema = 20; } } TILT.last = now; TILT.q = TILT.q || 0;
  const u = Math.min(W, H) / 26, vc = Math.max(0, car.vx), L = daylight(), season = seasonAt(car.x);
  LAT.camK = (LAT.camK ?? 0) + (clamp(vc / 50, 0, 1) - (LAT.camK ?? 0)) * 0.03;
  // камера смотрит на точку чуть впереди машины под 60°; машина у нижней трети экрана, с ростом скорости камера поднимается
  // широкий экран: камера положе (48°) и выше, видно дальше
  const LV = CAM_LV[TILT.lvl] || CAM_LV[1], wide = W > H * 1.05, th = (wide ? LV.deg - 6 : LV.deg) * Math.PI / 180, K = LAT.camK; let Hc = H * 0.66; const f = Math.min(H * 0.9, W * 1.9);
  const h = f * 1.9 / (1.155 * 0.058 * W) * (1 + 0.6 * K) * (TILT.hMul || (wide ? 1.6 : 1) * LV.hMul), lead = 4 + 10 * K;
  const s0 = car.x, camS = s0 + lead - h / Math.tan(th), camX = LAT.X - clamp((LAT.X - cx(s0)) * 0.4, -2.5, 2.5);
  TCAM = { W, H, f, h, camS, camX, Hc, cos: Math.cos(th), sin: Math.sin(th) };
  // машина всегда выше нижней панели (педали и прибор): сдвигаем точку взгляда, пока корма машины не встанет на нужную строку
  // едем назад по трассе (развернулись или сдаём задом): камера сдвигается, машина уходит в верхнюю треть, дорога позади видна
  const sDot = (car.vx < 0 ? car.vx : vc) * Math.cos(LAT.psi), backT = sDot < -2 ? 1 : sDot > 1 ? 0 : (LAT.backK ?? 0) > 0.5 ? 1 : 0; LAT.backK = (LAT.backK ?? 0) + (backT - (LAT.backK ?? 0)) * 0.04;
  { const yN = TILT.carY ? H * TILT.carY : wide && DESK ? H * 0.86 : Math.min(H * 0.8, H - 17 * hudUnit()), yT = yN + (H * 0.3 - yN) * LAT.backK; for (let it = 0; it < 3; it++) { const p = tiltProj(LAT.X, s0 - 2.4, 0); if (!p) break; const dy = yT - p.y; if (dy > 0 && it === 0 && LAT.backK < 0.05) break; Hc += dy; TCAM.Hc = Hc; } }
  // пределы буфера сверху: от нижней строки экрана до дальней видимой
  const aTop = th + Math.atan((0 - Hc) / f), aBot = th + Math.atan((H - Hc) / f);
  const sFar = Math.min(s0 + 150, camS + h / Math.tan(Math.max(aTop, 0.12))), sNear = camS + h / Math.tan(aBot) - 3;
  const zFar = (sFar - camS) * TCAM.cos + h * TCAM.sin, halfW = (W / 2) * zFar / f + 4;
  const ppmo = Math.min([18, 13, 10][TILT.q], 2600 / (sFar - sNear), 2400 / (2 * halfW));
  const Wo = Math.ceil(2 * halfW * ppmo), Ho = Math.ceil((sFar - sNear) * ppmo) + 6, carSYo = (sFar - s0) * ppmo + 3;
  if (!TILT.o) TILT.o = document.createElement('canvas');
  const o = TILT.o; if (o.width < Wo || o.height < Ho) { o.width = Math.max(o.width, Wo); o.height = Math.max(o.height, Ho); }
  const oc = o.getContext('2d'); oc.setTransform(1, 0, 0, 1, 0, 0);
  // частицы — как в виде сверху
  const v = car.vx, sf = ENVT.surface(s0), dt = 1 / 60;
  emitSpray(sf, v, s0);
  if (!(window.GL3D && GL3D.ok) && season < 1.5 && v > 10 && Math.random() < 0.5) tLeaves.push({ s: s0 - 2.2, X: LAT.X + (Math.random() - 0.5) * 2, vs: v * 0.4, vX: (Math.random() - 0.5) * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, life: 1.5, col: ['#e2b23a', '#d6752b', '#b8452a'][Math.floor(Math.random() * 3)] });
  stepSpray(dt);
  for (const p of tLeaves) { p.s += p.vs * dt; p.vs *= 0.97; p.X += (p.vX + ENV.wind) * dt; p.rot += p.vr * dt; p.life -= dt; }
  tSpray = tSpray.filter(p => p.life > 0).slice(-200); tLeaves = tLeaves.filter(p => p.life > 0).slice(-120);
  for (const p of GAME.debris) { p.X += p.vX / 60; p.s += p.vS / 60; p.vX *= 0.96; p.vS *= 0.96; p.rot += p.vr / 60; p.vr *= 0.95; p.life -= 1 / 60; }
  GAME.debris = GAME.debris.filter(p => p.life > 0 && Math.abs(p.s - car.x) < 120).slice(-200);
  if (window.GL3D && GL3D.ok && GL3D.frame(W, H, { s0, camS, camX, h, th, f, Hc, sNear, sFar, L, K, aTop })) { c.clearRect(0, 0, W, H); tiltOverlay(c, W, H, v, dt, L, true); return; }
  // буфер сверху: земля, тени деревьев, плоские мелочи
  drawGround(oc, Wo, Ho, ppmo, s0, carSYo, camX, L);
  const trees = collectTrees(Wo, Ho, ppmo, s0, carSYo, camX, 16);
  drawTreeShadows(oc, trees, Wo, ppmo, s0, carSYo, camX, 0.4, 0.15);   // мягкие тени у ствола: полные тени давали чёрные пятна, оторванные от крон
  drawObjectsFlat(oc, Wo, Ho, ppmo, s0, carSYo, camX, sNear, sFar);
  flatExtras(oc, Wo, Ho, ppmo, s0, carSYo, camX, sNear, sFar);
  // небо и проекция земли построчно
  const sky = c.createLinearGradient(0, 0, 0, Hc); sky.addColorStop(0, L > 0.4 ? '#7fb0de' : '#0c1428'); sky.addColorStop(1, L > 0.4 ? '#dbe8f1' : '#2a3348'); c.fillStyle = sky; c.fillRect(0, 0, W, H);
  const fogC = L > 0.4 ? '219,232,241' : '42,51,72', step = [2, 3, 4][TILT.q];
  for (let y = 0; y < H; y += step) {
    const a = th + Math.atan((y - Hc) / f); if (a <= 0.03) continue;
    const d = h / Math.tan(a), s = camS + d; if (s > sFar) continue;
    const zc = d * TCAM.cos + h * TCAM.sin, hw = (W / 2) * zc / f, sy = carSYo - (s - s0) * ppmo; if (sy < 0 || sy > Ho - 1) continue;
    c.drawImage(o, Wo / 2 - hw * ppmo, sy, 2 * hw * ppmo, 1, 0, y, W, step + 0.6);
    const fg = clamp((s - s0 - (sFar - s0) * 0.86) / ((sFar - s0) * 0.14), 0, 1) * 0.4; if (fg > 0.01) { c.fillStyle = `rgba(${fogC},${fg})`; c.fillRect(0, y, W, step + 0.6); }   // лёгкая дымка только у самого края
  }
  // объекты от дальних к ближним
  const objs = [], blinkOn = (GAME.t % 0.8) < 0.4; TILT.maxPx = 0;
  const vis = (p, m) => p && p.y < H + m * p.k && p.y > -m * p.k - 40;
  // сколько объект занимает на экране по вертикали: часть за краем кадра не считаем (дерево у нижнего края при низкой камере видно только верхушкой)
  const onScr = (p, hgt, half, lo) => Math.abs(p.x - W / 2) > W / 2 + half * p.k ? 0 : Math.max(0, Math.min(H, p.y + lo * p.k) - Math.max(0, p.y - hgt * p.k));
  for (const t of trees) { if (t.s > sFar - 2 || t.s < sNear - 16) continue; const p = tiltProj(t.X, t.s, 0); if (vis(p, 12) && p.zc > 4) { objs.push({ n: 'дерево', z: p.zc, f: () => drawTree3D(c, t, p) }); TILT.maxPx = Math.max(TILT.maxPx, onScr(p, t.size * 1.1, t.size * 0.5, 0)); } }
  tScreen = [];
  for (const t0 of traffic) { const X0 = tPos(t0), p = tiltProj(X0, t0.s, 0); if (t0.s > sFar || t0.s + t0.len / 2 < sNear || !vis(p, t0.len)) continue;
    const yaw = tYaw(t0), D = t0.dmg, cF = D.front * 0.9, cR = D.rear * 0.7, wL = D.left * 0.3, wR = D.right * 0.3, fx = Math.sin(yaw), fs = Math.cos(yaw), sh = (cR - cF) / 2, sw = (wL - wR) / 2;
    const X = X0 + fx * sh + fs * sw, t = (cF || cR || wL || wR) ? Object.assign(Object.create(t0), { len: t0.len - cF - cR, wid: t0.wid - wL - wR, s: t0.s + fs * sh - fx * sw, flat3d: true }) : t0;
    TILT.maxPx = Math.max(TILT.maxPx, onScr(p, t.len / 2, t.len / 2, t.len / 2));
    const nearW = p.zc < 70;
    objs.push({ n: 'трафик '+t.kind, z: p.zc, f: () => { if (nearW) for (const ax of [t.len / 2 - 0.95, -t.len / 2 + 1.0]) for (const sd of [-1, 1]) drawBox3D(c, X + fx * ax + fs * sd * (t.wid / 2 - 0.14), t.s + fs * ax - fx * sd * (t.wid / 2 - 0.14), 0, yaw, t.kind === 'truck' || t.kind === 'bus' ? 1.0 : 0.66, 0.26, t.kind === 'truck' || t.kind === 'bus' ? 0.95 : 0.62, '#18191b', (cc) => { cc.fillStyle = '#222326'; cc.fillRect(-0.13, -0.33, 0.26, 0.66); });
      drawTraffic3D(c, X, t.s, yaw, t, blinkOn);
      if (t.police && t.flash !== undefined && GAME.police.state === 'chase') { const q = tiltProj(X, t.s, 1.7); if (q) { c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, 2.2 * q.k); g.addColorStop(0, t.flash ? 'rgba(255,40,40,.75)' : 'rgba(40,90,255,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(q.x - 2.2 * q.k, q.y - 2.2 * q.k, 4.4 * q.k, 4.4 * q.k); c.restore(); } }
      tScreen.push({ t, X, yaw }); } });
  }
  const signs = signList();
  for (const [s, kd, nm] of signs) { if (s > sFar || s < sNear) continue; const X = cx(s) + halfAt(s) + 1.4, p = tiltProj(X, s, 0); if (vis(p, 3)) objs.push({ n: 'знак', z: p.zc, f: () => drawSign3D(c, X, s, kd, nm) }); }
  pushObjects3D(c, objs, sNear, sFar, vis);
  for (const pf of tPuffs) { const q = tiltProj(pf.X, pf.s, 0.6); if (!q || q.y < -50 || q.y > H + 50) continue;
    objs.push({ n: 'дым', z: q.zc - 0.5, f: () => { const r = puffR(pf) * q.k, g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); g.addColorStop(0, `rgba(${pf.col},${puffA(pf)})`); g.addColorStop(1, `rgba(${pf.col},0)`); c.fillStyle = g; c.fillRect(q.x - r, q.y - r, 2 * r, 2 * r); } }); }
  for (const sp of policeSpots()) { if (sp.s > sFar || sp.s < sNear) continue; const X = sp.chase ? (GAME.police.X || laneXc(sp.s, 1, 1)) : cx(sp.s) + halfAt(sp.s) + 2.4, p = tiltProj(X, sp.s, 0); if (!vis(p, 5)) continue;
    const yaw = Math.atan((cx(sp.s + 1) - cx(sp.s - 1)) / 2), fl = sp.chase && (GAME.t % 0.4) < 0.2;
    objs.push({ n: 'полиция', z: p.zc, f: () => { drawBox3D(c, X, sp.s, 0.3, yaw, 4.8, 1.85, 1.2, '#e8e9e7', (cc) => drawPoliceRoof(cc, 1, fl));
      if (sp.chase) { const q = tiltProj(X, sp.s, 1.7); if (q) { c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, 2.2 * q.k); g.addColorStop(0, fl ? 'rgba(255,40,40,.75)' : 'rgba(40,90,255,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(q.x - 2.2 * q.k, q.y - 2.2 * q.k, 4.4 * q.k, 4.4 * q.k); c.restore(); } } } }); }
  const pc = tiltProj(LAT.X, car.x, 0); let hood = null; if (pc) objs.push({ n: 'своя машина', z: pc.zc, f: () => { hood = drawMyCar3D(c); } }); ghostDraw(objs, c);
  emitSmoke3D(objs, c);
  objs.sort((a, b) => b.z - a.z);
  { const zA = (s0 + (sFar - s0) * 0.86 - camS) * TCAM.cos + h * TCAM.sin, zB = (sFar - 1 - camS) * TCAM.cos + h * TCAM.sin;
    for (const ob of objs) { const a = 1 - 0.7 * clamp((ob.z - zA) / Math.max(1, zB - zA), 0, 1); if (a <= 0.02) continue; c.globalAlpha = a; ob.f(); c.globalAlpha = 1; } }
  { let mo = null; const zk = (o) => o.zk ?? o.z; for (const o of objs) if (!mo || zk(o) < zk(mo)) mo = o; TILT.minZ = mo ? zk(mo) : 99; TILT.minZN = mo ? mo.n : ''; } TILT.nObj = objs.length;
  tiltOverlay(c, W, H, v, dt, L, false);
}
// осадки, туман, ночь, вспышка, панель; в 3D туман и ночь считает сцена, здесь только осадки, вспышка и панель
function tiltOverlay(c, W, H, v, dt, L, gl) {
  if (snowAmt() > 0.05) {
    while (tFlakes.length < 220 * snowAmt()) tFlakes.push({ x: Math.random() * W, y: Math.random() * H, z: 0.3 + Math.random() });
    c.fillStyle = 'rgba(255,255,255,.9)';
    for (const fl of tFlakes) { fl.y += (60 + v * 6 * fl.z) * dt * DPR; fl.x += (ENV.wind * 12 + Math.sin(GAME.t + fl.z * 9) * 10) * dt; if (fl.y > H) { fl.y = -5; fl.x = Math.random() * W; } if (fl.x > W) fl.x -= W; c.beginPath(); c.arc(fl.x, fl.y, (1 + fl.z * 1.8) * DPR, 0, 7); c.fill(); }
  } else tFlakes.length = Math.max(0, tFlakes.length - 5);
  if (rainAmt() > 0.05) {
    // дождь заметный на любом экране: число капель от площади, косые штрихи по ветру
    const nD = Math.round(W * H / (DPR * DPR) * 0.0011 * rainAmt()); while (tDrops.length < nD) tDrops.push({ x: Math.random() * W, y: Math.random() * H, z: 0.4 + Math.random() * 0.8 }); if (tDrops.length > nD) tDrops.length = nD;
    c.strokeStyle = 'rgba(205,220,235,.55)'; c.lineWidth = 1.2 * DPR; const sl = (ENV.wind || 0) * 0.04 + 0.12; c.beginPath();
    for (const dd of tDrops) { dd.y += (700 + v * 8) * dd.z * dt * DPR; dd.x += sl * (700 + v * 8) * dd.z * dt * DPR; if (dd.y > H) { dd.y = -20; dd.x = Math.random() * W; } if (dd.x > W) dd.x -= W; const L = 22 * dd.z * DPR; c.moveTo(dd.x, dd.y); c.lineTo(dd.x + sl * L, dd.y + L); } c.stroke();
  } else tDrops.length = Math.max(0, tDrops.length - 5);
  const fog = gl ? 0 : ENV.weather === 'fog' ? ENV.wInt : isPrecip() ? ENV.wInt * 0.3 : 0;
  if (fog > 0) { const g = c.createLinearGradient(0, 0, 0, H); const fc = L > 0.4 ? '225,230,235' : '50,55,65'; g.addColorStop(0, `rgba(${fc},${fog * 0.9})`); g.addColorStop(0.5, `rgba(${fc},${fog * 0.45})`); g.addColorStop(1, `rgba(${fc},${fog * 0.12})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  if (!gl) tiltNight(c, W, H, L);
  if (ENV.flash > 0) { c.fillStyle = `rgba(255,255,255,${ENV.flash * 2})`; c.fillRect(0, 0, W, H); }
  if (ENV.bolt > 0) { c.fillStyle = `rgba(225,232,255,${(ENV.bolt * (0.6 + 0.4 * Math.sin(GAME.t * 70))) * 0.45})`; c.fillRect(0, 0, W, H); }   // молния: мерцающая вспышка
  drawHUDTop(c, W, H);
}
// дым из-под капота и от разбитых машин живёт в мире, а не на экране: иначе висит на месте, пока всё едет мимо
const SMOKE3 = []; let smkSeed = 3; const smkR = () => { smkSeed = (smkSeed * 16807) % 2147483647; return smkSeed / 2147483647; };
function emitSmoke3D(objs, c) {
  const add = (X, s, z, vX, vs, col, rate) => { if (smkR() < rate * 0.55 && SMOKE3.length < 50) SMOKE3.push({ X: X + (smkR() - 0.5) * 0.4, s, z, vX: vX * 0.4 + (smkR() - 0.5) * 0.8 + ENV.wind * 0.6, vs: vs * 0.4 + (smkR() - 0.5) * 0.8, vz: 1.3 + smkR() * 0.9, r: 0.35, life: 2.2, col: col.map(v => Math.min(255, v + 45)) }); };   // дым редкий, светлее и уносится: тёмным шаром не копится
  const zf = GAME.zones.front; if (GAME.running && zf > 0.35) { const fw = [Math.sin(LAT.psi), Math.cos(LAT.psi)], v = Math.max(0, car.vx); add(LAT.X + fw[0] * 1.8, car.x + fw[1] * 1.8, 1.1, fw[0] * v, fw[1] * v, zf < 0.6 ? [235, 238, 240] : zf < 0.85 ? [130, 130, 135] : [70, 70, 74], (zf - 0.3) * 1.6); }
  for (const q of tScreen) { const t = q.t; if (t.dmg.front < 0.35) continue; const fx = Math.sin(q.yaw), fs = Math.cos(q.yaw), v = (t.vNow || 0) * (t.crashed ? 0 : 1); add(q.X + fx * t.len * 0.35, t.s + fs * t.len * 0.35, tHeight(t), fx * v, fs * v, t.dmg.front > 0.7 ? [70, 70, 74] : [225, 228, 232], t.dmg.front * 0.5); }
  for (const p of SMOKE3) { p.X += p.vX / 60; p.s += p.vs / 60; p.z += p.vz / 60; p.vz *= 0.995; p.r += 0.9 / 60; p.life -= 1 / 60; }
  for (let i = SMOKE3.length - 1; i >= 0; i--) if (SMOKE3[i].life <= 0) SMOKE3.splice(i, 1);
  for (const p of SMOKE3) { const q = tiltProj(p.X, p.s, p.z); if (!q || q.zc < 4) continue; objs.push({ n: 'дым', z: q.zc, f: () => { const k = p.col; c.fillStyle = `rgba(${k[0]},${k[1]},${k[2]},${0.26 * p.life / 1.6})`; c.beginPath(); c.arc(q.x, q.y, p.r * q.k, 0, 7); c.fill(); } }); }
}
// деревья стопкой срезов: крона породы и сезона рисуется 16 слоями по высоте, снизу темнее — объём вместо плоской картинки.
// спрайт под 6 углов взгляда, между соседними углами плавный переход (без скачков), все спрайты готовятся заранее в фоне
const TREE_S = 64, TREE_BINS = [0.5, 0.68, 0.86, 1.04, 1.22, 1.4];
function treeShape(t) { const bush = t.kind === 2; return t.type === 0 ? { Hn: 2.18, z0: 0.12, prof: (u) => 1 - u * 0.95 } : t.type === 3 && !bush ? { Hn: 1.5, z0: 0.5, prof: (u) => Math.sin(Math.PI * (0.15 + u * 0.8)) * 0.85 } : { Hn: bush ? 0.8 : 1.45, z0: bush ? 0.02 : 0.36, prof: (u) => Math.sin(Math.PI * (0.08 + u * 0.88)) }; }
function tree3DSprite(t, bin, build = true) {
  const key = (t.kind === 2 ? 'b' : 't') + bin, spr = t.spr; spr.s3 = spr.s3 || {}; if (spr.s3[key] || !build) return spr.s3[key];
  const S = TREE_S, e = TREE_BINS[bin], se = Math.sin(e), ce = Math.cos(e), sh = treeShape(t), m = 4;
  const w = Math.ceil(S * 1.05) + m * 2, h = Math.ceil(S * (se * 1.05 + sh.Hn * ce)) + m * 2, ax = w / 2, ay = h - m - S * se * 0.52;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const q = cv.getContext('2d');
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = S; const tq = tmp.getContext('2d');
  if (sh.z0 > 0.05) { q.strokeStyle = t.type === 1 ? '#d8d2c4' : '#4a3626'; q.lineWidth = Math.max(1.5, S * 0.05); q.beginPath(); q.moveTo(ax, ay); q.lineTo(ax, ay - sh.Hn * 0.8 * ce * S); q.stroke(); }
  const N = 16;
  for (let i = 0; i < N; i++) { const u = i / (N - 1), z = sh.z0 + (sh.Hn - sh.z0) * u, r = Math.max(0.05, sh.prof(u)) * 0.525;
    tq.globalCompositeOperation = 'copy'; tq.drawImage(spr.img, 0, 0, S, S); tq.globalCompositeOperation = 'source-atop'; tq.fillStyle = `rgba(0,0,0,${(1 - u) * 0.45})`; tq.fillRect(0, 0, S, S);
    if (u > 0.7) { tq.fillStyle = `rgba(255,250,220,${(u - 0.7) * 0.25})`; tq.fillRect(0, 0, S, S); }
    const dw = 2 * r * S; q.save(); q.translate(ax, ay - z * ce * S); q.scale(1, se); q.rotate(i * 0.9); q.drawImage(tmp, -dw / 2, -dw / 2, dw, dw); q.restore(); }
  return (spr.s3[key] = { cv, ax, ay, S });
}
// фоновая подготовка всех спрайтов деревьев: по кусочку между кадрами, чтобы не было подвисаний и «доростающих» деревьев
const TREE_WARM = { q: null, done: false };
function treeWarmStep(budgetMs = 6) {
  if (TREE_WARM.done || typeof TENV === 'undefined' || !TENV) return;
  if (!TREE_WARM.q) { TREE_WARM.q = []; for (let type = 0; type < 4; type++) for (const si of [...new Set(STG)]) for (let v = 0; v < 3; v++) for (const kind of (type === 1 || type === 2 ? [1, 2] : [1])) for (let b = 0; b < TREE_BINS.length; b++) TREE_WARM.q.push([{ type, kind, spr: TENV.trees[type][si][v] }, b]); }
  const t0 = performance.now(); while (TREE_WARM.q.length && performance.now() - t0 < budgetMs) { const [tt, b] = TREE_WARM.q.pop(); tree3DSprite(tt, b); }
  if (!TREE_WARM.q.length) TREE_WARM.done = true;
}
function drawTree3DFlat(c, t, p) {
  const conifer = t.type === 0 || t.type === 3, k = p.k, d = t.size * k * 1.1;
  if (conifer && t.type === 0) {
    const Hh = t.size * 2.4, top = tiltProj(t.X, t.s, Hh), mid = tiltProj(t.X, t.s, Hh * 0.45); if (!top) return;
    c.fillStyle = t.si === 2 || t.si === 3 ? '#2c4636' : '#1d3626'; c.beginPath(); c.moveTo(top.x, top.y); c.lineTo(p.x + d * 0.5, p.y - d * 0.1); c.lineTo(p.x - d * 0.5, p.y - d * 0.1); c.closePath(); c.fill();
    c.drawImage(t.spr.img, mid.x - d * 0.5, mid.y - d * 0.42, d, d * 0.84);
  } else {
    const Hh = t.size * (t.kind === 2 ? 0.9 : 1.6), cr = tiltProj(t.X, t.s, Hh * 0.62); if (!cr) return;
    if (t.kind !== 2) { c.strokeStyle = t.type === 1 ? '#d8d2c4' : '#4a3626'; c.lineWidth = Math.max(1, 0.22 * k); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(cr.x, cr.y); c.stroke(); }
    c.drawImage(t.spr.img, cr.x - d / 2, cr.y - d * 0.45, d, d * 0.9);
  }
}
function drawTree3D(c, t, p) {
  const dx = t.X - TCAM.camX, ds = t.s - TCAM.camS, e = Math.atan2(TCAM.h, Math.hypot(dx, ds));
  const fb = clamp((e - TREE_BINS[0]) / (TREE_BINS[1] - TREE_BINS[0]), 0, TREE_BINS.length - 1), b0 = Math.floor(fb), b1 = Math.min(TREE_BINS.length - 1, b0 + 1), w1 = fb - b0;
  const s0 = tree3DSprite(t, b0, false), s1 = tree3DSprite(t, b1, false);
  if (!s0 && !s1) return drawTree3DFlat(c, t, p);
  const draw = (sp, a) => { if (!sp || a < 0.02) return; const k = p.k * t.size * 1.1 / sp.S, ga = c.globalAlpha; c.globalAlpha = ga * a; c.drawImage(sp.cv, p.x - sp.ax * k, p.y - sp.ay * k, sp.cv.width * k, sp.cv.height * k); c.globalAlpha = ga; };
  if (s0 && s1) { draw(s0, 1); draw(s1, w1); } else draw(s0 || s1, 1);
}
function drawSign3D(c, X, s, kd, nm) {
  const kn = GAME.knock && GAME.knock[kd + s], b = tiltProj(X, s, 0), tp = kn ? tiltProj(X + kn.side * 2.1, s + 0.9, 0.12) : tiltProj(X, s, 3.4); if (!b || !tp) return; const k = tp.k, r = 1.1 * k;   // знаки крупнее реальных (щит 2,2 м), чтобы читались с высоты камеры
  c.strokeStyle = '#777'; c.lineWidth = Math.max(1, 0.08 * k); c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(tp.x, tp.y); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (kd === 'cam') { c.fillStyle = '#2b5fb0'; c.fillRect(tp.x - r, tp.y - r, 2 * r, 2 * r); c.fillStyle = '#fff'; c.fillRect(tp.x - r * .5, tp.y - r * .3, r, r * .6); }
  else if (kd === 'town' || kd === 'townEnd') { c.font = '700 ' + r * 0.7 + 'px system-ui'; const tw = c.measureText(nm).width + r; c.fillStyle = '#fff'; c.fillRect(tp.x - tw / 2, tp.y - r * 0.7, tw, r * 1.4); c.strokeStyle = '#111'; c.lineWidth = Math.max(1, r * 0.06); c.strokeRect(tp.x - tw / 2, tp.y - r * 0.7, tw, r * 1.4); c.fillStyle = '#111'; c.fillText(nm, tp.x, tp.y);
    if (kd === 'townEnd') { c.strokeStyle = '#d0202a'; c.lineWidth = r * 0.15; c.beginPath(); c.moveTo(tp.x - tw / 2, tp.y + r * 0.7); c.lineTo(tp.x + tw / 2, tp.y - r * 0.7); c.stroke(); } }
  else if (kd === 'camwarn') { c.fillStyle = '#2b5fb0'; c.fillRect(tp.x - 2.4 * r, tp.y - r * 0.8, 4.8 * r, 1.6 * r); c.fillStyle = '#fff'; c.font = '700 ' + r * 0.62 + 'px system-ui'; c.fillText('📷 300 м', tp.x, tp.y); }
  else if (kd === 'jump' || kd === 'ford') { c.fillStyle = '#f2c230'; c.fillRect(tp.x - 2.4 * r, tp.y - r * 0.8, 4.8 * r, 1.6 * r); c.fillStyle = '#111'; c.font = '700 ' + r * 0.8 + 'px system-ui'; c.fillText(kd === 'jump' ? 'ТРАМПЛИН' : 'БРОД', tp.x, tp.y); }
  else { c.fillStyle = '#fff'; c.beginPath(); c.arc(tp.x, tp.y, r, 0, 7); c.fill(); c.lineWidth = 0.09 * k; c.strokeStyle = kd === 'limit' ? '#d0202a' : '#333'; c.stroke();
    if (kd === 'limit') { c.fillStyle = '#111'; c.font = '800 ' + r * 0.95 + 'px system-ui'; c.fillText(String((ZONES.find(z => z.from === s) || { limit: 60 }).limit), tp.x, tp.y); } else { c.beginPath(); c.moveTo(tp.x - r * .7, tp.y + r * .7); c.lineTo(tp.x + r * .7, tp.y - r * .7); c.stroke(); } }
}
let tDark3 = null;

// машины трафика в 3D: у легковых нижний кузов, стеклянная кабина и крыша; у фургонов, автобусов и фур — лобовое стекло на передней грани
const CABIN = { sedan: [-0.3, 0.16, 0.84], hatch: [-0.44, 0.14, 0.86], suv: [-0.42, 0.2, 0.88], pickup: [-0.08, 0.28, 0.88] };
const lightsFace = (c, t, name, pts, k0) => { if (name !== 'rear' && name !== 'front') return; const [a, b, , d] = pts, lt = (fr) => ({ x: a.x + (b.x - a.x) * fr, y: a.y + (b.y - a.y) * fr }), hy = (d.y - a.y) * k0;
  c.fillStyle = name === 'rear' ? (t.braking || t.crashed ? '#ff2a1a' : '#8e1212') : '#fff4d6'; for (const fr of [0.08, 0.72]) { const q = lt(fr); c.fillRect(q.x, q.y + hy, (b.x - a.x) * 0.2, Math.max(2, -hy * 0.35 / k0 * 0.28)); } };
function drawTraffic3D(c, X, s, yaw, t, blinkOn) {
  const H = tHeight(t), body = t.kind === 'truck' ? t.col2 : t.kind === 'bus' ? '#d8d8d4' : t.col, cab = CABIN[t.kind];
  if (cab && !t.police) {
    const zS = 0.95, fx = Math.sin(yaw), fs = Math.cos(yaw), mid = (cab[0] + cab[1]) / 2 * t.len, clen = (cab[1] - cab[0]) * t.len;
    drawBox3D(c, X, s, 0.3, yaw, t.len, t.wid, zS - 0.3, body, (cc) => drawTrafficCar(cc, t, 1, blinkOn, true), (name, pts) => lightsFace(c, t, name, pts, 0.45));
    // кабина: грани — тёмное стекло, у передней и задней грани светлее блик, крыша цвета кузова
    drawBox3D(c, X + fx * mid, s + fs * mid, zS, yaw, clen, t.wid * cab[2], H - zS, '#26303b', (cc) => { cc.fillStyle = shade(body, 1); cc.fillRect(-t.wid * cab[2] / 2 + 0.05, -clen / 2 + 0.12, t.wid * cab[2] - 0.1, clen - 0.24); },
      (name, pts) => { if (name !== 'front' && name !== 'rear') return; const [a, b, cc2, d] = pts; c.fillStyle = 'rgba(150,180,205,.22)'; c.beginPath(); c.moveTo(a.x + (d.x - a.x) * 0.15, a.y + (d.y - a.y) * 0.15); c.lineTo(b.x + (cc2.x - b.x) * 0.15, b.y + (cc2.y - b.y) * 0.15); c.lineTo(b.x + (cc2.x - b.x) * 0.55, b.y + (cc2.y - b.y) * 0.55); c.lineTo(a.x + (d.x - a.x) * 0.55, a.y + (d.y - a.y) * 0.55); c.closePath(); c.fill(); });
    return;
  }
  drawBox3D(c, X, s, 0.3, yaw, t.len, t.wid, H - 0.3, t.police ? '#e8e9e7' : body, (cc) => drawTrafficCar(cc, t, 1, blinkOn, true), (name, pts) => {
    // лобовое стекло на передней грани у высоких машин и полиции, заднее у автобуса
    if (name === 'front' || (name === 'rear' && t.kind === 'bus')) { const [a, b, cc2, d] = pts, f0 = t.police ? 0.55 : 0.5, f1 = t.police ? 0.95 : 0.9;
      c.fillStyle = '#26303b'; c.beginPath(); c.moveTo(a.x + (d.x - a.x) * f0, a.y + (d.y - a.y) * f0); c.lineTo(b.x + (cc2.x - b.x) * f0, b.y + (cc2.y - b.y) * f0); c.lineTo(b.x + (cc2.x - b.x) * f1, b.y + (cc2.y - b.y) * f1); c.lineTo(a.x + (d.x - a.x) * f1, a.y + (d.y - a.y) * f1); c.closePath(); c.fill(); }
    if ((name === 'left' || name === 'right') && (t.kind === 'bus' || t.kind === 'minibus')) { const [a, b, cc2, d] = pts; c.fillStyle = '#26303b'; for (let i = 0; i < 5; i++) { const f = 0.08 + i * 0.18, g = f + 0.14; c.beginPath(); c.moveTo(a.x + (b.x - a.x) * f + (d.x - a.x) * 0.55, a.y + (b.y - a.y) * f + (d.y - a.y) * 0.55); c.lineTo(a.x + (b.x - a.x) * g + (d.x - a.x) * 0.55, a.y + (b.y - a.y) * g + (d.y - a.y) * 0.55); c.lineTo(a.x + (b.x - a.x) * g + (d.x - a.x) * 0.85, a.y + (b.y - a.y) * g + (d.y - a.y) * 0.85); c.lineTo(a.x + (b.x - a.x) * f + (d.x - a.x) * 0.85, a.y + (b.y - a.y) * f + (d.y - a.y) * 0.85); c.closePath(); c.fill(); } }
    lightsFace(c, t, name, pts, 0.28); });
}
// свет фар не проходит сквозь кузова: поверх вырезов в темноте снова закрашиваем силуэты машин
function hullShadow(d, X, s, yaw, len, wid, hgt, a) {
  const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)], pts = [];
  for (const fx of [-1, 1]) for (const rx of [-1, 1]) for (const z of [0.25, hgt]) { const p = tiltProj(X + fw[0] * fx * len / 2 + rt[0] * rx * wid / 2, s + fw[1] * fx * len / 2 + rt[1] * rx * wid / 2, z); if (!p) return; pts.push([p.x / 2, p.y / 2]); }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, a2, b) => (a2[0] - o[0]) * (b[1] - o[1]) - (a2[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hull = lo.slice(0, -1).concat(up.slice(0, -1)); d.fillStyle = `rgba(3,6,18,${a})`; d.beginPath(); hull.forEach((p, i) => i ? d.lineTo(p[0], p[1]) : d.moveTo(p[0], p[1])); d.closePath(); d.fill();
}

// тень от машины в свете фар: выпуклая оболочка углов кузова и их продолжений от источника света
function hull2(pts) { pts = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1)); }
function shadowWorld(src, corners, far) { const pts = []; for (const c of corners) { const dx = c[0] - src[0], dy = c[1] - src[1], l = Math.hypot(dx, dy) || 1; pts.push(c, [c[0] + dx / l * far, c[1] + dy / l * far]); } return hull2(pts); }
const boxCorners = (X, s, yaw, len, wid) => { const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)], o = []; for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) o.push([X + fw[0] * a * len / 2 + rt[0] * b * wid / 2, s + fw[1] * a * len / 2 + rt[1] * b * wid / 2]); return o; };
function tiltNight(c, W, H, L) {
  const a = (1 - L) * 0.62; if (a < 0.03) return;
  if (!tDark3) tDark3 = document.createElement('canvas');
  const w = Math.ceil(W / 2), h = Math.ceil(H / 2); if (tDark3.width !== w || tDark3.height !== h) { tDark3.width = w; tDark3.height = h; }
  const d = tDark3.getContext('2d'); d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h); d.fillStyle = `rgba(3,6,18,${a})`; d.fillRect(0, 0, w, h);
  d.globalCompositeOperation = 'destination-out';
  // световой конус: четыре точки на земле, градиент от фар вдаль
  // все кузова — препятствия для света
  const bodies = [{ id: 'me', X: LAT.X, s: car.x, yaw: LAT.psi, len: 4.84, wid: 1.95 }].concat(tScreen.map(q => ({ id: q.t, X: q.X, s: q.t.s, yaw: q.yaw, len: q.t.len, wid: q.t.wid })));
  const beamCut = (X, s, yaw, len, near, far, alpha, halfOnly, self) => {
    const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)];
    const G = (fx, rx) => tiltProj(X + fw[0] * fx + rt[0] * rx, s + fw[1] * fx + rt[1] * rx, 0);
    const p1 = G(near, -0.7), p2 = G(near, halfOnly ? 0 : 0.7), p3 = G(near + far, halfOnly ? 0.1 * far : 0.45 * far), p4 = G(near + far, -0.45 * far);
    const c0 = G(near, 0), c1 = G(near + far * 0.9, 0); if (![p1, p2, p3, p4, c0, c1].every(Boolean)) return;
    const g = d.createLinearGradient(c0.x / 2, c0.y / 2, c1.x / 2, c1.y / 2); g.addColorStop(0, `rgba(0,0,0,${alpha})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.globalCompositeOperation = 'destination-out'; d.fillStyle = g; d.beginPath(); [p1, p2, p3, p4].forEach(p => d.lineTo(p.x / 2, p.y / 2)); d.closePath(); d.fill();
    // машины в конусе отбрасывают тень: свет дальше них не идёт
    const src = [X + fw[0] * near, s + fw[1] * near];
    const occ = bodies.filter(b => b.id !== self && Math.hypot(b.X - src[0], b.s - src[1]) < near + far && ((b.X - src[0]) * fw[0] + (b.s - src[1]) * fw[1]) > 0);
    if (!occ.length) return;
    d.save(); d.beginPath(); [p1, p2, p3, p4].forEach(p => d.lineTo(p.x / 2, p.y / 2)); d.closePath(); d.clip();
    // тень темнеет ровно настолько, насколько здесь светила фара: тот же градиент, без резких прямоугольников
    const gs = d.createLinearGradient(c0.x / 2, c0.y / 2, c1.x / 2, c1.y / 2); gs.addColorStop(0, `rgba(3,6,18,${a * alpha})`); gs.addColorStop(1, 'rgba(3,6,18,0)');
    d.globalCompositeOperation = 'source-over'; d.fillStyle = gs;
    for (const b of occ) { const poly = shadowWorld(src, boxCorners(b.X, b.s, b.yaw, b.len, b.wid), far + 10).map(([x, y]) => tiltProj(x, y, 0)); if (poly.some(p => !p)) continue;
      d.beginPath(); poly.forEach((p, i) => i ? d.lineTo(p.x / 2, p.y / 2) : d.moveTo(p.x / 2, p.y / 2)); d.closePath(); d.fill(); }
    d.restore();
  };
  if (GAME.lightsF > 0) beamCut(LAT.X, car.x, LAT.psi, 4.84, 2.4, 30, GAME.lightsF / 2, GAME.lightsF === 1, 'me');
  for (const q of tScreen) beamCut(q.X, q.t.s, q.yaw, q.t.len, q.t.len / 2, 16, 0.9, false, q.t);
  d.globalCompositeOperation = 'destination-out';
  for (const o of TRACK.objects) { if (o.t !== 'lamp') continue; const q = tiltProj(objX(o) - Math.sign(o.d) * 1.4, o.s, 0); if (!q || q.y < -50 || q.y > H + 50) continue;
    const gl = d.createRadialGradient(q.x / 2, q.y / 2, 0, q.x / 2, q.y / 2, 6 * q.k / 2); gl.addColorStop(0, 'rgba(0,0,0,.75)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = gl; d.fillRect(q.x / 2 - 3 * q.k, q.y / 2 - 3 * q.k, 6 * q.k, 6 * q.k); }
  const me = tiltProj(LAT.X, car.x, 0.5); if (me) { const g2 = d.createRadialGradient(me.x / 2, me.y / 2, 0, me.x / 2, me.y / 2, 3.5 * me.k / 2); g2.addColorStop(0, 'rgba(0,0,0,.6)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = g2; d.fillRect(0, 0, w, h); }
  d.globalCompositeOperation = 'source-over';
  hullShadow(d, LAT.X, car.x, LAT.psi, 4.84, 1.95, 1.62, a * 0.9);
  for (const q of tScreen) hullShadow(d, q.X, q.t.s, q.yaw, q.t.len, q.t.wid, tHeight(q.t), a * 0.9);
  c.drawImage(tDark3, 0, 0, W, H);
  // свечение фар и фонарей
  c.save(); c.globalCompositeOperation = 'lighter';
  const glow = (X, s, z, r, col) => { const p = tiltProj(X, s, z); if (!p) return; const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * p.k); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(p.x - r * p.k, p.y - r * p.k, 2 * r * p.k, 2 * r * p.k); };
  const lights = (X, s, yaw, len, wid, nF, nR, braking) => { const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)];
    // фару видно, только если её грань смотрит на камеру: сзади свои передние фары не светят сквозь капот
    const faceOn = (k) => fw[0] * k * (TCAM.camX - (X + fw[0] * k * len / 2)) + fw[1] * k * (TCAM.camS - (s + fw[1] * k * len / 2)) > 0;
    if (!faceOn(1)) nF = 0; if (!faceOn(-1)) nR = 0;
    [-1, 1].slice(0, nF).forEach(sd => glow(X + fw[0] * len / 2 + rt[0] * sd * wid * 0.34, s + fw[1] * len / 2 + rt[1] * sd * wid * 0.34, 0.75, 0.7, `rgba(255,248,225,${a})`));
    [-1, 1].slice(0, nR).forEach(sd => glow(X - fw[0] * len / 2 + rt[0] * sd * wid * 0.34, s - fw[1] * len / 2 + rt[1] * sd * wid * 0.34, 0.9, braking ? 0.8 : 0.4, `rgba(255,30,20,${a})`)); };
  lights(LAT.X, car.x, LAT.psi, 4.84, 1.9, GAME.lightsF, GAME.lightsR, INP.brake);
  for (const q of tScreen) lights(q.X, q.t.s, q.yaw, q.t.len, q.t.wid, 2, 2, q.t.braking);
  c.restore();
}
