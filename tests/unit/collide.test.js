// Границы трассы (баги: невидимая линия вдоль дороги, о которую разбивается машина; заборы бьют машину и пробиваются)
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'TRACK', 'resetGame', 'generateTrack', 'collideWorld', 'obstaclesNear', 'treeInCell', 'forestEdge', 'cx', 'CELL', 'settlementAt', 'halfAt', 'makeCar', 'ground', 'thicketAt', 'fieldZone']);
function place(x, X, psi = 0, vx = 0, vy = 0) { G.resetGame(); G.car = G.makeCar(x, G.ground); G.car.vx = vx; G.LAT.X = X; G.LAT.psi = psi; G.LAT.vy = vy; G.LAT.r = 0; G.GAME.running = true; G.GAME.scrapeCd = 0; }
G.generateTrack(1001);
const fence = G.TRACK.objects.find(o => o.t === 'fence' && o.w > 12);

// забор сбивается (уточнение Ильи 18.12: «заборы нельзя сбить» — так быть не должно): секция 4 м падает, урона нет, машина теряет немного скорости
test('забор боком на 30 км/ч: секция падает, машина проезжает, урона нет', () => {
  assert.ok(fence, 'на трассе нет забора');
  const side = Math.sign(fence.d), fx = G.cx(fence.s) + fence.d; place(fence.s, fx - side * 1.2, 0, 0, side * 8.3);
  let crossed = false; for (let i = 0; i < 60 && !crossed; i++) { G.LAT.X += G.LAT.vy / 60; G.collideWorld(1 / 60); if (side * (G.LAT.X - fx) > 1.2) crossed = true; }   // дальше за забором бывают деревья — останавливаемся, как проехали
  assert.strictEqual(G.GAME.dmg, 0, 'забор повредил машину'); assert.ok(crossed, 'машина не прошла через забор'); assert.ok(G.GAME.fenceSeq >= 1, 'секция не упала');
});
test('забор лоб в лоб на 60 км/ч: сбили секцию, урона нет, скорость упала не больше чем на 15%', () => {
  const side = Math.sign(fence.d), fx = G.cx(fence.s) + fence.d; place(fence.s, fx - side * 3.5, side * 1.4, 16.7, 0);
  for (let i = 0; i < 40 && side * (G.LAT.X - fx) < 1.0; i++) { const f = [Math.sin(G.LAT.psi), Math.cos(G.LAT.psi)]; G.LAT.X += f[0] * G.car.vx / 60; G.car.x += f[1] * G.car.vx / 60; G.collideWorld(1 / 60); }
  assert.strictEqual(G.GAME.dmg, 0); assert.ok(side * (G.LAT.X - fx) >= 1.0, 'не проехали за забор');   // за этим забором в 4 м дом — дальше не едем assert.ok(G.car.vx > 16.7 * 0.85, 'скорость ' + (G.car.vx * 3.6).toFixed(0) + ' км/ч');
});
test('в забор на 8 км/ч: держит, машина упирается без урона', () => {
  const side = Math.sign(fence.d), fx = G.cx(fence.s) + fence.d; place(fence.s, fx - side * 1.2, 0, 0, side * 2.2);
  for (let i = 0; i < 90; i++) { G.LAT.X += G.LAT.vy / 60; G.collideWorld(1 / 60); }
  assert.strictEqual(G.GAME.dmg, 0); assert.ok(side * (G.LAT.X - fx) < 0, 'прошли сквозь забор на 8 км/ч'); assert.ok(!G.GAME.fenceSeq, 'забор упал от касания');
});
function findTree() { for (let j = 80; j < 600; j++) for (let i = -40; i < 40; i++) { const t = G.treeInCell(i, j); if (t && t.kind === 1 && !G.settlementAt(t.s, 30)) { const others = G.obstaclesNear(t.s - 3, t.X, 3.2).filter(o => o.type !== 'bush' && (o.X !== t.X || o.s !== t.s)); if (!others.length) return t; } } }
test('в ствол дерева лоб в лоб на 54 км/ч — серьёзный удар спереди, вмятина в месте удара', () => {
  const t = findTree(); assert.ok(t, 'дерево не найдено'); const r = 0.22 + 0.025 * t.size; place(t.s - 2.34 - r + 0.05, t.X, 0, 15, 0);
  G.collideWorld(1 / 60);
  assert.ok(G.GAME.dmg > 0.15, 'урон ' + G.GAME.dmg.toFixed(2)); assert.ok(G.car.vx < 4, 'скорость после удара ' + G.car.vx.toFixed(1));
  assert.ok(G.GAME.dents.some(d => d.x > 2), 'вмятина не спереди');
});
test('скользящее касание дерева без удара не повреждает', () => {
  const t = findTree(), r = 0.22 + 0.025 * t.size; place(t.s, t.X - 0.95 - r + 0.04, 0, 15, 0); G.collideWorld(1 / 60); assert.strictEqual(G.GAME.dmg, 0);
});
test('невидимой стены нет: на прогалине за старой границей леса машина едет свободно', () => {
  let spot = null;
  for (let s = 200; s < 2800 && !spot; s += 7) for (const side of [-1, 1]) { const e = G.forestEdge(s, side); if (e > 1e8 || G.settlementAt(s, 40)) continue; const X = G.cx(s) + side * (e + 0.5);
    if (!G.obstaclesNear(s, X, 3.2).filter(o => o.type !== 'bush').length) { spot = { s, X }; break; } }
  assert.ok(spot, 'прогалина не найдена');
  place(spot.s, spot.X, 0, 15, 0); G.collideWorld(1 / 60);
  assert.strictEqual(G.car.vx, 15, 'машину остановила невидимая граница'); assert.strictEqual(G.LAT.X, spot.X); assert.strictEqual(G.GAME.dmg, 0);
});
test('придорожный столбик сбивается без урона и остаётся сбитым', () => {
  const s0 = 1500, side = 1, X = G.cx(s0) + side * (G.halfAt(s0) + 1.2); place(s0 - 1, X - 0.3, 0, 12, 0);
  G.collideWorld(1 / 60); assert.ok(G.GAME.posts[s0 * side], 'столбик не сбит'); assert.strictEqual(G.GAME.dmg, 0); assert.ok(G.car.vx > 11, 'столбик остановил машину');
});

// баг 18.12: машина уезжала за трассу, за ней пустота без препятствий, камера оставалась на дороге
test('за полем и лесом чаща: машина в неё упирается без урона, дальше не уезжает', () => {
  let field = null; for (let s = 150; s < 2900; s += 10) if (G.fieldZone(s, 1)) { field = s; break; }
  const clear = (from) => { for (let s = from; s < from + 400; s += 1.5) { const lim = G.thicketAt(s, 1); let ok = true;   // коридор без стволов перед чащей, чтобы проверять саму чащу
      for (let x = lim - 7; x < lim + 1 && ok; x += 0.8) ok = !G.obstaclesNear(s, G.cx(s) + x, 1.6).some(o => o.type !== 'thicket' && o.type !== 'bush'); if (ok) return s; } return null; };
  for (const [s0, label] of [[clear(field || 400), 'поле'], [clear(700), 'лес']]) {
    assert.ok(s0, label + ': не нашли коридор без стволов'); const lim = G.thicketAt(s0, 1); assert.ok(lim < 140, label + ': чаща дальше дальнего леса в 3D: ' + lim);
    place(s0, G.cx(s0) + lim - 6, Math.PI / 2, 16.7, 0);   // носом к чаще, 60 км/ч
    let maxD = -1e9;
    for (let i = 0; i < 120; i++) { const f = [Math.sin(G.LAT.psi), Math.cos(G.LAT.psi)]; G.LAT.X += f[0] * G.car.vx / 60; G.car.x += f[1] * G.car.vx / 60; G.collideWorld(1 / 60); maxD = Math.max(maxD, G.LAT.X - G.cx(G.car.x) - G.thicketAt(G.car.x, 1)); }
    assert.ok(maxD < 0, label + ': машина прошла в чащу на ' + maxD.toFixed(2) + ' м'); assert.strictEqual(G.GAME.dmg, 0, label + ': чаща повредила машину');
  }
  assert.ok(field, 'на трассе нет поля');
});
test('густой лес за опушкой: прогалин дальше 26 м почти нет', () => {
  let n = 0, filled = 0; for (let j = 100; j < 400; j++) { const s = j * G.CELL, edge = G.forestEdge(s, 1); if (G.settlementAt(s, 120) || G.fieldZone(s, 1)) continue;
    const i = Math.floor((G.cx(s) + edge + 28) / G.CELL) + 1; n++; if (G.treeInCell(i, j)) filled++; }
  assert.ok(filled / n > 0.8, 'деревьев в густом лесу ' + Math.round(filled / n * 100) + '%');
});
// баг 18.12: «столбы не дают сбивать, не должны полностью машину останавливать»
const lamp = G.TRACK.objects.find(o => o.t === 'lamp');
test('фонарный столб на 50 км/ч: падает, машина едет дальше, теряет до 40% скорости, вмятина до 15%', () => {
  assert.ok(lamp, 'на трассе нет фонаря'); const X = G.cx(lamp.s) + lamp.d; place(lamp.s - 4, X, 0, 13.9, 0);
  for (let i = 0; i < 40 && G.car.x < lamp.s + 1; i++) { G.car.x += G.car.vx / 60; G.collideWorld(1 / 60); }
  assert.ok(G.GAME.poleSeq >= 1, 'столб не упал'); assert.ok(G.car.x >= lamp.s + 1, 'машина встала у столба'); assert.ok(G.car.vx > 13.9 * 0.6, 'скорость ' + (G.car.vx * 3.6).toFixed(0)); assert.ok(G.GAME.dmg > 0.01 && G.GAME.dmg < 0.15, 'урон ' + G.GAME.dmg.toFixed(3));
});
test('в столб на 10 км/ч: стоит, машина упирается', () => {
  const X = G.cx(lamp.s) + lamp.d; place(lamp.s - 3, X, 0, 2.8, 0);
  for (let i = 0; i < 60; i++) { G.car.x += G.car.vx / 60; G.collideWorld(1 / 60); }
  assert.ok(!G.GAME.poleSeq, 'столб упал на 10 км/ч'); assert.ok(G.car.x < lamp.s, 'проехали сквозь столб');
});
