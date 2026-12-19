// ===== Общее для прототипов v2: трасса, сезоны, погода, сутки, состояние машины, ввод, звук, перекраска =====
const TRACK_LEN = 3000;
let LAYOUT = [[0, 700, 'asphalt'], [700, 850, 'gravel'], [850, 900, 'mud'], [900, 960, 'deep'], [960, 1000, 'mud'],
  [1000, 1219, 'gravel'], [1219, 1231, 'water'], [1231, 1250, 'gravel'], [1250, 1785, 'asphalt'], [1785, 1795, 'water'], [1795, 2050, 'asphalt'], [2050, 2150, 'deep'], [2150, 2400, 'asphalt'],
  [2400, 2450, 'ice'], [2450, TRACK_LEN + 300, 'asphalt']];
// броды: небольшие речки 10–12 м; глубина в середине до 0,6 м
let FORDS = [{ from: 1219, to: 1231, dip: 0.8 }, { from: 1785, to: 1795, dip: 0.66 }];
const FORD_STALL_KMH = Infinity, FORD_RESTART_S = 1.5;   // брод: 19.12 Илья — в бродах не глохнем совсем, вода только тормозит
const FORD_BANK = 16;                                    // пологие берега по 16 м: на гребне берега v²·кривизна < 0,6g до 120 км/ч, машину не выбрасывает; мотор глохнет, если въехать быстрее 20 км/ч
const fordDipAt = (x) => FORDS.find(f => x > f.from - FORD_BANK && x < f.to + FORD_BANK);
const fordAt = (x) => FORDS.find(f => x > f.from && x < f.to);
const nearFord = (x, m) => FORDS.some(f => x > f.from - m && x < f.to + m);
let ZONES = [{ from: 300, to: 440, limit: 60, cam: 380 }, { from: 1600, to: 1720, limit: 60, cam: 1660 }, { from: 2600, to: 2720, limit: 60, cam: 2660 }];
// сезоны: на трассе четыре этапа подряд по годовому кругу, первый этап случайный. Вид этапа (LOOK) задаёт траву и кроны,
// холод (LOOK_COLD) — снег, гололёд и погоду: весна по холоду как поздняя осень, слякоть без снега
const SEASONS = [[0, 0], [650, 0], [1100, 1], [1450, 1], [1950, 2], [2100, 2], [2600, 3], [9999, 3]];   // [метр, номер этапа]: переходы по 400–500 м, без резкой смены
const LOOK_NAME = ['осень', 'поздняя осень', 'первый снег', 'зима', 'лето', 'весна'], LOOK_COLD = [0, 1, 2, 3, 0, 1];
const YEAR = [4, 0, 1, 2, 3, 5];                                   // годовой круг: лето, осень, поздняя осень, первый снег, зима, весна
let STG = [0, 1, 2, 3];                                            // виды четырёх этапов текущей трассы
function setSeasons(start) { STG = [0, 1, 2, 3].map(k => YEAR[(start + k) % YEAR.length]); }
const COLORS = [['Белый', '#eeeeea'], ['Белый металлик', '#e3e6e6'], ['Серебристый', '#b4b8bc'], ['Серый металлик', '#6b6e6c'],
  ['Графитовый перламутр', '#4a4d51'], ['Чёрный металлик', '#151618'], ['Тёмно-синий', '#1e3550'], ['Ярко-синий', '#2b5ea6'],
  ['Тёмно-красный', '#6d1a23'], ['Тёмно-зелёный', '#3a4a3c'], ['Золотистый', '#a88d5e'], ['Коричневый', '#5a4636']];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
// плавный переход 0→1 без излома на краях: линейный clamp ломал поворот дороги и профиль земли на въезде в посёлок
const sstep = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function stagePos(x) { for (let i = 1; i < SEASONS.length; i++) if (x <= SEASONS[i][0]) { const [x0, s0] = SEASONS[i - 1], [x1, s1] = SEASONS[i]; return s0 + (s1 - s0) * (x - x0) / (x1 - x0); } return 3; }
// холод в точке трассы: 0 тепло, 1 слякоть, от 1.6 снег, 3 зима
function seasonAt(x) { const p = stagePos(x), i = Math.min(2, Math.floor(p)), f = p - i; return LOOK_COLD[STG[i]] * (1 - f) + LOOK_COLD[STG[i + 1]] * f; }
// вид в точке трассы: два соседних вида и доля второго
function lookAt(x) { const p = stagePos(x), i = Math.min(2, Math.floor(p)); return [STG[i], STG[i + 1], clamp(p - i, 0, 1)]; }
const seasonName = (x) => LOOK_NAME[STG[Math.min(3, Math.round(stagePos(x)))]];

// рельеф: холмы, гребень для прыжка, ложбина брода
// параметры трассы: по умолчанию прежняя трасса, генератор (track_gen.js) их заменяет
let TRACK = { seed: 0, hill: [3.2, 85, 0, 1.6, 31, 1, 0.4, 11, 0], jumps: [{ at: 600, len: 60, h: 1.4 }], settlements: [], objects: [], noiseOff: 0 };
const flatK = (x) => { let k = 1; for (const st of TRACK.settlements) { const e = sstep((x - st.from + 80) / 80) * sstep((st.to + 80 - x) / 80); if (e > 0) k *= mix(1, st.flat, e); } return k; };   // произведение плавных рамп: у коротких посёлков (пост ДПС) min давал излом посередине
// трамплин: высота насыпи над землёй; в 3D насыпь видна, остальной рельеф (холмы, русло брода) — нет
function jumpH(x) { let h = 0; for (const j of TRACK.jumps) if (x > j.at && x < j.at + j.len) h += j.h * Math.sin(Math.PI * (x - j.at) / j.len) ** 2; return h; }
const jumpSlope = (x) => (jumpH(x + 0.15) - jumpH(x - 0.15)) / 0.3;
// у брода земля плавно (100 м) выравнивается к уровню в его середине: брод не стоит на склоне, вода есть всегда, холм не добавляет перегиба на берегу
function hRaw(x) {
  let h = hHills(x);
  for (const f of FORDS) { const c = (f.from + f.to) / 2, half = (f.to - f.from) / 2 + FORD_BANK, d = Math.abs(x - c); if (d < half + 100) h = mix(h, hHills(c), 1 - sstep((d - half) / 100)); }
  return h;
}
function hHills(x) {
  if (x < 40) return 0;
  const k = sstep((x - 40) / 120) * flatK(x), H = TRACK.hill;
  let h = k * (H[0] * Math.sin(x / H[1] + H[2]) + H[3] * Math.sin(x / H[4] + H[5]) + H[6] * Math.sin(x / H[7] + H[8]));
  h += jumpH(x);   // гребень трамплина
  return h;
}
function ground(x) {
  let h = hRaw(x);
  // русло без изломов: косинус от берега до берега; берега по 16 м, на гребне берега на 100 км/ч меньше 0,8g вместе с холмом
  const f = fordDipAt(x); if (f) { const w = f.to - f.from + 2 * FORD_BANK, t = (x - f.from + FORD_BANK) / w; h -= f.dip * (1 - Math.cos(2 * Math.PI * t)) / 2; }
  return h;
}
const slope = (x) => (ground(x + 0.15) - ground(x - 0.15)) / 0.3;
const waterLevel = (f) => Math.min(hRaw(f.from - FORD_BANK), hRaw(f.to + FORD_BANK)) - f.dip * 0.25;
const waterDepth = (x) => { const f = fordAt(x); return f ? Math.max(0, waterLevel(f) - ground(x)) : 0; };
function baseSurf(x) { for (const t of LAYOUT) if (x >= t[0] && x < t[1]) return t[2]; return 'asphalt'; }
function surfaceAt(x) {
  const b = baseSurf(x), s = seasonAt(x);
  if (s >= 1.6) { if (b === 'asphalt' || b === 'gravel') return 'packed'; if (b === 'mud' || b === 'deep') return 'deepsnow'; }
  if (b === 'asphalt' && ENV.wet > 0.35 && s < 1.6) return 'wet';
  return b;
}
const ENVF = { ground, slope, surface: surfaceAt, water: waterDepth };

// ---------- погода и сутки ----------
const ENV = { tod: 15.0, weather: 'clear', wInt: 0, wTarget: 0, next: 20, wet: 0, wind: 1.2, flash: 0 };
const W_NAME = { clear: 'ясно', cloudy: 'облачно', rain: 'дождь', fog: 'туман', snow: 'снегопад', storm: 'гроза' };
function pickWeather(season) {
  const opts = season >= 1.6 ? ['clear', 'clear', 'clear', 'cloudy', 'cloudy', 'snow', 'snow', 'fog'] : ['clear', 'clear', 'clear', 'cloudy', 'cloudy', 'rain', 'rain', 'fog', 'storm'];
  let w; do { w = opts[Math.floor(Math.random() * opts.length)]; } while (w === ENV.weather);
  return w;
}
// Время суток — четыре узнаваемые фазы: утро, день, вечер, ночь. Внутри фазы часы идут медленно (12 мин игрового времени за минуту)
// и не выходят за её границу. За заезд фаза меняется на следующую один раз, где-то на 40–65% трассы, плавно за 45 с (за 25 с ночь сменялась рассветом слишком резко, осмотр кадров 18.12).
const PHASES = [{ name: 'утро', tod: 6.9, end: 7.7 }, { name: 'день', tod: 12.3, end: 13.5 }, { name: 'вечер', tod: 17.1, end: 17.8 }, { name: 'ночь', tod: 0.3, end: 1.4 }];
const PHASE_W = [0.25, 0.5, 0.17, 0.08];   // доли стартовой фазы: утро, день, вечер, ночь
const PHASE_SHIFT_S = 45, PHASE_DRIFT = 0.2 / 60;
const todDist = (a, b) => ((b - a) % 24 + 24) % 24;                    // сколько часов вперёд от a до b
function phaseOfTod(t) { let best = 0, bd = 99; PHASES.forEach((p, i) => { const d = Math.min(todDist(t, p.tod), todDist(p.tod, t)); if (d < bd) { bd = d; best = i; } }); return best; }
function phaseName() { const s = ENV.shift; return PHASES[s && s.t > PHASE_SHIFT_S / 2 ? s.to : phaseOfTod(ENV.tod)].name; }
// Погода: в начале заезда своя, меняется не чаще раза в 1,5–2,5 минуты. Старая погода плавно уходит, потом приходит новая.
function startEnv(seasonStart) {
  // 19.12 Илья: ночи меньше, дня больше. Старт чаще днём (утро 25%, день 50%, вечер 17%, ночь 8%); вечер сменяется ночью
  // только на последних 15–30% трассы, а ночь кончается уже на первых 15–30%. Ночь в среднем ~5% заезда вместо четверти
  const rr = Math.random(), p = rr < PHASE_W[0] ? 0 : rr < PHASE_W[0] + PHASE_W[1] ? 1 : rr < 1 - PHASE_W[3] ? 2 : 3; ENV.tod = PHASES[p].tod; ENV.shift = null; ENV.shifted = false;
  ENV.shiftAt = TRACK_LEN * (p === 2 ? 0.7 + 0.15 * Math.random() : p === 3 ? 0.15 + 0.15 * Math.random() : 0.4 + 0.25 * Math.random());
  ENV.weather = 'none'; ENV.weather = pickWeather(seasonStart); ENV.pending = null; ENV.wInt = ENV.weather === 'clear' ? 0 : 1; ENV.next = 90 + Math.random() * 60; ENV.wet = ENV.weather === 'rain' ? 1 : 0;
}
// осадки: доля снега по сезону в 50 м впереди (куда смотрит игрок), переход дождь → мокрый снег → снег плавный; гроза — ливень с молниями
const isPrecip = () => ENV.weather === 'rain' || ENV.weather === 'snow' || ENV.weather === 'storm';
const rainAmt = () => isPrecip() ? ENV.wInt * (1 - (ENV.snowK || 0)) * (ENV.weather === 'storm' ? 1.4 : 1) : 0;
const snowAmt = () => isPrecip() ? ENV.wInt * (ENV.snowK || 0) : 0;
function stepEnv(dt, carX) {
  if (ENV.shift) { const s = ENV.shift; s.t += dt; const k = Math.min(1, s.t / PHASE_SHIFT_S), e = k * k * (3 - 2 * k); ENV.tod = (s.from + s.d * e) % 24; if (k >= 1) ENV.shift = null; }
  else if (!ENV.shifted && ENV.shiftAt && carX >= ENV.shiftAt) { const to = (phaseOfTod(ENV.tod) + 1) % 4; ENV.shifted = true; ENV.shift = { t: 0, from: ENV.tod, d: todDist(ENV.tod, PHASES[to].tod), to }; }
  else { const P = PHASES[phaseOfTod(ENV.tod)]; if (todDist(ENV.tod, P.end) < 12) ENV.tod = (ENV.tod + Math.min(dt * PHASE_DRIFT, todDist(ENV.tod, P.end))) % 24; }
  const season = seasonAt(carX);
  ENV.next -= dt;
  // снег в осени и дождь зимой превращаются при переходе сезона
  ENV.snowK = sstep((seasonAt(carX + 50) - 1.35) / 0.3);
  if (ENV.weather === 'rain' && ENV.snowK > 0.6) ENV.weather = 'snow';
  if (ENV.weather === 'snow' && ENV.snowK < 0.4) ENV.weather = 'rain';
  if (ENV.weather === 'storm' && ENV.snowK > 0.6) ENV.weather = 'snow';
  // молнии: раз в 6–15 с вспышка 0,2 с, гром через 1–3 с
  if (ENV.weather === 'storm' && ENV.wInt > 0.6) { ENV.boltIn = (ENV.boltIn ?? 4) - dt; if (ENV.boltIn <= 0) { ENV.boltIn = 6 + Math.random() * 9; ENV.bolt = 1; ENV.thunderIn = 1 + Math.random() * 2; ENV.boltX = Math.random(); } }
  if (ENV.bolt > 0) ENV.bolt = Math.max(0, ENV.bolt - dt * 4);
  if (ENV.thunderIn > 0) { ENV.thunderIn -= dt; if (ENV.thunderIn <= 0 && AUDIO.thunder) AUDIO.thunder(0.6 + Math.random() * 0.4); }
  if (ENV.next <= 0 && !ENV.pending) ENV.pending = pickWeather(season);
  const target = ENV.pending ? 0 : ENV.weather === 'clear' ? 0 : 1;
  ENV.wInt += (target - ENV.wInt) * Math.min(1, dt / (target < ENV.wInt ? 10 : 20));   // старая уходит ~10 с, новая приходит ~20 с (было 5 с — резко)
  // отсчёт до следующей смены идёт от момента, когда новая погода пришла, а не от начала затухания старой
  if (ENV.pending && ENV.wInt < 0.03) { ENV.weather = ENV.pending; ENV.pending = null; ENV.next = 90 + Math.random() * 60; }
  // асфальт намокает за 2–4 с, после дождя сохнет примерно за минуту
  if (rainAmt() > 0.05) ENV.wet = Math.min(1, ENV.wet + dt * 0.2 * rainAmt()); else ENV.wet = Math.max(0, ENV.wet - dt * 0.018);
  ENV.wind = 1.2 + Math.sin(performance.now() / 7000) * 0.8;
}
const sunElev = () => Math.sin((ENV.tod - 6) / 12 * Math.PI);           // >0 день
function daylight() {
  const e = sunElev();
  let L = clamp((e + 0.12) / 0.45, 0, 1);
  const over = (ENV.weather === 'cloudy' || isPrecip() || ENV.weather === 'fog') ? ENV.wInt * (ENV.weather === 'storm' ? 1.25 : 1) : 0;
  return clamp(L * (1 - 0.35 * over), 0.24, 1);
}
const clock = () => { const h = Math.floor(ENV.tod), m = Math.floor((ENV.tod - h) * 60); return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; };

// ---------- игра ----------
const GAME = { running: false, done: false, t: 0, pen: 0, cams: {}, msg: '', msgT: 0, dirt: 0, snowRoof: 0, inWater: false, color: null, muted: false,
  fuel: 60, dmg: 0, overT: 0, lost: false, reason: '', cans: {}, emptyT: 0, skid: 0, suspPrev: [0.25, 0.25], thumpCd: 0, lowFuelSaid: false,
  zones: { front: 0, rear: 0, left: 0, right: 0, roof: 0, under: 0 }, dents: [], parts: {}, posts: {}, lightsF: 2, lightsR: 2, debris: [], flat: null, heat: 0, leak: false, suspBroken: false, camWarn: {}, police: { state: 'idle', x: 0, v: 0, t: 0, zone: null, X: 0 } };
// канистры: дистанция и смещение от центра дороги (для вида сверху)
let CANS = [[650, 5.2], [1300, -1.75], [1900, 1.75], [2500, -5.2]];
const CAN_FUEL = 30;
// зоны переключения вверх: верх — равенство тяги на колёсах до и после переключения, но не выше 6450; ширина 800 об/мин
const SHIFT_WIN = (() => { const out = []; for (let g = 0; g < 6; g++) { const k = CAR.gears[g + 1] / CAR.gears[g]; let opt = CAR.cut;
  for (let r = 4000; r <= CAR.cut; r += 10) if (lerpTable(CAR.torque, r) * CAR.gears[g] <= lerpTable(CAR.torque, r * k) * CAR.gears[g + 1]) { opt = r; break; }
  const hi = Math.round(Math.min(opt, 6450) / 10) * 10; out.push([hi - 800, hi]); } return out; })();
const MANUAL = typeof VIEW === 'undefined' || VIEW === 'side';
let car = null;
function say(m, t = 1.8) { GAME.msg = m; GAME.msgT = t; }
const kmh = () => speed(car) * 3.6;
function resetGame() {
  car = makeCar(4, ground);
  Object.assign(GAME, { running: false, done: false, t: 0, pen: 0, cams: {}, msg: '', msgT: 0, dirt: 0, snowRoof: 0, inWater: false,
    dents: [], parts: {}, posts: {}, fuel: 60, dmg: 0, overT: 0, lost: false, reason: '', cans: {}, emptyT: 0, skid: 0, suspPrev: [0.25, 0.25], thumpCd: 0, lowFuelSaid: false, flipT: 0, smoke: [], hitPk: null, hitT: 0, zones: { front: 0, rear: 0, left: 0, right: 0, roof: 0, under: 0 }, lightsF: 2, lightsR: 2, debris: [], flat: null, heat: 0, leak: false, suspBroken: false, camWarn: {}, police: { state: 'idle', x: 0, v: 0, t: 0, zone: null, X: 0 } });
  startEnv(seasonAt(0));
}
function stepGame(dt, inp) {
  if (!GAME.running || GAME.done) return;
  GAME.t += dt; if (GAME.msgT > 0) GAME.msgT -= dt; if (typeof stepMeta === 'function') stepMeta(dt);
  stepEnv(dt, car.x);
  const sub = Math.min(30, Math.ceil(dt * 600));
  let land = 0;
  for (let i = 0; i < sub; i++) {
    const air = !car.contact[0] && !car.contact[1], vy0 = car.vy;
    stepCar(car, dt / sub, inp, ENVF);
    if (air && (car.contact[0] || car.contact[1])) land = Math.max(land, -vy0);
  }
  stepWear(dt, land);
  if (GAME.done) return;
  const s = surfaceAt(car.x), season = seasonAt(car.x), k = kmh();
  // брод: вода тормозит машину (physics.js), мотор не глохнет
  const depth = waterDepth(car.x);
  if (depth > 0.2 && !GAME.inWater) { GAME.inWater = true; if (k > FORD_STALL_KMH) { car.stall = FORD_RESTART_S; if (GAME.st) GAME.st.stall++; say('Заглохли в броде: 1,5 с на запуск', 2);   /* 19.12 Илья: брод тормозит, а глохнем только влетев быстрее 70 км/ч */ AUDIO.splash(1); } else AUDIO.splash(k > 30 ? 0.8 : 0.4); }
  if (depth < 0.05) GAME.inWater = false;
  if (car.stall > 0 && car.stall - dt <= 0) say('Двигатель запущен', 1);
  // грязь на кузове копится в грязи, смывается в броде
  if (s === 'mud' || s === 'deep') GAME.dirt = Math.min(1, GAME.dirt + dt * (0.12 + speed(car) * 0.02));
  if (s === 'gravel') GAME.dirt = Math.min(1, GAME.dirt + dt * (ENV.wet > 0.3 ? 0.02 : 0.004) * Math.min(1, speed(car) / 15));   // сухой грунт пылит слабее
  if ((s === 'packed' || s === 'deepsnow') && speed(car) > 8) GAME.dirt = Math.min(0.6, GAME.dirt + dt * 0.006);   // снежная слякоть
  if (depth > 0.15) GAME.dirt = Math.max(0, GAME.dirt - dt * 0.5);
  if (rainAmt() > 0) GAME.dirt = Math.max(0, GAME.dirt - dt * 0.004 * rainAmt());
  // снег на крыше: растёт в снегопад на зимних участках, тает в тепле
  if (season >= 1.6) GAME.snowRoof = Math.min(1, GAME.snowRoof + dt * (0.008 + (ENV.weather === 'snow' ? 0.05 * ENV.wInt : 0)));
  else GAME.snowRoof = Math.max(0, GAME.snowRoof - dt * 0.03);
  // камеры
  for (const z of ZONES) {
    if (!GAME.camWarn[z.cam] && car.x > z.from - 320 && car.x < z.from) { GAME.camWarn[z.cam] = 1; AUDIO.beep(2); say('Камера через ' + Math.round((z.cam - car.x) / 10) * 10 + ' м: ограничение ' + z.limit, 2.6); }
    if (!GAME.cams[z.cam] && car.x >= z.cam) {
      GAME.cams[z.cam] = 1;
      // допуск +20 км/ч: штраф и погоня только сверх него
      if (k > z.limit + 20) { GAME.pen += 10; GAME.viol = (GAME.viol || 0) + 1; ENV.flash = 0.35; say('Камера: ' + Math.round(k) + ' км/ч при ' + z.limit + ', штраф +10 с', 2.4); }
      if (k > z.limit + 20 && GAME.police.state !== 'chase') { Object.assign(GAME.police, { state: 'chase', x: z.cam + 8, v: 0, t: 0, zone: z.cam, newZone: true }); setTimeout(() => say('Полиция начала погоню!', 2.2), 1200); }
    }
  }
  stepPolice(dt, k);
  if (ENV.flash > 0) ENV.flash -= dt;
  if (car.x >= TRACK_LEN) { GAME.done = true; if (GAME.police.state === 'chase') GAME.police.state = 'done'; finishGame(); }
}
// полиция: стоит у камеры, при превышении на 20+ едет за нами; по грязи и снегу вязнет так же
const POLICE = { vmax: 200 / 3.6, acc: 4.5, catchGap: 7, giveUp: 400, chaseTime: 45, stopT: 4, fine: 30 };
function stepPolice(dt, k) {
  const P = GAME.police; if (P.state !== 'chase') return;
  P.t += dt;
  const mu = SURF[surfaceAt(P.x)].mu, target = Math.min(POLICE.vmax * Math.min(1, mu + 0.15), speed(car) + 10);
  P.v += clamp(target - P.v, -8 * dt, POLICE.acc * Math.min(1, mu + 0.2) * dt); P.x += P.v * dt;
  const gap = car.x - P.x;
  if (gap < POLICE.catchGap && P.v >= speed(car) - 1) {
    P.state = 'done'; GAME.pen += POLICE.fine; car.vx *= 0.2; car.wF *= 0.2; car.wR *= 0.2; car.stall = POLICE.stopT; AUDIO.beep(3);
    say('Остановила полиция: штраф +' + POLICE.fine + ' с', 3);
  } else if (gap > POLICE.giveUp || P.t > POLICE.chaseTime) { P.state = 'done'; say('Ушли от погони', 2); }
}
function doShift(d) {
  if (!GAME.running || GAME.done || !MANUAL) return;
  const rpm0 = car.rpm, g0 = car.gear, r = shiftGear(car, d);
  if (r === 'overrev') say('Не понизить: будет перекрут', 1.2);
  else if (r === 'ok') {
    AUDIO.shift();
    if (d > 0) { const [lo, hi] = SHIFT_WIN[g0], rr = Math.round(rpm0 / 50) * 50;
      if (rpm0 < lo || rpm0 > hi) { GAME.pen += 1; say((rpm0 < lo ? 'Рано' : 'Поздно') + ': ' + rr + ', зона ' + lo + '–' + hi + ', +1 с', 1.6); } }
  }
}
// повреждения, бензин, перекрут
// повреждения по зонам: перед, зад, левый и правый бок, крыша, подвеска с днищем. Итог для схода — GAME.dmg
let DIFFK = { dmg: 1, fuel: 1, traffic: 1, pol: 1 };   // множители сложности, задаёт meta.js
const DMG_TOTAL_K = 0.7;
const ZONES_DMG = ['front', 'rear', 'left', 'right', 'roof', 'under'];
const ZONE_NAME = { front: 'перед', rear: 'зад', left: 'левый бок', right: 'правый бок', roof: 'крыша', under: 'подвеска' };
function applyZoneEffects() {
  const z = GAME.zones;
  // перед: радиатор и мотор; подвеска: жёсткость и демпферы
  car.powerK = Math.max(0.5, 1 - 0.4 * Math.max(0, z.front - 0.4) / 0.6 - 0.15 * Math.max(0, GAME.dmg - 0.6));
  car.suspK = 1 - 0.28 * z.under;
  GAME.lightsF = z.front < 0.45 ? 2 : z.front < 0.8 ? 1 : 0;
  GAME.lightsR = z.rear < 0.45 ? 2 : z.rear < 0.8 ? 1 : 0;
}
function addDamage(x, why, zone = 'under', at) {
  if (x <= 0 || GAME.done) return;
  // общий износ копится на 30% медленнее, чем раньше; вмятины и смятие на кузове — как были
  GAME.dmg = Math.min(1, GAME.dmg + x * DMG_TOTAL_K * DIFFK.dmg);
  GAME.zones[zone] = Math.min(1, GAME.zones[zone] + x * 2.2);
  if (zone === 'front' || zone === 'rear') GAME.zones.under = Math.min(1, GAME.zones.under + x * 0.4);
  if (typeof addDent === 'function') addDent(x, zone, at);   // вмятина в месте удара (вид сверху)
  applyZoneEffects();
  // пробитый радиатор: шанс растёт с силой удара и смятием переда
  if (!GAME.leak && zone === 'front' && x >= 0.03 && GAME.zones.front > 0.35 && Math.random() < Math.min(0.45, x * 1.5 + (GAME.zones.front - 0.35) * 0.4)) { GAME.leak = true; setTimeout(() => say('Пробит радиатор: мотор начинает греться', 2.2), 1400); }
  // пробитое колесо: только при сильном ударе и не всегда
  if (!GAME.flat && x > 0.15 && zone !== 'roof' && zone !== 'rear' && Math.random() < Math.min(0.3, x * 1.2)) { GAME.flat = zone === 'left' ? 'left' : zone === 'right' ? 'right' : (Math.random() < 0.5 ? 'left' : 'right'); car.flat = 1; setTimeout(() => say('Пробито колесо: машину тянет ' + (GAME.flat === 'left' ? 'влево' : 'вправо'), 2.2), 900); }
  if (x >= 0.02) { if (why) say(why + ' (' + ZONE_NAME[zone] + '): ' + Math.round(GAME.dmg * 100) + '%', 1.8); if (typeof spawnDebris === 'function') spawnDebris(x, zone, at); }
  if (GAME.dmg >= 1) lose('Машина разбита');
}
// концепция на тест: канистра ещё и чинит машину на 10% — зоны уменьшаются пропорционально, подвеска может снова заработать
const CAN_REPAIR = 0.10;
function canRepair() { const extra = []; if (GAME.flat) { GAME.flat = null; car.flat = 0; extra.push('колесо'); } if (GAME.leak || GAME.heat > 0) { GAME.leak = false; GAME.heat = 0; extra.push('радиатор'); } if (extra.length) setTimeout(() => say('Канистра: починили ' + extra.join(' и '), 1.6), 1900);
  const d0 = GAME.dmg; if (d0 <= 0.001) return 0; const d1 = Math.max(0, d0 - CAN_REPAIR), k = d1 / d0; GAME.dmg = d1;
  for (const z of ZONES_DMG) GAME.zones[z] *= k; for (const d of GAME.dents || []) d.k *= k; applyZoneEffects(); if (GAME.zones.under < 0.97) GAME.suspBroken = false; return Math.round((d0 - d1) * 100); }
function lose(reason) { if (GAME.done) return; GAME.done = true; GAME.lost = true; GAME.reason = reason; finishGame(); }
function canReach(can) { return car.y - ground(car.x) < 1.3; }          // вид сверху переопределяет
function stepWear(dt, land) {
  // приземление, отбойник подвески, удар кузовом. Один удар длится несколько кадров: считаем только прирост пика за 0,5 с
  const ev = car.ev, pk = GAME.hitPk || (GAME.hitPk = { land: 0, bump: 0, floor: 0 });
  if ((GAME.hitT = (GAME.hitT || 0) - dt) <= 0) { pk.land = pk.bump = pk.floor = 0; }
  const F = { land: v => Math.max(0, v - 4) * 0.06, bump: v => Math.max(0, v - 3) * 0.04, floor: v => Math.max(0, v - 1.5) * 0.06 };
  const NAME = { land: 'Жёсткое приземление', bump: 'Пробой подвески', floor: 'Удар кузовом' };
  const cur = { land, bump: ev.bump, floor: ev.floor };
  for (const k of ['land', 'bump', 'floor']) if (cur[k] > pk[k]) {
    const add = F[k](cur[k]) - F[k](pk[k]);
    if (k === 'land' && cur[k] > 2.2 && pk[k] < 2.2) AUDIO.land(Math.min(1, cur[k] / 8));
    if (k === 'bump' && cur[k] > 1.6 && pk[k] < 1.6) AUDIO.clunk(Math.min(1, cur[k] / 4));
    if (k === 'floor' && cur[k] > 1.0 && pk[k] < 1.0) AUDIO.crash(Math.min(1, cur[k] / 6) * 0.6);
    pk[k] = cur[k]; GAME.hitT = 0.5;
    if (add > 0) addDamage(add, NAME[k], k === 'floor' ? (car.ev.zone || 'under') : (k === 'land' && car.th < -0.2 ? 'front' : 'under'));
    if (GAME.done) return;
  }
  ev.bump = 0; ev.floor = 0; ev.zone = null;
  // стук подвески на неровностях
  GAME.thumpCd -= dt;
  const sv = Math.max(Math.abs(car.susp[0] - GAME.suspPrev[0]), Math.abs(car.susp[1] - GAME.suspPrev[1])) / Math.max(dt, 1e-3);
  GAME.suspPrev = car.susp.slice();
  if (sv > 0.45 && GAME.thumpCd <= 0) { AUDIO.thump(Math.min(1, sv / 2)); GAME.thumpCd = 0.12; }
  // юз на твёрдом покрытии для звука
  const hard = { asphalt: 1, wet: 1, packed: 1, ice: 1 }[surfaceAt(car.x)] || 0;
  const sl = Math.max(Math.abs(car.slipF), Math.abs(car.slipR));
  GAME.skid = Math.max(GAME.skid * 0.85, hard * clamp((sl - 0.15) * 2.5, 0, 1));
  // переворот: кузов лежит на боку или крыше дольше секунды — повреждения и ставим на колёса
  const rel = Math.atan2(Math.sin(car.th - Math.atan(slope(car.x))), Math.cos(car.th - Math.atan(slope(car.x))));
  GAME.flipT = (Math.abs(rel) > 1.3 && car.y - ground(car.x) < 1.6) ? (GAME.flipT || 0) + dt : 0;
  if (GAME.flipT > 1.0) {
    GAME.flipT = 0; addDamage(0.25, 'Перевернулись', 'roof'); addDamage(0.15, 'Перевернулись', Math.random() < 0.5 ? 'left' : 'right'); if (GAME.done) return;
    const x0 = car.x; Object.assign(car, { y: ground(x0) + 0.75, th: Math.atan(slope(x0)), om: 0, vx: 0, vy: 0, wF: 0, wR: 0, gear: 0 });
    car.tPrev = [CAR.L0F - 0.136, CAR.L0R - 0.11];
  }
  // перегрев: разбитый радиатор, мотор глохнет на 3 с, когда стрелка доходит до красного
  // перегрев только при пробитом радиаторе (случайное последствие удара в перед), растёт медленно: ~35–60 с до остановки
  // греется только под нагрузкой (газ), на холостых и стоя остывает
  if (GAME.leak && !car.dead && INP.gas && car.stall <= 0) GAME.heat += dt * Math.max(0.15, GAME.zones.front - 0.3) * 0.03 * (0.4 + car.rpm / 4000);   // ~1–2 мин под газом до остановки else GAME.heat = Math.max(0, GAME.heat - dt * 0.03);
  if (GAME.heat >= 1) { GAME.heat = 0.65; car.stall = 3; say('Перегрев: мотор заглох на 3 с', 2); }
  // сломанная подвеска: днище волочится, быстрее 60 км/ч не едет
  if (GAME.zones.under >= 0.97 && !GAME.suspBroken) { GAME.suspBroken = true; say('Подвеска сломана: быстрее 60 км/ч не поедет', 2.4); }
  if (GAME.suspBroken && car.vx > 16.7) car.vx -= (car.vx - 16.7) * Math.min(1, dt * 2);
  // перекрут: 5 с подряд в красной зоне; только с ручной коробкой — автомат сам держит обороты, а в виде сверху отсчёта на панели нет
  if (MANUAL && !car.dead && car.rpm >= 6500) {
    GAME.overT += dt;
    if (GAME.overT >= 5) { car.dead = true; AUDIO.boom(); lose('Двигатель вышел из строя: 5 с на перекруте'); return; }
  } else GAME.overT = 0;
  // бензин: расход растёт с оборотами и нагрузкой
  if (!car.dead && car.stall <= 0) {
    const sfF = surfaceAt(car.x), mudK = sfF === 'deep' || sfF === 'deepsnow' ? 0.4 : sfF === 'mud' ? 0.5 : 1;   // в грязи и рыхлом снегу расход ниже: было ~8% на 100 м, канистры на +30% раз в 630 м не хватало (решение Ильи 18.12)
    GAME.fuel -= (0.04 + 0.21 * car.rpm / 1000 * (0.2 + 0.8 * car.load)) * dt * DIFFK.fuel * mudK;
    if (GAME.fuel < 15 && !GAME.lowFuelSaid) { GAME.lowFuelSaid = true; say('Мало бензина: ищи канистру', 2); }
    if (GAME.fuel <= 0) { GAME.fuel = 0; car.dead = true; say('Кончился бензин', 2.5); }
  }
  if (car.dead && GAME.fuel <= 0) { GAME.emptyT = speed(car) < 0.6 ? GAME.emptyT + dt : 0; if (GAME.emptyT > 1.5) { lose('Кончился бензин'); return; } }
  for (const can of CANS) if (!GAME.cans[can[0]] && car.x >= can[0]) {
    GAME.cans[can[0]] = canReach(can) ? 1 : -1;
    if (GAME.cans[can[0]] > 0) { GAME.fuel = Math.min(100, GAME.fuel + CAN_FUEL); GAME.lowFuelSaid = GAME.fuel < 15; AUDIO.pickup(); const fixed = canRepair(); say('Канистра: +' + CAN_FUEL + '% бензина' + (fixed ? ', ремонт −' + fixed + '%' : ''), 1.8); if (car.dead && GAME.fuel > 0 && !GAME.lost) { car.dead = false; } }
  }
}
function toggleDrive() { return;   // полный привод всегда, переключения нет
}
function toggleDriveOld() { if (!GAME.running || GAME.done) return; car.drive = car.drive === 'fwd' ? 'awd' : 'fwd'; { const b = document.querySelector('[data-act=drive]'); if (b) b.classList.toggle('awd', car.drive === 'awd'); } say(car.drive === 'awd' ? 'Полный привод' : 'Передний привод', 1); }

// ---------- ввод ----------
const INP = { gas: false, brake: false, left: false, right: false, hand: false };
// iOS игнорирует запрет масштаба: щипок двумя пальцами (газ + руль) увеличивал страницу, и игра уезжала за край. Глушим жесты и прокрутку
document.addEventListener('gesturestart', (e) => e.preventDefault()); document.addEventListener('gesturechange', (e) => e.preventDefault()); document.addEventListener('gestureend', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || !e.target.closest || !e.target.closest('.ov')) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
const TAP = { up: () => doShift(1), down: () => doShift(-1), drive: toggleDrive, restart: () => { document.getElementById('finish').style.display = 'none'; startGame(); }, mute: () => { GAME.muted = !GAME.muted; try { localStorage.setItem('p3_mute', GAME.muted ? '1' : '0'); } catch (e) {} AUDIO.setMute(GAME.muted); syncMute(); } };
// звук: выбор запоминается на устройстве; кнопка в гараже и чип в заезде показывают одно состояние
function syncMute() { const c = document.querySelector('[data-act=mute]'); if (c) c.textContent = GAME.muted ? '🔇' : '🔊'; const b = document.getElementById('sndBtn'); if (b) b.textContent = GAME.muted ? '🔇 Звук выключен' : '🔊 Звук включён'; }
try { GAME.muted = localStorage.getItem('p3_mute') === '1'; } catch (e) {}
function bindButtons() {
  document.querySelectorAll('[data-act]').forEach(el => {
    const act = el.dataset.act;
    const on = e => { e.preventDefault(); el.classList.add('on'); if (TAP[act]) TAP[act](); else INP[act] = true; try { el.setPointerCapture(e.pointerId); } catch (_) {} };
    const off = e => { e.preventDefault(); el.classList.remove('on'); if (!TAP[act]) INP[act] = false; };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  });
  document.addEventListener('contextmenu', e => e.preventDefault());
}
function bindKeys(hold, tap) {
  addEventListener('keydown', e => { if (hold[e.code]) { INP[hold[e.code]] = true; e.preventDefault(); } else if (tap[e.code] && !e.repeat) { TAP[tap[e.code]](); e.preventDefault(); } else if (e.code === 'Enter' && !GAME.running) startGame(); });
  addEventListener('keyup', e => { if (hold[e.code]) INP[hold[e.code]] = false; });
}

// ---------- звук: Web Audio. Мотор — петли из импульсов выхлопа 4 цилиндров, отрендеренные на 1000 и 3800 об/мин, под газом и на сбросе ----------
const AUDIO = (() => {
  let ac = null, master, noiseBuf, engIn, engF, engG, loops = [], intakeF, intakeG, turbo, turboG, whine, whineG, windG, tyreG, tyreF, rumbleG, skidG, rainG;
  let thrS = 0, lastThr = 0, cutPh = 0;
  const BASES = [1000, 3800];
  function renderEngine(base, on) {
    const sr = ac.sampleRate, revs = 8, len = Math.round(sr * revs * 60 / base), buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
    const cyl = [1, 0.84, 0.95, 0.78], ds = base > 2000 ? 0.55 : 1;
    const modes = on ? [[78, 0.032, 1], [156, 0.02, 0.75], [262, 0.013, 0.55], [480, 0.007, 0.35], [950, 0.003, 0.18], [1900, 0.0015, 0.08]]
                     : [[78, 0.022, 0.55], [160, 0.013, 0.32], [280, 0.008, 0.18], [650, 0.004, 0.08]];
    const fires = revs * 2, nl = Math.round(sr * 0.07);
    for (let k = 0; k < fires; k++) {
      const t0 = Math.floor((k + (Math.random() - 0.5) * 0.05) * len / fires), amp = cyl[k % 4] * (0.88 + Math.random() * 0.24);
      for (let i = 0; i < nl; i++) {
        const t = i / sr; let v = 0;
        for (const [f, tau, a] of modes) v += a * Math.exp(-t / (tau * ds)) * Math.sin(6.2832 * f * t);
        v += (Math.random() * 2 - 1) * (on ? 0.4 : 0.18) * Math.exp(-t / 0.0035);
        d[(t0 + i + len) % len] += amp * v;
      }
      if (!on && Math.random() < 0.1) { const p = Math.floor(Math.random() * len); for (let i = 0; i < 400; i++) d[(p + i) % len] += (Math.random() * 2 - 1) * 0.7 * Math.exp(-i / 70); }
    }
    let m = 1e-6; for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < len; i++) d[i] /= m;
    return buf;
  }
  function noise() { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; }
  function chain(src, type, f, q, g0) { const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; if (q) fl.Q.value = q; const g = ac.createGain(); g.gain.value = g0 || 0; src.connect(fl); fl.connect(g); g.connect(master); return [fl, g]; }
  // iOS: в бесшумном режиме Web Audio молчит. Тихий <audio> в цикле и audioSession 'playback' переводят страницу в режим проигрывания
  let silentEl = null;
  function iosUnlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    try { if (!silentEl) { silentEl = document.createElement('audio'); silentEl.setAttribute('playsinline', ''); silentEl.loop = true;
        silentEl.src = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=='; }
      const p = silentEl.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }
  function init() {
    iosUnlock();
    if (ac) { ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ac.destination);
    master = ac.createGain(); master.gain.value = 0.9; master.connect(comp);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    engIn = ac.createGain();
    const shaper = ac.createWaveShaper(), curve = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(1.8 * x) / Math.tanh(1.8); } shaper.curve = curve;
    engF = ac.createBiquadFilter(); engF.type = 'lowpass'; engF.Q.value = 0.7; engG = ac.createGain(); engG.gain.value = 0;
    engIn.connect(shaper); shaper.connect(engF); engF.connect(engG); engG.connect(master);
    for (const base of BASES) for (const on of [true, false]) {
      const s = ac.createBufferSource(); s.buffer = renderEngine(base, on); s.loop = true; const g = ac.createGain(); g.gain.value = 0; s.connect(g); g.connect(engIn); s.start(); loops.push({ s, g, base, on });
    }
    [intakeF, intakeG] = chain(noise(), 'bandpass', 600, 1.4);
    turbo = ac.createOscillator(); turbo.type = 'sine'; turboG = ac.createGain(); turboG.gain.value = 0; turbo.connect(turboG); turboG.connect(master); turbo.start();
    whine = ac.createOscillator(); whine.type = 'triangle'; whineG = ac.createGain(); whineG.gain.value = 0; whine.connect(whineG); whineG.connect(master); whine.start();
    windG = chain(noise(), 'bandpass', 420, 0.5)[1];
    [tyreF, tyreG] = chain(noise(), 'lowpass', 500);
    rumbleG = chain(noise(), 'lowpass', 110, 1.2)[1];
    skidG = chain(noise(), 'bandpass', 1150, 7)[1];
    rainG = chain(noise(), 'highpass', 2500)[1];
  }
  const set = (p, v, tc = 0.04) => p.setTargetAtTime(v, ac.currentTime, tc);
  function update(c, surf) {
    if (!ac) return;
    const run = (c.stall > 0 || c.dead) ? 0 : 1, rpm = Math.max(500, c.rpm);
    thrS += ((c.cutOn ? 0 : c.load) - thrS) * 0.25;
    const x = clamp((rpm - 1500) / 1900, 0, 1), wLo = Math.cos(x * 1.5708), wHi = Math.sin(x * 1.5708);
    for (const L of loops) {
      set(L.s.playbackRate, rpm / L.base, 0.015);
      const w = (L.base === BASES[0] ? wLo : wHi) * (L.on ? thrS : (1 - thrS) * 0.6);
      set(L.g.gain, w, 0.03);
    }
    // отсечка: мотор «рвёт» на 6700
    cutPh = c.cutOn ? (cutPh + 1) % 4 : 0;
    set(engF.frequency, 500 + thrS * 3200 + rpm * 0.35, 0.04);
    set(engG.gain, run * (0.30 + 0.25 * thrS) * (c.cutOn && cutPh < 2 ? 0.45 : 1) * (0.75 + 0.25 * c.powerK), 0.02);
    set(intakeF.frequency, 400 + rpm * 0.3); set(intakeG.gain, run * thrS * (0.02 + rpm / 6700 * 0.04));
    set(turbo.frequency, 3200 + c.boost * 5200, 0.1); set(turboG.gain, run * c.boost * (0.004 + 0.006 * thrS), 0.1);
    if (lastThr > 0.6 && thrS < 0.3 && c.boost > 0.5 && run) blowoff();
    lastThr = thrS;
    const v = speed(c), G = typeof gearRatio === 'function' ? gearRatio(c) : 10;
    set(whine.frequency, Math.max(40, Math.abs(c.wF) * G / CAR.final / 6.283 * 21), 0.03);
    set(whineG.gain, Math.min(0.012, v / 30 * 0.01) * (c.gear < 3 ? 1 : 0.4));
    set(windG.gain, Math.min(0.32, (v / 45) ** 2 * 0.28), 0.2);
    const loose = { gravel: 1, mud: 1.1, deep: 1.2, packed: 0.6, deepsnow: 0.9, water: 0.7 }[surf] || 0.12;
    set(tyreF.frequency, loose > 0.5 ? 1100 : 450); set(tyreG.gain, Math.min(0.28, v / 25 * 0.16 * loose), 0.1);
    const rough = { gravel: 1, mud: 0.7, deep: 0.8, packed: 0.5, deepsnow: 0.6, ice: 0.1, water: 0.5 }[surf] || 0.12;
    set(rumbleG.gain, Math.min(0.5, v / 20 * 0.3 * rough) * (0.6 + Math.random() * 0.8), 0.03);
    set(skidG.gain, GAME.skid * 0.22, 0.05);
    set(rainG.gain, rainAmt() * 0.09, 0.5);
    sirenUpdate(GAME.police.state === 'chase', Math.abs(car.x - GAME.police.x));
  }
  function burst(freq, type, dur, gain, q) {
    if (!ac) return; const s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = ac.createGain(); g.gain.value = gain; g.gain.setTargetAtTime(0, ac.currentTime + 0.01, dur / 4); s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(ac.currentTime + dur);
  }
  function tone(f, dur, gain, type = 'sine', f2) {
    if (!ac) return; const o = ac.createOscillator(); o.type = type; o.frequency.value = f; if (f2) o.frequency.exponentialRampToValueAtTime(f2, ac.currentTime + dur);
    const g = ac.createGain(); g.gain.value = gain; g.gain.setTargetAtTime(0, ac.currentTime + 0.005, dur / 4); o.connect(g); g.connect(master); o.start(); o.stop(ac.currentTime + dur);
  }
  function blowoff() { burst(2200, 'highpass', 0.4, 0.10); burst(900, 'bandpass', 0.25, 0.06, 2); }
  function shift() { burst(220, 'lowpass', 0.1, 0.2); tone(95, 0.12, 0.18, 'sine', 60); }
  function thump(k) { tone(58, 0.16, 0.35 * k, 'sine', 38); burst(140, 'lowpass', 0.12, 0.25 * k); }
  function clunk(k) { tone(190, 0.09, 0.2 * k, 'square', 120); tone(430, 0.06, 0.12 * k, 'triangle'); burst(1800, 'bandpass', 0.08, 0.15 * k, 3); }
  function land(k) { tone(48, 0.3, 0.6 * k, 'sine', 30); burst(180, 'lowpass', 0.25, 0.45 * k); if (k > 0.5) clunk(k); }
  function crash(k) {
    burst(400, 'lowpass', 0.9, 0.7 * k); burst(2600, 'bandpass', 0.6, 0.35 * k, 1.5); tone(42, 0.4, 0.5 * k, 'sine', 25);
    for (let i = 0; i < 4; i++) setTimeout(() => burst(1500 + Math.random() * 3000, 'bandpass', 0.15, 0.2 * k, 8), 60 + i * 70 + Math.random() * 50);
  }
  function boom() { burst(300, 'lowpass', 1.2, 0.9); tone(35, 0.6, 0.7, 'sine', 20); setTimeout(() => burst(3500, 'highpass', 2.5, 0.12), 200); }
  function pickup() { tone(880, 0.12, 0.12, 'triangle'); setTimeout(() => tone(1320, 0.18, 0.12, 'triangle'), 90); }
  // сигнал встречной: два тона, короткий
  function horn(k) { if (!ac) return; const t0 = ac.currentTime; for (const [f, d] of [[392, 0], [494, 0]]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(0.05 * k, t0 + d + 0.02); g.gain.setValueAtTime(0.05 * k, t0 + 0.45); g.gain.linearRampToValueAtTime(0, t0 + 0.5); o.connect(g); g.connect(master); o.start(t0 + d); o.stop(t0 + 0.55); } }
  function thunder(k) { burst(90, 'lowpass', 2.8, 0.55 * k); burst(260, 'lowpass', 1.4, 0.3 * k); setTimeout(() => burst(70, 'lowpass', 2.2, 0.35 * k), 350); }   // раскат: низкий шум с долгим хвостом
  function splash(k) { burst(600, 'lowpass', 0.9, 0.35 * k); burst(2500, 'bandpass', 0.6, 0.15 * k); }
  function setMute(m) { if (master) master.gain.value = m ? 0 : 0.9; }
  function beep(n) { for (let i = 0; i < n; i++) setTimeout(() => tone(1760, 0.09, 0.09, 'square'), i * 140); }
  let siren = null, sirenG = null;
  function sirenUpdate(on, dist) {
    if (!ac) return;
    if (!siren) { siren = ac.createOscillator(); siren.type = 'sawtooth'; sirenG = ac.createGain(); sirenG.gain.value = 0; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500; siren.connect(f); f.connect(sirenG); sirenG.connect(master); siren.start(); }
    const ph = (ac.currentTime % 1.6) / 1.6, fr = 650 + 650 * (ph < 0.5 ? ph * 2 : 2 - ph * 2);
    siren.frequency.setTargetAtTime(fr, ac.currentTime, 0.05); sirenG.gain.setTargetAtTime(on ? Math.min(0.08, 6 / Math.max(10, dist)) : 0, ac.currentTime, 0.2);
  }
  // вне заезда (гараж, финиш, сход): все постоянные звуки в ноль
  function silence() { if (!ac || !engG) return; for (const g of [engG, intakeG, turboG, whineG, windG, tyreG, rumbleG, skidG, rainG]) g.gain.setTargetAtTime(0, ac.currentTime, 0.08); if (sirenG) sirenG.gain.setTargetAtTime(0, ac.currentTime, 0.08); }
  return { init, update, shift, splash, thunder, horn, setMute, thump, clunk, land, crash, boom, pickup, beep, sirenUpdate, silence };
})();

// ---------- перекраска по маске ----------
function loadImg(src) { return new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = src; }); }
function maskToAlpha(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
  x.putImageData(d, 0, 0); return c;
}
function tintBody(grey, maskA, color) {
  const W = grey.width, H = grey.height;
  const t = document.createElement('canvas'); t.width = W; t.height = H; const x = t.getContext('2d');
  x.drawImage(grey, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = color; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'screen'; x.globalAlpha = 0.16; x.drawImage(grey, 0, 0); x.globalAlpha = 1;
  x.globalCompositeOperation = 'destination-in'; x.drawImage(maskA, 0, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H; const o = out.getContext('2d');
  o.drawImage(grey, 0, 0); o.drawImage(t, 0, 0); return out;
}
// грязь: пятна гуще снизу и за колёсами, по силуэту кузова
function makeDirt(grey, wheelsPx, groundRowPx) {
  const W = grey.width, H = grey.height, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  for (let i = 0; i < 2600; i++) {
    const px = Math.random() * W; let py = H * (0.35 + Math.pow(Math.random(), 0.6) * 0.65);
    const nearW = wheelsPx.some(w => Math.abs(px - w) < W * 0.12);
    if (!nearW && py < H * 0.62 && Math.random() < 0.6) continue;
    const r = (1 + Math.random() * 5) * W / 1500, a = 0.15 + Math.random() * 0.45 * (py / H);
    x.fillStyle = `rgba(${70 + Math.random() * 30},${50 + Math.random() * 20},${28 + Math.random() * 12},${a})`;
    x.beginPath(); x.ellipse(px, py, r * (1 + Math.random() * 2), r, 0, 0, 7); x.fill();
  }
  const gr = x.createLinearGradient(0, H * 0.5, 0, H); gr.addColorStop(0, 'rgba(80,58,32,0)'); gr.addColorStop(1, 'rgba(80,58,32,.55)');
  x.fillStyle = gr; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(grey, 0, 0);
  return c;
}
function makeDamage(grey) {
  const W = grey.width, H = grey.height, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  for (let i = 0; i < 90; i++) {                 // вмятины: тёмные пятна с бликом
    const px = Math.random() * W, py = H * (0.25 + Math.random() * 0.7), r = (8 + Math.random() * 26) * W / 1500;
    const g = x.createRadialGradient(px - r * 0.3, py - r * 0.3, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.25)'); g.addColorStop(0.4, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(px, py, r * 1.4, r, Math.random() * 3, 0, 7); x.fill();
  }
  for (let i = 0; i < 140; i++) {                // царапины
    const px = Math.random() * W, py = H * (0.2 + Math.random() * 0.75), l = (20 + Math.random() * 80) * W / 1500, a = (Math.random() - 0.5) * 0.6;
    x.strokeStyle = Math.random() < 0.5 ? 'rgba(230,230,230,.55)' : 'rgba(20,20,20,.5)'; x.lineWidth = Math.max(1, W / 1500);
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  x.globalCompositeOperation = 'destination-in'; x.drawImage(grey, 0, 0);
  return c;
}
const fmt = t => { const m = Math.floor(t / 60), s = (t - m * 60).toFixed(1); return m + ':' + (s < 10 ? '0' : '') + s; };
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
