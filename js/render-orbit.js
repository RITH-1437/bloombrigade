/* Bloom Brigade: renderer for js/orbit.js. The moon theme, wormholes, falling stars, comets, black holes, saucer beams, and the Star Tools' effects.
 * Adds methods to BB.Renderer; js/render.js and js/render-challenge.js must load first.
 */
(function () {
  'use strict';
  var BB = window.BB, K = BB._renderKit;
  if (!BB.Renderer || !K || !K.THEMES) { if (window.console) console.error('[render] load js/render-challenge.js first'); return; }
  var C = K.C, Renderer = K.Renderer, clamp = K.clamp, colX = K.colX, hash = K.hash, rowY = K.rowY,
      roundRect = K.roundRect, rulesOf = K.rulesOf, setting = K.setting, soft = K.soft, star4 = K.star4, shadow = K.shadow, asset = K.asset;
  var TAU = Math.PI * 2;
  // One colour and one sign per wormhole, so partners can be told apart without the colour
  var WORM = [['#4fe0ff', '#1b7fd0', 'dot'], ['#ffb84a', '#d0641b', 'tri'], ['#ff7ad0', '#a82f9c', 'box']];

  function sprite(ctx, key, x, y, h, rot) {
    var img = asset && asset(key);
    if (!img || !(img.naturalWidth || img.width)) return false;
    var w = h * (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore();
    return true;
  }

  // ---------------------------------------------------------------- the moon (painted once into the background)
  K.THEMES.orbit = function (g, rng) {
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, x, y;
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#8b93cf'; g.fillRect(0, 0, c.STAGE_W, c.STAGE_H); g.restore();
    var sky = g.createLinearGradient(0, 0, 0, c.STAGE_H); // open space beyond the garden
    sky.addColorStop(0, '#0b0a2a'); sky.addColorStop(0.55, '#1c1650'); sky.addColorStop(1, '#2c1c62');
    g.fillStyle = sky; g.fillRect(LX + W, 0, c.STAGE_W - LX - W, c.STAGE_H); g.fillRect(LX, 0, W, LY);
    soft(g, '150,90,230', LX + W + 100, 470, 110, 200, 0.5); soft(g, '70,150,230', LX + W + 60, 180, 90, 120, 0.4);
    for (i = 0; i < 90; i++) {
      x = LX + W + 6 + rng() * 150; y = rng() * c.STAGE_H;
      g.fillStyle = 'rgba(255,255,255,' + (0.35 + rng() * 0.6).toFixed(2) + ')'; g.beginPath(); g.arc(x, y, 0.7 + rng() * 1.5, 0, TAU); g.fill();
    }
    x = LX + W + 104; y = 236; // home, far away
    soft(g, '120,200,255', x, y, 62, 62, 0.6);
    g.save(); g.beginPath(); g.arc(x, y, 34, 0, TAU); g.fillStyle = '#4aa6e8'; g.fill(); g.clip();
    g.fillStyle = '#6fce5c'; g.beginPath(); g.ellipse(x - 14, y - 12, 18, 12, 0.4, 0, TAU); g.ellipse(x + 16, y + 12, 16, 10, -0.5, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(x + 6, y - 20, 16, 4, 0.1, 0, TAU); g.ellipse(x - 18, y + 16, 14, 4, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(10,10,50,0.4)'; g.beginPath(); g.arc(x + 14, y + 8, 40, -1.2, 2.2); g.arc(x - 2, y - 2, 36, 2.2, -1.2, true); g.fill(); g.restore();
    g.strokeStyle = '#141040'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 34, 0, TAU); g.stroke();
    for (var r = 0; r < c.ROWS; r++) for (var col = 0; col < c.COLS; col++) { // moon dust, one slab per tile so the grid stays readable
      x = LX + col * c.TILE_W; y = LY + r * c.TILE_H;
      g.fillStyle = (r + col) % 2 ? '#a3a8cc' : '#8f94bd'; g.fillRect(x, y, c.TILE_W, c.TILE_H);
      g.strokeStyle = 'rgba(240,244,255,0.22)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 6, y + 3); g.lineTo(x + c.TILE_W - 6, y + 3); g.stroke();
      if (rng() < 0.5) { // a crater
        var cx = x + 22 + rng() * 56, cy = y + 30 + rng() * 62, cr = 8 + rng() * 12;
        g.fillStyle = 'rgba(70,72,120,0.36)'; g.beginPath(); g.ellipse(cx, cy, cr, cr * 0.5, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(236,240,255,0.42)'; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, cy + 1, cr, cr * 0.5, 0, 0.15, Math.PI - 0.15); g.stroke();
      }
      for (i = 0; i < 3; i++) { g.fillStyle = 'rgba(66,68,116,0.28)'; g.beginPath(); g.arc(x + rng() * 100, y + rng() * 114, 1 + rng() * 1.8, 0, TAU); g.fill(); }
    }
    g.strokeStyle = '#4b4e86'; g.lineWidth = 5; g.strokeRect(LX, LY, W, H);
    for (i = 0; i < 5; i++) { // landing lights where they come from
      y = LY + 57 + i * 114; soft(g, '120,240,255', LX + W + 20, y, 26, 20, 0.7);
      g.fillStyle = '#dff8ff'; g.strokeStyle = '#141040'; g.lineWidth = 3; g.beginPath(); g.arc(LX + W + 20, y, 6, 0, TAU); g.fill(); g.stroke();
    }
  };

  // ---------------------------------------------------------------- under the actors
  Renderer.prototype._orbitUnder = function (ctx, game, time) {
    var sp = game.sp, still = setting('reducedMotion', false), self = this, W = rulesOf(game).wormholes;
    sp.worms.forEach(function (w, i) {
      self._worm(ctx, w.a, w, WORM[w.n % 3], time, still, sp.wormWarned);
      var b = sp.worms.filter(function (o) { return o.b === w.b; })[0] || w; // the far end wears its partner's sign
      self._worm(ctx, w.b, w, WORM[b.n % 3], time + i, still, sp.wormWarned);
    });
    if (W && !still) sp.worms.forEach(function (w) { // a faint thread between partners
      if (w.shut > 0) return;
      var x0 = colX(w.a[1]), y0 = rowY(w.a[0]) - 40, x1 = colX(w.b[1]), y1 = rowY(w.b[0]) - 40;
      ctx.fillStyle = WORM[w.n % 3][0];
      for (var k = 0; k < 7; k++) { var u = (time * 0.22 + k / 7) % 1; ctx.globalAlpha = 0.55 * Math.sin(u * Math.PI); ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 3, 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
    });
    sp.falls.forEach(function (f) { self._target(ctx, f.row, f.col, 0, 1 - f.t / f.total, '255,226,110', time, still); });
    sp.comets.forEach(function (o) { self._target(ctx, o.row, o.col, 1, 1 - o.t / o.total, '255,140,60', time, still); });
  };
  /** Where something is about to land. */
  Renderer.prototype._target = function (ctx, row, col, R, u, rgb, time, still) {
    var c = C(), x = colX(col), y = c.LAWN_Y + (row + 0.5) * c.TILE_H, w = (R + 0.5) * c.TILE_W, h = (R + 0.5) * c.TILE_H;
    ctx.save(); ctx.beginPath(); ctx.rect(c.LAWN_X, c.LAWN_Y, c.COLS * c.TILE_W, c.ROWS * c.TILE_H); ctx.clip();
    ctx.fillStyle = 'rgba(' + rgb + ',' + (0.12 + 0.2 * u).toFixed(3) + ')'; roundRect(ctx, x - w + 4, y - h + 4, w * 2 - 8, h * 2 - 8, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(' + rgb + ',0.95)'; ctx.lineWidth = 3.5; ctx.setLineDash([12, 9]); ctx.lineDashOffset = still ? 0 : -time * 30; ctx.stroke(); ctx.setLineDash([]);
    ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y, Math.max(4, w * 0.8 * (1 - u)) + 6, Math.max(3, h * 0.6 * (1 - u)) + 5, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  };
  Renderer.prototype._worm = function (ctx, t, w, look, time, still, warned) {
    var x = colX(t[1]), y = rowY(t[0]) - 40, shut = w.shut > 0, i, k, s = shut ? 0.55 : 1 + (still ? 0 : Math.sin(time * 3) * 0.03);
    shadow(ctx, x, y + 44, 36, 9, 0.8);
    if (!shut) soft(ctx, w.n % 3 === 1 ? '255,170,70' : w.n % 3 === 2 ? '255,120,210' : '90,210,255', x, y, 62, 66, warned ? 0.95 : 0.7);
    ctx.save(); ctx.translate(x, y); ctx.scale(0.72 * s, s); ctx.lineCap = 'round';
    ctx.fillStyle = '#100a30'; ctx.strokeStyle = '#100a30'; ctx.lineWidth = 13; ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = shut ? '#767b98' : look[0]; ctx.lineWidth = 7; ctx.stroke();
    if (!shut) for (i = 0; i < 3; i++) {
      var a = (still ? 0 : -time * (warned ? 6 : 2)) + i * TAU / 3;
      ctx.strokeStyle = i ? look[1] : look[0]; ctx.lineWidth = 5; ctx.beginPath();
      for (k = 0; k <= 12; k++) { var q = k / 12, rr = 6 + q * 28; ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a + q * 3) * rr, Math.sin(a + q * 3) * rr); } ctx.stroke();
    }
    ctx.restore();
    ctx.save(); ctx.translate(x, y + 38); ctx.fillStyle = '#100a30'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); // its sign
    ctx.fillStyle = shut ? '#a9adc4' : look[0]; ctx.beginPath();
    if (look[2] === 'dot') ctx.arc(0, 0, 6.5, 0, TAU); else if (look[2] === 'tri') { ctx.moveTo(0, -8); ctx.lineTo(8, 6); ctx.lineTo(-8, 6); ctx.closePath(); } else ctx.rect(-6, -6, 12, 12);
    ctx.fill();
    if (shut) { ctx.strokeStyle = '#ffc04a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 15, -Math.PI / 2, -Math.PI / 2 + TAU * w.shut / BB.CFG.STARS.wormShut); ctx.stroke(); }
    ctx.restore();
  };

  // ---------------------------------------------------------------- over the actors
  Renderer.prototype._orbitOver = function (ctx, game, time) {
    var sp = game.sp, still = setting('reducedMotion', false), i, k;
    sp.holes.forEach(function (h) { // a black hole: a dark disc in a turning ring of light
      var x = h.x, y = rowY(h.row) - 42, u = Math.min(1, (h.total - h.t) * 3, h.t * 3), R = 30 * u + 1, fed = game.time - h.fed < 0.12 ? 5 : 0;
      soft(ctx, '150,80,255', x, y, R * 2.6, R * 2.2, 0.8);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35); ctx.scale(1, 0.42); ctx.lineCap = 'round';
      for (i = 0; i < 3; i++) { ctx.strokeStyle = ['#ffd45a', '#ff8a5a', '#b46cff'][i]; ctx.lineWidth = 8 - i * 2; ctx.beginPath(); ctx.arc(0, 0, R * (1.5 + i * 0.22), (still ? 0 : time * (4 - i)) + i, (still ? 0 : time * (4 - i)) + i + 4.6); ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = '#05020f'; ctx.strokeStyle = '#e6d0ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, R + fed, 0, TAU); ctx.fill(); ctx.stroke();
    });
    game.enemies.forEach(function (e) {
      if (e.beam && !e.dead) { // the saucer's beam
        var d = e.beam, x0 = e.x, y0 = e.y - 34, y1 = d.y + 6, p = still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 10);
        ctx.save(); var g = ctx.createLinearGradient(x0, y0, d.x, y1); g.addColorStop(0, 'rgba(160,255,214,0.75)'); g.addColorStop(1, 'rgba(160,255,214,0.18)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0 - 12, y0); ctx.lineTo(x0 + 8, y0); ctx.lineTo(d.x + 42, y1); ctx.lineTo(d.x - 42, y1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(210,255,236,' + (0.5 + 0.5 * p).toFixed(2) + ')'; ctx.lineWidth = 3;
        for (k = 0; k < 3; k++) { var q = still ? 0.3 + k * 0.25 : 1 - (time * 0.9 + k / 3) % 1; ctx.beginPath(); ctx.ellipse(x0 + (d.x - x0) * q, y0 + (y1 - y0) * q, 8 + 32 * q, 4 + 8 * q, 0, 0, TAU); ctx.stroke(); }
        ctx.fillStyle = 'rgba(16,10,40,0.8)'; roundRect(ctx, d.x - 28, d.y + 6, 56, 9, 4); ctx.fill(); ctx.fillStyle = '#ff6a7a'; roundRect(ctx, d.x - 26, d.y + 8, Math.max(4, 52 * (d.lift || 0)), 5, 2); ctx.fill();
        ctx.restore();
      }
      if (e.stats && e.stats.blink && !e.boss && !e.dead && e.blinkT < 0.8 && !(e.slowT > 0) && e.state !== 'DYING') { // about to jump
        ctx.strokeStyle = 'rgba(255,150,244,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(e.x, e.y - 46, 30 + e.blinkT * 40, 44 + e.blinkT * 40, 0, 0, TAU); ctx.stroke();
      }
      for (k = 0; k < Math.min(3, e.stars || 0); k++) sprite(ctx, 'pickup-star', e.x + 22 - k * 12, e.y - 30 - k * 8, 24, 0.3); // what a Magpie carries
    });
    sp.falls.forEach(function (f) { fall(ctx, f, 'pickup-star', 44, 0.7, time, still); });
    sp.comets.forEach(function (o) { fall(ctx, o, 'tool-comet', 96, 0.9, time, still); });
    if (rulesOf(game).theme === 'orbit') for (i = 0; i < (still ? 8 : 18); i++) { // drifting star dust
      var h1 = hash(i * 3 + 11), h2 = hash(i * 7 + 5);
      ctx.fillStyle = 'rgba(214,228,255,' + (0.35 + 0.45 * (still ? h2 : Math.abs(Math.sin(time * (0.6 + h1) + i)))).toFixed(3) + ')';
      star4(ctx, 230 + ((h1 * 1000 + (still ? 0 : time * (6 + h2 * 10))) % 1000), 130 + h2 * 560, 2.5 + h1 * 3);
    }
  };
  function fall(ctx, o, key, size, last, time, still) { // it comes down from the upper right during the last moments
    if (o.t > last) return;
    var u = 1 - o.t / last, x = colX(o.col), y = rowY(o.row) - 30, dx = (1 - u) * 330, dy = -(1 - u) * 620;
    ctx.save(); ctx.lineCap = 'round';
    for (var i = 3; i > 0; i--) { ctx.strokeStyle = ['', 'rgba(255,240,170,0.9)', 'rgba(255,180,80,0.6)', 'rgba(255,120,60,0.3)'][i]; ctx.lineWidth = size * 0.16 * i; ctx.beginPath(); ctx.moveTo(x + dx, y + dy); ctx.lineTo(x + dx + 40 * i, y + dy - 75 * i); ctx.stroke(); }
    ctx.restore();
    sprite(ctx, key, x + dx, y + dy, size, key === 'tool-comet' ? -0.4 : still ? 0 : time * 8);
  }

  /** A star lying on the lawn. */
  Renderer.prototype._starPickup = function (ctx, p, time) {
    var still = setting('reducedMotion', false), rest = p.state === 'RESTING', a = rest && p.ttl < 3 ? 0.45 + 0.55 * Math.abs(Math.sin(p.ttl * 6)) : 1;
    var y = p.y + (rest && !still ? Math.sin(time * 4 + p.x) * 4 : 0), i;
    ctx.save(); ctx.globalAlpha = a;
    if (rest) shadow(ctx, p.x, p.y + 24, 16, 5, 0.8);
    soft(ctx, '255,226,120', p.x, y, 46, 46, 0.9);
    sprite(ctx, 'pickup-star', p.x, y, rest ? 46 : 34, still ? 0 : Math.sin(time * 2 + p.x) * 0.2);
    ctx.fillStyle = '#fffbe0'; for (i = 0; i < 3; i++) star4(ctx, p.x + Math.cos(time * 2 + i * 2.1) * 30, y + Math.sin(time * 2 + i * 2.1) * 26, 4);
    ctx.restore();
  };

  Renderer.prototype._orbitFx = function (ctx, f, t, time) {
    var x = f.x, y = f.y, k = 1 - t, i, calm = setting('reduceFlashes', false) ? 0.45 : 1;
    ctx.save(); ctx.lineCap = 'round';
    if (f.type === 'starburst') {
      var R = f.r * (0.35 + 0.65 * Math.sqrt(t));
      soft(ctx, '255,214,120', x, y, R * 1.2, R, 0.9 * k * calm);
      ctx.strokeStyle = 'rgba(255,246,196,' + k.toFixed(3) + ')'; ctx.lineWidth = 2 + 12 * k; ctx.beginPath(); ctx.ellipse(x, y, R, R * 0.8, 0, 0, TAU); ctx.stroke();
      for (i = 0; i < 14; i++) { var a = i / 14 * TAU + hash(i + x); ctx.fillStyle = ['#ffe27a', '#ff9a3c', '#c98aff'][i % 3]; star4(ctx, x + Math.cos(a) * R * (0.7 + hash(i) * 0.5), y + Math.sin(a) * R * 0.8 * (0.7 + hash(i) * 0.5), 10 * k + 1); }
    } else if (f.type === 'warp') {
      ctx.strokeStyle = 'rgba(190,150,255,' + k.toFixed(3) + ')'; ctx.lineWidth = 5;
      for (i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x, y, 10 + 34 * Math.abs(t - i * 0.18), 14 + 50 * Math.abs(t - i * 0.18), 0, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = '#d8fbff'; for (i = 0; i < 6; i++) star4(ctx, x + (hash(i + x) - 0.5) * 70, y + (hash(i * 3 + y) - 0.5) * 90, 7 * k);
    } else if (f.type === 'starbeam') {
      [['rgba(110,170,255,', 26, 0.4], ['rgba(190,226,255,', 13, 0.8], ['rgba(255,255,255,', 5, 1]].forEach(function (s) { ctx.strokeStyle = s[0] + (s[2] * k * calm).toFixed(3) + ')'; ctx.lineWidth = Math.max(0.5, s[1] * k); ctx.beginPath(); ctx.moveTo(x + 70, 96); ctx.lineTo(x, y); ctx.stroke(); });
      soft(ctx, '170,214,255', x, y, 40 * k + 8, 34 * k + 8, 0.9 * k); ctx.fillStyle = '#fff'; star4(ctx, x, y, 18 * k + 2);
    } else if (f.type === 'watering') {
      for (i = 0; i < 34; i++) { var u = (t * 2 + hash(i)) % 1, px = x - 145 + hash(i * 3) * 290, py = y - 230 + hash(i * 7) * 220 + u * 90; ctx.strokeStyle = 'rgba(130,214,255,' + (k * 0.95).toFixed(3) + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 3, py + 13); ctx.stroke(); }
      sprite(ctx, 'tool-can', x + 90, y - 190, 84, 0.12 - Math.min(1, t * 4) * 0.5);
    } else { // timestop: a clock face over the lawn
      ctx.globalAlpha = k * 0.85 * calm; ctx.strokeStyle = '#fff2b8'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(x, y, 150 + 60 * t, 0, TAU); ctx.stroke();
      for (i = 0; i < 12; i++) { var q = i / 12 * TAU; ctx.beginPath(); ctx.moveTo(x + Math.cos(q) * 128, y + Math.sin(q) * 128); ctx.lineTo(x + Math.cos(q) * 142, y + Math.sin(q) * 142); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(x, y - 96); ctx.lineTo(x, y); ctx.lineTo(x + 58, y + 30); ctx.stroke();
    }
    ctx.restore();
  };

  /** Picking a tile for a Star Tool: everything it will reach. */
  Renderer.prototype._toolHover = function (ctx, h, id, time) {
    var T = BB.CFG.TOOLS[id], c = C(), R = T.radius || 0, ok = h.valid !== false, rgb = !ok ? '230,80,70' : id === 'comet' ? '255,140,60' : '110,206,255';
    ctx.save(); ctx.beginPath(); ctx.rect(c.LAWN_X, c.LAWN_Y, c.COLS * c.TILE_W, c.ROWS * c.TILE_H); ctx.clip();
    var x = c.LAWN_X + (h.col - R) * c.TILE_W, y = c.LAWN_Y + (h.row - R) * c.TILE_H;
    ctx.fillStyle = 'rgba(' + rgb + ',' + (0.26 + 0.08 * Math.sin(time * 6)).toFixed(3) + ')'; roundRect(ctx, x + 4, y + 4, (R * 2 + 1) * c.TILE_W - 8, (R * 2 + 1) * c.TILE_H - 8, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(' + rgb + ',1)'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
    ctx.save(); ctx.globalAlpha = ok ? 1 : 0.5; sprite(ctx, 'tool-' + id, colX(h.col), rowY(h.row) - 44, 58); ctx.restore();
  };
})();
