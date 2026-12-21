/* Bloom Brigade — world renderer (Lane C).
 * const r = new BB.Renderer(); r.render(ctx, game, alpha)
 * Draws the WORLD only (no HUD) in logical 1280x720 coordinates. Never mutates the sim, never throws.
 * Draw order: background -> decals -> hover preview -> sweepers -> rows (defenders, then enemies) ->
 *             projectiles -> pickups -> fx. game.shake is applied as a translate around the whole world.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var FALLBACK_CFG = {
    STAGE_W: 1280, STAGE_H: 720, ROWS: 5, COLS: 9, LAWN_X: 220, LAWN_Y: 130, TILE_W: 100, TILE_H: 114,
    HUD_H: 118, SWEEPER_X: 175, HIT_FLASH: 0.12, PICKUP_TTL: 9, SIM_STEP: 1 / 60, DEFENDERS: {}, ENEMIES: {}
  };
  function C() { return BB.CFG || FALLBACK_CFG; }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function arr(a) { return Array.isArray(a) ? a : []; }
  function rowY(r) {
    var c = C();
    if (BB.util && BB.util.rowY) { var y = BB.util.rowY(r); if (isFinite(y)) return y; }
    return c.LAWN_Y + r * c.TILE_H + c.TILE_H * 0.78;
  }
  function colX(col) { var c = C(); return c.LAWN_X + col * c.TILE_W + c.TILE_W / 2; }
  function asset(key) { return (BB.Assets && BB.Assets.get) ? BB.Assets.get(key) : null; }
  function imgOk(img) { return !!(img && (img.naturalWidth || img.width)); }
  function hash(n) { // deterministic 0..1 from a number
    var x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function makeRng(seed) { // mulberry32 (local copy; background only)
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeCanvas(w, h) {
    if (typeof document !== 'undefined' && document.createElement) {
      var cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h));
      return cv;
    }
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
    return null;
  }

  var SPRITE_SCALE = { defender: 0.9, enemy: 0.95, sweeper: 0.68, pickup: 0.8, proj: 1 };
  var ENEMY_KEY = { gloomling: 'en-gloomling', capped: 'en-gloomling', potted: 'en-gloomling', hopper: 'en-hopper', banner: 'en-banner' };
  // Head anchor (feet-relative, in sprite units) where the armor's bottom rim sits, plus head center x offset.
  var HEAD = { 'en-gloomling': { y: -74, x: 1 }, 'en-banner': { y: -74, x: 1 }, 'en-hopper': { y: -88, x: 4 } };
  var ARMOR_ANCHOR = { 'armor-cap': { cx: 32, by: 41 }, 'armor-pot': { cx: 37, by: 49 } };
  var DEF_COLORS = { dewbloom: '#7fadf7', pipPod: '#86d65b', stonecap: '#9aa5ae', emberGourd: '#f26a2c', frostThistle: '#9fd3f3', twinPod: '#5aad40' };
  var FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

  function Renderer() {
    this.bg = null; this.bgK = 0;
    this.tints = {};
    this.lastError = null;
  }

  // ---------------------------------------------------------------- public
  Renderer.prototype.render = function (ctx, game, alpha) {
    if (!ctx) return;
    game = game || {};
    alpha = num(alpha, 0);
    var self = this;
    var depth = 0;
    try {
      ctx.save(); depth++;
      var time = num(game.time, 0);
      var bg = this._getBackground(ctx);
      // Unshaken backdrop first so a shake never reveals the void behind the stage.
      if (bg) ctx.drawImage(bg, 0, 0, C().STAGE_W, C().STAGE_H);
      var sh = game.shake;
      if (sh && num(sh.t, 0) > 0 && num(sh.mag, 0) > 0) {
        var m = sh.mag * Math.min(1, sh.t * 4);
        ctx.translate(Math.sin(time * 71.3) * m + Math.sin(time * 23.1) * m * 0.35,
                      Math.cos(time * 89.7) * m * 0.7);
        if (bg) ctx.drawImage(bg, 0, 0, C().STAGE_W, C().STAGE_H);
      }
      this._safe(ctx, function () { self._ambient(ctx, game, time); });
      this._each(ctx, game.decals, function (d) { self._decal(ctx, d); });
      this._safe(ctx, function () { self._hover(ctx, game, time); });
      this._each(ctx, game.sweepers, function (s) { self._sweeper(ctx, s, time); });

      // Rows top to bottom: defenders, then enemies (so lower rows overlap upper rows)
      var rows = C().ROWS || 5, byRowD = [], byRowE = [], r;
      for (r = 0; r < rows; r++) { byRowD.push([]); byRowE.push([]); }
      var extraE = [];
      arr(game.defenders).forEach(function (d) {
        if (!d || d.dead) return;
        var rr = num(d.row, -1);
        if (rr >= 0 && rr < rows) byRowD[rr].push(d);
      });
      arr(game.enemies).forEach(function (e) {
        if (!e || e.dead) return;
        var rr = num(e.row, -1);
        if (rr >= 0 && rr < rows) byRowE[rr].push(e); else extraE.push(e);
      });
      for (r = 0; r < rows; r++) {
        byRowD[r].sort(function (a, b) { return num(a.x, 0) - num(b.x, 0); });
        byRowE[r].sort(function (a, b) { return num(b.x, 0) - num(a.x, 0); });
        this._each(ctx, byRowD[r], function (d) { self._defender(ctx, d, game, time); });
        this._each(ctx, byRowE[r], function (e) { self._enemy(ctx, e, game, time); });
      }
      this._each(ctx, extraE, function (e) { self._enemy(ctx, e, game, time); });
      this._safe(ctx, function () { self._hoverTop(ctx, game, time); });

      this._each(ctx, game.projectiles, function (p) { self._projectile(ctx, p, alpha, time); });
      this._each(ctx, game.pickups, function (p) { self._pickup(ctx, p, time); });
      this._each(ctx, game.fx, function (f) { self._fx(ctx, f, time); });
    } catch (err) {
      this.lastError = err;
    } finally {
      while (depth-- > 0) ctx.restore();
    }
  };

  Renderer.prototype.invalidate = function () { this.bg = null; };

  Renderer.prototype._safe = function (ctx, fn) {
    ctx.save();
    try { fn(); } catch (err) { this.lastError = err; }
    ctx.restore();
  };
  Renderer.prototype._each = function (ctx, list, fn) {
    var a = arr(list);
    for (var i = 0; i < a.length; i++) {
      var it = a[i];
      if (!it) continue;
      ctx.save();
      try { fn(it, i); } catch (err) { this.lastError = err; }
      ctx.restore();
    }
  };

  // ---------------------------------------------------------------- sprite helpers
  /** Cached tinted silhouette of an image (source-atop fill). */
  Renderer.prototype._tint = function (img, key, color) {
    var id = key + '|' + color;
    var t = this.tints[id];
    if (t) return t;
    var w = (img.naturalWidth || img.width), h = (img.naturalHeight || img.height);
    var k = 2;
    var cv = makeCanvas(w * k, h * k);
    if (!cv) return null;
    var g = cv.getContext('2d');
    g.drawImage(img, 0, 0, w * k, h * k);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = color;
    g.fillRect(0, 0, w * k, h * k);
    this.tints[id] = cv;
    return cv;
  };

  /** Draws an image bottom-center anchored at the current origin, plus optional overlays [{color, a}]. */
  Renderer.prototype._sprite = function (ctx, img, key, overlays) {
    var w = (img.naturalWidth || img.width), h = (img.naturalHeight || img.height);
    ctx.drawImage(img, -w / 2, -h, w, h);
    if (overlays) {
      for (var i = 0; i < overlays.length; i++) {
        var o = overlays[i];
        if (!o || o.a <= 0.01) continue;
        var t = this._tint(img, key, o.color);
        if (!t) continue;
        var ga = ctx.globalAlpha;
        ctx.globalAlpha = ga * clamp(o.a, 0, 1);
        ctx.drawImage(t, -w / 2, -h, w, h);
        ctx.globalAlpha = ga;
      }
    }
  };

  function shadow(ctx, x, y, rx, ry, a) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = 'rgba(20,40,15,0.38)';
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function hpBar(ctx, x, y, w, frac, color, armorFrac) {
    frac = clamp(num(frac, 1), 0, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(20,15,25,0.75)';
    roundRect(ctx, x - w / 2 - 2, y - 2, w + 4, armorFrac != null ? 12 : 8, 3); ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, x - w / 2, y, Math.max(0.5, w * frac), 4, 2); ctx.fill();
    if (armorFrac != null) {
      ctx.fillStyle = '#cfd6de';
      roundRect(ctx, x - w / 2, y + 5, Math.max(0.5, w * clamp(armorFrac, 0, 1)), 3, 1.5); ctx.fill();
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------------------------------------------------------------- background
  Renderer.prototype._getBackground = function (ctx) {
    var k = 1;
    try {
      if (ctx.getTransform) { var m = ctx.getTransform(); k = Math.sqrt(m.a * m.a + m.b * m.b); }
    } catch (e) { k = 1; }
    k = clamp(Math.ceil(num(k, 1) * 2) / 2, 1, 3);
    if (this.bg && this.bgK === k && this.bg.width > 1) return this.bg;
    var cv = makeCanvas(C().STAGE_W * k, C().STAGE_H * k);
    if (!cv) return null;
    var g = cv.getContext('2d');
    g.scale(k, k);
    try { this._paintBackground(g); } catch (err) { this.lastError = err; }
    this.bg = cv; this.bgK = k;
    return cv;
  };

  Renderer.prototype._paintBackground = function (g) {
    var c = C(), W = c.STAGE_W, H = c.STAGE_H;
    var LX = c.LAWN_X, LY = c.LAWN_Y, TW = c.TILE_W, TH = c.TILE_H;
    var LX2 = LX + c.COLS * TW, LY2 = LY + c.ROWS * TH;
    var rng = makeRng(20271437);
    var i, r, col, x, y;

    // --- sky + distant garden (calm: the HUD sits on top of y < 118)
    var sky = g.createLinearGradient(0, 0, 0, LY);
    sky.addColorStop(0, '#8fcdea'); sky.addColorStop(0.7, '#c4e8ea'); sky.addColorStop(1, '#d8efd8');
    g.fillStyle = sky; g.fillRect(0, 0, W, LY + 4);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    [[180, 34, 60], [520, 22, 80], [880, 40, 70], [1160, 26, 55]].forEach(function (cl) {
      g.beginPath();
      g.ellipse(cl[0], cl[1], cl[2], cl[2] * 0.28, 0, 0, Math.PI * 2);
      g.ellipse(cl[0] + cl[2] * 0.4, cl[1] - 8, cl[2] * 0.5, cl[2] * 0.25, 0, 0, Math.PI * 2);
      g.fill();
    });
    // rolling hills / far hedgerow
    g.fillStyle = '#9fcf8a';
    g.beginPath(); g.moveTo(0, LY);
    for (x = 0; x <= W; x += 40) g.lineTo(x, 84 + Math.sin(x * 0.011) * 10 + Math.sin(x * 0.031) * 4);
    g.lineTo(W, LY); g.closePath(); g.fill();
    g.fillStyle = '#82bb72';
    g.beginPath(); g.moveTo(0, LY);
    for (x = 0; x <= W; x += 24) g.lineTo(x, 98 + Math.sin(x * 0.02 + 1) * 6 + Math.sin(x * 0.053) * 3);
    g.lineTo(W, LY); g.closePath(); g.fill();
    // picket fence
    var fy = 92;
    g.fillStyle = '#e9dcc0'; g.strokeStyle = 'rgba(120,95,60,0.55)'; g.lineWidth = 1.5;
    g.fillRect(0, fy + 8, W, 6); g.fillRect(0, fy + 24, W, 6);
    for (x = 4; x < W; x += 22) {
      g.beginPath();
      g.moveTo(x, LY); g.lineTo(x, fy + 4); g.lineTo(x + 7, fy - 3); g.lineTo(x + 14, fy + 4); g.lineTo(x + 14, LY);
      g.closePath(); g.fill(); g.stroke();
    }
    g.fillStyle = 'rgba(120,95,60,0.18)'; g.fillRect(0, fy + 14, W, 3);

    // --- ground base
    g.fillStyle = '#4d8a3a'; g.fillRect(0, LY - 6, W, H - LY + 6);

    // --- lawn checkerboard with mowed stripes
    for (r = 0; r < c.ROWS; r++) {
      for (col = 0; col < c.COLS; col++) {
        x = LX + col * TW; y = LY + r * TH;
        var even = (r + col) % 2 === 0;
        g.fillStyle = even ? '#79c257' : '#6ab44b';
        g.fillRect(x, y, TW, TH);
        // mowing stripes (vertical, alternating sheen)
        for (i = 0; i < 4; i++) {
          g.fillStyle = (i % 2 === 0) ? 'rgba(255,255,230,0.06)' : 'rgba(0,40,0,0.04)';
          g.fillRect(x + i * TW / 4, y, TW / 4, TH);
        }
        // mottling
        for (i = 0; i < 7; i++) {
          g.fillStyle = rng() < 0.5 ? 'rgba(255,255,200,0.05)' : 'rgba(20,60,10,0.06)';
          g.beginPath();
          g.ellipse(x + 8 + rng() * (TW - 16), y + 8 + rng() * (TH - 16), 6 + rng() * 14, 3 + rng() * 6, 0, 0, Math.PI * 2);
          g.fill();
        }
        // grass tufts
        g.strokeStyle = even ? 'rgba(40,110,30,0.45)' : 'rgba(150,215,110,0.5)';
        g.lineWidth = 1.6; g.lineCap = 'round';
        for (i = 0; i < 5; i++) {
          var tx = x + 10 + rng() * (TW - 20), ty = y + 12 + rng() * (TH - 18);
          g.beginPath();
          g.moveTo(tx - 3, ty); g.lineTo(tx - 5, ty - 6);
          g.moveTo(tx, ty); g.lineTo(tx + 0.5, ty - 8);
          g.moveTo(tx + 3, ty); g.lineTo(tx + 6, ty - 5);
          g.stroke();
        }
      }
    }
    // subtle lane separators
    g.fillStyle = 'rgba(20,60,15,0.10)';
    for (r = 1; r < c.ROWS; r++) g.fillRect(LX, LY + r * TH - 1, LX2 - LX, 2);
    // tiny clover/daisy accents on tile corners
    for (i = 0; i < 26; i++) {
      x = LX + 6 + rng() * (LX2 - LX - 12); y = LY + 10 + rng() * (LY2 - LY - 20);
      g.fillStyle = rng() < 0.6 ? 'rgba(255,255,255,0.75)' : 'rgba(255,230,120,0.8)';
      for (var p = 0; p < 5; p++) {
        var a = p / 5 * Math.PI * 2;
        g.beginPath(); g.arc(x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, 1.8, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#f2b632'; g.beginPath(); g.arc(x, y, 1.4, 0, Math.PI * 2); g.fill();
    }
    // fence shadow on the top of the lawn
    var sg = g.createLinearGradient(0, LY - 6, 0, LY + 22);
    sg.addColorStop(0, 'rgba(20,50,20,0.45)'); sg.addColorStop(1, 'rgba(20,50,20,0)');
    g.fillStyle = sg; g.fillRect(0, LY - 6, W, 28);

    // --- bottom soil edge
    g.fillStyle = '#6e4b2e'; g.fillRect(0, LY2, W, H - LY2);
    g.fillStyle = '#5a3c23';
    for (i = 0; i < 60; i++) {
      g.beginPath(); g.ellipse(rng() * W, LY2 + 5 + rng() * (H - LY2 - 5), 2 + rng() * 4, 1.5 + rng() * 2, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#5ea044';
    g.beginPath(); g.moveTo(0, LY2);
    for (x = 0; x <= W; x += 8) g.lineTo(x, LY2 + 3 + (Math.floor(x / 8) % 2) * 4);
    g.lineTo(W, LY2); g.closePath(); g.fill();

    // --- left: cozy patio + shed edge
    var PX = LX - 12;
    g.save();
    g.beginPath(); g.rect(0, LY - 6, PX, LY2 - LY + 6); g.clip();
    g.fillStyle = '#9c8a6e'; g.fillRect(0, LY - 6, PX, LY2 - LY + 6);
    for (r = 0; r < 12; r++) {
      for (col = 0; col < 4; col++) {
        var sw = 46, shh = 50;
        x = 62 + col * sw + ((r % 2) ? sw / 2 : 0) - sw / 2; y = LY - 4 + r * shh;
        var sx0 = Math.max(60, x + 2), sx1 = Math.min(PX - 2, x + sw - 2);
        if (sx1 - sx0 < 8) continue;
        var tone = 200 + Math.floor(rng() * 22);
        g.fillStyle = 'rgb(' + tone + ',' + (tone - 14) + ',' + (tone - 40) + ')';
        roundRect(g, sx0, y + 2, sx1 - sx0, shh - 4, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.18)';
        roundRect(g, sx0 + 2, y + 3, sx1 - sx0 - 4, 6, 3); g.fill();
      }
    }
    // moss in the grout
    g.fillStyle = 'rgba(90,150,60,0.5)';
    for (i = 0; i < 40; i++) {
      g.beginPath(); g.ellipse(62 + rng() * (PX - 64), LY + rng() * (LY2 - LY), 3 + rng() * 5, 1.5 + rng() * 2, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    // shed wall (vertical planks)
    g.fillStyle = '#8d5f3b'; g.fillRect(0, LY - 34, 58, LY2 - LY + 34);
    for (x = 0; x < 58; x += 14) {
      g.fillStyle = (x / 14) % 2 ? '#94663f' : '#87593a';
      g.fillRect(x, LY - 34, 13, LY2 - LY + 34);
      g.fillStyle = 'rgba(40,20,10,0.35)'; g.fillRect(x + 13, LY - 34, 1.5, LY2 - LY + 34);
    }
    g.fillStyle = '#6b4329'; g.fillRect(0, LY - 40, 64, 10); // roof trim
    // window
    g.fillStyle = '#5d3a22'; roundRect(g, 8, 220, 42, 50, 4); g.fill();
    g.fillStyle = '#bfe6f2'; g.fillRect(13, 225, 32, 40);
    g.fillStyle = '#5d3a22'; g.fillRect(28, 225, 3, 40); g.fillRect(13, 243, 32, 3);
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(15, 227, 6, 14);
    // hanging tools silhouettes
    g.strokeStyle = '#4a2e1b'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(20, 330); g.lineTo(20, 420); g.stroke();
    g.fillStyle = '#8d969e'; g.beginPath(); g.moveTo(12, 420); g.lineTo(28, 420); g.lineTo(26, 440); g.lineTo(14, 440); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(40, 480); g.lineTo(40, 570); g.stroke();
    g.strokeStyle = '#8d969e'; g.beginPath(); g.moveTo(30, 570); g.lineTo(50, 570); g.moveTo(32, 570); g.lineTo(32, 584); g.moveTo(40, 570); g.lineTo(40, 586); g.moveTo(48, 570); g.lineTo(48, 584); g.stroke();
    // shed shadow on patio
    var shg = g.createLinearGradient(58, 0, 92, 0);
    shg.addColorStop(0, 'rgba(30,20,10,0.35)'); shg.addColorStop(1, 'rgba(30,20,10,0)');
    g.fillStyle = shg; g.fillRect(58, LY - 6, 34, LY2 - LY + 6);
    // potted flowers between lanes on the patio
    for (r = 0; r <= c.ROWS; r++) {
      if (r % 2 === 1) continue;
      y = LY + r * TH - (r === c.ROWS ? 22 : 0) + (r === 0 ? 22 : 0);
      x = 96;
      g.fillStyle = '#c0643a'; g.beginPath(); g.moveTo(x - 12, y - 10); g.lineTo(x + 12, y - 10); g.lineTo(x + 9, y + 8); g.lineTo(x - 9, y + 8); g.closePath(); g.fill();
      g.fillStyle = '#a24f2b'; g.fillRect(x - 13, y - 13, 26, 5);
      g.fillStyle = '#4f9a3c'; g.beginPath(); g.ellipse(x, y - 16, 12, 6, 0, 0, Math.PI * 2); g.fill();
      var fc = ['#ff8fb1', '#ffd24a', '#b58cff'][r % 3];
      g.fillStyle = fc;
      [[-6, -20], [5, -22], [0, -15]].forEach(function (o) { g.beginPath(); g.arc(x + o[0], y + o[1], 3.5, 0, Math.PI * 2); g.fill(); });
    }
    // beetle rest mats (one per lane, at the sweeper x)
    for (r = 0; r < c.ROWS; r++) {
      y = rowY(r) + 2; x = c.SWEEPER_X || 175;
      g.fillStyle = '#3f7f34';
      g.beginPath(); g.ellipse(x, y, 40, 13, -0.05, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#5aa548';
      g.beginPath(); g.ellipse(x, y - 2, 36, 10, -0.05, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(30,80,25,0.7)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x - 32, y - 1); g.lineTo(x + 32, y - 3);
      for (i = -2; i <= 2; i++) { g.moveTo(x + i * 12, y - 2); g.lineTo(x + i * 12 + 8, y - 8); g.moveTo(x + i * 12, y - 2); g.lineTo(x + i * 12 + 8, y + 4); }
      g.stroke();
    }
    // stone edging between patio and lawn
    for (y = LY - 4; y < LY2; y += 18) {
      g.fillStyle = '#7d7466'; roundRect(g, PX - 2, y, 15, 16, 4); g.fill();
      g.fillStyle = '#a59b8a'; roundRect(g, PX, y + 1, 11, 6, 3); g.fill();
    }

    // --- right: dark overgrown hedge where Gloomlings emerge
    var HX = LX2;
    var hg = g.createLinearGradient(HX, 0, W, 0);
    hg.addColorStop(0, '#24452a'); hg.addColorStop(1, '#0f1f14');
    g.fillStyle = hg; g.fillRect(HX, LY - 30, W - HX, LY2 - LY + 30);
    // trampled lane paths through the hedge
    for (r = 0; r < c.ROWS; r++) {
      y = rowY(r);
      var pg = g.createLinearGradient(HX, 0, W, 0);
      pg.addColorStop(0, 'rgba(70,52,40,0.85)'); pg.addColorStop(1, 'rgba(40,28,34,0.6)');
      g.fillStyle = pg;
      g.beginPath(); g.ellipse(HX + 90, y - 4, 110, 26, 0, 0, Math.PI * 2); g.fill();
    }
    // leaf clusters (avoid the lane paths a little)
    var leafCols = ['#1d3a22', '#264d2b', '#2f5d33', '#1a3320', '#356a3a'];
    for (i = 0; i < 420; i++) {
      x = HX - 8 + Math.pow(rng(), 0.8) * (W - HX + 16);
      y = LY - 30 + rng() * (LY2 - LY + 30);
      var nearLane = false;
      for (r = 0; r < c.ROWS; r++) if (Math.abs(y - (rowY(r) - 4)) < 18 && x > HX + 10) nearLane = true;
      if (nearLane && rng() < 0.8) continue;
      g.fillStyle = leafCols[Math.floor(rng() * leafCols.length)];
      g.beginPath(); g.ellipse(x, y, 6 + rng() * 10, 4 + rng() * 6, rng() * 3, 0, Math.PI * 2); g.fill();
    }
    // bumpy hedge front edge spilling onto the lawn
    for (y = LY - 20; y < LY2 + 4; y += 16) {
      g.fillStyle = '#2b5530';
      g.beginPath(); g.arc(HX + 4 + Math.sin(y * 0.3) * 5, y, 13 + Math.sin(y * 0.17) * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(120,180,100,0.25)';
      g.beginPath(); g.arc(HX + 1 + Math.sin(y * 0.3) * 5, y - 4, 6, 0, Math.PI * 2); g.fill();
    }
    // purple bramble vines with thorns
    g.lineCap = 'round';
    for (i = 0; i < 9; i++) {
      var vx = HX + 20 + rng() * (W - HX - 30), vy = LY - 20 + rng() * (LY2 - LY);
      g.strokeStyle = 'rgba(120,70,150,0.75)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(vx, vy);
      var ex = vx + (rng() - 0.5) * 80, ey = vy + 30 + rng() * 60;
      g.quadraticCurveTo(vx + (rng() - 0.5) * 90, (vy + ey) / 2, ex, ey); g.stroke();
      g.fillStyle = 'rgba(160,110,190,0.9)';
      for (var tt = 0.2; tt < 1; tt += 0.25) {
        var px = vx + (ex - vx) * tt, py = vy + (ey - vy) * tt;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + 6, py - 3); g.lineTo(px + 1, py + 2); g.closePath(); g.fill();
      }
    }
    // glowing toadstools
    for (i = 0; i < 10; i++) {
      x = HX + 24 + rng() * (W - HX - 40); y = LY + rng() * (LY2 - LY);
      g.fillStyle = 'rgba(190,140,255,0.18)'; g.beginPath(); g.arc(x, y - 6, 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d9cbb0'; g.fillRect(x - 1.5, y - 6, 3, 7);
      g.fillStyle = '#9b6bd6'; g.beginPath(); g.ellipse(x, y - 6, 6, 3.5, 0, Math.PI, 0); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(x - 2, y - 8, 1, 0, Math.PI * 2); g.fill();
    }
    // soft vignette at the hedge edge onto the lawn
    var vg = g.createLinearGradient(HX - 40, 0, HX + 10, 0);
    vg.addColorStop(0, 'rgba(20,30,25,0)'); vg.addColorStop(1, 'rgba(20,30,25,0.25)');
    g.fillStyle = vg; g.fillRect(HX - 40, LY, 50, LY2 - LY);
  };

  Renderer.prototype._ambient = function (ctx, game, time) {
    var c = C(), HX = c.LAWN_X + c.COLS * c.TILE_W;
    // breathing gloom mist at the hedge
    var a = 0.16 + 0.06 * Math.sin(time * 0.9);
    var mg = ctx.createLinearGradient(HX - 60, 0, c.STAGE_W, 0);
    mg.addColorStop(0, 'rgba(110,60,150,0)');
    mg.addColorStop(0.5, 'rgba(110,60,150,' + a.toFixed(3) + ')');
    mg.addColorStop(1, 'rgba(60,30,90,' + (a + 0.08).toFixed(3) + ')');
    ctx.fillStyle = mg;
    ctx.fillRect(HX - 60, c.LAWN_Y - 20, c.STAGE_W - HX + 60, c.ROWS * c.TILE_H + 20);
    // drifting spores
    ctx.fillStyle = 'rgba(210,240,150,0.55)';
    for (var i = 0; i < 10; i++) {
      var ph = hash(i + 1);
      var x = HX + 10 + ((ph * 140 + time * (8 + ph * 6)) % 150);
      var y = c.LAWN_Y + (hash(i + 7) * c.ROWS * c.TILE_H) + Math.sin(time * 1.3 + i) * 8;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 2 + i * 1.7);
      ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  // ---------------------------------------------------------------- decals
  Renderer.prototype._decal = function (ctx, d) {
    if (d.type !== 'scorch') return;
    var life = num(d.life, 10), t = num(d.t, 0);
    var a = clamp((life - t) / Math.max(0.01, life * 0.4), 0, 1);
    if (a <= 0) return;
    var x = num(d.x, 0), y = num(d.y, 0), r = num(d.r, 70);
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.scale(1, 0.62);
    var g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(25,15,10,0.85)');
    g.addColorStop(0.55, 'rgba(45,30,18,0.6)');
    g.addColorStop(1, 'rgba(45,30,18,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    var seed = Math.floor(x * 7 + y * 13);
    for (var i = 0; i <= 18; i++) {
      var ang = i / 18 * Math.PI * 2;
      var rr = r * (0.78 + hash(seed + i) * 0.28);
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr); else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath(); ctx.fill();
    // cracks + embers
    ctx.strokeStyle = 'rgba(15,8,5,0.6)'; ctx.lineWidth = 2.5;
    for (i = 0; i < 6; i++) {
      var an = hash(seed + 40 + i) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(an) * r * 0.15, Math.sin(an) * r * 0.15);
      ctx.lineTo(Math.cos(an + 0.2) * r * 0.45, Math.sin(an + 0.2) * r * 0.45);
      ctx.lineTo(Math.cos(an - 0.1) * r * 0.7, Math.sin(an - 0.1) * r * 0.7);
      ctx.stroke();
    }
    var ember = clamp(1 - t / 3, 0, 1);
    if (ember > 0) {
      ctx.fillStyle = 'rgba(255,140,40,' + (0.7 * ember).toFixed(3) + ')';
      for (i = 0; i < 8; i++) {
        var ea = hash(seed + 80 + i) * Math.PI * 2, er = hash(seed + 90 + i) * r * 0.6;
        ctx.beginPath(); ctx.arc(Math.cos(ea) * er, Math.sin(ea) * er, 2 + hash(seed + i) * 2, 0, Math.PI * 2); ctx.fill();
      }
    }
  };

  // ---------------------------------------------------------------- hover / placement preview
  Renderer.prototype._hover = function (ctx, game, time) {
    var h = game.hover, sel = game.selected;
    if (!h || h.row == null || h.col == null) return;
    var c = C(), row = h.row | 0, col = h.col | 0;
    if (row < 0 || row >= c.ROWS || col < 0 || col >= c.COLS) return;
    var x0 = c.LAWN_X + col * c.TILE_W, y0 = c.LAWN_Y + row * c.TILE_H;
    var occupant = null;
    if (game.grid && game.grid[row]) occupant = game.grid[row][col] || null;
    if (!occupant && typeof game.defenderAt === 'function') { try { occupant = game.defenderAt(row, col); } catch (e) { occupant = null; } }
    var pulse = 0.5 + 0.5 * Math.sin(time * 6);

    if (sel && sel.type === 'shovel') {
      if (occupant) {
        ctx.fillStyle = 'rgba(230,60,50,' + (0.22 + 0.1 * pulse).toFixed(3) + ')';
        roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(255,90,80,0.95)'; ctx.lineWidth = 3; ctx.stroke();
        // the red X itself is drawn above the entities by _hoverTop so it stays readable
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
        roundRect(ctx, x0 + 4, y0 + 4, c.TILE_W - 8, c.TILE_H - 8, 10); ctx.stroke();
      }
      return;
    }
    if (sel && sel.type === 'card' && sel.id) {
      var valid = h.valid !== false && !occupant;
      // lane guide
      ctx.fillStyle = valid ? 'rgba(255,255,220,0.07)' : 'rgba(255,80,60,0.05)';
      ctx.fillRect(c.LAWN_X, y0, c.COLS * c.TILE_W, c.TILE_H);
      ctx.fillStyle = valid ? 'rgba(120,255,120,' + (0.18 + 0.08 * pulse).toFixed(3) + ')' : 'rgba(255,70,60,0.25)';
      roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
      ctx.strokeStyle = valid ? 'rgba(170,255,150,0.95)' : 'rgba(255,100,90,0.95)';
      ctx.lineWidth = 3; ctx.stroke();
      if (!occupant) {
        var img = asset('def-' + sel.id);
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.translate(colX(col), rowY(row));
        var s = SPRITE_SCALE.defender;
        ctx.scale(s, s);
        if (imgOk(img)) this._sprite(ctx, img, 'def-' + sel.id, valid ? null : [{ color: '#ff3b30', a: 0.45 }]);
        else this._fallbackDefender(ctx, sel.id);
        ctx.restore();
      }
      return;
    }
    // no selection: faint cell outline
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
    roundRect(ctx, x0 + 4, y0 + 4, c.TILE_W - 8, c.TILE_H - 8, 10); ctx.stroke();
  };

  /** Shovel target: red X drawn above the defender (after the rows). */
  Renderer.prototype._hoverTop = function (ctx, game, time) {
    var t = shovelTarget(game);
    if (!t) return;
    var c = C();
    var cx = c.LAWN_X + t.col * c.TILE_W + c.TILE_W / 2, cy = c.LAWN_Y + t.row * c.TILE_H + c.TILE_H / 2 - 4;
    var k = 16 + Math.sin(time * 8) * 1.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(60,10,10,0.65)'; ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(cx - k, cy - k); ctx.lineTo(cx + k, cy + k); ctx.moveTo(cx + k, cy - k); ctx.lineTo(cx - k, cy + k); ctx.stroke();
    ctx.strokeStyle = '#ff5a4e'; ctx.lineWidth = 6;
    ctx.stroke();
  };

  function shovelTarget(game) {
    var h = game.hover, sel = game.selected;
    if (!h || !sel || sel.type !== 'shovel' || h.row == null || h.col == null) return null;
    var row = h.row | 0, col = h.col | 0, occ = null;
    if (game.grid && game.grid[row]) occ = game.grid[row][col] || null;
    if (!occ && typeof game.defenderAt === 'function') { try { occ = game.defenderAt(row, col); } catch (e) { occ = null; } }
    return occ ? { row: row, col: col, def: occ } : null;
  }

  // ---------------------------------------------------------------- sweepers
  Renderer.prototype._sweeper = function (ctx, s, time) {
    var state = s.state || 'READY';
    if (state === 'USED') return;
    var row = num(s.row, 0);
    var x = num(s.x, C().SWEEPER_X || 175), y = num(s.y, rowY(row));
    var img = asset('sweeper');
    var sc = SPRITE_SCALE.sweeper;
    var active = state === 'ACTIVE';
    if (active) {
      // dust trail behind (to the left)
      for (var i = 0; i < 7; i++) {
        var px = x - 34 - i * 16 - ((time * 300) % 16);
        var a = 0.45 * (1 - i / 7);
        ctx.fillStyle = 'rgba(205,185,140,' + a.toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(px, y - 6 - hash(i + row * 9) * 10, 6 + i * 1.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (i = 0; i < 3; i++) {
        var ly = y - 14 - i * 12;
        ctx.beginPath(); ctx.moveTo(x - 40 - i * 6, ly); ctx.lineTo(x - 80 - i * 10, ly); ctx.stroke();
      }
    }
    shadow(ctx, x, y + 1, 30, 7, 1);
    ctx.translate(x, y);
    var bob = active ? -Math.abs(Math.sin(time * 30)) * 3 : Math.sin(time * 2 + row) * 1;
    var breathe = active ? 1 : 1 + Math.sin(time * 2.2 + row * 1.3) * 0.02;
    ctx.translate(0, bob);
    ctx.rotate(active ? Math.sin(time * 40) * 0.04 : 0);
    ctx.scale(sc * (2 - breathe), sc * breathe);
    if (imgOk(img)) this._sprite(ctx, img, 'sweeper');
    else {
      ctx.fillStyle = '#2e8f7a'; ctx.strokeStyle = '#1a1d24'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(-6, -28, 34, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c9974f'; ctx.fillRect(26, -32, 20, 22);
    }
  };

  // ---------------------------------------------------------------- defenders
  Renderer.prototype._fallbackDefender = function (ctx, type) {
    ctx.fillStyle = DEF_COLORS[type] || '#8bd36a';
    ctx.strokeStyle = '#1e2a1d'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, -46, 32, 38, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1e2a1d';
    ctx.beginPath(); ctx.arc(-8, -52, 4, 0, Math.PI * 2); ctx.arc(10, -52, 4, 0, Math.PI * 2); ctx.fill();
  };

  Renderer.prototype._defender = function (ctx, d, game, time) {
    var c = C();
    var type = d.type || 'pipPod';
    var row = num(d.row, 0);
    var x = num(d.x, colX(num(d.col, 0))), y = num(d.y, rowY(row));
    var animT = num(d.animT, time), phase = hash(num(d.id, 0)) * 6.28;
    var key = 'def-' + type;
    if (type === 'stonecap') {
      var st = num(d.stage, 0);
      if (st >= 2) key = 'def-stonecap-2'; else if (st >= 1) key = 'def-stonecap-1';
    }
    var img = asset(key);
    if (!imgOk(img) && key !== 'def-' + type) { key = 'def-' + type; img = asset(key); }
    var dying = d.state === 'DYING';
    var alpha = 1, sinkY = 0;
    if (dying) {
      var dt = clamp(num(d.dyingT, 0) / 0.4, 0, 1);
      alpha = 1 - dt; sinkY = dt * 10;
    }
    var flashMax = num(c.HIT_FLASH, 0.12);
    var flash = clamp(num(d.flash, 0) / flashMax, 0, 1);

    // idle squash/stretch
    var s = SPRITE_SCALE.defender;
    var w = Math.sin(animT * 2.6 + phase);
    var sx = 1 + w * 0.025, sy = 1 - w * 0.025, ox = 0, rot = Math.sin(animT * 1.3 + phase) * 0.02;
    var overlays = [];
    if (type === 'stonecap') { sx = 1 + w * 0.01; sy = 1 - w * 0.01; rot = 0; }

    // shooting recoil
    var sa = clamp(num(d.shootAnim, 0) / 0.15, 0, 1);
    if (sa > 0) { ox -= sa * 6; sx *= 1 - sa * 0.06; sy *= 1 + sa * 0.05; }

    // ember gourd fuse swell + flicker
    var swell = 0;
    if (type === 'emberGourd') {
      var fuseTotal = num(c.DEFENDERS && c.DEFENDERS.emberGourd && c.DEFENDERS.emberGourd.fuse, 1.1);
      var fuse = num(d.fuse, fuseTotal);
      swell = clamp(1 - fuse / fuseTotal, 0, 1);
      var flick = Math.sin(time * (18 + swell * 40));
      sx = 1 + swell * 0.22 + flick * 0.03 * swell; sy = 1 + swell * 0.16 - flick * 0.025 * swell;
      ox += Math.sin(time * 61) * 2 * swell;
      rot = 0;
      overlays.push({ color: '#ffe9b0', a: swell * (0.25 + 0.25 * (flick * 0.5 + 0.5)) });
    }

    // dewbloom phased-out: tile stays reserved with subtle shimmer ring, sprite hidden
    if (type === 'dewbloom' && d.state === 'PHASED_OUT') {
      var rem = num(d.phaseLeft, 0), dur = Math.max(0.01, num(d.phaseDuration, 3.5));
      var frac = clamp(1 - rem / dur, 0, 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 130, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(x, y - 4, 24, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 244, 180, ' + (0.16 + 0.14 * Math.sin(time * 7)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(x, y - 4, 18 * (0.4 + 0.6 * frac), 6 * (0.4 + 0.6 * frac), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // dewbloom pre-vanish telegraph & re-entry shimmer
    var pTele = type === 'dewbloom' ? clamp(num(d.phaseTelegraph, 0), 0, 1) : 0;
    var pIn = type === 'dewbloom' ? clamp(num(d.phaseInT, 0) / 0.35, 0, 1) : 0;
    if (pTele > 0) {
      alpha *= (1 - pTele * 0.62) * (0.75 + 0.25 * Math.sin(time * 28));
      overlays.push({ color: '#e6f7ff', a: pTele * 0.45 });
    } else if (pIn > 0) {
      alpha *= (1 - pIn * 0.45);
      sx *= (1 - pIn * 0.14);
      sy *= (1 + pIn * 0.14);
      overlays.push({ color: '#fff7c2', a: pIn * 0.5 });
    }

    // drop shadow
    var shW = type === 'stonecap' ? 36 : 28;
    shadow(ctx, x, y + 1, shW * (1 + swell * 0.2), 8, alpha);

    // dewbloom glow
    var pulse = clamp(num(d.pulse, 0), 0, 1);
    if (type === 'dewbloom' && pulse > 0.01) {
      var gy = y - 62, gr = 34 + pulse * 18 + Math.sin(time * 8) * 3 * pulse;
      var gg = ctx.createRadialGradient(x, gy, 4, x, gy, gr);
      gg.addColorStop(0, 'rgba(255,255,220,' + (0.75 * pulse * alpha).toFixed(3) + ')');
      gg.addColorStop(0.5, 'rgba(170,230,255,' + (0.35 * pulse * alpha).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(170,230,255,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(x, gy, gr, 0, Math.PI * 2); ctx.fill();
      overlays.push({ color: '#fffbe0', a: pulse * 0.28 });
    }

    if (flash > 0) overlays.push({ color: '#ffffff', a: flash * 0.7 });
    var st0 = shovelTarget(game);
    if (st0 && st0.def === d) overlays.push({ color: '#ff3b30', a: 0.3 + 0.12 * Math.sin(time * 8) });

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + ox, y + sinkY);
    ctx.rotate(rot);
    ctx.scale(s * sx, s * sy * (dying ? 1 - (1 - alpha) * 0.3 : 1));
    if (imgOk(img)) this._sprite(ctx, img, key, overlays);
    else this._fallbackDefender(ctx, type);
    ctx.restore();

    // dewbloom sparkles when about to produce
    if (type === 'dewbloom' && pulse > 0.55) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * alpha).toFixed(3) + ')';
      for (var i = 0; i < 4; i++) {
        var an = time * 2.5 + i * Math.PI / 2;
        var rr = 30 + Math.sin(time * 5 + i) * 4;
        star4(ctx, x + Math.cos(an) * rr, y - 62 + Math.sin(an) * rr * 0.7, 3 + pulse * 2);
      }
    }
    // ember fuse spark
    if (type === 'emberGourd') {
      var fx0 = x + ox + 21 * s * (1 + swell * 0.22), fy0 = y - 100 * s * (1 + swell * 0.16);
      var fr = 6 + Math.abs(Math.sin(time * 37)) * 6 + swell * 6;
      var fg = ctx.createRadialGradient(fx0, fy0, 1, fx0, fy0, fr * 2);
      fg.addColorStop(0, 'rgba(255,255,200,0.95)'); fg.addColorStop(0.4, 'rgba(255,170,40,0.6)'); fg.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx0, fy0, fr * 2, 0, Math.PI * 2); ctx.fill();
    }
    // muzzle puff
    if (sa > 0.3 && (type === 'pipPod' || type === 'twinPod' || type === 'frostThistle')) {
      ctx.fillStyle = type === 'frostThistle' ? 'rgba(220,245,255,' + (sa * 0.8).toFixed(3) + ')' : 'rgba(235,255,210,' + (sa * 0.7).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x + 36, y - 58, 4 + (1 - sa) * 8, 0, Math.PI * 2); ctx.fill();
    }
    // hp bar
    var hp = num(d.hp, 0), maxHp = num(d.maxHp, 0);
    if (!dying && type !== 'emberGourd' && maxHp > 0 && hp < maxHp) {
      hpBar(ctx, x, y - 104, 44, hp / maxHp, hp / maxHp > 0.5 ? '#7be05a' : (hp / maxHp > 0.25 ? '#f2c94c' : '#ef5a4a'));
    }
  };

  function star4(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.28, y - r * 0.28); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.28, y + r * 0.28);
    ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.28, y + r * 0.28); ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.28, y - r * 0.28);
    ctx.closePath(); ctx.fill();
  }

  // ---------------------------------------------------------------- enemies
  Renderer.prototype._enemy = function (ctx, e, game, time) {
    var c = C();
    var type = e.type || 'gloomling';
    var key = ENEMY_KEY[type] || 'en-gloomling';
    var img = asset(key);
    var row = num(e.row, 0);
    var x = num(e.x, c.STAGE_W), y = num(e.y, rowY(row));
    var animT = num(e.animT, time), phase = hash(num(e.id, 0) + 3) * 6.28;
    var state = e.state || 'WALKING';
    var s = SPRITE_SCALE.enemy;
    var slowed = num(e.slowT, 0) > 0, burning = num(e.burnT, 0) > 0;
    var spd = slowed ? 0.5 : 1;
    var t = animT * spd;
    var flash = clamp(num(e.flash, 0) / num(c.HIT_FLASH, 0.12), 0, 1);

    var rot = 0, sx = 1, sy = 1, lift = 0, ox = 0, alpha = 1, sink = 0;
    if (state === 'WALKING' || state === 'IDLE') {
      var stepW = Math.sin(t * 5.5 + phase);
      rot = stepW * 0.07;
      lift = -Math.abs(Math.cos(t * 5.5 + phase)) * 3;
      sx = 1 + Math.abs(stepW) * 0.03; sy = 1 - Math.abs(stepW) * 0.03;
      if (type === 'hopper') { lift = -Math.abs(Math.sin(t * 7 + phase)) * 10; sy = 1 + Math.sin(t * 14 + phase) * 0.06; sx = 2 - sy; rot = -0.08; }
    } else if (state === 'ATTACKING') {
      var chomp = Math.max(0, Math.sin(t * 12 + phase));
      rot = -0.14 - chomp * 0.08;
      ox = -chomp * 4;
      sy = 1 - chomp * 0.07; sx = 1 + chomp * 0.06;
    } else if (state === 'LEAPING') {
      var lt = clamp(num(e.leapT, 0), 0, 1);
      lift = -Math.sin(lt * Math.PI) * 78;
      rot = -0.35 + lt * 0.6;
      var st = lt < 0.15 ? (1 - lt / 0.15) : (lt > 0.85 ? (lt - 0.85) / 0.15 : 0);
      sy = 1 + (lt > 0.15 && lt < 0.85 ? 0.12 : -0.15 * st); sx = 2 - sy;
    } else if (state === 'DYING') {
      var dt = clamp(num(e.dyingT, 0) / 0.6, 0, 1);
      alpha = 1 - dt * dt;
      sink = dt * 18;
      sy = 1 - dt * 0.45; sx = 1 + dt * 0.35;
      rot = dt * 0.25;
    }

    // shadow (shrinks while airborne)
    var air = clamp(-lift / 80, 0, 1);
    shadow(ctx, x, y + 1, 28 * (1 - air * 0.5), 8 * (1 - air * 0.5), alpha * (1 - air * 0.4));

    var overlays = [];
    if (burning) overlays.push({ color: '#2a1408', a: 0.55 });
    if (slowed) overlays.push({ color: '#6fc6ff', a: 0.42 });
    if (flash > 0) overlays.push({ color: '#ffffff', a: flash * 0.7 });

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + ox, y + lift + sink);
    ctx.rotate(rot);
    ctx.scale(s * sx, s * sy);
    if (imgOk(img)) this._sprite(ctx, img, key, overlays);
    else {
      ctx.fillStyle = burning ? '#3b2630' : (slowed ? '#7d8fd8' : '#7d50b4'); ctx.strokeStyle = '#24132f'; ctx.lineWidth = 4;
      roundRect(ctx, -30, -96, 60, 94, 26); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#efff7a'; ctx.beginPath(); ctx.arc(-16, -62, 6, 0, Math.PI * 2); ctx.arc(2, -64, 6, 0, Math.PI * 2); ctx.fill();
    }
    // armor
    var armor = e.armor;
    if (armor && armor.kind && state !== 'DYING') {
      var akey = armor.kind === 'pot' ? 'armor-pot' : 'armor-cap';
      var aimg = asset(akey);
      var head = HEAD[key] || HEAD['en-gloomling'];
      var anc = ARMOR_ANCHOR[akey];
      var dmg = armor.maxHp ? 1 - clamp(num(armor.hp, 0) / armor.maxHp, 0, 1) : 0;
      ctx.save();
      ctx.translate(head.x, head.y + 2);
      var wob = flash > 0 ? Math.sin(time * 55) * 0.18 * flash : 0;
      ctx.rotate(wob - dmg * 0.22);
      ctx.translate(0, -flash * 3);
      if (imgOk(aimg)) {
        var aw = aimg.naturalWidth || aimg.width, ah = aimg.naturalHeight || aimg.height;
        ctx.translate(aw / 2 - anc.cx, ah - anc.by);
        var aov = [];
        if (dmg > 0.5) aov.push({ color: '#2a1d14', a: (dmg - 0.5) * 0.5 });
        if (burning) aov.push({ color: '#2a1408', a: 0.5 });
        if (slowed) aov.push({ color: '#6fc6ff', a: 0.35 });
        if (flash > 0) aov.push({ color: armor.kind === 'pot' ? '#fffbe8' : '#ffffff', a: flash * (armor.kind === 'pot' ? 1 : 0.8) });
        this._sprite(ctx, aimg, akey, aov);
      } else {
        ctx.fillStyle = armor.kind === 'pot' ? '#a3acb6' : '#a8743f';
        ctx.beginPath(); ctx.ellipse(0, -16, 32, 18, 0, Math.PI, 0); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    // metallic glint on pot flash
    if (armor && armor.kind === 'pot' && flash > 0.3 && state !== 'DYING') {
      ctx.fillStyle = 'rgba(255,255,240,' + flash.toFixed(3) + ')';
      star4(ctx, x - 14, y + lift - 96, 8 + flash * 6);
    }
    // slowed frost specks
    if (slowed && state !== 'DYING') {
      ctx.fillStyle = 'rgba(235,250,255,0.9)';
      for (var i = 0; i < 5; i++) {
        var hx = hash(num(e.id, 0) * 7 + i);
        var fy = y + lift - 10 - ((time * 18 + hx * 90) % 90);
        var fxp = x - 26 + hx * 52 + Math.sin(time * 3 + i) * 3;
        star4(ctx, fxp, fy, 2.5 + hash(i + 5) * 2);
      }
    }
    // burning embers / smoke
    if (burning && state !== 'DYING') {
      for (i = 0; i < 4; i++) {
        var hb = hash(num(e.id, 0) * 3 + i * 11);
        var k = (time * 0.9 + hb) % 1;
        ctx.fillStyle = 'rgba(70,60,60,' + (0.45 * (1 - k)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - 16 + hb * 32, y + lift - 70 - k * 40, 5 + k * 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,150,50,' + (0.9 * (1 - k)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - 20 + hb * 40, y + lift - 30 - k * 50, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    // hp bar (only after damage)
    var hp = num(e.hp, 0), maxHp = num(e.maxHp, 0);
    var armorDamaged = armor && armor.maxHp && armor.hp < armor.maxHp;
    if (state !== 'DYING' && maxHp > 0 && (hp < maxHp || armorDamaged)) {
      var topY = y + lift - (key === 'en-hopper' ? 124 : 112) * s;
      hpBar(ctx, x, topY, 40, hp / maxHp, '#c46bff', armor && armor.maxHp ? armor.hp / armor.maxHp : null);
    }
  };

  // ---------------------------------------------------------------- projectiles
  Renderer.prototype._projectile = function (ctx, p, alpha, time) {
    if (p.dead) return;
    var type = p.type === 'frost' ? 'frost' : 'seed';
    var step = num(C().SIM_STEP, 1 / 60);
    var x = num(p.x, 0) + num(p.vx, 0) * step * clamp(alpha, 0, 1), y = num(p.y, 0);
    var gy = rowY(num(p.row, 0));
    shadow(ctx, x, gy, 9, 3, 0.8);
    var key = 'proj-' + type, img = asset(key);
    if (type === 'frost') {
      // icy trail
      for (var i = 1; i <= 4; i++) {
        ctx.fillStyle = 'rgba(200,240,255,' + (0.5 - i * 0.1).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - i * 8, y + Math.sin(time * 20 + i) * 1.5, 5 - i * 0.8, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = 'rgba(220,255,190,0.35)';
      ctx.beginPath(); ctx.ellipse(x - 10, y, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.translate(x, y);
    if (type === 'frost') ctx.rotate(Math.sin(time * 10 + num(p.id, 0)) * 0.12);
    if (imgOk(img)) {
      var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = type === 'frost' ? '#bfeaff' : '#8fdc4e'; ctx.strokeStyle = '#1e2a1d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  };

  // ---------------------------------------------------------------- pickups
  Renderer.prototype._pickup = function (ctx, p, time) {
    var x = num(p.x, 0), y = num(p.y, 0);
    var state = p.state || 'FALLING';
    var age = num(p.age, time), ttl = num(p.ttl, 9);
    var a = 1;
    if (state === 'RESTING' && ttl < 2) a = clamp(ttl / 2, 0, 1) * (0.65 + 0.35 * Math.sin(time * 18));
    var bob = state === 'RESTING' ? Math.sin(age * 3) * 3 : 0;
    var sc = SPRITE_SCALE.pickup * (state === 'COLLECTING' ? 0.8 : 1);
    var phase = hash(num(p.id, 0));
    ctx.globalAlpha = a;
    if (state === 'RESTING') shadow(ctx, x, y + 22, 14, 4, 0.7 * a);
    // soft halo
    var hr = 30 + Math.sin(time * 4 + phase * 6) * 3;
    var hg = ctx.createRadialGradient(x, y + bob, 4, x, y + bob, hr);
    hg.addColorStop(0, 'rgba(200,245,255,0.55)'); hg.addColorStop(1, 'rgba(200,245,255,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(x, y + bob, hr, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(state === 'FALLING' ? Math.sin(time * 3 + phase * 6) * 0.12 : 0);
    var img = asset('pickup-dew');
    ctx.scale(sc, sc);
    if (imgOk(img)) {
      var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      ctx.drawImage(img, -w / 2, -h / 2 - 2, w, h);
    } else {
      ctx.fillStyle = '#6cc8f5'; ctx.strokeStyle = '#123552'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -26); ctx.quadraticCurveTo(18, 0, 16, 10); ctx.arc(0, 10, 16, 0, Math.PI); ctx.quadraticCurveTo(-18, 0, 0, -26); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    // orbiting sparkle
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    var an = time * 3 + phase * 6;
    star4(ctx, x + Math.cos(an) * 22, y + bob + Math.sin(an) * 14, 3 + Math.abs(Math.sin(time * 6 + phase * 9)) * 3);
  };

  // ---------------------------------------------------------------- fx
  Renderer.prototype._fx = function (ctx, f, time) {
    var life = Math.max(0.0001, num(f.life, 0.5));
    var t = clamp(num(f.t, 0) / life, 0, 1);
    var x = num(f.x, 0), y = num(f.y, 0);
    var seed = num(f.id, Math.floor(x * 3 + y * 7));
    var i, n, a;
    switch (f.type) {
      case 'burst': {
        var ease = 1 - Math.pow(1 - t, 3);
        var R = num(f.r, 150);
        // flash core
        if (t < 0.35) {
          var cg = ctx.createRadialGradient(x, y - 30, 4, x, y - 30, R * (0.4 + t * 1.5));
          cg.addColorStop(0, 'rgba(255,255,220,' + (1 - t / 0.35).toFixed(3) + ')');
          cg.addColorStop(0.4, 'rgba(255,200,60,' + (0.9 * (1 - t / 0.35)).toFixed(3) + ')');
          cg.addColorStop(1, 'rgba(255,90,20,0)');
          ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(x, y - 30, R * (0.4 + t * 1.5), 0, Math.PI * 2); ctx.fill();
        }
        // expanding ring (perspective-squashed)
        ctx.save();
        ctx.translate(x, y - 20); ctx.scale(1, 0.7);
        ctx.strokeStyle = 'rgba(255,170,50,' + (1 - t).toFixed(3) + ')';
        ctx.lineWidth = 18 * (1 - t) + 2;
        ctx.beginPath(); ctx.arc(0, 0, 20 + R * ease, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,240,150,' + (0.8 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 6 * (1 - t) + 1;
        ctx.beginPath(); ctx.arc(0, 0, 10 + R * 0.75 * ease, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        // smoke puffs
        for (i = 0; i < 8; i++) {
          a = hash(seed + i) * Math.PI * 2;
          var sr = R * 0.5 * ease * (0.6 + hash(seed + i + 20) * 0.5);
          ctx.fillStyle = 'rgba(60,45,40,' + (0.45 * (1 - t)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * sr, y - 30 + Math.sin(a) * sr * 0.6 - t * 30, 14 + t * 22, 0, Math.PI * 2); ctx.fill();
        }
        // particles
        for (i = 0; i < 22; i++) {
          a = hash(seed + i * 3) * Math.PI * 2;
          var sp = 140 + hash(seed + i * 5) * 260;
          var tt = t * life;
          var px = x + Math.cos(a) * sp * tt, py = y - 30 + Math.sin(a) * sp * tt * 0.7 + 400 * tt * tt;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(255,240,160,' + (1 - t).toFixed(3) + ')' : 'rgba(255,' + (110 + (i * 13) % 80) + ',30,' + (1 - t).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(px, py, 2 + 3 * (1 - t), 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'splat': {
        var col = f.color || 'rgba(155,224,90,';
        if (col.charAt(0) === '#') col = hexToRgbaPrefix(col);
        n = 7;
        for (i = 0; i < n; i++) {
          a = -Math.PI * 0.5 + (hash(seed + i) - 0.5) * Math.PI * 1.6;
          var d = 6 + t * (16 + hash(seed + i + 9) * 18);
          ctx.fillStyle = col + (0.9 * (1 - t)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + t * t * 14, 3.5 * (1 - t * 0.6), 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = col + (0.6 * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x, y, 7 * (1 - t) + 2, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'armorPop': {
        var akey = f.kind === 'pot' ? 'armor-pot' : 'armor-cap';
        var img = asset(akey);
        var tt2 = t * life;
        var ax = x + 70 * tt2, ay = y - 260 * tt2 + 700 * tt2 * tt2;
        ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
        ctx.translate(ax, ay);
        ctx.rotate(tt2 * 9);
        if (imgOk(img)) {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          ctx.scale(SPRITE_SCALE.enemy, SPRITE_SCALE.enemy);
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
        } else {
          ctx.fillStyle = f.kind === 'pot' ? '#a3acb6' : '#a8743f';
          ctx.beginPath(); ctx.ellipse(0, 0, 28, 16, 0, Math.PI, 0); ctx.fill();
        }
        break;
      }
      case 'float': {
        var text = f.text != null ? String(f.text) : '';
        if (!text) break;
        var fy = y - 46 * (1 - Math.pow(1 - t, 2));
        ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
        ctx.font = 'bold ' + num(f.size, 24) + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,30,40,0.85)';
        ctx.strokeText(text, x, fy);
        ctx.fillStyle = f.color || '#bff3ff';
        ctx.fillText(text, x, fy);
        break;
      }
      case 'dust':
      case 'leapDust': {
        var wide = f.type === 'leapDust';
        n = wide ? 8 : 6;
        for (i = 0; i < n; i++) {
          a = wide ? (i % 2 ? 0 : Math.PI) + (hash(seed + i) - 0.5) * 0.6 : (i / n) * Math.PI * 2 + hash(seed + i);
          var dd = 8 + t * (wide ? 50 : 30) * (0.6 + hash(seed + i + 4) * 0.6);
          ctx.fillStyle = 'rgba(190,165,120,' + (0.6 * (1 - t)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * dd, y - 6 + Math.sin(a) * dd * (wide ? 0.25 : 0.45) - t * 10, 6 + t * 10, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'frost': {
        n = 8;
        ctx.fillStyle = 'rgba(225,248,255,' + (1 - t).toFixed(3) + ')';
        for (i = 0; i < n; i++) {
          a = (i / n) * Math.PI * 2 + hash(seed + i) * 0.5;
          var fd = 6 + t * 26;
          star4(ctx, x + Math.cos(a) * fd, y + Math.sin(a) * fd, 4 * (1 - t) + 1.5);
        }
        ctx.strokeStyle = 'rgba(150,215,255,' + (0.8 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 6 + t * 20, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      default:
        break; // unknown fx types draw nothing
    }
  };

  function hexToRgbaPrefix(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var v = parseInt(h, 16);
    if (!isFinite(v)) return 'rgba(155,224,90,';
    return 'rgba(' + ((v >> 16) & 255) + ',' + ((v >> 8) & 255) + ',' + (v & 255) + ',';
  }

  BB.Renderer = Renderer;
})();
