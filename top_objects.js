// ===== Объекты у трассы: деревня, город, пост ДПС. Строятся генератором по зерну трассы =====
const WALLS = ['#c9a46a', '#8fa8b8', '#a8c39a', '#d9c79a', '#b58a5a', '#e0d6c0', '#9db0c8', '#c98f7a'];
const ROOFS = ['#8c2f2a', '#3f6a48', '#5a5f66', '#7a4a2a', '#2f4f7a', '#6e3a52'];
const BLOCK_WALLS = ['#d8d2c4', '#c9c2b2', '#bfc6cc', '#d6c9a8', '#c4b7a6', '#e2ddd0'];
function buildObjects(r) {
  const R = (a, b) => a + r() * (b - a), pick = (arr) => arr[Math.floor(r() * arr.length)], out = [];
  for (const st of TRACK.settlements) {
    for (const side of [-1, 1]) {
      if (st.type === 'village') {
        for (let s = st.from + 18; s < st.to - 14;) {
          const w = R(7, 9.5), l = R(6, 8), half = halfAt(s), gap = R(10, 18);
          if (r() < 0.85) {
            const dc = half + 8 + l / 2 + R(0, 3);
            out.push({ t: 'house', s: s + w / 2, d: side * dc, w, l, h: R(2.8, 3.4), rh: R(1.6, 2.4), wall: pick(WALLS), roof: pick(ROOFS), ridge: r() < 0.6 ? 0 : 1, seed: r() });
            if (r() < 0.6) out.push({ t: 'shed', s: s + w / 2 + R(-2, 2), d: side * (dc + l / 2 + R(3, 5)), w: R(2.5, 3.5), l: R(2.5, 3.5), h: 2.2, rh: 0, wall: '#7a5a3a', roof: '#5a5f66', seed: r() });
            out.push({ t: 'garden', s: s + w / 2, d: side * (dc + l / 2 + R(8, 11)), w: w + R(2, 6), l: R(7, 11), seed: r() });
          }
          out.push({ t: 'fence', s: s + w / 2, d: side * (half + 4.6), w: w + gap * 0.8, seed: r() });
          s += w + gap;
        }
        // фонари на столбах вдоль одной стороны деревни: ночью деревня была чёрной (жалоба 18.12), теперь пятна света на дороге каждые ~55 м
        if (side === 1) for (let s = st.from + 18 + hash(st.from) * 10, k = 0; s < st.to - 10; k++, s += 50 + hash(st.from + k * 7.3) * 12) out.push({ t: 'lamp', s, d: side * (halfAt(s) + 2.0), seed: hash(s), wood: true });   /* свой hash, а не r(): иначе сдвинулась бы вся застройка */
      } else if (st.type === 'town') {
        for (let s = st.from + 22; s < st.to - 20;) {
          const half = halfAt(s), k = r(); let o;
          if (k < 0.5) o = { t: 'block', w: R(30, 46), l: 12, h: 15, floors: 5 };
          else if (k < 0.6) o = { t: 'block', w: R(24, 34), l: 13, h: 26, floors: 9, back: 8 };
          else o = { t: 'shop', w: R(10, 16), l: R(9, 12), h: 4.5, floors: 1, sign: pick(['ПРОДУКТЫ', 'АПТЕКА', 'КАФЕ', 'ХОЗТОВАРЫ', 'ПОЧТА', 'ШИНОМОНТАЖ']) };
          o.s = s + o.w / 2; o.d = side * (half + 3.4 + R(6, 10) + (o.back || 0) + o.l / 2); o.wall = pick(BLOCK_WALLS); o.roof = '#6a6e72'; o.seed = r(); out.push(o);
          out.push({ t: 'yard', s: o.s, d: o.d + side * (o.l / 2 + 6), w: o.w + 6, l: 10 });
          s += o.w + R(8, 16);
        }
        for (let s = st.from + 10; s < st.to - 5; s += 30) out.push({ t: 'lamp', s, d: side * (halfAt(s) + 1.0), seed: r() });
        out.push({ t: 'stop', s: R(st.from + 60, st.to - 60), d: side * (halfAt(st.from + 60) + 2.4), w: 6, l: 2, h: 2.6 });
      } else if (st.type === 'police' && side === 1) {
        const m = (st.from + st.to) / 2, half = halfAt(m);
        out.push({ t: 'booth', s: m + 12, d: half + 8, w: 6, l: 6, h: 6.5, wall: '#e8e8e4', roof: '#5a5f66', seed: r() });
        out.push({ t: 'pcar', s: m - 2, d: half + 3.6 }); out.push({ t: 'pcar', s: m + 24, d: half + 3.6 });
        for (let s = m - 30; s < m + 40; s += 4) out.push({ t: 'cone', s, d: half + 0.6 });
        for (let s = st.from + 10; s < st.to; s += 30) out.push({ t: 'lamp', s, d: half + 1.2, seed: r() });
      }
    }
    if (st.type === 'town') for (const f of [0.3, 0.7]) out.push({ t: 'zebra', s: st.from + (st.to - st.from) * f, d: 0 });
  }
  return out;
}
// край, в который врезаемся: в посёлке — линия заборов и домов
const settlementEdge = (s) => { const st = settlementAt(s, 10); if (!st) return null; return halfAt(s) + (st.type === 'town' ? 9 : st.type === 'police' ? 6 : 4.4); };
const objX = (o) => cx(o.s) + o.d, objYaw = (o) => Math.atan((cx(o.s + 1) - cx(o.s - 1)) / 2);
const objsIn = (sA, sB) => TRACK.objects.filter(o => o.s > sA - 30 && o.s < sB + 30);

// ---------- плоское: заборы, огороды, дворы, тротуары, зебры, тени домов ----------
function drawObjectsFlat(c, W, H, ppm, s0, carSY, camX, sA, sB) {
  const SX = (X) => W / 2 + (X - camX) * ppm, SYs = (s) => carSY - (s - s0) * ppm;
  // тротуары в городе: серая полоса с бордюром по обе стороны
  for (const st of TRACK.settlements) { if (st.type !== 'town' || st.to < sA || st.from > sB) continue;
    // контуром вдоль дороги, а не прямоугольниками по строкам (лесенка на изгибах); в начале и конце города тротуар сужается на 8 м,
    // а не обрывается блоком (осмотр кадров 18.12)
    const a = Math.max(sA, st.from), b = Math.min(sB, st.to), ss = []; for (let s = a; s < b; s += 0.8) ss.push(s); ss.push(b); if (ss.length < 2) continue;
    const wK = (s) => sstep((s - st.from) / 8) * sstep((st.to - s) / 8);
    for (const sd of [-1, 1]) { const inn = (s) => cx(s) + sd * (halfAt(s) + 0.3), out = (s) => cx(s) + sd * (halfAt(s) + 0.3 + 3.1 * wK(s));
      c.fillStyle = '#9a9a96'; c.beginPath(); for (const s of ss) c.lineTo(SX(inn(s)), SYs(s)); for (let i = ss.length - 1; i >= 0; i--) c.lineTo(SX(out(ss[i])), SYs(ss[i])); c.closePath(); c.fill();
      c.strokeStyle = '#d8d8d2'; c.lineWidth = 0.15 * ppm; c.beginPath(); for (const s of ss) { if (wK(s) < 0.15) continue; c.lineTo(SX(inn(s) + sd * 0.07), SYs(s)); } c.stroke(); } }
  for (const o of objsIn(sA, sB)) {
    const x = SX(objX(o)), y = SYs(o.s), yaw = objYaw(o);
    c.save(); c.translate(x, y); c.rotate(yaw);
    if (TILT.glGround && (o.t === 'fence' || o.t === 'cone' || o.h)) { c.restore(); continue; }   // в 3D заборы, конусы и тени домов — объёмные
    if (o.t === 'fence') { c.strokeStyle = '#6a4a2a'; c.lineWidth = Math.max(1, 0.12 * ppm); c.beginPath(); c.moveTo(0, -o.w / 2 * ppm); c.lineTo(0, o.w / 2 * ppm); c.stroke();
      c.fillStyle = '#4a3220'; for (let k = -o.w / 2; k <= o.w / 2; k += 2) c.fillRect(-0.12 * ppm, k * ppm, 0.24 * ppm, 0.24 * ppm); }
    else if (o.t === 'garden') { const se = seasonAt(o.s); c.fillStyle = se >= 1.6 ? '#e6ecf0' : '#6a4e30'; c.fillRect(-o.l / 2 * ppm, -o.w / 2 * ppm, o.l * ppm, o.w * ppm);
      c.fillStyle = se >= 1.6 ? 'rgba(160,170,180,.4)' : 'rgba(40,26,12,.45)'; for (let k = -o.l / 2 + 0.6; k < o.l / 2; k += 1.2) c.fillRect(k * ppm, -o.w / 2 * ppm, 0.4 * ppm, o.w * ppm); }
    else if (o.t === 'yard') { c.fillStyle = 'rgba(90,92,96,.75)'; c.fillRect(-o.l / 2 * ppm, -o.w / 2 * ppm, o.l * ppm, o.w * ppm); }
    else if (o.t === 'zebra') { const RH = halfAt(o.s); c.fillStyle = 'rgba(240,240,236,.9)'; for (let k = -RH + 0.4; k < RH - 0.4; k += 1.1) c.fillRect(k * ppm, -1.8 * ppm, 0.55 * ppm, 3.6 * ppm); }
    else if (o.t === 'cone') { c.fillStyle = '#ff6a1a'; c.beginPath(); c.arc(0, 0, 0.22 * ppm, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 0.1 * ppm, 0, 7); c.fill(); }
    else if (o.h) { // тень здания, сдвиг от солнца
      const sh = Math.min(o.h, 12) * 0.35; c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect((-o.l / 2 + sh) * ppm, (-o.w / 2 + sh) * ppm, o.l * ppm, o.w * ppm); }
    c.restore();
  }
}
// ---------- вид 90°: крыши сверху ----------
function drawObjects90(c, W, H, ppm, s0, carSY, camX, sA, sB) {
  const SX = (X) => W / 2 + (X - camX) * ppm, SYs = (s) => carSY - (s - s0) * ppm, night = daylight() < 0.45;
  for (const o of objsIn(sA, sB)) {
    if (!o.h && o.t !== 'lamp' && o.t !== 'pcar') continue;
    const x = SX(objX(o)), y = SYs(o.s); c.save(); c.translate(x, y); c.rotate(objYaw(o));
    if (o.t === 'lamp') { c.fillStyle = '#555'; c.fillRect(-0.1 * ppm, -0.1 * ppm, 0.2 * ppm, 0.2 * ppm); c.fillStyle = night ? '#fff2c0' : '#ccc'; c.beginPath(); c.arc(-Math.sign(o.d) * 1.2 * ppm, 0, 0.25 * ppm, 0, 7); c.fill(); }
    else if (o.t === 'pcar') drawPoliceRoof(c, ppm, false);
    else {
      const L = o.l * ppm, Wd = o.w * ppm, snow = seasonAt(o.s) >= 1.6;
      if (o.rh) { const along = o.ridge === 0; c.fillStyle = shade(o.roof, 1.05); if (along) c.fillRect(-L / 2, -Wd / 2, L / 2, Wd); else c.fillRect(-L / 2, -Wd / 2, L, Wd / 2);
        c.fillStyle = shade(o.roof, 0.75); if (along) c.fillRect(0, -Wd / 2, L / 2, Wd); else c.fillRect(-L / 2, 0, L, Wd / 2);
        if (snow) { c.fillStyle = 'rgba(245,248,250,.85)'; c.fillRect(-L / 2 + 2, -Wd / 2 + 2, L - 4, Wd - 4); }
        c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1; c.beginPath(); if (along) { c.moveTo(0, -Wd / 2); c.lineTo(0, Wd / 2); } else { c.moveTo(-L / 2, 0); c.lineTo(L / 2, 0); } c.stroke(); }
      else { c.fillStyle = snow ? '#eef2f4' : (o.t === 'stop' ? '#3a6aa8' : shade(o.roof || '#6a6e72', 1)); c.fillRect(-L / 2, -Wd / 2, L, Wd); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = Math.max(1, 0.2 * ppm); c.strokeRect(-L / 2, -Wd / 2, L, Wd);
        if (o.t === 'block') { c.fillStyle = 'rgba(60,62,66,.6)'; for (let k = -o.w / 2 + 4; k < o.w / 2 - 2; k += 9) c.fillRect(-1 * ppm, k * ppm, 2 * ppm, 1.4 * ppm); } }
      if (o.t === 'booth') { c.fillStyle = '#1e4fa8'; c.font = '800 ' + 1.2 * ppm + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ДПС', 0, 0); }
    }
    c.restore();
  }
}
// ---------- вид 60°: объёмные дома, окна, фонари ----------
function gableRoof3D(c, X, s, yaw, len, wid, h, rh, col, ridgeAlong, snow) {
  const fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)], ov = 0.35;
  const P = (fx, rx, z) => tiltProj(X + fw[0] * fx + rt[0] * rx, s + fw[1] * fx + rt[1] * rx, z);
  const hl = len / 2 + ov, hw = wid / 2 + ov;
  const faces = ridgeAlong
    ? [[[hl, -hw, h], [-hl, -hw, h], [-hl, 0, h + rh], [hl, 0, h + rh], 1.05], [[hl, hw, h], [-hl, hw, h], [-hl, 0, h + rh], [hl, 0, h + rh], 0.72], [[hl, -hw, h], [hl, hw, h], [hl, 0, h + rh], null, 0.9], [[-hl, -hw, h], [-hl, hw, h], [-hl, 0, h + rh], null, 0.8]]
    : [[[hl, -hw, h], [hl, hw, h], [0, hw, h + rh], [0, -hw, h + rh], 1.0], [[-hl, -hw, h], [-hl, hw, h], [0, hw, h + rh], [0, -hw, h + rh], 0.74], [[hl, -hw, h], [-hl, -hw, h], [0, -hw, h + rh], null, 0.9], [[hl, hw, h], [-hl, hw, h], [0, hw, h + rh], null, 0.82]];
  const list = faces.map(([a, b, cc, d, br]) => { const pts = [a, b, cc, d].filter(Boolean).map(q => P(q[0], q[1], q[2])); const mz = pts.reduce((m, p) => m + (p ? p.zc : 0), 0) / pts.length; return { pts, br, mz }; });
  list.sort((a, b) => b.mz - a.mz);
  for (const f of list) { if (f.pts.some(p => !p)) continue; c.fillStyle = snow ? shade('#eef2f4', f.br) : shade(col, f.br); c.beginPath(); f.pts.forEach(p => c.lineTo(p.x, p.y)); c.closePath(); c.fill(); }
}
function windowsOn(c, pts, faceLen, h, floors, lit, seed) {
  const [a, b, , d] = pts, cols = Math.max(1, Math.floor(faceLen / 3.2)), rows = Math.max(1, floors);
  const at = (u, v) => ({ x: a.x + (b.x - a.x) * u + (d.x - a.x) * v, y: a.y + (b.y - a.y) * u + (d.y - a.y) * v });
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const u0 = (j + 0.25) / cols, u1 = (j + 0.75) / cols, v0 = (i + 0.3) / rows, v1 = (i + 0.75) / rows;
    const p1 = at(u0, v0), p2 = at(u1, v0), p3 = at(u1, v1), p4 = at(u0, v1);
    c.fillStyle = lit && hash(seed * 97 + i * 13 + j) < 0.55 ? '#ffd98a' : 'rgba(40,52,64,.85)';
    c.beginPath(); c.moveTo(p1.x, p1.y); c.lineTo(p2.x, p2.y); c.lineTo(p3.x, p3.y); c.lineTo(p4.x, p4.y); c.closePath(); c.fill();
  }
}
function pushObjects3D(c, objs, sNear, sFar, vis) {
  const night = daylight() < 0.45;
  for (const o of TRACK.objects) {
    if (!(o.h || o.t === 'lamp' || o.t === 'pcar') || o.s < sNear - 20 || o.s > sFar) continue;
    const X = objX(o), yaw = objYaw(o), p = tiltProj(X, o.s, 0); if (!p || !vis(p, (o.h || 8) + o.w)) continue;
    // высокие дома у камеры ниже и полупрозрачные, чтобы не закрывали дорогу и машину
    let hE = o.h, alpha = 1;
    if (o.h > 5) {
      hE = Math.min(o.h, 7.5);   // высота постоянная: раньше дома «росли» по мере удаления и тянулись по экрану длинными плитами
      const tq = tiltProj(X, o.s, hE), rp = tiltProj(cx(o.s), o.s, 0), me = tiltProj(LAT.X, car.x, 0);
      if (tq && rp && Math.abs(tq.x - rp.x) < (halfAt(o.s) + 3) * rp.k) alpha = 0.5;
      if (me && tq && tq.y < me.y && p.y > me.y - 20) alpha = Math.min(alpha, 0.4);
    }
    const oh = o.h, side = Math.abs(X - TCAM.camX) - o.l / 2 > 2;   // дом сбоку от камеры, а не перед объективом: в проверку «объект у камеры» не идёт (центр дома сбоку даёт малую глубину)
    objs.push({ n: o.t, z: p.zc, zk: side ? 99 : p.zc, f: () => { const o2 = hE === oh ? o : Object.assign(Object.create(o), { h: hE, floors: Math.max(1, Math.round((o.floors || 1) * hE / oh)) }); if (alpha < 1) { c.save(); c.globalAlpha = alpha; } draw3dObj(o2); if (alpha < 1) c.restore(); } });
  }
  function draw3dObj(o) { const X = objX(o), yaw = objYaw(o), p = tiltProj(X, o.s, 0); if (!p) return;
    {
      if (o.t === 'lamp') { const top = tiltProj(X, o.s, 7), arm = tiltProj(X - Math.sign(o.d) * 1.4 * Math.cos(yaw), o.s, 7); if (!top || !arm) return;
        c.strokeStyle = '#555a60'; c.lineWidth = Math.max(1, 0.16 * p.k); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(top.x, top.y); c.lineTo(arm.x, arm.y); c.stroke();
        c.fillStyle = night ? '#fff2c0' : '#d0d0d0'; c.beginPath(); c.arc(arm.x, arm.y, Math.max(2, 0.3 * arm.k), 0, 7); c.fill(); return; }
      if (o.t === 'pcar') { drawBox3D(c, X, o.s, 0.3, yaw, 4.8, 1.85, 1.2, '#e8e9e7', (cc) => drawPoliceRoof(cc, 1, false)); return; }
      const snow = seasonAt(o.s) >= 1.6, floors = o.floors || 1;
      drawBox3D(c, X, o.s, 0, yaw, o.w, o.l, o.h, o.wall || '#cfcfcf',
        (cc) => { if (!o.rh) { cc.fillStyle = snow ? '#eef2f4' : (o.t === 'stop' ? 'rgba(80,130,190,.85)' : shade(o.roof || '#6a6e72', 1)); cc.fillRect(-o.l / 2, -o.w / 2, o.l, o.w);
          if (o.t === 'booth') { cc.fillStyle = '#1e4fa8'; cc.font = '800 1.4px system-ui'; cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.fillText('ДПС', 0, 0); } } },
        (name, pts) => {
          const fl = (name === 'front' || name === 'rear') ? o.l : o.w;
          if (o.t === 'block' || o.t === 'house') windowsOn(c, pts, fl, o.h, o.t === 'house' ? 1 : floors, night, o.seed + name.length);
          if (o.t === 'shop' && name !== 'rear') { windowsOn(c, pts, fl, o.h, 1, night, o.seed); if (o.sign && (name === 'left' || name === 'right')) { const [a, b, cc2, d] = pts, mx = (d.x + cc2.x) / 2, my = (d.y + cc2.y) / 2 + (a.y - d.y) * 0.12;
            c.fillStyle = '#1e5a3a'; const tw = Math.hypot(cc2.x - d.x, cc2.y - d.y) * 0.7; c.fillRect(mx - tw / 2, my - 0.5 * p.k, tw, 0.9 * p.k); c.fillStyle = '#fff'; c.font = '700 ' + Math.max(6, 0.6 * p.k) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.sign, mx, my); } }
          if (o.t === 'booth') { const [a, b, cc2, d] = pts; c.fillStyle = 'rgba(80,140,200,.8)'; c.beginPath(); c.moveTo(a.x + (d.x - a.x) * 0.55, a.y + (d.y - a.y) * 0.55); c.lineTo(b.x + (cc2.x - b.x) * 0.55, b.y + (cc2.y - b.y) * 0.55); c.lineTo(b.x + (cc2.x - b.x) * 0.9, b.y + (cc2.y - b.y) * 0.9); c.lineTo(a.x + (d.x - a.x) * 0.9, a.y + (d.y - a.y) * 0.9); c.fill(); }
        });
      if (o.rh) gableRoof3D(c, X, o.s, yaw, o.w, o.l, o.h, o.rh, o.roof, o.ridge === 0, snow);
    }
  }
}
// знаки въезда и выезда из населённого пункта
function settlementSigns() { const out = []; for (const st of TRACK.settlements) { if (st.type === 'police') continue; out.push([st.from - 6, 'town', st.name], [st.to + 6, 'townEnd', st.name]); } return out; }
