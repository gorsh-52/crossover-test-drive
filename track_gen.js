// ===== Генератор трассы: блоки по зерну — асфальт, бездорожье, брод, трамплин, деревня, город, пост ДПС =====
const VILLAGES = ['Берёзовка', 'Сосновка', 'Каменка', 'Ольховка', 'Заречье', 'Липовка', 'Малиновка', 'Озерки', 'Дубки', 'Ключи', 'Боровое', 'Рябиновка', 'Горки', 'Луговая'];
const TOWNS = ['Озёрск', 'Красногорье', 'Светлоград', 'Новоборск', 'Лесногорск', 'Верхнеречье', 'Каменогорск'];
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function generateTrack(seed) {
  const r = rngOf(seed), R = (a, b) => a + r() * (b - a), pick = (arr) => arr[Math.floor(r() * arr.length)];
  setSeasons(Math.floor(rngOf(seed * 31 + 7)() * 6));            // первый сезон случайный, свой генератор: остальная трасса от зерна не меняется
  const layout = [], fords = [], zones = [], jumps = [], settl = [];
  let s = 0, last = '';
  const add = (len, surf) => { len = Math.round(len); if (layout.length && layout[layout.length - 1][2] === surf) layout[layout.length - 1][1] += len; else layout.push([s, s + len, surf]); s += len; };
  const cnt = { town: 0, village: 0, police: 0, ford: 0, offroad: 0, jump: 0 }, names = new Set();
  const uniq = (arr) => { let n; do n = pick(arr); while (names.has(n) && names.size < arr.length); names.add(n); return n; };
  add(R(260, 420), 'asphalt');
  while (s < TRACK_LEN - 300) {
    const opts = [['asphalt', 0.8]];
    if (cnt.town < 1 && s > 700 && s < TRACK_LEN - 900) opts.push(['town', 1.6]);
    if (cnt.village < 2 && s > 300) opts.push(['village', 1.0]);
    if (cnt.police < 2 && s > 400) opts.push(['police', 0.8]);
    if (cnt.ford < 2 && !fords.some(f => s - f.to < 300)) opts.push(['ford', 0.9]);
    if (cnt.offroad < 2) opts.push(['offroad', 1.0]);
    if (cnt.jump < 1 && s > 300 && s < 2300) opts.push(['jump', 0.7]);
    const pool0 = opts.filter(o => o[0] !== last), pool = pool0.length ? pool0 : opts, tot = pool.reduce((a, o) => a + o[1], 0); let x = r() * tot, type = pool[0][0];
    for (const [t, w] of pool) { if ((x -= w) <= 0) { type = t; break; } }
    cnt[type] = (cnt[type] || 0) + 1; last = type;
    if (type === 'asphalt') add(R(150, 320), 'asphalt');
    else if (type === 'offroad') { add(R(80, 150), 'gravel'); add(R(30, 60), 'mud'); add(R(30, 70), 'deep'); add(R(20, 40), 'mud'); add(R(60, 120), 'gravel'); }
    else if (type === 'ford') { const road = r() < 0.5 ? 'gravel' : 'asphalt', w = R(10, 12); add(R(60, 90), road); fords.push({ from: s, to: s + w, dip: R(0.4, 0.5) }); add(w, 'water'); add(R(60, 90), road); }
    else if (type === 'jump') { add(160, 'gravel'); jumps.push({ at: s, len: 40, h: R(0.6, 0.85) }); add(40, 'gravel'); add(110, 'gravel'); }   // трамплин только на грунте, невысокий
    else if (type === 'village') { const len = R(260, 400), road = r() < 0.65 ? 'asphalt' : 'gravel'; settl.push({ type, from: s, to: s + len, name: uniq(VILLAGES), flat: 0.5, road }); zones.push({ from: s + 25, to: s + len - 25, limit: 60, cam: Math.round(s + len * R(0.45, 0.65)) }); add(len, road); }
    else if (type === 'town') { const len = R(460, 620); settl.push({ type, from: s, to: s + len, name: uniq(TOWNS), flat: 0.2, road: 'asphalt' }); zones.push({ from: s + 25, to: s + len - 25, limit: 60, cam: Math.round(s + len * R(0.35, 0.6)) }); add(len, 'asphalt'); }
    else if (type === 'police') { const len = 170; settl.push({ type, from: s, to: s + len, name: 'Пост ДПС', flat: 0.4, road: 'asphalt' }); zones.push({ from: s + 15, to: s + len - 15, limit: 50, cam: Math.round(s + len * 0.55) }); add(len, 'asphalt'); }
  }
  add(TRACK_LEN + 300 - s, 'asphalt');
  // гололёд там, где на трассе снег: одно пятно на асфальте вне посёлков
  for (let tries = 0; tries < 20; tries++) { const a = Math.round(R(300, TRACK_LEN - 120)); if (seasonAt(a) < 2.2 || seasonAt(a + 50) < 2.2) continue; const seg = layout.find(q => a >= q[0] && a + 50 < q[1] && q[2] === 'asphalt');
    if (!seg || settl.some(st => a + 50 > st.from - 30 && a < st.to + 30)) continue;
    const i = layout.indexOf(seg); layout.splice(i, 1, [seg[0], a, 'asphalt'], [a, a + 50, 'ice'], [a + 50, seg[1], 'asphalt']); break; }
  // канистры примерно каждые 600 м, не в броде и не на трамплине
  // канистры через 600–650 м от предыдущей (FR-32); у брода и трамплина сдвигаем дальше, следующая считается от сдвинутой
  const cans = []; for (let cs = 600; cs < TRACK_LEN - 150; cs = cans[cans.length - 1][0] + R(600, 650)) {
    let p = Math.round(cs); while (fords.some(f => p > f.from - 40 && p < f.to + 40) || jumps.some(j => p > j.at - 20 && p < j.at + j.len + 20)) p += 30;
    const wide = layout.some(q => p >= q[0] && p < q[1] && (q[2] === 'asphalt' || q[2] === 'ice'));
    cans.push([p, pick(wide ? [1.75, -1.75, 5.2, -5.2] : [1.75, -1.75])]); }
  LAYOUT = layout; FORDS = fords; ZONES = zones; CANS = cans;
  TRACK = { seed, hill: [R(2.2, 3.8), R(70, 110), R(0, 6), R(0.8, 1.6), R(25, 40), R(0, 6), R(0.1, 0.22), R(9, 14), R(0, 6)],   // короткие волны ниже: на 100 км/ч гребень не больше 0,5g, сверху холмов не видно и подпрыгивание казалось случайным
    curve: [R(10, 20), R(120, 190), R(0, 6), R(4, 9), R(45, 75), R(0, 6)], jumps, settlements: settl, objects: [], noiseOff: R(0, 500) };
  if (typeof buildObjects === 'function') TRACK.objects = buildObjects(r);
  if (typeof buildDecor === 'function') TRACK.decor = buildDecor(seed);   // свой генератор: остальная раскладка от декора не меняется
  return TRACK;
}
const settlementAt = (s, m = 0) => TRACK.settlements.find(st => s > st.from - m && s < st.to + m);
// выбор трассы: новая каждый раз или одна и та же
const TRACK_PREF = { random: store('p3_track_random') !== '0', seed: parseInt(store('p3_track_seed')) || 1001 };
function nextTrackSeed(forceNew) { if (TRACK_PREF.random || forceNew) { TRACK_PREF.seed = 1 + Math.floor(Math.random() * 99998); store('p3_track_seed', TRACK_PREF.seed); } return TRACK_PREF.seed; }
