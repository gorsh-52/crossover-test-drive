// ===== Модели машин для вида 60° (стиль Б): лоупольные кузова с освещением по граням =====
// Кузов: низ, порог, пояс и плечо — восьмиугольники со скошенными углами; капот и багажник с наклоном;
// кабина — усечённая пирамида со стёклами. Фургоны и автобусы — высокая кабина почти на всю длину, фура — тягач и полуприцеп.
// Смятие: перед и зад короче, бока вдавлены посередине, крыша ниже.
const SUN3 = (() => { const v = [-0.45, 0.32, 0.84], l = Math.hypot(...v); return v.map(a => a / l); })();
const MODELS = {
  crossover: { L: 4.84, W: 1.95, sh: 0.98, top: 1.62, cab: [0.16, 0.68] },
  sedan: { L: 4.6, W: 1.82, sh: 0.9, top: 1.45, cab: [0.24, 0.66] },
  hatch: { L: 4.0, W: 1.76, sh: 0.92, top: 1.5, cab: [0.08, 0.64] },
  suv: { L: 4.8, W: 1.95, sh: 1.02, top: 1.76, cab: [0.1, 0.7] },
  pickup: { L: 5.3, W: 1.95, sh: 1.0, top: 1.8, cab: [0.44, 0.74], bed: true },
  police: { L: 4.8, W: 1.85, sh: 0.92, top: 1.48, cab: [0.24, 0.66] },
  van: { L: 5.2, W: 2.0, sh: 1.0, top: 2.2, cab: [0.02, 0.84], tall: true },
  minibus: { L: 6.2, W: 2.1, sh: 1.0, top: 2.5, cab: [0.02, 0.88], tall: true },
  bus: { L: 12, W: 2.55, sh: 1.0, top: 3.1, cab: [0.01, 0.985], tall: true, bus: true },
};
const litCol = (col, n, k = 1) => { const l = (0.5 + 0.55 * Math.max(0, n[0] * SUN3[0] + n[1] * SUN3[1] + n[2] * SUN3[2])) * k; return shade(col, Math.min(1.25, l)); };
// грани модели в локальных осях: x вправо, y вперёд (нос), z вверх
function buildCarFaces(M, D) {
  const g = (k) => (D && D[k]) || 0, L2 = M.L / 2, W2 = M.W / 2, cF = g('front') * 0.9, cR = g('rear') * 0.7, dl = g('left') * 0.3, dr = g('right') * 0.3, roofDrop = g('roof') * 0.4;
  const yF = L2 - cF, yR = -L2 + cR, faces = [];
  // восьмиугольник с вмятинами на боках (середина борта уходит внутрь)
  const ring = (z, k, ch, slope) => { const w = W2 * k, f = yF * (0.96 + 0.04 * k), r = yR * (0.96 + 0.04 * k);
    const pts = [[-w + ch, r], [w - ch, r], [w, r + ch], [w - dr, (r + f) / 2], [w, f - ch], [w - ch, f], [-w + ch, f], [-w, f - ch], [-w + dl, (r + f) / 2], [-w, r + ch]];
    return pts.map(([x, y]) => [x, y, z - (slope ? (y > 0 ? slope[0] : slope[1]) * (y / L2) ** 2 : 0)]); };
  const band = (A, B, mat) => { for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; faces.push({ p: [A[i], A[j], B[j], B[i]], m: mat }); } };
  const lo = ring(0.3, 0.97, 0.28), sill = ring(0.44, 0.99, 0.3), mid = ring(0.66, 1, 0.3), sh = ring(M.sh, 0.95, 0.36, M.tall ? [0.05, 0.02] : [0.16, 0.07]);
  band(lo, sill, 'trim'); band(sill, mid, 'body'); band(mid, sh, 'body'); faces.push({ p: sh, m: 'top' });
  // кабина
  const y0 = Math.max(yR + 0.1, -L2 + M.cab[0] * M.L), y1 = Math.min(yF - 0.1, -L2 + M.cab[1] * M.L), top = M.top - roofDrop;
  const bw = W2 * 0.9 - Math.max(dl, dr) * 0.3, tw = W2 * (M.tall ? 0.86 : 0.72), fwd = M.tall ? 0.25 : 0.6, back = M.tall ? 0.05 : 0.35;
  const zb = M.sh - (M.tall ? 0.03 : 0.01);
  const B = [[-bw, y0, zb], [bw, y0, zb], [bw, y1, zb], [-bw, y1, zb]], T = [[-tw, y0 + back, top], [tw, y0 + back, top], [tw, y1 - fwd, top], [-tw, y1 - fwd, top]];
  faces.push({ p: [B[3], B[2], T[2], T[3]], m: 'glassF' }); faces.push({ p: [B[1], B[0], T[0], T[1]], m: M.bus ? 'glass' : 'glassB' });
  faces.push({ p: [B[2], B[1], T[1], T[2]], m: M.tall ? 'sideTall' : 'glassS' }); faces.push({ p: [B[0], B[3], T[3], T[0]], m: M.tall ? 'sideTall' : 'glassS' });
  faces.push({ p: T, m: 'roof' });
  if (M.bed) { // кузов пикапа: борта
    const yb = y0 - 0.05, h = M.sh + 0.35; for (const sd of [-1, 1]) faces.push({ p: [[sd * W2 * 0.95, yR + 0.1, M.sh], [sd * W2 * 0.95, yb, M.sh], [sd * W2 * 0.95, yb, h], [sd * W2 * 0.95, yR + 0.1, h]], m: 'body' });
    faces.push({ p: [[-W2 * 0.95, yR + 0.1, M.sh], [W2 * 0.95, yR + 0.1, M.sh], [W2 * 0.95, yR + 0.1, h], [-W2 * 0.95, yR + 0.1, h]], m: 'body' }); }
  return { faces, yF, yR, top };
}
const FACE_CACHE = new Map();
function carFaces(kind, D) { const key = kind + (D ? '|' + [D.front, D.rear, D.left, D.right, D.roof || 0].map(v => Math.round(v * 20)).join(',') : ''); let f = FACE_CACHE.get(key); if (!f) { f = buildCarFaces(MODELS[kind], D); FACE_CACHE.set(key, f); if (FACE_CACHE.size > 400) FACE_CACHE.clear(); } return f; }
// отрисовка модели: X, s — центр на земле, z0 — подъём (прыжок), yaw — курс; opt: цвет, фары, тормоз, полиция, мигалка
function drawCarModel(c, kind, X, s, z0, yaw, col, opt = {}) {
  const M = MODELS[kind], { faces, yF, yR, top } = carFaces(kind, opt.dmg), fw = [Math.sin(yaw), Math.cos(yaw)], rt = [Math.cos(yaw), -Math.sin(yaw)];
  const W3 = (p) => [X + rt[0] * p[0] + fw[0] * p[1], s + rt[1] * p[0] + fw[1] * p[1], p[2] + z0];
  const cam = [TCAM.camX, TCAM.camS, TCAM.h], list = [];
  // колёса: тёмные коробки под кузовом, передние поворачиваются
  for (const [wy, steer] of [[yF - 0.95 * M.L / 4.6, opt.steer || 0], [yR + 1.0 * M.L / 4.6, 0]]) for (const sd of [-1, 1]) {
    const wx = sd * (M.W / 2 - 0.15), q = W3([wx, wy, 0]); drawBox3D(c, q[0], q[1], z0, yaw + steer, M.L > 8 ? 1.0 : 0.7, 0.27, M.L > 8 ? 0.95 : 0.66, '#18191b', (cc) => { cc.fillStyle = '#232427'; cc.fillRect(-0.135, -0.35, 0.27, 0.7); }); }
  for (const f of faces) {
    const w = f.p.map(W3), a = w[0], b = w[1], c2 = w[2];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c2[0] - a[0], c2[1] - a[1], c2[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const nl = Math.hypot(...n) || 1; n = n.map(q => q / nl);
    let cx = 0, cs = 0, cz = 0; for (const p of w) { cx += p[0]; cs += p[1]; cz += p[2]; } cx /= w.length; cs /= w.length; cz /= w.length;
    if (n[0] * (cx - X) + n[1] * (cs - s) + n[2] * (cz - z0 - 0.7) < 0) n = n.map(q => -q);
    const tc = [cam[0] - cx, cam[1] - cs, cam[2] - cz]; if (n[0] * tc[0] + n[1] * tc[1] + n[2] * tc[2] <= 0) continue;
    const pp = w.map(p => tiltProj(p[0], p[1], p[2])); if (pp.some(q => !q)) continue;
    list.push({ pp, n, m: f.m, d: tc[0] * tc[0] + tc[1] * tc[1] + tc[2] * tc[2] });
  }
  list.sort((p, q) => q.d - p.d);
  const dirt = opt.dirt || 0, bodyCol = col;
  for (const f of list) {
    c.beginPath(); f.pp.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath();
    if (f.m.startsWith('glass')) { let y0 = 1e9, y1 = -1e9; for (const q of f.pp) { if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
      const gr = c.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#7f99b2'); gr.addColorStop(0.45, '#1d2731'); gr.addColorStop(1, '#0e1218'); c.fillStyle = gr; c.fill();
      c.strokeStyle = shade(bodyCol, 0.55); c.lineWidth = 1; c.stroke(); continue; }
    if (f.m === 'sideTall') { // высокий борт: кузов, сверху полоса окон
      c.fillStyle = litCol(bodyCol, f.n); c.fill(); const [A, Bq, Cq, Dq] = f.pp, lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      c.fillStyle = '#18202a'; const n2 = M.bus ? 6 : 2;
      for (let i = 0; i < n2; i++) { const t0 = (i + 0.08) / n2, t1 = (i + 0.92) / n2, P1 = lerp(lerp(A, Bq, t0), lerp(Dq, Cq, t0), 0.42), P2 = lerp(lerp(A, Bq, t1), lerp(Dq, Cq, t1), 0.42), P3 = lerp(lerp(A, Bq, t1), lerp(Dq, Cq, t1), 0.88), P4 = lerp(lerp(A, Bq, t0), lerp(Dq, Cq, t0), 0.88);
        c.beginPath(); c.moveTo(P1.x, P1.y); c.lineTo(P2.x, P2.y); c.lineTo(P3.x, P3.y); c.lineTo(P4.x, P4.y); c.closePath(); c.fill(); }
      continue; }
    const k = f.m === 'trim' ? 0.35 : 1;
    c.fillStyle = f.m === 'trim' ? litCol('#2a2b2e', f.n) : litCol(bodyCol, f.n, k * (1 - dirt * 0.25)); c.fill();
    if (f.m === 'top' || f.m === 'roof') { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of f.pp) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      const gr = c.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.12)'); c.fillStyle = gr; c.fill(); }
    if (dirt > 0.05 && f.m !== 'roof') { c.fillStyle = `rgba(80,60,35,${dirt * 0.35})`; c.fill(); }
    c.strokeStyle = 'rgba(0,0,0,.16)'; c.lineWidth = 1; c.stroke();
  }
  // фары, фонари, зеркала
  const lamp = (lx, ly, lz, colL, r) => { const q = tiltProj(...W3([lx, ly, lz])); if (!q) return; c.fillStyle = colL; c.beginPath(); c.ellipse(q.x, q.y, r * q.k, r * q.k * 0.5, 0, 0, 7); c.fill(); };
  const front = [fw[0], fw[1]], toCam = [cam[0] - X, cam[1] - s], seesFront = front[0] * toCam[0] + front[1] * toCam[1] > 0;
  for (const sd of [-1, 1]) {
    if (opt.lightsR !== 0 && !seesFront || opt.alwaysRear) lamp(sd * M.W * 0.33, yR - 0.01, 0.72, opt.lightsR === 1 && sd > 0 ? '#2a1212' : opt.braking ? '#ff2a1a' : '#9e1218', 0.17);
    if (seesFront) lamp(sd * M.W * 0.33, yF + 0.01, 0.7, opt.lightsF === 0 || (opt.lightsF === 1 && sd > 0) ? '#333' : '#f6f2e4', 0.15);
    const m = tiltProj(...W3([sd * (M.W / 2 + 0.09), -M.L / 2 + M.cab[1] * M.L - 0.2, M.sh + 0.12])); if (m) { c.fillStyle = shade(bodyCol, 0.75); c.beginPath(); c.ellipse(m.x, m.y, 0.12 * m.k, 0.07 * m.k, 0, 0, 7); c.fill(); }
  }
  if (opt.police) { const yc = (-M.L / 2 + (M.cab[0] + M.cab[1]) / 2 * M.L), q1 = tiltProj(...W3([-0.28, yc, top + 0.12])), q2 = tiltProj(...W3([0.28, yc, top + 0.12]));
    if (q1 && q2) { c.fillStyle = opt.flash ? '#ff2a2a' : '#7a1414'; c.fillRect(q1.x - 0.25 * q1.k, q1.y - 0.09 * q1.k, 0.46 * q1.k, 0.18 * q1.k); c.fillStyle = opt.flash ? '#103080' : '#2a6aff'; c.fillRect(q2.x - 0.21 * q2.k, q2.y - 0.09 * q2.k, 0.46 * q2.k, 0.18 * q2.k);
      const q3 = tiltProj(...W3([M.W / 2 + 0.005, 0, 0.75])); if (q3) { c.fillStyle = '#1e4fa8'; } } }
  return tiltProj(...W3([0, yF - 0.6, M.sh + 0.1]));
}
// фура: тягач с кабиной и полуприцеп-фургон с рёбрами
function drawTruckModel(c, X, s, yaw, colCab, colBox, opt = {}) {
  const fw = [Math.sin(yaw), Math.cos(yaw)], L = opt.len || 14, cabL = 2.4, gap = 0.3;
  const cabC = L / 2 - cabL / 2, boxC = -L / 2 + (L - cabL - gap) / 2, boxL = L - cabL - gap;
  // колёса фуры
  for (const wy of [cabC - 0.4, -L / 2 + 1.2, -L / 2 + 2.6]) for (const sd of [-1, 1]) { const rt = [Math.cos(yaw), -Math.sin(yaw)], wx = sd * 1.1; drawBox3D(c, X + rt[0] * wx + fw[0] * wy, s + rt[1] * wx + fw[1] * wy, 0, yaw, 1.0, 0.32, 1.0, '#141416', (cc) => { cc.fillStyle = '#202124'; cc.fillRect(-0.16, -0.5, 0.32, 1.0); }); }
  const dB = Math.hypot(X + fw[0] * boxC - TCAM.camX, s + fw[1] * boxC - TCAM.camS), dC = Math.hypot(X + fw[0] * cabC - TCAM.camX, s + fw[1] * cabC - TCAM.camS);
  const parts = [() => drawBox3D(c, X + fw[0] * boxC, s + fw[1] * boxC, 1.0, yaw, boxL, 2.55, 2.8, colBox, (cc) => { cc.fillStyle = shade(colBox, 1.08); cc.fillRect(-1.275, -boxL / 2, 2.55, boxL); cc.strokeStyle = 'rgba(0,0,0,.12)'; cc.lineWidth = 0.04; for (let y = -boxL / 2 + 0.5; y < boxL / 2; y += 0.9) { cc.beginPath(); cc.moveTo(-1.275, y); cc.lineTo(1.275, y); cc.stroke(); } },
    (name, pts) => { const [a, b, cc2, d] = pts; if (name === 'rear') { c.fillStyle = opt.braking ? '#ff2a1a' : '#9e1218'; for (const t of [0.06, 0.82]) c.fillRect(a.x + (b.x - a.x) * t, a.y + (d.y - a.y) * 0.08, (b.x - a.x) * 0.12, Math.max(2, (a.y - d.y) * 0.06)); return; }
      if (name !== 'left' && name !== 'right') return; c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 1; for (let t = 0.04; t < 1; t += 0.05) { c.beginPath(); c.moveTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); c.lineTo(d.x + (cc2.x - d.x) * t, d.y + (cc2.y - d.y) * t); c.stroke(); } }),
  () => drawBox3D(c, X + fw[0] * cabC, s + fw[1] * cabC, 0.55, yaw, cabL, 2.45, 2.55, colCab, (cc) => { cc.fillStyle = shade(colCab, 1.08); cc.fillRect(-1.2, -cabL / 2, 2.4, cabL); },
    (name, pts) => { const [a, b, cc2, d] = pts, lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      if (name === 'front') { const P1 = lerp(a, d, 0.5), P2 = lerp(b, cc2, 0.5), P3 = lerp(b, cc2, 0.92), P4 = lerp(a, d, 0.92), gr = c.createLinearGradient(0, P4.y, 0, P1.y); gr.addColorStop(0, '#8aa4bd'); gr.addColorStop(1, '#131a22'); c.fillStyle = gr; c.beginPath(); c.moveTo(P1.x, P1.y); c.lineTo(P2.x, P2.y); c.lineTo(P3.x, P3.y); c.lineTo(P4.x, P4.y); c.fill();
        c.fillStyle = '#f4f0e2'; for (const t of [0.12, 0.8]) { const q = lerp(lerp(a, b, t), lerp(d, cc2, t), 0.15); c.fillRect(q.x, q.y, (b.x - a.x) * 0.1, Math.max(2, (a.y - d.y) * 0.05)); } }
      if (name === 'left' || name === 'right') { const P1 = lerp(lerp(a, b, 0.55), lerp(d, cc2, 0.55), 0.5), P2 = lerp(lerp(a, b, 0.95), lerp(d, cc2, 0.95), 0.5), P3 = lerp(lerp(a, b, 0.95), lerp(d, cc2, 0.95), 0.9), P4 = lerp(lerp(a, b, 0.55), lerp(d, cc2, 0.55), 0.9); c.fillStyle = '#18202a'; c.beginPath(); c.moveTo(P1.x, P1.y); c.lineTo(P2.x, P2.y); c.lineTo(P3.x, P3.y); c.lineTo(P4.x, P4.y); c.fill(); }
      if (name === 'rear') { c.fillStyle = opt.braking ? '#ff2a1a' : '#9e1218'; } })];
  if (dB > dC) { parts[0](); parts[1](); } else { parts[1](); parts[0](); }
}
