/* The animated promo: every picture is a pure function of time, so any frame can be drawn on its own and in any order.
 * Runs in a page opened by promo.mjs. Times are in beats of match.ogg (145 BPM). Footage comes from capture.mjs promo;
 * characters, coins and dew are the game's own SVGs. window.PLAN (timeline for the sound mix) is at the end of the file.
 */
(function () {
  'use strict';
  const W = 1920, H = 1080, B = 60 / 145, S = 1.5; // S: game px (1280x720) -> video px
  const INK = '#3b2412', EDGE = '#4a2810', PARCH = '#fff4d6', GOLD = '#ffd85a', LEAF = '#6cc24a', DEEP = '#16361a';
  const FONT = '"SF Pro Rounded","Arial Rounded MT Bold","Nunito","Segoe UI Black","Segoe UI","Trebuchet MS",sans-serif';
  const TAU = Math.PI * 2;

  /* ---- maths */
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const P = (b, a, z) => clamp((b - a) / (z - a));
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const E = {
    out: (k) => 1 - Math.pow(1 - k, 3), in: (k) => k * k * k, io: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
    back: (k) => 1 + 2.9 * Math.pow(k - 1, 3) + 1.9 * Math.pow(k - 1, 2),
    elastic: (k) => (k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -9 * k) * Math.sin((k * 9 - 0.75) * TAU / 3) + 1),
  };
  const pulse = (b) => Math.pow(1 - (b - Math.floor(b)), 3); // 1 on every beat, then decays

  /* ---- drawing surface; scenes always draw into `g` */
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const main = canvas.getContext('2d', { alpha: false });
  let g = main;
  const layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); };
  const LA = layer(), LB = layer(), LT = layer();
  const into = (ctx, fn) => { const o = g; g = ctx; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'; g.clearRect(0, 0, W, H); g.save(); fn(); g.restore(); g = o; return ctx.canvas; };
  const at = (x, y, rot, sx, sy, fn) => { g.save(); g.translate(x, y); if (rot) g.rotate(rot); if (sx !== 1 || sy !== 1) g.scale(sx, sy); fn(); g.restore(); };

  /* ---- images: footage frames and sprites, loaded on demand */
  const cache = new Map(), missing = new Set(), COUNT = window.COUNTS;
  function img(url) { const v = cache.get(url); if (v) { v.used = ++img.n; return v.bmp; } missing.add(url); return null; }
  img.n = 0;
  async function load() {
    await Promise.all([...missing].map(async (url) => {
      const r = await fetch(url); if (!r.ok) throw new Error('missing ' + url);
      let bmp;
      if (/svg$/.test(url)) { // rasterise the vector once, large
        const i = new Image(); i.src = url; await i.decode();
        const k = 640 / Math.max(i.naturalWidth, i.naturalHeight); bmp = document.createElement('canvas');
        bmp.width = Math.round(i.naturalWidth * k); bmp.height = Math.round(i.naturalHeight * k); bmp.getContext('2d').drawImage(i, 0, 0, bmp.width, bmp.height);
      } else bmp = await createImageBitmap(await r.blob());
      cache.set(url, { bmp, used: ++img.n });
    }));
    missing.clear();
    const old = [...cache].filter(([u]) => /jpg$/.test(u)).sort((a, b) => a[1].used - b[1].used);
    while (old.length > 24) { const [u, v] = old.shift(); v.bmp.close && v.bmp.close(); cache.delete(u); }
  }
  /** Footage: clip at `sec`, camera centred on (cx, cy) in game px, zoom z. */
  function clip(id, sec, cx = 640, cy = 360, z = 1) {
    const n = COUNT[id], i = Math.round(clamp(sec * 60, 0, n - 1)), f = img('/work/' + id + '/' + String(i).padStart(4, '0') + '.jpg');
    const w = 1280 / z, h = 720 / z, x = clamp(cx - w / 2, 0, 1280 - w), y = clamp(cy - h / 2, 0, 720 - h);
    if (f) { const q = f.width / 1280; g.drawImage(f, x * q, y * q, w * q, h * q, 0, 0, W, H); }
  }
  /** Sprite standing on (x, y) with height h; squash > 0 flattens it. */
  function sprite(name, x, y, h, { rot = 0, squash = 0, flip = 1, alpha = 1 } = {}) {
    const s = img('/assets/' + name + '.svg'); if (!s) return;
    const w = h * s.width / s.height;
    g.save(); g.globalAlpha *= alpha; at(x, y, rot, flip * (1 + squash * 0.6), 1 - squash, () => g.drawImage(s, -w / 2, -h, w, h)); g.restore();
  }
  function icon(name, x, y, size, rot = 0, sx = 1) { const s = img('/assets/' + name + '.svg'); if (s) at(x, y, rot, sx, 1, () => g.drawImage(s, -size / 2, -size / 2 * s.height / s.width, size, size * s.height / s.width)); }

  /* ---- type */
  const font = (px) => { g.font = '900 ' + px + 'px ' + FONT; };
  function glyphs(text, size) { // "*gold*" words; returns letters with their own x
    font(size); let gold = false, x = 0, word = 0; const out = [], plain = text.replace(/\*/g, '');
    let seen = '';
    for (const c of text) { if (c === '*') { gold = !gold; continue; } if (c === ' ') word++; out.push({ c, gold, x: g.measureText(seen).width, w: g.measureText(c).width, word }); seen += c; }
    x = g.measureText(plain).width; return { list: out, width: x };
  }
  function letter(c, size, fill, stroke = size * 0.2) {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    g.strokeStyle = 'rgba(40,20,6,.55)'; g.lineWidth = stroke; g.strokeText(c, 0, size * 0.1);
    g.strokeStyle = INK; g.strokeText(c, 0, 0); g.fillStyle = fill; g.fillText(c, 0, 0);
  }
  /** Big letters that arrive one by one. mode: slam (from the camera), drop (from above), pop (from nothing). */
  function kinetic(text, x, y, size, b, start, { mode = 'pop', gap = 0.09, len = 0.75, out = 1e9, align = 0.5, fills } = {}) {
    if (b < start || b > out + 0.7) return;
    const { list, width } = glyphs(text, size), x0 = x - width * align;
    // outlines first, so no letter's outline covers its neighbour
    for (const pass of [0, 1]) list.forEach((l, i) => {
      if (l.c === ' ') return;
      const k = P(b, start + i * gap, start + i * gap + len); if (k <= 0) return;
      const o = E.in(P(b, out + i * 0.02, out + i * 0.02 + 0.5)); if (o >= 1) return;
      let dy = 0, sc = 1, rot = 0, al = clamp(k * 5);
      if (mode === 'slam') { sc = lerp(3.4, 1, E.out(clamp(k * 1.7))) + 0.12 * Math.sin(clamp(k * 1.7 - 0.7, 0, 1) * Math.PI); rot = (1 - E.out(k)) * (rnd(i) - 0.5) * 0.7; }
      else if (mode === 'drop') { dy = -(1 - E.back(k)) * 420; rot = (1 - E.elastic(k)) * (rnd(i + 5) - 0.5) * 0.8; }
      else { sc = E.back(k); rot = (1 - E.elastic(k)) * (rnd(i + 9) - 0.5) * 0.9; }
      dy += Math.sin(b * 1.6 + i * 0.6) * size * 0.012 - o * 260; al *= 1 - o;
      g.save(); g.globalAlpha *= al; font(size);
      at(x0 + l.x + l.w / 2, y + dy, rot, sc, sc, () => {
        if (!pass) letter(l.c, size, INK); else { g.textAlign = 'center'; g.fillStyle = fills ? fills[i % fills.length] : l.gold ? GOLD : PARCH; g.fillText(l.c, 0, 0); }
      }); g.restore();
    });
  }
  function round(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function plankBox(w, h, r = 28) {
    g.fillStyle = 'rgba(20,10,2,.35)'; round(-w / 2 + 4, -h / 2 + 18, w - 8, h, r); g.fill();
    g.fillStyle = '#3a1e0a'; round(-w / 2, -h / 2 + 10, w, h, r); g.fill();
    const q = g.createLinearGradient(0, -h / 2, 0, h / 2); q.addColorStop(0, '#c07d40'); q.addColorStop(0.5, '#a5662f'); q.addColorStop(1, '#7d4a20');
    g.fillStyle = q; round(-w / 2, -h / 2, w, h, r); g.fill(); g.strokeStyle = EDGE; g.lineWidth = 7; g.stroke();
    g.strokeStyle = 'rgba(255,214,150,.55)'; g.lineWidth = 4; g.beginPath(); g.moveTo(-w / 2 + r, -h / 2 + 8); g.lineTo(w / 2 - r, -h / 2 + 8); g.stroke();
  }
  /** Caption on a wooden sign that swings down on two ropes, then drops away. */
  function sign(text, x, y, b, start, out, size = 66) {
    if (b < start || b > out + 0.6) return;
    const { list, width } = glyphs(text, size), k = P(b, start, start + 1.3), o = E.in(P(b, out, out + 0.55));
    const w = width + 110, h = size * 1.55, drop = (1 - E.back(clamp(k * 1.5))) * -260 + o * 420;
    const swing = Math.sin(k * 11) * 0.09 * Math.pow(1 - k, 1.6) + o * 0.25;
    at(x, y + drop, swing, 1, 1, () => {
      plankBox(w, h);
      for (const s of [-1, 1]) { g.fillStyle = '#f0c27a'; g.strokeStyle = EDGE; g.lineWidth = 4; g.beginPath(); g.arc(s * (w / 2 - 26), -h / 2 + 24, 8, 0, TAU); g.fill(); g.stroke(); }
      font(size);
      list.forEach((l, i) => { const lk = E.back(P(b, start + 0.35 + i * 0.03, start + 0.8 + i * 0.03)); if (l.c === ' ' || lk <= 0) return;
        at(-width / 2 + l.x + l.w / 2, size * 0.35, 0, lk, lk, () => { g.textAlign = 'center'; g.fillStyle = EDGE; g.fillText(l.c, 0, 5); g.fillStyle = l.gold ? GOLD : PARCH; g.fillText(l.c, 0, 0); }); });
    });
  }

  /* ---- ornaments */
  function leafPath(L, w) { g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(-L * 0.1, -w, L / 2, 0); g.quadraticCurveTo(-L * 0.1, w, -L / 2, 0); g.closePath(); }
  const GREENS = ['#6cc24a', '#4ea533', '#3c8a2c', '#8fdc5c', '#2f7a2a'];
  function leaf(x, y, L, rot, i, lineW = 5) {
    at(x, y, rot, 1, 1, () => { leafPath(L, L * 0.42); g.fillStyle = GREENS[i % 5]; g.fill(); g.strokeStyle = '#1d4a1a'; g.lineWidth = lineW; g.stroke();
      g.beginPath(); g.moveTo(-L * 0.42, 0); g.lineTo(L * 0.36, 0); g.strokeStyle = 'rgba(20,60,20,.55)'; g.lineWidth = lineW * 0.8; g.stroke(); });
  }
  function petal(x, y, L, rot, col) { at(x, y, rot, 1, 1, () => { g.beginPath(); g.ellipse(L / 2, 0, L / 2, L * 0.3, 0, 0, TAU); g.fillStyle = col; g.fill(); g.strokeStyle = 'rgba(120,20,70,.65)'; g.lineWidth = 4; g.stroke(); }); }
  const PINKS = ['#ff8fc4', '#ffb3d9', '#ff6fae', '#ffd1e8'];
  function rays(b, cx, cy, c1, c2, n = 18, speed = 0.05) {
    const q = g.createRadialGradient(cx, cy, 60, cx, cy, 1250); q.addColorStop(0, c1); q.addColorStop(1, c2); g.fillStyle = q; g.fillRect(0, 0, W, H);
    g.save(); g.translate(cx, cy); g.rotate(b * speed); g.fillStyle = 'rgba(255,255,220,.10)';
    for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 1500, i / n * TAU, (i + 0.5) / n * TAU); g.fill(); } g.restore();
  }
  function hill(y, amp, col, ph) { g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 40) g.lineTo(x, y + Math.sin(x / 240 + ph) * amp + Math.sin(x / 97 + ph * 2) * amp * 0.3); g.lineTo(W, H); g.closePath(); g.fillStyle = col; g.fill(); }
  function drift(b, n, seed, alpha = 0.9) { // leaves that float past the camera
    g.save(); g.globalAlpha *= alpha;
    for (let i = 0; i < n; i++) { const s = rnd(seed + i), v = 0.05 + rnd(seed + i + 40) * 0.08, x = ((rnd(seed + i + 80) + b * v) % 1.2) * W * 1.1 - 200, y = ((s + b * v * 0.7) % 1.2) * H * 1.1 - 100;
      leaf(x, y + Math.sin(b * 0.8 + i) * 40, 36 + s * 60, b * (0.3 + s) + i, i, 3); } g.restore();
  }
  function burst(b, start, x, y, n, seed, draw, { life = 2.4, speed = 900, grav = 900, up = 0.4 } = {}) {
    const t = (b - start) * B; if (t < 0 || t > life * B) return;
    for (let i = 0; i < n; i++) { const a = rnd(seed + i) * TAU, v = speed * (0.35 + rnd(seed + i + 50) * 0.75), dx = Math.cos(a) * v, dy = Math.sin(a) * v - speed * up;
      g.save(); g.globalAlpha *= clamp((life * B - t) * 5); draw(x + dx * t, y + dy * t + grav * t * t, i, a + t * (rnd(i + seed) - 0.5) * 14); g.restore(); }
  }
  function shock(b, start, x, y, col = '#ffd85a', size = 900) { const k = P(b, start, start + 1.1); if (k <= 0 || k >= 1) return; g.save(); g.globalAlpha *= 1 - k; g.strokeStyle = col; g.lineWidth = 46 * (1 - k) + 2; g.beginPath(); g.arc(x, y, E.out(k) * size, 0, TAU); g.stroke(); g.restore(); }
  function flash(b, start, a = 0.9, len = 0.6, col = '#fffbe6') { const k = P(b, start, start + len); if (b < start || k >= 1) return; g.save(); g.globalAlpha = a * (1 - k) * (1 - k); g.fillStyle = col; g.fillRect(-200, -200, W + 400, H + 400); g.restore(); }
  function shake(b, start, amp = 26, len = 1.6) { if (b < start || b > start + len) return; const k = Math.pow(1 - (b - start) / len, 2) * amp, q = b * 9; g.translate((rnd(Math.floor(q * 2)) - 0.5) * 2 * k, (rnd(Math.floor(q * 2) + 77) - 0.5) * 2 * k); g.rotate((rnd(Math.floor(q * 2) + 33) - 0.5) * k * 0.0012); }
  function vignette(a, col = '10,20,8') { const q = g.createRadialGradient(W / 2, H / 2, 420, W / 2, H / 2, 1150); q.addColorStop(0, `rgba(${col},0)`); q.addColorStop(1, `rgba(${col},${a})`); g.fillStyle = q; g.fillRect(-100, -100, W + 200, H + 200); }
  function speedLines(b, cx, cy, a) { if (a <= 0) return; g.save(); g.globalAlpha *= a; g.translate(cx, cy); g.fillStyle = '#fffbe6'; const s = Math.floor(b * 12);
    for (let i = 0; i < 44; i++) { const an = rnd(s * 50 + i) * TAU, r = 560 + rnd(s * 50 + i + 9) * 260; g.save(); g.rotate(an); g.beginPath(); g.moveTo(r, 0); g.lineTo(1500, -7 - rnd(i) * 9); g.lineTo(1500, 7 + rnd(i) * 9); g.fill(); g.restore(); } g.restore(); }
  function logo(x, y, size, b, start) {
    font(size); const a = g.measureText('Bloom ').width, w = g.measureText('Bloom Brigade').width, x0 = x - w / 2;
    kinetic('Bloom', x0, y, size, b, start, { mode: 'drop', gap: 0.13, align: 0, len: 1 });
    kinetic('Brigade', x0 + a, y, size, b, start + 0.6, { mode: 'drop', gap: 0.13, align: 0, len: 1, fills: ['#a9ec63'] });
  }
  const CREW = ['def-dewbloom', 'def-pipPod', 'def-stonecap', 'def-emberGourd', 'def-frostThistle', 'def-twinPod', 'def-prismLily', 'def-crystalThorn'];
  function crew(b, start, y, h, x0, x1, list = CREW) {
    list.forEach((n, i) => { const s = start + i * 0.22, k = P(b, s, s + 0.9); if (k <= 0) return;
      const hop = Math.sin(E.out(k) * Math.PI) * 190 * (1 - k * 0.2), land = Math.max(0, 1 - Math.abs(b - s - 0.95) * 5) * 0.22, beat = k >= 1 ? pulse(b + (i % 2) * 0.5) : 0;
      sprite(n, lerp(x0, x1, i / (list.length - 1)), y + (1 - E.out(k)) * 420 - hop - beat * 16, h, { squash: land + beat * 0.05, rot: Math.sin(b * Math.PI + i) * 0.035 }); });
  }

  /* ---- scenes: draw(b) with b in beats; each may be asked for a little before and after its own time */
  const T = { hook: 0, title: 8, plant: 15, lanes: 23, super: 31, trio: 38, w1: 44, w2: 47, w3: 50, up: 54, dark: 62, boss: 65, boss2: 70, cuts: 76, win: 80, cta: 83, end: 94 };
  const BOOM = 3; // the hook's blast lands on this beat (clip second 1.3)
  const slow = (b) => { const t = (b - BOOM) * B; return 1.3 + (t < 0.14 ? t : 0.14 + (t - 0.14) * 0.42); };
  function hook(b) {
    const z = b < BOOM ? lerp(1.35, 1.95, E.in(P(b, 0, BOOM))) : lerp(2.15, 1.5, E.out(P(b, BOOM, 8)));
    g.save(); shake(b, BOOM, 46, 2.2); clip('hook', slow(b), lerp(940, 860, P(b, 3, 8)), 450, z); vignette(0.55); speedLines(b, 1250, 560, 0.5 * (1 - P(b, BOOM + 0.3, 5)) * P(b, 1.4, BOOM)); g.restore();
    const q = g.createLinearGradient(0, 0, 1300, 0); q.addColorStop(0, 'rgba(12,24,8,.72)'); q.addColorStop(1, 'rgba(12,24,8,0)'); g.save(); g.globalAlpha = P(b, 3.6, 4.4); g.fillStyle = q; g.fillRect(0, 0, W, H); g.restore();
    flash(b, BOOM, 0.9, 0.6); shock(b, BOOM, 1290, 690, '#ffb03a', 1300);
    g.save(); shake(b, 5.6, 14, 0.9); at(110, 470, -0.045, 1, 1, () => { kinetic('This garden', 0, 0, 176, b, 3.9, { mode: 'slam', align: 0, gap: 0.075, len: 0.6 }); kinetic('*bites back*', 0, 215, 214, b, 5.1, { mode: 'slam', align: 0, gap: 0.06, len: 0.6 }); }); g.restore();
  }
  function title(b) {
    rays(b, W / 2, 470, '#8fdc5c', '#1f5a24'); hill(800, 26, '#3f9434', 1 + b * 0.02); hill(880, 20, '#2f7a2a', 3 - b * 0.02); drift(b, 16, 11);
    at(W / 2, 470, 0, 1 + pulse(b) * 0.012, 1 + pulse(b) * 0.012, () => logo(0, 0, 238, b, T.title + 0.1));
    crew(b, T.title + 1.4, 985, 250, 210, 1710);
    burst(b, T.title + 1.9, W / 2, 400, 34, 3, (x, y, i, a) => leaf(x, y, 40 + rnd(i) * 40, a, i, 3), { speed: 1300, life: 3 });
    sign('A garden *lane-defense* game', W / 2, 640, b, T.title + 3, 99, 58);
    g.fillStyle = '#23561c'; g.fillRect(0, 982, W, 100); for (let i = 0; i < 60; i++) { g.beginPath(); g.moveTo(i * 33, 984); g.lineTo(i * 33 + 14, 958 - rnd(i) * 16); g.lineTo(i * 33 + 28, 984); g.fill(); }
  }
  function plant(b) { // the lawn arrives lane by lane
    const t = (b - T.plant) * B, done = T.plant + 3.6;
    g.fillStyle = DEEP; g.fillRect(0, 0, W, H);
    if (b >= done) { clip('plant', t, 560, 380, lerp(1, 1.12, E.io(P(b, done, T.lanes)))); }
    else {
      into(LT, () => clip('plant', t)); const c = LT.canvas, strip = (y, h, dx, dy) => g.drawImage(c, 0, y * S, W, h * S, dx, y * S + dy, W, h * S);
      strip(0, 130, 0, (1 - E.back(P(b, T.plant - 0.1, T.plant + 0.9))) * -260);
      for (let r = 0; r < 5; r++) { const s = T.plant + 0.35 + r * 0.5, k = P(b, s, s + 0.95), d = r % 2 ? 1 : -1, x = d * (1 - E.back(k)) * 2100; if (k <= 0) continue;
        strip(130 + r * 114, r === 4 ? 134 : 114, x, 0); const e = 1 - P(b, s + 0.7, s + 1.3); if (e > 0) { g.save(); g.globalAlpha = e * 0.8; g.fillStyle = GOLD; g.fillRect(x, (130 + r * 114) * S - 3, W, 6); g.restore(); } }
    }
    for (let i = 0; i < 16; i++) { const s = 19.2 + i * 0.16, k = P(b, s, s + 1.5); if (k <= 0 || k >= 1) continue; const q = E.io(k), x0 = 400 + rnd(i) * 1300, y0 = 380 + rnd(i + 7) * 560; icon('pickup-dew', lerp(x0, 105, q), lerp(y0, 60, q) - Math.sin(q * Math.PI) * 180, 84 * (1 - q * 0.45), Math.sin(k * 9) * 0.3); }
    sign('*Plant* sprouts', W / 2, 950, b, T.plant + 2, 18.7, 76); sign('Gather *dew*', W / 2, 950, b, 19.2, 22.3, 76);
  }
  function lanes(b) {
    const t = (b - T.lanes) * B, hit = T.lanes + 2.8 / B;
    g.save(); shake(b, hit, 26); clip('lanes', t, lerp(640, 800, E.io(P(b, 27, 31))), 400, lerp(1.02, 1.3, E.io(P(b, 26.8, 31))));
    if (b < 27) for (let r = 0; r < 5; r++) { const s = 23.9 + r * 0.5, k = P(b, s, s + 0.45), o = 1 - P(b, 26.5, 27); if (k <= 0) continue; const y = (130 + r * 114 - 7) * S;
      g.save(); g.globalAlpha = 0.42 * o; const q = g.createLinearGradient(330, 0, 330 + 1350 * k, 0); q.addColorStop(0, 'rgba(255,216,90,.25)'); q.addColorStop(1, 'rgba(255,216,90,1)'); g.fillStyle = q; g.fillRect(330, y, 1350 * E.out(k), 114 * S - 8); g.restore(); }
    vignette(0.35); g.restore();
    for (let n = 1; n <= 5; n++) { const s = 23.9 + (n - 1) * 0.5, e = n < 5 ? s + 0.5 : 26.4; if (b < s || b > e + 0.25) continue; const k = P(b, s, s + 0.4), o = P(b, e, e + 0.25); g.save(); g.globalAlpha = 1 - o; font(560); at(W / 2, 760, 0, lerp(1.7, 1, E.out(k)) + o * 0.5, lerp(1.7, 1, E.out(k)) + o * 0.5, () => letter(String(n), 560, n === 5 ? GOLD : PARCH, 74)); g.restore(); }
    sign('Hold all *five lanes*', W / 2, 960, b, 26.5, 30.2, 76); flash(b, hit, 0.5);
  }
  function superB(b) {
    const t = (b - T.super) * B, pop = T.super + 0.7 / B, x = 690, y = 440;
    g.save(); shake(b, pop, 30); clip('super', t, lerp(640, 560, E.io(P(b, 31, 33))), 320, lerp(1.05, 1.42, E.back(P(b, pop - 0.2, pop + 0.9)))); vignette(0.45, '90,10,50'); g.restore();
    flash(b, pop, 0.8, 0.8, '#ffe3f2'); shock(b, pop, x, y, '#ff8fc4', 1200); shock(b, pop + 0.35, x, y, '#ffd85a', 1000);
    burst(b, pop, x, y, 60, 21, (px, py, i, a) => petal(px, py, 40 + rnd(i) * 46, a, PINKS[i % 4]), { speed: 1500, life: 4.5, grav: 420 });
    const k = E.back(P(b, pop + 0.1, pop + 1.2)), o = P(b, 37.4, 38); // a flower opens behind the words
    if (k > 0) { g.save(); g.globalAlpha = 0.92 * (1 - o); for (let i = 0; i < 12; i++) petal(W / 2 + 190, 800, 330 * k + pulse(b) * 18, i / 12 * TAU + b * 0.11, PINKS[i % 4]); g.restore(); }
    at(W / 2 + 190, 880, -0.03, 1, 1, () => kinetic('Super *Bloom*', 0, 0, 230, b, pop + 0.25, { mode: 'pop', gap: 0.08, out: 37.5 }));
  }
  function panel(i, draw) { const w = W / 3, sk = 120, x = i * w; g.save(); g.beginPath(); g.moveTo(x + sk / 2, -60); g.lineTo(x + w + sk / 2, -60); g.lineTo(x + w - sk / 2, H + 60); g.lineTo(x - sk / 2, H + 60); g.closePath(); g.save(); g.clip(); draw(x, w); g.restore(); g.strokeStyle = PARCH; g.lineWidth = 16; g.stroke(); g.strokeStyle = EDGE; g.lineWidth = 6; g.stroke(); g.restore(); }
  function trio(b) { // three blasts, one per beat
    g.fillStyle = '#23561c'; g.fillRect(0, 0, W, H);
    [['final', 0.8, 40, 930, 420], ['fog', 1.2, 41, 870, 330], ['lanes', 2.8, 42, 1020, 330]].forEach(([id, src, hit, cx, cy], i) => {
      const s = T.trio - 1 + i * 0.35, k = E.back(P(b, s, s + 0.9)), o = E.in(P(b, 43.4 + i * 0.12, 44.2 + i * 0.12)), d = i % 2 ? 1 : -1;
      g.save(); g.translate(0, d * ((1 - k) * 1300 + o * 1300)); shake(b, hit, 34);
      panel(i, (x, w) => { const f = img('/work/' + id + '/' + String(Math.round(clamp((src + (b - hit) * B) * 60, 0, COUNT[id] - 1))).padStart(4, '0') + '.jpg'), z = 1 + 0.14 * E.out(P(b, hit, hit + 0.3)) * (1 - P(b, hit + 0.3, hit + 2));
        if (f) { const q = f.width / 1280, h = 640 / z, ww = h * (w + 130) / H, X = clamp(cx - ww / 2, 0, 1280 - ww), Y = clamp(cy - h / 2, 40, 716 - h); g.drawImage(f, X * q, Y * q, ww * q, h * q, x - 65, 0, w + 130, H); }
        flash(b, hit, 0.85, 0.7, '#ffe9b0'); }); g.restore();
      if (b > hit) at((i + 0.5) * W / 3, 330, (i - 1) * 0.09, 1, 1, () => kinetic('Boom!', 0, 0, 170, b, hit, { mode: 'slam', gap: 0.03, len: 0.5, out: 43.3, fills: [GOLD, '#ffb03a'] }));
    });
    sign('Blast the *whole swarm*', W / 2, 930, b, 40.2, 43.2, 76);
  }
  const WORLDS = [
    ['w1', 'Sunny Garden', 'Stages 1 to 6', 'super', 1.6, 'en-monarch', 'armor-crown', 640, '30,70,20', GOLD],
    ['w2', 'Misty Marsh', 'Stages 7 to 12', 'fog', 0.2, 'en-shielded', null, 600, '20,40,60', '#bfe9ff'],
    ['w3', 'Crystal Canopy', 'Stages 13 to 18', 'crystal', 0.05, 'en-crystalMonarch', 'armor-crystalcrown', 680, '50,20,90', '#d9c2ff'],
  ];
  function world(n) { const [key, name, sub, id, src, foe, crown, cx, tint, col] = WORLDS[n];
    return (b) => { const s = T[key], len = n === 2 ? 4 : 3;
      clip(id, src + (b - s) * B, cx, 380, lerp(1.32, 1.12, E.out(P(b, s - 0.4, s + len))) + (n === 1 ? 0.2 : 0)); vignette(0.7, tint);
      const k = E.back(P(b, s + 0.1, s + 0.9));
      g.save(); g.globalAlpha = 0.86; at(0, 0, 0, 1, 1, () => { g.fillStyle = `rgb(${tint})`; g.beginPath(); const x = lerp(-1400, 0, E.out(P(b, s - 0.1, s + 0.6))); g.moveTo(x, 640); g.lineTo(x + 1180, 640); g.lineTo(x + 1060, 930); g.lineTo(x, 930); g.fill(); g.fillStyle = col; g.beginPath(); g.moveTo(x + 1180, 640); g.lineTo(x + 1204, 640); g.lineTo(x + 1084, 930); g.lineTo(x + 1060, 930); g.fill(); }); g.restore();
      kinetic(name, 90, 800, 148, b, s + 0.25, { mode: 'pop', align: 0, gap: 0.045, len: 0.6, fills: [col] });
      if (b > s + 0.7) { g.save(); g.globalAlpha = P(b, s + 0.7, s + 1.1); font(56); g.textAlign = 'left'; g.fillStyle = PARCH; g.fillText(sub, 98, 890); g.restore(); }
      const fx = 1590, fy = 1090, h = 640 * k; if (foe && k > 0) { const r = Math.sin(b * Math.PI) * 0.025; sprite(foe === 'en-shielded' ? 'en-gloomling' : foe, fx, fy, h, { rot: r }); if (crown) { const c = img('/assets/' + crown + '.svg'); if (c) at(fx, fy, r, 1, 1, () => { const cw = h * 0.5, ch = cw * c.height / c.width; g.drawImage(c, -cw / 2 - h * 0.02, -h * 0.88 - ch * 0.42, cw, ch); }); } }
      if (n === 2) at(1500, 210, 0.06, 1, 1, () => kinetic('*18* stages', 0, 0, 170, b, s + 1.9, { mode: 'slam', gap: 0.05, len: 0.5 }));
      if (n === 0) at(440, 200, -0.05, 1, 1, () => kinetic('*3* worlds', 0, 0, 170, b, s + 0.6, { mode: 'slam', gap: 0.05, len: 0.5 }));
    }; }
  function card(id, sec, [sx, sy, sw, sh], x, y, w, rot, skew, fromFull) { // a menu screen held up as a tilted card
    const n = COUNT[id], f = img('/work/' + id + '/' + String(Math.round(clamp(sec * 60, 0, n - 1))).padStart(4, '0') + '.jpg'); if (!f) return; const q = f.width / 1280, h = w * sh / sw;
    g.save(); g.translate(x, y); g.rotate(rot); g.transform(1, skew, 0, 1, 0, 0); g.fillStyle = 'rgba(10,20,5,.35)'; round(-w / 2 + 22, -h / 2 + 34, w, h, 34); g.fill();
    round(-w / 2, -h / 2, w, h, 34); g.save(); g.clip(); g.drawImage(f, sx * q, sy * q, sw * q, sh * q, -w / 2, -h / 2, w, h); g.restore(); g.lineWidth = 16; g.strokeStyle = EDGE; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#c98d4e'; g.stroke(); g.restore();
  }
  const BUY = [T.up + 0.7 + 0.57 / B, T.up + 0.7 + 1.18 / B];
  function upgrade(b) {
    rays(b, 1250, 520, '#ffe08a', '#b9701f', 16, 0.06); drift(b, 8, 61, 0.7);
    const k = E.back(P(b, T.up - 0.2, T.up + 0.9)), out = E.io(P(b, 58.3, 59.1)), bob = Math.sin(b * 0.9) * 10;
    const hit = Math.max(...BUY.map((s) => (b >= s ? Math.pow(1 - P(b, s, s + 0.8), 2) : 0)));
    if (out < 1) card('upgrade', (b - T.up - 0.7) * B, [44, 208, 840, 500], 1290 + (1 - k) * 1500 - out * 60, 520 + bob - out * 1300, 1180 * (1 + hit * 0.05), 0.05 - out * 0.3, -0.05, 0);
    const k2 = E.back(P(b, 58.5, 59.5)); if (k2 > 0) card('garden', 0, [40, 190, 940, 520], 1290, 520 + bob + (1 - k2) * 1300, 1180, -0.04, 0.045, 0);
    BUY.forEach((s, i) => burst(b, s, i ? 960 : 1560, i ? 560 : 460, 26, 90 + i * 40, (x, y, j, a) => icon('coin', x, y, 70, 0, Math.cos(a * 2)), { speed: 1100, life: 3.2, grav: 1700, up: 0.7 }));
    if (b > 59) for (let i = 0; i < 46; i++) { const s = 59 + rnd(i) * 2.6, y = Math.pow((b - s) * B, 2) * 1500 + (b - s) * 120 - 120; if (b > s && y < H + 100) icon('coin', rnd(i + 200) * W, y, 60 + rnd(i + 9) * 60, 0, Math.cos(b * 3 + i)); }
    kinetic('*Upgrade*', 56, 420, 136, b, T.up + 0.4, { mode: 'drop', align: 0, gap: 0.06, out: 58.2 }); kinetic('every sprout', 58, 545, 84, b, T.up + 1.1, { mode: 'pop', align: 0, gap: 0.04, out: 58.3 });
    kinetic('Grow', 80, 420, 190, b, 58.8, { mode: 'drop', align: 0 }); kinetic('*coins*', 80, 620, 220, b, 59.3, { mode: 'drop', align: 0 });
    ['def-dewbloom', 'def-pipPod', 'def-twinPod'].forEach((n, i) => { const q = E.back(P(b, T.up + 1.2 + i * 0.25, T.up + 2 + i * 0.25)); if (q > 0) sprite(n, 150 + i * 200, 1090 + (1 - q) * 300 - pulse(b + i * 0.33) * 26, 270, { rot: Math.sin(b * Math.PI + i) * 0.04 }); });
  }
  function dark(b) {
    g.fillStyle = '#0b0614'; g.fillRect(0, 0, W, H); const t = b - T.dark, q = g.createRadialGradient(W / 2, 560, 40, W / 2, 560, 900); q.addColorStop(0, `rgba(110,40,170,${0.55 * P(t, 0.4, 2.6)})`); q.addColorStop(1, 'rgba(20,6,40,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H);
    g.save(); g.globalAlpha = 0.5; for (let i = 0; i < 14; i++) { const x = ((rnd(i) + b * 0.03 * (0.5 + rnd(i + 3))) % 1.3) * W - 200; const m = g.createRadialGradient(x, 700 + rnd(i + 5) * 380, 10, x, 700 + rnd(i + 5) * 380, 330); m.addColorStop(0, 'rgba(120,80,170,.28)'); m.addColorStop(1, 'rgba(120,80,170,0)'); g.fillStyle = m; g.fillRect(0, 0, W, H); } g.restore();
    const eye = (x, y, s, open, ph) => { if (open <= 0) return; const bl = Math.abs(Math.sin(b * 0.7 + ph)) < 0.06 ? 0.1 : 1; for (const d of [-1, 1]) at(x + d * s * 1.15, y, d * 0.32, 1, open * bl, () => { g.shadowColor = '#ffcf3a'; g.shadowBlur = s * 0.9; g.fillStyle = '#ffdf5a'; g.beginPath(); g.ellipse(0, 0, s * 0.72, s * 0.5, 0, 0, TAU); g.fill(); g.shadowBlur = 0; g.fillStyle = '#c4281a'; g.beginPath(); g.arc(-s * 0.1, 0, s * 0.2, 0, TAU); g.fill(); }); };
    for (let i = 0; i < 9; i++) eye(180 + i * 195 + rnd(i) * 60, 330 + rnd(i + 3) * 520, 17 + rnd(i + 8) * 16, E.back(P(t, 0.5 + rnd(i + 30) * 1.2, 0.9 + rnd(i + 30) * 1.2)), i);
    eye(W / 2, 520, lerp(60, 118, P(t, 1.3, 3)), E.back(P(t, 1.3, 1.8)), 50);
    g.save(); g.globalAlpha = 1 - P(t, 2.7, 3); kinetic('Then the *boss*…', W / 2, 860, 130, b, T.dark + 0.7, { mode: 'pop', gap: 0.07 }); g.restore();
  }
  function boss(b) {
    const s = T.boss, z = lerp(1.75, 1.12, E.out(P(b, s, s + 1.3))) + 0.1 * P(b, s + 1.3, 70);
    g.save(); shake(b, s, 54, 2.4); clip('boss', 0.3 + (b - s) * B, 640, 375, z); vignette(0.75, '40,6,60'); speedLines(b, W / 2, 560, 0.6 * (1 - P(b, s + 0.2, s + 1.8))); g.restore();
    flash(b, s, 1, 0.9); shock(b, s, W / 2, 540, '#c58bff', 1400); sign('Face the *Mire Monarch*', W / 2, 965, b, s + 1, 69.3, 76);
  }
  function boss2(b) {
    const s = T.boss2, z = lerp(1.7, 1.12, E.out(P(b, s, s + 1.3))) + 0.08 * P(b, s + 1.3, 76);
    g.save(); shake(b, s + 0.2, 44, 2); clip('boss2', 0.62 + (b - s) * B, 640, 375, z); vignette(0.75, '20,20,90'); speedLines(b, W / 2, 560, 0.5 * (1 - P(b, s + 0.3, s + 1.8))); g.restore();
    burst(b, s + 0.2, W / 2, 540, 40, 300, (x, y, i, a) => at(x, y, a, 1, 1, () => { g.beginPath(); g.moveTo(0, -46); g.lineTo(16, 0); g.lineTo(0, 46); g.lineTo(-16, 0); g.closePath(); g.fillStyle = ['#d9c2ff', '#9fd8ff', '#b48cff'][i % 3]; g.fill(); g.strokeStyle = '#3a2a7a'; g.lineWidth = 4; g.stroke(); }), { speed: 1600, life: 3.5, grav: 700 });
    sign('…then *the next one*', W / 2, 965, b, s + 1.2, 75.3, 76);
  }
  const CUTS = [['final', 0.72, 930, 420], ['crystal', 0.74, 900, 380], ['super', 0.66, 520, 320], ['boss2', 1.6, 1080, 560], ['fog', 1.14, 700, 330], ['lanes', 2.74, 1000, 380], ['hook', 1.26, 980, 460], ['hook', 1.5, 980, 460]];
  function cuts(b) { const n = clamp(Math.floor((b - T.cuts) * 2), 0, 7), [id, src, cx, cy] = CUTS[n], s = T.cuts + n / 2; g.save(); shake(b, s, 22, 0.5); at(W / 2, H / 2, (n % 2 ? 1 : -1) * 0.02, 1.06, 1.06, () => { g.translate(-W / 2, -H / 2); clip(id, src + (b - s) * B, cx, cy, lerp(1.9, 1.6, E.out(P(b, s, s + 0.5)))); }); vignette(0.4); g.restore(); if (n % 4 === 0) flash(b, s, 0.35, 0.4); } // at most two gentle flashes a second
  function win(b) {
    clip('win', 0, 640, 360, 1); g.fillStyle = 'rgba(10,25,8,.55)'; g.fillRect(0, 0, W, H); rays(b, W / 2, 500, 'rgba(255,220,110,.55)', 'rgba(40,90,20,.75)', 16, 0.12);
    const k = E.back(P(b, T.win - 0.1, T.win + 0.8)); card('win', 0, [288, 4, 704, 712], W / 2, H / 2 + (1 - k) * 900, 980 * (0.9 + 0.1 * k), (1 - k) * 0.25, 0, 0);
    const C = ['#ffd85a', '#ff8fc4', '#7fd9ff', '#8fdc5c', '#ff9a4a'];
    for (const side of [0, 1]) burst(b, T.win + 0.3, side ? 1800 : 120, 900, 70, 500 + side * 200, (x, y, i, a) => at(x, y, a * 2, 1, Math.cos(a * 3), () => { g.fillStyle = C[i % 5]; g.fillRect(-13, -8, 26, 16); }), { speed: 1900, life: 6, grav: 1100, up: 0.75 });
  }
  const CLICK = 88;
  function cta(b) {
    const s = T.cta; rays(b, W / 2, 420, '#9be25a', '#1c5522', 20, 0.06); hill(850, 22, '#3f9434', 2 + b * 0.02); drift(b, 14, 31);
    at(W / 2, 270, 0, 1 + pulse(b) * 0.014, 1 + pulse(b) * 0.014, () => logo(0, 0, 200, b, s + 0.3));
    sign('Play *free* in your browser', W / 2, 425, b, s + 2, 999, 74);
    const k = E.elastic(P(b, s + 3, s + 4.6)), press = b >= CLICK ? Math.pow(1 - P(b, CLICK, CLICK + 0.7), 2) : 0;
    if (k > 0) at(W / 2, 610, 0, k * (1 + pulse(b) * 0.03 - press * 0.09), k * (1 + pulse(b) * 0.03 - press * 0.09), () => {
      const w = 1130, h = 158; g.fillStyle = 'rgba(255,216,90,' + (0.35 + pulse(b) * 0.5) + ')'; round(-w / 2 - 16, -h / 2 - 16, w + 32, h + 42, 50); g.fill(); g.fillStyle = '#23561c'; round(-w / 2, -h / 2 + 14, w, h, 38); g.fill();
      const q = g.createLinearGradient(0, -h / 2, 0, h / 2); q.addColorStop(0, '#a6ec70'); q.addColorStop(1, '#4ea533'); g.fillStyle = q; round(-w / 2, -h / 2 + press * 12, w, h, 38); g.fill(); g.strokeStyle = '#2a6a1d'; g.lineWidth = 8; g.stroke();
      const sh = ((b * 0.28) % 1.6 - 0.3) * w - w / 2; g.save(); round(-w / 2, -h / 2 + press * 12, w, h, 38); g.clip(); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(sh, -h); g.lineTo(sh + 90, -h); g.lineTo(sh + 10, h); g.lineTo(sh - 80, h); g.fill(); g.restore();
      font(82); g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = '#23561c'; g.lineWidth = 16; g.strokeText('bloom-brigade.vercel.app', 0, 28 + press * 12); g.fillStyle = '#fff'; g.fillText('bloom-brigade.vercel.app', 0, 28 + press * 12); });
    burst(b, CLICK, W / 2, 610, 46, 700, (x, y, i, a) => (i % 2 ? leaf(x, y, 50, a, i, 3) : petal(x, y, 44, a, PINKS[i % 4])), { speed: 1500, life: 3.4 });
    g.save(); g.globalAlpha = P(b, s + 4.2, s + 5); font(44); g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 12; const line = 'No download. Desktop, tablet and phone'; g.strokeText(line, W / 2, 760); g.fillStyle = PARCH; g.fillText(line, W / 2, 760); g.restore();
    // One last Gloomling wanders in from the right; Pip Pod deals with it on beat 90.
    crew(b, s + 1, 1012, 215, 130, 1210); const hit = 90, gx = lerp(2050, 1610, P(b, s + 2, hit)); 
    if (b < hit) sprite('en-gloomling', gx, 1012 - Math.abs(Math.sin(b * Math.PI)) * 12, 225, { rot: Math.sin(b * Math.PI) * 0.05 });
    const sk = P(b, hit - 0.7, hit); if (sk > 0 && sk < 1) icon('proj-seed', lerp(1270, gx, sk), 905, 62);
    if (b >= hit) { shock(b, hit, gx, 910, '#c58bff', 300); burst(b, hit, gx, 910, 26, 900, (x, y, i) => { g.fillStyle = ['#7d45b8', '#a06be0', '#8fdc5c'][i % 3]; g.beginPath(); g.arc(x, y, 9 + rnd(i) * 16, 0, TAU); g.fill(); }, { speed: 620, life: 2.2 }); at(gx, 860, -0.08, 1, 1, () => kinetic('Pop!', 0, 0, 96, b, hit, { mode: 'slam', gap: 0.03, len: 0.4, out: 92 })); }
    g.fillStyle = '#23561c'; g.fillRect(0, 1008, W, 80);
    const c = P(b, s + 3.6, CLICK - 0.2), cx = lerp(1700, 1330, E.io(c)), cy = lerp(1150, 640, E.io(c)); if (c > 0) at(cx, cy, 0, 1 - press * 0.16, 1 - press * 0.16, () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 92); g.lineTo(23, 71); g.lineTo(38, 104); g.lineTo(56, 96); g.lineTo(41, 64); g.lineTo(70, 61); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#1e2a1d'; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke(); });
  }

  /* ---- transitions: k runs 0..1 around the cut; A and B are ready-drawn layers */
  const put = (c, x = 0, y = 0, a = 1) => { g.save(); g.globalAlpha = a; g.drawImage(c, x, y); g.restore(); };
  const TR = {
    leaves(k, A, B2) { // a storm of leaves sweeps through and hides the cut
      put(k < 0.5 ? A : B2); const X = lerp(-1.35, 1.35, k) * W * 1.25;
      g.save(); g.translate(X, 0); g.fillStyle = '#2f7a2a'; g.beginPath(); g.moveTo(-160, -50); for (let i = 0; i <= 12; i++) g.lineTo(W + 160 + (i % 2) * 90, i * 95 - 30); for (let i = 12; i >= 0; i--) g.lineTo(-160 - (i % 2) * 90, i * 95 - 30); g.fill();
      for (let i = 0; i < 150; i++) { const c = i % 15, r = Math.floor(i / 15); leaf(c * 165 - 200 + rnd(i) * 90, r * 122 - 20 + rnd(i + 9) * 70, 230 + rnd(i + 3) * 120, rnd(i + 5) * TAU + k * 5 * (rnd(i) - 0.5), i, 6); } g.restore();
    },
    iris(k, A, B2, [x, y]) { const s = k < 0.5, R = 2300 * (s ? E.out(1 - k * 2) : E.in(k * 2 - 1)); g.fillStyle = s ? '#143018' : '#0b0614'; g.fillRect(0, 0, W, H); if (R > 1) { g.save(); g.beginPath(); g.arc(x, y, R, 0, TAU); g.clip(); put(s ? A : B2); g.restore(); g.strokeStyle = '#a5662f'; g.lineWidth = 34; g.beginPath(); g.arc(x, y, R, 0, TAU); g.stroke(); g.strokeStyle = EDGE; g.lineWidth = 8; g.beginPath(); g.arc(x, y, R + 18, 0, TAU); g.stroke(); } },
    whip(k, A, B2) { const e = E.io(k), v = Math.sin(k * Math.PI), n = 9; for (let i = 0; i < n; i++) { const d = (i / (n - 1) - 0.5) * 420 * v, x = -e * W + d; g.save(); g.globalAlpha = 1 / (i + 1); g.drawImage(A, x, 0); g.drawImage(B2, x + W, 0); if (x > 0) g.drawImage(A, x - W, 0); g.restore(); } },
    seed(k, A, B2) { // a seed flies at the camera; the next scene is inside it
      put(A); const q = Math.pow(clamp(k / 0.62), 2.6), x = lerp(500, W / 2, k), y = lerp(420, H / 2, k), size = 40 + q * 4200; if (k < 0.62) icon('proj-seed', x, y, size, k * 5); else { g.fillStyle = '#8fdc4e'; g.fillRect(0, 0, W, H); }
      const h = E.out(P(k, 0.58, 1)) * 1250; if (h > 0) { g.save(); g.beginPath(); g.arc(W / 2, H / 2, h, 0, TAU); g.clip(); put(B2); g.restore(); g.strokeStyle = '#e6ffcc'; g.lineWidth = 40 * (1 - P(k, 0.58, 1)) + 4; g.beginPath(); g.arc(W / 2, H / 2, h, 0, TAU); g.stroke(); }
    },
    petals(k, A, B2) { put(A); const R = E.io(k) * 1450; g.save(); g.beginPath(); g.arc(W / 2, H / 2, R, 0, TAU); g.clip(); put(B2); g.restore(); for (let r = 0; r < 2; r++) for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + k * (r ? -2.4 : 2.4) + r * 0.12; petal(W / 2 + Math.cos(a) * (R - 70 - r * 40), H / 2 + Math.sin(a) * (R - 70 - r * 40), 270 * Math.sin(clamp(k * 1.15) * Math.PI) + 10, a + 0.5, PINKS[(i + r) % 4]); } },
    slash(k, A, B2) { // a diagonal cut, then the two halves slide apart
      put(B2); const c = P(k, 0, 0.3), o = E.in(P(k, 0.3, 1)) * 1500; const half = (d) => { g.save(); g.translate(d * o * 0.55, d * o * -0.83); g.beginPath(); if (d < 0) { g.moveTo(-50, -50); g.lineTo(1300, -50); g.lineTo(620, H + 50); g.lineTo(-50, H + 50); } else { g.moveTo(1300, -50); g.lineTo(W + 50, -50); g.lineTo(W + 50, H + 50); g.lineTo(620, H + 50); } g.closePath(); g.clip(); put(A); g.restore(); }; half(-1); half(1);
      const L = E.out(c); g.save(); g.globalAlpha = 1 - P(k, 0.45, 0.8); g.strokeStyle = '#fffbe6'; g.lineCap = 'round'; g.lineWidth = 22 + 40 * P(k, 0.3, 0.6); g.beginPath(); g.moveTo(1300, -50); g.lineTo(lerp(1300, 620, L), lerp(-50, H + 50, L)); g.stroke(); g.restore();
    },
    shards(k, A, B2) { put(A); const nx = 9, ny = 5, w = W / nx, h = H / ny; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let t = 0; t < 2; t++) { const n = (j * nx + i) * 2 + t, dist = Math.hypot(i - 4, (j - 2) * 1.6) / 5.2, s = dist * 0.5 + rnd(n) * 0.16, q = P(k, s, s + 0.32); if (q <= 0) continue;
      const pts = t ? [[i * w, j * h], [(i + 1) * w, j * h], [i * w, (j + 1) * h]] : [[(i + 1) * w, j * h], [(i + 1) * w, (j + 1) * h], [i * w, (j + 1) * h]], cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3, z = E.back(q) * 1.02;
      g.save(); g.beginPath(); pts.forEach(([x, y], m) => { const X = cx + (x - cx) * z, Y = cy + (y - cy) * z; m ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); g.save(); g.clip(); put(B2); if (q < 1) { g.fillStyle = `rgba(200,225,255,${0.85 * (1 - q)})`; g.fillRect(0, 0, W, H); } g.restore(); if (q < 1) { g.strokeStyle = '#e8f4ff'; g.lineWidth = 5; g.stroke(); } g.restore(); } },
    zoom(k, A, B2) { const e = E.io(k), v = Math.sin(k * Math.PI); g.fillStyle = '#143018'; g.fillRect(0, 0, W, H); for (let i = 0; i < 5; i++) { const j = i * 0.05 * v; g.save(); g.globalAlpha = 1 / (i + 1); at(W / 2, H / 2, 0, 1 + e * 1.8 + j, 1 + e * 1.8 + j, () => g.drawImage(A, -W / 2, -H / 2)); g.restore(); } const a = P(k, 0.3, 0.7); if (a > 0) { g.save(); g.globalAlpha = a; const z = lerp(0.5, 1, E.out(P(k, 0.3, 1))); at(W / 2, H / 2, 0, z, z, () => g.drawImage(B2, -W / 2, -H / 2)); g.restore(); } },
  };

  /* ---- timeline: [scene, start beat, how it comes in, length of that transition in beats, option] */
  const LINE = [
    [hook, T.hook], [title, T.title, 'leaves', 1.9], [plant, T.plant, 'iris', 1.6, [470, 860]], [lanes, T.lanes, 'whip', 1], [superB, T.super, 'seed', 1.5], [trio, T.trio, 'petals', 1.6],
    [world(0), T.w1, 'zoom', 1.1], [world(1), T.w2, 'slash', 1], [world(2), T.w3, 'shards', 1.3], [upgrade, T.up, 'leaves', 1.7], [dark, T.dark, 'iris', 1.6, [350, 960]], [boss, T.boss], [boss2, T.boss2, 'shards', 1.2],
    [cuts, T.cuts], [win, T.win, 'zoom', 0.8], [cta, T.cta, 'leaves', 1.8],
  ];
  function paint(b) {
    let i = LINE.length - 1; while (i > 0 && b < LINE[i][1]) i--;
    for (const j of [i, i + 1]) { const l = LINE[j]; if (!l || !l[2]) continue; const a = l[1] - l[3] / 2, k = (b - a) / l[3];
      if (k > 0 && k < 1) { const A = into(LA, () => LINE[j - 1][0](b)), B2 = into(LB, () => l[0](b)); g.save(); TR[l[2]](k, A, B2, l[4]); g.restore(); return; } }
    g.save(); LINE[i][0](b); g.restore();
  }
  window.render = async (n, fps) => {
    const b = n / fps / B;
    for (let tries = 0; tries < 6; tries++) { missing.clear(); g = main; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); paint(b); if (!missing.size) break; await load(); }
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.96)), u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s);
  };

  /* ---- sound plan, in beats: [when, game sound or one of whoosh / hit / rise, amount] */
  const half = (a, z) => { const o = []; for (let x = a; x < z; x += 0.5) o.push(x); return o; };
  window.PLAN = {
    beats: T.end,
    stops: [T.title, T.super, T.trio, T.boss2], // where a clip's own sounds must have ended
    muffle: [[0, 700], [BOOM - 0.05, 700], [BOOM, 20000], [BOOM + 0.6, 1100], [7.2, 1100], [T.title, 20000], [T.dark - 0.5, 20000], [T.dark, 380], [T.boss - 0.1, 380], [T.boss, 20000]], // the music goes under water, then opens up
    clips: [['hook', 0, 0.06, 1, 0.9], ['lanes', T.lanes, 0, 1, 0.75], ['super', T.super, 0, 1, 0.8], ['boss', T.boss, 0.3, 1, 0.8]], // [clip, beat, clip second, rate, gain]: their own logged sounds
    cues: [
      ...LINE.filter((l) => l[2]).map((l) => [l[1] - l[3] / 2, 'whoosh', l[3]]), [1, 'rise', 2], [BOOM, 'hit', 1.2], [BOOM, 'explode'], [3.95, 'hit', 0.45], [5.15, 'hit', 0.6], ...CREW.map((_, i) => [T.title + 2.3 + i * 0.22, 'plant']), [T.title + 3.2, 'select'],
      ...[0, 1, 2, 3, 4].map((r) => [T.plant + 0.8 + r * 0.5, 'plant']), ...half(19.6, 22.4).map((x) => [x + 0.6, 'collect']), ...[0, 1, 2, 3, 4].map((r) => [23.9 + r * 0.5, 'select']), [26.4, 'hit', 0.4],
      [40, 'explode'], [41, 'explode'], [42, 'explode'], [40, 'hit', 0.7], [41, 'hit', 0.7], [42, 'hit', 0.8], [T.w1 + 0.6, 'hit', 0.4], [T.w3 + 0.2, 'crystalAwake'], [T.w3 + 1.9, 'hit', 0.5],
      [BUY[0], 'purchase'], [BUY[1], 'purchase'], [BUY[0] + 0.25, 'coin'], [BUY[1] + 0.25, 'coin'], ...half(59.2, 61.6).map((x) => [x, 'coin']), [T.dark + 0.2, 'laneDanger'], [T.dark + 1.2, 'laneDanger'], [T.dark + 1, 'rise', 2], [T.boss, 'hit', 1.3], [T.boss, 'thunder'], [T.boss + 0.1, 'bossArrive'],
      [T.boss2, 'hit', 1], [T.boss2 + 0.1, 'bossArrive'], [T.boss2, 'bossShards'], ...CUTS.map((c, i) => [T.cuts + i / 2, 'hit', 0.45]), [T.cuts, 'explode'], [T.cuts + 1, 'superBloom'], [T.cuts + 2.5, 'explode'], [T.cuts + 3, 'explode'], [T.win, 'win'], [T.win + 0.3, 'unlock'],
      ...CREW.map((_, i) => [T.cta + 1.9 + i * 0.22, 'plant']), [T.cta + 3, 'superReady'], [CLICK, 'select'], [CLICK, 'purchase'], [89.3, 'shoot'], [90, 'enemyDie'], [90, 'coin'],
    ],
  };
})();
