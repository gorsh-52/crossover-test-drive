// Автопилот и проверки для сквозных тестов. Подключается в страницу; игровой цикл на паузе, кадры гоняем сами.
window.__T = {
  log: [],
  fails: [], frames: 0, maxMs: 0, sumMs: 0, renders: 0,
  fail(msg) { if (this.fails.length < 30) this.fails.push(`[${this.frames}] x=${car.x.toFixed(0)}: ${msg}`); },
  pilotSide() {
    const k = kmh(), s = surfaceAt(car.x), ahead = (d) => surfaceAt(car.x + d);
    INP.gas = true; INP.brake = false;
    { const vv = speed(car); for (const z of ZONES) { const dec = 9.81 * SURF[surfaceAt(z.cam)].mu * 0.7, d = z.cam - car.x, need = Math.max(0, vv * vv - 15 * 15) / (2 * dec) + 15; if (d > -2 && d < need && k > z.limit - 6) { INP.gas = false; INP.brake = k > z.limit - 4; } } }
    const v = speed(car), stop = v * v / (2 * 5.5) + 15;
    for (const F of FORDS) if (car.x > F.from - stop - 10 && car.x < F.from && k > 16) { INP.gas = false; INP.brake = true; }
    for (const J of TRACK.jumps) if (car.x > J.at - (v * v - 19 * 19) / 8 - 20 && car.x < J.at && k > 68) { INP.gas = false; INP.brake = true; }
    const deep = ['deep', 'deepsnow', 'mud'].includes(s) || ['deep', 'deepsnow'].includes(ahead(15));
    if (deep && car.drive === 'fwd') toggleDrive(); if (!deep && car.drive === 'awd' && k > 60) toggleDrive();
    if (car.gear < 6 && car.rpm > (SHIFT_WIN[car.gear][0] + SHIFT_WIN[car.gear][1]) / 2 && car.shiftT <= 0) doShift(1);
    if (car.gear > 0 && car.rpm < 2200 && car.shiftT <= 0) doShift(-1);
  },
  pilotTop() {
    const k = kmh(); INP.gas = true; INP.brake = false;
    const deep = ['deep', 'deepsnow', 'mud'].includes(ENVT.surface(car.x)) || ['deep', 'deepsnow'].includes(surfaceAt(car.x + 15));
    if (deep && car.drive === 'fwd') toggleDrive(); if (!deep && car.drive === 'awd' && k > 60) toggleDrive();
    { const vv = speed(car); for (const z of ZONES) { const dec = 9.81 * SURF[surfaceAt(z.cam)].mu * 0.7, d = z.cam - car.x, need = Math.max(0, vv * vv - 15 * 15) / (2 * dec) + 15; if (d > -2 && d < need && k > z.limit - 6) { INP.gas = false; INP.brake = k > z.limit - 4; } } }
    const v = speed(car), stop = v * v / (2 * 5.5) + 15;
    for (const F of FORDS) if (car.x > F.from - stop - 10 && car.x < F.from && k > 16) { INP.gas = false; INP.brake = true; }
    for (const J of TRACK.jumps) if (car.x > J.at - (v * v - 19 * 19) / 8 - 20 && car.x < J.at && k > 68) { INP.gas = false; INP.brake = true; }
    // полоса, где ближайшая машина впереди дальше всего
    const lanes = halfAt(car.x) > LANE * 1.6 ? [0, 1] : [0];
    let best = lanes[0], bestGap = -1;
    for (const ln of lanes) { let gap = 999; for (const t of traffic) { if (t.dir < 0 && !t.crashed) continue; const tl = clamp(t.lp + (t.xOff || 0) / LANE, 0, 1); if (Math.abs(tl - ln) < 0.6 && t.s > car.x - 3) gap = Math.min(gap, t.s - car.x); } if (gap > bestGap + 5) { bestGap = gap; best = ln; } }
    const stopD = speed(car) ** 2 / (2 * 9.81 * Math.max(0.25, SURF[ENVT.surface(car.x)].mu) * 0.75) + 8;   // тормозной путь по сцеплению: на мокром тормозим раньше
    if (bestGap < Math.max(25, stopD) && k > 25) { INP.gas = false; INP.brake = true; }
    else if (bestGap < 6 + speed(car) * 0.8) { INP.gas = false; INP.brake = bestGap < 4 + speed(car) * 0.6; }   // впритык к медленной машине не упираемся: сбрасываем газ, ближе тормозим
    const tx = laneXc(car.x + 12, 1, best), err = tx - LAT.X - Math.sin(LAT.psi) * 10;
    INP.right = err > 0.4; INP.left = err < -0.4;
    // застряли (упёрлись в дерево или забор после заноса): сдаём назад с обратным рулём, как сделал бы человек
    this.stuckT = (INP.gas && Math.abs(car.vx) < 0.8 && GAME.t > 2) ? (this.stuckT || 0) + 1 / 60 : 0;
    if (this.stuckT > 1.2) this.revT = 1.6;
    if (this.revT > 0) { this.revT -= 1 / 60; INP.gas = false; INP.brake = true; const back = cx(car.x) - LAT.X; INP.left = back * Math.sign(LAT.psi || 1) > 0; INP.right = !INP.left; if (this.revT <= 0) { INP.brake = false; this.stuckT = 0; } }
  },
  // прямой участок асфальта 2+2 без посёлков, бродов, трамплинов и камер
  spot(len, room = 0) {
    for (let s = 300; s < TRACK_LEN - len - 100; s += 10) {
      let ok = true; for (let x = s - 40; x <= s + len; x += 5) { if (baseSurf(x) !== 'asphalt' || halfAt(x) < LANE * 1.9 || settlementAt(x, 30) || nearFord(x, 40) || TRACK.jumps.some(j => x > j.at - 30 && x < j.at + j.len + 30) || ZONES.some(z => x > z.from - 30 && x < z.to + 30) || (room && (forestEdge(x, -1) < halfAt(x) + room || forestEdge(x, 1) < halfAt(x) + room))) { ok = false; break; } }
      if (ok) return s; }
    throw new Error('нет прямого участка асфальта ' + len + ' м');
  },
  check() {
    const finite = [car.x, car.y, car.vx, car.vy, car.th, car.rpm].every(Number.isFinite) && (typeof LAT === 'undefined' || [LAT.X, LAT.psi].every(Number.isFinite));
    if (!finite) this.fail('нечисловое состояние машины');
    if (kmh() > 260) this.fail('скорость ' + kmh().toFixed(0) + ' км/ч');
    if (car.rpm > 9100) this.fail('обороты ' + car.rpm.toFixed(0));
    if (car.y - ground(car.x) < 0.2) this.fail('кузов под землёй');
    if (Math.abs(car.om) > 6) this.fail('кувырок без остановки, om=' + car.om.toFixed(1));
    if (typeof TILT !== 'undefined' && TILT.nObj) {
      if (TILT.minZ < 3) this.fail('объект ближе 3 м к камере: ' + TILT.minZ.toFixed(1) + ' ' + TILT.minZN);
      if (TILT.maxPx > H * 0.75) this.fail(   /* камера с 19.12 ниже: фура или дерево у нижнего края законно занимают больше экрана; ловим объекты, влезшие в камеру */'объект на экране ' + TILT.maxPx.toFixed(0) + ' px при высоте ' + H);
    }
  },
  run(frames, renderEvery, pilot, shotEvery) {
    const shots = [];
    for (let i = 0; i < frames && !GAME.done; i++) {
      this.frames++; this[pilot](); update(1 / 60); this.check(); if (typeof LAT !== 'undefined') this.maxR = Math.max(this.maxR || 0, Math.abs(LAT.r || 0));
      for (const z of ZONES) if (this.lastX < z.cam && car.x >= z.cam) this.log.push(`камера ${z.cam}: ${kmh().toFixed(0)} км/ч`); this.lastX = car.x;
      if (typeof traffic !== 'undefined' && car.x < 300) this.maxTraffic = Math.max(this.maxTraffic || 0, traffic.length);
      if (i % renderEvery === 0) { const t0 = performance.now(); render(ctx, W, H); const ms = performance.now() - t0; this.maxMs = Math.max(this.maxMs, ms); this.sumMs += ms; this.renders++; }
      if (shotEvery && i % shotEvery === 0) { render(ctx, W, H); shots.push(cv.toDataURL('image/jpeg', 0.6)); }
    }
    return { extra: window.__X || 0, pit: GAME.pitN || 0, x: car.x, t: GAME.t, done: GAME.done, lost: GAME.lost, reason: GAME.reason, dmg: GAME.dmg, pen: GAME.pen, fuel: GAME.fuel, police: GAME.police.state, camWarn: Object.keys(GAME.camWarn).length, maxTraffic: this.maxTraffic || 0, maxR: this.maxR || 0, shots };
  }
};

// журнал повреждений: что, где, сколько
const __addDamage = addDamage;
addDamage = function (x, why, zone, at) { if (x >= 0.01) __T.log.push(`${car.x.toFixed(0)} м, ${kmh().toFixed(0)} км/ч: ${why || 'удар'} (${zone}) +${(x * 100).toFixed(0)}%`); return __addDamage(x, why, zone, at); };
