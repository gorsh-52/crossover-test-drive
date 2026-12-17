# колёса прототипа: четыре колеса найдены, крутятся по пройденному пути, передние поворачиваются с рулём, суппорты не крутятся
import asyncio, math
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
        info = await pg.evaluate("({n: window.__wheels, nodes: __proto.me().wheels.length, steer: __proto.me().wheels.filter(w=>w.steer).length, r: __proto.me().wheels[0].r, cal: __proto.me().wheels.map(w=>w.node.children.length - 1)})")
        check('найдено 4 колеса: два передних узла и задняя ось', info['n'] == 4 and info['nodes'] == 3 and info['steer'] == 2, str(info))
        check('суппорты висят на узле поворота, а не на вращении', all(c >= 1 for c in info['cal']), str(info['cal']))
        check('радиус колеса похож на настоящий (0.33–0.40 м)', 0.33 < info['r'] < 0.40, f"r={info['r']:.3f}")
        s0 = await pg.evaluate("({a: __proto.me().wheels[0].spin.rotation.z, s: __proto.car.s})")
        await pg.wait_for_timeout(1500); await pg.evaluate("__proto.INP.gas=true"); await pg.wait_for_timeout(7000); await pg.evaluate("__proto.INP.gas=false")
        s1 = await pg.evaluate("({a: __proto.me().wheels[0].spin.rotation.z, s: __proto.car.s, ar: __proto.me().wheels[2].spin.rotation.z})")
        dist = s1['s'] - s0['s']; turn = -(s1['a'] - s0['a']) * info['r']
        check('колесо прокручивается на пройденный путь, вперёд', dist > 0.5 and abs(turn - dist) / dist < 0.2, f"путь {dist:.1f} м, по колесу {turn:.1f} м")
        await pg.evaluate("__proto.INP.right=true"); await pg.wait_for_timeout(800)
        st = await pg.evaluate("__proto.me().wheels.map(w=>+w.node.rotation.y.toFixed(2))")
        await pg.evaluate("__proto.INP.right=false")
        check('вправо: передние повёрнуты, задняя ось нет', st[0] < -0.15 and st[1] < -0.15 and abs(st[2]) < 1e-6, str(st))
        await pg.evaluate("Object.assign(__proto.orb, {on:true, yaw:0.9, pitch:0.15, dist:6.5, vy:0, vp:0}); __proto.INP.right=true")
        await pg.wait_for_timeout(1200); await pg.screenshot(path='/home/claude/scratch/wh_0.png'); await pg.evaluate("__proto.INP.right=false")
        calls = await pg.evaluate("__proto.renderer.info.render.calls")
        check('вызовов отрисовки на кадр не больше 400', calls <= 400, f"{calls}")
        check('нет ошибок на странице', not errs, str(errs[:3]))
        await b.close()
    print('ИТОГ', 'все прошли' if not FAIL else 'упали: ' + ', '.join(FAIL))
asyncio.run(main())
