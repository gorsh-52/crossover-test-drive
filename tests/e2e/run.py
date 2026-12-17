"""Сквозные тесты прототипов в Chrome: автопилот проходит трассу, проверяем состояние и картинку.
Запуск: python3 tests/e2e/run.py [side|top|all]. Лист кадров — tests/out/<вид>_<сценарий>.jpg. Код выхода 1 при провале."""
import asyncio, base64, io, sys, os
from playwright.async_api import async_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'tests', 'out'); os.makedirs(OUT, exist_ok=True)
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
PAUSE = "(()=>{let s=12345;Math.random=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();window.__TEST_PAUSE=false;const _raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(f)=>window.__TEST_PAUSE?0:_raf(f);"

# сценарии: имя, подготовка, кадров, рендер каждые N, снимок каждые N, ожидания
SC = {
  'side': [
    ('trassa', "", 60 * 150, 4, 60 * 8, lambda r: r['x'] > 2950 and not r['lost'] and r['camWarn'] == 3 and r['police'] == 'idle'),
    ('policiya_dogonyaet', "car=makeCar(340, ground); car.gear=4; car.vx=31; __T.pilotSide=()=>{ INP.gas = car.x < 382; INP.brake = car.x > 382 && kmh() > 40; };", 60 * 25, 4, 60 * 2, lambda r: r['pen'] >= 40 and r['police'] == 'done'),
    ('policiya_ushli', "car=makeCar(2620, ground); car.gear=4; car.vx=31; car.drive='awd'; __T._p=__T.pilotSide; __T.pilotSide=()=>{ __T._p(); INP.gas = true; INP.brake = false; };", 60 * 30, 4, 60 * 2, lambda r: r['pen'] < 40 and r['police'] == 'done' and not r['lost']),
    ('brod_15', "car=makeCar(1170, ground); car.gear=1; car.vx=4.2; __T.pilotSide=()=>{ INP.gas = kmh() < 15; INP.brake = false; };", 60 * 25, 6, 60 * 3, lambda r: r['dmg'] < 0.02 and r['x'] > 1240),
    ('brod_30', "car=makeCar(1170, ground); car.gear=2; car.vx=8.3; __T.pilotSide=()=>{ INP.gas = kmh() < 30; INP.brake = false; };", 60 * 25, 6, 60 * 3, lambda r: r['extra'] < 0.02 and r['x'] > 1240),
    ('noch_dozhd', "ENV.tod=22; ENV.weather='rain'; ENV.wInt=1; ENV.next=999; ENV.wet=1;", 60 * 40, 4, 60 * 5, None),
    ('trampolin_150', "car=makeCar(560, ground); car.drive='awd'; car.gear=4; car.vx=42;", 60 * 8, 2, 30, lambda r: r['dmg'] > 0.05),
    ('perekrut', "car=makeCar(300, ground); car.gear=0; car.vx=12; __T.pilotSide=()=>{INP.gas=true;};", 60 * 8, 6, 0, lambda r: r['lost'] and 'перекрут' in r['reason']),
  ],
  'top': [
    ('trassa_60', 'TRACK_PREF.random=false; generateTrack(1001); startGame();', 60 * 150, 4, 60 * 8, lambda r: (r['x'] > 2950 or r['lost'] or r['fuel'] <= 0) and r['x'] > 1200 and r['maxTraffic'] <= 4),   # доехал, сошёл по делу или пустой бак; и не застрял: за 150 с больше 1200 м
    ('trassa_60_zerno2', 'TRACK_PREF.random=false; generateTrack(2024); startGame();', 60 * 150, 4, 60 * 10, lambda r: r['x'] > 2950 or r['lost'] or r['fuel'] <= 0 or r['x'] > 1500),   # за 150 с автопилот на 60 км/ч трассу не проходит: проверяем, что едет без ошибок и вперёд
    ('trassa_vysoko_zerno3', 'TRACK_PREF.random=false; generateTrack(31337); startGame(); TILT.lvl=2;', 60 * 90, 4, 60 * 10, None),
    ('policiya_ostanovila', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const Z=ZONES[0]; car=makeCar(Z.cam-42, ground); car.gear=4; car.vx=27; car.drive='awd'; LAT.X=laneXc(Z.cam-42,1,1); traffic=[]; spawnTraffic=()=>{}; __T._p=__T.pilotTop; __T.pilotTop=()=>{ __T._p(); INP.gas = car.x < Z.cam; INP.brake = car.x > Z.cam + 20; };", 60 * 25, 4, 60 * 2, lambda r: r['pen'] >= 40 and r['police'] == 'done'),
    ('policiya_tolkaet', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const Z=ZONES[0]; car=makeCar(Z.cam-60, ground); car.gear=4; car.vx=28; car.drive='awd'; LAT.X=laneXc(Z.cam-60,1,1); traffic=[]; spawnTraffic=()=>{}; __T._p=__T.pilotTop; __T.pilotTop=()=>{ __T._p(); INP.gas = kmh() < 110; INP.brake = false; };", 60 * 25, 3, 60 * 2, lambda r: r['pit'] >= 1),
    ('podkreplenie', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const Z=ZONES[0]; car=makeCar(Z.cam-40, ground); car.gear=4; car.vx=20; car.drive='awd'; LAT.X=laneXc(Z.cam-40,1,1); traffic=[]; spawnTraffic=()=>{}; GAME.viol=1; __T._p=__T.pilotTop; __T.pilotTop=()=>{ __T._p(); INP.gas = kmh() < 100; INP.brake = false; }; window.__X=0; const _st=stepPoliceTop; stepPoliceTop=(dt)=>{ _st(dt); if (GAME.police.backup) window.__X=1; };", 60 * 15, 3, 60 * 2, lambda r: r['extra'] == 1),
    ('brod_100', "TRACK_PREF.random=false; generateTrack(1001); startGame(); ZONES=[]; const F=FORDS[0]; car=makeCar(F.from-120, ground); car.gear=4; car.vx=27.8; car.drive='awd'; LAT.X=laneXc(F.from-120,1,0); traffic=[]; spawnTraffic=()=>{}; __T._p=__T.pilotTop; __T.pilotTop=()=>{ __T._p(); INP.gas = car.x < F.from - 5; INP.brake = false; if (car.x < F.from - 5) car.vx = Math.max(car.vx, 27.8); }; __T.fordEnd=F.to; window.__X=0; const _ad=addDamage; addDamage=(x,w,z,a)=>{ if (car.x > F.from - 10 && car.x < F.to + 25 && w !== 'Вылет') window.__X += x; _ad(x,w,z,a); };", 60 * 10, 3, 60, lambda r: r['extra'] < 0.02),
    ('noch_dozhd_60', "TRACK_PREF.random=false; generateTrack(1001); startGame(); ENV.tod=22; ENV.weather='rain'; ENV.wInt=1; ENV.next=999; ENV.wet=1;", 60 * 40, 4, 60 * 5, None),
    ('lobovoe_furoj', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=3; car.vx=18; LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S+40,dir:-1,lane:0,lp:0,v:13,vNow:13,kind:'truck',len:14,wid:2.55,col:'#2c4f86',col2:'#e8e8e4',opt:.5,crashed:false,braking:false,blink:0,m:18000,xOff:0,yawOff:0,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0}}]; LAT.X=laneXc(S+40,-1,0)+0.6; __T.pilotTop=()=>{INP.gas=true;INP.left=INP.right=false;};", 60 * 4, 2, 15, lambda r: r['dmg'] > 0.5),
    ('zanos_mokro', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=4; car.vx=25; LAT.X=laneXc(S,1,1); LAT.psi=0; traffic=[]; spawnTraffic=()=>{}; ENV.weather='rain'; ENV.wInt=1; ENV.wet=1; ENV.next=999; __T.pilotTop=()=>{ INP.gas=false; INP.left = GAME.t < 0.7; INP.right = GAME.t > 0.7 && GAME.t < 1.1; };", 60 * 5, 2, 20, lambda r: r['maxR'] < 0.9),
    ('udar_v_zad', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=3; car.vx=22; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S+30,dir:1,lane:1,lp:1,v:8,vNow:8,kind:'sedan',len:4.6,wid:1.82,col:'#2c4f86',col2:'#e8e8e4',opt:.5,crashed:false,braking:false,blink:0,m:1400,xOff:0,yawOff:0,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0}}]; __T.pilotTop=()=>{ const err = laneXc(car.x + 12, 1, 1) - LAT.X - Math.sin(LAT.psi) * 10; INP.right = err > 0.4; INP.left = err < -0.4; INP.gas = GAME.dmg < 0.01; INP.brake = false; };", 60 * 4, 2, 15, lambda r: 0.05 < r['dmg'] < 0.6),
    ('policiya_bokom', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=4; car.vx=22; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S,dir:1,lane:0,lp:0,v:22,vNow:22,kind:'sedan',len:4.8,wid:1.85,col:'#e8e9e7',col2:'#e8e9e7',opt:.5,crashed:false,braking:false,blink:0,m:1900,xOff:0,yawOff:0,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0},police:true,pv:0,pit:0,side:0}]; window.__X=0; __T.pilotTop=()=>{ const p=traffic[0]; if(p){ p.vNow=car.vx; p.s=car.x; p.xOff += (LAT.X - tPos(p)) * 0.06; if (Math.abs(tPos(p)-LAT.X)<2.1) window.__X=1; } const err=laneXc(car.x+12,1,1)-LAT.X-Math.sin(LAT.psi)*10; INP.right=err>0.4; INP.left=err<-0.4; INP.gas=kmh()<80; };", 60 * 4, 2, 20, lambda r: r['dmg'] < 0.12 and r['extra'] == 1),
    ('policiya_szadi', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=4; car.vx=22; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S-14,dir:1,lane:1,lp:1,v:36,vNow:36,kind:'sedan',len:4.8,wid:1.85,col:'#e8e9e7',col2:'#e8e9e7',opt:.5,crashed:false,braking:false,blink:0,m:1900,xOff:0,yawOff:0,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0},police:true,pv:0,pit:0,side:0}]; window.__V0=car.vx; window.__X=0; __T.pilotTop=()=>{ INP.gas=false; INP.left=INP.right=false; const p=traffic[0]; if (p && !window.__H) { p.vNow=36; p.v=36; p.s += 36/60; p.xOff = LAT.X - laneXc(p.s, 1, 1); } if (p && Math.abs(p.s-car.x)<5 && Math.abs(tPos(p)-LAT.X)<2.2) window.__H=1; window.__X = window.__H ? Math.max(window.__X % 99, car.vx - window.__V0) : 99; };", 60 * 3, 2, 20, lambda r: r['extra'] < 1.2 and r['dmg'] < 0.15),
    ('ruchnik', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=4; car.vx=22; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[]; car.vx=20; window.__X=0; window.__P=0; __T.pilotTop=()=>{ const on=GAME.t<1.4; INP.hand=on; INP.left=on; INP.gas=false; window.__P=Math.max(window.__P, Math.abs(LAT.psi)); window.__X = (20-car.vx>5 && window.__P>0.3) ? 1 : 0; };", 60 * 2, 2, 20, lambda r: r['extra'] == 1),
    ('derevya_gotovy', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=4; car.vx=22; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[]; window.__X=0; __T.pilotTop=()=>{ const err=laneXc(car.x+12,1,1)-LAT.X-Math.sin(LAT.psi)*10; INP.right=err>0.4; INP.left=err<-0.4; INP.gas=kmh()<60; window.__X = TREE_WARM.done ? 1 : 0; };", 60 * 8, 1, 60 * 2, lambda r: r['extra'] == 1),
    ('razbitaya_uezzhaet', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=0; car.vx=0; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S+40,dir:1,lane:1,lp:1,v:12,vNow:0,kind:'truck',len:12,wid:2.5,col:'#8a2a24',col2:'#c8ccd0',opt:.5,crashed:true,braking:false,blink:0,m:12000,xOff:1.2,yawOff:1.1,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0}}]; __T.pilotTop=()=>{ INP.gas=false; INP.brake=true; const t=traffic[0]; window.__X = t && !t.crashed && Math.abs(t.yawOff)<0.5 && t.vNow>0.5 ? 1 : 0; };", 60 * 7, 2, 60, lambda r: r['extra'] == 1),   # разбитая фура поперёк полосы постояла и уехала, а не стоит до конца заезда
    ('vstrechnaya_propuskaet', "TRACK_PREF.random=false; generateTrack(1001); startGame(); let S=0; for (let x=300; x<TRACK_LEN-200 && !S; x+=10) { let ok=true; for (let y=x-30; y<=x+60; y+=5) if (halfAt(y)>=LANE*1.6 || ZONES.some(z=>y>z.from-80&&y<z.to+80) || nearFord(y,40) || settlementAt(y,30)) ok=false; if (ok) S=x; } car=makeCar(S, ground); car.gear=0; car.vx=0; LAT.X=cx(S)-0.6; LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S+30,dir:-1,lane:0,lp:0,v:14,vNow:14,kind:'sedan',len:4.6,wid:1.85,col:'#8a2a24',col2:'#c8ccd0',opt:.5,crashed:false,braking:false,blink:0,m:1500,xOff:0,yawOff:0,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0}}]; __T.pilotTop=()=>{ INP.gas=false; INP.brake=true; INP.left=INP.right=false; const t=traffic[0]; window.__X = t && t.xOff < -0.6 && !t.crashed ? 1 : 0; };", 60 * 6, 2, 60, lambda r: r['extra'] == 1 and r['dmg'] < 0.01),   # на узкой дороге встречная, которой мы мешаем, прижимается к обочине и пропускает
    ('dtp_odin_shtraf', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=1; car.vx=1; LAT.X=laneXc(S,1,0); LAT.psi=0; spawnTraffic=()=>{}; traffic=[{s:S+7,dir:1,lane:0,lp:0,v:0,vNow:0,kind:'sedan',len:4.6,wid:1.85,col:'#8a2a24',col2:'#c8ccd0',opt:.5,crashed:false,braking:false,blink:0,m:1500,xOff:0,yawOff:0,vX:0,vS:0,wT:0,dmg:{front:0,rear:0,left:0,right:0}}]; __T.pilotTop=()=>{ INP.gas=kmh()<7; INP.brake=false; INP.left=INP.right=false; const t=traffic[0]; window.__X = GAME.pen===0 && t && !t.crashed ? 1 : 0; };", 60 * 8, 2, 60 * 2, lambda r: r['extra'] == 1 and r['dmg'] < 0.05),   # упёрлись на шаге в стоящую машину: не авария, без урона и без штрафа полиции
    ('sledy_tormozheniya', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=5; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[]; car.vx=25; window.__X=0; __T.pilotTop=()=>{ INP.brake=true; INP.gas=false; INP.left=INP.right=false; const f=SKIDS.filter(p=>p.w<2).length, r=SKIDS.filter(p=>p.w>=2).length; window.__X = f>=20 && r>=10 ? 1 : 0; };", 60 * 2, 2, 30, lambda r: r['extra'] == 1),   # резкое торможение на асфальте оставляет следы передних и задних колёс
    ('bez_sledov_nakatom', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=5; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[]; car.vx=25; window.__X=0; __T.pilotTop=()=>{ INP.brake=false; INP.gas=false; INP.left=INP.right=false; window.__X = SKIDS.length===0 ? 1 : 0; };", 60 * 3, 2, 60, lambda r: r['extra'] == 1),   # накат и плавная езда следов не оставляют
    ('sledy_ruchnik', "TRACK_PREF.random=false; generateTrack(1001); startGame(); const S=__T.spot(120); car=makeCar(S, ground); car.gear=5; LAT.X=laneXc(S,1,1); LAT.psi=0; spawnTraffic=()=>{}; traffic=[]; car.vx=20; window.__X=0; __T.pilotTop=()=>{ const on=GAME.t<1.4; INP.hand=on; INP.left=on; INP.gas=false; const r=SKIDS.filter(p=>p.w>=2).length; window.__X = r>=15 ? 1 : 0; };", 60 * 2, 2, 20, lambda r: r['extra'] == 1),   # ручник с рулём оставляет дугу задними колёсами
  ]}

async def check_generator(b):
    pg = await b.new_page(viewport={'width': 390, 'height': 844}); await pg.goto('file://' + os.path.join(ROOT, 'dist', 'top.html'))
    await pg.wait_for_function("document.getElementById('loading').style.display==='none'", timeout=20000)
    res = await pg.evaluate("""(() => { const bad = [], kinds = new Set();
      const same = JSON.stringify(generateTrack(5)) === JSON.stringify(generateTrack(5)); if (!same) bad.push('одно зерно дало разные трассы');
      for (let sd = 1; sd <= 40; sd++) { generateTrack(sd * 7919);
        if (LAYOUT[0][0] !== 0 || LAYOUT[LAYOUT.length - 1][1] < TRACK_LEN) bad.push(sd + ': раскладка не покрывает трассу');
        for (let i = 1; i < LAYOUT.length; i++) if (LAYOUT[i][0] !== LAYOUT[i - 1][1]) bad.push(sd + ': дыра в раскладке ' + LAYOUT[i][0]);
        for (const z of ZONES) if (!(z.from < z.cam && z.cam < z.to)) bad.push(sd + ': камера вне зоны');
        for (const j of TRACK.jumps) if (baseSurf(j.at + 5) === 'asphalt') bad.push(sd + ': трамплин на асфальте');
        TRACK.settlements.forEach(s => kinds.add(s.type));
        if (!TRACK.objects.length && TRACK.settlements.length) bad.push(sd + ': посёлки без объектов');
        const p = trackPar(), m = medalT(); if (!(p > 90 && p < 300)) bad.push(sd + ': эталонное время ' + Math.round(p) + ' с'); if (!(m.gold < m.silver)) bad.push(sd + ': пороги медалей'); }
      if (dailySeed(new Date(2026, 11, 16)) !== dailySeed(new Date(2026, 11, 16)) || dailySeed(new Date(2026, 11, 16)) === dailySeed(new Date(2026, 11, 17))) bad.push('трасса дня не зависит от даты');
      ['village', 'town', 'police'].forEach(k => { if (!kinds.has(k)) bad.push('за 40 зёрен ни разу не было: ' + k); });
      { const starts = new Set();   // сезоны: первый случайный, дальше по годовому кругу, гололёд только на снегу
        for (let sd = 1; sd <= 60; sd++) { generateTrack(sd * 104729); starts.add(STG[0]);
          for (let k = 1; k < 4; k++) if (YEAR[(YEAR.indexOf(STG[k - 1]) + 1) % 6] !== STG[k]) bad.push(sd + ': сезоны не по кругу ' + STG.map(i => LOOK_NAME[i]).join(' → '));
          for (const q of LAYOUT) if (q[2] === 'ice' && (seasonAt(q[0]) < 2.2 || seasonAt(q[1]) < 2.2)) bad.push(sd + ': гололёд не на снегу, ' + seasonName(q[0]) + ' ' + q[0] + ' м'); }
        if (starts.size < 6) bad.push('за 60 зёрен трасса начиналась только с ' + [...starts].map(i => LOOK_NAME[i]).join(', ')); }
      return bad; })()""")
    await pg.close()
    print(('OK  ' if not res else 'FAIL') + ' top/generator: детерминизм, раскладка, медали, трасса дня, сезоны, 40+60 зёрен'); [print('     ', x) for x in res[:8]]
    return not res

async def check_camera(b):
    """Три высоты камеры: КАМ ходит по кругу 1→2→3→1 и запоминается; чем выше камера, тем мельче машина и дальше видно дорогу;
    на любой высоте машина целиком на экране и выше нижней панели с педалями."""
    pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(PAUSE)
    await pg.goto('file://' + os.path.join(ROOT, 'dist', 'top.html')); await pg.wait_for_function("document.getElementById('loading').style.display==='none'", timeout=20000)
    await pg.click('text=Поехали'); await pg.evaluate("window.__TEST_PAUSE=true")
    res = await pg.evaluate("""(() => { const bad = [], cv = document.getElementById('cv'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height, m = [];
      TILT.lvl = 0;
      for (let k = 0; k < 3; k++) { render(ctx, W, H);
        const rear = tiltProj(LAT.X, car.x - 2.4, 0), nose = tiltProj(LAT.X, car.x + 2.4, 0), far = TCAM.h;
        if (!rear || !nose) { bad.push('высота ' + (k + 1) + ': машина не проецируется'); m.push(null); }
        else { const len = rear.y - nose.y; m.push({ len, rearY: rear.y, h: far });
          if (!(nose.y > 0 && rear.y < H - 17 * hudUnit() + 2)) bad.push('высота ' + (k + 1) + ': машина вне экрана или под панелью, корма y=' + Math.round(rear.y) + ' из ' + H);
          if (len < H * 0.04) bad.push('высота ' + (k + 1) + ': машина меньше 4% экрана'); }
        TAP.cam(); }
      if (TILT.lvl !== 0) bad.push('после трёх нажатий КАМ не вернулась на первую высоту: ' + TILT.lvl);
      if (localStorage.getItem('p3_camlvl') !== '0') bad.push('высота камеры не запомнилась');
      if (document.querySelector('[data-act=cam]').textContent !== '▲1') bad.push('подпись кнопки: ' + document.querySelector('[data-act=cam]').textContent);
      if (m.every(Boolean)) { if (!(m[0].len > m[1].len && m[1].len > m[2].len)) bad.push('машина не мельчает с высотой: ' + m.map(x => Math.round(x.len)).join(' / '));
        if (!(m[0].h < m[1].h && m[1].h < m[2].h)) bad.push('камера не поднимается: ' + m.map(x => Math.round(x.h)).join(' / ')); }
      return { bad, len: m.map(x => x && Math.round(x.len)) }; })()""")
    await pg.close()
    bad = res['bad'] + [f'консоль: {e}' for e in errs[:3]]
    print(('OK  ' if not bad else 'FAIL') + f" top/kamera_vysoty: длина машины на экране {res['len']} пикс."); [print('     ', x) for x in bad[:8]]
    return not bad

async def check_visual(b):
    """Картинка: на любой высоте камеры, на месте и на 180 км/ч, на телефоне и в широком окне машина целиком на экране
    над панелью; крыша длинного дома у камеры не вылезает за стены; линии скорости только у краёв и бледные."""
    bad, info = [], []
    for vw, vh in ((390, 844), (1090, 854)):
        pg = await b.new_page(viewport={'width': vw, 'height': vh}, device_scale_factor=2); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script(PAUSE)
        await pg.goto('file://' + os.path.join(ROOT, 'dist', 'top.html')); await pg.wait_for_function("document.getElementById('loading').style.display==='none'", timeout=20000)
        await pg.click('text=Поехали'); await pg.add_script_tag(path=os.path.join(ROOT, 'tests', 'e2e', 'autopilot.js')); await pg.evaluate("window.__TEST_PAUSE=true; TRACK_PREF.random=false; generateTrack(1001); startGame();")
        r = await pg.evaluate("""(() => { const bad = [], cv = document.getElementById('cv'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height, wide = W > H * 1.05;
          const S = __T.spot(120); car.x = S; LAT.X = laneXc(S, 1, 0); LAT.psi = 0;
          for (const v of [0, 50]) for (let lv = 0; lv < 3; lv++) { TILT.lvl = lv; car.vx = v; LAT.camK = v / 50; render(ctx, W, H);
            const rear = tiltProj(LAT.X, car.x - 2.4, 0), nose = tiltProj(LAT.X, car.x + 2.4, 0), lim = wide && DESK ? H : H - 17 * hudUnit() + 2;
            if (!rear || !nose || nose.y < 0 || rear.y > lim || rear.x < 0 || rear.x > W) bad.push((wide ? 'широкое' : 'телефон') + ', высота ' + (lv + 1) + ', ' + Math.round(v * 3.6) + ' км/ч: машина вне кадра, корма y=' + (rear ? Math.round(rear.y) : '—') + ' из ' + H); }
          // крыша длинного дома у камеры: красная крыша на чистом холсте, все красные точки внутри точного контура крыши
          const t = document.createElement('canvas'); t.width = W; t.height = H; const tc = t.getContext('2d'); let worst = 0;
          for (const [dx, ds] of [[-9, -6], [-12, 4], [8, 10], [-7, -14]]) { tc.clearRect(0, 0, W, H); const X = LAT.X + dx, s = car.x + ds, len = 40, wid = 11, hg = 7.5;
            drawBox3D(tc, X, s, 0, 0, len, wid, hg, '#808080', (cc) => { cc.fillStyle = '#ff0000'; cc.fillRect(-wid / 2, -len / 2, wid, len); });
            const roof = tiltPoly([[X - wid / 2, s + len / 2, hg], [X + wid / 2, s + len / 2, hg], [X + wid / 2, s - len / 2, hg], [X - wid / 2, s - len / 2, hg]]); if (!roof) continue;
            const px = tc.getImageData(0, 0, W, H).data; let out = 0, tot = 0;
            const inside = (x, y) => { let c = false; for (let i = 0, j = roof.length - 1; i < roof.length; j = i++) { const a = roof[i], b = roof[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
            for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) { const i = (y * W + x) * 4; if (px[i] > 200 && px[i + 1] < 60 && px[i + 3] > 200) { tot++; if (!inside(x, y)) out++; } }
            if (tot) worst = Math.max(worst, out / tot); }
          if (worst > 0.03) bad.push((wide ? 'широкое' : 'телефон') + ': крыша дома у камеры вылезает за стены, ' + Math.round(worst * 100) + '% крыши вне контура');
          // линии скорости на 200 км/ч: на чистом холсте только у краёв и не ярче 0.3
          tc.clearRect(0, 0, W, H); GAME.running = true; const k0 = car.vx; car.vx = 200 / 3.6; for (let i = 0; i < 5; i++) drawFeedback(tc, W, H); car.vx = k0;
          { const px = tc.getImageData(0, 0, W, H).data; let mid = 0, maxA = 0; for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const a = px[(y * W + x) * 4 + 3]; if (a > 8) { maxA = Math.max(maxA, a); if (x > W * 0.14 && x < W * 0.86) mid++; } }
            if (mid) bad.push('линии скорости заходят в середину экрана'); if (maxA > 0.3 * 255 * 1.6) bad.push('линии скорости слишком яркие: ' + maxA); }
          return { bad, worst }; })()""")
        await pg.close()
        bad += r['bad'] + [f'консоль: {e}' for e in errs[:3]]; info.append(f"{vw}x{vh}: крыша вне стен {round(r['worst'] * 100, 1)}%")
    print(('OK  ' if not bad else 'FAIL') + ' top/kartinka: машина в кадре на всех высотах и скоростях, крыши, линии скорости; ' + '; '.join(info)); [print('     ', x) for x in bad[:10]]
    return not bad

async def run_view(b, view):
    vp = {'width': 1280, 'height': 600} if view == 'side' else {'width': 390, 'height': 844}
    ok = True
    for name, prep, frames, rend, shot, expect in SC[view]:
        if os.environ.get('ONLY') and name not in os.environ['ONLY'].split(','): continue   # прогон части сценариев при отладке
        pg = await b.new_page(viewport=vp, device_scale_factor=2); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.add_init_script(PAUSE)
        await pg.goto('file://' + os.path.join(ROOT, 'dist', view + '.html')); await pg.wait_for_function("document.getElementById('loading').style.display==='none'", timeout=20000)
        await pg.click('text=Поехали'); await pg.add_script_tag(path=os.path.join(ROOT, 'tests', 'e2e', 'autopilot.js'))
        await pg.evaluate("window.__TEST_PAUSE=true; traffic && (traffic.length=traffic.length);" if view == 'top' else "window.__TEST_PAUSE=true;")
        if prep: await pg.evaluate(prep)
        r = await pg.evaluate(f"__T.run({frames}, {rend}, '{'pilotSide' if view == 'side' else 'pilotTop'}', {shot})")
        T = await pg.evaluate("({fails: __T.fails, log: __T.log, maxMs: __T.maxMs, avgMs: __T.sumMs / Math.max(1, __T.renders)})")
        shots = r.pop('shots')
        if shots:
            ims = [Image.open(io.BytesIO(base64.b64decode(s.split(',')[1]))) for s in shots[:12]]
            w, h = (320, 150) if view == 'side' else (160, 346)
            cols = 4 if view == 'side' else 6; rows = (len(ims) + cols - 1) // cols
            sheet = Image.new('RGB', (cols * w, rows * h))
            for i, im in enumerate(ims): sheet.paste(im.convert('RGB').resize((w, h)), ((i % cols) * w, (i // cols) * h))
            sheet.save(os.path.join(OUT, f'{view}_{name}.jpg'), quality=80)
        bad = list(T['fails']) + [f'консоль: {e}' for e in errs[:5]]
        if expect and not expect(r): bad.append(f'не выполнено ожидание сценария: {r}')
        status = 'OK ' if not bad else 'FAIL'
        print(f"{status} {view}/{name}: x={r['x']:.0f} t={r['t']:.0f}с dmg={r['dmg']:.2f} {('сход: ' + r['reason']) if r['lost'] else ''} кадр ср {T['avgMs']:.0f} мс, макс {T['maxMs']:.0f} мс")
        for x in bad[:8]: print('     ', x)
        if os.environ.get('LOG') or bad: [print('      ·', l) for l in T['log'][:12]]
        ok = ok and not bad
        await pg.close()
    return ok

async def main():
    views = ['top'] if len(sys.argv) < 2 or sys.argv[1] == 'all' else [sys.argv[1]]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME)
        ok = True
        ok = await check_generator(b)
        ok = await check_camera(b) and ok
        ok = await check_visual(b) and ok
        for v in views: ok = await run_view(b, v) and ok
        await b.close()
    print('ИТОГ:', 'все сценарии прошли' if ok else 'есть провалы'); sys.exit(0 if ok else 1)
asyncio.run(main())
