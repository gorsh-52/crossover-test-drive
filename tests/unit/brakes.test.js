// Тормоза (жалоба 18.12: «торможение как будто низкое»): ABS держит пик шины. Со 100 км/ч сухой асфальт до 43 м, мокрый до 55 м, грунт с 60 — до 22 м
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'INP', 'ENV', 'resetGame', 'generateTrack', 'update', 'makeCar', 'ground', 'laneXc', 'LAYOUT']);
function stop(kind, v0, wet) { G.generateTrack(7); const q = G.LAYOUT.find(q => q[2] === kind && q[1] - q[0] > 120); G.resetGame(); Object.assign(G.ENV, { weather: wet ? 'rain' : 'clear', wInt: wet, wet, next: 999 });
  G.GAME.running = true; G.car = G.makeCar(q[0] + 20, G.ground); G.car.vx = v0 / 3.6; G.car.wF = G.car.wR = G.car.vx / 0.37; G.car.gear = 4; for (const k of Object.keys(G.INP)) G.INP[k] = false; G.INP.brake = true;
  const x0 = G.car.x; let t = 0; while (G.car.vx > 0.3 && t < 10) { G.LAT.X = G.laneXc(G.car.x, 1, 1); G.LAT.psi = 0; G.update(1 / 60); t += 1 / 60; } return G.car.x - x0; }
test('тормозной путь: сухой асфальт 100→0 до 43 м, мокрый до 55 м, грунт 60→0 до 22 м', () => {
  const d = stop('asphalt', 100, 0), w = stop('asphalt', 100, 1), g = stop('gravel', 60, 0);
  assert.ok(d < 43, 'сухой ' + d.toFixed(1)); assert.ok(w < 55, 'мокрый ' + w.toFixed(1)); assert.ok(g < 22, 'грунт ' + g.toFixed(1)); assert.ok(d > 33, 'слишком хорошо: ' + d.toFixed(1));
});
