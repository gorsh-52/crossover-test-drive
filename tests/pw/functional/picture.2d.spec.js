// Картинка 2D: машина в кадре на всех высотах и скоростях, крыша длинного дома не вылезает за стены, линии скорости только у краёв
const { test, expect } = require('@playwright/test');
const { open, autopilot, watchErrors } = require('../helpers');
for (const [vw, vh] of [[390, 844], [1090, 854]]) test.describe(`${vw}×${vh}`, () => {
  test.use({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 });
  test('машина целиком в кадре и над панелью; крыши; линии скорости', async ({ page }) => {
    const errs = watchErrors(page); await open(page); await page.click('text=Поехали'); await autopilot(page);
    await page.evaluate('window.__TEST_PAUSE=true; TRACK_PREF.random=false; generateTrack(1001); startGame();');
    const r = await page.evaluate(() => { const bad = [], cv = document.getElementById('cv'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height, wide = W > H * 1.05;
      const S = __T.spot(120); car.x = S; LAT.X = laneXc(S, 1, 0); LAT.psi = 0;
      for (const v of [0, 50]) for (let lv = 0; lv < 3; lv++) { TILT.lvl = lv; car.vx = v; LAT.camK = v / 50; render(ctx, W, H);
        const rear = tiltProj(LAT.X, car.x - 2.4, 0), nose = tiltProj(LAT.X, car.x + 2.4, 0), lim = wide && DESK ? H : H - 17 * hudUnit() + 2;
        if (!rear || !nose || nose.y < 0 || rear.y > lim || rear.x < 0 || rear.x > W) bad.push('высота ' + (lv + 1) + ', ' + Math.round(v * 3.6) + ' км/ч: машина вне кадра'); }
      const t = document.createElement('canvas'); t.width = W; t.height = H; const tc = t.getContext('2d'); let worst = 0;
      for (const [dx, ds] of [[-9, -6], [-12, 4], [8, 10], [-7, -14]]) { tc.clearRect(0, 0, W, H); const X = LAT.X + dx, s = car.x + ds, len = 40, wid = 11, hg = 7.5;
        drawBox3D(tc, X, s, 0, 0, len, wid, hg, '#808080', (cc) => { cc.fillStyle = '#ff0000'; cc.fillRect(-wid / 2, -len / 2, wid, len); });
        const roof = tiltPoly([[X - wid / 2, s + len / 2, hg], [X + wid / 2, s + len / 2, hg], [X + wid / 2, s - len / 2, hg], [X - wid / 2, s - len / 2, hg]]); if (!roof) continue;
        const px = tc.getImageData(0, 0, W, H).data; let out = 0, tot = 0;
        const inside = (x, y) => { let c = false; for (let i = 0, j = roof.length - 1; i < roof.length; j = i++) { const a = roof[i], b = roof[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
        for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) { const i = (y * W + x) * 4; if (px[i] > 200 && px[i + 1] < 60 && px[i + 3] > 200) { tot++; if (!inside(x, y)) out++; } }
        if (tot) worst = Math.max(worst, out / tot); }
      if (worst > 0.03) bad.push('крыша дома у камеры вылезает за стены: ' + Math.round(worst * 100) + '%');
      tc.clearRect(0, 0, W, H); GAME.running = true; car.vx = 200 / 3.6; for (let i = 0; i < 5; i++) drawFeedback(tc, W, H);
      { const px = tc.getImageData(0, 0, W, H).data; let mid = 0, maxA = 0; for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const a = px[(y * W + x) * 4 + 3]; if (a > 8) { maxA = Math.max(maxA, a); if (x > W * 0.14 && x < W * 0.86) mid++; } }
        if (mid) bad.push('линии скорости заходят в середину экрана'); if (maxA > 0.3 * 255 * 1.6) bad.push('линии скорости слишком яркие'); }
      return bad; });
    expect(r).toEqual([]); expect(errs).toEqual([]);
  });
});
