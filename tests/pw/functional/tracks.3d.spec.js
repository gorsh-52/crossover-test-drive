// Следы колёс (FR-59): три варианта из гаража. Колея за машиной и трафиком видна в кадре, на всё — не больше одного вызова отрисовки,
// в «только следы машин» прямых колей в текстуре нет, в «только колея» нет следов машин.
const { test, expect } = require('@playwright/test');
const { open, startPaused, scene, watchErrors } = require('../helpers');
const PREP = `const q = LAYOUT.find(q => ['packed','deepsnow','gravel','mud'].includes(q[2]) && q[1]-q[0] > 80); S = q[0] + 50; ENV.tod = 13; resetTracks(); traffic = [];
  for (let m = -40; m <= 0; m += 0.2) { car.x = S + m; LAT.X = cx(car.x) + 1.8 + Math.sin(m / 6) * 0.8; LAT.psi = 0; emitTracks(false); }
  const t = { s: S - 20, dir: 1, lane: 0, lp: 0, v: 15, vNow: 15, kind: 'suv', len: 4.6, wid: 1.84, col: '#335', col2: '#335', opt: 0, crashed: false, braking: false, blink: 0, m: 1800 };
  traffic = [t]; for (let m = 0; m < 40; m += 0.25) { t.s = S - 20 + m; emitTracks(true); } car.x = S; LAT.X = cx(S) + 1.8;`;
const shot = (page) => page.evaluate(() => { const cv = document.getElementById('cv'), c = cv.getContext('2d'); render(c, cv.width, cv.height); const g = document.querySelector('canvas#gl') || document.querySelector('canvas:not(#cv)');
  const o = document.createElement('canvas'); o.width = 120; o.height = 260; const x = o.getContext('2d'); x.drawImage(g, g.width * 0.3, g.height * 0.55, g.width * 0.4, g.height * 0.4, 0, 0, 120, 260); return Array.from(x.getImageData(0, 0, 120, 260).data); });
const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 18) n++; return n; };
for (const season of [3, 1]) test.describe(season === 3 ? 'зима, снег' : 'осень, грунт', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  let errs;
  test.beforeEach(async ({ page }) => { errs = watchErrors(page); await open(page, { gl: true }); await startPaused(page); });
  test.afterEach(async () => { expect(errs.filter(e => /Shader|WebGL|Error/.test(e)), 'ошибки 3D').toEqual([]); });
  test('следы машин видны, на них один вызов отрисовки, варианты различаются', async ({ page }) => {
    const r = {};
    for (const m of ['cheap', 'cars', 'mix']) { const d = await scene(page, `setSeasons(${season}); setTrkMode('${m}'); ${PREP}`, 4); r[m] = { calls: d.calls, n: d.tracksN, px: await shot(page) };
      const off = await page.evaluate(() => { resetTracks(); const cv = document.getElementById('cv'); render(cv.getContext('2d'), cv.width, cv.height); return GL3D.debug().calls; }); r[m].offPx = await shot(page); r[m].callsOff = off; }
    expect(r.cheap.n, '«только колея»: следов машин нет').toBe(0);
    expect(r.cars.n, 'свои четыре колеса и две колеи трафика').toBeGreaterThan(200);
    expect(r.cars.calls - r.cars.callsOff, 'следы — не больше одного вызова отрисовки').toBeLessThanOrEqual(1);
    expect(diff(r.cars.px, r.cars.offPx), 'след за машиной заметен в кадре').toBeGreaterThan(150);
    expect(diff(r.cars.offPx, r.cheap.offPx), 'без следов машин «только следы» и «только колея» отличаются текстурой колеи').toBeGreaterThan(150);
  });
});
