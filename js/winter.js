/* Bloom Brigade: Winter Festival cosmetics (snow, sprout outfits, carried tree / gift).
 * Data and the on/off switch live in PROG.WINTER_EVENT (js/progression.js). Drawing only: nothing here touches the sim.
 * Every function is a no-op while the event is off.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var FLAKES = 60; // hard cap on falling snow particles
  var INK = '#2a1a24';

  function on() { return !!(BB.PROG && BB.PROG.WINTER_EVENT && BB.PROG.WINTER_EVENT.active === true); }
  function rnd(n) { var v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
  function wrap(v, max) { return ((v % max) + max) % max; }

  function shape(ctx, fill, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
  }
  function ball(ctx, fill, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
  }

  /** Santa hat; (x, y) is the middle of its brim. */
  function hat(ctx, x, y, w) {
    var h = w * 0.8;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x - w * 0.1, y - h * 1.35, x + w * 0.62, y - h * 0.45);
    ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.5, x + w / 2, y);
    ctx.closePath();
    ctx.fillStyle = '#d8342f'; ctx.fill(); ctx.stroke();
    ball(ctx, '#ffffff', x + w * 0.64, y - h * 0.4, w * 0.13);
    shape(ctx, '#ffffff', [x - w * 0.56, y - 4, x + w * 0.56, y - 4, x + w * 0.56, y + 4, x - w * 0.56, y + 4]);
  }

  /** Knitted scarf wrapped at height y, with one hanging end. */
  function scarf(ctx, x, y, w) {
    shape(ctx, '#2f8f55', [x + w * 0.18, y + 2, x + w * 0.36, y + 2, x + w * 0.42, y + 19, x + w * 0.24, y + 20]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y - 5);
    ctx.quadraticCurveTo(x, y + 2, x + w / 2, y - 5);
    ctx.lineTo(x + w / 2, y + 4);
    ctx.quadraticCurveTo(x, y + 12, x - w / 2, y + 4);
    ctx.closePath();
    ctx.fillStyle = '#d8342f'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff4d6';
    for (var i = -2; i <= 2; i++) ctx.fillRect(x + i * w * 0.17 - 1.5, y - 2 + (4 - i * i) * 0.8, 3, 7);
  }

  // Where each outfit sits, in sprite units from the feet (sprites are 100 x 110).
  var FIT = {
    dewbloom: { x: 0, y: -91, w: 30 },
    frostThistle: { x: -6, y: -77, w: 36 },
    stonecap: { x: 0, y: -13, w: 58 }
  };

  /** Draws the sprout's outfit; call right after its sprite, inside the same transform. */
  function dress(ctx, type) {
    var kind = on() && (BB.PROG.WINTER_EVENT.wear || {})[type], at = FIT[type];
    if (!kind || !at) return false;
    ctx.save();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    (kind === 'scarf' ? scarf : hat)(ctx, at.x, at.y, at.w);
    ctx.restore();
    return true;
  }

  /** The Christmas item a Gloomling carries ('tree' | 'gift'); same transform as its sprite. */
  function carry(ctx, kind) {
    if (!on() || !kind) return false;
    ctx.save();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    if (kind === 'tree') {
      var x = 34, y = -20;
      shape(ctx, '#7a4a22', [x - 4, y - 8, x + 4, y - 8, x + 4, y + 2, x - 4, y + 2]);
      shape(ctx, '#1f6b3a', [x - 22, y - 8, x + 22, y - 8, x, y - 34]);
      shape(ctx, '#278247', [x - 18, y - 24, x + 18, y - 24, x, y - 48]);
      shape(ctx, '#2f9a55', [x - 13, y - 40, x + 13, y - 40, x, y - 62]);
      ball(ctx, '#ffd85a', x, y - 63, 4.5);
      ball(ctx, '#e8473f', x - 9, y - 15, 3);
      ball(ctx, '#7fd9ff', x + 8, y - 30, 3);
      ball(ctx, '#e8473f', x + 1, y - 45, 3);
    } else {
      shape(ctx, '#d8342f', [4, -30, 36, -30, 36, -4, 4, -4]);
      shape(ctx, '#e8574f', [1, -37, 39, -37, 39, -28, 1, -28]);
      ctx.fillStyle = '#ffd85a';
      ctx.fillRect(17, -37, 6, 33);
      ball(ctx, '#ffd85a', 15, -41, 5);
      ball(ctx, '#ffd85a', 25, -41, 5);
    }
    ctx.restore();
    return true;
  }

  /** Cool tint, a drift along the bottom edge and (unless calm) falling snow, in logical stage coordinates. */
  function snow(ctx, time, calm) {
    if (!on()) return 0;
    var C = BB.CFG, W = C.STAGE_W, H = C.STAGE_H, i, drawn = 0;
    ctx.fillStyle = 'rgba(190,218,255,0.07)';
    ctx.fillRect(0, C.HUD_H, W, H - C.HUD_H);
    ctx.fillStyle = 'rgba(244,250,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (i = 0; i <= 16; i++) ctx.quadraticCurveTo(i * 80 - 40, H - 16 - rnd(i) * 8, i * 80, H - 7);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    if (calm) return 0; // reduced motion: the still snow only
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    for (i = 0; i < FLAKES; i++) {
      var r = 1.2 + rnd(i + 0.3) * 1.8;
      var x = wrap(rnd(i) * W + Math.sin(time * 0.7 + i) * 16 + time * 6, W);
      var y = wrap(rnd(i + 0.7) * H + time * (18 + r * 12), H);
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
      drawn++;
    }
    ctx.fill();
    return drawn;
  }

  /** Snow lying on the lawn tiles, with faint drift lines. Still picture: painted once into the cached backdrop,
   *  under the rule tiles. The two tile tones and the lane lines keep the grid readable. Returns tiles covered. */
  function snowGround(ctx, rules) {
    if (!on() || (rules && (rules.roof || rules.vents))) return 0; // roofs have no lawn; the volcano stays warm
    var C = BB.CFG, LX = C.LAWN_X, LY = C.LAWN_Y, TW = C.TILE_W, TH = C.TILE_H, W = C.COLS * TW, r, c, i;
    ctx.save();
    for (r = 0; r < C.ROWS; r++) {
      for (c = 0; c < C.COLS; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(232,242,252,0.86)' : 'rgba(204,224,245,0.86)';
        ctx.fillRect(LX + c * TW, LY + r * TH, TW, TH);
      }
    }
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(128,166,208,0.35)';
    ctx.beginPath();
    for (i = 0; i < C.ROWS * C.COLS; i++) { // one short drift per tile
      var x = LX + (i % C.COLS) * TW + 8 + rnd(i + 0.1) * (TW - 56);
      var y = LY + Math.floor(i / C.COLS) * TH + 18 + rnd(i + 0.5) * (TH - 34);
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 20, y - 7, x + 44, y - 1);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(74,112,164,0.34)'; // lane lines
    for (r = 1; r < C.ROWS; r++) ctx.fillRect(LX, LY + r * TH - 1.5, W, 3);
    ctx.restore();
    return C.ROWS * C.COLS;
  }

  /** Snow settled on the top edge of the seed-bar plank (x, y, w). */
  function hudTrim(ctx, x, y, w) {
    if (!on()) return false;
    var n = Math.max(1, Math.round(w / 40)), step = (w - 24) / n, i;
    ctx.save();
    ctx.fillStyle = 'rgba(244,250,255,0.95)';
    ctx.beginPath();
    ctx.moveTo(x + 12, y);
    ctx.lineTo(x + w - 12, y);
    for (i = n; i > 0; i--) ctx.quadraticCurveTo(x + 12 + (i - 0.5) * step, y + 4 + rnd(i) * 8, x + 12 + (i - 1) * step, y + 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return true;
  }

  BB.Winter = { FLAKES: FLAKES, on: on, dress: dress, carry: carry, snow: snow, snowGround: snowGround, hudTrim: hudTrim };
})();
