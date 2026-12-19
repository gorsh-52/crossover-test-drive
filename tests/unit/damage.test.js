// Повреждения (FR-31, FR-52): вмятины в месте удара, отлетающие детали, ремонт канистрой, целая машина в новом заезде
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'addDamage', 'canRepair', 'resetGame', 'generateTrack', 'TRACK_PREF']);
const fresh = () => { G.resetGame(); G.car.x = 500; G.LAT.X = 0; G.LAT.psi = 0; G.GAME.hitCd = 0; };

test('удар справа в дверь — вмятина на правом борту у двери', () => {
  fresh(); G.addDamage(0.1, '', 'right', { X: 1.0, s: 500.5 }); const d = G.GAME.dents[0];
  assert.ok(d, 'вмятины нет'); assert.ok(d.z > 0.85, 'z=' + d.z); assert.ok(Math.abs(d.x - 0.5) < 0.3, 'x=' + d.x); assert.ok(d.dz < 0, 'вмятина не внутрь кузова');
});
test('удар в перед по точке — вмятина на передней грани', () => {
  fresh(); G.addDamage(0.1, '', 'front', { X: 0.5, s: 503 }); const d = G.GAME.dents[0]; assert.ok(d.x > 2.2, 'x=' + d.x); assert.ok(d.dx < 0);
});
test('второй удар рядом углубляет ту же вмятину', () => {
  fresh(); G.addDamage(0.08, '', 'left', { X: -1, s: 500 }); const k = G.GAME.dents[0].k; G.addDamage(0.05, '', 'left', { X: -1, s: 500.2 });
  assert.strictEqual(G.GAME.dents.length, 1); assert.ok(G.GAME.dents[0].k > k);
});
test('удар днищем вмятин не оставляет, вмятин не больше 16', () => {
  fresh(); G.addDamage(0.1, '', 'under'); assert.strictEqual(G.GAME.dents.length, 0);
  for (let i = 0; i < 40; i++) G.addDamage(0.01, '', ['front', 'rear', 'left', 'right'][i % 4]); assert.ok(G.GAME.dents.length <= 16, 'вмятин ' + G.GAME.dents.length);
});
test('сильный удар в бампер срывает бампер один раз и пишет об этом', () => {
  fresh(); G.addDamage(0.05, '', 'front', { X: 0, s: 503 }); assert.ok(!G.GAME.parts.bumperF, 'бампер отлетел от лёгкого удара');
  G.addDamage(0.25, '', 'front', { X: 0, s: 503 }); assert.ok(G.GAME.parts.bumperF, 'бампер не отлетел'); const t = G.GAME.parts.bumperF.t;
  G.addDamage(0.25, '', 'front', { X: 0, s: 503 }); assert.strictEqual(G.GAME.parts.bumperF.t, t, 'бампер отлетел второй раз');
});
test('удар в борт у передней двери срывает зеркало с той стороны', () => {
  fresh(); G.addDamage(0.15, '', 'left', { X: -1, s: 501 }); assert.ok(G.GAME.parts.mirrorL, 'левое зеркало на месте'); assert.ok(!G.GAME.parts.mirrorR);
});
test('канистра уменьшает вмятины вместе с повреждениями', () => {
  fresh(); G.addDamage(0.2, '', 'rear', { X: 0, s: 497 }); G.addDamage(0.1, '', 'right', { X: 1, s: 500 }); const k0 = G.GAME.dents.map(d => d.k), z0 = G.GAME.zones.rear;
  G.canRepair(); assert.ok(G.GAME.dents.every((d, i) => d.k < k0[i]), 'вмятины не уменьшились'); assert.ok(G.GAME.zones.rear < z0, 'зона не уменьшилась');
});
test('разбитый перед гасит фары, разбитый зад — фонари', () => {
  fresh(); G.addDamage(0.9, '', 'front'); assert.strictEqual(G.GAME.lightsF, 0, 'фары горят при переде ' + G.GAME.zones.front);
  fresh(); G.addDamage(0.9, '', 'rear'); assert.strictEqual(G.GAME.lightsR, 0, 'фонари горят при заде ' + G.GAME.zones.rear);
});
test('новый заезд — машина целая: без вмятин, деталей и повреждений', () => {
  fresh(); G.addDamage(0.3, '', 'front', { X: 0, s: 503 }); G.resetGame();
  assert.strictEqual(G.GAME.dents.length, 0); assert.deepStrictEqual(Object.keys(G.GAME.parts), []); assert.strictEqual(G.GAME.dmg, 0);
});
