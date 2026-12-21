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
  var view = { scale: 1, dpr: 1, cssW: W, cssH: H, offsetX: 0, offsetY: 0 };
  var speed = 1, acc = 0, last = 0, running = false, ready = false;
  var pointer = null;           // last pointer position in logical coords (or null when outside)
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
    ctx = canvas.getContext('2d');
    canvas.style.touchAction = 'none';
    canvas.setAttribute('tabindex', '0');
  }

  function resize() {
    var vv = window.visualViewport;
    var vw = Math.max(1, (vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || W);
    var vh = Math.max(1, (vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || H);
    var scale = Math.min(vw / W, vh / H);
    var stageW = W * scale, stageH = H * scale;
    var offsetX = (vw - stageW) / 2, offsetY = (vh - stageH) / 2;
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
    applyTransform();
  }

  function applyTransform() {
    var s = view.scale * view.dpr;
    ctx.setTransform(s, 0, 0, s, view.offsetX * view.dpr, view.offsetY * view.dpr);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  }

  function fillViewportBackdrop() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#2a5a26');
    g.addColorStop(0.18, '#36742c');
    g.addColorStop(0.85, '#2b6124');
    g.addColorStop(1, '#1e461a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function toggleFullscreen() {
    try {
      if (isFullscreen()) {
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) Promise.resolve(exit.call(document)).catch(function () {});
      } else {
        var el = document.documentElement;
        var req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) Promise.resolve(req.call(el)).catch(function () {});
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
    var maxSteps = CFG.MAX_STEPS_PER_FRAME * speed, steps = 0;
    while (acc >= STEP && steps < maxSteps) {
      try { game.update(STEP); } catch (err) { logOnce('game.update', err); }
      acc -= STEP;
      steps++;
    }
    if (steps >= maxSteps && acc > STEP) acc = 0; // drop backlog rather than spiral
    if (game.state !== 'PLAYING') acc = 0;

    refreshHover();
    draw(acc / STEP);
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

  function pickShovel() {
    if (game.state !== 'PLAYING') return;
    var sel = game.selected;
    game.select(sel && sel.type === 'shovel' ? null : { type: 'shovel' });
  }

  function computeHover(pt) {
    if (!pt || game.state !== 'PLAYING' || !game.selected) return null;
    var cell = BB.util.cellAt(pt.x, pt.y);
    if (!cell) return null;
    var sel = game.selected;
    if (sel.type === 'shovel') {
      var occ = !!game.defenderAt(cell.row, cell.col);
      return { row: cell.row, col: cell.col, valid: occ, reason: occ ? '' : 'empty' };
    }
    var chk = game.canPlace(cell.row, cell.col, sel.id);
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
    if (!ready || isUiTarget(ev)) return;
    var pt = toLogical(ev);
    if (!pt) return;
    pointer = pt;
    if (ev.button === 2) { game.select(null); refreshHover(); return; }
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;

    var hit = hud && typeof hud.hitTest === 'function' ? safe('hud.hitTest', function () { return hud.hitTest(pt.x, pt.y); }) : null;
    if (hit) {
      if (hit.type === 'card') pickCard(hit.id);
      else if (hit.type === 'shovel') pickShovel();
      else if (hit.type === 'pause') game.togglePause();
      else if (hit.type === 'mute') toggleMute();
      else if (hit.type === 'fullscreen') toggleFullscreen();
      ev.preventDefault();
      refreshHover();
      return;
    }
    if (game.state !== 'PLAYING') return;
    if (game.tryCollectAt(pt.x, pt.y)) { ev.preventDefault(); return; }

    var cell = BB.util.cellAt(pt.x, pt.y), sel = game.selected;
    if (cell && sel) {
      if (sel.type === 'shovel') {
        if (game.tryShovel(cell.row, cell.col)) game.select(null);
      } else if (sel.type === 'card') {
        if (game.tryPlace(cell.row, cell.col, sel.id)) game.select(null);
      }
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
    if (game.state === 'PLAYING') game.tryCollectAt(pt.x, pt.y); // forgiving: hovering dew collects it
    refreshHover();
    var hit = hud && typeof hud.hitTest === 'function' ? safe('hud.hitTest', function () { return hud.hitTest(pt.x, pt.y); }) : null;
    canvas.style.cursor = hit ? 'pointer' : (game.selected ? 'crosshair' : 'default');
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
      if (game.selected) game.select(null); else game.togglePause();
      ev.preventDefault();
      return;
    }
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (k === 'p' || k === 'P') { game.togglePause(); return; }
    if (k === 'm' || k === 'M') { toggleMute(); return; }
    if (k === 'f' || k === 'F') { toggleFullscreen(); return; }
    if (k === 's' || k === 'S') { pickShovel(); refreshHover(); return; }
    if (k >= '1' && k <= '9') {
      var order = (game.rules && game.rules.cardOrder) || CFG.CARD_ORDER;
      var id = order[parseInt(k, 10) - 1];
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
    stage.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    document.addEventListener('fullscreenchange', resize);
    document.addEventListener('webkitfullscreenchange', resize);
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
    if (BB.Meta && typeof BB.Meta.attach === 'function') safe('Meta.attach', function () { BB.Meta.attach(game); });
    app.game = game;
    app.meta = BB.Meta || null;
    app.hud = null;
    app.renderer = null;
    app.step = function (n) { stepSim(Math.max(0, n | 0)); return game.state; };
    app.setSpeed = function (k) { speed = Math.max(1, Math.min(8, Math.round(+k || 1))); return speed; };
    app.getSpeed = function () { return speed; };
    app.resize = resize;
    app.toggleFullscreen = toggleFullscreen;
    app.isFullscreen = isFullscreen;
    app.view = view;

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
