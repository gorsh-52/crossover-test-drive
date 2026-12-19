// Снимки-эталоны: кадр сравнивается с принятым образцом (допуск 3% пикселей). Ловит визуальные регрессии, которые не видны
// по счётчикам: смену камеры, артефакты отрисовки, пропавшие объекты. Новый образец: npx playwright test --project=visual --update-snapshots
const { test, expect } = require('@playwright/test');
const { open, startPaused, TRAFFIC } = require('../helpers');
const SHOTS = [
  ['2d-gorod-den', false, "const z = ZONES.find(z=>TRACK.objects.some(o=>o.t==='block' && o.s>z.from-100 && o.s<z.to+100)) || ZONES[0]; S=(z.from+z.to)/2; ENV.tod=13;"],
  ['2d-noch-dozhd', false, "S = 1316; ENV.tod=0.3; ENV.weather='rain'; ENV.wInt=1; ENV.wet=1;"],
  ['3d-gorod-den', true, "const z = ZONES.find(z=>TRACK.objects.some(o=>o.t==='block' && o.s>z.from-100 && o.s<z.to+100)) || ZONES[0]; S=(z.from+z.to)/2; ENV.tod=13;"],
  ['3d-osen-listya', true, "setSeasons(1); S = 300; ENV.tod=12.3;"],
  ['3d-vecher-derevnya', true, "const st=TRACK.settlements.find(s=>s.type==='village'); S=st?(st.from+st.to)/2:800; ENV.tod=17.3;"],
  ['3d-noch-fary', true, "S = 1316; ENV.tod=0.3;"],
  ['3d-dozhd', true, "S = 1316; ENV.tod=13; ENV.weather='rain'; ENV.wInt=1; ENV.wet=1;"],
  ['3d-trafik-povrezhdeniya', true, `S = 1316; ENV.tod=13; traffic=[Object.assign(${TRAFFIC({})}, {s:S+12}), Object.assign(${TRAFFIC({ kind: 'suv', col: '#2c4f86' })}, {s:S+22, lane:1, lp:1})]; traffic[0].dmg.rear=0.6; addDamage(0.2,'','front',{X:LAT.X+0.4,s:S+2.6}); addDamage(0.12,'','right',{X:LAT.X+1,s:S+0.5});`],
];
for (const [name, gl, prep] of SHOTS) test(name, async ({ page }) => {
  await open(page, { gl }); await startPaused(page);
  await page.evaluate(`(() => { if (window.GL3D) GL3D.lockScale = 1; TRACK_PREF.random=false; generateTrack(7); startGame(); TILT.lvl=1; let S=0; car.x=1; LAT.X=0; ENV.weather='clear'; ENV.wInt=0; ENV.wet=0; ENV.pending=null; ${prep}; car.x=S; car.vx=0; LAT.X=laneXc(S,1,0); LAT.psi=0; ENV.next=999; spawnTraffic=()=>{};
    GAME.msgT=0; GAME.msg=''; GAME.hurt=0; GAME.shake=0; GAME.flash=0; const cv=document.getElementById('cv'), c=cv.getContext('2d'); for (let k=0;k<8;k++) { GAME.t += 0.07; render(c, cv.width, cv.height); } })()`);
  await expect(page).toHaveScreenshot(name + '.png');
});
