/* Bloom Brigade — world renderer (Lane C).
 * const r = new BB.Renderer(); r.render(ctx, game, alpha)
 * Draws the WORLD only (no HUD) in logical 1280x720 coordinates. Never mutates the sim, never throws.
 * Draw order: background -> decals -> hover preview -> sweepers -> rows (defenders, then enemies) ->
 *             projectiles -> pickups -> fx. game.shake is applied as a translate around the whole world.
 * This file holds the core (render loop, sprite helpers); the layers live in js/render-lawn.js
 * (background, hover, guards, fog) and js/render-actors.js (sprouts, Gloomlings, projectiles, pickups, fx).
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
                    paddler: 'en-paddler', shellback: 'en-paddler', skimmer: 'en-skimmer',
                    puffer: 'en-puffer', grump: 'en-grump', brute: 'en-brute', trotter: 'en-trotter',
                    toxling: 'en-toxling', frostling: 'en-frostling', iceclad: 'en-frostling', shade: 'en-shade', kiter: 'en-kiter',
                    crystalling: 'en-crystalling', burrower: 'en-burrower', mirrorling: 'en-mirrorling', leechling: 'en-leechling',
                    cinderling: 'en-cinderling', magmaling: 'en-magmaling', kindler: 'en-kindler', bellows: 'en-bellows', kilnKing: 'en-kilnKing',
                    knight: 'en-knight', hexer: 'en-hexer', phantom: 'en-phantom', gravecaller: 'en-gravecaller', gloomEmperor: 'en-gloomEmperor',
                    astro: 'en-astro', blinker: 'en-blinker', saucer: 'en-saucer', magpie: 'en-magpie', starDevourer: 'en-starDevourer',
                    monarch: 'en-monarch', eliteMonarch: 'en-monarch', swampQueen: 'en-swampQueen', rimeKing: 'en-rimeKing', crystalMonarch: 'en-crystalMonarch' };
  var BOSS_TYPES = { monarch: 1, eliteMonarch: 1, swampQueen: 1, rimeKing: 1, crystalMonarch: 1, kilnKing: 1, gloomEmperor: 1, starDevourer: 1 };
  // Head anchor (feet-relative, in sprite units) where the armor's bottom rim sits, plus head center x offset.
  var HEAD = { 'en-gloomling': { y: -74, x: 1 }, 'en-banner': { y: -74, x: 1 }, 'en-hopper': { y: -88, x: 4 }, 'en-monarch': { y: -116, x: -1 },
               'en-splitter': { y: -80, x: 2 }, 'en-dropling': { y: -78, x: 0 },
               'en-paddler': { y: -74, x: 1 }, 'en-skimmer': { y: -78, x: -4 },
               'en-puffer': { y: -96, x: 0 }, 'en-grump': { y: -74, x: 1 }, 'en-brute': { y: -84, x: 0 }, 'en-trotter': { y: -74, x: 1 },
               'en-toxling': { y: -68, x: 0 }, 'en-frostling': { y: -74, x: 1 }, 'en-shade': { y: -74, x: 2 }, 'en-kiter': { y: -96, x: 0 },
               'en-swampQueen': { y: -116, x: -1 }, 'en-rimeKing': { y: -116, x: -1 },
               'en-crystalling': { y: -74, x: 1 }, 'en-burrower': { y: -84, x: 1 }, 'en-mirrorling': { y: -80, x: 1 }, 'en-leechling': { y: -76, x: 1 }, 'en-crystalMonarch': { y: -116, x: -1 },
               'en-cinderling': { y: -78, x: 1 }, 'en-magmaling': { y: -72, x: 1 }, 'en-kindler': { y: -78, x: 1 }, 'en-bellows': { y: -80, x: 1 }, 'en-kilnKing': { y: -112, x: 0 },
               'en-knight': { y: -74, x: 1 }, 'en-hexer': { y: -84, x: 0 }, 'en-phantom': { y: -76, x: 2 }, 'en-gravecaller': { y: -78, x: 0 }, 'en-gloomEmperor': { y: -112, x: -2 },
               'en-astro': { y: -36, x: 2 }, 'en-blinker': { y: -78, x: 1 }, 'en-saucer': { y: -50, x: 1 }, 'en-magpie': { y: -80, x: 0 }, 'en-starDevourer': { y: -112, x: 0 } };
  var ARMOR_ANCHOR = { 'armor-cap': { cx: 32, by: 41 }, 'armor-pot': { cx: 37, by: 49 }, 'armor-crown': { cx: 40, by: 56 }, 'armor-shield': { cx: 26, by: 74 }, 'armor-shell': { cx: 37, by: 49 },
                       'armor-puff': { cx: 38, by: 82 }, 'armor-paper': { cx: 26, by: 58 }, 'armor-hobby': { cx: 35, by: 90 },
                       'armor-bloom': { cx: 40, by: 56 }, 'armor-icecrown': { cx: 40, by: 56 }, 'armor-ice': { cx: 37, by: 49 }, 'armor-kite': { cx: 38, by: 82 },
                       'armor-crystal': { cx: 38, by: 47 }, 'armor-mirror': { cx: 26, by: 74 }, 'armor-crystalcrown': { cx: 40, by: 54 }, 'armor-magma': { cx: 38, by: 47 }, 'armor-kilncrown': { cx: 40, by: 53 },
                       'armor-plate': { cx: 36, by: 47 }, 'armor-gloomcrown': { cx: 40, by: 53 },
                       'armor-bubble': { cx: 46, by: 74 }, 'armor-dome': { cx: 42, by: 60 }, 'armor-starcrown': { cx: 40, by: 53 } };
  var ARMOR_KEY = { cap: 'armor-cap', pot: 'armor-pot', crown: 'armor-crown', shield: 'armor-shield', shell: 'armor-shell', puff: 'armor-puff', paper: 'armor-paper', hobby: 'armor-hobby',
                    bloom: 'armor-bloom', icecrown: 'armor-icecrown', ice: 'armor-ice', kite: 'armor-kite',
                    crystal: 'armor-crystal', mirror: 'armor-mirror', crystalcrown: 'armor-crystalcrown', magma: 'armor-magma', kilncrown: 'armor-kilncrown', plate: 'armor-plate', gloomcrown: 'armor-gloomcrown',
                    bubble: 'armor-bubble', dome: 'armor-dome', starcrown: 'armor-starcrown' };
  // A front shield is held in front of the body (feet-relative sprite units), not worn on the head.
  var HELD_POS = { shield: { x: -34, y: -6 }, paper: { x: -34, y: -24 }, hobby: { x: -26, y: -2 }, mirror: { x: -36, y: -6 } };
  // The boss sprite is authored larger (150x170); e.scale is relative to a regular 110px-tall Gloomling.
  var BOSS_BASE_H = 110;
  var ELITE_TINT = '#1c0838';   // elite = a darker 'midnight' Monarch with an emerald ground aura
  var DEF_COLORS = { dewbloom: '#7fadf7', pipPod: '#86d65b', stonecap: '#9aa5ae', emberGourd: '#f26a2c', frostThistle: '#9fd3f3', twinPod: '#5aad40',
                     hearthLamp: '#ff9d3c', lumenBulb: '#ffd85a', brambleMat: '#6e8f34',
                     prismLily: '#e99ad0', healingMoss: '#6cbf5c', solarVine: '#f7b43a', mirrorFern: '#8fcbe0', crystalThorn: '#b39af5',
                     kettlePoppy: '#e8432e', basaltBud: '#767086', gustDandelion: '#f1f7ff', phoenixBloom: '#ff7a2a',
                     sunLance: '#ffc233', rustNettle: '#d07a3a', satelliteDaisy: '#7f9cf0', novaBud: '#8a5ae0' };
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
      if (game.hz && this._challengeUnder) this._safe(ctx, function () { self._challengeUnder(ctx, game, time); });
      if (game.sp && this._orbitUnder) this._safe(ctx, function () { self._orbitUnder(ctx, game, time); }); // js/render-orbit.js
      var goal = !!(game.ex && this._expeditionRow);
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
        if (goal) this._safe(ctx, function () { self._expeditionRow(ctx, game, r, time); });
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
      if (game.weather && game.weather.state === 'ON') this._safe(ctx, function () { self._weather(ctx, game, time); });
      if (game.hz && this._challengeOver) this._safe(ctx, function () { self._challengeOver(ctx, game, time); });
      if (game.sp && this._orbitOver) this._safe(ctx, function () { self._orbitOver(ctx, game, time); });
      if (goal) this._safe(ctx, function () { self._expeditionOver(ctx, game, time); });
      if (rules && rules.dusk) this._safe(ctx, function () { self._duskTop(ctx, game, time); });
      // Winter Festival snow; the volcano stays warm
      if (BB.Winter && !(rules && rules.vents)) this._safe(ctx, function () { BB.Winter.snow(ctx, time, setting('reducedMotion', false)); });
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

  var softCache = {};
  /** Cached round blob that fades to nothing at its rim ('r,g,b'). Much cheaper than a gradient per draw. */
  function softBlob(rgb) {
    if (softCache[rgb]) return softCache[rgb];
    var cv = makeCanvas(64, 64);
    if (!cv) return null;
    var g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(' + rgb + ',1)'); gr.addColorStop(0.45, 'rgba(' + rgb + ',0.62)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (softCache[rgb] = cv);
  }
  /** Draws a soft blob centred at x,y with radii rx,ry and opacity a. */
  function soft(ctx, rgb, x, y, rx, ry, a) {
    var b = a > 0.004 ? softBlob(rgb) : null;
    if (!b) return;
    var ga = ctx.globalAlpha;
    ctx.globalAlpha = ga * clamp(a, 0, 1);
    ctx.drawImage(b, x - rx, y - ry, rx * 2, ry * 2);
    ctx.globalAlpha = ga;
  }

  function shadow(ctx, x, y, rx, ry, a) {
    if (softBlob('18,38,14')) { soft(ctx, '18,38,14', x, y, Math.max(1, rx) * 1.35, Math.max(1, ry) * 1.5, 0.62 * a); return; }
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

  // ---------------------------------------------------------------- shared small helpers
  function shovelTarget(game) {
    var h = game.hover, sel = game.selected;
    if (!h || !sel || sel.type !== 'shovel' || h.row == null || h.col == null) return null;
    var row = h.row | 0, col = h.col | 0, occ = null;
    if (game.grid && game.grid[row]) occ = game.grid[row][col] || null;
    if (!occ && typeof game.defenderAt === 'function') { try { occ = game.defenderAt(row, col); } catch (e) { occ = null; } }
    return occ ? { row: row, col: col, def: occ } : null;
  }
  function star4(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.28, y - r * 0.28); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.28, y + r * 0.28);
    ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.28, y + r * 0.28); ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.28, y - r * 0.28);
    ctx.closePath(); ctx.fill();
  }

  // Helpers shared with js/render-lawn.js and js/render-actors.js.
  BB._renderKit = {
    ARMOR_ANCHOR: ARMOR_ANCHOR,
    ARMOR_KEY: ARMOR_KEY,
    BOSS_BASE_H: BOSS_BASE_H,
    BOSS_TYPES: BOSS_TYPES,
    C: C,
    DEF_COLORS: DEF_COLORS,
    ELITE_TINT: ELITE_TINT,
    ENEMY_KEY: ENEMY_KEY,
    FONT: FONT,
    HEAD: HEAD,
    Renderer: Renderer,
    HELD_POS: HELD_POS,
    SPRITE_SCALE: SPRITE_SCALE,
    asset: asset,
    clamp: clamp,
    colX: colX,
    hash: hash,
    hpBar: hpBar,
    imgOk: imgOk,
    laneOpen: laneOpen,
    makeCanvas: makeCanvas,
    makeRng: makeRng,
    num: num,
    pal: pal,
    roundRect: roundRect,
    rowY: rowY,
    rulesOf: rulesOf,
    setting: setting,
    shadow: shadow,
    soft: soft,
    shovelTarget: shovelTarget,
    star4: star4,
    tileDenied: tileDenied
  };

  BB.Renderer = Renderer;
})();
