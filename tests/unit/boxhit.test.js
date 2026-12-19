// Столкновение с трафиком прямоугольниками (стенд проездов 18.12: у кругов скруглённые углы, и угол фуры влезал в середину нашего борта,
// угол машины — в угол соседней на полметра). Полиция после погони уезжает, а не стоит поперёк дороги навсегда.
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'traffic', 'resetGame', 'generateTrack', 'stepTraffic', 'makeCar', 'ground', 'laneXc', 'tPos', 'cx', 'boxHit', 'DIFFK', 'newPoliceCar']);
test('boxHit: угол в угол и угол в борт находит, раздельные не трогает', () => {
  assert.strictEqual(G.boxHit(0, 0, 0, 2.34, 0.95, 3, 0, 0, 2.3, 0.9), null);
  const side = G.boxHit(0, 0, 0, 2.34, 0.95, 1.7, 0, 0.3, 7, 1.27);   // фура под углом у середины борта: кругами здесь была щель
  assert.ok(side && side.depth > 0.2, 'угол фуры в борту: ' + JSON.stringify(side));
  const corner = G.boxHit(0, 0, 0, 2.34, 0.95, 1.29, 3.88 + 0.3, 0, 2.05, 0.87);
  assert.ok(corner && (0 - 1.29) * corner.nx + (0 - 4.18) * corner.ns > 0 && Math.abs(corner.depth - 0.21) < 0.01, 'нормаль от неё к нам, глубина по меньшей оси: ' + JSON.stringify(corner));
});
test('стоящая фура под углом у борта: после шагов кузова не пересекаются глубже 5 см', () => {
  G.generateTrack(7); G.resetGame(); G.GAME.running = true; G.DIFFK.traffic = 0; const S = 700; G.car = G.makeCar(S, G.ground); G.car.vx = 0;
  G.LAT.X = G.laneXc(S, 1, 1); G.LAT.psi = 0; G.LAT.vy = 0; G.LAT.r = 0;
  const t = { s: S + 1, dir: 1, lane: 1, home: 1, lp: 1, lpv: 0, v: 0, vNow: 0, kind: 'truck', len: 14, wid: 2.55, col: '#888', col2: '#888', opt: 0, crashed: true, braking: false, blink: 0, m: 18000, xOff: -1.6, yawOff: 0.35, vX: 0, vS: 0, wT: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 } };
  G.traffic = [t];
  for (let f = 0; f < 30; f++) G.stepTraffic(1 / 60);
  const h = G.boxHit(G.LAT.X, G.car.x, G.LAT.psi, 2.34, 0.95, G.tPos(t), t.s, Math.atan((G.cx(t.s + 1) - G.cx(t.s - 1)) / 2) + t.yawOff, 7, 1.275);
  assert.ok(!h || h.depth < 0.05, 'остаточное проникновение ' + (h && h.depth.toFixed(2)) + ' м');
});
test('погоня кончилась: полицейская машина через 4 с уезжает в поток', () => {
  G.generateTrack(7); G.resetGame(); G.GAME.running = true; G.DIFFK.traffic = 0; const S = 700; G.car = G.makeCar(S, G.ground); G.car.vx = 0; G.LAT.X = G.laneXc(S, 1, 1);
  const e = G.newPoliceCar(S + 20, G.laneXc(S + 20, 1, 1), 0); e.chased = true; G.traffic = [e]; Object.assign(G.GAME.police, { state: 'done', ent: e });
  for (let f = 0; f < 60 * 8; f++) G.stepTraffic(1 / 60);
  assert.ok(e.vNow > 5 && e.s > S + 40, `скорость ${e.vNow.toFixed(1)} м/с, отъехала до ${Math.round(e.s - S)} м`);
});
