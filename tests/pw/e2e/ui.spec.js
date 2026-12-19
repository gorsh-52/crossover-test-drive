// E2E: путь игрока через интерфейс — гараж, кнопки, заезд до финиша, экран финиша, рекорд, «Ещё раз», «В гараж»
const { test, expect } = require('@playwright/test');
const { open, autopilot, watchErrors } = require('../helpers');
const shown = (page, id) => page.evaluate(id => getComputedStyle(document.getElementById(id)).display !== 'none', id);
async function driveToFinish(page) {   // ставим машину за 150 м до финиша и доезжаем автопилотом
  await page.evaluate(() => { const x = TRACK_LEN - 150; car = makeCar(x, ground); car.gear = 3; car.vx = 15; LAT.X = laneXc(x, 1, 0); LAT.psi = 0; traffic = []; spawnTraffic = () => {}; ZONES.length = 0; });
  return page.evaluate("__T.run(60 * 40, 60, 'pilotTop', 0)");
}

test('гараж → Поехали → финиш: экран финиша с медалями, рекорд сохранён; «Ещё раз» — новый заезд; «В гараж» — гараж', async ({ page }) => {
  const errs = watchErrors(page); await open(page);
  expect(await shown(page, 'start'), 'гараж на экране').toBe(true);
  await page.getByRole('button', { name: 'Поехали' }).click(); await autopilot(page); await page.evaluate('window.__TEST_PAUSE = true');
  expect(await shown(page, 'start'), 'гараж закрылся').toBe(false);
  const r = await driveToFinish(page);
  expect(r.done && !r.lost, 'доехали до финиша: ' + JSON.stringify(r)).toBe(true);
  expect(await shown(page, 'finish'), 'экран финиша').toBe(true);
  await expect(page.locator('#finTitle')).toContainText(/Финиш|Новый рекорд|🥇|🥈|🥉/);
  await expect(page.locator('#res')).toContainText('🥇 до');
  expect(await page.evaluate('store(recKey())'), 'рекорд записан на устройстве').not.toBeNull();
  await page.getByRole('button', { name: 'Ещё раз' }).click();
  expect(await shown(page, 'finish')).toBe(false);
  expect(await page.evaluate('({ running: GAME.running, done: GAME.done, t: GAME.t, x: car.x, dents: GAME.dents.length })')).toEqual({ running: true, done: false, t: 0, x: 4, dents: 0 });
  await driveToFinish(page); await page.getByRole('button', { name: 'В гараж' }).click();
  expect(await shown(page, 'start'), 'гараж после «В гараж»').toBe(true);
  expect(errs).toEqual([]);
});

test('кнопка камеры переключает три высоты по кругу, выбор переживает перезагрузку', async ({ page }) => {
  await open(page, { pause: false }); await page.evaluate("localStorage.removeItem('p3_camlvl2')"); await page.reload(); await page.waitForFunction("document.getElementById('loading').style.display==='none'");
  await page.getByRole('button', { name: 'Поехали' }).click(); const cam = page.locator('[data-act=cam]');
  const start = await cam.textContent(); const seen = [start];
  for (let i = 0; i < 3; i++) { await cam.click(); seen.push(await cam.textContent()); }
  expect(new Set(seen.slice(0, 3)).size, 'три разные высоты: ' + seen).toBe(3); expect(seen[3], 'четвёртое нажатие вернуло первую').toBe(seen[0]);
  await cam.click(); const lv = await page.evaluate('TILT.lvl'); await page.reload(); await page.waitForFunction("document.getElementById('loading').style.display==='none'");
  expect(await page.evaluate('TILT.lvl'), 'высота после перезагрузки').toBe(lv);
});

test('кнопка звука в гараже: выключает звук, выбор запоминается, чип в заезде показывает то же', async ({ page }) => {
  await open(page, { pause: false }); await page.evaluate("localStorage.removeItem('p3_mute')"); await page.reload(); await page.waitForFunction("document.getElementById('loading').style.display==='none'");
  const btn = page.locator('#sndBtn'); await expect(btn).toContainText('включён'); await btn.click(); await expect(btn).toContainText('выключен');
  expect(await page.evaluate('GAME.muted')).toBe(true);
  await page.reload(); await page.waitForFunction("document.getElementById('loading').style.display==='none'"); await expect(page.locator('#sndBtn')).toContainText('выключен');
  await page.getByRole('button', { name: 'Поехали' }).click(); await expect(page.locator('[data-act=mute]')).toHaveText('🔇');
  await page.locator('[data-act=mute]').click(); expect(await page.evaluate('GAME.muted')).toBe(false); await expect(page.locator('#sndBtn')).toContainText('включён');
});

test('сложность переключается кнопкой и запоминается; «Другая трасса» и «Трасса дня» меняют трассу', async ({ page }) => {
  await open(page, { pause: false });
  const diff = page.locator('#trkDiff'), d0 = await diff.textContent(); await diff.click(); const d1 = await diff.textContent();
  expect(d1, 'подпись сложности сменилась').not.toBe(d0);
  await page.reload(); await page.waitForFunction("document.getElementById('loading').style.display==='none'"); await expect(page.locator('#trkDiff')).toHaveText(d1);
  const s0 = await page.evaluate('TRACK.seed'); await page.locator('#trkNew').click(); const s1 = await page.evaluate('TRACK.seed'); expect(s1, 'другая трасса').not.toBe(s0);
  await page.locator('#trkDaily').click(); expect(await page.evaluate('TRACK.seed === dailySeed()'), 'трасса дня').toBe(true); await expect(page.locator('#trkDaily')).toContainText('✓');
});

test('спокойная езда до 70 км/ч не даёт золото (баг: золото раздавалось каждому)', async ({ page }) => {
  test.setTimeout(600000);
  await open(page); await page.getByRole('button', { name: 'Поехали' }).click(); await autopilot(page);
  await page.evaluate("window.__TEST_PAUSE=true; TRACK_PREF.random=false; generateTrack(1001); startGame(); __T._p = __T.pilotTop; __T.pilotTop = () => { __T._p(); if (kmh() > 70) { INP.gas = false; } };");
  const r = await page.evaluate("__T.run(60 * 330, 120, 'pilotTop', 0)");
  const m = await page.evaluate('({ gold: medalT().gold, total: GAME.t + GAME.pen })');
  test.info().annotations.push({ type: 'итог', description: `x=${Math.round(r.x)}, done=${r.done}, lost=${r.lost}, итог ${Math.round(m.total)} с, золото до ${m.gold} с` });
  if (r.done && !r.lost) expect(m.total, 'время спокойной езды больше порога золота').toBeGreaterThan(m.gold);
  else expect(r.x > 2000 || r.lost, 'спокойная езда не застряла: ' + JSON.stringify(r)).toBe(true);
});
