// Функциональные: короткие сценарии одной механики — столкновения, трафик после аварии, следы шин, ручник, брод
const { test } = require('@playwright/test');
const { runScenario } = require('../run-scenario');
for (const sc of require('../scenarios').filter(s => s.kind === 'functional'))
  test(`${sc.name}${sc.note ? ': ' + sc.note : ''}`, async ({ page }) => { await runScenario(page, sc); });
