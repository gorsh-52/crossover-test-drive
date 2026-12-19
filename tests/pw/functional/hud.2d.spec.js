// Панель: покрытие и время суток соответствуют тому, что на дороге (баг: в дождь панель писала «сухой асфальт»)
const { test, expect } = require('@playwright/test');
const { open, startPaused, autopilot } = require('../helpers');
test('в дождь на асфальте панель пишет «мокрый асфальт», после высыхания — «сухой»', async ({ page }) => {
  await open(page); await startPaused(page); await autopilot(page);
  const r = await page.evaluate(() => { TRACK_PREF.random = false; generateTrack(1001); startGame(); const S = __T.spot(120); car.x = S; LAT.X = laneXc(S, 1, 0);
    ENV.weather = 'rain'; ENV.wInt = 1; ENV.next = 999; ENV.wet = 0; for (let i = 0; i < 60 * 6; i++) update(1 / 60); const wet = SURF[ENVT.surface(car.x)].name;
    ENV.pending = 'clear'; for (let i = 0; i < 60 * 80; i++) { car.x = S; update(1 / 60); } return { wet, dry: SURF[ENVT.surface(car.x)].name, phase: phaseName() }; });
  expect(r.wet).toContain('мокр'); expect(r.dry).toContain('сух');
});
test('на панели название фазы суток', async ({ page }) => {
  await open(page); await startPaused(page);
  const txt = await page.evaluate(() => { ENV.tod = 17.2; let s = ''; const c = document.getElementById('cv').getContext('2d'), f = c.fillText.bind(c); c.fillText = (t, ...a) => { s += t + '|'; return f(t, ...a); }; render(c, c.canvas.width, c.canvas.height); c.fillText = f; return s; });
  expect(txt).toContain('вечер');
});
