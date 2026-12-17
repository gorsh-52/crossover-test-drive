# сценарии облёта: свайп поворачивает камеру вокруг машины, колесо приближает, двойной тап возвращает камеру погони,
# свайп с кнопки газа облёт не включает
import asyncio, math
from playwright.async_api import async_playwright
FAIL = []
def check(name, ok, info=''):
    print(('OK  ' if ok else 'FAIL'), name, info)
    if not ok: FAIL.append(name)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1, has_touch=True)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_function("document.getElementById('load').style.display==='none'", timeout=60000)
        await pg.wait_for_timeout(1500)
        cam = "(()=>{const c=__proto.scene.children.find(o=>o.isCamera)||null; return null})()"
        await pg.evaluate("window.__cp=()=>{const r=__proto.renderer; return null}")
        st = lambda: pg.evaluate("({on:__proto.orb.on, yaw:__proto.orb.yaw, pitch:__proto.orb.pitch, dist:__proto.orb.dist})")
        check('по умолчанию камера погони', not (await st())['on'])
        # свайп по кнопке газа: облёт не включается
        g = await pg.query_selector('[data-k=gas]'); check('кнопка газа видна на сенсорном экране', await g.is_visible())
        await pg.mouse.move(350, 780); await pg.mouse.down(); await pg.mouse.move(250, 700, steps=8); await pg.mouse.up()
        check('свайп с кнопки не крутит камеру', not (await st())['on'])
        # горизонтальный свайп по экрану
        await pg.mouse.move(300, 400); await pg.mouse.down(); await pg.mouse.move(100, 400, steps=12); await pg.mouse.up()
        s1 = await st(); check('свайп включает облёт', s1['on']); check('свайп поворачивает камеру', abs(s1['yaw']) > 1.0, f"yaw={s1['yaw']:.2f}")
        await pg.wait_for_timeout(1200); await pg.screenshot(path='/home/claude/scratch/orb_0.png')
        # вертикальный свайп вниз опускает камеру к земле, не ниже предела
        await pg.mouse.move(200, 200); await pg.mouse.down(); await pg.mouse.move(200, 0, steps=12); await pg.mouse.up(); await pg.wait_for_timeout(800)
        s2 = await st(); check('камера опускается и упирается в предел', 0.06 <= s2['pitch'] < s1['pitch'], f"pitch {s1['pitch']:.2f}->{s2['pitch']:.2f}")
        await pg.screenshot(path='/home/claude/scratch/orb_1.png')
        # колесо приближает, предел 3.5 м
        for _ in range(12): await pg.mouse.wheel(0, -400)
        s3 = await st(); check('приближение упирается в предел 5.4 м', abs(s3['dist'] - 5.4) < 0.01, f"dist={s3['dist']:.2f}")
        cy = await pg.evaluate('__proto.camY()'); cd = await pg.evaluate('__proto.camDist()')
        check('вплотную камера снаружи кузова и над землёй', cd > 5 and cy > 0.3, f'до центра {cd:.2f} м, высота {cy:.2f} м')
        await pg.wait_for_timeout(500); await pg.screenshot(path='/home/claude/scratch/orb_2.png')
        # камера не уходит под землю и не внутрь машины
        y = await pg.evaluate("(()=>{let c; __proto.scene.traverse(o=>{}); return 0})()")
        # двойной тап возвращает камеру погони
        await pg.evaluate('''(()=>{const c=document.getElementById('c'); const ev=(t)=>c.dispatchEvent(new PointerEvent(t,{pointerId:7,clientX:200,clientY:400,bubbles:true}));
          ev('pointerdown'); ev('pointerup'); ev('pointerdown'); ev('pointerup');})()''')   # тапы подряд в одном вызове: программный рендер тормозит события браузера больше чем на секунду
        check('двойной тап возвращает камеру погони', not (await st())['on'])
        # кнопка КАМ из облёта тоже возвращает
        await pg.mouse.move(300, 400); await pg.mouse.down(); await pg.mouse.move(150, 420, steps=6); await pg.mouse.up()
        await pg.click('#camBtn'); check('КАМ из облёта возвращает камеру погони', not (await st())['on'])
        # облёт на ходу: камера держится рядом с машиной
        await pg.mouse.move(300, 400); await pg.mouse.down(); await pg.mouse.move(150, 400, steps=6); await pg.mouse.up()
        await pg.evaluate("__proto.INP.gas=true"); await pg.wait_for_timeout(5000); await pg.evaluate("__proto.INP.gas=false")
        d = await pg.evaluate("__proto.camDist()")
        check('на ходу камера не отстаёт от машины', abs(d - (await st())['dist']) < 0.6, f"до машины {d:.2f} м")
        await pg.screenshot(path='/home/claude/scratch/orb_3.png')
        check('нет ошибок на странице', not errs, str(errs[:3]))
        await b.close()
    print('ИТОГ', 'все прошли' if not FAIL else 'упали: ' + ', '.join(FAIL))
asyncio.run(main())
