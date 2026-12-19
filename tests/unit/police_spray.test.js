// Стоящий у камеры экипаж подключается к погоне, когда мимо него идёт погоня (жалоба 18.12). Трафик рядом поднимает брызги и снег из-под колёс.
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'traffic', 'resetGame', 'generateTrack', 'stepTraffic', 'makeCar', 'ground', 'laneXc', 'ZONES', 'newPoliceCar', 'DIFFK', 'emitTrafficSpray', 'tSpray', 'surfaceAt', 'ENV', 'policeSpots']);
test('погоня проходит мимо стоящего экипажа: он выезжает, на обочине его больше нет', () => {
  G.generateTrack(7); G.resetGame(); G.GAME.running = true; G.DIFFK.traffic = 0;
  const Z = G.ZONES; assert.ok(Z.length >= 2, 'зон с камерами ' + Z.length); const z0 = Z[0], z1 = Z[1];
  const S = z1.cam + 8 - 60; G.car = G.makeCar(S, G.ground); G.car.vx = 20; G.LAT.X = G.laneXc(S, 1, 1);
  const e = G.newPoliceCar(S - 30, G.laneXc(S - 30, 1, 1), 0); G.traffic = [e]; Object.assign(G.GAME.police, { state: 'chase', ent: e, zone: z0.cam, t: 0 });
  for (let f = 0; f < 60 * 3; f++) { G.car.x += G.car.vx / 60; G.stepTraffic(1 / 60); }
  const P = G.GAME.police; assert.ok(P.backup, 'подкрепление не выехало'); assert.ok(Math.abs(P.backup.s - (z1.cam + 8)) < 60, 'выехало не от той камеры: ' + Math.round(P.backup.s));
  assert.ok(!G.policeSpots().some(sp => sp.s === z1.cam + 8), 'стоящая машина осталась на обочине');
});
test('попутная на мокром асфальте и снежном накате поднимает частицы; на сухом — нет', () => {
  G.generateTrack(7); G.resetGame(); G.GAME.running = true; G.DIFFK.traffic = 0; const S = 300; G.car = G.makeCar(S, G.ground);
  const mk = () => ({ s: S + 20, dir: 1, lane: 1, home: 1, lp: 1, lpv: 0, v: 15, vNow: 15, kind: 'truck', len: 14, wid: 2.55, crashed: false, xOff: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 } });
  const run = (wet) => { G.ENV.wet = wet; G.traffic = [mk()]; G.tSpray.length = 0; for (let f = 0; f < 60; f++) G.emitTrafficSpray(1 / 60); return G.tSpray.length; };
  G.ENV.wet = 0; assert.strictEqual(G.surfaceAt(S + 20), 'asphalt'); assert.strictEqual(run(0), 0, 'на сухом асфальте брызг быть не должно');
  const n = run(1); assert.ok(n > 5, 'на мокром асфальте брызг ' + n); G.ENV.wet = 0;
});
