// Регрессия: газ в пол через гребень и на холмах — кузов не уходит в бесконечное вращение
const { makeCar, stepCar, speed } = require('../../physics.js');
const test = require('node:test'), assert = require('node:assert');
function hRaw(x) { if (x < 40) return 0; const k = Math.min(1, (x - 40) / 120); let h = k * (3.2 * Math.sin(x / 85) + 1.6 * Math.sin(x / 31 + 1) + 0.4 * Math.sin(x / 11)); if (x > 600 && x < 660) h += 1.4 * Math.sin(Math.PI * (x - 600) / 60) ** 2; return h; }
const env = { ground: hRaw, slope: x => (hRaw(x + 0.15) - hRaw(x - 0.15)) / 0.3, surface: () => 'asphalt', water: () => 0 };
for (const drive of ['fwd', 'awd']) for (const v0 of [10, 20, 30, 40, 55]) {
  test(`${drive}, ${v0} м/с через гребень: угол и вращение ограничены`, () => {
    const c = makeCar(540, hRaw); c.drive = drive; c.vx = v0; c.gear = Math.min(6, Math.floor(v0 / 9));
    let maxTh = 0, spins = 0, lastTh = 0;
    for (let i = 0; i < 600 * 8; i++) { stepCar(c, 1 / 600, { thr: 1, brk: 0 }, env); maxTh = Math.max(maxTh, Math.abs(c.th)); }
    assert.ok(Math.abs(c.om) < 1.0, 'вращение ' + c.om.toFixed(2)); assert.ok(speed(c) < 70, 'скорость ' + speed(c).toFixed(1)); assert.ok(c.rpm < 7000, 'обороты ' + c.rpm.toFixed(0)); assert.ok(c.x > 540, 'едет вперёд');
    assert.ok(c.y - hRaw(c.x) > 0.25, 'кузов над землёй');
    console.log(drive, v0, 'макс. угол', maxTh.toFixed(2), 'итог', c.th.toFixed(2), 'v', speed(c).toFixed(1));
  });
}
test('машина на крыше перестаёт крутиться', () => {
  const c = makeCar(100, hRaw); c.th = 2.8; c.y = hRaw(100) + 1.5; c.om = 4;
  for (let i = 0; i < 600 * 5; i++) stepCar(c, 1 / 600, { thr: 1, brk: 0 }, env);
  assert.ok(Math.abs(c.om) < 0.5, 'om ' + c.om.toFixed(2)); assert.ok(c.y - hRaw(c.x) > 0.2);
});

test('откат назад с горки в передаче: колёса и обороты не уходят в разнос', () => {
  const g = x => -0.25 * x, e = { ground: g, slope: () => -0.25, surface: () => 'asphalt', water: () => 0 };
  const c = makeCar(0, g); c.vx = -8;
  for (let i = 0; i < 600 * 6; i++) stepCar(c, 1 / 600, { thr: i % 1200 < 600 ? 1 : 0, brk: 0 }, e);
  assert.ok(Math.abs(c.wF) < 120 && c.rpm <= 7000 && speed(c) < 40,   // 7000 — отсечка: на полном приводе машина выезжает в гору на первой
    `wF ${c.wF.toFixed(0)} rpm ${c.rpm.toFixed(0)} v ${speed(c).toFixed(1)}`);
});
