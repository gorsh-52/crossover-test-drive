// Проезды трассы целиком на разных скоростях (просьба Ильи 18.12: «в тестах делай проезды трассы с разными скоростями»).
// Машина держит свою полосу и скорость, тормозит за попутной. По ходу: взлёты и урон без столкновений, наезды трафика,
// удары полиции о трафик; на кадрах каждые 1,5 с — детектор швов: прямая резкая граница почти через всю дорогу (стыки покрытий,
// обрыв текстуры). Тени для детектора выключены: прямая тень дома поперёк дороги законна. Кадры для независимого осмотра — в tests/out/drive.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');
const { open, startPaused, watchErrors, PAUSE } = require('../helpers');
const RUNS = [];
for (const seed of [7, 1001]) for (const kmh of [40, 90, 130]) RUNS.push({ seed, kmh });
test.use({ viewport: { width: 390, height: 844 } });
for (const R of RUNS) test(`трасса ${R.seed}, ${R.kmh} км/ч`, async ({ page }) => {
  const errs = watchErrors(page); await open(page, { gl: true }); await startPaused(page); await page.evaluate(PAUSE);   // случайность с нуля: итог проезда не плавает
  const res = await page.evaluate(async ({ seed, kmh }) => {
    TRACK_PREF.random = false; generateTrack(seed); startGame(); GL3D.lockScale = 1; GL3D.shadowsOn(false);
    const out = { air: [], dmgNoHit: [], overlap: 0, overlapAt: [], polHits: 0, seams: [], seamShots: [], shots: [], frames: 0, stuck: 0 };
    const pairs = new Set(), wasAir = { v: false }, cv = document.getElementById('cv'), c = cv.getContext('2d');
    const nearJump = (s) => TRACK.jumps.some(j => s > j.at - 60 && s < j.at + j.len + 25);
    out.dmgLog = []; const _ad = addDamage; addDamage = function (x, why, zone, at) { if (x >= 0.02 && out.dmgLog.length < 12) out.dmgLog.push(`${Math.round(car.x)} м ${Math.round(kmh2())} км/ч: ${why} +${Math.round(x * 100)}%`); if (x >= 0.005 && /приземл|кузов|Пробой|подвеск/i.test(why || '') && !nearJump(car.x)) out.dmgNoHit.push(`${Math.round(car.x)} м ${Math.round(kmh2())} км/ч: ${why} +${(x * 100).toFixed(1)}%`); return _ad(x, why, zone, at); };
    const kmh2 = () => car.vx * 3.6;
    // своя проверка пересечения прямоугольников (SAT), независимая от игровой: глубина проникновения кузовов, 0 — не касаются
    const sat = (ax, ay, aa, ahl, ahw, bx, by, ba, bhl, bhw) => { let best = 1e9; const pr = (x, y, a, hl, hw, ux, uy) => { const c = x * ux + y * uy, r = Math.abs(hl * (Math.sin(a) * ux + Math.cos(a) * uy)) + Math.abs(hw * (Math.cos(a) * ux - Math.sin(a) * uy)); return [c - r, c + r]; };
      for (const g of [aa, aa + Math.PI / 2, ba, ba + Math.PI / 2]) { const ux = Math.sin(g), uy = Math.cos(g), A = pr(ax, ay, aa, ahl, ahw, ux, uy), B = pr(bx, by, ba, bhl, bhw, ux, uy), o = Math.min(A[1], B[1]) - Math.max(A[0], B[0]); if (o <= 0) return 0; best = Math.min(best, o); } return best; };
    // запрещённые для детектора строки: намеренные поперечные элементы (зебры, полосы и насыпь трамплина, берега бродов)
    const feats = () => { const L = []; for (const o of TRACK.objects) if (o.t === 'zebra') L.push([o.s - 3, o.s + 3]); for (const j of TRACK.jumps) L.push([j.at - 56, j.at + j.len + 2]); for (const f of FORDS) L.push([f.from - 6, f.to + 6]); return L; };
    const F = feats(), small = document.createElement('canvas'), sc = small.getContext('2d', { willReadFrequently: true });
    let lastX = car.x, still = 0; const ap = { t: 0, L: 1 }; out.meHit = 0; out.meHitAt = [];
    for (let f = 0; f < 60 * 650 && car.x < TRACK_LEN - 30 && !GAME.done; f++) {
      // честный автопилот (18.12): руль клавишами, как у игрока — раньше стенд ставил машину в полосу и проезжал сквозь трафик.
      // Цель — своя полоса; если впереди стоит или тащится машина, ищем свободную полосу: соседнюю попутную, затем встречную, если там пусто.
      ap.t -= 1 / 60; const Lk = 6 + car.vx * 0.7;
      const busy = (x, s0, s1, oncoming) => traffic.some(t => Math.abs(tPos(t) - x) < (t.wid + 1.9) / 2 + 0.4 && t.s - car.x > s0 && t.s - car.x < s1 + (oncoming && t.dir < 0 && !t.crashed ? t.vNow * 4 : 0));
      const LX = (L, s) => L === 2 ? laneXc(s, -1, 0) : laneXc(s, 1, L);   // полосы: 1 — своя, 0 — соседняя попутная, 2 — встречная
      if (ap.t <= 0) { ap.t = 0.4; const own = LX(1, car.x), in0 = LX(0, car.x), wide = Math.abs(own - in0) > 2.8, cur = LX(ap.L, car.x);
        const blk = traffic.find(t => Math.abs(tPos(t) - cur) < 2 && t.s > car.x && t.s - car.x < 25 + car.vx * 1.5 && (t.crashed || t.vNow < 2 || (wide && t.vNow * 3.6 < kmh - 12)));
        ap.blkT = blk && car.vx < 1.5 ? (ap.blkT || 0) + 0.4 : 0;
        if (ap.L === 2 && traffic.some(t => t.dir < 0 && !t.crashed && Math.abs(tPos(t) - cur) < 2.5 && t.s - car.x > 0 && t.s - car.x < 30 + (t.vNow + car.vx) * 3)) ap.L = 1;   // по встречной едет машина — возвращаемся сразу, тормозом встанем за попутной
        else if (!blk) { if (ap.L !== 1 && !busy(own, -9, 14)) ap.L = 1; }
        else if (ap.L === 1 && wide && !busy(in0, -9, 40 + car.vx)) ap.L = 0;   // обгон по соседней попутной
        else if (ap.blkT > 3 && !busy(LX(2, car.x), -9, 90, true)) ap.L = 2; }   // стоит давно — объезд по встречной, только если там пусто
      const sT = car.x + Lk, Xt = LX(ap.L, sT), alpha = Math.atan2(Xt - LAT.X, Lk) - LAT.psi;
      const dDes = Math.atan(BIKE.L * 2 * Math.sin(alpha) / Lk); INP.right = dDes - LAT.delta > 0.002; INP.left = dDes - LAT.delta < -0.002;
      const ahead = traffic.filter(t => (Math.abs(tPos(t) - LAT.X) < (t.wid + 1.9) / 2 + (car.vx > 5 ? 0.3 : 0.1) || Math.abs(tPos(t) - Xt) < (t.wid + 1.9) / 2 + 0.3 && car.vx > 5) && t.s > car.x && t.s - car.x < 14 + car.vx * 1.2 + car.vx * car.vx / 10).sort((a, b) => a.s - b.s)[0];   // тормозной путь от скорости
      const gapA = ahead ? ahead.s - car.x - (ahead.len + 4.68) / 2 : 1e9, vA = ahead ? (ahead.crashed ? 0 : ahead.dir > 0 ? ahead.vNow : -ahead.vNow) : 0, vT = ahead ? Math.min(kmh, 3.6 * (vA + Math.sqrt(2 * 4 * Math.max(0, gapA - 4)))) : kmh; INP.gas = kmh2() < vT - 1; INP.brake = kmh2() > vT + 3 && car.vx > 0.5;
      GAME.fuel = Math.max(GAME.fuel, 50);   // канистры стенд не подбирает (они в другой полосе); расход проверяет tests/unit/fuel
      update(1 / 60); out.frames++;
      const air = !car.contact[0] && !car.contact[1]; if (air && !wasAir.v && !nearJump(car.x)) out.air.push(`${Math.round(car.x)} м ${Math.round(kmh2())} км/ч ${surfaceAt(car.x)}`); wasAir.v = air;
      for (const t of traffic) { t._ov = sat(LAT.X, car.x, LAT.psi, 2.34, 0.95, tPos(t), t.s, tYaw(t), t.len / 2, t.wid / 2) > 0.15 ? (t._ov || 0) + 1 : 0; if (t._ov > 20) { /* кузов внутри нашего дольше трети секунды; мгновенное проникновение при ударе не в счёт */ const k = 'm' + traffic.indexOf(t); if (!pairs.has(k)) { pairs.add(k); out.meHit++; if (out.meHitAt.length < 5) out.meHitAt.push(`${Math.round(car.x)} м ${t.police ? 'полиция' : t.kind}`); } } }
      const T = traffic.filter(t => !t.crashed);
      for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i], b = T[j]; if (a.dir !== b.dir || a.police || b.police) continue; if (Math.abs(tPos(a) - tPos(b)) < (a.wid + b.wid) / 2 - 0.15 && Math.abs(a.s - b.s) < (a.len + b.len) / 2 - 0.2) { const k = traffic.indexOf(a) + ':' + traffic.indexOf(b) + ':' + Math.round(a.s / 50); if (!pairs.has(k)) { pairs.add(k); out.overlap++; if (out.overlapAt.length < 5) out.overlapAt.push(`${Math.round(a.s)} м ${a.kind}/${b.kind}`); } } }
      for (const p of traffic.filter(t => t.police && !t.crashed)) for (const t of traffic) { if (t === p || t.police) continue; if (Math.abs(tPos(p) - tPos(t)) < (p.wid + t.wid) / 2 - 0.1 && Math.abs(p.s - t.s) < (p.len + t.len) / 2 - 0.1) { const k = 'p' + traffic.indexOf(t) + ':' + Math.round(t.s / 30); if (!pairs.has(k)) { pairs.add(k); out.polHits++; } } }
      if (Math.abs(car.x - lastX) < 0.02 && GAME.police.state !== 'chase' && !(car.stall > 0)) still++; else still = 0; lastX = car.x; if (still > 60 * 20) {   /* погоня, остановка полицией и заглохший мотор — законная стоянка */ out.stuck++; out.stuckAt = `${Math.round(car.x)} м: впереди ${traffic.filter(t => Math.abs(t.s - car.x) < 25).map(t => (t.police ? 'полиция ' : '') + t.kind + (t.crashed ? ' разбит' : '') + ' ' + Math.round(t.s - car.x) + ' м').join(', ') || 'ничего'}, стоп ${car.stall || 0}, полиция ${GAME.police && GAME.police.state}`; break; }
      if (f % 90 === 0) {
        GAME.t += 0; render(c, cv.width, cv.height); const gl = document.getElementById('gl'), W = Math.round(gl.width / 2), H = Math.round(gl.height / 2), k = gl.width / cv.width;
        small.width = W; small.height = H; sc.drawImage(gl, 0, 0, W, H); const d = sc.getImageData(0, 0, W, H).data, Lm = (x, y) => { const i = (y * W + x) * 4; return d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; };
        const skip = new Set(); for (const [a0, b] of F) { if (b < car.x - 30 || a0 > car.x + 200) continue; const a = Math.max(a0, car.x - 8), ya = GL3D.project(cx(a), a, 0).y * k / 2, yb = GL3D.project(cx(b), b, 0).y * k / 2; for (let y = Math.floor(Math.min(ya, yb)) - 6; y <= Math.max(ya, yb) + 6; y++) skip.add(y); }
        for (const t of traffic) { const yA = GL3D.project(tPos(t), t.s - t.len / 2 - 1, 0).y * k / 2, yB = GL3D.project(tPos(t), t.s + t.len / 2 + 1, 2).y * k / 2; for (let y = Math.floor(Math.min(yA, yB)) - 3; y <= Math.max(yA, yB) + 3; y++) skip.add(y); }
        { const yA = GL3D.project(LAT.X, car.x - 3, 0).y * k / 2, yB = GL3D.project(LAT.X, car.x + 3, 1.7).y * k / 2; for (let y = Math.floor(Math.min(yA, yB)) - 3; y <= Math.max(yA, yB) + 3; y++) skip.add(y); }
        // горизонт: край земли и низ полосы дальнего леса — прямая линия в любом кадре, это не шов на дороге; на низкой камере он ниже 18% кадра
        const yHor = Math.max(H * 0.18, GL3D.project(cx(Math.min(TRACK_LEN, car.x + 450)), car.x + 450, 0).y * k / 2 + 6);
        for (let y = Math.round(yHor); y < Math.round(H * 0.95) - 2; y++) { if (skip.has(y)) continue;
          // дорога в этой строке: от края до края по проекции
          const sRow = car.x + 0; let x0 = Math.round(W * 0.3), x1 = Math.round(W * 0.7); let pos = 0, neg = 0, n = 0;
          for (let x = x0; x <= x1; x += 2) { const g = Lm(x, y + 2) - Lm(x, y); n++; if (g > 16) pos++; else if (g < -16) neg++; }
          if (Math.max(pos, neg) / n > 0.82) { out.seams.push(`${Math.round(car.x)} м: строка ${y} из ${H} (${Math.round(Math.max(pos, neg) / n * 100)}% ширины) ${surfaceAt(car.x)}`); if (out.seamShots.length < 10) { const q = document.createElement('canvas'); q.width = W; q.height = H; const qc = q.getContext('2d'); qc.drawImage(small, 0, 0); qc.strokeStyle = 'rgba(255,0,0,.8)'; qc.beginPath(); qc.moveTo(0, y + 1); qc.lineTo(W * 0.25, y + 1); qc.moveTo(W * 0.75, y + 1); qc.lineTo(W, y + 1); qc.stroke(); out.seamShots.push(q.toDataURL('image/jpeg', 0.8)); } y += 6; } }
        if (out.shots.length < 60 && (f / 90) % 2 === 0) out.shots.push(small.toDataURL('image/jpeg', 0.7));
      }
    }
    out.end = Math.round(car.x); out.done = GAME.done; out.reason = GAME.reason || ''; return out;
  }, R);
  const dir = path.join(__dirname, '..', '..', 'out', 'drive', `t${R.seed}-${R.kmh}`); fs.mkdirSync(dir, { recursive: true });
  res.shots.forEach((u, i) => fs.writeFileSync(path.join(dir, String(i).padStart(2, '0') + '.jpg'), Buffer.from(u.split(',')[1], 'base64')));
  res.seamShots.forEach((u, i) => fs.writeFileSync(path.join(dir, 'seam' + i + '.jpg'), Buffer.from(u.split(',')[1], 'base64')));
  test.info().annotations.push({ type: 'итог', description: `до ${res.end} м, кадров ${res.frames}; взлётов вне трамплинов ${res.air.length}, урона без столкновений ${res.dmgNoHit.length}, наездов трафика ${res.overlap}, трафик в нас ${res.meHit}, ударов полиции о трафик ${res.polHits}, швов ${res.seams.length}` });
  expect.soft(errs.filter(e => /Error|WebGL|Shader/.test(e)), 'ошибки').toEqual([]);
  expect.soft(res.end, 'проехали трассу целиком (сход: ' + res.reason + '; урон: ' + res.dmgLog.join('; ') + ')').toBeGreaterThan(2900);
  expect.soft(res.stuck, 'машина застряла: ' + (res.stuckAt || '')).toBe(0);
  if (R.kmh <= 90) { expect.soft(res.air, 'взлёты вне трамплинов').toEqual([]); expect.soft(res.dmgNoHit, 'урон без столкновений (прыжки, удары кузовом)').toEqual([]); }
  expect.soft(res.overlap, 'наезды трафика: ' + res.overlapAt.join('; ')).toBe(0);
  expect.soft(res.meHit, 'кузов трафика внутри нашей машины: ' + res.meHitAt.join('; ')).toBe(0);
  expect.soft(res.polHits, 'полиция въехала в трафик (по FR-35 изредка можно)').toBeLessThanOrEqual(1);
  expect.soft(res.seams, 'швы: прямая резкая граница поперёк дороги').toEqual([]);
});
