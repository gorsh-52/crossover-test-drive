// FR-48: три высоты камеры
const { test, expect } = require('@playwright/test');
const { open, startPaused, watchErrors } = require('../helpers');
test.use({ deviceScaleFactor: 2 });
test('три высоты по кругу и запоминаются; выше — мельче машина и дальше видно; машина над панелью', async ({ page }) => {
  const errs = watchErrors(page); await open(page); await startPaused(page);
  const r = await page.evaluate(() => { const cv = document.getElementById('cv'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height, m = []; TILT.lvl = 0;
    for (let k = 0; k < 3; k++) { render(ctx, W, H); const rear = tiltProj(LAT.X, car.x - 2.4, 0), nose = tiltProj(LAT.X, car.x + 2.4, 0), aTop = Math.asin(TCAM.sin) - Math.atan(TCAM.Hc / TCAM.f);
      m.push({ len: rear.y - nose.y, rearY: rear.y, noseY: nose.y, h: TCAM.h, see: aTop > 0.005 ? TCAM.h / Math.tan(aTop) : 9999, lim: H - 17 * hudUnit() + 2, H }); TAP.cam(); }
    return { m, lvl: TILT.lvl, saved: localStorage.getItem('p3_camlvl2'), label: document.querySelector('[data-act=cam]').textContent }; });
  const { m } = r;
  expect(r.lvl, 'после трёх нажатий не первая высота').toBe(0); expect(r.saved).toBe('0'); expect(r.label).toBe('▲1');
  m.forEach((x, k) => {
    expect.soft(x.h, `высота ${k + 1}: камера ниже ${[24, 34, 48][k]} м`).toBeLessThanOrEqual([24, 34, 48][k]);
    expect.soft(x.see, `высота ${k + 1}: у верхнего края дорога видна минимум на 180 м`).toBeGreaterThanOrEqual(180);
    expect.soft(x.noseY > 0 && x.rearY < x.lim, `высота ${k + 1}: машина на экране и над панелью`).toBe(true);
    expect.soft(x.len, `высота ${k + 1}: машина не меньше 4% экрана`).toBeGreaterThan(x.H * 0.04); });
  expect(m[0].len > m[1].len && m[1].len > m[2].len, 'машина мельчает с высотой').toBe(true);
  expect(m[0].h < m[1].h && m[1].h < m[2].h, 'камера поднимается').toBe(true);
  expect(errs).toEqual([]);
});
