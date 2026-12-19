// Занос от ручника (жалоба 18.12: «если ушёл в занос от ручника, выйти невозможно»): кузов вращался вместе со скоростью,
// машину уводило туда, куда смотрел нос, и она врезалась в обочину. Теперь скорость не поворачивается с кузовом: отпустил ручник,
// рулишь против заноса и газуешь — через 4 с машина снова идёт вдоль дороги и разгоняется.
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'INP', 'resetGame', 'generateTrack', 'update', 'makeCar', 'ground', 'laneXc', 'cx', 'DIFFK']);
function spin(kmh, handT) {
  G.generateTrack(1001); G.resetGame(); G.GAME.running = true; G.DIFFK.traffic = 0; const S = 1100; G.car = G.makeCar(S, G.ground); G.LAT.X = G.laneXc(S, 1, 1); G.LAT.psi = 0;
  for (const k of Object.keys(G.INP)) G.INP[k] = false; G.car.vx = kmh / 3.6; G.car.wF = G.car.wR = G.car.vx / 0.36; let maxPsi = 0;
  for (let f = 0; f < 60 * 5; f++) { const t = f / 60; G.INP.hand = t < handT; G.INP.gas = t >= handT;
    if (t < handT) { G.INP.right = true; G.INP.left = false; }
    else { const road = Math.atan((G.cx(G.car.x + 1) - G.cx(G.car.x - 1)) / 2), e = G.LAT.psi - road; G.INP.right = e < -0.05; G.INP.left = e > 0.05; }
    G.update(1 / 60); maxPsi = Math.max(maxPsi, Math.abs(G.LAT.psi)); }
  return { psi: Math.abs(G.LAT.psi), maxPsi, v: G.car.vx * 3.6, dev: Math.abs(G.LAT.X - G.cx(G.car.x)) };
}
for (const [kmh, h] of [[60, 0.6], [80, 1.0], [50, 1.5]]) test(`ручник ${h} с на ${kmh} км/ч: занос есть, выходим вдоль дороги и разгоняемся`, () => {
  const r = spin(kmh, h);
  assert.ok(r.maxPsi > 0.6, 'заноса не было: ' + r.maxPsi.toFixed(2));
  assert.ok(r.psi < 0.2, 'кузов не выровнялся: курс ' + r.psi.toFixed(2));
  assert.ok(r.v > 25, 'не разогнались: ' + Math.round(r.v) + ' км/ч');
});
