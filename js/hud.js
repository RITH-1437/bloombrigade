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
 * start/pause/resume/win/lose/menu events to show MENU, PAUSED, WON or LOST. The overlay is hidden while PLAYING.
 * Nothing in here throws on partial game state.
 *
 * Progression (docs/META.md "UI (Lane D)"):
 *   - MENU is the hub: top bar (coins, stage progress, how to play, sound), the Continue CTA and the tabs
 *     Stages / Upgrades / Tasks / Coin Garden. Every number comes from BB.Meta; coins are never read from storage here.
 *     Without BB.Meta the old single-button title screen is shown instead.
 *   - In a match the seed bar follows game.rules.cardOrder, the wave panel shows a stage chip (Endless: wave + time),
 *     a boss bar appears while a boss lives, and 'blocked' / 'closed' refusals get a toast and a tile mark.
 *   - WON / LOST read BB.Meta.lastResult when they are shown (Meta sets it on 'matchEnd', before 'win' / 'lose').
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
    speed: { x: 830, y: 61, w: 42, h: 42 },
    wave: { x: 880, y: 14, w: 388, h: 90 },
    bar: { x: 904, y: 64, w: 340, h: 20 }
  };

  // Short original descriptions of each enemy for the How to play panel.
  var ENEMY_BLURBS = {
    gloomling: 'Slow, squishy and always hungry.',
    capped: 'An acorn cap soaks up hits, then pops off.',
    potted: 'Hides under a clay pot. Very tough, clanks when hit.',
    hopper: 'Quick. Vaults over the first sprout it meets.',
    banner: 'Waves a flag. A big swarm follows it.',
    shielded: 'Holds a plank shield that stops seeds. Blasts and thorns go around it.',
    splitter: 'Bursts into two quick Droplings when popped.',
    dropling: 'A tiny, quick drop left behind by a Splitter.',
    monarch: 'BOSS. Crowned, summons help, slams sprouts and enrages when hurt.',
    eliteMonarch: 'Mini-boss of the special stages. Crowned and calls in Gloomlings.'
  };
  var ENEMY_ART = {
    gloomling: { body: 'en-gloomling' },
    capped: { body: 'en-gloomling', armor: 'armor-cap' },
    potted: { body: 'en-gloomling', armor: 'armor-pot' },
    shielded: { body: 'en-gloomling', armor: 'armor-shield' },
    splitter: { body: 'en-splitter' },
    dropling: { body: 'en-dropling' },
    hopper: { body: 'en-hopper' },
    banner: { body: 'en-banner' },
    monarch: { body: 'en-monarch', armor: 'armor-crown' },
    eliteMonarch: { body: 'en-monarch', armor: 'armor-crown', elite: true }
  };
  var DENY_TEXT = {
    blocked: 'Brambles block that tile',
    closed: 'This lane is closed off',
    occupied: 'Something already grows there'
  };
  var DEF_COLORS = {
    dewbloom: ['#ffe27a', '#f0a830'],
    pipPod: ['#8fe05a', '#3c9a2c'],
    stonecap: ['#d7b48a', '#8a6236'],
    emberGourd: ['#ff9b5a', '#d0452a'],
    frostThistle: ['#bfefff', '#4fa8d8'],
    twinPod: ['#6fd07a', '#257a3a'],
    lumenBulb: ['#fff2a0', '#e0b020'],
    brambleMat: ['#9bbf6a', '#4a6e2a']
  };

  function cfg() { return BB.CFG || {}; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function rulesOf(g) { return g && g.rules && typeof g.rules === 'object' ? g.rules : null; }
  // Cards that exist in this match: game.rules.cardOrder, else the classic CFG.CARD_ORDER.
  function cardOrder(g) {
    var r = rulesOf(g);
    if (r && Array.isArray(r.cardOrder) && r.cardOrder.length) return r.cardOrder;
    return cfg().CARD_ORDER || [];
  }
  function defStats(g, id) {
    var r = rulesOf(g);
    return (r && r.defenders && r.defenders[id]) || (cfg().DEFENDERS || {})[id] || null;
  }
  function tierOf(g, id) {
    var r = rulesOf(g);
    return r && r.upgrades ? Math.max(0, Math.min(3, num(r.upgrades[id], 0))) : 0;
  }
  function isEndless(g) { var r = rulesOf(g); return !!(r && r.mode === 'endless'); }
  // BB.Meta, only when it looks usable (every call is still wrapped in try/catch).
  function meta() {
    var M = BB.Meta;
    return M && typeof M.coins === 'function' && typeof M.stageList === 'function' ? M : null;
  }
  function mcall(name) {
    var M = BB.Meta;
    if (!M || typeof M[name] !== 'function') return undefined;
    try { return M[name].apply(M, Array.prototype.slice.call(arguments, 1)); } catch (e) {
      if (window.console) console.warn('[hud] BB.Meta.' + name + ' failed', e);
      return undefined;
    }
  }
  function sfx(name) { try { if (BB.Audio && BB.Audio.play) BB.Audio.play(name); } catch (e) { /* ignore */ } }
  function fmtInt(n) { return String(Math.max(0, Math.floor(num(n, 0)))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function defName(id) { var d = (cfg().DEFENDERS || {})[id]; return (d && d.name) || id; }
  function enemyName(id) { var e = (cfg().ENEMIES || {})[id]; return (e && e.name) || id; }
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
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h > 0) return h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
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
    this.toast = null;      // {text, t, kind}
    this.denyTile = null;   // {row, col, t}
    this.bossSeen = null;   // first boss bar shown
    this._bossIntro = {};   // enemy id -> time its bar started its intro slide
    // menu hub state
    this.tab = 'stages';
    this.refundConfirm = false;
    this.flash = {};        // key -> real ms until which the card pulses / shakes
    this.coinShown = null;
    this.coinTarget = null;
    this._coinAnim = 0;
    this._gardenTimer = 0;
    this._gardenSig = '';
    this._metaBound = false;
    this._evt = {};
    this._buildOverlay();
    this.setGame(game);
    this._bindMeta();
  }

  Hud.prototype._bindMeta = function () {
    var self = this;
    if (this._metaBound || !BB.Meta || typeof BB.Meta.on !== 'function') return;
    try {
      BB.Meta.on('change', function () { self._onMetaChange(); });
      this._metaBound = true;
    } catch (e) { /* ignore */ }
  };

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
      var r = rulesOf(self.game);
      var waves = (r && Array.isArray(r.waves) ? r.waves : null) || cfg().WAVES || [];
      self.warnFinal = !!((d && d.final) || (!isEndless(self.game) && idx >= 0 && waves[idx] && waves[idx].final));
    });
    on('finalWave', function () { self.warnFinal = true; });
    on('start', function () { self._onStart(); self._sync(true); });
    on('pause', function () { self._sync(true); });
    on('resume', function () { self._sync(true); });
    on('win', function () { self._sync(true); });
    on('lose', function () { self._sync(true); });
    on('menu', function () { self._sync(true); self._refreshMenu(); });
    on('bossPhase', function (d) {
      var p = d && d.phase;
      if (p === 3) self._toast('The Monarch is enraged!', 'boss');
      else if (p === 2) self._toast('The Monarch starts to slam!', 'boss');
    });
    on('bossDefeated', function () { self._toast('Boss defeated!', 'good'); });
    on('guardLost', function (d) {
      var row = d && typeof d.row === 'number' ? d.row : -1;
      if (row >= 0) self._toast('Lane ' + (row + 1) + ' guard is down \u2014 one more breach there ends the run!', 'boss');
      else self._toast('A house guard is down!', 'boss');
    });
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
    this.toast = null;
    this.denyTile = null;
    this.bossSeen = null;
    this._bossIntro = {};
  };

  Hud.prototype._toast = function (text, kind) {
    this.toast = { text: String(text), t: nowSec(), kind: kind || 'deny' };
    if (kind && kind !== 'deny') this._announce(text);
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
    } else if (reason === 'blocked' || reason === 'closed') {
      if (id) this.denyCard[id] = t;
      this._toast(DENY_TEXT[reason], 'deny');
      if (typeof d.row === 'number' && typeof d.col === 'number') this.denyTile = { row: d.row, col: d.col, t: t, reason: reason };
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
      var cur = BB.Audio && BB.Audio.isMuted ? !!BB.Audio.isMuted() : !!(BB.Meta && BB.Meta.isMuted && BB.Meta.isMuted());
      if (BB.Meta && typeof BB.Meta.setMuted === 'function') {
        // Meta keeps the save, localStorage['bb.muted'] and BB.Audio in sync.
        BB.Meta.setMuted(!cur);
      } else if (BB.Audio && BB.Audio.setMuted) {
        BB.Audio.setMuted(!cur);
      }
      this._refreshMuteLabels();
      return !cur;
    } catch (e) { /* ignore */ }
    return false;
  };

  // Six cards fill the seed bar at full width; with 7-8 sprouts (Misty Marsh) the cards narrow to fit the same span.
  Hud.prototype._cardRect = function (i) {
    var n = Math.max(6, cardOrder(this.game).length);
    if (n <= 6) return { x: L.cardX + i * (L.cardW + L.cardGap), y: L.cardY, w: L.cardW, h: L.cardH };
    var span = 6 * L.cardW + 5 * L.cardGap, gap = 5;
    var w = Math.floor((span - (n - 1) * gap) / n);
    return { x: L.cardX + i * (w + gap), y: L.cardY, w: w, h: L.cardH };
  };

  Hud.prototype.hitTest = function (x, y) {
    try {
      if (typeof x !== 'number' || typeof y !== 'number') return null;
      if (y > 118) return null;
      var order = cardOrder(this.game);
      for (var i = 0; i < order.length; i++) {
        var r = this._cardRect(i);
        if (inRect(x, y, { x: r.x - 3, y: r.y - 8, w: r.w + 6, h: r.h + 10 })) return { type: 'card', id: order[i] };
      }
      if (inRect(x, y, L.shovel)) return { type: 'shovel' };
      if (inRect(x, y, L.pause)) return { type: 'pause' };
      if (inRect(x, y, L.mute)) return { type: 'mute' };
      if (inRect(x, y, L.fullscreen)) return { type: 'fullscreen' };
      if (inRect(x, y, L.speed)) return { type: 'speed' };
    } catch (e) { /* ignore */ }
    return null;
  };

  // ---------------------------------------------------------------- render
  Hud.prototype.render = function (ctx, game) {
    if (game && game !== this.game) this.setGame(game);
    game = this.game || game || {};
    this._sync(false);
    if (!ctx) return;
    // On the menu the DOM hub owns the top of the screen: no seed bar behind it.
    if (game.state === 'MENU' && this.overlay) return;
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
      this._drawDenyTile(ctx, game, t);
      this._drawBoss(ctx, game, t);
      this._drawBanner(ctx, game, t);
      this._drawToast(ctx, game, t);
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

  // An empty, recessed seed slot with a small padlock: sprouts that this stage does not offer yet.
  Hud.prototype._drawEmptySlot = function (ctx, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(40,20,6,0.42)';
    rr(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(255,225,180,0.28)';
    rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 10);
    ctx.stroke();
    ctx.setLineDash([]);
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2 - 4;
    ctx.strokeStyle = 'rgba(255,225,180,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - 6, 7, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,225,180,0.45)';
    rr(ctx, cx - 11, cy - 6, 22, 17, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(40,20,6,0.6)';
    ctx.beginPath();
    ctx.arc(cx, cy + 1, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '800 11px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,225,180,0.55)';
    ctx.fillText('Locked', cx, r.y + r.h - 16);
    ctx.restore();
  };

  Hud.prototype._drawCards = function (ctx, game, t) {
    var C = cfg();
    var order = cardOrder(game);
    var cards = game.cards || {};
    var dew = num(game.dew, 0);
    var sel = game.selected;
    var hov = this.pointer ? this.hitTest(this.pointer.x, this.pointer.y) : null;
    var slots = Math.max(order.length, (C.CARD_ORDER || []).length);
    for (var s = order.length; s < Math.min(slots, 6); s++) this._drawEmptySlot(ctx, this._cardRect(s));
    for (var i = 0; i < order.length && i < 9; i++) {
      var id = order[i];
      var def = defStats(game, id) || { name: id, cost: 0 };
      var tier = tierOf(game, id);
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
      var plantFirst = id === 'dewbloom' && game.state === 'PLAYING' && ready && !(game.stats && game.stats.planted > 0);
      if (selected) {
        ctx.shadowColor = 'rgba(255,224,90,0.95)';
        ctx.shadowBlur = 20;
      } else if (plantFirst) {
        var glowA = 0.55 + 0.4 * Math.sin(t * 6);
        ctx.shadowColor = 'rgba(255,216,90,' + glowA.toFixed(3) + ')';
        ctx.shadowBlur = 16;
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
      // upgrade tier: small gold pips in the art window's top-right corner
      if (tier > 0) {
        for (var p = 0; p < tier; p++) {
          var px = ax + aw - 8 - p * 10, py = ay + 8;
          ctx.fillStyle = '#ffd85a';
          ctx.strokeStyle = '#7a4a1f';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (var k = 0; k < 10; k++) {
            var ang = -Math.PI / 2 + (k * Math.PI) / 5, rad = k % 2 ? 2.2 : 5;
            ctx.lineTo(px + Math.cos(ang) * rad, py + Math.sin(ang) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      // name
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitText(ctx, def.name || id, w - 10, 12, '800');
      ctx.fillStyle = '#3b2412';
      ctx.fillText(def.name || id, x + w / 2, y + 65);
      // cost pill
      var cw = Math.min(52, w - 8), ch = 16, cx0 = x + w / 2 - cw / 2, cy0 = y + h - ch - 4;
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

    // Speed toggle (1x / 2x), key X
    var S = L.speed, spd = 1;
    try { spd = BB.app && BB.app.getSpeed ? BB.app.getSpeed() : 1; } catch (e) { spd = 1; }
    var fast = spd > 1;
    this._iconButton(ctx, S, !!(p && inRect(p.x, p.y, S)), false);
    ctx.save();
    var scx = S.x + S.w / 2, scy = S.y + S.h / 2;
    ctx.fillStyle = fast ? '#c4560f' : '#4a2810';
    for (var tri = 0; tri < 2; tri++) {
      var ox = scx - 9 + tri * 9;
      ctx.beginPath(); ctx.moveTo(ox, scy - 8); ctx.lineTo(ox + 9, scy - 1); ctx.lineTo(ox, scy + 6); ctx.closePath();
      ctx.globalAlpha = fast || tri === 0 ? 1 : 0.35;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = '900 10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fast ? spd + 'x' : '1x', scx, scy + 13);
    ctx.restore();
  };

  // Stage chip text for the wave panel, or '' in the classic level (keeps the original look there).
  Hud.prototype._chipText = function (game) {
    var r = rulesOf(game);
    if (!r || !r.mode || r.mode === 'classic') return '';
    var wave = game.wave || {};
    if (r.mode === 'endless') return 'Endless \u00b7 Wave ' + Math.max(1, num(wave.index, 0));
    if (r.mode === 'special') return (r.stageName || 'Special stage');
    var n = num(r.level, 0);
    return (n ? 'Stage ' + n + ' \u00b7 ' : '') + (r.stageName || 'Stage');
  };

  Hud.prototype._drawChip = function (ctx, text, x, y, maxW, kind) {
    ctx.save();
    ctx.font = '900 13px ' + FONT;
    fitText(ctx, text, maxW - 22, 13, '900');
    var w = Math.min(maxW, ctx.measureText(text).width + 22), h = 22;
    var col = kind === 'special' ? ['#d9c2ff', '#8e63d2', '#3a1d6e'] : kind === 'endless' ? ['#bff0ff', '#4fb7e6', '#174a66']
      : kind === 'boss' ? ['#ffd0b0', '#e3573f', '#6e1410'] : ['#e3f7c8', '#8fd65e', '#23561c'];
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, col[0]);
    g.addColorStop(1, col[1]);
    ctx.fillStyle = g;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = col[2];
    ctx.stroke();
    ctx.fillStyle = col[2];
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 11, y + h / 2 + 1);
    ctx.restore();
    return w;
  };

  Hud.prototype._drawWave = function (ctx, game, t) {
    var W = L.wave, B = L.bar;
    var wave = game.wave || {};
    var r = rulesOf(game);
    if (isEndless(game)) { this._drawWaveEndless(ctx, game, t); return; }
    var rw = r && Array.isArray(r.waves) ? r.waves.length : 0;
    var total = Math.max(1, num(wave.total, rw || (cfg().WAVES || []).length || 1));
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
    else if (wave.isFinal) label = r && r.boss ? 'Boss wave!' : 'Final swarm!';
    else if (index <= 0) label = 'Gloomlings approaching...';
    else label = 'Wave ' + Math.min(total, index) + ' of ' + total;
    var chip = this._chipText(game);
    ctx.textBaseline = 'middle';
    if (chip) {
      var cw = this._drawChip(ctx, chip, W.x + 16, W.y + 15, 210, r.mode === 'special' ? 'special' : (r.boss ? 'boss' : 'stage'));
      ctx.textAlign = 'right';
      var lx = W.x + W.w - 20, maxW = W.w - 36 - cw - 14;
      fitText(ctx, label, maxW, 18, '900');
      strokeText(ctx, label, lx, W.y + 27, '#fff4d6', '#4a2810', 4);
    } else {
      ctx.textAlign = 'left';
      ctx.font = '900 19px ' + FONT;
      strokeText(ctx, label, W.x + 22, W.y + 27, '#fff4d6', '#4a2810', 4);
      ctx.textAlign = 'right';
      ctx.font = '800 14px ' + FONT;
      strokeText(ctx, Math.round(prog * 100) + '%', W.x + W.w - 22, W.y + 27, '#f6e2b0', '#4a2810', 3);
    }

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

  function drawClock(ctx, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = '#fff4d6';
    ctx.strokeStyle = '#4a2810';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - r * 0.62);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * 0.45, cy + r * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  // Endless: "Wave N" and the elapsed survival time instead of a progress bar.
  Hud.prototype._drawWaveEndless = function (ctx, game, t) {
    var W = L.wave, B = L.bar;
    var wave = game.wave || {};
    var n = Math.max(0, num(wave.index, 0));
    var time = num(game.time, num(game.stats && game.stats.time, 0));
    this._drawPlank(ctx, W.x, W.y, W.w, W.h, 16);
    ctx.save();
    this._drawChip(ctx, 'Endless Survival', W.x + 16, W.y + 15, 190, 'endless');
    // best run so far (from Meta, read-only)
    var best = null;
    var list = mcall('endlessBest');
    if (Array.isArray(list) && list.length) best = list[0];
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = '800 14px ' + FONT;
    strokeText(ctx, best ? 'Best: ' + num(best.waves, 0) + ' waves' : 'No best yet', W.x + W.w - 20, W.y + 27, '#f6e2b0', '#4a2810', 3);
    // recessed strip with wave + time
    ctx.fillStyle = '#3a200c';
    rr(ctx, B.x - 3, B.y - 9, B.w + 6, B.h + 14, 12);
    ctx.fill();
    ctx.fillStyle = '#5a3a1e';
    rr(ctx, B.x, B.y - 6, B.w, B.h + 8, 10);
    ctx.fill();
    var cy = B.y + B.h / 2 - 2;
    var flag = wave.flagWarnT > 0 || (n > 0 && wave.isFinal);
    drawGloomHead(ctx, B.x + 18, cy + Math.sin(t * 5) * 1.5, 11);
    ctx.textAlign = 'left';
    ctx.font = '900 20px ' + FONT;
    strokeText(ctx, n > 0 ? 'Wave ' + n : 'Get ready...', B.x + 38, cy + 1, flag ? '#ffd85a' : '#fff4d6', '#2e1a08', 4);
    ctx.textAlign = 'right';
    ctx.font = '900 20px ' + FONT;
    var ts = fmtTime(time);
    strokeText(ctx, ts, B.x + B.w - 12, cy + 1, '#bff0ff', '#2e1a08', 4);
    var tw = ctx.measureText(ts).width;
    drawClock(ctx, B.x + B.w - 24 - tw, cy, 8);
    ctx.restore();
  };

  // The living bosses (stats.boss / e.boss): fighting ones first, then the one nearest the house. At most 2 bars.
  function findBosses(game) {
    var list = game && Array.isArray(game.enemies) ? game.enemies : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || e.dead) continue;
      if (!(e.boss || (e.stats && e.stats.boss))) continue;
      out.push(e);
    }
    out.sort(function (a, b) {
      var da = a.state === 'DYING' ? 1 : 0, db = b.state === 'DYING' ? 1 : 0;
      return da - db || num(a.x, 0) - num(b.x, 0);
    });
    return out.slice(0, 2);
  }
  function findBoss(game) { return findBosses(game)[0] || null; }

  var BOSS_BAR_STEP = 52; // vertical spacing between stacked boss bars

  // One health bar per living boss (two in twin-boss waves), stacked under the HUD band.
  Hud.prototype._drawBoss = function (ctx, game, t) {
    if (game.state !== 'PLAYING' && game.state !== 'PAUSED') return;
    var list = findBosses(game);
    var intro = this._bossIntro || (this._bossIntro = {});
    if (!list.length) { this.bossSeen = null; this._bossIntro = {}; return; }
    this.bossSeen = list[0];
    for (var k = 0; k < list.length; k++) {
      var id = list[k].id;
      if (intro[id] == null) intro[id] = t;
      this._drawBossBar(ctx, game, t, list[k], intro[id], k * BOSS_BAR_STEP);
    }
  };

  Hud.prototype._drawBossBar = function (ctx, game, t, e, introT, yOff) {
    var r = rulesOf(game);
    var st = (e.stats) || (r && r.enemies && r.enemies[e.type]) || (cfg().ENEMIES || {})[e.type] || {};
    var name = st.name || enemyName(e.type) || 'Boss';
    var phases = Array.isArray(st.phases) ? st.phases : [1];
    var dying = e.state === 'DYING';
    var hp = dying ? 0 : Math.max(0, num(e.hp, 0)), maxHp = Math.max(1, num(e.maxHp, num(st.hp, 1)));
    var frac = clamp(hp / maxHp, 0, 1);
    var armor = e.armor && e.armor.hp > 0 ? e.armor : null;
    var aMax = Math.max(1, num(armor && armor.maxHp, num(st.armor && st.armor.hp, 1)));
    var aFrac = armor ? clamp(num(armor.hp, 0) / aMax, 0, 1) : 0;
    var phase = num(e.phase, 1);
    var enraged = !!e.enraged;
    var elite = !!(st.elite || e.type === 'eliteMonarch');
    var intro = clamp((t - introT) / 0.45, 0, 1);
    var ease = BB.util && BB.util.easeOutBack ? BB.util.easeOutBack(intro) : intro;

    var w = 600, h = 46, x = 670 - w / 2, y = 124 + (yOff || 0) - (1 - ease) * 40;
    ctx.save();
    ctx.globalAlpha = dying ? clamp(1 - num(e.dyingT, 0) / 1.6, 0, 1) : clamp(intro * 1.5, 0, 1);
    // panel
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, x + 2, y + 4, w, h, 14);
    ctx.fill();
    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, enraged ? '#5a1620' : '#3b2150');
    bg.addColorStop(1, enraged ? '#2e0a10' : '#1f1030');
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = enraged ? 'rgba(255,' + Math.round(110 + 60 * Math.sin(t * 8)) + ',80,1)' : '#c9a04a';
    ctx.stroke();
    // crown emblem
    var ex = x + 26, ey = y + h / 2;
    ctx.fillStyle = elite ? '#7a4ac4' : '#6e3f19';
    ctx.beginPath();
    ctx.arc(ex, ey, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffd85a';
    ctx.stroke();
    var crownImg = getImg('icon-boss') || getImg('armor-crown');
    if (crownImg) drawFit(ctx, crownImg, ex - 13, ey - 12, 26, 24);
    else {
      ctx.fillStyle = '#ffd85a';
      ctx.beginPath();
      ctx.moveTo(ex - 11, ey + 7);
      ctx.lineTo(ex - 12, ey - 6);
      ctx.lineTo(ex - 5, ey);
      ctx.lineTo(ex, ey - 10);
      ctx.lineTo(ex + 5, ey);
      ctx.lineTo(ex + 12, ey - 6);
      ctx.lineTo(ex + 11, ey + 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#7a4a1f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // name + state
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    fitText(ctx, name, 128, 16, '900');
    strokeText(ctx, name, x + 50, y + 16, '#fff4d6', '#1a0a20', 4);
    var sub = dying ? 'Defeated!' : enraged ? 'ENRAGED' : armor ? 'Crowned: no slow' : (phases.length > 1 ? 'Phase ' + phase : 'Crown broken');
    fitText(ctx, sub, 128, 11, '800');
    ctx.fillStyle = enraged ? '#ff9a7a' : armor ? '#ffd85a' : '#cfe8ff';
    ctx.fillText(sub, x + 50, y + 33);
    // bars
    var bx = x + 186, bw = w - 186 - (phases.length > 1 ? 96 : 18);
    // crown (armor) bar
    ctx.fillStyle = '#140a18';
    rr(ctx, bx - 2, y + 7, bw + 4, 10, 5);
    ctx.fill();
    if (aFrac > 0) {
      var ag = ctx.createLinearGradient(0, y + 8, 0, y + 16);
      ag.addColorStop(0, '#fff09a');
      ag.addColorStop(1, '#d99a2a');
      ctx.fillStyle = ag;
      rr(ctx, bx, y + 9, Math.max(6, bw * aFrac), 6, 3);
      ctx.fill();
    }
    // body bar
    var by = y + 21, bh = 17;
    ctx.fillStyle = '#140a18';
    rr(ctx, bx - 2, by - 2, bw + 4, bh + 4, (bh + 4) / 2);
    ctx.fill();
    ctx.fillStyle = '#3a2440';
    rr(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    if (frac > 0) {
      var hg = ctx.createLinearGradient(0, by, 0, by + bh);
      if (enraged) { hg.addColorStop(0, '#ffb08a'); hg.addColorStop(0.5, '#e3573f'); hg.addColorStop(1, '#8a1e14'); }
      else { hg.addColorStop(0, '#e2c4ff'); hg.addColorStop(0.5, '#a06ae0'); hg.addColorStop(1, '#5b3a8f'); }
      ctx.fillStyle = hg;
      rr(ctx, bx, by, Math.max(bh, bw * frac), bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      rr(ctx, bx + 6, by + 3, Math.max(0, bw * frac - 12), 4, 2);
      ctx.fill();
    }
    // phase notches on the body bar
    for (var i = 1; i < phases.length; i++) {
      var nx = bx + bw * clamp(num(phases[i], 0), 0, 1);
      ctx.strokeStyle = '#fff4d6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nx, by - 3);
      ctx.lineTo(nx, by + bh + 3);
      ctx.stroke();
    }
    ctx.font = '900 11px ' + FONT;
    ctx.textAlign = 'center';
    strokeText(ctx, fmtInt(hp) + ' / ' + fmtInt(maxHp), bx + bw / 2, by + bh / 2 + 1, '#ffffff', 'rgba(20,8,24,0.9)', 3);
    // phase pips
    if (phases.length > 1) {
      var labels = ['I', 'II', 'III', 'IV'];
      for (var p = 0; p < phases.length && p < 4; p++) {
        var pxc = x + w - 76 + p * 26, pyc = y + h / 2;
        var on = p + 1 <= phase, cur = p + 1 === phase;
        ctx.beginPath();
        ctx.arc(pxc, pyc, cur ? 11 : 9, 0, Math.PI * 2);
        ctx.fillStyle = on ? (p === 2 ? '#e3573f' : '#ffd85a') : '#2a1830';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = on ? '#fff4d6' : '#6a5070';
        ctx.stroke();
        ctx.font = '900 ' + (p === 2 ? 9 : 10) + 'px ' + FONT;
        ctx.fillStyle = on ? '#3b1208' : '#8a7090';
        ctx.fillText(labels[p], pxc, pyc + 1);
      }
    }
    ctx.restore();
  };

  // A red cross on the tile that refused a plant ('blocked' / 'closed').
  Hud.prototype._drawDenyTile = function (ctx, game, t) {
    var d = this.denyTile;
    if (!d) return;
    var e = t - d.t;
    if (e > 0.7) { this.denyTile = null; return; }
    var C = cfg();
    var x = num(C.LAWN_X, 220) + d.col * num(C.TILE_W, 100), y = num(C.LAWN_Y, 130) + d.row * num(C.TILE_H, 114);
    var w = num(C.TILE_W, 100), h = num(C.TILE_H, 114);
    var a = 1 - e / 0.7, sx = Math.sin(e * 60) * 4 * a;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(227,87,63,0.28)';
    rr(ctx, x + 4 + sx, y + 4, w - 8, h - 8, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e3573f';
    ctx.stroke();
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fff4d6';
    var cx = x + w / 2 + sx, cy = y + h / 2, s = 18;
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s);
    ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s);
    ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#c43d2a';
    ctx.stroke();
    ctx.restore();
  };

  // Short message pill near the top of the lawn (denials, boss phases).
  Hud.prototype._drawToast = function (ctx, game, t) {
    var T = this.toast;
    if (!T) return;
    var e = t - T.t, life = 1.6;
    if (e > life || game.state !== 'PLAYING') { if (e > life) this.toast = null; return; }
    var a = Math.min(clamp(e / 0.12, 0, 1), clamp((life - e) / 0.35, 0, 1));
    var y = (findBoss(game) ? 132 + findBosses(game).length * BOSS_BAR_STEP : 140) - (1 - clamp(e / 0.2, 0, 1)) * 10;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 18px ' + FONT;
    var w = ctx.measureText(T.text).width + 44, h = 36, x = 670 - w / 2;
    var col = T.kind === 'good' ? ['#e3f7c8', '#6cc24a', '#23561c'] : T.kind === 'boss' ? ['#ffd0b0', '#e3573f', '#6e1410']
      : ['#fff4d6', '#f0c9a0', '#c43d2a'];
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, x + 2, y + 4, w, h, h / 2);
    ctx.fill();
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, col[0]);
    g.addColorStop(1, col[1]);
    ctx.fillStyle = g;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = col[2];
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = T.kind === 'deny' ? '#7d2215' : '#2a1008';
    ctx.fillText(T.text, 670, y + h / 2 + 1);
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
    var final = !isEndless(game) && (this.warnFinal || !!wave.isFinal);
    var rb = rulesOf(game);
    var text = final ? (rb && rb.boss ? 'The boss approaches!' : 'Final swarm!') : 'A big swarm is coming!';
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
      var def = defStats(game, hit.id) || {};
      var idx = cardOrder(game).indexOf(hit.id);
      var card = (game.cards || {})[hit.id] || {};
      var cost = num(card.cost, num(def.cost, 0));
      var tier = tierOf(game, hit.id);
      title = (def.name || hit.id) + (tier > 0 ? '  \u2605 Tier ' + tier : '') + '   [' + (idx + 1) + ']';
      body = def.blurb || ((C.DEFENDERS || {})[hit.id] || {}).blurb || '';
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

  // ---------------------------------------------------------------- DOM overlay: small original inline icons
  var SVG = {
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
      '<rect x="4.5" y="10.5" width="15" height="11" rx="3" fill="currentColor"/><circle cx="12" cy="15.6" r="1.8" fill="#fff4d6"/><path d="M12 16v2.4" stroke="#fff4d6" stroke-width="1.6" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 17.5L2.5 7.5l5.5 4.5L12 4.5l4 7.5 5.5-4.5-1 10z" fill="currentColor" stroke="#7a4a1f" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<rect x="3.5" y="17.6" width="17" height="3.2" rx="1.2" fill="currentColor" stroke="#7a4a1f" stroke-width="1.2"/><circle cx="12" cy="13.6" r="1.6" fill="#c43d2a"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 7v5l3.4 2.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    infinity: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8.5c-2 0-3.5 1.6-3.5 3.5S5 15.5 7 15.5c3.5 0 6.5-7 10-7 2 0 3.5 1.6 3.5 3.5S19 15.5 17 15.5c-3.5 0-6.5-7-10-7z" fill="none" stroke="currentColor" stroke-width="2.8"/></svg>',
    task: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="4" width="15" height="18" rx="3" fill="currentColor"/><rect x="8.5" y="2" width="7" height="4.4" rx="1.6" fill="#7a4a1f"/>' +
      '<path d="M8 12.2l2.2 2.2 4.6-4.8M8 18h8" stroke="#fff4d6" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    upgrade: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l7.5 8.4h-4.6V21H9.1v-9.8H4.5z" fill="currentColor" stroke="rgba(0,0,0,0.35)" stroke-width="1.2" stroke-linejoin="round"/></svg>',
    flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21.5V3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M7 4c4-2 7 2 12 0v9c-5 2-8-2-12 0z" fill="currentColor"/></svg>',
    sprout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21v-9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M12 12.5C12 7.5 8.5 5 3.8 5c0 4.4 3.2 7.5 8.2 7.5zM12 10.5c0-4.2 3-6.6 8.2-6.6 0 4.2-3.1 6.6-8.2 6.6z" fill="currentColor"/><path d="M5 21h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity="0.6"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" fill="currentColor" stroke="rgba(0,0,0,0.3)" stroke-width="1" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>',
    refund: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M3.5 3.5v5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="currentColor"/><path d="M9.2 9.4a2.9 2.9 0 1 1 4 2.7c-.8.4-1.2 1-1.2 1.9v.4" fill="none" stroke="#fff4d6" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.5" fill="#fff4d6"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11.5L12 4l8.5 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 10.5V20h4.5v-5h3v5H18v-9.5" fill="currentColor"/></svg>',
    replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M20.5 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    gift: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="9" width="17" height="4" rx="1" fill="currentColor"/><rect x="5" y="13" width="14" height="8" rx="1.2" fill="currentColor" opacity="0.85"/><path d="M12 9v12" stroke="#fff4d6" stroke-width="2"/><path d="M12 9c-1.5-4-6-4.5-6-2s4 2 6 2zm0 0c1.5-4 6-4.5 6-2s-4 2-6 2z" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 2.5h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9-2.6-.5v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8z" fill="currentColor"/><circle cx="12" cy="12" r="3.6" fill="#fff4d6"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5C6 4 9 4 12 6c3-2 6-2 9-.5V19c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5z" fill="currentColor"/><path d="M12 6v13.5" stroke="#fff4d6" stroke-width="1.8"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="currentColor"/><g stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></g></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5.5" r="3" fill="currentColor"/><circle cx="6" cy="12" r="3" fill="currentColor"/><circle cx="18" cy="18.5" r="3" fill="currentColor"/><path d="M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9" stroke="currentColor" stroke-width="2.2"/></svg>'
  };
  function ico(name, cls) { return '<span class="i' + (cls ? ' ' + cls : '') + '">' + (SVG[name] || '') + '</span>'; }
  function imgTag(key, cls, fb, title) {
    return '<img class="' + (cls || '') + '" alt="' + esc(title || '') + '"' + (title ? ' title="' + esc(title) + '"' : '') +
      ' draggable="false" src="' + esc(assetSrc(key)) + '"' + (fb ? ' data-fb="' + esc(fb) + '"' : '') + '>';
  }
  function coinIco(cls) { return '<span class="coin-ico' + (cls ? ' ' + cls : '') + '">' + imgTag('coin', '', 'coin') + '</span>'; }
  function defIco(id, cls, title) { return '<span class="def-ico' + (cls ? ' ' + cls : '') + '">' + imgTag('def-' + id, '', 'def', title || defName(id)) + '</span>'; }
  function foeIco(id, cls) {
    var art = ENEMY_ART[id] || { body: 'en-gloomling' };
    return '<span class="foe-ico' + (art.elite ? ' is-elite' : '') + (cls ? ' ' + cls : '') + '" title="' + esc(enemyName(id)) + '">' +
      imgTag(art.body, '', 'foe', enemyName(id)) + (art.armor ? imgTag(art.armor, 'f-armor', 'hide') : '') + '</span>';
  }
  function onImgError() {
    var fb = this.getAttribute('data-fb') || '';
    var p = this.parentNode;
    this.style.display = 'none';
    if (fb !== 'hide' && p && p.classList) p.classList.add('missing');
  }
  function wireImgs(root) {
    if (!root || !root.querySelectorAll) return;
    var imgs = root.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      if (imgs[i]._bbw) continue;
      imgs[i]._bbw = true;
      imgs[i].draggable = false;
      imgs[i].addEventListener('error', onImgError);
    }
  }
  function pct(a, b) { return Math.round(clamp(num(a, 0) / Math.max(1e-9, num(b, 1)), 0, 1) * 1000) / 10; }
  function nowMs() { return Date.now(); }
  function untilMidnight() {
    var d = new Date(), m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
    var s = Math.max(0, Math.floor((m - d) / 1000)), h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60);
    return h > 0 ? h + 'h ' + mm + 'm' : mm + 'm';
  }
  function prog() { return BB.PROG || {}; }
  // Which campaign stage grants a sprout (for "unlocks after ..." hints), or null for starters.
  function unlockStageFor(defId) {
    var c = prog().CAMPAIGN || [];
    for (var i = 0; i < c.length; i++) if (c[i].unlocks === defId) return { index: i, stage: c[i] };
    return null;
  }

  // Upgrade stat deltas (current tier -> next tier) as short readable strings.
  function statLine(key, a, b) {
    function s(v) { return (Math.round(v * 100) / 100) + 's'; }
    switch (key) {
      case 'produceValue': return 'Dew per drop ' + a + ' \u2192 ' + b;
      case 'produceInterval': return 'Drops every ' + s(a) + ' \u2192 ' + s(b);
      case 'fireInterval': return 'Fires every ' + s(a) + ' \u2192 ' + s(b);
      case 'hp': return 'HP ' + fmtInt(a) + ' \u2192 ' + fmtInt(b);
      case 'damage': return 'Blast ' + fmtInt(a) + ' \u2192 ' + fmtInt(b);
      case 'radiusTilesX': return 'Blast width ' + Math.round(a * 2) + ' \u2192 ' + Math.round(b * 2) + ' tiles';
      case 'cooldown': return 'Regrows in ' + s(a) + ' \u2192 ' + s(b);
      case 'slowMult': return 'Foes slowed to ' + Math.round(a * 100) + '% \u2192 ' + Math.round(b * 100) + '%';
      case 'slowDuration': return 'Chill lasts ' + s(a) + ' \u2192 ' + s(b);
      case 'burstCount': return 'Seeds per volley ' + a + ' \u2192 ' + b;
      default: return null;
    }
  }
  function upgradeDeltas(id, tier) {
    var U = (prog().UPGRADES || {})[id];
    var base = (cfg().DEFENDERS || {})[id] || {};
    if (!U || !Array.isArray(U.tiers) || tier >= U.tiers.length) return [];
    var C = cfg();
    function val(t, k) {
      var o = t > 0 ? U.tiers[t - 1] || {} : {};
      if (o[k] != null) return o[k];
      if (base[k] != null) return base[k];
      if (k === 'slowMult') return num(C.SLOW_MOVE_MULT, 0.5);
      if (k === 'slowDuration') return num(C.SLOW_DURATION, 8);
      return null;
    }
    var next = U.tiers[tier] || {}, out = [];
    var keys = Object.keys(next);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === 'phaseDurationMax') continue;
      if (k === 'phaseDurationMin') {
        var a0 = val(tier, 'phaseDurationMin'), a1 = val(tier, 'phaseDurationMax');
        var b0 = val(tier + 1, 'phaseDurationMin'), b1 = val(tier + 1, 'phaseDurationMax');
        if (a0 !== b0 || a1 !== b1) out.push('Phase-out ' + a0 + '\u2013' + a1 + 's \u2192 ' + b0 + '\u2013' + b1 + 's');
        continue;
      }
      var a = val(tier, k), b = val(tier + 1, k);
      if (a == null || b == null || a === b) continue;
      var line = statLine(k, a, b);
      if (line) out.push(line);
    }
    return out;
  }
  function spentCoins() {
    var ids = cfg().CARD_ORDER || [];
    var sum = 0;
    for (var i = 0; i < ids.length; i++) {
      var info = mcall('upgradeInfo', ids[i]);
      if (!info) continue;
      var costs = info.costs || prog().UPGRADE_COSTS || [];
      for (var k = 0; k < num(info.tier, 0) && k < costs.length; k++) sum += num(costs[k], 0);
    }
    return sum;
  }

  // ---------------------------------------------------------------- DOM overlay: build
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
    var starters = ((prog().CAMPAIGN || [])[0] || {}).sprouts || [];

    function icon(key, armorKey) {
      return '<span class="r-icon"><img alt="" src="' + esc(assetSrc(key)) + '">' +
        (armorKey ? '<img class="r-armor" alt="" src="' + esc(assetSrc(armorKey)) + '">' : '') + '</span>';
    }
    var defHtml = order.map(function (id) {
      var d = defs[id] || {};
      var u = unlockStageFor(id);
      var tag = BB.PROG ? (u ? '<span class="r-tag">Clear Stage ' + (u.index + 1) + '</span>' : (starters.indexOf(id) >= 0 ? '<span class="r-tag r-start">Starter</span>' : '')) : '';
      return '<div class="r-item">' + icon('def-' + id) + '<div class="r-text"><div class="r-name">' + esc(d.name || id) +
        '<span class="r-cost">' + esc(d.cost) + ' dew</span>' + tag + '</div><div class="r-blurb">' + esc(d.blurb || '') + '</div></div></div>';
    }).join('');
    var foeHtml = Object.keys(enemies).map(function (id) {
      var e = enemies[id] || {};
      var art = ENEMY_ART[id] || { body: 'en-gloomling' };
      return '<div class="r-item' + (e.boss ? ' is-boss' : '') + (art.elite ? ' is-elite' : '') + '">' + icon(art.body, art.armor) + '<div class="r-text"><div class="r-name">' + esc(e.name || id) +
        (e.boss ? '<span class="r-tag r-boss">Boss</span>' : '') + '</div><div class="r-blurb">' + esc(ENEMY_BLURBS[id] || '') + '</div></div></div>';
    }).join('');
    var heroSprites = ['def-dewbloom', 'def-pipPod', 'def-stonecap', 'def-frostThistle', 'def-twinPod'].map(function (k) {
      return '<img alt="" src="' + esc(assetSrc(k)) + '">';
    }).join('');
    var heroFoes = ['en-gloomling', 'en-banner'].map(function (k) {
      return '<img class="foe" alt="" src="' + esc(assetSrc(k)) + '">';
    }).join('');
    var tabs = [['stages', 'flag', 'Stages'], ['upgrades', 'upgrade', 'Upgrades'], ['tasks', 'task', 'Tasks'], ['garden', 'sprout', 'Coin Garden']];
    var tabHtml = tabs.map(function (t) {
      return '<button class="tab" role="tab" data-act="tab" data-id="' + t[0] + '" aria-selected="false">' + ico(t[1], 'tab-i i-' + t[0]) +
        '<span class="tab-l">' + t[2] + '</span><span class="tab-badge" data-badge="' + t[0] + '" hidden></span></button>';
    }).join('');

    var html =
      '<div class="ov-scale">' +
      // MENU
      '<section class="ov-screen" data-screen="MENU" aria-label="Title screen"><div class="ov-backdrop"></div>' +
        // progression hub (needs BB.Meta)
        '<div class="hub" data-part="hub" hidden>' +
          '<header class="hub-top">' +
            '<div class="hub-chip chip-coins" data-part="coins" title="Coins: earned from stages, bosses, tasks and the Coin Garden. Spent on upgrades.">' +
              coinIco('lg') + '<b data-part="coinNum">0</b><span class="k">coins</span></div>' +
            '<div class="hub-chip chip-prog" data-part="prog"></div>' +
            '<div class="hub-spacer"></div>' +
            '<button class="btn btn-wood btn-small" data-act="howto">' + ico('help', 'ico') + 'How to play</button>' +
            '<button class="btn btn-wood btn-small" data-act="almanac">' + ico('book', 'ico') + 'Almanac</button>' +
            '<button class="btn btn-wood btn-small" data-act="settings" aria-label="Settings">' + ico('gear', 'ico') + 'Settings</button>' +
            '<button class="btn btn-dew btn-small" data-act="mute" data-mute-label="1">Sound: On</button>' +
          '</header>' +
          '<div class="panel hub-panel">' +
            '<div class="hub-head">' +
              '<div class="hub-brand">' +
                '<div class="hub-team" aria-hidden="true">' + heroSprites + '</div>' +
                '<h1 class="title">Bloom <span class="t-accent">Brigade</span></h1>' +
              '</div>' +
              '<button class="btn btn-big btn-play" data-act="play" data-primary="1">' +
                '<span class="pl-main">&#9654;&nbsp; Play</span><span class="pl-sub" data-part="playSub">Continue</span></button>' +
            '</div>' +
            '<nav class="tabs" role="tablist" data-part="tabs">' + tabHtml + '</nav>' +
            '<div class="tab-body" role="tabpanel" data-part="tabBody"></div>' +
          '</div>' +
        '</div>' +
        // classic title screen (no BB.Meta)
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
          '<div class="menu-hint">Pick a sprout with <kbd>1</kbd>&ndash;<kbd>8</kbd>, click a tile to plant it, and tap dew drops to collect them.</div>' +
        '</div>' +
        '<div class="howto" data-part="howto" hidden>' +
          '<div class="panel">' +
            '<h2>How to play</h2>' +
            '<div class="howto-grid">' +
              '<div class="howto-col">' +
                '<div class="panel-inner"><h3>Your sprouts</h3><div class="roster">' + defHtml + '</div></div>' +
                '<div class="panel-inner"><h3>Controls</h3>' +
                  '<div class="controls">' +
                    '<div><kbd>1</kbd>&ndash;<kbd>8</kbd> pick a sprout</div>' +
                    '<div>Arrows + <kbd>Enter</kbd> plant without a mouse</div>' +
                    '<div><kbd>C</kbd> collect all dew</div>' +
                    '<div><kbd>X</kbd> speed 1x / 2x</div>' +
                    '<div><kbd>S</kbd> shovel (refund)</div>' +
                    '<div><kbd>P</kbd> / <kbd>Esc</kbd> pause</div>' +
                    '<div>Click a tile to plant</div>' +
                    '<div>Right-click / <kbd>Esc</kbd> cancel</div>' +
                    '<div><kbd>M</kbd> sound on / off</div>' +
                  '</div>' +
                  '<div class="tip">Click or hover dew drops to collect. Five house guards hold the five lanes: the first ' +
                    'breach there spends that lane\u2019s guard, and a second breach in the same lane ends the run.</div>' +
                  (BB.PROG ? '<div class="tip tip-coins">' + coinIco('sm') + '<span><b>Dew</b> is only for planting during a match. <b>Coins</b> come from ' +
                    'stages, bosses, tasks and the Coin Garden, and buy upgrades that last.</span></div>' : '') +
                '</div>' +
              '</div>' +
              '<div class="panel-inner foes-col"><h3>The Gloomlings</h3><div class="roster foes">' + foeHtml + '</div></div>' +
            '</div>' +
            '<div class="btn-row">' +
              '<button class="btn btn-wood" data-act="back">&#8592;&nbsp; Back</button>' +
              '<button class="btn" data-act="play">&#9654;&nbsp; Play</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="fx-layer" data-part="fx" aria-hidden="true"></div>' +
      '</section>' +
      // PAUSED
      '<section class="ov-screen" data-screen="PAUSED" aria-label="Paused"><div class="ov-backdrop"></div><div class="ov-center">' +
        '<div class="panel pause-card"><h2>Paused</h2>' +
          '<p class="sub" data-part="sub">The Gloomlings are waiting politely.</p>' +
          '<div class="btn-col">' +
            '<button class="btn btn-big" data-act="resume" data-primary="1">&#9654;&nbsp; Resume</button>' +
            '<button class="btn btn-wood" data-act="restart">&#8635;&nbsp; Restart</button>' +
            '<button class="btn btn-wood" data-act="quit" data-part="quit">' + ico('home', 'ico') + 'Quit to menu</button>' +
            '<button class="btn btn-wood" data-act="settings">' + ico('gear', 'ico') + 'Settings</button>' +
            '<button class="btn btn-dew" data-act="mute" data-mute-label="1">Sound: On</button>' +
          '</div>' +
          '<div class="menu-hint">Press <kbd>Esc</kbd> or <kbd>P</kbd> to resume</div>' +
        '</div></div></section>' +
      // WON
      '<section class="ov-screen" data-screen="WON" aria-label="Victory"><div class="ov-backdrop"></div><div class="ov-center">' +
        '<div class="panel result" data-part="card"><h2 data-part="title">Garden saved!</h2>' +
          '<p class="sub" data-part="sub">Every Gloomling has been sent packing.</p>' +
          '<div data-part="body"></div>' +
          '<div class="btn-row" data-part="btns"></div>' +
        '</div></div></section>' +
      // LOST
      '<section class="ov-screen" data-screen="LOST" aria-label="Defeat"><div class="ov-backdrop"></div><div class="ov-center">' +
        '<div class="panel result" data-part="card"><h2 data-part="title">The Gloomlings got in!</h2>' +
          '<div data-part="body"></div>' +
          '<div class="btn-row" data-part="btns"></div>' +
        '</div></div></section>' +
      // Settings / Almanac dialog: sits above whichever screen is showing (menu or pause)
      '<div class="modal" data-part="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" hidden>' +
        '<div class="modal-backdrop" data-act="closeModal"></div><div class="panel modal-card" data-part="modalCard"></div></div>' +
      '</div>';
    ov.innerHTML = html;

    var screens = ov.querySelectorAll('.ov-screen');
    for (var i = 0; i < screens.length; i++) this.screens[screens[i].getAttribute('data-screen')] = screens[i];
    this.scaleEl = ov.querySelector('.ov-scale');

    // Broken art: hide the image and show a friendly blob instead.
    var imgs = ov.querySelectorAll('img');
    for (var j = 0; j < imgs.length; j++) {
      imgs[j].draggable = false;
      imgs[j]._bbw = true;
      imgs[j].addEventListener('error', function () {
        this.style.display = 'none';
        var p = this.parentNode;
        if (p && p.classList && (p.classList.contains('coin-ico') ||
          (p.classList.contains('r-icon') && !this.classList.contains('r-armor')))) p.classList.add('missing');
      });
    }

    ov.addEventListener('click', function (ev) {
      var el = ev.target;
      while (el && el !== ov && !(el.getAttribute && el.getAttribute('data-act'))) el = el.parentNode;
      if (!el || el === ov) return;
      if (el.disabled) return;
      self._act(el.getAttribute('data-act'), el);
    });
    ov.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    // Arrow keys move between hub tabs.
    ov.addEventListener('keydown', function (ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains('tab')) return;
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      var ids = ['stages', 'upgrades', 'tasks', 'garden'];
      var i2 = ids.indexOf(self.tab) + (ev.key === 'ArrowRight' ? 1 : -1);
      self._setTab(ids[(i2 + ids.length) % ids.length], true);
      ev.preventDefault();
    });
    // Settings sliders: apply live, save on every step.
    ov.addEventListener('input', function (ev) {
      var t = ev.target, key = t && t.getAttribute && t.getAttribute('data-set');
      if (!key) return;
      var v = Math.max(0, Math.min(100, +t.value || 0));
      try { BB.Meta.setSetting(key, v / 100); } catch (e) { /* ignore */ }
      var lab = ov.querySelector('[data-val="' + key + '"]');
      if (lab) lab.textContent = v + '%';
      if (key === 'sfxVol') sfx('select');
    });
    // Escape closes the dialog first (main.js leaves Escape alone while a dialog is open).
    ov.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && self.modal) { self.closeModal(); ev.preventDefault(); ev.stopPropagation(); }
    });
    this._refreshMuteLabels();
  };

  // ---------------------------------------------------------------- DOM overlay: actions
  Hud.prototype._focusCanvas = function () {
    try {
      var cv = window.document.getElementById('game');
      if (cv && cv.focus) cv.focus({ preventScroll: true });
    } catch (e) { /* ignore */ }
  };

  // Start a stage through BB.Meta.startOptions (null when locked). With no id: the classic level.
  Hud.prototype._startStage = function (id) {
    var g = this.game;
    if (!g || typeof g.start !== 'function') return false;
    if (id && meta()) {
      var opts = mcall('startOptions', id);
      if (!opts) { sfx('denied'); return false; }
      g.start(opts);
      return true;
    }
    if (typeof g.restart === 'function' && !rulesOf(g)) g.restart(); else g.start();
    return true;
  };

  // True while the player is typing in the save-code box (re-rendering would wipe what they typed).
  Hud.prototype._typing = function () {
    var ae = window.document.activeElement;
    return !!(ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT'));
  };

  Hud.prototype._startDaily = function () {
    var g = this.game, opts = mcall('dailyStartOptions');
    if (!g || !opts) { sfx('denied'); return false; }
    g.start(opts);
    return true;
  };

  // The id of the stage being played (null in the classic level).
  Hud.prototype._currentStageId = function () {
    var r = rulesOf(this.game);
    return r && r.mode && r.mode !== 'classic' && r.stageId ? r.stageId : null;
  };

  Hud.prototype._act = function (act, el) {
    var g = this.game;
    var id = el && el.getAttribute ? el.getAttribute('data-id') : null;
    var started = false;
    try { if (BB.Audio && BB.Audio.init) BB.Audio.init(); } catch (e) { /* ignore */ }
    try {
      if (act === 'start') { if (g && g.start) { g.start(); started = true; } }
      else if (act === 'play') {
        if (meta()) started = this._startStage(mcall('nextStageId'));
        else if (g && g.start) { g.start(); started = true; }
      }
      else if (act === 'stage') started = this._startStage(id);
      else if (act === 'restart' || act === 'replay') {
        var lr = act === 'replay' ? this._result() : null;
        var rr0 = rulesOf(g);
        if ((lr && lr.daily) || (rr0 && rr0.daily)) started = this._startDaily(); // a Daily run replays as the Daily
        else {
          var sid = (lr && lr.stageId) || this._currentStageId();
          started = this._startStage(sid || null);
        }
      }
      else if (act === 'next') {
        var res = this._result();
        started = this._startStage(res && res.nextStageId);
      }
      else if (act === 'resume') { if (g && g.resume) g.resume(); started = true; }
      else if (act === 'quit' || act === 'menu') {
        if (g && typeof g.toMenu === 'function') g.toMenu();
        this._setHowto(false, false);
      }
      else if (act === 'mute') { this.toggleMute(); }
      else if (act === 'howto') { this._setHowto(true, true); }
      else if (act === 'back') { this._setHowto(false, true); }
      else if (act === 'tab') { this._setTab(id, false); sfx('select'); }
      else if (act === 'buy') this._buy(id, el);
      else if (act === 'refund') { this.refundConfirm = true; this._renderTab(); this._focus('[data-act="refundNo"]'); }
      else if (act === 'refundNo') { this.refundConfirm = false; this._renderTab(); this._focus('[data-act="refund"]'); }
      else if (act === 'refundYes') this._refund(el);
      else if (act === 'claim') this._claim(id, el);
      else if (act === 'plot') this._plot(parseInt(id, 10), el);
      else if (act === 'settings' || act === 'almanac') this._openModal(act);
      else if (act === 'closeModal') this.closeModal();
      else if (act === 'toggleSet') this._toggleSetting(id);
      else if (act === 'copyCode') this._copyCode();
      else if (act === 'importSave') this._importSave();
      else if (act === 'resetAsk') { this.resetConfirm = true; this._renderModal(); }
      else if (act === 'resetNo') { this.resetConfirm = false; this._renderModal(); }
      else if (act === 'resetYes') this._resetSave();
      else if (act === 'daily') started = this._startDaily();
      else if (act === 'share') this._shareCard();
    } catch (e) {
      if (window.console) console.warn('[hud] overlay action failed', act, e);
    }
    this._sync(true);
    if (started) this._focusCanvas();
  };

  Hud.prototype._focus = function (sel) {
    try {
      var el = this.overlay && this.overlay.querySelector('.ov-screen.is-active ' + sel);
      if (el && el.focus) el.focus({ preventScroll: true });
    } catch (e) { /* ignore */ }
  };

  Hud.prototype._rectOf = function (el) {
    try { return el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; } catch (e) { return null; }
  };

  // Floating "+20" style label in the menu fx layer, positioned over a client rect.
  Hud.prototype._float = function (rect, html, kind) {
    var m = this.screens.MENU;
    var layer = m && m.querySelector('[data-part="fx"]');
    if (!layer || !rect || !this.scaleEl) return;
    var r0 = this.scaleEl.getBoundingClientRect();
    var k = r0.width / 1280 || 1;
    var el = window.document.createElement('div');
    el.className = 'fx-float' + (kind ? ' fx-' + kind : '');
    el.innerHTML = html;
    el.style.left = ((rect.left + rect.width / 2 - r0.left) / k) + 'px';
    el.style.top = ((rect.top - r0.top) / k) + 'px';
    layer.appendChild(el);
    wireImgs(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1300);
  };

  Hud.prototype._pulse = function (key, kind) {
    this.flash[key] = { until: nowMs() + (kind === 'shake' ? 450 : 900), kind: kind || 'pulse' };
  };
  Hud.prototype._fx = function (key) {
    var f = this.flash[key];
    if (!f) return '';
    if (nowMs() > f.until) { delete this.flash[key]; return ''; }
    return f.kind === 'shake' ? ' is-shake' : ' is-pulse';
  };

  Hud.prototype._buy = function (id, el) {
    var rect = this._rectOf(el);
    var res = mcall('buyUpgrade', id) || { ok: false, reason: 'error' };
    if (res.ok) {
      var info = mcall('upgradeInfo', id);
      sfx('purchase');
      this._pulse('upg:' + id, 'pulse');
      this._float(rect, ico('star') + ' Tier ' + (info ? info.tier : ''), 'tier');
    } else {
      sfx('denied');
      this._pulse('upg:' + id, 'shake');
    }
    this._refreshMenu();
  };

  Hud.prototype._refund = function (el) {
    var rect = this._rectOf(el);
    var res = mcall('refundAll') || { ok: false };
    this.refundConfirm = false;
    if (res.ok) {
      sfx('coin');
      this._float(rect, coinIco('sm') + ' +' + fmtInt(res.refunded), 'coin');
    } else sfx('denied');
    this._refreshMenu();
  };

  Hud.prototype._claim = function (id, el) {
    var rect = this._rectOf(el);
    var res = mcall('claimTask', id) || { ok: false };
    if (res.ok) {
      sfx('coin');
      this._pulse('task:' + id, 'pulse');
      this._float(rect, coinIco('sm') + ' +' + fmtInt(res.coins), 'coin');
    } else {
      sfx('denied');
      this._pulse('task:' + id, 'shake');
    }
    this._refreshMenu();
  };

  Hud.prototype._plot = function (i, el) {
    if (!(i >= 0)) return;
    var g = mcall('garden');
    var plot = g && g.plots ? g.plots[i] : null;
    if (!plot) return;
    var rect = this._rectOf(el && el.querySelector ? (el.querySelector('.plot-art') || el) : el);
    var res;
    if (plot.state === 'EMPTY') {
      res = mcall('plantGarden', i) || { ok: false };
      if (res.ok) { sfx('plant'); this._pulse('plot:' + i, 'pulse'); } else sfx('denied');
    } else if (plot.state === 'READY') {
      res = mcall('harvestGarden', i) || { ok: false };
      if (res.ok) {
        sfx('coin');
        this._pulse('plot:' + i, 'pulse');
        this._float(rect, coinIco('sm') + ' +' + fmtInt(res.coins), 'coin');
      } else sfx('denied');
    } else {
      this._pulse('plot:' + i, 'shake');
    }
    this._refreshMenu();
  };

  Hud.prototype._setTab = function (id, focus) {
    if (['stages', 'upgrades', 'tasks', 'garden'].indexOf(id) < 0) return;
    if (this.tab !== id) this.refundConfirm = false;
    this.tab = id;
    this._refreshMenu();
    if (focus) this._focus('.tab[data-id="' + id + '"]');
  };

  Hud.prototype._setHowto = function (open, focus) {
    this.howtoOpen = !!open;
    var m = this.screens.MENU;
    if (!m) return;
    this._showMenuParts();
    var how = m.querySelector('[data-part="howto"]');
    if (how) how.hidden = !this.howtoOpen;
    this._gardenTimerSync();
    if (focus) {
      var hub = !!meta();
      var el = m.querySelector(this.howtoOpen ? '[data-part="howto"] [data-act="play"]' :
        (hub ? '[data-part="hub"] [data-act="howto"]' : '[data-part="hero"] [data-act="howto"]'));
      if (el && el.focus) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  };

  Hud.prototype._showMenuParts = function () {
    var m = this.screens.MENU;
    if (!m) return;
    var hub = !!meta();
    var heroEl = m.querySelector('[data-part="hero"]');
    var hubEl = m.querySelector('[data-part="hub"]');
    if (heroEl) heroEl.hidden = this.howtoOpen || hub;
    if (hubEl) hubEl.hidden = this.howtoOpen || !hub;
  };

  Hud.prototype._refreshMuteLabels = function () {
    if (!this.overlay) return;
    var muted = false;
    try {
      if (BB.Audio && BB.Audio.isMuted) muted = !!BB.Audio.isMuted();
      else if (BB.Meta && BB.Meta.isMuted) muted = !!BB.Meta.isMuted();
    } catch (e) { muted = false; }
    var els = this.overlay.querySelectorAll('[data-mute-label]');
    for (var i = 0; i < els.length; i++) {
      els[i].innerHTML = (muted ? ICON_MUTED : ICON_SOUND) + (muted ? 'Sound: Off' : 'Sound: On');
      els[i].setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  };

  // ---------------------------------------------------------------- DOM overlay: state sync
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
      if (want === 'PAUSED') this._fillPaused();
      return;
    }
    for (var k in this.screens) {
      if (Object.prototype.hasOwnProperty.call(this.screens, k)) this.screens[k].classList.toggle('is-active', k === want);
    }
    var wasMenu = this.shownScreen === 'MENU';
    this.shownScreen = want;
    if (want === 'WON') this._fillWon();
    if (want === 'LOST') this._fillLost();
    if (want === 'PAUSED') this._fillPaused();
    if (want === 'MENU' && !wasMenu) { this.refundConfirm = false; this.coinShown = null; this._setHowto(false, false); this._refreshMenu(); }
    this._gardenTimerSync();
    this._refreshMuteLabels();
    if (want) {
      this.overlay.classList.remove('is-hidden');
      if (want === 'MENU' || want === 'PAUSED') {
        var primary = this.screens[want].querySelector('[data-part="hub"]:not([hidden]) [data-primary], [data-part="hero"]:not([hidden]) [data-primary], .pause-card [data-primary]');
        if (primary && primary.focus) { try { primary.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    } else {
      this.overlay.classList.add('is-hidden');
      try {
        var ae = window.document.activeElement;
        if (ae && this.overlay.contains(ae) && ae.blur) ae.blur();
      } catch (e) { /* ignore */ }
    }
  };

  Hud.prototype._onMetaChange = function () {
    this._announceAchievements();
    if (this.modal === 'settings' && !this._typing()) this._renderModal();
    if (this.shownScreen === 'MENU') this._refreshMenu();
  };

  // 1 s refresh for the Coin Garden countdowns, only while that tab is on screen.
  Hud.prototype._gardenTimerSync = function () {
    var self = this;
    var want = this.shownScreen === 'MENU' && !this.howtoOpen && this.tab === 'garden' && !!meta();
    if (want && !this._gardenTimer) {
      this._gardenTimer = setInterval(function () {
        try { self._tickGarden(); } catch (e) { /* ignore */ }
      }, 1000);
    } else if (!want && this._gardenTimer) {
      clearInterval(this._gardenTimer);
      this._gardenTimer = 0;
    }
  };

  Hud.prototype._tickGarden = function () {
    if (this.shownScreen !== 'MENU' || this.howtoOpen || this.tab !== 'garden') { this._gardenTimerSync(); return; }
    var g = mcall('garden');
    if (!g || !Array.isArray(g.plots)) return;
    var sig = g.plots.map(function (p) { return p.state; }).join(',');
    if (sig !== this._gardenSig) { this._refreshMenu(); return; }
    var body = this.screens.MENU && this.screens.MENU.querySelector('[data-part="tabBody"]');
    if (!body) return;
    for (var i = 0; i < g.plots.length; i++) {
      var p = g.plots[i];
      var t = body.querySelector('[data-plot-time="' + i + '"]');
      if (t) t.textContent = fmtTime(Math.ceil(num(p.remaining, 0))) + ' left';
      var b = body.querySelector('[data-plot-bar="' + i + '"]');
      if (b) b.style.width = pct(num(p.progress, 0), 1) + '%';
    }
  };

  // ---------------------------------------------------------------- DOM overlay: menu hub
  Hud.prototype._setCoins = function (v) {
    var self = this;
    v = Math.max(0, Math.floor(num(v, 0)));
    var m = this.screens.MENU;
    var numEl = m && m.querySelector('[data-part="coinNum"]');
    var chip = m && m.querySelector('[data-part="coins"]');
    if (!numEl) return;
    if (this.coinShown == null) {
      this.coinShown = v;
      this.coinTarget = v;
      numEl.textContent = fmtInt(v);
      return;
    }
    if (v === this.coinTarget) return;
    var from = this.coinShown, start = nowMs(), dur = Math.min(900, 320 + Math.abs(v - from) * 2);
    this.coinTarget = v;
    if (chip) {
      chip.classList.remove('is-up', 'is-down');
      void chip.offsetWidth;
      chip.classList.add(v > from ? 'is-up' : 'is-down');
    }
    var token = ++this._coinAnim;
    var raf = window.requestAnimationFrame ? function (f) { window.requestAnimationFrame(f); } : function (f) { setTimeout(f, 16); };
    function step() {
      if (token !== self._coinAnim) return;
      var k = clamp((nowMs() - start) / dur, 0, 1);
      var e = 1 - Math.pow(1 - k, 3);
      self.coinShown = Math.round(from + (v - from) * e);
      numEl.textContent = fmtInt(self.coinShown);
      if (k < 1) raf(step);
    }
    raf(step);
  };

  Hud.prototype._refreshMenu = function () {
    var m = this.screens.MENU;
    if (!m) return;
    this._showMenuParts();
    if (!meta()) return;
    try {
      this._setCoins(mcall('coins'));
      // stage progress chip: "Stage 3/6" = the stage you are on, plus a bar of cleared stages
      var pr = mcall('progress') || { cleared: 0, total: 0 };
      var pe = m.querySelector('[data-part="prog"]');
      if (pe) {
        var total = num(pr.total, 0), cleared = num(pr.cleared, 0);
        var done = total > 0 && cleared >= total;
        pe.innerHTML = ico('flag', 'ico-flag') + '<span class="k">Stage</span><b>' + fmtInt(Math.min(total, cleared + (done ? 0 : 1))) +
          '/' + fmtInt(total) + '</b><span class="mini-bar"><i style="width:' + pct(cleared, total) + '%"></i></span>' +
          '<span class="k2">' + (done ? 'All cleared!' : fmtInt(cleared) + ' cleared') + '</span>';
        pe.setAttribute('title', 'Campaign: ' + cleared + ' of ' + total + ' stages cleared');
      }
      // CTA
      var list = mcall('stageList') || [];
      var nid = mcall('nextStageId');
      var ns = null;
      for (var i = 0; i < list.length; i++) if (list[i].id === nid) ns = list[i];
      var sub = m.querySelector('[data-part="playSub"]');
      if (sub) {
        var fresh = num(pr.cleared, 0) <= 0;
        var verb = ns && ns.cleared ? 'Replay' : (fresh ? 'New game' : 'Continue');
        sub.textContent = ns ? verb + ': Stage ' + (ns.number || ns.level || '') + ' \u00b7 ' + ns.name : 'Start your garden';
      }
      // tab state + badges
      var tabs = m.querySelectorAll('.tab');
      for (var t = 0; t < tabs.length; t++) {
        var on = tabs[t].getAttribute('data-id') === this.tab;
        tabs[t].classList.toggle('is-active', on);
        tabs[t].setAttribute('aria-selected', on ? 'true' : 'false');
        tabs[t].setAttribute('tabindex', on ? '0' : '-1');
      }
      this._badges(m);
      this._renderTab();
    } catch (e) {
      if (window.console) console.warn('[hud] menu refresh failed', e);
    }
    this._gardenTimerSync();
  };

  Hud.prototype._badges = function (m) {
    function set(name, n, kind) {
      var b = m.querySelector('[data-badge="' + name + '"]');
      if (!b) return;
      b.hidden = !(n > 0);
      b.textContent = n > 0 ? String(n) : '';
      b.className = 'tab-badge' + (kind ? ' b-' + kind : '');
    }
    var tasks = mcall('tasks') || [];
    var ready = 0;
    for (var i = 0; i < tasks.length; i++) if (tasks[i].done && !tasks[i].claimed) ready++;
    set('tasks', ready, 'claim');
    var g = mcall('garden');
    var gr = 0;
    if (g && g.plots) for (var j = 0; j < g.plots.length; j++) if (g.plots[j].state === 'READY') gr++;
    set('garden', gr, 'claim');
    var coins = num(mcall('coins'), 0), buy = 0, ids = cfg().CARD_ORDER || [];
    for (var k = 0; k < ids.length; k++) {
      var info = mcall('upgradeInfo', ids[k]);
      if (info && (info.canBuy === true || (info.canBuy == null && !info.locked && info.nextCost != null && coins >= info.nextCost))) buy++;
    }
    set('upgrades', buy, 'buy');
  };

  Hud.prototype._renderTab = function () {
    var m = this.screens.MENU;
    var body = m && m.querySelector('[data-part="tabBody"]');
    if (!body || !meta()) return;
    var html = '';
    if (this.tab === 'upgrades') html = this._htmlUpgrades();
    else if (this.tab === 'tasks') html = this._htmlTasks();
    else if (this.tab === 'garden') html = this._htmlGarden();
    else html = this._htmlStages();
    // keep scroll position and keyboard focus across re-renders of the same tab
    var same = body.getAttribute('data-tab') === this.tab;
    var st = same ? body.scrollTop : 0;
    var ae = window.document.activeElement, fk = null;
    if (ae && body.contains(ae) && ae.getAttribute) fk = [ae.getAttribute('data-act'), ae.getAttribute('data-id')];
    body.innerHTML = html;
    body.setAttribute('data-tab', this.tab);
    body.className = 'tab-body tab-' + this.tab;
    body.scrollTop = st;
    wireImgs(body);
    if (fk && fk[0]) {
      var sel = '[data-act="' + fk[0] + '"]' + (fk[1] != null ? '[data-id="' + fk[1] + '"]' : '');
      var el = body.querySelector(sel);
      if (el && el.focus && !el.disabled) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  };

  function secHead(title, hint, extra) {
    return '<div class="sec-head"><h3>' + title + '</h3>' + (hint ? '<span class="hint">' + hint + '</span>' : '') +
      (extra ? '<span class="sec-extra">' + extra + '</span>' : '') + '</div>';
  }
  function badgeClass(b) {
    b = String(b || '').toLowerCase();
    if (b.indexOf('dew') >= 0 || b.indexOf('dusk') >= 0) return 'b-dusk';
    if (b.indexOf('lane') >= 0 || b.indexOf('choke') >= 0) return 'b-split';
    if (b.indexOf('boss') >= 0) return 'b-boss';
    return 'b-plain';
  }
  function stageRef(num0, name) { return (num0 ? 'Stage ' + num0 + ' \u00b7 ' : '') + (name || ''); }

  Hud.prototype._htmlStages = function () {
    var list = mcall('stageList') || [];
    var nid = mcall('nextStageId');
    var camp = [], spec = [], endless = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.kind === 'campaign') camp.push(s);
      else if (s.kind === 'special') spec.push(s);
      else if (s.kind === 'endless') endless = s;
    }
    var html = '';
    var prevSprouts = [], curArea = null, AREAS = prog().AREAS || [];
    var rl = mcall('replaysLeft');
    var replayNote = rl && isFinite(rl.cap) ? ico('replay') + 'Paid replays today: ' + rl.left + ' / ' + rl.cap : '';
    for (var c = 0; c < camp.length; c++) {
      var st = camp[c];
      var n = st.number || c + 1;
      var area = st.area || 1;
      if (area !== curArea) {
        if (curArea !== null) html += '</div>';
        var A = null;
        for (var ai = 0; ai < AREAS.length; ai++) if (AREAS[ai].id === area) A = AREAS[ai];
        html += secHead(esc(A ? A.name : 'Campaign'),
          area === 1 ? 'Clear stages in order. First clears grow a new sprout. Earn up to 3 stars per stage.' : esc(A && A.desc || ''),
          curArea === null ? replayNote : '');
        html += '<div class="stage-row' + (area > 1 ? ' area-' + area : '') + '">';
        curArea = area;
      }
      var locked = !st.unlocked;
      var isNext = st.id === nid && !st.cleared;
      var cls = 'stage-card' + (st.cleared ? ' is-cleared' : '') + (locked ? ' is-locked' : '') + (isNext ? ' is-next' : '') + (st.boss ? ' is-boss' : '');
      var sprouts = (st.sprouts || []).map(function (id) {
        var fresh = c > 0 && prevSprouts.indexOf(id) < 0;
        return defIco(id, fresh ? 'is-new' : '', defName(id) + (fresh ? ' (new in this stage)' : ''));
      }).join('');
      prevSprouts = st.sprouts || [];
      var foes = (st.newEnemies || []).filter(function (id) { return !((cfg().ENEMIES || {})[id] || {}).boss; }).slice(0, 2);
      var newRow = st.boss
        ? '<span class="sc-new sc-boss">' + ico('crown') + '<span class="nm">Boss: ' + esc(enemyName(st.boss)) + '</span></span>'
        : (foes.length ? '<span class="sc-new"><span class="k">New:</span>' + foes.map(function (id) { return foeIco(id); }).join('') +
          '<span class="nm">' + esc(enemyName(foes[0])) + '</span></span>' : '<span class="sc-new"><span class="k">Foes:</span><span class="nm">Gloomlings</span></span>');
      var reward = st.unlocks && !st.cleared
        ? '<span class="sc-reward" title="First clear unlocks ' + esc(defName(st.unlocks)) + '">' + ico('gift') + '<span>Unlocks</span>' + defIco(st.unlocks, 'sm') +
          '<span class="nm">' + esc(defName(st.unlocks)) + '</span></span>'
        : '<span class="sc-reward is-empty"></span>';
      var foot = locked ? '<span class="sc-foot f-lock">' + ico('lock') + 'Clear Stage ' + (st.requiresNumber || n - 1) + ' first</span>'
        : st.cleared ? '<span class="sc-foot f-done">' + ico('check') + 'Replay' + (st.best && st.best.time != null ? '<span class="best-t">Best ' + esc(fmtTime(st.best.time)) + '</span>' : '') + '</span>'
        : '<span class="sc-foot f-play">' + ico('play') + 'Play</span>';
      html += '<button class="' + cls + '" data-act="stage" data-id="' + esc(st.id) + '"' + (locked ? ' disabled aria-disabled="true"' : '') +
        ' title="' + esc('Stage ' + n + ': ' + st.name + (st.desc ? ' \u2014 ' + st.desc : '')) + '">' +
        '<span class="sc-top"><span class="sc-num">' + (st.cleared ? ico('check') : n) + '</span><span class="sc-name">' + esc(st.name) + '</span></span>' +
        (st.cleared ? starsHtml(st.stars, 'sc-stars') : '') +
        '<span class="sc-sprouts">' + sprouts + '</span>' + newRow + reward + foot + '</button>';
    }
    html += '</div>';
    html += secHead('Special stages', '5 waves, a boss on wave 5, twisted rules. Uses every sprout you have unlocked.');
    html += '<div class="special-row">';
    for (var p = 0; p < spec.length; p++) {
      var sp = spec[p];
      var lk = !sp.unlocked;
      var spCls = 'sp-card' + (lk ? ' is-locked' : '') + (sp.cleared ? ' is-cleared' : '') + ' ' + badgeClass(sp.badge);
      var spFoot = lk ? '<span class="sc-foot f-lock" title="Clear ' + esc(stageRef(sp.requiresNumber, sp.requiresName || 'the campaign')) + ' first">' + ico('lock') +
          (sp.requiresNumber ? 'Clear Stage ' + sp.requiresNumber + ' first' : 'Locked') + '</span>'
        : sp.cleared ? '<span class="sc-foot f-done">' + ico('check') + 'Replay<span class="best-t">Cleared \u00d7' + fmtInt(sp.clears || 1) + '</span></span>'
        : '<span class="sc-foot f-play">' + ico('play') + 'Play</span>';
      html += '<button class="' + spCls + '" data-act="stage" data-id="' + esc(sp.id) + '"' + (lk ? ' disabled aria-disabled="true"' : '') + '>' +
        '<span class="sp-top"><span class="sp-badge ' + badgeClass(sp.badge) + '">' + esc(sp.badge || 'Special') + '</span>' +
        '<span class="sp-lv">Level ' + fmtInt(sp.level) + '</span>' +
        (sp.cleared ? '<span class="sc-state s-done">' + ico('check') + '</span>' : lk ? '<span class="sc-state s-lock">' + ico('lock') + '</span>' : '') + '</span>' +
        '<span class="sp-name">' + esc(sp.name) + (sp.cleared ? starsHtml(sp.stars, 'sp-stars') : '') + '</span>' +
        '<span class="sp-desc">' + esc(sp.desc || '') + '</span>' +
        (sp.boss ? '<span class="sp-boss">' + foeIco(sp.boss, 'sm') + '<span>Wave 5 boss: <b>' + esc(enemyName(sp.boss)) + '</b></span></span>' : '') +
        spFoot + '</button>';
    }
    html += this._htmlDaily();
    // Endless card: the button plus the best runs beside it
    var best = mcall('endlessBest') || [];
    var bl = best.length ? '<ol class="best-list">' + best.slice(0, 3).map(function (b, k) {
      return '<li' + (k === 0 ? ' class="top"' : '') + '><span class="rk">' + (k + 1) + '</span><b>' + fmtInt(b.waves) + '</b>&nbsp;waves<span class="tm">' + esc(fmtTime(b.time)) + '</span></li>';
    }).join('') + '</ol>' : '<div class="best-none">No runs yet. Set the first record!</div>';
    html += '<div class="sp-card endless">' +
      '<span class="sp-top"><span class="sp-badge b-endless">' + ico('infinity') + 'Survival</span><span class="sp-lv">Always open</span></span>' +
      '<span class="sp-name">' + esc((endless && endless.name) || 'Endless Survival') + '</span>' +
      '<span class="end-row"><span class="end-best"><span class="k">Best runs</span>' + bl + '</span>' +
      '<span class="end-go"><span class="sp-desc">Beat your best run!</span>' +
      '<button class="btn btn-dew btn-small btn-endless" data-act="stage" data-id="' + esc((endless && endless.id) || 'endless') + '">' +
        ico('play', 'ico') + 'Survive</button></span></span>' +
      '</div>';
    html += '</div>';
    return html;
  };

  Hud.prototype._htmlUpgrades = function () {
    var coins = num(mcall('coins'), 0);
    var ids = cfg().CARD_ORDER || [];
    var spent = spentCoins();
    var canRefund = !!mcall('canRefund');
    var refund;
    if (this.refundConfirm && canRefund && spent > 0) {
      refund = '<span class="refund-ask">Refund ' + coinIco('sm') + '<b>' + fmtInt(spent) + '</b> and reset every tier?</span>' +
        '<button class="btn btn-small btn-red" data-act="refundYes">Yes, refund</button>' +
        '<button class="btn btn-small btn-wood" data-act="refundNo">Cancel</button>';
    } else {
      var why = spent <= 0 ? 'Nothing to refund yet' : (!canRefund ? 'Free refund used today' : '');
      refund = (why ? '<span class="why">' + esc(why) + '</span>' : '') +
        '<button class="btn btn-small btn-wood" data-act="refund"' + (why ? ' disabled title="' + esc(why) + '"' : '') + '>' +
        ico('refund', 'ico') + 'Refund all <span class="small">(free once a day)</span></button>';
    }
    var html = secHead('Upgrades', 'Tiers apply in every stage. Paid with coins only, never dew.', refund);
    html += '<div class="upg-grid">';
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var info = mcall('upgradeInfo', id) || { id: id, name: defName(id), tier: 0, maxTier: 3, nextCost: null, labels: [] };
      var tier = num(info.tier, 0), max = num(info.maxTier, 3);
      var labels = info.labels || ((prog().UPGRADES || {})[id] || {}).labels || [];
      var isMax = tier >= max || info.nextCost == null;
      var locked = !!info.locked;
      var cost = num(info.nextCost, 0);
      var short = !locked && !isMax && coins < cost;
      var cls = 'upg-card' + (locked ? ' is-locked' : '') + (isMax && !locked ? ' is-max' : '') + this._fx('upg:' + id);
      var pips = '';
      for (var p = 0; p < max; p++) pips += '<span class="pip' + (p < tier ? ' on' : '') + '"></span>';
      var now = tier > 0 ? (info.currentLabel || labels[tier - 1] || 'Tier ' + tier) : 'Base stats';
      var next = isMax ? '' : (info.nextLabel || labels[tier] || '');
      var deltas = locked || isMax ? [] : upgradeDeltas(id, tier);
      var foot;
      if (locked) {
        var us = unlockStageFor(id);
        foot = '<span class="upg-why w-lock">' + ico('lock') + 'Unlocks after ' + esc(stageRef(us ? us.index + 1 : 0, info.unlockStageName || 'a campaign stage')) + '</span>';
      } else if (isMax) {
        foot = '<span class="upg-why w-max">' + ico('star') + 'Max tier reached</span>';
      } else {
        foot = '<button class="btn btn-small btn-buy" data-act="buy" data-id="' + esc(id) + '"' + (short ? ' disabled' : '') + '>' +
          ico('upgrade', 'ico') + 'Tier ' + (tier + 1) + '<span class="cost">' + coinIco('sm') + fmtInt(cost) + '</span></button>' +
          (short ? '<span class="upg-why w-coins" title="Need ' + fmtInt(cost - coins) + ' more coins">Need ' + fmtInt(cost - coins) + '</span>' : '');
      }
      html += '<div class="' + cls + '" data-key="upg:' + esc(id) + '">' +
        '<div class="upg-art">' + defIco(id, 'xl') + '<span class="pips" title="Tier ' + tier + ' of ' + max + '">' + pips + '</span></div>' +
        '<div class="upg-main">' +
          '<div class="upg-top"><span class="upg-name">' + esc(info.name || defName(id)) + '</span><span class="upg-tier">Tier ' + tier + '/' + max + '</span></div>' +
          '<div class="upg-line" title="' + esc(now) + '"><span class="k">Now</span><span class="v">' + esc(now) + '</span></div>' +
          (next ? '<div class="upg-line l-next" title="' + esc(next) + '"><span class="k">Next</span><span class="v">' + esc(next) + '</span></div>' : '') +
          (deltas.length ? '<div class="upg-deltas">' + deltas.slice(0, 2).map(function (d) { return '<span>' + esc(d) + '</span>'; }).join('') + '</div>' : '') +
          '<div class="upg-foot">' + foot + '</div>' +
        '</div></div>';
    }
    html += '</div>';
    return html;
  };

  Hud.prototype._htmlTasks = function () {
    var tasks = mcall('tasks') || [];
    var daily = [], miles = [];
    for (var i = 0; i < tasks.length; i++) (tasks[i].kind === 'daily' ? daily : miles).push(tasks[i]);
    var self = this;
    function card(t) {
      var goal = Math.max(1, num(t.goal, 1)), progress = Math.min(goal, Math.max(0, num(t.progress, 0)));
      var state = t.claimed ? 'is-claimed' : t.done ? 'is-done' : '';
      var act = t.claimed ? '<span class="claimed">' + ico('check') + 'Claimed</span>'
        : t.done ? '<button class="btn btn-small btn-claim" data-act="claim" data-id="' + esc(t.id) + '">Claim</button>'
        : '<button class="btn btn-small btn-claim" disabled title="Not finished yet">Claim</button>';
      return '<div class="task ' + state + self._fx('task:' + t.id) + '" data-key="task:' + esc(t.id) + '">' +
        '<div class="task-top">' + ico(t.kind === 'daily' ? 'task' : 'star', 'task-i') +
          '<span class="task-title">' + esc(t.title) + '</span>' +
          '<span class="reward">' + coinIco('sm') + fmtInt(t.reward) + '</span></div>' +
        '<div class="task-desc">' + esc(t.desc) + '</div>' +
        '<div class="task-foot"><span class="task-bar"><i style="width:' + pct(progress, goal) + '%"></i><span>' + fmtInt(progress) + ' / ' + fmtInt(goal) + '</span></span>' +
          act + '</div></div>';
    }
    var html = secHead('Daily tasks', 'Progress adds up across every match today.', ico('clock') + 'Resets at midnight (in ' + untilMidnight() + ')');
    html += '<div class="task-grid">' + (daily.length ? daily.map(card).join('') : '<div class="empty-note">No daily tasks today.</div>') + '</div>';
    html += secHead('Milestones', 'One-time rewards for big achievements.');
    html += '<div class="task-grid">' + miles.map(card).join('') + '</div>';
    html += this._htmlAchievements();
    return html;
  };

  Hud.prototype._htmlGarden = function () {
    var G = prog().GARDEN || { PLOTS: 3, GROW_SECONDS: 600, HARVEST_COINS: 20 };
    var g = mcall('garden') || { plots: [] };
    var plots = Array.isArray(g.plots) ? g.plots : [];
    this._gardenSig = plots.map(function (p) { return p.state; }).join(',');
    var ready = 0;
    for (var r = 0; r < plots.length; r++) if (plots[r].state === 'READY') ready++;
    var html = secHead('Coin Garden', 'Plant a Dewbloom, come back in ' + fmtTime(G.GROW_SECONDS) + ', harvest +' + G.HARVEST_COINS + ' coins.',
      ready ? '<span class="ready-n">' + ready + ' ready to harvest!</span>' : '');
    html += '<div class="plots">';
    for (var i = 0; i < plots.length; i++) {
      var p = plots[i];
      var s = String(p.state || 'EMPTY');
      var key = s === 'READY' ? 'plot-ready' : s === 'GROWING' ? 'plot-sprout' : 'plot-empty';
      var title, sub, act, bar = pct(num(p.progress, s === 'READY' ? 1 : 0), 1);
      if (s === 'READY') {
        title = 'Ready!';
        sub = '<span class="plot-coins">' + coinIco('sm') + '+' + fmtInt(G.HARVEST_COINS) + ' coins</span>';
        act = '<span class="plot-act a-harvest">' + coinIco('sm') + 'Harvest</span>';
      } else if (s === 'GROWING') {
        title = 'Growing\u2026';
        sub = '<span class="plot-time" data-plot-time="' + i + '">' + fmtTime(Math.ceil(num(p.remaining, 0))) + ' left</span>';
        act = '<span class="plot-act a-wait">' + ico('clock') + 'Growing</span>';
      } else {
        title = 'Empty plot';
        sub = '<span class="plot-hint">Click to plant a Dewbloom</span>';
        act = '<span class="plot-act a-plant">' + ico('sprout') + 'Plant</span>';
      }
      html += '<button class="plot s-' + s.toLowerCase() + this._fx('plot:' + i) + '" data-act="plot" data-id="' + i + '"' +
        (s === 'GROWING' ? ' aria-disabled="true"' : '') + ' title="Plot ' + (i + 1) + ': ' + esc(title) + '">' +
        '<span class="plot-art">' + imgTag(key, '', 'plot') + (s === 'READY' ? '<span class="sparkle"></span>' : '') + '</span>' +
        '<span class="plot-title">' + title + '</span>' +
        '<span class="plot-sub">' + sub + '</span>' +
        '<span class="plot-bar"><i data-plot-bar="' + i + '" style="width:' + bar + '%"></i></span>' +
        act + '</button>';
    }
    html += '</div>';
    html += '<div class="garden-note">' + coinIco('sm') + '<span>Garden coins buy upgrades only; they never turn into dew in a match. ' +
      'The plots keep growing while you play or are away.</span></div>';
    return html;
  };

  // ---------------------------------------------------------------- DOM overlay: result screens
  // BB.Meta.lastResult for the match that just ended (or null). Read at show time: Meta sets it on 'matchEnd'.
  Hud.prototype._result = function () {
    var M = BB.Meta;
    var lr = M && M.lastResult;
    if (!lr || typeof lr !== 'object') return null;
    var g = this.game || {};
    if (g.runId && lr.runId && g.runId !== lr.runId) return null;
    return lr;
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

  function coinsBox(lr, title) {
    var total = Math.max(0, num(lr.coinsEarned, 0));
    var rows = (Array.isArray(lr.breakdown) ? lr.breakdown : []).map(function (b) {
      return '<li><span>' + esc(b.label) + '</span><b>+' + fmtInt(b.coins) + '</b></li>';
    }).join('');
    return '<div class="coins-box' + (total > 0 ? '' : ' is-zero') + '">' +
      '<div class="cb-head"><span class="k">' + esc(title || 'Coins earned') + '</span><span class="cb-total">' + coinIco('lg') + '+' + fmtInt(total) + '</span></div>' +
      (rows ? '<ul class="cb-list">' + rows + '</ul>' : '<div class="cb-none">No coins this time.</div>') + '</div>';
  }

  Hud.prototype._stageLabel = function (id) {
    var list = mcall('stageList') || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i].kind === 'campaign' ? stageRef(list[i].number || i + 1, list[i].name) : list[i].name;
    }
    var st = null;
    try { st = BB.Stages && BB.Stages.get ? BB.Stages.get(id) : null; } catch (e) { st = null; }
    return st && st.name ? st.name : String(id || '');
  };

  Hud.prototype._fillButtons = function (scr, btns) {
    var b = scr.querySelector('[data-part="btns"]');
    if (!b) return;
    b.innerHTML = btns.join('');
    wireImgs(b);
    var p = b.querySelector('[data-primary]');
    if (p && p.focus) { try { p.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  };

  Hud.prototype._fillWon = function () {
    var scr = this.screens.WON;
    if (!scr) return;
    var g = this.game || {};
    var s = g.stats || {};
    var time = num(s.time, num(g.time, 0));
    var lr = this._result();
    var card = scr.querySelector('[data-part="card"]');
    var titleEl = scr.querySelector('[data-part="title"]');
    var subEl = scr.querySelector('[data-part="sub"]');
    var staleStars = card && card.querySelector('.result-stars');
    if (staleStars) staleStars.parentNode.removeChild(staleStars);
    var body = scr.querySelector('[data-part="body"]');
    var hasMenu = typeof g.toMenu === 'function';
    if (!lr) {
      // classic level (or no BB.Meta): the original screen with the local best time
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
      if (card) card.className = 'panel result';
      if (titleEl) titleEl.textContent = 'Garden saved!';
      if (subEl) subEl.textContent = 'Every Gloomling has been sent packing.';
      if (body) {
        body.innerHTML = '<div class="panel-inner"><div class="stats">' + this._statsBlock() + '</div>' +
          '<div class="best">' + (best && typeof best.time === 'number'
            ? 'Best clear time: <strong>' + esc(fmtTime(best.time)) + '</strong>' + (this.wonWasNew ? '<span class="badge">New best!</span>' : '')
            : '') + '</div></div>';
      }
      this._fillButtons(scr, ['<button class="btn btn-big" data-act="restart" data-primary="1">&#8635;&nbsp; Play again</button>'].concat(
        hasMenu ? ['<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>'] : []));
      return;
    }
    if (BB.Meta && BB.Meta.takeAchievements) BB.Meta.takeAchievements(); // listed in the coins box below
    var label = this._stageLabel(lr.stageId);
    var r = rulesOf(g);
    var boss = r && r.boss;
    if (card) card.className = 'panel result result-wide';
    if (titleEl) {
      titleEl.textContent = lr.daily ? 'Daily Challenge cleared!'
        : (lr.mode === 'special' ? (lr.stageName || label) : label.split(' \u00b7 ')[0]) + ' cleared!';
      var oldStars = card && card.querySelector('.result-stars');
      if (oldStars) oldStars.parentNode.removeChild(oldStars);
      if (lr.stars && !lr.daily) {
        titleEl.insertAdjacentHTML('afterend', '<div class="result-stars">' + starsHtml(lr.stars, 'lg') +
          '<span class="rs-hint">' + (lr.stars >= 3 ? 'Perfect garden!' : lr.stars === 2 ? 'Lose no sprout for the third star' : 'Keep every house guard for a second star') +
          '</span></div>');
      }
    }
    if (subEl) subEl.textContent = boss ? 'The ' + enemyName(boss) + ' has been defeated!' :
      (lr.mode === 'special' ? 'A special stage conquered.' : (lr.stageName || label) + ' is safe. Every Gloomling was sent packing.');
    var right = '';
    if (lr.newSprout) {
      var d = (cfg().DEFENDERS || {})[lr.newSprout] || {};
      right += '<div class="new-sprout">' +
        '<div class="ns-burst">' + defIco(lr.newSprout, 'xxl') + '</div>' +
        '<div class="ns-text"><div class="ns-k">' + ico('star') + 'New sprout unlocked!</div>' +
        '<div class="ns-name">' + esc(d.name || defName(lr.newSprout)) + '</div>' +
        '<div class="ns-blurb">' + esc(d.blurb || '') + '</div>' +
        '<div class="ns-hint">Joins your seed bar from the next stage. Upgrade it in the menu.</div></div></div>';
    }
    var nu = Array.isArray(lr.newlyUnlockedStages) ? lr.newlyUnlockedStages : [];
    if (nu.length) {
      right += '<div class="new-stages"><span class="k">' + ico('flag') + 'Now open</span>' + nu.map(function (id) {
        return '<span class="ns-chip">' + esc(this._stageLabel(id)) + '</span>';
      }, this).join('') + '</div>';
    }
    if (!right) {
      right = '<div class="tip-card">' + ico('upgrade') + '<div><b>Spend your coins</b><span>Visit Upgrades in the menu to make your sprouts stronger for the next stage.</span></div></div>';
    }
    if (body) {
      body.innerHTML = '<div class="result-grid">' +
        '<div class="rg-col"><div class="stats stats-3">' + statHtml('Time', fmtTime(num(lr.time, time))) + statHtml('Popped', num(s.kills, 0)) +
          statHtml('Planted', num(s.planted, 0)) + '</div>' + coinsBox(lr) + '</div>' +
        '<div class="rg-col">' + right + '</div></div>';
      wireImgs(body);
    }
    var btns = [];
    var nextOk = !lr.daily && !!(lr.nextStageId && lr.nextStageId !== lr.stageId && meta() && mcall('isStageUnlocked', lr.nextStageId) !== false);
    if (nextOk) btns.push('<button class="btn btn-big btn-next" data-act="next" data-primary="1"><span class="pl-main">&#9654;&nbsp; Continue</span>' +
      '<span class="pl-sub">' + esc(this._stageLabel(lr.nextStageId)) + '</span></button>');
    btns.push('<button class="btn btn-wood" data-act="replay"' + (nextOk ? '' : ' data-primary="1"') + '>' + ico('replay', 'ico') + 'Replay</button>');
    if (hasMenu) btns.push('<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>');
    this._fillButtons(scr, btns);
    if (lr.newSprout || nu.length) {
      var self = this, runId = lr.runId;
      setTimeout(function () { var cur = self._result(); if (self.shownScreen === 'WON' && cur && cur.runId === runId) sfx('unlock'); }, 1100);
    }
  };

  Hud.prototype._fillLost = function () {
    var scr = this.screens.LOST;
    if (!scr) return;
    if (BB.Meta && BB.Meta.takeAchievements) BB.Meta.takeAchievements();
    var g = this.game || {};
    var lr = this._result();
    var card = scr.querySelector('[data-part="card"]');
    var titleEl = scr.querySelector('[data-part="title"]');
    var body = scr.querySelector('[data-part="body"]');
    var hasMenu = typeof g.toMenu === 'function';
    var endless = (lr && lr.mode === 'endless') || isEndless(g);
    if (endless) {
      var s = g.stats || {};
      var time = lr ? num(lr.time, num(g.time, 0)) : num(g.time, 0);
      var waves = lr ? num(lr.waves, 0) : num(s.wavesSurvived, num((g.wave || {}).index, 0));
      var list = mcall('endlessBest') || [];
      var hi = -1;
      for (var i = 0; i < list.length; i++) if (num(list[i].waves, -1) === waves && Math.abs(num(list[i].time, -1) - time) < 0.6) { hi = i; break; }
      if (card) card.className = 'panel result result-wide result-endless';
      if (titleEl) titleEl.textContent = 'Run over!';
      var rows = list.slice(0, 5).map(function (b, k) {
        return '<li class="' + (k === hi ? 'is-you' : '') + '"><span class="rk">' + (k + 1) + '</span><b>' + fmtInt(b.waves) + ' waves</b><span class="tm">' +
          esc(fmtTime(b.time)) + '</span><span class="dt">' + esc(b.date || '') + '</span>' + (k === hi ? '<span class="you">You</span>' : '') + '</li>';
      }).join('');
      if (body) {
        body.innerHTML = '<p class="sub">The garden held out for ' + esc(fmtTime(time)) + '.</p><div class="result-grid">' +
          '<div class="rg-col"><div class="endless-hero">' +
            '<div class="eh-stat"><span class="k">' + ico('clock') + 'Survived</span><b>' + esc(fmtTime(time)) + '</b></div>' +
            '<div class="eh-stat"><span class="k">' + ico('flag') + 'Waves</span><b>' + fmtInt(waves) + '</b></div>' +
            (lr && lr.newBest ? '<span class="badge eh-best">New best!</span>' : '') +
          '</div>' + (lr ? coinsBox(lr) : '') + '</div>' +
          '<div class="rg-col"><div class="best-table"><div class="k">' + ico('star') + 'Top runs</div>' +
            (rows ? '<ol>' + rows + '</ol>' : '<div class="cb-none">No runs recorded yet.</div>') + '</div></div></div>';
        wireImgs(body);
      }
      this._fillButtons(scr, ['<button class="btn btn-big" data-act="replay" data-primary="1">&#8635;&nbsp; Play again</button>',
        '<button class="btn btn-dew" data-act="share">' + ico('share', 'ico') + 'Share card</button>'].concat(
        hasMenu ? ['<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>'] : []));
      return;
    }
    if (card) card.className = 'panel result' + (lr ? ' result-lost' : '');
    if (titleEl) titleEl.textContent = 'The Gloomlings got in!';
    var row = typeof g.lostRow === 'number' ? g.lostRow : -1;
    var rows5 = '', n = num(cfg().ROWS, 5);
    var r = rulesOf(g);
    for (var k = 0; k < n; k++) {
      var closed = r && Array.isArray(r.lanesOpen) && r.lanesOpen[k] === false;
      rows5 += '<div class="lane' + (k === row ? ' fell' : '') + (closed ? ' closed' : '') + '"><b>' + (k + 1) + '</b><span></span></div>';
    }
    var laneTxt = row >= 0 ? 'Lane ' + (row + 1) + ' was breached a second time \u2014 its guard was already spent' : 'A lane was breached twice';
    var stageTxt = lr ? this._stageLabel(lr.stageId) : (this._chipText(g) || '');
    var inner = '<div class="lost-head"><div class="lost-lane">' + esc(laneTxt) + '</div>' + (stageTxt ? '<div class="lost-stage">' + esc(stageTxt) + '</div>' : '') + '</div>' +
      '<div class="panel-inner lost-grid"><div class="lanes" aria-label="Lanes">' + rows5 + '</div><div class="stats">' + this._statsBlock() + '</div></div>';
    if (lr && num(lr.coinsEarned, 0) > 0) inner += coinsBox(lr, 'Coins kept');
    else if (lr) inner += '<div class="lost-tip">' + ico('upgrade') + '<span>Tip: upgrades and a different sprout mix can turn this stage around.</span></div>';
    if (body) { body.innerHTML = inner; wireImgs(body); }
    this._fillButtons(scr, ['<button class="btn btn-big" data-act="replay" data-primary="1">&#8635;&nbsp; Try again</button>'].concat(
      hasMenu ? ['<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>'] : []));
  };

  Hud.prototype._fillPaused = function () {
    var scr = this.screens.PAUSED;
    if (!scr) return;
    var g = this.game || {};
    var sub = scr.querySelector('[data-part="sub"]');
    var chip = this._chipText(g);
    if (sub) sub.textContent = chip ? chip : 'The Gloomlings are waiting politely.';
    var q = scr.querySelector('[data-part="quit"]');
    if (q) q.hidden = typeof g.toMenu !== 'function';
  };

  // ---------------------------------------------------------------- stars, modal panels (settings, almanac), share card
  var STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" fill="currentColor"/></svg>';
  function starsHtml(n, cls) {
    n = Math.max(0, Math.min(3, num(n, 0)));
    var out = '<span class="stars' + (cls ? ' ' + cls : '') + '" role="img" aria-label="' + n + ' of 3 stars">';
    for (var i = 0; i < 3; i++) out += '<span class="st' + (i < n ? ' on' : '') + '">' + STAR_SVG + '</span>';
    return out + '</span>';
  }

  Hud.prototype._openModal = function (kind) {
    var ov = this.overlay;
    var m = ov && ov.querySelector('[data-part="modal"]');
    if (!m) return;
    this.modal = kind;
    this.resetConfirm = false;
    this._saveMsg = '';
    this._renderModal();
    m.hidden = false;
    var first = m.querySelector('[data-focus-first]') || m.querySelector('button, input, textarea');
    if (first && first.focus) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  };

  Hud.prototype.closeModal = function () {
    var m = this.overlay && this.overlay.querySelector('[data-part="modal"]');
    var was = this.modal;
    this.modal = null;
    if (m) { m.hidden = true; m.querySelector('[data-part="modalCard"]').innerHTML = ''; }
    var back = this.overlay && this.overlay.querySelector('.ov-screen.is-active [data-act="' + was + '"]');
    if (back && back.focus) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return !!was;
  };

  Hud.prototype._renderModal = function () {
    var card = this.overlay && this.overlay.querySelector('[data-part="modalCard"]');
    if (!card || !this.modal) return;
    card.className = 'panel modal-card modal-' + this.modal;
    card.innerHTML = this.modal === 'almanac' ? this._htmlAlmanac() : this._htmlSettings();
    wireImgs(card);
  };

  Hud.prototype._htmlSettings = function () {
    var se = mcall('settings') || { musicVol: 0.5, sfxVol: 0.8, shake: true, reducedMotion: false, colorblind: false };
    function slider(key, label) {
      var v = Math.round(num(se[key], 0) * 100);
      return '<label class="set-row"><span class="set-l">' + label + '</span>' +
        '<input type="range" min="0" max="100" step="5" value="' + v + '" data-set="' + key + '" aria-label="' + label + ' volume">' +
        '<span class="set-v" data-val="' + key + '">' + v + '%</span></label>';
    }
    function toggle(key, label, hint) {
      var on = !!se[key];
      return '<button class="set-toggle' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" data-act="toggleSet" data-id="' + key + '">' +
        '<span class="sw" aria-hidden="true"><i></i></span><span class="set-txt"><b>' + label + '</b><span>' + hint + '</span></span></button>';
    }
    var code = '';
    try { code = mcall('exportCode') || ''; } catch (e) { code = ''; }
    var reset = this.resetConfirm
      ? '<div class="reset-confirm"><span>Erase all coins, stages and upgrades?</span>' +
        '<button class="btn btn-small btn-danger" data-act="resetYes">Yes, reset</button>' +
        '<button class="btn btn-small btn-wood" data-act="resetNo">Keep my garden</button></div>'
      : '<button class="btn btn-small btn-danger" data-act="resetAsk">Reset save\u2026</button>';
    return '<h2 id="modal-title">' + ico('gear', 'h-ico') + 'Settings</h2>' +
      '<div class="set-grid">' +
        '<div class="panel-inner"><h3>Sound</h3>' + slider('musicVol', 'Music') + slider('sfxVol', 'Effects') +
          '<button class="btn btn-dew btn-small" data-act="mute" data-mute-label="1">Sound: On</button></div>' +
        '<div class="panel-inner"><h3>Comfort</h3>' +
          toggle('shake', 'Screen shake', 'Blasts and boss slams shake the lawn') +
          toggle('reducedMotion', 'Reduced motion', 'No shake, no drifting fog or ambient motes') +
          toggle('colorblind', 'Colorblind-friendly', 'Orange / blue instead of red / green warnings') +
        '</div>' +
        '<div class="panel-inner set-save"><h3>Save code</h3>' +
          '<p class="set-p">Copy this code to move your garden to another browser or device.</p>' +
          '<textarea readonly rows="3" data-part="exportCode" aria-label="Your save code">' + esc(code) + '</textarea>' +
          '<div class="set-btns"><button class="btn btn-small" data-act="copyCode">Copy code</button></div>' +
          '<textarea rows="2" data-part="importCode" placeholder="Paste a save code here" aria-label="Paste a save code"></textarea>' +
          '<div class="set-btns"><button class="btn btn-small btn-wood" data-act="importSave">Load code</button>' + reset + '</div>' +
          '<div class="save-msg" data-part="saveMsg" aria-live="polite">' + esc(this._saveMsg || '') + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="btn-row"><button class="btn" data-act="closeModal" data-focus-first="1">Done</button></div>';
  };

  Hud.prototype._htmlAlmanac = function () {
    var C = cfg(), P = prog(), defs = C.DEFENDERS || {}, foes = C.ENEMIES || {};
    var d = BB.Save && BB.Save.data;
    var have = {};
    ((d && d.unlockedSprouts) || ['dewbloom', 'pipPod']).forEach(function (id) { have[id] = true; });
    // a Gloomling is "seen" once a stage that sends it is open
    var seen = {};
    (P.CAMPAIGN || []).concat(P.SPECIALS || []).forEach(function (st) {
      if (mcall('isStageUnlocked', st.id) === false) return;
      (st.enemies || []).forEach(function (t) { seen[t] = true; });
      (st.waves || []).forEach(function (w) { (w.enemies || []).forEach(function (t) { seen[t] = true; }); });
    });
    var sprouts = (C.CARD_ORDER || Object.keys(defs)).map(function (id) {
      var s = defs[id] || {}, open = !!have[id], u = unlockStageFor(id);
      var info = mcall('upgradeInfo', id);
      var facts = [s.cost + ' dew', 'HP ' + fmtInt(s.hp >= 9999 ? 0 : s.hp).replace(/^0$/, '\u2014'), 'Cooldown ' + s.cooldown + 's'];
      if (s.damage) facts.push((s.burstCount ? s.burstCount + '\u00d7' : '') + s.damage + ' dmg');
      if (s.produceValue) facts.push('+' + s.produceValue + ' dew / ' + s.produceInterval + 's');
      if (s.tickDamage) facts.push(s.tickDamage + ' dmg / ' + s.tickInterval + 's');
      return '<div class="al-item' + (open ? '' : ' is-locked') + '">' + defIco(id, 'lg') +
        '<div class="al-text"><div class="al-name">' + (open ? esc(s.name || id) : '???') +
          (info && info.tier ? '<span class="al-tier">Tier ' + info.tier + '</span>' : '') + '</div>' +
          '<div class="al-blurb">' + (open ? esc(s.blurb || '') : (u ? 'Clear Stage ' + (u.index + 1) + ' to grow it.' : 'Not grown yet.')) + '</div>' +
          (open ? '<div class="al-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
        '</div></div>';
    }).join('');
    var gloom = Object.keys(foes).map(function (id) {
      var e = foes[id] || {}, open = !!seen[id];
      var facts = ['HP ' + fmtInt(e.hp)];
      if (e.armor) facts.push((e.armor.kind === 'shield' ? 'Shield ' : e.armor.kind === 'crown' ? 'Crown ' : 'Armor ') + fmtInt(e.armor.hp));
      facts.push('Speed ' + Math.round(e.speed));
      if (e.boss) facts.push('Boss');
      return '<div class="al-item' + (open ? '' : ' is-locked') + (e.boss ? ' is-boss' : '') + '">' + foeIco(id, 'lg') +
        '<div class="al-text"><div class="al-name">' + (open ? esc(e.name || id) : '???') + '</div>' +
          '<div class="al-blurb">' + (open ? esc(ENEMY_BLURBS[id] || '') : 'Not met yet.') + '</div>' +
          (open ? '<div class="al-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
        '</div></div>';
    }).join('');
    return '<h2 id="modal-title">' + ico('book', 'h-ico') + 'Almanac</h2>' +
      '<p class="sub">Base stats before upgrades and stage scaling. Gloomlings grow tougher on later stages.</p>' +
      '<div class="al-grid"><div class="panel-inner"><h3>Sprouts</h3><div class="al-list">' + sprouts + '</div></div>' +
      '<div class="panel-inner"><h3>Gloomlings</h3><div class="al-list">' + gloom + '</div></div></div>' +
      '<div class="btn-row"><button class="btn" data-act="closeModal" data-focus-first="1">Close</button></div>';
  };

  Hud.prototype._toggleSetting = function (key) {
    var cur = !!mcall('setting', key);
    try { BB.Meta.setSetting(key, !cur); } catch (e) { /* ignore */ }
    this._renderModal();
    this._focus('[data-act="toggleSet"][data-id="' + key + '"]');
    var m = this.overlay && this.overlay.querySelector('[data-part="modal"] [data-act="toggleSet"][data-id="' + key + '"]');
    if (m && m.focus) { try { m.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  };

  Hud.prototype._copyCode = function () {
    var ta = this.overlay && this.overlay.querySelector('[data-part="exportCode"]');
    if (!ta) return;
    var self = this, text = ta.value;
    function done(ok) { self._setSaveMsg(ok ? 'Code copied. Paste it into Settings on your other device.' : 'Select the code and copy it by hand.'); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { ta.select(); done(false); }); return; }
    } catch (e) { /* fall through */ }
    ta.select();
    var ok = false;
    try { ok = window.document.execCommand('copy'); } catch (e) { ok = false; }
    done(ok);
  };

  Hud.prototype._setSaveMsg = function (msg) {
    this._saveMsg = msg;
    var el = this.overlay && this.overlay.querySelector('[data-part="saveMsg"]');
    if (el) el.textContent = msg;
  };

  Hud.prototype._importSave = function () {
    var ta = this.overlay && this.overlay.querySelector('[data-part="importCode"]');
    var code = ta ? ta.value : '';
    var r = BB.Meta && BB.Meta.importCode ? BB.Meta.importCode(code) : { ok: false, reason: 'format' };
    if (r.ok) { sfx('unlock'); this._saveMsg = 'Save loaded. Welcome back!'; this._renderModal(); this._refreshMenu(); }
    else { sfx('denied'); this._setSaveMsg(r.reason === 'checksum' ? 'That code is damaged (a character is missing or changed).' : 'That is not a Bloom Brigade save code.'); }
  };

  Hud.prototype._resetSave = function () {
    if (BB.Meta && BB.Meta.resetSave) BB.Meta.resetSave();
    this.resetConfirm = false;
    this._saveMsg = 'Save reset. A backup of the old save was kept in this browser.';
    this._renderModal();
    this._refreshMenu();
  };

  // A shareable image of an Endless run (1200x630): downloads it, or opens the share sheet where supported.
  Hud.prototype._shareCard = function () {
    var lr = this._result(), g = this.game || {};
    var waves = lr ? num(lr.waves, 0) : num((g.stats || {}).wavesSurvived, 0);
    var time = lr ? num(lr.time, 0) : num(g.time, 0);
    var doc = window.document, order = cardOrder(g);
    var day = mcall('today') || new Date().toISOString().slice(0, 10);
    function paint(withArt) {
      var cv = doc.createElement('canvas');
      cv.width = 1200; cv.height = 630;
      var c = cv.getContext('2d');
      if (!c) return null;
      var bg = c.createLinearGradient(0, 0, 0, 630);
      bg.addColorStop(0, '#2c5a2e'); bg.addColorStop(1, '#14301a');
      c.fillStyle = bg; c.fillRect(0, 0, 1200, 630);
      c.fillStyle = 'rgba(255,255,255,0.05)';
      for (var i = 0; i < 12; i++) c.fillRect(0, 60 + i * 50, 1200, 22);
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = '#ffd85a'; c.font = '900 64px ' + FONT;
      c.fillText('Bloom Brigade', 70, 120);
      c.fillStyle = '#e3f7c8'; c.font = '800 34px ' + FONT;
      c.fillText('Endless Survival', 72, 170);
      c.fillStyle = '#fff4d6'; c.font = '900 150px ' + FONT;
      c.fillText(String(waves), 70, 360);
      var ww = c.measureText(String(waves)).width;
      c.font = '800 48px ' + FONT;
      c.fillText(waves === 1 ? 'wave' : 'waves', 90 + ww, 360);
      c.font = '700 36px ' + FONT; c.fillStyle = '#cfe8c0';
      c.fillText('Held the garden for ' + fmtTime(time) + '  \u00b7  ' + day, 72, 420);
      for (var k = 0; k < order.length && k < 8; k++) {
        c.fillStyle = 'rgba(255,248,220,0.16)';
        rr(c, 70 + k * 130, 460, 112, 120, 18); c.fill();
        var img = withArt ? getImg('def-' + order[k]) : null;
        if (img) drawFit(c, img, 80 + k * 130, 466, 92, 104);
        else {
          var col = (DEF_COLORS[order[k]] || ['#6cc24a'])[0];
          c.fillStyle = col; c.beginPath(); c.arc(126 + k * 130, 520, 30, 0, Math.PI * 2); c.fill();
        }
      }
      c.fillStyle = '#ffd85a'; c.font = '800 30px ' + FONT; c.textAlign = 'right';
      c.fillText('Can your garden hold longer?', 1130, 120);
      return cv;
    }
    // Sprite art can taint the canvas (e.g. when the game runs from file://); then redraw without it.
    var cv = paint(true), url = null;
    try { url = cv && cv.toDataURL('image/png'); } catch (e) { cv = paint(false); url = cv && cv.toDataURL('image/png'); }
    if (!cv || !url) return;
    var name = 'bloom-brigade-endless-' + waves + '-waves.png';
    var self = this;
    var download = function () {
      try {
        var a = doc.createElement('a');
        a.download = name; a.href = url;
        doc.body.appendChild(a); a.click(); doc.body.removeChild(a);
        self._toast('Share card saved', 'good');
      } catch (e) { if (window.console) console.warn('[hud] share card', e); }
    };
    if (cv.toBlob && navigator.canShare && navigator.share && typeof File === 'function') {
      cv.toBlob(function (blob) {
        try {
          var file = blob && new File([blob], name, { type: 'image/png' });
          if (file && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], title: 'Bloom Brigade', text: 'I survived ' + waves + ' waves in Bloom Brigade!' })
              .catch(function (err) { if (!err || err.name !== 'AbortError') download(); }); // no share target: save it instead
            return;
          }
        } catch (e) { /* fall back */ }
        download();
      }, 'image/png');
    } else download();
  };

  // A note that floats up over the hub panel; several queue up instead of overlapping.
  Hud.prototype._toastMenu = function (text) {
    var self = this, now = Date.now();
    var at = Math.max(now, this._noteAt || 0);
    this._noteAt = at + 900;
    setTimeout(function () {
      var host = self.overlay && self.overlay.querySelector('.ov-screen.is-active .hub-panel');
      var rect = self._rectOf(host);
      if (rect) self._float({ left: rect.left, width: rect.width, top: rect.top + 30, height: 0 }, esc(text), 'note');
    }, at - now);
  };

  /** Achievements granted outside the result screen: a toast in a match, a floating note in the menu. */
  Hud.prototype._announceAchievements = function () {
    var M = BB.Meta;
    if (!M || typeof M.takeAchievements !== 'function') return;
    var g = this.game || {};
    if (g.state === 'WON' || g.state === 'LOST') return; // the result screen lists them
    var ids = M.takeAchievements();
    if (!ids.length) return;
    var all = (prog().ACHIEVEMENTS || []), self = this;
    ids.forEach(function (id) {
      var a = null;
      for (var i = 0; i < all.length; i++) if (all[i].id === id) a = all[i];
      if (!a) return;
      if (g.state === 'PLAYING') self._toast('Achievement: ' + a.title, 'good');
      else self._toastMenu('Achievement: ' + a.title + ' (+' + a.reward + ' coins)');
      self._announce('Achievement unlocked: ' + a.title);
    });
    sfx('unlock');
  };

  /** Screen-reader announcement (the polite live region under the canvas). */
  Hud.prototype._announce = function (text) {
    try {
      var el = window.document.getElementById('sr-status');
      if (!el) return;
      el.textContent = '';
      setTimeout(function () { el.textContent = String(text); }, 30);
    } catch (e) { /* ignore */ }
  };

  Hud.prototype._htmlDaily = function () {
    var d = mcall('daily');
    if (!d) return '';
    var mod = d.modifier || { name: '', desc: '' };
    var state = !d.open ? '<span class="sc-foot f-lock">' + ico('lock') + 'Clear ' + esc(stageRef(2, d.requiresName || '')) + ' first</span>'
      : d.won ? '<span class="sc-foot f-done">' + ico('check') + 'Won today' + (d.bestTime ? '<span class="best-t">Best ' + esc(fmtTime(d.bestTime)) + '</span>' : '') + '</span>'
      : '<span class="sc-foot f-play">' + ico('play') + 'Play today\u2019s challenge</span>';
    return '<button class="sp-card daily' + (d.open ? '' : ' is-locked') + (d.won ? ' is-cleared' : '') + '" data-act="daily"' + (d.open ? '' : ' disabled aria-disabled="true"') + '>' +
      '<span class="sp-top"><span class="sp-badge b-daily">' + ico('sun') + 'Daily</span><span class="sp-lv">' + esc(d.day) + '</span>' +
        '<span class="reward">' + coinIco('sm') + fmtInt(d.reward) + '</span></span>' +
      '<span class="sp-name">' + esc(d.stageName) + '</span>' +
      '<span class="sp-desc"><b>' + esc(mod.name) + ':</b> ' + esc(mod.desc) + ' Same stage and seed for everyone today.</span>' +
      state + '</button>';
  };

  Hud.prototype._htmlAchievements = function () {
    var list = mcall('achievements') || [];
    if (!list.length) return '';
    var got = list.filter(function (a) { return a.unlocked; }).length;
    return secHead('Achievements', 'Unlock automatically. Coins are paid the moment you earn one.', got + ' / ' + list.length) +
      '<div class="ach-grid">' + list.map(function (a) {
        return '<div class="ach' + (a.unlocked ? ' is-done' : '') + '">' + ico(a.unlocked ? 'star' : 'lock', 'ach-i') +
          '<div class="ach-t"><b>' + esc(a.title) + '</b><span>' + esc(a.desc) + '</span></div>' +
          '<span class="reward">' + coinIco('sm') + fmtInt(a.reward) + '</span></div>';
      }).join('') + '</div>';
  };

  Hud.LAYOUT = L;
  BB.Hud = Hud;
})();
