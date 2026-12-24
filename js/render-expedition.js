/* Bloom Brigade: renderer, Expeditions (js/expeditions.js holds their rules).
 * Five more themes for the lawn, and the things a goal is about: crystals, the Guardian Bloom, rifts, crop beds and echoes.
 * Adds methods to BB.Renderer; js/render.js and js/render-challenge.js must load first.
 */
(function () {
  'use strict';
  var BB = window.BB, K = BB._renderKit;
  if (!BB.Renderer || !K || !K.THEMES) { if (window.console) console.error('[render] load js/render-challenge.js first'); return; }
  var C = K.C, Renderer = K.Renderer, THEMES = K.THEMES, clamp = K.clamp, hash = K.hash, num = K.num, rowY = K.rowY, colX = K.colX,
      roundRect = K.roundRect, setting = K.setting, soft = K.soft, star4 = K.star4, asset = K.asset, imgOk = K.imgOk, hpBar = K.hpBar, shadow = K.shadow, grade = K.grade;
  var TAU = Math.PI * 2;

  function lawn() { var c = C(); return { x: c.LAWN_X, y: c.LAWN_Y, w: c.COLS * c.TILE_W, h: c.ROWS * c.TILE_H, r: c.LAWN_X + c.COLS * c.TILE_W }; }
  function blobs(g, rng, L, n, colors, w, h) {
    for (var i = 0; i < n; i++) {
      g.fillStyle = colors[Math.floor(rng() * colors.length)];
      g.beginPath(); g.ellipse(L.x + rng() * L.w, L.y + rng() * L.h, w * (0.4 + rng()), h * (0.4 + rng()), 0, 0, TAU); g.fill();
    }
  }

  // ---------------------------------------------------------------- themes (static)
  THEMES.crystal = function (g, rng) { // a clearing at dusk, veined with sleeping crystal
    var L = lawn(), i, x, y;
    grade(g, 'multiply', '#b4b9ea');
    grade(g, 'source-over', 'rgba(52,40,120,0.14)');
    blobs(g, rng, L, 26, ['rgba(214,206,255,0.12)', 'rgba(60,46,130,0.12)'], 40, 13);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (i = 0; i < 9; i++) { // glowing veins in the ground
      x = L.x + rng() * (L.w - 160); y = L.y + 24 + rng() * (L.h - 48);
      g.beginPath(); g.moveTo(x, y);
      for (var k = 1; k < 6; k++) g.lineTo(x + k * 26, y + (rng() - 0.5) * 34);
      g.strokeStyle = 'rgba(166,226,255,0.22)'; g.lineWidth = 6; g.stroke();
      g.strokeStyle = 'rgba(232,250,255,0.5)'; g.lineWidth = 1.6; g.stroke();
    }
    for (i = 0; i < 15; i++) {
      x = L.r + 26 + rng() * 118; y = L.y + 36 + i * 37 + rng() * 14;
      K.crystal(g, x, y, 13, 26 + rng() * 22, i % 3 ? 0.9 : 1);
    }
  };
  THEMES.guardian = function (g, rng) { // a blossom meadow with petals everywhere
    var L = lawn(), i, x, y, k;
    grade(g, 'source-over', 'rgba(255,196,226,0.13)');
    blobs(g, rng, L, 22, ['rgba(255,240,250,0.15)', 'rgba(255,170,205,0.12)'], 40, 13);
    for (i = 0; i < 120; i++) {
      x = L.x + rng() * L.w; y = L.y + rng() * L.h;
      g.fillStyle = rng() < 0.5 ? 'rgba(255,186,214,0.75)' : 'rgba(255,236,244,0.8)';
      g.beginPath(); g.ellipse(x, y, 5, 2.6, rng() * TAU, 0, TAU); g.fill();
    }
    for (i = 0; i < 18; i++) { // wild flowers by the hedge
      x = L.r + 22 + rng() * 124; y = L.y + 30 + i * 30 + rng() * 12;
      g.strokeStyle = '#3c8a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 20); g.stroke();
      g.fillStyle = ['#ff8fbf', '#fff2f8', '#ffc4de'][i % 3];
      for (k = 0; k < 5; k++) { var a = k / 5 * TAU - 1.57; g.beginPath(); g.ellipse(x + Math.cos(a) * 7, y - 22 + Math.sin(a) * 7, 6, 4.4, a, 0, TAU); g.fill(); }
      g.fillStyle = '#ffd34a'; g.beginPath(); g.arc(x, y - 22, 4, 0, TAU); g.fill();
    }
  };
  THEMES.rift = function (g, rng) { // the lawn floats in a violet nowhere
    var L = lawn(), c = C(), i, x, y;
    grade(g, 'multiply', '#9c8fd6');
    grade(g, 'source-over', 'rgba(40,14,84,0.22)');
    blobs(g, rng, L, 24, ['rgba(190,140,255,0.13)', 'rgba(24,8,60,0.16)'], 44, 14);
    var eg = g.createLinearGradient(L.r, 0, c.STAGE_W, 0);
    eg.addColorStop(0, 'rgba(38,14,82,0.55)'); eg.addColorStop(1, 'rgba(18,6,46,0.96)');
    g.fillStyle = eg; g.fillRect(L.r, L.y - 14, c.STAGE_W - L.r, L.h + 40);
    for (i = 0; i < 60; i++) {
      g.fillStyle = ['#ffffff', '#c9a2ff', '#9fe0ff'][i % 3]; g.globalAlpha = 0.4 + rng() * 0.6;
      star4(g, L.r + 8 + rng() * 146, L.y + rng() * L.h, 1.6 + rng() * 3.6);
    }
    g.globalAlpha = 1;
    for (i = 0; i < 6; i++) { // turf islands adrift
      x = L.r + 40 + rng() * 90; y = L.y + 46 + i * 92;
      g.fillStyle = '#5a3d74'; g.beginPath(); g.moveTo(x - 24, y); g.lineTo(x + 24, y); g.lineTo(x + 6, y + 24); g.lineTo(x - 8, y + 18); g.closePath(); g.fill();
      g.fillStyle = '#7fc06a'; g.beginPath(); g.ellipse(x, y, 26, 7, 0, 0, TAU); g.fill();
    }
    g.strokeStyle = 'rgba(224,190,255,0.32)'; g.lineWidth = 2; // hairline cracks in space
    for (i = 0; i < 10; i++) {
      x = L.x + rng() * L.w; y = L.y + rng() * L.h; g.beginPath(); g.moveTo(x, y);
      for (var k = 0; k < 4; k++) g.lineTo(x += (rng() - 0.3) * 34, y += (rng() - 0.5) * 30);
      g.stroke();
    }
  };
  THEMES.harvest = function (g, rng) { // late summer: straw, furrows and a farm fence
    var L = lawn(), c = C(), i, x, y;
    grade(g, 'multiply', '#ffe9bd');
    grade(g, 'source-over', 'rgba(255,196,84,0.13)');
    blobs(g, rng, L, 20, ['rgba(255,236,170,0.16)', 'rgba(150,96,30,0.09)'], 44, 12);
    g.strokeStyle = 'rgba(232,190,92,0.7)'; g.lineWidth = 2; g.lineCap = 'round';
    for (i = 0; i < 130; i++) { x = L.x + rng() * L.w; y = L.y + rng() * L.h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 9 + rng() * 7, y + (rng() - 0.5) * 9); g.stroke(); }
    for (y = L.y + 20; y < L.y + L.h - 10; y += 52) { // fence on the hedge side
      g.fillStyle = '#9a6a38'; roundRect(g, L.r + 16, y, 11, 50, 4); g.fill();
      g.fillStyle = '#7c5228'; g.fillRect(L.r + 24, y + 4, 3, 44);
    }
    g.fillStyle = '#b07c44'; g.fillRect(L.r + 19, L.y + 10, 5, L.h - 20);
    for (i = 0; i < 5; i++) { // hay bales
      x = L.r + 60 + rng() * 60; y = L.y + 74 + i * 112;
      g.fillStyle = '#e8bd55'; g.beginPath(); g.ellipse(x, y - 20, 30, 24, 0, 0, TAU); g.fill();
      g.strokeStyle = '#b98a2e'; g.lineWidth = 2.6; for (var k = 1; k < 4; k++) { g.beginPath(); g.ellipse(x, y - 20, k * 9, k * 7, 0, 0, TAU); g.stroke(); }
    }
  };
  THEMES.time = function (g, rng) { // a garden laid out like a clock
    var L = lawn(), i, a, cx = L.x + L.w / 2, cy = L.y + L.h / 2, R = 246;
    grade(g, 'multiply', '#e6dcc0');
    grade(g, 'source-over', 'rgba(64,120,130,0.13)');
    blobs(g, rng, L, 18, ['rgba(255,250,222,0.13)', 'rgba(40,96,104,0.09)'], 44, 13);
    g.strokeStyle = 'rgba(120,86,36,0.30)'; g.lineWidth = 12; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,232,168,0.55)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
    for (i = 0; i < 12; i++) {
      a = i / 12 * TAU; g.save(); g.translate(cx + Math.cos(a) * (R - 26), cy + Math.sin(a) * (R - 26)); g.rotate(a);
      g.fillStyle = 'rgba(255,236,180,0.6)'; g.fillRect(-12, i % 3 ? -2 : -4, 24, i % 3 ? 4 : 8); g.restore();
    }
    for (i = 0; i < 7; i++) { // cogs half buried by the hedge
      var x = L.r + 36 + rng() * 92, y = L.y + 44 + i * 78, r = 15 + rng() * 14, n = 8;
      g.fillStyle = i % 2 ? '#c99a45' : '#a9a08c'; g.strokeStyle = 'rgba(66,42,16,0.85)'; g.lineWidth = 2.2;
      g.beginPath();
      for (var k = 0; k < n * 4; k++) { a = k / (n * 4) * TAU; var rr = k % 4 < 2 ? r : r * 0.78; g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      g.closePath(); g.fill(); g.stroke(); g.fillStyle = 'rgba(66,42,16,0.7)'; g.beginPath(); g.arc(x, y, r * 0.28, 0, TAU); g.fill();
    }
  };

  // ---------------------------------------------------------------- objects, one row at a time (so lower rows overlap upper rows)
  function drawImg(ctx, self, key, x, y, s, overlays, rot) {
    var img = asset(key);
    if (!imgOk(img)) return false;
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(s, s);
    self._sprite(ctx, img, key, overlays);
    ctx.restore();
    return true;
  }

  var ROW = {
    crystal: function (ctx, ex, r, time, still) {
      var self = this;
      ex.crystals.forEach(function (c) {
        if (c.row !== r) return;
        var y = c.y + 12, pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3 + c.col);
        shadow(ctx, c.x, y, 34, 9, 1);
        soft(ctx, c.lit ? '150,240,255' : '176,160,255', c.x, y - 50, 40 + 60 * c.charge, 46 + 60 * c.charge, (0.15 + 0.45 * c.charge) * (c.lit ? 0.85 + 0.3 * pulse : 1));
        drawImg(ctx, self, 'xp-crystal', c.x + (c.drained && !still ? Math.sin(time * 40) * 1.6 : 0), y, 0.84,
          [{ color: '#62e8ff', a: 0.62 * c.charge }, { color: '#ffffff', a: c.hitT > 0 ? 0.5 * c.hitT / 0.25 : c.lit ? 0.12 + 0.12 * pulse : 0 }]);
        if (c.lit) { ctx.fillStyle = '#ffffff'; for (var i = 0; i < 3; i++) { var u = still ? 0.5 : (time * 0.6 + hash(i + c.row)) % 1; ctx.globalAlpha = Math.sin(u * Math.PI); star4(ctx, c.x - 26 + hash(i * 3 + c.row) * 52, y - 20 - u * 80, 5); } ctx.globalAlpha = 1; }
        if (c.charge < 1) hpBar(ctx, c.x, y + 3, 62, c.charge, c.drained ? '#ff8a6a' : '#7fe9ff');
      });
    },
    rift: function (ctx, ex, r, time, still) {
      ex.rifts.forEach(function (f) {
        if (f.row !== r) return;
        var k = still ? 1 : clamp(f.age / 0.7, 0, 1), big = f.great ? 1.35 : 1, w = 33 * big * k, h = 47 * big * k, cx = f.x, cy = f.y - 40, t = still ? 0 : time, i;
        if (f.hitT > 0 && !still) cx += Math.sin(time * 70) * 2.5;
        soft(ctx, f.great ? '255,190,90' : '176,96,255', cx, cy, w * 2.2, h * 1.9, 0.55);
        ctx.fillStyle = '#1c0a3e'; ctx.beginPath(); ctx.ellipse(cx, cy, w, h, 0, 0, TAU); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, w, h, 0, 0, TAU); ctx.clip();
        ctx.lineCap = 'round';
        for (i = 0; i < 3; i++) { // the swirl
          ctx.strokeStyle = ['#7b3fe0', '#c07dff', '#5ad0ff'][i]; ctx.lineWidth = 7 - i * 1.6; ctx.beginPath();
          for (var j = 0; j <= 22; j++) { var u = j / 22, a = u * 5 - t * 2.4 + i * TAU / 3; ctx[j ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * w * u, cy + Math.sin(a) * h * u); }
          ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx, cy, 4.5, 6.5, 0, 0, TAU); ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = f.hitT > 0 ? '#ffffff' : f.great ? '#ffc94a' : '#d9b0ff'; ctx.beginPath(); // torn rim
        for (i = 0; i <= 40; i++) { var b = i / 40 * TAU, q = 1 + 0.07 * Math.sin(b * 7 + t * 5); ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(b) * w * q, cy + Math.sin(b) * h * q); }
        ctx.stroke();
        if (f.spawnT < 1.2 && !still) soft(ctx, '255,255,255', cx, cy, w * 0.9, h * 0.9, 0.5 * (1.2 - f.spawnT)); // something is coming
        hpBar(ctx, f.x, f.y + 13, 62 * big, f.hp / f.maxHp, f.great ? '#ffc94a' : '#c07dff');
      });
    },
    harvest: function (ctx, ex, r, time, still, game) {
      var self = this, o = game.rules.objective;
      ex.beds.forEach(function (b) {
        if (b.row !== r) return;
        var y = b.y + 10, shake = b.eater && !still ? Math.sin(time * 34) * 2.6 : 0, grow = b.stage < 2 ? clamp(b.t / o.grow[b.stage], 0, 1) : 1, k;
        ctx.fillStyle = '#6b4526'; ctx.beginPath(); ctx.ellipse(b.x, y - 5, 42, 14, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#8a5d36'; ctx.lineWidth = 3; for (k = -1; k <= 1; k++) { ctx.beginPath(); ctx.ellipse(b.x, y - 6 + k * 5, 32 - Math.abs(k) * 6, 3, 0, Math.PI, 0); ctx.stroke(); }
        var pop = b.popT > 0 ? 1 + b.popT * 0.6 : 1;
        if (b.stage === 0) {
          ctx.strokeStyle = '#3f8f35'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(b.x, y - 8); ctx.lineTo(b.x, y - 14 - 12 * grow); ctx.stroke();
          ctx.fillStyle = '#7ccc4c'; for (k = -1; k <= 1; k += 2) { ctx.beginPath(); ctx.ellipse(b.x + k * 8, y - 16 - 12 * grow, 9 * (0.5 + 0.5 * grow), 4.5, k * -0.5, 0, TAU); ctx.fill(); }
        } else if (b.stage === 1) drawImg(ctx, self, 'xp-crop', b.x + shake, y, (0.52 + 0.3 * grow) * pop);
        else {
          var gold = b.stage === 3, sw = still ? 0 : Math.sin(time * 2.6 + b.col) * 0.03;
          soft(ctx, gold ? '255,214,70' : '255,240,170', b.x, y - 36, gold ? 66 : 46, gold ? 58 : 40, gold ? 0.75 : 0.45);
          drawImg(ctx, self, 'xp-crop-ripe', b.x + shake, y, (gold ? 0.98 : 0.84) * pop, gold ? [{ color: '#fff27a', a: 0.45 }] : null, sw);
          if (gold) {
            ctx.fillStyle = '#ffffff';
            for (k = 0; k < 4; k++) { var u = still ? 0.5 : (time * 0.8 + hash(k + b.col * 3)) % 1; ctx.globalAlpha = Math.sin(u * Math.PI); star4(ctx, b.x - 34 + hash(k * 5 + b.row) * 68, y - 14 - hash(k + 8) * 60, 6); }
            ctx.globalAlpha = 1;
            ctx.font = '900 17px ' + K.FONT; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#5a3208'; ctx.lineJoin = 'round';
            ctx.strokeText('\u00d7' + o.golden, b.x + 32, y - 62); ctx.fillStyle = '#ffe66a'; ctx.fillText('\u00d7' + o.golden, b.x + 32, y - 62);
          }
        }
        if (b.stage < 2) hpBar(ctx, b.x, y + 3, 52, (b.stage + grow) / 2, '#a6e04a');
        if (b.eater) hpBar(ctx, b.x, y + 3, 52, 1 - b.eatT / o.eatTime, '#ff8a6a');
      });
    },
    time: function (ctx, ex, r, time, still) {
      var self = this;
      ex.echoes.forEach(function (d) {
        if (d.row !== r) return;
        var fade = clamp(1 - num(d.dropT, 0) * 3, 0, 1), bob = still ? 0 : Math.sin(time * 2 + d.col) * 2.5, at = clamp(num(d.shootAnim, 0) / 0.14, 0, 1);
        ctx.save();
        ctx.globalAlpha = fade * (0.5 + (still ? 0 : 0.08 * Math.sin(time * 5 + d.id)));
        soft(ctx, '120,226,240', d.x, d.y - 36, 46, 50, 0.55);
        drawImg(ctx, self, 'def-' + d.type, d.x + at * 7, d.y + 10 + bob, 0.84, [{ color: '#6fe6ff', a: 0.6 }]);
        ctx.restore();
      });
    }
  };

  Renderer.prototype._expeditionRow = function (ctx, game, r, time) {
    var f = ROW[game.ex.kind];
    if (f) f.call(this, ctx, game.ex, r, time, setting('reducedMotion', false), game);
  };

  /** The Guardian Bloom stands in game.defenders like a sprout, but is drawn by its growth. */
  Renderer.prototype._guardian = function (ctx, d, game, time) {
    var ex = game.ex, o = game.rules.objective, still = setting('reducedMotion', false);
    if (!ex) return;
    var k = clamp(ex.grown / o.need, 0, 1), open = ex.bursts >= 2, s = 0.68 + 0.4 * k, y = d.y + 14, hurt = d.hp < d.maxHp * 0.35;
    var breathe = still ? 0 : Math.sin(time * 1.8), jit = d.hitJitterT > 0 && !still ? Math.sin(time * 90) * 3 : 0;
    ctx.strokeStyle = 'rgba(255,214,120,' + (0.35 + 0.2 * k).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.setLineDash([9, 8]); // the ring its scent reaches
    ctx.beginPath(); ctx.ellipse(d.x, y - 2, 46, 15, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    soft(ctx, hurt ? '255,110,90' : '255,200,226', d.x, y - 70 * s, 74 + 50 * k, 74 + 50 * k, 0.4 + 0.25 * k);
    shadow(ctx, d.x, y, 44 * s, 11, 1);
    if (ex.burstT > 0 && !still) for (var i = 0; i < 18; i++) { // petals thrown outwards
      var a = i / 18 * TAU, u = 1 - ex.burstT, q = 40 + u * 240;
      ctx.fillStyle = i % 2 ? 'rgba(255,143,191,' + ex.burstT.toFixed(3) + ')' : 'rgba(255,240,248,' + ex.burstT.toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(d.x + Math.cos(a) * q, y - 60 + Math.sin(a) * q * 0.8, 12, 6, a + u * 5, 0, TAU); ctx.fill();
    }
    ctx.save(); ctx.translate(d.x + jit, y); ctx.scale(s * (1 - 0.014 * breathe), s * (1 + 0.02 * breathe) * (1 + 0.18 * ex.burstT)); ctx.rotate(still ? 0 : Math.sin(time * 0.9) * 0.025 + (hurt ? -0.06 : 0));
    var key = open ? 'xp-guardian-open' : 'xp-guardian', img = asset(key);
    if (imgOk(img)) this._sprite(ctx, img, key, [{ color: '#ffffff', a: d.flash > 0 ? 0.55 : 0.4 * ex.burstT }, { color: '#7a3a2a', a: hurt ? 0.25 : 0 }]);
    ctx.restore();
    hpBar(ctx, d.x, y + 5, 84, d.hp / d.maxHp, hurt ? '#ff7a5a' : '#8fe06a');
  };

  // ---------------------------------------------------------------- over the actors
  Renderer.prototype._expeditionOver = function (ctx, game, time) {
    var ex = game.ex, o = game.rules.objective, c = C(), L = lawn(), still = setting('reducedMotion', false), i, g, k, u;
    if (ex.kind === 'crystal') {
      k = clamp(ex.t / o.limit, 0, 1);
      ctx.fillStyle = 'rgba(16,12,58,' + (0.06 + 0.30 * k * k).toFixed(3) + ')'; ctx.fillRect(0, L.y - 12, c.STAGE_W, c.STAGE_H);
      if (ex.lit > 1) { // light runs from crystal to crystal
        var lit = ex.crystals.filter(function (q) { return q.lit; });
        ctx.lineCap = 'round';
        for (i = 0; i < lit.length; i++) {
          var a = lit[i], b = lit[(i + 1) % lit.length];
          if (a === b) continue;
          ctx.strokeStyle = 'rgba(130,236,255,' + (0.22 + (still ? 0 : 0.08 * Math.sin(time * 6 + i))).toFixed(3) + ')'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(a.x, a.y - 56); ctx.lineTo(b.x, b.y - 56); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
        }
      }
    } else if (ex.kind === 'harvest') {
      k = clamp(ex.t / o.limit, 0, 1);
      g = ctx.createLinearGradient(0, L.y, 0, c.STAGE_H);
      g.addColorStop(0, 'rgba(255,120,60,' + (0.34 * k * k).toFixed(3) + ')'); g.addColorStop(1, 'rgba(90,30,110,' + (0.30 * k * k).toFixed(3) + ')');
      ctx.fillStyle = g; ctx.fillRect(0, L.y - 12, c.STAGE_W, c.STAGE_H);
    } else if (ex.kind === 'rift' && ex.strained) {
      k = 0.4 + 0.5 * clamp(ex.strain / o.strain, 0, 1);
      g = ctx.createRadialGradient(670, 415, 240, 670, 415, 740);
      g.addColorStop(0, 'rgba(120,40,220,0)'); g.addColorStop(1, 'rgba(120,30,210,' + (k * (still ? 1 : 0.8 + 0.2 * Math.sin(time * 7))).toFixed(3) + ')');
      ctx.fillStyle = g; ctx.fillRect(0, L.y - 12, c.STAGE_W, c.STAGE_H);
    } else if (ex.kind === 'guardian' && !still) {
      for (i = 0; i < 16; i++) {
        u = (hash(i + 2) + time * (0.03 + 0.02 * hash(i))) % 1;
        ctx.fillStyle = 'rgba(255,176,210,' + (0.75 * Math.sin(u * Math.PI)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(L.x + (hash(i + 30) * L.w + u * 180) % L.w, L.y + u * L.h, 6, 3, time * 1.5 + i, 0, TAU); ctx.fill();
      }
    } else if (ex.kind === 'time' && ex.rewindT > 0) { // the big clock runs backwards
      u = ex.rewindT / 1.6;
      var cx = L.x + L.w / 2, cy = L.y + L.h / 2;
      ctx.fillStyle = 'rgba(226,250,255,' + (0.75 * u * u).toFixed(3) + ')'; ctx.fillRect(0, L.y - 12, c.STAGE_W, c.STAGE_H);
      ctx.strokeStyle = 'rgba(28,92,112,' + u.toFixed(3) + ')'; ctx.lineCap = 'round'; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(cx, cy, 190, 0, TAU); ctx.stroke();
      var spin = still ? 0 : u * TAU * 2;
      ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(spin - 1.57) * 150, cy + Math.sin(spin - 1.57) * 150); ctx.stroke();
      ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(spin / 6 - 1.57) * 95, cy + Math.sin(spin / 6 - 1.57) * 95); ctx.stroke();
    }
  };
})();
