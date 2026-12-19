// Гараж и игра показывают одну и ту же машину (баг: в гараже одна модель, в игре другая)
const { test, expect } = require('@playwright/test');
const { open, startPaused } = require('../helpers');
test('модель в гараже совпадает с моделью в заезде', async ({ page }) => {
  await open(page, { gl: true });
  await page.waitForTimeout(500);
  const g = await page.evaluate(() => GL3D.modelInfo ? GL3D.modelInfo() : null);
  expect(g, 'GL3D.modelInfo нет').not.toBeNull();
  expect(g.previewTris, 'в гараже модель есть').toBeGreaterThan(10000);
  expect(g.previewTris, 'в гараже модель из того же шаблона').toBe(g.templateTris);
  await startPaused(page); await page.evaluate("(() => { const cv=document.getElementById('cv'); render(cv.getContext('2d'), cv.width, cv.height); })()");
  const g2 = await page.evaluate(() => GL3D.modelInfo());
  expect(g2.gameTris, 'в заезде та же модель, что в гараже').toBe(g.previewTris);
});
