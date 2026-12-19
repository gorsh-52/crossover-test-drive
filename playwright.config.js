// Пирамида тестов в Playwright Test. Юниты — node --test (tests/unit), здесь функциональные, E2E и снимки-эталоны.
// Проекты: functional-2d — фичи на быстрой отрисовке 2D; functional-3d — 3D-сцена (программный WebGL);
// e2e — путь игрока через интерфейс и заезды автопилотом; visual — сравнение кадров с эталонами.
const { defineConfig } = require('@playwright/test');
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
module.exports = defineConfig({
  testDir: 'tests/pw', outputDir: 'tests/out/pw', timeout: 180000, expect: { timeout: 15000, toHaveScreenshot: { maxDiffPixelRatio: 0.03, threshold: 0.25 } },
  workers: 2, fullyParallel: true, retries: 0,
  reporter: [['list'], ['json', { outputFile: 'tests/out/pw-report.json' }]],
  use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  snapshotPathTemplate: 'tests/pw/visual/__snapshots__/{arg}{ext}',
  projects: [
    { name: 'functional-2d', testMatch: /functional\/.*\.2d\.spec\.js/ },
    { name: 'functional-3d', testMatch: /functional\/.*\.3d\.spec\.js/, use: { launchOptions: { args: GL } } },
    { name: 'e2e', testMatch: /e2e\/.*\.spec\.js/, timeout: 400000 },
    { name: 'visual', testMatch: /visual\/.*\.spec\.js/, use: { launchOptions: { args: GL } } },
    { name: 'drive', testMatch: /drive\/.*\.spec\.js/, timeout: 600000, use: { launchOptions: { args: GL } } },
  ],
});
