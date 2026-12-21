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
  var stage, canvas, overlay, mobileDock, ctx;
  var view = { scale: 1, dpr: 1, cssW: W, cssH: H, offsetX: 0, offsetY: 0, portraitTouch: false, needsVertical: false };
  var autoPausedForRotate = false;
  var dockSyncT = 0;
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
    mobileDock = document.getElementById('mobile-dock');
    // Screen-reader support: keyboard instructions for the lawn, and a polite live region for game news.
    if (!document.getElementById('sr-help')) {
      var help = document.createElement('p');
      help.id = 'sr-help';
      help.className = 'sr-only';
      help.textContent = 'Keys: 1 to 8 pick a sprout, S picks the shovel, arrow keys move the tile cursor, Enter plants or digs, ' +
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

  function updateOrientationGate(vw, vh) {
    var touch = isTouchDevice();
    var needsVert = touch && vw > vh;
    var portraitTouch = touch && vh >= vw;
    view.needsVertical = needsVert;
    view.portraitTouch = portraitTouch;
    document.body.classList.toggle('needs-vertical', needsVert);
    document.body.classList.toggle('is-portrait-touch', portraitTouch);

    if (game) {
      if (needsVert && game.state === 'PLAYING') {
        game.pause();
        autoPausedForRotate = true;
      } else if (!needsVert && autoPausedForRotate && game.state === 'PAUSED') {
        autoPausedForRotate = false;
        game.resume();
      }
    }
  }

  function syncMobileDock() {
    if (!mobileDock || !game) return;
    var show = view.portraitTouch && !view.needsVertical && game.state === 'PLAYING';
    mobileDock.classList.toggle('is-hidden', !show);
    if (!show) return;

    var order = (game.rules && game.rules.cardOrder) ? game.rules.cardOrder : CFG.CARD_ORDER;
    var defs = (game.rules && game.rules.defenders) ? game.rules.defenders : CFG.DEFENDERS;
    var dew = Math.floor(game.dew || 0);
    var sel = game.selected;
    var stageLabel = (game.rules && game.rules.stageName) ? game.rules.stageName : 'Bloom Brigade';
    var waveLabel = game.wave && game.wave.endless
      ? ('Wave ' + (game.wave.index || 1))
      : ('Wave ' + Math.max(1, (game.wave && game.wave.index) || 1) + '/' + ((game.wave && game.wave.total) || 1));
    var muted = !!(BB.Audio && BB.Audio.isMuted && BB.Audio.isMuted());

    var cardsHtml = '';
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      var card = game.cards && game.cards[id];
      var def = defs[id] || CFG.DEFENDERS[id] || { cost: 0, cooldown: 1, name: id };
      var cost = card ? card.cost : def.cost;
      var cdLeft = card ? Math.max(0, card.cooldownLeft || 0) : 0;
      var cdTot = card ? Math.max(0.01, card.cooldownTotal || def.cooldown || 1) : 1;
      var pct = Math.min(100, Math.round((cdLeft / cdTot) * 100));
      var afford = dew >= cost;
      var ready = afford && cdLeft <= 0;
      var isSel = !!(sel && sel.type === 'card' && sel.id === id);
      var isFirst = id === 'dewbloom' && ready && !(game.stats && game.stats.planted > 0);
      var cls = 'md-card' + (!ready ? ' is-dim' : '') + (isSel ? ' is-selected' : '') + (isFirst ? ' is-first' : '');
      cardsHtml += '<button type="button" class="' + cls + '" data-md-card="' + id + '" aria-label="' + def.name + ' (' + cost + ' dew)">' +
        '<img src="assets/def-' + id + '.svg" alt="">' +
        '<span class="md-cost">' + cost + '</span>' +
        (pct > 0 ? '<span class="md-cd" style="height:' + pct + '%"></span>' : '') +
        '</button>';
    }

    var shovelSel = !!(sel && sel.type === 'shovel');
    mobileDock.innerHTML =
      '<div class="md-bar">' +
        '<span class="md-dew">&#128167; ' + dew + '</span>' +
        '<span class="md-stage">' + stageLabel + ' &middot; ' + waveLabel + '</span>' +
        '<div class="md-actions">' +
          '<button type="button" class="md-btn' + (shovelSel ? ' is-active' : '') + '" data-md-act="shovel" aria-label="Shovel">Dig</button>' +
          '<button type="button" class="md-btn" data-md-act="mute" aria-label="Sound">' + (muted ? 'Off' : 'SFX') + '</button>' +
          '<button type="button" class="md-btn" data-md-act="pause" aria-label="Pause">||</button>' +
        '</div>' +
      '</div>' +
      '<div class="md-cards">' + cardsHtml + '</div>';
  }

  function resize() {
    var vv = window.visualViewport;
    var vw = Math.max(1, (vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || W);
    var vh = Math.max(1, (vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || H);
    updateOrientationGate(vw, vh);

    var dockReserve = (view.portraitTouch && game && game.state === 'PLAYING') ? (vw >= 640 ? 170 : 148) : 0;
    var availH = Math.max(120, vh - dockReserve);
    var scale = Math.min(vw / W, availH / H);
    var stageW = W * scale, stageH = H * scale;
    var offsetX = (vw - stageW) / 2;
    var offsetY = dockReserve > 0 ? Math.max(8, (availH - stageH) / 2) : (vh - stageH) / 2;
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
    if (view.portraitTouch) {
      dockSyncT += frameDt;
      if (dockSyncT >= 0.12) { dockSyncT = 0; syncMobileDock(); }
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
    if (!ready || view.needsVertical || isUiTarget(ev)) return;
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
      else if (hit.type === 'speed') toggleSpeed();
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

  /** 1x <-> 2x game speed (HUD button / X key). */
  function toggleSpeed() {
    speed = speed > 1 ? 1 : 2;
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
    if (sel && sel.type === 'shovel') { if (game.tryShovel(kbCell.row, kbCell.col)) game.select(null); }
    else if (sel && sel.type === 'card') { if (game.tryPlace(kbCell.row, kbCell.col, sel.id)) game.select(null); }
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
    if (k === 's' || k === 'S') { pickShovel(); refreshHover(); return; }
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
    if (mobileDock) {
      mobileDock.addEventListener('pointerdown', function (ev) {
        initAudio();
        var btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
        if (!btn || !ready || view.needsVertical) return;
        ev.preventDefault();
        ev.stopPropagation();
        var cid = btn.getAttribute('data-md-card');
        var act = btn.getAttribute('data-md-act');
        if (cid) pickCard(cid);
        else if (act === 'shovel') pickShovel();
        else if (act === 'mute') toggleMute();
        else if (act === 'pause') game.togglePause();
        syncMobileDock();
      });
    }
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
    game.varySeeds = true; // every run rolls new lanes and drop spots (headless tests keep a fixed seed)
    if (BB.Meta && typeof BB.Meta.attach === 'function') safe('Meta.attach', function () { BB.Meta.attach(game); });
    app.game = game;
    app.meta = BB.Meta || null;
    app.hud = null;
    app.renderer = null;
    app.step = function (n) { stepSim(Math.max(0, n | 0)); return game.state; };
    app.setSpeed = function (k) { speed = Math.max(1, Math.min(8, Math.round(+k || 1))); return speed; };
    app.getSpeed = function () { return speed; };
    app.toggleSpeed = toggleSpeed;
    app.pickCard = function (id) { pickCard(id); refreshHover(); };
    app.pickShovel = function () { pickShovel(); refreshHover(); };
    app.collectAllDew = collectAllDew;
    app.resize = resize;
    app.toggleFullscreen = toggleFullscreen;
    app.isFullscreen = isFullscreen;
    app.view = view;

    if (game && typeof game.on === 'function') {
      game.on('start', function () { kbCell = null; resize(); syncMobileDock(); });
      game.on('pause', function () { syncMobileDock(); });
      game.on('resume', function () { resize(); syncMobileDock(); });
      game.on('win', function () { syncMobileDock(); });
      game.on('lose', function () { syncMobileDock(); });
      game.on('menu', function () { resize(); syncMobileDock(); });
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
