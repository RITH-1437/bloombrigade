/* Bloom Brigade: renderer, actors and effects.
 * Sweepers, sprouts, Gloomlings (and bosses), projectiles, dew pickups and fx.
 * Adds methods to BB.Renderer (js/render.js must load first); shared helpers come from BB._renderKit.
 */
(function () {
  'use strict';
  var BB = window.BB;
  var K = BB._renderKit;
  if (!BB.Renderer || !K) { if (window.console) console.error('[render] load js/render.js first'); return; }
  var ARMOR_ANCHOR = K.ARMOR_ANCHOR;
  var ARMOR_KEY = K.ARMOR_KEY;
  var BOSS_BASE_H = K.BOSS_BASE_H;
  var BOSS_TYPES = K.BOSS_TYPES;
  var C = K.C;
  var DEF_COLORS = K.DEF_COLORS;
  var ELITE_TINT = K.ELITE_TINT;
  var ENEMY_KEY = K.ENEMY_KEY;
  var FONT = K.FONT;
  var HEAD = K.HEAD;
  var Renderer = K.Renderer;
  var HELD_POS = K.HELD_POS;
  var SPRITE_SCALE = K.SPRITE_SCALE;
  var asset = K.asset;
  var clamp = K.clamp;
  var colX = K.colX;
  var hash = K.hash;
  var hpBar = K.hpBar;
  var imgOk = K.imgOk;
  var num = K.num;
  var pal = K.pal;
  var roundRect = K.roundRect;
  var rowY = K.rowY;
  var rulesOf = K.rulesOf;
  var setting = K.setting;
  var shadow = K.shadow;
  var soft = K.soft;
  var shovelTarget = K.shovelTarget;
  var star4 = K.star4;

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

  // ---------------------------------------------------------------- water helpers & mounts
  function isWaterTile(game, row, col) {
    var rules = rulesOf(game);
    if (!rules || !Array.isArray(rules.water) || !rules.water.length) return false;
    var r0 = row | 0, c0 = col | 0;
    for (var i = 0; i < rules.water.length; i++) {
      var w = rules.water[i];
      if (w && (w[0] | 0) === r0 && (w[1] | 0) === c0) return true;
    }
    return false;
  }

  function waterRipples(ctx, x, y, rx, ry, time, phase, alpha, calm) {
    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    for (var i = 0; i < 2; i++) {
      var u = calm ? (0.35 + i * 0.42) : ((time * 0.55 + phase * 0.16 + i * 0.5) % 1);
      var rScale = 0.72 + u * 0.52;
      var a = (1 - u) * 0.54;
      ctx.strokeStyle = 'rgba(195, 248, 255, ' + a.toFixed(3) + ')';
      ctx.lineWidth = 2.2 - u * 0.9;
      ctx.beginPath();
      ctx.ellipse(x, y, rx * rScale, ry * rScale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** How deep in the pool x is: 0 on the bank .. 1 once 24px past the shoreline (eases a swimmer in and out). */
  function waterDepth(game, row, x) {
    var c = C(), col = Math.floor((x - c.LAWN_X) / c.TILE_W);
    if (!isWaterTile(game, row, col)) return 0;
    var into = x - (c.LAWN_X + col * c.TILE_W), d = 24;
    if (!isWaterTile(game, row, col - 1)) d = Math.min(d, into);
    if (!isWaterTile(game, row, col + 1)) d = Math.min(d, c.TILE_W - into);
    return clamp(d / 24, 0, 1);
  }

  function isMountType(type) {
    return type === 'lilyRaft' || type === 'planterPot';
  }

  /** Renders all lilyRaft and planterPot mounts underneath normal defenders (handles game.mounts 1D/2D and game.defenders). */
  Renderer.prototype._mounts = function (ctx, game, time) {
    var list = [];
    function addMount(m) {
      if (!m || m.dead || !isMountType(m.type)) return;
      if (list.indexOf(m) === -1) list.push(m);
    }
    if (game && Array.isArray(game.mounts)) {
      for (var i = 0; i < game.mounts.length; i++) {
        var rowOrItem = game.mounts[i];
        if (Array.isArray(rowOrItem)) {
          for (var j = 0; j < rowOrItem.length; j++) addMount(rowOrItem[j]);
        } else {
          addMount(rowOrItem);
        }
      }
    }
    if (game && Array.isArray(game.defenders)) {
      for (var k = 0; k < game.defenders.length; k++) addMount(game.defenders[k]);
    }
    this._drawnMounts = list;
    if (!list.length) return;
    list.sort(function (a, b) {
      var dr = num(a.row, 0) - num(b.row, 0);
      return dr !== 0 ? dr : num(a.x, 0) - num(b.x, 0);
    });
    for (var m = 0; m < list.length; m++) {
      ctx.save();
      try { this._defender(ctx, list[m], game, time, true); } catch (err) { this.lastError = err; }
      ctx.restore();
    }
  };

  // ---------------------------------------------------------------- defenders
  Renderer.prototype._fallbackDefender = function (ctx, type) {
    var col = DEF_COLORS[type] || (type === 'lilyRaft' ? '#47be65' : (type === 'planterPot' ? '#cf6c40' : (type === 'reedLancer' ? '#49c99b' : '#8bd36a')));
    ctx.fillStyle = col;
    ctx.strokeStyle = '#1e2a1d'; ctx.lineWidth = 4;
    if (type === 'lilyRaft') {
      ctx.beginPath(); ctx.ellipse(0, -14, 44, 15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      return;
    }
    if (type === 'planterPot') {
      ctx.beginPath(); ctx.moveTo(-34, -48); ctx.lineTo(34, -48); ctx.lineTo(26, -8); ctx.lineTo(-26, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#4a2e1d';
      ctx.beginPath(); ctx.ellipse(0, -48, 34, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      return;
    }
    ctx.beginPath(); ctx.ellipse(0, -46, 32, 38, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1e2a1d';
    ctx.beginPath(); ctx.arc(-8, -52, 4, 0, Math.PI * 2); ctx.arc(10, -52, 4, 0, Math.PI * 2); ctx.fill();
  };

  Renderer.prototype._defender = function (ctx, d, game, time, fromMounts) {
    if (d && d.guardian) { this._guardian(ctx, d, game, time); return; }
    if (!fromMounts && d && isMountType(d.type) && this._drawnMounts && this._drawnMounts.indexOf(d) !== -1) return;
    var c = C();
    var type = d.type || 'pipPod';
    var row = num(d.row, 0);
    var col = num(d.col, 0);
    var x = num(d.x, colX(col)), y = num(d.y, rowY(row));
    if (d.slideT > 0) y += (num(d.slideFrom, row) - row) * c.TILE_H * d.slideT; // riding the floating platform
    if (d.liftBy) { y -= 74 * num(d.lift, 0); x += (num(d.liftBy.x, x) - x) * num(d.lift, 0) * 0.6; } // pulled up by a saucer
    var animT = d.frozen ? 0 : num(d.animT, time), phase = hash(num(d.id, 0)) * 6.28;
    var calm = d.frozen || setting('reducedMotion', false);
    var reedOnWater = type === 'reedLancer' && isWaterTile(game, row, col);
    var onPlanter = !!(d.mountedOn && d.mountedOn.type === 'planterPot');
    var onRaft = !!(d.mountedOn && !onPlanter);
    var onWater = type === 'lilyRaft' || onRaft || reedOnWater;
    var waterBob = (onWater && !calm) ? Math.sin(time * 2.6 + col * 1.1) * 2.5 : 0;
    y += waterBob + (onPlanter ? -12 : (onRaft ? -4 : 0));
    var art = (d.stats && d.stats.art) || 'def-' + type, key = art; // an evolved form brings its own art
    if (type === 'stonecap') {
      var st = num(d.stage, 0);
      if (st >= 2) key = art + '-2'; else if (st >= 1) key = art + '-1';
    }
    var img = asset(key);
    if (!imgOk(img) && key !== 'def-' + type) { key = 'def-' + type; img = asset(key); }
    var Look = BB.Looks && BB.Meta && BB.Meta.lookOf ? BB.Looks : null; // Garden Mastery: pictures only
    var skin = Look ? BB.Meta.lookOf(type, 'skin') : '', aura = Look ? BB.Meta.lookOf(type, 'fx') : '';
    if (skin && imgOk(img)) img = Look.dress(img, key, skin);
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
    // Living idle: stems bend in a shared breeze that rolls across the lawn (roots stay put), plus a small happy hop now and then.
    var rooted = type === 'stonecap' || type === 'brambleMat' || type === 'emberGourd' || type === 'lilyRaft' || type === 'planterPot' || type === 'healingMoss' || type === 'crystalThorn' || type === 'basaltBud';
    var bend = 0, hop = 0;
    if (!rooted) {
      rot *= 0.4;
      bend = (Math.sin(time * 1.5 - x * 0.009 + row * 0.5) * 0.055 + Math.sin(animT * 3.1 + phase) * 0.018) * (calm ? 0.35 : 1);
      if (type === 'dewbloom' || type === 'lumenBulb') bend *= 1.4;
      var hopT = calm ? 1 : ((animT + phase * 1.3) % 5.2) / 0.62;
      if (hopT < 1 && d.state !== 'PHASED_OUT') {
        if (hopT < 0.25) sy *= 1 - 0.12 * Math.sin(hopT / 0.25 * Math.PI);            // crouch
        else if (hopT < 0.75) { hop = Math.sin((hopT - 0.25) / 0.5 * Math.PI) * 9; sy *= 1 + hop * 0.008; }
        else sy *= 1 - 0.10 * Math.sin((hopT - 0.75) / 0.25 * Math.PI);               // land
        sx = 1 / sy;
      }
      // badly hurt sprouts droop and tremble
      var hurt = num(d.maxHp, 0) > 0 ? clamp(1 - num(d.hp, 0) / (d.maxHp * 0.4), 0, 1) : 0;
      if (hurt > 0) { bend = bend * (1 - hurt * 0.6) - hurt * 0.10; sy *= 1 - hurt * 0.06; if (!calm) ox += Math.sin(time * 34 + phase) * 0.9 * hurt; }
    }
    if (type === 'stonecap') { sy = 1 + w * 0.022; sx = 1 / sy; rot = Math.sin(animT * 0.9 + phase) * 0.018; }
    if (type === 'brambleMat') { sy = 1 + w * 0.02; sx = 1 / sy; rot = 0; }
    if (type === 'lilyRaft') { sy = 1 + w * 0.015; sx = 1 / sy; rot = 0; }
    if (type === 'planterPot') { sy = 1 + w * 0.012; sx = 1 / sy; rot = 0; }
    if (type === 'healingMoss' || type === 'crystalThorn' || type === 'basaltBud') { sy = 1 + w * 0.028; sx = 1 / sy; rot = 0; }
    if (type === 'solarVine') s *= [0.62, 0.82, 1][num(d.stage, 0)] || 1; // grows up
    if (type === 'lumenBulb') {
      var lg = ctx.createRadialGradient(x, y - 54, 6, x, y - 54, 58);
      var la = 0.22 + 0.08 * Math.sin(time * 2.4 + phase);
      lg.addColorStop(0, 'rgba(255,236,150,' + la.toFixed(3) + ')');
      lg.addColorStop(1, 'rgba(255,236,150,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(x, y - 54, 58, 0, Math.PI * 2); ctx.fill();
    }
    if (d.boosted && d.stats && d.stats.fireInterval) {
      ctx.fillStyle = 'rgba(255,240,170,' + (0.55 + 0.35 * Math.sin(time * 5 + phase)).toFixed(3) + ')';
      star4(ctx, x + 22, y - 86, 4.5);
    }

    // REVEAL: drop in stretched, squash flat on landing, wobble back to rest
    var revT = num(d.dropT, 0);
    if (revT > 0) {
      var rp = clamp(1 - revT / 0.42, 0, 1);
      if (rp < 0.35) {
        var fall = rp / 0.35, grow = 0.55 + 0.45 * fall;
        hop = (1 - fall * fall) * (calm ? 12 : 52);
        sx *= grow * 0.88; sy *= grow * 1.14;
        alpha *= clamp(fall * 2.5, 0, 1);
      } else {
        var land = (rp - 0.35) / 0.65, ring = Math.cos(land * Math.PI * 2.5) * (1 - land) * (1 - land);
        hop = 0;
        sy *= 1 - ring * 0.32; sx *= 1 + ring * 0.26;
      }
    }

    // Dewbloom generation bounce (1.0 -> 1.18 -> 0.94 -> 1.0)
    var gb = num(d.genBounceT, 0);
    if ((type === 'dewbloom' || type === 'solarVine') && gb > 0) {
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
      ox += lunge * 9 - (1 - lunge) * sa * 8;
      bend += lunge * 0.10 - (1 - lunge) * sa * 0.20; // the head whips back while the stem holds
      sx *= (1 + lunge * 0.12 - (1 - lunge) * sa * 0.10);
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
      rot = 0; hop = 0;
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

    // Super Bloom: golden aura while it lasts, pulsing rings on every sprout that could take it while choosing
    var sup = num(d.superT, 0) > 0;
    if (sup) {
      var spb = 1.12 + Math.sin(time * 22) * 0.03;
      sx *= spb; sy *= spb;
      soft(ctx, '255,215,80', x, y - 50, 78 + Math.sin(time * 9) * 6, 82, 0.85 * alpha);
      overlays.push({ color: '#fff0a0', a: 0.22 + 0.12 * Math.sin(time * 14) });
    } else if (d.shell) overlays.push({ color: '#ffc93c', a: 0.3 });
    if (game.selected && game.selected.type === 'super' && type !== 'emberGourd') {
      ctx.strokeStyle = 'rgba(255,228,106,' + (0.65 + 0.35 * Math.sin(time * 6)).toFixed(3) + ')'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(x, y, 40, 13, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (sup && type === 'brambleMat') {
      // thorns erupt along the whole lane
      ctx.fillStyle = '#5d7d2a'; ctx.strokeStyle = '#2a3a12'; ctx.lineWidth = 2;
      for (var tx = c.LAWN_X + 14; tx < c.LAWN_X + c.COLS * c.TILE_W; tx += 26) {
        var th = 16 + 14 * Math.abs(Math.sin(time * 7 + tx * 0.11));
        ctx.beginPath(); ctx.moveTo(tx - 8, y + 2); ctx.lineTo(tx + 3, y - th); ctx.lineTo(tx + 9, y + 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }

    // Garden Synergy aura ring beneath ground shadow
    var hasSynergy = !!(d.synergies && d.synergies.length > 0 && !d.dead && !dying);
    var synCb = hasSynergy ? setting('colorblind', false) : false;
    if (hasSynergy) {
      var synPulse = calm ? 0.58 : (0.48 + 0.34 * Math.sin(time * 3.4 + phase));
      var synRx = type === 'stonecap' ? 40 : 34;
      var synRy = type === 'stonecap' ? 12 : 10.5;
      var synOuter = synCb ? '255,205,45' : '105,238,225';
      var synInner = synCb ? '255,244,185' : '255,224,118';
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.strokeStyle = 'rgba(' + synOuter + ',' + (0.55 * synPulse).toFixed(3) + ')';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.ellipse(x, y + 1, synRx, synRy, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(' + synInner + ',' + (0.72 * synPulse).toFixed(3) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(x, y + 1, synRx - 2.5, synRy - 1, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // water ripples (lilyRaft / reedLancer on water) or drop shadow
    if (type === 'lilyRaft') {
      waterRipples(ctx, x, y + 3, 44, 13, time, phase, alpha, calm);
    } else if (reedOnWater) {
      waterRipples(ctx, x, y + 2, 32, 10, time, phase, alpha, calm);
    } else {
      var shW = type === 'stonecap' ? 36 : 28;
      shadow(ctx, x, y + 1, shW * (1 + swell * 0.2) * (1 - hop * 0.008), 8, alpha * (1 - hop * 0.01));
    }

    if (skin === 'gilded') Look.ring(ctx, x, y + 1, time + phase, alpha);
    // dewbloom glow
    var pulse = clamp(num(d.pulse, 0), 0, 1);
    if ((type === 'dewbloom' || type === 'solarVine') && pulse > 0.01) {
      var gy = y - 62, gr = 34 + pulse * 18 + Math.sin(time * 8) * 3 * pulse;
      var gg = ctx.createRadialGradient(x, gy, 4, x, gy, gr);
      gg.addColorStop(0, 'rgba(255,255,220,' + (0.75 * pulse * alpha).toFixed(3) + ')');
      gg.addColorStop(0.5, 'rgba(170,230,255,' + (0.35 * pulse * alpha).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(170,230,255,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(x, gy, gr, 0, Math.PI * 2); ctx.fill();
      overlays.push({ color: '#fffbe0', a: pulse * 0.28 });
    }

    if (flash > 0) overlays.push(game.time - d.poisoned < 0.3 ? { color: '#a8e02c', a: flash * 0.6 } : { color: '#ffffff', a: flash * 0.7 });
    if (d.cold > 0.25) overlays.push({ color: '#cfeeff', a: (d.cold - 0.25) * 0.6 });
    var st0 = shovelTarget(game);
    if (st0 && st0.def === d) overlays.push({ color: '#ff3b30', a: 0.3 + 0.12 * Math.sin(time * 8) });

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + ox, y + sinkY - hop);
    ctx.rotate(rot);
    if (bend) ctx.transform(1, 0, -bend, 1, 0, 0); // shear from the roots up
    ctx.scale(s * sx, s * sy * (dying ? 1 - (1 - alpha) * 0.3 : 1));
    if (imgOk(img)) this._sprite(ctx, img, key, overlays);
    else this._fallbackDefender(ctx, type);
    if (BB.Winter) BB.Winter.dress(ctx, type);
    ctx.restore();

    if (aura) Look.fx(ctx, aura, x + ox, y - hop, time, phase / 6.28, alpha);
    // Garden Synergy base diamond/spark pip
    if (hasSynergy) {
      var pipA = (calm ? 0.85 : (0.72 + 0.28 * Math.sin(time * 4.6 + phase))) * alpha;
      var pipX = x + (type === 'stonecap' ? 28 : 24);
      var pipY = y - 4 + (calm ? 0 : Math.sin(time * 3.8 + phase) * 1.4);
      var pipR = synCb ? 4.6 : 4.2;
      ctx.save();
      ctx.globalAlpha *= clamp(pipA, 0, 1);
      ctx.fillStyle = synCb ? '#ffe052' : '#ffdf78';
      ctx.strokeStyle = synCb ? 'rgba(58,36,0,0.9)' : 'rgba(20,70,74,0.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pipX, pipY - pipR * 1.25);
      ctx.lineTo(pipX + pipR, pipY);
      ctx.lineTo(pipX, pipY + pipR * 1.25);
      ctx.lineTo(pipX - pipR, pipY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,245,0.9)';
      ctx.beginPath(); ctx.arc(pipX, pipY, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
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
    if (sa > 0.3 && (d.stats && d.stats.fireInterval || type === 'mirrorFern')) {
      ctx.fillStyle = type === 'frostThistle' ? 'rgba(220,245,255,' + (sa * 0.8).toFixed(3) + ')' : (type === 'reedLancer' ? 'rgba(180,255,240,' + (sa * 0.8).toFixed(3) + ')' : type === 'prismLily' || type === 'mirrorFern' ? 'rgba(255,226,255,' + (sa * 0.8).toFixed(3) + ')' : 'rgba(235,255,210,' + (sa * 0.7).toFixed(3) + ')');
      ctx.beginPath(); ctx.arc(x + 36, y - 58, 4 + (1 - sa) * 8, 0, Math.PI * 2); ctx.fill();
    }
    if ((d.frozen || d.cold > 0.25) && this._coldOn) this._coldOn(ctx, d, x, y, time);
    if ((d.ash > 0 || d.burntAt != null || d.guardedAt != null) && this._ashOn) this._ashOn(ctx, d, x, y, num(game && game.time, 0), time);
    if (d.hexT > 0 && this._hexOn) this._hexOn(ctx, d, x, y, time);
    // hp bar
    var hp = num(d.hp, 0), maxHp = num(d.maxHp, 0);
    if (!dying && type !== 'emberGourd' && maxHp > 0 && hp < maxHp) {
      hpBar(ctx, x, y - 104, 44, hp / maxHp, hp / maxHp > 0.5 ? '#7be05a' : (hp / maxHp > 0.25 ? '#f2c94c' : '#ef5a4a'));
    }
  };


  // ---------------------------------------------------------------- enemies
  function bossStatScale(game, type) {
    var r = rulesOf(game);
    var st = (r && r.enemies && r.enemies[type]) || (C().ENEMIES && C().ENEMIES[type]) || null;
    return num(st && st.scale, 1.5);
  }

  /** A Burrower under the lawn: a moving mound with a trail of loose soil and two claw tips. */
  Renderer.prototype._tunnel = function (ctx, e, time) {
    var x = num(e.x, 0), y = num(e.y, rowY(num(e.row, 0))), still = setting('reducedMotion', false), i;
    var wob = still ? 0 : Math.sin(time * 14 + num(e.id, 0)) * 2;
    for (i = 6; i > 0; i--) {
      ctx.fillStyle = 'rgba(94,60,34,' + (0.5 - i * 0.065).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(x + 14 + i * 17, y - 2 + (i % 2) * 3, 15 - i, 6 - i * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = 3; ctx.strokeStyle = '#2c1a10'; ctx.lineJoin = 'round';
    ctx.fillStyle = '#7a4e2c';
    ctx.beginPath(); ctx.moveTo(x - 38, y + 5); ctx.quadraticCurveTo(x - 30, y - 22 + wob, x - 4, y - 28 + wob); ctx.quadraticCurveTo(x + 28, y - 24, x + 38, y + 5);
    ctx.quadraticCurveTo(x, y + 13, x - 38, y + 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#a06d42'; ctx.beginPath(); ctx.ellipse(x - 8, y - 14 + wob, 13, 6, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2dcb8'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - 38, y - 2); ctx.lineTo(x - 48, y - 15 + wob); ctx.lineTo(x - 30, y - 12 + wob); ctx.lineTo(x - 33, y - 25 + wob); ctx.lineTo(x - 18, y - 16); ctx.closePath(); ctx.fill(); ctx.stroke();
    for (i = 0; !still && i < 4; i++) {
      var u = (time * 1.8 + hash(i + num(e.id, 0))) % 1;
      ctx.fillStyle = 'rgba(110,72,42,' + (1 - u).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x - 24 + hash(i * 7) * 44 - u * 10, y - 18 - Math.sin(u * Math.PI) * 26, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    var hp = num(e.hp, 0), maxHp = num(e.maxHp, 0);
    if (maxHp > 0 && hp < maxHp) hpBar(ctx, x, y - 44, 40, hp / maxHp, '#c46bff');
  };

  function armorOn(e) { return !!(e.armor && e.armor.kind); }

  Renderer.prototype._enemy = function (ctx, e, game, time) {
    var c = C();
    var type = e.type || 'gloomling';
    if (e.burrowed && e.state !== 'DYING') { this._tunnel(ctx, e, time); return; }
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

    var rot = 0, sx = 1, sy = 1, lift = 0, ox = 0, alpha = 1, sink = 0, lean = 0;
    var calmE = setting('reducedMotion', false);
    if (state === 'WALKING' || state === 'IDLE') {
      var stepW = Math.sin(t * 5.5 + phase);
      // shuffling waddle: rock side to side, squash on each footfall, upper body lagging half a step behind
      var up = Math.abs(Math.cos(t * 5.5 + phase));
      rot = -0.03 + stepW * 0.09;
      lift = -up * 6;
      sy = 0.94 + up * 0.10; sx = 1 / sy;
      lean = 0.05 + Math.sin(t * 5.5 + phase - 1.1) * 0.08;
      if (type === 'banner') { lift *= 1.6; lean *= 1.3; }           // proud march
      if (e.armor && e.armor.kind === 'shield') { lean = 0.10 + lean * 0.4; rot *= 0.6; } // pushes behind the shield
      if (calmE) { rot *= 0.5; lean *= 0.4; lift *= 0.6; }
      // dust under each footfall (skip when wading in water)
      if (!isBoss && type !== 'hopper' && !e.flying && !e.inWater && !calmE && up < 0.35) soft(ctx, '205,190,140', x + 12, y - 2, 15 + (0.35 - up) * 22, 6, 0.45 * (1 - up / 0.35) * spd);
      if (type === 'hopper') { lift = -Math.abs(Math.sin(t * 7 + phase)) * 10; sy = 1 + Math.sin(t * 14 + phase) * 0.06; sx = 1 / sy; rot = -0.08; }
      if (e.flying) { // drifting under its puffball
        lift = -16 + (calmE ? 0 : Math.sin(t * 2.2 + phase) * 4); // low, so the top lane stays clear of the HUD
        sx = sy = 1; lean = 0;
        rot = calmE ? 0 : Math.sin(t * 1.6 + phase) * 0.07;
      }
      if (type === 'trotter' && armorOn(e)) { // rocking canter, low trot between bursts
        var gk = e.galloping ? 1 : 0.35, gw = Math.sin(animT * (e.galloping ? 14 : 6) + phase);
        lift = -Math.abs(gw) * (calmE ? 5 : 15) * gk; rot = gw * (calmE ? 0.03 : 0.11) * gk; lean = 0.06; sx = sy = 1;
      }
      if (type === 'brute') { // slow, heavy stomp
        rot = -0.02 + Math.sin(t * 3 + phase) * 0.04; lift = -Math.abs(Math.cos(t * 3 + phase)) * 4;
        lean = 0.03; sy = 1 + Math.abs(Math.sin(t * 3 + phase)) * 0.03; sx = 1 / sy;
      }
      if (isBoss) { // heavy, lumbering gait
        var bw = Math.sin(t * 3.2 + phase);
        rot = -0.03 + bw * 0.035;
        lift = -Math.abs(Math.cos(t * 3.2 + phase)) * 3; lean = 0.03 + Math.sin(t * 3.2 + phase - 1) * 0.04;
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
          // knocked off its feet: pops up, topples backward and shrinks into the ooze
          alpha = 1 - fp * fp * fp;
          lift = -Math.sin(Math.min(1, fp * 1.25) * Math.PI) * (calmE ? 8 : 30);
          ox = fp * 20;
          var spring = Math.max(0, 1 - fp * 3);
          sy = (1.12 - spring * 0.32) * (1 - fp * 0.45); sx = (0.92 + spring * 0.32) * (1 - fp * 0.35);
          rot = fp * (calmE ? 0.3 : 1.15);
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

    // hits shove the upper body backward
    if (flash > 0 && state !== 'DYING') { lean -= flash * (isBoss ? 0.04 : 0.13); ox += flash * (isBoss ? 1 : 3); }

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
    var ap = calmE ? 0.5 : (0.5 + 0.5 * Math.sin(time * 9));
    var cbE = setting('colorblind', false);

    // shadow (shrinks while airborne) and wading ripples when in water
    var air = clamp(-lift / 80, 0, 1);
    if (e.inWater && state !== 'DYING' && state !== 'LEAPING') {
      waterRipples(ctx, x, y + 2, 30 * (isBoss ? bs * 1.25 : 1), 9 * (isBoss ? bs : 1), time, phase, alpha, calmE);
    } else {
      shadow(ctx, x, y + 1, 28 * (isBoss ? bs * 1.3 : 1) * (1 - air * 0.5), 8 * (isBoss ? bs : 1) * (1 - air * 0.5), alpha * (1 - air * 0.4));
    }

    // Priority Target Reticle (Strong / Boss targeting mode focus indicator)
    if (game && game.targetMode && game.targetMode !== 'front' && !e.dead && state !== 'DYING' && typeof game.priorityTarget === 'function') {
      var isPriority = false;
      try { isPriority = game.priorityTarget(e.row, 0) === e; } catch (err) { isPriority = false; }
      if (isPriority) {
        var retScale = isBoss ? bs * 1.22 : 1;
        var retPulse = calmE ? 0.8 : (0.64 + 0.3 * Math.sin(time * 5.2 + phase));
        var retGrow = calmE ? 1 : (1 + 0.035 * Math.sin(time * 5.2 + phase));
        var retRx = 33 * retScale * retGrow;
        var retRy = 10.5 * (isBoss ? bs * 1.08 : 1) * retGrow;
        var retCy = y + 1;
        var retRingRgb = cbE ? '56,182,255' : '255,78,86';
        var retBrkRgb = cbE ? '255,204,51' : '255,214,96';
        var retArmX = 8.5 * Math.min(retScale, 1.5);
        var retArmY = 4.2 * Math.min(retScale, 1.5);
        var bx = retRx * 0.96, by = retRy * 1.18;
        ctx.save();
        ctx.globalAlpha *= alpha;
        // Subtle ground target ring
        ctx.strokeStyle = 'rgba(' + retRingRgb + ',' + (0.58 * retPulse).toFixed(3) + ')';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(x, retCy, retRx, retRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Four crisp corner brackets around ground footprint
        var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var rPass = 0; rPass < 2; rPass++) {
          ctx.strokeStyle = rPass === 0
            ? 'rgba(20,16,28,' + (0.62 * retPulse).toFixed(3) + ')'
            : 'rgba(' + retBrkRgb + ',' + (0.94 * retPulse).toFixed(3) + ')';
          ctx.lineWidth = rPass === 0 ? 4.2 : 2.1;
          for (var ci0 = 0; ci0 < 4; ci0++) {
            var sx0 = corners[ci0][0], sy0 = corners[ci0][1];
            var cx0 = x + sx0 * bx, cy0 = retCy + sy0 * by;
            ctx.beginPath();
            ctx.moveTo(cx0 - sx0 * retArmX, cy0);
            ctx.lineTo(cx0, cy0);
            ctx.lineTo(cx0, cy0 - sy0 * retArmY);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    var asc = (game && game.rules && game.rules.ascension) | 0;
    var hasAscBoss = !!(isBoss && asc > 0 && !e.dead && e.state !== 'DYING');
    var ascTier = hasAscBoss ? clamp(asc, 1, 5) : 0;

    if (isBoss && state !== 'DYING') {
      if (hasAscBoss) {
        var ascOuter = cbE ? '38,166,255' : '158,76,255';
        var ascGold = cbE ? '255,220,70' : '255,212,92';
        var ascPulse = calmE ? 0.65 : (0.55 + 0.35 * Math.sin(time * 4.2 + phase));
        var ascR = (44 + ascTier * 2.2 + (calmE ? 0 : 2.5 * Math.sin(time * 4.2 + phase))) * bs;
        ctx.save();
        ctx.translate(x, y - 1);
        ctx.scale(1, 0.34);
        var ascGlow = ctx.createRadialGradient(0, 0, 8 * bs, 0, 0, (56 + ascTier * 2.5) * bs);
        ascGlow.addColorStop(0, 'rgba(' + ascOuter + ',' + ((0.36 + 0.12 * ascPulse) * alpha).toFixed(3) + ')');
        ascGlow.addColorStop(0.65, 'rgba(' + ascOuter + ',' + ((0.18 + 0.08 * ascPulse) * alpha).toFixed(3) + ')');
        ascGlow.addColorStop(1, 'rgba(' + ascOuter + ',0)');
        ctx.fillStyle = ascGlow;
        ctx.beginPath(); ctx.arc(0, 0, (56 + ascTier * 2.5) * bs, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(' + ascOuter + ',' + ((0.52 + 0.32 * ascPulse) * alpha).toFixed(3) + ')';
        ctx.lineWidth = (2.8 + ascTier * 0.25) * bs;
        ctx.beginPath(); ctx.arc(0, 0, ascR, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(' + ascGold + ',' + ((0.58 + 0.32 * ascPulse) * alpha).toFixed(3) + ')';
        ctx.lineWidth = 1.8 * bs;
        ctx.beginPath(); ctx.arc(0, 0, (36 + ascTier * 1.8) * bs, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (elite) {
        var eg = ctx.createRadialGradient(x, y - 4, 4, x, y - 4, 44 * bs);
        eg.addColorStop(0, 'rgba(70,240,150,' + ((0.4 + 0.12 * ap) * alpha).toFixed(3) + ')'); eg.addColorStop(1, 'rgba(70,240,150,0)');
        ctx.save(); ctx.translate(x, y - 4); ctx.scale(1, 0.32); ctx.translate(-x, -(y - 4));
        ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(x, y - 4, 44 * bs, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (e.enraged) {
        var eRgb = cbE ? '255,155,20' : '255,65,30';
        var eRim = cbE ? '255,215,90' : '255,150,80';
        // Pulsing ground aura ring beneath the boss (high-contrast even in misty/dusk stages)
        ctx.save();
        ctx.translate(x, y - 2);
        ctx.scale(1, 0.34);
        var gag = ctx.createRadialGradient(0, 0, 8 * bs, 0, 0, 56 * bs);
        gag.addColorStop(0, 'rgba(' + eRgb + ',' + ((0.45 + 0.15 * ap) * alpha).toFixed(3) + ')');
        gag.addColorStop(0.65, 'rgba(' + eRgb + ',' + ((0.22 + 0.12 * ap) * alpha).toFixed(3) + ')');
        gag.addColorStop(1, 'rgba(' + eRgb + ',0)');
        ctx.fillStyle = gag;
        ctx.beginPath(); ctx.arc(0, 0, 56 * bs, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(' + eRim + ',' + ((0.55 + 0.35 * ap) * alpha).toFixed(3) + ')';
        ctx.lineWidth = (calmE ? 3 : 3.2 + 1.8 * ap) * bs;
        ctx.beginPath(); ctx.arc(0, 0, (40 + (calmE ? 2 : 6 * ap)) * bs, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,245,210,' + ((0.35 + 0.3 * ap) * alpha).toFixed(3) + ')';
        ctx.lineWidth = 1.8 * bs;
        ctx.beginPath(); ctx.arc(0, 0, (30 + (calmE ? 1 : 3 * ap)) * bs, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();

        // Body glow
        var ar = hgt * (0.72 + (calmE ? 0.02 : 0.06 * ap));
        var ag = ctx.createRadialGradient(x, bodyCy, hgt * 0.15, x, bodyCy, ar);
        ag.addColorStop(0, 'rgba(' + eRgb + ',' + (0.42 * alpha).toFixed(3) + ')');
        ag.addColorStop(0.6, 'rgba(' + (cbE ? '235,120,0' : '230,30,40') + ',' + ((0.18 + 0.1 * ap) * alpha).toFixed(3) + ')');
        ag.addColorStop(1, 'rgba(' + (cbE ? '220,100,0' : '200,20,40') + ',0)');
        ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(x, bodyCy, ar, 0, Math.PI * 2); ctx.fill();

        if (!calmE) {
          // Flame tongues licking up around the silhouette
          for (var fi = 0; fi < 7; fi++) {
            var fh = hash(fi * 13 + num(e.id, 0));
            var fk = (time * 1.4 + fh) % 1;
            var fxx = x - hgt * 0.36 + fh * hgt * 0.72;
            var fyy = y + lift - hgt * (0.15 + 0.85 * fk);
            ctx.fillStyle = cbE
              ? 'rgba(255,' + (155 + Math.floor(fh * 65)) + ',25,' + (0.55 * (1 - fk) * alpha).toFixed(3) + ')'
              : 'rgba(255,' + (90 + Math.floor(fh * 80)) + ',40,' + (0.55 * (1 - fk) * alpha).toFixed(3) + ')';
            ctx.beginPath(); ctx.ellipse(fxx, fyy, 4 + 3 * (1 - fk), 9 * (1 - fk) + 3, 0, 0, Math.PI * 2); ctx.fill();
          }
          // Rising ember & crown sparks
          for (var si = 0; si < 8; si++) {
            var sh = hash(si * 19 + num(e.id, 0) + 7);
            var sk = (time * 1.15 + sh) % 1;
            var sxx = x + (sh - 0.5) * hgt * 0.85 + Math.sin(time * 5 + si * 2.1) * 7;
            var syy = y + lift - hgt * (0.28 + 0.92 * sk);
            var sa2 = (1 - sk) * (sk < 0.15 ? sk / 0.15 : 1) * alpha;
            ctx.fillStyle = (si % 2 === 0 ? 'rgba(255,245,190,' : 'rgba(' + eRim + ',') + (0.9 * sa2).toFixed(3) + ')';
            if (si % 3 === 0) star4(ctx, sxx, syy, 3.2 + 3 * (1 - sk));
            else { ctx.beginPath(); ctx.arc(sxx, syy, 2 + 2.2 * (1 - sk), 0, Math.PI * 2); ctx.fill(); }
          }
        } else {
          // Reduced-motion fallback: subtle static crown ember glints
          ctx.fillStyle = 'rgba(' + eRim + ',' + (0.45 * alpha).toFixed(3) + ')';
          for (var ci = 0; ci < 3; ci++) {
            star4(ctx, x + (ci - 1) * hgt * 0.24, y + lift - hgt * 0.96 - (ci === 1 ? 8 : 0), 3.8);
          }
        }
      }
    }

    var overlays = [];
    if (elite) overlays.push({ color: ELITE_TINT, a: 0.42 });
    if (burning) overlays.push({ color: '#2a1408', a: 0.55 });
    if (slowed) overlays.push({ color: '#6fc6ff', a: 0.42 });
    if (isBoss && e.enraged && state !== 'DYING') overlays.push({ color: cbE ? '#ff9f1c' : '#ff2a1a', a: calmE ? 0.2 : (0.16 + 0.16 * ap) });
    if (e.raging && state !== 'DYING') overlays.push({ color: cbE ? '#ff9f1c' : '#ff2a1a', a: calmE ? 0.25 : 0.2 + 0.14 * ap });
    if (flash > 0) overlays.push({ color: '#ffffff', a: flash * 0.7 });
    if (pf > 0) overlays.push({ color: '#fff6e0', a: pf * 0.6 });
    if (deathFlash > 0) overlays.push({ color: '#ffffff', a: deathFlash });
    if (e.stats && e.stats.fade && state !== 'DYING' && BB.Challenges && game && game.hz) { // Phantoms fade in and out
      var seen = BB.Challenges.isFaded(game, e) ? 0.34 : 1;
      e.seenA = e.seenA == null || calmE ? seen : e.seenA + clamp(seen - e.seenA, -0.06, 0.06);
      alpha *= e.seenA;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    // Paddlers float: everything below the swim ring is under the waterline. Skimmers stand on the surface.
    var depth = e.waterWalk && !isBoss && type !== 'skimmer' && e.inWater ? waterDepth(game, row, x) : 0;
    if (depth > 0) {
      ctx.beginPath(); ctx.rect(x - 110, y - 220, 220, 220 + 4); ctx.clip();
      sink += depth * 20;
    }
    ctx.translate(x + ox, y + lift + sink);
    ctx.rotate(rot);
    if (lean) ctx.transform(1, 0, lean, 1, 0, 0); // shear: enemies face left, so positive leans forward
    ctx.scale(s * sx, s * sy);
    if (imgOk(img)) this._sprite(ctx, img, key, overlays);
    else {
      ctx.fillStyle = burning ? '#3b2630' : (slowed ? '#7d8fd8' : (isBoss ? '#6b3fa0' : '#7d50b4')); ctx.strokeStyle = '#24132f'; ctx.lineWidth = 4;
      roundRect(ctx, -30, -96, 60, 94, 26); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#efff7a'; ctx.beginPath(); ctx.arc(-16, -62, 6, 0, Math.PI * 2); ctx.arc(2, -64, 6, 0, Math.PI * 2); ctx.fill();
    }
    if (BB.Winter) BB.Winter.carry(ctx, ((C().ENEMIES || {})[type] || {}).carries); // Christmas tree or present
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
      var held = HELD_POS[armor.kind];
      if (held) ctx.translate(held.x, held.y); // held in front of the body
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

    // Ascension crown diamond glints (1..5 scaled by ascension tier)
    if (hasAscBoss) {
      var crownStroke = cbE ? 'rgba(16,105,215,0.95)' : 'rgba(116,42,215,0.92)';
      var crownFill = cbE ? '#ffe866' : '#ffd86b';
      for (var di = 0; di < ascTier; di++) {
        var spread = ascTier > 1 ? (di / (ascTier - 1) - 0.5) * 2 : 0;
        var gx = x + spread * (16 + ascTier * 5) * bs;
        var arch = (1 - spread * spread) * 7 * bs;
        var bobD = calmE ? 0 : Math.sin(time * 3.6 + phase + di * 1.15) * 2.8;
        var gy = y + lift - hgt * 0.98 - 8 * bs - arch + bobD;
        var dr = (3.4 + ascTier * 0.28) * Math.min(bs, 1.35);
        var da = (calmE ? 0.88 : (0.72 + 0.26 * Math.sin(time * 4.8 + phase + di * 0.9))) * alpha;
        ctx.save();
        ctx.globalAlpha *= clamp(da, 0, 1);
        ctx.fillStyle = crownFill;
        ctx.strokeStyle = crownStroke;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(gx, gy - dr * 1.35);
        ctx.lineTo(gx + dr * 0.88, gy);
        ctx.lineTo(gx, gy + dr * 1.35);
        ctx.lineTo(gx - dr * 0.88, gy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,250,0.92)';
        ctx.beginPath(); ctx.arc(gx, gy, 1.2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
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
    if ((e.torch || e.mending || e.puffW > 0 || e.pyre) && state !== 'DYING' && this._heatOn) this._heatOn(ctx, e, x, y + lift, 100 * s, time);
    if ((e.holdT > 0 || e.poisonT > 0) && state !== 'DYING' && this._ailments) this._ailments(ctx, e, x, y + lift, 100 * s, time);
    // hp bar (only after damage)
    var hp = num(e.hp, 0), maxHp = num(e.maxHp, 0);
    var armorDamaged = armor && armor.maxHp && armor.hp < armor.maxHp;
    if (state !== 'DYING' && maxHp > 0 && (hp < maxHp || armorDamaged)) {
      var topY = isBoss ? y + lift - hgt - 16 : y + lift - (key === 'en-hopper' ? 124 : 112) * s;
      hpBar(ctx, x, topY, isBoss ? 70 : 40, hp / maxHp, isBoss ? (e.enraged ? (cbE ? '#ff9f1c' : '#ff5a3c') : '#d27bff') : '#c46bff',
            armor && armor.maxHp ? armor.hp / armor.maxHp : null);
    }
  };

  // ---------------------------------------------------------------- projectiles
  Renderer.prototype._projectile = function (ctx, p, alpha, time) {
    if (p.dead) return;
    var type = p.type === 'frost' || p.type === 'prism' || p.type === 'shard' || p.type === 'coal' || p.type === 'flame' || p.type === 'rust' ? p.type : 'seed';
    var step = num(C().SIM_STEP, 1 / 60);
    var x = num(p.x, 0) + num(p.vx, 0) * step * clamp(alpha, 0, 1), y = num(p.y, 0);
    var gy = rowY(num(p.row, 0));
    if (type === 'coal' && p.landX != null) { // lobbed: a high arc that ends on the ground
      var arc = clamp((x - p.fromX) / Math.max(1, p.landX - p.fromX), 0, 1);
      y += arc * (gy - 14 - y) - Math.sin(arc * Math.PI) * Math.min(150, 50 + (p.landX - p.fromX) * 0.22);
    }
    shadow(ctx, x, gy, 9, 3, 0.8);
    var key = 'proj-' + type, img = asset(key);
    soft(ctx, p.poison ? '186,110,255' : p.pierce ? '150,226,255' : type === 'frost' ? '150,225,255' : type === 'prism' ? '244,190,255' : type === 'shard' ? '210,240,255' : type === 'coal' || type === 'flame' || type === 'rust' ? '255,150,60' : '205,255,120', x, y, p.hold ? 38 : 24, p.hold ? 32 : 20, p.poison || p.hold ? 0.85 : 0.6);
    if (type === 'frost') {
      // icy trail
      for (var i = 1; i <= 4; i++) {
        ctx.fillStyle = 'rgba(200,240,255,' + (0.5 - i * 0.1).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - i * 8, y + Math.sin(time * 20 + i) * 1.5, 5 - i * 0.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (type === 'coal' || type === 'flame') {
      for (var j = 1; j <= 4; j++) { // sparks and a wisp of smoke
        ctx.fillStyle = type === 'coal' && j > 2 ? 'rgba(80,66,70,' + (0.5 - j * 0.09).toFixed(3) + ')' : 'rgba(255,' + (190 - j * 26) + ',70,' + (0.75 - j * 0.14).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x - j * 9, y + Math.sin(time * 18 + j * 2) * 2.4 - (type === 'coal' ? j * 1.5 : 0), 6 - j * 0.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (type === 'prism' || type === 'shard') {
      // light trail in three bands
      var dir = num(p.vx, 1) < 0 ? 1 : -1;
      ['255,150,214', '255,246,168', '143,224,255'].forEach(function (rgb, k) {
        ctx.strokeStyle = 'rgba(' + rgb + ',0.65)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x + dir * 8, y + (k - 1) * 3); ctx.lineTo(x + dir * 38, y + (k - 1) * 5); ctx.stroke();
      });
    } else {
      // tapered streak
      ctx.fillStyle = 'rgba(225,255,170,0.5)';
      ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.quadraticCurveTo(x - 16, y - 4, x - 36, y); ctx.quadraticCurveTo(x - 16, y + 4, x, y + 7); ctx.closePath(); ctx.fill();
    }
    ctx.translate(x, y);
    if (type === 'coal') ctx.rotate(time * 9 + num(p.id, 0));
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
  /** Seed packet dropped by a Gloomling: a paper bag with the crop on its label. */
  Renderer.prototype._seedPacket = function (ctx, p, time) {
    var x = num(p.x, 0), y = num(p.y, 0), rest = p.state === 'RESTING';
    var bob = rest ? Math.sin(num(p.age, 0) * 3.4) * 4 : 0;
    ctx.globalAlpha = p.state === 'COLLECTING' ? clamp(num(p.alpha, 1), 0, 1) : 1;
    if (rest) shadow(ctx, x, y + 32, 20, 5, 0.8);
    soft(ctx, '255,240,140', x, y + bob, 50 + Math.sin(time * 4) * 4, 50 + Math.sin(time * 4) * 4, 0.75);
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(Math.sin(time * 2.6 + num(p.id, 0)) * 0.1);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#4a2810';
    ctx.fillStyle = '#f7e3b0'; roundRect(ctx, -20, -25, 40, 52, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5fb544'; ctx.fillRect(-18.5, -23.5, 37, 11);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(-18.5, -23.5, 37, 3);
    ctx.fillStyle = '#fffdf2'; ctx.beginPath(); ctx.ellipse(0, 7, 15.5, 16, 0, 0, Math.PI * 2); ctx.fill();
    var img = asset('def-' + p.seedId);
    if (imgOk(img)) {
      var h = 29, w = h * (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
      ctx.drawImage(img, -w / 2, 7 - h / 2, w, h);
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (var i = 0; i < 3; i++) {
      var a = time * 2 + i * 2.1;
      star4(ctx, x + Math.cos(a) * 32, y + bob + Math.sin(a) * 32, 3 + Math.abs(Math.sin(time * 5 + i)) * 3);
    }
  };

  Renderer.prototype._pickup = function (ctx, p, time) {
    if (p.source === 'seed') { this._seedPacket(ctx, p, time); return; }
    if (p.source === 'star') { if (this._starPickup) this._starPickup(ctx, p, time); return; }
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
    // jelly wobble at rest, stretched while falling
    var jel = state === 'RESTING' ? Math.cos(age * 6) * 0.06 : (state === 'FALLING' ? 0.09 : 0);
    ctx.scale(sc * (1 - jel), sc * (1 + jel));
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
        // impact flash + ring
        if (t < 0.5) soft(ctx, '255,255,225', x, y, 26, 26, 0.9 * (1 - t * 2));
        ctx.strokeStyle = 'rgba(255,255,235,' + (0.85 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 3 * (1 - t) + 0.5;
        ctx.beginPath(); ctx.arc(x, y, 6 + 20 * (1 - (1 - t) * (1 - t)), 0, Math.PI * 2); ctx.stroke();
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
      case 'pop': { // a Gloomling bursts into ooze
        var ps = num(f.scale, 1), pe = 1 - Math.pow(1 - t, 3), ptt = t * life;
        if (t < 0.4) soft(ctx, '235,215,255', x, y, 60 * ps, 60 * ps, 0.85 * (1 - t / 0.4));
        ctx.strokeStyle = 'rgba(205,165,255,' + (0.8 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 6 * (1 - t) + 0.5;
        ctx.beginPath(); ctx.arc(x, y, (12 + 46 * pe) * ps, 0, Math.PI * 2); ctx.stroke();
        for (i = 0; i < 14; i++) {
          a = hash(seed + i * 3) * Math.PI * 2;
          var pv = (70 + hash(seed + i * 5) * 130) * ps;
          var bx = x + Math.cos(a) * pv * ptt, by = y + Math.sin(a) * pv * ptt - 60 * ptt + 380 * ptt * ptt;
          var br = (3 + hash(seed + i * 7) * 5) * ps * (1 - t * 0.7);
          ctx.fillStyle = (i % 4 === 0 ? 'rgba(150,225,150,' : (i % 2 ? 'rgba(122,92,205,' : 'rgba(160,125,235,')) + (1 - t * t).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,250,205,' + (1 - t).toFixed(3) + ')';
        for (i = 0; i < 4; i++) {
          a = i * Math.PI / 2 + hash(seed) * 2;
          star4(ctx, x + Math.cos(a) * 44 * pe * ps, y + Math.sin(a) * 38 * pe * ps, 7 * (1 - t) + 1);
        }
        break;
      }
      case 'bolt': { // lightning from the top of the lawn to a Gloomling
        var top = C().LAWN_Y - 8, bp;
        soft(ctx, '225,225,255', x, y - 40, 110, 110, 0.9 * (1 - t));
        ctx.lineJoin = 'round'; ctx.globalAlpha = (1 - t) * (t > 0.25 && t < 0.4 ? 0.4 : 1);
        for (bp = 0; bp < 2; bp++) {
          ctx.strokeStyle = bp ? '#ffffff' : 'rgba(150,160,255,0.7)'; ctx.lineWidth = bp ? 4 : 12;
          ctx.beginPath(); ctx.moveTo(x + 30, top);
          for (i = 1; i < 7; i++) ctx.lineTo(x + 30 * (1 - i / 7) + (hash(seed + i) - 0.5) * 46, top + (y - 40 - top) * i / 7);
          ctx.lineTo(x, y - 40); ctx.stroke();
        }
        break;
      }
      case 'flash': { // Lumen Bulb super: light sweeps the whole lawn
        soft(ctx, '255,246,190', x, y, 200 + 1100 * t, 200 + 800 * t, 0.9 * (1 - t));
        break;
      }
      case 'super': { // Super Bloom: light column, ring and a burst of petals
        var se = 1 - Math.pow(1 - t, 3), stt = t * life;
        soft(ctx, '255,235,130', x, y - 60, 70 * (1 - t * 0.5), 150, 0.9 * (1 - t));
        ctx.strokeStyle = 'rgba(255,225,90,' + (1 - t).toFixed(3) + ')'; ctx.lineWidth = 9 * (1 - t) + 1;
        ctx.beginPath(); ctx.ellipse(x, y - 4, 20 + 105 * se, 8 + 40 * se, 0, 0, Math.PI * 2); ctx.stroke();
        for (i = 0; i < 18; i++) {
          a = i / 18 * Math.PI * 2 + hash(seed + i);
          var sv = 90 + hash(seed + i * 3) * 130;
          ctx.save();
          ctx.translate(x + Math.cos(a) * sv * stt, y - 50 + Math.sin(a) * sv * stt * 0.8 + 90 * stt * stt);
          ctx.rotate(a + stt * 6);
          ctx.fillStyle = (i % 3 === 0 ? 'rgba(255,240,150,' : i % 3 === 1 ? 'rgba(255,143,196,' : 'rgba(180,255,140,') + (1 - t * t).toFixed(3) + ')';
          ctx.beginPath(); ctx.ellipse(0, 0, 8, 4.2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'plant': { // soil clods and leaves kicked up by a new sprout
        if (num(f.t, 0) < 0) break; // waits for the sprout to land
        var ge = 1 - Math.pow(1 - t, 3), gt = t * life;
        ctx.strokeStyle = 'rgba(235,255,170,' + (0.75 * (1 - t)).toFixed(3) + ')';
        ctx.lineWidth = 4 * (1 - t) + 0.5;
        ctx.beginPath(); ctx.ellipse(x, y, 20 + 34 * ge, 7 + 11 * ge, 0, 0, Math.PI * 2); ctx.stroke();
        for (i = 0; i < 12; i++) {
          var dir = (i / 11 - 0.5) * 2, up = 90 + hash(seed + i) * 90;
          var cx0 = x + dir * (16 + 95 * gt), cy0 = y - up * gt + 420 * gt * gt;
          ctx.save();
          ctx.translate(cx0, Math.min(cy0, y + 6));
          ctx.rotate(hash(seed + i * 2) * 6 + gt * 7);
          ctx.fillStyle = (i % 3 === 0 ? 'rgba(140,215,85,' : 'rgba(112,74,42,') + (1 - t * t).toFixed(3) + ')';
          ctx.beginPath();
          if (i % 3 === 0) ctx.ellipse(0, 0, 6, 2.6, 0, 0, Math.PI * 2); else ctx.arc(0, 0, 2 + hash(seed + i * 4) * 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'armorPop': {
        var akey = ARMOR_KEY[f.kind] || 'armor-cap';
        var img = asset(akey);
        var asc = SPRITE_SCALE.enemy * (f.kind === 'crown' || f.kind === 'bloom' || f.kind === 'icecrown' ? 1.35 : 1);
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
      case 'comboPop': {
        var cpText = f.text != null ? String(f.text) : '';
        var cpFever = !!f.fever;
        var cpCalm = setting('reducedMotion', false);
        var cpCb = setting('colorblind', false);
        var cpFade = 1 - t;
        var cpEase = 1 - Math.pow(cpFade, 3);
        var cpAlpha = t < 0.12 ? clamp(t / 0.12, 0, 1) : (t > 0.65 ? clamp((1 - t) / 0.35, 0, 1) : 1);

        if (cpFever) {
          var ringRgb = cpCb ? '255,214,48' : '255,176,42';
          var rayRgb = cpCb ? '255,244,150' : '255,232,126';
          if (cpCalm) {
            soft(ctx, ringRgb, x, y - 24, 58, 34, 0.42 * cpFade);
          } else {
            soft(ctx, rayRgb, x, y, 42 + 48 * cpEase, 42 + 48 * cpEase, 0.55 * cpFade);
            var cpRingR = 16 + 68 * cpEase;
            ctx.save();
            ctx.strokeStyle = 'rgba(' + ringRgb + ',' + (0.9 * cpFade).toFixed(3) + ')';
            ctx.lineWidth = 6 * cpFade + 1.5;
            ctx.beginPath(); ctx.arc(x, y, cpRingR, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = 'rgba(' + rayRgb + ',' + (0.85 * cpFade).toFixed(3) + ')';
            ctx.lineWidth = 2.4 * cpFade + 0.8;
            ctx.beginPath(); ctx.arc(x, y, cpRingR * 0.78, 0, Math.PI * 2); ctx.stroke();

            ctx.lineCap = 'round';
            for (i = 0; i < 8; i++) {
              a = (i / 8) * Math.PI * 2 + (hash(seed) - 0.5) * 0.25;
              var r0 = 14 + 26 * cpEase;
              var r1 = 28 + 64 * cpEase;
              var sx0 = x + Math.cos(a) * r0, sy0 = y + Math.sin(a) * r0;
              var sx1 = x + Math.cos(a) * r1, sy1 = y + Math.sin(a) * r1;
              ctx.strokeStyle = 'rgba(' + rayRgb + ',' + (0.88 * cpFade).toFixed(3) + ')';
              ctx.lineWidth = (i % 2 === 0 ? 3.2 : 2.2) * cpFade + 0.8;
              ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(sx1, sy1); ctx.stroke();
              ctx.fillStyle = 'rgba(255,252,220,' + (0.95 * cpFade).toFixed(3) + ')';
              star4(ctx, sx1, sy1, (i % 2 === 0 ? 6.5 : 4.5) * cpFade + 1.2);
            }
            ctx.restore();
          }
        } else if (cpCalm) {
          soft(ctx, cpCb ? '255,224,90' : '255,212,96', x, y - 20, 40, 22, 0.28 * cpFade);
        }

        if (!cpText) break;
        var cpRise = cpCalm ? (16 + 24 * t) : (52 * (1 - Math.pow(1 - t, 2)));
        var cpY = y - cpRise;
        var cpScale = cpCalm
          ? 1
          : (t < 0.16 ? (0.55 + (t / 0.16) * 0.62) : (t < 0.30 ? (1.17 - ((t - 0.16) / 0.14) * 0.17) : 1));
        var cpSize = num(f.size, cpFever ? 30 : 23);
        var cpFill = cpFever
          ? (cpCb ? '#ffe84d' : '#ff9f2e')
          : (cpCb ? '#ffe266' : '#ffd85c');

        ctx.save();
        ctx.globalAlpha *= cpAlpha;
        ctx.translate(x, cpY);
        ctx.scale(cpScale, cpScale);
        ctx.font = 'bold ' + cpSize + 'px ' + (cpFever ? HEAD : FONT);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = cpFever ? 6.5 : 5;
        ctx.strokeStyle = '#3b210e';
        ctx.strokeText(cpText, 0, 0);
        ctx.fillStyle = cpFill;
        ctx.fillText(cpText, 0, 0);
        ctx.restore();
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
        // telegraph: urgency-shifted tile, pulsing ground crosshair/brackets, shrinking radial countdown ring
        var tile = fxTile(f);
        var tt3 = t * life;
        var rem = 1 - t; // 1 -> 0 shrinking inward as impact approaches
        var c3 = C();
        var P3 = pal();
        var cb3 = setting('colorblind', false);
        var calm3 = setting('reducedMotion', false);
        var pr = calm3 ? 0.55 : (0.5 + 0.5 * Math.sin(tt3 * (12 + 26 * t)));
        // Urgency color shift: amber->vivid orange in colorblind mode; warm orange-red->hot crimson normally
        var urgRgb = cb3
          ? '255,' + Math.round(195 - 75 * t) + ',' + Math.round(50 - 50 * t)
          : '255,' + Math.round(115 - 83 * t) + ',' + Math.round(48 - 24 * t);
        var hiRgb = cb3
          ? '255,' + Math.round(236 - 16 * t) + ',' + Math.round(170 + 45 * t)
          : '255,' + Math.round(220 + 25 * t) + ',' + Math.round(180 + 50 * t);

        // Threatened tile wash & border
        ctx.fillStyle = 'rgba(' + urgRgb + ',' + ((0.14 + 0.24 * pr) * (0.65 + 0.35 * t)).toFixed(3) + ')';
        roundRect(ctx, tile.x0 + 4, tile.y0 + 4, c3.TILE_W - 8, c3.TILE_H - 8, 12); ctx.fill();
        ctx.strokeStyle = 'rgba(' + urgRgb + ',' + (0.62 + 0.36 * pr).toFixed(3) + ')';
        ctx.lineWidth = 2.8 + (calm3 ? 0.8 : 2 * pr);
        ctx.setLineDash([12, 8]);
        if (!calm3) ctx.lineDashOffset = -tt3 * 40;
        ctx.stroke();
        ctx.setLineDash([]);

        // Corner brackets (tighten slightly inward as impact nears)
        var inset = 8 + (calm3 ? 2 : (2 + 4 * t));
        var bx0 = tile.x0 + inset, by0 = tile.y0 + inset;
        var bx1 = tile.x0 + c3.TILE_W - inset, by1 = tile.y0 + c3.TILE_H - inset, bk = 14;
        ctx.strokeStyle = 'rgba(' + hiRgb + ',' + (0.58 + 0.4 * pr).toFixed(3) + ')';
        ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx0, by0 + bk); ctx.lineTo(bx0, by0); ctx.lineTo(bx0 + bk, by0);
        ctx.moveTo(bx1 - bk, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by0 + bk);
        ctx.moveTo(bx1, by1 - bk); ctx.lineTo(bx1, by1); ctx.lineTo(bx1 - bk, by1);
        ctx.moveTo(bx0 + bk, by1); ctx.lineTo(bx0, by1); ctx.lineTo(bx0, by1 - bk);
        ctx.stroke();

        // Ground center coordinates
        var gcx = tile.cx, gcy = tile.cy - 4;

        // Growing impact shadow
        var srx = 10 + 34 * t;
        ctx.fillStyle = 'rgba(25,8,20,' + (0.22 + 0.4 * t).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(gcx, gcy, srx, srx * 0.36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(25,8,20,' + (0.25 * t).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(gcx, gcy, srx * 0.55, srx * 0.2, 0, 0, Math.PI * 2); ctx.fill();

        // Pulsing ground crosshair on the threatened tile
        var chOuter = 36 + (calm3 ? 0 : 3 * pr), chInner = 11;
        ctx.strokeStyle = 'rgba(' + hiRgb + ',' + (0.5 + 0.42 * pr).toFixed(3) + ')';
        ctx.lineWidth = 2.4; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(gcx - chOuter, gcy); ctx.lineTo(gcx - chInner, gcy);
        ctx.moveTo(gcx + chInner, gcy); ctx.lineTo(gcx + chOuter, gcy);
        ctx.moveTo(gcx, gcy - chOuter * 0.44); ctx.lineTo(gcx, gcy - chInner * 0.44);
        ctx.moveTo(gcx, gcy + chInner * 0.44); ctx.lineTo(gcx, gcy + chOuter * 0.44);
        ctx.stroke();

        // Crisp shrinking radial countdown ring centered on the target tile
        ctx.save();
        ctx.translate(gcx, gcy);
        ctx.scale(1, 0.52);
        // Outer reference boundary
        ctx.strokeStyle = 'rgba(' + urgRgb + ',0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.stroke();
        // Shrinking countdown ring (rem = 1 - t/life)
        var ringR = 7 + 37 * rem;
        ctx.strokeStyle = 'rgba(' + urgRgb + ',' + (0.85 + 0.15 * t).toFixed(3) + ')';
        ctx.lineWidth = 4.5 + 2.5 * t;
        ctx.beginPath(); ctx.arc(0, 0, ringR, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(' + hiRgb + ',' + (0.8 + 0.2 * t).toFixed(3) + ')';
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, 0, ringR, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();

        // Warning badge above the tile (static under reducedMotion)
        var wy = tile.y0 + 18 + (calm3 ? 0 : Math.sin(tt3 * 10) * 3);
        ctx.fillStyle = cb3 ? (t > 0.65 ? '#ff7b00' : P3.warnHex) : (t > 0.65 ? '#ff1f1f' : P3.warnHex);
        ctx.strokeStyle = '#3a0c0c'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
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
      case 'breathWarn':
      case 'breath':
        if (this._breathFx) this._breathFx(ctx, f, t, time);
        break;
      case 'starburst': case 'warp': case 'starbeam': case 'watering': case 'timestop':
        if (this._orbitFx) this._orbitFx(ctx, f, t, time);
        break;
      case 'lance': case 'hex':
        if (this._gloomFx) this._gloomFx(ctx, f, t, time);
        break;
      case 'ash': case 'fire': case 'fireWarn': case 'puff': case 'gust':
        if (this._emberFx) this._emberFx(ctx, f, t, time);
        break;
      case 'splash': {
        // someone goes in or comes out of the water: rings and droplets
        ctx.strokeStyle = 'rgba(225,248,255,' + (0.9 * (1 - t)).toFixed(3) + ')'; ctx.lineWidth = 3 * (1 - t) + 1;
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.32);
        ctx.beginPath(); ctx.arc(0, 0, 18 + 44 * t, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 8 + 28 * t, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = 'rgba(190,236,250,' + (1 - t).toFixed(3) + ')';
        for (i = 0; i < 14; i++) {
          a = -Math.PI / 2 + (hash(seed + i) - 0.5) * 2.2;
          var spv = 120 + hash(seed + 20 + i) * 150, st1 = t * life;
          var sdy = y - 6 + Math.sin(a) * spv * st1 + 480 * st1 * st1;
          if (sdy > y + 4) continue;
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * spv * st1, sdy, 3.5, 0, Math.PI * 2); ctx.fill();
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
      case 'blessing': {
        var bCalm = setting('reducedMotion', false);
        var bCb = setting('colorblind', false);
        var bFade = 1 - t;
        var bEase = 1 - Math.pow(bFade, 3);
        var bR = num(f.r, 110);
        var bEmRgb = bCb ? '90,210,255' : '90,225,145';
        var bGoldRgb = '255,222,110';

        // Soft radial golden-emerald glow fading smoothly over f.life
        var bGlowR = bCalm ? bR * 0.85 : (bR * (0.45 + 0.75 * bEase));
        var bg = ctx.createRadialGradient(x, y, 4, x, y, bGlowR);
        bg.addColorStop(0, 'rgba(255,250,210,' + (0.65 * bFade).toFixed(3) + ')');
        bg.addColorStop(0.45, 'rgba(' + bGoldRgb + ',' + (0.38 * bFade).toFixed(3) + ')');
        bg.addColorStop(0.8, 'rgba(' + bEmRgb + ',' + (0.22 * bFade).toFixed(3) + ')');
        bg.addColorStop(1, 'rgba(' + bEmRgb + ',0)');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(x, y, bGlowR, 0, Math.PI * 2); ctx.fill();

        if (bCalm) {
          // Reduced motion: clean static-fade radial glow ring without spinning motes
          ctx.strokeStyle = 'rgba(' + bGoldRgb + ',' + (0.85 * bFade).toFixed(3) + ')';
          ctx.lineWidth = 5 * bFade + 1.5;
          ctx.beginPath(); ctx.arc(x, y, bR * 0.62, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + bEmRgb + ',' + (0.65 * bFade).toFixed(3) + ')';
          ctx.lineWidth = 2.5 * bFade + 1;
          ctx.beginPath(); ctx.arc(x, y, bR * 0.76, 0, Math.PI * 2); ctx.stroke();
        } else {
          // Radiant expanding golden-emerald garden halo rings
          var ringOuter = 18 + bR * bEase;
          var ringInner = 10 + bR * 0.72 * bEase;
          ctx.strokeStyle = 'rgba(' + bEmRgb + ',' + (0.75 * bFade).toFixed(3) + ')';
          ctx.lineWidth = 7 * bFade + 1.5;
          ctx.beginPath(); ctx.arc(x, y, ringOuter, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + bGoldRgb + ',' + (0.9 * bFade).toFixed(3) + ')';
          ctx.lineWidth = 4 * bFade + 1;
          ctx.beginPath(); ctx.arc(x, y, ringInner, 0, Math.PI * 2); ctx.stroke();

          // 12 floating golden leaf/petal motes radiating outward along a gentle spiral with sparkle glints
          for (i = 0; i < 12; i++) {
            var baseA = (i / 12) * Math.PI * 2 + hash(seed + i) * 0.25;
            var spiralA = baseA + t * 1.45;
            var dist = 14 + bR * (0.82 + hash(seed + i + 17) * 0.36) * bEase;
            var mx = x + Math.cos(spiralA) * dist;
            var my = y + Math.sin(spiralA) * dist - t * 18;
            var mAlpha = 1 - t * t;
            ctx.save();
            ctx.translate(mx, my);
            ctx.rotate(spiralA + t * 3.5);
            ctx.fillStyle = (i % 3 === 0 ? 'rgba(' + bEmRgb + ',' : 'rgba(' + bGoldRgb + ',') + (0.9 * mAlpha).toFixed(3) + ')';
            ctx.beginPath();
            ctx.ellipse(0, 0, 6.5 * (1 - t * 0.35), 3.2 * (1 - t * 0.35), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            if (i % 2 === 0) {
              var glint = 0.5 + 0.5 * Math.sin(time * 14 + i * 1.7);
              ctx.fillStyle = 'rgba(255,252,220,' + ((0.55 + 0.45 * glint) * bFade).toFixed(3) + ')';
              star4(ctx, mx, my, (2.2 + 3.2 * glint) * (1 - t * 0.4));
            }
          }
        }
        break;
      }
      case 'synergy': {
        var sCalm = setting('reducedMotion', false);
        var sCb = setting('colorblind', false);
        var sFade = 1 - t;
        var sEase = 1 - Math.pow(sFade, 3);
        var sR = num(f.r, 56);
        var sOuterRgb = sCb ? '255,205,45' : '105,238,225';
        var sInnerRgb = sCb ? '255,246,190' : '255,224,118';

        if (sCalm) {
          // Reduced motion: static-fade translucent ring without motion or rising sparks
          ctx.strokeStyle = 'rgba(' + sOuterRgb + ',' + (0.68 * sFade).toFixed(3) + ')';
          ctx.lineWidth = 4 * sFade + 1;
          ctx.beginPath(); ctx.ellipse(x, y, sR * 0.78, sR * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + sInnerRgb + ',' + (0.78 * sFade).toFixed(3) + ')';
          ctx.lineWidth = 1.8 * sFade + 0.6;
          ctx.beginPath(); ctx.ellipse(x, y, sR * 0.64, sR * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
        } else {
          // Expanding translucent cyan-gold ring
          var sRx = 16 + sR * sEase;
          var sRy = 6 + sR * 0.34 * sEase;
          ctx.strokeStyle = 'rgba(' + sOuterRgb + ',' + (0.72 * sFade).toFixed(3) + ')';
          ctx.lineWidth = 5 * sFade + 1;
          ctx.beginPath(); ctx.ellipse(x, y, sRx, sRy, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + sInnerRgb + ',' + (0.85 * sFade).toFixed(3) + ')';
          ctx.lineWidth = 2.2 * sFade + 0.6;
          ctx.beginPath(); ctx.ellipse(x, y, sRx * 0.82, sRy * 0.82, 0, 0, Math.PI * 2); ctx.stroke();

          // 6 gentle rising sparkle diamonds
          var sPop = t < 0.15 ? (t / 0.15) : 1;
          for (i = 0; i < 6; i++) {
            a = (i / 6) * Math.PI * 2 + hash(seed + i) * 0.45;
            var sDist = 18 + (16 + hash(seed + i + 7) * 14) * sEase;
            var sx0 = x + Math.cos(a) * sDist;
            var sy0 = y - 6 + Math.sin(a) * sDist * 0.32 - t * (34 + hash(seed + i + 13) * 24);
            var sDr = (3.4 + hash(seed + i + 19) * 2.2) * (1 - t * 0.35);
            var sAlpha = sFade * sPop;
            ctx.fillStyle = (i % 2 === 0 ? 'rgba(' + sInnerRgb + ',' : 'rgba(' + sOuterRgb + ',') + (0.92 * sAlpha).toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(sx0, sy0 - sDr * 1.35);
            ctx.lineTo(sx0 + sDr, sy0);
            ctx.lineTo(sx0, sy0 + sDr * 1.35);
            ctx.lineTo(sx0 - sDr, sy0);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,248,' + (0.85 * sAlpha).toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(sx0, sy0, sDr * 0.32, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      }
      case 'confetti': {
        var cCalm = setting('reducedMotion', false);
        var cCb = setting('colorblind', false);
        var cR = num(f.r, 150);
        if (cCalm) {
          // Reduced motion: clean static-fade radial golden halo glow
          var cFadeCalm = 1 - t;
          var cgCalm = ctx.createRadialGradient(x, y, 6, x, y, cR);
          cgCalm.addColorStop(0, 'rgba(255,250,215,' + (0.62 * cFadeCalm).toFixed(3) + ')');
          cgCalm.addColorStop(0.45, 'rgba(255,216,96,' + (0.36 * cFadeCalm).toFixed(3) + ')');
          cgCalm.addColorStop(0.8, 'rgba(255,192,72,' + (0.14 * cFadeCalm).toFixed(3) + ')');
          cgCalm.addColorStop(1, 'rgba(255,192,72,0)');
          ctx.fillStyle = cgCalm;
          ctx.beginPath(); ctx.arc(x, y, cR, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,222,110,' + (0.8 * cFadeCalm).toFixed(3) + ')';
          ctx.lineWidth = 4 * cFadeCalm + 1.2;
          ctx.beginPath(); ctx.arc(x, y, cR * 0.62, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,248,210,' + (0.6 * cFadeCalm).toFixed(3) + ')';
          ctx.lineWidth = 2 * cFadeCalm + 0.8;
          ctx.beginPath(); ctx.arc(x, y, cR * 0.48, 0, Math.PI * 2); ctx.stroke();
        } else {
          var ctt = t * life;
          var cDrag = (1 - Math.exp(-ctt * 2.2)) / 2.2;
          if (t < 0.35) {
            soft(ctx, '255,232,140', x, y, cR * (0.65 + t), cR * (0.65 + t), 0.55 * (1 - t / 0.35));
          }
          var cPal = cCb
            ? ['255,214,64', '64,168,255', '255,158,36', '248,250,255']
            : ['255,214,82', '255,134,104', '255,152,202', '124,226,154', '120,206,255'];
          var cAlpha = t < 0.08 ? (t / 0.08) : (t > 0.68 ? clamp((1 - t) / 0.32, 0, 1) : 1);
          for (i = 0; i < 24; i++) {
            a = (i / 24) * Math.PI * 2 + (hash(seed + i * 3) - 0.5) * 0.36;
            var cvx = Math.cos(a) * (105 + hash(seed + i * 5) * 165);
            var cvy = Math.sin(a) * (75 + hash(seed + i * 11) * 105) - (70 + hash(seed + i * 13) * 65);
            var cSway = Math.sin(ctt * (3.2 + hash(seed + i * 7) * 2.4) + i * 1.5) * (8 + 12 * t);
            var cpx = x + cvx * cDrag + cSway;
            var cpy = y + cvy * cDrag + (68 + hash(seed + i * 17) * 44) * ctt * Math.min(1, t * 2.2);
            var cTumble = hash(seed + i * 19) * Math.PI * 2 + ctt * (2.6 + hash(seed + i * 23) * 3.4) * (i % 2 ? 1 : -1);
            var cFlip = 0.45 + 0.55 * Math.abs(Math.cos(ctt * (3.5 + hash(seed + i * 29) * 2.5) + i));
            var cpw = 6.2 + hash(seed + i * 31) * 3.8;
            var cph = (3.0 + hash(seed + i * 37) * 2.0) * cFlip;
            ctx.save();
            ctx.translate(cpx, cpy);
            ctx.rotate(cTumble);
            ctx.fillStyle = 'rgba(' + cPal[i % cPal.length] + ',' + (0.94 * cAlpha).toFixed(3) + ')';
            ctx.beginPath();
            if (i % 3 === 0) {
              ctx.moveTo(-cpw, 0);
              ctx.quadraticCurveTo(0, -cph * 1.35, cpw, 0);
              ctx.quadraticCurveTo(0, cph * 1.35, -cpw, 0);
              ctx.closePath();
            } else {
              ctx.ellipse(0, 0, cpw, cph, 0, 0, Math.PI * 2);
            }
            ctx.fill();
            ctx.restore();
          }
        }
        break;
      }
      case 'glint': { // light on glass
        ctx.fillStyle = 'rgba(255,255,255,' + (1 - t).toFixed(3) + ')';
        star4(ctx, x, y, 8 + 18 * t);
        ctx.strokeStyle = 'rgba(190,236,255,' + (0.9 * (1 - t)).toFixed(3) + ')'; ctx.lineWidth = 3 * (1 - t) + 1;
        ctx.beginPath(); ctx.arc(x, y, 6 + 26 * t, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case 'heal': { // plus signs (gold stars for a growing vine) drift up
        for (i = 0; i < 4; i++) {
          var hx = x + (hash(seed + i) - 0.5) * 54, hy = y + 16 - t * (34 + hash(seed + i + 9) * 24) - i * 5, hs = 4 + hash(seed + i + 4) * 3;
          ctx.globalAlpha = Math.min(1, 2.4 * (1 - t));
          if (f.gold) { ctx.fillStyle = '#ffe27a'; star4(ctx, hx, hy, hs + 3); continue; }
          ctx.fillStyle = '#ffffff'; ctx.fillRect(hx - hs - 1.5, hy - hs / 2 - 1.5, hs * 2 + 3, hs + 3); ctx.fillRect(hx - hs / 2 - 1.5, hy - hs - 1.5, hs + 3, hs * 2 + 3);
          ctx.fillStyle = '#3fae4e'; ctx.fillRect(hx - hs, hy - hs / 2, hs * 2, hs); ctx.fillRect(hx - hs / 2, hy - hs, hs, hs * 2);
        }
        break;
      }
      case 'spike': { // crystal thorns shoot up and sink back
        var sh = Math.sin(Math.min(1, t * 1.15) * Math.PI);
        ctx.strokeStyle = '#3d2a6a'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
        for (i = 0; i < 4; i++) {
          var kx = x - 27 + i * 18, kh = (34 + hash(seed + i) * 26) * sh;
          ctx.fillStyle = i % 2 ? '#a58bf0' : '#d9c8ff';
          ctx.beginPath(); ctx.moveTo(kx - 8, y + 4); ctx.lineTo(kx + (i - 1.5) * 3, y - kh); ctx.lineTo(kx + 8, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        break;
      }
      case 'shardWarn': { // a shard is about to land on this tile
        var wt = fxTile(f), wp = setting('reducedMotion', false) ? 0.7 : 0.5 + 0.5 * Math.sin(time * 12);
        ctx.fillStyle = 'rgba(' + pal().warn + ',' + (0.10 + 0.14 * wp).toFixed(3) + ')'; ctx.fillRect(wt.x0 + 4, wt.y0 + 4, C().TILE_W - 8, C().TILE_H - 8);
        ctx.strokeStyle = 'rgba(' + pal().warnLine + ',' + (0.55 + 0.45 * wp).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
        roundRect(ctx, wt.x0 + 6, wt.y0 + 6, C().TILE_W - 12, C().TILE_H - 12, 12); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(20,20,60,' + (0.2 + 0.35 * t).toFixed(3) + ')'; ctx.beginPath(); ctx.ellipse(wt.cx, wt.cy, 12 + 22 * t, 5 + 7 * t, 0, 0, Math.PI * 2); ctx.fill();
        crystal(ctx, wt.cx, wt.cy - 34 - (1 - t) * 26, 10, 26, 0.55 + 0.45 * t);
        break;
      }
      case 'shardFall': {
        var ft = fxTile(f), k0 = clamp(t / 0.22, 0, 1);
        if (k0 < 1) { crystal(ctx, ft.cx, ft.cy - 260 * (1 - k0) - 30, 20, 58, 1); break; }
        var k1 = (t - 0.22) / 0.78;
        ctx.strokeStyle = 'rgba(214,246,255,' + (1 - k1).toFixed(3) + ')'; ctx.lineWidth = 7 * (1 - k1) + 1;
        ctx.beginPath(); ctx.ellipse(ft.cx, ft.cy, 14 + 46 * k1, 6 + 18 * k1, 0, 0, Math.PI * 2); ctx.stroke();
        for (i = 0; i < 9; i++) {
          a = Math.PI + hash(seed + i) * Math.PI;
          n = (30 + hash(seed + i + 5) * 52) * k1;
          crystal(ctx, ft.cx + Math.cos(a) * n, ft.cy - 12 + Math.sin(a) * n + 60 * k1 * k1, 5, 11, 1 - k1);
        }
        break;
      }
      default:
        break; // unknown fx types draw nothing
    }
  };

  /** One cut crystal, w and h are half sizes. */
  function crystal(ctx, x, y, w, h, a) {
    ctx.save();
    ctx.globalAlpha *= clamp(a, 0, 1); ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x - w, y - h * 0.3); ctx.lineTo(x - w * 0.4, y - h); ctx.lineTo(x + w * 0.5, y - h * 0.9); ctx.lineTo(x + w, y - h * 0.25); ctx.closePath();
    ctx.fillStyle = '#c9f6ff'; ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = '#2c2f6a'; ctx.stroke();
    ctx.fillStyle = 'rgba(108,150,230,0.75)'; ctx.beginPath(); ctx.moveTo(x, y + h * 0.9); ctx.lineTo(x + w * 0.1, y - h * 0.4); ctx.lineTo(x + w * 0.85, y - h * 0.22); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  K.crystal = crystal;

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
})();
