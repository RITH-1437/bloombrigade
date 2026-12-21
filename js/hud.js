/* Bloom Brigade: HUD band (canvas) and DOM overlay screens (Lane D).
 *
 *   const hud = new BB.Hud(game);
 *   hud.render(ctx, game)      draw the HUD in logical coords (call after the world, with no shake applied)
 *   hud.hitTest(x, y)          -> null | {type:'card', id} | {type:'shovel'} | {type:'pause'} | {type:'mute'}
 *   hud.setPointer(x, y)       OPTIONAL: logical pointer position for hover highlights and tooltips.
 *                              Call hud.setPointer(null) when the pointer leaves the stage.
 *   hud.toggleMute()           helper: flips BB.Audio mute (persisted by BB.Audio) and returns the new state
 *   hud.setGame(game)          rebinds the HUD to another game object
 *
 * The HUD also owns the DOM overlay (#overlay): it polls game.state on every render and listens to the
 * start/pause/resume/win/lose events to show MENU, PAUSED, WON or LOST. The overlay is hidden while PLAYING.
 * Nothing in here throws on partial game state.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var FONT = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Nunito", "Segoe UI", "Trebuchet MS", system-ui, sans-serif';
  var DENY_TIME = 0.35;
  var BEST_KEY = 'bb.best';
  var ICON_SOUND = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>' +
    '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
  var ICON_MUTED = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>' +
    '<path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';

  // ---------------------------------------------------------------- layout (logical px, HUD band is y 0..118)
  var L = {
    tray: { x: 8, y: 6, w: 826, h: 106 },
    dew: { x: 18, y: 14, w: 104, h: 90 },
    cardX: 132, cardY: 13, cardW: 82, cardH: 92, cardGap: 8,
    shovel: { x: 676, y: 17, w: 84, h: 84 },
    pause: { x: 774, y: 15, w: 48, h: 42 },
    mute: { x: 774, y: 61, w: 48, h: 42 },
    fullscreen: { x: 830, y: 15, w: 42, h: 42 },
    wave: { x: 880, y: 14, w: 388, h: 90 },
    bar: { x: 904, y: 64, w: 340, h: 20 }
  };

  // Short original descriptions of each enemy for the How to play panel.
  var ENEMY_BLURBS = {
    gloomling: 'Slow, squishy and always hungry.',
    capped: 'An acorn cap soaks up hits, then pops off.',
    potted: 'Hides under a clay pot. Very tough, clanks when hit.',
    hopper: 'Quick. Vaults over the first sprout it meets.',
    banner: 'Waves a flag. A big swarm follows it.'
  };
  var ENEMY_ART = {
    gloomling: { body: 'en-gloomling' },
    capped: { body: 'en-gloomling', armor: 'armor-cap' },
    potted: { body: 'en-gloomling', armor: 'armor-pot' },
    hopper: { body: 'en-hopper' },
    banner: { body: 'en-banner' }
  };
  var DEF_COLORS = {
    dewbloom: ['#ffe27a', '#f0a830'],
    pipPod: ['#8fe05a', '#3c9a2c'],
    stonecap: ['#d7b48a', '#8a6236'],
    emberGourd: ['#ff9b5a', '#d0452a'],
    frostThistle: ['#bfefff', '#4fa8d8'],
    twinPod: ['#6fd07a', '#257a3a']
  };

  function cfg() { return BB.CFG || {}; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function nowSec() {
    try { return (window.performance && performance.now ? performance.now() : Date.now()) / 1000; } catch (e) { return Date.now() / 1000; }
  }
  function inRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(num(sec, 0)));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function getImg(key) {
    try {
      var img = BB.Assets && BB.Assets.get ? BB.Assets.get(key) : null;
      if (img && (img.naturalWidth > 0 || img.width > 0) && (img.complete === undefined || img.complete)) return img;
    } catch (e) { /* ignore */ }
    return null;
  }
  function assetSrc(key) {
    var img = null;
    try { img = BB.Assets && BB.Assets.get ? BB.Assets.get(key) : null; } catch (e) { img = null; }
    return img && img.src ? img.src : 'assets/' + key + '.svg';
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  // Draw an image fitted (contain) inside a box, anchored bottom-center.
  function drawFit(ctx, img, x, y, w, h) {
    var iw = img.naturalWidth || img.width || w, ih = img.naturalHeight || img.height || h;
    var s = Math.min(w / iw, h / ih);
    var dw = iw * s, dh = ih * s;
    ctx.drawImage(img, x + (w - dw) / 2, y + h - dh, dw, dh);
  }
  function fitText(ctx, text, maxW, size, weight) {
    var s = size;
    ctx.font = weight + ' ' + s + 'px ' + FONT;
    while (s > 8 && ctx.measureText(text).width > maxW) {
      s -= 1;
      ctx.font = weight + ' ' + s + 'px ' + FONT;
    }
    return s;
  }
  function strokeText(ctx, text, x, y, fill, stroke, lw) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = lw || 4;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  // ---------------------------------------------------------------- icons (with fallbacks when an asset is missing)
  function drawDewDrop(ctx, cx, cy, r) {
    var img = getImg('pickup-dew');
    if (img) { drawFit(ctx, img, cx - r, cy - r, r * 2, r * 2); return; }
    ctx.save();
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.1, r * 0.1, cx, cy + r * 0.2, r * 1.1);
    g.addColorStop(0, '#f2fdff');
    g.addColorStop(0.4, '#8fe0ff');
    g.addColorStop(1, '#2f8fc8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.bezierCurveTo(cx + r * 0.25, cy - r * 0.55, cx + r * 0.85, cy - r * 0.05, cx + r * 0.8, cy + r * 0.35);
    ctx.arc(cx, cy + r * 0.3, r * 0.8, 0, Math.PI, false);
    ctx.bezierCurveTo(cx - r * 0.85, cy - r * 0.05, cx - r * 0.25, cy - r * 0.55, cx, cy - r);
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.strokeStyle = '#1d5f8a';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.3, cy + r * 0.1, r * 0.13, r * 0.25, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDefFallback(ctx, id, x, y, w, h) {
    var c = DEF_COLORS[id] || ['#9be07a', '#3c8a2c'];
    var cx = x + w / 2, cy = y + h * 0.55, r = Math.min(w, h) * 0.36;
    ctx.save();
    ctx.strokeStyle = '#3c8a2c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, y + h);
    ctx.lineTo(cx, cy + r * 0.6);
    ctx.stroke();
    var g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, c[0]);
    g.addColorStop(1, c[1]);
    ctx.fillStyle = g;
    if (id === 'stonecap') rr(ctx, cx - r, cy - r, r * 2, r * 2.1, r * 0.8);
    else { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); }
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(40,30,10,0.55)';
    ctx.stroke();
    ctx.fillStyle = '#2a1a0c';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.05, r * 0.13, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.3, cy - r * 0.05, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawShovelFallback(ctx, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.7);
    ctx.fillStyle = '#9a6a36';
    rr(ctx, -s * 0.07, -s * 0.5, s * 0.14, s * 0.55, 3);
    ctx.fill();
    ctx.fillStyle = '#6e3f19';
    rr(ctx, -s * 0.16, -s * 0.58, s * 0.32, s * 0.1, 3);
    ctx.fill();
    var g = ctx.createLinearGradient(-s * 0.2, 0, s * 0.2, 0);
    g.addColorStop(0, '#d9dde2');
    g.addColorStop(1, '#8a939c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-s * 0.2, s * 0.05);
    ctx.lineTo(s * 0.2, s * 0.05);
    ctx.lineTo(s * 0.17, s * 0.32);
    ctx.quadraticCurveTo(0, s * 0.52, -s * 0.17, s * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4c545c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // A round gloomling face used as the progress marker (always procedural so it reads at small size).
  function drawGloomHead(ctx, cx, cy, r) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    var g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.1, cx, cy, r * 1.1);
    g.addColorStop(0, '#d6b8ff');
    g.addColorStop(1, '#5b3a8f');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI, 0);
    ctx.lineTo(cx + r, cy + r * 0.55);
    var n = 4, step = (2 * r) / n;
    for (var i = 0; i < n; i++) {
      var xa = cx + r - i * step;
      ctx.quadraticCurveTo(xa - step / 2, cy + r * 1.15, xa - step, cy + r * 0.55);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2e1a4c';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx - r * 0.34, cy - r * 0.08, r * 0.26, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.34, cy - r * 0.08, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b0f2c';
    ctx.beginPath();
    ctx.arc(cx - r * 0.42, cy - r * 0.02, r * 0.12, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.26, cy - r * 0.02, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFlag(ctx, x, y, active, reached) {
    ctx.save();
    ctx.strokeStyle = '#4a2810';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y - 20);
    ctx.stroke();
    ctx.fillStyle = reached ? '#ffd85a' : active ? '#f0603f' : '#d8453a';
    ctx.beginPath();
    ctx.moveTo(x + 1, y - 20);
    ctx.quadraticCurveTo(x + 10, y - 24, x + 19, y - 18);
    ctx.quadraticCurveTo(x + 12, y - 14, x + 19, y - 8);
    ctx.quadraticCurveTo(x + 10, y - 12, x + 1, y - 9);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#5a1a10';
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------- Hud
  function Hud(game) {
    this.game = null;
    this.pointer = null;
    this.hoverT = 0;
    this.hoverKey = null;
    this.denyCard = {};    // id -> real time (s) when the shake started
    this.denyDew = -1;
    this.denyShovel = -1;
    this.dewShown = null;
    this.dewBump = -1;
    this.warnFinal = false;
    this.overlay = null;
    this.screens = {};
    this.shownScreen = undefined;
    this.howtoOpen = false;
    this.winRecorded = false;
    this.wonWasNew = false;
    this.lastState = null;
    this._evt = {};
    this._buildOverlay();
    this.setGame(game);
  }

  Hud.prototype.setGame = function (game) {
    var self = this;
    try {
      if (this.game && this.game.off) {
        for (var k in this._evt) {
          if (Object.prototype.hasOwnProperty.call(this._evt, k)) this.game.off(k, this._evt[k]);
        }
      }
    } catch (e) { /* ignore */ }
    this.game = game || null;
    this._evt = {};
    if (!game || typeof game.on !== 'function') { this._sync(true); return; }
    var on = function (name, fn) { self._evt[name] = fn; try { game.on(name, fn); } catch (e) { /* ignore */ } };
    on('denied', function (d) { self._onDenied(d || {}); });
    on('flagWarn', function (d) {
      var idx = d && typeof d.index === 'number' ? d.index : -1;
      var waves = cfg().WAVES || [];
      self.warnFinal = !!((d && d.final) || (idx >= 0 && waves[idx] && waves[idx].final));
    });
    on('finalWave', function () { self.warnFinal = true; });
    on('start', function () { self._onStart(); self._sync(true); });
    on('pause', function () { self._sync(true); });
    on('resume', function () { self._sync(true); });
    on('win', function () { self._sync(true); });
    on('lose', function () { self._sync(true); });
    this._sync(true);
  };

  Hud.prototype._onStart = function () {
    this.denyCard = {};
    this.denyDew = -1;
    this.denyShovel = -1;
    this.dewShown = null;
    this.warnFinal = false;
    this.winRecorded = false;
    this.wonWasNew = false;
  };

  Hud.prototype._onDenied = function (d) {
    var t = nowSec();
    var g = this.game || {};
    var id = d.id || d.defId || (d.def && (d.def.id || d.def.type)) ||
      (g.selected && g.selected.type === 'card' ? g.selected.id : null);
    var reason = d.reason;
    if (reason === 'dew') {
      this.denyDew = t;
      if (id) this.denyCard[id] = t;
    } else if (reason === 'cooldown') {
      if (id) this.denyCard[id] = t;
    } else if (reason === 'empty' || (g.selected && g.selected.type === 'shovel')) {
      this.denyShovel = t;
    }
  };

  Hud.prototype.setPointer = function (x, y) {
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) { this.pointer = null; return; }
    this.pointer = { x: x, y: y };
  };

  Hud.prototype.toggleMute = function () {
    try {
      if (BB.Audio && BB.Audio.setMuted) {
        BB.Audio.setMuted(!BB.Audio.isMuted());
        this._refreshMuteLabels();
        return BB.Audio.isMuted();
      }
    } catch (e) { /* ignore */ }
    return false;
  };

  Hud.prototype._cardRect = function (i) {
    return { x: L.cardX + i * (L.cardW + L.cardGap), y: L.cardY, w: L.cardW, h: L.cardH };
  };

  Hud.prototype.hitTest = function (x, y) {
    try {
      if (typeof x !== 'number' || typeof y !== 'number') return null;
      if (y > 118) return null;
      var order = cfg().CARD_ORDER || [];
      for (var i = 0; i < order.length; i++) {
        var r = this._cardRect(i);
        if (inRect(x, y, { x: r.x - 3, y: r.y - 8, w: r.w + 6, h: r.h + 10 })) return { type: 'card', id: order[i] };
      }
      if (inRect(x, y, L.shovel)) return { type: 'shovel' };
      if (inRect(x, y, L.pause)) return { type: 'pause' };
      if (inRect(x, y, L.mute)) return { type: 'mute' };
      if (inRect(x, y, L.fullscreen)) return { type: 'fullscreen' };
    } catch (e) { /* ignore */ }
    return null;
  };

  // ---------------------------------------------------------------- render
  Hud.prototype.render = function (ctx, game) {
    if (game && game !== this.game) this.setGame(game);
    game = this.game || game || {};
    this._sync(false);
    if (!ctx) return;
    var t = nowSec();
    try {
      ctx.save();
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      this._drawTray(ctx);
      this._drawDew(ctx, game, t);
      this._drawCards(ctx, game, t);
      this._drawShovel(ctx, game, t);
      this._drawButtons(ctx, game);
      this._drawWave(ctx, game, t);
      this._drawBanner(ctx, game, t);
      this._drawTooltip(ctx, game, t);
      ctx.restore();
    } catch (e) {
      try { ctx.restore(); } catch (e2) { /* ignore */ }
      if (!this._warned && window.console) { this._warned = true; console.warn('[hud] render error', e); }
    }
  };

  Hud.prototype._drawPlank = function (ctx, x, y, w, h, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, x + 2, y + 5, w, h, r);
    ctx.fill();
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#c98d4e');
    g.addColorStop(0.5, '#a5662f');
    g.addColorStop(1, '#87501f');
    ctx.fillStyle = g;
    rr(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.save();
    rr(ctx, x, y, w, h, r);
    ctx.clip();
    // plank seams and grain
    ctx.strokeStyle = 'rgba(74,40,16,0.35)';
    ctx.lineWidth = 2;
    for (var i = 1; i < 3; i++) {
      var yy = y + (h * i) / 3;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,225,180,0.12)';
    ctx.lineWidth = 1;
    for (var j = 0; j < 9; j++) {
      var gy = y + 6 + j * (h / 9);
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.bezierCurveTo(x + w * 0.3, gy - 3, x + w * 0.6, gy + 3, x + w, gy - 1);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(74,40,16,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + w * 0.37, y + h * 0.83, 9, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.81, y + h * 0.17, 7, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,230,190,0.35)';
    ctx.fillRect(x, y, w, 3);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#4a2810';
    rr(ctx, x, y, w, h, r);
    ctx.stroke();
    ctx.fillStyle = '#5a3a1e';
    var nails = [[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]];
    for (var n = 0; n < nails.length; n++) {
      ctx.beginPath();
      ctx.arc(nails[n][0], nails[n][1], 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  Hud.prototype._drawLeaf = function (ctx, x, y, rot, size, dark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(size, size);
    ctx.fillStyle = dark ? '#3c8a2c' : '#6cc24a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, -9, 24, 0);
    ctx.quadraticCurveTo(10, 9, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,15,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(21, 0);
    ctx.stroke();
    ctx.restore();
  };

  Hud.prototype._drawTray = function (ctx) {
    var T = L.tray;
    this._drawPlank(ctx, T.x, T.y, T.w, T.h, 16);
    // a small leafy sprig tucked between the cards and the shovel
    var lx = L.shovel.x - 7, ly = T.y + T.h - 6;
    this._drawLeaf(ctx, lx, ly, -1.9, 0.7, true);
    this._drawLeaf(ctx, lx, ly, -1.25, 0.6, false);
  };

  Hud.prototype._shake = function (start, t) {
    if (start == null || start < 0) return 0;
    var e = t - start;
    if (e < 0 || e > DENY_TIME) return 0;
    return Math.sin(e * 70) * 7 * (1 - e / DENY_TIME);
  };

  Hud.prototype._drawDew = function (ctx, game, t) {
    var D = L.dew;
    var dew = Math.max(0, Math.floor(num(game.dew, 0)));
    if (this.dewShown == null) this.dewShown = dew;
    if (dew > this.dewShown) this.dewBump = t;
    this.dewShown = dew;
    var sx = this._shake(this.denyDew, t);
    var deny = this.denyDew >= 0 && t - this.denyDew < DENY_TIME;
    var pos = cfg().DEW_COUNTER_POS || { x: 70, y: 60 };
    ctx.save();
    ctx.translate(sx, 0);
    ctx.fillStyle = 'rgba(40,20,6,0.45)';
    rr(ctx, D.x, D.y, D.w, D.h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,180,0.25)';
    ctx.lineWidth = 2;
    rr(ctx, D.x + 1, D.y + 1, D.w - 2, D.h - 2, 13);
    ctx.stroke();
    var bump = this.dewBump >= 0 ? clamp(1 - (t - this.dewBump) / 0.3, 0, 1) : 0;
    var gl = ctx.createRadialGradient(pos.x, pos.y - 12, 2, pos.x, pos.y - 12, 36);
    gl.addColorStop(0, 'rgba(160,230,255,' + (0.4 + bump * 0.4) + ')');
    gl.addColorStop(1, 'rgba(160,230,255,0)');
    ctx.fillStyle = gl;
    rr(ctx, D.x, D.y, D.w, D.h, 14);
    ctx.fill();
    drawDewDrop(ctx, pos.x, pos.y - 14, 23 * (1 + bump * 0.18));
    var pw = 84, ph = 28, px = pos.x - pw / 2, py = D.y + D.h - ph - 4;
    ctx.fillStyle = deny ? '#ffd9d0' : '#fff4d6';
    rr(ctx, px, py, pw, ph, 12);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = deny ? '#c43d2a' : '#6e3f19';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, String(dew), pw - 10, 22, '900');
    ctx.fillStyle = deny ? '#c43d2a' : '#3b2412';
    ctx.fillText(String(dew), pos.x, py + ph / 2 + 1);
    ctx.restore();
  };

  Hud.prototype._drawCards = function (ctx, game, t) {
    var C = cfg();
    var order = C.CARD_ORDER || [];
    var defs = C.DEFENDERS || {};
    var cards = game.cards || {};
    var dew = num(game.dew, 0);
    var sel = game.selected;
    var hov = this.pointer ? this.hitTest(this.pointer.x, this.pointer.y) : null;
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      var def = defs[id] || { name: id, cost: 0 };
      var card = cards[id] || {};
      var cost = num(card.cost, num(def.cost, 0));
      var r = this._cardRect(i);
      var selected = !!(sel && sel.type === 'card' && sel.id === id);
      var hovered = !!(hov && hov.type === 'card' && hov.id === id);
      var cdLeft = Math.max(0, num(card.cooldownLeft, 0));
      var cdTotal = Math.max(0.0001, num(card.cooldownTotal, num(def.cooldown, 1)));
      var frac = clamp(cdLeft / cdTotal, 0, 1);
      var afford = dew >= cost;
      var ready = afford && cdLeft <= 0;
      var dStart = this.denyCard[id] != null ? this.denyCard[id] : -1;
      var sx = this._shake(dStart, t);
      var denying = dStart >= 0 && t - dStart < DENY_TIME;
      var lift = selected ? -7 : hovered && ready ? -3 : 0;
      var x = r.x + sx, y = r.y + lift, w = r.w, h = r.h;

      ctx.save();
      ctx.fillStyle = 'rgba(30,14,4,0.45)';
      rr(ctx, r.x + 2, r.y + 4, w, h, 12);
      ctx.fill();
      if (selected) {
        ctx.shadowColor = 'rgba(255,224,90,0.95)';
        ctx.shadowBlur = 20;
      }
      var bg = ctx.createLinearGradient(0, y, 0, y + h);
      bg.addColorStop(0, '#fff7dc');
      bg.addColorStop(1, '#efd59c');
      ctx.fillStyle = bg;
      rr(ctx, x, y, w, h, 12);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      // art window
      var ax = x + 6, ay = y + 6, aw = w - 12, ah = 50;
      var ag = ctx.createLinearGradient(0, ay, 0, ay + ah);
      ag.addColorStop(0, '#c9eeaa');
      ag.addColorStop(1, '#86c862');
      ctx.fillStyle = ag;
      rr(ctx, ax, ay, aw, ah, 8);
      ctx.fill();
      ctx.save();
      rr(ctx, ax, ay, aw, ah, 8);
      ctx.clip();
      ctx.fillStyle = '#5aa83e';
      ctx.beginPath();
      ctx.ellipse(ax + aw / 2, ay + ah + 2, aw * 0.5, 9, 0, Math.PI, 0);
      ctx.fill();
      var img = getImg('def-' + id);
      if (img) drawFit(ctx, img, ax + 2, ay + 3, aw - 4, ah - 4);
      else drawDefFallback(ctx, id, ax + 6, ay + 4, aw - 12, ah - 4);
      ctx.restore();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(60,110,40,0.7)';
      rr(ctx, ax, ay, aw, ah, 8);
      ctx.stroke();
      // name
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitText(ctx, def.name || id, w - 10, 12, '800');
      ctx.fillStyle = '#3b2412';
      ctx.fillText(def.name || id, x + w / 2, y + 65);
      // cost pill
      var cw = 52, ch = 16, cx0 = x + w / 2 - cw / 2, cy0 = y + h - ch - 4;
      ctx.fillStyle = afford ? '#d4f1ff' : '#ffd9d0';
      rr(ctx, cx0, cy0, cw, ch, 8);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = afford ? '#4f9cc4' : '#c43d2a';
      ctx.stroke();
      drawDewDrop(ctx, cx0 + 10, cy0 + ch / 2, 6.5);
      ctx.font = '900 13px ' + FONT;
      ctx.fillStyle = afford ? '#124a66' : '#a8321f';
      ctx.fillText(String(cost), cx0 + cw / 2 + 6, cy0 + ch / 2 + 1);
      ctx.lineWidth = selected ? 4 : 3;
      ctx.strokeStyle = selected ? '#ffcf3a' : denying ? '#c43d2a' : '#6e3f19';
      rr(ctx, x, y, w, h, 12);
      ctx.stroke();

      if (!afford) {
        ctx.fillStyle = 'rgba(40,24,12,0.45)';
        rr(ctx, x, y, w, h, 12);
        ctx.fill();
      }
      if (frac > 0) {
        // cooldown sweep: dark pie that unwinds clockwise as the card regrows
        ctx.save();
        rr(ctx, x, y, w, h, 12);
        ctx.clip();
        ctx.fillStyle = 'rgba(20,12,6,0.55)';
        var mx = x + w / 2, my = y + h / 2, R = Math.sqrt(w * w + h * h);
        var a0 = -Math.PI / 2 + (1 - frac) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.arc(mx, my, R, a0, Math.PI * 1.5, false);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,200,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a0) * R, my + Math.sin(a0) * R);
        ctx.stroke();
        ctx.font = '900 22px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        strokeText(ctx, String(Math.ceil(cdLeft)), mx, y + 32, '#ffffff', 'rgba(20,12,6,0.9)', 5);
        ctx.restore();
      } else if (ready && (selected || hovered)) {
        ctx.save();
        rr(ctx, x, y, w, h, 12);
        ctx.clip();
        var sh = ctx.createLinearGradient(x, y, x + w, y + h);
        sh.addColorStop(0, 'rgba(255,255,255,0)');
        sh.addColorStop(0.45, 'rgba(255,255,255,0.3)');
        sh.addColorStop(0.55, 'rgba(255,255,255,0)');
        ctx.fillStyle = sh;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      }
      if (denying) {
        ctx.fillStyle = 'rgba(227,87,63,' + (0.4 * (1 - (t - dStart) / DENY_TIME)) + ')';
        rr(ctx, x, y, w, h, 12);
        ctx.fill();
      }
      // hotkey badge
      ctx.fillStyle = selected ? '#ffcf3a' : '#4a2810';
      ctx.beginPath();
      ctx.arc(x + 9, y + 9, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff4d6';
      ctx.stroke();
      ctx.font = '900 12px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = selected ? '#4a2810' : '#fff4d6';
      ctx.fillText(String(i + 1), x + 9, y + 10);
      ctx.restore();
    }
  };

  Hud.prototype._drawShovel = function (ctx, game, t) {
    var S = L.shovel;
    var active = !!(game.selected && game.selected.type === 'shovel');
    var hov = this.pointer && inRect(this.pointer.x, this.pointer.y, S);
    var sx = this._shake(this.denyShovel, t);
    var x = S.x + sx, y = S.y + (active ? -5 : hov ? -2 : 0);
    ctx.save();
    ctx.fillStyle = 'rgba(30,14,4,0.45)';
    rr(ctx, S.x + 2, S.y + 4, S.w, S.h, 16);
    ctx.fill();
    if (active) { ctx.shadowColor = 'rgba(255,224,90,0.95)'; ctx.shadowBlur = 20; }
    var g = ctx.createLinearGradient(0, y, 0, y + S.h);
    g.addColorStop(0, active ? '#fff2b0' : hov ? '#8a6a48' : '#6e4a28');
    g.addColorStop(1, active ? '#f0c95a' : hov ? '#5e3f20' : '#4a2f16');
    ctx.fillStyle = g;
    rr(ctx, x, y, S.w, S.h, 16);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = active ? 4 : 3;
    ctx.strokeStyle = active ? '#ffcf3a' : '#2e1a08';
    ctx.stroke();
    ctx.strokeStyle = active ? 'rgba(110,63,25,0.35)' : 'rgba(255,225,180,0.18)';
    ctx.lineWidth = 2;
    rr(ctx, x + 4, y + 4, S.w - 8, S.h - 8, 12);
    ctx.stroke();
    var img = getImg('icon-shovel');
    var bob = active ? Math.sin(t * 6) * 2 : 0;
    if (img) drawFit(ctx, img, x + 14, y + 6 + bob, S.w - 28, S.h - 28);
    else drawShovelFallback(ctx, x + S.w / 2, y + S.h / 2 - 6 + bob, 58);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 12px ' + FONT;
    ctx.fillStyle = active ? '#4a2810' : '#f6e2b0';
    ctx.fillText(active ? 'Digging' : 'Dig [S]', x + S.w / 2, y + S.h - 12);
    ctx.restore();
  };

  Hud.prototype._iconButton = function (ctx, R, hovered, alert) {
    ctx.save();
    ctx.fillStyle = 'rgba(30,14,4,0.45)';
    rr(ctx, R.x + 1, R.y + 3, R.w, R.h, 12);
    ctx.fill();
    var g = ctx.createLinearGradient(0, R.y, 0, R.y + R.h);
    g.addColorStop(0, hovered ? '#fffbe9' : '#f3d6a2');
    g.addColorStop(1, hovered ? '#f3d696' : '#d9a868');
    ctx.fillStyle = g;
    rr(ctx, R.x, R.y, R.w, R.h, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = alert ? '#c43d2a' : '#6e3f19';
    ctx.stroke();
    ctx.restore();
  };

  Hud.prototype._drawButtons = function (ctx, game) {
    var p = this.pointer;
    var P = L.pause, M = L.mute;
    var paused = game.state === 'PAUSED';
    this._iconButton(ctx, P, !!(p && inRect(p.x, p.y, P)), false);
    ctx.save();
    ctx.fillStyle = '#4a2810';
    var cx = P.x + P.w / 2, cy = P.y + P.h / 2;
    if (paused) {
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy - 10);
      ctx.lineTo(cx + 10, cy);
      ctx.lineTo(cx - 7, cy + 10);
      ctx.closePath();
      ctx.fill();
    } else {
      rr(ctx, cx - 9, cy - 10, 6, 20, 2);
      ctx.fill();
      rr(ctx, cx + 3, cy - 10, 6, 20, 2);
      ctx.fill();
    }
    ctx.restore();

    var muted = false;
    try { muted = !!(BB.Audio && BB.Audio.isMuted && BB.Audio.isMuted()); } catch (e) { muted = false; }
    this._iconButton(ctx, M, !!(p && inRect(p.x, p.y, M)), muted);
    ctx.save();
    cx = M.x + M.w / 2 - 4;
    cy = M.y + M.h / 2;
    ctx.fillStyle = '#4a2810';
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy - 5);
    ctx.lineTo(cx - 5, cy - 5);
    ctx.lineTo(cx + 2, cy - 11);
    ctx.lineTo(cx + 2, cy + 11);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.lineTo(cx - 10, cy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    if (muted) {
      ctx.strokeStyle = '#c43d2a';
      ctx.beginPath();
      ctx.moveTo(cx + 7, cy - 6);
      ctx.lineTo(cx + 17, cy + 6);
      ctx.moveTo(cx + 17, cy - 6);
      ctx.lineTo(cx + 7, cy + 6);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#4a2810';
      ctx.beginPath();
      ctx.arc(cx + 4, cy, 6, -0.9, 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 4, cy, 11, -0.9, 0.9);
      ctx.stroke();
    }
    ctx.restore();

    var F = L.fullscreen;
    var isFs = false;
    try { isFs = !!(BB.app && BB.app.isFullscreen && BB.app.isFullscreen()); } catch (e) { isFs = false; }
    this._iconButton(ctx, F, !!(p && inRect(p.x, p.y, F)), isFs);
    ctx.save();
    ctx.strokeStyle = '#4a2810';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var fx = F.x + F.w / 2, fy = F.y + F.h / 2, r = isFs ? 5 : 9, arm = 5;
    if (isFs) {
      // Compress corners
      ctx.beginPath();
      ctx.moveTo(fx - r - arm, fy - r); ctx.lineTo(fx - r, fy - r); ctx.lineTo(fx - r, fy - r - arm);
      ctx.moveTo(fx + r + arm, fy - r); ctx.lineTo(fx + r, fy - r); ctx.lineTo(fx + r, fy - r - arm);
      ctx.moveTo(fx - r - arm, fy + r); ctx.lineTo(fx - r, fy + r); ctx.lineTo(fx - r, fy + r + arm);
      ctx.moveTo(fx + r + arm, fy + r); ctx.lineTo(fx + r, fy + r); ctx.lineTo(fx + r, fy + r + arm);
      ctx.stroke();
    } else {
      // Expand corners
      ctx.beginPath();
      ctx.moveTo(fx - r, fy - r + arm); ctx.lineTo(fx - r, fy - r); ctx.lineTo(fx - r + arm, fy - r);
      ctx.moveTo(fx + r - arm, fy - r); ctx.lineTo(fx + r, fy - r); ctx.lineTo(fx + r, fy - r + arm);
      ctx.moveTo(fx - r, fy + r - arm); ctx.lineTo(fx - r, fy + r); ctx.lineTo(fx - r + arm, fy + r);
      ctx.moveTo(fx + r - arm, fy + r); ctx.lineTo(fx + r, fy + r); ctx.lineTo(fx + r, fy + r - arm);
      ctx.stroke();
    }
    ctx.restore();
  };

  Hud.prototype._drawWave = function (ctx, game, t) {
    var W = L.wave, B = L.bar;
    var wave = game.wave || {};
    var total = Math.max(1, num(wave.total, (cfg().WAVES || []).length || 1));
    var index = num(wave.index, 0); // waves started so far
    var prog = clamp(num(wave.progress, 0), 0, 1);
    var fracs = Array.isArray(wave.flagsFrac) ? wave.flagsFrac : null;
    if (!fracs) {
      fracs = (Array.isArray(wave.flagsAt) ? wave.flagsAt : []).map(function (f) { return (num(f, -1) + 1) / total; });
    }
    this._drawPlank(ctx, W.x, W.y, W.w, W.h, 16);
    ctx.save();
    var label;
    if (game.state === 'WON') label = 'Garden saved!';
    else if (wave.isFinal) label = 'Final swarm!';
    else if (index <= 0) label = 'Gloomlings approaching...';
    else label = 'Wave ' + Math.min(total, index) + ' of ' + total;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '900 19px ' + FONT;
    strokeText(ctx, label, W.x + 22, W.y + 27, '#fff4d6', '#4a2810', 4);
    ctx.textAlign = 'right';
    ctx.font = '800 14px ' + FONT;
    strokeText(ctx, Math.round(prog * 100) + '%', W.x + W.w - 22, W.y + 27, '#f6e2b0', '#4a2810', 3);

    ctx.fillStyle = '#3a200c';
    rr(ctx, B.x - 3, B.y - 3, B.w + 6, B.h + 6, (B.h + 6) / 2);
    ctx.fill();
    ctx.fillStyle = '#5a3a1e';
    rr(ctx, B.x, B.y, B.w, B.h, B.h / 2);
    ctx.fill();
    if (prog > 0) {
      var fw = Math.max(B.h, B.w * prog);
      var fg = ctx.createLinearGradient(0, B.y, 0, B.y + B.h);
      fg.addColorStop(0, '#b6f07a');
      fg.addColorStop(0.5, '#6cc24a');
      fg.addColorStop(1, '#3c8a2c');
      ctx.fillStyle = fg;
      rr(ctx, B.x, B.y, fw, B.h, B.h / 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      rr(ctx, B.x + 5, B.y + 3, Math.max(0, fw - 10), 4, 2);
      ctx.fill();
    }
    for (var i = 0; i < fracs.length; i++) {
      var fp = clamp(num(fracs[i], -1), 0, 1);
      if (!(fracs[i] >= 0)) continue;
      var fx = clamp(B.x + fp * B.w, B.x + 4, B.x + B.w - 20);
      drawFlag(ctx, fx, B.y + B.h / 2 - 2, false, prog >= fp - 0.001);
    }
    var hx = clamp(B.x + prog * B.w, B.x + 10, B.x + B.w - 10);
    drawGloomHead(ctx, hx, B.y + B.h / 2 - 1 + Math.sin(t * 5) * 1.5, 13);
    ctx.restore();
  };

  Hud.prototype._drawBanner = function (ctx, game, t) {
    var wave = game.wave || {};
    var warn = num(wave.flagWarnT, 0);
    if (!(warn > 0)) return;
    var C = cfg();
    var totalWarn = num(C.FLAG_WARN, 3.5);
    var aIn = clamp((totalWarn - warn) / 0.3, 0, 1);
    var alpha = Math.min(aIn, clamp(warn / 0.4, 0, 1));
    var final = this.warnFinal || !!wave.isFinal;
    var text = final ? 'Final swarm!' : 'A big swarm is coming!';
    var cx = num(C.LAWN_X, 220) + (num(C.COLS, 9) * num(C.TILE_W, 100)) / 2;
    var cy = num(C.LAWN_Y, 130) + (num(C.ROWS, 5) * num(C.TILE_H, 114)) / 2;
    var pulse = 1 + Math.sin(t * 7) * 0.035;
    var pop = 0.7 + 0.3 * (BB.util && BB.util.easeOutBack ? BB.util.easeOutBack(aIn) : aIn);
    ctx.save();
    ctx.globalAlpha = alpha;
    var sg = ctx.createLinearGradient(0, cy - 80, 0, cy + 80);
    sg.addColorStop(0, 'rgba(20,8,24,0)');
    sg.addColorStop(0.5, 'rgba(20,8,24,0.45)');
    sg.addColorStop(1, 'rgba(20,8,24,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, cy - 80, num(C.STAGE_W, 1280), 160);
    ctx.translate(cx, cy);
    ctx.scale(pulse * pop, pulse * pop);
    ctx.font = '900 46px ' + FONT;
    var w = Math.max(520, ctx.measureText(text).width + 150), h = 86, tail = 44;
    var col = final ? ['#ff9a6a', '#c4302a', '#6e1410'] : ['#cfb0ff', '#7a4ac4', '#3a1d6e'];
    // ribbon tails
    ctx.fillStyle = col[2];
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(s * (w / 2 - 20), -h / 2 + 16);
      ctx.lineTo(s * (w / 2 + tail), -h / 2 + 16);
      ctx.lineTo(s * (w / 2 + tail - 20), 16);
      ctx.lineTo(s * (w / 2 + tail), h / 2 + 16);
      ctx.lineTo(s * (w / 2 - 20), h / 2 + 16);
      ctx.closePath();
      ctx.fill();
    }
    var rg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    rg.addColorStop(0, col[0]);
    rg.addColorStop(1, col[1]);
    ctx.fillStyle = rg;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    rr(ctx, -w / 2, -h / 2, w, h, 20);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 5;
    ctx.strokeStyle = col[2];
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 7]);
    rr(ctx, -w / 2 + 9, -h / 2 + 9, w - 18, h - 18, 13);
    ctx.stroke();
    ctx.setLineDash([]);
    drawFlag(ctx, -w / 2 + 30, 12, true, false);
    drawFlag(ctx, w / 2 - 48, 12, true, false);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 46px ' + FONT;
    strokeText(ctx, text, 0, 3, '#fff7dc', col[2], 9);
    ctx.restore();
  };

  Hud.prototype._drawTooltip = function (ctx, game, t) {
    var p = this.pointer;
    if (!p || game.state !== 'PLAYING') { this.hoverKey = null; return; }
    var hit = this.hitTest(p.x, p.y);
    var key = hit ? hit.type + ':' + (hit.id || '') : null;
    if (key !== this.hoverKey) { this.hoverKey = key; this.hoverT = t; }
    if (!hit || t - this.hoverT < 0.25) return;
    var C = cfg();
    var title, body, extra = '', anchorX;
    if (hit.type === 'card') {
      var def = (C.DEFENDERS || {})[hit.id] || {};
      var idx = (C.CARD_ORDER || []).indexOf(hit.id);
      var card = (game.cards || {})[hit.id] || {};
      var cost = num(card.cost, num(def.cost, 0));
      title = (def.name || hit.id) + '   [' + (idx + 1) + ']';
      body = def.blurb || '';
      extra = cost + ' dew  \u00b7  regrows in ' + num(def.cooldown, 0) + 's';
      if (num(card.cooldownLeft, 0) > 0) extra = 'Regrowing: ' + Math.ceil(card.cooldownLeft) + 's left';
      else if (num(game.dew, 0) < cost) extra = 'Need ' + (cost - Math.floor(num(game.dew, 0))) + ' more dew';
      var r = this._cardRect(idx < 0 ? 0 : idx);
      anchorX = r.x + r.w / 2;
    } else if (hit.type === 'shovel') {
      title = 'Dig up   [S]';
      body = 'Remove a sprout and get ' + Math.round(num(C.SHOVEL_REFUND, 0.5) * 100) + '% of its dew back.';
      anchorX = L.shovel.x + L.shovel.w / 2;
    } else if (hit.type === 'pause') {
      title = 'Pause   [Esc]';
      body = 'Take a breather.';
      anchorX = L.pause.x + L.pause.w / 2;
    } else if (hit.type === 'fullscreen') {
      var fs = !!(BB.app && BB.app.isFullscreen && BB.app.isFullscreen());
      title = 'Fullscreen   [F]';
      body = fs ? 'Exit fullscreen mode.' : 'Expand the garden to fullscreen.';
      anchorX = L.fullscreen.x + L.fullscreen.w / 2;
    } else {
      var m = !!(BB.Audio && BB.Audio.isMuted && BB.Audio.isMuted());
      title = 'Sound   [M]';
      body = m ? 'Sound is off. Click to turn it on.' : 'Sound is on. Click to mute.';
      anchorX = L.mute.x + L.mute.w / 2;
    }
    var a = clamp((t - this.hoverT - 0.25) / 0.15, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 16px ' + FONT;
    var w1 = ctx.measureText(title).width;
    ctx.font = '700 13px ' + FONT;
    var w2 = ctx.measureText(body).width;
    ctx.font = '800 13px ' + FONT;
    var w3 = extra ? ctx.measureText(extra).width : 0;
    var w = Math.max(w1, w2, w3) + 28;
    var h = extra ? 74 : 56;
    var x = clamp(anchorX - w / 2, 8, 1272 - w);
    var y = 126;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    rr(ctx, x + 2, y + 4, w, h, 12);
    ctx.fill();
    ctx.fillStyle = '#fff4d6';
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#6e3f19';
    ctx.stroke();
    ctx.fillStyle = '#fff4d6';
    ctx.beginPath();
    ctx.moveTo(anchorX - 8, y + 1.5);
    ctx.lineTo(anchorX, y - 8);
    ctx.lineTo(anchorX + 8, y + 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(anchorX - 8, y);
    ctx.lineTo(anchorX, y - 8);
    ctx.lineTo(anchorX + 8, y);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 16px ' + FONT;
    ctx.fillStyle = '#3b2412';
    ctx.fillText(title, x + 14, y + 10);
    ctx.font = '700 13px ' + FONT;
    ctx.fillStyle = '#5a3d22';
    ctx.fillText(body, x + 14, y + 32);
    if (extra) {
      ctx.fillStyle = '#1d6a8f';
      ctx.font = '800 13px ' + FONT;
      ctx.fillText(extra, x + 14, y + 51);
    }
    ctx.restore();
  };

  // ---------------------------------------------------------------- DOM overlay
  Hud.prototype._buildOverlay = function () {
    var doc = window.document;
    if (!doc || !doc.getElementById) return;
    var ov = doc.getElementById('overlay');
    if (!ov) return;
    this.overlay = ov;
    var C = cfg();
    var defs = C.DEFENDERS || {};
    var order = C.CARD_ORDER || Object.keys(defs);
    var enemies = C.ENEMIES || {};
    var self = this;

    function icon(key, armorKey) {
      return '<span class="r-icon"><img alt="" src="' + esc(assetSrc(key)) + '">' +
        (armorKey ? '<img class="r-armor" alt="" src="' + esc(assetSrc(armorKey)) + '">' : '') + '</span>';
    }
    var defHtml = order.map(function (id) {
      var d = defs[id] || {};
      return '<div class="r-item">' + icon('def-' + id) + '<div class="r-text"><div class="r-name">' + esc(d.name || id) +
        '<span class="r-cost">' + esc(d.cost) + ' dew</span></div><div class="r-blurb">' + esc(d.blurb || '') + '</div></div></div>';
    }).join('');
    var foeHtml = Object.keys(enemies).map(function (id) {
      var e = enemies[id] || {};
      var art = ENEMY_ART[id] || { body: 'en-gloomling' };
      return '<div class="r-item">' + icon(art.body, art.armor) + '<div class="r-text"><div class="r-name">' + esc(e.name || id) +
        '</div><div class="r-blurb">' + esc(ENEMY_BLURBS[id] || '') + '</div></div></div>';
    }).join('');
    var heroSprites = ['def-dewbloom', 'def-pipPod', 'def-stonecap', 'def-frostThistle', 'def-twinPod'].map(function (k) {
      return '<img alt="" src="' + esc(assetSrc(k)) + '">';
    }).join('');
    var heroFoes = ['en-gloomling', 'en-banner'].map(function (k) {
      return '<img class="foe" alt="" src="' + esc(assetSrc(k)) + '">';
    }).join('');

    var html =
      '<div class="ov-scale">' +
      // MENU
      '<section class="ov-screen" data-screen="MENU" aria-label="Title screen"><div class="ov-backdrop"></div>' +
        '<div class="menu-hero" data-part="hero">' +
          '<div class="panel">' +
            '<div class="sprouts" aria-hidden="true"><div class="team">' + heroSprites + '</div><div class="team foes">' + heroFoes + '</div></div>' +
            '<h1 class="title">Bloom <span class="t-accent">Brigade</span></h1>' +
            '<p class="tagline">Grow a garden guard, gather dew, and hold all five lanes against the oozing Gloomlings!</p>' +
            '<div class="btn-row">' +
              '<button class="btn btn-big" data-act="start" data-primary="1">&#9654;&nbsp; Play</button>' +
            '</div>' +
            '<div class="btn-row btn-row-sm">' +
              '<button class="btn btn-wood btn-small" data-act="howto">How to play</button>' +
              '<button class="btn btn-dew btn-small" data-act="mute" data-mute-label="1">Sound: On</button>' +
            '</div>' +
          '</div>' +
          '<div class="menu-hint">Pick a sprout with <kbd>1</kbd>&ndash;<kbd>6</kbd>, click a tile to plant it, and tap dew drops to collect them.</div>' +
        '</div>' +
        '<div class="howto" data-part="howto" hidden>' +
          '<div class="panel">' +
            '<h2>How to play</h2>' +
            '<div class="howto-grid">' +
              '<div class="howto-col">' +
                '<div class="panel-inner"><h3>Your sprouts</h3><div class="roster">' + defHtml + '</div></div>' +
                '<div class="panel-inner"><h3>Controls</h3>' +
                  '<div class="controls">' +
                    '<div><kbd>1</kbd>&ndash;<kbd>6</kbd> pick a sprout</div>' +
                    '<div><kbd>S</kbd> shovel (refund)</div>' +
                    '<div><kbd>P</kbd> / <kbd>Esc</kbd> pause</div>' +
                    '<div>Click a tile to plant</div>' +
                    '<div>Right-click / <kbd>Esc</kbd> cancel</div>' +
                    '<div><kbd>M</kbd> sound on / off</div>' +
                  '</div>' +
                  '<div class="tip">Click or hover over dew drops to collect them. Each lane has one Sweeper Beetle that ' +
                    'clears it once; after that, a Gloomling reaching the house ends the run.</div>' +
                '</div>' +
              '</div>' +
              '<div class="panel-inner"><h3>The Gloomlings</h3><div class="roster foes">' + foeHtml + '</div></div>' +
            '</div>' +
            '<div class="btn-row">' +
              '<button class="btn btn-wood" data-act="back">&#8592;&nbsp; Back</button>' +
              '<button class="btn" data-act="start">&#9654;&nbsp; Play</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      // PAUSED
      '<section class="ov-screen" data-screen="PAUSED" aria-label="Paused"><div class="ov-backdrop"></div><div class="ov-center">' +
        '<div class="panel pause-card"><h2>Paused</h2>' +
          '<p class="sub">The Gloomlings are waiting politely.</p>' +
          '<div class="btn-col">' +
            '<button class="btn btn-big" data-act="resume" data-primary="1">&#9654;&nbsp; Resume</button>' +
            '<button class="btn btn-wood" data-act="restart">&#8635;&nbsp; Restart</button>' +
            '<button class="btn btn-dew" data-act="mute" data-mute-label="1">Sound: On</button>' +
          '</div>' +
          '<div class="menu-hint">Press <kbd>Esc</kbd> or <kbd>P</kbd> to resume</div>' +
        '</div></div></section>' +
      // WON
      '<section class="ov-screen" data-screen="WON" aria-label="Victory"><div class="ov-backdrop"></div><div class="ov-center">' +
        '<div class="panel result"><h2>Garden saved!</h2>' +
          '<p class="sub">Every Gloomling has been sent packing.</p>' +
          '<div class="panel-inner"><div class="stats" data-part="stats"></div>' +
          '<div class="best" data-part="best"></div></div>' +
          '<div class="btn-row"><button class="btn btn-big" data-act="restart" data-primary="1">&#8635;&nbsp; Play again</button></div>' +
        '</div></div></section>' +
      // LOST
      '<section class="ov-screen" data-screen="LOST" aria-label="Defeat"><div class="ov-backdrop"></div><div class="ov-center">' +
        '<div class="panel result"><h2>The Gloomlings got in!</h2>' +
          '<div class="lost-lane" data-part="lane">A lane fell</div>' +
          '<div class="panel-inner lost-grid"><div class="lanes" data-part="lanes" aria-label="Lanes"></div><div class="stats" data-part="stats"></div></div>' +
          '<div class="btn-row"><button class="btn btn-big" data-act="restart" data-primary="1">&#8635;&nbsp; Try again</button></div>' +
        '</div></div></section>' +
      '</div>';
    ov.innerHTML = html;

    var screens = ov.querySelectorAll('.ov-screen');
    for (var i = 0; i < screens.length; i++) this.screens[screens[i].getAttribute('data-screen')] = screens[i];

    // Broken art: hide the image and show a friendly blob instead.
    var imgs = ov.querySelectorAll('img');
    for (var j = 0; j < imgs.length; j++) {
      imgs[j].draggable = false;
      imgs[j].addEventListener('error', function () {
        this.style.display = 'none';
        var p = this.parentNode;
        if (p && p.classList && p.classList.contains('r-icon') && !this.classList.contains('r-armor')) p.classList.add('missing');
      });
    }

    ov.addEventListener('click', function (ev) {
      var el = ev.target;
      while (el && el !== ov && !(el.getAttribute && el.getAttribute('data-act'))) el = el.parentNode;
      if (!el || el === ov) return;
      self._act(el.getAttribute('data-act'));
    });
    ov.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    this._refreshMuteLabels();
  };

  Hud.prototype._act = function (act) {
    var g = this.game;
    try { if (BB.Audio && BB.Audio.init) BB.Audio.init(); } catch (e) { /* ignore */ }
    try {
      if (act === 'start') { if (g && g.start) g.start(); }
      else if (act === 'restart') { if (g && (g.restart || g.start)) (g.restart || g.start).call(g); }
      else if (act === 'resume') { if (g && g.resume) g.resume(); }
      else if (act === 'mute') { this.toggleMute(); }
      else if (act === 'howto') { this._setHowto(true, true); }
      else if (act === 'back') { this._setHowto(false, true); }
    } catch (e) {
      if (window.console) console.warn('[hud] overlay action failed', act, e);
    }
    this._sync(true);
    if (act === 'start' || act === 'restart' || act === 'resume') {
      try {
        var cv = window.document.getElementById('game');
        if (cv && cv.focus) cv.focus({ preventScroll: true });
      } catch (e) { /* ignore */ }
    }
  };

  Hud.prototype._setHowto = function (open, focus) {
    this.howtoOpen = !!open;
    var m = this.screens.MENU;
    if (!m) return;
    var hero = m.querySelector('[data-part="hero"]');
    var how = m.querySelector('[data-part="howto"]');
    if (hero) hero.hidden = this.howtoOpen;
    if (how) how.hidden = !this.howtoOpen;
    if (focus) {
      var el = m.querySelector(this.howtoOpen ? '[data-part="howto"] [data-act="start"]' : '[data-act="howto"]');
      if (el && el.focus) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  };

  Hud.prototype._refreshMuteLabels = function () {
    if (!this.overlay) return;
    var muted = false;
    try { muted = !!(BB.Audio && BB.Audio.isMuted && BB.Audio.isMuted()); } catch (e) { muted = false; }
    var els = this.overlay.querySelectorAll('[data-mute-label]');
    for (var i = 0; i < els.length; i++) {
      els[i].innerHTML = (muted ? ICON_MUTED : ICON_SOUND) + (muted ? 'Sound: Off' : 'Sound: On');
      els[i].setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  };

  // Show the overlay screen that matches game.state (force = re-apply even when the state is unchanged).
  Hud.prototype._sync = function (force) {
    var g = this.game;
    var state = g && g.state ? g.state : 'MENU';
    var prev = this.lastState;
    if (!force && state === prev) return;
    this.lastState = state;
    if (state === 'PLAYING' && prev !== 'PLAYING' && prev !== 'PAUSED' && prev !== null) this._onStart();
    if (!this.overlay) return;
    var want = state === 'PLAYING' ? null : (this.screens[state] ? state : null);
    if (want === this.shownScreen) {
      if (want) this._refreshMuteLabels();
      return;
    }
    for (var k in this.screens) {
      if (Object.prototype.hasOwnProperty.call(this.screens, k)) this.screens[k].classList.toggle('is-active', k === want);
    }
    if (want === 'WON') this._fillWon();
    if (want === 'LOST') this._fillLost();
    if (want === 'MENU') this._setHowto(false, false);
    this._refreshMuteLabels();
    this.shownScreen = want;
    if (want) {
      this.overlay.classList.remove('is-hidden');
      var primary = this.screens[want].querySelector('[data-primary]');
      if (primary && primary.focus) { try { primary.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    } else {
      this.overlay.classList.add('is-hidden');
      try {
        var ae = window.document.activeElement;
        if (ae && this.overlay.contains(ae) && ae.blur) ae.blur();
      } catch (e) { /* ignore */ }
    }
  };

  function statHtml(k, v) {
    return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';
  }

  Hud.prototype._statsBlock = function () {
    var g = this.game || {};
    var s = g.stats || {};
    var time = num(s.time, num(g.time, 0));
    return statHtml('Time', fmtTime(time)) + statHtml('Gloomlings popped', num(s.kills, 0)) +
      statHtml('Sprouts planted', num(s.planted, 0)) + statHtml('Dew gathered', num(s.dewCollected, 0));
  };

  Hud.prototype._fillWon = function () {
    var scr = this.screens.WON;
    if (!scr) return;
    var g = this.game || {};
    var s = g.stats || {};
    var time = num(s.time, num(g.time, 0));
    var best = null;
    try { best = JSON.parse(window.localStorage.getItem(BEST_KEY) || 'null'); } catch (e) { best = null; }
    if (!this.winRecorded) {
      this.winRecorded = true;
      this.wonWasNew = false;
      if (!best || typeof best.time !== 'number' || time < best.time) {
        this.wonWasNew = true;
        best = { time: time, kills: num(s.kills, 0), planted: num(s.planted, 0), date: new Date().toISOString().slice(0, 10) };
        try { window.localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* ignore */ }
      }
    }
    var st = scr.querySelector('[data-part="stats"]');
    if (st) st.innerHTML = this._statsBlock();
    var b = scr.querySelector('[data-part="best"]');
    if (b) {
      b.innerHTML = best && typeof best.time === 'number'
        ? 'Best clear time: <strong>' + esc(fmtTime(best.time)) + '</strong>' + (this.wonWasNew ? '<span class="badge">New best!</span>' : '')
        : '';
    }
  };

  Hud.prototype._fillLost = function () {
    var scr = this.screens.LOST;
    if (!scr) return;
    var g = this.game || {};
    var row = typeof g.lostRow === 'number' ? g.lostRow : -1;
    var lane = scr.querySelector('[data-part="lane"]');
    if (lane) lane.textContent = row >= 0 ? 'Lane ' + (row + 1) + ' was overrun' : 'A lane was overrun';
    var lanes = scr.querySelector('[data-part="lanes"]');
    if (lanes) {
      var rows = num(cfg().ROWS, 5), h = '';
      for (var i = 0; i < rows; i++) {
        h += '<div class="lane' + (i === row ? ' fell' : '') + '"><b>' + (i + 1) + '</b><span></span></div>';
      }
      lanes.innerHTML = h;
    }
    var st = scr.querySelector('[data-part="stats"]');
    if (st) st.innerHTML = this._statsBlock();
  };

  Hud.LAYOUT = L;
  BB.Hud = Hud;
})();
