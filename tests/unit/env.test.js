// Время суток и погода (FR-18, FR-19): логика без браузера
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['ENV', 'startEnv', 'stepEnv', 'phaseName', 'phaseOfTod', 'PHASES', 'seasonAt', 'TRACK_LEN', 'resetGame', 'setSeasons', 'rainAmt', 'snowAmt']);
const drive = (sec, speed = 10, dt = 0.1, cb) => { let x = 0; for (let t = 0; t < sec; t += dt) { x = Math.min(G.TRACK_LEN, x + speed * dt); G.stepEnv(dt, x); cb && cb(t, x); } };

test('заезд начинается с любой из четырёх фаз суток', () => {
  const s = new Set(); for (let i = 0; i < 300; i++) { G.startEnv(0); s.add(G.phaseName()); }
  assert.deepStrictEqual([...s].sort(), ['вечер', 'день', 'ночь', 'утро']);
});
test('ночи мало, дня много (19.12): ночь меньше 10% пути, день больше 35%', () => {
  let night = 0, day = 0, all = 0;
  for (let i = 0; i < 400; i++) { G.startEnv(0); drive(320, 10, 0.5, () => { const p = G.phaseName(); all++; if (p === 'ночь') night++; if (p === 'день') day++; }); }
  assert.ok(night / all < 0.1, 'ночь ' + (100 * night / all).toFixed(1) + '%'); assert.ok(day / all > 0.35, 'день ' + (100 * day / all).toFixed(1) + '%');
});
test('за заезд фаза меняется ровно один раз и на следующую по кругу', () => {
  const order = ['утро', 'день', 'вечер', 'ночь'];
  for (let i = 0; i < 40; i++) { G.startEnv(0); const p0 = G.phaseName(); let ch = []; let last = p0;
    drive(320, 10, 0.1, () => { const p = G.phaseName(); if (p !== last) { ch.push(p); last = p; } });
    assert.strictEqual(ch.length, 1, `смен фазы: ${ch.length} (${p0} → ${ch.join(' → ')})`);
    assert.strictEqual(ch[0], order[(order.indexOf(p0) + 1) % 4]); }
});
test('смена фазы плавная: часы не прыгают больше чем на 3 минуты игрового времени за 0,1 с', () => {
  for (let i = 0; i < 20; i++) { G.startEnv(0); let prev = G.ENV.tod, worst = 0;
    drive(320, 10, 0.1, () => { const d = Math.min(Math.abs(G.ENV.tod - prev), 24 - Math.abs(G.ENV.tod - prev)); worst = Math.max(worst, d); prev = G.ENV.tod; });
    assert.ok(worst <= 0.05, 'скачок ' + worst.toFixed(3) + ' ч'); }
});
test('стоим на месте 3 минуты — фаза не меняется и не выходит за свои границы', () => {
  for (let p = 0; p < 4; p++) { G.startEnv(0); G.ENV.tod = G.PHASES[p].tod; drive(180, 0); assert.strictEqual(G.phaseOfTod(G.ENV.tod), p, 'фаза ' + G.PHASES[p].name + ' ушла: ' + G.ENV.tod.toFixed(2)); }
});
test('погода меняется не чаще раза в 90 с', () => {
  for (let i = 0; i < 30; i++) { G.startEnv(0); let w = G.ENV.weather, lastT = 0, minGap = 1e9;
    drive(400, 8, 0.1, (t) => { if (G.ENV.weather !== w && !(w === 'rain' && G.ENV.weather === 'snow') && !(w === 'snow' && G.ENV.weather === 'rain')) { minGap = Math.min(minGap, t - lastT); lastT = t; w = G.ENV.weather; } });
    assert.ok(minGap >= 85, 'смена погоды через ' + minGap.toFixed(0) + ' с'); }
});
test('старая погода затухает до смены, новая нарастает плавно', () => {
  G.startEnv(0); G.ENV.weather = 'rain'; G.ENV.wInt = 1; G.ENV.next = 0.05; let w = 'rain', cut = false, jump = 0, prev = 1;
  for (let t = 0; t < 40; t += 0.1) { G.stepEnv(0.1, 100); if (G.ENV.weather !== w) { if (prev > 0.05) cut = true; w = G.ENV.weather; } jump = Math.max(jump, Math.abs(G.ENV.wInt - prev)); prev = G.ENV.wInt; }
  assert.ok(!cut, 'дождь сменился, не затухнув'); assert.ok(jump < 0.05, 'интенсивность прыгнула на ' + jump.toFixed(2));
});
test('в дождь асфальт намокает за секунды, после дождя сохнет примерно за минуту', () => {
  G.startEnv(0); G.ENV.weather = 'rain'; G.ENV.wInt = 1; G.ENV.wet = 0; G.ENV.next = 999; drive(5, 0); assert.ok(G.ENV.wet > 0.6, 'за 5 с дождя wet=' + G.ENV.wet.toFixed(2));
  G.ENV.wet = 1; G.ENV.pending = 'clear'; drive(95, 0); assert.ok(G.ENV.wet < 0.15, 'через 95 с (дождь стихает ~30 с, сохнет ~минуту) wet=' + G.ENV.wet.toFixed(2));
});
test('снегопад только на снегу, дождь только без снега', () => {
  G.setSeasons(3); G.startEnv(0); G.ENV.weather = 'rain'; G.ENV.next = 999; G.stepEnv(0.1, 2900); if (G.seasonAt(2900) >= 1.6) assert.strictEqual(G.ENV.weather, 'snow');
  G.setSeasons(0); G.ENV.weather = 'snow'; G.stepEnv(0.1, 100); if (G.seasonAt(100) < 1.4) assert.strictEqual(G.ENV.weather, 'rain');
});
// баги 18.12: «слишком резкое изменение погоды», дождь над снегом, нет грозы
test('погода меняется плавно: за 5 с после смены интенсивность упала не больше чем на 45%', () => {
  G.setSeasons(0); G.startEnv(0); G.ENV.weather = 'rain'; G.ENV.wInt = 1; G.ENV.next = 999; G.ENV.pending = 'clear'; drive(5, 0); assert.ok(G.ENV.wInt > 0.55, 'wInt=' + G.ENV.wInt.toFixed(2));
});
test('у границы снега дождь переходит в снег плавно: над снегом впереди дождя нет', () => {
  G.setSeasons(0); G.generateTrack && 0; let b = -1; for (let s = 200; s < 2900; s += 1) if (G.seasonAt(s) < 1.35 && G.seasonAt(s + 1) >= 1.35) { b = s; break; }
  if (b < 0) return; G.startEnv(0); G.ENV.weather = 'rain'; G.ENV.wInt = 1; G.ENV.next = 999;
  G.stepEnv(0.1, b + 100); assert.ok(G.rainAmt() < 0.1, 'дождь над снегом: ' + G.rainAmt().toFixed(2)); assert.ok(G.snowAmt() > 0.5);
});
test('гроза бывает без снега: молнии и гром', () => {
  G.setSeasons(0); G.startEnv(0); G.ENV.weather = 'storm'; G.ENV.wInt = 1; G.ENV.next = 999; let bolts = 0;
  for (let i = 0; i < 60 * 40; i++) { const b0 = G.ENV.bolt || 0; G.stepEnv(1 / 60, 300); if ((G.ENV.bolt || 0) > b0 + 0.5) bolts++; }
  assert.ok(bolts >= 2, 'молний за 40 с: ' + bolts); assert.ok(G.rainAmt() > 1, 'ливень сильнее дождя');
});
