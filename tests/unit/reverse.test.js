// Задний ход (FR-56): стоим и держим тормоз секунду — едем назад не быстрее 25 км/ч, руль работает, газ возвращает вперёд
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'INP', 'resetGame', 'generateTrack', 'update', 'TRACK_PREF', 'kmh', 'TAP', 'makeCar', 'ground']);
function start() { G.generateTrack(1001); G.resetGame(); G.GAME.running = true; const S = 600; G.car = G.makeCar(S, G.ground); /* машина на земле: перенос только car.x оставлял её в воздухе */ for (const k of Object.keys(G.INP)) G.INP[k] = false; }
const run = (sec) => { for (let i = 0; i < sec * 60; i++) G.update(1 / 60); };

test('стоим и держим тормоз — включается задний ход, машина едет назад не быстрее 25 км/ч', () => {
  start(); const x0 = G.car.x; G.INP.brake = true; run(0.3); assert.ok(!G.car.rev, 'R включился раньше 0,45 с (игрок ждал на тормозе — поехал назад)'); run(0.25); assert.ok(G.car.rev, 'R не включился за 0,55 с (баг 18.12: «очень плохо включается»)'); run(5.5);
  assert.ok(G.car.rev, 'задний ход не включился'); assert.ok(G.car.x < x0 - 5, 'назад проехали ' + (x0 - G.car.x).toFixed(1) + ' м');
  assert.ok(G.car.vx > -25 / 3.6 - 0.3, 'скорость назад ' + (G.car.vx * 3.6).toFixed(0) + ' км/ч'); assert.ok(G.car.rpm < 7000);
});
test('назад с рулём машина разворачивается и смещается вбок', () => {
  start(); G.INP.brake = true; run(1.5); const psi0 = G.LAT.psi, X0 = G.LAT.X; G.INP.left = true; run(2);
  assert.ok(Math.abs(G.LAT.psi - psi0) > 0.15, 'курс почти не изменился'); assert.ok(Math.abs(G.LAT.X - X0) > 0.3, 'вбок не сместились');
});
test('газ на заднем ходу тормозит, потом машина едет вперёд', () => {
  start(); G.INP.brake = true; run(3); G.INP.brake = false; G.INP.gas = true; run(4);
  assert.ok(!G.car.rev, 'задний ход не выключился'); assert.ok(G.car.vx > 2, 'вперёд не поехали: ' + G.car.vx.toFixed(1));
});
test('торможение на ходу не включает задний ход', () => {
  start(); G.car.vx = 15; G.INP.brake = true; run(0.5); assert.ok(!G.car.rev);
});
test('чип R: тап на месте включает и выключает задний ход, на 30 км/ч — нет', () => {
  start(); G.car.vx = 0; G.TAP.rev(); assert.ok(G.car.rev, 'тап на месте не включил R'); G.TAP.rev(); assert.ok(!G.car.rev, 'второй тап не выключил R');
  G.car.vx = 8.3; G.TAP.rev(); assert.ok(!G.car.rev, 'R включился на 30 км/ч');
});
test('медленно катимся (2 км/ч) и держим тормоз — R включается', () => {
  start(); G.car.vx = 0.55; G.car.wF = G.car.wR = 0.55 / 0.37; G.INP.brake = true; run(0.8); assert.ok(G.car.rev, 'R не включился: скорость ' + G.car.vx.toFixed(2));
});
test('разворот на 180° и езда назад по трассе (баг 18.12: курс упирался в ±83°)', () => {
  start(); G.car.vx = 4; G.car.wF = G.car.wR = 4 / 0.37; G.INP.gas = true; G.INP.left = true; const x0 = G.car.x;
  let t = 0; while (Math.cos(G.LAT.psi) > -0.95 && t < 20) { run(0.1); t += 0.1; if (G.car.vx > 6) G.INP.gas = false; else G.INP.gas = true; }
  assert.ok(Math.cos(G.LAT.psi) <= -0.95, 'не развернулись, курс ' + (G.LAT.psi * 180 / Math.PI).toFixed(0) + '°');
  G.INP.left = false; G.INP.gas = true; const x1 = G.car.x; run(4);
  assert.ok(G.car.x < x1 - 15, 'назад по трассе проехали ' + (x1 - G.car.x).toFixed(1) + ' м');
});
