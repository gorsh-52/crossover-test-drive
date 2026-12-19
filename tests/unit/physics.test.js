// Калибровочные тесты физики (ADR-0002), запуск: node --test physics.test.js
const test = require('node:test'); const assert = require('node:assert');
const { CAR, makeCar, stepCar, shiftGear, speed } = require('../../physics.js');
const DT = 1 / 600;
const flat = (surf = 'asphalt') => ({ ground: () => 0, slope: () => 0, surface: () => surf, water: () => 0 });
const kmh = c => speed(c) * 3.6;
const rpm = c => c.rpm;
function settle(c, env) { for (let i = 0; i < 600; i++) stepCar(c, DT, { thr: 0, brk: 1 }, env); }

test('FR-16: разгон 0–100 на полном приводе 5,9–6,5 с', () => {
  const env = flat(); const c = makeCar(0, env.ground); c.drive = 'awd'; settle(c, env);
  let t = 0;
  while (kmh(c) < 100 && t < 20) { if (rpm(c) > 6500 && c.shiftT <= 0) shiftGear(c, 1); stepCar(c, DT, { thr: 1, brk: 0 }, env); t += DT; }
  console.log('0-100 AWD:', t.toFixed(2), 'c');
  assert.ok(t >= 5.9 && t <= 6.5, 't=' + t);
});
test('FR-03: отсечка на первой около 55 км/ч', () => {
  const env = flat(); const c = makeCar(0, env.ground); c.drive = 'awd'; settle(c, env);
  for (let i = 0; i < 600 * 6; i++) stepCar(c, DT, { thr: 1, brk: 0 }, env);
  console.log('1-я на отсечке:', kmh(c).toFixed(1));
  assert.ok(kmh(c) > 51 && kmh(c) < 58);
});
test('FR-03: с четвёртой на 150 км/ч понижение не проходит', () => {
  const env = flat(); const c = makeCar(0, env.ground); c.gear = 3; c.vx = 150 / 3.6; c.wF = c.wR = c.vx / CAR.r;
  assert.strictEqual(shiftGear(c, -1), 'overrev');
});
test('FR-16: скорость не выше 240 км/ч', () => {
  const env = flat(); const c = makeCar(0, env.ground); c.drive = 'awd'; c.gear = 5; c.vx = 235 / 3.6; c.wF = c.wR = c.vx / CAR.r;
  for (let i = 0; i < 600 * 20; i++) stepCar(c, DT, { thr: 1, brk: 0 }, env);
  console.log('макс:', kmh(c).toFixed(1));
  assert.ok(kmh(c) <= 241);
});
test('FR-04: старт в пол на переднем приводе даёт пробуксовку выше 15%', () => {
  const env = flat(); const c = makeCar(0, env.ground); c.drive = 'fwd'; settle(c, env);   // в игре всегда полный привод, физика переднего остаётся для сравнения
  let maxSlip = 0;
  for (let i = 0; i < 600; i++) { stepCar(c, DT, { thr: 1, brk: 0 }, env); if (i > 60) maxSlip += c.slipF / 540; }
  const a = makeCar(0, env.ground); a.drive = 'awd'; settle(a, env); let maxA = 0;
  for (let i = 0; i < 600; i++) { stepCar(a, DT, { thr: 1, brk: 0 }, env); if (i > 60) maxA += a.slipF / 540; }
  console.log('среднее проскальзывание FWD', maxSlip.toFixed(2), 'AWD', maxA.toFixed(2));
  assert.ok(maxSlip > 0.15 && maxA < maxSlip);
});
for (const s of ['deep', 'deepsnow']) test('FR-07: ' + s + ' — передний встаёт, полный едет', () => {
  const env = flat(s);
  const f = makeCar(0, env.ground); f.drive = 'fwd'; settle(f, env); f.gear = 0;
  for (let i = 0; i < 600 * 6; i++) stepCar(f, DT, { thr: 1, brk: 0 }, env);
  const a = makeCar(0, env.ground); a.drive = 'awd'; settle(a, env);
  for (let i = 0; i < 600 * 6; i++) stepCar(a, DT, { thr: 1, brk: 0 }, env);
  console.log(s, 'FWD прошёл', f.x.toFixed(1), 'м, AWD', a.x.toFixed(1), 'м');
  assert.ok(f.x < 3 && a.x > 10);
});
test('FR-15: прыжок с гребня — кузов не уходит под землю', () => {
  const ground = x => (x > 20 && x < 30) ? (x - 20) * 0.12 : (x >= 30 ? Math.max(0, 1.2 - (x - 30) * 0.6) : 0);
  const slope = x => (x > 20 && x < 30) ? 0.12 : (x >= 30 && x < 32) ? -0.6 : 0;
  const env = { ground, slope, surface: () => 'asphalt', water: () => 0 };
  const c = makeCar(0, ground); c.drive = 'awd'; c.gear = 2; c.vx = 70 / 3.6; c.wF = c.wR = c.vx / CAR.r;
  let air = false, minClear = 9;
  for (let i = 0; i < 600 * 4; i++) { stepCar(c, DT, { thr: 0.6, brk: 0 }, env); if (!c.contact[0] && !c.contact[1]) air = true; minClear = Math.min(minClear, c.y - ground(c.x)); }
  console.log('в воздухе:', air, 'мин. высота ЦТ', minClear.toFixed(2));
  assert.ok(air && minClear > 0.29);
});
