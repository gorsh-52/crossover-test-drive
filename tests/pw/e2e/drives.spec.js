// E2E: длинные заезды автопилотом по трассе и погони полиции, через игровой цикл целиком
const { test } = require('@playwright/test');
const { runScenario } = require('../run-scenario');
for (const sc of require('../scenarios').filter(s => s.kind === 'e2e'))
  test(`${sc.name}${sc.note ? ': ' + sc.note : ''}`, async ({ page }) => { await runScenario(page, sc); });
