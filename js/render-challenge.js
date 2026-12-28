/* Bloom Brigade: renderer, Challenge stages (js/challenges.js holds their rules).
 * Theme painting over the lawn (rules.theme), sludge, the moonbeam and darkness, frost, bridges and the floating platform.
 * Adds methods to BB.Renderer (js/render.js must load first); shared helpers come from BB._renderKit.
 */
(function () {
  'use strict';
  var BB = window.BB, K = BB._renderKit;
  if (!BB.Renderer || !K) { if (window.console) console.error('[render] load js/render.js first'); return; }
  var C = K.C, Renderer = K.Renderer, clamp = K.clamp, colX = K.colX, hash = K.hash, num = K.num, rowY = K.rowY,
      roundRect = K.roundRect, rulesOf = K.rulesOf, setting = K.setting, soft = K.soft, star4 = K.star4, makeCanvas = K.makeCanvas, makeRng = K.makeRng, shadow = K.shadow;
  var TAU = Math.PI * 2;

  function tile(row, col) { var c = C(); return { x: c.LAWN_X + col * c.TILE_W, y: c.LAWN_Y + row * c.TILE_H, w: c.TILE_W, h: c.TILE_H }; }
  function grade(g, mode, color) { var c = C(); g.save(); g.globalCompositeOperation = mode; g.fillStyle = color; g.fillRect(0, 0, c.STAGE_W, c.STAGE_H); g.restore(); }

  // ---------------------------------------------------------------- themes (static, painted once into the background)
  var THEMES = {
    swamp: function (g, rng) {
      var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, x, y;
      grade(g, 'multiply', '#a9b57e');
      grade(g, 'source-over', 'rgba(48,66,20,0.16)');
      g.fillStyle = 'rgba(92,84,34,0.30)'; g.fillRect(LX, LY, W, H);
      for (i = 0; i < 46; i++) { // wet mud, darker near the edges of the tiles
        x = LX + rng() * W; y = LY + rng() * H;
        g.fillStyle = rng() < 0.5 ? 'rgba(52,58,24,0.16)' : 'rgba(150,170,80,0.10)';
        g.beginPath(); g.ellipse(x, y, 18 + rng() * 40, 6 + rng() * 10, 0, 0, TAU); g.fill();
      }
      for (i = 0; i < 34; i++) { // reeds and bulrushes around the lawn
        var side = i % 3;
        x = side === 0 ? LX + rng() * W : side === 1 ? 62 + rng() * 30 : LX + W + 14 + rng() * 130;
        y = side === 0 ? LY + 6 : LY + 60 + rng() * (H - 60);
        var h = 24 + rng() * 26, lean = (rng() - 0.5) * 12;
        g.strokeStyle = '#4c5a22'; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * 0.3, y - h * 0.6, x + lean, y - h); g.stroke();
        if (rng() < 0.55) { g.fillStyle = '#6a4522'; g.beginPath(); g.ellipse(x + lean, y - h, 3.4, 9, lean * 0.03, 0, TAU); g.fill(); }
      }
      for (i = 0; i < 9; i++) { // glowing mushrooms by the hedge
        x = LX + W + 24 + rng() * 110; y = LY + 30 + rng() * (H - 60);
        soft(g, '190,255,90', x, y - 8, 34, 28, 0.45);
        g.fillStyle = '#e6e8b0'; g.fillRect(x - 2.5, y - 8, 5, 10);
        g.fillStyle = '#a6e04a'; g.beginPath(); g.ellipse(x, y - 9, 11, 7, 0, Math.PI, 0); g.fill();
      }
    },
    frost: function (g, rng) {
      var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, r, x, y;
      grade(g, 'multiply', '#c3dcf2');
      grade(g, 'source-over', 'rgba(222,240,253,0.35)');
      g.fillStyle = 'rgba(232,245,254,0.45)'; g.fillRect(LX, LY, W, H); // the lawn itself lies under snow
      for (r = 0; r <= c.ROWS; r++) { // snow banked along the lane edges
        g.fillStyle = 'rgba(250,253,255,0.75)';
        g.beginPath(); g.moveTo(LX, LY + r * c.TILE_H + 3);
        for (x = LX; x <= LX + W; x += 25) g.lineTo(x, LY + r * c.TILE_H - 2 - rng() * 7);
        g.lineTo(LX + W, LY + r * c.TILE_H + 4); g.closePath(); g.fill();
      }
      for (i = 0; i < 40; i++) {
        x = LX + rng() * W; y = LY + rng() * H;
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.beginPath(); g.ellipse(x, y, 14 + rng() * 26, 4 + rng() * 6, 0, 0, TAU); g.fill();
      }
      g.strokeStyle = 'rgba(120,170,214,0.5)'; g.lineWidth = 1.4; // hairline cracks in the ice
      for (i = 0; i < 16; i++) {
        x = LX + rng() * W; y = LY + rng() * H;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14 + rng() * 16, y + (rng() - 0.5) * 14); g.lineTo(x + 34 + rng() * 16, y + (rng() - 0.5) * 22); g.stroke();
      }
      for (i = 0; i < 12; i++) { // snow heaps on the hedge
        x = LX + W + 14 + rng() * 140; y = LY + 20 + i * 46 + rng() * 14;
        g.fillStyle = 'rgba(244,250,255,0.95)'; g.beginPath(); g.ellipse(x, y, 26 + rng() * 16, 9 + rng() * 5, 0, 0, TAU); g.fill();
      }
      for (x = 2; x < c.STAGE_W; x += 17) { // icicles under the fence line
        var il = 6 + rng() * 14;
        g.fillStyle = 'rgba(226,245,255,0.9)';
        g.beginPath(); g.moveTo(x, 119); g.lineTo(x + 8, 119); g.lineTo(x + 4, 119 + il * 0.8); g.closePath(); g.fill();
      }
    },
    moon: function (g, rng) {
      var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, x, y;
      grade(g, 'multiply', '#8f9ad0');
      for (i = 0; i < 26; i++) { // night-blooming daisies
        x = LX + 20 + rng() * (W - 40); y = LY + 16 + rng() * (H - 32);
        g.fillStyle = 'rgba(214,220,255,0.55)';
        for (var p = 0; p < 5; p++) { g.beginPath(); g.arc(x + Math.cos(p * TAU / 5) * 3.6, y + Math.sin(p * TAU / 5) * 2.4, 2, 0, TAU); g.fill(); }
        g.fillStyle = 'rgba(255,236,150,0.8)'; g.beginPath(); g.arc(x, y, 1.6, 0, TAU); g.fill();
      }
    },
    rush: function (g, rng) {
      var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, r, i, x, y;
      grade(g, 'multiply', '#e0b98e');
      g.fillStyle = 'rgba(222,176,110,0.52)'; g.fillRect(LX, LY, W, H); // trampled arena sand
      for (r = 0; r < c.ROWS; r++) {
        g.fillStyle = 'rgba(120,72,30,0.14)'; g.beginPath(); g.ellipse(LX + W / 2, rowY(r) - 4, W / 2, 26, 0, 0, TAU); g.fill();
      }
      for (i = 0; i < 60; i++) { g.fillStyle = 'rgba(92,54,22,0.16)'; g.beginPath(); g.arc(LX + rng() * W, LY + rng() * H, 1.5 + rng() * 3, 0, TAU); g.fill(); }
      g.strokeStyle = '#b3372a'; g.lineWidth = 7; g.strokeRect(LX - 2, LY + 1, W + 4, H - 3);
      g.strokeStyle = '#ffd36a'; g.lineWidth = 2; g.strokeRect(LX - 2, LY + 1, W + 4, H - 3);
      for (i = 0; i < 5; i++) { // banners at the gate, one per boss
        x = LX + W + 46 + (i % 2) * 52; y = LY + 26 + i * 108;
        g.fillStyle = '#5a3516'; g.fillRect(x - 3, y - 6, 6, 84);
        g.fillStyle = i === 4 ? '#7a3fb0' : '#b3372a';
        g.beginPath(); g.moveTo(x + 3, y); g.lineTo(x + 40, y + 5); g.lineTo(x + 31, y + 20); g.lineTo(x + 40, y + 36); g.lineTo(x + 3, y + 38); g.closePath(); g.fill();
        g.fillStyle = '#ffd36a'; star4(g, x + 18, y + 19, 9);
      }
    },
    canopy: function (g, rng, rules) { // Crystal Canopy: teal light through leaves, roots and crystal clusters
      var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, x, y;
      grade(g, 'multiply', '#a9d6d2');
      grade(g, 'source-over', 'rgba(70,60,150,0.12)');
      for (i = 0; i < 30; i++) { // fallen leaves and dapples of light
        x = LX + rng() * W; y = LY + rng() * H;
        g.fillStyle = rng() < 0.6 ? 'rgba(226,255,236,0.13)' : 'rgba(60,40,120,0.10)';
        g.beginPath(); g.ellipse(x, y, 16 + rng() * 34, 6 + rng() * 11, 0, 0, TAU); g.fill();
      }
      g.lineCap = 'round';
      for (i = 0; i < 7; i++) { // roots along the lane edges
        y = LY + (i % 6) * c.TILE_H; x = LX + rng() * (W - 220);
        g.strokeStyle = 'rgba(70,52,66,0.42)'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 50, y - 9, x + 90, y + 9, x + 150 + rng() * 60, y - 2); g.stroke();
        g.strokeStyle = 'rgba(190,160,190,0.35)'; g.lineWidth = 1.6; g.stroke();
      }
      for (i = 0; i < 15; i++) { // crystal clusters by the hedge
        x = LX + W + 26 + rng() * 118; y = LY + 34 + i * 37 + rng() * 14;
        soft(g, i % 2 ? '150,240,255' : '200,160,255', x, y - 12, 44, 34, 0.5);
        for (var k = -1; k <= 1; k++) {
          var hh = 20 + rng() * 20 - Math.abs(k) * 6, bx = x + k * 11, tx = bx + k * 8;
          g.fillStyle = i % 2 ? '#a8ecf7' : '#cbb0ff'; g.strokeStyle = 'rgba(40,40,96,0.85)'; g.lineWidth = 2; g.lineJoin = 'round';
          g.beginPath(); g.moveTo(bx - 7, y); g.lineTo(tx - 5, y - hh * 0.75); g.lineTo(tx, y - hh); g.lineTo(tx + 6, y - hh * 0.7); g.lineTo(bx + 7, y); g.closePath(); g.fill(); g.stroke();
        }
      }
      if (rules.stageId === 'c15' || rules.stageId === 'c17') for (i = 0; i < 5; i++) { // broken columns of the ruins and the sanctuary
        x = LX + W + 20 + (i % 2) * 74; y = LY + 76 + i * 106;
        g.fillStyle = '#b9b4c6'; roundRect(g, x, y - 46, 28, 46, 4); g.fill();
        g.fillStyle = '#928ca6'; g.fillRect(x + 18, y - 44, 8, 44); g.fillStyle = '#d6d2e0'; g.fillRect(x - 4, y - 50, 36, 8);
      }
    },
    sky: function (g, rng, rules) {
      var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, x, y;
      grade(g, 'source-over', 'rgba(196,232,255,0.14)');
      function clouds(x0, y0, w, h, n) {
        for (var k = 0; k < n; k++) {
          var cx = x0 + rng() * w, cy = y0 + rng() * h, s = 18 + rng() * 26;
          g.fillStyle = 'rgba(255,255,255,0.72)';
          g.beginPath(); g.ellipse(cx, cy, s, s * 0.36, 0, 0, TAU); g.ellipse(cx + s * 0.5, cy - s * 0.18, s * 0.55, s * 0.3, 0, 0, TAU); g.fill();
        }
      }
      // the hedge side dissolves into cloud
      var eg = g.createLinearGradient(LX + W, 0, c.STAGE_W, 0);
      eg.addColorStop(0, 'rgba(122,190,232,0.55)'); eg.addColorStop(1, 'rgba(150,212,246,0.95)');
      g.fillStyle = eg; g.fillRect(LX + W, LY - 14, c.STAGE_W - LX - W, H + 40);
      clouds(LX + W + 10, LY, c.STAGE_W - LX - W - 20, H, 16);
      (rules.gaps || []).forEach(function (t) {
        var b = tile(t[0], t[1]), sg = g.createLinearGradient(0, b.y, 0, b.y + b.h);
        sg.addColorStop(0, '#5fb1e0'); sg.addColorStop(1, '#b9e4f8');
        g.fillStyle = sg; g.fillRect(b.x, b.y, b.w, b.h);
        g.save(); g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip(); clouds(b.x, b.y + 40, b.w, b.h - 40, 3); g.restore();
      });
      // earth under the turf where the lawn breaks off
      var gap = {}; (rules.gaps || []).forEach(function (t) { gap[t[0] + ',' + t[1]] = true; });
      (rules.gaps || []).forEach(function (t) {
        var b = tile(t[0], t[1]);
        if (!gap[(t[0] - 1) + ',' + t[1]]) {
          g.fillStyle = '#7a4d2a'; g.beginPath(); g.moveTo(b.x, b.y);
          for (var k = 0; k <= 5; k++) g.lineTo(b.x + k * b.w / 5, b.y + 12 + (k % 2) * 9);
          g.lineTo(b.x + b.w, b.y); g.closePath(); g.fill();
          g.fillStyle = '#4f9a35'; g.fillRect(b.x, b.y - 2, b.w, 6);
        }
        g.fillStyle = 'rgba(56,92,30,0.8)';
        if (!gap[t[0] + ',' + (t[1] - 1)]) g.fillRect(b.x - 2, b.y, 4, b.h);
        if (!gap[t[0] + ',' + (t[1] + 1)]) g.fillRect(b.x + b.w - 2, b.y, 4, b.h);
      });
      // plank bridges to the neighbouring lanes
      (rules.links || []).forEach(function (L) {
        L.to.forEach(function (to) {
          if (to === L.row) return;
          var bx = colX(L.col), y0 = Math.min(rowY(L.row), rowY(to)), y1 = Math.max(rowY(L.row), rowY(to));
          for (y = y0 - 6; y < y1; y += 11) {
            g.fillStyle = '#8a5a30'; roundRect(g, bx - 25, y, 50, 9, 3); g.fill();
            g.fillStyle = 'rgba(255,226,170,0.35)'; g.fillRect(bx - 23, y + 1, 46, 2);
          }
          g.strokeStyle = '#5a3516'; g.lineWidth = 3;
          g.beginPath(); g.moveTo(bx - 27, y0 - 8); g.lineTo(bx - 27, y1 + 2); g.moveTo(bx + 27, y0 - 8); g.lineTo(bx + 27, y1 + 2); g.stroke();
        });
      });
    }
  };

  THEMES.ember = function (g, rng, rules) { // Ember Hollow: warm dusk over scorched grass, cooled lava and a glowing rim
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, k, x, y;
    grade(g, 'multiply', '#e6ae90');
    grade(g, 'source-over', 'rgba(128,48,32,0.2)');
    g.fillStyle = 'rgba(112,64,48,0.44)'; g.fillRect(LX, LY, W, H);
    for (i = 0; i < 40; i++) { // scorched patches and pale ash
      x = LX + rng() * W; y = LY + rng() * H;
      g.fillStyle = rng() < 0.6 ? 'rgba(52,32,30,0.15)' : 'rgba(255,214,170,0.12)';
      g.beginPath(); g.ellipse(x, y, 16 + rng() * 38, 6 + rng() * 10, 0, 0, TAU); g.fill();
    }
    g.lineCap = g.lineJoin = 'round';
    for (i = 0; i < 9; i++) { // thin glowing cracks along the lane edges, never across a tile
      y = LY + (i % 6) * c.TILE_H; x = LX + rng() * (W - 200);
      var pts = [[x, y]];
      for (k = 1; k < 6; k++) pts.push([x + k * (18 + rng() * 12), y + (rng() - 0.5) * 9]);
      [['rgba(50,26,26,0.6)', 5.5], ['rgba(255,112,34,0.75)', 2.6], ['rgba(255,226,130,0.8)', 1]].forEach(function (s) {
        g.strokeStyle = s[0]; g.lineWidth = s[1]; g.beginPath();
        pts.forEach(function (p, n) { g[n ? 'lineTo' : 'moveTo'](p[0], p[1]); }); g.stroke();
      });
    }
    for (i = 0; i < 13; i++) { // basalt columns with embers between them, by the hedge
      x = LX + W + 24 + rng() * 116; y = LY + 40 + i * 43 + rng() * 12;
      soft(g, '255,130,50', x, y - 6, 46, 26, 0.5);
      for (k = -1; k <= 1; k++) {
        var hh = 22 + rng() * 24 - Math.abs(k) * 7, bx = x + k * 14;
        g.fillStyle = k > 0 ? '#4d475c' : '#686178'; g.strokeStyle = 'rgba(30,18,34,0.9)'; g.lineWidth = 2;
        g.beginPath(); g.rect(bx - 7, y - hh, 14, hh); g.fill(); g.stroke();
        g.fillStyle = '#8f889e'; g.beginPath(); g.ellipse(bx, y - hh, 7, 3.2, 0, 0, TAU); g.fill(); g.stroke();
      }
    }
    soft(g, '255,120,40', c.STAGE_W * 0.72, 96, 330, 60, 0.4); // the caldera glows behind the fence
  };

  THEMES.citadel = function (g, rng, rules) { // Gloom Citadel: a courtyard at night, slabs of blue stone and a black castle behind the fence
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, W = c.COLS * c.TILE_W, H = c.ROWS * c.TILE_H, i, x, y;
    grade(g, 'multiply', '#a79cc8');
    grade(g, 'source-over', 'rgba(52,34,92,0.2)');
    for (var r = 0; r < c.ROWS; r++) for (var col = 0; col < c.COLS; col++) { // paving, one slab per tile so the grid stays readable
      x = LX + col * c.TILE_W; y = LY + r * c.TILE_H;
      g.fillStyle = (r + col) % 2 ? 'rgba(112,108,158,0.62)' : 'rgba(92,88,138,0.62)'; roundRect(g, x + 2, y + 2, c.TILE_W - 4, c.TILE_H - 4, 9); g.fill();
      g.strokeStyle = 'rgba(204,198,240,0.2)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 10, y + 5); g.lineTo(x + c.TILE_W - 10, y + 5); g.stroke();
      if (rng() < 0.3) { g.strokeStyle = 'rgba(38,28,72,0.4)'; g.beginPath(); g.moveTo(x + 14 + rng() * 40, y + 8); g.lineTo(x + 24 + rng() * 40, y + 30); g.lineTo(x + 18 + rng() * 40, y + 50); g.stroke(); }
      if (rng() < 0.3) { g.fillStyle = 'rgba(104,142,104,0.42)'; g.beginPath(); g.ellipse(x + 16 + rng() * 66, y + c.TILE_H - 9, 15, 5, 0, 0, TAU); g.fill(); }
    }
    for (i = 0; i < 5; i++) { // broken pillars by the hedge, each with a violet lamp
      x = LX + W + 58 + (i % 2) * 54; y = LY + 92 + i * 108;
      soft(g, '180,120,255', x, y - 62, 48, 42, 0.6);
      g.strokeStyle = 'rgba(28,18,50,0.95)'; g.lineWidth = 3;
      g.fillStyle = '#6d668f'; g.beginPath(); g.rect(x - 13, y - 46, 26, 46); g.fill(); g.stroke();
      g.fillStyle = '#4b4470'; g.fillRect(x + 4, y - 44, 7, 43);
      g.fillStyle = '#8a83ac'; g.beginPath(); g.rect(x - 19, y - 54, 38, 10); g.fill(); g.stroke(); g.beginPath(); g.rect(x - 19, y - 4, 38, 10); g.fill(); g.stroke();
      g.fillStyle = '#e6c8ff'; g.beginPath(); g.moveTo(x, y - 82); g.lineTo(x + 8, y - 66); g.lineTo(x, y - 55); g.lineTo(x - 8, y - 66); g.closePath(); g.fill(); g.stroke();
    }
  };

  /** A shadow gate: a stone arch with a whirl inside. Its state shows in the shape: shut has bars, jammed has boards and a clock ring, opening has a wide whirl. */
  Renderer.prototype._gate = function (ctx, g, G, time, now, still) {
    var b = tile(g.row, g.col), x = b.x + b.w / 2, y = b.y + b.h - 14, i, open = now - g.openT < 0.6, jam = g.jam > 0;
    var u = g.warned ? 1 - clamp(g.t / G.warn, 0, 1) : open ? 1 : 0, live = !g.shut && !jam;
    shadow(ctx, x, y, 44, 11, 1);
    if (g.warned) {
      var p = still ? 0.7 : 0.5 + 0.5 * Math.sin(time * 12);
      ctx.fillStyle = 'rgba(190,110,255,' + (0.14 + 0.2 * p).toFixed(3) + ')'; ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6);
      ctx.strokeStyle = 'rgba(255,236,150,' + (0.6 + 0.4 * p).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]); roundRect(ctx, b.x + 5, b.y + 5, b.w - 10, b.h - 10, 12); ctx.stroke(); ctx.setLineDash([]);
    }
    if (live) soft(ctx, '176,96,255', x, y - 40, 58 + 26 * u, 56 + 20 * u, 0.5 + 0.4 * u);
    ctx.save(); ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - 25, y); ctx.lineTo(x - 25, y - 44); ctx.arc(x, y - 44, 25, Math.PI, 0); ctx.lineTo(x + 25, y); ctx.closePath();
    ctx.fillStyle = live ? '#1a0a38' : '#241d38'; ctx.fill();
    ctx.save(); ctx.clip();
    if (live) for (i = 0; i < 3; i++) { // the whirl
      var a = (still ? 0 : time * (1.6 + u * 4)) + i * TAU / 3;
      ctx.strokeStyle = ['#b46cff', '#7a3fe0', '#f0c8ff'][i]; ctx.lineWidth = 5 + 3 * u;
      ctx.beginPath(); for (var k = 0; k <= 14; k++) { var q = k / 14, rr = 4 + q * (22 + 10 * u), an = a + q * 4; ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(an) * rr, y - 38 + Math.sin(an) * rr * 1.3); } ctx.stroke();
    }
    if (g.shut) { ctx.strokeStyle = '#8f88a8'; ctx.lineWidth = 5; ctx.beginPath(); for (i = -1; i < 2; i++) { ctx.moveTo(x + i * 14, y - 72); ctx.lineTo(x + i * 14, y); } ctx.moveTo(x - 25, y - 24); ctx.lineTo(x + 25, y - 24); ctx.moveTo(x - 25, y - 48); ctx.lineTo(x + 25, y - 48); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#1c1232'; ctx.lineWidth = 17; ctx.beginPath(); ctx.moveTo(x - 32, y + 2); ctx.lineTo(x - 32, y - 44); ctx.arc(x, y - 44, 32, Math.PI, 0); ctx.lineTo(x + 32, y + 2); ctx.stroke();
    ctx.strokeStyle = '#7d76a0'; ctx.lineWidth = 11; ctx.stroke();
    ctx.strokeStyle = '#1c1232'; ctx.lineWidth = 2.4; ctx.beginPath();
    [-30, -14].forEach(function (h) { ctx.moveTo(x - 38, y + h); ctx.lineTo(x - 26, y + h); ctx.moveTo(x + 26, y + h); ctx.lineTo(x + 38, y + h); });
    [0.78, 0.6, 0.4, 0.22].forEach(function (s) { ctx.moveTo(x + Math.cos(-Math.PI * s) * 26, y - 44 + Math.sin(-Math.PI * s) * 26); ctx.lineTo(x + Math.cos(-Math.PI * s) * 38, y - 44 + Math.sin(-Math.PI * s) * 38); }); ctx.stroke();
    ctx.fillStyle = live ? '#c98aff' : '#6a6480'; ctx.strokeStyle = '#1c1232'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y - 90); ctx.lineTo(x + 9, y - 78); ctx.lineTo(x, y - 66); ctx.lineTo(x - 9, y - 78); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (jam) {
      [[-1, 1], [1, -1]].forEach(function (s) { ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(x - 36, y - 38 + s[0] * 24); ctx.lineTo(x + 36, y - 38 + s[1] * 24); ctx.stroke(); ctx.strokeStyle = '#a8743c'; ctx.lineWidth = 8.5; ctx.stroke(); });
      ctx.strokeStyle = 'rgba(20,10,36,0.7)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y - 38, 13, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#ffc04a'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(x, y - 38, 13, -Math.PI / 2, -Math.PI / 2 + TAU * g.jam / BB.CFG.HAZARDS.GLOOM.gateJam); ctx.stroke();
    }
    ctx.restore();
  };

  /** A sprout under a hex: a violet veil, a turning ring and sleepy letters. */
  Renderer.prototype._hexOn = function (ctx, d, x, y, time) {
    var still = setting('reducedMotion', false), k = d.hexT / (d.hexTotal || 1), i;
    soft(ctx, '120,60,190', x, y - 44, 50, 56, 0.72);
    ctx.save(); ctx.translate(x, y - 2); ctx.scale(1, 0.34); if (!still) ctx.rotate(time * 1.4);
    ctx.strokeStyle = '#7fe0c8'; ctx.lineWidth = 5; ctx.setLineDash([14, 9]); ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.lineJoin = 'round'; ctx.textAlign = 'center';
    for (i = 0; i < 3; i++) {
      var u = still ? 0.2 + i * 0.3 : (time * 0.45 + i / 3) % 1;
      ctx.globalAlpha = still ? 1 : Math.sin(u * Math.PI); ctx.font = '900 ' + Math.round(15 + u * 12) + 'px "Trebuchet MS", sans-serif';
      ctx.strokeStyle = '#24133f'; ctx.lineWidth = 5; ctx.strokeText('Z', x + 14 + u * 20, y - 78 - u * 34); ctx.fillStyle = '#c9fff0'; ctx.fillText('Z', x + 14 + u * 20, y - 78 - u * 34);
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(20,10,36,0.75)'; roundRect(ctx, x - 24, y + 2, 48, 8, 4); ctx.fill();
    ctx.fillStyle = '#7fe0c8'; roundRect(ctx, x - 22, y + 4, Math.max(4, 44 * k), 4, 2); ctx.fill();
  };

  Renderer.prototype._gloomFx = function (ctx, f, t, time) {
    var x = f.x, y = f.y, i;
    ctx.save(); ctx.lineCap = 'round';
    if (f.type === 'lance') {
      var k = 1 - t, w = Math.sin(Math.min(1, t * 5) * Math.PI / 2) * k, calm = setting('reduceFlashes', false) ? 0.55 : 1;
      [['rgba(255,190,60,', 34, 0.35], ['rgba(255,226,120,', 20, 0.7], ['rgba(255,255,240,', 9, 1]].forEach(function (s) {
        ctx.strokeStyle = s[0] + (s[2] * k * calm).toFixed(3) + ')'; ctx.lineWidth = Math.max(0.5, s[1] * w); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(f.x1, y); ctx.stroke();
      });
      ctx.fillStyle = 'rgba(255,240,170,' + k.toFixed(3) + ')';
      for (i = 0; i < 9; i++) star4(ctx, x + (f.x1 - x) * (i + 0.5) / 9, y + (hash(f.x + i) - 0.5) * 40 * (0.4 + t), 5 * k + 1);
      soft(ctx, '255,236,150', x, y, 40 * k + 6, 36 * k + 6, 0.9 * k);
    } else { // hex: a violet spark on a crooked line
      var u = Math.min(1, t * 1.8);
      ctx.globalAlpha = 1 - t;
      for (i = 0; i < 12; i++) {
        var q = u * i / 11, px = x + (f.x1 - x) * q, py = y + (f.y1 - y) * q - Math.sin(q * Math.PI) * 46 + Math.sin(i * 2.4 + time * 12) * 5;
        ctx.fillStyle = i % 2 ? '#7fe0c8' : '#b46cff'; ctx.beginPath(); ctx.arc(px, py, 3 + i * 0.5, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  };

  /** A fire vent: a ring of cooled lava around a glowing crack. Drawn into the background; the fire itself is live. */
  function paintVent(g, t) {
    var b = tile(t[0], t[1]), cx = b.x + b.w / 2, cy = b.y + b.h * 0.7, i;
    soft(g, '255,120,40', cx, cy, 56, 34, 0.55);
    g.fillStyle = '#3a2b34'; g.strokeStyle = 'rgba(30,16,24,0.95)'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(cx, cy, 40, 20, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#e2521c'; g.beginPath(); g.ellipse(cx, cy + 1, 27, 11.5, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffb13c'; g.beginPath(); g.ellipse(cx, cy + 2, 17, 6.5, 0, 0, TAU); g.fill();
    for (i = 0; i < 9; i++) {
      var a = i / 9 * TAU + 0.2, px = cx + Math.cos(a) * 36, py = cy + Math.sin(a) * 17;
      g.fillStyle = i % 2 ? '#6a6072' : '#554c60'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(px, py - 2, 9.5, 6.5, a, 0, TAU); g.fill(); g.stroke();
    }
  }

  /** Light wells (Crystal Canopy): a bright ring of crystal in the ground. */
  function paintWell(g, t) {
    var b = tile(t[0], t[1]), cx = b.x + b.w / 2, cy = b.y + b.h * 0.72, i;
    soft(g, '190,250,255', cx, cy, 58, 36, 0.9);
    g.fillStyle = 'rgba(214,252,255,0.55)'; g.beginPath(); g.ellipse(cx, cy, 38, 17, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(60,120,170,0.8)'; g.lineWidth = 3; g.stroke();
    for (i = 0; i < 8; i++) {
      var a = i / 8 * TAU, px = cx + Math.cos(a) * 40, py = cy + Math.sin(a) * 18;
      g.fillStyle = i % 2 ? '#9be8f5' : '#c9b0ff'; g.strokeStyle = 'rgba(40,40,96,0.8)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(px - 5, py + 3); g.lineTo(px, py - 10); g.lineTo(px + 5, py + 3); g.closePath(); g.fill(); g.stroke();
    }
  }

  K.THEMES = THEMES; K.grade = grade; // js/render-expedition.js adds five more themes

  Renderer.prototype._paintTheme = function (g, rules) {
    var paint = THEMES[rules.theme];
    if (!paint) return;
    g.save();
    try { paint(g, makeRng(77 + rules.theme.length * 991), rules); (rules.wells || []).forEach(function (t) { paintWell(g, t); }); ((rules.vents || {}).tiles || []).forEach(function (t) { paintVent(g, t); }); } catch (err) { this.lastError = err; }
    g.restore();
  };

  // ---------------------------------------------------------------- under the actors
  Renderer.prototype._challengeUnder = function (ctx, game, time) {
    var hz = game.hz, r = rulesOf(game), still = setting('reducedMotion', false), self = this;
    if (!hz || !r) return;
    if (r.platform) this._platform(ctx, game, time, still);
    if (r.links) this._bridgeArrows(ctx, r, time, still);
    (r.wells || []).forEach(function (t, i) { // motes rise from a light well
      var b = tile(t[0], t[1]), n = still ? 2 : 4;
      ctx.fillStyle = 'rgba(224,252,255,0.9)';
      for (var k = 0; k < n; k++) {
        var u = still ? 0.4 + k * 0.2 : (time * 0.35 + hash(i * 5 + k)) % 1;
        ctx.globalAlpha = Math.sin(u * Math.PI); star4(ctx, b.x + 24 + hash(i * 9 + k) * 52, b.y + b.h * 0.72 - u * 74, 4);
      }
      ctx.globalAlpha = 1;
    });
    if (r.eclipse) game.defenders.forEach(function (d) { // how far a light reaches
      var R = !d.dead && !(d.hexT > 0) && d.stats && d.stats.lightRadius, c = C();
      if (!R) return;
      soft(ctx, '255,232,140', d.x, d.y - 26, (R + 0.5) * c.TILE_W * 1.1, (R + 0.5) * c.TILE_H * 1.1, hz.dark ? 0.6 : 0.25);
      ctx.strokeStyle = 'rgba(255,236,150,' + (hz.dark ? 0.75 : 0.35) + ')'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 8]);
      roundRect(ctx, d.x - (R + 0.5) * c.TILE_W + 4, c.LAWN_Y + (d.row - R) * c.TILE_H + 4, (R * 2 + 1) * c.TILE_W - 8, (R * 2 + 1) * c.TILE_H - 8, 18); ctx.stroke(); ctx.setLineDash([]);
    });
    (hz.gates || []).forEach(function (g) { self._gate(ctx, g, r.gates, time, game.time, still); });
    (hz.vents || []).forEach(function (v) { self._vent(ctx, v, r.vents, time, still); });
    (hz.embers || []).forEach(function (o) { self._embers(ctx, o, time, still); });
    for (var k in hz.poison) this._sludge(ctx, hz.poison[k], time, still);
    if (r.moon && r.moon.beam) this._moonbeam(ctx, game, time, still);
    game.defenders.forEach(function (d) { // lantern light
      var st = !d.dead && game._defStats(d.type);
      if (!st || !st.warmRadius) return;
      var c = C(), R = (st.warmRadius + 0.5);
      soft(ctx, '255,170,70', d.x, d.y - 26, R * c.TILE_W * 1.05, R * c.TILE_H * 1.05, 0.42 + (still ? 0 : 0.05 * Math.sin(time * 5 + d.id)));
      ctx.strokeStyle = 'rgba(255,196,110,0.4)'; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
      roundRect(ctx, d.x - R * c.TILE_W + 4, c.LAWN_Y + (d.row - st.warmRadius) * c.TILE_H + 4, R * 2 * c.TILE_W - 8, R * 2 * c.TILE_H - 8, 18); ctx.stroke();
      ctx.setLineDash([]);
    });
  };

  Renderer.prototype._sludge = function (ctx, p, time, still) {
    var b = tile(p.row, p.col), cx = b.x + b.w / 2, cy = b.y + b.h * 0.6, seed = p.row * 13 + p.col * 7, i;
    var warn = p.warn > 0, k = warn ? 0.35 + 0.2 * Math.min(1, p.t) : Math.min(1, 0.55 + p.t * 0.2), fade = Math.min(1, p.life / 2);
    ctx.save();
    ctx.globalAlpha = fade * (warn ? 0.6 + (still ? 0 : 0.25 * Math.sin(time * 9)) : 0.9);
    ctx.fillStyle = '#4b5f14';
    ctx.beginPath();
    for (i = 0; i <= 36; i++) {
      var a = i / 36 * TAU, rr = 1 + 0.14 * Math.sin(a * 3 + seed) + (still ? 0 : 0.03 * Math.sin(time * 2 + a * 4 + seed));
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 47 * k * rr, cy + Math.sin(a) * 40 * k * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = warn ? '#ffe15a' : '#a8d62c'; ctx.lineWidth = warn ? 3 : 4; if (warn) ctx.setLineDash([7, 6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(176,222,52,0.55)'; ctx.beginPath(); ctx.ellipse(cx - 6, cy - 5, 27 * k, 18 * k, 0, 0, TAU); ctx.fill();
    for (i = 0; i < 5; i++) { // bubbles
      var h = hash(seed + i * 5), u = still ? 0.5 : (time * (0.5 + h * 0.5) + h) % 1, br = (3 + h * 4) * (u < 0.85 ? u / 0.85 : 1.25);
      ctx.fillStyle = u < 0.85 ? 'rgba(226,255,120,0.8)' : 'rgba(226,255,120,0.3)';
      ctx.beginPath(); ctx.arc(cx + (hash(seed + i) - 0.5) * 62 * k, cy + (hash(seed + 9 + i) - 0.5) * 48 * k, br, 0, TAU); ctx.fill();
    }
    ctx.restore();
  };

  /** One tongue of flame standing on (x, y), h high. */
  function flame(ctx, x, y, w, h, time, seed, still) {
    var sway = still ? 0 : Math.sin(time * 9 + seed * 2.1) * w * 0.28;
    [['#f0541e', 1], ['#ff9a2e', 0.72], ['#ffe68a', 0.4]].forEach(function (s) {
      var a = w * s[1], b = h * (0.35 + 0.65 * s[1]);
      ctx.fillStyle = s[0]; ctx.beginPath(); ctx.moveTo(x - a / 2, y);
      ctx.quadraticCurveTo(x - a * 0.75, y - b * 0.45, x + sway * s[1], y - b);
      ctx.quadraticCurveTo(x + a * 0.75, y - b * 0.45, x + a / 2, y);
      ctx.quadraticCurveTo(x, y + a * 0.22, x - a / 2, y); ctx.fill();
    });
  }

  /** Vents: a dashed ring fills up before the eruption (shape, not only colour), then flames fill the tile. */
  Renderer.prototype._vent = function (ctx, v, V, time, still) {
    var b = tile(v.row, v.col), cx = b.x + b.w / 2, cy = b.y + b.h * 0.7, i;
    if (v.on) {
      var k = Math.min(1, (V.burn - v.t) / 0.25, v.t / 0.3 + 0.25);
      soft(ctx, '255,140,50', cx, cy - 26, 74, 66, 0.75 * k);
      ctx.fillStyle = 'rgba(255,110,40,0.22)'; ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6);
      for (i = 0; i < 5; i++) flame(ctx, cx - 32 + i * 16, cy + (i % 2 ? 9 : 3), 24, (52 + 30 * hash(i * 3 + v.col) + (still ? 0 : 12 * Math.sin(time * 11 + i * 1.7))) * k, time, i + v.row, still);
      return;
    }
    if (v.t < V.warn) {
      var u = 1 - v.t / V.warn, p = still ? 0.7 : 0.5 + 0.5 * Math.sin(time * 12);
      ctx.fillStyle = 'rgba(255,120,40,' + (0.12 + 0.16 * p).toFixed(3) + ')'; ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
      ctx.strokeStyle = 'rgba(255,236,150,' + (0.6 + 0.4 * p).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
      roundRect(ctx, b.x + 6, b.y + 6, b.w - 12, b.h - 12, 12); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(cx, cy, 33, 15, 0, -Math.PI / 2, -Math.PI / 2 + TAU * u); ctx.stroke();
    }
    var n = v.t < V.warn ? 5 : 2;
    for (i = 0; i < n; i++) { // rising sparks
      var h = hash(i * 5 + v.col * 3 + v.row), q = still ? 0.4 : (time * (0.5 + h * 0.6) + h) % 1;
      ctx.fillStyle = 'rgba(255,' + Math.round(210 - 90 * q) + ',90,' + (1 - q).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(cx - 20 + h * 40, cy - q * 58, 3.2 - q * 1.6, 0, TAU); ctx.fill();
    }
  };

  /** Where a Phoenix Bloom fell: a pile of ash with a ring that closes until it grows back. */
  Renderer.prototype._embers = function (ctx, o, time, still) {
    var x = colX(o.col), y = rowY(o.row), k = 1 - o.t / o.total, i;
    soft(ctx, '255,130,50', x, y - 8, 46, 24, 0.35 + 0.4 * k);
    ctx.fillStyle = '#5f5866'; ctx.strokeStyle = '#2c222e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 30, y + 2); ctx.quadraticCurveTo(x - 18, y - 16, x, y - 18); ctx.quadraticCurveTo(x + 20, y - 15, x + 30, y + 2); ctx.quadraticCurveTo(x, y + 9, x - 30, y + 2); ctx.fill(); ctx.stroke();
    for (i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#ff8a2a' : '#ffd45a'; ctx.globalAlpha = still ? 0.9 : 0.55 + 0.45 * Math.sin(time * 4 + i * 2); ctx.beginPath(); ctx.arc(x - 14 + i * 9, y - 5 - (i % 2) * 5, 3, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (k > 0.75) flame(ctx, x, y - 12, 15 * k, 34 * k, time, o.col, still);
    ctx.strokeStyle = 'rgba(30,16,20,0.55)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y - 58, 12, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffc04a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y - 58, 12, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
  };

  /** Ash on a sprout, scorch marks after fire, and the glint of a Basalt Bud that kept the fire off. */
  Renderer.prototype._ashOn = function (ctx, d, x, y, now, time) {
    var still = setting('reducedMotion', false), i;
    if (d.guardedAt != null && now - d.guardedAt < 0.45) {
      var g = 1 - (now - d.guardedAt) / 0.45;
      ctx.strokeStyle = 'rgba(214,206,232,' + (0.9 * g).toFixed(3) + ')'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y - 44, 46, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    }
    if (d.burntAt != null && now - d.burntAt < 0.8) {
      for (i = 0; i < 3; i++) flame(ctx, x - 20 + i * 20, y - 4 - (i % 2) * 14, 13, 28 * (1 - (now - d.burntAt) / 0.8), time, i + d.id, still);
    }
    if (!(d.ash > 0)) return;
    var a = Math.min(1, d.ash / 1.5);
    ctx.save(); ctx.globalAlpha = 0.9 * a;
    ctx.fillStyle = '#b9b2bd'; ctx.strokeStyle = '#6b6272'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - 32, y - 56);
    ctx.bezierCurveTo(x - 34, y - 84, x - 14, y - 98, x + 2, y - 96); ctx.bezierCurveTo(x + 24, y - 96, x + 36, y - 78, x + 31, y - 55);
    ctx.quadraticCurveTo(x + 24, y - 66, x + 18, y - 57); ctx.quadraticCurveTo(x + 9, y - 70, x + 2, y - 58); ctx.quadraticCurveTo(x - 8, y - 70, x - 15, y - 57); ctx.quadraticCurveTo(x - 24, y - 68, x - 32, y - 56);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ded9e2'; ctx.beginPath(); ctx.ellipse(x - 8, y - 84, 13, 5.5, -0.35, 0, TAU); ctx.fill();
    // a hand-sized hint that it can be brushed off
    var p = still ? 0 : Math.sin(time * 5) * 5;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 15 + p, y - 106); ctx.lineTo(x + 15 + p, y - 106); ctx.moveTo(x + 8 + p, y - 113); ctx.lineTo(x + 16 + p, y - 106); ctx.lineTo(x + 8 + p, y - 99); ctx.stroke();
    ctx.restore();
  };

  /** Torch light, a shell that is closing, and the deep breath before a puff of fire. */
  Renderer.prototype._heatOn = function (ctx, e, x, y, h, time) {
    var still = setting('reducedMotion', false), i, c = C();
    if (e.torch) {
      soft(ctx, '255,170,70', x - 28, y - h * 0.86, 46, 40, 0.55 + (still ? 0 : 0.12 * Math.sin(time * 9 + e.id)));
      var R = e.stats.torch.reach * c.TILE_W;
      ctx.strokeStyle = 'rgba(255,190,90,0.4)'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 9]);
      ctx.beginPath(); ctx.ellipse(x, y - 4, R, 24, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    if (e.mending) for (i = 0; i < 4; i++) {
      var u = still ? 0.5 : (time * 1.4 + i / 4) % 1, a = i * 1.7 + e.id;
      ctx.fillStyle = 'rgba(255,190,80,' + u.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 44 * (1 - u), y - h * 0.86 + Math.sin(a) * 34 * (1 - u), 3.6, 0, TAU); ctx.fill();
    }
    if (e.puffW > 0) {
      var k = 1 - e.puffW / e.stats.puff.warn;
      soft(ctx, '255,150,50', x - 40, y - h * 0.5, 16 + 22 * k, 14 + 18 * k, 0.9);
      ctx.fillStyle = '#ffe68a'; ctx.beginPath(); ctx.arc(x - 42, y - h * 0.5, 3 + 7 * k, 0, TAU); ctx.fill();
    }
    if (e.pyre) soft(ctx, '255,120,40', x - 8, y - h * 0.4, 70, 56, still ? 0.6 : 0.5 + 0.3 * Math.sin(time * 14));
  };

  Renderer.prototype._emberFx = function (ctx, f, t, time) {
    var still = setting('reducedMotion', false), seed = num(f.id, 1), x = f.x, y = f.y, i, u, a;
    if (f.type === 'fireWarn') { // a column that is about to burn
      var b = tile(f.row, f.col), p = still ? 0.7 : 0.5 + 0.5 * Math.sin(time * 12);
      ctx.fillStyle = 'rgba(255,90,30,' + (0.1 + 0.16 * p + 0.1 * t).toFixed(3) + ')'; ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6);
      ctx.strokeStyle = 'rgba(255,232,140,' + (0.55 + 0.45 * p).toFixed(3) + ')'; ctx.lineWidth = 3.5; ctx.setLineDash([10, 7]);
      roundRect(ctx, b.x + 6, b.y + 6, b.w - 12, b.h - 12, 12); ctx.stroke(); ctx.setLineDash([]);
      flame(ctx, b.x + b.w / 2, b.y + b.h - 14, 14 + 12 * t, 18 + 26 * t, time, f.row, still);
    } else if (f.type === 'fire') {
      soft(ctx, '255,160,60', x, y, f.r * (0.7 + 0.5 * t), f.r * (0.55 + 0.35 * t), 0.85 * (1 - t));
      for (i = 0; i < 9; i++) {
        a = i / 9 * TAU + hash(seed + i); u = f.r * (0.15 + 0.6 * Math.min(1, t * 2)) * (0.6 + 0.4 * hash(seed + i + 3));
        flame(ctx, x + Math.cos(a) * u, y + 14 + Math.sin(a) * u * 0.4, 22 * (1 - t) + 3, (40 + 26 * hash(seed + i + 7)) * (1 - t), time, i, still);
      }
    } else if (f.type === 'puff') {
      var len = x - f.x1;
      for (i = 0; i < 12; i++) {
        u = clamp(t * 1.7 - i * 0.05, 0, 1);
        if (u <= 0) continue;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = i % 3 === 0 ? '#ffe68a' : i % 3 === 1 ? '#ff9a2e' : '#f0541e';
        ctx.beginPath(); ctx.arc(x - u * len, y + (hash(seed + i) - 0.5) * 34 * u, 7 + 13 * u, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (f.type === 'gust') {
      ctx.lineCap = 'round';
      for (i = 0; i < 7; i++) {
        u = clamp(t * 1.5 - i * 0.07, 0, 1); var gx = x + u * (f.x1 - x), gy = y - 34 + i * 13;
        ctx.strokeStyle = 'rgba(' + (i % 2 ? '255,255,255' : '196,226,250') + ',' + (0.85 * Math.sin(u * Math.PI)).toFixed(3) + ')'; ctx.lineWidth = 5 - (i % 3);
        ctx.beginPath(); ctx.moveTo(Math.max(x, gx - 90), gy); ctx.quadraticCurveTo(gx - 40, gy - 10, gx, gy);
        if (i % 2) ctx.arc(gx, gy - 9, 9, Math.PI / 2, -Math.PI * 0.8, true);
        ctx.stroke();
      }
    } else { // ash comes down on one sprout
      for (i = 0; i < 14; i++) {
        u = clamp(t * 1.4 - hash(seed + i) * 0.4, 0, 1);
        ctx.fillStyle = 'rgba(' + (i % 2 ? '196,188,200' : '142,132,148') + ',' + (0.9 * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(x - 34 + hash(seed + i * 3) * 68, y - 120 + u * 110, 7, 4.5, i, 0, TAU); ctx.fill();
      }
    }
  };

  /** Smoothed left edge (in columns) of the moonbeam. */
  Renderer.prototype._beamX = function (game, time, still) {
    var b = game.hz.beam, M = this.beamAt;
    if (!M || M.run !== game.runId || time < M.t || still) M = this.beamAt = { run: game.runId, x: b, t: time };
    M.x += (b - M.x) * Math.min(1, (time - M.t) * 3);
    M.t = time;
    return M.x;
  };

  Renderer.prototype._moonbeam = function (ctx, game, time, still) {
    var c = C(), B = game.rules.moon.beam, x = c.LAWN_X + this._beamX(game, time, still) * c.TILE_W, w = B.width * c.TILE_W, H = c.ROWS * c.TILE_H;
    var g = ctx.createLinearGradient(x - 14, 0, x + w + 14, 0);
    g.addColorStop(0, 'rgba(190,214,255,0)'); g.addColorStop(0.1, 'rgba(200,222,255,0.34)'); g.addColorStop(0.5, 'rgba(226,238,255,0.42)');
    g.addColorStop(0.9, 'rgba(200,222,255,0.34)'); g.addColorStop(1, 'rgba(190,214,255,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 14, c.LAWN_Y, w + 28, H);
    ctx.strokeStyle = 'rgba(236,244,255,0.75)'; ctx.lineWidth = 2; ctx.strokeRect(x, c.LAWN_Y + 1, w, H - 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (var i = 0; i < 12; i++) {
      var u = still ? hash(i) : (hash(i) + time * 0.05) % 1;
      ctx.globalAlpha = Math.sin(u * Math.PI);
      star4(ctx, x + hash(i + 20) * w, c.LAWN_Y + u * H, 3 + hash(i + 40) * 3);
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype._bridgeArrows = function (ctx, r, time, still) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    r.links.forEach(function (L) {
      L.to.forEach(function (to) {
        var x = colX(L.col), y = rowY(L.row) - 34, d = Math.sign(to - L.row), u = still ? 0.5 : (time * 0.8) % 1;
        ctx.strokeStyle = 'rgba(255,240,170,' + (0.35 + 0.5 * Math.sin(u * Math.PI)).toFixed(3) + ')'; ctx.lineWidth = 6;
        ctx.beginPath();
        if (d) { y += d * (18 + u * 22); ctx.moveTo(x - 13, y - d * 9); ctx.lineTo(x, y + d * 5); ctx.lineTo(x + 13, y - d * 9); }
        else { x -= 18 + u * 20; ctx.moveTo(x + 9, y - 13); ctx.lineTo(x - 5, y); ctx.lineTo(x + 9, y + 13); }
        ctx.stroke();
      });
    });
  };

  Renderer.prototype._platform = function (ctx, game, time, still) {
    var c = C(), P = game.rules.platform, hz = game.hz, T = (BB.CFG.HAZARDS || {}).SKY.slideTime;
    var row = P.rows[hz.at], x0 = c.LAWN_X + P.cols[0] * c.TILE_W, w = P.cols.length * c.TILE_W;
    var k = hz.slidAt != null && !still ? clamp((game.time - hz.slidAt) / T, 0, 1) : 1;
    var y = c.LAWN_Y + (row + (hz.slidAt != null ? (hz.slidFrom - row) * (1 - k) : 0)) * c.TILE_H;
    // where it goes next
    var next = P.rows[(hz.at + 1) % P.rows.length], soon = hz.platWarned;
    ctx.setLineDash([10, 9]); ctx.lineWidth = soon ? 4 : 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,' + (soon ? 0.6 + 0.35 * Math.sin(time * 9) : 0.45).toFixed(3) + ')';
    roundRect(ctx, x0 + 8, c.LAWN_Y + next * c.TILE_H + 10, w - 16, c.TILE_H - 22, 20); ctx.stroke(); ctx.setLineDash([]);
    if (soon && !still) y += Math.sin(time * 30) * 1.2;
    soft(ctx, '30,70,110', x0 + w / 2, y + c.TILE_H + 4, w * 0.5, 16, 0.4);
    ctx.fillStyle = '#7a4d2a';
    ctx.beginPath(); ctx.moveTo(x0 + 6, y + 70); ctx.quadraticCurveTo(x0 + w * 0.3, y + c.TILE_H + 16, x0 + w * 0.5, y + c.TILE_H + 4);
    ctx.quadraticCurveTo(x0 + w * 0.72, y + c.TILE_H + 18, x0 + w - 6, y + 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#58a63c'; roundRect(ctx, x0 + 3, y + 6, w - 6, c.TILE_H - 22, 24); ctx.fill();
    ctx.fillStyle = '#7cc653'; roundRect(ctx, x0 + 9, y + 10, w - 18, c.TILE_H - 38, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(40,90,24,0.55)'; ctx.lineWidth = 2;
    for (var i = 1; i < P.cols.length; i++) { ctx.beginPath(); ctx.moveTo(x0 + i * c.TILE_W, y + 14); ctx.lineTo(x0 + i * c.TILE_W, y + c.TILE_H - 26); ctx.stroke(); }
  };

  // ---------------------------------------------------------------- on the actors
  /** Frost creeping over a sprout, and the ice block around a frozen one. */
  Renderer.prototype._coldOn = function (ctx, d, x, y, time) {
    var k = clamp(num(d.cold, 0), 0, 1);
    if (d.frozen) {
      ctx.save();
      ctx.fillStyle = 'rgba(176,226,255,0.55)'; ctx.strokeStyle = 'rgba(244,252,255,0.95)'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x - 35, y + 6); ctx.lineTo(x - 39, y - 52); ctx.lineTo(x - 22, y - 92); ctx.lineTo(x + 18, y - 97); ctx.lineTo(x + 38, y - 62); ctx.lineTo(x + 35, y + 6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 25, y - 46); ctx.lineTo(x - 14, y - 78); ctx.moveTo(x - 16, y - 36); ctx.lineTo(x - 8, y - 56); ctx.stroke();
      ctx.restore();
      return;
    }
    if (k < 0.25) return;
    // a small thermometer-like frost meter by the roots, plus flakes: shape and colour both tell how cold it is
    ctx.fillStyle = 'rgba(16,36,66,0.7)'; roundRect(ctx, x - 24, y + 5, 48, 7, 3.5); ctx.fill();
    ctx.fillStyle = k > 0.75 ? '#ffffff' : '#8fd6ff'; roundRect(ctx, x - 22.5, y + 6.5, Math.max(4, 45 * k), 4, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.3 + 0.6 * k).toFixed(3) + ')';
    for (var i = 0; i < Math.floor(k * 7); i++) star4(ctx, x - 26 + hash(d.id * 3 + i) * 52, y - 12 - hash(d.id * 7 + i) * 70, 3 + 3 * k);
  };

  /** Poisoned, frozen solid or held by thorns. */
  Renderer.prototype._ailments = function (ctx, e, x, y, h, time) {
    var i;
    if (e.holdT > 0) {
      ctx.save(); ctx.lineJoin = 'round';
      if (e.holdKind === 'thorn') {
        ctx.strokeStyle = '#5b4a52'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(x, y - 14, 30, 11, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#c4552e';
        for (i = 0; i < 6; i++) { var a = i / 6 * TAU; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 32, y - 14 + Math.sin(a) * 12, 3.4, 0, TAU); ctx.fill(); }
      } else if (e.holdKind === 'time') { // Pocket Watch
        ctx.fillStyle = '#fff6d2'; ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x + 24, y - h * 0.9, 12, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x + 24, y - h * 0.9 - 7); ctx.lineTo(x + 24, y - h * 0.9); ctx.lineTo(x + 29, y - h * 0.9 + 3); ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(176,226,255,0.55)'; ctx.strokeStyle = 'rgba(244,252,255,0.95)'; ctx.lineWidth = 3;
        roundRect(ctx, x - 36, y - h * 0.95, 72, h, 12); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    if (e.poisonT > 0) {
      for (i = 0; i < 4; i++) {
        var hh = hash(e.id * 5 + i), u = (time * 0.8 + hh) % 1;
        ctx.fillStyle = 'rgba(178,120,240,' + (0.85 * (1 - u)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - 20 + hh * 40, y - h * 0.3 - u * h * 0.7, 3 + 3 * u, 0, TAU); ctx.fill();
      }
    }
  };

  Renderer.prototype._breathFx = function (ctx, f, t, time) {
    var c = C(), a = tile(f.row, f.c0), x1 = a.x + (f.c1 - f.c0 + 1) * c.TILE_W, i;
    if (f.type === 'breathWarn') {
      ctx.fillStyle = 'rgba(150,220,255,' + (0.14 + 0.14 * t).toFixed(3) + ')'; ctx.fillRect(a.x, a.y, x1 - a.x, c.TILE_H);
      ctx.strokeStyle = 'rgba(236,250,255,' + (0.6 + 0.4 * Math.sin(time * 12)).toFixed(3) + ')'; ctx.lineWidth = 4; ctx.setLineDash([12, 8]);
      roundRect(ctx, a.x + 4, a.y + 4, x1 - a.x - 8, c.TILE_H - 8, 12); ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    for (i = 0; i < 26; i++) {
      var h = hash(i * 3 + f.row), u = clamp(t * 1.6 - h * 0.4, 0, 1);
      soft(ctx, '226,246,255', x1 - u * (x1 - a.x), a.y + 20 + hash(i + 50) * (c.TILE_H - 30), 34 + 30 * u, 22 + 14 * u, 0.7 * (1 - t));
    }
    ctx.fillStyle = 'rgba(255,255,255,' + (1 - t).toFixed(3) + ')';
    for (i = 0; i < 16; i++) star4(ctx, x1 - hash(i) * (x1 - a.x), a.y + hash(i + 9) * c.TILE_H, 4 + 4 * hash(i + 30));
  };

  // ---------------------------------------------------------------- over the actors
  Renderer.prototype._challengeOver = function (ctx, game, time) {
    var r = rulesOf(game), hz = game.hz, still = setting('reducedMotion', false), c = C(), i;
    if (!r || !hz) return;
    if (r.moon) this._darkness(ctx, game, time, still);
    if (r.eclipse) this._eclipse(ctx, game, time, still);
    if (r.cold) {
      if (hz.snap) {
        var vg = ctx.createRadialGradient(670, 415, 300, 670, 415, 760);
        vg.addColorStop(0, 'rgba(200,232,255,0)'); vg.addColorStop(1, 'rgba(214,240,255,0.6)');
        ctx.fillStyle = vg; ctx.fillRect(0, c.LAWN_Y - 12, c.STAGE_W, c.STAGE_H);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      var n = still ? 24 : hz.snap ? 110 : 46, vx = hz.snap ? 260 : 26, vy = hz.snap ? 210 : 46;
      for (i = 0; i < n; i++) {
        var h1 = hash(i * 3 + 5), h2 = hash(i * 7 + 2), tt = still ? 0 : time;
        var x = ((h1 * 1280 - tt * vx * (0.6 + h2)) % 1280 + 1280) % 1280, y = c.LAWN_Y - 10 + (h2 * 600 + tt * vy * (0.6 + h1)) % 600;
        ctx.beginPath(); ctx.arc(x, y, 1.4 + h1 * 2, 0, TAU); ctx.fill();
      }
    }
    if (r.theme === 'citadel') for (i = 0; i < (still ? 8 : 20); i++) { // violet motes
      var m1 = hash(i * 3 + 7), m2 = hash(i * 5 + 3), mv = still ? m2 : (m2 + time * (0.02 + m1 * 0.03)) % 1;
      ctx.fillStyle = 'rgba(' + (i % 3 ? '206,160,255' : '140,240,220') + ',' + (0.7 * Math.sin(mv * Math.PI)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(c.LAWN_X - 40 + m1 * 1040 + (still ? 0 : Math.sin(time * 0.7 + i) * 24), c.LAWN_Y + 580 * (1 - mv), 1.6 + m2 * 1.8, 0, TAU); ctx.fill();
    }
    if (r.theme === 'ember' || (r.theme === 'citadel' && (r.vents || r.ash))) { // sparks drift up; where ash falls, grey flakes drift down
      for (i = 0; i < (still ? 10 : 26); i++) {
        var e1 = hash(i * 3 + 1), e2 = hash(i * 7 + 4), ev = still ? e2 : (e2 + time * (0.05 + e1 * 0.06)) % 1;
        ctx.fillStyle = 'rgba(255,' + Math.round(150 + 80 * e1) + ',80,' + (0.75 * Math.sin(ev * Math.PI)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(c.LAWN_X - 60 + e1 * 1080 + (still ? 0 : Math.sin(time + i) * 14), c.LAWN_Y + 590 * (1 - ev), 1.4 + e2 * 1.8, 0, TAU); ctx.fill();
      }
      if (r.ash) for (i = 0; i < (still ? 14 : 34); i++) {
        var f1 = hash(i * 5 + 2), f2 = hash(i * 11 + 6), fv = still ? f2 : (f2 + time * (0.05 + f1 * 0.05)) % 1;
        ctx.fillStyle = 'rgba(206,198,210,0.6)';
        ctx.beginPath(); ctx.ellipse(c.LAWN_X - 40 + f1 * 1050 + (still ? 0 : Math.sin(time * 0.9 + i) * 20), c.LAWN_Y - 10 + 600 * fv, 3 + f2 * 2, 1.8 + f1, i + time * 0.6, 0, TAU); ctx.fill();
      }
    }
    if (r.theme === 'swamp' && !still) {
      for (i = 0; i < 7; i++) {
        var u = (hash(i + 3) + time * 0.012 * (1 + hash(i))) % 1;
        soft(ctx, '178,204,104', c.LAWN_X + u * 900, c.LAWN_Y + 40 + hash(i + 11) * 500, 150, 34, 0.22 * Math.sin(u * Math.PI));
      }
    }
  };

  /** An eclipse: the lawn goes dark except around the lights; Gloomlings in the gloom get a violet rim and glowing eyes, so they stay readable. */
  Renderer.prototype._eclipse = function (ctx, game, time, still) {
    var c = C(), hz = game.hz, W = this.darkF;
    if (hz.dark || (W && W.run === game.runId && W.k > 0.01)) {
      this._darkness(ctx, game, time, still, function (r, col) { return !hz.dark ? 0 : BB.Challenges.inLight(game, r, col) ? 0.03 : 0.56; });
      W = this.darkF; W.k = W.d.reduce(function (m, v) { return Math.max(m, v); }, 0);
      ctx.fillStyle = 'rgba(10,10,38,' + (W.k * 0.9).toFixed(3) + ')';
      ctx.fillRect(0, c.LAWN_Y, c.LAWN_X, c.STAGE_H - c.LAWN_Y);
      ctx.fillRect(c.LAWN_X + (c.COLS + 2) * c.TILE_W, c.LAWN_Y, c.STAGE_W, c.STAGE_H - c.LAWN_Y);
    }
    if (hz.darkWarned && !hz.dark) { ctx.fillStyle = 'rgba(30,14,66,' + (0.3 * clamp(1 - hz.darkT / game.rules.eclipse.warn, 0, 1)).toFixed(3) + ')'; ctx.fillRect(0, c.LAWN_Y, c.STAGE_W, c.STAGE_H - c.LAWN_Y); }
  };

  var SUB = 3; // darkness cells per tile side
  Renderer.prototype._darkness = function (ctx, game, time, still, shade) { // shade(row, col): how dark (0..1) in place of the moonlight
    var c = C(), hz = game.hz, D = this.darkF, w = (c.COLS + 2) * SUB, h = c.ROWS * SUB, fresh = false, r, col, i;
    if (!D || D.run !== game.runId || time < D.t) { D = this.darkF = { run: game.runId, t: time, d: [], cv: makeCanvas(w, h) }; fresh = true; }
    if (!D.cv) return;
    var step = fresh || still ? 1 : clamp((time - D.t) * 2.4, 0, 1);
    D.t = time;
    var g = D.cv.getContext('2d'), img = D.img || (D.img = g.createImageData(w, h)), lift = hz.dawnDone ? 0 : 1;
    for (r = 0; r < c.ROWS; r++) for (col = 0; col < c.COLS + 2; col++) {
      i = r * (c.COLS + 2) + col;
      var want = shade ? shade(r, col) : lift * (col < c.COLS && BB.Challenges.isLit(game, r, col) ? 0.06 : 0.83);
      D.d[i] = D.d[i] == null ? want : D.d[i] + clamp(want - D.d[i], -step, step);
    }
    for (var py = 0; py < h; py++) for (var px = 0; px < w; px++) {
      var k = (py * w + px) * 4;
      img.data[k] = 10; img.data[k + 1] = 10; img.data[k + 2] = 38;
      img.data[k + 3] = D.d[Math.floor(py / SUB) * (c.COLS + 2) + Math.floor(px / SUB)] * 255;
    }
    g.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(D.cv, c.LAWN_X, c.LAWN_Y, (c.COLS + 2) * c.TILE_W, c.ROWS * c.TILE_H);
    // eyes in the dark, so nothing is ever a complete surprise
    game.enemies.forEach(function (e) {
      if (e.dead || e.state === 'DYING') return;
      var ec = Math.floor((e.x - c.LAWN_X) / c.TILE_W);
      if (shade ? !BB.Challenges.inGloom(game, e) : ec < c.COLS && BB.Challenges.isLit(game, e.row, ec)) return;
      var blink = still ? 1 : Math.sin(time * 1.7 + e.id) > -0.93 ? 1 : 0.1, s = Math.min(1.6, e.scale || 1), ey = e.y - 58 * s;
      soft(ctx, '255,236,120', e.x - 10 * s, ey, 24 * s, 14 * s, 0.5);
      ctx.fillStyle = '#fff08a';
      ctx.beginPath(); ctx.ellipse(e.x - 18 * s, ey, 4 * s, 5 * s * blink, 0, 0, TAU); ctx.ellipse(e.x - 3 * s, ey, 4 * s, 5 * s * blink, 0, 0, TAU); ctx.fill();
    });
    // rustling grass where a Shade is about to rise
    hz.rising.forEach(function (u) {
      var b = tile(u.row, u.col), cx = b.x + b.w / 2, cy = rowY(u.row), p = still ? 0.6 : 0.5 + 0.5 * Math.sin(time * 10);
      ctx.strokeStyle = 'rgba(214,170,255,' + (0.5 + 0.5 * p).toFixed(3) + ')'; ctx.lineWidth = 4; ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.ellipse(cx, cy, 38, 14, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      soft(ctx, '150,90,230', cx, cy - 6, 50, 26, 0.5 + 0.3 * p);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 30px ' + K.FONT; ctx.textAlign = 'center'; ctx.fillText('!', cx, cy - 26 - p * 5);
    });
  };
})();
