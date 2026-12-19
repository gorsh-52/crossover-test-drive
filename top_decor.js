// ===== Декор у трассы: природное и придорожное, на каждую трассу своя случайная часть набора (решение 19.12.2026) =====
// Виды: стога и рулоны, пастбище с животными, пруд с камышом, овраг и холм с обрывом, валуны, поваленные деревья и пни,
// болото, подсолнух и кукуруза, мост вместо брода, железная дорога (переезд со шлагбаумом или путепровод над дорогой),
// ЛЭП, столбы с проводами и вышка связи, колодцы, колонки и остановки с кармашком, церковь с кладбищем, брошенная техника.
// Генератор свой (от зерна трассы), раскладка дороги, посёлков и деревьев от него не меняется.
// Координаты как у построек: s — метр трассы, d — смещение от оси дороги, w — размер вдоль трассы, l — поперёк, h — высота.
const DECOR_KINDS = ['hay', 'pasture', 'pond', 'ravine', 'rocks', 'logs', 'swamp', 'crop', 'bridge', 'rail', 'power', 'roadside', 'church', 'wreck'];
let BRIDGES = [], DECOR_ONLY = null;   // DECOR_ONLY — заданный набор видов для осмотра кадров и тестов
function buildDecor(seed, only) {
  const r = rngOf(seed * 7919 + 101), R = (a, b) => a + r() * (b - a), pick = (arr) => arr[Math.floor(r() * arr.length)], RI = (a, b) => Math.floor(R(a, b + 1));
  const D = { kinds: [], items: [], solid: [], clear: [], slow: [], decals: [], idx: null };
  BRIDGES = [];
  // 6–8 видов из 14 на трассу; остальные встретятся на других номерах
  const pool = DECOR_KINDS.slice(), n = 6 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) D.kinds.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  if (only) D.kinds = only.slice();   // тесты и осмотр кадров: заданный набор
  const used = [];   // занятые прямоугольники {s0, s1, d0, d1}
  const overlap = (a, b) => a.s0 < b.s1 && b.s0 < a.s1 && a.d0 < b.d1 && b.d0 < a.d1;
  const banned = (s0, s1, m = 0) => s0 < 140 || s1 > TRACK_LEN - 60 || TRACK.settlements.some(st => s1 > st.from - 40 - m && s0 < st.to + 40 + m) || FORDS.some(f => s1 > f.from - 45 && s0 < f.to + 45)
    || TRACK.jumps.some(j => s1 > j.at - 70 && s0 < j.at + j.len + 25) || CANS.some(c => s1 > c[0] - 12 && s0 < c[0] + 12) || ZONES.some(z => s1 > z.cam - 25 && s0 < z.cam + 25) || BRIDGES.some(b => s1 > b.from - 30 && s0 < b.to + 30);
  // занять место; заодно вырубка: от края обочины до дальнего края и с запасом 9 м со стороны камеры — иначе лес у дороги закрывает декор
  const take = (s0, s1, d0, d1, opt = {}) => { const q = { s0, s1, d0: Math.min(d0, d1), d1: Math.max(d0, d1) }; if (!opt.any && banned(s0, s1, opt.m)) return null; if (used.some(u => overlap(u, q))) return null; used.push(q);
    const RH = halfAt((s0 + s1) / 2) + 2.6; if (q.d0 > 0) D.clear.push({ s0: s0 - 9, s1: s1 + 3, d0: Math.min(q.d0, RH), d1: q.d1 + 2 }); else if (q.d1 < 0) D.clear.push({ s0: s0 - 9, s1: s1 + 3, d0: q.d0 - 2, d1: Math.max(q.d1, -RH) });
    return q; };
  const field = (s0, s1, side) => { for (let s = s0; s <= s1; s += 4) if (!fieldZone(s, side)) return false; return true; };
  const forest = (s0, s1, side) => { for (let s = s0; s <= s1; s += 4) if (fieldZone(s, side)) return false; return true; };
  const roadSurf = (s) => { const b = baseSurf(s); return b === 'asphalt' || b === 'ice' ? 'asphalt' : 'gravel'; };
  const add = (o, solid) => { D.items.push(o); if (solid) { o.sol = solid; D.solid.push(o); } return o; };
  const clear = (s0, s1, d0, d1) => D.clear.push({ s0, s1, d0: Math.min(d0, d1), d1: Math.max(d0, d1) });
  const slow = (q) => D.slow.push(Object.assign(q, { d0: Math.min(q.d0, q.d1), d1: Math.max(q.d0, q.d1) }));
  // место: перебор случайных точек трассы с проверкой условия
  const spot = (len, test, tries = 60) => { for (let k = 0; k < tries; k++) { const s = R(160, TRACK_LEN - 80 - len), side = r() < 0.5 ? -1 : 1, q = test(s, side); if (q) return q; } return null; };

  for (const kind of D.kinds) {
    if (kind === 'hay') {   // стога или рулоны в поле, 2–3 группы
      for (let g = 0, G = RI(2, 3); g < G; g++) spot(40, (s, side) => {
        if (!field(s, s + 40, side)) return null; const dA = fieldStart(s, side) + 1.5, dB = dA + R(9, 16); if (!take(s, s + 40, side * dA, side * dB)) return null;
        const rolls = r() < 0.5, cnt = rolls ? RI(6, 12) : RI(3, 6);
        for (let i = 0; i < cnt; i++) { const ss = s + 3 + r() * 34, dd = side * R(dA + 2, dB - 2);
          if (rolls) add({ t: 'roll', s: ss, d: dd, w: 1.5, l: 1.5, h: 1.5, rot: R(0, 3.14), seed: r() }, 'soft');
          else { const rr = R(1.6, 2.3); add({ t: 'stog', s: ss, d: dd, w: rr * 2, l: rr * 2, h: R(3, 4.2), seed: r() }, 'soft'); } }
        return true; });
    }
    else if (kind === 'pasture') {   // огороженный выпас вдоль дороги, коровы, лошади или козы
      spot(80, (s, side) => {
        const len = R(40, 65); if (!field(s, s + len, side)) return null; const dA = fieldStart(s, side) + 1, dB = dA + R(11, 17); if (!take(s - 2, s + len + 2, side * (dA - 1), side * (dB + 1))) return null;
        const pf = (ss, dd, w, l) => add({ t: 'pfence', s: ss, d: dd, w, l, h: 1.3 }, 'soft');
        pf(s + len / 2, side * dA, len, 0.2); pf(s + len / 2, side * dB, len, 0.2); pf(s, side * (dA + dB) / 2, 0.2, dB - dA); pf(s + len, side * (dA + dB) / 2, 0.2, dB - dA);
        const sp = pick(['cow', 'cow', 'horse', 'goat']), cnt = sp === 'goat' ? RI(5, 9) : RI(3, 6);
        if (seasonAt(s) < 1.6) for (let i = 0; i < cnt; i++) { const a = sp === 'cow' ? [2.3, 0.9, 1.4] : sp === 'horse' ? [2.2, 0.7, 1.6] : [1.1, 0.45, 0.75];
          add({ t: 'animal', sp, s: s + 4 + r() * (len - 8), d: side * R(dA + 3, dB - 3), w: a[0], l: a[1], h: a[2], rot: R(-3.1, 3.1), col: sp === 'cow' ? pick(['#3a2a20', '#f0ece4', '#8a5a34']) : sp === 'horse' ? pick(['#5a3a22', '#2a1e16', '#a07850']) : pick(['#efece4', '#d8d0c0']), seed: r() }, 'soft'); }
        D.decals.push({ t: 'graze', s0: s, s1: s + len, d0: side * dA, d1: side * dB });
        return true; });
    }
    else if (kind === 'pond') {   // пруд в поле или на поляне у леса, камыш по берегу
      for (let g = 0, G = RI(1, 2); g < G; g++) spot(40, (s, side) => {
        const ra = R(7, 12), rb = R(4, 7), dc = halfAt(s) + R(4, 7) + rb, sc = s + ra; if (!take(sc - ra - 4, sc + ra + 4, side * (dc - rb - 4), side * (dc + rb + 4))) return null;
        const P = { t: 'pond', s: sc, d: side * dc, ra, rb, seed: r() }; D.decals.push(P); clear(sc - ra - 3, sc + ra + 3, side * (dc - rb - 3), side * (dc + rb + 3));
        slow({ s0: sc - ra * 0.8, s1: sc + ra * 0.8, d0: side * (dc - rb * 0.8), d1: side * (dc + rb * 0.8), k: 3.5, name: 'pond' });
        for (let a = 0; a < 6.28; a += R(0.35, 0.8)) { if (r() < 0.35) continue; add({ t: 'reed', s: sc + Math.sin(a) * ra * 1.02, d: side * dc + Math.cos(a) * rb * 1.02, w: R(1.5, 3), l: R(1, 2), h: R(1.2, 1.9), seed: r() }); }
        return true; });
    }
    else if (kind === 'ravine') {   // овраг от дороги в сторону и холм с каменным обрывом
      spot(30, (s, side) => {
        const w = R(9, 13), d0 = halfAt(s) + 3.5, d1 = d0 + R(25, 40); if (!take(s - 8, s + w + 8, side * d0, side * d1)) return null;
        D.decals.push({ t: 'ravine', s0: s, s1: s + w, d0: side * d0, d1: side * d1, seed: r() }); clear(s - 8, s + w + 8, side * (d0 - 1), side * d1);
        add({ t: 'rim', s: s - 0.6, d: side * (d0 + d1) / 2, w: 0.5, l: d1 - d0, h: 0.4 }, 'soft'); add({ t: 'rim', s: s + w + 0.6, d: side * (d0 + d1) / 2, w: 0.5, l: d1 - d0, h: 0.4 }, 'soft');
        add({ t: 'rim', s: s + w / 2, d: side * (d0 - 0.6), w: w + 1.6, l: 0.5, h: 0.4 }, 'soft');
        return true; });
      spot(30, (s, side) => {
        const w = R(14, 22), l = R(10, 14), dc = halfAt(s) + R(5, 8) + l / 2; if (!take(s - 3, s + w + 3, side * (dc - l / 2 - 3), side * (dc + l / 2 + 3))) return null;
        clear(s - 3, s + w + 3, side * (dc - l / 2 - 3), side * (dc + l / 2 + 3)); add({ t: 'cliff', s: s + w / 2, d: side * dc, w, l, h: R(4, 7), face: -side, seed: r() }, 'hard'); return true; });
    }
    else if (kind === 'rocks') {   // валуны у обочины и груды камней в поле
      for (let g = 0, G = RI(4, 7); g < G; g++) spot(8, (s, side) => {
        const pile = r() < 0.4, dc = pile ? halfAt(s) + R(6, 12) : halfAt(s) + R(4, 6.5); if (!take(s - 3, s + 5, side * (dc - 3), side * (dc + 3))) return null;
        const cnt = pile ? RI(4, 7) : RI(1, 3);
        for (let i = 0; i < cnt; i++) { const rr = pile ? R(0.35, 0.8) : R(0.5, 1.3), ss = s + R(-1.5, 3.5), dd = Math.max(halfAt(ss) + 2.5 + rr, dc + R(-1.6, 1.6)); add({ t: 'rock', s: ss, d: side * dd, w: rr * 2, l: rr * 2, h: rr * 1.4, rot: R(0, 6.3), seed: r() }, 'hard'); }   // обочина 2,2 м свободна (FR-41)
        clear(s - 3, s + 5, side * (dc - 3), side * (dc + 3)); return true; });
    }
    else if (kind === 'logs') {   // поваленные деревья вдоль опушки и пни
      for (let g = 0, G = RI(4, 7); g < G; g++) spot(14, (s, side) => {
        if (!forest(s, s + 12, side)) return null; const len = R(6, 11), rot = R(-0.25, 0.25), dc = Math.max(forestEdge(s, side) + R(-0.5, 2.5), halfAt(s) + 2.6 + 0.4 + Math.abs(Math.sin(rot)) * len / 2); if (!take(s - 2, s + len + 2, side * (dc - 2), side * (dc + 2))) return null;
        add({ t: 'log', s: s + len / 2, d: side * dc, w: len, l: 0.8, h: 0.7, rr: R(0.24, 0.38), rot, seed: r() }, 'hard');
        for (let i = 0, k = RI(1, 3); i < k; i++) add({ t: 'stump', s: s + R(-1, len + 1), d: side * Math.max(halfAt(s) + 2.9, dc + R(-1.5, 2)), w: 0.9, l: 0.9, h: R(0.35, 0.7), seed: r() }, 'hard');
        clear(s - 2, s + len + 2, side * (dc - 1.6), side * (dc + 1.6)); return true; });
    }
    else if (kind === 'swamp') {   // болото: кочки, сухие деревья, вода между кочками
      spot(70, (s, side) => {
        const len = R(40, 65); if (!forest(s, s + len, side)) return null; const dA = halfAt(s) + R(3, 4.5), dB = dA + R(12, 20); if (!take(s, s + len, side * dA, side * dB)) return null;
        D.decals.push({ t: 'swamp', s0: s, s1: s + len, d0: side * dA, d1: side * dB, seed: r() }); clear(s, s + len, side * dA, side * dB);
        slow({ s0: s + 2, s1: s + len - 2, d0: side * (dA + 1), d1: side * (dB - 1), k: 2.5, name: 'swamp' });
        for (let i = 0, k = RI(14, 24); i < k; i++) add({ t: 'hummock', s: s + R(2, len - 2), d: side * R(dA + 1, dB - 1), w: R(0.8, 1.6), l: R(0.8, 1.6), h: R(0.35, 0.7), seed: r() });
        for (let i = 0, k = RI(3, 6); i < k; i++) add({ t: 'deadtree', s: s + R(4, len - 4), d: side * R(dA + 3, dB - 2), w: 0.5, l: 0.5, h: R(5, 9), rot: R(0, 6.3), seed: r() }, 'hard');
        return true; });
    }
    else if (kind === 'crop') {   // поле подсолнуха или кукурузы вместо пахоты
      for (let g = 0, G = RI(1, 2); g < G; g++) spot(90, (s, side) => {
        const len = R(70, 140); if (!field(s, s + len, side) || !cropStage(s) || cropStage(s) !== cropStage(s + len)) return null; const q = take(s, s + len, side * (fieldStart(s, side) + 1), side * (fieldStart(s, side) + 46)); if (!q) return null;
        const type = r() < 0.5 ? 'sunflower' : 'corn'; D.decals.push({ t: 'crop', type, s0: s, s1: s + len, side, seed: r() });
        slow({ s0: s, s1: s + len, d0: side * (fieldStart(s, side) + 2), d1: side * 70, k: type === 'corn' ? 2.2 : 1.6, name: type, crop: true });
        return true; });
    }
    else if (kind === 'bridge') {   // мост над речкой вместо брода: вода остаётся, машина едет поверху
      const cand = FORDS.filter(() => r() < 0.75); if (!cand.length && FORDS.length) cand.push(FORDS[0]);
      for (const f of cand) { const road = roadSurf(f.from - 2); BRIDGES.push({ from: f.from, to: f.to, road, seed: r() }); clear(f.from - 6, f.to + 6, -200, 200); }
      if (cand.length) { FORDS = FORDS.filter(f => !cand.includes(f)); LAYOUT = LAYOUT.map(q => q[2] === 'water' && BRIDGES.some(b => Math.abs(b.from - q[0]) < 0.5) ? [q[0], q[1], roadSurf(q[0] - 2)] : q.slice());
        const L2 = []; for (const q of LAYOUT) { const p = L2[L2.length - 1]; if (p && p[2] === q[2] && Math.abs(p[1] - q[0]) < 0.01) p[1] = q[1]; else L2.push(q); } LAYOUT = L2;
        for (const b of BRIDGES) used.push({ s0: b.from - 30, s1: b.to + 30, d0: -300, d1: 300 }); }
    }
    else if (kind === 'rail') {   // железная дорога поперёк трассы: переезд со шлагбаумами или путепровод над дорогой
      spot(30, (s) => {
        if (!take(s - 14, s + 14, -160, 160)) return null; const over = r() < 0.5, rs = s;
        D.decals.push({ t: 'rail', s: rs, over, seed: r() }); clear(rs - 7, rs + 7, -170, 170);
        if (over) { const H = 5.6; add({ t: 'overpass', s: rs, d: 0, w: 7, l: (halfAt(rs) + 5) * 2, h: H, seed: r() });
          for (const sd of [-1, 1]) { add({ t: 'pier', s: rs, d: sd * (halfAt(rs) + 3.5), w: 5, l: 1.4, h: H, seed: r() }, 'hard');
            add({ t: 'embank', s: rs, d: sd * (halfAt(rs) + 4.2 + 70), w: 12, l: 140, h: H, side: sd, seed: r() }, 'soft'); } }
        else { for (const sd of [-1, 1]) for (const k of [-1, 1]) add({ t: 'barrier', s: rs + k * 6, d: sd * (halfAt(rs) + 1.6), w: 0.4, l: 0.4, h: 1.2, arm: halfAt(rs) * 0.9, side: sd, seed: r() }, 'hard');
          for (const sd of [-1, 1]) add({ t: 'xsign', s: rs + sd * 14, d: sd * (halfAt(rs) + 2.2), w: 0.3, l: 0.3, h: 2.8, seed: r() }, 'hard'); }
        return true; });
    }
    else if (kind === 'power') {   // ЛЭП через дорогу с просекой, деревянные столбы с проводами вдоль дороги, вышка связи
      spot(20, (s) => {
        if (!take(s - 10, s + 10, -230, 230)) return null; const ang = R(-0.35, 0.35); clear(s - 9, s + 9, -230, 230);
        const pyl = []; for (const d of [-190, -120, -50, 12, 80, 150]) { const p = add({ t: 'pylon', s: s + Math.tan(ang) * d, d: d + Math.sign(d) * halfAt(s), w: 4.5, l: 4.5, h: 24, seed: r() }, 'hard'); pyl.push(p); }
        D.items.push({ t: 'wires', pts: pyl, sag: 3, hgt: 21, n: 3, gap: 3.2 }); return true; });
      spot(400, (s, side) => {
        const len = R(260, 420); let ok = true; for (let x = s; x < s + len; x += 20) if (TRACK.settlements.some(st => x > st.from - 30 && x < st.to + 30) || FORDS.some(f => x > f.from - 30 && x < f.to + 30) || BRIDGES.some(f => x > f.from - 20 && x < f.to + 20)) ok = false;
        if (!ok) return null; const poles = [];
        for (let x = s; x < s + len; x += 38) { const p = add({ t: 'wpole', s: x, d: side * (halfAt(x) + 3.4), w: 0.3, l: 0.3, h: 8, seed: r() }, 'hard'); poles.push(p); clear(x - 2, x + 2, side * (halfAt(x) + 1.5), side * (halfAt(x) + 5.5)); }
        D.items.push({ t: 'wires', pts: poles, sag: 0.9, hgt: 7.6, n: 2, gap: 0.6 }); return true; });
      spot(10, (s, side) => { const dc = halfAt(s) + R(7, 12); if (!take(s - 5, s + 5, side * (dc - 5), side * (dc + 5))) return null; clear(s - 5, s + 5, side * (dc - 5), side * (dc + 5));
        add({ t: 'tower', s, d: side * dc, w: 3, l: 3, h: R(30, 38), seed: r() }, 'hard'); return true; });
    }
    else if (kind === 'roadside') {   // колодцы и колонки в деревнях, остановка с навесом и кармашком на асфальте
      for (const st of TRACK.settlements.filter(q => q.type === 'village')) for (let i = 0, k = RI(1, 3); i < k; i++) { const ss = R(st.from + 30, st.to - 30), sd = r() < 0.5 ? -1 : 1;
        add(r() < 0.5 ? { t: 'well', s: ss, d: sd * (halfAt(ss) + 4.4), w: 1.4, l: 1.4, h: 2.4, seed: r() } : { t: 'pump', s: ss, d: sd * (halfAt(ss) + 3.6), w: 0.4, l: 0.4, h: 1.3, seed: r() }, 'hard'); }
      for (let g = 0, G = RI(1, 2); g < G; g++) spot(40, (s, side) => {
        if (roadSurf(s) !== 'asphalt' || roadSurf(s + 36) !== 'asphalt' || !forest(s, s + 36, side) && !field(s, s + 36, side)) return null;
        const RH = halfAt(s + 18); if (!take(s - 4, s + 40, side * RH, side * (RH + 12))) return null;
        D.decals.push({ t: 'pocket', s0: s, s1: s + 36, side }); clear(s - 4, s + 40, side * RH, side * (RH + 11));
        add({ t: 'shelter', s: s + 18, d: side * (RH + 3 + 2.6), w: 4, l: 1.6, h: 2.5, side, seed: r() }, 'hard');
        add({ t: 'busign', s: s + 12, d: side * (RH + 3.4), w: 0.2, l: 0.2, h: 2.6, seed: r() }, 'hard'); return true; });
    }
    else if (kind === 'church') {   // церковь у деревни или в поле, рядом кладбище за оградой
      const vil = TRACK.settlements.filter(q => q.type === 'village'), q = spot(40, (s, side) => {
        if (vil.length && r() < 0.7) { const v = pick(vil); s = r() < 0.5 ? v.from - R(30, 60) : v.to + R(10, 40); }
        const dc = halfAt(s) + R(5, 7) + 4; if (!take(s - 14, s + 30, side * (dc - 10), side * (dc + 12), { m: -40 })) return null;
        clear(s - 14, s + 30, side * (dc - 10), side * (dc + 12));
        add({ t: 'church', s, d: side * dc, w: 10, l: 8, h: 7.5, dome: pick(['#d8b040', '#2f6fb2', '#3d8a4a']), side, seed: r() }, 'hard');
        const cs = s + 14, cw = R(12, 16), cl = 10, cd = dc + 1; add({ t: 'cemetery', s: cs + cw / 2, d: side * cd, w: cw, l: cl, h: 1, seed: r() });
        add({ t: 'pfence', s: cs + cw / 2, d: side * (cd - cl / 2), w: cw, l: 0.15, h: 1, metal: true }, 'soft'); add({ t: 'pfence', s: cs + cw / 2, d: side * (cd + cl / 2), w: cw, l: 0.15, h: 1, metal: true }, 'soft');
        add({ t: 'pfence', s: cs, d: side * cd, w: 0.15, l: cl, h: 1, metal: true }, 'soft'); add({ t: 'pfence', s: cs + cw, d: side * cd, w: 0.15, l: cl, h: 1, metal: true }, 'soft');
        return true; });
    }
    else if (kind === 'wreck') {   // брошенная техника: трактор, ржавый автобус
      for (let g = 0, G = RI(1, 2); g < G; g++) spot(14, (s, side) => {
        const bus = r() < 0.5, w = bus ? 9 : 4, l = bus ? 2.5 : 2.2, rot = R(-0.4, 0.4), dc = halfAt(s) + 2.6 + l / 2 + Math.abs(Math.sin(rot)) * w / 2 + R(0.5, 4); if (!take(s - 3, s + w + 3, side * (dc - 3), side * (dc + 3))) return null;
        clear(s - 3, s + w + 3, side * (dc - 3), side * (dc + 3)); add({ t: bus ? 'rustbus' : 'tractor', s: s + w / 2, d: side * dc, w, l, h: bus ? 2.8 : 2.6, rot, seed: r() }, 'hard'); return true; });
    }
  }
  D.items.sort((a, b) => (a.s ?? 0) - (b.s ?? 0)); D.solid.sort((a, b) => a.s - b.s);
  return D;
}
// вырубка под декор: в этой точке деревьев нет (пруд, болото, просека ЛЭП, полоса железной дороги)
function decorClear(s, d) {
  const D = TRACK.decor; if (!D || !D.clear.length) return false;
  if (!D.idx) { D.idx = new Map(); for (const q of D.clear) for (let b = Math.floor(q.s0 / 50); b <= Math.floor(q.s1 / 50); b++) { if (!D.idx.has(b)) D.idx.set(b, []); D.idx.get(b).push(q); } }
  const L = D.idx.get(Math.floor(s / 50)); if (!L) return false;
  for (const q of L) if (s > q.s0 && s < q.s1 && d > q.d0 && d < q.d1) return true; return false;
}
// где машина вязнет: пруд, болото, кукуруза и подсолнух (кроме зимы: пруд подо льдом, поле убрано)
function decorSlowAt(s, d) {
  const D = TRACK.decor; if (!D) return null; const se = seasonAt(s);
  for (const q of D.slow) { if (s < q.s0 || s > q.s1 || d < q.d0 || d > q.d1) continue; if (q.crop && (!cropStage(s) || cropStage(s) === 'spring')) continue; if (q.name === 'pond' && se >= 1.6) continue; return q; }
  return null;
}
const DECOR_NAME = { pond: 'Пруд: вязнем', swamp: 'Болото: вязнем', corn: 'Кукуруза: продираемся', sunflower: 'Подсолнух: продираемся' };
// посевы стоят летом (зелёные, подсолнух цветёт) и осенью (сухие); с поздней осени до весны поле убрано
const lookHere = (s) => { const [la, lb, fr] = lookAt(s); return fr < 0.5 ? la : lb; };
const cropStage = (s) => { const k = lookHere(s); return k === 4 ? 'summer' : k === 0 ? 'autumn' : k === 5 ? 'spring' : null; };   // весной всходы: низкие ряды без объёма
// ---------- картинка на земле: пруды, болото, овраг, рельсы, кармашек, посевы, вытоптанный выпас ----------
let DECOR_TEX = null;
function decorTextures() {
  if (DECOR_TEX) return DECOR_TEX; const S = 256, T = {};
  const rows = (base, row, dot, dotR, n) => tile(S, base, (x, w) => { for (let i = 0; i < S; i += 16) { x.fillStyle = row; x.fillRect(i + 2, 0, 9, S); }
    if (dot) w((q) => { for (let k = 0; k < n; k++) { const px = Math.floor(hash(k * 3.1) * 16) * 16 + 6.5, py = hash(k * 7.3) * S; q.fillStyle = dot[k % dot.length]; q.beginPath(); q.arc(px, py, dotR * (0.7 + 0.5 * hash(k)), 0, 7); q.fill(); } }); });
  T.sunflower = rows('#4e6a26', '#3a5a1c', ['#f2c21a', '#e8b010', '#f6d040'], 3.2, 520);
  T.sunflowerDry = rows('#5a4a2a', '#4a3a20', ['#2e2416', '#3a2c1a'], 3.0, 520);
  T.corn = rows('#4a7428', '#3c6420', ['#5e8a32', '#2e5418'], 2.2, 700);
  T.cornDry = rows('#b8a060', '#a08a4c', ['#c8b070', '#8a7440'], 2.2, 700);
  T.sprouts = rows('#6a5a3a', '#5e8a30', ['#7aa83a', '#4e7a26'], 1.4, 600);
  T.ballast = tile(S, '#7c7870', (x, w) => { for (let k = 0; k < 2600; k++) { x.fillStyle = ['#8e8a82', '#6a665e', '#a09a90', '#5a5650'][k & 3]; x.fillRect(hash(k * 1.7) * S, hash(k * 2.9) * S, 2 + hash(k) * 3, 2 + hash(k * 5) * 2); } });
  return (DECOR_TEX = T);
}
function drawDecorGround(c, W, H, ppm, s0, carSY, camX, SP, L) {
  const D = TRACK.decor; if (!D) return;
  const sTop = s0 + carSY / ppm + 10, sBot = s0 - (H - carSY) / ppm - 10, SX = (X) => W / 2 + (X - camX) * ppm, SY = (s) => carSY - (s - s0) * ppm, P = (s, d) => [SX(cx(s) + d), SY(s)];
  const poly = (pts) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fill(); };
  const T = decorTextures(), tx = W / 2 - camX * ppm, ty = carSY + s0 * ppm, PT = (img) => pat(c, img, ppm, tx, ty);
  // полоса в координатах трассы: от s0 до s1, поперёк от dA(s) до dB(s)
  const strip = (a, b, dA, dB, ds = 1) => { const pts = []; for (let s = a; s <= b; s += ds) pts.push(P(s, dA(s))); pts.push(P(b, dA(b))); for (let s = b; s >= a; s -= ds) pts.push(P(s, dB(s))); pts.push(P(a, dB(a))); poly(pts); };
  for (const q of D.decals) {
    const a0 = q.s0 ?? (q.s - (q.ra || 8) - 4), a1 = q.s1 ?? (q.s + (q.ra || 8) + 4); if (a1 < sBot || a0 > sTop) continue;
    const snow = seasonAt((a0 + a1) / 2) >= 1.6, sd = q.seed || 0;
    if (q.t === 'graze') { c.fillStyle = snow ? 'rgba(160,170,180,.15)' : 'rgba(126,112,58,.22)'; strip(q.s0, q.s1, () => q.d0, () => q.d1, 4); }
    else if (q.t === 'pond') {
      const ring = (k, e) => { const pts = []; for (let a = 0; a < 6.3; a += 0.12) { const n = 1 + 0.09 * Math.sin(a * 3 + sd * 20) + 0.05 * Math.sin(a * 7 + sd * 9); pts.push(P(q.s + Math.sin(a) * (q.ra * n * k + e), q.d + Math.cos(a) * (q.rb * n * k + e))); } return pts; };
      c.fillStyle = snow ? 'rgba(200,210,214,.9)' : 'rgba(92,80,52,.75)'; poly(ring(1, 1.6));
      c.fillStyle = snow ? '#dbe6ec' : SP.water; poly(ring(1, 0));
      if (!snow) { c.fillStyle = 'rgba(190,215,225,.25)'; poly(ring(1, 0)); c.fillStyle = SP.water; poly(ring(0.82, 0)); if (L < 0.4) { c.fillStyle = 'rgba(0,10,30,.3)'; poly(ring(1, 0)); } }
      else { c.strokeStyle = 'rgba(150,170,184,.6)'; c.lineWidth = Math.max(1, ppm * 0.05); for (let k = 0; k < 7; k++) { const a = hash(k + sd * 31) * 6.3, b = a + 1.5 + hash(k * 3) * 1.5; c.beginPath(); c.moveTo(...P(q.s + Math.sin(a) * q.ra * 0.9, q.d + Math.cos(a) * q.rb * 0.9)); c.lineTo(...P(q.s + Math.sin(b) * q.ra * 0.3, q.d + Math.cos(b) * q.rb * 0.3)); c.stroke(); } }
    }
    else if (q.t === 'swamp') {
      const jag = (s, k) => 1.2 * Math.sin(s / 4.1 + sd * 30 + k) + 0.8 * Math.sin(s / 1.7 + k * 3);
      c.fillStyle = snow ? 'rgba(226,232,236,.95)' : 'rgba(78,74,40,.88)'; strip(q.s0, q.s1, (s) => q.d0 - Math.sign(q.d0) * jag(s, 1), (s) => q.d1 + Math.sign(q.d1) * jag(s, 2), 1.5);
      for (let k = 0; k < 26; k++) { const ss = q.s0 + 3 + hash(k * 1.3 + sd * 50) * (q.s1 - q.s0 - 6), dd = q.d0 + (q.d1 - q.d0) * (0.1 + 0.8 * hash(k * 2.7 + sd * 70)), ra = 1.2 + hash(k * 4.1) * 3, rb = 0.8 + hash(k * 5.3) * 2;
        const pts = []; for (let a = 0; a < 6.3; a += 0.5) pts.push(P(ss + Math.sin(a) * ra, dd + Math.cos(a) * rb)); c.fillStyle = snow ? 'rgba(170,186,196,.7)' : SP.water; poly(pts); if (!snow) { c.fillStyle = 'rgba(40,46,20,.35)'; poly(pts); } }
    }
    else if (q.t === 'ravine') {
      const sg = Math.sign(q.d0), len = Math.abs(q.d1 - q.d0), mid = (q.s0 + q.s1) / 2, hw = (q.s1 - q.s0) / 2;
      const edge = (t, k) => hw * (1 - 0.55 * t * t) * (1 + 0.18 * Math.sin(t * 17 + sd * 40 + k) + 0.1 * Math.sin(t * 41 + k * 2));   // сужается к дальнему концу
      const band = (kw, col) => { const pts = []; for (let t = 0; t <= 1.0001; t += 0.04) pts.push(P(mid - edge(t, 1) * kw, q.d0 + sg * t * len)); for (let t = 1; t >= -0.0001; t -= 0.04) pts.push(P(mid + edge(t, 2) * kw, q.d0 + sg * t * len)); c.fillStyle = col; poly(pts); };
      band(1.35, snow ? 'rgba(230,236,240,.9)' : 'rgba(110,92,58,.9)'); band(1, snow ? 'rgba(186,198,208,.95)' : 'rgba(84,66,40,.95)'); band(0.5, snow ? 'rgba(150,164,176,.95)' : 'rgba(54,42,26,.95)'); band(0.18, snow ? 'rgba(130,146,160,.9)' : 'rgba(40,52,56,.8)');
    }
    else if (q.t === 'rail') {
      const half = 2.4, Xl = camX - W / ppm, Xr = camX + W / ppm, yA = SY(q.s + half), yB = SY(q.s - half);
      if (!q.over) { c.fillStyle = PT(T.ballast); c.fillRect(0, yA, W, yB - yA);
        c.fillStyle = '#4a3a2a'; for (let X = Math.floor(Xl / 0.62) * 0.62; X < Xr; X += 0.62) { const px = SX(X); c.fillRect(px, SY(q.s + 1.3), Math.max(1, 0.24 * ppm), 2.6 * ppm); }
        const RH = halfAt(q.s); c.fillStyle = 'rgba(58,58,58,.92)'; c.fillRect(SX(cx(q.s) - RH), SY(q.s + 1.1), 2 * RH * ppm, 2.2 * ppm);   // настил переезда на дороге
        for (const k of [-0.76, 0.76]) { c.fillStyle = '#5a5048'; c.fillRect(0, SY(q.s + k) - 0.08 * ppm, W, 0.16 * ppm); c.fillStyle = 'rgba(210,214,218,.85)'; c.fillRect(0, SY(q.s + k) - 0.05 * ppm, W, Math.max(1, 0.05 * ppm)); }
        c.fillStyle = 'rgba(240,240,236,.85)'; for (const k of [-3.2, 3.2]) c.fillRect(SX(cx(q.s) - RH), SY(q.s + k) - 0.15 * ppm, 2 * RH * ppm, 0.3 * ppm); }   // стоп-линии
      else { c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, yA - 1.2 * ppm, W, yB - yA + 2.4 * ppm); }   // тень путепровода
    }
    else if (q.t === 'pocket') {
      const sg = q.side, wK = (s) => sstep((s - q.s0) / 9) * sstep((q.s1 - s) / 9);
      c.fillStyle = SP.asphalt; strip(q.s0, q.s1, (s) => sg * (halfAt(s) - 0.1), (s) => sg * (halfAt(s) + 3.2 * wK(s)), 0.8);
      c.fillStyle = 'rgba(240,240,236,.8)'; for (let s = q.s0 + 6; s < q.s1 - 6; s += 3) poly([P(s, sg * (halfAt(s) - 0.25)), P(s + 1.5, sg * (halfAt(s + 1.5) - 0.25)), P(s + 1.5, sg * (halfAt(s + 1.5) - 0.1)), P(s, sg * (halfAt(s) - 0.1))]);
      c.fillStyle = '#b8b8b2'; strip(q.s0 + 8, q.s1 - 8, (s) => sg * (halfAt(s) + 3.2), (s) => sg * (halfAt(s) + 3.45), 1);
    }
    else if (q.t === 'crop') {
      const st = cropStage((q.s0 + q.s1) / 2); if (!st) continue; const sg = q.side, img = st === 'spring' ? T.sprouts : q.type === 'corn' ? (st === 'summer' ? T.corn : T.cornDry) : (st === 'summer' ? T.sunflower : T.sunflowerDry);
      c.fillStyle = PT(img); strip(q.s0, q.s1, (s) => sg * (fieldStart(s, sg) + 1), (s) => sg * Math.min(forestEdge(s, sg) - 4, fieldStart(s, sg) + 80), 2);
    }
  }
}
// ---------- 2D-картинка без WebGL: декор простыми объёмами ----------
const DECOR_COL = { stog: '#c8a650', roll: '#c8aa58', pfence: '#6e5238', animal: '#6a4a30', cliff: '#7a8a50', rock: '#8c8a84', log: '#5a4632', stump: '#6a5238', deadtree: '#7a746a',
  overpass: '#a8a8a2', pier: '#9a9a94', embank: '#7a8a4a', barrier: '#e8e8e4', xsign: '#f0f0ec', pylon: '#8a9096', wpole: '#5a4636', tower: '#c82a1e', well: '#6e5238', pump: '#2a5a8a',
  shelter: '#5a6a7a', busign: '#1e5aa8', church: '#ece8e0', tractor: '#8a4a2a', rustbus: '#7a5a3a' };
function pushDecor2D(c, objs, sNear, sFar, vis) {
  const D = TRACK.decor; if (!D) return;
  for (const o of D.items) { const col = DECOR_COL[o.t]; if (!col || o.s < sNear - 10 || o.s > sFar) continue; const X = cx(o.s) + o.d, p = tiltProj(X, o.s, 0); if (!p || !vis(p, (o.h || 4) + Math.max(o.w, o.l))) continue;
    const yaw = Math.atan((cx(o.s + 1) - cx(o.s - 1)) / 2) + (o.rot || 0), side = Math.abs(X - TCAM.camX) - Math.max(o.l, o.w) / 2 > 2, z0 = o.t === 'overpass' ? o.h : 0, hh = o.t === 'overpass' ? 1 : o.t === 'pylon' || o.t === 'tower' ? Math.min(o.h, 12) : o.h;
    objs.push({ n: o.t, z: p.zc, zk: side ? 99 : p.zc, f: () => drawBox3D(c, X, o.s, z0, yaw, o.w, o.l, hh, o.col || col, () => {}) }); }
}
