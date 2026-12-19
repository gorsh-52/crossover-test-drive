// Генератор трассы, сезоны и медали (FR-17, FR-34, FR-42, FR-43): логика без браузера
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['generateTrack', 'TRACK', 'LAYOUT', 'ZONES', 'TRACK_LEN', 'baseSurf', 'trackPar', 'medalT', 'dailySeed', 'STG', 'YEAR', 'seasonAt', 'LOOK_NAME', 'CANS', 'FORDS']);

test('одно зерно — одна и та же трасса', () => { assert.strictEqual(JSON.stringify(G.generateTrack(5)), JSON.stringify(G.generateTrack(5))); });
test('раскладка покрывает трассу без дыр, камеры внутри зон, трамплины не на асфальте (40 зёрен)', () => {
  for (let sd = 1; sd <= 40; sd++) { G.generateTrack(sd * 7919); const L = G.LAYOUT;
    assert.strictEqual(L[0][0], 0); assert.ok(L[L.length - 1][1] >= G.TRACK_LEN, sd + ': раскладка короче трассы');
    for (let i = 1; i < L.length; i++) assert.strictEqual(L[i][0], L[i - 1][1], sd + ': дыра на ' + L[i][0]);
    for (const z of G.ZONES) assert.ok(z.from < z.cam && z.cam < z.to, sd + ': камера вне зоны');
    for (const j of G.TRACK.jumps) assert.notStrictEqual(G.baseSurf(j.at + 5), 'asphalt', sd + ': трамплин на асфальте'); }
});
test('за 40 зёрен встречаются деревня, город и пост ДПС', () => {
  const k = new Set(); for (let sd = 1; sd <= 40; sd++) { G.generateTrack(sd * 7919); G.TRACK.settlements.forEach(s => k.add(s.type)); }
  for (const t of ['village', 'town', 'police']) assert.ok(k.has(t), 'не было ' + t);
});
test('канистры через 600–650 м, у брода и трамплина сдвинуты дальше (до 760 м)', () => {
  for (let sd = 1; sd <= 20; sd++) { G.generateTrack(sd * 31); const c = G.CANS.map(x => x[0]);
    for (let i = 1; i < c.length; i++) assert.ok(c[i] - c[i - 1] >= 600 && c[i] - c[i - 1] <= 760, sd + ': между канистрами ' + (c[i] - c[i - 1]) + ' м'); }
});
test('эталон 90–300 с; золото до эталона с округлением вверх до 5 с, серебро ×1,2', () => {
  for (let sd = 1; sd <= 40; sd++) { G.generateTrack(sd * 7919); const p = G.trackPar(), m = G.medalT();
    assert.ok(p > 90 && p < 300, sd + ': эталон ' + p); assert.strictEqual(m.gold, Math.ceil(p / 5) * 5); assert.strictEqual(m.silver, Math.ceil(p * 1.2 / 5) * 5); }
});
test('трасса дня одна на день и меняется на следующий', () => {
  assert.strictEqual(G.dailySeed(new Date(2026, 11, 16)), G.dailySeed(new Date(2026, 11, 16)));
  assert.notStrictEqual(G.dailySeed(new Date(2026, 11, 16)), G.dailySeed(new Date(2026, 11, 17)));
});
test('сезоны идут по годовому кругу, первый — любой из шести; гололёд только на снегу', () => {
  const starts = new Set();
  for (let sd = 1; sd <= 60; sd++) { G.generateTrack(sd * 104729); starts.add(G.STG[0]);
    for (let k = 1; k < 4; k++) assert.strictEqual(G.STG[k], G.YEAR[(G.YEAR.indexOf(G.STG[k - 1]) + 1) % 6], sd + ': сезоны не по кругу');
    for (const q of G.LAYOUT) if (q[2] === 'ice') assert.ok(G.seasonAt(q[0]) >= 2.2 && G.seasonAt(q[1]) >= 2.2, sd + ': гололёд не на снегу'); }
  assert.strictEqual(starts.size, 6, 'начинались только с ' + [...starts].map(i => G.LOOK_NAME[i]).join(', '));
});
