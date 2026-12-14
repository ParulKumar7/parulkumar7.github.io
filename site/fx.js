// Weather layer for the broadsheet: snow, rain, leaves, motes, sparks, confetti, colour puffs, kites, stars.
// Colours come from the theme (--fx1..--fx4) so every edition paints its own weather.
// Pauses with the button, when the tab is hidden, and draws one still frame for reduced-motion visitors.
(function () {
  const H = document.documentElement;
  const cv = document.createElement('canvas');
  cv.className = 'fx'; cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  const btn = document.querySelector('.fxbtn');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MODES = {
    winter: ['snow', 80], christmas: ['snow', 115], newyear: ['confetti', 70],
    summer: ['mote', 55], monsoon: ['rain', 140], autumn: ['leaf', 26],
    diwali: ['ember', 60], holi: ['puff', 0], eid: ['star', 50],
    independence: ['kite', 6], republic: ['kite', 5], pongal: ['kite', 7],
    navratri: ['ember', 30], ganesh: ['ember', 25], onam: ['leaf', 18], rakhi: ['star', 30]
  };
  const LABEL = { snow: 'snow', rain: 'rain', mote: 'sunlight', leaf: 'leaves', ember: 'sparks', confetti: 'confetti', puff: 'colours', kite: 'kites', star: 'stars' };

  // Tunable from the page: amount / speed / size multipliers and where the weather may fall.
  const OPT = window.fxSettings = { amount: 2.1, speed: .5, size: 1.3, mode: 'reading' }; // chosen by Parul, 14 Dec 2026
  let zone = null; // the clear area (viewport coords), eased toward its target as you scroll
  let W = 0, Hh = 0, P = [], puffs = [], kind = null, raf = 0, paused = false, last = 0;
  let flash = 0, nextFlash = 0, nextPuff = 0, col = [];
  const R = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[(Math.random() * a.length) | 0];

  function size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; Hh = innerHeight;
    cv.width = W * d; cv.height = Hh * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  function colours() {
    const cs = getComputedStyle(H);
    col = ['--fx1', '--fx2', '--fx3', '--fx4'].map(v => cs.getPropertyValue(v).trim()).filter(Boolean);
    if (!col.length) col = ['#ffffff'];
  }
  function rgba(hex, a) {
    const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, c => c + c) : h, 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  function make(init) {
    const p = { x: R(0, W), y: init ? R(0, Hh) : R(-60, -8), ph: R(0, 6.28), c: pick(col) };
    switch (kind) {
      case 'snow': p.r = R(1, 4.2); p.vy = .25 + p.r * .28; p.sw = R(.3, 1.1); p.a = .45 + p.r / 9; break;
      case 'rain': p.len = R(12, 26); p.vy = R(11, 17); p.vx = p.vy * .17; p.a = R(.18, .42); break;
      case 'mote': p.y = init ? R(0, Hh) : Hh + 10; p.r = R(.8, 2.4); p.vy = -R(.08, .32); p.vx = R(-.12, .12); break;
      case 'leaf': p.s = R(7, 13); p.vy = R(.45, 1.05); p.rot = R(0, 6.28); p.vr = R(-.03, .03); p.sw = R(.5, 1.4); break;
      case 'ember': p.y = init ? R(Hh * .3, Hh) : Hh + R(0, 30); p.r = R(.8, 2.3); p.vy = -R(.35, 1.0); p.life = init ? R(0, 400) : 0; p.max = R(380, 700); break;
      case 'confetti': p.w = R(4, 8); p.h = R(2, 4); p.vy = R(.7, 1.6); p.rot = R(0, 6.28); p.vr = R(-.09, .09); p.sw = R(.4, 1.2); break;
      case 'kite': { const m = (W - 1180) / 2; p.x = m > 70 ? (Math.random() < .5 ? R(10, m - 30) : R(W - m + 30, W - 10)) : R(0, W); p.y = m > 70 ? R(60, Hh - 80) : R(10, 70); p.mg = m; } p.s = R(15, 24); p.vx = R(.12, .35) * (Math.random() < .5 ? -1 : 1); p.c2 = pick(col); break;
      case 'star': p.y = R(0, Math.min(340, Hh * .45)); p.r = R(1, 2.6); p.sp = R(.012, .04); break;
    }
    const z = OPT.size;
    if (p.r) p.r *= z; if (p.s) p.s *= z; if (p.len) p.len *= z; if (p.w) { p.w *= z; p.h *= z; }
    return p;
  }

  // Where the weather should NOT fall right now.
  function target() {
    const sheet = document.querySelector('.sheet'); if (!sheet) return null;
    const sr = sheet.getBoundingClientRect();
    if (OPT.mode === 'margins') return { l: sr.left, t: -1e5, r: sr.right, b: 1e5 };
    if (OPT.mode !== 'reading') return null;
    const secs = [...document.querySelectorAll('main > section, footer')];
    const cy = Hh * .45; let best = null, bd = 1e9;
    for (const s of secs) {
      const r = s.getBoundingClientRect();
      const d = r.top <= cy && r.bottom >= cy ? 0 : Math.min(Math.abs(r.top - cy), Math.abs(r.bottom - cy));
      if (d < bd) { bd = d; best = r; }
    }
    if (!best) return null;
    return { l: sr.left, t: best.top - 70, r: sr.right, b: best.bottom + 12 };
  }
  function updateZone(dt) {
    const T = target();
    if (!T) { zone = null; return; }
    if (!zone || !dt) { zone = { ...T }; return; }
    const k = Math.min(1, .14 * dt);
    for (const key of ['l', 't', 'r', 'b']) zone[key] += (T[key] - zone[key]) * k;
  }
  let topFade = 1;
  // 0..1 visibility of a particle at (x, y): fades out over 50px as it enters the clear area.
  function vis(x, y) {
    let m = topFade;
    if (zone) {
      const d = Math.max(zone.l - x, x - zone.r, zone.t - y, y - zone.b);
      if (d < 50) m *= Math.max(0, d) / 50;
    }
    return m;
  }

  function drawSnow(p, dt) {
    p.ph += .012 * dt; p.y += p.vy * dt; p.x += Math.sin(p.ph) * p.sw * .5 * dt;
    if (p.y > Hh + 6) Object.assign(p, make(false));
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283);
    ctx.fillStyle = rgba(p.c, p.a); ctx.fill();
  }
  function drawRain(p, dt) {
    p.y += p.vy * dt; p.x += p.vx * dt;
    if (p.y > Hh + 20) Object.assign(p, make(false), { x: R(-60, W) });
    ctx.strokeStyle = rgba(p.c, p.a); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx / p.vy * p.len, p.y - p.len); ctx.stroke();
  }
  function drawMote(p, dt) {
    p.ph += .02 * dt; p.y += p.vy * dt; p.x += (p.vx + Math.sin(p.ph) * .15) * dt;
    if (p.y < -10) Object.assign(p, make(false));
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283);
    ctx.fillStyle = rgba(p.c, .25 + .3 * (.5 + .5 * Math.sin(p.ph * 1.7))); ctx.fill();
  }
  function drawLeaf(p, dt) {
    p.ph += .02 * dt; p.rot += p.vr * dt; p.y += p.vy * dt; p.x += Math.sin(p.ph) * p.sw * dt;
    if (p.y > Hh + 20) Object.assign(p, make(false));
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, .55 + .45 * Math.abs(Math.sin(p.ph)));
    ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.quadraticCurveTo(p.s * .75, 0, 0, p.s); ctx.quadraticCurveTo(-p.s * .75, 0, 0, -p.s);
    ctx.fillStyle = rgba(p.c, .8); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.lineTo(0, p.s * 1.25); ctx.stroke();
    ctx.restore();
  }
  function drawEmber(p, dt) {
    p.ph += .05 * dt; p.life += dt; p.y += p.vy * dt; p.x += Math.sin(p.ph) * .35 * dt;
    if (p.life > p.max || p.y < -10) Object.assign(p, make(false));
    const a = Math.max(0, 1 - p.life / p.max) * (.6 + .4 * Math.sin(p.ph * 2));
    ctx.shadowBlur = 10; ctx.shadowColor = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fillStyle = rgba(p.c, a); ctx.fill();
    ctx.shadowBlur = 0;
  }
  function drawConfetti(p, dt) {
    p.ph += .03 * dt; p.rot += p.vr * dt; p.y += p.vy * dt; p.x += Math.sin(p.ph) * p.sw * dt;
    if (p.y > Hh + 10) Object.assign(p, make(false));
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.ph * 2));
    ctx.fillStyle = rgba(p.c, .85); ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
  }
  function drawKite(p, dt) {
    p.ph += .02 * dt; p.x += p.vx * dt;
    if (p.mg > 70) { if (p.x > p.mg - 20 && p.x < W - p.mg + 20) p.vx = -p.vx; if (p.x < 10 || p.x > W - 10) p.vx = -p.vx; }
    else { if (p.x < -60) p.x = W + 50; if (p.x > W + 60) p.x = -50; }
    const s = p.s, y = p.y + Math.sin(p.ph) * 9;
    ctx.save(); ctx.translate(p.x, y); ctx.rotate(Math.sin(p.ph * .7) * .16);
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * .72, 0); ctx.lineTo(0, s * 1.1); ctx.lineTo(-s * .72, 0); ctx.closePath();
    ctx.fillStyle = rgba(p.c, .85); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s * 1.1); ctx.lineTo(-s * .72, 0); ctx.closePath();
    ctx.fillStyle = rgba(p.c2, .55); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = .8; ctx.beginPath();
    ctx.moveTo(-s * .72, 0); ctx.lineTo(s * .72, 0); ctx.moveTo(0, -s); ctx.lineTo(0, s * 1.1); ctx.stroke();
    ctx.strokeStyle = rgba(p.c, .7); ctx.beginPath(); ctx.moveTo(0, s * 1.1);
    for (let i = 1; i <= 6; i++) ctx.lineTo(Math.sin(p.ph * 3 + i) * 6, s * 1.1 + i * s * .45);
    ctx.stroke(); ctx.restore();
  }
  function drawStar(p, dt) {
    p.ph += p.sp * dt;
    const a = .25 + .65 * (.5 + .5 * Math.sin(p.ph)), r = p.r * (1.6 + Math.sin(p.ph));
    ctx.strokeStyle = rgba(p.c, a); ctx.lineWidth = .9; ctx.beginPath();
    ctx.moveTo(p.x - r * 2, p.y); ctx.lineTo(p.x + r * 2, p.y); ctx.moveTo(p.x, p.y - r * 2); ctx.lineTo(p.x, p.y + r * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .7, 0, 6.283); ctx.fillStyle = rgba(p.c, a); ctx.fill();
  }
  function drawPuffs(ts, dt) {
    if (ts > nextPuff) {
      nextPuff = ts + R(1400, 2600) / Math.max(.2, OPT.amount);
      puffs.push({ x: R(0, W), y: R(0, Hh), max: R(70, 150), life: 0, end: R(140, 200), c: pick(col) });
    }
    puffs = puffs.filter(f => (f.life += dt) < f.end);
    for (const f of puffs) {
      ctx.globalAlpha = vis(f.x, f.y);
      const k = f.life / f.end, r = f.max * (1 - Math.pow(1 - k, 3));
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, rgba(f.c, .34 * (1 - k))); g.addColorStop(1, rgba(f.c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, 6.283); ctx.fill();
    }
  }
  const DRAW = { snow: drawSnow, rain: drawRain, mote: drawMote, leaf: drawLeaf, ember: drawEmber, confetti: drawConfetti, kite: drawKite, star: drawStar };

  function render(ts, dt) {
    ctx.clearRect(0, 0, W, Hh);
    updateZone(dt);
    topFade = OPT.mode === 'top' ? Math.max(0, Math.min(1, 1 - scrollY / (Hh * .9))) : 1;
    const fdt = dt * OPT.speed;
    if (kind === 'mote') { // summer sun glare from the top right
      const g = ctx.createRadialGradient(W * .92, -60, 0, W * .92, -60, Math.max(W, Hh) * .75);
      g.addColorStop(0, rgba(col[0], .16)); g.addColorStop(1, rgba(col[0], 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
    }
    if (kind === 'puff') drawPuffs(ts, fdt);
    else for (const p of P) { ctx.globalAlpha = vis(p.x, p.y); DRAW[kind](p, fdt); }
    ctx.globalAlpha = 1;
    if (kind === 'rain' && !paused) { // a soft, rare flash of lightning
      if (!nextFlash) nextFlash = ts + R(9000, 16000);
      if (ts > nextFlash) { flash = 1; nextFlash = ts + R(20000, 38000); }
      if (flash > .02) { ctx.fillStyle = `rgba(220,230,255,${.13 * flash})`; ctx.fillRect(0, 0, W, Hh); flash *= Math.pow(.86, dt); }
    }
  }
  function loop(ts) {
    const dt = last ? Math.min(3, (ts - last) / 16.7) : 1; last = ts;
    render(ts, dt);
    raf = requestAnimationFrame(loop);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }
  function start() { if (!raf && kind && !paused && !document.hidden) raf = requestAnimationFrame(loop); }

  window.setFX = function (ed, keep) {
    stop(); P = []; puffs = []; flash = 0; nextFlash = 0;
    const m = MODES[ed]; kind = m ? m[0] : null;
    if (!kind) { cv.style.display = 'none'; if (btn) btn.hidden = true; return; }
    colours(); size(); cv.style.display = 'block';
    const n = Math.round(m[1] * OPT.amount * Math.max(.4, Math.min(1.2, W * Hh / (1440 * 900))));
    for (let i = 0; i < n; i++) P.push(make(true));
    // Reduced-motion visitors get a still frame and can choose to play it.
    paused = keep ? paused : reduce;
    if (btn) { btn.hidden = false; btn.textContent = (paused ? 'Play ' : 'Pause ') + LABEL[kind]; btn.setAttribute('aria-pressed', String(paused)); }
    render(0, 0); start();
  };
  if (btn) btn.addEventListener('click', () => {
    paused = !paused;
    btn.textContent = (paused ? 'Play ' : 'Pause ') + LABEL[kind];
    btn.setAttribute('aria-pressed', String(paused));
    paused ? stop() : start();
  });
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  addEventListener('resize', () => { size(); if (reduce || paused) render(0, 0); });
  window.refreshFXColours = colours;
  window.setFXOption = function (k, v) {
    OPT[k] = v;
    if (k === 'amount' || k === 'size') setFX(H.dataset.edition, true);
    else if (!raf && kind) render(0, 0);
  };
  // When the weather is still (paused), keep the clear area following the reader.
  addEventListener('scroll', () => { if (!raf && kind) render(0, 0); }, { passive: true });
  setFX(H.dataset.edition);
})();
