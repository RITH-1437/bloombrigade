/* Bloom Brigade: renderer, lawn layer.
 * Background and rule tiles, ambient motes, decals, hover preview, dusk, house guards and fog.
 * Adds methods to BB.Renderer (js/render.js must load first); shared helpers come from BB._renderKit.
 */
(function () {
  'use strict';
  var BB = window.BB;
  var K = BB._renderKit;
  if (!BB.Renderer || !K) { if (window.console) console.error('[render] load js/render.js first'); return; }
  var C = K.C;
  var Renderer = K.Renderer;
  var SPRITE_SCALE = K.SPRITE_SCALE;
  var asset = K.asset;
  var clamp = K.clamp;
  var colX = K.colX;
  var hash = K.hash;
  var imgOk = K.imgOk;
  var laneOpen = K.laneOpen;
  var makeCanvas = K.makeCanvas;
  var makeRng = K.makeRng;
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
  var tileDenied = K.tileDenied;

  function waterMapOf(rules) {
    if (!rules || !Array.isArray(rules.water) || !rules.water.length) return null;
    var c = C(), map = {}, count = 0;
    for (var i = 0; i < rules.water.length; i++) {
      var w = rules.water[i];
      if (!w) continue;
      var r = Number(w[0]), col = Number(w[1]);
      if (r >= 0 && r < c.ROWS && col >= 0 && col < c.COLS && laneOpen(rules, r)) {
        map[r + ':' + col] = true;
        count++;
      }
    }
    return count ? map : null;
  }

  // ---------------------------------------------------------------- background
  /** Cache key for the static backdrop: anything in rules that changes the lawn, plus which tile sprites are ready. */
  function backgroundSig(rules) {
    if (!rules) return 'classic';
    var parts = [String(rules.stageId == null ? '' : rules.stageId), rules.dusk ? 'D' : 'd', rules.fog ? 'M' : 'm', rules.roof ? 'R' : 'r', rules.laneSpeed && setting('reducedMotion', false) ? 'S' : 's'];
    var lo = Array.isArray(rules.lanesOpen) ? rules.lanesOpen : [];
    var l = '';
    for (var i = 0; i < (C().ROWS || 5); i++) l += lo[i] === false ? '0' : '1';
    parts.push(l);
    var bl = Array.isArray(rules.blocked) ? rules.blocked : [];
    var bs = [];
    for (i = 0; i < bl.length; i++) if (bl[i]) bs.push((bl[i][0] | 0) + ':' + (bl[i][1] | 0));
    parts.push(bs.sort().join(','));
    var wt = Array.isArray(rules.water) ? rules.water : [];
    var ws = [];
    for (i = 0; i < wt.length; i++) if (wt[i]) ws.push((wt[i][0] | 0) + ':' + (wt[i][1] | 0));
    parts.push(ws.sort().join(','));
    parts.push(imgOk(asset('tile-blocked')) ? 'T' : 't', imgOk(asset('lane-closed')) ? 'L' : 'l');
    return parts.join('|');
  }

  Renderer.prototype._getBackground = function (ctx, rules) {
    var sig = 'classic';
    try { sig = backgroundSig(rules); } catch (e) { sig = 'classic'; rules = null; }
    if (BB.Winter && BB.Winter.on()) sig += '|snow';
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
    if (rules && rules.theme && this._paintTheme) this._paintTheme(g, rules); // js/render-challenge.js
    this.bg = cv; this.bgK = k; this.bgSig = sig;
    return cv;
  };

  Renderer.prototype._paintBackground = function (g, rules) {
    var c = C(), W = c.STAGE_W, H = c.STAGE_H;
    var LX = c.LAWN_X, LY = c.LAWN_Y, TW = c.TILE_W, TH = c.TILE_H;
    var LX2 = LX + c.COLS * TW, LY2 = LY + c.ROWS * TH;
    var rng = makeRng(20271437);
    var i, r, col, x, y;

    var isRoof = !!(rules && rules.roof);
    if (isRoof) {
      // --- Rooftop: elevated panoramic sky & distant treetop/cloud horizon
      var rSky = g.createLinearGradient(0, 0, 0, LY);
      rSky.addColorStop(0, '#62b3e3'); rSky.addColorStop(0.55, '#a8dcf4'); rSky.addColorStop(1, '#e8f4ec');
      g.fillStyle = rSky; g.fillRect(0, 0, W, LY + 4);
      // Soft high-altitude horizon clouds
      g.fillStyle = 'rgba(255,255,255,0.68)';
      [[140, 42, 68], [410, 28, 92], [730, 46, 78], [1030, 32, 86], [1230, 52, 54]].forEach(function (cl) {
        g.beginPath();
        g.ellipse(cl[0], cl[1], cl[2], cl[2] * 0.27, 0, 0, Math.PI * 2);
        g.ellipse(cl[0] + cl[2] * 0.36, cl[1] - 10, cl[2] * 0.5, cl[2] * 0.24, 0, 0, Math.PI * 2);
        g.ellipse(cl[0] - cl[2] * 0.35, cl[1] - 4, cl[2] * 0.42, cl[2] * 0.2, 0, 0, Math.PI * 2);
        g.fill();
      });
      // Distant muted rolling treetops far below the roof ridge
      g.fillStyle = '#89b79a';
      g.beginPath(); g.moveTo(0, LY);
      for (x = 0; x <= W; x += 28) g.lineTo(x, 86 + Math.sin(x * 0.015 + 0.5) * 9 + Math.sin(x * 0.041) * 5);
      g.lineTo(W, LY); g.closePath(); g.fill();
      g.fillStyle = '#6c9d7e';
      g.beginPath(); g.moveTo(0, LY);
      for (x = 0; x <= W; x += 20) g.lineTo(x, 100 + Math.sin(x * 0.024 + 1.8) * 6 + Math.sin(x * 0.062) * 3.5);
      g.lineTo(W, LY); g.closePath(); g.fill();
      // Crisp wooden roof ridge / gutter trim along the top edge (y = LY - 8)
      g.fillStyle = '#5c3820'; g.fillRect(0, LY - 14, W, 10);
      g.fillStyle = '#8c5a36'; g.fillRect(0, LY - 12, W, 4);
      g.fillStyle = '#402614'; g.fillRect(0, LY - 5, W, 3);
      for (x = 0; x < W; x += 48) {
        g.fillStyle = 'rgba(255,220,175,0.18)'; g.fillRect(x + 2, LY - 12, 22, 3);
        g.fillStyle = '#331e10'; g.fillRect(x, LY - 14, 2, 10);
      }

      // --- roof base
      g.fillStyle = '#7e3b24'; g.fillRect(0, LY - 2, W, H - LY + 2);

      // --- warm terracotta clay roof-shingle checkerboard
      for (r = 0; r < c.ROWS; r++) {
        for (col = 0; col < c.COLS; col++) {
          x = LX + col * TW; y = LY + r * TH;
          var rEven = (r + col) % 2 === 0;
          g.fillStyle = rEven ? '#c96f49' : '#b85f3c';
          g.fillRect(x, y, TW, TH);

          // Overlapping curved terracotta shingle courses (4 courses per tile)
          var courses = 4, shH = TH / courses;
          for (var cs = 0; cs < courses; cs++) {
            var cy = y + cs * shH;
            var offset = (cs % 2) * 14;
            g.strokeStyle = 'rgba(84,32,16,0.28)'; g.lineWidth = 1.6;
            g.beginPath();
            for (var sx = x - 14 + offset; sx < x + TW + 14; sx += 28) {
              var sx0 = Math.max(x, sx), sx1 = Math.min(x + TW, sx + 28);
              if (sx1 <= sx0) continue;
              g.moveTo(sx0, cy + shH - 4);
              g.quadraticCurveTo((sx0 + sx1) / 2, cy + shH + 2, sx1, cy + shH - 4);
            }
            g.stroke();
            // Subtle sunlit lip on each shingle course
            g.fillStyle = rEven ? 'rgba(255,215,175,0.09)' : 'rgba(255,205,165,0.06)';
            g.fillRect(x, cy, TW, 3.5);
            // Vertical shingle seams
            g.fillStyle = 'rgba(72,26,12,0.16)';
            for (sx = x + offset + 14; sx < x + TW - 4; sx += 28) {
              g.fillRect(sx, cy, 1.5, shH - 2);
            }
          }
          // Subtle tile-to-tile weathering speckles
          for (i = 0; i < 4; i++) {
            g.fillStyle = rng() < 0.5 ? 'rgba(255,220,180,0.06)' : 'rgba(60,22,10,0.07)';
            g.beginPath();
            g.ellipse(x + 10 + rng() * (TW - 20), y + 10 + rng() * (TH - 20), 6 + rng() * 12, 3 + rng() * 5, 0, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
      // Clear lane separators so all 5 lanes read effortlessly
      g.fillStyle = 'rgba(64,22,10,0.22)';
      for (r = 1; r < c.ROWS; r++) g.fillRect(LX, LY + r * TH - 1.5, LX2 - LX, 3);
      for (r = 0; r < c.ROWS; r++) {
        var rrg = g.createLinearGradient(0, LY + (r + 1) * TH - 22, 0, LY + (r + 1) * TH);
        rrg.addColorStop(0, 'rgba(64,24,10,0)'); rrg.addColorStop(1, 'rgba(64,24,10,0.18)');
        g.fillStyle = rrg; g.fillRect(LX, LY + (r + 1) * TH - 22, LX2 - LX, 22);
        g.fillStyle = 'rgba(255,225,185,0.13)'; g.fillRect(LX, LY + r * TH, LX2 - LX, 3);
      }

      // Soft skylight glow across the upper-left shingles
      g.save();
      g.beginPath(); g.rect(LX, LY, LX2 - LX, LY2 - LY); g.clip();
      var rSun = g.createRadialGradient(LX + 240, LY + 50, 30, LX + 240, LY + 50, 740);
      rSun.addColorStop(0, 'rgba(255,244,200,0.22)'); rSun.addColorStop(0.55, 'rgba(255,220,165,0.06)'); rSun.addColorStop(1, 'rgba(40,18,16,0.16)');
      g.fillStyle = rSun; g.fillRect(LX, LY, LX2 - LX, LY2 - LY);
      g.restore();

      // stage rules: closed lanes and brick chimneys
      try { this._paintRuleTiles(g, rules); } catch (err) { this.lastError = err; }

      // Ridge trim shadow onto top row
      var rsg = g.createLinearGradient(0, LY - 2, 0, LY + 22);
      rsg.addColorStop(0, 'rgba(40,18,10,0.42)'); rsg.addColorStop(1, 'rgba(40,18,10,0)');
      g.fillStyle = rsg; g.fillRect(0, LY - 2, W, 24);

      // --- bottom: wooden roof eave, rafters, and rain gutter showing the house elevation below
      g.fillStyle = '#4e301d'; g.fillRect(0, LY2, W, H - LY2);
      // Horizontal rain gutter lip directly under the last row of shingles
      g.fillStyle = '#8d96a0'; g.fillRect(0, LY2, W, 8);
      g.fillStyle = '#c4cdd6'; g.fillRect(0, LY2 + 1, W, 2.5);
      g.fillStyle = '#5a636e'; g.fillRect(0, LY2 + 6, W, 3);
      // Shadow under gutter
      g.fillStyle = 'rgba(20,10,5,0.42)'; g.fillRect(0, LY2 + 9, W, 6);
      // Wooden soffit fascia strip
      g.fillStyle = '#6c4228'; g.fillRect(0, LY2 + 15, W, H - LY2 - 15);
      // Exposed timber rafter tails along the eave
      for (x = 18; x < W; x += 68) {
        g.fillStyle = '#8a5634'; g.fillRect(x, LY2 + 9, 18, H - LY2 - 9);
        g.fillStyle = '#a86e46'; g.fillRect(x + 2, LY2 + 9, 5, H - LY2 - 9);
        g.fillStyle = 'rgba(30,15,8,0.4)'; g.fillRect(x + 18, LY2 + 9, 3, H - LY2 - 9);
      }

      // --- left: slate rooftop deck + attic hatch where House Guards stand watch
      var rPX = LX - 12;
      g.save();
      g.beginPath(); g.rect(0, LY - 2, rPX, LY2 - LY + 2); g.clip();
      g.fillStyle = '#464f59'; g.fillRect(0, LY - 2, rPX, LY2 - LY + 2);
      for (r = 0; r < 12; r++) {
        for (col = 0; col < 4; col++) {
          var ssw = 46, ssh = 50;
          x = 58 + col * ssw + ((r % 2) ? ssw / 2 : 0) - ssw / 2; y = LY - 2 + r * ssh;
          var rsx0 = Math.max(58, x + 2), rsx1 = Math.min(rPX - 2, x + ssw - 2);
          if (rsx1 - rsx0 < 8) continue;
          var stTone = 90 + Math.floor(rng() * 18);
          g.fillStyle = 'rgb(' + stTone + ',' + (stTone + 8) + ',' + (stTone + 18) + ')';
          roundRect(g, rsx0, y + 2, rsx1 - rsx0, ssh - 4, 5); g.fill();
          g.fillStyle = 'rgba(210,225,240,0.12)';
          roundRect(g, rsx0 + 2, y + 3, rsx1 - rsx0 - 4, 5, 2); g.fill();
        }
      }
      g.restore();
      // Left rooftop parapet / timber wall
      g.fillStyle = '#53392a'; g.fillRect(0, LY - 20, 58, LY2 - LY + 20);
      for (x = 0; x < 58; x += 14) {
        g.fillStyle = (x / 14) % 2 ? '#5e4030' : '#4d3426';
        g.fillRect(x, LY - 20, 13, LY2 - LY + 20);
        g.fillStyle = 'rgba(25,14,8,0.4)'; g.fillRect(x + 13, LY - 20, 1.5, LY2 - LY + 20);
      }
      g.fillStyle = '#704930'; g.fillRect(0, LY - 24, 62, 8);
      // Attic hatch door on the slate deck wall
      g.fillStyle = '#3d281b'; roundRect(g, 6, 290, 46, 130, 5); g.fill();
      g.fillStyle = '#8b5d3a'; roundRect(g, 10, 294, 38, 122, 4); g.fill();
      g.fillStyle = '#6f482b'; g.fillRect(28, 296, 2, 118);
      // Iron hinge straps + brass ring handle
      g.fillStyle = '#2d3136';
      g.fillRect(10, 314, 16, 6); g.fillRect(10, 390, 16, 6);
      g.strokeStyle = '#e5bd64'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(38, 355, 5, 0, Math.PI * 2); g.stroke();
      // Parapet shadow on slate deck
      var rshg = g.createLinearGradient(58, 0, 92, 0);
      rshg.addColorStop(0, 'rgba(20,18,22,0.38)'); rshg.addColorStop(1, 'rgba(20,18,22,0)');
      g.fillStyle = rshg; g.fillRect(58, LY - 2, 34, LY2 - LY + 2);
      // Timber coping between slate deck and terracotta shingles
      for (y = LY - 2; y < LY2; y += 22) {
        g.fillStyle = '#604230'; roundRect(g, rPX - 2, y, 14, 20, 3); g.fill();
        g.fillStyle = '#8f6448'; roundRect(g, rPX, y + 1, 10, 6, 2); g.fill();
      }
      // Beetle rest mats / barricades on the slate deck
      for (r = 0; r < c.ROWS; r++) {
        y = rowY(r) + 2; x = c.SWEEPER_X || 175;
        if (!laneOpen(rules, r)) { paintBarricade(g, x, y); continue; }
        g.fillStyle = '#384652';
        g.beginPath(); g.ellipse(x, y, 40, 13, -0.05, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#506475';
        g.beginPath(); g.ellipse(x, y - 2, 36, 10, -0.05, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(210,228,240,0.45)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x - 28, y - 2); g.lineTo(x + 28, y - 3); g.stroke();
      }

      // --- right: overhanging dark gable edge / evening gloom where enemies climb onto the roof
      var rHX = LX2;
      var rhg = g.createLinearGradient(rHX, 0, W, 0);
      rhg.addColorStop(0, '#4c261d'); rhg.addColorStop(0.45, '#2b1b26'); rhg.addColorStop(1, '#191220');
      g.fillStyle = rhg; g.fillRect(rHX, LY - 14, W - rHX, LY2 - LY + 14);
      // Darker stepped roof-ridge coping along the right edge
      for (y = LY - 4; y < LY2; y += 26) {
        g.fillStyle = '#733828'; roundRect(g, rHX - 2, y, 16, 24, 4); g.fill();
        g.fillStyle = '#9c513a'; roundRect(g, rHX, y + 2, 11, 6, 2); g.fill();
      }
      // Subtle trampled lane climb paths at the gable edge
      for (r = 0; r < c.ROWS; r++) {
        if (!laneOpen(rules, r)) continue;
        y = rowY(r);
        var rpg = g.createLinearGradient(rHX, 0, W, 0);
        rpg.addColorStop(0, 'rgba(92,50,38,0.65)'); rpg.addColorStop(1, 'rgba(38,24,42,0.5)');
        g.fillStyle = rpg;
        g.beginPath(); g.ellipse(rHX + 84, y - 4, 102, 24, 0, 0, Math.PI * 2); g.fill();
      }
      var rvg = g.createLinearGradient(rHX - 40, 0, rHX + 10, 0);
      rvg.addColorStop(0, 'rgba(30,14,18,0)'); rvg.addColorStop(1, 'rgba(30,14,18,0.28)');
      g.fillStyle = rvg; g.fillRect(rHX - 40, LY, 50, LY2 - LY);

      if (rules && rules.dusk) {
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = '#7c76a4'; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = 'rgba(40,24,90,0.16)'; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(255,255,240,0.8)';
        for (i = 0; i < 24; i++) { g.beginPath(); g.arc(rng() * W, 6 + rng() * 70, 0.7 + rng() * 1.1, 0, Math.PI * 2); g.fill(); }
        g.restore();
      }
      return;
    }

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
    // darker rim along the bottom of each tile row: gives the flat checkerboard some depth
    for (r = 0; r < c.ROWS; r++) {
      var rg = g.createLinearGradient(0, LY + (r + 1) * TH - 26, 0, LY + (r + 1) * TH);
      rg.addColorStop(0, 'rgba(15,60,20,0)'); rg.addColorStop(1, 'rgba(15,60,20,0.16)');
      g.fillStyle = rg; g.fillRect(LX, LY + (r + 1) * TH - 26, LX2 - LX, 26);
      g.fillStyle = 'rgba(240,255,190,0.10)'; g.fillRect(LX, LY + r * TH, LX2 - LX, 3);
    }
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
    if (BB.Winter) BB.Winter.snowGround(g, rules);
    // stage rules: closed lanes (overgrown strips) and blocked tiles
    try { this._paintRuleTiles(g, rules); } catch (err) { this.lastError = err; }
    // fence shadow on the top of the lawn
    var sg = g.createLinearGradient(0, LY - 6, 0, LY + 22);
    sg.addColorStop(0, 'rgba(20,50,20,0.45)'); sg.addColorStop(1, 'rgba(20,50,20,0)');
    g.fillStyle = sg; g.fillRect(0, LY - 6, W, 28);

    // warm light from the upper left, cooler shade toward the hedge
    g.save();
    g.beginPath(); g.rect(LX, LY, LX2 - LX, LY2 - LY); g.clip();
    var sun = g.createRadialGradient(LX + 230, LY + 60, 30, LX + 230, LY + 60, 720);
    sun.addColorStop(0, 'rgba(255,246,170,0.26)'); sun.addColorStop(0.5, 'rgba(255,240,150,0.08)'); sun.addColorStop(1, 'rgba(10,60,60,0.20)');
    g.fillStyle = sun; g.fillRect(LX, LY, LX2 - LX, LY2 - LY);
    g.restore();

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

    // --- Misty Marsh: cool wet palette and shallow water at the lawn's rim (decoration only, every tile stays plantable)
    if (rules && rules.fog) {
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = '#b4d8d2'; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      for (i = 0; i < 16; i++) {
        x = LX + 40 + hash(i * 5 + 2) * (LX2 - LX - 90);
        y = LY + (1 + Math.floor(hash(i * 9 + 4) * c.ROWS)) * TH - 7;
        var pw = 16 + hash(i * 3 + 8) * 20;
        g.fillStyle = 'rgba(28,84,84,0.40)'; g.beginPath(); g.ellipse(x, y, pw, 5.5, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(150,214,214,0.45)'; g.beginPath(); g.ellipse(x - 2, y - 1, pw * 0.78, 3.4, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(x - pw * 0.3, y - 2, pw * 0.22, 1, 0, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }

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
      // moonlight pooling on the lawn, lamplight from the shed window
      g.save();
      g.beginPath(); g.rect(LX, LY, LX2 - LX, LY2 - LY); g.clip();
      var ml = g.createRadialGradient(LX + 560, LY + 230, 20, LX + 560, LY + 230, 560);
      ml.addColorStop(0, 'rgba(150,190,255,0.30)'); ml.addColorStop(0.6, 'rgba(130,160,240,0.12)'); ml.addColorStop(1, 'rgba(120,140,230,0)');
      g.fillStyle = ml; g.fillRect(LX, LY, LX2 - LX, LY2 - LY);
      g.restore();
      g.fillStyle = '#ffd98a'; g.fillRect(13, 225, 15, 18); g.fillRect(31, 225, 14, 18); g.fillRect(13, 246, 15, 19); g.fillRect(31, 246, 14, 19);
      soft(g, '255,196,96', 40, 246, 150, 120, 0.5);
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

  /** Modern City: paved lanes. Express walkways are dark with amber chevrons, slow ones pale with blue ones. */
  function paintWalkways(g, rules) {
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, TW = c.TILE_W, TH = c.TILE_H, LW = c.COLS * TW;
    for (var r = 0; r < c.ROWS; r++) {
      var y = LY + r * TH, fast = rules.laneSpeed[r] > 1;
      g.fillStyle = fast ? '#6b7280' : '#a9b2ba'; g.fillRect(LX, y, LW, TH);
      for (var col = 0; col < c.COLS; col++) { // paving slabs, one per tile so planting spots stay readable
        g.fillStyle = (r + col) % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)';
        roundRect(g, LX + col * TW + 3, y + 9, TW - 6, TH - 18, 8); g.fill();
        g.strokeStyle = 'rgba(20,26,36,0.22)'; g.lineWidth = 1.5; g.stroke();
      }
      // handrails
      g.fillStyle = '#2f3742'; g.fillRect(LX, y, LW, 5); g.fillRect(LX, y + TH - 5, LW, 5);
      g.fillStyle = fast ? '#ffb52e' : '#7cc4ee'; g.fillRect(LX, y + 5, LW, 2); g.fillRect(LX, y + TH - 7, LW, 2);
      if (setting('reducedMotion', false)) walkwayChevrons(g, r, fast, 0);
    }
  }

  function walkwayChevrons(ctx, r, fast, shift) {
    var c = C(), LX = c.LAWN_X, y = c.LAWN_Y + r * c.TILE_H + c.TILE_H - 19, gap = fast ? 54 : 108;
    ctx.strokeStyle = fast ? 'rgba(255,190,60,0.75)' : 'rgba(60,130,185,0.6)';
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (var x = LX + gap - (shift % gap); x < LX + c.COLS * c.TILE_W; x += gap) {
      ctx.moveTo(x + 7, y - 6); ctx.lineTo(x, y); ctx.lineTo(x + 7, y + 6);
    }
    ctx.stroke();
  }

  Renderer.prototype._paintRuleTiles = function (g, rules) {
    if (!rules) return;
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, TW = c.TILE_W, TH = c.TILE_H;
    var closedImg = asset('lane-closed'), blockImg = asset('tile-blocked');
    var r, col, i;
    if (rules.laneSpeed) paintWalkways(g, rules);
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
    var isRoof = !!(rules && rules.roof);
    var bl = Array.isArray(rules.blocked) ? rules.blocked : [];
    for (i = 0; i < bl.length; i++) {
      var b = bl[i];
      if (!b) continue;
      r = Number(b[0]); col = Number(b[1]);
      if (!(r >= 0 && r < c.ROWS && col >= 0 && col < c.COLS) || !laneOpen(rules, r)) continue;
      if (rules.gates && rules.gates.tiles.some(function (t) { return t[0] === r && t[1] === col; })) continue; // drawn live (js/render-challenge.js)
      var bx0 = LX + col * TW, by0 = LY + r * TH;
      if (isRoof) {
        // Brick chimney / roof vent obstacle
        var cx = bx0 + TW / 2, cy = by0 + TH * 0.78;
        g.save();
        g.lineJoin = 'round'; g.lineCap = 'round';
        // Contact shadow onto shingles
        g.fillStyle = 'rgba(38,16,8,0.34)';
        g.beginPath(); g.ellipse(cx + 4, cy + 4, 34, 11, 0, 0, Math.PI * 2); g.fill();
        // Brick stack body
        var sx = cx - 26, sy = cy - 48, sw = 52, sh = 50;
        g.fillStyle = '#8e3b2d'; g.strokeStyle = '#2b1410'; g.lineWidth = 3;
        roundRect(g, sx, sy, sw, sh, 3); g.fill(); g.stroke();
        // Left sunlit brick side
        g.fillStyle = '#a84a39'; g.fillRect(sx + 2, sy + 2, 16, sh - 4);
        // Mortar lines & staggered bricks
        g.strokeStyle = 'rgba(225,205,190,0.45)'; g.lineWidth = 1.6;
        for (var mr = 1; mr < 4; mr++) {
          var my = sy + mr * (sh / 4);
          g.beginPath(); g.moveTo(sx + 2, my); g.lineTo(sx + sw - 2, my); g.stroke();
          var off = (mr % 2) ? 13 : 24;
          g.beginPath(); g.moveTo(sx + off, my - sh / 4); g.lineTo(sx + off, my); g.stroke();
          g.beginPath(); g.moveTo(sx + off + 18, my - sh / 4); g.lineTo(sx + off + 18, my); g.stroke();
        }
        // Stone/concrete chimney crown
        g.fillStyle = '#b4b0a8'; g.strokeStyle = '#2b1410'; g.lineWidth = 2.8;
        roundRect(g, sx - 5, sy - 8, sw + 10, 12, 3); g.fill(); g.stroke();
        g.fillStyle = '#d6d2ca'; g.fillRect(sx - 3, sy - 6, sw + 6, 4);
        // Dark flue top opening
        g.fillStyle = '#1c181a';
        g.beginPath(); g.ellipse(cx, sy - 8, 17, 5.5, 0, 0, Math.PI * 2); g.fill();
        // Metal chimney cap & struts
        g.strokeStyle = '#33363c'; g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(cx - 12, sy - 9); g.lineTo(cx - 10, sy - 20);
        g.moveTo(cx + 12, sy - 9); g.lineTo(cx + 10, sy - 20);
        g.stroke();
        g.fillStyle = '#5c626a'; g.strokeStyle = '#23262b'; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(cx - 20, sy - 18); g.lineTo(cx, sy - 26); g.lineTo(cx + 20, sy - 18); g.closePath();
        g.fill(); g.stroke();
        g.restore();
      } else {
        g.fillStyle = 'rgba(40,60,20,0.18)'; g.fillRect(bx0, by0, TW, TH);
        if (imgOk(blockImg)) g.drawImage(blockImg, bx0, by0, TW, TH);
        else {
          g.fillStyle = '#8f949b'; g.strokeStyle = '#1e1a16'; g.lineWidth = 3;
          g.beginPath(); g.ellipse(bx0 + TW / 2, by0 + TH * 0.72, 30, 22, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        }
      }
    }

    // Water Pool tiles: layered turquoise/teal pond gradient, pebbles, caustics, and sandy-moss shoreline banks
    var wmap = waterMapOf(rules);
    if (wmap) {
      g.save();
      for (r = 0; r < c.ROWS; r++) {
        for (col = 0; col < c.COLS; col++) {
          if (!wmap[r + ':' + col]) continue;
          var wx0 = LX + col * TW, wy0 = LY + r * TH;
          var evenW = (r + col) % 2 === 0;
          // Lush turquoise -> teal pond gradient
          var wg = g.createLinearGradient(wx0, wy0, wx0, wy0 + TH);
          wg.addColorStop(0, evenW ? '#42b2d2' : '#3ca8c8');
          wg.addColorStop(0.55, evenW ? '#3094b6' : '#2c8cae');
          wg.addColorStop(1, evenW ? '#2682a4' : '#227a9b');
          g.fillStyle = wg;
          g.fillRect(wx0, wy0, TW, TH);

          // Subtle submerged pebbles
          var seedW = r * 41 + col * 17;
          for (i = 0; i < 3; i++) {
            var px = wx0 + 16 + hash(seedW + i * 7 + 3) * (TW - 32);
            var py = wy0 + 20 + hash(seedW + i * 11 + 5) * (TH - 36);
            var prx = 5 + hash(seedW + i * 13) * 6;
            var pry = 2.6 + hash(seedW + i * 19) * 3;
            g.fillStyle = i % 2 === 0 ? 'rgba(18, 74, 96, 0.28)' : 'rgba(110, 195, 210, 0.16)';
            g.beginPath();
            g.ellipse(px, py, prx, pry, hash(seedW + i) * 0.6 - 0.3, 0, Math.PI * 2);
            g.fill();
          }

          // Subtle static caustic highlights (also ensures reduced-motion mode looks rippled)
          g.strokeStyle = 'rgba(185, 246, 255, 0.22)';
          g.lineWidth = 1.6;
          g.lineCap = 'round';
          for (i = 0; i < 2; i++) {
            var cx0 = wx0 + 18 + hash(seedW + i * 23 + 9) * (TW - 44);
            var cy0 = wy0 + 22 + hash(seedW + i * 29 + 2) * (TH - 44);
            g.beginPath();
            g.arc(cx0 + 10, cy0, 10 + hash(seedW + i * 31) * 6, 0.25, Math.PI - 0.35);
            g.stroke();
          }

          // Faint tile grid sheen between adjacent water tiles
          if (wmap[r + ':' + (col + 1)]) {
            g.fillStyle = 'rgba(190, 245, 255, 0.10)';
            g.fillRect(wx0 + TW - 1, wy0, 1.5, TH);
          }
          if (wmap[(r + 1) + ':' + col]) {
            g.fillStyle = 'rgba(190, 245, 255, 0.10)';
            g.fillRect(wx0, wy0 + TH - 1, TW, 1.5);
          }

          // Shoreline banks on any side adjacent to a non-water tile
          var adjTop = !wmap[(r - 1) + ':' + col];
          var adjBot = !wmap[(r + 1) + ':' + col];
          var adjLeft = !wmap[r + ':' + (col - 1)];
          var adjRight = !wmap[r + ':' + (col + 1)];

          if (adjTop) {
            var shTop = g.createLinearGradient(0, wy0, 0, wy0 + 18);
            shTop.addColorStop(0, 'rgba(14, 58, 78, 0.42)'); shTop.addColorStop(1, 'rgba(14, 58, 78, 0)');
            g.fillStyle = shTop; g.fillRect(wx0, wy0 + 6, TW, 14);
            g.fillStyle = '#c4ae7d'; g.fillRect(wx0, wy0 + 3, TW, 4.5);
            g.fillStyle = '#5a9442'; g.fillRect(wx0, wy0, TW, 3.5);
          }
          if (adjBot) {
            var shBot = g.createLinearGradient(0, wy0 + TH - 14, 0, wy0 + TH - 4);
            shBot.addColorStop(0, 'rgba(180, 245, 255, 0)'); shBot.addColorStop(1, 'rgba(180, 245, 255, 0.24)');
            g.fillStyle = shBot; g.fillRect(wx0, wy0 + TH - 14, TW, 10);
            g.fillStyle = '#c4ae7d'; g.fillRect(wx0, wy0 + TH - 7, TW, 4);
            g.fillStyle = '#4f863b'; g.fillRect(wx0, wy0 + TH - 3.5, TW, 3.5);
          }
          if (adjLeft) {
            var shLeft = g.createLinearGradient(wx0, 0, wx0 + 16, 0);
            shLeft.addColorStop(0, 'rgba(14, 58, 78, 0.34)'); shLeft.addColorStop(1, 'rgba(14, 58, 78, 0)');
            g.fillStyle = shLeft; g.fillRect(wx0 + 5, wy0, 12, TH);
            g.fillStyle = '#c4ae7d'; g.fillRect(wx0 + 3, wy0, 4, TH);
            g.fillStyle = '#5a9442'; g.fillRect(wx0, wy0, 3.5, TH);
          }
          if (adjRight) {
            var shRight = g.createLinearGradient(wx0 + TW - 14, 0, wx0 + TW - 4, 0);
            shRight.addColorStop(0, 'rgba(14, 58, 78, 0)'); shRight.addColorStop(1, 'rgba(14, 58, 78, 0.26)');
            g.fillStyle = shRight; g.fillRect(wx0 + TW - 14, wy0, 10, TH);
            g.fillStyle = '#c4ae7d'; g.fillRect(wx0 + TW - 7, wy0, 4, TH);
            g.fillStyle = '#4f863b'; g.fillRect(wx0 + TW - 3.5, wy0, 3.5, TH);
          }
        }
      }
      g.restore();
    }
  };

  Renderer.prototype._waterRipples = function (ctx, rules, time) {
    var wmap = waterMapOf(rules);
    if (!wmap) return;
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, TW = c.TILE_W, TH = c.TILE_H;
    var still = setting('reducedMotion', false);
    var t = still ? 0 : time;
    ctx.save();
    ctx.lineCap = 'round';
    for (var r = 0; r < c.ROWS; r++) {
      for (var col = 0; col < c.COLS; col++) {
        if (!wmap[r + ':' + col]) continue;
        var wx0 = LX + col * TW, wy0 = LY + r * TH;
        var seed = r * 53 + col * 19;
        for (var i = 0; i < 3; i++) {
          var h1 = hash(seed + i * 7 + 1), h2 = hash(seed + i * 11 + 4);
          var drift = ((h1 + t * (0.09 + h2 * 0.05)) % 1);
          var rx = wx0 + 12 + drift * (TW - 24);
          var ry = wy0 + 18 + h2 * (TH - 36) + Math.sin(t * 1.6 + seed + i * 2) * 2.5;
          var shimmer = Math.sin(drift * Math.PI) * (0.28 + 0.18 * Math.sin(t * 2.4 + seed + i * 1.7));
          if (shimmer < 0.04) continue;
          ctx.strokeStyle = 'rgba(215, 252, 255, ' + shimmer.toFixed(3) + ')';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(rx - 9, ry);
          ctx.quadraticCurveTo(rx, ry - 3.2, rx + 9, ry);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  Renderer.prototype._ambient = function (ctx, game, time) {
    var c = C(), HX = c.LAWN_X + c.COLS * c.TILE_W;
    var rules = rulesOf(game), marsh = !!(rules && rules.fog), dusk = !!(rules && rules.dusk);
    this._lawnLife(ctx, time, marsh, dusk, rules);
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

  /** Living lawn: drifting cloud shade, animated water ripples, swaying grass, petals and butterflies. Under the actors, so lanes stay readable. */
  Renderer.prototype._lawnLife = function (ctx, time, marsh, dusk, rules) {
    var c = C(), LX = c.LAWN_X, LY = c.LAWN_Y, LW = c.COLS * c.TILE_W, LH = c.ROWS * c.TILE_H, i, x, y, h1, h2;
    var wmap = waterMapOf(rules);
    ctx.save();
    ctx.beginPath(); ctx.rect(LX, LY, LW, LH); ctx.clip();
    if (wmap) this._waterRipples(ctx, rules, time);
    var isRoof = !!(rules && rules.roof);
    if (!dusk) {
      for (i = 0; i < 3; i++) {
        x = LX - 260 + ((i * 480 + time * 13) % (LW + 520));
        y = LY + 90 + i * 170;
        soft(ctx, '12,50,40', x, y, 230, 90, 0.17);
        soft(ctx, '12,50,40', x + 120, y + 30, 170, 70, 0.13);
      }
    }
    if (isRoof) {
      // Skip green grass blades on roof stages; draw soft rising chimney smoke wisps unless reducedMotion is enabled
      var calmRoof = setting('reducedMotion', false);
      var rbl = (!calmRoof && rules && Array.isArray(rules.blocked)) ? rules.blocked : [];
      for (i = 0; i < rbl.length; i++) {
        var rb = rbl[i];
        if (!rb) continue;
        var rr = Number(rb[0]), rc = Number(rb[1]);
        if (!(rr >= 0 && rr < c.ROWS && rc >= 0 && rc < c.COLS) || !laneOpen(rules, rr)) continue;
        var chx = LX + rc * c.TILE_W + c.TILE_W / 2;
        var chy = LY + rr * c.TILE_H + c.TILE_H * 0.78 - 72;
        for (var p = 0; p < 4; p++) {
          var u = (time * 0.34 + p * 0.25 + hash(rr * 13 + rc * 7)) % 1;
          var px = chx + Math.sin(time * 1.4 + p * 1.8 + rc) * 9 + u * 22;
          var py = chy - u * 48;
          var pr = 7 + u * 15;
          var pa = Math.sin(u * Math.PI) * 0.28;
          if (pa < 0.01) continue;
          ctx.fillStyle = 'rgba(235,232,230,' + pa.toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
      return;
    }
    if (rules && rules.laneSpeed) {
      for (i = 0; i < c.ROWS; i++) walkwayChevrons(ctx, i, rules.laneSpeed[i] > 1, time * 40 * rules.laneSpeed[i]);
      ctx.restore();
      return;
    }
    if (rules && rules.theme === 'orbit') { ctx.restore(); return; } // no grass on the moon
    // swaying blades, one path for all of them (skip water tiles)
    ctx.strokeStyle = dusk ? 'rgba(110,150,130,0.55)' : (marsh ? 'rgba(48,112,84,0.8)' : 'rgba(52,128,42,0.8)');
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (i = 0; i < 40; i++) {
      h1 = hash(i * 13 + 5); h2 = hash(i * 17 + 9);
      x = LX + 8 + h1 * (LW - 16);
      y = LY + (1 + Math.floor(h2 * c.ROWS)) * c.TILE_H - 3 - hash(i + 60) * 8;
      if (wmap) {
        var gr = Math.floor((y - LY) / c.TILE_H), gc = Math.floor((x - LX) / c.TILE_W);
        if (wmap[gr + ':' + gc]) continue;
      }
      var sway = Math.sin(time * 1.7 + x * 0.013 + h2 * 2) * 4;
      for (var b = -1; b <= 1; b++) {
        var len = 11 + (b === 0 ? 5 : 0);
        ctx.moveTo(x + b * 4, y); ctx.quadraticCurveTo(x + b * 4.5, y - len * 0.6, x + b * 7 + sway, y - len);
      }
    }
    ctx.stroke();
    if (!dusk && !marsh) {
      // loose petals on the breeze
      for (i = 0; i < 9; i++) {
        h1 = hash(i * 7 + 31); h2 = hash(i * 19 + 3);
        x = LX + ((h1 * LW + time * (16 + h2 * 14)) % LW);
        y = LY + ((h2 * LH + time * (7 + h1 * 6)) % LH) + Math.sin(time * 1.4 + i) * 10;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(time * (0.8 + h1) + i);
        ctx.fillStyle = i % 3 ? 'rgba(255,190,214,0.85)' : 'rgba(255,248,225,0.9)';
        ctx.beginPath(); ctx.ellipse(0, 0, 4.2, 2.2 * (0.4 + 0.6 * Math.abs(Math.sin(time * 2 + i))), 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // butterflies
      for (i = 0; i < 3; i++) {
        x = LX + LW * (0.5 + 0.44 * Math.sin(time * (0.11 + i * 0.03) + i * 2.4));
        y = LY + LH * (0.5 + 0.42 * Math.sin(time * (0.17 + i * 0.04) + i * 1.3)) + Math.sin(time * 3 + i) * 6;
        var flap = 0.25 + 0.75 * Math.abs(Math.sin(time * 9 + i * 2));
        ctx.save();
        ctx.translate(x, y); ctx.rotate(Math.sin(time * 0.9 + i) * 0.4);
        ctx.fillStyle = ['#ffd45e', '#ff9fc6', '#a9d4ff'][i];
        ctx.strokeStyle = 'rgba(50,35,40,0.75)'; ctx.lineWidth = 1;
        for (var sd = -1; sd <= 1; sd += 2) {
          ctx.beginPath(); ctx.ellipse(sd * 4.5 * flap, -2.5, 5 * flap, 5.2, sd * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(sd * 3.5 * flap, 3.4, 3.6 * flap, 3.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#3a2a30'; ctx.fillRect(-0.9, -5, 1.8, 10);
        ctx.restore();
      }
    }
    ctx.restore();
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
  /** The picked tool; a conveyor packet previews like the sprout card it holds. */
  function pickedTool(game) {
    var sel = game.selected, item = sel && sel.type === 'belt' && game.belt ? game.belt[sel.slot] : null;
    return item ? { type: 'card', id: item.id } : sel;
  }

  Renderer.prototype._hover = function (ctx, game, time) {
    var h = game.hover, sel = pickedTool(game);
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
    if (sel && sel.type === 'tool') { if (this._toolHover) this._toolHover(ctx, h, sel.id, time); return; } // js/render-orbit.js
    if (sel && sel.type === 'super') {
      var okS = h.valid !== false;
      ctx.fillStyle = okS ? 'rgba(255,220,80,' + (0.3 + 0.15 * pulse).toFixed(3) + ')' : 'rgba(' + pal().bad + ',0.2)';
      roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
      ctx.strokeStyle = okS ? '#ffe46a' : 'rgba(' + pal().badLine + ',0.95)'; ctx.lineWidth = 4; ctx.stroke();
      return;
    }
    if (sel && sel.type === 'card' && sel.id) {
      var waterBlocked = h.reason === 'water';
      var roofBlocked = h.reason === 'roof';
      var needsMount = waterBlocked || roofBlocked;
      var mountOk = !occupant || occupant.type === 'lilyRaft' || occupant.type === 'planterPot';
      var valid = h.valid !== false && !denied && mountOk;
      if (needsMount) valid = false;
      // lane guide
      var P0 = pal();
      ctx.fillStyle = valid ? 'rgba(255,255,220,0.07)' : (waterBlocked ? 'rgba(76,224,245,0.07)' : (roofBlocked ? 'rgba(224,132,72,0.08)' : 'rgba(' + P0.bad + ',0.05)'));
      ctx.fillRect(c.LAWN_X, y0, c.COLS * c.TILE_W, c.TILE_H);
      if (waterBlocked) {
        ctx.fillStyle = 'rgba(76, 224, 245, ' + (0.16 + 0.06 * pulse).toFixed(3) + ')';
        roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 188, 72, 0.95)';
        ctx.lineWidth = 3; ctx.stroke();
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = 'rgba(130, 242, 255, 0.85)';
        ctx.lineWidth = 1.6;
        roundRect(ctx, x0 + 7, y0 + 7, c.TILE_W - 14, c.TILE_H - 14, 7); ctx.stroke();
        ctx.restore();
      } else if (roofBlocked) {
        ctx.fillStyle = 'rgba(224, 130, 68, ' + (0.18 + 0.06 * pulse).toFixed(3) + ')';
        roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 188, 72, 0.95)';
        ctx.lineWidth = 3; ctx.stroke();
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = 'rgba(255, 220, 165, 0.9)';
        ctx.lineWidth = 1.6;
        roundRect(ctx, x0 + 7, y0 + 7, c.TILE_W - 14, c.TILE_H - 14, 7); ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = valid ? 'rgba(' + P0.good + ',' + (0.18 + 0.08 * pulse).toFixed(3) + ')' : 'rgba(' + P0.bad + ',0.25)';
        roundRect(ctx, x0 + 3, y0 + 3, c.TILE_W - 6, c.TILE_H - 6, 10); ctx.fill();
        ctx.strokeStyle = valid ? 'rgba(' + P0.goodLine + ',0.95)' : 'rgba(' + P0.badLine + ',0.95)';
        ctx.lineWidth = 3; ctx.stroke();
      }
      if (mountOk) {
        var gkey = ((game._defStats && game._defStats(sel.id)) || {}).art || 'def-' + sel.id, img = asset(gkey);
        ctx.save();
        ctx.globalAlpha = needsMount ? 0.36 : 0.5;
        ctx.translate(colX(col), rowY(row));
        var s = SPRITE_SCALE.defender;
        ctx.scale(s, s);
        if (imgOk(img)) this._sprite(ctx, img, gkey, valid ? null : [{ color: needsMount ? '#ffb84d' : pal().badHex, a: 0.42 }]);
        else this._fallbackDefender(ctx, sel.id);
        ctx.restore();
      }
      if (waterBlocked) {
        // Subtle "Lily Raft" pill hint inside the tile
        var pw = 76, ph = 20;
        var px = x0 + (c.TILE_W - pw) / 2, py = y0 + c.TILE_H - ph - 8;
        ctx.save();
        ctx.fillStyle = 'rgba(12, 42, 58, 0.90)';
        roundRect(ctx, px, py, pw, ph, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(126, 240, 255, 0.85)';
        ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#4cd97b';
        ctx.beginPath(); ctx.arc(px + 10, py + ph / 2, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#eefdff';
        ctx.font = 'bold 11px ' + (K.FONT || 'sans-serif');
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('Lily Raft', px + 18, py + ph / 2 + 0.5);
        ctx.restore();
      } else if (roofBlocked) {
        // Subtle "Planter Pot" pill hint inside the tile
        var rpw = 88, rph = 20;
        var rpx = x0 + (c.TILE_W - rpw) / 2, rpy = y0 + c.TILE_H - rph - 8;
        ctx.save();
        ctx.fillStyle = 'rgba(62, 28, 14, 0.92)';
        roundRect(ctx, rpx, rpy, rpw, rph, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 198, 112, 0.9)';
        ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#e08354';
        ctx.beginPath(); ctx.arc(rpx + 10, rpy + rph / 2, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff3e2';
        ctx.font = 'bold 11px ' + (K.FONT || 'sans-serif');
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('Planter Pot', rpx + 18, rpy + rph / 2 + 0.5);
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
    this._drawnMounts = null;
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
    this._drawLaneDanger(ctx, game);
    if (typeof this._mounts === 'function') this._mounts(ctx, game, time);
  };

  /**
   * Unguarded lane breach warning VFX: when a lane's house guard is lost and a living Gloomling
   * enters the left 2 columns of that lane, draw a left-edge danger gradient glow and a crisp
   * warning chevron/exclamation on the patio edge. Respects colorblind and reducedMotion settings.
   */
  Renderer.prototype._drawLaneDanger = function (ctx, game) {
    if (!game || game.state !== 'PLAYING') return;
    if (typeof game.guardLost !== 'function') return;
    var c = C(), rules = rulesOf(game), rows = c.ROWS || 5;
    var houseX = num(c.HOUSE_X, 150);
    var lawnX = num(c.LAWN_X, 220), lawnY = num(c.LAWN_Y, 130);
    var tw = num(c.TILE_W, 100), th = num(c.TILE_H, 114);
    var gx = num(c.HOUSE_GUARD_X, 118);
    var warnX = lawnX + tw * 2;
    var glowEndX = lawnX + tw * 0.9;
    var span = Math.max(1, warnX - houseX);
    var time = num(game.time, 0);
    var still = setting('reducedMotion', false);
    var cb = setting('colorblind', false);
    var rgb = cb ? '255,154,31' : '255,56,56';
    var hex = cb ? '#ff9a1f' : '#ff3838';
    var darkRim = cb ? '#3a1f05' : '#3a0b0b';

    for (var r = 0; r < rows; r++) {
      var open = (typeof game.laneOpen === 'function') ? game.laneOpen(r) : laneOpen(rules, r);
      if (!open || !game.guardLost(r)) continue;
      var list = (typeof game.enemiesInRow === 'function') ? game.enemiesInRow(r) : null;
      if (!Array.isArray(list) || !list.length) continue;

      var minX = Infinity;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e || e.dead || e.state === 'DYING' || (typeof e.hp === 'number' && e.hp <= 0)) continue;
        if (typeof e.x === 'number' && isFinite(e.x) && e.x < warnX && e.x < minX) minX = e.x;
      }
      if (!isFinite(minX)) continue;

      var u = clamp(1 - (minX - houseX) / span, 0, 1);
      var pulse = still ? 0.78 : (0.55 + 0.45 * Math.sin(time * (4.2 + u * 4.5) + r * 0.9));
      var y0 = lawnY + r * th;
      var cy = y0 + th * 0.52;

      ctx.save();
      // Left-edge horizontal danger gradient glow from HOUSE_X to LAWN_X + TILE_W * 0.9
      var baseA = clamp((0.22 + 0.34 * u) * pulse, 0.14, 0.62);
      var grad = ctx.createLinearGradient(houseX, 0, glowEndX, 0);
      grad.addColorStop(0, 'rgba(' + rgb + ',' + baseA.toFixed(3) + ')');
      grad.addColorStop(0.45, 'rgba(' + rgb + ',' + (baseA * 0.48).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = grad;
      ctx.fillRect(houseX, y0 + 2, glowEndX - houseX, th - 4);

      // Crisp left-edge warning bar at HOUSE_X
      ctx.fillStyle = 'rgba(' + rgb + ',' + clamp(baseA * 1.45, 0.35, 0.92).toFixed(3) + ')';
      ctx.fillRect(houseX, y0 + 4, 4, th - 8);

      // Warning badge (triangle + exclamation) and left-pointing chevron on the patio edge at HOUSE_GUARD_X
      var badgeAlpha = clamp(0.72 + 0.28 * pulse, 0.72, 1);
      var nudge = still ? 0 : Math.sin(time * (6 + u * 4) + r) * 2.5;
      ctx.globalAlpha = badgeAlpha;

      // Soft halo behind warning icon
      var halo = ctx.createRadialGradient(gx, cy, 2, gx, cy, 24);
      halo.addColorStop(0, 'rgba(' + rgb + ',0.45)');
      halo.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(gx, cy, 24, 0, Math.PI * 2);
      ctx.fill();

      // Warning triangle with crisp dark outline
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, cy - 14);
      ctx.lineTo(gx + 14, cy + 11);
      ctx.lineTo(gx - 14, cy + 11);
      ctx.closePath();
      ctx.fillStyle = hex;
      ctx.fill();
      ctx.strokeStyle = darkRim;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Crisp white exclamation mark inside triangle
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(gx, cy - 6);
      ctx.lineTo(gx, cy + 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(gx, cy + 6.5, 1.7, 0, Math.PI * 2);
      ctx.fill();

      // Left-pointing warning chevron beside the badge toward the house edge
      var cx = gx + 21 + nudge;
      ctx.strokeStyle = darkRim;
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy - 7);
      ctx.lineTo(cx - 2, cy);
      ctx.lineTo(cx + 5, cy + 7);
      ctx.stroke();
      ctx.strokeStyle = hex;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.restore();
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

  // ---------------------------------------------------------------- weather
  /** Active weather over the lawn. Fades in and out; reduced motion keeps only the tint. Kept light so lanes stay readable. */
  Renderer.prototype._weather = function (ctx, game, time) {
    var c = C(), w = game.weather, W = c.WEATHER, LX = c.LAWN_X, LY = c.LAWN_Y, i, x, y, h1, h2;
    var RW = c.STAGE_W, LH = c.ROWS * c.TILE_H, H = LY + LH;
    var k = clamp(Math.min(W.TIME - w.t, w.t) / 1.2, 0, 1), still = setting('reducedMotion', false);
    ctx.beginPath(); ctx.rect(0, LY - 8, RW, LH + 8); ctx.clip();
    var tint = { rain: '60,110,150,0.13', sun: '255,214,90,0.13', wind: '225,245,255,0.07', storm: '26,24,62,0.30', gloom: '96,30,140,0.20' }[w.id].split(',');
    ctx.fillStyle = 'rgba(' + tint.slice(0, 3).join(',') + ',' + (tint[3] * k).toFixed(3) + ')';
    ctx.fillRect(0, LY - 8, RW, LH + 8);
    if (still) return;
    ctx.globalAlpha = k;
    ctx.lineCap = 'round';
    if (w.id === 'rain' || w.id === 'storm') {
      ctx.strokeStyle = w.id === 'rain' ? 'rgba(190,232,255,0.6)' : 'rgba(190,200,240,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (i = 0; i < 90; i++) {
        h1 = hash(i * 3 + 1); h2 = hash(i * 5 + 2);
        y = LY - 30 + ((h2 * (LH + 60) + time * (620 + h1 * 260)) % (LH + 60));
        x = ((h1 * (RW + 160) - (y - LY) * 0.18 + RW) % RW);
        ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 20);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(220,244,255,0.55)'; ctx.lineWidth = 1.5; // splashes
      for (i = 0; i < 22; i++) {
        var cyc = time * 1.9 + hash(i + 40), n = Math.floor(cyc), f = cyc - n;
        ctx.globalAlpha = k * (1 - f);
        ctx.beginPath(); ctx.ellipse(LX + hash(i * 31 + n * 7) * c.COLS * c.TILE_W, LY + hash(i * 17 + n * 13) * LH, 3 + f * 10, 1 + f * 3.5, 0, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (w.id === 'sun') {
      for (i = 0; i < 5; i++) { // light shafts from the upper left
        x = 120 + i * 230 + Math.sin(time * 0.4 + i) * 30;
        ctx.globalAlpha = k * (0.6 + 0.4 * Math.sin(time * 0.9 + i * 1.8));
        var g = ctx.createLinearGradient(0, LY, 0, H);
        g.addColorStop(0, 'rgba(255,240,160,0.34)'); g.addColorStop(1, 'rgba(255,240,160,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(x, LY - 8); ctx.lineTo(x + 70, LY - 8); ctx.lineTo(x + 330, H); ctx.lineTo(x + 170, H); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#fff3a8';
      for (i = 0; i < 16; i++) {
        ctx.globalAlpha = k * (0.4 + 0.4 * Math.sin(time * 2.4 + i * 1.7));
        star4(ctx, LX + hash(i + 11) * 900, LY + (1 - ((hash(i + 3) + time * 0.04) % 1)) * LH, 5);
      }
    } else {
      // wind blows right (against the Gloomlings); the Gloom Tide flows left with them
      var wind = w.id === 'wind', dir = wind ? 1 : -1;
      ctx.strokeStyle = wind ? 'rgba(255,255,255,0.55)' : 'rgba(206,150,255,0.5)'; ctx.lineWidth = 3;
      for (i = 0; i < 13; i++) {
        h1 = hash(i * 7 + 5); h2 = hash(i * 11 + 9);
        var u = (h1 + time * (0.32 + h2 * 0.25)) % 1;
        x = dir > 0 ? u * (RW + 300) - 150 : RW + 150 - u * (RW + 300);
        y = LY + 20 + h2 * (LH - 40);
        ctx.globalAlpha = k * Math.sin(u * Math.PI);
        ctx.beginPath(); ctx.moveTo(x - 80 * dir, y); ctx.bezierCurveTo(x - 40 * dir, y - 12, x, y + 12, x + 50 * dir, y - 2); ctx.stroke();
        if (wind) {
          ctx.save(); ctx.translate(x + 70, y + Math.sin(time * 5 + i) * 12); ctx.rotate(time * 5 + i);
          ctx.fillStyle = i % 2 ? '#a6dc6a' : '#e8c25a'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else soft(ctx, '120,50,170', x, y, 110, 34, 0.45);
      }
    }
  };

  // ---------------------------------------------------------------- fog (Misty Marsh)
  var FOG_SUB = 5;   // fog mask cells per tile side; smooth upscaling turns them into soft, billowing edges
  /**
   * Mist over every fogged tile (game.isFogged); Lumen Bulbs light their area. Drawn above the lawn entities.
   * Each tile has a density that eases toward 0 or 1, so fog rolls back when a bulb lights it.
   */
  Renderer.prototype._fog = function (ctx, game, time) {
    var c = C(), fog = rulesOf(game).fog;
    if (!fog || typeof game.isFogged !== 'function') return;
    var still = setting('reducedMotion', false);
    var F = this.fogF, r, col, i, n = c.ROWS * c.COLS, fresh = false;
    if (!F || F.run !== game.runId || F.n !== n || time < F.time) {
      F = this.fogF = { run: game.runId, n: n, d: [], time: time, cv: makeCanvas(c.COLS * FOG_SUB, c.ROWS * FOG_SUB) };
      fresh = true;
    }
    if (!F.cv) return;
    var step = fresh || still ? 1 : clamp((time - F.time) * 2.2, 0, 1);
    F.time = time;
    for (r = 0; r < c.ROWS; r++) {
      for (col = 0; col < c.COLS; col++) {
        i = r * c.COLS + col;
        var want = game.isFogged(r, col) ? 1 : 0;
        F.d[i] = F.d[i] == null ? want : F.d[i] + clamp(want - F.d[i], -step, step);
      }
    }
    // density field -> small alpha mask
    var w = F.cv.width, h = F.cv.height, g = F.cv.getContext('2d'), img = F.img || (F.img = g.createImageData(w, h));
    var ft = still ? 0 : time;
    for (var py = 0; py < h; py++) {
      for (var px = 0; px < w; px++) {
        r = Math.floor(py / FOG_SUB); col = Math.floor(px / FOG_SUB);
        var d = F.d[r * c.COLS + col], fx = px % FOG_SUB;
        // feather the leading edge inside the fogged tile, so clear tiles stay fully clear
        if (d > 0 && fx < 2 && col > 0) d *= 1 - (1 - F.d[r * c.COLS + col - 1]) * (fx === 0 ? 0.6 : 0.25);
        var bill = 0.045 * (Math.sin(px * 0.55 + ft * 0.6 + py * 0.35) + Math.sin(py * 0.8 - ft * 0.45 + px * 0.2));
        var k = (py * w + px) * 4;
        img.data[k] = 204 + bill * 260; img.data[k + 1] = 217 + bill * 220; img.data[k + 2] = 222 + bill * 200;
        img.data[k + 3] = clamp(d * (0.85 + bill), 0, 0.94) * 255;
      }
    }
    g.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(F.cv, c.LAWN_X, c.LAWN_Y, c.COLS * c.TILE_W, c.ROWS * c.TILE_H);
    if (still) return;
    // drifting billows across the fog bank
    var fx0 = c.LAWN_X + fog.fromCol * c.TILE_W, fw = (c.COLS - fog.fromCol) * c.TILE_W;
    ctx.beginPath(); ctx.rect(c.LAWN_X, c.LAWN_Y, c.COLS * c.TILE_W, c.ROWS * c.TILE_H); ctx.clip();
    for (i = 0; i < 14; i++) {
      var h1 = hash(i * 7 + 3), u = ((h1 * fw + time * (8 + h1 * 10)) % fw) / fw;
      var wx = fx0 + u * fw, wy = c.LAWN_Y + hash(i * 11 + 1) * c.ROWS * c.TILE_H + Math.sin(time * 0.5 + i) * 8;
      var tr = Math.floor((wy - c.LAWN_Y) / c.TILE_H), tc = Math.floor((wx - c.LAWN_X) / c.TILE_W);
      var dens = F.d[clamp(tr, 0, c.ROWS - 1) * c.COLS + clamp(tc, 0, c.COLS - 1)] || 0;
      soft(ctx, '246,250,252', wx, wy, 80 + h1 * 50, 26 + h1 * 16, 0.5 * dens * Math.min(1, u * 6, (1 - u) * 6));
    }
  };
})();
