// FR-19 в 3D: четыре фазы суток различимы на одном месте трассы
const { test, expect } = require('@playwright/test');
const { open, startPaused } = require('../helpers');
test('утро, день, вечер, ночь различаются: ночь темнее всех, вечер теплее всех, тени утром и вечером в разные стороны', async ({ page }) => {
  await open(page, { gl: true }); await startPaused(page);
  const m = await page.evaluate(() => { const out = [], cv = document.getElementById('cv'), c = cv.getContext('2d'), gl = document.getElementById('gl');
    for (const tod of [6.9, 12.3, 17.1, 0.3]) { TRACK_PREF.random = false; generateTrack(7); setSeasons(0); startGame(); TILT.lvl = 0; car.x = 600; LAT.X = laneXc(600, 1, 0); ENV.tod = tod; ENV.weather = 'clear'; ENV.wInt = 0; ENV.wet = 0; ENV.next = 999;
      for (let k = 0; k < 4; k++) render(c, cv.width, cv.height); const o = document.createElement('canvas'); o.width = 96; o.height = 96; const x = o.getContext('2d'); x.drawImage(gl, 0, 0, 96, 96);
      const d = x.getImageData(0, 0, 96, 96).data; let R = 0, G = 0, B = 0; for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; } const n = d.length / 4; out.push({ rgb: [R / n, G / n, B / n], sun: GL3D.debug().sunDir }); }
    return out; });
  const N = ['утро', 'день', 'вечер', 'ночь'], lum = m.map(x => (x.rgb[0] + x.rgb[1] + x.rgb[2]) / 3), warm = m.map(x => x.rgb[0] / Math.max(1, x.rgb[2]));
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect.soft(Math.hypot(...m[i].rgb.map((v, k) => v - m[j].rgb[k])), `${N[i]} и ${N[j]} различаются`).toBeGreaterThan(14);
  expect.soft(lum[3], 'ночь темнее остальных на 20+').toBeLessThan(Math.min(...lum.slice(0, 3)) - 20);
  expect.soft(warm[2], 'вечер самый тёплый').toBeGreaterThan(Math.max(warm[0], warm[1], warm[3]) + 0.1);
  expect(m[0].sun[0] > 0.2 && m[2].sun[0] < -0.2, 'утром солнце справа, вечером слева').toBe(true);
});
