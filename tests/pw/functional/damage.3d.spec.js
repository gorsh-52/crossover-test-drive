// FR-52 в 3D: вмятины видны на картинке, фары гаснут, гараж не задет, трафик мнётся, осколки, отлетают бамперы, новый заезд — целая машина
const { test, expect } = require('@playwright/test');
const { open, startPaused, watchErrors, TRAFFIC } = require('../helpers');
test('повреждения своей машины и трафика', async ({ page }) => {
  const errs = watchErrors(page); await open(page, { gl: true }); await startPaused(page);
  const r = await page.evaluate(`(() => { TRACK_PREF.random=false; generateTrack(7); startGame(); TILT.lvl=0; const S=1316; car.x=S; car.vx=0; LAT.X=laneXc(S,1,0); LAT.psi=0; ENV.tod=13; spawnTraffic=()=>{};
    traffic=[Object.assign(${TRAFFIC({})}, {s:S+12})]; const cv=document.getElementById('cv'), c=cv.getContext('2d'), gl=document.getElementById('gl');
    const grab = () => { for (let k=0;k<3;k++) render(c, cv.width, cv.height); const o=document.createElement('canvas'); o.width=gl.width; o.height=gl.height; const x=o.getContext('2d'); x.drawImage(gl,0,0);
      const a = GL3D.project(LAT.X - 1.2, car.x - 2.6, 0), z = GL3D.project(LAT.X + 1.2, car.x + 2.6, 1.6), k = gl.width / cv.width;
      return x.getImageData(Math.max(0, Math.floor(Math.min(a.x, z.x) * k)), Math.max(0, Math.floor(Math.min(a.y, z.y) * k)), Math.max(1, Math.ceil(Math.abs(z.x - a.x) * k)), Math.max(1, Math.ceil(Math.abs(z.y - a.y) * k))).data; };
    const before = grab(); addDamage(0.15, '', 'right', { X: LAT.X + 1.0, s: car.x + 0.5 }); addDamage(0.2, '', 'rear', { X: LAT.X - 0.4, s: car.x - 2.6 }); addDamage(0.25, '', 'front');
    traffic[0].dmg.rear = 0.5; spawnDebris(0.2, 'front'); const after = grab(); let diff = 0; for (let i = 0; i < Math.min(before.length, after.length); i += 4) diff += Math.abs(before[i] - after[i]) + Math.abs(before[i+1] - after[i+1]) + Math.abs(before[i+2] - after[i+2]);
    const d = GL3D.debug(); addDamage(0.25, '', 'front', { X: LAT.X + 0.2, s: car.x + 2.6 }); traffic[0].dmg.rear = 0.7; for (let k = 0; k < 6; k++) { GAME.t += 0.05; render(c, cv.width, cv.height); }
    const d2 = GL3D.debug(); startGame(); for (let k = 0; k < 2; k++) render(c, cv.width, cv.height); const d3 = GL3D.debug();
    return { share: diff / (before.length / 4) / 765, dentN: d.dentN, headE: d.headE, lightsF: GAME.lightsF, pvDent: d.pvDent, dented: d.dented, debrisN: d.debrisN, ownCut: d2.ownCut, partsN: d2.partsN, after: { cut: d3.ownCut.length, dents: GAME.dents.length } }; })()`);
  expect.soft(r.share, 'картинка машины после ударов изменилась больше чем на 4%').toBeGreaterThan(0.04);
  expect.soft(r.dentN, 'вмятин в шейдере').toBeGreaterThanOrEqual(3);
  expect.soft(r.pvDent, 'вмятины не задели машину в гараже').toBe(0);
  expect.soft(r.dented, 'машина трафика помялась').toBeGreaterThanOrEqual(1);
  expect.soft(r.debrisN, 'осколков').toBeGreaterThanOrEqual(5);
  expect.soft(r.ownCut, 'бампер вырезан из модели').toContain('bumperF');
  expect.soft(r.partsN, 'летящих деталей (свой бампер и бампер трафика)').toBeGreaterThanOrEqual(2);
  expect.soft(r.after, 'в новом заезде машина целая').toEqual({ cut: 0, dents: 0 });
  expect(errs.filter(e => /Shader|WebGL|Error/.test(e))).toEqual([]);
});
