/* Bloom Brigade: HUD band (canvas). The DOM overlay screens live in js/hud-menu.js (loaded right after this file).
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
    combo: { x: 10, y: 424, w: 92, h: 28 },
    target: { x: 10, y: 458, w: 92, h: 26 },
    ascension: { x: 10, y: 490, w: 92, h: 26 },
    synergy: { x: 10, y: 522, w: 92, h: 26 },
    tools: { x: 48, y: 242, r: 29, gap: 64 }, // Star Tools: a column of round buttons under the star counter
    super: { x: 46, y: 640, r: 40 }, // round button on the shed wall, clear of every lane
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
    paddler: 'Floats across ponds in a swim ring.',
    shellback: 'A paddler under a hard shell. Slow and tough.',
    skimmer: 'Darts over the water on long legs. Fast.',
    puffer: 'Floats over sprouts and ponds until its puff pops.',
    grump: 'Reads in peace. Break the paper and it charges.',
    brute: 'Smashes sprouts and throws a Dropling when hurt.',
    trotter: 'Gallops in bursts until its hobby-horse breaks.',
    toxling: 'Leaves a puddle of sludge where it pops. A blast leaves none.',
    frostling: 'Its bites chill your sprouts. Frost seeds do not slow it.',
    iceclad: 'A Frost Gloomling under a block of ice. Very tough.',
    shade: 'Takes half damage in the dark. Shine some light on it.',
    kiter: 'Sails over gaps and sprouts until its kite breaks.',
    crystalling: 'Seeds glance off its crystal at half damage. Thorns and blasts do not.',
    burrower: 'Tunnels under your sprouts and comes up behind them. Thorns dig it up.',
    mirrorling: 'Throws every third seed back as a shard. A Mirror Fern returns it.',
    leechling: 'Every bite heals it and makes it grow. Do not let it eat.',
    treeling: 'Winter Festival. Hauls a Christmas tree: slow but sturdy.',
    giftling: 'Winter Festival. Carries a present: pop it for bonus coins.',
    cinderling: 'Bursts into flame when popped and scorches the sprouts beside it. Chill it first.',
    magmaling: 'Its lava shell grows back when nothing hits it. Chill keeps it brittle.',
    kindler: 'Its torch hurries every Gloomling around it. Chill puts it out.',
    bellows: 'Breathes fire at sprouts from three tiles away. A Basalt Bud keeps it off.',
    knight: 'Its plate softens every hit. Rust eats the plate, and big hits get through.',
    hexer: 'Puts your sprouts to sleep. It cannot cast while chilled, and not at a sprout in the light.',
    phantom: 'Fades in and out, and hits hardly touch it while faded. In the light it cannot fade.',
    gravecaller: 'Gloomlings popped near it get up again. Pop it first, or chill it.',
    astro: 'Its bubble takes twelve hits, big or small. Fast shooters burst it, blasts count three times.',
    blinker: 'Jumps to the lane with fewer shooters, over anything in its way. Chill stops it.',
    saucer: 'Pulls a sprout up and flies off with it. Chill it, break the dome or pop it, and it lets go.',
    magpie: 'Steals fallen stars. Pop it and it drops them.',
    starDevourer: 'BOSS. His black holes swallow seeds. Beams, coals, thorns and blasts still reach him.',
    gloomEmperor: 'BOSS. Uses the powers of all the kings before him, one after another.',
    kilnKing: 'BOSS. Sets whole columns on fire and makes the vents erupt.',
    crystalMonarch: 'BOSS. Drops crystal shards on your sprouts and grows its crown back.',
    swampQueen: 'BOSS. Puts sludge under your sprouts and calls Toxic Gloomlings.',
    rimeKing: 'BOSS. Breathes frost down whole lanes. Lanterns keep it off.',
    monarch: 'BOSS. Crowned, summons help, slams sprouts and enrages when hurt.',
    eliteMonarch: 'Mini-boss of the special stages. Crowned and calls in Gloomlings.'
  };
  var ENEMY_ART = {
    gloomling: { body: 'en-gloomling' },
    capped: { body: 'en-gloomling', armor: 'armor-cap' },
    potted: { body: 'en-gloomling', armor: 'armor-pot' },
    shielded: { body: 'en-gloomling', armor: 'armor-shield', held: true }, // held: carried in front, not worn
    splitter: { body: 'en-splitter' },
    dropling: { body: 'en-dropling' },
    paddler: { body: 'en-paddler' },
    shellback: { body: 'en-paddler', armor: 'armor-shell' },
    skimmer: { body: 'en-skimmer' },
    puffer: { body: 'en-puffer', armor: 'armor-puff' },
    grump: { body: 'en-grump', armor: 'armor-paper', held: true },
    brute: { body: 'en-brute' },
    trotter: { body: 'en-trotter', armor: 'armor-hobby', held: true },
    toxling: { body: 'en-toxling' },
    frostling: { body: 'en-frostling' },
    iceclad: { body: 'en-frostling', armor: 'armor-ice' },
    shade: { body: 'en-shade' },
    kiter: { body: 'en-kiter', armor: 'armor-kite' },
    crystalling: { body: 'en-crystalling', armor: 'armor-crystal' },
    burrower: { body: 'en-burrower' },
    mirrorling: { body: 'en-mirrorling', armor: 'armor-mirror', held: true },
    leechling: { body: 'en-leechling' },
    cinderling: { body: 'en-cinderling' },
    magmaling: { body: 'en-magmaling', armor: 'armor-magma' },
    kindler: { body: 'en-kindler' },
    bellows: { body: 'en-bellows' },
    kilnKing: { body: 'en-kilnKing', armor: 'armor-kilncrown' },
    knight: { body: 'en-knight', armor: 'armor-plate' },
    hexer: { body: 'en-hexer' },
    phantom: { body: 'en-phantom' },
    gravecaller: { body: 'en-gravecaller' },
    gloomEmperor: { body: 'en-gloomEmperor', armor: 'armor-gloomcrown' },
    astro: { body: 'en-astro', armor: 'armor-bubble' },
    blinker: { body: 'en-blinker' },
    saucer: { body: 'en-saucer', armor: 'armor-dome' },
    magpie: { body: 'en-magpie' },
    starDevourer: { body: 'en-starDevourer', armor: 'armor-starcrown' },
    crystalMonarch: { body: 'en-crystalMonarch', armor: 'armor-crystalcrown' },
    swampQueen: { body: 'en-swampQueen', armor: 'armor-bloom' },
    rimeKing: { body: 'en-rimeKing', armor: 'armor-icecrown' },
    hopper: { body: 'en-hopper' },
    banner: { body: 'en-banner' },
    monarch: { body: 'en-monarch', armor: 'armor-crown' },
    eliteMonarch: { body: 'en-monarch', armor: 'armor-crown', elite: true }
  };
  var DENY_TEXT = {
    blocked: 'Brambles block that tile',
    closed: 'This lane is closed off',
    occupied: 'Something already grows there',
    enemy: 'A Gloomling is standing there',
    gap: 'Nothing grows on open sky',
    taken: 'That tile is part of the goal',
    guardian: 'The Guardian Bloom stays where it is',
    water: 'Place a Lily Raft first to grow on water',
    land: 'Lily Rafts only float on water',
    nomount: 'Bramble Mat only grows on dry ground',
    roof: 'Place a Planter Pot first to grow on the roof',
    notroof: 'Planter Pots are only needed on the roof',
    charge: 'Pop more Gloomlings to fill Super Bloom',
    nosprout: 'Pick one of your sprouts for Super Bloom',
    stars: 'No charge left. Catch falling stars, or start the next stage with a new one',
    dry: 'No sprouts to water here',
    nosuper: 'Ember Gourd is about to burst. Pick another sprout'
  };
  var DEF_COLORS = {
    dewbloom: ['#ffe27a', '#f0a830'],
    pipPod: ['#8fe05a', '#3c9a2c'],
    stonecap: ['#d7b48a', '#8a6236'],
    emberGourd: ['#ff9b5a', '#d0452a'],
    frostThistle: ['#bfefff', '#4fa8d8'],
    twinPod: ['#6fd07a', '#257a3a'],
    lumenBulb: ['#fff2a0', '#e0b020'],
    brambleMat: ['#9bbf6a', '#4a6e2a'],
    lilyRaft: ['#8ce0b0', '#2b8a64'],
    reedLancer: ['#8ce6f0', '#2b7d9a'],
    planterPot: ['#e09464', '#9c4c28'],
    hearthLamp: ['#ffb65a', '#c4502a'],
    prismLily: ['#ffc4e8', '#c45fa8'],
    healingMoss: ['#a8e08c', '#3f8f48'],
    solarVine: ['#ffe08a', '#d9861c'],
    mirrorFern: ['#c4ecf5', '#4a93a8'],
    crystalThorn: ['#d6c6ff', '#6f58c4'],
    kettlePoppy: ['#ff9a7a', '#b8301f'],
    basaltBud: ['#b9b2c8', '#5a5370'],
    gustDandelion: ['#ffffff', '#8fb6d8'],
    phoenixBloom: ['#ffc04a', '#d8431f'],
    sunLance: ['#ffe07a', '#d98a14'],
    rustNettle: ['#e79a5c', '#8a4422'],
    satelliteDaisy: ['#a9c0ff', '#3f57a8'],
    novaBud: ['#b890ff', '#5a34a8']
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
  /** Sprite of a sprout in this match: its evolved form's, when it wears one. */
  /** The sprite on a seed card: the form the sprout wears, in its Garden Mastery colours. */
  function cardImg(g, id) {
    var key = artKey(g, id), img = getImg(key), skin;
    if (!img) { key = 'def-' + id; img = getImg(key); }
    skin = img && BB.Looks && BB.Meta && BB.Meta.lookOf ? BB.Meta.lookOf(id, 'skin') : '';
    return skin ? BB.Looks.dress(img, key, skin) : img;
  }
  function artKey(g, id) { return (defStats(g, id) || {}).art || 'def-' + id; }
  function tierOf(g, id) {
    var r = rulesOf(g);
    return r && r.upgrades ? Math.max(0, Math.min(3, num(r.upgrades[id], 0))) : 0;
  }
  function isEndless(g) { var r = rulesOf(g); return !!(r && r.mode === 'endless'); }
  function isSandbox(g) { var r = rulesOf(g); return !!(r && (r.mode === 'sandbox' || r.sandbox)); }
  function targetModeInfo(mode) {
    var m = mode || 'front';
    var defaults = {
      front: { id: 'front', label: 'Front', desc: 'Targets the Gloomling closest to your house.' },
      strong: { id: 'strong', label: 'Strong', desc: 'Targets the Gloomling with the highest HP.' },
      boss: { id: 'boss', label: 'Boss', desc: 'Prioritizes bosses and elites first.' }
    };
    var base = defaults[m] || defaults.front;
    var list = BB.PROG && Array.isArray(BB.PROG.TARGET_MODES) ? BB.PROG.TARGET_MODES : null;
    if (list) {
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it && it.id === m) {
          return {
            id: m,
            label: it.label || it.name || base.label,
            desc: it.desc || base.desc
          };
        }
      }
    }
    return base;
  }
  function isConveyor(g) {
    return !!(g && ((typeof g.isConveyor === 'function' && g.isConveyor()) || (g.rules && g.rules.conveyor)));
  }
  function beltItemId(item) {
    if (!item) return null;
    if (typeof item === 'string') return item;
    return item.id || item.type || item.defId || null;
  }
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
    this.activeMutators = [];
    this.ascensionTier = 0;
    this.customSeed = '';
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
      if (self.game.ex) { self.warnFinal = !!(d && d.final); return; } // Expeditions: the waves go on
      self.warnFinal = !!((d && d.final) || (!isEndless(self.game) && idx >= 0 && waves[idx] && waves[idx].final));
    });
    on('flagWarn', function (d) { // the banner names a boss that comes with the next wave
      var ws = (rulesOf(self.game) || {}).waves, w = d && (self.game.ex ? self.game._waveAt(d.index) : ws && ws[d.index]);
      self.warnBoss = !!(w && w.boss);
    });
    on('finalWave', function () { self.warnFinal = true; });
    on('start', function () {
      self._onStart(); self._sync(true);
      var r = rulesOf(self.game), P = BB.PROG || {};
      if (!r || !r.category || r.category === 'normal') return;
      if (r.category === 'challenge' || r.category === 'expedition') { self._toast(r.stageName + ' \u00b7 ' + (BB.Stages.difficultyOf(BB.Stages.get(r.stageId), r.difficulty) || {}).name, 'good'); return; }
      var pick = function (list, id) { return (list || []).filter(function (o) { return o.id === id; })[0]; };
      var cat = pick(P.STAGE_CATEGORIES, r.category), type = pick(P.STAGE_TYPES, r.type);
      if (cat) self._toast(cat.name + ': ' + (r.daily ? 'Daily Challenge' : type ? type.name : r.stageName), r.category === 'boss' ? 'boss' : 'good');
    });
    on('ambush', function () { self._toast('Ambush! They are surfacing inside the pool!', 'boss'); });
    on('skyDry', function () { self._toast('The sky has run dry. Only Dewblooms make dew now!', 'boss'); });
    on('pause', function () { self._sync(true); });
    on('resume', function () { self._sync(true); });
    on('win', function () { self._sync(true); });
    on('lose', function () { self._sync(true); });
    on('menu', function () { self._sync(true); self._refreshMenu(); });
    on('bossSpawn', function (d) {
      var now = num(self.game && self.game.time, 0), c = self.bossCard;
      if (!c || now - c.at > 1.2) c = self.bossCard = { at: now, types: [] }; // bosses of one wave share a card
      c.types.push(d.enemy.type);
      c.line = c.types.length > 1 ? 'They came together' : !(d.total > 1) ? '' : d.final ? 'Final boss, the strongest one' : 'Boss ' + d.number + ' of ' + d.total;
      self._announce(enemyName(d.enemy.type) + ' arrives. ' + c.line);
    });
    on('bossPhase', function (d) {
      var p = d && d.phase;
      var kind = d.enemy && d.enemy.stats && d.enemy.stats.special ? d.enemy.stats.special.kind : 'slam';
      if (p === 3) self._toast(kind === 'slam' ? 'The Monarch is enraged!' : 'The ' + enemyName(d.enemy.type) + ' is enraged!', 'boss');
      else if (p === 2 && kind === 'shards') self._toast('Its crown grew back, and more shards fall!', 'boss');
      else if (p === 2 && kind === 'erupt') self._toast('The Kiln King now burns two columns!', 'boss');
      else if (p === 2 && d.enemy.type === 'starDevourer') self._toast('A new crown, and more black holes!', 'boss');
      else if (p === 2 && kind === 'decree') self._toast(self.game.hz && self.game.hz.gates.length ? 'A new crown, and every gate flies open!' : 'The Emperor puts on a new crown!', 'boss');
      else if (p === 2 && kind !== 'spit') self._toast(kind === 'breath' ? 'The Rime King now freezes two lanes!' : 'The Monarch starts to slam!', 'boss');
    });
    // Challenge stages: say each new danger once per match; warnings that need a reaction repeat
    var once = function (key, text, kind) { if (self._told[key]) return; self._told[key] = true; self._toast(text, kind); };
    on('poisonWarn', function () { once('poison', 'Sludge is spreading! It eats sprouts. An Ember Gourd burns it off', 'boss'); });
    on('poisonBurn', function (d) { self._toast(d.count + (d.count === 1 ? ' sludge tile' : ' sludge tiles') + ' burned away', 'good'); });
    on('coldSnap', function (d) { if (d.on) self._toast('Cold snap! Sprouts freeze four times faster', 'boss'); });
    on('freeze', function () { once('freeze', 'A sprout froze solid! A Hearth Lantern next to it thaws it', 'boss'); });
    on('moonbeam', function () { once('beam', 'The moonbeam moved. Sprouts inside it work 50% faster', 'good'); });
    on('surpriseWarn', function () { self._toast('Something is stirring under the lawn!', 'boss'); });
    on('dawn', function () { self._toast('Dawn! The Gloomlings melt away', 'good'); });
    on('laneShift', function (d) { if (d.lured) once('lure', 'The scent lures them to the Guardian Bloom!', 'boss'); else once('bridge', 'They cross the bridges into other lanes!', 'boss'); });
    on('platformWarn', function () { self._toast('The platform is about to move, with everything on it', 'good'); });
    on('bossSpit', function () { once('spit', 'The Swamp Queen poisons the ground under your sprouts!', 'boss'); });
    on('bossBreathWarn', function () { once('breath', 'Frost breath! Lantern light keeps it off', 'boss'); });
    on('rushRest', function (d) { self._toast((d.dew ? '+' + d.dew + ' dew. ' : '') + (d.next ? 'Next: ' + enemyName(d.next) : 'Next boss soon'), 'good'); });
    on('surface', function () { once('burrow', 'A Burrower came up behind your sprouts! Crystal Thorn and Bramble Mat dig them up early', 'boss'); });
    on('reflect', function () { once('mirror', 'Its mirror throws every third seed back! Break the mirror first', 'boss'); });
    on('leech', function () { once('leech', 'A Leech heals with every bite. Pop it before it feeds', 'boss'); });
    on('shardWarn', function () { once('shards', 'Crystal shards are falling! They hit sprouts and Gloomlings alike', 'boss'); });
    on('bossShardWarn', function () { once('bossShards', 'Marked tiles are about to be hit. Dig up what you want to save', 'boss'); });
    on('crystalLit', function (d) { self._toast('Crystal lit! It splits seeds into the lanes beside it', 'good'); });
    on('crystalDim', function (d) { self._toast('The crystal in lane ' + (d.row + 1) + ' went dark! Clear the Gloomlings off it', 'boss'); });
    on('crystalAwake', function () { self._toast('All crystals shine! Keep them lit while the swarm comes', 'boss'); });
    on('guardianBurst', function (d) { self._toast(d.stage === 3 ? 'Almost in full bloom!' : 'A burst of petals! The Guardian Bloom is healed', 'good'); });
    on('guardianHurt', function () { self._toast('The Guardian Bloom is badly hurt!', 'boss'); });
    on('riftOpen', function () { once('rift', 'A rift! Gloomlings climb out until you shoot it shut', 'boss'); });
    on('warp', function () { once('warp', 'They step into one rift and out of another!', 'boss'); });
    on('riftStrain', function () { self._toast('Too many rifts! Close one before the garden tears apart', 'boss'); });
    on('riftGreat', function () { self._toast('The Great Rift! Seal it and it is over', 'boss'); });
    on('cropRipe', function (d) { if (d.golden) once('gold', 'Golden! It counts double', 'good'); else once('ripe', 'Ripe! Tap it now, or wait for gold and count it double', 'good'); });
    on('cropEaten', function () { once('eaten', 'They eat your crops! Stop them before they reach the beds', 'boss'); });
    on('timeWarn', function () { self._toast('Time is about to rewind...', 'boss'); });
    on('timeRewind', function (d) { self._toast('Loop ' + (d.loop + 1) + '! ' + (d.echoes ? 'Your sprouts return as echoes' : 'Nothing was planted, so no echoes'), 'good'); });
    // Star Tools and Starlight Orbit (js/orbit.js)
    on('starLand', function () { once('star', self.game.sp.tools.length ? 'A star fell! Tap it, ' + cfg().STARS.perCharge + ' stars charge a Star Tool' : 'A star fell! Tap it for dew', 'good'); });
    on('toolCharge', function (d) { self.toolT = nowSec(); self._toast('Star Tool charged! ' + d.charges + ' of ' + cfg().STARS.max, 'good'); });
    on('starStolen', function () { once('steal', 'A Magpie took your star! Pop it to get the star back', 'boss'); });
    on('wormhole', function () { once('worm', 'Out of a wormhole! Your seeds can use them too', 'boss'); });
    on('wormShift', function (d) { if (d.warn) once('wormShift', 'The wormholes are about to change partners!', 'boss'); });
    on('wormShut', function () { once('wormShut', 'Wormhole shut for ' + cfg().STARS.wormShut + ' seconds!', 'good'); });
    on('blink', function (d) { if (!d.enemy.boss) once('blink', 'A Blinker changed lanes! Chill keeps it in place', 'boss'); });
    on('abductWarn', function () { once('abduct', 'A saucer has your sprout! Chill it, break its dome or pop it', 'boss'); });
    on('holeOpen', function () { once('hole', 'A black hole! It swallows seeds, but beams, coals and blasts get through', 'boss'); });
    on('eclipseWarn', function () { once('eclipseWarn', 'The sky is going dark! Outside the light, Gloomlings are tougher and faster', 'boss'); });
    on('gateWarn', function () { once('gate', 'A shadow gate is opening behind your lines! An Ember Gourd next to it jams it', 'boss'); });
    on('gateJam', function () { self._toast('Gate jammed!', 'good'); });
    on('hex', function () { once('hex', 'A Hexer put a sprout to sleep! Chill it, or keep your sprouts in the light', 'boss'); });
    on('raise', function () { once('raise', 'The Gravecaller raised a Gloomling. Pop the Gravecaller first!', 'boss'); });
    on('bossDecree', function (d) { var w = { shards: 'crystal', erupt: 'fire', hex: 'sleep', breath: 'frost' }[d.power]; self._toast('The Emperor calls for ' + w + '!', 'boss'); });
    on('ventWarn', function () { once('vent', 'A vent is about to erupt! It burns Gloomlings and sprouts alike', 'boss'); });
    on('ashFall', function () { once('ash', 'Ash slows your sprouts down. Tap them to brush it off', 'boss'); });
    on('cinderBurst', function (d) { if (d.hit) once('cinder', 'Cinder Gloomlings burst into flame! Chill them before you pop them', 'boss'); });
    on('cinderDoused', function () { once('doused', 'Chilled first: no fire!', 'good'); });
    on('mend', function () { once('mend', 'Its shell grows back! Keep hitting it, or chill it', 'boss'); });
    on('torchOut', function () { once('torch', 'Its torch went out. They slow down again', 'good'); });
    on('puffWarn', function () { once('puff', 'Bellows Gloomlings breathe fire! A Basalt Bud keeps it off', 'boss'); });
    on('phoenixFall', function () { once('phoenix', 'Leave its ashes alone: the Phoenix Bloom grows back', 'good'); });
    on('bossFireWarn', function () { once('bossFire', 'A whole column is about to burn! Basalt Buds keep the tiles around them safe', 'boss'); });
    on('fall', function () { once('fall', 'It fell right through the clouds!', 'good'); });
    on('weatherWarn', function (d) {
      var w = cfg().WEATHER.TYPES[d.id];
      self._toast(w.name + ' is coming! ' + w.desc, w.bad ? 'boss' : 'good');
    });
    on('superReady', function () { self._toast('Super Bloom is ready! Tap it, then tap a sprout', 'good'); });
    on('bossDefeated', function () { self._toast('Boss defeated!', 'good'); });
    on('guardLost', function (d) {
      var row = d && typeof d.row === 'number' ? d.row : -1;
      if (row >= 0) self._toast('Lane ' + (row + 1) + ' guard is down \u2014 one more breach there ends the run!', 'boss');
      else self._toast('A house guard is down!', 'boss');
    });
    on('blessingOffer', function () { if (self._syncBlessings) self._syncBlessings(self.game); });
    on('blessingPick', function () { if (self._syncBlessings) self._syncBlessings(self.game); });
    on('blessingPicked', function () { if (self._syncBlessings) self._syncBlessings(self.game); });
    on('synergyActive', function (e) {
      var label = typeof e === 'string' ? e : (e && (e.name || e.id));
      if (label) self._toast('\u2728 Synergy: ' + label, 'good');
    });
    this._sync(true);
  };

  Hud.prototype._onStart = function () {
    this.denySuper = -1;
    this.denyCard = {};
    this.denyDew = -1;
    this.denyShovel = -1;
    this.dewShown = null;
    this.warnFinal = false;
    this.winRecorded = false;
    this.wonWasNew = false;
    this.toast = null;
    this._told = {};
    this.denyTile = null;
    this.bossSeen = null;
    this._bossIntro = {};
    this.bossCard = null;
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
    } else if (reason === 'blocked' || reason === 'closed' || reason === 'enemy' ||
      reason === 'water' || reason === 'land' || reason === 'nomount' ||
      reason === 'roof' || reason === 'notroof' || reason === 'gap' || reason === 'taken' || reason === 'guardian') {
      if (id) this.denyCard[id] = t;
      this._toast(DENY_TEXT[reason], 'deny');
      if (typeof d.row === 'number' && typeof d.col === 'number') this.denyTile = { row: d.row, col: d.col, t: t, reason: reason };
    } else if (reason === 'charge' || reason === 'nosprout' || reason === 'nosuper') {
      this.denySuper = t;
      this._toast(DENY_TEXT[reason], 'deny');
    } else if (reason === 'stars' || reason === 'dry') {
      this.denyTool = t;
      this._toast(DENY_TEXT[reason], 'deny');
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

  // Six cards fill the seed bar at full width; with 7-10 sprouts the cards narrow to fit the same span.
  Hud.prototype._cardRect = function (i) {
    var n = Math.min(10, Math.max(6, cardOrder(this.game).length));
    if (n <= 6) return { x: L.cardX + i * (L.cardW + L.cardGap), y: L.cardY, w: L.cardW, h: L.cardH };
    var span = 6 * L.cardW + 5 * L.cardGap;
    var gap = n >= 9 ? 4 : 5;
    var w = Math.floor((span - (n - 1) * gap) / n);
    return { x: L.cardX + i * (w + gap), y: L.cardY, w: w, h: L.cardH };
  };

  // Up to 8 conveyor belt slots laid out cleanly from L.dew.x (18) to L.shovel.x - 10 (w = 648).
  Hud.prototype._beltRect = function (pos) {
    var slotW = 74, slotH = 88, gap = 6;
    var trackX = L.dew.x;
    var trackW = (L.shovel.x - 10) - trackX;
    var padX = Math.floor((trackW - (8 * slotW + 7 * gap)) / 2);
    var p = typeof pos === 'number' && isFinite(pos) ? pos : 0;
    return {
      x: trackX + padX + p * (slotW + gap),
      y: L.tray.y + Math.floor((L.tray.h - slotH) / 2),
      w: slotW,
      h: slotH
    };
  };

  Hud.prototype.hitTest = function (x, y) {
    try {
      if (typeof x !== 'number' || typeof y !== 'number') return null;
      var B = L.super;
      if (Math.hypot(x - B.x, y - B.y) <= B.r + 4) return { type: 'super' };
      var own = this.game.sp ? this.game.sp.tools : [];
      for (var ti = 0; ti < own.length; ti++) if (Math.hypot(x - L.tools.x, y - L.tools.y - ti * L.tools.gap) <= L.tools.r + 3) return { type: 'tool', id: own[ti] };
      if (y > 118) return null;
      if (isConveyor(this.game)) {
        var belt = Array.isArray(this.game.belt) ? this.game.belt : [];
        for (var bi = 0; bi < belt.length; bi++) {
          var item = belt[bi];
          if (!item) continue;
          var bp = typeof item.pos === 'number' && isFinite(item.pos) ? item.pos : bi;
          var br = this._beltRect(bp);
          if (inRect(x, y, { x: br.x - 3, y: br.y - 8, w: br.w + 6, h: br.h + 10 })) return { type: 'belt', slot: bi };
        }
      } else {
        var order = cardOrder(this.game);
        for (var i = 0; i < order.length && i < 10; i++) {
          var r = this._cardRect(i);
          if (inRect(x, y, { x: r.x - 3, y: r.y - 8, w: r.w + 6, h: r.h + 10 })) return { type: 'card', id: order[i] };
        }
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
      if (BB.Winter) BB.Winter.hudTrim(ctx, L.tray.x, L.tray.y, L.tray.w);
      if (isConveyor(game)) {
        this._drawBelt(ctx, game, t);
      } else {
        this._drawDew(ctx, game, t);
        this._drawCards(ctx, game, t);
      }
      this._drawShovel(ctx, game, t);
      this._drawSuper(ctx, game, t);
      this._drawTools(ctx, game, t);
      this._drawButtons(ctx, game);
      this._drawWave(ctx, game, t);
      this._drawWavePreview(ctx, game);
      this._drawComboPill(ctx, game);
      this._drawTargetPill(ctx, game);
      this._drawAscensionPill(ctx, game);
      this._drawSynergyPill(ctx, game);
      this._drawGuardMargin(ctx, game, t);
      this._drawWeather(ctx, game, t);
      this._drawStatus(ctx, game, t);
      this._drawGoalCard(ctx, game, t);
      this._drawMutatorBadge(ctx, game);
      this._drawDenyTile(ctx, game, t);
      this._drawBoss(ctx, game, t);
      if (!this._drawBossCard(ctx, game, t)) this._drawBanner(ctx, game, t);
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
    var slots = Math.max(order.length, C.LOADOUT_MAX || 8);
    for (var s = order.length; s < Math.min(slots, 6); s++) this._drawEmptySlot(ctx, this._cardRect(s));
    for (var i = 0; i < order.length && i < 10; i++) {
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
      var img = cardImg(game, id);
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
      drawDewDrop(ctx, cx0 + (cw < 44 ? 8 : 10), cy0 + ch / 2, cw < 44 ? 5.5 : 6.5);
      fitText(ctx, String(cost), cw - 15, cw < 44 ? 11 : 13, '900');
      ctx.fillStyle = afford ? '#124a66' : '#a8321f';
      ctx.fillText(String(cost), cx0 + cw / 2 + (cw < 44 ? 5 : 6), cy0 + ch / 2 + 1);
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
      ctx.fillText(i === 9 ? '0' : String(i + 1), x + 9, y + 10);
      ctx.restore();
    }
  };

  Hud.prototype._drawBelt = function (ctx, game, t) {
    var trackX = L.dew.x;
    var trackW = (L.shovel.x - 10) - trackX;
    var trackY = L.tray.y + 7;
    var trackH = L.tray.h - 14;
    var colPlant = !!(game.rules && game.rules.columnPlant);

    // Recessed dark-metal / wood conveyor track
    ctx.save();
    var casing = ctx.createLinearGradient(0, trackY, 0, trackY + trackH);
    casing.addColorStop(0, '#5a3a22');
    casing.addColorStop(0.5, '#3b2414');
    casing.addColorStop(1, '#26170c');
    ctx.fillStyle = casing;
    rr(ctx, trackX, trackY, trackW, trackH, 11);
    ctx.fill();

    // Inner moving rubber belt surface
    var bx = trackX + 5, by = trackY + 6, bw = trackW - 10, bh = trackH - 12;
    var beltBg = ctx.createLinearGradient(0, by, 0, by + bh);
    beltBg.addColorStop(0, '#232120');
    beltBg.addColorStop(0.5, '#36322f');
    beltBg.addColorStop(1, '#1e1c1b');
    ctx.fillStyle = beltBg;
    rr(ctx, bx, by, bw, bh, 7);
    ctx.fill();

    // Animated belt slats sliding leftward (t * 48 % 24)
    ctx.save();
    rr(ctx, bx, by, bw, bh, 7);
    ctx.clip();
    var shift = (t * 48) % 24;
    for (var sx = bx - 24 - shift; sx < bx + bw + 24; sx += 24) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(sx, by, 3, bh);
      ctx.fillStyle = 'rgba(255,228,180,0.08)';
      ctx.fillRect(sx + 3, by, 2, bh);
      // subtle directional tread mark
      ctx.strokeStyle = 'rgba(201,136,44,0.13)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + 15, by + bh * 0.34);
      ctx.lineTo(sx + 10, by + bh * 0.5);
      ctx.lineTo(sx + 15, by + bh * 0.66);
      ctx.stroke();
    }
    // Inner top/bottom shadow on the trough
    var topSh = ctx.createLinearGradient(0, by, 0, by + 12);
    topSh.addColorStop(0, 'rgba(0,0,0,0.5)');
    topSh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topSh;
    ctx.fillRect(bx, by, bw, 12);
    var botSh = ctx.createLinearGradient(0, by + bh - 10, 0, by + bh);
    botSh.addColorStop(0, 'rgba(0,0,0,0)');
    botSh.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = botSh;
    ctx.fillRect(bx, by + bh - 10, bw, 10);
    ctx.restore();

    // Brass / iron rails and corner rivets
    ctx.strokeStyle = '#c9882c';
    ctx.lineWidth = 2.5;
    rr(ctx, trackX + 1, trackY + 1, trackW - 2, trackH - 2, 10);
    ctx.stroke();
    ctx.strokeStyle = '#2a1608';
    ctx.lineWidth = 1.5;
    rr(ctx, bx, by, bw, bh, 7);
    ctx.stroke();
    var rivets = [
      [trackX + 10, trackY + 4], [trackX + trackW - 10, trackY + 4],
      [trackX + 10, trackY + trackH - 4], [trackX + trackW - 10, trackY + trackH - 4]
    ];
    ctx.fillStyle = '#f2b84b';
    for (var ri = 0; ri < rivets.length; ri++) {
      ctx.beginPath();
      ctx.arc(rivets[ri][0], rivets[ri][1], 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small "BELT" or "5-LANE COLUMN" brass tag on the left rail
    var tag = colPlant ? '5-LANE COLUMN' : 'BELT';
    var railX = L.tray.x + 8;
    var railY = trackY + trackH / 2;
    ctx.save();
    ctx.translate(railX, railY);
    ctx.rotate(-Math.PI / 2);
    var tw = colPlant ? trackH - 8 : 48, th = 14;
    var tg = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
    tg.addColorStop(0, '#f2b84b');
    tg.addColorStop(1, '#b86d1a');
    ctx.fillStyle = tg;
    rr(ctx, -tw / 2, -th / 2, tw, th, 6);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#4a2810';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, tag, tw - 8, 9.5, '900');
    ctx.fillStyle = '#2e1604';
    ctx.fillText(tag, 0, 0.5);
    ctx.restore();
    ctx.restore();

    // Draw conveyor packets
    var belt = Array.isArray(game.belt) ? game.belt : [];
    var sel = game.selected;
    var hov = this.pointer ? this.hitTest(this.pointer.x, this.pointer.y) : null;
    ctx.save();
    rr(ctx, trackX - 4, L.tray.y - 16, trackW + 8, L.tray.h + 26, 10);
    ctx.clip();
    for (var i = 0; i < belt.length; i++) {
      var item = belt[i];
      var id = beltItemId(item);
      if (!id) continue;
      var def = defStats(game, id) || { name: id, cost: 0 };
      var tier = tierOf(game, id);
      var pos = typeof item.pos === 'number' && isFinite(item.pos) ? item.pos : i;
      var r = this._beltRect(pos);
      var selected = !!(sel && sel.type === 'belt' && sel.slot === i);
      var hovered = !!(hov && hov.type === 'belt' && hov.slot === i);
      var dStart = this.denyCard[id] != null ? this.denyCard[id] : -1;
      var shx = this._shake(dStart, t);
      var denying = dStart >= 0 && t - dStart < DENY_TIME;
      var lift = selected ? -7 : hovered ? -3 : 0;
      var x = r.x + shx, y = r.y + lift, w = r.w, h = r.h;

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      rr(ctx, r.x + 2, r.y + 4, w, h, 11);
      ctx.fill();
      if (selected) {
        ctx.shadowColor = 'rgba(255,224,90,0.95)';
        ctx.shadowBlur = 20;
      }
      var bg = ctx.createLinearGradient(0, y, 0, y + h);
      bg.addColorStop(0, '#fff8e2');
      bg.addColorStop(1, '#efd08a');
      ctx.fillStyle = bg;
      rr(ctx, x, y, w, h, 11);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';

      // art window
      var ax = x + 5, ay = y + 5, aw = w - 10, ah = 48;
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
      var img = cardImg(game, id);
      if (img) drawFit(ctx, img, ax + 2, ay + 2, aw - 4, ah - 3);
      else drawDefFallback(ctx, id, ax + 5, ay + 3, aw - 10, ah - 3);
      ctx.restore();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(60,110,40,0.7)';
      rr(ctx, ax, ay, aw, ah, 8);
      ctx.stroke();

      // upgrade tier pips
      if (tier > 0) {
        for (var p = 0; p < tier; p++) {
          var px = ax + aw - 7 - p * 9, py = ay + 7;
          ctx.fillStyle = '#ffd85a';
          ctx.strokeStyle = '#7a4a1f';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          for (var k = 0; k < 10; k++) {
            var ang = -Math.PI / 2 + (k * Math.PI) / 5, rad = k % 2 ? 2 : 4.5;
            ctx.lineTo(px + Math.cos(ang) * rad, py + Math.sin(ang) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // sprout name
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitText(ctx, def.name || id, w - 8, 11.5, '800');
      ctx.fillStyle = '#3b2412';
      ctx.fillText(def.name || id, x + w / 2, y + 61);

      // FREE pill
      var fw = 48, fh = 16, fx0 = x + w / 2 - fw / 2, fy0 = y + h - fh - 4;
      ctx.fillStyle = '#d6f5c2';
      rr(ctx, fx0, fy0, fw, fh, 8);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#3c8a2c';
      ctx.stroke();
      ctx.font = '900 10.5px ' + FONT;
      ctx.fillStyle = '#1f5a14';
      ctx.fillText('FREE', x + w / 2, fy0 + fh / 2 + 0.5);

      // outer card border
      ctx.lineWidth = selected ? 4 : 3;
      ctx.strokeStyle = selected ? '#ffcf3a' : denying ? '#c43d2a' : '#8a5a1e';
      rr(ctx, x, y, w, h, 11);
      ctx.stroke();

      if (selected || hovered) {
        ctx.save();
        rr(ctx, x, y, w, h, 11);
        ctx.clip();
        var sh = ctx.createLinearGradient(x, y, x + w, y + h);
        sh.addColorStop(0, 'rgba(255,255,255,0)');
        sh.addColorStop(0.45, 'rgba(255,255,255,0.32)');
        sh.addColorStop(0.55, 'rgba(255,255,255,0)');
        ctx.fillStyle = sh;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      }
      if (denying) {
        ctx.fillStyle = 'rgba(227,87,63,' + (0.4 * (1 - (t - dStart) / DENY_TIME)) + ')';
        rr(ctx, x, y, w, h, 11);
        ctx.fill();
      }

      // hotkey badge 1..8
      if (i < 8) {
        ctx.fillStyle = selected ? '#ffcf3a' : '#4a2810';
        ctx.beginPath();
        ctx.arc(x + 9, y + 9, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff4d6';
        ctx.stroke();
        ctx.font = '900 11.5px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = selected ? '#4a2810' : '#fff4d6';
        ctx.fillText(String(i + 1), x + 9, y + 9.5);
      }
      ctx.restore();
    }
    ctx.restore();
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

  /** Super Bloom: a flower whose petals light up one by one as Gloomlings pop; it glows and pulses when full. */
  Hud.prototype._drawSuper = function (ctx, game, t) {
    var B = L.super, need = Math.max(1, num(game.superNeed, 1)), frac = clamp(num(game.superCharge, 0) / need, 0, 1);
    var full = frac >= 1, active = !!(game.selected && game.selected.type === 'super');
    var hov = this.pointer && Math.hypot(this.pointer.x - B.x, this.pointer.y - B.y) <= B.r + 4;
    var i, a, pulse = full ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
    ctx.save();
    ctx.translate(B.x + this._shake(num(this.denySuper, -1), t), B.y);
    var s = 1 + pulse * 0.05 + (active ? 0.06 : hov ? 0.03 : 0);
    ctx.scale(s, s);
    if (full) {
      var gl = ctx.createRadialGradient(0, 0, 20, 0, 0, 62);
      gl.addColorStop(0, 'rgba(255,225,90,' + (0.65 + 0.3 * pulse).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(30,14,4,0.45)'; ctx.beginPath(); ctx.arc(1, 4, B.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = active ? '#ffefad' : full ? '#8a5a24' : '#5a3a1c';
    ctx.strokeStyle = active || full ? '#ffcf3a' : '#2e1a08'; ctx.lineWidth = active ? 5 : 4;
    ctx.beginPath(); ctx.arc(0, 0, B.r - 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // charge ring
    ctx.lineCap = 'round'; ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(0, 0, B.r - 8, 0, Math.PI * 2); ctx.stroke();
    if (frac > 0) {
      ctx.strokeStyle = full ? '#fff2a0' : '#9be86a';
      ctx.beginPath(); ctx.arc(0, 0, B.r - 8, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
    }
    ctx.save();
    ctx.translate(0, -4);
    if (full) ctx.rotate(Math.sin(t * 2) * 0.2);
    for (i = 0; i < 6; i++) {
      a = i / 6 * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = frac * 6 >= i + 0.99 ? '#ff8fc4' : '#8d745c';
      ctx.strokeStyle = '#3a1c10'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(12, 0, 8.5, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = full ? '#ffe04a' : '#c9ac6a'; ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 12px ' + FONT;
    strokeText(ctx, full ? (active ? 'Pick!' : 'Super [Q]') : num(game.superCharge, 0) + ' / ' + need, 0, B.r - 9, full ? '#fff6c8' : '#f6e2b0', '#2e1a08', 4);
    ctx.restore();
  };

  /** Star Tools: charges and star dust on top, one round button per tool you own. */
  Hud.prototype._drawTools = function (ctx, game, t) {
    var sp = game.sp, S = cfg().STARS, B = L.tools, i, T = cfg().TOOLS;
    if (!sp || !sp.tools.length) return;
    var fresh = clamp(1 - (t - num(this.toolT, -9)) / 0.6, 0, 1), ready = sp.charges > 0;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(30,14,4,0.45)'; rr(ctx, 7, 165, 84, 38, 12); ctx.fill();
    ctx.fillStyle = fresh > 0 ? '#8a5a24' : '#4a2c14'; ctx.strokeStyle = ready ? '#ffcf3a' : '#2e1a08'; ctx.lineWidth = 3; rr(ctx, 6, 162, 84, 38, 12); ctx.fill(); ctx.stroke();
    starPath(ctx, 24, 180, 11 + fresh * 5); ctx.fillStyle = ready ? '#ffe27a' : '#8d745c'; ctx.strokeStyle = '#24132f'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
    ctx.font = '900 18px ' + FONT; strokeText(ctx, '\u00d7' + sp.charges, 50, 175, '#fff6c8', '#2e1a08', 4);
    for (i = 0; i < S.perCharge; i++) { ctx.beginPath(); ctx.arc(43 + i * 11, 191, 3.6, 0, Math.PI * 2); ctx.fillStyle = i < sp.dust || sp.charges >= S.max ? '#ffe27a' : 'rgba(0,0,0,0.45)'; ctx.fill(); }
    for (i = 0; i < sp.tools.length; i++) {
      var id = sp.tools[i], y = B.y + i * B.gap, on = !!(game.selected && game.selected.type === 'tool' && game.selected.id === id);
      var hov = this.pointer && Math.hypot(this.pointer.x - B.x, this.pointer.y - y) <= B.r + 3, s = on ? 1.1 : hov ? 1.05 : 1;
      ctx.save(); ctx.translate(B.x + this._shake(num(this.denyTool, -1), t), y); ctx.scale(s, s);
      ctx.fillStyle = 'rgba(30,14,4,0.45)'; ctx.beginPath(); ctx.arc(1, 4, B.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = on ? '#ffefad' : ready ? '#3f3a86' : '#4a4152'; ctx.strokeStyle = on || ready ? '#ffcf3a' : '#241a2e'; ctx.lineWidth = on ? 5 : 3.5;
      ctx.beginPath(); ctx.arc(0, 0, B.r - 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = ready ? 1 : 0.45;
      var img = BB.Assets && BB.Assets.get ? BB.Assets.get('tool-' + id) : null;
      if (img && (img.naturalWidth || img.width)) ctx.drawImage(img, -18, -20, 36, 36);
      ctx.globalAlpha = 1; ctx.font = '900 12px ' + FONT;
      strokeText(ctx, on ? 'Pick!' : '[' + T[id].key + ']', 0, B.r - 7, ready ? '#fff6c8' : '#c9bcae', '#1e1030', 4);
      ctx.restore();
    }
    ctx.restore();
  };
  function starPath(ctx, x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.5 : r; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); }
    ctx.closePath();
  }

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

    // Speed toggle (1x / 2x / 3x), key X
    var S = L.speed, spd = 1;
    try { spd = BB.app && BB.app.getSpeed ? BB.app.getSpeed() : 1; } catch (e) { spd = 1; }
    var hovS = !!(p && inRect(p.x, p.y, S));
    if (spd >= 2) {
      ctx.save();
      ctx.fillStyle = 'rgba(30,14,4,0.45)';
      rr(ctx, S.x + 1, S.y + 3, S.w, S.h, 12);
      ctx.fill();
      var sg = ctx.createLinearGradient(0, S.y, 0, S.y + S.h);
      if (spd >= 3) {
        sg.addColorStop(0, hovS ? '#ffe0a8' : '#ffc978');
        sg.addColorStop(1, hovS ? '#f58a38' : '#e06c20');
      } else {
        sg.addColorStop(0, hovS ? '#fff9c4' : '#fff09a');
        sg.addColorStop(1, hovS ? '#ffd654' : '#f0b82e');
      }
      ctx.fillStyle = sg;
      rr(ctx, S.x, S.y, S.w, S.h, 12);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = spd >= 3 ? '#8a2d08' : '#9a6412';
      ctx.stroke();
      ctx.restore();
    } else {
      this._iconButton(ctx, S, hovS, false);
    }
    ctx.save();
    var scx = S.x + S.w / 2, scy = S.y + S.h / 2;
    ctx.fillStyle = spd >= 3 ? '#4a1404' : spd >= 2 ? '#5a2d08' : '#4a2810';
    var triCount = spd >= 3 ? 3 : 2;
    var triStep = spd >= 3 ? 7 : 9;
    var triW = spd >= 3 ? 7 : 9;
    var triStart = scx - (triCount * triStep) / 2;
    for (var tri = 0; tri < triCount; tri++) {
      var ox = triStart + tri * triStep;
      ctx.beginPath(); ctx.moveTo(ox, scy - 8); ctx.lineTo(ox + triW, scy - 1); ctx.lineTo(ox, scy + 6); ctx.closePath();
      ctx.globalAlpha = spd > 1 || tri === 0 ? 1 : 0.35;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = '900 10.5px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spd + 'x', scx, scy + 13);
    ctx.restore();
  };

  // Stage chip text for the wave panel, or '' in the classic level (keeps the original look there).
  Hud.prototype._chipText = function (game) {
    var r = rulesOf(game);
    if (!r || !r.mode || r.mode === 'classic') return '';
    var wave = game.wave || {};
    if (isSandbox(game)) return 'Garden Sandbox';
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
    if (isSandbox(game)) { this._drawWaveSandbox(ctx, game, t); return; }
    if (isEndless(game)) { this._drawWaveEndless(ctx, game, t); return; }
    if (game.ex) { this._drawWaveGoal(ctx, game, t); return; }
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

  // Small weather glyphs, about 20px across, centred on 0,0.
  function drawWeatherIcon(ctx, id, t) {
    var i, a;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function cloud(col) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(-5, -1, 5, 0, Math.PI * 2); ctx.arc(1, -4, 6.5, 0, Math.PI * 2); ctx.arc(7, -1, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-6, -1, 13, 5);
    }
    if (id === 'sun') {
      ctx.strokeStyle = '#ffe36a'; ctx.lineWidth = 2.4; ctx.beginPath();
      for (i = 0; i < 8; i++) { a = i / 8 * Math.PI * 2 + t * 0.6; ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); }
      ctx.stroke(); ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(0, 0, 5.8, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'wind' || id === 'gloom') {
      ctx.strokeStyle = id === 'wind' ? '#dff6ff' : '#e2b8ff'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-10, -4); ctx.lineTo(4, -4); ctx.arc(4, -7, 3, Math.PI / 2, -Math.PI, true);
      ctx.moveTo(-10, 1); ctx.lineTo(9, 1); ctx.moveTo(-7, 6); ctx.lineTo(4, 6);
      ctx.stroke();
    } else {
      cloud(id === 'storm' ? '#b9b4d6' : '#e8f6ff');
      if (id === 'storm') { ctx.fillStyle = '#ffe04a'; ctx.beginPath(); ctx.moveTo(2, 3); ctx.lineTo(-4, 10); ctx.lineTo(0, 10); ctx.lineTo(-2, 15); ctx.lineTo(6, 7); ctx.lineTo(2, 7); ctx.closePath(); ctx.fill(); }
      else { ctx.strokeStyle = '#6fd0ff'; ctx.lineWidth = 2.2; ctx.beginPath(); for (i = -1; i < 2; i++) { ctx.moveTo(i * 5 + 1, 7); ctx.lineTo(i * 5 - 1, 12); } ctx.stroke(); }
    }
  }

  /** Compact parchment-wood scouting strip showing up to 5 upcoming wave enemy icons. */
  Hud.prototype._drawWavePreview = function (ctx, game) {
    if (game.state !== 'PLAYING') return;
    var fn = typeof game.nextWavePreview === 'function' ? game.nextWavePreview
      : (typeof game.nextWaveEnemies === 'function' ? game.nextWaveEnemies : null);
    if (!fn) return;
    var types = null;
    try { types = fn.call(game); } catch (e) { types = null; }
    if (!Array.isArray(types) || !types.length) return;
    var shown = types.slice(0, 5);
    var rw = rulesOf(game), hasWater = !!(rw && rw.water && rw.water.length && typeof game.canCrossWater === 'function');
    var x = 14, y = 122, h = 30;
    var w = 54 + shown.length * 24;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    rr(ctx, x + 1, y + 3, w, h, h / 2);
    ctx.fill();
    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, '#fff7dc');
    bg.addColorStop(1, '#e8ca8e');
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#5a3214';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    rr(ctx, x + 8, y + 2.5, Math.max(0, w - 16), 3, 1.5);
    ctx.fill();
    ctx.font = '900 12px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5a3214';
    ctx.fillText('Next:', x + 11, y + h / 2 + 0.5);
    for (var i = 0; i < shown.length; i++) {
      var id = shown[i];
      var art = ENEMY_ART[id] || { body: 'en-gloomling' };
      var ix = x + 48 + i * 24, iy = y + 4;
      var bodyImg = getImg(art.body);
      if (bodyImg) {
        drawFit(ctx, bodyImg, ix, iy, 22, 22);
        var armorImg = art.armor ? getImg(art.armor) : null;
        if (armorImg && art.held) drawFit(ctx, armorImg, ix - 1, iy + 9, 11, 12);
        else if (armorImg) drawFit(ctx, armorImg, ix + 3, iy - 2, 16, 12);
      } else {
        drawGloomHead(ctx, ix + 11, iy + 11, 8);
      }
      // blue drop = this one can cross the water
      if (hasWater && game.canCrossWater(id)) {
        var dx = ix + 18, dy = iy + 17;
        ctx.beginPath();
        ctx.moveTo(dx, dy - 7);
        ctx.quadraticCurveTo(dx + 5, dy - 1, dx + 4, dy + 2);
        ctx.arc(dx, dy + 2, 4, 0, Math.PI);
        ctx.quadraticCurveTo(dx - 5, dy - 1, dx, dy - 7);
        ctx.closePath();
        ctx.fillStyle = '#2f9fe8'; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      }
    }
    ctx.restore();
  };

  /** Compact live Pop Combo & Bloom Fever meter pill on the left shed wall, directly above the target pill. */
  Hud.prototype._drawComboPill = function (ctx, game) {
    if (!game || game.state !== 'PLAYING') return;
    var combo = game.combo;
    if (!combo || typeof combo !== 'object') return;
    var count = Math.max(0, Math.floor(num(combo.count, 0)));
    var feverT = Math.max(0, num(combo.feverT, 0));
    if (count < 3 && feverT <= 0) return;

    var CB = (cfg().COMBO && typeof cfg().COMBO === 'object') ? cfg().COMBO : {};
    var win = Math.max(0.01, num(CB.WINDOW, 4.0));
    var feverDur = Math.max(0.01, num(CB.FEVER_TIME, 6.0));
    var timer = Math.max(0, num(combo.timer, 0));
    var isFever = feverT > 0;
    var ratio = clamp(isFever ? (feverT / feverDur) : (timer / win), 0, 1);
    var cb = !!mcall('setting', 'colorblind');

    var C = L.combo;
    var x = C.x, y = C.y, w = C.w, h = C.h;
    var label = isFever
      ? (count > 0 ? '\uD83D\uDD25 FEVER! ' + count + 'x' : '\uD83D\uDD25 FEVER!')
      : ('\uD83D\uDD25 ' + count + 'x');

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    rr(ctx, x + 1, y + 3, w, h, h / 2);
    ctx.fill();

    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    if (isFever) {
      if (cb) {
        bg.addColorStop(0, '#2a68c4');
        bg.addColorStop(0.55, '#18448c');
        bg.addColorStop(1, '#0d2858');
      } else {
        bg.addColorStop(0, '#ffca4b');
        bg.addColorStop(0.5, '#e85d22');
        bg.addColorStop(1, '#a81e22');
      }
    } else {
      bg.addColorStop(0, '#fff1a8');
      bg.addColorStop(0.55, '#e8b243');
      bg.addColorStop(1, '#b56e24');
    }
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isFever ? '#ffd85a' : '#5a2d08';
    ctx.stroke();

    ctx.fillStyle = isFever ? 'rgba(255,244,196,0.34)' : 'rgba(255,255,255,0.40)';
    rr(ctx, x + 8, y + 2.5, w - 16, 3, 1.5);
    ctx.fill();

    // Thin live decay progress bar along the bottom edge
    var barX = x + 10, barY = y + h - 5.5, barW = w - 20, barH = 3;
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    rr(ctx, barX, barY, barW, barH, 1.5);
    ctx.fill();
    if (ratio > 0) {
      ctx.fillStyle = isFever ? (cb ? '#ffd85a' : '#fff08a') : (cb ? '#1b478f' : '#c93a18');
      rr(ctx, barX, barY, Math.max(3, barW * ratio), barH, 1.5);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, label, w - 12, 12, '900');
    ctx.fillStyle = isFever ? '#fff8e0' : '#3b1c04';
    ctx.fillText(label, x + w / 2, y + h / 2 - 1.5);
    ctx.restore();
  };

  /** Compact in-match targeting mode pill on the left shed wall, directly above the ascension pill. */
  Hud.prototype._drawTargetPill = function (ctx, game) {
    if (!game || game.state !== 'PLAYING') return;
    var mode = (game && game.targetMode) || 'front';
    var info = targetModeInfo(mode);
    var highlighted = mode !== 'front';
    var cb = !!mcall('setting', 'colorblind');
    var T = L.target;
    var x = T.x, y = T.y, w = T.w, h = T.h;
    var hov = !!(this.pointer && inRect(this.pointer.x, this.pointer.y, T));
    var label = '\uD83C\uDFAF ' + info.label;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    rr(ctx, x + 1, y + 3, w, h, h / 2);
    ctx.fill();

    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    if (highlighted) {
      if (cb) {
        bg.addColorStop(0, hov ? '#fff9c4' : '#fff2a6');
        bg.addColorStop(1, hov ? '#f2ae2e' : '#e09618');
      } else {
        bg.addColorStop(0, hov ? '#fff7b8' : '#fff09a');
        bg.addColorStop(0.55, hov ? '#ffd254' : '#ffc83d');
        bg.addColorStop(1, hov ? '#e69b24' : '#d98c1c');
      }
    } else {
      bg.addColorStop(0, hov ? '#fffdf0' : '#fff7dc');
      bg.addColorStop(1, hov ? '#f0d69e' : '#e5c688');
    }
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = highlighted ? (cb ? '#4a2204' : '#5a2d08') : '#5a3214';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    rr(ctx, x + 8, y + 2.5, w - 16, 3, 1.5);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, label, w - 12, 12.5, '900');
    ctx.fillStyle = highlighted ? (cb ? '#2a1202' : '#3b1c04') : '#3b2412';
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  };

  /** Compact NG+ Ascension pill on the left shed wall, directly above the synergy pill. */
  Hud.prototype._drawAscensionPill = function (ctx, game) {
    if (!game || game.state !== 'PLAYING') return;
    var r = rulesOf(game);
    var tier = r ? (r.ascension | 0) : 0;
    if (tier <= 0) return;
    var cb = !!mcall('setting', 'colorblind');
    var A = L.ascension;
    var x = A.x, y = A.y, w = A.w, h = A.h;
    var label = '\uD83D\uDC51 NG+' + tier;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    rr(ctx, x + 1, y + 3, w, h, h / 2);
    ctx.fill();

    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    if (cb) {
      bg.addColorStop(0, '#2a63b8');
      bg.addColorStop(0.55, '#1b478f');
      bg.addColorStop(1, '#102e63');
    } else {
      bg.addColorStop(0, '#7c4fd6');
      bg.addColorStop(0.55, '#582ca8');
      bg.addColorStop(1, '#391873');
    }
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffd85a';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,244,196,0.34)';
    rr(ctx, x + 8, y + 2.5, w - 16, 3, 1.5);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, label, w - 12, 12.5, '900');
    ctx.fillStyle = '#fff5cc';
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  };

  /** Compact active Garden Synergy pill on the left shed wall, above the guard margin. */
  Hud.prototype._drawSynergyPill = function (ctx, game) {
    if (game.state !== 'PLAYING') return;
    if (!Array.isArray(game.activeSynergies) || !game.activeSynergies.length) return;
    var n = game.activeSynergies.length;
    var cb = !!mcall('setting', 'colorblind');
    var S = L.synergy;
    var x = S.x, y = S.y, w = S.w, h = S.h;
    var hov = !!(this.pointer && inRect(this.pointer.x, this.pointer.y, S));
    var label = '\u2728 ' + n + (n === 1 ? ' Combo' : ' Combos');

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    rr(ctx, x + 1, y + 3, w, h, h / 2);
    ctx.fill();

    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    if (cb) {
      bg.addColorStop(0, hov ? '#fff9c4' : '#fff2a6');
      bg.addColorStop(1, hov ? '#f0a828' : '#e09618');
    } else {
      bg.addColorStop(0, hov ? '#e6feff' : '#ccf9ff');
      bg.addColorStop(0.55, hov ? '#78e6f5' : '#58d4e8');
      bg.addColorStop(1, hov ? '#38b4cc' : '#2698b4');
    }
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = cb ? '#5a3204' : '#d99a1c';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    rr(ctx, x + 8, y + 2.5, w - 16, 3, 1.5);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, label, w - 12, 12.5, '900');
    ctx.fillStyle = cb ? '#3b1c04' : '#0d3344';
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  };

  /** Compact guard-margin indicator on the bottom-left shed wall (above Super Bloom) when guards are lost or disabled. */
  Hud.prototype._drawGuardMargin = function (ctx, game, t) {
    if (game.state !== 'PLAYING') return;
    var r = rulesOf(game);
    var rows = num(cfg().ROWS, 5);
    var openLanes = 0;
    for (var i = 0; i < rows; i++) {
      var open = typeof game.laneOpen === 'function' ? !!game.laneOpen(i)
        : !(r && Array.isArray(r.lanesOpen) && r.lanesOpen[i] === false);
      if (open) openLanes++;
    }
    var noGuards = !!(r && r.noGuards);
    var guards = typeof game.guardsLeft === 'function'
      ? Math.max(0, Math.floor(num(game.guardsLeft(), openLanes)))
      : (noGuards ? 0 : openLanes);
    if (!(guards < openLanes || noGuards)) return;

    var cb = !!mcall('setting', 'colorblind');
    var rm = !!mcall('setting', 'reducedMotion');
    var zero = guards <= 0;
    var label = zero ? 'No Guards' : '\ud83d\udee1 ' + guards + '/' + openLanes;
    var x = 10, y = 556, w = 92, h = 28;
    var pulse = zero && !rm ? 0.5 + 0.5 * Math.sin(t * 6) : 0;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    rr(ctx, x + 1, y + 3, w, h, h / 2);
    ctx.fill();

    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    if (zero) {
      if (cb) {
        bg.addColorStop(0, '#ffd47a');
        bg.addColorStop(1, '#d97214');
      } else {
        bg.addColorStop(0, '#ff8d7a');
        bg.addColorStop(1, '#c4302a');
      }
    } else {
      if (cb) {
        bg.addColorStop(0, '#fff2a6');
        bg.addColorStop(1, '#e09618');
      } else {
        bg.addColorStop(0, '#ffe394');
        bg.addColorStop(1, '#d97a1c');
      }
    }
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fill();

    ctx.lineWidth = 2.5;
    if (zero) {
      ctx.strokeStyle = cb ? '#5a2a04' : '#5a100c';
    } else {
      ctx.strokeStyle = '#5a2d08';
    }
    ctx.stroke();

    if (pulse > 0) {
      ctx.strokeStyle = cb
        ? 'rgba(255,232,140,' + (0.35 + 0.45 * pulse).toFixed(3) + ')'
        : 'rgba(255,190,170,' + (0.35 + 0.45 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 2;
      rr(ctx, x - 2, y - 2, w + 4, h + 4, (h + 4) / 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rr(ctx, x + 8, y + 2.5, w - 16, 3, 1.5);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, label, w - 14, 13, '900');
    if (zero) {
      strokeText(ctx, label, x + w / 2, y + h / 2 + 0.5, '#fffaf0', cb ? '#4a2004' : '#4a0c08', 3);
    } else {
      ctx.fillStyle = '#3b1c04';
      ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    }
    ctx.restore();
  };

  /** Weather tag hanging under the wave panel: icon, name and a bar for the time left. */
  Hud.prototype._drawWeather = function (ctx, game, t) {
    var w = game.weather, W = cfg().WEATHER, d = w && w.id && W ? W.TYPES[w.id] : null;
    if (!d || game.state === 'WON' || game.state === 'LOST') return;
    var r = rulesOf(game);
    var hasMuts = !!(r && Array.isArray(r.mutators) && r.mutators.length > 0);
    var on = w.state === 'ON', bw = hasMuts ? 180 : 188, bh = 30;
    var x = hasMuts ? L.wave.x + 12 : L.wave.x + 100, y = L.wave.y + L.wave.h - 3;
    ctx.save();
    if (!on) ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 9);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; rr(ctx, x + 1, y + 3, bw, bh, 11); ctx.fill();
    ctx.fillStyle = d.bad ? '#5c2f7d' : '#2f6d8f'; rr(ctx, x, y, bw, bh, 11); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#4a2810'; ctx.stroke();
    ctx.save(); ctx.translate(x + 21, y + 13); ctx.scale(0.9, 0.9); drawWeatherIcon(ctx, w.id, t); ctx.restore();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '900 14px ' + FONT;
    strokeText(ctx, on ? d.name : d.name + '...', x + 40, y + 12, '#ffffff', '#24140a', 3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(ctx, x + 40, y + 21, bw - 54, 4, 2); ctx.fill();
    if (on) { ctx.fillStyle = d.bad ? '#e2b8ff' : '#c6f3ff'; rr(ctx, x + 40, y + 21, Math.max(2, (bw - 54) * clamp(w.t / W.TIME, 0, 1)), 4, 2); ctx.fill(); }
    ctx.restore();
  };

  /** Challenge stages: a tag in the weather's place with the running mechanic (weather is off in these stages). */
  var STATUS_LOOK = { moon: ['#34397e', '#ffe9a0'], cold: ['#2f6d9f', '#d6f3ff'], poison: ['#566b14', '#d8f56a'], rush: ['#8a2f20', '#ffd36a'], sky: ['#3a7fb0', '#ffffff'], vents: ['#8a3418', '#ffc85a'], ash: ['#5c5466', '#f0eaf4'],
    eclipse: ['#3a2468', '#ffd45a'], gates: ['#4a2f7c', '#d9a8ff'], worms: ['#1f3f86', '#8fe6ff'] };
  Hud.prototype._drawStatus = function (ctx, game, t) {
    var s = BB.Challenges && game.hz && game.state !== 'WON' && game.state !== 'LOST' && game.state !== 'MENU' ? BB.Challenges.status(game) || (BB.Orbit && BB.Orbit.status(game)) : null;
    if (!s) return;
    var r = rulesOf(game), look = STATUS_LOOK[s.kind], bw = 200, bh = 32, i;
    var x = L.wave.x + (r && r.mutators && r.mutators.length ? 4 : 94), y = L.wave.y + L.wave.h - 3;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; rr(ctx, x + 1, y + 3, bw, bh, 11); ctx.fill();
    ctx.fillStyle = look[0]; rr(ctx, x, y, bw, bh, 11); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = s.alert ? (Math.sin(t * 8) > 0 ? '#ffd85a' : '#ff8a4a') : '#4a2810'; ctx.stroke();
    ctx.save(); ctx.translate(x + 20, y + 16); ctx.fillStyle = ctx.strokeStyle = look[1]; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath();
    if (s.kind === 'moon') { ctx.arc(0, 0, 9, 0.6, 5.2); ctx.quadraticCurveTo(-3, 0, 7.4, 5); ctx.fill(); }
    else if (s.kind === 'cold') { for (i = 0; i < 3; i++) { var a = i * Math.PI / 3; ctx.moveTo(-Math.cos(a) * 9, -Math.sin(a) * 9); ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); } ctx.stroke(); }
    else if (s.kind === 'poison') { ctx.moveTo(0, -10); ctx.quadraticCurveTo(9, 1, 6, 6); ctx.arc(0, 4, 6.5, 0.3, Math.PI - 0.3); ctx.quadraticCurveTo(-9, 1, 0, -10); ctx.fill(); }
    else if (s.kind === 'rush') { ctx.moveTo(-9, 6); ctx.lineTo(-10, -6); ctx.lineTo(-4, 0); ctx.lineTo(0, -8); ctx.lineTo(4, 0); ctx.lineTo(10, -6); ctx.lineTo(9, 6); ctx.closePath(); ctx.fill(); }
    else if (s.kind === 'eclipse') { ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#160c30'; ctx.beginPath(); ctx.arc(1.6, -1.6, 7.6, 0, Math.PI * 2); ctx.fill(); }
    else if (s.kind === 'gates') { ctx.moveTo(-7, 9); ctx.lineTo(-7, -2); ctx.arc(0, -2, 7, Math.PI, 0); ctx.lineTo(7, 9); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 2, 2.6, 0, Math.PI * 2); ctx.fill(); }
    else if (s.kind === 'worms') { for (i = 0; i < 24; i++) { var wa = i * 0.42; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(wa) * i * 0.42, Math.sin(wa) * i * 0.42); } ctx.stroke(); }
    else if (s.kind === 'vents') { ctx.moveTo(-7, 8); ctx.quadraticCurveTo(-10, -1, -2, -11); ctx.quadraticCurveTo(-1, -5, 3, -7); ctx.quadraticCurveTo(10, 0, 7, 8); ctx.closePath(); ctx.fill(); }
    else { ctx.ellipse(0, 3, 10, 5, 0, 0, Math.PI * 2); ctx.ellipse(1, -2, 6, 6, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    var text = s.label + (s.value ? ' ' + s.value : '');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; fitText(ctx, text, bw - 48, 14, '900');
    strokeText(ctx, text, x + 38, y + 13, '#ffffff', '#24140a', 3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(ctx, x + 38, y + 23, bw - 50, 4, 2); ctx.fill();
    ctx.fillStyle = look[1]; rr(ctx, x + 38, y + 23, Math.max(2, (bw - 50) * clamp(s.frac, 0, 1)), 4, 2); ctx.fill();
    ctx.restore();
  };

  /** Compact gold/amber mutator pill hanging under the right side of the HUD wave panel. */
  Hud.prototype._drawMutatorBadge = function (ctx, game) {
    if (game.state === 'WON' || game.state === 'LOST') return;
    var r = rulesOf(game);
    if (!r || !Array.isArray(r.mutators) || !r.mutators.length) return;
    var count = r.mutators.length;
    var bonus = num(r.mutatorBonus, 0);
    if (!(bonus > 0) && BB.PROG && Array.isArray(BB.PROG.MUTATORS)) {
      var list = BB.PROG.MUTATORS;
      for (var i = 0; i < r.mutators.length; i++) {
        for (var j = 0; j < list.length; j++) {
          if (list[j] && list[j].id === r.mutators[i] && typeof list[j].coinBonus === 'number') bonus += list[j].coinBonus;
        }
      }
    }
    var pct = Math.round(bonus * 100);
    var label = '\u26a1 ' + count + (count === 1 ? ' Mutator' : ' Mutators') + (pct > 0 ? ' (+' + pct + '%)' : '');
    ctx.save();
    fitText(ctx, label, 162, 12.5, '900');
    var pw = Math.min(182, Math.ceil(ctx.measureText(label).width) + 22);
    var ph = 24;
    var px = L.wave.x + L.wave.w - pw - 12;
    var py = L.wave.y + L.wave.h - 3;
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    rr(ctx, px + 1, py + 3, pw, ph, ph / 2);
    ctx.fill();
    var g = ctx.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, '#fff09a');
    g.addColorStop(0.55, '#ffc83d');
    g.addColorStop(1, '#d98c1c');
    ctx.fillStyle = g;
    rr(ctx, px, py, pw, ph, ph / 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#5a2d08';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    rr(ctx, px + 6, py + 2.5, Math.max(0, pw - 12), 3, 1.5);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3b1c04';
    ctx.fillText(label, px + pw / 2, py + ph / 2 + 0.5);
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
  /** Expeditions: the wave panel shows how far the goal is, not the waves. */
  var GOAL_LOOK = { crystal: ['#b8f4ff', '#3fb8dc', '#1f6f96', 'xp-crystal'], guardian: ['#ffd3e6', '#ff7fb4', '#b43a72', 'xp-guardian-open'], rift: ['#e2c4ff', '#9a5cf0', '#5526a0', 'relic-rift'],
    harvest: ['#ffe9a0', '#ffb52e', '#b86a10', 'xp-crop-ripe'], time: ['#ccf6f0', '#4cc0b8', '#1d7a78', 'relic-time'] };
  Hud.prototype._drawWaveGoal = function (ctx, game, t) {
    var W = L.wave, B = L.bar, s = BB.Expeditions.status(game), look = GOAL_LOOK[s.kind], frac = clamp(num(s.frac, 0), 0, 1), won = game.state === 'WON';
    this._drawPlank(ctx, W.x, W.y, W.w, W.h, 16);
    ctx.save();
    var cw = this._drawChip(ctx, this._chipText(game), W.x + 16, W.y + 15, 190, 'special');
    var text = won ? 'Goal reached!' : s.label + (s.value ? ' \u00b7 ' + s.value : '');
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    fitText(ctx, text, W.w - 50 - cw, 18, '900');
    strokeText(ctx, text, W.x + W.w - 20, W.y + 27, s.alert && !won && Math.sin(t * 8) > 0 ? '#ffb08a' : '#fff4d6', '#4a2810', 4);
    ctx.fillStyle = '#3a200c'; rr(ctx, B.x - 3, B.y - 3, B.w + 6, B.h + 6, (B.h + 6) / 2); ctx.fill();
    ctx.fillStyle = '#5a3a1e'; rr(ctx, B.x, B.y, B.w, B.h, B.h / 2); ctx.fill();
    if (won) frac = 1;
    var fw = Math.max(B.h, B.w * frac), g = ctx.createLinearGradient(0, B.y, 0, B.y + B.h);
    g.addColorStop(0, look[0]); g.addColorStop(0.5, look[1]); g.addColorStop(1, look[2]);
    ctx.fillStyle = g; rr(ctx, B.x, B.y, fw, B.h, B.h / 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; rr(ctx, B.x + 5, B.y + 3, Math.max(0, fw - 10), 4, 2); ctx.fill();
    var img = BB.Assets && BB.Assets.get ? BB.Assets.get(look[3]) : null;
    if (img && (img.naturalWidth || img.width)) { var ih = 36, iw = ih * img.width / img.height; ctx.drawImage(img, clamp(B.x + B.w * frac, B.x + 14, B.x + B.w - 14) - iw / 2, B.y + B.h / 2 - ih / 2 - 3, iw, ih); }
    ctx.restore();
  };

  /** The goal in words over the lawn for the first seconds of a stage that has one. Taps go through it. */
  var GOAL_TIME = 7;
  Hud.prototype._drawGoalCard = function (ctx, game, t) {
    var r = rulesOf(game), time = num(game.time, 0);
    if (!r || time >= GOAL_TIME || (game.state !== 'PLAYING' && game.state !== 'PAUSED')) return;
    var st = r.stageId && BB.Stages && BB.Stages.get(r.stageId);
    if (!st || !st.win) return;
    var a = Math.min(1, time * 4, (GOAL_TIME - time) * 1.6), w = 620, h = st.lose ? 148 : 112, x = 670 - w / 2, y = 530 + (1 - Math.min(1, time * 4)) * 18;
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(ctx, x + 2, y + 6, w, h, 20); ctx.fill();
    ctx.fillStyle = '#fff6dc'; rr(ctx, x, y, w, h, 20); ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#6e3f19'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, r.stageName, w - 60, 26, '900'); strokeText(ctx, r.stageName, x + w / 2, y + 30, '#ffd85a', '#4a2810', 5);
    ctx.fillStyle = '#2a6a1d'; fitText(ctx, 'Goal: ' + st.win, w - 48, 19, '900'); ctx.fillText('Goal: ' + st.win, x + w / 2, y + 72);
    if (st.lose) { ctx.fillStyle = '#a8321f'; fitText(ctx, 'You lose if: ' + st.lose, w - 48, 16, '800'); ctx.fillText('You lose if: ' + st.lose, x + w / 2, y + 108); }
    ctx.restore();
  };

  Hud.prototype._drawWaveSandbox = function (ctx, game, t) {
    var W = L.wave, B = L.bar;
    var time = num(game.time, num(game.stats && game.stats.time, 0));
    var foes = 0;
    if (Array.isArray(game.enemies)) {
      for (var i = 0; i < game.enemies.length; i++) {
        var e = game.enemies[i];
        if (e && !e.dead && e.state !== 'DYING') foes++;
      }
    }
    this._drawPlank(ctx, W.x, W.y, W.w, W.h, 16);
    ctx.save();
    this._drawChip(ctx, 'Garden Sandbox', W.x + 16, W.y + 15, 200, 'endless');
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = '900 16px ' + FONT;
    strokeText(ctx, 'Free Play', W.x + W.w - 20, W.y + 27, '#fff4d6', '#4a2810', 4);
    ctx.fillStyle = '#3a200c';
    rr(ctx, B.x - 3, B.y - 9, B.w + 6, B.h + 14, 12);
    ctx.fill();
    ctx.fillStyle = '#5a3a1e';
    rr(ctx, B.x, B.y - 6, B.w, B.h + 8, 10);
    ctx.fill();
    var cy = B.y + B.h / 2 - 2;
    drawGloomHead(ctx, B.x + 18, cy + Math.sin(t * 5) * 1.5, 11);
    ctx.textAlign = 'left';
    ctx.font = '900 18px ' + FONT;
    strokeText(ctx, foes > 0 ? foes + (foes === 1 ? ' foe active' : ' foes active') : 'Free Play', B.x + 38, cy + 1, '#fff4d6', '#2e1a08', 4);
    ctx.textAlign = 'right';
    ctx.font = '900 18px ' + FONT;
    var ts = fmtTime(time);
    strokeText(ctx, ts, B.x + B.w - 12, cy + 1, '#bff0ff', '#2e1a08', 4);
    var tw = ctx.measureText(ts).width;
    drawClock(ctx, B.x + B.w - 24 - tw, cy, 8);
    ctx.restore();
  };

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

  // The living bosses (stats.boss / e.boss): fighting ones first, then the final boss, then the one nearest the house. At most 2 bars.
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
      return da - db || (b.finalBoss ? 1 : 0) - (a.finalBoss ? 1 : 0) || num(a.x, 0) - num(b.x, 0);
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

  /** A boss is introduced on a dark ribbon across the lawn: portrait, name and title. The match goes on behind it. Returns whether it shows. */
  var BOSS_CARD_TIME = 3;
  Hud.prototype._drawBossCard = function (ctx, game, t) {
    var c = this.bossCard, at = c ? num(game.time, 0) - c.at : -1;
    if (!c || at < 0 || at > BOSS_CARD_TIME || (game.state !== 'PLAYING' && game.state !== 'PAUSED')) return false;
    var calm = !!mcall('setting', 'reducedMotion'), inn = clamp(at / 0.35, 0, 1), out = clamp((BOSS_CARD_TIME - at) / 0.4, 0, 1), a = Math.min(inn, out);
    var slide = calm ? 0 : (1 - inn) * (1 - inn) * 260 - (1 - out) * (1 - out) * 200;
    var y = 318, h = 156, x0 = 220, w = 900, cx = x0 + w / 2, page = null, two = c.types.length > 1 && c.types[1] !== c.types[0];
    ((BB.PROG || {}).BOSS_CODEX || []).forEach(function (p) { if (p.type === c.types[0]) page = p; });
    ctx.save();
    ctx.globalAlpha = a;
    var g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, 'rgba(30,12,40,0)'); g.addColorStop(0.14, 'rgba(40,14,48,0.9)'); g.addColorStop(0.86, 'rgba(40,14,48,0.9)'); g.addColorStop(1, 'rgba(30,12,40,0)');
    ctx.fillStyle = g; ctx.fillRect(x0, y, w, h);
    var e = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    e.addColorStop(0, 'rgba(255,200,70,0)'); e.addColorStop(0.5, '#ffd257'); e.addColorStop(1, 'rgba(255,200,70,0)');
    ctx.fillStyle = e; ctx.fillRect(x0, y, w, 4); ctx.fillRect(x0, y + h - 4, w, 4);
    var px = cx - 245 - slide, faces = two ? c.types.slice(0, 2) : [c.types[0]];
    ctx.fillStyle = 'rgba(255,196,80,0.28)'; ctx.beginPath(); ctx.arc(px, y + h / 2, 82, 0, Math.PI * 2); ctx.fill();
    faces.forEach(function (type, i) {
      var art = ENEMY_ART[type] || {}, img = getImg(art.body), crown = art.armor ? getImg(art.armor) : null, dx = faces.length > 1 ? (i ? 46 : -46) : 0;
      if (img) drawFit(ctx, img, px - 80 + dx, y - 14, 160, 168);
      if (crown && !art.held) drawFit(ctx, crown, px - 46 + dx, y - 34, 92, 62);
    });
    var name = two ? enemyName(c.types[0]) + ' and ' + enemyName(c.types[1]) : enemyName(c.types[0]) + (c.types.length > 1 ? ' \u00d7' + c.types.length : '');
    var tx = cx + 75 + slide, line = [page && !two ? page.title : '', c.line].filter(Boolean).join(' \u00b7 ');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 17px ' + FONT; ctx.fillStyle = '#ffb9a4'; ctx.fillText('A boss arrives', tx, y + 34);
    fitText(ctx, name, 470, 46, '900'); strokeText(ctx, name, tx, y + 76, '#ffe27a', '#2a0c1c', 7);
    if (line) { fitText(ctx, line, 470, 19, '800'); strokeText(ctx, line, tx, y + 118, '#fff1d0', '#2a0c1c', 4); }
    ctx.restore();
    return true;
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
    var crownImg = getImg('icon-boss') || getImg('armor-crown'), face = getImg((ENEMY_ART[e.type] || {}).body);
    if (face) { // the boss itself, head and shoulders
      ctx.save(); ctx.beginPath(); ctx.arc(ex, ey, 16, 0, Math.PI * 2); ctx.clip();
      drawFit(ctx, face, ex - 22, ey - 18, 44, 50);
      ctx.restore();
    } else if (crownImg) drawFit(ctx, crownImg, ex - 13, ey - 12, 26, 24);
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
    if (!dying && e.bossTotal > 1) sub = (e.finalBoss ? 'FINAL' : e.bossNo + '/' + e.bossTotal) + ' \u00b7 ' + (armor ? 'no slow' : sub);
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
    var text = final ? (rb && rb.boss ? 'The final boss approaches!' : 'Final swarm!') : this.warnBoss ? 'A boss is coming!' : 'A big swarm is coming!';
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
    if (!hit) {
      if (inRect(p.x, p.y, L.target)) {
        var tMode = (game && game.targetMode) || 'front';
        var tKey = 'target:' + tMode;
        if (tKey !== this.hoverKey) { this.hoverKey = tKey; this.hoverT = t; }
        if (t - this.hoverT >= 0.12) this._drawTargetTooltip(ctx, game, t);
        return;
      }
      if (Array.isArray(game.activeSynergies) && game.activeSynergies.length > 0 && inRect(p.x, p.y, L.synergy)) {
        var sKey = 'synergy:' + game.activeSynergies.join(',');
        if (sKey !== this.hoverKey) { this.hoverKey = sKey; this.hoverT = t; }
        if (t - this.hoverT >= 0.12) this._drawSynergyTooltip(ctx, game, t);
        return;
      }
      if (!game.selected && BB.util && typeof BB.util.cellAt === 'function' && typeof game.defenderAt === 'function') {
        var cell = BB.util.cellAt(p.x, p.y);
        var def = cell ? game.defenderAt(cell.row, cell.col) : null;
        if (def && !def.dead && def.state !== 'DYING') {
          var dKey = 'def:' + (def.id != null ? def.id : cell.row + ',' + cell.col);
          if (dKey !== this.hoverKey) { this.hoverKey = dKey; this.hoverT = t; }
          if (t - this.hoverT >= 0.25) this._drawSproutInspector(ctx, game, def, cell, t);
          return;
        }
      }
      this.hoverKey = null;
      return;
    }
    var key = hit.type + ':' + (hit.id != null ? hit.id : (hit.slot != null ? hit.slot : ''));
    if (key !== this.hoverKey) { this.hoverKey = key; this.hoverT = t; }
    if (t - this.hoverT < 0.16) return;
    var C = cfg();
    var title, body, extra = '', extraCol = '#1d6a8f', badge = '', hotkey = '';
    var anchorX = 0, y = 126, besideSuper = null;
    if (hit.type === 'belt') {
      var belt = Array.isArray(game.belt) ? game.belt : [];
      var bItem = belt[hit.slot];
      if (!bItem) { this.hoverKey = null; return; }
      var bId = beltItemId(bItem);
      var bDef = defStats(game, bId) || {};
      var bTier = tierOf(game, bId);
      var bPos = typeof bItem.pos === 'number' && isFinite(bItem.pos) ? bItem.pos : hit.slot;
      var colPlant = !!(game.rules && game.rules.columnPlant);
      title = bDef.name || bId;
      badge = bTier > 0 ? 'T' + bTier : '';
      hotkey = hit.slot >= 0 && hit.slot < 8 ? '[' + (hit.slot + 1) + ']' : '';
      extra = 'FREE \u00b7 Conveyor packet' + (colPlant ? ' \u00b7 Plants full 5-lane column!' : '');
      extraCol = '#23661a';
      body = bDef.blurb || ((C.DEFENDERS || {})[bId] || {}).blurb || '';
      var br = this._beltRect(bPos);
      anchorX = br.x + br.w / 2;
    } else if (hit.type === 'card') {
      var def = defStats(game, hit.id) || {};
      var idx = cardOrder(game).indexOf(hit.id);
      var card = (game.cards || {})[hit.id] || {};
      var cost = num(card.cost, num(def.cost, 0));
      var tier = tierOf(game, hit.id);
      var cdLeft = Math.max(0, num(card.cooldownLeft, 0));
      var dew = Math.floor(num(game.dew, 0));
      title = def.name || hit.id;
      badge = tier > 0 ? 'T' + tier : '';
      hotkey = idx >= 0 ? '[' + (idx === 9 ? '0' : (idx + 1)) + ']' : '';
      body = def.blurb || ((C.DEFENDERS || {})[hit.id] || {}).blurb || '';
      if (hit.id === 'lilyRaft') {
        body = 'Water-only mount \u00b7 carries ground sprouts';
      } else if (hit.id === 'planterPot') {
        body = 'Rooftop mount \u00b7 carries ground sprouts on roof tiles';
      } else if (hit.id === 'reedLancer') {
        body = 'Amphibious (+20% on water)' + (body && body.toLowerCase().indexOf('amphibious') < 0 ? ' \u00b7 ' + body : '');
      }
      if (cdLeft > 0) {
        extra = 'Ready in ' + cdLeft.toFixed(1) + 's';
        extraCol = '#b53924';
      } else if (dew < cost) {
        extra = 'Need ' + (cost - dew) + ' more dew';
        extraCol = '#b53924';
      } else {
        extra = cost + ' dew  \u00b7  ' + num(def.cooldown, 0) + 's regrow';
        extraCol = '#1d6a8f';
      }
      var r = this._cardRect(idx < 0 ? 0 : idx);
      anchorX = r.x + r.w / 2;
    } else if (hit.type === 'shovel') {
      title = 'Dig up';
      hotkey = '[S]';
      body = 'Remove a sprout and get ' + Math.round(num(C.SHOVEL_REFUND, 0.5) * 100) + '% of its dew back.';
      anchorX = L.shovel.x + L.shovel.w / 2;
    } else if (hit.type === 'super') {
      var charge = Math.max(0, Math.floor(num(game.superCharge, 0)));
      var need = Math.max(1, Math.floor(num(game.superNeed, 1)));
      var isReady = (game.superReady && game.superReady()) || charge >= need;
      title = 'Super Bloom';
      hotkey = '[Q]';
      extra = isReady ? 'READY \u2014 click a sprout!' : charge + '/' + need + ' pops';
      extraCol = isReady ? '#23661a' : '#1d6a8f';
      body = 'Supercharge one sprout: rapid fire, a dew shower, or a double shell.';
      besideSuper = L.super;
    } else if (hit.type === 'tool') {
      var TT = C.TOOLS[hit.id], SP = game.sp, left = C.STARS.perCharge - SP.dust;
      title = TT.name;
      hotkey = '[' + TT.key + ']';
      extra = SP.charges > 0 ? SP.charges + (SP.charges === 1 ? ' charge' : ' charges') + ' ready, shared by all tools' : rulesOf(game).stars ? 'Catch ' + left + (left === 1 ? ' star' : ' stars') + ' for a charge' : 'Used up for this match';
      extraCol = SP.charges > 0 ? '#23661a' : '#b53924';
      body = TT.blurb;
      besideSuper = { x: L.tools.x, y: L.tools.y + SP.tools.indexOf(hit.id) * L.tools.gap, r: L.tools.r };
    } else if (hit.type === 'speed') {
      var spd = 1;
      try { spd = BB.app && BB.app.getSpeed ? BB.app.getSpeed() : 1; } catch (e) { spd = 1; }
      title = 'Speed: ' + spd + 'x';
      hotkey = '[X]';
      body = 'Speed: ' + spd + 'x [X] \u00b7 cycles 1x / 2x / 3x';
      anchorX = L.speed.x + L.speed.w / 2;
    } else if (hit.type === 'pause') {
      title = 'Pause';
      hotkey = '[Esc]';
      body = 'Take a breather.';
      anchorX = L.pause.x + L.pause.w / 2;
    } else if (hit.type === 'fullscreen') {
      var fs = !!(BB.app && BB.app.isFullscreen && BB.app.isFullscreen());
      title = 'Fullscreen';
      hotkey = '[F]';
      body = fs ? 'Exit fullscreen mode.' : 'Expand the garden to fullscreen.';
      anchorX = L.fullscreen.x + L.fullscreen.w / 2;
    } else {
      var m = !!(BB.Audio && BB.Audio.isMuted && BB.Audio.isMuted());
      title = 'Sound';
      hotkey = '[M]';
      body = m ? 'Sound is off. Click to turn it on.' : 'Sound is on. Click to mute.';
      anchorX = L.mute.x + L.mute.w / 2;
    }
    var a = clamp((t - this.hoverT - 0.16) / 0.12, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 16px ' + FONT;
    var wTitle = ctx.measureText(title).width;
    var wBadge = 0;
    if (badge) {
      ctx.font = '900 11px ' + FONT;
      wBadge = ctx.measureText(badge).width + 18;
    }
    var wKey = 0;
    if (hotkey) {
      ctx.font = '900 12px ' + FONT;
      wKey = ctx.measureText(hotkey).width + 14;
    }
    var wHead = wTitle + wBadge + wKey + (wBadge ? 6 : 0) + (wKey ? 8 : 0);
    ctx.font = '700 13px ' + FONT;
    var w2 = ctx.measureText(body).width;
    ctx.font = '800 13px ' + FONT;
    var w3 = extra ? ctx.measureText(extra).width : 0;
    var w = clamp(Math.max(wHead, w2, w3) + 28, 140, 440);
    var h = extra ? 76 : 58;
    var x;
    if (besideSuper) {
      x = clamp(besideSuper.x + besideSuper.r + 14, 8, 1272 - w);
      y = clamp(besideSuper.y - h / 2, 8, 712 - h);
    } else {
      x = clamp(anchorX - w / 2, 8, 1272 - w);
      y = clamp(y, 8, 712 - h);
    }
    // shadow + wooden-parchment card
    ctx.fillStyle = 'rgba(20,10,4,0.38)';
    rr(ctx, x + 2, y + 4, w, h, 12);
    ctx.fill();
    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, '#fff9e6');
    bg.addColorStop(1, '#f3dca8');
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5a3214';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    rr(ctx, x + 2.5, y + 2.5, w - 5, h - 5, 9.5);
    ctx.stroke();
    // pointer arrow
    if (besideSuper) {
      var ay = clamp(besideSuper.y, y + 16, y + h - 16);
      ctx.fillStyle = '#faf0cf';
      ctx.beginPath();
      ctx.moveTo(x + 1.5, ay - 7);
      ctx.lineTo(x - 8, ay);
      ctx.lineTo(x + 1.5, ay + 7);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#5a3214';
      ctx.beginPath();
      ctx.moveTo(x, ay - 7);
      ctx.lineTo(x - 8, ay);
      ctx.lineTo(x, ay + 7);
      ctx.stroke();
    } else {
      var ax = clamp(anchorX, x + 16, x + w - 16);
      ctx.fillStyle = '#fff9e6';
      ctx.beginPath();
      ctx.moveTo(ax - 7, y + 1.5);
      ctx.lineTo(ax, y - 8);
      ctx.lineTo(ax + 7, y + 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#5a3214';
      ctx.beginPath();
      ctx.moveTo(ax - 7, y);
      ctx.lineTo(ax, y - 8);
      ctx.lineTo(ax + 7, y);
      ctx.stroke();
    }
    // header: name + optional tier badge + right-aligned hotkey
    var tx = x + 14;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 16px ' + FONT;
    ctx.fillStyle = '#3b2412';
    ctx.fillText(title, tx, y + 10);
    if (badge) {
      var bx = tx + wTitle + 8, by = y + 10, bw0 = wBadge - 4, bh0 = 18;
      ctx.fillStyle = '#ffd85a';
      rr(ctx, bx, by, bw0, bh0, 9);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#9a6412';
      ctx.stroke();
      ctx.font = '900 11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a2810';
      ctx.fillText(badge, bx + bw0 / 2, by + bh0 / 2 + 0.5);
    }
    if (hotkey) {
      ctx.font = '900 12px ' + FONT;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#7a4a1f';
      ctx.fillText(hotkey, x + w - 14, y + 12);
    }
    // status / blurb lines
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    if (extra) {
      ctx.fillStyle = extraCol;
      ctx.font = '800 13px ' + FONT;
      ctx.fillText(extra, x + 14, y + 32);
      ctx.font = '700 13px ' + FONT;
      ctx.fillStyle = '#5a3d22';
      fitText(ctx, body, w - 28, 13, '700');
      ctx.fillText(body, x + 14, y + 52);
    } else {
      ctx.font = '700 13px ' + FONT;
      ctx.fillStyle = '#5a3d22';
      fitText(ctx, body, w - 28, 13, '700');
      ctx.fillText(body, x + 14, y + 33);
    }
    ctx.restore();
  };

  /** Wooden-parchment tooltip beside the targeting mode pill. */
  Hud.prototype._drawTargetTooltip = function (ctx, game, t) {
    var mode = (game && game.targetMode) || 'front';
    var info = targetModeInfo(mode);
    var title = 'Target: ' + info.label + ' [T]';
    var desc = info.desc || '';
    var hint = 'Press [T] to cycle Front / Strong / Boss';
    var a = clamp((t - this.hoverT - 0.12) / 0.12, 0, 1);

    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 15px ' + FONT;
    var wTitle = ctx.measureText(title).width;
    ctx.font = '700 13px ' + FONT;
    var wDesc = desc ? ctx.measureText(desc).width : 0;
    ctx.font = '800 12.5px ' + FONT;
    var wHint = ctx.measureText(hint).width;
    var w = clamp(Math.max(wTitle, wDesc, wHint) + 28, 220, 360);
    var h = desc ? 74 : 56;
    var T = L.target;
    var x = clamp(T.x + T.w + 14, 8, 1272 - w);
    var y = clamp(T.y + T.h / 2 - h / 2, 124, 712 - h);

    ctx.fillStyle = 'rgba(20,10,4,0.38)';
    rr(ctx, x + 2, y + 4, w, h, 12);
    ctx.fill();
    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, '#fff9e6');
    bg.addColorStop(1, '#f3dca8');
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5a3214';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    rr(ctx, x + 2.5, y + 2.5, w - 5, h - 5, 9.5);
    ctx.stroke();

    var ay = clamp(T.y + T.h / 2, y + 16, y + h - 16);
    ctx.fillStyle = '#faf0cf';
    ctx.beginPath();
    ctx.moveTo(x + 1.5, ay - 7);
    ctx.lineTo(x - 8, ay);
    ctx.lineTo(x + 1.5, ay + 7);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5a3214';
    ctx.beginPath();
    ctx.moveTo(x, ay - 7);
    ctx.lineTo(x - 8, ay);
    ctx.lineTo(x, ay + 7);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 15px ' + FONT;
    ctx.fillStyle = '#3b2412';
    ctx.fillText(title, x + 14, y + 10);
    if (desc) {
      ctx.font = '700 13px ' + FONT;
      ctx.fillStyle = '#5a3d22';
      fitText(ctx, desc, w - 28, 13, '700');
      ctx.fillText(desc, x + 14, y + 31);
      ctx.font = '800 12.5px ' + FONT;
      ctx.fillStyle = '#7a4a1f';
      fitText(ctx, hint, w - 28, 12.5, '800');
      ctx.fillText(hint, x + 14, y + 50);
    } else {
      ctx.font = '800 12.5px ' + FONT;
      ctx.fillStyle = '#7a4a1f';
      fitText(ctx, hint, w - 28, 12.5, '800');
      ctx.fillText(hint, x + 14, y + 31);
    }
    ctx.restore();
  };

  /** Wooden-parchment tooltip beside the active synergy pill listing each active combo. */
  Hud.prototype._drawSynergyTooltip = function (ctx, game, t) {
    var active = Array.isArray(game.activeSynergies) ? game.activeSynergies : [];
    if (!active.length) return;
    var defs = (BB.PROG && Array.isArray(BB.PROG.SYNERGIES)) ? BB.PROG.SYNERGIES : (mcall('synergies') || []);
    var byId = {};
    for (var i = 0; i < defs.length; i++) if (defs[i] && defs[i].id) byId[defs[i].id] = defs[i];

    var items = [];
    for (var j = 0; j < active.length; j++) {
      var entry = active[j];
      var id = typeof entry === 'string' ? entry : (entry && entry.id);
      var metaSyn = (id && byId[id]) || (typeof entry === 'object' ? entry : null);
      if (!metaSyn && !id) continue;
      items.push({
        name: (metaSyn && metaSyn.name) || id || 'Synergy',
        desc: (metaSyn && metaSyn.desc) || ''
      });
    }
    if (!items.length) return;

    var cb = !!mcall('setting', 'colorblind');
    var a = clamp((t - this.hoverT - 0.12) / 0.12, 0, 1);
    var w = 316, padX = 14, maxTextW = w - padX * 2;

    function wrapLines(text) {
      if (!text) return [];
      var words = String(text).split(/\s+/), lines = [], cur = '';
      for (var wi = 0; wi < words.length; wi++) {
        var next = cur ? cur + ' ' + words[wi] : words[wi];
        if (cur && ctx.measureText(next).width > maxTextW) { lines.push(cur); cur = words[wi]; }
        else cur = next;
      }
      if (cur) lines.push(cur);
      return lines;
    }

    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '700 12.5px ' + FONT;
    var totalH = 34;
    for (var k = 0; k < items.length; k++) {
      items[k].lines = wrapLines(items[k].desc);
      totalH += 18 + items[k].lines.length * 15 + (k < items.length - 1 ? 8 : 0);
    }
    var h = totalH + 10;
    var S = L.synergy;
    var x = clamp(S.x + S.w + 14, 8, 1272 - w);
    var y = clamp(S.y + S.h / 2 - h / 2, 124, 712 - h);

    // shadow + wooden-parchment card
    ctx.fillStyle = 'rgba(20,10,4,0.38)';
    rr(ctx, x + 2, y + 4, w, h, 12);
    ctx.fill();
    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, '#fff9e6');
    bg.addColorStop(1, '#f3dca8');
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5a3214';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    rr(ctx, x + 2.5, y + 2.5, w - 5, h - 5, 9.5);
    ctx.stroke();

    // left pointer arrow toward the synergy pill
    var ay = clamp(S.y + S.h / 2, y + 16, y + h - 16);
    ctx.fillStyle = '#faf0cf';
    ctx.beginPath();
    ctx.moveTo(x + 1.5, ay - 7);
    ctx.lineTo(x - 8, ay);
    ctx.lineTo(x + 1.5, ay + 7);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5a3214';
    ctx.beginPath();
    ctx.moveTo(x, ay - 7);
    ctx.lineTo(x - 8, ay);
    ctx.lineTo(x, ay + 7);
    ctx.stroke();

    // header
    var tx = x + padX, cy = y + 10;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 15px ' + FONT;
    ctx.fillStyle = '#3b2412';
    ctx.fillText('\u2728 Active Synergies', tx, cy);
    cy += 24;

    for (var m = 0; m < items.length; m++) {
      var it = items[m];
      ctx.font = '900 13.5px ' + FONT;
      ctx.fillStyle = cb ? '#6e3f19' : '#185a70';
      fitText(ctx, it.name, maxTextW, 13.5, '900');
      ctx.fillText(it.name, tx, cy);
      cy += 17;
      ctx.font = '700 12.5px ' + FONT;
      ctx.fillStyle = '#5a3d22';
      for (var li = 0; li < it.lines.length; li++) {
        ctx.fillText(it.lines[li], tx, cy);
        cy += 15;
      }
      cy += 8;
    }
    ctx.restore();
  };

  /** Compact wooden-parchment inspector card for a planted sprout hovered on the lawn. */
  Hud.prototype._drawSproutInspector = function (ctx, game, def, cell, t) {
    var C = cfg();
    var type = def.type || def.id || '';
    var st = defStats(game, type) || {};
    var name = st.name || defName(type) || type;
    var tier = tierOf(game, type);
    var badge = tier > 0 ? 'T' + tier : '';
    var maxHp = Math.max(1, num(def.maxHp, num(st.hp, 1)));
    var hp = clamp(Math.ceil(num(def.hp, maxHp)), 0, maxHp);
    var isGroundTrap = maxHp >= 9999;

    var buffs = [];
    if (num(def.superT, 0) > 0) buffs.push({ text: 'Super!', bg: '#ffe26a', fg: '#5a2d08', bd: '#b9781b' });
    if (def.boosted) buffs.push({ text: 'Boosted', bg: '#c8f0ff', fg: '#124a66', bd: '#4fa8d8' });
    if (def.waterBoosted) buffs.push({ text: 'Water +20%', bg: '#bff5ee', fg: '#0d4f52', bd: '#2aa89e' });

    var dmg = Math.floor(num(def.totalDamage, 0));
    var dew = Math.floor(num(def.totalDew, 0));
    var telParts = [];
    if (dmg > 0) telParts.push('Dmg: ' + fmtInt(dmg));
    if (dew > 0) telParts.push('Dew: +' + fmtInt(dew));
    var tel = telParts.join('  \u00b7  ');

    var a = clamp((t - this.hoverT - 0.25) / 0.12, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;

    ctx.font = '900 15px ' + FONT;
    var wTitle = ctx.measureText(name).width;
    var wBadge = 0;
    if (badge) {
      ctx.font = '900 11px ' + FONT;
      wBadge = ctx.measureText(badge).width + 16;
    }
    var wHead = wTitle + (wBadge ? wBadge + 8 : 0);
    ctx.font = '800 12px ' + FONT;
    var wTel = tel ? ctx.measureText(tel).width : 0;
    var wBuffs = 0;
    if (buffs.length) {
      ctx.font = '900 11px ' + FONT;
      for (var bi = 0; bi < buffs.length; bi++) {
        wBuffs += Math.ceil(ctx.measureText(buffs[bi].text).width) + 14 + (bi > 0 ? 6 : 0);
      }
    }
    var w = clamp(Math.max(wHead, wTel, wBuffs, 152) + 26, 176, 280);
    var h = 56 + (buffs.length ? 22 : 0) + (tel ? 18 : 0);

    var tileX = num(C.LAWN_X, 220) + cell.col * num(C.TILE_W, 100);
    var tileY = num(C.LAWN_Y, 130) + cell.row * num(C.TILE_H, 114);
    var tileW = num(C.TILE_W, 100), tileH = num(C.TILE_H, 114);
    var x = tileX + tileW + 10;
    if (x + w > 1272) x = tileX - w - 10;
    x = clamp(x, 8, 1272 - w);
    var y = clamp(tileY + (tileH - h) / 2, 124, 712 - h);

    // shadow + card
    ctx.fillStyle = 'rgba(20,10,4,0.38)';
    rr(ctx, x + 2, y + 4, w, h, 12);
    ctx.fill();
    var bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, '#fff9e6');
    bg.addColorStop(1, '#f3dca8');
    ctx.fillStyle = bg;
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5a3214';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    rr(ctx, x + 2.5, y + 2.5, w - 5, h - 5, 9.5);
    ctx.stroke();

    // header
    var tx = x + 13;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 15px ' + FONT;
    ctx.fillStyle = '#3b2412';
    ctx.fillText(name, tx, y + 9);
    if (badge) {
      var bx = tx + wTitle + 7, by = y + 9, bw0 = wBadge - 4, bh0 = 17;
      ctx.fillStyle = '#ffd85a';
      rr(ctx, bx, by, bw0, bh0, 8.5);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#9a6412';
      ctx.stroke();
      ctx.font = '900 11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a2810';
      ctx.fillText(badge, bx + bw0 / 2, by + bh0 / 2 + 0.5);
    }

    // HP bar or Ground trap label
    var cy = y + 32;
    if (isGroundTrap) {
      ctx.font = '800 12.5px ' + FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#4a6e2a';
      ctx.fillText('Ground trap', tx, cy);
      cy += 20;
    } else {
      var frac = clamp(hp / maxHp, 0, 1);
      var barW = w - 26, barH = 14;
      ctx.fillStyle = '#4a2810';
      rr(ctx, tx, cy, barW, barH, 7);
      ctx.fill();
      if (frac > 0) {
        var fillW = Math.max(barH, barW * frac);
        ctx.fillStyle = frac > 0.55 ? '#6cc24a' : frac > 0.25 ? '#f0b830' : '#e3573f';
        rr(ctx, tx + 1.5, cy + 1.5, Math.max(0, fillW - 3), barH - 3, 5.5);
        ctx.fill();
      }
      ctx.font = '900 10.5px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      strokeText(ctx, fmtInt(hp) + ' / ' + fmtInt(maxHp), tx + barW / 2, cy + barH / 2 + 0.5, '#ffffff', 'rgba(42,20,8,0.85)', 3);
      cy += 20;
    }

    // buff pills
    if (buffs.length) {
      var px = tx;
      ctx.font = '900 11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var i = 0; i < buffs.length; i++) {
        var bf = buffs[i];
        var pw = Math.ceil(ctx.measureText(bf.text).width) + 14, ph = 16;
        ctx.fillStyle = bf.bg;
        rr(ctx, px, cy, pw, ph, 8);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = bf.bd;
        ctx.stroke();
        ctx.fillStyle = bf.fg;
        ctx.fillText(bf.text, px + pw / 2, cy + ph / 2 + 0.5);
        px += pw + 6;
      }
      cy += 22;
    }

    // telemetry
    if (tel) {
      ctx.font = '800 12px ' + FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#6e3f19';
      ctx.fillText(tel, tx, cy);
    }

    ctx.restore();
  };

  // Helpers shared with js/hud-menu.js (the DOM overlay half of the HUD).
  BB._hudKit = {
    BEST_KEY: BEST_KEY,
    DEF_COLORS: DEF_COLORS,
    ENEMY_ART: ENEMY_ART,
    ENEMY_BLURBS: ENEMY_BLURBS,
    FONT: FONT,
    ICON_MUTED: ICON_MUTED,
    ICON_SOUND: ICON_SOUND,
    assetSrc: assetSrc,
    cardOrder: cardOrder,
    cfg: cfg,
    clamp: clamp,
    defName: defName,
    drawFit: drawFit,
    enemyName: enemyName,
    esc: esc,
    fmtInt: fmtInt,
    fmtTime: fmtTime,
    getImg: getImg,
    isConveyor: isConveyor,
    isEndless: isEndless,
    isSandbox: isSandbox,
    mcall: mcall,
    meta: meta,
    num: num,
    rr: rr,
    rulesOf: rulesOf,
    sfx: sfx
  };

  Hud.LAYOUT = L;
  BB.Hud = Hud;
})();
