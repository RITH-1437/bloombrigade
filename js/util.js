/* Bloom Brigade — BB.util: small, DOM-free helpers shared by every module. (Lane A) */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  function cfg() { return BB.CFG; }

  var nextId = 1;

  var util = {
    clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
    lerp: function (a, b, t) { return a + (b - a) * t; },

    /** mulberry32 seeded PRNG: returns () => float in [0,1). */
    makeRng: function (seed) {
      var s = (seed >>> 0) || 0x9e3779b9;
      return function () {
        s = (s + 0x6D2B79F5) >>> 0;
        var t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    /** Cell center in logical px. */
    cellCenter: function (r, c) {
      var C = cfg();
      return { x: C.LAWN_X + c * C.TILE_W + C.TILE_W / 2, y: C.LAWN_Y + r * C.TILE_H + C.TILE_H / 2 };
    },

    /** Ground line (feet) y of a row. */
    rowY: function (r) {
      var C = cfg();
      return C.LAWN_Y + r * C.TILE_H + C.TILE_H * 0.78;
    },

    /** Center x of a column. */
    colX: function (c) {
      var C = cfg();
      return C.LAWN_X + c * C.TILE_W + C.TILE_W / 2;
    },

    /** {row, col} for a logical point, or null outside the lawn. */
    cellAt: function (x, y) {
      var C = cfg();
      if (x < C.LAWN_X || y < C.LAWN_Y) return null;
      var col = Math.floor((x - C.LAWN_X) / C.TILE_W);
      var row = Math.floor((y - C.LAWN_Y) / C.TILE_H);
      if (col < 0 || col >= C.COLS || row < 0 || row >= C.ROWS) return null;
      return { row: row, col: col };
    },

    uid: function () { return nextId++; },

    easeOutCubic: function (t) { var u = 1 - t; return 1 - u * u * u; },
    easeOutBack: function (t) {
      var c1 = 1.70158, c3 = c1 + 1, u = t - 1;
      return 1 + c3 * u * u * u + c1 * u * u;
    },
    dist: function (ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
  };

  BB.util = util;
})();
