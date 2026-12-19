// Трафик (баг 18.12: машины наезжали друг на друга): дистанция по модели IDM, перестроение в свободный промежуток, на сужении ждут места
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'traffic', 'resetGame', 'generateTrack', 'stepTraffic', 'makeCar', 'ground', 'laneXc', 'tPos', 'tYaw', 'cx', 'halfAt', 'DIFFK', 'LANE', 'TRACK_LEN']);
function drive(seed, secs, k = 1.6) {
  G.generateTrack(seed); G.resetGame(); G.DIFFK.traffic = k; G.car = G.makeCar(150, G.ground); G.GAME.running = true; G.traffic = [];
  const st = { over: 0, overAt: [], changes: 0, minGap: 1e9, cars: 0 }, seen = new Set(), lanes = new Map();
  for (let f = 0; f < secs * 60; f++) { const dt = 1 / 60; G.car.x += 22 * dt; G.LAT.X = G.laneXc(G.car.x, 1, 1); G.car.vx = 22; G.stepTraffic(dt);
    const T = G.traffic.filter(t => !t.crashed && !t.police); st.cars = Math.max(st.cars, T.length);
    for (const t of T) { const l = lanes.get(t); if (l !== undefined && l !== t.lane) st.changes++; lanes.set(t, t.lane); }
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i], b = T[j]; if (a.dir !== b.dir) continue;
      const lat = Math.abs(G.tPos(a) - G.tPos(b)), lon = Math.abs(a.s - b.s) - (a.len + b.len) / 2;
      if (lat < (a.wid + b.wid) / 2 - 0.15) { st.minGap = Math.min(st.minGap, lon); if (lon < -0.05) { /* касание вплотную (зазор 0 ± 5 см) перекрытием не считаем */ const key = [a, b].map(x => G.traffic.indexOf(x)).join(); if (!seen.has(key)) { seen.add(key); st.over++; if (st.overAt.length < 4) st.overAt.push(`${a.s.toFixed(0)} м ${a.kind}/${b.kind} полосы ${a.lp.toFixed(2)}/${b.lp.toFixed(2)} зазор ${lon.toFixed(2)}`); } } } } }
  return st;
}
test('2 минуты плотного трафика на 5 трассах: кузова попутных машин не перекрываются, обгоны есть', () => {
  let changes = 0;
  for (const seed of [7, 3, 99, 42, 5]) { const s = drive(seed, 120); changes += s.changes;
    assert.strictEqual(s.over, 0, `трасса ${seed}: наездов ${s.over}: ${s.overAt.join('; ')}`); assert.ok(s.cars >= 6, `трасса ${seed}: машин мало (${s.cars})`); }
  assert.ok(changes >= 5, 'перестроений за 10 минут: ' + changes);
});
// FR-50: касание до 9 км/ч не авария (баг 18.12: упёрлись в тормозящий грузовик на 7–10 км/ч — +9–13% урона за касание)
function bump(kmhRel, kind = 'truck') {
  G.generateTrack(7); G.resetGame(); G.GAME.running = true; G.GAME.hitCd = 0; const S = 700; G.car = G.makeCar(S, G.ground); G.LAT.X = G.laneXc(S, 1, 1); G.LAT.psi = 0; G.LAT.vy = 0;
  const len = kind === 'truck' ? 14 : 4.5; G.traffic = [{ s: S + (4.84 + len) / 2 + 0.6, dir: 1, lane: 1, home: 1, lp: 1, lpv: 0, v: 10, vNow: 3, kind, len, wid: 2.4, col: '#888', col2: '#888', opt: 0, crashed: false, braking: false, blink: 0, m: 12000, xOff: 0, yawOff: 0, vX: 0, vS: 0, wT: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 } }];
  G.car.vx = 3 + kmhRel / 3.6; const d0 = G.GAME.dmg;
  for (let f = 0; f < 90; f++) { G.car.x += G.car.vx / 60; G.stepTraffic(1 / 60); G.traffic[0].vNow = Math.min(G.traffic[0].vNow, 3); }
  return G.GAME.dmg - d0;
}
test('упёрлись в тормозящий грузовик на 7 и 9 км/ч быстрее его — урона нет; на 30 км/ч — есть', () => {
  assert.strictEqual(bump(7), 0, 'урон на 7 км/ч'); assert.strictEqual(bump(9), 0, 'урон на 9 км/ч'); assert.ok(bump(30) > 0.01, 'на 30 км/ч урона нет: ' + bump(30));
});
// баг 18.12: «трафик меняет ряд, просто сдвигаясь влево» — вбок только на ходу и не быстрее руля, кузов смотрит по ходу
test('перестроение: стоя вбок не едет, на ходу боковая скорость ≤ 0,19 × скорость, кузов повёрнут туда, куда едет (обе стороны)', () => {
  for (const dir of [1, -1]) {
    G.generateTrack(7); G.resetGame(); G.DIFFK.traffic = 0; G.GAME.running = true; G.car = G.makeCar(150, G.ground); G.LAT.X = G.cx(150) - 30;   // только эта машина: без попутных, которых она стала бы обгонять
    let S = 300; while (!(G.halfAt(S) > G.LANE * 1.7 && G.halfAt(S + 90 * dir) > G.LANE * 1.7 && G.halfAt(S - 30 * dir) > G.LANE * 1.7)) S += 10;   // широкий участок: две полосы
    const t = { s: S, dir, lane: 0, home: 0, lp: 0, lpv: 0, v: 0, vNow: 0, kind: 'sedan', len: 4.5, wid: 1.78, col: '#888', col2: '#888', opt: 0, crashed: false, braking: false, blink: 0, m: 1300, xOff: 0, yawOff: 0, vX: 0, vS: 0, wT: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 } };
    G.traffic = [t]; t.lane = 1; const X0 = G.tPos(t); for (let i = 0; i < 60; i++) { t.v = 0; t.vNow = 0; G.stepTraffic(1 / 60); G.car.x = t.s - 200; }
    assert.ok(Math.abs(G.tPos(t) - X0) < 0.05, `стоящая сместилась вбок на ${(G.tPos(t) - X0).toFixed(2)} м`);
    t.v = 14; t.vNow = 14; let maxRatio = 0, wrong = 0;
    for (let i = 0; i < 60 * 5; i++) { G.stepTraffic(1 / 60); G.car.x = t.s - 200; const r = Math.abs(t.latV || 0) / Math.max(1, t.vNow); maxRatio = Math.max(maxRatio, r);
      if (Math.abs(t.latV) > 0.3) { const yaw = G.tYaw(t), road = Math.atan((G.cx(t.s + 1) - G.cx(t.s - 1)) / 2) + (dir < 0 ? Math.PI : 0), hx = Math.sin(yaw) - Math.sin(road); if (Math.sign(hx) !== Math.sign(t.latV)) wrong++; } }
    G.DIFFK.traffic = 1; assert.ok(t.lp > 0.95, `перестроение не завершилось за 5 с (lp=${t.lp.toFixed(2)})`); assert.ok(maxRatio < 0.19, 'боковая/продольная ' + maxRatio.toFixed(2)); assert.strictEqual(wrong, 0, `кадров, где кузов смотрит не туда (dir=${dir}): ${wrong}`); }
});
