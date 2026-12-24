/* Bloom Brigade — boot, responsive DPR-aware stage, fixed-step loop and input. (Lane A)
 *
 * Exposes window.BB.app = { game, hud, renderer, meta, step(n), setSpeed(k), getSpeed(), resize() }.
 * Boot order: BB.Meta.init() -> new BB.Game() -> BB.Meta.attach(game) -> (assets) -> Renderer -> Hud -> Audio.
 * Hotkeys 1..N map to game.rules.cardOrder.
 * Emits game event 'ready' once assets are loaded (or the 4s timeout passed) and the loop is running.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});
  var CFG = BB.CFG;
  var W = CFG.STAGE_W, H = CFG.STAGE_H, STEP = CFG.SIM_STEP;

  var app = (BB.app = BB.app || {});
  var game = null, hud = null, renderer = null;
  var stage, canvas, overlay, ctx;
  var view = { scale: 1, dpr: 1, cssW: W, cssH: H, offsetX: 0, offsetY: 0, needsLandscape: false };
  var autoPausedForRotate = false;
  var safeProbe = null;
  var speed = 1, acc = 0, last = 0, running = false, ready = false;
  var pointer = null;           // last pointer position in logical coords (or null when outside)
  var draggingCard = null;      // card id currently being dragged from the seed bar (or null)
  var draggingBelt = null;      // belt slot index currently being dragged from the conveyor (or null)
  var audioInited = false;
  var logged = {};

  function logOnce(key, err) {
    if (logged[key]) return;
    logged[key] = true;
    console.error('[BB.main] ' + key + ' failed:', err);
  }

  function safe(key, fn) {
    try { return fn(); } catch (err) { logOnce(key, err); return undefined; }
  }

  /* ------------------------------------------------------------------ DOM / stage */

  function ensureDom() {
    stage = document.getElementById('stage');
    if (!stage) {
      stage = document.createElement('div');
      stage.id = 'stage';
      document.body.appendChild(stage);
    }
    canvas = document.getElementById('game');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'game';
      stage.insertBefore(canvas, stage.firstChild);
    }
    overlay = document.getElementById('overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'overlay';
      stage.appendChild(overlay);
    }
    // Screen-reader support: keyboard instructions for the lawn, and a polite live region for game news.
    if (!document.getElementById('sr-help')) {
      var help = document.createElement('p');
      help.id = 'sr-help';
      help.className = 'sr-only';
      help.textContent = 'Keys: 1 to 8 pick a sprout, S picks the shovel, Q uses a full Super Bloom on a sprout, arrow keys move the tile cursor, Enter plants or digs, ' +
        'C collects all dew, P pauses, X toggles 2x speed, M mutes.';
      stage.appendChild(help);
      var live = document.createElement('div');
      live.id = 'sr-status';
      live.className = 'sr-only';
      live.setAttribute('aria-live', 'polite');
      stage.appendChild(live);
    }
    canvas.setAttribute('aria-describedby', 'sr-help');
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-roledescription', 'garden lawn');
    ctx = canvas.getContext('2d');
    canvas.style.touchAction = 'none';
    canvas.setAttribute('tabindex', '0');
  }

  function isTouchDevice() {
    var coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var touch = (navigator.maxTouchPoints || 0) > 0 && Math.min(window.screen.width || 9999, window.screen.height || 9999) <= 1024;
    return coarse || touch;
  }

  // Phones and tablets play in landscape, like desktop. Held upright, a touch device shows the
  // "Rotate to Landscape" card (#rotate-guard) and a running match pauses until it is turned back.
  function updateOrientationGate(vw, vh) {
    var needsLand = isTouchDevice() && vh > vw;
    view.needsLandscape = needsLand;
    document.body.classList.toggle('needs-landscape', needsLand);

    if (game) {
      if (needsLand && game.state === 'PLAYING') {
        game.pause();
        autoPausedForRotate = true;
      } else if (!needsLand && autoPausedForRotate && game.state === 'PAUSED') {
        autoPausedForRotate = false;
        game.resume();
      }
    }
  }

  // Notches and rounded corners (viewport-fit=cover): the stage is fitted inside the safe area.
  function safeInsets() {
    try {
      if (!safeProbe) {
        safeProbe = document.createElement('div');
        safeProbe.setAttribute('aria-hidden', 'true');
        safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
          'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
        document.body.appendChild(safeProbe);
      }
      var cs = window.getComputedStyle(safeProbe);
      return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0,
               b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    } catch (err) { return { t: 0, r: 0, b: 0, l: 0 }; }
  }

  function resize() {
    var vv = window.visualViewport;
    var vw = Math.max(1, (vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || W);
    var vh = Math.max(1, (vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || H);
    updateOrientationGate(vw, vh);

    var ins = safeInsets();
    var availW = Math.max(120, vw - ins.l - ins.r), availH = Math.max(120, vh - ins.t - ins.b);
    var scale = Math.min(availW / W, availH / H);
    var stageW = W * scale, stageH = H * scale;
    var offsetX = ins.l + (availW - stageW) / 2;
    var offsetY = ins.t + (availH - stageH) / 2;
    var dpr = Math.min(window.devicePixelRatio || 1, 3);

    var st = stage.style;
    st.position = 'fixed';
    st.left = '0px';
    st.top = '0px';
    st.width = vw + 'px';
    st.height = vh + 'px';
    st.setProperty('--stage-scale', String(scale));
    st.setProperty('--stage-ox', offsetX + 'px');
    st.setProperty('--stage-oy', offsetY + 'px');
    st.setProperty('--stage-w', vw + 'px');
    st.setProperty('--stage-h', vh + 'px');

    canvas.style.width = vw + 'px';
    canvas.style.height = vh + 'px';
    var bw = Math.max(1, Math.round(vw * dpr)), bh = Math.max(1, Math.round(vh * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;

    view.scale = scale; view.dpr = dpr; view.cssW = vw; view.cssH = vh;
    view.offsetX = offsetX; view.offsetY = offsetY;

    // The DOM overlay (menu hub, pause, results, dialogs) is NOT locked to the lawn's 16:9 box: it fills the whole
    // safe area at its own scale, so it never letterboxes and text stays legible on small screens. Big screens use
    // the lawn's fit scale (1080p: 1.5 -> a 1280x720 layout box); small ones get a larger scale than the lawn (the box
    // is then at least about 900x500 layout px, and the Stages tab scrolls inside its frame).
    var uiScale = Math.max(scale, Math.min(availW / UI_MIN_W, availH / UI_MIN_H, UI_SMALL_MAX));
    view.uiScale = uiScale;
    st.setProperty('--ui-scale', String(uiScale));
    st.setProperty('--ui-ox', ins.l + 'px');
    st.setProperty('--ui-oy', ins.t + 'px');
    st.setProperty('--ui-w', (availW / uiScale) + 'px');
    st.setProperty('--ui-h', (availH / uiScale) + 'px');
    applyTransform();
  }
  var UI_MIN_W = 900, UI_MIN_H = 500, UI_SMALL_MAX = 0.85;

  // Orientation and fullscreen changes report the new size late on some browsers (iOS Safari, in-app browsers):
  // resize now and again once things settle, so the DPR backing store and pointer mapping always match the screen.
  function resizeSoon() {
    resize();
    setTimeout(resize, 120);
    setTimeout(resize, 400);
  }

  function applyTransform() {
    var s = view.scale * view.dpr;
    ctx.setTransform(s, 0, 0, s, view.offsetX * view.dpr, view.offsetY * view.dpr);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  }

  /* The space around the 16:9 stage (tall or square windows: bands above and below; wide windows: at the sides).
   * Painted as scenery instead of a flat colour: sky and clouds above, a hedge line where it meets the stage, garden
   * soil with grass and flowers below, hedge walls at the sides. Cached per canvas size and stage position. */
  var backdrop = { key: '', canvas: null };
  function paintBackdrop(b, w, h, sx, sy, sw, sh) {
    var g = b.getContext('2d'), k = Math.max(1, sh / 720), i, x;
    var base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#2a5a26'); base.addColorStop(0.5, '#36742c'); base.addColorStop(1, '#1e461a');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    var rnd = (function (seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; })(7);

    if (sy > 24) { // sky band above the stage
      var sky = g.createLinearGradient(0, 0, 0, sy);
      sky.addColorStop(0, '#7cc3e8'); sky.addColorStop(1, '#cbeaf2');
      g.fillStyle = sky; g.fillRect(0, 0, w, sy);
      g.fillStyle = 'rgba(255,255,255,0.85)';
      var clouds = Math.max(2, Math.round(w / (260 * k)));
      for (i = 0; i < clouds; i++) {
        var cx = (i + 0.3 + rnd() * 0.4) * (w / clouds), cy = sy * (0.25 + rnd() * 0.4), r = Math.min(sy * 0.22, 34 * k) * (0.7 + rnd() * 0.5);
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2); g.arc(cx + r * 0.9, cy + r * 0.2, r * 0.75, 0, Math.PI * 2);
        g.arc(cx - r * 0.9, cy + r * 0.25, r * 0.65, 0, Math.PI * 2); g.fill();
      }
      // hedge line meeting the stage's top edge
      var hy = sy, hr = 18 * k;
      g.fillStyle = '#2f6b28';
      g.beginPath(); g.moveTo(0, hy);
      for (x = 0; x <= w + hr; x += hr * 1.4) g.arc(x, hy, hr * (0.8 + rnd() * 0.4), Math.PI, 0);
      g.lineTo(w, hy + 2); g.lineTo(0, hy + 2); g.closePath(); g.fill();
    }

    if (h - (sy + sh) > 24) { // garden soil band below the stage
      var top = sy + sh, bh = h - top;
      var soil = g.createLinearGradient(0, top, 0, h);
      soil.addColorStop(0, '#6b4424'); soil.addColorStop(1, '#3f2814');
      g.fillStyle = soil; g.fillRect(0, top, w, bh);
      g.fillStyle = 'rgba(30,18,8,0.35)';
      var pebbles = Math.round(w * bh / (900 * k * k));
      for (i = 0; i < pebbles; i++) { g.beginPath(); g.ellipse(rnd() * w, top + 10 * k + rnd() * (bh - 12 * k), 3 * k, 2 * k, 0, 0, Math.PI * 2); g.fill(); }
      // grass fringe and small flowers along the top
      g.fillStyle = '#3c8a2c';
      g.beginPath(); g.moveTo(0, top);
      for (x = 0; x <= w; x += 8 * k) { g.lineTo(x + 4 * k, top + (6 + rnd() * 8) * k); g.lineTo(x + 8 * k, top); }
      g.closePath(); g.fill();
      var cols = ['#ffd85a', '#f6a0c0', '#fff4d6', '#9fd3f3'];
      var flowers = Math.max(3, Math.round(w / (90 * k)));
      for (i = 0; i < flowers; i++) {
        var fx = (i + rnd()) * (w / flowers), fy = top + (14 + rnd() * Math.min(40, bh / k - 24)) * k, fr = 4.5 * k;
        g.strokeStyle = '#3c8a2c'; g.lineWidth = 2 * k;
        g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - 9 * k); g.stroke();
        g.fillStyle = cols[i % cols.length];
        for (var pe = 0; pe < 5; pe++) { var a = pe * 1.2566; g.beginPath(); g.arc(fx + Math.cos(a) * fr, fy - 9 * k + Math.sin(a) * fr, fr * 0.7, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = '#c4560f'; g.beginPath(); g.arc(fx, fy - 9 * k, fr * 0.55, 0, Math.PI * 2); g.fill();
      }
    }

    if (sx > 24) { // hedge walls at the sides (wide windows)
      for (var side = 0; side < 2; side++) {
        var x0 = side ? sx + sw : 0;
        var hg = g.createLinearGradient(x0, 0, x0 + sx, 0);
        hg.addColorStop(side ? 0 : 1, '#1f4a1b'); hg.addColorStop(side ? 1 : 0, '#2d6526');
        g.fillStyle = hg; g.fillRect(x0, 0, sx, h);
        g.fillStyle = 'rgba(120,200,90,0.18)';
        var leaves = Math.round(sx * h / (500 * k * k));
        for (i = 0; i < leaves; i++) { g.beginPath(); g.ellipse(x0 + rnd() * sx, rnd() * h, 7 * k, 4 * k, rnd() * 3, 0, Math.PI * 2); g.fill(); }
      }
    }
  }
  /* Menu: the hub fills the screen, so behind it the garden tiles seamlessly across the whole viewport (lawn
   * stripes at the UI scale, with tufts and flowers) instead of the letterboxed 16:9 lawn. Cached per size. */
  var menuBackdrop = { key: '', canvas: null };
  function paintMenuBackdrop(b, w, h, k) {
    var g = b.getContext('2d');
    var tw = Math.max(24, Math.round(100 * k)), th = Math.max(28, Math.round(114 * k));
    for (var y = 0, r = 0; y < h; y += th, r++) {
      for (var x = 0, c = 0; x < w; x += tw, c++) {
        g.fillStyle = (r + c) % 2 ? '#5fae45' : '#6cbf4e';
        g.fillRect(x, y, tw, th);
      }
    }
    var rnd = (function (seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; })(11);
    var n = Math.round(w * h / (2600 * k * k));
    g.strokeStyle = 'rgba(40,110,30,0.55)'; g.lineWidth = Math.max(1, 1.6 * k); g.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var tx = rnd() * w, ty = rnd() * h, s = (4 + rnd() * 4) * k;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx - s * 0.5, ty - s); g.moveTo(tx, ty); g.lineTo(tx + s * 0.4, ty - s * 1.1); g.stroke();
    }
    var cols = ['#ffd85a', '#fff4d6', '#f6a0c0', '#9fd3f3'];
    for (i = 0; i < n / 6; i++) {
      g.fillStyle = cols[i % cols.length];
      g.beginPath(); g.arc(rnd() * w, rnd() * h, (1.6 + rnd() * 1.4) * k, 0, Math.PI * 2); g.fill();
    }
    var v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,30,10,0.35)');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
  }
  function fillMenuBackdrop() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var w = canvas.width, h = canvas.height, k = (view.uiScale || 1) * (view.dpr || 1);
    var key = w + 'x' + h + 'x' + k.toFixed(3);
    if (menuBackdrop.key !== key) {
      if (!menuBackdrop.canvas) menuBackdrop.canvas = document.createElement('canvas');
      menuBackdrop.canvas.width = w; menuBackdrop.canvas.height = h;
      try { paintMenuBackdrop(menuBackdrop.canvas, w, h, k); } catch (err) { logOnce('menuBackdrop', err); }
      menuBackdrop.key = key;
    }
    ctx.drawImage(menuBackdrop.canvas, 0, 0);
  }

  function fillViewportBackdrop() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var d = view.dpr || 1, w = canvas.width, h = canvas.height;
    var sx = Math.round((view.offsetX || 0) * d), sy = Math.round((view.offsetY || 0) * d);
    var sw = Math.round(W * (view.scale || 1) * d), sh = Math.round(H * (view.scale || 1) * d);
    var key = [w, h, sx, sy, sw, sh].join('x');
    if (backdrop.key !== key) {
      if (!backdrop.canvas) backdrop.canvas = document.createElement('canvas');
      backdrop.canvas.width = w; backdrop.canvas.height = h;
      try { paintBackdrop(backdrop.canvas, w, h, sx, sy, sw, sh); } catch (err) { logOnce('backdrop', err); }
      backdrop.key = key;
    }
    ctx.drawImage(backdrop.canvas, 0, 0);
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }
  // iPhone Safari has no element fullscreen; the menu hides its Fullscreen button there.
  function canFullscreen() {
    return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  }

  function onFullscreenChange() {
    resizeSoon();
    if (hud && typeof hud.refreshFullscreen === 'function') safe('hud.refreshFullscreen', function () { hud.refreshFullscreen(); });
  }

  function toggleFullscreen() {
    try {
      if (isFullscreen()) {
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) Promise.resolve(exit.call(document)).catch(function () {});
      } else {
        var el = stage || document.documentElement;
        var req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(function () {
            // Phones and tablets play in landscape: hold that orientation while fullscreen, where supported.
            if (isTouchDevice() && screen.orientation && screen.orientation.lock) {
              return screen.orientation.lock('landscape').catch(function () {});
            }
          }).catch(function () {});
        }
      }
    } catch (err) {
      logOnce('fullscreen', err);
    }
  }

  /* ------------------------------------------------------------------ loop */

  function stepSim(n) {
    for (var i = 0; i < n; i++) {
      try { game.update(STEP); } catch (err) { logOnce('game.update', err); }
    }
  }

  function draw(alpha) {
    if (game && game.state === 'MENU' && BB.Meta) { fillMenuBackdrop(); return; }
    fillViewportBackdrop();
    applyTransform();
    if (renderer && typeof renderer.render === 'function') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();
      safe('renderer.render', function () { renderer.render(ctx, game, alpha); });
      ctx.restore();
    } else {
      ctx.fillStyle = '#2f5d2a';
      ctx.fillRect(0, 0, W, H);
    }
    if (hud && typeof hud.render === 'function') {
      applyTransform();
      ctx.save();
      safe('hud.render', function () { hud.render(ctx, game); });
      ctx.restore();
    }
  }

  function drawLoading(t) {
    fillViewportBackdrop();
    applyTransform();
    ctx.fillStyle = '#cfeec4';
    ctx.font = '600 32px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var dots = '...'.slice(0, 1 + (Math.floor(t * 3) % 3));
    ctx.fillText('Bloom Brigade is waking up' + dots, W / 2, H / 2);
  }

  function frame(now) {
    window.requestAnimationFrame(frame);
    if (!last) last = now;
    var frameDt = Math.min(Math.max(0, (now - last) / 1000), CFG.MAX_FRAME_DT);
    last = now;
    if (!ready) { drawLoading(now / 1000); return; }

    acc += frameDt * speed;
    var maxSteps = Math.max(CFG.MAX_STEPS_PER_FRAME, Math.ceil(speed * 3)), steps = 0;
    while (acc >= STEP && steps < maxSteps) {
      try { game.update(STEP); } catch (err) { logOnce('game.update', err); }
      acc -= STEP;
      steps++;
    }
    if (steps >= maxSteps && acc > STEP) acc = 0; // drop backlog rather than spiral
    if (game.state === 'PLAYING') autoCollectDew();
    else acc = 0;

    refreshHover();
    draw(acc / STEP);
  }

  function autoCollectDew() {
    if (!game || game.state !== 'PLAYING') return;
    if (!BB.Meta || typeof BB.Meta.setting !== 'function' || !BB.Meta.setting('autoCollectDew')) return;
    if (game.ex) BB.Expeditions.auto(game);
    var list = game.pickups;
    if (!list || !list.length) return;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || p.dead) continue;
      if (p.state === 'RESTING' || (p.state === 'FALLING' && p.age > 0.6)) {
        game.tryCollectAt(p.x, p.y);
      }
    }
  }

  /* ------------------------------------------------------------------ input */

  function toLogical(ev) {
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height || !view.scale) return null;
    return {
      x: (ev.clientX - r.left - view.offsetX) / view.scale,
      y: (ev.clientY - r.top - view.offsetY) / view.scale
    };
  }

  function initAudio() {
    if (audioInited) return;
    audioInited = true;
    if (BB.Audio && typeof BB.Audio.init === 'function') safe('Audio.init', function () { BB.Audio.init(); });
  }

  function toggleMute() {
    if (BB.Meta && typeof BB.Meta.setMuted === 'function') {
      // Meta keeps the save, localStorage['bb.muted'] and BB.Audio in sync.
      safe('Meta.setMuted', function () {
        var cur = BB.Audio && typeof BB.Audio.isMuted === 'function' ? !!BB.Audio.isMuted() : BB.Meta.isMuted();
        BB.Meta.setMuted(!cur);
      });
      return;
    }
    if (!BB.Audio || typeof BB.Audio.setMuted !== 'function') return;
    safe('Audio.setMuted', function () {
      BB.Audio.setMuted(!(typeof BB.Audio.isMuted === 'function' && BB.Audio.isMuted()));
    });
  }

  function pickCard(id) {
    if (game.state !== 'PLAYING') return;
    var sel = game.selected;
    if (sel && sel.type === 'card' && sel.id === id) { game.select(null); return; }
    var card = game.cards[id];
    var def = (game.rules && game.rules.defenders && game.rules.defenders[id]) || CFG.DEFENDERS[id];
    if (!card || !def) return;
    if (card.cooldownLeft > 0) { game.emit('denied', { reason: 'cooldown', id: id }); return; }
    if (game.dew < def.cost) { game.emit('denied', { reason: 'dew', id: id }); return; }
    game.select({ type: 'card', id: id });
  }

  function pickBelt(slot) {
    if (!game || game.state !== 'PLAYING') return;
    if (!game.belt || !game.belt[slot]) return;
    var sel = game.selected;
    if (sel && sel.type === 'belt' && sel.slot === slot) { game.select(null); return; }
    game.select({ type: 'belt', slot: slot });
  }

  function pickShovel() {
    if (game.state !== 'PLAYING') return;
    var sel = game.selected;
    game.select(sel && sel.type === 'shovel' ? null : { type: 'shovel' });
  }

  function pickSuper() {
    if (game.state !== 'PLAYING') return;
    if (!game.superReady()) { game.emit('denied', { reason: 'charge' }); return; }
    game.select(game.selected && game.selected.type === 'super' ? null : { type: 'super' });
  }

  /** Star Tools (js/orbit.js): some are aimed at a tile, the Pocket Watch works at once. */
  function pickTool(id) {
    if (game.state !== 'PLAYING' || !game.sp || game.sp.tools.indexOf(id) < 0) return;
    if (game.sp.charges < 1) { game.emit('denied', { reason: 'stars', tool: id }); return; }
    if (!CFG.TOOLS[id].aim) { game.select(null); game.tryTool(id); return; }
    var sel = game.selected;
    game.select(sel && sel.type === 'tool' && sel.id === id ? null : { type: 'tool', id: id });
  }

  /** Uses the picked tool (sprout card, belt packet, shovel or Super Bloom) on a tile; a success puts the tool away. */
  function useTool(row, col) {
    var sel = game.selected, done = false;
    if (sel.type === 'shovel') done = game.tryShovel(row, col);
    else if (sel.type === 'super') done = game.trySuper(row, col);
    else if (sel.type === 'tool') done = game.tryTool(sel.id, row, col);
    else if (sel.type === 'belt') done = typeof game.tryPlaceBelt === 'function' ? game.tryPlaceBelt(row, col, sel.slot) : false;
    else done = game.tryPlace(row, col, sel.id);
    if (done) game.select(null);
  }

  function computeHover(pt) {
    if (!pt || game.state !== 'PLAYING' || !game.selected) return null;
    var sel = game.selected;
    if (sel.type === 'belt' && game.belt && !game.belt[sel.slot]) {
      game.select(null);
      return null;
    }
    var cell = BB.util.cellAt(pt.x, pt.y);
    if (!cell) return null;
    if (sel.type === 'shovel') {
      var occ = !!game.defenderAt(cell.row, cell.col);
      return { row: cell.row, col: cell.col, valid: occ, reason: occ ? '' : 'empty' };
    }
    if (sel.type === 'belt') {
      if (typeof game.canPlaceBelt === 'function') {
        var bchk = game.canPlaceBelt(cell.row, cell.col, sel.slot);
        return { row: cell.row, col: cell.col, valid: !!(bchk && bchk.ok), reason: (bchk && bchk.reason) || '' };
      }
      return { row: cell.row, col: cell.col, valid: false, reason: '' };
    }
    var chk = sel.type === 'super' ? game.canSuper(cell.row, cell.col) : sel.type === 'tool' ? game.canTool(sel.id, cell.row, cell.col) : game.canPlace(cell.row, cell.col, sel.id);
    return { row: cell.row, col: cell.col, valid: chk.ok, reason: chk.reason };
  }

  function refreshHover() {
    var h = computeHover(pointer);
    var o = game.hover;
    if (!h) { game.hover = null; return; }
    if (o && o.row === h.row && o.col === h.col && o.valid === h.valid && o.reason === h.reason) return;
    game.hover = h;
  }

  function isUiTarget(ev) {
    // Clicks on overlay content (buttons, panels) belong to the DOM UI, not the canvas.
    var t = ev.target;
    return !(t === canvas || t === stage || t === overlay);
  }

  function onPointerDown(ev) {
    initAudio();
    if (!ready || view.needsLandscape || isUiTarget(ev)) return;
    var pt = toLogical(ev);
    if (!pt) return;
    pointer = pt;
    if (ev.button === 2) { game.select(null); refreshHover(); return; }
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;

    var hit = hud && typeof hud.hitTest === 'function' ? safe('hud.hitTest', function () { return hud.hitTest(pt.x, pt.y); }) : null;
    if (hit) {
      if (hit.type === 'card') {
        draggingBelt = null;
        pickCard(hit.id);
        var curSel = game.selected;
        draggingCard = (curSel && curSel.type === 'card' && curSel.id === hit.id) ? hit.id : null;
      }
      else if (hit.type === 'belt') {
        draggingCard = null;
        pickBelt(hit.slot);
        var bSel = game.selected;
        draggingBelt = (bSel && bSel.type === 'belt' && bSel.slot === hit.slot) ? hit.slot : null;
      }
      else if (hit.type === 'shovel') { draggingCard = null; draggingBelt = null; pickShovel(); }
      else if (hit.type === 'super') { draggingCard = null; draggingBelt = null; pickSuper(); }
      else if (hit.type === 'tool') { draggingCard = null; draggingBelt = null; pickTool(hit.id); }
      else if (hit.type === 'pause') game.togglePause();
      else if (hit.type === 'mute') toggleMute();
      else if (hit.type === 'fullscreen') toggleFullscreen();
      else if (hit.type === 'speed') toggleSpeed();
      ev.preventDefault();
      refreshHover();
      return;
    }
    if (game.state !== 'PLAYING') return;
    if (game.tryCollectAt(pt.x, pt.y)) { ev.preventDefault(); return; }

    var cell = BB.util.cellAt(pt.x, pt.y), sel = game.selected;
    if (cell && sel) {
      useTool(cell.row, cell.col);
    } else if (sel) {
      game.select(null);
    }
    ev.preventDefault();
    refreshHover();
  }

  function onPointerMove(ev) {
    if (!ready) return;
    if (isUiTarget(ev)) { pointer = null; game.hover = null; setHudPointer(null); return; }
    var pt = toLogical(ev);
    pointer = pt;
    setHudPointer(pt);
    if (!pt) return;
    if (game.state === 'PLAYING') game.tryCollectAt(pt.x, pt.y, true); // forgiving: hovering dew collects it
    refreshHover();
    var hit = hud && typeof hud.hitTest === 'function' ? safe('hud.hitTest', function () { return hud.hitTest(pt.x, pt.y); }) : null;
    canvas.style.cursor = hit ? 'pointer' : (game.selected ? 'crosshair' : 'default');
  }

  function onPointerUp(ev) {
    if (draggingBelt !== null) {
      var beltSlot = draggingBelt;
      draggingBelt = null;
      if (!ready || view.needsLandscape || !game || game.state !== 'PLAYING') return;
      var bSel = game.selected;
      if (!bSel || bSel.type !== 'belt' || bSel.slot !== beltSlot) return;
      var bpt = toLogical(ev);
      if (!bpt) return;
      pointer = bpt;
      setHudPointer(bpt);
      var bcell = BB.util.cellAt(bpt.x, bpt.y);
      if (bcell) {
        useTool(bcell.row, bcell.col);
        refreshHover();
      }
      return;
    }
    if (!draggingCard) return;
    var cardId = draggingCard;
    draggingCard = null;
    if (!ready || view.needsLandscape || !game || game.state !== 'PLAYING') return;
    var sel = game.selected;
    if (!sel || sel.type !== 'card' || sel.id !== cardId) return;
    var pt = toLogical(ev);
    if (!pt) return;
    pointer = pt;
    setHudPointer(pt);
    var cell = BB.util.cellAt(pt.x, pt.y);
    if (cell) {
      useTool(cell.row, cell.col);
      refreshHover();
    }
  }

  function onPointerCancel() {
    draggingCard = null;
    draggingBelt = null;
  }

  /** 1x -> 2x -> 3x -> 1x game speed (HUD button / X key). */
  function toggleSpeed() {
    speed = speed === 1 ? 2 : (speed === 2 ? 3 : 1);
    return speed;
  }

  /* Keyboard play (accessibility): with a sprout or the shovel picked, the arrow keys move a tile cursor and
   * Enter / Space plants or digs there. C collects every dew drop on the lawn. */
  var kbCell = null;
  function moveKeyCursor(dr, dc) {
    if (game.state !== 'PLAYING') return false;
    if (!kbCell) kbCell = { row: 2, col: 2 };
    else {
      kbCell.row = Math.max(0, Math.min(CFG.ROWS - 1, kbCell.row + dr));
      kbCell.col = Math.max(0, Math.min(CFG.COLS - 1, kbCell.col + dc));
    }
    var c = BB.util.cellCenter(kbCell.row, kbCell.col);
    pointer = { x: c.x, y: c.y };
    setHudPointer(null);
    refreshHover();
    return true;
  }
  function actAtKeyCursor() {
    if (!kbCell || game.state !== 'PLAYING') return false;
    var sel = game.selected;
    if (sel) useTool(kbCell.row, kbCell.col);
    else { var c = BB.util.cellCenter(kbCell.row, kbCell.col); game.tryCollectAt(c.x, c.y); }
    refreshHover();
    return true;
  }
  function collectAllDew() {
    if (game.state !== 'PLAYING') return;
    var list = game.pickups.slice();
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p.dead && (p.state === 'RESTING' || p.state === 'FALLING')) game.tryCollectAt(p.x, p.y);
    }
  }

  function setHudPointer(pt) {
    if (hud && typeof hud.setPointer === 'function') {
      safe('hud.setPointer', function () { if (pt) hud.setPointer(pt.x, pt.y); else hud.setPointer(null); });
    }
  }

  function onPointerLeave() {
    pointer = null;
    if (game) game.hover = null;
    setHudPointer(null);
  }

  function onKeyDown(ev) {
    initAudio();
    if (!ready) return;
    var tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var k = ev.key;
    if (k === 'Escape') {
      if (hud && hud.modal && typeof hud.closeModal === 'function') { hud.closeModal(); ev.preventDefault(); return; }
      if (game.selected) game.select(null); else game.togglePause();
      ev.preventDefault();
      return;
    }
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (k === 'p' || k === 'P') { game.togglePause(); return; }
    if (k === 'm' || k === 'M') { toggleMute(); return; }
    if (k === 'f' || k === 'F') { toggleFullscreen(); return; }
    if (k === 'r' || k === 'R') {
      if (!(hud && hud.modal) && game && (game.state === 'WON' || game.state === 'LOST' || game.state === 'PAUSED')) {
        ev.preventDefault();
        if (BB.Audio && typeof BB.Audio.play === 'function') safe('Audio.play', function () { BB.Audio.play('quickRetry'); });
        game.restart();
      }
      return;
    }
    if (k === 's' || k === 'S') { pickShovel(); refreshHover(); return; }
    if (k === 'q' || k === 'Q') { pickSuper(); refreshHover(); return; }
    for (var tid in CFG.TOOLS || {}) if (k.toUpperCase() === CFG.TOOLS[tid].key) { pickTool(tid); refreshHover(); return; }
    if (k === 't' || k === 'T') {
      if (!(hud && hud.modal) && game && game.state === 'PLAYING' && typeof game.cycleTargetMode === 'function') {
        ev.preventDefault();
        game.cycleTargetMode();
        if (BB.Audio && typeof BB.Audio.play === 'function') safe('Audio.play', function () { BB.Audio.play('targetSwitch'); });
      }
      return;
    }
    if (k === 'x' || k === 'X') { toggleSpeed(); return; }
    if (k === 'c' || k === 'C') { collectAllDew(); return; }
    var arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    var onLawn = ev.target === canvas || ev.target === document.body;
    if (arrows[k] && onLawn) {
      if (moveKeyCursor(arrows[k][0], arrows[k][1])) { ev.preventDefault(); return; }
    }
    if ((k === 'Enter' || k === ' ') && onLawn && kbCell) {
      if (actAtKeyCursor()) { ev.preventDefault(); return; }
    }
    if ((k >= '1' && k <= '9') || k === '0') {
      var idx = k === '0' ? 9 : parseInt(k, 10) - 1;
      if (game.isConveyor && game.isConveyor()) {
        if (idx >= 0 && idx < 8) { pickBelt(idx); refreshHover(); }
        return;
      }
      var order = (game.rules && game.rules.cardOrder) || CFG.CARD_ORDER;
      var id = order[idx];
      if (id) { pickCard(id); refreshHover(); }
    }
  }

  function onVisibility() {
    if (document.hidden && game && game.state === 'PLAYING') game.pause();
    last = 0; acc = 0;
  }

  function bindInput() {
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    stage.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    // Alt-tab to another window keeps the tab visible: pause on blur too.
    window.addEventListener('blur', function () {
      if (game && game.state === 'PLAYING') game.pause();
      last = 0; acc = 0;
    });
    // Installable + offline (sw.js). Service workers need http(s): skip on file:// and in old browsers.
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      // boot() itself runs on window load, so register straight away
      try { navigator.serviceWorker.register('sw.js').catch(function (err) { logOnce('serviceWorker', err); }); }
      catch (err) { logOnce('serviceWorker', err); }
    }
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resizeSoon);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
    // Re-fit when the DPR changes (browser zoom, moving between monitors).
    if (window.matchMedia) {
      var watchDpr = function () {
        var mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
        var h = function () { if (mq.removeEventListener) mq.removeEventListener('change', h); resize(); watchDpr(); };
        if (mq.addEventListener) mq.addEventListener('change', h);
      };
      watchDpr();
    }
  }

  /* ------------------------------------------------------------------ boot */

  function loadAssets() {
    if (!BB.Assets || typeof BB.Assets.load !== 'function') return Promise.resolve();
    var p;
    try { p = Promise.resolve(BB.Assets.load()); } catch (err) { logOnce('Assets.load', err); return Promise.resolve(); }
    var timeout = new Promise(function (res) { setTimeout(res, 4000); });
    return Promise.race([p.catch(function (err) { logOnce('Assets.load', err); }), timeout]);
  }

  function boot() {
    if (running) return;
    running = true;
    ensureDom();
    // Meta first: the save must be loaded before any rules are built, and Meta must listen for 'matchEnd'
    // before the HUD does (the victory screen reads BB.Meta.lastResult on 'win').
    if (BB.Meta && typeof BB.Meta.init === 'function') safe('Meta.init', function () { BB.Meta.init(); });
    game = new BB.Game();
    game.varySeeds = true; // every run rolls new lanes and drop spots (headless tests keep a fixed seed)
    game.autoPauseBlessing = true; // pause Endless simulation while choosing a 5-wave blessing
    if (BB.Meta && typeof BB.Meta.attach === 'function') safe('Meta.attach', function () { BB.Meta.attach(game); });
    app.game = game;
    app.meta = BB.Meta || null;
    app.hud = null;
    app.renderer = null;
    app.step = function (n) { stepSim(Math.max(0, n | 0)); return game.state; };
    app.setSpeed = function (k) { speed = k === 3 ? 3 : (k === 2 ? 2 : 1); return speed; };
    app.getSpeed = function () { return speed; };
    app.toggleSpeed = toggleSpeed;
    app.pickCard = function (id) { pickCard(id); refreshHover(); };
    app.pickShovel = function () { pickShovel(); refreshHover(); };
    app.collectAllDew = collectAllDew;
    app.resize = resize;
    app.toggleFullscreen = toggleFullscreen;
    app.isFullscreen = isFullscreen;
    app.canFullscreen = canFullscreen;
    app.view = view;

    if (game && typeof game.on === 'function') {
      game.on('start', function () { kbCell = null; resize(); });
      game.on('resume', function () { resize(); });
      game.on('menu', function () { resize(); });
    }
    resize();
    bindInput();
    window.requestAnimationFrame(frame);

    loadAssets().then(function () {
      if (BB.Renderer) renderer = safe('new Renderer', function () { return new BB.Renderer(); }) || null;
      if (BB.Hud) hud = safe('new Hud', function () { return new BB.Hud(game); }) || null;
      if (BB.Audio && typeof BB.Audio.attach === 'function') safe('Audio.attach', function () { BB.Audio.attach(game); });
      app.renderer = renderer;
      app.hud = hud;
      ready = true;
      last = 0; acc = 0;
      game.emit('ready', {});
    });
  }

  if (document.readyState === 'complete') boot();
  else window.addEventListener('load', boot);
})();
