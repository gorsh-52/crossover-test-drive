// Баги 18.12 со скриншота: машина уезжает за трассу, а камера нет; пятно фар трафика прямоугольное; рваные полосы теней
// при низком солнце; следы на снегу светятся белым вечером. Каждая проверка падает на старом коде.
const { test, expect } = require('@playwright/test');
const { open, startPaused, scene, pixelAt, watchErrors, TRAFFIC } = require('../helpers');
test.use({ viewport: { width: 390, height: 844 } });
let errs;
test.beforeEach(async ({ page }) => { errs = watchErrors(page); await open(page, { gl: true }); await startPaused(page); });
test.afterEach(async () => { expect(errs.filter(e => /Shader|WebGL|Error/.test(e)), 'ошибки 3D').toEqual([]); });

test('уехал за трассу на 45 м: камера едет за машиной', async ({ page }) => {
  await scene(page, "S = 700; ENV.tod = 13;", 2);
  const r = await page.evaluate(() => { LAT.X = cx(car.x) + 45; const cv = document.getElementById('cv'); render(cv.getContext('2d'), cv.width, cv.height); const p = GL3D.project(LAT.X, car.x, 0.8); return { x: p.x, y: p.y, W: cv.width, H: cv.height }; });
  expect(r.x > r.W * 0.2 && r.x < r.W * 0.8, `машина в кадре по горизонтали: ${Math.round(r.x)} из ${r.W}`).toBe(true);
  expect(r.y > 0 && r.y < r.H, 'машина в кадре по вертикали').toBe(true);
});
test('пятно фар трафика без прямоугольника: текстура гаснет до нуля по всем краям', async ({ page }) => {
  await scene(page, `S = 700; ENV.tod = 23; spawnTraffic=()=>{}; traffic=[Object.assign(${TRAFFIC({})}, {s:S+30, dir:-1})];`, 2);
  const edge = await page.evaluate(() => { const c = GL3D.headTexCv, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height; let m = 0;
    for (let x = 0; x < W; x++) for (const y of [0, H - 1]) m = Math.max(m, d[(y * W + x) * 4 + 3]); for (let y = 0; y < H; y++) for (const x of [0, W - 1]) m = Math.max(m, d[(y * W + x) * 4 + 3]); return m; });
  expect(edge, 'непрозрачность на краю текстуры пятна (0–255)').toBeLessThanOrEqual(2);
});
test('низкое солнце: тени не длиннее 2,5 высоты, иначе карта теней даёт рваные полосы', async ({ page }) => {
  for (const tod of [6.4, 7, 17.4, 18.6]) { const d = await scene(page, `S = 700; ENV.tod = ${tod};`, 2);
    const [x, y, z] = d.sunDir, len = Math.hypot(x, z) / y; expect(len, `длина тени к высоте в ${tod} ч`).toBeLessThanOrEqual(2.5); }
});
test('вечер на снегу: след темнее снега рядом, а не светится', async ({ page }) => {
  await scene(page, `setSeasons(3); S = 628; ENV.tod = 18.6; spawnTraffic=()=>{}; traffic=[]; resetTracks(); setTrkMode('cars'); for (let m = -30; m <= 0; m += 0.2) { car.x = S + m; LAT.X = cx(car.x) + 1.8; LAT.psi = 0; emitTracks(false); } car.x = S + 6; LAT.X = cx(S) - 2;`, 2);
  const sf = await page.evaluate('surfaceAt(628)'); expect(['packed', 'deepsnow']).toContain(sf);
  const X0 = await page.evaluate('cx(618) + 1.8 + 0.8'), s0 = 618;   // заднее левое колесо шло по X+0,8 от центра машины
  const on = await pixelAt(page, X0, s0, 0.03), off = await pixelAt(page, X0 + 0.7, s0, 0.03), lum = (p) => p.rgb[0] * 0.3 + p.rgb[1] * 0.59 + p.rgb[2] * 0.11;
  expect(lum(on), `след ${on.rgb} темнее снега ${off.rgb}`).toBeLessThan(lum(off) - 4);
});
