// Общие шаги тестов: открыть игру (2D или 3D), поставить игровой цикл на паузу, рендерить кадры, читать пиксели.
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const URL = 'file://' + path.join(ROOT, 'dist', 'top.html');
// детерминированная случайность и пауза игрового цикла: кадры гоняет тест
const PAUSE = "(()=>{let s=12345;Math.random=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();window.__TEST_PAUSE=false;const _raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(f)=>window.__TEST_PAUSE?0:_raf(f);";

function watchErrors(page) {
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  return errs;
}
async function open(page, { gl = false, pause = true } = {}) {
  if (pause) await page.addInitScript(PAUSE);
  await page.goto(URL + (gl ? '' : '?gl=0'));
  await page.waitForFunction("document.getElementById('loading').style.display==='none'", null, { timeout: 30000 });
  if (gl) { await page.waitForFunction('window.GL3D && (GL3D.ok || GL3D.err)', null, { timeout: 60000 }); const ok = await page.evaluate('GL3D.ok'); if (!ok) throw new Error('3D не запустилась: ' + await page.evaluate('String(GL3D.err)')); }
}
async function startPaused(page) { await page.click('text=Поехали'); await page.evaluate('window.__TEST_PAUSE = true'); }
async function autopilot(page) { await page.addScriptTag({ path: path.join(__dirname, 'autopilot.js') }); }
// поставить сцену: трасса, место, время; prep — JS с доступом к S (метры трассы)
async function scene(page, prep = '', frames = 6) {
  return page.evaluate(`(() => { TRACK_PREF.random=false; generateTrack(7); startGame(); TILT.lvl=1; let S=0; ${prep}; car.x=S; car.vx=0; LAT.X=laneXc(S,1,0); LAT.psi=0;
    const cv=document.getElementById('cv'), c=cv.getContext('2d'); for (let k=0;k<${frames};k++) { GAME.t += 0.07; render(c, cv.width, cv.height); } return window.GL3D && GL3D.ok ? GL3D.debug() : null; })()`);
}
async function frames(page, n = 1, dt = 0.07) { return page.evaluate(`(() => { const cv=document.getElementById('cv'), c=cv.getContext('2d'); for (let k=0;k<${n};k++) { GAME.t += ${dt}; render(c, cv.width, cv.height); } })()`); }
// средний цвет 3×3 в точке трассы (X, s, высота) на 3D-кадре
async function pixelAt(page, X, s, y = 0) {
  // рендер и чтение в одном вызове: буфер WebGL не сохраняется между кадрами
  return page.evaluate(([X, s, y]) => { const cv = document.getElementById('cv'), gl = document.getElementById('gl'); render(cv.getContext('2d'), cv.width, cv.height); const p = GL3D.project(X, s, y), k = gl.width / cv.width;
    const o = document.createElement('canvas'); o.width = gl.width; o.height = gl.height; const x = o.getContext('2d'); x.drawImage(gl, 0, 0);
    const d = x.getImageData(Math.round(p.x * k) - 1, Math.round(p.y * k) - 1, 3, 3).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } return { rgb: [r / 9, g / 9, b / 9].map(Math.round), x: p.x, y: p.y }; }, [X, s, y]);
}
const TRAFFIC = (o) => JSON.stringify(Object.assign({ s: 0, dir: 1, lane: 0, lp: 0, v: 0, vNow: 0, kind: 'sedan', len: 4.6, wid: 1.8, col: '#c02020', col2: '#888', opt: 0.5, crashed: false, braking: false, blink: 0, m: 1300, xOff: 0, yawOff: 0, vX: 0, vS: 0, wT: 0, dmg: { front: 0, rear: 0, left: 0, right: 0 } }, o));
module.exports = { ROOT, URL, PAUSE, watchErrors, open, startPaused, autopilot, scene, frames, pixelAt, TRAFFIC };
