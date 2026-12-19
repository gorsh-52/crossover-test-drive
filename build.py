import base64, io, json, os
from PIL import Image
L = 'assets/' if os.path.isdir('assets') else '/home/claude/spike003/layers_final/'   # в репозитории картинки лежат в assets/
def webp(name, q=82, lossless=False):
    im = Image.open(L + name); b = io.BytesIO()
    if name.endswith('mask.png'): im = im.convert('L'); im.save(b, 'WEBP', quality=70)
    else: im.save(b, 'WEBP', quality=q, method=6)
    return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
assets = json.dumps({k: webp(k + '.png') for k in ['side_grey', 'side_mask', 'wheel', 'top_grey', 'top_mask']})
tpl = open('template.html').read(); core = ''.join(open(f).read() + '\n' for f in ['physics.js', 'common.js', 'ui.js', 'track_gen.js'])
btn_side = '''<div class="btn" data-act="brake" style="left:2vw;bottom:3vh;width:16vw;height:30vh">ТОРМОЗ</div>
<div class="btn" data-act="gas" style="right:2vw;bottom:3vh;width:16vw;height:30vh">ГАЗ</div>
<div class="btn paddle" data-act="down" style="left:2vw;top:34vh">−</div>
<div class="btn paddle" data-act="up" style="right:2vw;top:34vh">+</div>
<div class="btn" data-act="drive" style="left:50%;transform:translateX(-50%);top:13vh;width:16vw;height:9vh">ПРИВОД</div>
<div class="btn" data-act="mute" style="left:50%;transform:translateX(-50%);bottom:3vh;width:8vw;height:9vh">🔊</div>
<div class="btn" data-act="restart" style="left:30vw;top:13vh;width:9vw;height:9vh">↻</div>'''
btn_top = '''<div class="btn ped" data-act="left" style="left:calc(var(--u)*0.9);bottom:calc(var(--u)*2 + env(safe-area-inset-bottom));width:calc(var(--u)*5.5);height:calc(var(--u)*8.5);font-size:calc(var(--u)*2.2)">◀</div>
<div class="btn ped" data-act="right" style="left:calc(var(--u)*6.8);bottom:calc(var(--u)*2 + env(safe-area-inset-bottom));width:calc(var(--u)*5.5);height:calc(var(--u)*8.5);font-size:calc(var(--u)*2.2)">▶</div>
<div class="btn ped" data-act="brake" style="right:calc(var(--u)*6.8);bottom:calc(var(--u)*2 + env(safe-area-inset-bottom));width:calc(var(--u)*5.5);height:calc(var(--u)*6.5);font-size:calc(var(--u)*0.95)">ТОРМОЗ</div>
<div class="btn ped" data-act="hand" style="right:calc(var(--u)*6.8);bottom:calc(var(--u)*9.3 + env(safe-area-inset-bottom));width:calc(var(--u)*5.5);height:calc(var(--u)*3.2);font-size:calc(var(--u)*0.85)">РУЧНИК</div>
<div class="btn ped" data-act="gas" style="right:calc(var(--u)*0.9);bottom:calc(var(--u)*2 + env(safe-area-inset-bottom));width:calc(var(--u)*5.5);height:calc(var(--u)*10.5);font-size:calc(var(--u)*1.3)">ГАЗ</div>

<div class="btn chip" data-act="mute" style="right:calc(var(--u)*0.9 + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + var(--u)*12.4)">🔊</div>
<div class="btn chip" data-act="restart" style="right:calc(var(--u)*0.9 + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + var(--u)*16.2)">↻</div>
<div class="btn chip" data-act="cam" style="right:calc(var(--u)*0.9 + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + var(--u)*20.0)">▲2</div>
<div class="btn chip" data-act="garage" style="right:calc(var(--u)*0.9 + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + var(--u)*23.8)">🏠</div>
<div class="btn chip" data-act="cruise" style="right:calc(var(--u)*0.9 + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + var(--u)*27.6)">КК</div>
<div class="btn chip" data-act="rev" style="right:calc(var(--u)*0.9 + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + var(--u)*31.4)">R</div>'''
SEARCH = {'side': 'Браузерная 2D-гонка с видом сбоку: кроссовер едет 3 км от осени к зиме по асфальту, грязи, броду и гололёду, мимо камер скорости. Меняются погода и время суток, летят листья и снег. Ручная коробка на 7 передач с лепестками и зонами переключения, бензин и повреждения, передний и полный привод. Работает на телефоне в горизонтальной ориентации и с клавиатуры.',
          'top': 'Браузерная 3D-гонка с видом сверху: кроссовер едет по извилистой дороге 3 км через смену сезонов через грязь, брод и гололёд, мимо камер скорости. Погода и время суток меняются. Коробка автомат, на дороге встречный и попутный трафик, есть бензин и повреждения. Вертикальный экран телефона. Работает на телефоне и с клавиатуры.'}
ROT = {'side': ('@media (orientation:portrait) and (pointer:coarse){#rotate{display:flex}}', 'Вид сбоку работает в горизонтальной ориентации'),
       'top': ('@media (orientation:landscape) and (pointer:coarse) and (max-height:540px){#rotate{display:flex}}', 'Вид сверху работает в вертикальной ориентации')}
os.makedirs('dist', exist_ok=True)
for view, title, head, btn, hint in [x for x in [
    ('side', 'Прототип А: вид сбоку', 'Вид сбоку', btn_side, 'Зелёная зона на тахометре — когда переключаться вверх, мимо зоны +1 с. Клавиатура: → газ, ← тормоз, ↑/↓ передачи, пробел привод, M звук, R заново.'),
    ('top', 'Прототип Б: вид сверху', 'Вид сверху', btn_top, 'Коробка автомат. Кнопка ▲ переключает три высоты камеры. Клавиатура: ↑ газ, ↓ тормоз, ←/→ руль, пробел ручник, F полный привод, K круиз, M звук, R заново, C высота камеры.')] if x[0] == 'top']:
    out = (tpl.replace('{{TITLE}}', title).replace('{{SEARCH}}', SEARCH[view]).replace('{{HEAD}}', head).replace('{{BUTTONS}}', btn)
           .replace('{{HINT}}', hint).replace('{{VIEW}}', view).replace('{{ROTATE_CSS}}', ROT[view][0]).replace('{{ROTATE_TXT}}', ROT[view][1]).replace('{{ASSETS}}', assets).replace('{{CORE}}', core).replace('{{GLJS}}', (open('gl/gl3d.bundle.js').read().replace('</script', '<\\/script') if view == 'top' and os.path.exists('gl/gl3d.bundle.js') else '')).replace('{{VIEWJS}}', (open('top_env.js').read() + '\n' + open('top_objects.js').read() + '\n' + open('top_tilt.js').read() + '\n' if view == 'top' else '') + open(view + '.js').read() + ('\n' + open('meta.js').read() if view == 'top' else '')))
    open(f'dist/{view}.html', 'w').write(out); print(view, len(out) // 1024, 'KB')
    if view == 'top': open('index.html', 'w').write(out)   # страница для GitHub Pages
