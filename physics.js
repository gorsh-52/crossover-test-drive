// ===== Физика «половина машины» (ADR-0002). Данные машины: specs/001-vehicle-physics/research.md =====
const CAR = {
  m: 1990, I: 3300, a: 1.355, b: 1.59, r: 0.37, g: 9.81,
  kF: 77300, kR: 81250, cF: 6200, cR: 5800, L0F: 0.386, L0R: 0.36, Lmin: 0.12, kBump: 400000,
  Iw: 2.6, Ie: 0.20,
  gears: [3.188, 2.190, 1.517, 1.057, 0.738, 0.557, 0.433], final: 5.302,
  eff: { fwd: 0.92, awd: 0.92 },   /* потерь полного привода на разгоне и максималке нет: машина всегда на 4×4 */ idle: 800, cut: 6700, cutBack: 6550, shiftTime: 0.15, vmax: 240 / 3.6,
  torque: [[800, 190], [1200, 290], [1600, 400], [5000, 400], [5500, 360], [6000, 318], [6500, 294], [6800, 270]],
  brakeT: 7600, brakeFront: 0.64, cdA: 0.32 * 2.65, rho: 1.2,
  // контур кузова относительно ЦТ, м: бамперы, капот, крыша, корма, днище
  hull: [[2.265, -0.30], [2.2, 0.26], [0.45, 0.97], [-1.85, 0.95], [-2.55, 0.48], [-2.52, -0.28], [1.0, -0.33], [-1.0, -0.33]],
  hullZone: ['front', 'front', 'roof', 'roof', 'rear', 'rear', 'under', 'under'],
  hullK: 600000, hullC: 30000
};
// пиковое сцепление, сопротивление качению, жёсткость кривой Пакейки
const SURF = {
  asphalt: { mu: 1.0, crr: 0.012, B: 11, C: 1.65, name: 'сухой асфальт' },
  wet: { mu: 0.8, crr: 0.014, B: 11, C: 1.65, name: 'мокрый асфальт' },
  gravel: { mu: 0.65, crr: 0.03, B: 7, C: 1.4, name: 'грунт' },
  mud: { mu: 0.45, crr: 0.07, B: 6, C: 1.35, name: 'грязь' },
  deep: { mu: 0.3, crr: 0.20, B: 5, C: 1.3, name: 'глубокая грязь' },
  packed: { mu: 0.35, crr: 0.03, B: 8, C: 1.45, name: 'снежный накат' },
  deepsnow: { mu: 0.3, crr: 0.19, B: 5, C: 1.3, name: 'рыхлый снег' },
  ice: { mu: 0.12, crr: 0.012, B: 12, C: 1.7, name: 'лёд' },
  water: { mu: 0.5, crr: 0.06, B: 6, C: 1.35, name: 'брод' }
};
const LOOSE_FWD = { gravel: 0.9, mud: 0.62, deep: 0.45, packed: 0.75, deepsnow: 0.45, water: 0.7 };
const lerpTable = (t, x) => { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [x0, y0] = t[i - 1], [x1, y1] = t[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return t[t.length - 1][1]; };
const mf = (k, s) => Math.sin(s.C * Math.atan(s.B * k - 0.1 * (s.B * k - Math.atan(s.B * k))));

function makeCar(x0, ground) {
  const y0 = ground(x0) + 0.62;
  return { x: x0, y: y0, vx: 0, vy: 0, th: 0, om: 0, wF: 0, wR: 0, aF: 0, aR: 0, gear: 0, drive: 'awd', rpm: CAR.idle,   /* полный привод всегда (решение 18.12.2026) */ boost: 0,
    shiftT: 0, cutOn: false, stall: 0, tPrev: [CAR.L0F - 0.136, CAR.L0R - 0.11], contact: [true, true], slipF: 0, slipR: 0,
    load: 0, susp: [0.25, 0.25], wheel: [[0, 0], [0, 0]], waterDepth: 0, powerK: 1, suspK: 1, flat: 0, dead: false, ev: { bump: 0, floor: 0, zone: null }, age: 0 };
}
// задний ход: передаточное число первой передачи со знаком минус — мотор крутит колёса назад
function gearRatio(c) { return (c.rev ? -CAR.gears[0] * 1.08 : CAR.gears[c.gear]) * CAR.final; }
function speed(c) { return Math.hypot(c.vx, c.vy); }
function shiftGear(c, d) {
  const g = c.gear + d; if (g < 0 || g >= CAR.gears.length) return 'limit';
  const wd = c.drive === 'awd' ? (c.wF + c.wR) / 2 : c.wF;
  if (d < 0 && Math.abs(wd) * CAR.gears[g] * CAR.final * 60 / (2 * Math.PI) > CAR.cut + 50) return 'overrev';
  c.gear = g; c.shiftT = CAR.shiftTime; return 'ok';
}

// один шаг физики; env: {ground(x), slope(x), surface(x), water(x)→глубина}, inp: {thr, brk}
function stepCar(c, dt, inp, env) {
  c.age += dt;
  const cs = Math.cos(c.th), sn = Math.sin(c.th);
  const n = [-sn, cs];                          // ось «вверх» кузова
  let Fx = 0, Fy = -CAR.m * CAR.g, T = 0;
  const att = [[CAR.a, 0], [-CAR.b, 0]], L0 = [CAR.L0F, CAR.L0R], K = [CAR.kF, CAR.kR], Cd = [CAR.cF, CAR.cR];
  const Fxt = [0, 0], Fz = [0, 0], slip = [0, 0];
  const w = [c.wF, c.wR];
  for (let i = 0; i < 2; i++) {
    const A = [c.x + att[i][0] * cs, c.y + att[i][0] * sn];
    let t = L0[i], cx = A[0] + sn * t;
    for (let it = 0; it < 3; it++) { cx = A[0] + sn * t; t = (A[1] - env.ground(cx) - CAR.r) / Math.max(0.5, cs); }
    let Fs = 0, contact = t < L0[i] && cs > 0.5;          // при наклоне больше 60° колесо не держит
    if (!contact) t = L0[i];
    const tc = Math.max(t, CAR.Lmin);
    if (contact) {
      const vComp = (c.tPrev[i] - tc) / dt;
      Fs = K[i] * c.suspK * (L0[i] - tc) + Cd[i] * (0.35 + 0.65 * c.suspK) * vComp;
      if (t < CAR.Lmin) { Fs += CAR.kBump * (CAR.Lmin - t); if (c.age > 0.15) c.ev.bump = Math.max(c.ev.bump, vComp); }
      Fs = Math.max(0, Fs);
    }
    c.tPrev[i] = tc; c.susp[i] = tc; c.contact[i] = contact;
    const C = [A[0] + sn * tc, A[1] - cs * tc];
    c.wheel[i] = C;
    Fx += Fs * n[0]; Fy += Fs * n[1];
    T += (A[0] - c.x) * Fs * n[1] - (A[1] - c.y) * Fs * n[0];
    if (contact && Fs > 0) {
      const s = env.slope(C[0]), nn = Math.hypot(1, s), gt = [1 / nn, s / nn], gn = [-s / nn, 1 / nn];
      const fz = Fs * Math.max(0, n[0] * gn[0] + n[1] * gn[1]);
      const vcx = c.vx - c.om * (C[1] - c.y), vcy = c.vy + c.om * (C[0] - c.x);
      const vl = vcx * gt[0] + vcy * gt[1];
      const sf = SURF[env.surface(C[0])];
      const k = (w[i] * CAR.r - vl) / Math.max(Math.abs(vl), 2.0);
      let fx = sf.mu * fz * mf(Math.max(-1.5, Math.min(1.5, k)), sf);
      // передний привод на рыхлом: ведущие передние колёса закапываются и буксуют, тяга заметно ниже, чем у полного
      if (i === 0 && c.drive === 'fwd' && fx > 0) fx *= (LOOSE_FWD[env.surface(C[0])] || 1);
      const frr = -sf.crr * fz * Math.tanh(vl / 0.4);
      const P = [C[0] - gn[0] * CAR.r, C[1] - gn[1] * CAR.r];
      const ft = fx + frr;
      Fx += ft * gt[0]; Fy += ft * gt[1];
      T += (P[0] - c.x) * ft * gt[1] - (P[1] - c.y) * ft * gt[0];
      Fxt[i] = fx; Fz[i] = fz; slip[i] = k;
    }
  }
  // кузов: точки касания бамперов, крыши и кормы, чтобы машина не проваливалась и не крутилась без конца
  for (let hi = 0; hi < CAR.hull.length; hi++) {
    const [px, py] = CAR.hull[hi];
    const Px = c.x + px * cs - py * sn, Py = c.y + px * sn + py * cs, pen = env.ground(Px) - Py;
    if (pen <= 0) continue;
    const s = env.slope(Px), nn = Math.hypot(1, s), gn = [-s / nn, 1 / nn], gt = [1 / nn, s / nn];
    const vpx = c.vx - c.om * (Py - c.y), vpy = c.vy + c.om * (Px - c.x), vn = vpx * gn[0] + vpy * gn[1], vt = vpx * gt[0] + vpy * gt[1];
    if (vn < 0 && c.age > 0.15 && -vn > c.ev.floor) { c.ev.floor = -vn; c.ev.zone = CAR.hullZone[hi]; }
    const Fn = Math.max(0, CAR.hullK * pen - CAR.hullC * vn), Ft = -0.55 * Fn * Math.tanh(vt / 0.5);
    const fx = Fn * gn[0] + Ft * gt[0], fy = Fn * gn[1] + Ft * gt[1];
    Fx += fx; Fy += fy; T += (Px - c.x) * fy - (Py - c.y) * fx;
  }
  // вода: сопротивление и подъёмная сила не считаем, только тормозящая сила по глубине
  const depth = env.water(c.x); c.waterDepth = depth;
  if (depth > 0.05) { const v = c.vx; Fx -= 0.5 * 1000 * 1.0 * (1.9 * Math.min(depth, 0.6)) * v * Math.abs(v) * 0.5 + Math.sign(v) * Math.min(1, Math.abs(v)) * 2600 * Math.min(depth, 0.6); }   // вода тормозит сильнее: сопротивление растёт со скоростью плюс постоянная часть, чтобы и на малом ходу брод чувствовался (19.12)
  // пробитое колесо: доп. сопротивление качению
  if (c.flat) Fx -= 0.035 * CAR.m * CAR.g * Math.tanh(c.vx / 0.5);
  // аэродинамика
  const v = speed(c); Fx -= 0.5 * CAR.rho * CAR.cdA * v * c.vx; Fy -= 0.5 * CAR.rho * CAR.cdA * v * c.vy;

  // ---------- трансмиссия ----------
  const G = gearRatio(c), eff = CAR.eff[c.drive];
  const awd = c.drive === 'awd';
  const wd = awd ? (c.wF + c.wR) / 2 : c.wF;
  const rpmW = wd * G * 60 / (2 * Math.PI);                     // со знаком: назад мотор не крутится, сцепление проскальзывает
  let thr = inp.thr;
  if (c.stall > 0) { c.stall -= dt; thr = 0; }
  if (c.dead) thr = 0;
  if (v > CAR.vmax) thr = 0;
  if (c.rev && c.vx < -22 / 3.6) thr = 0;   // назад не быстрее 25 км/ч: газ отсекается на 22
  if (c.cutOn && c.rpm < CAR.cutBack) c.cutOn = false;
  if (c.rpm >= CAR.cut) c.cutOn = true;
  if (c.cutOn) thr = 0;
  const btarget = thr * Math.min(1, Math.max(0, (c.rpm - 1200) / 1800));
  c.boost += (btarget - c.boost) * Math.min(1, dt / 0.3);
  const Tmax = (r) => lerpTable(CAR.torque, r) * (0.55 + 0.45 * c.boost) * c.powerK;
  const Tfric = (r) => 18 + 0.0055 * r;
  let Td = 0, locked = false;
  if (c.stall > 0 || c.dead) { c.rpm += (0 - c.rpm) * Math.min(1, dt * 4); }
  else if (c.shiftT > 0) {
    c.shiftT -= dt; c.rpm += (Math.min(CAR.cut + 300, Math.max(CAR.idle, rpmW)) - c.rpm) * Math.min(1, dt * 25);
  } else if (thr > 0.05 && rpmW < 1100 + 2400 * thr) {
    c.rpm = 1100 + 2400 * thr;                                      // старт: сцепление проскальзывает, пока колёса не догонят мотор
    Td = thr * Tmax(c.rpm) * G * eff;
  } else if (inp.brk > 0.1 && thr <= 0.05) {
    // торможение: гидротрансформатор проскальзывает, мотор не держит колёса своей инерцией (иначе после понижения передач
    // колёса почти не замедлялись, проскальзывания не было и машина тормозила 57 м со 100 км/ч)
    c.rpm += (Math.max(CAR.idle, Math.min(rpmW, CAR.cut)) - c.rpm) * Math.min(1, dt * 6); Td = -Tfric(c.rpm) * G * 0.3;
  } else if (rpmW < CAR.idle && thr <= 0.05) {
    c.rpm += (CAR.idle - c.rpm) * Math.min(1, dt * 5);              // сцепление разомкнуто
  } else {
    locked = true; c.rpm = Math.min(rpmW, CAR.cut + 300);
    Td = (thr * Tmax(c.rpm) - (1 - thr) * Tfric(c.rpm)) * G * (Td >= 0 ? eff : 1);
  }
  // антипробуксовка: срезаем момент, когда ведущая ось проскальзывает больше 18%
  const sd = awd ? Math.max(slip[0], slip[1]) : slip[0], sdn = awd ? Math.min(slip[0], slip[1]) : slip[0];
  if (Td > 0 && sd > 0.18) Td *= Math.max(0.35, 1 - (sd - 0.18) * 3);
  if (Td < 0 && sdn < -0.18) Td *= Math.max(0.35, 1 - (-sdn - 0.18) * 3);   // задний ход: колёса не прокручиваются назад
  c.load = thr;
  // тормоза с простым ABS
  const Tb = inp.brk * CAR.brakeT;
  let TbF = Tb * CAR.brakeFront, TbR = Tb * (1 - CAR.brakeFront);
  const back = c.vx < -0.5;   // при движении назад блокировка колеса — это положительное проскальзывание
  // ABS: плавный регулятор держит проскальзывание около 10% (пик сцепления шины); двоичное «пополам при 15%» давало 57 м со 100 км/ч
  { const sfB = SURF[env.surface(c.x)], kp = Math.tan(Math.PI / (2 * sfB.C)) / sfB.B;   // пик кривой шины: асфальт ~0,13, грунт ~0,3
    for (const i of [0, 1]) { const s = back ? -slip[i] : slip[i], k = c.absK ? c.absK[i] : 1; c.absK = c.absK || [1, 1];
      c.absK[i] = Math.max(0.15, Math.min(1, k + (s < -(kp + 0.035) ? -4 : s > -(kp - 0.025) ? 6 : 0) * dt)); if (!inp.brk) c.absK[i] = 1; } }
  TbF *= c.absK[0]; TbR *= c.absK[1];
  const brakeTo = (wv, tb, I) => { if (tb <= 0) return 0; const d = -Math.sign(wv || 1) * tb / I * dt; return Math.abs(d) > Math.abs(wv) ? -wv / dt * I : -Math.sign(wv) * tb; };
  const Ilock = locked ? CAR.Ie * G * G : 0;
  if (awd) {
    const I = 2 * CAR.Iw + Ilock;
    const wv = (c.wF + c.wR) / 2;
    let tq = Td - (Fxt[0] + Fxt[1]) * CAR.r + brakeTo(wv, TbF + TbR, I);
    const nw = wv + tq / I * dt; c.wF = c.wR = nw;
  } else {
    const If = CAR.Iw + Ilock;
    c.wF += (Td - Fxt[0] * CAR.r + brakeTo(c.wF, TbF, If)) / If * dt;
    c.wR += (-Fxt[1] * CAR.r + brakeTo(c.wR, TbR, CAR.Iw)) / CAR.Iw * dt;
  }
  c.aF += c.wF * dt; c.aR += c.wR * dt;
  c.slipF = slip[0]; c.slipR = slip[1];
  // ---------- интегрируем кузов ----------
  c.vx += Fx / CAR.m * dt; c.vy += Fy / CAR.m * dt; c.om += T / CAR.I * dt;
  if (!c.contact[0] && !c.contact[1]) c.om *= 1 - 0.4 * dt;      // в воздухе вращение гасится
  c.om = Math.max(-5, Math.min(5, c.om));
  c.x += c.vx * dt; c.y += c.vy * dt; c.th += c.om * dt;
  if (c.th > Math.PI) c.th -= 2 * Math.PI; else if (c.th < -Math.PI) c.th += 2 * Math.PI;
  const wmax = 300; c.wF = Math.max(-wmax, Math.min(wmax, c.wF)); c.wR = Math.max(-wmax, Math.min(wmax, c.wR));
  // защита от провала кузова: днище не ниже земли
  const gy = env.ground(c.x);
  if (c.y - gy < 0.30) { c.y = gy + 0.30; if (c.vy < 0) { c.ev.floor = Math.max(c.ev.floor, -c.vy); c.vy *= -0.2; } }
}
if (typeof module !== 'undefined') module.exports = { CAR, SURF, makeCar, stepCar, shiftGear, speed, gearRatio };
