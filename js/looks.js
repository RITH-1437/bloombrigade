/* Bloom Brigade: BB.Looks draws what Garden Mastery unlocks (PROG.MASTERY): alternate colours and small effects.
 *
 * BB.Looks.dress(img, key, skin)               a recoloured copy of a sprout sprite (cached), or `img` itself without a skin
 * BB.Looks.fx(ctx, id, x, y, time, seed, a)    the effect around a sprout whose feet are at x,y; draws nothing for id ''
 * BB.Looks.ring(ctx, x, y, time, a)            the glowing ring under a gilded sprout
 *
 * Looks are pictures only. The simulation never reads them, and a match plays the same with or without them.
 */
(function () {
  'use strict';
  window.BB = window.BB || {};
  var BB = window.BB;

  var K = 3;        // pixels per sprite unit in the cached copy
  var cache = {};

  function still() { try { return !!(BB.Meta && BB.Meta.setting('reducedMotion')); } catch (e) { return false; } }

  /** Fills the canvas with a colour (or a top to bottom blend of two) in a blend mode. The sprite's shape is cut out at the end. */
  function wash(g, w, h, mode, alpha, top, bottom) {
    var gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, top); gr.addColorStop(1, bottom || top);
    g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }

  // 'color' keeps light and dark, so outlines, eyes and shading survive the new hue.
  var SKINS = {
    dawn: function (g, w, h) {
      wash(g, w, h, 'color', 0.62, '#ffb056', '#ff5f97');
      wash(g, w, h, 'soft-light', 0.45, '#fff0c4', '#ff9db4');
    },
    midnight: function (g, w, h) {
      wash(g, w, h, 'color', 0.72, '#7a5cf0', '#2f6fe0');
      wash(g, w, h, 'multiply', 0.5, '#c9c2ff', '#8f98e6');
      g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.9; g.fillStyle = '#ffffff';
      for (var i = 0; i < 16; i++) { // a fixed little sky, the same on every sprout
        var x = (i * 0.618 + 0.13) % 1, y = (i * 0.381 + 0.07) % 1, r = (i % 3 ? 0.7 : 1.3) * K;
        g.beginPath(); g.arc(x * w, y * h, r, 0, Math.PI * 2); g.fill();
      }
    },
    gilded: function (g, w, h) {
      wash(g, w, h, 'color', 0.94, '#ffcf3f', '#e08a12');
      wash(g, w, h, 'soft-light', 0.55, '#fff6cc', '#c77a10');
      g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.3; g.fillStyle = '#ffffff'; // a polished streak
      g.beginPath(); g.moveTo(w * 0.18, h); g.lineTo(w * 0.62, 0); g.lineTo(w * 0.76, 0); g.lineTo(w * 0.32, h); g.closePath(); g.fill();
    }
  };

  function dress(img, key, skin) {
    var paint = SKINS[skin], w = img && (img.naturalWidth || img.width), h = img && (img.naturalHeight || img.height);
    if (!paint || !w || !h || typeof document === 'undefined') return img;
    var id = key + '|' + skin;
    if (cache[id]) return cache[id];
    var cv = document.createElement('canvas'), g;
    cv.width = Math.round(w * K); cv.height = Math.round(h * K);
    g = cv.getContext('2d');
    g.drawImage(img, 0, 0, cv.width, cv.height);
    paint(g, cv.width, cv.height);
    g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 1;
    g.drawImage(img, 0, 0, cv.width, cv.height);
    cv.naturalWidth = w; cv.naturalHeight = h; // drawn at the size of the sprite it replaces
    return (cache[id] = cv);
  }

  function twinkle(ctx, x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, q = i % 2 ? r * 0.32 : r;
      ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.closePath(); ctx.fill();
  }

  var FX = {
    glimmer: function (ctx, x, y, t, seed, a) {
      for (var i = 0; i < 3; i++) {
        var u = (t * 0.45 + i / 3 + seed) % 1, turn = Math.floor(t * 0.45 + i / 3 + seed), side = Math.sin(turn * 12.9 + i * 4.1 + seed * 7);
        ctx.globalAlpha = a * Math.sin(u * Math.PI) * 0.95;
        ctx.fillStyle = i % 2 ? '#fff3b0' : '#ffffff';
        twinkle(ctx, x + side * 34, y - 26 - ((turn * 37 + i * 23) % 62), 6.5);
      }
    },
    petals: function (ctx, x, y, t, seed, a) {
      for (var i = 0; i < 4; i++) {
        var an = t * 0.9 + i * Math.PI / 2 + seed * 6.28, deep = Math.sin(an); // deep > 0: in front of the sprout
        ctx.save();
        ctx.globalAlpha = a * (0.62 + 0.3 * deep);
        ctx.translate(x + Math.cos(an) * 38, y - 34 + deep * 10 + Math.sin(t * 1.7 + i * 2) * 8);
        ctx.rotate(an * 1.4 + i);
        ctx.scale(1, 0.6);
        ctx.fillStyle = i % 2 ? '#ff9cc2' : '#ffd0e2'; ctx.strokeStyle = 'rgba(140,40,84,0.6)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, -7); ctx.quadraticCurveTo(7, -1, 0, 7); ctx.quadraticCurveTo(-7, -1, 0, -7); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
  };

  function fx(ctx, id, x, y, time, seed, alpha) {
    if (!FX[id] || !(alpha > 0.02)) return;
    ctx.save();
    FX[id](ctx, x, y, still() ? 0.7 : time, seed || 0, alpha);
    ctx.restore();
  }

  function ring(ctx, x, y, time, alpha) {
    if (!(alpha > 0.02)) return;
    var beat = still() ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.2);
    ctx.save();
    ctx.globalAlpha = alpha * (0.55 + 0.3 * beat);
    ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y, 38, 11, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha *= 0.55; ctx.lineWidth = 7; ctx.strokeStyle = '#fff2a8';
    ctx.beginPath(); ctx.ellipse(x, y, 38, 11, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  BB.Looks = { SKINS: Object.keys(SKINS), FX: Object.keys(FX), dress: dress, fx: fx, ring: ring };
})();
