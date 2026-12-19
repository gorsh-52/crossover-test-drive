// ===== Вид сверху =====
// Продольное движение: та же физика по дистанции s (car.x), холмы скрыты. Поперёк: смещение X и курс psi.
// ширина дороги: на асфальте по две полосы в каждую сторону, на грунте и в грязи по одной, переход 40 м
const LANE = 3.7;   // полоса 3,7 м (было 3,5): дороги были узкими
const halfTarget = (s) => { let b = baseSurf(s); if (b === 'water') { const f = FORDS.find(q => s >= q.from - 0.5 && s <= q.to + 0.5); if (f) b = baseSurf(f.from - 1); } return (b === 'asphalt' || b === 'ice') ? 2 * LANE : LANE + 0.9; };   // грунтовка 9,2 м на две встречные машины (было 7,6)
// ширина дороги: таблица по метрам, сглаженная дважды окном ±20 м — плавный переход без ступенек; пересчёт при новой трассе
const HALF = { key: null, a: null, off: 60 };
function buildHalf() { const n = TRACK_LEN + 480, raw = new Float32Array(n); for (let i = 0; i < n; i++) raw[i] = halfTarget(i - HALF.off);
  const box = (src) => { const out = new Float32Array(n), pre = new Float64Array(n + 1); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + src[i];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 20), b = Math.min(n, i + 21); out[i] = (pre[b] - pre[a]) / (b - a); } return out; };
  HALF.a = box(box(raw)); HALF.key = LAYOUT; }
const halfAt = (s) => { if (HALF.key !== LAYOUT) buildHalf(); const f = clamp(s + HALF.off, 0, HALF.a.length - 1.001), i = Math.floor(f), k = f - i; return HALF.a[i] * (1 - k) + HALF.a[i + 1] * k; };
const treeAt = (s) => halfAt(s) + 7.4;
// центр полосы: lane 0 — у осевой, lane 1 — крайняя правая; на сужении крайняя сливается с первой
const laneX = (s, dir, lane) => cx(s) + dir * Math.min(LANE / 2 + lane * LANE, halfAt(s) - LANE / 2);
// изгибы дороги от зерна трассы; в посёлках дорога прямее
const cx = (s) => { const k = sstep((s - 60) / 200) * mix(1, 0.4, 1 - flatK(s) ** 0.5 * 0 + (1 - flatK(s))), C = TRACK.curve || [16, 150, 0, 7, 57, 1]; return k * (C[0] * Math.sin(s / C[1] + C[2]) + C[3] * Math.sin(s / C[4] + C[5])); };
const LAT = { X: 0, psi: 0, steer: 0 };
const offRoad = () => Math.abs(LAT.X - cx(car.x)) > halfAt(car.x);
// за краем асфальта: 2 м щебня, дальше трава или снег — сцепление падает постепенно
const ENVT = { ground, slope, water: waterDepth, surface: (x) => { const d = Math.abs(LAT.X - cx(car.x)) - halfAt(car.x); if (d <= 0) return surfaceAt(x); if (d < 2.2) return seasonAt(x) >= 1.6 ? 'packed' : 'gravel'; return seasonAt(x) >= 1.6 ? 'packed' : 'mud'; } };
const TOP_GRASS = ['#6f7a3a', '#6a5f3c', '#d5dde2', '#eef3f6'];
const SURF_TOP = { asphalt: '#4a4d52', wet: '#2e3236', gravel: '#9a8461', mud: '#5d4329', deep: '#3f2b18', packed: '#dce3e8', deepsnow: '#f2f6f9', ice: '#b9d4e4', water: '#3d6f9e' };
const hexT = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixT = (a, b, t) => { const A = hexT(a), B = hexT(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
const seasT = (arr, s) => { const i = Math.min(arr.length - 2, Math.floor(s)); return mixT(arr[i], arr[i + 1], clamp(s - i, 0, 1)); };
let tLeaves = [], tSpray = [], tFlakes = [], tDrops = [];

let traffic = [], offSaid = false, ppmS = 0, tScreen = [];
const TCOL = ['#d8d8d4', '#20242a', '#8d1d22', '#2c4f86', '#7c8289', '#4d5a3e', '#c9b27a', '#e6e6e0', '#b8bcc0', '#5a2a1e', '#1f4f5a', '#e2a22a'];
const TRAILER = ['#e8e8e4', '#c9ccd0', '#2c5aa0', '#a8262a', '#2f5f3a', '#d8c08a'];
// типы: длина, ширина, множитель скорости, доля в потоке
// легковые — в одном классе с нашей машиной (4,68 × 1,9 м): лоупольные кузова выглядят крупнее настоящих, поэтому берём чуть меньше
const TTYPES = [['sedan', 4.5, 1.78, 1, 0.26], ['hatch', 4.1, 1.74, 1, 0.17], ['suv', 4.6, 1.84, 1, 0.17], ['pickup', 5.0, 1.86, 0.95, 0.08],
  ['van', 5.2, 2.0, 0.9, 0.1], ['minibus', 6.2, 2.1, 0.85, 0.06], ['bus', 12, 2.55, 0.78, 0.05], ['truck', 14, 2.55, 0.72, 0.11]];
// массы, кг: от этого зависит, кто куда отлетит
const TMASS = { sedan: 1400, hatch: 1200, suv: 2000, pickup: 2200, van: 2400, minibus: 3200, bus: 12000, truck: 18000 };
const trafficOk = (s) => { const b = baseSurf(s); return b === 'asphalt' || b === 'ice'; };
const laneXc = (s, dir, lp) => cx(s) + dir * Math.min(LANE / 2 + lp * LANE, halfAt(s) - LANE / 2);
function pickType() { let r = Math.random(); for (const t of TTYPES) { if ((r -= t[4]) <= 0) return t; } return TTYPES[0]; }
function spawnTraffic() {
  const stT = settlementAt(car.x + 100), cap = Math.round((3 + 9 * clamp(car.x / TRACK_LEN, 0, 1) + (stT && stT.type === 'town' ? 4 : 0)) * DIFFK.traffic);
  for (let tries = 0; tries < 8 && traffic.length < cap; tries++) {
    const dir = Math.random() < 0.5 ? -1 : 1, s = car.x + (dir < 0 ? 200 + Math.random() * 180 : 200 + Math.random() * 180);   // за краем видимости (180 м), чтобы машины не появлялись в кадре
    if (s > TRACK_LEN - 40 || !trafficOk(s)) continue;
    const [kind, len, wid, vk] = pickType(), heavy = kind === 'bus' || kind === 'truck', wide = halfAt(s) > LANE * 1.6;
    const lane = wide && (heavy || Math.random() < 0.5) ? 1 : 0;
    if (traffic.some(t => t.dir === dir && Math.abs(tPos(t) - laneXc(s, dir, lane)) < (t.wid + wid) / 2 + 0.3 && Math.abs(t.s - s) < (t.len + len) / 2 + 22)) continue;
    const v = (lane === 0 ? 15 + Math.random() * 5 : 10.5 + Math.random() * 4) * vk;
    traffic.push({ s, dir, lane, home: lane, lp: lane, lpv: 0, v, vNow: v, kind, len, wid, col: TCOL[Math.floor(Math.random() * TCOL.length)], col2: TRAILER[Math.floor(Math.random() * TRAILER.length)],
      opt: Math.random(), crashed: false, braking: false, blink: 0, m: TMASS[kind], xOff: 0, yawOff: 0, vX: 0, vS: 0, wT: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 } });
  }
}
const tPos = (t) => laneXc(t.s, t.dir, t.lp) + (t.xOff || 0);
const tYaw = (t) => Math.atan((cx(t.s + 1) - cx(t.s - 1)) / 2) + (t.police ? 0 : t.dir * Math.atan(clamp(t.latV || 0, -3, 3) / Math.max(1.5, t.vNow || 0))) + (t.dir < 0 ? Math.PI : 0) + (t.yawOff || 0);   // кузов смотрит туда, куда едет: у встречных раньше поворачивался в обратную сторону
// пересечение двух повёрнутых прямоугольников (курс от оси s, hl — полудлина, hw — полуширина): глубина, нормаль от B к A, точка контакта
function boxHit(ax, as, aa, ahl, ahw, bx, bs, ba, bhl, bhw) {
  const corners = (x, s, a, hl, hw) => { const fx = Math.sin(a), fs = Math.cos(a), rx = fs, rs = -fx; return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [x + fx * hl * i + rx * hw * j, s + fs * hl * i + rs * hw * j]); };
  const A = corners(ax, as, aa, ahl, ahw), Bc = corners(bx, bs, ba, bhl, bhw);
  let depth = 1e9, nx = 0, ns = 0;
  for (const g of [aa, aa + Math.PI / 2, ba, ba + Math.PI / 2]) { const ux = Math.sin(g), us = Math.cos(g); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const p of A) { const d = p[0] * ux + p[1] * us; a0 = Math.min(a0, d); a1 = Math.max(a1, d); } for (const p of Bc) { const d = p[0] * ux + p[1] * us; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    const o = Math.min(a1, b1) - Math.max(a0, b0); if (o <= 0) return null;
    if (o < depth) { depth = o; const sg = (ax - bx) * ux + (as - bs) * us >= 0 ? 1 : -1; nx = ux * sg; ns = us * sg; } }
  // точка контакта: самый глубокий угол одного прямоугольника внутри другого
  const inside = (p, x, s, a, hl, hw) => { const fx = Math.sin(a), fs = Math.cos(a), dx = p[0] - x, ds = p[1] - s; return Math.abs(dx * fx + ds * fs) <= hl + 1e-3 && Math.abs(dx * fs - ds * fx) <= hw + 1e-3; };
  const cand = A.filter(p => inside(p, bx, bs, ba, bhl, bhw)).concat(Bc.filter(p => inside(p, ax, as, aa, ahl, ahw)));
  let px, ps; if (cand.length) { px = cand.reduce((u, p) => u + p[0], 0) / cand.length; ps = cand.reduce((u, p) => u + p[1], 0) / cand.length; } else { px = (ax + bx) / 2; ps = (as + bs) / 2; }
  return { depth, nx, ns, px, ps };
}
function trafficCircles(t) {
  const X = tPos(t), ang = tYaw(t), ex = Math.sin(ang), ey = Math.cos(ang), r = t.wid / 2, n = Math.max(2, Math.ceil((t.len - 2 * r) / (0.5 * r)) + 1);   // круги через полрадиуса: борт прямой с точностью 4 см (через 2,2 м между кругами оставались ямы по 0,4 м — машины влезали друг в друга бортами)
  const out = []; for (let i = 0; i < n; i++) { const k = -t.len / 2 + r + (t.len - 2 * r) * i / (n - 1); out.push([X + ex * k, t.s + ey * k, r]); } return { X, out };
}
function setRev(on) { if (!!car.rev === on) return; car.rev = on; GAME.revHold = 0; if (on) car.gear = 0; say(on ? 'Задний ход' : 'Вперёд', 0.8); const b = document.querySelector('[data-act=rev]'); if (b) b.classList.toggle('awd', on); }
TAP.rev = () => { if (GAME.running && !GAME.done && Math.abs(car.vx) < 2) setRev(!car.rev); else if (GAME.running) say('Задний ход — на скорости до 7 км/ч', 1); };
function stepTraffic(dt) {
  spawnTraffic();
  for (const t of traffic) if (t.crashed) {
    // после удара: скольжение с трением 7 м/с², вращение гаснет
    const sp = Math.hypot(t.vX, t.vS), dec = Math.min(sp, 7 * dt); if (sp > 0) { t.vX -= t.vX / sp * dec; t.vS -= t.vS / sp * dec; }
    t.s += t.vS * dt; t.xOff += t.vX * dt; t.yawOff += t.wT * dt; t.wT *= Math.pow(0.15, dt);
    if (!t.police) { t.stopT = Math.hypot(t.vX, t.vS) < 0.6 ? (t.stopT || 0) + dt : 0; if (t.stopT > 2.5) { t.crashed = false; t.vNow = 0; t.stopT = 0; t.yawOff = Math.atan2(Math.sin(t.yawOff), Math.cos(t.yawOff)); } }   // разбитая постояла и выруливает, а не стоит поперёк дороги до конца заезда
  }
  const lpE = (o) => clamp(o.lp + (o.xOff || 0) * o.dir / LANE, -0.6, 1.6);
  // продольное движение — модель IDM: желаемая скорость, дистанция s0 + v·T и плавное торможение за передней машиной;
  // раньше машина подстраивала только скорость и подъезжала вплотную, а на сужении вливалась в занятую полосу
  const IDM = { a: 1.6, b: 3.0, s0: 2.5, T: 1.25 }, idm = (v, v0, gap, dv) => { const ss = IDM.s0 + Math.max(0, v * IDM.T + v * dv / (2 * Math.sqrt(IDM.a * IDM.b))); return IDM.a * (1 - Math.pow(v / Math.max(0.5, v0), 4) - Math.pow(ss / Math.max(0.3, gap), 2)); };
  const gapOf = (t, o) => (o.s - t.s) * t.dir - (o.len + t.len) / 2;
  // «в полосе» — по реальному положению кузова: на сужении обе полосы сходятся в одну, и номер полосы ничего не значит
  const inLane = (o, lp, w = 0.62, t = null) => t ? Math.abs(tPos(o) - (laneXc(o.s, t.dir, lp) + (t.xOff || 0))) < (o.wid + t.wid) / 2 + 0.3 : Math.abs(lpE(o) - lp) < w;
  const leaderIn = (t, lp) => { let best = null, g = 1e9; for (const o of traffic) { if (o === t || (o.dir !== t.dir && !o.crashed && !o.police)) continue; if (!inLane(o, lp, 0, t)) continue; const gp = gapOf(t, o); if (gp > -0.5 && gp < g) { g = gp; best = o; } } return best ? { o: best, gap: g } : null; };
  const followerIn = (t, lp) => { let best = null, g = 1e9; for (const o of traffic) { if (o === t || o.dir !== t.dir || o.crashed || o.police || !inLane(o, lp, 0, t)) continue; const gp = -gapOf(t, o) - (o.len + t.len); if ((o.s - t.s) * t.dir < 0 && gp > -1 && gp < g) { g = gp; best = o; } } return best ? { o: best, gap: g } : null; };
  for (const t of traffic) {
    if (t.crashed || t.police) continue;
    const rel0 = tPos(t) - cx(t.s);   // положение относительно центра дороги в начале кадра
    // игрок как препятствие: попутные держат дистанцию, встречные тормозят, если мы на их полосе
    const myOff = (LAT.X - cx(car.x)) * t.dir, myLp = clamp((myOff - LANE / 2) / LANE, -1, 1), gapMe = (car.x - t.s) * t.dir - (4.84 + t.len) / 2;
    const meAhead = myOff > -0.8 && Math.abs(myLp - lpE(t)) < 0.75 && gapMe > -1 && gapMe < 10 + t.vNow * (t.dir > 0 ? 1.2 : 2.2);
    const sfT = surfaceAt(t.s + t.dir * 25), v0 = sfT === 'water' || nearFord(t.s + t.dir * 15, 3) ? 3 : t.v * clamp(SURF[sfT].mu + 0.1, 0.35, 1);
    // ведущие: в своей полосе и, пока идёт перестроение, в той, куда перестраиваемся
    let acc = idm(t.vNow, v0, 1e9, 0);
    for (const lp of t.lp === t.lane ? [t.lane] : [t.lane, Math.round(t.lp)]) { const L = leaderIn(t, lp); if (L) acc = Math.min(acc, idm(t.vNow, v0, L.gap, t.vNow - (L.o.crashed ? 0 : L.o.vNow))); }
    if (meAhead && t.dir > 0) acc = Math.min(acc, idm(t.vNow, v0, Math.max(0.3, gapMe), t.vNow - Math.max(0, car.vx)));
    // встречная, остановившаяся из-за нас, ждёт, пока не освободим полосу: без запаса она подползает и снова встаёт
    t.waitMe = t.dir < 0 && (meAhead || (t.waitMe && myOff > -0.8 && Math.abs(myLp - lpE(t)) < 0.9 && gapMe > -1 && gapMe < 18 + t.vNow * 2.2));
    if (t.waitMe) acc = Math.min(acc, idm(t.vNow, v0, Math.max(0.3, gapMe - 4), t.vNow));
    // встречная видит нас в своей полосе: сигналит и ещё на ходу уходит к своей обочине (с поворотом кузова), одновременно тормозит
    const threat = t.dir < 0 && myOff > -0.8 && Math.abs(myLp - lpE(t)) < 0.9 && gapMe > -1 && gapMe < 15 + t.vNow * 3;
    if (threat && !t.honked && gapMe < 10 + t.vNow * 2.5 && Math.abs(t.s - car.x) < 120) { t.honked = true; if (AUDIO.horn) AUDIO.horn(Math.min(1, 40 / Math.max(10, Math.abs(t.s - car.x)))); }
    if (!threat && gapMe > 40) t.honked = false;
    t.yieldT = threat || t.waitMe ? (t.yieldT || 0) + dt : Math.max(0, (t.yieldT || 0) - dt);
    if (t.yieldT > 0.15) { const laneOff = Math.abs(laneXc(t.s, t.dir, t.lp) - cx(t.s)), maxShift = Math.max(0, halfAt(t.s) + 1.0 - t.wid / 2 - laneOff); t.xOff = Math.max(t.xOff - Math.min(1.4, 0.3 * t.vNow) * dt, -maxShift); }   // вбок только на ходу, не быстрее руля
    const wideHere = halfAt(t.s) > LANE * 1.6 && halfAt(t.s + t.dir * 45) > LANE * 1.6;
    // перестроение только в свободный промежуток: перед новой полосой хватает места, машине сзади не придётся тормозить сильнее 2 м/с²
    const safeTo = (lp) => { const L = leaderIn(t, lp), F = followerIn(t, lp); if (L && L.gap < IDM.s0 + t.vNow * 0.9) return false; if (F && (F.gap < IDM.s0 + F.o.vNow * 0.6 || idm(F.o.vNow, F.o.v, F.gap, F.o.vNow - t.vNow) < -2)) return false;
      return !(Math.abs(myLp - lp) < 0.75 && Math.abs(gapMe) < 12 + t.vNow); };
    // обгон: впереди медленнее, соседняя полоса свободна
    const Lown = leaderIn(t, t.lane);
    if (t.lp === t.lane && wideHere && (t.changeCd || 0) <= 0 && ((Lown && Lown.gap < 30 && Lown.o.vNow < t.v - 2) || (meAhead && t.dir > 0 && car.vx < t.v - 2))) {
      const other = 1 - t.lane; if (safeTo(other)) { t.lane = other; t.blink = other > t.lp ? 1 : -1; t.changeCd = 6; } }
    // возврат в правую полосу после обгона
    if (t.lp === t.lane && t.lane === 0 && wideHere && (t.changeCd || 0) <= 0 && t.lane !== (t.home || 0) && safeTo(1)) { t.lane = 1; t.blink = 1; t.changeCd = 6; }
    t.changeCd = Math.max(0, (t.changeCd || 0) - dt);
    // на сужении крайняя полоса вливается в левую, когда там есть место; до этого машина тормозит перед концом полосы
    if (t.lane === 1 && halfAt(t.s + t.dir * 30) < LANE * 1.6) { if (safeTo(0)) { t.lane = 0; t.blink = -1; } else { let end = 30; while (end > 0 && halfAt(t.s + t.dir * (end - 2)) < LANE * 1.6) end -= 2; acc = Math.min(acc, idm(t.vNow, v0, Math.max(0.3, end - t.len / 2), t.vNow)); t.blink = -1; } }
    // плавное перестроение: боковая скорость разгоняется и гасится, кузов поворачивается по ходу (раньше сдвиг был линейным)
    // боковое движение ограничено рулём: не быстрее 0,18 × скорость (колёса ~10°), стоя вбок не едет (баг 18.12: «просто сдвигается из полосы в полосу»)
    const latMax = Math.min(t.len > 8 ? 0.9 : 1.6, (t.len > 8 ? 0.08 : 0.18) * t.vNow) / LANE,   /* фура и автобус перестраиваются положе: кузов 12–14 м под 12° заносил зад на полторы метра в соседнюю полосу */ X0 = tPos(t), dl = t.lane - t.lp, want = Math.sign(dl) * Math.min(latMax, Math.sqrt(2 * 0.35 * Math.abs(dl)));
    t.lpv = (t.lpv || 0) + clamp(want - (t.lpv || 0), -0.6 * dt, 0.6 * dt); if (Math.abs(t.lpv) > latMax) t.lpv = Math.sign(t.lpv) * latMax; t.lp += t.lpv * dt;
    if (Math.abs(t.lane - t.lp) < 0.01 && Math.abs(t.lpv) < 0.05) { t.lp = t.lane; t.lpv = 0; t.blink = 0; }
    t.braking = acc < -0.8; t.vNow = Math.max(0, t.vNow + clamp(acc, -9, IDM.a) * dt);
    t.s += t.dir * t.vNow * dt;
    if ((t.yawOff || t.xOff) && !(t.yieldT > 0)) { t.yawOff *= Math.pow(0.3, dt); t.xOff -= clamp(t.xOff * 0.8, -0.25 * t.vNow, 0.25 * t.vNow) * dt; if (Math.abs(t.yawOff) < 0.01 && Math.abs(t.xOff) < 0.05) t.yawOff = t.xOff = 0; }   // после аварии возвращается в полосу на ходу
    t.latV = (tPos(t) - cx(t.s) - rel0) / dt;   // боковая скорость относительно дороги — по ней поворачивается кузов
  }
  // последняя страховка: кузова попутных машин не перекрываются, задняя встаёт за передней
  for (const t of traffic) { if (t.crashed || t.police) continue; for (const o of traffic) { if (o === t || o.dir !== t.dir || o.police || Math.abs(tPos(o) - tPos(t)) > (o.wid + t.wid) / 2 - 0.1) continue;
    const gp = gapOf(t, o); if ((o.s - t.s) * t.dir >= 0 && gp < 0.4) { t.s = o.s - t.dir * ((o.len + t.len) / 2 + 0.4); t.vNow = Math.min(t.vNow, o.crashed ? 0 : o.vNow); } } }
  stepPoliceTop(dt);
  traffic = traffic.filter(t => (t.police && GAME.police.state === 'chase') || (t.s > car.x - 70 && t.s < car.x + 420));
  // столкновения: окружности по длине; удар — обмен импульсом с учётом масс, закрутка от точки удара
  const M_ME = CAR.m, I_ME = 3000, e = 0.15;
  const hx = Math.sin(LAT.psi), hy = Math.cos(LAT.psi);
  GAME.hitCd = Math.max(0, (GAME.hitCd || 0) - dt);
  for (const t of traffic) {
    const tx = tPos(t); if (Math.abs(t.s - car.x) > t.len / 2 + 3.5 || Math.abs(tx - LAT.X) > t.len / 2 + 3.5) continue;
    // столкновение прямоугольников (SAT): у кругов скруглённые углы, и угол машины влезал в угол соседней на полметра (стенд проездов 18.12)
    const B = boxHit(LAT.X, car.x, LAT.psi, BOX_HL, BOX_HW, tx, t.s, tYaw(t), t.len / 2, t.wid / 2);
    if (!B) continue;
    const depth = B.depth, hit = [B.px, B.ps], hp = hit; let nx = B.nx, ns = B.ns;
    const vMe = [car.vx * hx + (LAT.vy || 0) * hy, car.vx * hy - (LAT.vy || 0) * hx];
    const vTh = t.crashed ? [t.vX, t.vS] : [0, t.dir * t.vNow];
    const vn = (vMe[0] - vTh[0]) * nx + (vMe[1] - vTh[1]) * ns, m2 = t.m;
    // раздвигаем по массам
    const kMe = t.police && !t.crashed ? 0.3 : m2 / (M_ME + m2); LAT.X += nx * depth * kMe;   /* полицию при касании раздвигаем сильнее, нас меньше — без дёрганья */ car.x += ns * depth * kMe; t.xOff -= nx * depth * (1 - kMe); t.s -= ns * depth * (1 - kMe);
    if (vn >= -0.3) continue;
    if (!t.police && !t.crashed && vn > -2.5) { car.vx = Math.max(0, car.vx - Math.max(0, (vMe[0] * hx + vMe[1] * hy) * Math.max(0, -(nx * hx + ns * hy)))); continue; }   // упёрлись на шаге: машина не пускает, но это не авария; её скорость не трогаем, иначе мы тормозим попутную, упираясь ей в зад
    const pol = t.police && !t.crashed, J = -(1 + (pol ? 0.1 : e)) * vn / (1 / M_ME + 1 / m2) * (pol ? 0.9 : 1), dvMe = J / M_ME, dvTh = J / m2;
    const nvMe = [vMe[0] + dvMe * nx, vMe[1] + dvMe * ns];
    { const v0 = car.vx, vy0 = LAT.vy || 0; car.vx = Math.max(0, nvMe[0] * hx + nvMe[1] * hy); car.vx = Math.min(car.vx, v0 + (t.police ? 0.6 : 2.5));   // удар полиции (и разбитой тоже) не разгоняет нас, чужая машина — чуть-чуть
      if (v0 > 0.5) { const k = clamp(car.vx / v0, 0, 1.5); car.wF *= k; car.wR *= k; } LAT.vy = nvMe[0] * hy - nvMe[1] * hx; if (pol) LAT.vy = vy0 + clamp(LAT.vy - vy0, -3, 3); }
    // закрутка: момент от точки удара (по часовой — плюс)
    const cpX = (hp[0] + hit[0]) / 2 - LAT.X, cpS = (hp[1] + hit[1]) / 2 - car.x;
    LAT.r = clamp((LAT.r || 0) - (cpX * ns - cpS * nx) * J / I_ME * (pol ? 0.22 : 0.3), -1.8, 1.8);
    if (t.police && !t.broken && GAME.police.state !== 'chase' && dvMe > 0.8) { Object.assign(GAME.police, { state: 'chase', t: 0 }); t.wait = 0.5; GAME.viol = (GAME.viol || 0) + 1; say('Удар по полиции: погоня!', 2); }
    // лёгкое касание или полиция сама толкает нас (PIT) — уступает боком и продолжает; заметный удар от нас (больше 6 км/ч) — её несёт и крутит, потом снова в погоню
    const usHit = Math.abs(vMe[0] * nx + vMe[1] * ns) > Math.abs(vTh[0] * nx + vTh[1] * ns);
    if (t.police && !t.crashed && (dvTh < 1.8 || !usHit) && dvTh < 7) {
      t.pv -= dvTh * nx; t.vNow = Math.max(0, t.vNow - dvTh * ns); if (t.pit > 0 && t.side) { LAT.r = clamp((LAT.r || 0) + t.side * 0.55 * Math.min(1, car.vx / 20), -1.8, 1.8); LAT.vy = (LAT.vy || 0) - t.side * 0.7; say('Полиция толкает!', 1); GAME.pitN = (GAME.pitN || 0) + 1; } t.pit = -2.5; }
    else { if (!t.crashed) { t.crashed = true; t.vX = vTh[0]; t.vS = vTh[1]; }
    t.vX -= dvTh * nx; t.vS -= dvTh * ns; }
    const It = m2 * (t.len * t.len + t.wid * t.wid) / 12, tcX = (hp[0] + hit[0]) / 2 - tx, tcS = (hp[1] + hit[1]) / 2 - t.s;
    t.wT = clamp(t.wT - (tcX * -ns - tcS * -nx) * J / It * 0.8, -3, 3);
    // зоны по точке удара: у нас и у трафика
    const fwd = cpS * hy + cpX * hx, lat = cpX * hy - cpS * hx;
    const zone = fwd > 1.2 ? 'front' : fwd < -1.2 ? 'rear' : (lat > 0 ? 'right' : 'left');
    const ty = tYaw(t), tfx = Math.sin(ty), tfs = Math.cos(ty), tf = tcS * tfs + tcX * tfx, tl = tcX * tfs - tcS * tfx;
    const tz = tf > t.len / 2 - 1.2 ? 'front' : tf < -t.len / 2 + 1.2 ? 'rear' : (tl > 0 ? 'right' : 'left');
    t.dmg[tz] = Math.min(1, t.dmg[tz] + Math.max(0, dvTh - 1) * 0.09);
    if (dvMe > 1.5 && -vn > 2.5) {   // касание со скоростью сближения до 9 км/ч — не авария (FR-50): без урона, звука удара и полиции
      AUDIO.crash(Math.min(1, dvMe / 14));
      if (!t.police && !t.reported && dvMe > 3) { t.reported = true; policeSaw('ДТП'); }   // ДТП полиция видит один раз на машину и только настоящее
      // удар засчитываем один раз за касание; если въехали в нас (разбитая полиция, занесённая машина), урон ограничен — не тотал от чужой ошибки
      const meN = Math.abs(vMe[0] * nx + vMe[1] * ns), thN = Math.abs(vTh[0] * nx + vTh[1] * ns);
      // урон растёт со скоростью удара; потолок 18% — только когда в нас въехали, а мы почти стояли или отъезжали (раньше срезал и лобовые)
      let hitD = (dvMe - 1.5) * 0.05; if (thN > meN && meN < 3) hitD = Math.min(hitD, t.police ? 0.12 : 0.18);
      // удар передом или задом: урон растёт со скоростью сближения вдоль машины (жалоба 18.12: лобовое на скорости давало мало), итог с общим множителем 0,7: 30+30 км/ч ≈ 28%, 60+60 — машина разбита
      if ((zone === 'front' || zone === 'rear') && !t.police) { const vL = Math.abs((vMe[0] - vTh[0]) * hx + (vMe[1] - vTh[1]) * hy); if (vL > 2.5) hitD = Math.max(hitD, 0.014 * vL + 0.0006 * vL * vL); }
      // полиция: касание бортами на равных скоростях — царапина; за погоню от полиции не больше 30% урона
      if (t.police) { hitD = Math.min(hitD, 0.01 + Math.max(0, -vn - 5) * 0.02); const left = 0.3 - (GAME.polDmg || 0); hitD = Math.max(0, Math.min(hitD, left)); GAME.polDmg = (GAME.polDmg || 0) + hitD; }
      const fresh = !t.lastHit || GAME.t - t.lastHit > 1.5 || dvMe > 4; t.lastHit = GAME.t;   // одна машина — один урон за касание
      if (GAME.hitCd <= 0 && fresh) addDamage(hitD, t.dir < 0 && vn < -12 && meN >= thN ? 'Лобовое столкновение' : thN > meN ? 'В нас врезались' : 'Столкновение', zone, { X: LAT.X + cpX, s: car.x + cpS });
      GAME.hitCd = 0.25;
      if (typeof spawnDebris === 'function') spawnDebris(Math.min(0.4, dvTh * 0.03), 'front', { X: tx + tcX, s: t.s + tcS }, t.kind === 'truck' ? t.col2 : t.col);
    }
  }
  // полиция задевает трафик: ошибка ИИ или мы её вытолкнули
  for (const a of traffic) { if (!a.police || a.crashed) continue;
    const A = trafficCircles(a);
    for (const b of traffic) { if (b === a) continue; const B = trafficCircles(b); let hit = null, ov = 0;
      for (const p of A.out) for (const q of B.out) { const o2 = p[2] + q[2] - Math.hypot(p[0] - q[0], p[1] - q[1]); if (o2 > ov) { ov = o2; hit = [p, q]; } }
      if (!hit) continue;
      let nx = hit[0][0] - hit[1][0], ns = hit[0][1] - hit[1][1]; const nl = Math.hypot(nx, ns) || 1; nx /= nl; ns /= nl;
      const va = [a.pv || 0, a.vNow], vb = b.crashed ? [b.vX, b.vS] : [0, b.dir * b.vNow], vn = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * ns;
      const ka = b.m / (a.m + b.m); a.xOff += nx * ov * ka; a.s += ns * ov * ka; b.xOff -= nx * ov * (1 - ka); b.s -= ns * ov * (1 - ka);
      if (vn >= -0.3) continue;
      const J = -(1 + e) * vn / (1 / a.m + 1 / b.m), dva = J / a.m, dvb = J / b.m;
      if (!b.crashed) { b.crashed = true; b.vX = vb[0]; b.vS = vb[1]; }
      b.vX -= dvb * nx; b.vS -= dvb * ns; b.wT += (Math.random() - 0.5) * dvb * 0.4;
      const zb = ns * (b.dir || 1) > 0 ? 'rear' : 'front', za = ns > 0 ? 'rear' : 'front', side = Math.abs(nx) > Math.abs(ns);
      b.dmg[side ? (nx > 0 ? 'left' : 'right') : zb] = Math.min(1, b.dmg[side ? (nx > 0 ? 'left' : 'right') : zb] + Math.max(0, dvb - 1) * 0.09);
      a.dmg[side ? (nx > 0 ? 'left' : 'right') : za] = Math.min(1, a.dmg[side ? (nx > 0 ? 'left' : 'right') : za] + Math.max(0, dva - 1) * 0.12);
      if (dva > 4) { a.crashed = true; a.vX = va[0] + dva * nx; a.vS = va[1] + dva * ns; a.wT = clamp((Math.random() - 0.5) * dva * 0.5, -3, 3); }
      else { a.pv += dva * nx; a.vNow = Math.max(0, a.vNow + dva * ns); }
      if (Math.abs(a.s - car.x) < 120) AUDIO.crash(Math.min(0.8, dva / 12));
      if (typeof spawnDebris === 'function' && dva > 2) spawnDebris(Math.min(0.3, dva * 0.03), 'front', { X: hit[1][0], s: hit[1][1] }, b.col);
      break;
    } }
  // цепочки: скользящая разбитая машина задевает другие
  for (const a of traffic) { if (!a.crashed || Math.hypot(a.vX, a.vS) < 1) continue;
    const A = trafficCircles(a);
    for (const b of traffic) { if (b === a) continue; const B = trafficCircles(b); let hit = null, ov = 0;
      for (const p of A.out) for (const q of B.out) { const o2 = p[2] + q[2] - Math.hypot(p[0] - q[0], p[1] - q[1]); if (o2 > ov) { ov = o2; hit = [p, q]; } }
      if (!hit) continue;
      let nx = hit[0][0] - hit[1][0], ns = hit[0][1] - hit[1][1]; const nl = Math.hypot(nx, ns) || 1; nx /= nl; ns /= nl;
      const vb = b.crashed ? [b.vX, b.vS] : [0, b.dir * b.vNow], vn = (a.vX - vb[0]) * nx + (a.vS - vb[1]) * ns;
      a.xOff += nx * ov * 0.5; a.s += ns * ov * 0.5; b.xOff -= nx * ov * 0.5; b.s -= ns * ov * 0.5;
      if (vn >= -0.3) continue;
      const J = -(1 + e) * vn / (1 / a.m + 1 / b.m);
      if (!b.crashed) { b.crashed = true; b.vX = vb[0]; b.vS = vb[1]; }
      a.vX += J / a.m * nx; a.vS += J / a.m * ns; b.vX -= J / b.m * nx; b.vS -= J / b.m * ns; b.wT += (Math.random() - 0.5) * J / b.m * 0.5;
      const zb = ns * b.dir > 0 ? 'rear' : 'front'; b.dmg[zb] = Math.min(1, b.dmg[zb] + Math.max(0, J / b.m - 1) * 0.09);
      if (Math.abs(b.s - car.x) < 80) AUDIO.crash(Math.min(0.6, J / b.m / 15));
    } }
}

// ===== Полиция: машина в потоке. Стоит на обочине у камеры, плавно стартует, догоняет,
// выходит сбоку к заднему крылу и толкает, чтобы развернуть или выкинуть с дороги. Остановился — штраф.
const POL = { vmax: 250 / 3.6, acc: 10, latV: 3.6, react: 0.4, pitHold: 0.6, stopV: 4, stopT: 1.5, giveUp: 220, chaseTime: 60, fine: 30 };
stepPolice = function () {};
// полиция рядом: стоящая у камеры или едущая машина в пределах range метров
function policeNear(range) {
  const P = GAME.police;
  for (const e of [P.ent, P.backup]) if (e && !e.broken && traffic.includes(e) && Math.abs(e.s - car.x) < range) return { ent: e };
  for (const z of ZONES) { if (P.zone === z.cam && P.state !== 'idle' && P.ent) continue; if (Math.abs(z.cam + 8 - car.x) < range) return { cam: z.cam }; }
  return null;
}
function policeSaw(why) {
  const P = GAME.police; if (P.state === 'chase') return; const n = policeNear(why === 'обочина' ? 120 : 160); if (!n) return;
  GAME.viol = (GAME.viol || 0) + 1;
  if (n.ent) { if (n.ent !== P.ent) { P.backup = P.backup || null; } P.state = 'chase'; P.t = 0; }
  else { if (P.ent && (P.ent.broken || !traffic.includes(P.ent) || Math.abs(P.ent.s - car.x) > 60)) P.ent = null; Object.assign(P, { state: 'chase', x: n.cam + 8, v: 0, t: 0, zone: n.cam }); }
  say('Полиция видела: ' + why + '. Погоня!', 2.4);
}
function newPoliceCar(s, X0, wait) {
  return { s, dir: 1, lane: 0, lp: 0, v: POL.vmax, vNow: 0, kind: 'sedan', len: 4.55, wid: 1.78, col: '#e8e9e7', col2: '#e8e9e7', opt: 0, crashed: false, braking: false, blink: 0, m: 1900,
    xOff: X0 - laneXc(s, 1, 0), yawOff: 0, vX: 0, vS: 0, wT: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 }, police: true, wait, pv: 0, pit: 0, side: 0, slowT: 0, flash: false };
}
const ORPHAN_P = { state: 'done' };
function stepPoliceTop(dt) {
  const P = GAME.police;
  if (P.newZone) { P.newZone = false; if (P.ent && (P.ent.broken || !traffic.includes(P.ent) || Math.abs(P.ent.s - car.x) > 60)) P.ent = null; }
  if (P.state === 'chase' && !P.ent) { const s = P.zone + 8; P.ent = newPoliceCar(s, cx(s) + halfAt(s) + 2.4, POL.react); traffic.push(P.ent); }
  // второе нарушение за заезд: полиция вызывает подкрепление — экипаж ждёт впереди на обочине и выезжает навстречу погоне
  if (P.state === 'chase' && (GAME.viol || 0) >= 2 && !P.backupCalled && car.x < TRACK_LEN - 300) {
    P.backupCalled = true; const s = car.x + 230; P.backup = newPoliceCar(s, cx(s) + halfAt(s) + 2.4, 0); P.backup.ambush = true; traffic.push(P.backup);
    setTimeout(() => say('Полиция вызвала подкрепление: экипаж впереди', 2.4), 2600);
  }
  // стоящий у камеры экипаж подключается, когда мимо него идёт погоня (жалоба 18.12: «почему полиция на обочине не пускается в погоню»)
  if (P.state === 'chase' && !P.backup) for (const z of ZONES) { if (z.cam === P.zone || (P.joined && P.joined.has(z.cam))) continue; const ps = z.cam + 8;
    if (car.x > ps - 40 && car.x < ps + 5) { (P.joined = P.joined || new Set()).add(z.cam); P.backup = newPoliceCar(ps, cx(ps) + halfAt(ps) + 2.4, 0.6); traffic.push(P.backup); say('Экипаж с обочины подключился к погоне', 2); break; } }
  const cars = [P.ent, P.backup].filter(e => e && traffic.includes(e)); if (P.backup && !traffic.includes(P.backup)) P.backup = null; if (P.ent && !traffic.includes(P.ent)) P.ent = null;
  // экипажи, которые больше не ведут погоню (их сменила новая машина), раньше не обновлялись и стояли на дороге навсегда — стенд проездов
  // застревал за двумя такими 18.12. Теперь они, как после погони, стоят 4 с и уезжают в поток
  for (const e of traffic) if (e.police && !cars.includes(e)) { e.chased = true; stepPoliceCar(e, dt, ORPHAN_P); }
  if (!cars.length) return;
  // для панели и сирены — ближайшая полицейская машина
  const near = cars.reduce((a, b) => Math.abs(a.s - car.x) < Math.abs(b.s - car.x) ? a : b); P.x = near.s; P.v = near.vNow; P.X = tPos(near);
  let caught = false, allFar = true, alive = 0;
  for (const e of cars) { const r = stepPoliceCar(e, dt, P); caught = caught || r.caught; if (!e.broken) { alive++; if (!r.far) allFar = false; } }
  if (P.state !== 'chase') return;
  P.t += dt;
  if (caught) { P.state = 'done'; GAME.pen += POL.fine; car.stall = 4; AUDIO.beep(3); say('Остановила полиция: штраф +' + POL.fine + ' с', 3); }
  else if (!alive) { P.state = 'done'; say('Полиция разбита: погоня окончена', 2.6); }
  else if (allFar || P.t > POL.chaseTime) { P.state = 'done'; if (GAME.st) GAME.st.esc++; say('Ушли от погони', 2); }
}
function stepPoliceCar(e, dt, P) {
  e.flash = P.state === 'chase' && !e.broken && (GAME.t % 0.4) < 0.2;
  const pd = e.dmg.front + e.dmg.rear + e.dmg.left + e.dmg.right;
  if (!e.broken && (pd > 1.1 || e.dmg.front > 0.75)) { e.broken = true; e.flash = false; if (P.state === 'chase') say('Полицейская машина разбита', 2); }
  if (e.broken) { if (e.crashed && Math.hypot(e.vX, e.vS) < 0.4 && Math.abs(e.wT) < 0.3) { e.crashed = false; e.vNow = 0; }   // разбитую после заноса считаем стоящей, иначе её не откатить
    if (!e.crashed) { e.vNow = Math.max(0, e.vNow - 9 * dt); e.s += e.vNow * dt;
      // разбитую машину через 6 с откатывают на обочину: на узкой дороге поток вставал за ней навсегда (стенд проездов 18.12)
      e.brokenT = (e.brokenT || 0) + dt; const X = tPos(e), sh = cx(e.s) + halfAt(e.s) + 2.2; if (e.brokenT > 6 && e.vNow < 0.5 && X < sh) e.xOff += Math.min(0.9 * dt, sh - X); }
    return {}; }
  if (e.crashed) {   // после сильного удара скользит; погасла скорость — снова в погоню
    if (Math.hypot(e.vX, e.vS) < 2.5 && Math.abs(e.wT) < 0.6) { e.crashed = false; e.vNow = Math.max(0, e.vS); e.pv = 0; e.wait = 0.8; e.yawOff = Math.atan2(Math.sin(e.yawOff), Math.cos(e.yawOff)); }
    return {};
  }
  const gap = car.x - e.s, X = tPos(e), mu = SURF[surfaceAt(e.s)].mu, shoulder = cx(e.s) + halfAt(e.s) + 2.4;
  let vDes = 0, Xt = X, res = {};
  if (P.state === 'chase') {
    if (e.ambush && gap < -70) { Xt = X; vDes = 0; }                     // засада: ждёт, пока подъедем
    else if (e.wait > 0) { e.wait -= dt; Xt = X; }
    else {
      e.ambush = false;
      const vMax = POL.vmax * DIFFK.pol * Math.min(1, mu + 0.55);
      if (gap > 14) {
        vDes = Math.min(vMax + Math.max(0, gap - 40) * 0.08, car.vx + 15 + gap * 0.3); e.pit = 0; e.side = 0;
        // ехать за нами, объезжая попутных и встречных
        const cand = [LAT.X, laneXc(e.s, 1, 0), laneXc(e.s, 1, 1), laneXc(e.s, -1, 0)];
        const look = clamp(e.vNow * 0.9, 18, 45) * (e.miss > 0 ? 0.35 : 1);   // иногда «зевает» и видит только ближнее
        const blocked = (x) => traffic.some(o => o !== e && Math.abs(tPos(o) - x) < (o.wid + e.wid) / 2 + 0.5 && o.s - e.s > -2 && o.s - e.s < look + (o.dir < 0 ? look : 0));
        e.lookT = (e.lookT || 0) - dt; if (e.lookT <= 0) { e.lookT = 0.25 + Math.random() * 0.5; e.miss = Math.random() < 0.02 ? 1.2 : Math.max(0, (e.miss || 0) - 0.5); /* зевает редко: по FR-35 иногда ошибается, но не постоянно */ e.Xt = cand.find(x => !blocked(x)) ?? X; }
        Xt = e.Xt ?? X;
        if (Xt === X && blocked(X)) { const o = traffic.find(o => o !== e && Math.abs(tPos(o) - X) < 2.4 && o.s > e.s && o.s - e.s < 25); if (o) vDes = Math.min(vDes, o.dir > 0 ? o.vNow : 0); }
        if (gap < 0) Xt = X;
      } else if (gap > -6) {
        // рядом: выходим к заднему крылу со стороны, где больше дороги, держимся и толкаем
        if (!e.side) e.side = LAT.X - cx(car.x) >= 0 ? -1 : 1;
        vDes = car.vx + clamp((car.x - 1.8 - e.s) * 1.2, -5, 5);
        const besideX = LAT.X + e.side * 2.15;
        const aligned = Math.abs(car.x - 1.8 - e.s) < 1.5 && Math.abs(X - besideX) < 0.7;
        if (e.pit < 0) { e.pit += dt; Xt = LAT.X + e.side * 3.2; }
        else { e.pit = aligned ? e.pit + dt : Math.max(0, e.pit - dt * 0.5); Xt = e.pit > POL.pitHold ? LAT.X + e.side * 1.0 : besideX; }
      } else { vDes = Math.max(0, car.vx - 3); Xt = e.side ? LAT.X + e.side * 3 : laneXc(e.s, 1, LAT.X - cx(car.x) > LANE ? 1 : 0); }   // впереди нас: выходит на нашу полосу и сбавляет
    }
    if (gap > 5 && Math.abs(X - LAT.X) < 2.3) vDes = Math.min(vDes, car.vx + Math.sqrt(2 * 6 * Math.max(0, gap - 6.5)));   // в нашей полосе не въезжать в нас сзади
    // поймали: стоим рядом с полицией
    if (gap < 18 && gap > -45 && car.vx < POL.stopV) e.slowT += dt;   // впереди перекрыла дорогу, и мы встали за потоком — тоже остановила (стенд 18.12: ждали за ней бесконечно) else e.slowT = 0;
    res = { caught: e.slowT > POL.stopT, far: gap > POL.giveUp };
  } else if (e.chased) {   // погоня кончилась (остановила, ушли, разбита другая): постояла 4 с и уезжает в поток, а не стоит поперёк дороги навсегда (стенд проездов 18.12 упирался в неё)
    e.doneT = (e.doneT || 0) + dt; e.slowT = 0; if (e.doneT > 4) { vDes = 15; Xt = laneXc(e.s, 1, 1); } else { vDes = 0; Xt = X; }
  } else { vDes = 0; Xt = shoulder; }
  if (P.state === 'chase') { e.chased = true; e.doneT = 0; }
  // слой безопасности во всех режимах (баг 18.12: «полиция постоянно врезается в трафик»): тормозит до машины в своём коридоре
  // с учётом встречных и не уходит вбок в машину рядом
  if (e.mode !== 'parked' && e.vNow > 1) { const Xp = tPos(e), Xf = Xp + e.pv * 0.6;
    for (const o of traffic) { if (o === e || o.police) continue; const lat = (o.wid + e.wid) / 2 + 0.3, ox = tPos(o), ahead = o.s - e.s - (o.len + e.len) / 2;
      if (ahead > -1 && ahead < 8 + e.vNow * 1.6 && (Math.abs(ox - Xp) < lat || Math.abs(ox - Xf) < lat)) { const vo = o.crashed ? 0 : o.dir > 0 ? o.vNow : -o.vNow; vDes = Math.min(vDes, Math.max(0, (vo > 0 ? 0.5 * vo : vo) + Math.sqrt(2 * 6 * Math.max(0, ahead - 3)))); }   /* передняя может резко затормозить: берём половину её скорости (стенд 18.12: микроавтобус встал, полиция въехала сзади) */
      if (Math.abs(o.s - e.s) < (o.len + e.len) / 2 + 1.5 && Math.abs(ox - Xp) < lat + 1.2 && Math.sign(ox - Xp) === Math.sign(Xt - Xp) && Math.abs(Xt - Xp) > 0.3) Xt = Xp;
      // не перестраиваться в полосу, где впереди в пределах тормозного пути медленная машина (стенд 18.12: полиция ушла вбок прямо в зад микроавтобусу)
      { const vo = o.crashed ? 0 : o.dir > 0 ? o.vNow : -o.vNow; if (ahead > -1 && ahead < e.vNow * e.vNow / 14 + 6 && e.vNow - vo > 3 && Math.abs(ox - Xt) < lat && Math.abs(ox - Xp) >= lat) Xt = Xp; } } }
  // разгон и торможение, боковое смещение с ограничением скорости, курс по боковой скорости
  e.braking = vDes < e.vNow - 0.5;
  e.vNow += clamp(vDes - e.vNow, -9 * dt, POL.acc * Math.min(1, mu + 0.6) * (e.vNow > 35 ? 0.85 : 1) * dt);
  e.vNow = Math.max(0, e.vNow); e.s += e.vNow * dt;
  const lim = POL.latV * Math.min(1, 0.25 + e.vNow / 10);
  e.pv += clamp(clamp((Xt - X) * 1.6, -lim, lim) - e.pv, -7 * dt, 7 * dt);
  e.xOff += e.pv * dt;
  const half = halfAt(e.s) + 2.6, Xn = tPos(e); if (Math.abs(Xn - cx(e.s)) > half) { e.xOff -= Xn - cx(e.s) - Math.sign(Xn - cx(e.s)) * half; e.pv = 0; }
  e.yawOff = Math.atan2(Math.sin(e.yawOff), Math.cos(e.yawOff));
  const yT = Math.atan2(e.pv, Math.max(3, e.vNow)); e.yawOff += clamp(yT - e.yawOff, -2.5 * dt, 2.5 * dt);
  return res;
}

// ===== Брызги из-под колёс и шлейф за машиной =====
// грязь — тяжёлые комья, вода — светлые брызги веером, снег — белая пыль; шлейф — мягкие облака, растут и тают
let tPuffs = [];
const SPRAY = {
  mud: { n: 10, col: ['#7a5a36', '#6b4e2e', '#8a6a44'], r: [0.08, 0.22], life: [0.4, 0.8], fan: 2.4, back: 0.45, puff: { col: '120,90,56', a: 0.16, r0: 0.5, r1: 1.8, life: 0.9 } },
  deep: { n: 13, col: ['#6b4e2e', '#5a4128', '#7d5d38'], r: [0.1, 0.28], life: [0.5, 0.9], fan: 2.6, back: 0.4, puff: { col: '90,64,38', a: 0.18, r0: 0.5, r1: 1.6, life: 0.9 } },
  gravel: { n: 5, col: ['#9b8662', '#857152', '#b09a74'], r: [0.05, 0.12], life: [0.3, 0.6], fan: 1.6, back: 0.5, puff: { col: '178,160,128', a: 0.22, r0: 0.6, r1: 3.2, life: 1.6 } },
  packed: { n: 7, col: ['#f4f8fb', '#e6eef4'], r: [0.08, 0.2], life: [0.4, 0.8], fan: 1.8, back: 0.5, puff: { col: '240,246,250', a: 0.3, r0: 0.6, r1: 3.0, life: 1.6 } },
  deepsnow: { n: 12, col: ['#f6f9fb', '#e9f0f5'], r: [0.12, 0.3], life: [0.5, 1.0], fan: 2.6, back: 0.45, puff: { col: '244,248,251', a: 0.38, r0: 0.7, r1: 3.6, life: 1.9 } },
  water: { n: 16, col: ['rgba(210,232,248,.9)', 'rgba(180,210,235,.85)', 'rgba(240,248,255,.9)'], r: [0.1, 0.3], life: [0.5, 1.0], fan: 4.5, back: 0.35, puff: { col: '220,236,248', a: 0.3, r0: 0.8, r1: 3.4, life: 1.3 } },
  wet: { n: 6, col: ['rgba(200,225,245,.75)', 'rgba(220,236,250,.7)'], r: [0.05, 0.12], life: [0.3, 0.6], fan: 1.5, back: 0.5, puff: { col: '200,215,228', a: 0.16, r0: 0.6, r1: 2.6, life: 1.1 } },
};
function emitSpray(sf, v, s0) {
  const S = SPRAY[sf]; if (!GAME.running || v < 2.5 || !S) return;
  const hx = Math.sin(LAT.psi), hy = Math.cos(LAT.psi), spin = Math.min(1.6, 0.6 + Math.abs(car.slipF || 0) * 3);
  const n = Math.min(S.n, 1 + v / 6) * spin;
  for (let i = 0; i < n; i++) {
    const side = Math.random() < 0.5 ? -1 : 1, rear = Math.random() < 0.6, ax = rear ? -1.4 : 1.35, R0 = (S.r[0] + Math.random() * (S.r[1] - S.r[0])) * 2.3;
    tSpray.push({ s: s0 + hy * ax - hx * side * 0.85, X: LAT.X + hx * ax + hy * side * 0.85, vs: v * S.back - 1 - Math.random() * 3, vX: side * (0.6 + Math.random() * S.fan), r: R0, a: 1,
      life: S.life[0] + Math.random() * (S.life[1] - S.life[0]), col: S.col[Math.floor(Math.random() * S.col.length)] });
  }
  if (S.puff && v > 4 && Math.random() < Math.min(1, v / 12)) { const P = S.puff, side = Math.random() < 0.5 ? -1 : 1;
    tPuffs.push({ s: s0 - hy * 2.2, X: LAT.X - hx * 2.2 + side * 0.7, vs: v * 0.25, vX: side * 0.6 + (ENV.wind || 0) * 0.5, t: 0, life: P.life * (0.8 + Math.random() * 0.4) * 1.3, r0: P.r0 * 1.4, r1: P.r1 * 1.5 * (0.8 + v / 60), a: Math.min(0.6, P.a * 1.6), col: P.col }); }
}
// брызги, снежная пыль и грязь из-под колёс трафика рядом с нами (жалоба 18.12: «а траффика эффекты из под колес не должны быть?»):
// тот же набор, что у нас, но реже — по паре частиц на заднюю ось и редкий шлейф; только в 70 м от машины, чтобы не тратить кадр
function emitTrafficSpray(dt) {
  for (const t of traffic) { if (t.crashed || t.vNow < 4 || Math.abs(t.s - car.x) > 70) continue; const sf = surfaceAt(t.s), S = SPRAY[sf]; if (!S || sf === 'asphalt') continue;
    const k = Math.min(1, t.vNow / 18) * (t.len > 8 ? 1.6 : 1), X0 = tPos(t), rear = t.s - t.dir * (t.len / 2 - 0.9);
    if (Math.random() < k * dt * 22) { const side = Math.random() < 0.5 ? -1 : 1, R0 = (S.r[0] + Math.random() * (S.r[1] - S.r[0])) * 2.1;
      tSpray.push({ s: rear, X: X0 + side * (t.wid / 2 - 0.25), vs: t.dir * (t.vNow * S.back - 1 - Math.random() * 2), vX: side * (0.5 + Math.random() * S.fan * 0.7), r: R0, a: 1, life: S.life[0] + Math.random() * (S.life[1] - S.life[0]), col: S.col[Math.floor(Math.random() * S.col.length)] }); }
    if (S.puff && Math.random() < k * dt * 3) { const P = S.puff; tPuffs.push({ s: rear - t.dir * 1.2, X: X0 + (Math.random() - 0.5) * t.wid * 0.6, vs: t.dir * t.vNow * 0.25, vX: (ENV.wind || 0) * 0.5, t: 0, life: P.life * 1.2, r0: P.r0 * 1.3, r1: P.r1 * (t.len > 8 ? 1.8 : 1.3), a: Math.min(0.5, P.a * 1.3), col: P.col }); } }
}
function stepSpray(dt) {
  for (const p of tSpray) { p.s += p.vs * dt; p.X += p.vX * dt; p.vX *= 1 - 2 * dt; p.life -= dt; }
  for (const p of tPuffs) { p.s += p.vs * dt; p.vs *= 1 - 1.5 * dt; p.X += p.vX * dt; p.t += dt; }
  tPuffs = tPuffs.filter(p => p.t < p.life).slice(-130); tSpray = tSpray.filter(p => p.life > 0).slice(-480);
}
const puffR = (p) => p.r0 + (p.r1 - p.r0) * Math.sqrt(p.t / p.life), puffA = (p) => p.a * (1 - p.t / p.life) * Math.min(1, p.t * 8);
function drawPuffsFlat(c, SX, SYs, ppm) {
  for (const p of tPuffs) { const x = SX(p.X), y = SYs(p.s), r = puffR(p) * ppm, g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${p.col},${puffA(p)})`); g.addColorStop(1, `rgba(${p.col},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
}
// машины трафика сверху, нос вверх, размеры в метрах
function drawTrafficCar(c, t, ppm, blinkOn, noShadow) {
  // смятые перед и зад: укорачиваем кузов с нужного конца
  const D = t.dmg || { front: 0, rear: 0, left: 0, right: 0 }, cutF = D.front * 0.9, cutR = D.rear * 0.7;
  c.save(); if ((cutF || cutR) && !t.flat3d) { c.translate(0, (cutF - cutR) / 2 * ppm); c.scale(1, (t.len - cutF - cutR) / t.len); }
  if (t.police) { if (!noShadow) { c.fillStyle = 'rgba(0,0,0,.32)'; c.fillRect(-t.wid * ppm / 2 + 0.25 * ppm, -t.len * ppm / 2 + 0.3 * ppm, t.wid * ppm, t.len * ppm); } drawPoliceRoof(c, ppm, t.flash); }
  else drawTrafficBody(c, t, ppm, blinkOn, noShadow);
  // вмятины, заломы и трещины на стекле по зонам
  const L2 = t.len * ppm / 2, W2 = t.wid * ppm / 2;
  const dent = (cx0, cy0, w, h, v, seed) => { if (v < 0.05) return; c.strokeStyle = `rgba(10,10,12,${0.5 + 0.4 * v})`; c.lineWidth = Math.max(1, 0.06 * ppm);
    for (let i = 0; i < 3 + v * 6; i++) { const a = hash(seed + i) * 6.28, l = (0.3 + hash(seed * 3 + i) * 0.6) * ppm, x = cx0 + (hash(seed * 7 + i) - 0.5) * w, y = cy0 + (hash(seed * 9 + i) - 0.5) * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
    c.fillStyle = `rgba(0,0,0,${0.25 * v})`; c.fillRect(cx0 - w / 2, cy0 - h / 2, w, h); };
  dent(0, -L2 + 0.6 * ppm, W2 * 1.8, 1.2 * ppm, D.front, 11); dent(0, L2 - 0.5 * ppm, W2 * 1.8, 1.0 * ppm, D.rear, 23);
  dent(-W2 + 0.3 * ppm, 0, 0.6 * ppm, L2, D.left, 37); dent(W2 - 0.3 * ppm, 0, 0.6 * ppm, L2, D.right, 41);
  if (D.front > 0.3) { c.strokeStyle = 'rgba(230,240,248,.8)'; c.lineWidth = Math.max(1, 0.04 * ppm); const cy = -L2 + 1.25 * ppm; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; c.beginPath(); c.moveTo(0, cy); c.lineTo(Math.cos(a) * 0.5 * ppm, cy + Math.sin(a) * 0.25 * ppm); c.stroke(); } }
  c.restore();
}
function drawTrafficBody(c, t, ppm, blinkOn, noShadow) {
  const L = t.len * ppm, Wd = t.wid * ppm, m = ppm, rr = (r) => m < 3 ? r * m : Math.max(1, r * m);   // в метрах (вид 60°) без минимума в пиксель
  const rect = (x, y, w, h, col, r = 0) => { c.fillStyle = col; c.beginPath(); if (c.roundRect && r) c.roundRect(x, y, w, h, rr(r)); else c.rect(x, y, w, h); c.fill(); };
  const y0 = -L / 2, glass = 'rgba(22,30,40,.9)', hi = 'rgba(255,255,255,.14)';
  if (!noShadow) { c.fillStyle = 'rgba(0,0,0,.32)'; c.fillRect(-Wd / 2 + 0.25 * m, y0 + 0.3 * m, Wd, L); }
  const k = t.kind;
  if (k === 'truck') {
    const cab = 2.4 * m; rect(-Wd / 2, y0, Wd, cab, t.col, 0.3); rect(-Wd * 0.44, y0 + 0.35 * m, Wd * 0.88, 0.5 * m, glass, 0.1); rect(-Wd * 0.4, y0 + 1.0 * m, Wd * 0.8, 1.1 * m, hi, 0.1);
    rect(-Wd / 2, y0 + cab + 0.3 * m, Wd, L - cab - 0.3 * m, t.col2, 0.15);
    c.fillStyle = 'rgba(0,0,0,.12)'; for (let yy = y0 + cab + 1 * m; yy < L / 2 - 0.5 * m; yy += 1.1 * m) c.fillRect(-Wd / 2, yy, Wd, 0.08 * m);
    if (t.opt > 0.5) { c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(-Wd * 0.1, y0 + cab + 0.6 * m, Wd * 0.2, L - cab - 1.2 * m); }
  } else if (k === 'bus') {
    rect(-Wd / 2, y0, Wd, L, t.opt < 0.4 ? '#e8b62a' : t.opt < 0.7 ? '#eef0ee' : '#2c64a8', 0.5);
    rect(-Wd * 0.44, y0 + 0.1 * m, Wd * 0.88, 0.45 * m, glass, 0.2);
    c.fillStyle = glass; c.fillRect(-Wd / 2, y0 + 1 * m, 0.18 * m, L - 2 * m); c.fillRect(Wd / 2 - 0.18 * m, y0 + 1 * m, 0.18 * m, L - 2 * m);
    rect(-Wd * 0.3, y0 + 2.5 * m, Wd * 0.6, 1.6 * m, 'rgba(200,205,210,.9)', 0.2); rect(-Wd * 0.25, y0 + 6 * m, Wd * 0.5, 0.8 * m, 'rgba(40,44,50,.55)', 0.1); rect(-Wd * 0.25, y0 + 8.6 * m, Wd * 0.5, 0.8 * m, 'rgba(40,44,50,.55)', 0.1);
  } else if (k === 'van' || k === 'minibus') {
    rect(-Wd / 2, y0, Wd, L, t.col, 0.4); rect(-Wd * 0.42, y0 + 0.55 * m, Wd * 0.84, 0.55 * m, glass, 0.15);
    rect(-Wd * 0.4, y0 + 1.3 * m, Wd * 0.8, L - 1.6 * m, hi, 0.2);
    c.fillStyle = 'rgba(0,0,0,.12)'; for (let yy = y0 + 1.8 * m; yy < L / 2 - 0.6 * m; yy += 0.8 * m) c.fillRect(-Wd * 0.4, yy, Wd * 0.8, 0.06 * m);
    if (k === 'minibus') { c.fillStyle = glass; c.fillRect(-Wd / 2, y0 + 1.3 * m, 0.14 * m, L - 2.2 * m); c.fillRect(Wd / 2 - 0.14 * m, y0 + 1.3 * m, 0.14 * m, L - 2.2 * m); rect(-0.35 * m, y0 + 3 * m, 0.7 * m, 0.7 * m, 'rgba(60,64,70,.6)', 0.1); }
  } else if (k === 'pickup') {
    rect(-Wd / 2, y0, Wd, L, t.col, 0.4); rect(-Wd * 0.42, y0 + 1.15 * m, Wd * 0.84, 0.55 * m, glass, 0.15); rect(-Wd * 0.4, y0 + 1.75 * m, Wd * 0.8, 1.0 * m, hi, 0.15);
    rect(-Wd * 0.42, y0 + 2.75 * m, Wd * 0.84, 0.15 * m, glass, 0);
    rect(-Wd * 0.4, y0 + 3.05 * m, Wd * 0.8, L - 3.3 * m, 'rgba(25,25,28,.75)', 0.1);
    if (t.opt > 0.5) rect(-Wd * 0.3, y0 + 3.3 * m, Wd * 0.45, 0.9 * m, '#8a6a3a', 0.05);
  } else {
    // легковые: седан, хэтчбек, кроссовер
    const ws = k === 'sedan' ? [1.0, 1.6, 3.0, 3.6] : k === 'hatch' ? [0.95, 1.55, 3.25, 3.65] : [1.05, 1.65, 3.6, 4.2];
    rect(-Wd / 2, y0, Wd, L, t.col, 0.45);
    c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(-Wd * 0.3, y0 + 0.2 * m, Wd * 0.6, (ws[0] - 0.3) * m);
    rect(-Wd * 0.42, y0 + ws[0] * m, Wd * 0.84, (ws[1] - ws[0]) * m, glass, 0.15);
    rect(-Wd * 0.4, y0 + ws[1] * m, Wd * 0.8, (ws[2] - ws[1]) * m, hi, 0.1);
    rect(-Wd * 0.4, y0 + ws[2] * m, Wd * 0.8, (ws[3] - ws[2]) * m, glass, 0.12);
    if (k === 'suv') { c.fillStyle = 'rgba(30,30,32,.8)'; c.fillRect(-Wd * 0.36, y0 + ws[1] * m, 0.06 * m, (ws[2] - ws[1]) * m); c.fillRect(Wd * 0.36 - 0.06 * m, y0 + ws[1] * m, 0.06 * m, (ws[2] - ws[1]) * m); if (t.opt > 0.65) rect(-Wd * 0.22, y0 + (ws[1] + 0.3) * m, Wd * 0.44, 1.3 * m, '#1c1c1e', 0.2); }
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-Wd / 2 - 0.06 * m, y0 + ws[0] * m, 0.12 * m, 0.18 * m); c.fillRect(Wd / 2 - 0.06 * m, y0 + ws[0] * m, 0.12 * m, 0.18 * m);
  }
  // фары и фонари: в виде 60° они на гранях коробки, на крыше не рисуем
  if (!noShadow) { c.fillStyle = '#fff4d6'; c.fillRect(-Wd * 0.44, y0, Wd * 0.2, 0.12 * m); c.fillRect(Wd * 0.24, y0, Wd * 0.2, 0.12 * m);
  c.fillStyle = t.braking || t.crashed ? '#ff2a1a' : '#8e1212'; c.fillRect(-Wd * 0.44, L / 2 - 0.12 * m, Wd * 0.2, 0.12 * m); c.fillRect(Wd * 0.24, L / 2 - 0.12 * m, Wd * 0.2, 0.12 * m); }
  if (blinkOn && (t.blink || t.crashed)) { c.fillStyle = '#ffb21a'; for (const sd of t.crashed ? [-1, 1] : [t.blink]) { const xx = sd > 0 ? Wd / 2 - 0.25 * m : -Wd / 2; c.fillRect(xx, y0, 0.25 * m, 0.18 * m); c.fillRect(xx, L / 2 - 0.18 * m, 0.25 * m, 0.18 * m); } }
}
function autoBox() {
  if (car.shiftT > 0 || car.dead || car.stall > 0 || !(car.contact[0] || car.contact[1])) return;
  // обороты по скорости машины, а не буксующих колёс: в грязи автомат не уходит на высшие передачи
  const gas = INP.gas, rpmV = speed(car) / CAR.r * gearRatio(car) * 60 / (2 * Math.PI);
  if (car.gear < 6 && rpmV > (gas ? 5900 : 2600)) { if (shiftGear(car, 1) === 'ok') AUDIO.shift(); }
  else if (car.gear > 0 && rpmV < (gas ? 2300 : 1400)) shiftGear(car, -1);
}
// Поперечная динамика: модель «велосипед» с уводом шин (Пакейка), развесовкой, переносом веса и кругом трения
const BIKE = { a: CAR.a, b: CAR.b, L: CAR.a + CAR.b, Iz: 3300, BF: 9, BR: 12, C: 1.18, steerMax: 0.65, steerRate: 3.2, grip: 1.35 };
LAT.vy = 0; LAT.r = 0; LAT.delta = 0;
function lateral(dt, v, mu, steer) {
  // руль: скорость поворота колёс конечна, на скорости угол меньше, как у реального рулевого с переменным передаточным
  // руль с клавиш: полный угол на скорости подбираем около предела сцепления на сухом асфальте; на скользком машину понесёт
  // погнутая подвеска и рулевые тяги уводят машину в сторону удара
  const Zd = GAME.zones, pull = 0.008 * (Zd.right - Zd.left) + 0.003 * Zd.under + (GAME.flat === 'right' ? 0.014 : GAME.flat === 'left' ? -0.014 : 0)
    + ((Zd.front > 0.5 || GAME.flat) ? Math.sin(GAME.t * 9) * 0.008 * Math.min(1, v / 20) : 0);   // пробитое колесо тянет, разбитый перед даёт люфт
  const target = steer * Math.min(BIKE.steerMax, 1.6 * BIKE.L * 9.81 / Math.max(v * v, 1) + 0.04) + pull;
  const rate = BIKE.steerRate * (steer ? 1 : 1.6);
  LAT.delta += clamp(target - LAT.delta, -rate * dt, rate * dt);
  const n = 6, h = dt / n, m = CAR.m, g = CAR.g;
  // перенос веса: при разгоне задняя ось грузится, при торможении передняя
  const ax = (car.vx - (LAT.vxPrev ?? car.vx)) / Math.max(dt, 1e-3); LAT.vxPrev = car.vx;
  const dz = m * clamp(ax, -9, 6) * 0.62 / BIKE.L * 0.5;
  const FzF = Math.max(500, m * g * BIKE.b / BIKE.L - dz), FzR = Math.max(500, m * g * BIKE.a / BIKE.L + dz);
  // круг трения: что ушло на тягу или торможение, не остаётся на поворот
  const useF = clamp(Math.abs(car.slipF) / 0.4, 0, 0.6), useR = clamp(Math.abs(car.slipR) / 0.4, 0, 0.6);
  const hand = INP.hand && GAME.running && !GAME.done, kF = Math.sqrt(1 - useF * useF), kR = Math.sqrt(1 - useR * useR) * (hand ? 0.3 : 1);
  let skid = 0;
  for (let i = 0; i < n; i++) {
    const vx = Math.max(v, 0.5);
    if (v < 1.5) {                                           // на месте и ползком — кинематика без увода; назад руль работает зеркально, как у настоящей машины
      const vs = car.vx < 0 ? car.vx : v; LAT.r = vs * Math.tan(LAT.delta) / BIKE.L; LAT.vy = LAT.r * BIKE.b * 0.3;
    } else {
      const aF = Math.atan2(LAT.vy + BIKE.a * LAT.r, vx) - LAT.delta, aR = Math.atan2(LAT.vy - BIKE.b * LAT.r, vx);
      const fy = (al, Fz, k, B) => -mu * BIKE.grip * (1 - 0.15 * GAME.zones.under) * (GAME.flat ? 0.85 : 1) * Fz * k * Math.sin(BIKE.C * Math.atan(B * al));
      const Ff = fy(aF, FzF, kF, BIKE.BF), Fr = fy(aR, FzR, kR, BIKE.BR);
      LAT.vy += ((Ff * Math.cos(LAT.delta) + Fr) / m - vx * LAT.r) * h;
      { const dv = LAT.vy * LAT.r * h - Ff * Math.sin(LAT.delta) / m * h; car.vx += dv; car.wF += dv / 0.36 * 0.5; car.wR += dv / 0.36 * 0.5; }   // связь осей при вращении: скорость не поворачивается вместе с кузовом — машину после ручника несёт боком, а не уводит туда, куда смотрит нос
      LAT.r += ((BIKE.a * Ff * Math.cos(LAT.delta) - BIKE.b * Fr) / BIKE.Iz) * h;
      LAT.vy *= 1 - 0.6 * h;                                 // сопротивление боковому скольжению
      // стабилизация: если машина вращается заметно быстрее, чем задаёт руль, гасим разницу и боковое скольжение
      const rKin = vx * Math.tan(LAT.delta) / BIKE.L, rMax = mu * BIKE.grip * 9.81 / Math.max(vx, 1), rK = Math.sign(rKin) * Math.min(Math.abs(rKin), rMax), beta = Math.atan2(LAT.vy, vx);
      if (!hand && (Math.abs(LAT.r - rK) > 0.12 || Math.abs(beta) > 0.07)) { LAT.r += (rK - LAT.r) * Math.min(1, h * 2.2); LAT.vy *= 1 - Math.min(1, h * 1.2); }
      skid = Math.max(skid, clamp((Math.max(Math.abs(aF), Math.abs(aR)) - 0.12) / 0.25, 0, 1));
    }
    LAT.psi += LAT.r * h;
  }
  if (hand && car.vx > 0.3) { const v0 = car.vx; car.vx = Math.max(0, car.vx - 5.5 * mu * dt); const k = car.vx / v0; car.wF *= k; car.wR *= k; skid = Math.max(skid, Math.min(1, v0 / 15)); }
  if (LAT.psi > Math.PI) LAT.psi -= 2 * Math.PI; else if (LAT.psi < -Math.PI) LAT.psi += 2 * Math.PI;   // можно развернуться и ехать назад по трассе (раньше курс упирался в ±83°)
  return skid;
}
// ---------- столкновения с окружением ----------
// Границы трассы — настоящие препятствия: стволы деревьев, заборы, дома, будки, остановки, фонари, стоящие машины.
// Невидимой линии вдоль дороги нет: где деревьев нет (прогалина, поле), можно съехать; кусты пропускают, но тормозят.
// Каждое препятствие — набор кругов (ствол — один круг, забор и стены домов — круги по контуру), машина — прямоугольник 4,68 × 1,9 м.
// Забор непробиваемый и машину не бьёт: отталкивает и гасит скорость поперёк. Дерево, дом, столб бьют по скорости удара,
// вмятина — в месте касания; скользящее касание без удара не повреждает.
const BOX_HL = 2.34, BOX_HW = 0.95;
const SOLID = { fence: 'fence', house: 'hard', shed: 'hard', block: 'hard', shop: 'hard', booth: 'hard', stop: 'hard', lamp: 'post', pcar: 'car' };
const SOLID_NAME = { fence: 'забор', hard: 'стену', post: 'столб', car: 'машину', tree: 'дерево' };
const DECOR_HIT = { rock: 'валун', log: 'бревно', stump: 'пень', cliff: 'скалу', deadtree: 'сухое дерево', pier: 'опору моста', barrier: 'шлагбаум', xsign: 'знак', pylon: 'опору ЛЭП', wpole: 'столб', tower: 'вышку', well: 'колодец', pump: 'колонку', shelter: 'остановку', busign: 'знак', church: 'церковь', tractor: 'трактор', rustbus: 'автобус' };
let OBJ_IDX = { track: null, list: [] };
function solidObjects() { if (OBJ_IDX.track !== TRACK) OBJ_IDX = { track: TRACK, list: TRACK.objects.filter(o => SOLID[o.t]).concat(TRACK.decor ? TRACK.decor.solid : []).sort((a, b) => a.s - b.s) }; return OBJ_IDX.list; }
function obstaclesNear(s0, X0, R) {
  const out = [], near = (X, s, r) => Math.abs(X - X0) < R + r && Math.abs(s - s0) < R + r;
  for (let j = Math.floor((s0 - R) / CELL) - 1; j <= Math.ceil((s0 + R) / CELL) + 1; j++) for (let i = Math.floor((X0 - R) / CELL) - 1; i <= Math.ceil((X0 + R) / CELL) + 1; i++) {
    const t = treeInCell(i, j); if (!t) continue;
    if (t.kind === 1) { const r = 0.22 + 0.025 * t.size; if (near(t.X, t.s, r)) out.push({ X: t.X, s: t.s, r, type: 'tree' }); }
    else if (near(t.X, t.s, 0.9)) out.push({ X: t.X, s: t.s, r: 0.9, type: 'bush' }); }
  for (const side of [-1, 1]) { const lim = thicketAt(s0, side), d = (X0 - cx(s0)) * side; if (d < lim - R - 2) continue;   // чаща: сплошная линия стволов и подлеска
    for (let ss = Math.floor((s0 - R) / 0.5) * 0.5; ss <= s0 + R; ss += 0.5) { const X = cx(ss) + side * (thicketAt(ss, side) + 0.3); if (near(X, ss, 0.3)) out.push({ X, s: ss, r: 0.3, type: 'thicket' }); } }
  const L = solidObjects(); let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].s < s0 - R - 30) lo = m + 1; else hi = m; }
  for (let k = lo; k < L.length && L[k].s < s0 + R + 30; k++) { const o = L[k], type = o.sol || SOLID[o.t];
    if (type === 'fence') { const K = GAME.fenceKnock && GAME.fenceKnock.get(o); for (let ss = o.s - o.w / 2; ss <= o.s + o.w / 2; ss += 0.35) { const p = fencePanel(o, ss); if (K && K.has(p)) continue; const X = cx(ss) + o.d; if (near(X, ss, 0.14)) out.push({ X, s: ss, r: 0.14, type, o, panel: p }); } continue; }
    if (type === 'post') { if (GAME.poleKnock && GAME.poleKnock.has(o)) continue; const X = cx(o.s) + o.d; if (near(X, o.s, 0.16)) out.push({ X, s: o.s, r: 0.16, type, o }); continue; }
    const len = type === 'car' ? 4.55 : o.w, wid = type === 'car' ? 1.8 : o.l, Xc = cx(o.s) + o.d;      // прямоугольник: len вдоль трассы, wid поперёк
    if (Math.abs(Xc - X0) > R + wid / 2 + 1 || Math.abs(o.s - s0) > R + len / 2 + 1) continue;
    const per = [[-wid / 2, -len / 2, wid / 2, -len / 2], [wid / 2, -len / 2, wid / 2, len / 2], [wid / 2, len / 2, -wid / 2, len / 2], [-wid / 2, len / 2, -wid / 2, -len / 2]];
    for (const [x1, s1, x2, s2] of per) { const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, s2 - s1) / 0.4)); for (let q = 0; q <= n; q++) { const X = Xc + x1 + (x2 - x1) * q / n, ss = o.s + s1 + (s2 - s1) * q / n; if (near(X, ss, 0.25)) out.push({ X, s: ss, r: 0.25, type, o }); } } }
  return out;
}
const FENCE_PANEL = 4;
const fencePanel = (o, ss) => clamp(Math.floor((ss - (o.s - o.w / 2)) / FENCE_PANEL), 0, Math.max(0, Math.ceil(o.w / FENCE_PANEL) - 1));
function knockFence(o, p, vIn) {
  const M = GAME.fenceKnock || (GAME.fenceKnock = new Map()); if (!M.has(o)) M.set(o, new Set()); const K = M.get(o); if (K.has(p)) return;
  K.add(p); (GAME.fenceFall || (GAME.fenceFall = [])).push({ o, p, t: GAME.t, side: Math.sign(LAT.X - (cx(o.s) + o.d)) || 1 }); GAME.fenceSeq = (GAME.fenceSeq || 0) + 1;
  slowCar(vIn > 10 ? 0.9 : 0.94); AUDIO.crash(Math.min(0.4, vIn / 25)); say('Сбили забор', 0.8);
}
function knockPole(o, vIn, best) {
  const M = GAME.poleKnock || (GAME.poleKnock = new Map()); if (M.has(o)) return;
  const fwd = [Math.sin(LAT.psi), Math.cos(LAT.psi)]; M.set(o, { t: GAME.t, dirX: Math.sign(car.vx) * fwd[0], dirS: Math.sign(car.vx) * fwd[1] }); GAME.poleSeq = (GAME.poleSeq || 0) + 1;
  const zone = Math.abs(best.cf) > BOX_HL - 0.35 ? (best.cf > 0 ? 'front' : 'rear') : (best.cr > 0 ? 'right' : 'left');
  slowCar(1 - Math.min(0.35, 0.012 * vIn)); AUDIO.crash(Math.min(0.8, vIn / 22)); addDamage(Math.min(0.12, 0.003 * vIn + 0.0005 * vIn * vIn), 'Снесли фонарный столб', zone, { X: best.o.X, s: best.o.s });
}
function collideWorld(dt) {
  const fwd = [Math.sin(LAT.psi), Math.cos(LAT.psi)], rt = [Math.cos(LAT.psi), -Math.sin(LAT.psi)];
  let worst = null, bush = 0;
  for (let it = 0; it < 4; it++) {
    let best = null;
    for (const o of obstaclesNear(car.x, LAT.X, 3.0)) {
      const dX = o.X - LAT.X, dS = o.s - car.x, lf = dX * fwd[0] + dS * fwd[1], lr = dX * rt[0] + dS * rt[1];
      const cf = clamp(lf, -BOX_HL, BOX_HL), cr = clamp(lr, -BOX_HW, BOX_HW); let nf = lf - cf, nr = lr - cr; const dist = Math.hypot(nf, nr); let pen;
      if (dist < 1e-6) { const pf = BOX_HL - Math.abs(lf), pr = BOX_HW - Math.abs(lr); if (pf < pr) { nf = Math.sign(lf) || 1; nr = 0; pen = pf + o.r; } else { nf = 0; nr = Math.sign(lr) || 1; pen = pr + o.r; } }
      else { pen = o.r - dist; nf /= dist; nr /= dist; }
      if (pen <= 0) continue;
      if (o.type === 'bush') { bush = Math.max(bush, pen); continue; }
      if (!best || pen > best.pen) best = { o, pen, nf, nr, cf, cr }; }
    if (!best) break;
    const n = [-(best.nf * fwd[0] + best.nr * rt[0]), -(best.nf * fwd[1] + best.nr * rt[1])];   // от препятствия к машине
    // забор сбивается: удар быстрее 11 км/ч валит секцию 4 м, машина проходит с потерей скорости и без урона (баг 18.12: заборы нельзя было сбить)
    // фонарный столб ломается: удар быстрее 18 км/ч валит его, машина теряет часть скорости и получает вмятину, но не встаёт (баг 18.12)
    if (best.o.type === 'post') { const vIn = -((fwd[0] * car.vx + rt[0] * LAT.vy) * n[0] + (fwd[1] * car.vx + rt[1] * LAT.vy) * n[1]); if (vIn > 5) { knockPole(best.o.o, vIn, best); continue; } }
    if (best.o.type === 'fence') { const vIn = -((fwd[0] * car.vx + rt[0] * LAT.vy) * n[0] + (fwd[1] * car.vx + rt[1] * LAT.vy) * n[1]); if (vIn > 3) { knockFence(best.o.o, best.o.panel, vIn); continue; } }
    LAT.X += n[0] * (best.pen + 0.004); car.x += n[1] * (best.pen + 0.004);
    const V = [fwd[0] * car.vx + rt[0] * LAT.vy, fwd[1] * car.vx + rt[1] * LAT.vy], vn = V[0] * n[0] + V[1] * n[1];
    if (vn < 0) {
      const ty = best.o.type, soft = ty === 'fence' || ty === 'thicket' || ty === 'soft', e = soft ? 0.12 : ty === 'post' ? 0.05 : 0.15, fr = soft ? 0.93 : 0.8;
      const Vt = [(V[0] - vn * n[0]) * fr, (V[1] - vn * n[1]) * fr], V2 = [Vt[0] - e * vn * n[0], Vt[1] - e * vn * n[1]];
      const v0 = car.vx; car.vx = Math.max(-3, V2[0] * fwd[0] + V2[1] * fwd[1]); LAT.vy = V2[0] * rt[0] + V2[1] * rt[1];
      if (Math.abs(v0) > 0.05) { const kw = car.vx / v0; car.wF *= kw; car.wR *= kw; }
      // удар не по центру разворачивает машину
      const nfL = n[0] * fwd[0] + n[1] * fwd[1], nrL = n[0] * rt[0] + n[1] * rt[1];
      LAT.r = clamp((LAT.r || 0) + (best.cf * nrL - best.cr * nfL) * (1 + e) * (-vn) / 2.2 * 0.5, -2.5, 2.5);
      if (!worst || -vn > worst.vn) worst = { vn: -vn, ty, cf: best.cf, cr: best.cr, o: best.o.o }; } }
  if (bush > 0 && car.vx > 2) slowCar(1 - Math.min(0.5, dt * 2.5));   // кусты: продираемся с потерей скорости
  { const q = typeof decorSlowAt === 'function' && decorSlowAt(car.x, LAT.X - cx(car.x)); if (q && car.vx > 2) { slowCar(1 - Math.min(0.5, dt * q.k)); if (GAME.decorSay !== q) { GAME.decorSay = q; say(DECOR_NAME[q.name] || '', 1.2); } } }   // пруд, болото, посевы: вязнем
  // придорожные столбики каждые 25 м — граница дороги, которую видно; пластиковые: сбиваются, машину не бьют
  { const P = GAME.posts || (GAME.posts = {}); for (const s0 of [Math.floor(car.x / 25) * 25, Math.ceil(car.x / 25) * 25]) for (const side of [-1, 1]) {
      const key = s0 * side; if (P[key] || nearFord(s0, 5)) continue; const X = cx(s0) + side * (halfAt(s0) + 1.2), dX = X - LAT.X, dS = s0 - car.x;
      if (Math.abs(dX * fwd[0] + dS * fwd[1]) < BOX_HL + 0.1 && Math.abs(dX * rt[0] + dS * rt[1]) < BOX_HW + 0.1) { P[key] = { t: GAME.t, dir: Math.sign(car.vx) || 1, side }; if (car.vx > 3) { slowCar(0.98); AUDIO.crash(0.12); } } } }
  if (!worst) return;
  const { vn, ty, cf, cr, o: hitO } = worst, zone = Math.abs(cf) > BOX_HL - 0.35 ? (cf > 0 ? 'front' : 'rear') : (cr > 0 ? 'right' : 'left');
  const at = { X: LAT.X + fwd[0] * cf + rt[0] * cr, s: car.x + fwd[1] * cf + rt[1] * cr };
  if (ty === 'fence') { if (vn > 1 && (GAME.scrapeCd || 0) <= 0) { AUDIO.crash(Math.min(0.35, vn / 30)); GAME.scrapeCd = 0.35; } return; }
  if (ty === 'soft') { if (vn > 1 && (GAME.scrapeCd || 0) <= 0) { AUDIO.crash(Math.min(0.3, vn / 35)); GAME.scrapeCd = 0.5; } return; }   // стог, изгородь, насыпь: держат без урона
  if (ty === 'thicket') { if (vn > 1 && (GAME.scrapeCd || 0) <= 0) { AUDIO.crash(Math.min(0.25, vn / 40)); GAME.scrapeCd = 0.5; if (vn > 4) say('Дальше чаща, не проехать', 1); } return; }
  if (vn < 1.5) return;   // скользнули вдоль — без урона
  const dmg = Math.min(0.55, 0.008 * vn + 0.0016 * vn * vn);
  AUDIO.crash(Math.min(1, vn / 20)); addDamage(dmg, vn > 4 ? 'Врезались в ' + ((hitO && DECOR_HIT[hitO.t]) || SOLID_NAME[ty]) : '', zone, at);
}
function update(dt) {
  if (!GAME.running || GAME.done) return;
  const steer = (INP.right ? 1 : 0) - (INP.left ? 1 : 0);
  const v = Math.max(0, car.vx), sf = ENVT.surface(car.x), mu = SURF[sf].mu;
  const air = !car.contact[0] && !car.contact[1];
  GAME.skidLat = air ? 0 : lateral(dt, v, mu, steer);
  if (GAME.skidLat > 0.5 && v > 10) say('Занос!', 0.4);
  emitSkids(dt, air); emitTracks(air);
  // подсказка: на переднем приводе застряли в грязи или снегу
  if (false && car.drive === 'fwd' && INP.gas && v < 3 && LOOSE_FWD[sf] && LOOSE_FWD[sf] < 0.7) { GAME.fwdStuck = (GAME.fwdStuck || 0) + dt; if (GAME.fwdStuck > 1.5 && !GAME.fwdSaid) { GAME.fwdSaid = true; say('Передний привод буксует: включи полный (ПРИВОД)', 2.6); } } else GAME.fwdStuck = 0;
  // задний ход: стоим и держим тормоз секунду — включается R (короче нельзя: игрок, ждущий на тормозе встречную, поехал бы назад), тормоз работает как газ назад, газ тормозит; газ на месте — снова D
  // задний ход: на месте (до 3 км/ч) держим тормоз 0,45 с — или жмём чип R (клавиша V) на скорости до 7 км/ч
  if (!car.rev && GAME.running && Math.abs(car.vx) < 0.8 && INP.brake && !INP.gas) { GAME.revHold = (GAME.revHold || 0) + dt; if (GAME.revHold > 0.45) setRev(true); } else if (!car.rev) GAME.revHold = 0;
  if (car.rev && INP.gas && car.vx > -1.0) setRev(false);   // почти остановились — снова вперёд
  if (!car.rev) autoBox();
  let thr = INP.gas ? 1 : 0, brk = INP.brake ? 1 : 0;
  if (car.rev) { thr = INP.brake ? 1 : 0; brk = INP.gas ? 1 : 0; }
  if (GAME.cruise) {   // круиз: держит разрешённую скорость, заранее сбавляет перед зоной, бродом и трамплином; тормоз выключает, газ — обгон
    if (INP.brake) { GAME.cruise = false; cruiseBtn(); say('Круиз-контроль выключен', 1.2); }
    else if (!INP.gas) { const tgt = cruiseTarget(), k = kmh(); GAME.cruiseT = tgt; thr = k < tgt - 1 ? clamp((tgt - k) / 8, 0.25, 1) : 0; brk = k > tgt + 5 ? clamp((k - tgt - 5) / 15, 0.15, 0.6) : 0; }
  }
  stepGame(dt, { thr, brk });
  if (GAME.done) return;
  GAME.skid = Math.max(GAME.skid, ['asphalt', 'wet', 'packed', 'ice'].includes(sf) ? GAME.skidLat : 0);
  const vyW = LAT.vy || 0;
  const vs = car.vx < 0 ? car.vx : v;   // назад машина едет по своему курсу задом
  LAT.X += (vs * Math.sin(LAT.psi) + vyW * Math.cos(LAT.psi)) * dt;
  car.x += (vs * (Math.cos(LAT.psi) - 1) - vyW * Math.sin(LAT.psi)) * dt;
  stepTraffic(dt); emitTrafficSpray(dt);
  knockSigns();
  for (const J of TRACK.jumps) { GAME.jumpWarn = GAME.jumpWarn || {}; if (!GAME.jumpWarn[J.at] && car.x > J.at - 220 && car.x < J.at) { GAME.jumpWarn[J.at] = 1; AUDIO.beep(2); { const d = Math.round((J.at - car.x) / 10) * 10; say(d >= 30 ? 'Впереди трамплин через ' + d + ' м: сбавь до 60' : 'Трамплин прямо впереди: сбавь до 60', 2.8); } } }
  { const P = GAME.police; for (const z of ZONES) { if ((P.zone === z.cam && P.state !== 'idle' && P.ent) || (P.joined && P.joined.has(z.cam))) continue; const ps = z.cam + 8, pX = cx(ps) + halfAt(ps) + 2.4;
      if (Math.abs(ps - car.x) < 3.4 && Math.abs(pX - LAT.X) < 1.9 && car.vx > 1.5) {
        // стоящая полиция — не кирпич: обмен импульсом по массам, её машина отъезжает и крутится, мы теряем часть скорости
        const hx = Math.sin(LAT.psi), hy = Math.cos(LAT.psi), vMe = [car.vx * hx + (LAT.vy || 0) * hy, car.vx * hy - (LAT.vy || 0) * hx];
        let nx = pX - LAT.X, ns = ps - car.x; const nl = Math.hypot(nx, ns) || 1; nx /= nl; ns /= nl; const vn = vMe[0] * nx + vMe[1] * ns;
        const m1 = CAR.m, m2 = 1900, eR = 0.2, J = (1 + eR) * Math.max(0, vn) / (1 / m1 + 1 / m2);
        const e = newPoliceCar(ps, pX, 0.8); e.crashed = true; e.vX = J / m2 * nx; e.vS = J / m2 * ns; e.wT = clamp((nx * (car.x - ps) - ns * (LAT.X - pX)) * J / (m2 * 3.6) * 0.8, -2.5, 2.5); traffic.push(e);
        const nv = [vMe[0] - J / m1 * nx, vMe[1] - J / m1 * ns], v0 = car.vx; car.vx = Math.max(0, nv[0] * hx + nv[1] * hy); LAT.vy = nv[0] * hy - nv[1] * hx; if (v0 > 0.5) { const k = car.vx / v0; car.wF *= k; car.wR *= k; }
        AUDIO.crash(Math.min(1, vn / 20)); addDamage(Math.max(0, (vn - 2) * 0.01), 'Врезались в полицию', 'front', { X: LAT.X + nx * 2.2, s: car.x + ns * 2.2 }); e.dmg.right = Math.min(1, Math.max(0, J / m2 - 1) * 0.09);
        P.ent = e; Object.assign(P, { state: 'chase', x: ps, v: 0, t: 0, zone: z.cam });
        GAME.viol = (GAME.viol || 0) + 1; say('Врезались в полицию: погоня!', 2.2); break; } } }
  const d = LAT.X - cx(car.x);
  collideWorld(dt);
  GAME.scrapeCd = Math.max(0, (GAME.scrapeCd || 0) - dt);
  // обочина (2,2 м щебня или наката за краем) не бьёт машину; дальше, по траве и грязи, на скорости выше 60 машина изнашивается, но не больше чем до 50%
  const off = Math.abs(d) > halfAt(car.x) + 2.2;
  if (Math.abs(d) > halfAt(car.x) + 0.3 && baseSurf(car.x) === 'asphalt' && v > 8) { GAME.shoulderT = (GAME.shoulderT || 0) + dt; if (GAME.shoulderT > 1.0) { GAME.shoulderT = -3; policeSaw('езда по обочине'); } } else if ((GAME.shoulderT || 0) > 0) GAME.shoulderT = 0; else GAME.shoulderT = Math.min(0, (GAME.shoulderT || 0) + dt);
  if (off && v > 2) { GAME.dirt = Math.min(1, GAME.dirt + dt * 0.08); if (v > 17 && GAME.dmg < 0.5) addDamage(dt * (v - 17) * 0.0009, 'Вылет', 'under'); if (!offSaid && v > 17) { say('Съехали с дороги: на скорости машина бьётся', 1.6); offSaid = true; } }
  else if (!off) offSaid = false;
}
// вмятины своей машины: точка удара в координатах машины (x вперёд, z вправо, y вверх, метры), направление внутрь кузова и глубина.
// Удар рядом со старой вмятиной углубляет её, а не плодит новую; вмятин не больше 16. 3D гнёт по ним кузов, бьёт фары и стёкла.
const CAR_HL = 2.4, CAR_HW = 0.95;
function dentLocal(zone, at) {
  if (zone === 'under') return null;
  let x, z, y = zone === 'roof' ? 1.5 : 0.55 + Math.random() * 0.45;
  if (at) { const hx = Math.sin(LAT.psi), hy = Math.cos(LAT.psi), dX = at.X - LAT.X, dS = at.s - car.x; x = dS * hy + dX * hx; z = dX * hy - dS * hx; }
  else { const r = Math.random() * 2 - 1; x = zone === 'front' ? CAR_HL : zone === 'rear' ? -CAR_HL : r * 1.8; z = zone === 'left' ? -CAR_HW : zone === 'right' ? CAR_HW : r * 0.6; }
  x = clamp(x, -CAR_HL, CAR_HL); z = clamp(z, -CAR_HW, CAR_HW);
  if (zone === 'roof') return { x: clamp(x, -1.6, 0.8), y, z: z * 0.6, dx: 0, dy: -1, dz: 0 };
  // точку прижимаем к ближайшей грани кузова: перед/зад или борт
  if (zone === 'front' || zone === 'rear' || (zone !== 'left' && zone !== 'right' && Math.abs(x) / CAR_HL > Math.abs(z) / CAR_HW)) { const sx = zone === 'rear' ? -1 : zone === 'front' ? 1 : Math.sign(x) || 1; return { x: sx * (CAR_HL - 0.05), y, z, dx: -sx, dy: -0.12, dz: -z * 0.25 }; }
  const sz = zone === 'left' ? -1 : zone === 'right' ? 1 : Math.sign(z) || 1; return { x, y, z: sz * (CAR_HW - 0.02), dx: -x * 0.08, dy: -0.05, dz: -sz };
}
function addDent(x, zone, at) {
  if (x < 0.004) return; const p = dentLocal(zone, at); if (!p) return; const D = GAME.dents || (GAME.dents = []);
  const near = D.find(d => Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z) < 0.45);
  if (near) near.k = Math.min(1, near.k + x * 2.4);
  else { D.push({ ...p, k: Math.min(1, 0.06 + x * 2.4), seed: Math.random() }); if (D.length > 16) { D.sort((a, b) => b.k - a.k); D.length = 16; } }
  checkParts();
}
// отлетающие детали: сильная вмятина в бампере срывает бампер, удар в борт у передней двери — зеркало. Деталь отлетает один раз за заезд.
const PART_NAME = { bumperF: 'передний бампер', bumperR: 'задний бампер', mirrorL: 'левое зеркало', mirrorR: 'правое зеркало' };
function checkParts() {
  const P = GAME.parts || (GAME.parts = {});
  for (const d of GAME.dents) {
    const key = d.x > 2.0 && d.k > 0.42 ? 'bumperF' : d.x < -2.0 && d.k > 0.42 ? 'bumperR' : Math.abs(d.z) > 0.85 && d.x > 0.2 && d.x < 1.7 && d.k > 0.3 ? (d.z < 0 ? 'mirrorL' : 'mirrorR') : null;
    if (key && !P[key]) { P[key] = { t: GAME.t, k: d.k, z: d.z }; if (key.startsWith('bumper')) say('Отлетел ' + PART_NAME[key], 1.6); }
  }
}
function spawnDebris(x, zone, at, colOther) {
  const hx = Math.sin(LAT.psi), hy = Math.cos(LAT.psi), loc = { front: [2.3, 0], rear: [-2.4, 0], left: [0, -0.95], right: [0, 0.95], roof: [0, 0], under: [0, 0] }[zone] || [0, 0];
  const X = at ? at.X : LAT.X + hx * loc[0] + hy * loc[1], S = at ? at.s : car.x + hy * loc[0] - hx * loc[1], n = Math.min(45, 8 + x * 100);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 2 + Math.random() * 6;
    GAME.debris.push({ X, s: S, vX: Math.cos(a) * sp, vS: car.vx * 0.5 + Math.sin(a) * sp, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 20,
      col: Math.random() < 0.4 ? 'rgba(215,235,245,.9)' : Math.random() < 0.5 ? '#1c1c1e' : (colOther || GAME.color), sz: 0.05 + Math.random() * 0.12, life: 3 + Math.random() * 3 }); }
}
// знаки: общий список для обоих видов; сбитый знак лежит, машине почти ничего
function signList() { const L = []; ZONES.forEach(z => L.push([z.from, 'limit'], [z.cam, 'cam'], [z.to, 'end'], [z.from - 300, 'camwarn'])); TRACK.jumps.forEach(J => L.push([J.at - 150, 'jump']));
  settlementSigns().forEach(q => L.push(q)); FORDS.forEach(F => L.push([F.from - 120, 'ford'], [F.from - 50, 'ford'])); return L; }
const signX = (s) => cx(s) + halfAt(s) + 1.4;
function knockSigns() { GAME.knock = GAME.knock || {};
  for (const [s, kd] of signList()) { if (Math.abs(s - car.x) > 2.6 || GAME.knock[kd + s]) continue; const X = signX(s); if (Math.abs(LAT.X - X) > 1.15) continue;
    GAME.knock[kd + s] = { side: Math.sign(LAT.X - cx(s)) || 1 }; slowCar(0.94); AUDIO.crash(0.22); addDamage(0.006, '', 'front'); say('Сбили знак', 1);
    spawnDebris(0.05, 'front', { X, s }, '#bfc4c8'); } }
// разрешённая скорость: в зоне — её лимит, вне посёлков — 90; впереди зона, брод или трамплин — сбавляем заранее
const OPEN_LIMIT = 90;
function cruiseTarget() { const v = car.vx, z0 = ZONES.find(z => car.x >= z.from && car.x <= z.to); let tgt = z0 ? z0.limit : OPEN_LIMIT;
  const need = (lim, dist) => { const vl = lim / 3.6; return dist > 0 && dist < Math.max(0, v * v - vl * vl) / (2 * 2.5) + 15; };
  for (const z of ZONES) if (need(z.limit, z.from - car.x)) tgt = Math.min(tgt, z.limit);
  for (const F of FORDS) if (need(30, F.from - car.x) || (car.x >= F.from - 2 && car.x <= F.to)) tgt = Math.min(tgt, 30);
  for (const J of TRACK.jumps) if (need(55, J.at - car.x)) tgt = Math.min(tgt, 55);
  return tgt; }
function cruiseBtn() { const b = document.querySelector('[data-act=cruise]'); if (b) b.classList.toggle('awd', !!GAME.cruise); }
TAP.cruise = () => { if (!GAME.running || GAME.done) return; GAME.cruise = !GAME.cruise; cruiseBtn(); say(GAME.cruise ? 'Круиз-контроль: держу разрешённую скорость. Тормоз — выключить' : 'Круиз-контроль выключен', 1.6); };
// сбросить скорость вместе с колёсами: иначе колёса крутятся по-старому и мотор уходит в перекрут
function slowCar(k) { car.vx *= k; car.wF *= k; car.wR *= k; }
canReach = (can) => Math.abs(LAT.X - (cx(can[0]) + can[1])) < 1.6 && car.y - ground(car.x) < 1.3;
// заменяем окружение физики на вариант с обочиной
const _stepGame = stepGame;
stepGame = function (dt, inp) {
  if (!GAME.running || GAME.done) return;
  const save = ENVF.surface; ENVF.surface = ENVT.surface; _stepGame(dt, inp); ENVF.surface = save;
};

function render90(c, W, H) {
  const u = Math.min(W, H) / 26, base = Math.min(W / 34, H / 50), vc = Math.max(0, car.vx), want = base / (1 + Math.pow(vc / 26, 1.15));
  ppmS = ppmS ? ppmS + (want - ppmS) * 0.035 : want; LAT.camK = (LAT.camK ?? 0) + (clamp(vc / 50, 0, 1) - (LAT.camK ?? 0)) * 0.03;
  const ppm = ppmS, s0 = car.x, carSY = DESK ? H * (0.74 + 0.1 * LAT.camK) : Math.min(H * (0.72 + 0.12 * LAT.camK), H - 17 * hudUnit()), L = daylight(), season = seasonAt(s0);
  const camX = LAT.X * 0.6 + cx(s0) * 0.4;
  const SX = (X) => W / 2 + (X - camX) * ppm, SYs = (s) => carSY - (s - s0) * ppm;
  // земля, поля, обочины, дорога, река
  drawGround(c, W, H, ppm, s0, carSY, camX, L);
  const sA0 = s0 - (H - carSY) / ppm, sB0 = s0 + carSY / ppm;
  drawObjectsFlat(c, W, H, ppm, s0, carSY, camX, sA0, sB0);
  const trees = collectTrees(W, H, ppm, s0, carSY, camX);
  drawTreeShadows(c, trees, W, ppm, s0, carSY, camX);
  drawObjects90(c, W, H, ppm, s0, carSY, camX, sA0, sB0);
  // старт, финиш
  for (const sl of [6, TRACK_LEN]) { const y = SYs(sl); if (y > -20 && y < H + 20) { for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#111' : '#fff'; const RH = halfAt(sl); c.fillRect(SX(cx(sl) - RH) + i * RH * 2 * ppm / 12, y - 0.3 * ppm, RH * 2 * ppm / 12 + 1, 0.6 * ppm); } } }
  // листья на дороге осенью
  const sA = Math.floor(s0 - (H - carSY) / ppm), sB = Math.ceil(s0 + carSY / ppm);
  for (let s = sA; s <= sB; s++) {
    const se = seasonAt(s); if (se > 1.5) continue;
    for (let k = 0; k < 3; k++) {
      if (hash(s * 3.1 + k) > 0.55 * (1.5 - se)) continue;
      const X = cx(s) + (hash(s * 7.7 + k) - 0.5) * (halfAt(s) * 2 + 2), y = SYs(s + hash(s + k * 9));
      c.fillStyle = ['#e2b23a', '#d6752b', '#b8452a', '#c99a32'][k + (s & 1)]; c.beginPath(); c.ellipse(SX(X), y, 0.09 * ppm, 0.05 * ppm, hash(s * k + 1) * 3, 0, 7); c.fill();
    }
  }
  // знаки и камеры у обочины
  for (const [s, kd, nm] of settlementSigns()) { const y = SYs(s); if (y < -40 || y > H + 40) continue; const x = SX(cx(s) + halfAt(s) + 1.6); c.font = '700 ' + 1.0 * ppm + 'px system-ui'; const tw = c.measureText(nm).width + 0.6 * ppm;
    c.fillStyle = '#fff'; c.fillRect(x - tw / 2, y - 0.6 * ppm, tw, 1.2 * ppm); c.strokeStyle = '#111'; c.lineWidth = 1; c.strokeRect(x - tw / 2, y - 0.6 * ppm, tw, 1.2 * ppm); c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nm, x, y);
    if (kd === 'townEnd') { c.strokeStyle = '#d0202a'; c.lineWidth = 0.12 * ppm; c.beginPath(); c.moveTo(x - tw / 2, y + 0.6 * ppm); c.lineTo(x + tw / 2, y - 0.6 * ppm); c.stroke(); } }
  const signs = []; ZONES.forEach(z => signs.push([z.from, 'limit'], [z.cam, 'cam'], [z.to, 'end']));
  for (const [s, kd] of signs) { if (GAME.knock && GAME.knock[kd + s]) continue;
    const y = SYs(s); if (y < -40 || y > H + 40) continue; const x = SX(cx(s) + halfAt(s) + 1.6), r = 1.2 * ppm;
    c.fillStyle = '#666'; c.fillRect(x - 0.06 * ppm, y, 0.12 * ppm, 0.5 * ppm);
    if (kd === 'cam') { c.fillStyle = '#2b5fb0'; c.fillRect(x - r, y - r, 2 * r, 2 * r); c.fillStyle = '#fff'; c.fillRect(x - r * .5, y - r * .3, r, r * .6); }
    else { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.lineWidth = 0.1 * ppm; c.strokeStyle = kd === 'limit' ? '#d0202a' : '#333'; c.stroke(); if (kd === 'limit') { c.fillStyle = '#111'; c.font = '800 ' + 0.5 * ppm + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String((ZONES.find(z => z.from === s) || { limit: 60 }).limit), x, y); } else { c.beginPath(); c.moveTo(x - r * .7, y + r * .7); c.lineTo(x + r * .7, y - r * .7); c.stroke(); } }
  }
  // трамплин на гребне 600–660 м
  for (const J of TRACK.jumps) for (let k = 0; k < 6; k++) { const sx = J.at - 12 - k * 8, y = SYs(sx); if (y < -20 || y > H + 20) continue; const RH = halfAt(sx); c.fillStyle = k % 2 ? '#111' : '#f5b800'; c.fillRect(SX(cx(sx) - RH), y - 1.2 * ppm, 2 * RH * ppm, 1.2 * ppm); }
  for (const J of TRACK.jumps) for (let sx = J.at - 4; sx < J.at + J.len + 4; sx += 1) { const y = SYs(sx); if (y < -10 || y > H + 10) continue; const k = (sx - J.at) / J.len; c.fillStyle = k < 0.5 ? `rgba(255,255,255,${0.10 + 0.25 * k})` : `rgba(0,0,0,${0.35 * (k - 0.5)})`; c.fillRect(SX(cx(sx) - halfAt(sx)), y - ppm / 2, 2 * halfAt(sx) * ppm, ppm + 1); }
  for (const J of TRACK.jumps) { const y = SYs(J.at - 150); if (y > -40 && y < H + 40) { const x = SX(cx(J.at - 150) + halfAt(J.at - 150) + 1.4); c.fillStyle = '#f2c230'; c.fillRect(x - 1.1 * ppm, y - 0.4 * ppm, 2.2 * ppm, 0.8 * ppm); c.fillStyle = '#111'; c.font = '700 ' + 0.45 * ppm + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ТРАМПЛИН', x, y); } }
  // канистры
  for (const can of CANS) { if (GAME.cans[can[0]]) continue; const y = SYs(can[0]); if (y < -30 || y > H + 30) continue; const x = SX(cx(can[0]) + can[1]);
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x - 0.3 * ppm + 3, y - 0.4 * ppm + 3, 0.6 * ppm, 0.8 * ppm); c.fillStyle = '#d02a1f'; c.fillRect(x - 0.3 * ppm, y - 0.4 * ppm, 0.6 * ppm, 0.8 * ppm); c.fillStyle = '#ffd36b'; c.fillRect(x - 0.1 * ppm, y - 0.55 * ppm, 0.2 * ppm, 0.15 * ppm); }
  // встречные и попутные машины
  tScreen = []; const blinkOn = (GAME.t % 0.8) < 0.4;
  for (const t of traffic) {
    const y = SYs(t.s); if (y < -16 * ppm || y > H + 16 * ppm) continue;
    const x = SX(tPos(t)), ang = tYaw(t);
    c.save(); c.translate(x, y); c.rotate(ang); drawTrafficCar(c, t, ppm, blinkOn); c.restore();
    tScreen.push({ x, y, ang, t });
  }
  for (const sp of policeSpots()) { const y = SYs(sp.s); if (y < -8 * ppm || y > H + 8 * ppm) continue; const X = sp.chase ? (GAME.police.X || laneXc(sp.s, 1, 1)) : cx(sp.s) + halfAt(sp.s) + 2.4;
    c.save(); c.translate(SX(X), y); c.rotate(Math.atan((cx(sp.s + 1) - cx(sp.s - 1)) / 2)); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(-0.7 * ppm, -2.2 * ppm, 1.85 * ppm, 4.8 * ppm); drawPoliceRoof(c, ppm, sp.chase && (GAME.t % 0.4) < 0.2); c.restore(); }
  // брызги и вылетающие листья
  const v = car.vx, sf = ENVT.surface(s0);
  emitSpray(sf, v, s0);
  if (season < 1.5 && v > 10 && Math.random() < 0.5) tLeaves.push({ s: s0 - 2.2, X: LAT.X + (Math.random() - 0.5) * 2, vs: v * 0.4, vX: (Math.random() - 0.5) * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, life: 1.5, col: ['#e2b23a', '#d6752b', '#b8452a'][Math.floor(Math.random() * 3)] });
  const dt = 1 / 60;
  stepSpray(dt);
  for (const p of tLeaves) { p.s += p.vs * dt; p.vs *= 0.97; p.X += (p.vX + ENV.wind) * dt; p.rot += p.vr * dt; p.life -= dt; }
  tSpray = tSpray.filter(p => p.life > 0).slice(-200); tLeaves = tLeaves.filter(p => p.life > 0).slice(-120);
  tSpray.forEach(p => { c.fillStyle = p.col; c.globalAlpha = Math.min(1, p.life * 2.5) * (p.a || 1); c.beginPath(); c.arc(SX(p.X), SYs(p.s), p.r * ppm, 0, 7); c.fill(); });
  drawPuffsFlat(c, SX, SYs, ppm);
  tLeaves.forEach(p => { c.save(); c.translate(SX(p.X), SYs(p.s)); c.rotate(p.rot); c.fillStyle = p.col; c.globalAlpha = Math.min(1, p.life); c.beginPath(); c.ellipse(0, 0, 0.1 * ppm, 0.05 * ppm, 0, 0, 7); c.fill(); c.restore(); });
  c.globalAlpha = 1;
  // машина: в слое нос справа, на экране нос вверх
  const body = getTinted(GAME.color).top, cxp = SX(LAT.X), cyp = carSY, hAir = Math.max(0, car.y - ground(car.x) - 0.62), sc = 1 + hAir * 0.12;
  c.save(); c.translate(cxp, cyp); c.rotate(LAT.psi - Math.PI / 2);
  c.fillStyle = 'rgba(0,0,0,' + (0.3 / (1 + hAir)) + ')'; c.beginPath(); c.ellipse((0.1 + hAir * 0.5) * ppm, (0.1 + hAir * 0.5) * ppm, 2.5 * ppm, 1.0 * ppm, 0, 0, 7); c.fill();
  c.scale(sc, sc);
  const ix = FRAME.x0 * ppm, iy = -1.1 * ppm, iw = FRAME.w * ppm, ih = 2.2 * ppm, Z = GAME.zones, fC = Z.front * 0.45 * ppm, rC = Z.rear * 0.35 * ppm;
  const layer = (img, a) => { if (a <= 0.01) return; c.globalAlpha = Math.min(1, a); crumpleDraw(c, img, ix, iy, iw, ih, fC, rC); c.globalAlpha = 1; };
  layer(body, 1); layer(ART.topDirt, GAME.dirt * 0.8);
  for (const k of ['front', 'rear', 'left', 'right', 'roof']) layer(ART.topZ[k], Z[k] * 1.4);
  const crackA = clamp(Math.max((Z.front - 0.3) / 0.4, (Z.roof - 0.2) / 0.4), 0, 1);
  if (crackA > 0) { c.globalAlpha = crackA; const cw = 0.9 * ppm; c.drawImage(ART.crack, 0.62 * ppm - cw / 2, -cw / 2, cw, cw); c.globalAlpha = 1; }
  // разбитые фары и фонари: тёмные пятна на углах
  c.fillStyle = 'rgba(20,20,22,.85)';
  if (GAME.lightsF < 2) c.fillRect((2.2 - Z.front * 0.26) * ppm, 0.55 * ppm, 0.2 * ppm, 0.3 * ppm); if (GAME.lightsF < 1) c.fillRect((2.2 - Z.front * 0.26) * ppm, -0.85 * ppm, 0.2 * ppm, 0.3 * ppm);
  if (GAME.lightsR < 2) c.fillRect((-2.5 + Z.rear * 0.2) * ppm, 0.5 * ppm, 0.12 * ppm, 0.3 * ppm); if (GAME.lightsR < 1) c.fillRect((-2.5 + Z.rear * 0.2) * ppm, -0.8 * ppm, 0.12 * ppm, 0.3 * ppm);
  if (GAME.snowRoof > 0.02) {
    c.globalAlpha = Math.min(1, GAME.snowRoof * 1.2); c.fillStyle = '#f6f9fb';
    c.beginPath(); c.roundRect ? c.roundRect(-1.85 * ppm, -0.62 * ppm, 1.95 * ppm, 1.24 * ppm, 0.3 * ppm) : c.rect(-1.85 * ppm, -0.62 * ppm, 1.95 * ppm, 1.24 * ppm); c.fill();
    c.globalAlpha = 1;
  }
  if (INP.brake && GAME.running) { c.fillStyle = 'rgba(255,40,30,.95)'; const rx = (-2.44 + Z.rear * 0.2) * ppm; if (GAME.lightsR > 0) c.fillRect(rx, -0.78 * ppm, 0.06 * ppm, 0.32 * ppm); if (GAME.lightsR > 1) c.fillRect(rx, 0.46 * ppm, 0.06 * ppm, 0.32 * ppm); }
  c.restore();
  smokeStep(c, cxp + Math.sin(LAT.psi) * 1.6 * ppm, cyp - Math.cos(LAT.psi) * 1.6 * ppm, ppm, 1 / 60);
  for (const p of GAME.debris) { p.X += p.vX / 60; p.s += p.vS / 60; p.vX *= 0.96; p.vS *= 0.96; p.rot += p.vr / 60; p.vr *= 0.95; p.life -= 1 / 60; }
  GAME.debris = GAME.debris.filter(p => p.life > 0 && Math.abs(p.s - car.x) < 120).slice(-200);
  for (const p of GAME.debris) { c.save(); c.translate(SX(p.X), SYs(p.s)); c.rotate(p.rot); c.globalAlpha = Math.min(1, p.life); c.fillStyle = p.col; c.fillRect(-p.sz * ppm / 2, -p.sz * ppm / 3, p.sz * ppm, p.sz * ppm * 0.66); c.restore(); }
  c.globalAlpha = 1;
  // кроны деревьев выше машины
  drawTreeCrowns(c, trees, W, ppm, s0, carSY, camX);
  // осадки
  if (ENV.weather === 'snow' && ENV.wInt > 0.05) {
    while (tFlakes.length < 220 * ENV.wInt) tFlakes.push({ x: Math.random() * W, y: Math.random() * H, z: 0.3 + Math.random() });
    c.fillStyle = 'rgba(255,255,255,.9)';
    for (const f of tFlakes) { f.y += (v * ppm * 0.9 * f.z + 20) * dt; f.x += (ENV.wind * 12 + Math.sin(GAME.t + f.z * 9) * 10) * dt; if (f.y > H) { f.y = -5; f.x = Math.random() * W; } if (f.x > W) f.x -= W; c.beginPath(); c.arc(f.x, f.y, (1 + f.z * 1.8) * DPR, 0, 7); c.fill(); }
  } else tFlakes.length = Math.max(0, tFlakes.length - 5);
  if (rainAmt() > 0.05) {
    while (tDrops.length < 200 * ENV.wInt) tDrops.push({ x: Math.random() * W, y: Math.random() * H, z: 0.4 + Math.random() * 0.8 });
    c.strokeStyle = 'rgba(200,215,230,.5)'; c.lineWidth = DPR;
    for (const d of tDrops) { d.y += (300 + v * ppm * 0.6) * d.z * dt; if (d.y > H) { d.y = -10; d.x = Math.random() * W; } c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x + 2, d.y + 10 * d.z * DPR); c.stroke(); }
  } else tDrops.length = Math.max(0, tDrops.length - 5);
  const fog = ENV.weather === 'fog' ? ENV.wInt : isPrecip() ? ENV.wInt * 0.3 : 0;
  if (fog > 0) { const g = c.createLinearGradient(0, 0, 0, H); const fc = L > 0.4 ? '225,230,235' : '50,55,65'; g.addColorStop(0, `rgba(${fc},${fog * 0.85})`); g.addColorStop(0.6, `rgba(${fc},${fog * 0.25})`); g.addColorStop(1, `rgba(${fc},${fog * 0.1})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  topNight(c, W, H, cxp, cyp, ppm, L);
  if (ENV.flash > 0) { c.fillStyle = `rgba(255,255,255,${ENV.flash * 2})`; c.fillRect(0, 0, W, H); }
  drawHUDTop(c, W, H);
}
let tDark = null;
function topNight(c, W, H, x, y, ppm, L) {
  const a = (1 - L) * 0.62; if (a < 0.03) return;
  if (!tDark) tDark = document.createElement('canvas');
  const w = Math.ceil(W / 2), h = Math.ceil(H / 2); if (tDark.width !== w) { tDark.width = w; tDark.height = h; }
  const d = tDark.getContext('2d'); d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h); d.fillStyle = `rgba(3,6,18,${a})`; d.fillRect(0, 0, w, h);
  d.globalCompositeOperation = 'destination-out';
  d.save(); d.translate(x / 2, y / 2); d.rotate(LAT.psi);
  const beam = GAME.lightsF / 2, far = 28 * ppm / 2, g = d.createLinearGradient(0, -2.4 * ppm / 2, 0, -far); g.addColorStop(0, `rgba(0,0,0,${beam})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = g; d.beginPath(); const half1 = GAME.lightsF === 1; d.moveTo(-0.7 * ppm / 2, -2.3 * ppm / 2); d.lineTo((half1 ? -0.1 : 0.7) * ppm / 2, -2.3 * ppm / 2); d.lineTo(far * (half1 ? 0.05 : 0.45), -far); d.lineTo(-far * 0.45, -far); d.closePath(); if (GAME.lightsF > 0) d.fill();
  // свет фар у трафика
  d.restore();
  for (const q of tScreen) { d.save(); d.translate(q.x / 2, q.y / 2); d.rotate(q.ang); const fl = 16 * ppm / 2, y0 = -q.t.len * ppm / 4, gg = d.createLinearGradient(0, y0, 0, y0 - fl); gg.addColorStop(0, 'rgba(0,0,0,.9)'); gg.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = gg; d.beginPath(); d.moveTo(-q.t.wid * ppm / 4, y0); d.lineTo(q.t.wid * ppm / 4, y0); d.lineTo(fl * 0.4, y0 - fl); d.lineTo(-fl * 0.4, y0 - fl); d.fill(); d.restore(); }
  d.save(); d.translate(x / 2, y / 2); d.rotate(LAT.psi);
  const g2 = d.createRadialGradient(0, 0, 0, 0, 0, 3.5 * ppm / 2); g2.addColorStop(0, 'rgba(0,0,0,.6)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = g2; d.fillRect(-4 * ppm, -4 * ppm, 8 * ppm, 8 * ppm);
  d.restore();
  // тени: машины в конусах фар не пропускают свет; кузова темнее земли в свете
  { const half = (p) => [p[0] / 2, p[1] / 2], rect = (cx0, cy0, ang, len, wid) => { const s = Math.sin(ang), co = Math.cos(ang), o = []; for (const [a2, b2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const lx = b2 * wid / 2, ly = a2 * len / 2; o.push([cx0 + lx * co - ly * s, cy0 + lx * s + ly * co]); } return o; };
    const bodies = [{ id: 'me', c: rect(x, y, LAT.psi, 4.84 * ppm, 1.95 * ppm) }].concat(tScreen.map(q => ({ id: q.t, c: rect(q.x, q.y, q.ang, q.t.len * ppm, q.t.wid * ppm) })));
    const srcs = []; if (GAME.lightsF > 0) srcs.push({ id: 'me', p: [x + Math.sin(LAT.psi) * 2.4 * ppm, y - Math.cos(LAT.psi) * 2.4 * ppm], dir: [Math.sin(LAT.psi), -Math.cos(LAT.psi)], far: 30 * ppm });
    for (const q of tScreen) srcs.push({ id: q.t, p: [q.x + Math.sin(q.ang) * q.t.len * ppm / 2, q.y - Math.cos(q.ang) * q.t.len * ppm / 2], dir: [Math.sin(q.ang), -Math.cos(q.ang)], far: 17 * ppm });
    d.globalCompositeOperation = 'source-over';
    for (const S of srcs) for (const b of bodies) { if (b.id === S.id) continue; const cxm = b.c.reduce((u2, p) => u2 + p[0], 0) / 4, cym = b.c.reduce((u2, p) => u2 + p[1], 0) / 4, dx = cxm - S.p[0], dy = cym - S.p[1];
      if (dx * S.dir[0] + dy * S.dir[1] <= 0 || Math.hypot(dx, dy) > S.far) continue;
      const pts = []; for (const c2 of b.c) { const ex = c2[0] - S.p[0], ey = c2[1] - S.p[1], l = Math.hypot(ex, ey) || 1; pts.push(half(c2), half([c2[0] + ex / l * S.far, c2[1] + ey / l * S.far])); }
      const gs = d.createLinearGradient(S.p[0] / 2, S.p[1] / 2, (S.p[0] + S.dir[0] * S.far) / 2, (S.p[1] + S.dir[1] * S.far) / 2); gs.addColorStop(0, `rgba(3,6,18,${a * (S.id === 'me' ? GAME.lightsF / 2 : 0.9)})`); gs.addColorStop(1, 'rgba(3,6,18,0)'); d.fillStyle = gs;
      const poly = hull2(pts); d.beginPath(); poly.forEach((p, i) => i ? d.lineTo(p[0], p[1]) : d.moveTo(p[0], p[1])); d.closePath(); d.fill(); }
    d.fillStyle = `rgba(3,6,18,${a * 0.9})`; for (const b of bodies) { d.beginPath(); b.c.forEach((p, i) => i ? d.lineTo(p[0] / 2, p[1] / 2) : d.moveTo(p[0] / 2, p[1] / 2)); d.closePath(); d.fill(); } }
  c.drawImage(tDark, 0, 0, W, H);
  c.save(); c.translate(x, y); c.rotate(LAT.psi); c.globalCompositeOperation = 'lighter';
  for (const sx of [-0.62, 0.62].slice(0, GAME.lightsF)) { const gl = c.createRadialGradient(sx * ppm, -2.75 * ppm, 0, sx * ppm, -2.75 * ppm, 0.6 * ppm); gl.addColorStop(0, `rgba(255,250,230,${a})`); gl.addColorStop(1, 'rgba(255,250,230,0)'); c.fillStyle = gl; c.fillRect((sx - 0.6) * ppm, -3.35 * ppm, 1.2 * ppm, 1.2 * ppm); }
  for (const sx of [-0.62, 0.62].slice(0, GAME.lightsR)) { const gl = c.createRadialGradient(sx * ppm, 2.42 * ppm, 0, sx * ppm, 2.42 * ppm, (INP.brake ? 0.9 : 0.45) * ppm); gl.addColorStop(0, `rgba(255,30,20,${a})`); gl.addColorStop(1, 'rgba(255,30,20,0)'); c.fillStyle = gl; c.fillRect((sx - 1) * ppm, 1.42 * ppm, 2 * ppm, 2 * ppm); }
  c.restore();
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const q of tScreen) { c.save(); c.translate(q.x, q.y); c.rotate(q.ang); const L2 = q.t.len * ppm / 2, w2 = q.t.wid * ppm * 0.34;
    for (const sx of [-w2, w2]) { let g = c.createRadialGradient(sx, -L2, 0, sx, -L2, 0.7 * ppm); g.addColorStop(0, `rgba(255,248,225,${a})`); g.addColorStop(1, 'rgba(255,248,225,0)'); c.fillStyle = g; c.fillRect(sx - ppm, -L2 - ppm, 2 * ppm, 2 * ppm);
      g = c.createRadialGradient(sx, L2, 0, sx, L2, (q.t.braking ? 0.8 : 0.4) * ppm); g.addColorStop(0, `rgba(255,30,20,${a})`); g.addColorStop(1, 'rgba(255,30,20,0)'); c.fillStyle = g; c.fillRect(sx - ppm, L2 - ppm, 2 * ppm, 2 * ppm); }
    c.restore(); }
  c.restore();
}
const _reset = resetGame;
resetGame = function () { _reset(); SKIDS = []; resetTracks(); GAME.poleKnock = new Map(); GAME.poleSeq = 0; GAME.fenceKnock = new Map(); GAME.fenceFall = []; GAME.fenceSeq = 0; skidOn = [false, false, false, false]; GAME.vPrev = undefined; GAME.polDmg = 0; GAME.cruise = false; cruiseBtn(); GAME.knock = {}; GAME.viol = 0; GAME.jumpWarn = {}; GAME.shoulderT = 0; GAME.fwdSaid = false; GAME.fwdStuck = 0; GAME.pitN = 0; LAT.X = laneX(car.x, 1, 1); LAT.psi = 0; LAT.steer = 0; LAT.vy = 0; LAT.r = 0; LAT.delta = 0; LAT.vxPrev = undefined; tLeaves = []; tSpray = []; tPuffs = []; traffic = []; ppmS = 0; };
bindKeys({ ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand' },
  { KeyM: 'mute', KeyR: 'restart', KeyC: 'cam', KeyK: 'cruise', KeyV: 'rev' });
// ===== HUD: стеклянные чипы сверху, круглый прибор внизу между педалями =====
// единица интерфейса от CSS-пикселей: на телефоне ~10 px, на большом экране не больше 13, на маленьком не меньше 8
// компьютер с мышью: педали не нужны (клавиатура), прибор в левом нижнем углу
const DESK = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
function hudUnit() { const cssU = clamp(Math.min(innerWidth, innerHeight * 0.5) / 32, 10, 15); document.documentElement.style.setProperty('--u', cssU + 'px'); return cssU * (DPR || 1); }
const HUD = { rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); },
  glass(c, x, y, w, h, r, a = 0.38) { c.fillStyle = `rgba(12,14,18,${a})`; HUD.rr(c, x, y, w, h, r); c.fill(); },
  txt(c, s, x, y, size, col = '#fff', wt = 700, al = 'left') { c.font = `${wt} ${size}px system-ui`; c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(s, x, y); return c.measureText(s).width; },
  bar(c, x, y, w, h, v, col) { c.fillStyle = 'rgba(255,255,255,.18)'; HUD.rr(c, x, y, w, h, h / 2); c.fill(); c.fillStyle = col; HUD.rr(c, x, y, Math.max(h, w * clamp(v, 0, 1)), h, h / 2); c.fill(); } };
function wrapLines(c, s, maxW) { const words = s.split(' '), out = []; let line = ''; for (const w of words) { const tl = line ? line + ' ' + w : w; if (c.measureText(tl).width > maxW && line) { out.push(line); line = w; } else line = tl; } if (line) out.push(line); return out.slice(0, 2); }
function drawHUDTop(c, W, H) {
  const u = hudUnit(), L = 1.6 * u; c.save();
  // левый чип: время, штраф, бензин, повреждения
  HUD.glass(c, L, L, 13.4 * u, 6.6 * u, 1.4 * u);
  const w1 = HUD.txt(c, fmt(GAME.t), L + u, L + 1.9 * u, 1.55 * u); if (GAME.pen) HUD.txt(c, '+' + GAME.pen + ' с', L + u + w1 + 0.5 * u, L + 1.9 * u, 1.1 * u, '#ff8a7a');
  HUD.txt(c, '⛽', L + u, L + 3.9 * u, 1.0 * u); HUD.bar(c, L + 2.7 * u, L + 3.6 * u, 7.2 * u, 0.55 * u, GAME.fuel / 100, GAME.fuel < 15 ? '#ff5a4d' : '#ffd34d'); HUD.txt(c, Math.round(GAME.fuel) + '%', L + 12.6 * u, L + 3.9 * u, 0.85 * u, '#fff', 600, 'right');
  HUD.txt(c, '🔧', L + u, L + 5.5 * u, 1.0 * u); HUD.bar(c, L + 2.7 * u, L + 5.2 * u, 7.2 * u, 0.55 * u, GAME.dmg, GAME.dmg > 0.6 ? '#ff5a4d' : '#ff9a4d'); HUD.txt(c, Math.round(GAME.dmg * 100) + '%', L + 12.6 * u, L + 5.5 * u, 0.85 * u, '#fff', 600, 'right');
  if (GAME.dmg > 0.01) { HUD.glass(c, L + 14 * u, L, 3.6 * u, 6.6 * u, 1.2 * u, 0.3); hudZones(c, L + 14.9 * u, L + 0.75 * u, 0.62 * u); }
  // поломки — маленькие красные чипы под левым чипом
  const warn = []; if (GAME.flat) warn.push('колесо пробито'); if (GAME.leak && GAME.heat > 0.15) warn.push('мотор ' + Math.round(GAME.heat * 100) + '° из 100'); if (GAME.suspBroken) warn.push('подвеска: до 60'); if (car.stall > 0) warn.push('заглох ' + car.stall.toFixed(1) + ' с');
  let wy = L + 7.2 * u; for (const w of warn) { c.font = `700 ${0.95 * u}px system-ui`; const tw = c.measureText(w).width + 1.6 * u; c.fillStyle = 'rgba(150,25,15,.72)'; HUD.rr(c, L, wy, tw, 2.0 * u, u); c.fill(); HUD.txt(c, w, L + 0.8 * u, wy + 1.0 * u, 0.95 * u, '#ffe1d8'); wy += 2.4 * u; }
  // прогресс трассы — тонкая линия по верхнему краю
  drawProgressTop(c, W, u);
  // правый край: камера и погоня
  const z = ZONES.find(z => car.x > z.from - 320 && car.x < z.cam + 5 && !GAME.cams[z.cam]), P = GAME.police;
  const edge = (yy, s, col, blink) => { c.font = `700 ${1.1 * u}px system-ui`; const w = c.measureText(s).width + 2 * u; HUD.glass(c, W - L - w, yy, w, 2.6 * u, 1.3 * u, blink ? 0.75 : 0.45); c.fillStyle = col; c.fillRect(W - L - w, yy + 0.5 * u, 0.32 * u, 1.6 * u); HUD.txt(c, s, W - L - w + 1.1 * u, yy + 1.3 * u, 1.1 * u); };
  let ey = L; if (z) { const k = kmh(), over = car.x > z.from - 150 && k > z.limit + 20, near = k > z.limit; edge(ey, '📷 ' + z.limit + ' · ' + Math.max(0, Math.round(z.cam - car.x)) + ' м', over ? '#ff4a3a' : near ? '#ffb020' : '#7aa8ff', over && (GAME.t % 0.6) < 0.3); ey += 3.0 * u; }
  if (P.state === 'chase') { edge(ey, '🚓 ' + Math.max(0, Math.round(car.x - P.x)) + ' м', (GAME.t % 0.4) < 0.2 ? '#ff4a3a' : '#4a7aff', false); ey += 3.0 * u; }
  const Jn = TRACK.jumps.find(J => car.x > J.at - 220 && car.x < J.at + 2); if (Jn) { const fast = kmh() > 60; edge(ey, '⚠ трамплин ' + Math.max(0, Math.round(Jn.at - car.x)) + ' м', '#ffb020', fast && (GAME.t % 0.5) < 0.25); ey += 3.0 * u; }
  // сообщение: одна-две строки над машиной, мелко и полупрозрачно
  if (GAME.msgT > 0) { c.font = `700 ${1.3 * u}px system-ui`; const lines = wrapLines(c, GAME.msg, W * 0.8), lw = Math.max(...lines.map(l => c.measureText(l).width)) + 2.4 * u, lh = 1.8 * u, bh = lines.length * lh + 1.0 * u, by = Math.max(H * 0.3, 32.4 * u);
    c.globalAlpha = Math.min(1, GAME.msgT * 3); HUD.glass(c, W / 2 - lw / 2, by, lw, bh, 1.2 * u, 0.55); lines.forEach((l, i) => HUD.txt(c, l, W / 2, by + 0.5 * u + lh * (i + 0.5), 1.3 * u, '#fff', 700, 'center')); c.globalAlpha = 1; }
  // круглый прибор внизу по центру: скорость, передача, обороты, привод
  const R = 3.0 * u, gx = DESK ? L + R + 0.8 * u : W / 2, gy = DESK ? H - R - 2.2 * u : H - 6.6 * u;
  if (DESK) HUD.txt(c, Math.max(0, Math.floor(car.x)) + ' / ' + TRACK_LEN + ' м · ' + SURF[ENVT.surface(car.x)].name + ' · ' + phaseName() + ' ' + clock() + ' · ' + W_NAME[ENV.weather], gx + R + 1.6 * u, gy + R - 0.3 * u, 0.8 * u, 'rgba(255,255,255,.9)', 600, 'left');
  else HUD.txt(c, Math.max(0, Math.floor(car.x)) + ' / ' + TRACK_LEN + ' м · ' + SURF[ENVT.surface(car.x)].name + ' · ' + phaseName() + ' ' + clock() + ' · ' + W_NAME[ENV.weather], gx, gy - R - 1.5 * u, 0.8 * u, 'rgba(255,255,255,.9)', 600, 'center');
  HUD.glass(c, gx - R - 0.6 * u, gy - R - 0.6 * u, 2 * R + 1.2 * u, 2 * R + 1.2 * u, R + 0.6 * u, 0.45);
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, rv = clamp(car.rpm / 7000, 0, 1); c.lineCap = 'round'; c.lineWidth = 0.5 * u;
  c.strokeStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(gx, gy, R - 0.25 * u, a0, a1); c.stroke();
  c.strokeStyle = car.rpm > 6400 ? '#ff5a4a' : '#fff'; c.beginPath(); c.arc(gx, gy, R - 0.25 * u, a0, a0 + (a1 - a0) * rv); c.stroke();
  HUD.txt(c, Math.round(kmh()), gx, gy - 0.35 * u, 1.9 * u, '#fff', 800, 'center'); HUD.txt(c, car.rev ? 'R' : 'D' + (car.gear + 1), gx, gy + 1.25 * u, 0.8 * u, 'rgba(255,255,255,.85)', 700, 'center');
  if (GAME.cruise) HUD.txt(c, 'КК ' + (GAME.cruiseT || ''), gx, gy + 2.2 * u, 0.7 * u, '#9dff8a', 700, 'center');
  c.restore();
}
generateTrack(TRACK_PREF.random ? nextTrackSeed() : TRACK_PREF.seed);
const _startGame = startGame;
startGame = function () { if (TRACK.used && TRACK_PREF.random) generateTrack(nextTrackSeed()); TRACK.used = true; _startGame(); updateTrackUI(); const db = document.querySelector('[data-act=drive]'); if (db) db.classList.remove('awd'); };
function trackSummary() { const v = TRACK.settlements.filter(s => s.type === 'village').map(s => s.name), tw = TRACK.settlements.find(s => s.type === 'town'), p = TRACK.settlements.filter(s => s.type === 'police').length;
  return 'Трасса №' + TRACK.seed + ': ' + [tw && 'город ' + tw.name, v.length && (v.length > 1 ? 'деревни ' : 'деревня ') + v.join(', '), p && (p > 1 ? p + ' поста ДПС' : 'пост ДПС'), FORDS.length && 'бродов: ' + FORDS.length, TRACK.jumps.length && 'трамплин'].filter(Boolean).join(' · '); }
function updateTrackUI() { const m = document.getElementById('trkMode'), i = document.getElementById('trkInfo'); if (!m) return; m.textContent = TRACK_PREF.random ? 'Трасса: каждый раз новая' : 'Трасса: одна и та же'; i.textContent = trackSummary(); }
setTimeout(() => { const m = document.getElementById('trkMode'), n = document.getElementById('trkNew'); if (!m) return;
  m.onclick = () => { TRACK_PREF.random = !TRACK_PREF.random; store('p3_track_random', TRACK_PREF.random ? '1' : '0'); store('p3_track_seed', TRACK.seed); TRACK_PREF.seed = TRACK.seed; updateTrackUI(); };
  n.onclick = () => { generateTrack(nextTrackSeed(true)); TRACK.used = false; resetGame(); updateTrackUI(); };
  updateTrackUI(); }, 0);
function render(c, W, H) { render3d(c, W, H); }
TAP.garage = () => { GAME.running = false; GAME.done = false; AUDIO.silence(); document.getElementById('finish').style.display = 'none'; document.getElementById('start').style.display = 'flex'; resetGame(); drawPreview(); updateTrackUI(); };
const camLabel = () => { const b = document.querySelector('[data-act=cam]'); if (b) b.textContent = '▲' + (TILT.lvl + 1); };
TAP.cam = () => { TILT.lvl = (TILT.lvl + 1) % CAM_LV.length; store('p3_camlvl2', String(TILT.lvl)); camLabel(); };
boot(update, render);
setTimeout(camLabel, 0);
