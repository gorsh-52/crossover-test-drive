// 3D-сцена: каждая обстановка — отдельный тест. Общие проверки: машина в кадре над панелью, бюджет отрисовки,
// земля под машиной, трасса видна на 180 м, дымка и полоса дальнего леса прячут край земли, нет ошибок шейдеров.
const { test, expect } = require('@playwright/test');
const { open, startPaused, scene, frames, pixelAt, watchErrors, TRAFFIC } = require('../helpers');
const VIEWS = [[390, 844], [1090, 854]];
async function common(page, d) {
  const r = await page.evaluate(() => { const cv = document.getElementById('cv'), W = cv.width, H = cv.height, wide = W > H * 1.05, me = GL3D.project(LAT.X, car.x - 2.4, 0), nose = GL3D.project(LAT.X, car.x + 2.4, 0), far = GL3D.project(cx(car.x + 180), car.x + 180, 0);
    return { inFrame: me.y < (wide && DESK ? H : H - 17 * hudUnit() + 2) && nose.y > 0 && me.x > 0 && me.x < W, farY: far.y, H, clear: ENV.weather === 'clear' }; });
  expect.soft(r.inFrame, 'машина в кадре над панелью').toBe(true);
  expect.soft(d.calls, 'вызовов отрисовки (бюджет 250)').toBeLessThanOrEqual(250);
  expect.soft(d.tris, 'треугольников с тенями (бюджет 1 млн)').toBeLessThanOrEqual(1000000);
  expect.soft(d.tplClones, 'модель своей машины не клонирована в трафик').toBe(0);
  expect.soft(d.tileNear[0] < d.carX - 5 && d.tileNear[1] > d.carX + 30, 'ближняя земля под машиной').toBe(true);
  expect.soft(r.farY > 0 && r.farY < r.H, 'трасса в 180 м впереди видна').toBe(true);
  if (r.clear) expect.soft(d.fogFar, 'в ясную погоду дымка не ближе 560 м').toBeGreaterThanOrEqual(560);
  expect.soft(d.treelineR > 300 && d.treelineR < d.tileFar[1] - d.carX, 'полоса дальнего леса ближе края земли').toBe(true);
  expect.soft(d.signs, 'знаков на трассе').toBeGreaterThanOrEqual(3);
  expect.soft(d.postsN, 'придорожные столбики — видимая граница дороги').toBeGreaterThanOrEqual(10);
}
for (const [vw, vh] of VIEWS) test.describe(`${vw}×${vh}`, () => {
  test.use({ viewport: { width: vw, height: vh } });
  let errs;
  test.beforeEach(async ({ page }) => { errs = watchErrors(page); await open(page, { gl: true }); await startPaused(page); });
  test.afterEach(async () => { expect(errs.filter(e => /Shader|WebGL|Error/.test(e)), 'ошибки 3D').toEqual([]); });
  const dbg = async (page, prep) => { const d = await scene(page, prep); d.carX = await page.evaluate('car.x'); return d; };

  test('город днём: постройки', async ({ page }) => {
    const d = await dbg(page, "const z = ZONES.find(z=>TRACK.objects.some(o=>o.t==='block' && o.s>z.from-100 && o.s<z.to+100)) || ZONES[0]; S=(z.from+z.to)/2; ENV.tod=13;");
    await common(page, d); expect(d.staticN).toBeGreaterThan(0); expect(d.headPool, 'днём фары трафика не светят').toBeLessThanOrEqual(0);
  });
  test('город ночью: горят фонари и фары', async ({ page }) => {
    const d = await dbg(page, `const z = ZONES.find(z=>TRACK.objects.some(o=>o.t==='lamp' && o.s>z.from && o.s<z.to)) || ZONES[0]; S=(z.from+z.to)/2; ENV.tod=0.5; spawnTraffic=()=>{}; traffic=[Object.assign(${TRAFFIC({})}, {s:S+20, dir:-1})];`);
    await common(page, d); expect(d.lamps).toBeGreaterThan(0); expect(d.head).toBeGreaterThan(0);
    expect(d.headPool, 'фары трафика ночью светят неярко (баг: у трафика не было фар)').toBeGreaterThan(0.2); expect(d.headPool).toBeLessThan(0.6);
  });
  test('пост ДПС, погоня: мигалка мигает красным и синим', async ({ page }) => {
    const d = await dbg(page, `S = ZONES[0].cam - 12; ENV.tod=12; traffic=[Object.assign(${TRAFFIC({ s: 0, lane: 1, lp: 1, v: 20, vNow: 20, police: true, flash: 0, col: '#e8e9e7' })}, {s: S+12})]; GAME.police.state='chase';`);
    await common(page, d);
    const f = await page.evaluate(() => { const cv = document.getElementById('cv'), c = cv.getContext('2d'), a = []; for (let k = 0; k < 4; k++) { GAME.t += 0.09; render(c, cv.width, cv.height); a.push(GL3D.debug().flash.map(f => f[0] > 1 ? 'R' : f[1] > 1 ? 'B' : '-').join('')); } return a; });
    expect(f.some(x => x.includes('R')) && f.some(x => x.includes('B')), 'мигалка: ' + f).toBe(true);
  });
  test('зима, лес: деревья и видимая канистра (баг: канистры пропали в 3D)', async ({ page }) => {
    const d = await dbg(page, "setSeasons(3); S = Math.max(60, CANS[0][0] - 20); ENV.tod=12;"); await common(page, d);
    expect(d.trees).toBeGreaterThanOrEqual(50); expect(d.cans).toBeGreaterThanOrEqual(1);
    const can = await page.evaluate('CANS.find(c => !GAME.cans[c[0]] && c[0] > car.x + 8)'); const px = await pixelAt(page, await page.evaluate(`cx(${can[0]}) + ${can[1]}`), can[0], 0.4);
    expect(px.rgb[0] > 90 && px.rgb[0] > px.rgb[1] * 1.4 && px.rgb[0] > px.rgb[2] * 1.4, 'в точке канистры красный цвет, а не ' + px.rgb).toBe(true);
  });
  test('высокая камера: следы шин построены и видны на асфальте', async ({ page }) => {
    const d = await dbg(page, "TILT.lvl=2; S = 600; ENV.tod=16; spawnTraffic=()=>{}; traffic=[]; SKIDS=[]; for (let i=0;i<20;i++) SKIDS.push({X:LAT.X - 0.8, s:S - 6 + i*0.4, a:0.8, w:0, q:1});");
    await common(page, d); expect(d.skidVerts).toBeGreaterThanOrEqual(6);
  });
  test('осень: листья лежат на дороге и взлетают из-под машины (баг: летели из ниоткуда)', async ({ page }) => {
    const d = await dbg(page, "setSeasons(1); S = 300; ENV.tod=12; spawnTraffic=()=>{}; traffic=[];"); await common(page, d);
    expect(d.leavesN).toBeGreaterThanOrEqual(60);
    const m = await page.evaluate(() => { const cv = document.getElementById('cv'), c = cv.getContext('2d'); tLeaves.length = 0; const n0 = GL3D.debug().leavesTaken;
      for (let k = 0; k < 40; k++) { car.vx = 20; car.x += 20 / 30; LAT.X = laneXc(car.x, 1, 0); GAME.t += 1 / 30; render(c, cv.width, cv.height); } return { taken: GL3D.debug().leavesTaken - n0, flying: tLeaves.length }; });
    expect(m.taken).toBeGreaterThanOrEqual(3); expect(m.flying).toBeGreaterThanOrEqual(3);
  });
  test('лето: листьев на дороге нет', async ({ page }) => { const d = await dbg(page, "setSeasons(0); S = 300; ENV.tod=12;"); expect(d.leavesN).toBe(0); });
  test('дождь: пасмурно, мокрый асфальт блестит', async ({ page }) => {
    const d = await dbg(page, "S = 1316; ENV.tod=13; ENV.weather='rain'; ENV.wInt=1; ENV.wet=1; ENV.next=999;"); await common(page, d);
    expect(d.groundRough).toBeLessThanOrEqual(0.6); expect(d.sunI).toBeLessThanOrEqual(1.6);
  });
  test('трафик: легковые разных форм, не модель нашей машины', async ({ page }) => {
    const K = ['sedan', 'hatch', 'suv', 'pickup', 'sedan', 'hatch', 'suv', 'sedan', 'hatch', 'suv'];
    const d = await dbg(page, `S = 1316; ENV.tod=13; spawnTraffic=()=>{}; traffic=[]; ${JSON.stringify(K)}.forEach((k,j)=>traffic.push(Object.assign(${TRAFFIC({})}, {s:S+12+j*9, dir:j%2?-1:1, kind:k, col:TCOL[j%TCOL.length]})));`);
    await common(page, d); const uniq = [...new Set(d.tkinds.filter(Boolean))]; expect(uniq.length, 'форм: ' + uniq).toBeGreaterThanOrEqual(4);
  });
});
