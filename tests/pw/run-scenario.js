// Прогон одного сценария автопилота: открыть игру 2D, подготовить, гнать кадры, вернуть итог и ошибки
const { test, expect } = require('@playwright/test');
const { open, startPaused, autopilot, watchErrors, PAUSE } = require('./helpers');
async function runScenario(page, sc) {
  const errs = watchErrors(page);
  await open(page); await page.click('text=Поехали'); await autopilot(page);
  await page.evaluate('window.__TEST_PAUSE=true;');
  await page.evaluate(PAUSE);   // случайность с нуля перед сценарием: загрузка страницы съедает разное число случайных чисел, и итог плавал
  if (sc.prep) await page.evaluate(sc.prep);
  const r = await page.evaluate(`__T.run(${sc.frames}, ${sc.render}, 'pilotTop', 0)`);
  const T = await page.evaluate('({ fails: __T.fails, log: __T.log, maxMs: __T.maxMs, avgMs: __T.sumMs / Math.max(1, __T.renders) })');
  test.info().annotations.push({ type: 'итог', description: `x=${Math.round(r.x)} м, t=${Math.round(r.t)} с, урон ${Math.round(r.dmg * 100)}%, штраф ${r.pen} с${r.lost ? ', сход: ' + r.reason : ''}; кадр ${T.avgMs.toFixed(0)}/${T.maxMs.toFixed(0)} мс` });
  expect(T.fails, 'нарушения во время заезда (кузов под землёй, нечисловое состояние, объект у камеры…)').toEqual([]);
  expect(errs, 'ошибки в консоли').toEqual([]);
  if (sc.expect) expect(sc.expect(r), `ожидание сценария «${sc.note || sc.name}»; итог ${JSON.stringify(r)}; журнал: ${T.log.slice(0, 8).join(' | ')}`).toBe(true);
  return r;
}
module.exports = { runScenario };
