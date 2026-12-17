// ===== Мета-игра: сложность, медали, трасса дня, призрак лучшего заезда, достижения, отклик на удары =====
const DIFFS = {
  easy: { name: 'Лёгкая', dmg: 0.6, fuel: 0.6, traffic: 0.7, pol: 0.9, suf: '_e' },
  normal: { name: 'Обычная', dmg: 1, fuel: 0.8, traffic: 1, pol: 1, suf: '' },
  hard: { name: 'Сложная', dmg: 1.3, fuel: 1, traffic: 1.3, pol: 1.07, suf: '_h' },
};
let DIFF = DIFFS[store('p3_diff')] ? store('p3_diff') : 'normal';
Object.assign(DIFFK, DIFFS[DIFF]);
function setDiff(k) { DIFF = k; store('p3_diff', k); Object.assign(DIFFK, DIFFS[k]); }
const recKey = () => 'p3_best_' + VIEW + '_' + TRACK.seed + DIFFS[DIFF].suf;
// эталонное время трассы: едем на пределе зоны (+15 к лимиту), покрытия и бродов, без разгонов
const SURF_CAP = { asphalt: 125, wet: 105, gravel: 80, packed: 70, mud: 45, deep: 32, deepsnow: 38, ice: 55, water: 18 };
function trackPar() {
  if (TRACK.par && TRACK.par.seed === TRACK.seed) return TRACK.par.t;
  let t = 0;
  for (let s = 5; s < TRACK_LEN; s += 10) {
    let v = SURF_CAP[surfaceAt(s)] || 70; const z = ZONES.find(z => s >= z.from && s <= z.to); if (z) v = Math.min(v, z.limit + 15);
    if (nearFord(s, 8)) v = Math.min(v, 18); if (TRACK.jumps.some(J => s > J.at - 30 && s < J.at + 10)) v = Math.min(v, 60);
    t += 10 / (v / 3.6);
  }
  TRACK.par = { seed: TRACK.seed, t }; return t;
}
const medalT = () => { const p = trackPar(); return { gold: Math.ceil(p / 5) * 5, silver: Math.ceil(p * 1.2 / 5) * 5 }; };
const medalOf = (total) => { const m = medalT(); return total <= m.gold ? 'gold' : total <= m.silver ? 'silver' : 'bronze'; };
const MEDAL = { gold: ['🥇', 'Золото'], silver: ['🥈', 'Серебро'], bronze: ['🥉', 'Бронза'] };
// трасса дня: одно зерно на всех на календарный день
function dailySeed(d = new Date()) { const k = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); return 20000 + Math.floor(hash(k * 0.0137) * 70000); }
// призрак: позиция каждые 0,25 с, хранится для рекорда трассы и сложности
const GHOST = { rec: [], acc: 0, best: null, key: '' };
function ghostLoad() { GHOST.key = 'p3_ghost_' + TRACK.seed + DIFFS[DIFF].suf; try { GHOST.best = JSON.parse(store(GHOST.key) || 'null'); } catch (e) { GHOST.best = null; } GHOST.rec = []; GHOST.acc = 0; }
function ghostStep(dt) { if (!GAME.running || GAME.done) return; GHOST.acc += dt; while (GHOST.acc >= 0.25) { GHOST.acc -= 0.25; GHOST.rec.push(Math.round(car.x * 10) / 10, Math.round(LAT.X * 100) / 100); } }
function ghostAt(t) { const g = GHOST.best; if (!g || !g.p) return null; const n = g.p.length / 2, f = t / 0.25, i = Math.floor(f); if (i >= n - 1) return null; const a = f - i;
  const x = g.p[i * 2] + (g.p[i * 2 + 2] - g.p[i * 2]) * a, X = g.p[i * 2 + 1] + (g.p[i * 2 + 3] - g.p[i * 2 + 1]) * a; return { x, X, yaw: Math.atan2(g.p[i * 2 + 3] - g.p[i * 2 + 1], Math.max(0.1, g.p[i * 2 + 2] - g.p[i * 2])) }; }
function ghostDraw(objs, c) {
  const g = GAME.running ? ghostAt(GAME.t) : null; if (!g || Math.abs(g.x - car.x) < 3 && Math.abs(g.X - LAT.X) < 1.5) return; const p = tiltProj(g.X, g.x, 0); if (!p) return;
  objs.push({ z: p.zc, f: () => { const sv = { zones: GAME.zones, dirt: GAME.dirt, lightsF: GAME.lightsF, lightsR: GAME.lightsR, snowRoof: GAME.snowRoof, color: GAME.color };
    Object.assign(GAME, { zones: { front: 0, rear: 0, left: 0, right: 0, roof: 0, under: 0 }, dirt: 0, lightsF: 0, lightsR: 0, snowRoof: 0, color: '#8fd0ff' });
    c.save(); c.globalAlpha = 0.35; try { drawMyCar3D(c, g); } finally { c.restore(); Object.assign(GAME, sv); } } });
}
// статистика заезда и достижения
const ACH = { clean: 'Чистый заезд: без штрафов', nodmg: 'Без царапины', escape: 'Ушёл от погони', gold: 'Золото', hard: 'Финиш на сложной', daily: 'Трасса дня пройдена', ford: 'Брод без глушения' };
function achLoad() { try { return JSON.parse(store('p3_ach') || '{}'); } catch (e) { return {}; } }
function stepMeta(dt) {
  if (!GAME.running) return; const st = GAME.st; st.vmax = Math.max(st.vmax, kmh());
  GAME.shake = Math.max(0, (GAME.shake || 0) - dt * 2.5); GAME.hurt = Math.max(0, (GAME.hurt || 0) - dt * 1.8);
  ghostStep(dt);
  // подсказки в первых трёх заездах
  if (GAME.runs <= 3) { const T = GAME.t, H = (t, s) => { if (T >= t && T - dt < t) say(s, 3); };
    H(1.5, DESK ? 'Газ ↑, тормоз ↓, руль ← →. K — круиз, пробел — ручник, F — полный привод' : 'Справа газ и тормоз, слева руль');
    H(6, 'КК держит разрешённую скорость сам: газ — обгон, тормоз — выключить'); H(11, 'Значки на полосе сверху: камеры, броды, трамплины, канистры'); }
}
// финиш и сход: медаль, разбор заезда, достижения, совет
const LOSE_TIP = { 'Кончился бензин': 'Канистры ⛽ отмечены на полосе сверху. Обороты выше 4000 жгут бак вдвое быстрее, на трассе держи круиз.', 'Машина разбита': 'Перед поворотами и посёлками сбавляй заранее, круиз КК сам держит лимит. Канистра чинит 10% повреждений.', 'Перекрут': 'В грязи и снегу включай 4×4 и не держи газ в пол.' };
function finishMeta() {
  const st = GAME.st, ft = document.getElementById('finTitle'), res = document.getElementById('res'), ach = achLoad(), got = [];
  const statLine = 'Макс. скорость <b>' + Math.round(st.vmax) + ' км/ч</b> · ударов <b>' + st.hits + '</b> · нарушений <b>' + (GAME.viol || 0) + '</b>' + (st.esc ? ' · ушёл от погони <b>' + st.esc + '</b>' : '');
  if (GAME.lost) {
    ft.textContent = 'Сход';
    const tip = Object.keys(LOSE_TIP).find(k => GAME.reason.startsWith(k));
    res.innerHTML = '<div class="why">' + GAME.reason + '</div>' + bar(car.x) + 'До финиша оставалось <b>' + Math.max(0, Math.round(TRACK_LEN - car.x)) + ' м</b> · ' + fmt(GAME.t) + '<br>' + statLine + (tip ? '<div class="tip">' + LOSE_TIP[tip] + '</div>' : '');
    document.getElementById('finish').style.display = 'flex'; return;
  }
  const total = GAME.t + GAME.pen, key = recKey(), best = parseFloat(store(key)) || Infinity, rec = total < best, md = medalOf(total), mt = medalT();
  if (rec) { store(key, total); if (GHOST.rec.length) store(GHOST.key, JSON.stringify({ t: total, p: GHOST.rec })); }
  const want = { clean: GAME.pen === 0, nodmg: GAME.dmg < 0.05, escape: st.esc > 0, gold: md === 'gold', hard: DIFF === 'hard', daily: TRACK.seed === dailySeed(), ford: FORDS.length > 0 && !st.stall };
  for (const k in want) if (want[k] && !ach[k]) { ach[k] = 1; got.push(ACH[k]); }
  store('p3_ach', JSON.stringify(ach));
  ft.textContent = MEDAL[md][0] + ' ' + MEDAL[md][1];
  const delta = isFinite(best) ? (rec ? '<span class="rec">Рекорд! −' + (best - total).toFixed(1) + ' с</span>' : 'Рекорд ' + fmt(best) + ' · +' + (total - best).toFixed(1) + ' с') : '<span class="rec">Первый финиш на этой трассе</span>';
  res.innerHTML = 'Итог <b>' + fmt(total) + '</b>' + (GAME.pen ? ' (езда ' + fmt(GAME.t) + ' + штрафы ' + GAME.pen + ' с)' : '') + '<br>' + delta +
    '<div class="medals">🥇 до ' + fmt(mt.gold) + ' · 🥈 до ' + fmt(mt.silver) + ' · 🥉 любой финиш</div>' + statLine + '<br>Бензин <b>' + Math.round(GAME.fuel) + '%</b> · повреждения <b>' + Math.round(GAME.dmg * 100) + '%</b> · сложность ' + DIFFS[DIFF].name +
    (got.length ? '<div class="ach">' + got.map(a => '★ ' + a).join('<br>') + '</div>' : '') + '<div class="tip">' + (md !== 'gold' ? 'До золота ' + Math.ceil(total - mt.gold) + ' с. ' : '') + (GHOST.rec.length && rec ? 'Призрак этого заезда поедет с тобой в следующий раз.' : GHOST.best ? 'Голубой призрак — твой лучший заезд.' : '') + '</div>';
  document.getElementById('finish').style.display = 'flex';
}
function bar(x) { const p = clamp(x / TRACK_LEN, 0, 1) * 100; return '<div class="pbar"><i style="width:' + p.toFixed(1) + '%"></i></div>'; }
// полоса прогресса со значками: камеры, броды, трамплины, канистры, посёлки, призрак
function drawProgressTop(c, W, u) {
  const h = 1.2 * u, sx = (s) => clamp(s / TRACK_LEN, 0, 1) * W;
  c.fillStyle = 'rgba(12,14,18,.45)'; c.fillRect(0, 0, W, h);
  for (const st of TRACK.settlements) { c.fillStyle = st.type === 'police' ? 'rgba(80,120,255,.35)' : 'rgba(255,255,255,.14)'; c.fillRect(sx(st.from), 0, sx(st.to) - sx(st.from), h); }
  c.fillStyle = 'rgba(255,211,77,.85)'; c.fillRect(0, h - 0.22 * u, sx(car.x), 0.22 * u);
  const ic = (s, t, done) => { c.globalAlpha = done ? 0.35 : 1; HUD.txt(c, t, sx(s), h * 0.45, 0.78 * u, '#fff', 400, 'center'); c.globalAlpha = 1; };
  for (const z of ZONES) ic(z.cam, '📷', car.x > z.cam);
  for (const f of FORDS) ic(f.from, '💧', car.x > f.to);
  for (const J of TRACK.jumps) ic(J.at, '⚠', car.x > J.at);
  for (const can of CANS) if (!GAME.cans[can[0]]) ic(can[0], '⛽', car.x > can[0]);
  ic(TRACK_LEN - 1.2 * u / W * TRACK_LEN, '🏁', false);
  const g = GAME.running ? ghostAt(GAME.t) : null; if (g) { c.fillStyle = '#8fd0ff'; c.beginPath(); c.arc(sx(g.x), h - 0.11 * u, 0.28 * u, 0, 7); c.fill(); }
  c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(sx(car.x), h - 0.11 * u, 0.34 * u, 0, 7); c.fill();
}
// отклик: тряска при ударе, красная виньетка, линии скорости; свой генератор, чтобы не сдвигать случайность игры
let FXS = 7; const fxRnd = () => { FXS = (FXS * 16807) % 2147483647; return FXS / 2147483647; };
const SPEEDL = Array.from({ length: 18 }, () => ({ x: fxRnd(), y: fxRnd(), l: 0.06 + fxRnd() * 0.1 }));
function drawFeedback(c, W, H) {
  const hu = GAME.hurt || 0; if (hu > 0.02) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(255,30,20,0)'); g.addColorStop(1, `rgba(255,30,20,${Math.min(0.55, hu * 0.6)})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  // линии скорости: короткие штрихи с затуханием у самых краёв экрана, едва заметные; сплошные белые столбы выглядели как поломка картинки
  const k = kmh(); if (GAME.running && k > 120) { const a = clamp((k - 120) / 80, 0, 0.22); c.lineWidth = Math.max(1, W / 700); c.lineCap = 'round';
    for (const s of SPEEDL) { s.y += (0.03 + k / 3000); if (s.y > 1.1) { s.y = -0.1; s.x = fxRnd(); } const x = s.x < 0.5 ? s.x * 0.12 * W : W - (1 - s.x) * 0.12 * W, y0 = s.y * H, y1 = y0 + s.l * 0.5 * H;
      const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${a})`); c.strokeStyle = g; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); } }
}
// подключение к игре
{
  const _r3 = render3d;
  render3d = function (c, W, H) { const s = GAME.shake || 0; if (s > 0.02) { const a = s * Math.min(W, H) * 0.025; c.save(); c.translate((fxRnd() - 0.5) * a, (fxRnd() - 0.5) * a); _r3(c, W, H); c.restore(); } else _r3(c, W, H); drawFeedback(c, W, H); };
  const _start = startGame;
  startGame = function () { _start(); GAME.st = { vmax: 0, hits: 0, esc: 0, stall: 0 }; GAME.shake = 0; GAME.hurt = 0; SMOKE3.length = 0; ghostLoad(); updateMetaUI(); GAME.runs = (parseInt(store('p3_runs')) || 0) + 1; store('p3_runs', GAME.runs); };
  const _ad = addDamage;
  addDamage = function (x, why, zone, at) { if (x > 0 && !GAME.done) { GAME.shake = Math.min(1, (GAME.shake || 0) + x * 5); if (x >= 0.02) { GAME.hurt = Math.min(1, (GAME.hurt || 0) + x * 4); GAME.st && GAME.st.hits++; } } return _ad(x, why, zone, at); };
  finishGame = finishMeta;
  GAME.st = { vmax: 0, hits: 0, esc: 0, stall: 0 };
}
function updateMetaUI() {
  const d = document.getElementById('trkDiff'), dy = document.getElementById('trkDaily'), b = document.getElementById('trkBest'); if (!d) return;
  d.textContent = 'Сложность: ' + DIFFS[DIFF].name; dy.textContent = TRACK.seed === dailySeed() ? 'Трасса дня ✓' : 'Трасса дня';
  const best = parseFloat(store(recKey())); const mt = medalT();
  b.innerHTML = isFinite(best) ? 'Рекорд ' + fmt(best) + ' ' + MEDAL[medalOf(best)][0] + ' · 🥇 до ' + fmt(mt.gold) : '🥇 до ' + fmt(mt.gold) + ' · 🥈 до ' + fmt(mt.silver) + ' · 🥉 любой финиш';
}
setTimeout(() => {
  const d = document.getElementById('trkDiff'), dy = document.getElementById('trkDaily'); if (!d) return;
  d.onclick = () => { const ks = Object.keys(DIFFS); setDiff(ks[(ks.indexOf(DIFF) + 1) % ks.length]); updateMetaUI(); };
  dy.onclick = () => { TRACK_PREF.random = false; store('p3_track_random', '0'); TRACK_PREF.seed = dailySeed(); store('p3_track_seed', TRACK_PREF.seed); generateTrack(TRACK_PREF.seed); TRACK.used = false; updateTrackUI(); updateMetaUI(); if (typeof drawPreview === 'function') drawPreview(); };
  const _u = updateTrackUI; updateTrackUI = function () { _u(); updateMetaUI(); };
  updateMetaUI();
}, 0);
