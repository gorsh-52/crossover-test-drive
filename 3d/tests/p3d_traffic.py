# машины ДПС и фуры в 3D: есть в сцене, мигалки мигают попеременно, кадры крупно
import asyncio
from playwright.async_api import async_playwright
FAIL = []
def check(name, ok, info=''):
    print(('OK  ' if ok else 'FAIL'), name, info)
    if not ok: FAIL.append(name)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 390, 'height': 600}, device_scale_factor=2)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_function("document.getElementById('load').style.display==='none'", timeout=60000)
        n = await pg.evaluate("({fl: __proto.flashers.length, police: __proto.traffic.filter(t=>t.police).length, truck: __proto.traffic.filter(t=>t.truck).length})")
        check('в потоке есть ДПС и фуры, на посту две машины', n['police'] >= 1 and n['truck'] >= 2 and n['fl'] >= 3, str(n))
        seq = []
        for _ in range(6):
            seq.append(await pg.evaluate("[__proto.flashers[0].red.emissiveIntensity, __proto.flashers[0].blue.emissiveIntensity]")); await pg.wait_for_timeout(110)
        alt = all((r > 1) != (bl > 1) for r, bl in seq) and len({r > 1 for r, _ in seq}) == 2
        check('мигалка: красный и синий горят попеременно', alt, str([[round(a, 1), round(c, 1)] for a, c in seq]))
        # пост ДПС крупно
        await pg.evaluate("__proto.car.s = 250; __proto.car.v = 0; Object.assign(__proto.orb, {on:true, yaw:1.2, pitch:0.28, dist:13, vy:0, vp:0})")
        await pg.wait_for_timeout(1500); await pg.screenshot(path='/home/claude/scratch/tr_0.png')
        # фура крупно: ставим свою машину рядом с ней и замораживаем поток
        await pg.evaluate("(()=>{const t=__proto.traffic.find(t=>t.truck); __proto.traffic.forEach(q=>q.v=0); __proto.car.s=t.s-21; __proto.car.x=-2.2; __proto.car.yaw=0; __proto.car.v=0; Object.assign(__proto.orb,{on:true,yaw:0.3,pitch:0.22,dist:8,vy:0,vp:0});})()")
        await pg.wait_for_timeout(1500); await pg.screenshot(path='/home/claude/scratch/tr_1.png')
        check('нет ошибок на странице', not errs, str(errs[:3]))
        await b.close()
    print('ИТОГ', 'все прошли' if not FAIL else 'упали: ' + ', '.join(FAIL))
asyncio.run(main())
