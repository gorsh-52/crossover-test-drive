import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://localhost:8765/index.html')
        await pg.wait_for_timeout(20000); print('LOAD', await pg.evaluate("document.getElementById('load').textContent + '|' + document.getElementById('load').style.display"), errs[:5])
        await pg.evaluate("__proto.INP.gas=true"); await pg.wait_for_timeout(9000)
        await pg.screenshot(path='/home/claude/scratch/p3d_0.png')
        await pg.evaluate("__proto.INP.gas=false; __proto.hit(); __proto.hit();"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/home/claude/scratch/p3d_1.png')
        print('ERRS', errs[:5], await pg.evaluate("document.getElementById('hud').innerText"))
        await b.close()
asyncio.run(main())
