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
  /** game.rules or null (null = old, rule-less behaviour). */
  function rulesOf(game) { var r = game && game.rules; return (r && typeof r === 'object') ? r : null; }
  function laneOpen(rules, row) { return !(rules && Array.isArray(rules.lanesOpen) && rules.lanesOpen[row] === false); }
  /** Player setting from BB.Meta (Settings panel), or the default when there is no meta layer. */
  function setting(k, dflt) {
    try { if (BB.Meta && typeof BB.Meta.setting === 'function') { var v = BB.Meta.setting(k); if (v !== undefined) return v; } } catch (e) { /* */ }
    return dflt;
  }
  // Good / bad feedback colours. Colorblind mode swaps red/green for orange/blue (and every warning keeps its icon).
  var PAL = {
    normal: { good: '120,255,120', goodLine: '170,255,150', bad: '255,70,60', badLine: '255,100,90', badHex: '#ff3b30', warn: '255,45,35', warnLine: '255,90,70', warnHex: '#ff4a3d' },
    cb:     { good: '90,170,255', goodLine: '150,205,255', bad: '255,159,28', badLine: '255,190,90', badHex: '#ff9f1c', warn: '255,140,0', warnLine: '255,190,60', warnHex: '#ff9f1c' }
  };
  function pal() { return setting('colorblind', false) ? PAL.cb : PAL.normal; }
  function isBlocked(rules, row, col) {
    if (!rules || !Array.isArray(rules.blocked)) return false;
    for (var i = 0; i < rules.blocked.length; i++) {
      var b = rules.blocked[i];
      if (b && Number(b[0]) === row && Number(b[1]) === col) return true;
    }
    return false;
  }
  function tileDenied(rules, row, col) { return !laneOpen(rules, row) || isBlocked(rules, row, col); }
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
  var ENEMY_KEY = { gloomling: 'en-gloomling', capped: 'en-gloomling', potted: 'en-gloomling', hopper: 'en-hopper', banner: 'en-banner',
                    shielded: 'en-gloomling', splitter: 'en-splitter', dropling: 'en-dropling',
                    monarch: 'en-monarch', eliteMonarch: 'en-monarch' };
  var BOSS_TYPES = { monarch: 1, eliteMonarch: 1 };
  // Head anchor (feet-relative, in sprite units) where the armor's bottom rim sits, plus head center x offset.
  var HEAD = { 'en-gloomling': { y: -74, x: 1 }, 'en-banner': { y: -74, x: 1 }, 'en-hopper': { y: -88, x: 4 }, 'en-monarch': { y: -116, x: -1 },
               'en-splitter': { y: -80, x: 2 }, 'en-dropling': { y: -78, x: 0 } };
  var ARMOR_ANCHOR = { 'armor-cap': { cx: 32, by: 41 }, 'armor-pot': { cx: 37, by: 49 }, 'armor-crown': { cx: 40, by: 56 }, 'armor-shield': { cx: 26, by: 74 } };
  var ARMOR_KEY = { cap: 'armor-cap', pot: 'armor-pot', crown: 'armor-crown', shield: 'armor-shield' };
  // A front shield is held in front of the body (feet-relative sprite units), not worn on the head.
  var SHIELD_POS = { x: -34, y: -6 };
  // The boss sprite is authored larger (150x170); e.scale is relative to a regular 110px-tall Gloomling.
  var BOSS_BASE_H = 110;
  var ELITE_TINT = '#1c0838';   // elite = a darker 'midnight' Monarch with an emerald ground aura
  var DEF_COLORS = { dewbloom: '#7fadf7', pipPod: '#86d65b', stonecap: '#9aa5ae', emberGourd: '#f26a2c', frostThistle: '#9fd3f3', twinPod: '#5aad40',
                     lumenBulb: '#ffd85a', brambleMat: '#6e8f34' };
  var FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

  function Renderer() {
    this.bg = null; this.bgK = 0; this.bgSig = '';
    this.boss = {};   // enemy id -> {phase, t0} (renderer-only memory for the phase-change flash)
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
      var bg = this._getBackground(ctx, rulesOf(game));
      // Unshaken backdrop first so a shake never reveals the void behind the stage.
      if (bg) ctx.drawImage(bg, 0, 0, C().STAGE_W, C().STAGE_H);
      var sh = game.shake;
      var shakeOn = setting('shake', true) && !setting('reducedMotion', false);
      if (shakeOn && sh && num(sh.t, 0) > 0 && num(sh.mag, 0) > 0) {
        var m = sh.mag * Math.min(1, sh.t * 4);
        ctx.translate(Math.sin(time * 71.3) * m + Math.sin(time * 23.1) * m * 0.35,
                      Math.cos(time * 89.7) * m * 0.7);
        if (bg) ctx.drawImage(bg, 0, 0, C().STAGE_W, C().STAGE_H);
      }
      if (!setting('reducedMotion', false)) this._safe(ctx, function () { self._ambient(ctx, game, time); });
      this._each(ctx, game.decals, function (d) { self._decal(ctx, d); });
      this._safe(ctx, function () { self._hover(ctx, game, time); });
      this._safe(ctx, function () { self._guardPosts(ctx, game, time); });
      this._each(ctx, game.sweepers, function (s) { if (laneOpen(rulesOf(game), num(s.row, 0))) self._sweeper(ctx, s, time); });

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
      var rules = rulesOf(game);
      if (rules && rules.fog) this._safe(ctx, function () { self._fog(ctx, game, time); });
      if (rules && rules.dusk) this._safe(ctx, function () { self._duskTop(ctx, game, time); });
    } catch (err) {
      this.lastError = err;
    } finally {
      while (depth-- > 0) ctx.restore();
    }
  };

  Renderer.prototype.invalidate = function () { this.bg = null; this.bgSig = ''; };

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
  /** Cache key for the static backdrop: anything in rules that changes the lawn, plus which tile sprites are ready. */
  function backgroundSig(rules) {
    if (!rules) return 'classic';
    var parts = [String(rules.stageId == null ? '' : rules.stageId), rules.dusk ? 'D' : 'd'];
    var lo = Array.isArray(rules.lanesOpen) ? rules.lanesOpen : [];
    var l = '';
    for (var i = 0; i < (C().ROWS || 5); i++) l += lo[i] === false ? '0' : '1';
    parts.push(l);
    var bl = Array.isArray(rules.blocked) ? rules.blocked : [];
    var bs = [];
    for (i = 0; i < bl.length; i++) if (bl[i]) bs.push((bl[i][0] | 0) + ':' + (bl[i][1] | 0));
    parts.push(bs.sort().join(','));
    parts.push(imgOk(asset('tile-blocked')) ? 'T' : 't', imgOk(asset('lane-closed')) ? 'L' : 'l');
    return parts.join('|');
  }

  Renderer.prototype._getBackground = function (ctx, rules) {
    var sig = 'classic';
    try { sig = backgroundSig(rules); } catch (e) { sig = 'classic'; rules = null; }
    var k = 1;
    try {
      if (ctx.getTransform) { var m = ctx.getTransform(); k = Math.sqrt(m.a * m.a + m.b * m.b); }
    } catch (e) { k = 1; }
    k = clamp(Math.ceil(num(k, 1) * 2) / 2, 1, 3);
    if (this.bg && this.bgK === k && this.bgSig === sig && this.bg.width > 1) return this.bg;
    var cv = makeCanvas(C().STAGE_W * k, C().STAGE_H * k);
    if (!cv) return null;
    var g = cv.getContext('2d');
    g.scale(k, k);
    try { this._paintBackground(g, rules); } catch (err) { this.lastError = err; }
    this.bg = cv; this.bgK = k; this.bgSig = sig;
    return cv;
  };

  Renderer.prototype._paintBackground = function (g, rules) {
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
    // stage rules: closed lanes (overgrown strips) and blocked tiles
    try { this._paintRuleTiles(g, rules); } catch (err) { this.lastError = err; }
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
      if (!laneOpen(rules, r)) { paintBarricade(g, x, y); continue; }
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
      if (!laneOpen(rules, r)) continue; // closed lane: the hedge stays solid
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
      for (r = 0; r < c.ROWS; r++) if (laneOpen(rules, r) && Math.abs(y - (rowY(r) - 4)) < 18 && x > HX + 10) nearLane = true;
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

    // --- dusk grade (static part; fireflies and the vignette are drawn live by _duskTop)
    if (rules && rules.dusk) {
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = '#77739f'; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = 'rgba(40,24,90,0.16)'; g.fillRect(0, 0, W, H);
      var hz = g.createLinearGradient(0, 30, 0, LY);
      hz.addColorStop(0, 'rgba(255,150,120,0)'); hz.addColorStop(1, 'rgba(255,150,120,0.28)');
      g.fillStyle = hz; g.fillRect(0, 30, W, LY - 30);
      var mx = 1090, my = 52;
      var mg = g.createRadialGradient(mx, my, 10, mx, my, 60);
      mg.addColorStop(0, 'rgba(255,248,210,0.45)'); mg.addColorStop(1, 'rgba(255,248,210,0)');
      g.fillStyle = mg; g.beginPath(); g.arc(mx, my, 60, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff6d6'; g.beginPath(); g.arc(mx, my, 15, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(200,190,160,0.45)'; g.beginPath(); g.arc(mx - 4, my - 3, 3.5, 0, Math.PI * 2); g.arc(mx + 5, my + 4, 2.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,240,0.8)';
      for (i = 0; i < 24; i++) { g.beginPath(); g.arc(rng() * W, 6 + rng() * 70, 0.7 + rng() * 1.1, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
  };

  /** Wooden "lane closed" barricade with brambles, drawn where the beetle mat would be. */
  function paintBarricade(g, x, y) {
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = 'rgba(30,20,10,0.3)'; g.beginPath(); g.ellipse(x, y + 2, 42, 10, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2a1a0e'; g.lineWidth = 3;
    [-28, 28].forEach(function (dx) {
      g.fillStyle = '#8c5a2e';
      roundRect(g, x + dx - 5, y - 52, 10, 54, 3); g.fill(); g.stroke();
      g.fillStyle = '#b07a43'; g.fillRect(x + dx - 3, y - 49, 3, 46);
    });
    function plank(a, yy) {
      g.save(); g.translate(x, yy); g.rotate(a);
      g.fillStyle = '#c08a4f'; roundRect(g, -44, -7, 88, 14, 4); g.fill(); g.stroke();
      g.strokeStyle = '#8c5a2e'; g.lineWidth = 2; g.beginPath(); g.moveTo(-38, 0); g.lineTo(-14, 0); g.moveTo(4, 2); g.lineTo(30, 2); g.stroke();
      g.fillStyle = '#2a1a0e'; g.beginPath(); g.arc(-32, 0, 1.8, 0, Math.PI * 2); g.arc(32, 0, 1.8, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    plank(0.32, y - 26); plank(-0.32, y - 26);
    g.strokeStyle = '#2a1a0e'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(x - 40, y - 4); g.bezierCurveTo(x - 16, y - 24, x + 8, y + 4, x + 40, y - 14); g.stroke();
    g.strokeStyle = '#6e3f78'; g.lineWidth = 2.6; g.stroke();
    g.fillStyle = '#b48ad0';
    [[-26, -13], [0, -8], [24, -8]].forEach(function (o) {
      g.beginPath(); g.moveTo(x + o[0], y + o[1]); g.lineTo(x + o[0] + 4, y + o[1] - 7); g.lineTo(x + o[0] + 6, y + o[1]); g.closePath(); g.fill();
    });
    g.restore();
  }

  Renderer.prototype._paintRuleTiles = function (g, rules) {
    if (!rules) return;
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, TW = c.TILE_W, TH = c.TILE_H;
    var closedImg = asset('lane-closed'), blockImg = asset('tile-blocked');
    var r, col, i;
    for (r = 0; r < c.ROWS; r++) {
      if (laneOpen(rules, r)) continue;
      var y0 = LY + r * TH;
      for (col = 0; col < c.COLS; col++) {
        var x0 = LX + col * TW;
        if (imgOk(closedImg)) g.drawImage(closedImg, x0, y0, TW, TH);
        else {
          g.fillStyle = '#3d5630'; g.fillRect(x0, y0, TW, TH);
          g.strokeStyle = '#6e3f78'; g.lineWidth = 4;
          g.beginPath(); g.moveTo(x0, y0 + 40); g.quadraticCurveTo(x0 + 50, y0 + 70, x0 + TW, y0 + 40); g.stroke();
        }
      }
      // break up the tile repeat with a few extra leaf clumps and toadstools
      for (i = 0; i < c.COLS * 2; i++) {
        var vx = LX + hash(r * 97 + i) * c.COLS * TW, vy = y0 + 18 + hash(r * 131 + i) * (TH - 30);
        g.fillStyle = 'rgba(28,44,24,0.55)';
        g.beginPath(); g.ellipse(vx, vy, 10 + hash(i + r * 3) * 12, 5 + hash(i * 3 + r) * 5, hash(i) * 3, 0, Math.PI * 2); g.fill();
        if (hash(i * 5 + r * 11) < 0.25) {
          g.fillStyle = '#e6dcc4'; g.fillRect(vx - 1.5, vy - 8, 3, 8);
          g.fillStyle = hash(i + 9) < 0.5 ? '#9b6bd6' : '#d0773a';
          g.beginPath(); g.ellipse(vx, vy - 8, 6, 3.5, 0, Math.PI, 0); g.fill();
        }
      }
      // blend the strip edges into the neighbouring grass
      var tg = g.createLinearGradient(0, y0, 0, y0 + 14);
      tg.addColorStop(0, 'rgba(10,25,10,0.45)'); tg.addColorStop(1, 'rgba(10,25,10,0)');
      g.fillStyle = tg; g.fillRect(LX, y0, c.COLS * TW, 14);
      var bg2 = g.createLinearGradient(0, y0 + TH - 10, 0, y0 + TH);
      bg2.addColorStop(0, 'rgba(10,20,5,0)'); bg2.addColorStop(1, 'rgba(10,20,5,0.4)');
      g.fillStyle = bg2; g.fillRect(LX, y0 + TH - 10, c.COLS * TW, 10);
      g.fillStyle = '#2c4224';
      for (i = 0; i <= c.COLS * 4; i++) {
        var bx = LX + i * TW / 4;
        g.beginPath(); g.arc(bx, y0 + 1, 5 + hash(r * 50 + i) * 4, Math.PI, 0); g.fill();
        g.beginPath(); g.arc(bx + 12, y0 + TH - 1, 4 + hash(r * 70 + i) * 4, 0, Math.PI); g.fill();
      }
    }
    var bl = Array.isArray(rules.blocked) ? rules.blocked : [];
    for (i = 0; i < bl.length; i++) {
      var b = bl[i];
      if (!b) continue;
      r = Number(b[0]); col = Number(b[1]);
      if (!(r >= 0 && r < c.ROWS && col >= 0 && col < c.COLS) || !laneOpen(rules, r)) continue;
      var bx0 = LX + col * TW, by0 = LY + r * TH;
      g.fillStyle = 'rgba(40,60,20,0.18)'; g.fillRect(bx0, by0, TW, TH);
      if (imgOk(blockImg)) g.drawImage(blockImg, bx0, by0, TW, TH);
      else {
        g.fillStyle = '#8f949b'; g.strokeStyle = '#1e1a16'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(bx0 + TW / 2, by0 + TH * 0.72, 30, 22, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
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
    var denied = tileDenied(rulesOf(game), row, col);

    if (sel && sel.type === 'shovel') {
      if (occupant) {
        ctx.fillStyle = 'rgba(' + pal().bad + ',' + (0.22 + 0.1 * pulse).toFixed(3) + ')';
        roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(' + pal().badLine + ',0.95)'; ctx.lineWidth = 3; ctx.stroke();
        // the red X itself is drawn above the entities by _hoverTop so it stays readable
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
        roundRect(ctx, x0 + 4, y0 + 4, c.TILE_W - 8, c.TILE_H - 8, 10); ctx.stroke();
      }
      return;
    }
    if (sel && sel.type === 'card' && sel.id) {
      var valid = h.valid !== false && !occupant && !denied;
      // lane guide
      var P0 = pal();
      ctx.fillStyle = valid ? 'rgba(255,255,220,0.07)' : 'rgba(' + P0.bad + ',0.05)';
      ctx.fillRect(c.LAWN_X, y0, c.COLS * c.TILE_W, c.TILE_H);
      ctx.fillStyle = valid ? 'rgba(' + P0.good + ',' + (0.18 + 0.08 * pulse).toFixed(3) + ')' : 'rgba(' + P0.bad + ',0.25)';
      roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
      ctx.strokeStyle = valid ? 'rgba(' + P0.goodLine + ',0.95)' : 'rgba(' + P0.badLine + ',0.95)';
      ctx.lineWidth = 3; ctx.stroke();
      if (!occupant) {
        var img = asset('def-' + sel.id);
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.translate(colX(col), rowY(row));
        var s = SPRITE_SCALE.defender;
        ctx.scale(s, s);
        if (imgOk(img)) this._sprite(ctx, img, 'def-' + sel.id, valid ? null : [{ color: pal().badHex, a: 0.45 }]);
        else this._fallbackDefender(ctx, sel.id);
        ctx.restore();
      }
      return;
    }
    // no selection: faint cell outline (none on blocked tiles or closed lanes)
    if (denied) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
    roundRect(ctx, x0 + 4, y0 + 4, c.TILE_W - 8, c.TILE_H - 8, 10); ctx.stroke();
  };

  /** Dusk: soft blue-purple vignette over the world plus drifting fireflies (kept light so the board stays readable). */
  Renderer.prototype._duskTop = function (ctx, game, time) {
    var c = C(), W = c.STAGE_W, H = c.STAGE_H;
    var cx = c.LAWN_X + c.COLS * c.TILE_W / 2, cy = c.LAWN_Y + c.ROWS * c.TILE_H / 2;
    var vg = ctx.createRadialGradient(cx, cy, 260, cx, cy, 820);
    vg.addColorStop(0, 'rgba(18,10,48,0)');
    vg.addColorStop(1, 'rgba(18,10,48,0.5)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    var LX = c.LAWN_X, LY = c.LAWN_Y, LW = c.COLS * c.TILE_W + 120, LH = c.ROWS * c.TILE_H;
    for (var i = 0; i < 18; i++) {
      var h1 = hash(i * 3 + 101), h2 = hash(i * 7 + 211), h3 = hash(i * 11 + 307);
      var x = LX - 60 + ((h1 * LW + time * (6 + h3 * 10)) % LW) + Math.sin(time * (0.6 + h2) + i) * 18;
      var y = LY + h2 * LH + Math.sin(time * (0.8 + h3 * 0.7) + i * 2.1) * 22;
      var blink = 0.5 + 0.5 * Math.sin(time * (1.6 + h1 * 2) + i * 1.9);
      blink = blink * blink;
      if (blink < 0.04) continue;
      var gr = 9 + blink * 7;
      var fg = ctx.createRadialGradient(x, y, 0.5, x, y, gr);
      fg.addColorStop(0, 'rgba(250,255,170,' + (0.75 * blink).toFixed(3) + ')');
      fg.addColorStop(0.35, 'rgba(210,255,110,' + (0.32 * blink).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(180,255,90,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, y, gr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,220,' + (0.95 * blink).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
    }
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

  // ---------------------------------------------------------------- house guards
  /**
   * Five house guards, one per lane, posted on the patio at the house end of each lane.
   * READY = lit crest, ENGAGED = crest flaring while its beetle intercepts, LOST = broken crest.
   * The guard state comes from game.guardState(row) when available (see game.js).
   */
  Renderer.prototype._guardPosts = function (ctx, game, time) {
    var c = C(), rules = rulesOf(game), rows = c.ROWS || 5;
    var gx = num(c.HOUSE_GUARD_X, 118);
    for (var r = 0; r < rows; r++) {
      if (!laneOpen(rules, r)) continue;
      var state = 'READY';
      if (game && typeof game.guardState === 'function') state = game.guardState(r);
      else if (game && game.sweepers && game.sweepers[r] && game.sweepers[r].state === 'USED') state = 'LOST';
      this._guardPost(ctx, gx, rowY(r), r, state, time);
    }
  };

  Renderer.prototype._guardPost = function (ctx, x, y, row, state, time) {
    var lost = state === 'LOST';
    var engaged = state === 'ENGAGED';
    var pulse = engaged ? 1 : (0.5 + 0.5 * Math.sin(time * 2.2 + row * 1.3));
    var tilt = lost ? 0.34 : (engaged ? Math.sin(time * 26) * 0.05 : Math.sin(time * 1.4 + row) * 0.02);
    ctx.save();
    shadow(ctx, x, y + 1, 19, 6, 0.85);

    // stake driven into the patio
    ctx.strokeStyle = '#5d3a22'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(x, y - 42); ctx.stroke();
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 1.2, y + 1); ctx.lineTo(x - 1.2, y - 42); ctx.stroke();

    // soft glow while the guard is still posted
    if (!lost) {
      var gl = ctx.createRadialGradient(x, y - 62, 2, x, y - 62, 34);
      gl.addColorStop(0, 'rgba(150,255,190,' + (0.32 * pulse).toFixed(3) + ')');
      gl.addColorStop(1, 'rgba(150,255,190,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(x, y - 62, 34, 0, Math.PI * 2); ctx.fill();
    }

    ctx.translate(x, y - 62);
    ctx.rotate(tilt);

    // crest plate
    var body = lost ? '#5b5044' : (engaged ? '#33d391' : '#3f9f6b');
    var rim = lost ? '#2f2a24' : '#1e3a2b';
    ctx.beginPath();
    ctx.moveTo(-15, -20);
    ctx.lineTo(15, -20);
    ctx.quadraticCurveTo(16, 4, 0, 20);
    ctx.quadraticCurveTo(-16, 4, -15, -20);
    ctx.closePath();
    ctx.fillStyle = body; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = rim; ctx.stroke();

    // inner bevel
    ctx.beginPath();
    ctx.moveTo(-10, -15); ctx.lineTo(10, -15);
    ctx.quadraticCurveTo(11, 3, 0, 14);
    ctx.quadraticCurveTo(-11, 3, -10, -15);
    ctx.closePath();
    ctx.strokeStyle = lost ? 'rgba(60,50,40,0.55)' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5; ctx.stroke();

    if (lost) {
      // split + crack
      ctx.strokeStyle = 'rgba(20,15,10,0.8)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3, -17); ctx.lineTo(2, -7); ctx.lineTo(-4, -1); ctx.lineTo(3, 9); ctx.stroke();
      ctx.strokeStyle = 'rgba(235,80,66,0.95)'; ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-7, -11); ctx.lineTo(7, 5);
      ctx.moveTo(7, -11); ctx.lineTo(-7, 5);
      ctx.stroke();
    } else {
      // little sprout glyph: a guard's leaf
      ctx.strokeStyle = '#1e4a32'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -6); ctx.stroke();
      ctx.fillStyle = lost ? '#7d7365' : '#c9ffdf';
      ctx.beginPath(); ctx.ellipse(-4.5, -7, 5.5, 3.2, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(4.5, -9, 5, 3, 0.5, 0, Math.PI * 2); ctx.fill();
      if (engaged) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        star4(ctx, 0, -2, 5 + Math.sin(time * 22) * 1.5);
      }
    }
    ctx.restore();
  };

  // ---------------------------------------------------------------- fog (Misty Marsh)
  /** Mist over every fogged tile (game.isFogged); Lumen Bulbs light their area. Drawn above the lawn entities. */
  Renderer.prototype._fog = function (ctx, game, time) {
    var c = C(), fog = rulesOf(game).fog;
    if (!fog || typeof game.isFogged !== 'function') return;
    var still = setting('reducedMotion', false);
    for (var row = 0; row < c.ROWS; row++) {
      for (var col = fog.fromCol; col < c.COLS; col++) {
        if (!game.isFogged(row, col)) continue;
        var x0 = c.LAWN_X + col * c.TILE_W, y0 = c.LAWN_Y + row * c.TILE_H;
        var edge = col === fog.fromCol ? 0.55 : 0.86; // a softer first column so the fog line does not look cut
        var wob = still ? 0 : Math.sin(time * 0.7 + row * 1.7 + col * 0.9) * 0.05;
        var g = ctx.createLinearGradient(x0, 0, x0 + c.TILE_W, 0);
        g.addColorStop(0, 'rgba(196,210,214,' + (edge * 0.8 + wob).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(206,218,222,' + (0.88 + wob).toFixed(3) + ')');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, c.TILE_W + 1, c.TILE_H + 1);
      }
    }
    // drifting wisps across the fog bank
    if (!still) {
      var fx0 = c.LAWN_X + fog.fromCol * c.TILE_W, fw = (c.COLS - fog.fromCol) * c.TILE_W;
      for (var i = 0; i < 9; i++) {
        var h = hash(i * 7 + 3);
        var wx = fx0 + ((h * fw + time * (8 + h * 10)) % fw);
        var wy = c.LAWN_Y + hash(i * 11 + 1) * c.ROWS * c.TILE_H;
        if (game.isFogged(Math.floor((wy - c.LAWN_Y) / c.TILE_H), Math.floor((wx - c.LAWN_X) / c.TILE_W))) {
          ctx.fillStyle = 'rgba(240,246,248,0.22)';
          ctx.beginPath(); ctx.ellipse(wx, wy, 60 + h * 40, 14 + h * 8, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  };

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

    // idle volume-preserving squash/stretch (scaleX * scaleY ~= 1.0, +/-4%)
    var s = SPRITE_SCALE.defender;
    var w = Math.sin(animT * 2.6 + phase);
    var sy = 1 + w * 0.04, sx = 1 / sy, ox = 0, rot = Math.sin(animT * 1.3 + phase) * 0.025;
    var overlays = [];
    if (type === 'stonecap') { sy = 1 + w * 0.015; sx = 1 / sy; rot = 0; }
    if (type === 'brambleMat') { sy = 1 + w * 0.02; sx = 1 / sy; rot = 0; }
    if (type === 'lumenBulb') {
      var lg = ctx.createRadialGradient(x, y - 54, 6, x, y - 54, 58);
      var la = 0.22 + 0.08 * Math.sin(time * 2.4 + phase);
      lg.addColorStop(0, 'rgba(255,236,150,' + la.toFixed(3) + ')');
      lg.addColorStop(1, 'rgba(255,236,150,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(x, y - 54, 58, 0, Math.PI * 2); ctx.fill();
    }
    if (d.boosted && (type === 'pipPod' || type === 'twinPod' || type === 'frostThistle')) {
      ctx.fillStyle = 'rgba(255,240,170,' + (0.55 + 0.35 * Math.sin(time * 5 + phase)).toFixed(3) + ')';
      star4(ctx, x + 22, y - 86, 4.5);
    }

    // REVEAL entrance overshoot (0.2 -> 1.15 -> 1.0 + 0 -> 1 alpha)
    var revT = num(d.revealT, 0);
    if (revT > 0) {
      var rp = clamp(1 - revT / 0.22, 0, 1);
      var rScale = rp < 0.7 ? (0.2 + (rp / 0.7) * 0.95) : (1.15 - ((rp - 0.7) / 0.3) * 0.15);
      sx *= rScale; sy *= rScale;
      alpha *= clamp(rp * 1.4, 0, 1);
    }

    // Dewbloom generation bounce (1.0 -> 1.18 -> 0.94 -> 1.0)
    var gb = num(d.genBounceT, 0);
    if (type === 'dewbloom' && gb > 0) {
      var gp = clamp(1 - gb / 0.26, 0, 1);
      var bScale = gp < 0.45 ? (1 + (gp / 0.45) * 0.18) : (gp < 0.75 ? (1.18 - ((gp - 0.45) / 0.30) * 0.24) : (0.94 + ((gp - 0.75) / 0.25) * 0.06));
      sy *= bScale; sx *= (1 / bScale);
    }

    // ANTICIPATE pull-back (50ms plant wind-up)
    var antic = clamp(num(d.anticT, 0), 0, 1);
    if (antic > 0) {
      sx *= (1 + antic * 0.12);
      sy *= (1 - antic * 0.12);
      rot -= antic * 0.105; // ~-6 deg
      ox -= antic * 3;
    }

    // ATTACK snappy lunge + linger recoil
    var sa = clamp(num(d.shootAnim, 0) / 0.14, 0, 1);
    if (sa > 0) {
      var lunge = sa > 0.7 ? (sa - 0.7) / 0.3 : 0;
      ox += lunge * 7 - (1 - lunge) * sa * 5;
      sx *= (1 + lunge * 0.10 - (1 - lunge) * sa * 0.07);
      sy = 1 / Math.max(0.75, sx);
    }

    // HIT micro knockback jitter (+/-3px)
    var hj = num(d.hitJitterT, 0);
    if (hj > 0) {
      ox += Math.sin(time * 95 + phase) * 3 * clamp(hj / 0.08, 0, 1);
    }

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
  function bossStatScale(game, type) {
    var r = rulesOf(game);
    var st = (r && r.enemies && r.enemies[type]) || (C().ENEMIES && C().ENEMIES[type]) || null;
    return num(st && st.scale, 1.5);
  }

  Renderer.prototype._enemy = function (ctx, e, game, time) {
    var c = C();
    var type = e.type || 'gloomling';
    var isBoss = !!(BOSS_TYPES[type] || e.boss);
    var elite = isBoss && !!(e.elite || type === 'eliteMonarch');
    var key = ENEMY_KEY[type] || (isBoss ? 'en-monarch' : 'en-gloomling');
    var img = asset(key);
    var row = num(e.row, 0);
    var x = num(e.x, c.STAGE_W), y = num(e.y, rowY(row));
    var animT = num(e.animT, time), phase = hash(num(e.id, 0) + 3) * 6.28;
    var state = e.state || 'WALKING';
    var s = SPRITE_SCALE.enemy;
    var bs = 1;            // boss size relative to a regular Gloomling (1 for regular enemies)
    if (isBoss) {
      bs = clamp(num(e.scale, bossStatScale(game, type)), 0.5, 3);
      var nh = imgOk(img) ? (img.naturalHeight || img.height || 170) : BOSS_BASE_H;
      s = s * bs * BOSS_BASE_H / nh;
    } else if (num(e.scale, 1) !== 1) {
      s = s * clamp(num(e.scale, 1), 0.3, 2); // small spawn-only Gloomlings (Droplings)
    }
    var slowed = num(e.slowT, 0) > 0, burning = num(e.burnT, 0) > 0;
    var spd = slowed ? 0.5 : 1;
    var t = animT * spd;
    var flash = clamp(num(e.flash, 0) / num(c.HIT_FLASH, 0.12), 0, 1);
    var deathFlash = 0;

    var rot = 0, sx = 1, sy = 1, lift = 0, ox = 0, alpha = 1, sink = 0;
    if (state === 'WALKING' || state === 'IDLE') {
      var stepW = Math.sin(t * 5.5 + phase);
      rot = -0.04 + stepW * 0.07; // slight forward lean + walk rock
      lift = -Math.abs(Math.cos(t * 5.5 + phase)) * 4;
      sy = 1 + Math.abs(stepW) * 0.04; sx = 1 / sy;
      if (type === 'hopper') { lift = -Math.abs(Math.sin(t * 7 + phase)) * 10; sy = 1 + Math.sin(t * 14 + phase) * 0.06; sx = 1 / sy; rot = -0.08; }
      if (isBoss) { // heavy, lumbering gait
        var bw = Math.sin(t * 3.2 + phase);
        rot = -0.03 + bw * 0.035;
        lift = -Math.abs(Math.cos(t * 3.2 + phase)) * 3;
        sy = 1 + Math.abs(bw) * 0.035; sx = 1 / sy;
      }
    } else if (state === 'ATTACKING') {
      var ba = clamp(num(e.biteAnticipate, 0), 0, 1);
      var bl = clamp(num(e.biteLingerT, 0) / 0.11, 0, 1);
      if (bl > 0) {
        // Snappy lunge + linger impact frame
        rot = -0.24 * bl;
        ox = -8 * bl;
        sx = 1 + 0.10 * bl; sy = 1 / sx;
      } else if (ba > 0) {
        // Exaggerated anticipation pull-back before bite
        rot = 0.12 * ba;
        ox = 4 * ba;
        sx = 1 + 0.11 * ba; sy = 1 / sx;
      } else {
        var chomp = Math.max(0, Math.sin(t * 10 + phase));
        rot = -0.10 - chomp * 0.06;
        ox = -chomp * 3;
        sy = 1 - chomp * 0.05; sx = 1 / sy;
      }
      if (isBoss) { rot *= 0.55; ox *= 1.6; }
    } else if (state === 'LEAPING') {
      var lt = clamp(num(e.leapT, 0), 0, 1);
      lift = -Math.sin(lt * Math.PI) * 78;
      rot = -0.35 + lt * 0.6;
      var st = lt < 0.15 ? (1 - lt / 0.15) : (lt > 0.85 ? (lt - 0.85) / 0.15 : 0);
      sy = 1 + (lt > 0.15 && lt < 0.85 ? 0.12 : -0.15 * st); sx = 1 / sy;
    } else if (state === 'DYING') {
      if (isBoss) {
        // 1.6s: shuddering flash, then a big squash, sink and fade
        var bdt = clamp(num(e.dyingT, 0) / 1.6, 0, 1);
        if (bdt < 0.45) {
          var k0 = bdt / 0.45;
          ox = Math.sin(time * 70) * (3 + 4 * k0);
          sx = 1 + 0.05 * Math.sin(time * 31); sy = 1 / sx;
          deathFlash = (0.5 + 0.5 * Math.sin(time * 24)) * (0.35 + 0.5 * k0);
        } else {
          var bfp = (bdt - 0.45) / 0.55;
          alpha = 1 - bfp * bfp;
          sink = bfp * 34;
          sy = 1 - bfp * 0.5; sx = 1 + bfp * 0.4;
          rot = -bfp * 0.12;
          deathFlash = (1 - bfp) * 0.3;
        }
      } else {
        var dt = clamp(num(e.dyingT, 0) / 0.6, 0, 1);
        if (dt < 0.14) {
          // 80ms frozen squash peak before ooze pop/fade
          sx = 1.24; sy = 0.80; alpha = 1;
        } else {
          var fp = (dt - 0.14) / 0.86;
          alpha = 1 - fp * fp;
          sink = fp * 18;
          sy = 0.80 - fp * 0.35; sx = 1.24 + fp * 0.20;
          rot = fp * 0.25;
        }
      }
    }

    // REVEAL entrance overshoot
    var eRev = num(e.revealT, 0);
    if (eRev > 0 && state !== 'DYING') {
      var erp = clamp(1 - eRev / 0.22, 0, 1);
      var ers = erp < 0.7 ? (0.2 + (erp / 0.7) * 0.95) : (1.15 - ((erp - 0.7) / 0.3) * 0.15);
      sx *= ers; sy *= ers;
      alpha *= clamp(erp * 1.4, 0, 1);
    }

    // HIT micro knockback jitter (+/-3px)
    var ehj = num(e.hitJitterT, 0);
    if (ehj > 0 && state !== 'DYING') {
      ox += Math.sin(time * 95 + phase) * 3 * clamp(ehj / 0.08, 0, 1);
    }

    // boss phase-change flash (renderer-side memory of the last seen phase)
    var pf = 0;
    if (isBoss && e.id != null) {
      var ph = num(e.phase, 1), mem = this.boss[e.id];
      if (!mem || time < mem.seen) { mem = this.boss[e.id] = { phase: ph, t0: -99, seen: time }; }
      if (mem.phase !== ph) { mem.phase = ph; mem.t0 = time; }
      mem.seen = time;
      pf = clamp(1 - (time - mem.t0) / 0.7, 0, 1);
      if (Object.keys(this.boss).length > 64) this.boss = {};
    }

    var hgt = isBoss ? 110 * bs * SPRITE_SCALE.enemy : 110 * s; // on-screen height (px) of the body
    var bodyCy = y + lift + sink - hgt * 0.45;
    var ap = 0.5 + 0.5 * Math.sin(time * 9);

    // shadow (shrinks while airborne)
    var air = clamp(-lift / 80, 0, 1);
    shadow(ctx, x, y + 1, 28 * (isBoss ? bs * 1.3 : 1) * (1 - air * 0.5), 8 * (isBoss ? bs : 1) * (1 - air * 0.5), alpha * (1 - air * 0.4));

    if (isBoss && state !== 'DYING') {
      if (elite) {
        var eg = ctx.createRadialGradient(x, y - 4, 4, x, y - 4, 44 * bs);
        eg.addColorStop(0, 'rgba(70,240,150,' + ((0.4 + 0.12 * ap) * alpha).toFixed(3) + ')'); eg.addColorStop(1, 'rgba(70,240,150,0)');
        ctx.save(); ctx.translate(x, y - 4); ctx.scale(1, 0.32); ctx.translate(-x, -(y - 4));
        ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(x, y - 4, 44 * bs, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (e.enraged) {
        var ar = hgt * (0.72 + 0.06 * ap);
        var ag = ctx.createRadialGradient(x, bodyCy, hgt * 0.15, x, bodyCy, ar);
        ag.addColorStop(0, 'rgba(255,90,40,' + (0.42 * alpha).toFixed(3) + ')');
        ag.addColorStop(0.6, 'rgba(230,30,40,' + ((0.18 + 0.1 * ap) * alpha).toFixed(3) + ')');
        ag.addColorStop(1, 'rgba(200,20,40,0)');
        ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(x, bodyCy, ar, 0, Math.PI * 2); ctx.fill();
        // flame tongues licking up around the silhouette
        for (var fi = 0; fi < 7; fi++) {
          var fh = hash(fi * 13 + num(e.id, 0));
          var fk = (time * 1.4 + fh) % 1;
          var fxx = x - hgt * 0.36 + fh * hgt * 0.72;
          var fyy = y + lift - hgt * (0.15 + 0.85 * fk);
          ctx.fillStyle = 'rgba(255,' + (90 + Math.floor(fh * 80)) + ',40,' + (0.55 * (1 - fk) * alpha).toFixed(3) + ')';
          ctx.beginPath(); ctx.ellipse(fxx, fyy, 4 + 3 * (1 - fk), 9 * (1 - fk) + 3, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    var overlays = [];
    if (elite) overlays.push({ color: ELITE_TINT, a: 0.42 });
    if (burning) overlays.push({ color: '#2a1408', a: 0.55 });
    if (slowed) overlays.push({ color: '#6fc6ff', a: 0.42 });
    if (isBoss && e.enraged && state !== 'DYING') overlays.push({ color: '#ff2a1a', a: 0.16 + 0.16 * ap });
    if (flash > 0) overlays.push({ color: '#ffffff', a: flash * 0.7 });
    if (pf > 0) overlays.push({ color: '#fff6e0', a: pf * 0.6 });
    if (deathFlash > 0) overlays.push({ color: '#ffffff', a: deathFlash });

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + ox, y + lift + sink);
    ctx.rotate(rot);
    ctx.scale(s * sx, s * sy);
    if (imgOk(img)) this._sprite(ctx, img, key, overlays);
    else {
      ctx.fillStyle = burning ? '#3b2630' : (slowed ? '#7d8fd8' : (isBoss ? '#6b3fa0' : '#7d50b4')); ctx.strokeStyle = '#24132f'; ctx.lineWidth = 4;
      roundRect(ctx, -30, -96, 60, 94, 26); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#efff7a'; ctx.beginPath(); ctx.arc(-16, -62, 6, 0, Math.PI * 2); ctx.arc(2, -64, 6, 0, Math.PI * 2); ctx.fill();
    }
    // armor
    var armor = e.armor;
    var head = HEAD[key] || HEAD['en-gloomling'];
    if (!imgOk(img)) head = HEAD['en-gloomling'];
    if (armor && armor.kind && state !== 'DYING') {
      var akey = ARMOR_KEY[armor.kind] || 'armor-cap';
      var aimg = asset(akey);
      var anc = ARMOR_ANCHOR[akey];
      var metal = armor.kind === 'pot' || armor.kind === 'crown' || !!armor.metallic;
      var dmg = armor.maxHp ? 1 - clamp(num(armor.hp, 0) / armor.maxHp, 0, 1) : 0;
      ctx.save();
      if (armor.kind === 'shield') ctx.translate(SHIELD_POS.x, SHIELD_POS.y); // held in front, at the feet
      else ctx.translate(head.x, head.y + 2);
      var wob = flash > 0 ? Math.sin(time * 55) * 0.18 * flash : 0;
      ctx.rotate(wob - dmg * (isBoss ? 0.12 : 0.22));
      ctx.translate(0, -flash * 3);
      if (imgOk(aimg)) {
        var aw = aimg.naturalWidth || aimg.width, ah = aimg.naturalHeight || aimg.height;
        ctx.translate(aw / 2 - anc.cx, ah - anc.by);
        var aov = [];
        if (dmg > 0.5) aov.push({ color: '#2a1d14', a: (dmg - 0.5) * 0.5 });
        if (burning) aov.push({ color: '#2a1408', a: 0.5 });
        if (slowed) aov.push({ color: '#6fc6ff', a: 0.35 });
        if (flash > 0) aov.push({ color: metal ? '#fffbe8' : '#ffffff', a: flash * (metal ? 1 : 0.8) });
        if (pf > 0) aov.push({ color: '#fff6e0', a: pf * 0.6 });
        this._sprite(ctx, aimg, akey, aov);
      } else {
        ctx.fillStyle = armor.kind === 'pot' ? '#a3acb6' : (armor.kind === 'crown' ? '#a8723f' : '#a8743f');
        ctx.beginPath(); ctx.ellipse(0, -16, 32, 18, 0, Math.PI, 0); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    // metallic glint on pot / crown flash
    if (armor && (armor.kind === 'pot' || armor.kind === 'crown') && flash > 0.3 && state !== 'DYING') {
      ctx.fillStyle = 'rgba(255,255,240,' + flash.toFixed(3) + ')';
      star4(ctx, x + (head.x - 15) * s, y + lift + (head.y - 22) * s, (8 + flash * 6) * (isBoss ? 1.3 : 1));
    }
    // boss phase change: shock ring
    if (pf > 0 && state !== 'DYING') {
      var rr = (1 - pf);
      ctx.save();
      ctx.translate(x, bodyCy); ctx.scale(1, 0.8);
      ctx.strokeStyle = 'rgba(255,240,200,' + (pf * 0.9).toFixed(3) + ')';
      ctx.lineWidth = 3 + pf * 8;
      ctx.beginPath(); ctx.arc(0, 0, hgt * (0.35 + rr * 0.6), 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(190,120,255,' + (pf * 0.7).toFixed(3) + ')';
      ctx.lineWidth = 2 + pf * 4;
      ctx.beginPath(); ctx.arc(0, 0, hgt * (0.25 + rr * 0.45), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    var ek = isBoss ? bs : 1;
    // slowed frost specks
    if (slowed && state !== 'DYING') {
      ctx.fillStyle = 'rgba(235,250,255,0.9)';
      for (var i = 0; i < 5; i++) {
        var hx = hash(num(e.id, 0) * 7 + i);
        var fy = y + lift - 10 - ((time * 18 + hx * 90) % (90 * ek));
        var fxp = x - 26 * ek + hx * 52 * ek + Math.sin(time * 3 + i) * 3;
        star4(ctx, fxp, fy, 2.5 + hash(i + 5) * 2);
      }
    }
    // burning embers / smoke
    if (burning && state !== 'DYING') {
      for (i = 0; i < 4; i++) {
        var hb = hash(num(e.id, 0) * 3 + i * 11);
        var k = (time * 0.9 + hb) % 1;
        ctx.fillStyle = 'rgba(70,60,60,' + (0.45 * (1 - k)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - 16 * ek + hb * 32 * ek, y + lift - 70 * ek - k * 40, 5 + k * 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,150,50,' + (0.9 * (1 - k)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - 20 * ek + hb * 40 * ek, y + lift - 30 * ek - k * 50, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    // hp bar (only after damage)
    var hp = num(e.hp, 0), maxHp = num(e.maxHp, 0);
    var armorDamaged = armor && armor.maxHp && armor.hp < armor.maxHp;
    if (state !== 'DYING' && maxHp > 0 && (hp < maxHp || armorDamaged)) {
      var topY = isBoss ? y + lift - hgt - 16 : y + lift - (key === 'en-hopper' ? 124 : 112) * s;
      hpBar(ctx, x, topY, isBoss ? 70 : 40, hp / maxHp, isBoss ? (e.enraged ? '#ff5a3c' : '#d27bff') : '#c46bff',
            armor && armor.maxHp ? armor.hp / armor.maxHp : null);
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
        var akey = ARMOR_KEY[f.kind] || 'armor-cap';
        var img = asset(akey);
        var asc = SPRITE_SCALE.enemy * (f.kind === 'crown' ? 1.35 : 1);
        var tt2 = t * life;
        var ax = x + 70 * tt2, ay = y - 260 * tt2 + 700 * tt2 * tt2;
        ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
        ctx.translate(ax, ay);
        ctx.rotate(tt2 * 9);
        if (imgOk(img)) {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          ctx.scale(asc, asc);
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
      case 'guardLost': {
        // the house guard's crest splinters: shards out, a short ring, dust settling
        var tall = !!f.big;
        n = tall ? 12 : 8;
        for (i = 0; i < n; i++) {
          a = (i / n) * Math.PI * 2 + hash(seed + i) * 0.6;
          var gr = 6 + t * (tall ? 46 : 32) * (0.5 + hash(seed + i + 3) * 0.7);
          ctx.fillStyle = 'rgba(140,115,80,' + (0.7 * (1 - t)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * gr, y - 56 + Math.sin(a) * gr * 0.8 + t * t * 28, 2.5 + (1 - t) * 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255,210,120,' + (0.5 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y - 52, 10 + t * (tall ? 48 : 34), 0, Math.PI * 2); ctx.stroke();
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
      case 'slamWarn': {
        // telegraph: pulsing red tile + a shadow growing as the blow comes down
        var tile = fxTile(f);
        var tt3 = t * life;
        var pr = 0.5 + 0.5 * Math.sin(tt3 * (12 + 26 * t));
        var c3 = C();
        var P3 = pal();
        ctx.fillStyle = 'rgba(' + P3.warn + ',' + ((0.16 + 0.26 * pr) * (0.6 + 0.4 * t)).toFixed(3) + ')';
        roundRect(ctx, tile.x0 + 4, tile.y0 + 4, c3.TILE_W - 8, c3.TILE_H - 8, 12); ctx.fill();
        ctx.strokeStyle = 'rgba(' + P3.warnLine + ',' + (0.6 + 0.4 * pr).toFixed(3) + ')';
        ctx.lineWidth = 3 + 2 * pr;
        ctx.setLineDash([12, 8]); ctx.lineDashOffset = -tt3 * 40;
        ctx.stroke(); ctx.setLineDash([]);
        // corner brackets
        ctx.strokeStyle = 'rgba(255,235,220,' + (0.5 + 0.5 * pr).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        var bx0 = tile.x0 + 8, by0 = tile.y0 + 8, bx1 = tile.x0 + c3.TILE_W - 8, by1 = tile.y0 + c3.TILE_H - 8, bk = 14;
        ctx.beginPath();
        ctx.moveTo(bx0, by0 + bk); ctx.lineTo(bx0, by0); ctx.lineTo(bx0 + bk, by0);
        ctx.moveTo(bx1 - bk, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by0 + bk);
        ctx.moveTo(bx1, by1 - bk); ctx.lineTo(bx1, by1); ctx.lineTo(bx1 - bk, by1);
        ctx.moveTo(bx0 + bk, by1); ctx.lineTo(bx0, by1); ctx.lineTo(bx0, by1 - bk);
        ctx.stroke();
        // growing impact shadow
        var srx = 10 + 34 * t;
        ctx.fillStyle = 'rgba(25,8,20,' + (0.22 + 0.4 * t).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(tile.cx, tile.cy - 4, srx, srx * 0.36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(25,8,20,' + (0.25 * t).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(tile.cx, tile.cy - 4, srx * 0.55, srx * 0.2, 0, 0, Math.PI * 2); ctx.fill();
        // warning badge bobbing above the tile
        var wy = tile.y0 + 18 + Math.sin(tt3 * 10) * 3;
        ctx.fillStyle = P3.warnHex; ctx.strokeStyle = '#3a0c0c'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(tile.cx, wy - 14); ctx.lineTo(tile.cx + 14, wy + 11); ctx.lineTo(tile.cx - 14, wy + 11); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff6e8';
        ctx.fillRect(tile.cx - 1.8, wy - 5, 3.6, 9); ctx.beginPath(); ctx.arc(tile.cx, wy + 7, 2, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'slam': {
        var tile2 = fxTile(f);
        var gx = tile2.cx, gy = tile2.cy - 4;
        var e2 = 1 - Math.pow(1 - t, 3);
        // impact flash
        if (t < 0.25) {
          var ik = 1 - t / 0.25;
          var ig = ctx.createRadialGradient(gx, gy - 10, 2, gx, gy - 10, 70);
          ig.addColorStop(0, 'rgba(255,245,220,' + (0.8 * ik).toFixed(3) + ')'); ig.addColorStop(1, 'rgba(255,200,150,0)');
          ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(gx, gy - 10, 70, 0, Math.PI * 2); ctx.fill();
        }
        // cracks in the ground
        ctx.strokeStyle = 'rgba(40,22,12,' + (0.85 * (1 - t * t)).toFixed(3) + ')';
        ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        var cl = clamp(t * 4, 0, 1);
        for (i = 0; i < 7; i++) {
          a = (i / 7) * Math.PI * 2 + hash(seed + i) * 0.6;
          var L = (26 + hash(seed + 30 + i) * 22) * cl;
          ctx.beginPath(); ctx.moveTo(gx, gy);
          ctx.lineTo(gx + Math.cos(a) * L * 0.5, gy + Math.sin(a) * L * 0.5 * 0.4);
          ctx.lineTo(gx + Math.cos(a + 0.25) * L, gy + Math.sin(a + 0.25) * L * 0.4);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(40,22,12,' + (0.5 * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(gx, gy, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
        // dust ring
        ctx.save(); ctx.translate(gx, gy); ctx.scale(1, 0.36);
        ctx.strokeStyle = 'rgba(214,190,145,' + (0.85 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 16 * (1 - t) + 2;
        ctx.beginPath(); ctx.arc(0, 0, 14 + 70 * e2, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        for (i = 0; i < 10; i++) {
          a = (i / 10) * Math.PI * 2 + hash(seed + i) * 0.4;
          var dr = 12 + 64 * e2 * (0.7 + hash(seed + 50 + i) * 0.4);
          ctx.fillStyle = 'rgba(200,178,135,' + (0.6 * (1 - t)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(gx + Math.cos(a) * dr, gy + Math.sin(a) * dr * 0.36 - t * 16, 7 + t * 12, 0, Math.PI * 2); ctx.fill();
        }
        // flying clods
        var tt4 = t * life;
        for (i = 0; i < 6; i++) {
          a = -Math.PI / 2 + (hash(seed + 70 + i) - 0.5) * 2.2;
          var sp2 = 120 + hash(seed + 80 + i) * 120;
          ctx.fillStyle = 'rgba(92,62,36,' + (1 - t).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(gx + Math.cos(a) * sp2 * tt4, gy + Math.sin(a) * sp2 * tt4 + 520 * tt4 * tt4, 3.5, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'summon': {
        // purple bog puddle bursting open
        var e3 = 1 - Math.pow(1 - t, 2);
        var prx = 14 + 40 * clamp(t * 2.2, 0, 1);
        var pa = t < 0.7 ? 1 : (1 - t) / 0.3;
        ctx.fillStyle = 'rgba(70,30,100,' + (0.75 * pa).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(x, y, prx, prx * 0.32, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(140,90,200,' + (0.6 * pa).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(x - prx * 0.15, y - prx * 0.06, prx * 0.62, prx * 0.17, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(190,140,255,' + (0.9 * (1 - t)).toFixed(3) + ')'; ctx.lineWidth = 3 * (1 - t) + 1;
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.32);
        ctx.beginPath(); ctx.arc(0, 0, prx + 30 * e3, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        // splash droplets
        var tt5 = t * life;
        for (i = 0; i < 12; i++) {
          a = -Math.PI / 2 + (hash(seed + i) - 0.5) * 2.4;
          var sp3 = 90 + hash(seed + 20 + i) * 130;
          var dx = x + Math.cos(a) * sp3 * tt5, dy = y - 6 + Math.sin(a) * sp3 * tt5 + 480 * tt5 * tt5;
          if (dy > y + 4) continue;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(155,224,90,' + (1 - t).toFixed(3) + ')' : 'rgba(170,110,230,' + (1 - t).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(dx, dy, 3 + 2 * (1 - t), 0, Math.PI * 2); ctx.fill();
        }
        // rising bubbles
        ctx.strokeStyle = 'rgba(220,190,255,' + (0.8 * (1 - t)).toFixed(3) + ')'; ctx.lineWidth = 1.6;
        for (i = 0; i < 5; i++) {
          var bh = hash(seed + 40 + i);
          ctx.beginPath(); ctx.arc(x - prx * 0.6 + bh * prx * 1.2, y - 4 - t * (20 + bh * 30), 2.5 + bh * 3, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      default:
        break; // unknown fx types draw nothing
    }
  };

  /** Tile geometry for an fx: from fx.row/fx.col when given, else centred on fx.x / fx.y (y = ground line). */
  function fxTile(f) {
    var c = C();
    var row = Number(f.row), col = Number(f.col);
    if (f.row != null && f.col != null && isFinite(row) && isFinite(col)) {
      var x0 = c.LAWN_X + col * c.TILE_W, y0 = c.LAWN_Y + row * c.TILE_H;
      return { x0: x0, y0: y0, cx: x0 + c.TILE_W / 2, cy: rowY(row) };
    }
    var x = num(f.x, 0), y = num(f.y, 0);
    return { x0: x - c.TILE_W / 2, y0: y - c.TILE_H * 0.78, cx: x, cy: y };
  }

  function hexToRgbaPrefix(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var v = parseInt(h, 16);
    if (!isFinite(v)) return 'rgba(155,224,90,';
    return 'rgba(' + ((v >> 16) & 255) + ',' + ((v >> 8) & 255) + ',' + (v & 255) + ',';
  }

  BB.Renderer = Renderer;
})();
