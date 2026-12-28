/* Bloom Brigade: HUD DOM overlay (menu hub, pause, results, settings / almanac dialogs, share card).
 *
 * Adds methods to BB.Hud (js/hud.js must load first). Everything a screen shows comes from BB.Meta and the game;
 * helpers shared with the canvas half come from BB._hudKit. See js/hud.js for the public Hud API.
 */
(function () {
  'use strict';
  var BB = window.BB;
  var Hud = BB.Hud, K = BB._hudKit;
  if (!Hud || !K) { if (window.console) console.error('[hud-menu] load js/hud.js first'); return; }
  var BEST_KEY = K.BEST_KEY;
  var DEF_COLORS = K.DEF_COLORS;
  var ENEMY_ART = K.ENEMY_ART;
  var ENEMY_BLURBS = K.ENEMY_BLURBS;
  var FONT = K.FONT;
  var ICON_MUTED = K.ICON_MUTED;
  var ICON_SOUND = K.ICON_SOUND;
  var assetSrc = K.assetSrc;
  var cardOrder = K.cardOrder;
  var cfg = K.cfg;
  var clamp = K.clamp;
  var defName = K.defName;
  var drawFit = K.drawFit;
  var enemyName = K.enemyName;
  var esc = K.esc;
  var fmtInt = K.fmtInt;
  var fmtTime = K.fmtTime;
  var getImg = K.getImg;
  var isEndless = K.isEndless;
  var isSandbox = K.isSandbox || function (g) { var r = rulesOf(g); return !!(r && (r.mode === 'sandbox' || r.sandbox)); };
  var SB_SPAWN_LABELS = {
    gloomling: '+ Gloomling',
    potted: '+ Pot-Helm',
    hopper: '+ Hopper',
    shielded: '+ Shield',
    monarch: '+ Monarch'
  };
  var mcall = K.mcall;
  var meta = K.meta;
  var num = K.num;
  var rr = K.rr;
  var rulesOf = K.rulesOf;
  var sfx = K.sfx;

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
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5.5" r="3" fill="currentColor"/><circle cx="6" cy="12" r="3" fill="currentColor"/><circle cx="18" cy="18.5" r="3" fill="currentColor"/><path d="M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9" stroke="currentColor" stroke-width="2.2"/></svg>',
    expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5L23 21H1z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v5.5M12 17.6v.6" stroke="#fff6dc" stroke-width="2.6" stroke-linecap="round"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v4a6 6 0 0 1-12 0V4z" fill="currentColor"/><path d="M6 6H3.5a2 2 0 0 0 0 4H6M18 6h2.5a2 2 0 0 1 0 4H18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M12 14v4M8 20h8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>'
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
      imgTag(art.body, '', 'foe', enemyName(id)) + (art.armor ? imgTag(art.armor, 'f-armor' + (art.held ? ' is-held' : ''), 'hide') : '') + '</span>';
  }
  function onImgError() {
    var fb = this.getAttribute('data-fb') || '';
    var p = this.parentNode;
    this.style.display = 'none';
    if (fb !== 'hide' && p && p.classList) p.classList.add('missing');
  }
  /** A sprout in mastery looks, painted by paintLooks once it is in the page. */
  function lookIco(id, skin, fx, cls, title) {
    return '<canvas class="look-cv' + (cls ? ' ' + cls : '') + '" width="260" height="280" data-look="' + esc(id) + '" data-skin="' + esc(skin || '') + '" data-fx="' + esc(fx || '') + '"' +
      (title ? ' role="img" aria-label="' + esc(title) + '"' : ' aria-hidden="true"') + '></canvas>';
  }
  function paintLooks(root) {
    var L = BB.Looks, list = root.querySelectorAll('canvas[data-look]');
    for (var i = 0; i < list.length; i++) {
      var cv = list[i], key = 'def-' + cv.getAttribute('data-look'), skin = cv.getAttribute('data-skin'), img = K.getImg(key), g = cv.getContext && cv.getContext('2d');
      if (!img || !g || !L) continue;
      var pic = L.dress(img, key, skin), w = img.naturalWidth, h = img.naturalHeight, k = Math.min(92 / w, 104 / h, 1);
      g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 130, 140);
      if (skin === 'gilded') L.ring(g, 65, 124, 0.4, 1);
      g.drawImage(pic, 65 - w * k / 2, 126 - h * k, w * k, h * k);
      L.fx(g, cv.getAttribute('data-fx'), 65, 122, 2.35, 0.2, 1);
    }
  }
  function wireImgs(root) {
    if (!root || !root.querySelectorAll) return;
    paintLooks(root);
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
      case 'damage': return (a >= 300 ? 'Blast ' : 'Damage ') + fmtInt(a) + ' \u2192 ' + fmtInt(b);
      case 'radiusTilesX': return 'Blast width ' + Math.round(a * 2) + ' \u2192 ' + Math.round(b * 2) + ' tiles';
      case 'cooldown': return 'Regrows in ' + s(a) + ' \u2192 ' + s(b);
      case 'slowMult': return 'Foes slowed to ' + Math.round(a * 100) + '% \u2192 ' + Math.round(b * 100) + '%';
      case 'slowDuration': return 'Chill lasts ' + s(a) + ' \u2192 ' + s(b);
      case 'burstCount': return 'Seeds per volley ' + a + ' \u2192 ' + b;
      case 'forkDamage': return 'Forks hit for ' + a + ' \u2192 ' + b;
      case 'healAmount': return 'Heals ' + a + ' \u2192 ' + b + ' HP';
      case 'healEvery': return 'Heals every ' + s(a) + ' \u2192 ' + s(b);
      case 'copyDamage': return 'Copies hit for ' + Math.round(a * 100) + '% \u2192 ' + Math.round(b * 100) + '%';
      case 'strikeDamage': return 'Spikes hit for ' + a + ' \u2192 ' + b;
      case 'strikeEvery': return 'Spikes every ' + s(a) + ' \u2192 ' + s(b);
      case 'satDamage': return 'Starbeam ' + a + ' \u2192 ' + b;
      case 'satEvery': return 'Fires every ' + s(a) + ' \u2192 ' + s(b);
      case 'novaDamage': return 'Burst ' + a + ' \u2192 ' + b;
      case 'novaEvery': return 'Charges in ' + s(a) + ' \u2192 ' + s(b);
      case 'lanceDamage': return 'Beam ' + a + ' \u2192 ' + b;
      case 'lanceEvery': return 'Fires every ' + s(a) + ' \u2192 ' + s(b);
      case 'armorMult': return 'Damage to armor \u00d7' + a + ' \u2192 \u00d7' + b;
      case 'splash': return 'Splash ' + a.damage + ' \u2192 ' + b.damage;
      case 'bake': return 'Eruptions heal ' + Math.round(a * 100) + '% \u2192 ' + Math.round(b * 100) + '%';
      case 'gustEvery': return 'Blows every ' + s(a) + ' \u2192 ' + s(b);
      case 'gustReach': return 'Reaches ' + a + ' \u2192 ' + b + ' tiles';
      case 'gustPush': return 'Pushes back ' + a + ' \u2192 ' + b + ' tiles';
      case 'rebirth': return 'Regrows after ' + s(a.time) + ' \u2192 ' + s(b.time);
      case 'growValues': return 'Dew per drop up to ' + a[a.length - 1] + ' \u2192 ' + b[b.length - 1];
      default: return null;
    }
  }
  // Every number a player may want to compare for one sprout. Read from the real match rules, so it always matches play.
  function sproutStats(id, tier) {
    var up = {}; up[id] = tier;
    var s = BB.Stages.buildRules('endless', { upgrades: up, unlockedSprouts: [id] }).defenders[id];
    var rows = [];
    function r1(v) { return String(Math.round(v * 10) / 10); }
    function r2(v) { return String(Math.round(v * 100) / 100); }
    function add(label, v, text, lowIsGood) { rows.push({ label: label, v: v, text: text, low: !!lowIsGood }); }
    if (s.hp < 9999) add('Health', s.hp, fmtInt(s.hp));
    if (s.fireInterval) {
      var seeds = s.burstCount || 1, dps = s.damage * seeds / s.fireInterval;
      add('Damage per second', dps, r1(dps));
      add('Damage per seed', s.damage, fmtInt(s.damage));
      add('Seeds per volley', seeds, String(seeds));
      add('Fires every', s.fireInterval, r2(s.fireInterval) + 's', true);
    }
    if (id === 'frostThistle') {
      add('Chilled Gloomlings move at', s.slowMult, Math.round(s.slowMult * 100) + '% speed', true);
      add('Chill lasts', s.slowDuration, r1(s.slowDuration) + 's');
    }
    if (s.forkDamage) add('Damage per fork', s.forkDamage, String(s.forkDamage));
    if (s.healAmount) add('Healing per second', s.healAmount / s.healEvery, r1(s.healAmount / s.healEvery) + ' HP');
    if (s.copyDamage) add('Copied seeds hit for', s.copyDamage, Math.round(s.copyDamage * 100) + '%');
    if (s.armorMult) add('Damage to armor', s.armorMult, '\u00d7' + s.armorMult);
    if (s.satEvery) {
      add('Starbeam damage', s.satDamage, String(s.satDamage));
      add('Fires every', s.satEvery, r1(s.satEvery) + 's', true);
    }
    if (s.novaEvery) {
      add('Burst damage', s.novaDamage, String(s.novaDamage));
      add('Charges in', s.novaEvery, r1(s.novaEvery) + 's', true);
    }
    if (s.lanceEvery) {
      add('Beam damage', s.lanceDamage, String(s.lanceDamage));
      add('Fires every', s.lanceEvery, r1(s.lanceEvery) + 's', true);
    }
    if (s.splash) add('Splash damage', s.splash.damage, String(s.splash.damage));
    if (s.bake) add('Health an eruption gives back', s.bake, Math.round(s.bake * 100) + '%');
    if (s.gustEvery) {
      add('Blows every', s.gustEvery, r1(s.gustEvery) + 's', true);
      add('Reach', s.gustReach, s.gustReach + ' tiles');
      add('Pushes them back', s.gustPush, r1(s.gustPush) + ' tiles');
    }
    if (s.rebirth) {
      add('Blast when it falls', s.rebirth.damage, String(s.rebirth.damage));
      add('Regrows after', s.rebirth.time, s.rebirth.time + 's', true);
    }
    if (s.strikeDamage) {
      add('Spike damage per second', s.strikeDamage / s.strikeEvery, r1(s.strikeDamage / s.strikeEvery));
      add('Reach', s.strikeReach, s.strikeReach + ' tiles');
    }
    if (s.produceInterval) {
      var drop = s.growValues ? s.growValues[s.growValues.length - 1] : s.produceValue, grown = s.growValues ? ' (grown)' : '';
      add('Dew per minute' + grown, drop * 60 / s.produceInterval, fmtInt(Math.round(drop * 60 / s.produceInterval)));
      add('Dew per drop' + grown, drop, String(drop));
      add('Drops every', s.produceInterval, r1(s.produceInterval) + 's', true);
    }
    if (s.fuse) {
      add('Blast damage', s.damage, fmtInt(s.damage));
      add('Blast width', s.radiusTilesX, Math.round(s.radiusTilesX * 2) + ' tiles');
    }
    if (s.lightRadius) {
      var side = s.lightRadius * 2 + 1;
      if (s.boostFireMult) add('Neighbours\u2019 firing wait', s.boostFireMult, '\u2212' + Math.round((1 - s.boostFireMult) * 100) + '%', true);
      add('Lights up', side, side + '\u00d7' + side + ' tiles');
    }
    if (s.tickDamage) {
      add('Thorn damage per second', s.tickDamage / s.tickInterval, r1(s.tickDamage / s.tickInterval));
      add('Slows Gloomlings', s.slows ? 1 : 0, s.slows ? 'Yes' : 'No');
    }
    add('Regrows in', s.cooldown, r1(s.cooldown) + 's', true);
    add('Dew cost', s.cost, String(s.cost), true);
    return rows;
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

    function icon(key, armorKey, held) {
      return '<span class="r-icon"><img alt="" src="' + esc(assetSrc(key)) + '">' +
        (armorKey ? '<img class="r-armor' + (held ? ' is-held' : '') + '" alt="" src="' + esc(assetSrc(armorKey)) + '">' : '') + '</span>';
    }
    var defHtml = order.map(function (id) {
      var d = defs[id] || {};
      var u = unlockStageFor(id);
      var tag = BB.PROG ? (u ? '<span class="r-tag">Clear Stage ' + (u.index + 1) + '</span>' : (starters.indexOf(id) >= 0 ? '<span class="r-tag r-start">Starter</span>' : '')) : '';
      return '<div class="r-item">' + icon('def-' + id) + '<div class="r-text"><div class="r-name">' + esc(d.name || id) +
        '<span class="r-cost">' + esc(d.cost) + ' dew</span>' + tag + '</div><div class="r-blurb">' + esc(d.blurb || '') + '</div></div></div>';
    }).join('');
    var foeHtml = Object.keys(enemies).filter(function (id) { return !BB.Stages || BB.Stages.enemyOn(id); }).map(function (id) {
      var e = enemies[id] || {};
      var art = ENEMY_ART[id] || { body: 'en-gloomling' };
      return '<div class="r-item' + (e.boss ? ' is-boss' : '') + (art.elite ? ' is-elite' : '') + '">' + icon(art.body, art.armor, art.held) + '<div class="r-text"><div class="r-name">' + esc(e.name || id) +
        (e.boss ? '<span class="r-tag r-boss">Boss</span>' : '') + '</div><div class="r-blurb">' + esc(ENEMY_BLURBS[id] || '') + '</div></div></div>';
    }).join('');
    var heroSprites = ['def-dewbloom', 'def-pipPod', 'def-stonecap', 'def-frostThistle', 'def-twinPod'].map(function (k) {
      return '<img alt="" src="' + esc(assetSrc(k)) + '">';
    }).join('');
    var heroFoes = ['en-gloomling', 'en-banner'].map(function (k) {
      return '<img class="foe" alt="" src="' + esc(assetSrc(k)) + '">';
    }).join('');
    var tabs = [['stages', 'flag', 'Stages'], ['upgrades', 'upgrade', 'Upgrades'], ['tasks', 'task', 'Tasks'], ['garden', 'sprout', 'Coin Garden'], ['collection', 'book', 'Collection']];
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
            '<button class="btn btn-wood btn-small" data-act="howto" title="How to play">' + ico('help', 'ico') + '<span class="bl">How to play</span></button>' +
            '<button class="btn btn-wood btn-small" data-act="almanac" title="Almanac">' + ico('book', 'ico') + '<span class="bl">Almanac</span></button>' +
            '<button class="btn btn-wood btn-small" data-act="settings" title="Settings">' + ico('gear', 'ico') + '<span class="bl">Settings</span></button>' +
            '<button class="btn btn-wood btn-small" data-act="fullscreen" data-fs-label="1" title="Fullscreen" hidden>' + ico('expand', 'ico') + '<span class="bl fs-l">Fullscreen</span></button>' +
            '<button class="btn btn-google btn-small" data-act="googleAuth" data-part="authBtn" title="Sign in with Google to sync your save">' +
              '<span class="g-dot" aria-hidden="true">G</span><span class="bl" data-part="authLabel">Sign in</span></button>' +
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
                    '<div><kbd>X</kbd> speed 1x / 2x / 3x</div>' +
                    '<div><kbd>S</kbd> shovel (refund)</div>' +
                    '<div><kbd>Q</kbd> Super Bloom (when full)</div>' +
                    '<div><kbd>Z</kbd> <kbd>V</kbd> <kbd>B</kbd> Star Tools (from Stage 30 on)</div>' +
                    '<div><kbd>P</kbd> / <kbd>Esc</kbd> pause</div>' +
                    '<div>Click a tile to plant</div>' +
                    '<div>Right-click / <kbd>Esc</kbd> cancel</div>' +
                    '<div><kbd>M</kbd> sound on / off</div>' +
                  '</div>' +
                  '<div class="tip">Click or hover dew drops to collect. Five house guards hold the five lanes: the first ' +
                    'breach there spends that lane\u2019s guard, and a second breach in the same lane ends the run.</div>' +
                  '<div class="tip"><b>Weather</b> rolls in from Stage 2: rain brings dew, sun speeds up shooters, wind slows Gloomlings, storms strike them, ' +
                    'and the Gloom Tide makes them rush but pays dew for every pop.</div>' +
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
            '<button class="btn btn-wood" data-act="restart">&#8635;&nbsp; Restart <kbd class="kbd-hint">R</kbd></button>' +
            '<button class="btn btn-wood" data-act="quit" data-part="quit">' + ico('home', 'ico') + 'Quit to menu</button>' +
            '<button class="btn btn-wood" data-act="settings">' + ico('gear', 'ico') + 'Settings</button>' +
            '<button class="btn btn-wood" data-act="fullscreen" data-fs-label="1" hidden>' + ico('expand', 'ico') + '<span class="fs-l">Fullscreen</span></button>' +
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
      // Endless 5-wave blessing draft overlay (independent of menu/pause screens)
      '<div class="blessing-ov" data-part="blessingOv" role="dialog" aria-modal="true" aria-label="Choose a Garden Blessing" hidden>' +
        '<div class="blessing-backdrop"></div>' +
        '<div class="panel blessing-panel">' +
          '<h2 data-part="blessingTitle">&#10024; Garden Blessing</h2>' +
          '<p class="sub" data-part="blessingSub">Choose 1 perk for the rest of this Endless run</p>' +
          '<div class="blessing-grid bl-grid" data-part="blessingGrid"></div>' +
        '</div>' +
      '</div>' +
      // Floating in-match Garden Sandbox dock (only shown while PLAYING in sandbox mode)
      '<div class="sb-dock" data-part="sbDock" role="toolbar" aria-label="Garden Sandbox controls" hidden></div>' +
      // Settings / Almanac / Leaderboard dialog: sits above whichever screen is showing (menu or pause)
      '<div class="modal" data-part="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" hidden>' +
        '<div class="modal-backdrop" data-act="closeModal"></div><div class="panel modal-card" data-part="modalCard"></div></div>' +
      '</div>';
    ov.innerHTML = html;
    ov.classList.toggle('is-winter', !!(BB.Stages && BB.Stages.winterOn()));

    var screens = ov.querySelectorAll('.ov-screen');
    for (var i = 0; i < screens.length; i++) this.screens[screens[i].getAttribute('data-screen')] = screens[i];
    this.scaleEl = ov.querySelector('.ov-scale');
    // Pause / victory / defeat cards shrink to fit the overlay box when the screen is short (landscape phones).
    if (window.ResizeObserver) {
      var self0 = this;
      this._fitObs = new window.ResizeObserver(function () { self0.fitCards(); });
      this._fitObs.observe(this.scaleEl);
      var cards = ov.querySelectorAll('.ov-center > .panel');
      for (var ci = 0; ci < cards.length; ci++) this._fitObs.observe(cards[ci]);
    }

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
    // Challenge seed input & Settings sliders: apply live without re-rendering the tab.
    ov.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t && t.getAttribute && t.getAttribute('data-part') === 'seedInput') {
        self.customSeed = String(t.value || '').slice(0, 20);
        return;
      }
      var key = t && t.getAttribute && t.getAttribute('data-set');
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
    // Hotkeys 1 / 2 / 3 pick a Garden Blessing when the Endless draft overlay is open.
    if (window.addEventListener && !this._blessingKeyBound) {
      this._blessingKeyBound = true;
      window.addEventListener('keydown', function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        var draft = self._blessingDraftOf ? self._blessingDraftOf(self.game) : null;
        if (!draft) return;
        var k = ev.key;
        if (k !== '1' && k !== '2' && k !== '3') return;
        var idx = parseInt(k, 10) - 1;
        var choice = draft.choices[idx];
        if (!choice || !choice.id) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (self.game && typeof self.game.pickBlessing === 'function' && self.game.pickBlessing(choice.id)) {
          sfx('unlock');
          self._syncBlessings(self.game);
          self._focusCanvas();
        }
      }, true);
    }
    this._refreshMuteLabels();
  };

  // ---------------------------------------------------------------- DOM overlay: actions
  Hud.prototype._focusCanvas = function () {
    try {
      var cv = window.document.getElementById('game');
      if (cv && cv.focus) cv.focus({ preventScroll: true });
    } catch (e) { /* ignore */ }
  };

  // Selected mutator IDs on this Hud instance (persisted in memory across menu refreshes).
  Hud.prototype._activeMutators = function () {
    if (!Array.isArray(this.activeMutators)) this.activeMutators = [];
    return this.activeMutators;
  };

  Hud.prototype._ascensionMax = function () {
    var A = prog().ASCENSION;
    return (A && num(A.maxTier, 0) > 0) ? Math.floor(A.maxTier) : 5;
  };

  Hud.prototype._ascensionTier = function () {
    var max = this._ascensionMax();
    return clamp((this.ascensionTier | 0), 0, max);
  };

  Hud.prototype._stepAscension = function (delta) {
    var cur = this._ascensionTier();
    var max = this._ascensionMax();
    var next = clamp(cur + (delta | 0), 0, max);
    if (next === cur) return;
    this.ascensionTier = next;
    if (delta > 0) {
      var played = false;
      try {
        if (BB.Audio && typeof BB.Audio.play === 'function') {
          BB.Audio.play('ascendUp');
          played = true;
        }
      } catch (e) { played = false; }
      if (!played) sfx('select');
    } else {
      sfx('select');
    }
    this._refreshPlaySub();
    this._renderTab();
  };

  Hud.prototype._mutatorSuffix = function () {
    var out = '';
    var asc = this._ascensionTier();
    if (asc > 0) out += ' \u00b7 NG+' + asc;
    var active = this._activeMutators();
    if (!active.length) return out;
    var muts = mcall('mutators') || (prog().MUTATORS || []);
    var bonus = 0;
    for (var i = 0; i < active.length; i++) {
      for (var j = 0; j < muts.length; j++) {
        if (muts[j] && muts[j].id === active[i]) bonus += num(muts[j].coinBonus, 0);
      }
    }
    var bonusPct = Math.round(bonus * 100);
    return out + ' \u00b7 \u26a1' + active.length + ' (+' + bonusPct + '%)';
  };

  Hud.prototype._refreshPlaySub = function () {
    var m = this.screens && this.screens.MENU;
    var sub = m && m.querySelector('[data-part="playSub"]');
    if (!sub || !meta()) return;
    var pr = mcall('progress') || { cleared: 0, total: 0 };
    var list = mcall('stageList') || [];
    var nid = mcall('nextStageId');
    var ns = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === nid) ns = list[i];
    var fresh = num(pr.cleared, 0) <= 0;
    var verb = ns && ns.cleared ? 'Replay' : (fresh ? 'New game' : 'Continue');
    sub.textContent = (ns ? verb + ': Stage ' + (ns.number || ns.level || '') + ' \u00b7 ' + ns.name : 'Start your garden') + this._mutatorSuffix();
  };

  Hud.prototype._toggleMutator = function (id) {
    if (!id) return;
    var list = this._activeMutators();
    var idx = list.indexOf(id);
    if (idx >= 0) {
      list.splice(idx, 1);
      sfx('select');
    } else {
      list.push(id);
      sfx('mutatorOn');
    }
    this._refreshPlaySub();
    this._renderTab();
  };

  Hud.prototype._presetMutator = function (preset) {
    var muts = mcall('mutators') || (prog().MUTATORS || []);
    var valid = {};
    for (var i = 0; i < muts.length; i++) if (muts[i] && muts[i].id) valid[muts[i].id] = true;
    var want = [];
    if (preset === 'swarm') want = ['ironRoots', 'swiftStride'];
    else if (preset === 'glass') want = ['glassHouse', 'scarceSky'];
    else if (preset === 'all') {
      for (var j = 0; j < muts.length; j++) if (muts[j] && muts[j].id) want.push(muts[j].id);
    }
    this.activeMutators = want.filter(function (id) { return !!valid[id]; });
    sfx(this.activeMutators.length ? 'mutatorOn' : 'select');
    this._refreshPlaySub();
    this._renderTab();
  };

  Hud.prototype._clearMutators = function () {
    this.activeMutators = [];
    sfx('select');
    this._refreshPlaySub();
    this._renderTab();
  };

  Hud.prototype._setSeedValue = function (val) {
    this.customSeed = String(val == null ? '' : val).slice(0, 20);
    var inp = this.overlay && this.overlay.querySelector('[data-part="seedInput"]');
    if (inp) inp.value = this.customSeed;
  };

  Hud.prototype._randomSeed = function () {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = 'BB-';
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    this._setSeedValue(out);
    sfx('select');
  };

  // Start a stage through BB.Meta.startOptions (null when locked). With no id: the classic level.
  Hud.prototype._startStage = function (id) {
    var g = this.game;
    if (!g || typeof g.start !== 'function') return false;
    if (id && meta()) {
      var muts = this._activeMutators();
      var asc = this._ascensionTier();
      var seed = typeof this.customSeed === 'string' ? this.customSeed.trim() : '';
      var extra = {};
      if (muts.length) extra.mutators = muts.slice();
      if (asc > 0) extra.ascension = asc;
      if (seed) extra.seed = seed;
      if (this.levelPick && this.levelPick[id]) extra.difficulty = this.levelPick[id]; // Challenge stages
      var opts = Object.keys(extra).length ? mcall('startOptions', id, extra) : mcall('startOptions', id);
      if (!opts) { sfx('denied'); return false; }
      g.start(opts);
      this.stageCat = BB.Stages.categoryOf(BB.Stages.get(id)); // the menu reopens on this page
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
    this.stageCat = 'sandbox';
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
      else if (act === 'cat') { this.stageCat = id; this._renderTab(true); sfx('select'); }
      else if (act === 'tab') { this._setTab(id, false); sfx('select'); }
      else if (act === 'level') { // data-id: "<stage>:<difficulty>"
        var lv = id.split(':');
        this.levelPick = this.levelPick || {};
        this.levelPick[lv[0]] = lv[1];
        this._renderTab(); sfx('select');
      }
      else if (act === 'world') { this.worldPick = parseInt(id, 10); this._renderTab(); this._focus('[data-act="world"][data-id="' + id + '"]'); sfx('select'); }
      else if (act === 'coll') { this.collView = id; this._renderTab(true); this._focus('[data-act="coll"][data-id="' + id + '"]'); sfx('select'); }
      else if (act === 'mastery') { this.mastId = id; this._renderTab(); sfx('select'); }
      else if (act === 'look') { // data-id: "<sprout>:<skin|fx>:<look>", look empty for none
        var lk = id.split(':'), lr0 = mcall('setLook', lk[0], lk[1], lk[2]) || { ok: false };
        sfx(lr0.ok ? 'purchase' : 'denied');
        this._renderTab();
      }
      else if (act === 'wear') { // data-id: "<sprout>:<form>", form empty for the base sprout
        var wf = id.split(':'), wr = mcall('wearForm', wf[0], wf[1] || null) || { ok: false };
        sfx(wr.ok ? 'purchase' : 'denied');
        this._renderTab();
      }
      else if (act === 'pickSprouts') { // the picker sits at the top of this page
        var bar = this.overlay.querySelector('.ov-screen.is-active .lo-bar');
        if (bar) { bar.scrollIntoView({ block: 'nearest' }); this._focus('.lo-it'); sfx('select'); }
      }
      else if (act === 'loadout') {
        var lt = mcall('toggleLoadout', id) || { ok: false };
        sfx(lt.ok ? 'select' : 'denied');
        if (lt.ok) { this._renderTab(); this._focus('[data-act="loadout"][data-id="' + id + '"]'); }
        else this._float(this._rectOf(el), lt.reason === 'full' ? 'Seed bar full. Take one out first' : 'Bring at least one sprout', 'bad');
      }
      else if (act === 'teamStage') { this.teamPick = id; this._renderTab(); this._focus('[data-act="teamStage"][data-id="' + id + '"]'); sfx('select'); }
      else if (act === 'team') { // data-id: "<stage>:<sprout>"
        var tm = id.split(':'), tr = mcall('toggleStageSprout', tm[0], tm[1]) || { ok: false };
        sfx(tr.ok ? 'select' : 'denied');
        if (tr.ok) { this._renderTab(); this._focus('[data-act="team"][data-id="' + id + '"]'); }
        else this._float(this._rectOf(el), tr.reason === 'full' ? 'Seed bar full. Take one out first' : 'Bring at least one sprout', 'bad');
      }
      else if (act === 'teamReset') { mcall('resetStageSprouts', id); this._renderTab(); this._focus('[data-act="teamStage"][data-id="' + id + '"]'); sfx('select'); }
      else if (act === 'buy') this._buy(id, el);
      else if (act === 'buyStage') this._buyStage(id, el);
      else if (act === 'upgInfo') { this.upgId = id; this._openModal('upgrade'); sfx('select'); }
      else if (act === 'refund') { this.refundConfirm = true; this._renderTab(); this._focus('[data-act="refundNo"]'); }
      else if (act === 'refundNo') { this.refundConfirm = false; this._renderTab(); this._focus('[data-act="refund"]'); }
      else if (act === 'refundYes') this._refund(el);
      else if (act === 'claim') this._claim(id, el);
      else if (act === 'claimContract') this._claimContract(id, el);
      else if (act === 'plot') this._plot(parseInt(id, 10), el);
      else if (act === 'buyPlot') this._buyPlot(el);
      else if (act === 'seed') this._seed(id, el);
      else if (act === 'settings' || act === 'almanac') this._openModal(act);
      else if (act === 'fullscreen') { if (BB.app && BB.app.toggleFullscreen) BB.app.toggleFullscreen(); }
      else if (act === 'googleAuth') {
        if (BB.Cloud) {
          if (BB.Cloud.getUser()) BB.Cloud.signOut();
          else BB.Cloud.signInWithGoogle();
        }
      }
      else if (act === 'closeModal') this.closeModal();
      else if (act === 'toggleSet') this._toggleSetting(id);
      else if (act === 'copyCode') this._copyCode();
      else if (act === 'importSave') this._importSave();
      else if (act === 'resetAsk') { this.resetConfirm = true; this._renderModal(); }
      else if (act === 'resetNo') { this.resetConfirm = false; this._renderModal(); }
      else if (act === 'resetYes') this._resetSave();
      else if (act === 'daily') started = this._startDaily();
      else if (act === 'sandbox') {
        if (g && typeof g.start === 'function') {
          var sbOpts = mcall('sandboxStartOptions') || { stageId: 'sandbox' };
          g.start(sbOpts);
          this.stageCat = 'sandbox';
          started = true;
        }
      }
      else if (act === 'sbSpawn') {
        if (g && typeof g.sandboxSpawn === 'function') {
          g.sandboxSpawn(id);
          sfx('select');
          started = true;
        }
      }
      else if (act === 'sbTarget') {
        if (g && typeof g.cycleTargetMode === 'function') {
          g.cycleTargetMode();
          sfx('select');
          started = true;
        }
      }
      else if (act === 'sbDew') {
        if (g && typeof g.sandboxRefillDew === 'function') {
          g.sandboxRefillDew();
          sfx('collect');
          started = true;
        }
      }
      else if (act === 'sbClear') {
        if (g && typeof g.sandboxClear === 'function') {
          g.sandboxClear();
          sfx('select');
          started = true;
        }
      }
      else if (act === 'toggleMut') this._toggleMutator(id);
      else if (act === 'presetMut') this._presetMutator(id);
      else if (act === 'clearMut') this._clearMutators();
      else if (act === 'ascUp') this._stepAscension(1);
      else if (act === 'ascDown') this._stepAscension(-1);
      else if (act === 'randSeed') this._randomSeed();
      else if (act === 'clearSeed') { this._setSeedValue(''); sfx('select'); }
      else if (act === 'replayRun') {
        var runOpts = mcall('replayRunOptions', id);
        if (runOpts && g && typeof g.start === 'function') {
          this.closeModal();
          sfx('quickRetry');
          g.start(runOpts);
          started = true;
        } else {
          sfx('denied');
        }
      }
      else if (act === 'copySeed') this._copySeed(id, el);
      else if (act === 'pickBlessing') {
        if (g && typeof g.pickBlessing === 'function' && g.pickBlessing(id)) {
          sfx('unlock');
          this._syncBlessings(g);
          started = true;
        }
      }
      else if (act === 'leaderboard') {
        this.lbTab = this.lbTab || 'endless';
        this._openModal('leaderboard');
      }
      else if (act === 'lbTab') {
        this.lbTab = id === 'daily' ? 'daily' : 'endless';
        this._renderModal();
      }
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
    var k = r0.width / (this.scaleEl.offsetWidth || 1280) || 1; // the overlay box is fluid, not always 1280 wide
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
    if (this.modal === 'upgrade') {
      this._renderModal(); // now compares the new tier with the one after it
      var m = this.overlay.querySelector('[data-part="modalCard"]');
      var f = m && (m.querySelector('[data-act="buy"]:not(:disabled)') || m.querySelector('[data-act="closeModal"]'));
      if (f) f.focus({ preventScroll: true });
    }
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

  Hud.prototype._claimContract = function (id, el) {
    var rect = this._rectOf(el);
    var res = mcall('claimContract', id) || { ok: false };
    if (res.ok) {
      try {
        if (BB.Audio && BB.Audio.play) BB.Audio.play('contractComplete');
        else sfx('coin');
      } catch (e) { sfx('coin'); }
      this._pulse('ct:' + id, 'pulse');
      this._float(rect, coinIco('sm') + ' +' + fmtInt(res.coins), 'coin');
    } else {
      sfx('denied');
      this._pulse('ct:' + id, 'shake');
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
    if (plot.state === 'THIRSTY') {
      res = mcall('waterGarden', i) || { ok: false };
      if (res.ok) { sfx('collect'); this._pulse('plot:' + i, 'pulse'); this._float(rect, 'Watered!', 'coin'); } else sfx('denied');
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

  Hud.prototype._buyStage = function (id, el) {
    var rect = this._rectOf(el), res = mcall('buyStage', id) || { ok: false };
    if (res.ok) {
      sfx('purchase');
      this._float(rect, coinIco('sm') + ' \u2212' + fmtInt(-res.coins), 'coin');
    } else sfx('denied');
    this._refreshMenu();
    if (res.ok) this._focus('[data-act="stage"][data-id="' + id + '"]');
  };

  Hud.prototype._buyPlot = function (el) {
    var rect = this._rectOf(el), res = mcall('buyPlot') || { ok: false };
    var n = ((mcall('garden') || {}).plots || []).length;
    if (res.ok) {
      sfx('purchase');
      this._pulse('plot:' + (n - 1), 'pulse');
      this._float(rect, 'New pot!', 'coin');
    } else sfx('denied');
    this._refreshMenu();
    if (!res.ok) return;
    var pots = this.overlay.querySelectorAll('.ov-screen.is-active .plots > .plot'), pot = pots[n - 1];
    if (pot) {
      pot.scrollIntoView({ block: 'nearest' });
      var seed = pot.querySelector('.seed');
      if (seed) seed.focus({ preventScroll: true });
    }
  };

  // Seed button on an empty plot: id is "plotIndex:cropId". Uses a packet, or buys the seed when there is none.
  Hud.prototype._seed = function (id, el) {
    var at = String(id || '').split(':'), i = parseInt(at[0], 10), rect = this._rectOf(el);
    var crop = ((mcall('garden') || {}).crops || []).filter(function (c) { return c.id === at[1]; })[0];
    var res = mcall(crop && !crop.canPlant ? 'buyAndPlant' : 'plantGarden', i, at[1]) || { ok: false };
    if (res.ok) {
      sfx('plant');
      this._pulse('plot:' + i, 'pulse');
      this._float(rect, res.coins < 0 ? coinIco('sm') + ' \u2212' + fmtInt(-res.coins) : 'Planted!', 'coin');
    } else {
      sfx('denied');
      this._pulse('plot:' + i, 'shake');
    }
    this._refreshMenu();
    if (res.ok) this._focus('[data-act="plot"][data-id="' + i + '"]');
  };

  Hud.prototype._setTab = function (id, focus) {
    if (['stages', 'upgrades', 'tasks', 'garden', 'collection'].indexOf(id) < 0) return;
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

  /** Scale each centred card (pause, results) down so it fits inside the overlay box with a small margin. */
  Hud.prototype.fitCards = function () {
    if (!this.scaleEl) return;
    var boxW = this.scaleEl.offsetWidth, boxH = this.scaleEl.offsetHeight;
    var cards = this.scaleEl.querySelectorAll('.ov-center > .panel');
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], w = c.offsetWidth, h = c.offsetHeight;
      if (!w || !h) continue;
      var k = Math.min(1, (boxW - 24) / w, (boxH - 24) / h);
      c.style.transform = k < 0.999 ? 'scale(' + k.toFixed(4) + ')' : '';
    }
  };

  /** Fullscreen buttons: shown only where the browser supports it (not iPhone Safari); label follows the state. */
  Hud.prototype.refreshFullscreen = function () {
    if (!this.overlay) return;
    var can = !!(BB.app && BB.app.canFullscreen && BB.app.canFullscreen());
    var on = !!(BB.app && BB.app.isFullscreen && BB.app.isFullscreen());
    var els = this.overlay.querySelectorAll('[data-fs-label]');
    for (var i = 0; i < els.length; i++) {
      els[i].hidden = !can;
      var l = els[i].querySelector('.fs-l');
      if (l) l.textContent = on ? 'Exit fullscreen' : 'Fullscreen';
      els[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };

  Hud.prototype._refreshMuteLabels = function () {
    this.refreshFullscreen();
    if (!this.overlay) return;
    var muted = false;
    try {
      if (BB.Audio && BB.Audio.isMuted) muted = !!BB.Audio.isMuted();
      else if (BB.Meta && BB.Meta.isMuted) muted = !!BB.Meta.isMuted();
    } catch (e) { muted = false; }
    var els = this.overlay.querySelectorAll('[data-mute-label]');
    for (var i = 0; i < els.length; i++) {
      els[i].innerHTML = (muted ? ICON_MUTED : ICON_SOUND) + '<span class="bl">' + (muted ? 'Sound: Off' : 'Sound: On') + '</span>';
      els[i].title = muted ? 'Sound: Off' : 'Sound: On';
      els[i].setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  };

  Hud.prototype._blessingDraftOf = function (g) {
    if (!g || g.state !== 'PLAYING') return null;
    if (g.blessingDraft && Array.isArray(g.blessingDraft.choices) && g.blessingDraft.choices.length > 0) {
      return g.blessingDraft;
    }
    if (Array.isArray(g.blessingChoices) && g.blessingChoices.length > 0) {
      return { wave: num(g.wave && g.wave.index, 0), choices: g.blessingChoices };
    }
    return null;
  };

  Hud.prototype._blessingsActive = function (g) {
    return !!this._blessingDraftOf(g);
  };

  Hud.prototype._showBlessings = function (draft) {
    if (!this.overlay || !draft) return;
    var ov = this.overlay.querySelector('[data-part="blessingOv"]');
    var grid = ov && ov.querySelector('[data-part="blessingGrid"]');
    var titleEl = ov && ov.querySelector('[data-part="blessingTitle"]');
    if (!ov || !grid) return;
    var choices = Array.isArray(draft.choices) ? draft.choices : [];
    var waveNum = num(draft.wave, 0);
    var sig = waveNum + ':' + choices.map(function (c) { return c && c.id ? c.id : ''; }).join('|');
    if (this._blessingSig !== sig || ov.hidden) {
      this._blessingSig = sig;
      if (titleEl) titleEl.textContent = waveNum > 0 ? 'Garden Blessing \u00b7 Wave ' + waveNum : 'Garden Blessing';
      grid.innerHTML = choices.map(function (c, idx) {
        if (!c) return '';
        return '<button class="blessing-card bl-card" type="button" data-act="pickBlessing" data-id="' + esc(c.id) + '">' +
          '<span class="bl-top">' +
            '<span class="bl-key">[' + (idx + 1) + ']</span>' +
            (c.tag ? '<span class="bl-tag">' + esc(c.tag) + '</span>' : '') +
          '</span>' +
          '<span class="bl-name">' + esc(c.name || c.id) + '</span>' +
          '<span class="bl-desc">' + esc(c.desc || '') + '</span>' +
          '<span class="bl-pick">Choose</span>' +
        '</button>';
      }).join('');
      ov.hidden = false;
      this.overlay.classList.remove('is-hidden');
      var first = grid.querySelector('.bl-card');
      if (first && first.focus) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  };

  Hud.prototype._syncBlessings = function (g) {
    if (!this.overlay) return;
    var ov = this.overlay.querySelector('[data-part="blessingOv"]');
    if (!ov) return;
    var draft = this._blessingDraftOf(g);
    if (draft) {
      this._showBlessings(draft);
    } else if (!ov.hidden) {
      ov.hidden = true;
      this._blessingSig = '';
      if (!this.shownScreen) {
        this.overlay.classList.add('is-hidden');
        try {
          var ae = window.document.activeElement;
          if (ae && this.overlay.contains(ae) && ae.blur) ae.blur();
        } catch (e) { /* ignore */ }
      }
    }
  };

  Hud.prototype._sandboxDockActive = function (g) {
    return !!(g && g.state === 'PLAYING' && isSandbox(g));
  };

  Hud.prototype._syncSandboxDock = function (g) {
    if (!this.overlay) return;
    var dock = this.overlay.querySelector('[data-part="sbDock"]');
    if (!dock) return;
    var show = this._sandboxDockActive(g) && !this.shownScreen && !this._blessingsActive(g);
    if (show) {
      var sb = prog().SANDBOX || {};
      var presets = Array.isArray(sb.spawnPresets) && sb.spawnPresets.length
        ? sb.spawnPresets
        : ['gloomling', 'potted', 'hopper', 'shielded', 'monarch'];
      var sig = presets.join(',');
      if (this._sbDockSig !== sig) {
        this._sbDockSig = sig;
        var btns = presets.map(function (type) {
          var label = SB_SPAWN_LABELS[type] || ('+ ' + enemyName(type));
          return '<button class="sb-btn sb-spawn" type="button" data-act="sbSpawn" data-id="' + esc(type) + '">' + esc(label) + '</button>';
        });
        btns.push('<button class="sb-btn sb-target" type="button" data-act="sbTarget">Target [T]</button>');
        btns.push('<button class="sb-btn sb-dew" type="button" data-act="sbDew">+Dew</button>');
        btns.push('<button class="sb-btn sb-clear" type="button" data-act="sbClear">Clear</button>');
        dock.innerHTML = btns.join('');
      }
      dock.hidden = false;
      this.overlay.classList.remove('is-hidden');
      this.overlay.classList.add('is-sandbox-only');
    } else {
      if (!dock.hidden) dock.hidden = true;
      this.overlay.classList.remove('is-sandbox-only');
    }
  };

  // ---------------------------------------------------------------- DOM overlay: state sync
  // Show the overlay screen that matches game.state (force = re-apply even when the state is unchanged).
  Hud.prototype._sync = function (force) {
    var g = this.game;
    this._syncBlessings(g);
    var state = g && g.state ? g.state : 'MENU';
    var prev = this.lastState;
    if (!force && state === prev) {
      this._syncSandboxDock(g);
      return;
    }
    this.lastState = state;
    if (state === 'PLAYING' && prev !== 'PLAYING' && prev !== 'PAUSED' && prev !== null) this._onStart();
    if (!this.overlay) return;
    var want = state === 'PLAYING' ? null : (this.screens[state] ? state : null);
    if (want === this.shownScreen) {
      if (want) this._refreshMuteLabels();
      if (want === 'PAUSED') this._fillPaused();
      this._syncSandboxDock(g);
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
    this.fitCards();
    if (want === 'MENU' && !wasMenu) { this.refundConfirm = false; this.coinShown = null; this._setHowto(false, false); this._refreshMenu(); }
    this._gardenTimerSync();
    this._refreshMuteLabels();
    if (want || this._blessingsActive(g)) {
      this.overlay.classList.remove('is-sandbox-only');
      this.overlay.classList.remove('is-hidden');
      if (want === 'MENU' || want === 'PAUSED') {
        var primary = this.screens[want].querySelector('[data-part="hub"]:not([hidden]) [data-primary], [data-part="hero"]:not([hidden]) [data-primary], .pause-card [data-primary]');
        if (primary && primary.focus) { try { primary.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    } else if (this._sandboxDockActive(g)) {
      this.overlay.classList.remove('is-hidden');
      this.overlay.classList.add('is-sandbox-only');
    } else {
      this.overlay.classList.remove('is-sandbox-only');
      this.overlay.classList.add('is-hidden');
      try {
        var ae = window.document.activeElement;
        if (ae && this.overlay.contains(ae) && ae.blur) ae.blur();
      } catch (e) { /* ignore */ }
    }
    this._syncSandboxDock(g);
  };

  Hud.prototype._onMetaChange = function () {
    this._announceAchievements();
    if (this.modal === 'settings' && !this._typing()) this._renderModal();
    if (this.shownScreen === 'MENU') this._refreshMenu();
  };

  function gardenSig(plots) { return plots.map(function (p) { return p.state + p.crop + p.stage; }).join(','); }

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
    var sig = gardenSig(g.plots);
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
    if (this.overlay) { // snowy accents (css)
      this.overlay.classList.toggle('is-winter', !!(BB.Stages && BB.Stages.winterOn()));
      this.overlay.classList.toggle('is-still', !!mcall('setting', 'reducedMotion'));
    }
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
      this._refreshPlaySub();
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
    var cts = mcall('contracts') || [];
    for (var c = 0; c < cts.length; c++) if (cts[c] && cts[c].done && !cts[c].claimed) ready++;
    set('tasks', ready, 'claim');
    var g = mcall('garden');
    var gr = 0;
    if (g && g.plots) for (var j = 0; j < g.plots.length; j++) if (g.plots[j].state === 'READY' || g.plots[j].state === 'THIRSTY') gr++;
    set('garden', gr, 'claim');
    var coins = num(mcall('coins'), 0), buy = 0, ids = cfg().CARD_ORDER || [];
    for (var k = 0; k < ids.length; k++) {
      var info = mcall('upgradeInfo', ids[k]);
      if (info && (info.canBuy === true || (info.canBuy == null && !info.locked && info.nextCost != null && coins >= info.nextCost))) buy++;
    }
    set('upgrades', buy, 'buy');
  };

  Hud.prototype._renderTab = function (toTop) {
    var m = this.screens.MENU;
    var body = m && m.querySelector('[data-part="tabBody"]');
    if (!body || !meta()) return;
    var html = '';
    if (this.tab === 'upgrades') html = this._htmlUpgrades();
    else if (this.tab === 'tasks') html = this._htmlTasks();
    else if (this.tab === 'garden') html = this._htmlGarden();
    else if (this.tab === 'collection') html = this._htmlCollection();
    else html = this._htmlStages();
    // keep scroll position and keyboard focus across re-renders of the same tab
    var same = !toTop && body.getAttribute('data-tab') === this.tab;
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
    if (b.indexOf('pool') >= 0 || b.indexOf('water') >= 0 || b.indexOf('flood') >= 0 || b.indexOf('monsoon') >= 0) return 'b-pool';
    if (b.indexOf('roof') >= 0 || b.indexOf('rooftop') >= 0) return 'b-roof';
    if (b.indexOf('conveyor') >= 0 || b.indexOf('column') >= 0 || b.indexOf('belt') >= 0) return 'b-belt';
    if (b.indexOf('dew') >= 0 || b.indexOf('dusk') >= 0) return 'b-dusk';
    if (b.indexOf('lane') >= 0 || b.indexOf('choke') >= 0) return 'b-split';
    if (b.indexOf('boss') >= 0) return 'b-boss';
    if (b.indexOf('income') >= 0) return 'b-stand';
    if (b.indexOf('mini') >= 0) return 'b-mini';
    if (b.indexOf('city') >= 0) return 'b-city';
    if (b.indexOf('stampede') >= 0) return 'b-clop';
    if (b.indexOf('silly') >= 0) return 'b-silly';
    if (b.indexOf('vents') >= 0) return 'b-vents';
    if (b.indexOf('nightmare') >= 0) return 'b-night';
    if (b.indexOf('space') >= 0) return 'b-space';
    return 'b-plain';
  }
  /** Small map of a stage's lawn, drawn from its rules, so what you see is what you will play on. */
  var mapCache = {};
  var MAP_LOOK = { swamp: ['#6f8a34', '#617a2c'], frost: ['#d7ebf8', '#c3dff2'], moon: ['#46568f', '#3d4b80'], sky: ['#7cc653', '#6cb846'], rush: ['#d9ae70', '#cd9f5f'], canopy: ['#7cc4b0', '#6db5a4'], ember: ['#b98a68', '#ab7d5d'], citadel: ['#7a76a8', '#6b6798'], orbit: ['#a3a8cc', '#8f94bd'],
    crystal: ['#8f96d8', '#8088cc'], guardian: ['#a8d98a', '#9bce7c'], rift: ['#7a62bc', '#6d55b0'], harvest: ['#d9cc6e', '#cdbf60'], time: ['#a8c49a', '#9ab88e'],
    roof: ['#c9683f', '#b85a34'], dusk: ['#5a7a86', '#4f6d79'], lawn: ['#8fd05c', '#7fc24e'] };
  function stageMap(id) {
    if (mapCache[id]) return mapCache[id];
    var r = null;
    try { r = BB.Stages.buildRules(id, null); } catch (e) { return ''; }
    var look = MAP_LOOK[r.theme] || (r.roof ? MAP_LOOK.roof : r.dusk ? MAP_LOOK.dusk : MAP_LOOK.lawn), out = '', row, col;
    function rect(x, y, w, h, f, extra) { out += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + f + '"' + (extra || '') + '/>'; }
    function each(list, fn) { (list || []).forEach(function (t) { if (Array.isArray(t)) fn(t[0], t[1]); else fn(t.row, t.col); }); }
    for (row = 0; row < 5; row++) for (col = 0; col < 9; col++) {
      rect(col * 10, row * 10, 10, 10, r.lanesOpen && r.lanesOpen[row] === false ? '#8a6238' : look[(row + col) % 2]);
    }
    each(r.water, function (a, b) { rect(b * 10, a * 10, 10, 10, '#3fb4d8'); out += '<path d="M' + (b * 10 + 2) + ' ' + (a * 10 + 5) + 'q1.5-1.6 3 0t3 0" stroke="#c4f0fb" stroke-width="1" fill="none"/>'; });
    each(r.gaps, function (a, b) { rect(b * 10, a * 10, 10, 10, '#a9dcf5'); out += '<ellipse cx="' + (b * 10 + 5) + '" cy="' + (a * 10 + 6) + '" rx="3.6" ry="1.6" fill="#fff"/>'; });
    if (r.platform) out += '<rect x="' + (r.platform.cols[0] * 10 + 1) + '" y="' + (r.platform.rows[0] * 10 + 1.5) + '" width="' + (r.platform.cols.length * 10 - 2) + '" height="7" rx="3.4" fill="#5fae3c" stroke="#7a4d2a" stroke-width="1.2"/>';
    (r.links || []).forEach(function (L) { L.to.forEach(function (to) { if (to !== L.row) out += '<path d="M' + (L.col * 10 + 5) + ' ' + (L.row * 10 + 5) + 'V' + (to * 10 + 5) + '" stroke="#7a4d2a" stroke-width="3.4" stroke-dasharray="1.4 0.8"/>'; }); });
    each(r.gates && r.gates.tiles, function (a, b) { var x = b * 10 + 5, y = a * 10 + 9; out += '<path d="M' + (x - 3.4) + ' ' + y + 'v-4a3.4 3.4 0 0 1 6.8 0v4z" fill="#7a3fe0" stroke="#1c1232" stroke-width="1.4"/><circle cx="' + x + '" cy="' + (y - 3.4) + '" r="1.3" fill="#f0c8ff"/>'; });
    ((r.wormholes && r.wormholes.pairs) || []).forEach(function (p, i) { var c = ['#4fe0ff', '#ffb84a', '#ff7ad0'][i % 3]; out += '<path d="M' + (p[0][1] * 10 + 5) + ' ' + (p[0][0] * 10 + 5) + 'L' + (p[1][1] * 10 + 5) + ' ' + (p[1][0] * 10 + 5) + '" stroke="' + c + '" stroke-width="1.4" stroke-dasharray="2 2"/>'; each(p, function (a, b) { out += '<ellipse cx="' + (b * 10 + 5) + '" cy="' + (a * 10 + 5) + '" rx="3.4" ry="4.4" fill="#100a30" stroke="' + c + '" stroke-width="1.8"/>'; }); });
    if (r.stars) [[0, 2], [2, 7], [4, 3], [3, 8], [1, 3]].slice(0, r.stars.every < 9 ? 5 : 3).forEach(function (t) { out += '<path transform="translate(' + (t[1] * 10 + 5) + ' ' + (t[0] * 10 + 5) + ')" d="M0-4L1.2-1.4 4-1 2 1 2.5 4 0 2.6-2.5 4-2 1-4-1-1.2-1.4z" fill="#ffe27a" stroke="#7a4a10" stroke-width=".7"/>'; });
    var live = ((r.gates && r.gates.tiles) || []).concat(r.wormholes ? r.wormholes.pairs[0].concat.apply([], r.wormholes.pairs) : []);
    each((r.blocked || []).filter(function (t) { return !live.some(function (g) { return g[0] === t[0] && g[1] === t[1]; }); }), function (a, b) { out += '<circle cx="' + (b * 10 + 5) + '" cy="' + (a * 10 + 5) + '" r="3.6" fill="#8d8f98" stroke="#5b5d66" stroke-width="1"/>'; });
    each(r.poison && r.poison.tiles, function (a, b) { out += '<ellipse cx="' + (b * 10 + 5) + '" cy="' + (a * 10 + 5) + '" rx="5" ry="4.2" fill="#c3e63c" stroke="#4b5f14" stroke-width="1"/>'; });
    if (r.cold) [[1, 2], [3, 6], [0, 7], [4, 3], [2, 4]].forEach(function (t) { var x = t[1] * 10 + 5, y = t[0] * 10 + 5; out += '<path d="M' + (x - 3) + ' ' + y + 'h6M' + (x - 1.5) + ' ' + (y - 2.6) + 'l3 5.2M' + (x + 1.5) + ' ' + (y - 2.6) + 'l-3 5.2" stroke="#4b93c9" stroke-width="1"/>'; });
    each(r.wells, function (a, b) { out += '<ellipse cx="' + (b * 10 + 5) + '" cy="' + (a * 10 + 5) + '" rx="4.4" ry="3.4" fill="#e2fbff" stroke="#4a7fc0" stroke-width="1"/>'; });
    each(r.vents && r.vents.tiles, function (a, b) { var x = b * 10 + 5, y = a * 10 + 5; out += '<ellipse cx="' + x + '" cy="' + (y + 2) + '" rx="4.6" ry="2.6" fill="#3a2b34"/><path d="M' + (x - 2.8) + ' ' + (y + 2.6) + 'q-1.4-3.6 2.4-7q.4 2 1.6 1.2q2.8 2.6 1.6 5.8z" fill="#ff8a2a" stroke="#7a2412" stroke-width="0.7"/>'; });
    if (r.ash) [[0, 2], [2, 1], [4, 1], [1, 0], [3, 8]].forEach(function (t) { out += '<path d="M' + (t[1] * 10 + 1.5) + ' ' + (t[0] * 10 + 7) + 'q0-4 3.5-4t3.5 4z" fill="#d5cfda" stroke="#6b6272" stroke-width="0.7"/>'; });
    if (r.shardfall) [[1, 3], [3, 5], [0, 6], [4, 2], [2, 7]].forEach(function (t) { out += '<path d="M' + (t[1] * 10 + 5) + ' ' + (t[0] * 10 + 9) + 'l-2.6-5 1.6-3h2l1.6 3z" fill="#d6f6ff" stroke="#5a4fb0" stroke-width="0.8"/>'; });
    var goal = r.objective;
    if (goal) {
      each(goal.beds, function (a, b) { out += '<circle cx="' + (b * 10 + 5) + '" cy="' + (a * 10 + 5.4) + '" r="3.8" fill="#ffb52e" stroke="#8a4a0c" stroke-width="1"/><path d="M' + (b * 10 + 5) + ' ' + (a * 10 + 1.8) + 'v7" stroke="#c97a14" stroke-width="0.8"/>'; });
      each(goal.tiles, function (a, b) { out += '<path d="M' + (b * 10 + 5) + ' ' + (a * 10 + 0.4) + 'l3.2 3.4-1.2 5.8h-4l-1.2-5.8z" fill="#a8f0ff" stroke="#2c4a8c" stroke-width="1"/>'; });
      if (goal.tile) for (var p = 0; p < 6; p++) out += '<ellipse transform="translate(' + (goal.tile[1] * 10 + 5) + ' ' + (goal.tile[0] * 10 + 5) + ') rotate(' + p * 60 + ')" cx="6" cy="0" rx="4.6" ry="3" fill="#ff8fbf" stroke="#a83268" stroke-width="0.8"/>' + (p === 5 ? '<circle cx="' + (goal.tile[1] * 10 + 5) + '" cy="' + (goal.tile[0] * 10 + 5) + '" r="3.4" fill="#ffd85a" stroke="#a83268" stroke-width="0.8"/>' : '');
      if (goal.kind === 'rift') [[0, 6], [1, 8], [2, 5], [3, 7], [4, 6]].forEach(function (t) { out += '<ellipse cx="' + (t[1] * 10 + 5) + '" cy="' + (t[0] * 10 + 5) + '" rx="3.4" ry="4.4" fill="#1c0a3e" stroke="#d9b0ff" stroke-width="1.2"/>'; });
      if (goal.kind === 'time') out += '<circle cx="45" cy="25" r="19" fill="#fff6d8" fill-opacity="0.55" stroke="#7a5420" stroke-width="2"/><path d="M45 11V25L54 31" stroke="#7a5420" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
    }
    if (r.eclipse) { rect(0, 0, 90, 50, '#0c0d2c', ' opacity="0.3"'); out += '<circle cx="80" cy="10" r="6.4" fill="#ffd45a"/><circle cx="81.4" cy="8.8" r="5.2" fill="#160c30"/>'; }
    if (r.moon) { rect(0, 0, 90, 50, '#0c0d2c', ' opacity="0.55"'); rect(30, 0, 30, 50, '#dbe6ff', ' opacity="0.5"'); }
    if (r.rush) for (col = 0; col < 5; col++) out += '<path transform="translate(' + (9 + col * 13.5) + ' 27) scale(' + (col === 4 ? 1.15 : 0.95) + ')" d="M-5 5L-6-3-2 0 0-5 2 0 6-3 5 5z" fill="' + (col === 4 ? '#ffd23a' : '#a8321f') + '" stroke="#5a2412" stroke-width="0.8"/>';
    if (r.fog) rect(r.fog.fromCol * 10, 0, 90 - r.fog.fromCol * 10, 50, '#f3f0ff', ' opacity="0.62"');
    if (r.conveyor) { rect(0, 0, 90, 6, '#6b4a2c'); for (col = 0; col < 6; col++) rect(3 + col * 15, 1, 8, 4, '#f2d489', ' rx="1"'); }
    if (r.laneSpeed) r.laneSpeed.forEach(function (v, i) { if (v > 1) out += '<path d="M70 ' + (i * 10 + 2) + 'l-4 3 4 3M64 ' + (i * 10 + 2) + 'l-4 3 4 3" stroke="#fff" stroke-width="1.6" fill="none"/>'; });
    return (mapCache[id] = '<span class="mp"><svg viewBox="0 0 90 50" preserveAspectRatio="none" aria-hidden="true">' + out + '</svg></span>');
  }
  function ratingHtml(n) {
    var out = '<span class="dif d' + n + '" role="img" title="Difficulty ' + n + ' of 5" aria-label="Difficulty ' + n + ' of 5">';
    for (var i = 1; i <= 5; i++) out += '<i' + (i <= n ? ' class="on"' : '') + '></i>';
    return out + '</span>';
  }
  function firstCoins(n) { return n > 0 ? '<span class="rw rw-coin" title="First clear reward">' + coinIco('sm') + '+' + fmtInt(n) + '</span>' : ''; }

  /** Original little landscapes for the world cards, drawn in code like the lawn maps. */
  var WORLD_ART = {
    1: '<rect width="300" height="120" fill="#9fdcf5"/><circle cx="244" cy="30" r="17" fill="#ffd94f"/><circle cx="244" cy="30" r="25" fill="#ffd94f" opacity=".3"/><g fill="#fff"><ellipse cx="66" cy="26" rx="22" ry="7"/><ellipse cx="80" cy="21" rx="13" ry="8"/><ellipse cx="170" cy="38" rx="17" ry="5"/></g>' +
      '<path d="M0 74Q60 40 130 70T300 58V120H0z" fill="#8fd06a"/><path d="M0 92Q80 66 160 88T300 80V120H0z" fill="#6bb646"/><path d="M0 108Q90 90 180 104T300 98V120H0z" fill="#4f9a34"/><g stroke="#fff6df" stroke-width="4" stroke-linecap="round"><path d="M12 86v20M26 83v20M40 81v20M54 80v20"/><path d="M8 92l50-7" stroke-width="3"/></g>' +
      '<g fill="#ff8fb4"><circle cx="196" cy="98" r="4"/><circle cx="222" cy="104" r="3.4"/><circle cx="112" cy="100" r="3.6"/></g><g fill="#ffe27a"><circle cx="208" cy="106" r="3.4"/><circle cx="96" cy="106" r="3.4"/><circle cx="262" cy="102" r="4"/></g>',
    2: '<rect width="300" height="120" fill="#5e8492"/><circle cx="60" cy="28" r="13" fill="#e6f2ea" opacity=".85"/><path d="M0 62Q70 44 150 60T300 52V120H0z" fill="#3f6470"/><g stroke="#223c40" stroke-width="7" stroke-linecap="round" fill="none"><path d="M236 104V38M236 60l-20-16M236 52l20-18M236 74l24-10"/><path d="M36 100V56M36 72l-14-10M36 66l12-10" stroke-width="5"/></g>' +
      '<path d="M0 86Q80 76 160 86T300 82V120H0z" fill="#2f7a86"/><g fill="#5fae5c" stroke="#2c5c34" stroke-width="1.5"><ellipse cx="110" cy="100" rx="17" ry="5"/><ellipse cx="164" cy="108" rx="21" ry="6"/><ellipse cx="78" cy="111" rx="12" ry="4"/></g><g fill="#fff" opacity=".34"><ellipse cx="80" cy="76" rx="90" ry="9"/><ellipse cx="220" cy="90" rx="100" ry="8"/><ellipse cx="150" cy="62" rx="70" ry="6"/></g>' +
      '<g fill="#ffe98a"><circle cx="130" cy="50" r="2.6"/><circle cx="188" cy="66" r="2.2"/><circle cx="94" cy="60" r="2"/></g>',
    3: '<rect width="300" height="120" fill="#4a4a96"/><rect width="300" height="60" fill="#6a62b8" opacity=".5"/><g fill="#fff"><circle cx="30" cy="18" r="1.6"/><circle cx="88" cy="30" r="1.3"/><circle cx="152" cy="14" r="1.7"/><circle cx="214" cy="28" r="1.3"/><circle cx="270" cy="16" r="1.6"/></g>' +
      '<path d="M0 78Q70 60 150 74T300 66V120H0z" fill="#3d6f86"/><g stroke="#2a2f66" stroke-width="2" stroke-linejoin="round"><path d="M58 100L44 58l14-26 14 26-4 42z" fill="#b9a4ff"/><path d="M58 32l3 68h7l4-42z" fill="#8f78e6"/><path d="M88 104L78 74l10-18 11 18-3 30z" fill="#a8f0ff"/><path d="M226 102L210 52l16-34 17 34-5 50z" fill="#a8f0ff"/><path d="M226 18l4 84h8l5-50z" fill="#6cc6ea"/><path d="M196 104l-9-26 9-16 10 16-3 26z" fill="#ffb8ec"/></g>' +
      '<path d="M0 100Q90 88 180 98T300 92V120H0z" fill="#3f9a86"/><g fill="#d6fff4" opacity=".85"><circle cx="130" cy="84" r="3"/><circle cx="150" cy="58" r="2.2"/><circle cx="116" cy="50" r="2"/><circle cx="172" cy="80" r="2.4"/></g>',
    4: '<rect width="300" height="120" fill="#5a2438"/><rect y="30" width="300" height="50" fill="#c4502a" opacity=".55"/><circle cx="216" cy="44" r="34" fill="#ff9a3c" opacity=".3"/><path d="M118 96L182 34q10 7 18 3t18 1q8 4 14-3l56 61z" fill="#4a2a3a"/><path d="M182 34q10 7 18 3t18 1q8 4 14-3l-6-8q-20 7-38 0z" fill="#ff8a2a"/>' +
      '<path d="M200 38l-7 20 8 10-9 24M218 39l8 18-6 12 10 22" stroke="#ff7a2a" stroke-width="5" fill="none" stroke-linejoin="round"/><path d="M200 38l-7 20 8 10-9 24M218 39l8 18-6 12 10 22" stroke="#ffe07a" stroke-width="1.8" fill="none"/><g fill="#8a7280" opacity=".7"><circle cx="204" cy="16" r="9"/><circle cx="216" cy="9" r="11"/><circle cx="232" cy="3" r="12"/></g>' +
      '<path d="M0 88Q80 76 160 88T300 82V120H0z" fill="#7a4a3a"/><g stroke="#2c1a28" stroke-width="1.6"><path d="M22 104V72h11v32zM33 104V62h12v42zM45 104V78h11v26z" fill="#6b6278"/><path d="M112 108V88h9v20zM121 108V82h10v26z" fill="#5a5268"/></g><path d="M0 106Q90 96 180 104T300 98V120H0z" fill="#4a2c30"/><g fill="#ffc04a"><circle cx="78" cy="58" r="2.2"/><circle cx="100" cy="40" r="1.7"/><circle cx="150" cy="62" r="2"/><circle cx="60" cy="34" r="1.6"/><circle cx="262" cy="60" r="2"/></g>',
    5: '<rect width="300" height="120" fill="#1d1440"/><rect y="46" width="300" height="50" fill="#5a3a94" opacity=".55"/><g fill="#fff"><circle cx="112" cy="14" r="1.4"/><circle cx="146" cy="34" r="1.1"/><circle cx="160" cy="10" r="1.3"/><circle cx="284" cy="52" r="1.2"/><circle cx="90" cy="38" r="1"/></g><circle cx="256" cy="28" r="24" fill="#ffd45a" opacity=".22"/><circle cx="256" cy="28" r="17" fill="#ffd45a"/><circle cx="259" cy="25" r="14.5" fill="#160c30"/>' +
      '<g stroke="#120a26" stroke-width="2" stroke-linejoin="round"><path d="M150 100V56h12v8h10V44l12-16 12 16v14h14V30l14-20 14 20v28h10V46l10-12 10 12v18h12v36z" fill="#3a2a66"/><path d="M224 10l14 20v70h-16V30z" fill="#2a1c4e"/></g><path d="M208 100V84a10 10 0 0 1 20 0v16z" fill="#b46cff" stroke="#120a26" stroke-width="2"/><g fill="#ffe07a"><rect x="181" y="50" width="6" height="9" rx="3"/><rect x="221" y="38" width="6" height="10" rx="3"/><rect x="255" y="52" width="5" height="8" rx="2.5"/></g>' +
      '<path d="M0 94Q80 84 160 96T300 90V120H0z" fill="#4b4478"/><path d="M0 108Q90 98 180 106T300 102V120H0z" fill="#2f2856"/>',
    6: '<rect width="300" height="120" fill="#0d0b30"/><ellipse cx="190" cy="40" rx="130" ry="40" fill="#5a2fa0" opacity=".45"/><ellipse cx="80" cy="60" rx="90" ry="26" fill="#1f6fb0" opacity=".35"/><g fill="#fff"><circle cx="24" cy="20" r="1.5"/><circle cx="70" cy="34" r="1.2"/><circle cx="112" cy="12" r="1.6"/><circle cx="148" cy="44" r="1.1"/><circle cx="178" cy="16" r="1.4"/><circle cx="286" cy="62" r="1.5"/><circle cx="276" cy="14" r="1.2"/><circle cx="96" cy="58" r="1"/></g>' +
      '<circle cx="232" cy="40" r="27" fill="#4aa6e8"/><path d="M212 26q14-10 24 0t-6 14-18-14zM236 52q12-8 20 0-8 14-20 14z" fill="#6fce5c"/><path d="M232 13a27 27 0 0 1 0 54 34 34 0 0 0 0-54z" fill="#0d0b30" opacity=".35"/>' +
      '<g stroke-linecap="round"><path d="M176 10L138 52" stroke="#ff9a3c" stroke-width="7" opacity=".6"/><path d="M170 18L138 52" stroke="#ffe27a" stroke-width="4"/></g><path d="M134 42l4 9 9 1-7 7 2 10-8-5-9 5 2-10-7-7 9-1z" fill="#ffe27a" stroke="#24132f" stroke-width="2"/>' +
      '<path d="M0 86Q70 66 160 82T300 74V120H0z" fill="#a3a8cc"/><path d="M0 104Q90 90 180 100T300 94V120H0z" fill="#7d82ae"/><g fill="#6b6f9c"><ellipse cx="196" cy="88" rx="15" ry="4.4"/><ellipse cx="262" cy="104" rx="19" ry="5"/><ellipse cx="116" cy="98" rx="10" ry="3"/></g>'
  };
  /** The campaign worlds as big cards; the picked one shows its stages below. */
  function worldCards(camp, AREAS, pick) {
    return '<div class="wd-row" role="group" aria-label="Worlds">' + AREAS.map(function (A) {
      var mine = camp.filter(function (s) { return (s.area || 1) === A.id; }), first = mine[0], last = mine[mine.length - 1];
      if (!first) return '';
      var open = first.unlocked, won = mine.filter(function (s) { return s.cleared; }).length, stars = mine.reduce(function (n, s) { return n + num(s.stars, 0); }, 0);
      return '<button type="button" class="wd w' + A.id + (A.id === pick ? ' is-on' : '') + (open ? '' : ' is-locked') + '" data-act="world" data-id="' + A.id + '" aria-pressed="' + (A.id === pick) + '">' +
        '<svg viewBox="0 0 300 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + (WORLD_ART[A.id] || WORLD_ART[1]) + '</svg>' + (last.boss ? '<span class="wd-boss">' + foeIco(last.boss) + '</span>' : '') +
        '<span class="wd-t"><b>' + esc(A.name) + '</b><span class="wd-m">' + (open ? 'Stages ' + first.number + ' to ' + last.number : ico('lock') + 'Clear Stage ' + (first.number - 1) + ' to open') + '</span>' +
        '<span class="wd-p"><span class="wd-dots">' + mine.map(function (s) { return '<i class="' + (s.cleared ? 'on' : s.unlocked ? 'now' : '') + '"></i>'; }).join('') + '</span>' +
        '<span class="wd-s">' + ico(won === mine.length ? 'check' : 'star') + stars + ' / ' + mine.length * 3 + '</span></span></span></button>';
    }).join('') + '</div>';
  }

  function stageRef(num0, name) { return (num0 ? 'Stage ' + num0 + ' \u00b7 ' : '') + (name || ''); }

  Hud.prototype._htmlMutatorBar = function () {
    var muts = mcall('mutators') || [];
    if (!Array.isArray(muts) || !muts.length) return '';
    var active = this._activeMutators();
    var bonus = 0;
    var activeCount = 0;
    var pills = muts.map(function (m) {
      if (!m || !m.id) return '';
      var on = active.indexOf(m.id) >= 0;
      var pctVal = Math.round(num(m.coinBonus, 0) * 100);
      if (on) { bonus += num(m.coinBonus, 0); activeCount++; }
      return '<button class="mut-pill' + (on ? ' is-on' : '') + '" type="button" data-act="toggleMut" data-id="' + esc(m.id) + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(m.desc || m.name) + '">' +
        '<span class="mut-nm">' + esc(m.name || m.id) + '</span>' +
        (pctVal > 0 ? '<span class="mut-pct">+' + pctVal + '%</span>' : '') +
        '</button>';
    }).join('');
    var bonusPct = Math.round(bonus * 100);
    var allIds = muts.map(function (m) { return m && m.id; }).filter(Boolean);
    function sameSet(a, b) {
      if (a.length !== b.length) return false;
      for (var k = 0; k < a.length; k++) if (b.indexOf(a[k]) < 0) return false;
      return true;
    }
    var presets = [
      { id: 'swarm', label: 'Swarm', ids: ['ironRoots', 'swiftStride'], title: 'Iron Swarm + Bramble Rush' },
      { id: 'glass', label: 'Glass', ids: ['glassHouse', 'scarceSky'], title: 'No Guards + Dry Canopy' },
      { id: 'all', label: 'All-In', ids: allIds, title: 'Enable every mutator' }
    ].map(function (pr) {
      var on = pr.ids.length > 0 && sameSet(active, pr.ids);
      return '<button class="mut-pre' + (on ? ' is-on' : '') + '" type="button" data-act="presetMut" data-id="' + pr.id + '" title="' + esc(pr.title) + '">' + esc(pr.label) + '</button>';
    }).join('');
    var summary = activeCount > 0
      ? '<span class="mut-bonus">Active: +' + bonusPct + '% Bonus Coins</span>' +
        '<button class="mut-clear" type="button" data-act="clearMut">Clear</button>'
      : '<span class="mut-hint">Stack modifiers for extra coins on Campaign, Special &amp; Endless runs</span>';
    var seedVal = typeof this.customSeed === 'string' ? this.customSeed : '';
    var seedCtl = '<div class="seed-ctl" aria-label="Challenge Seed">' +
      '<span class="seed-lbl">Seed</span>' +
      '<input class="seed-input" type="text" data-part="seedInput" maxlength="20" placeholder="Random seed" value="' + esc(seedVal) + '"' +
        ' title="Optional deterministic seed to share or replay a run" autocomplete="off" spellcheck="false">' +
      '<button class="seed-btn" type="button" data-act="randSeed" title="Roll a random challenge seed">&#127922;</button>' +
      '<button class="seed-btn seed-clear" type="button" data-act="clearSeed" title="Clear seed">&times;</button>' +
      '</div>';
    var asc = this._ascensionTier();
    var ascMax = this._ascensionMax();
    var ascCfg = prog().ASCENSION || {};
    var hpPct = Math.round(asc * num(ascCfg.hpPerTier, 0.15) * 100);
    var coinPct = Math.round(asc * num(ascCfg.coinBonusPerTier, 0.20) * 100);
    var ascHint = asc > 0
      ? 'NG+' + asc + ' \u00b7 +' + hpPct + '% HP \u00b7 +' + coinPct + '% Coins'
      : 'NG+0 (Standard)';
    var ascCtl = '<div class="asc-ctrl" role="group" aria-label="NG+ Ascension">' +
      '<span class="asc-lbl">&#128081; Ascension</span>' +
      '<button class="asc-btn" type="button" data-act="ascDown" aria-label="Decrease Ascension"' + (asc <= 0 ? ' disabled' : '') + '>&minus;</button>' +
      '<span class="asc-val' + (asc > 0 ? ' is-on' : '') + '">NG+' + asc + '</span>' +
      '<button class="asc-btn" type="button" data-act="ascUp" aria-label="Increase Ascension"' + (asc >= ascMax ? ' disabled' : '') + '>+</button>' +
      '<span class="asc-hint">' + esc(ascHint) + '</span>' +
      '</div>';
    return '<div class="mut-bar" aria-label="Garden Modifiers">' +
      '<div class="mut-head"><span class="mut-title">&#9889; Garden Modifiers <span class="mut-sub">(Mutators)</span></span>' +
      '<span class="mut-presets" aria-label="Modifier presets">' + presets + '</span>' +
      '<span class="mut-summary">' + summary + '</span></div>' +
      '<div class="mut-pills">' + pills + seedCtl + '</div>' +
      ascCtl + '</div>';
  };

  /** The picker for the sprouts taken into special stages; only there once a player owns more than fit in the seed bar. */
  Hud.prototype._htmlLoadout = function () {
    var L = mcall('loadout');
    if (!L || !L.choice) return '';
    var full = L.ids.length >= L.max;
    return '<div class="lo-bar"><div class="lo-head"><b>Your sprouts</b><span class="lo-n' + (full ? ' is-full' : '') + '">' + L.ids.length + ' / ' + L.max + '</span><span>' +
      (full ? 'Tap one to leave it at home' : 'Tap a sprout to bring it along') + '</span></div><div class="lo-list" role="group" aria-label="Sprouts for these stages">' +
      ((BB.Save && BB.Save.data.unlockedSprouts) || []).map(function (id) {
        var on = L.ids.indexOf(id) >= 0;
        return '<button class="lo-it' + (on ? ' is-on' : full ? ' is-out' : '') + '" type="button" data-act="loadout" data-id="' + id + '" aria-pressed="' + on + '" title="' + esc(defName(id)) + '">' +
          defIco(id) + '<span>' + esc(defName(id)) + '</span>' + (on ? ico('check') : '') + '</button>';
      }).join('') + '</div></div>';
  };

  /** Winter Festival banner: the one way to its stages from the menu. `open`: shown above the event's own page. */
  function winterBanner(open) {
    var W = prog().WINTER_EVENT;
    return '<div class="winter-banner' + (open ? ' is-open' : '') + '">' +
      '<span class="wb-mark" aria-hidden="true">&#10052;&#65039;</span>' +
      '<span class="wb-text"><span class="wb-title"><b>' + esc(W.name) + '</b><span class="wb-when">' + esc(W.dates) + '</span></span>' +
      '<span class="wb-news">' + W.news.map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('') + '</span></span>' +
      '<button type="button" class="btn btn-small ' + (open ? 'btn-wood' : 'btn-dew') + ' wb-go" data-act="cat" data-id="' + (open ? 'normal' : 'winter') + '">' +
      (open ? '&#8592;&nbsp; All stages' : ico('play', 'ico') + 'Play winter stages') + '</button></div>';
  }

  /** The event's page: banner, one card per winter stage, then the sprout picker. */
  Hud.prototype._htmlWinter = function () {
    var list = mcall('eventStages') || [];
    var muts = this._activeMutators().length || this._ascensionTier() > 0 ? this._htmlMutatorBar() : ''; // never apply one unseen
    return winterBanner(true) + muts + '<div class="winter-row">' + list.map(function (s) {
      var lk = !s.unlocked;
      return '<button type="button" class="sp-card winter-card' + (lk ? ' is-locked' : '') + (s.cleared ? ' is-cleared' : '') + '" data-act="stage" data-id="' + esc(s.id) + '"' +
        (lk ? ' disabled aria-disabled="true"' : '') + '>' +
        '<span class="sp-top"><span class="sp-badge b-winter">' + esc(s.badge) + '</span><span class="sp-lv">Level ' + fmtInt(s.level) + '</span></span>' +
        '<span class="sp-name">' + esc(s.name) + (s.cleared ? starsHtml(s.stars, 'sp-stars') : '') + '</span>' +
        '<span class="sp-mid"><span class="sp-desc">' + esc(s.desc) + '</span><span class="sp-map">' + stageMap(s.id) + '</span></span>' +
        '<span class="sp-meta">' + ratingHtml(s.rating) + firstCoins(s.coins) + '</span>' +
        (lk ? '<span class="sc-foot f-lock">' + ico('lock') + 'Clear Stage ' + s.requiresNumber + ' first</span>'
          : '<span class="sc-foot ' + (s.cleared ? 'f-done">' + ico('check') + 'Replay' : 'f-play">' + ico('play') + 'Play') + '</span>') + '</button>';
    }).join('') + '</div>' + this._htmlLoadout();
  };

  /** Team picker above a world's stage cards, for its unlocked picker stages (25-30). */
  Hud.prototype._htmlStageTeam = function (camp, area) {
    var open = camp.filter(function (s) { return s.picker && s.unlocked && (s.area || 1) === area; });
    if (!open.length) return '';
    var want = this.teamPick;
    var st = open.filter(function (s) { return s.id === want; })[0] || open.filter(function (s) { return !s.cleared; })[0] || open[open.length - 1];
    var T = mcall('stageTeam', st.id);
    if (!T) return '';
    var full = T.ids.length >= T.max;
    return '<div class="lo-bar team-bar"><div class="lo-head"><b>Choose your sprouts</b><span class="lo-n' + (full ? ' is-full' : '') + '">' + T.ids.length + ' / ' + T.max + '</span><span>' +
      (full ? 'Tap one to leave it at home' : 'Tap a sprout to bring it along') + '</span></div>' +
      '<div class="team-stages" role="group" aria-label="Stage to pick for">' + open.map(function (s) {
        return '<button class="team-st' + (s.id === st.id ? ' is-on' : '') + '" type="button" data-act="teamStage" data-id="' + esc(s.id) + '" aria-pressed="' + (s.id === st.id) + '">' +
          s.number + '. ' + esc(s.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="lo-list" role="group" aria-label="Sprouts for ' + esc(st.name) + '">' + T.options.map(function (id) {
        var on = T.ids.indexOf(id) >= 0;
        return '<button class="lo-it' + (on ? ' is-on' : full ? ' is-out' : '') + '" type="button" data-act="team" data-id="' + esc(st.id) + ':' + id + '" aria-pressed="' + on + '" title="' + esc(defName(id)) + '">' +
          defIco(id) + '<span>' + esc(defName(id)) + '</span>' + (on ? ico('check') : '') + '</button>';
      }).join('') + '</div>' +
      '<div class="team-actions"><button class="btn btn-small" type="button" data-act="teamReset" data-id="' + esc(st.id) + '"' + (T.custom ? '' : ' disabled') + '>Reset to stage default</button>' +
      '<button class="btn btn-small btn-dew" type="button" data-act="stage" data-id="' + esc(st.id) + '">' + ico('play', 'ico') + 'Play stage ' + st.number + '</button></div></div>';
  };

  Hud.prototype._htmlStages = function () {
    var winter = !!(BB.Stages && BB.Stages.winterOn());
    if (this.stageCat === 'winter') {
      if (winter) return this._htmlWinter();
      this.stageCat = 'normal';
    }
    var list = mcall('stageList') || [];
    var nid = mcall('nextStageId');
    var camp = [], spec = [], endless = null, cat = this.stageCat || 'normal';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.kind === 'campaign') camp.push(s);
      else if (s.kind === 'special' && s.category === cat) spec.push(s);
      else if (s.kind === 'endless') endless = s;
    }
    var CAT = null;
    var html = (winter ? winterBanner(false) : '') + '<div class="cat-tabs" role="tablist" aria-label="Stage categories">' + (prog().STAGE_CATEGORIES || []).map(function (k) {
      if (k.id === cat) CAT = k;
      var mine = list.filter(function (x) { return x.category === k.id && x.kind !== 'endless'; });
      var won = mine.filter(function (x) { return x.cleared; }).length;
      return '<button class="cat-tab c-' + k.id + (k.id === cat ? ' is-on' : '') + '" type="button" role="tab" data-act="cat" data-id="' + k.id + '" aria-selected="' + (k.id === cat) + '">' +
        esc(k.name) + (mine.length ? '<span class="cat-n">' + (won === mine.length ? ico('check') : '') + won + ' / ' + mine.length + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    if (cat !== 'normal') html += this._htmlMutatorBar() + this._htmlLoadout();
    if (cat === 'challenge' || cat === 'expedition') return html + this._htmlChallenges(spec, CAT);
    if (cat !== 'normal') camp = [];
    var prevSprouts = [], curArea = null, AREAS = prog().AREAS || [], world = this.worldPick;
    if (camp.length && !world) camp.forEach(function (s) { if (s.id === nid) world = s.area || 1; }); // opens on the world you are in
    if (!world) world = 1;
    if (camp.length) html += worldCards(camp, AREAS, world) + this._htmlMutatorBar();
    var rl = mcall('replaysLeft');
    var replayNote = rl && isFinite(rl.cap) ? ico('replay') + 'Paid replays today: ' + rl.left + ' / ' + rl.cap : '';
    for (var c = 0; c < camp.length; c++) {
      var st = camp[c];
      var n = st.number || c + 1;
      var area = st.area || 1;
      if (area !== world) { prevSprouts = st.sprouts || []; continue; }
      if (area !== curArea) {
        if (curArea !== null) html += '</div>';
        var A = null;
        for (var ai = 0; ai < AREAS.length; ai++) if (AREAS[ai].id === area) A = AREAS[ai];
        html += secHead(esc(A ? A.name : 'Campaign'),
          area === 1 ? 'Clear stages in order. First clears grow a new sprout. Earn up to 3 stars per stage.' : esc(A && A.desc || ''),
          curArea === null ? replayNote : '');
        html += this._htmlStageTeam(camp, area);
        html += '<div class="stage-row' + (area > 1 ? ' area-' + area : '') + '">';
        curArea = area;
      }
      var locked = !st.unlocked;
      var isNext = st.id === nid && !st.cleared;
      var cls = 'stage-card' + (st.cleared ? ' is-cleared' : '') + (locked ? ' is-locked' : '') + (isNext ? ' is-next' : '') + (st.boss ? ' is-boss' : '') + (st.milestone ? ' is-milestone' : '');
      var sprouts = (st.team || st.sprouts || []).map(function (id) {
        var fresh = prevSprouts.length > 0 && prevSprouts.indexOf(id) < 0 && (st.sprouts || []).indexOf(id) >= 0;
        return defIco(id, fresh ? 'is-new' : '', defName(id) + (fresh ? ' (new in this stage)' : ''));
      }).join('');
      prevSprouts = st.sprouts || [];
      var foes = (st.newEnemies || []).filter(function (id) { return !((cfg().ENEMIES || {})[id] || {}).boss; }).slice(0, 2);
      var newRow = st.boss
        ? '<span class="sc-new sc-boss">' + ico('crown') + '<span class="nm">' + (st.bosses > 1 ? st.bosses + ' bosses' : 'Boss: ' + esc(enemyName(st.boss))) + '</span></span>'
        : (foes.length ? '<span class="sc-new"><span class="k">New:</span>' + foes.map(function (id) { return foeIco(id); }).join('') +
          '<span class="nm">' + esc(enemyName(foes[0])) + '</span></span>' : '<span class="sc-new"><span class="k">Foes:</span><span class="nm">Gloomlings</span></span>');
      var tId = !st.cleared && !st.unlocks && Object.keys(cfg().TOOLS || {}).filter(function (k) { return cfg().TOOLS[k].after === st.id; })[0];
      var reward = tId ? '<span class="sc-reward" title="First clear unlocks the ' + esc(cfg().TOOLS[tId].name) + '">' + ico('gift') + '<span>Unlocks</span><span class="def-ico sm">' + imgTag('tool-' + tId, '', 'hide', '') + '</span><span class="nm">' + esc(cfg().TOOLS[tId].name) + '</span></span>'
        : st.unlocks && !st.cleared
        ? '<span class="sc-reward" title="First clear unlocks ' + esc(defName(st.unlocks)) + '">' + ico('gift') + '<span>Unlocks</span>' + defIco(st.unlocks, 'sm') +
          '<span class="nm">' + esc(defName(st.unlocks)) + '</span></span>'
        : '<span class="sc-reward is-empty"></span>';
      var foot = locked ? '<span class="sc-foot f-lock">' + ico('lock') + 'Clear Stage ' + (st.requiresNumber || n - 1) + ' first</span>'
        : st.cleared ? '<span class="sc-foot f-done">' + ico('check') + 'Replay' + (st.best && st.best.time != null ? '<span class="best-t">Best ' + esc(fmtTime(st.best.time)) + '</span>' : '') + '</span>'
        : '<span class="sc-foot f-play">' + ico('play') + 'Play</span>';
      html += '<button class="' + cls + '" data-act="stage" data-id="' + esc(st.id) + '"' + (locked ? ' disabled aria-disabled="true"' : '') +
        ' title="' + esc('Stage ' + n + ': ' + st.name + (st.milestone ? ' (milestone)' : '') + (st.desc ? ' \u2014 ' + st.desc : '')) + '">' +
        '<span class="sc-top"><span class="sc-num">' + (st.cleared ? ico('check') : n) + '</span><span class="sc-name">' + esc(st.name) + '</span>' +
        (st.ascensionBest > 0 ? '<span class="asc-best" title="Highest Ascension cleared">NG+' + (st.ascensionBest | 0) + '</span>' : '') +
        (st.mutatorBest > 0 ? '<span class="mut-best sc-mut" title="Cleared with ' + st.mutatorBest + (st.mutatorBest === 1 ? ' mutator' : ' mutators') + '">&#9889;' + st.mutatorBest + '</span>' : '') + '</span>' +
        '<span class="sc-map">' + stageMap(st.id) + ratingHtml(st.rating) + (st.cleared ? starsHtml(st.stars, 'sc-stars') : firstCoins(st.coins)) + '</span>' +
        '<span class="sc-sprouts">' + sprouts + '</span>' + newRow + reward + foot + '</button>';
    }
    if (cat === 'normal') return html + '</div>';
    html += secHead(esc(CAT ? CAT.name : 'Stages'), esc(CAT ? CAT.desc : ''));
    var TYPES = prog().STAGE_TYPES || [];
    var typeAt = function (s) { for (var ti = 0; ti < TYPES.length; ti++) if (TYPES[ti].id === s.type) return ti; return TYPES.length; };
    spec = spec.map(function (s, i) { return { s: s, i: i }; }).sort(function (a, b) { return typeAt(a.s) - typeAt(b.s) || a.i - b.i; })
      .map(function (o) { return o.s; });
    html += '<div class="special-row' + (cat === 'sandbox' ? ' sandbox' : ' by-type') + '">';
    for (var p = 0; p < spec.length; p++) {
      var sp = spec[p];
      if (!p || spec[p - 1].type !== sp.type) {
        var T = TYPES[typeAt(sp)] || { name: 'More stages', desc: '' };
        var span = Math.min(3, spec.filter(function (x) { return x.type === sp.type; }).length);
        html += (p ? '</div>' : '') + '<div class="type-group n' + span + '"><div class="type-head" title="' + esc(T.desc) + '"><b>' + esc(T.name) + '</b><span>' + esc(T.desc) + '</span></div>';
      }
      var lk = !sp.unlocked;
      var forSale = sp.price > 0 && !sp.bought;
      var short = forSale ? sp.price - num(mcall('coins'), 0) : 0;
      var spCls = 'sp-card' + (forSale ? ' is-priced' : '') + (lk ? ' is-locked' : '') + (sp.cleared ? ' is-cleared' : '') + ' ' + badgeClass(sp.badge);
      var spFoot = forSale && sp.requiresDone ? '<span class="sp-buy"><button class="btn btn-small btn-dew" type="button" data-act="buyStage" data-id="' + esc(sp.id) + '"' +
          (short > 0 ? ' disabled title="' + esc('You need ' + fmtInt(short) + ' more coins') + '"' : '') + '>Buy ' + coinIco('sm') + fmtInt(sp.price) + '</button>' +
          (short > 0 ? '<span class="sp-short">Need ' + fmtInt(short) + ' more coins</span>' : '') + '</span>'
        : lk ? '<span class="sc-foot f-lock" title="Clear ' + esc(stageRef(sp.requiresNumber, sp.requiresName || 'the campaign')) + ' first">' + ico('lock') +
          (sp.requiresNumber ? 'Clear Stage ' + sp.requiresNumber + ' first' : 'Locked') +
          (forSale ? ', then buy for ' + coinIco('sm') + fmtInt(sp.price) : '') + '</span>'
        : sp.cleared ? '<span class="sc-foot f-done">' + ico('check') + 'Replay<span class="best-t">Cleared \u00d7' + fmtInt(sp.clears || 1) + '</span></span>'
        : '<span class="sc-foot f-play">' + ico('play') + 'Play</span>';
      // A stage for sale is a plain box: its Buy button cannot sit inside another button.
      html += (forSale ? '<div class="' + spCls + '">' : '<button class="' + spCls + '" data-act="stage" data-id="' + esc(sp.id) + '"' + (lk ? ' disabled aria-disabled="true"' : '') + '>') +
        '<span class="sp-top"><span class="sp-badge ' + badgeClass(sp.badge) + '">' + esc(sp.badge || 'Special') + '</span>' +
        '<span class="sp-lv">Level ' + fmtInt(sp.level) + '</span>' +
        (sp.ascensionBest > 0 ? '<span class="asc-best" title="Highest Ascension cleared">NG+' + (sp.ascensionBest | 0) + '</span>' : '') +
        (sp.mutatorBest > 0 ? '<span class="mut-best sc-mut" title="Cleared with ' + sp.mutatorBest + (sp.mutatorBest === 1 ? ' mutator' : ' mutators') + '">&#9889;' + sp.mutatorBest + '</span>' : '') +
        (sp.cleared ? '<span class="sc-state s-done">' + ico('check') + '</span>' : lk ? '<span class="sc-state s-lock">' + ico('lock') + '</span>' : '') + '</span>' +
        '<span class="sp-name">' + esc(sp.name) + (sp.cleared ? starsHtml(sp.stars, 'sp-stars') : '') + '</span>' +
        '<span class="sp-mid"><span class="sp-desc">' + esc(sp.desc || '') + '</span><span class="sp-map">' + stageMap(sp.id) + '</span></span>' +
        '<span class="sp-meta">' + ratingHtml(sp.rating) + firstCoins(sp.coins) + '</span>' +
        (sp.boss ? '<span class="sp-boss">' + foeIco(sp.boss, 'sm') + '<span>' + (sp.bosses > 1 ? sp.bosses + ' bosses, last: ' : 'Wave 5 boss: ') + '<b>' + esc(enemyName(sp.boss)) + '</b></span></span>' : '') +
        (sp.price > 0 && sp.bought ? '<span class="sp-bought">' + ico('check') + 'Bought</span>' : '') +
        spFoot + (forSale ? '</div>' : '</button>');
    }
    if (cat !== 'sandbox') return html + (spec.length ? '</div>' : '') + '</div>';
    html += this._htmlDaily();
    // Endless card: the sprouts it takes, then the button plus the best runs beside it
    var lo = mcall('loadout');
    var team = lo ? '<span class="end-team"><span class="k">You bring</span>' + lo.ids.map(function (id) { return defIco(id, '', defName(id)); }).join('') +
      (lo.choice ? '<button class="btn btn-wood btn-small" type="button" data-act="pickSprouts">Change sprouts</button>' : '') + '</span>' : '';
    var best = mcall('endlessBest') || [];
    var bl = best.length ? '<ol class="best-list">' + best.slice(0, 3).map(function (b, k) {
      return '<li' + (k === 0 ? ' class="top"' : '') + '><span class="rk">' + (k + 1) + '</span><b>' + fmtInt(b.waves) + '</b>&nbsp;waves<span class="tm">' + esc(fmtTime(b.time)) + '</span></li>';
    }).join('') + '</ol>' : '<div class="best-none">No runs yet. Set the first record!</div>';
    html += '<div class="sp-card endless">' +
      '<span class="sp-top"><span class="sp-badge b-endless">' + ico('infinity') + 'Survival</span><span class="sp-lv">Always open</span></span>' +
      '<span class="sp-name">' + esc((endless && endless.name) || 'Endless Survival') + '</span>' +
      team +
      '<span class="end-row"><span class="end-best"><span class="k">Best runs</span>' + bl + '</span>' +
      '<span class="end-go"><span class="sp-desc">Beat your best run!</span>' +
      '<span class="end-btns">' +
        '<button class="btn btn-dew btn-small btn-endless" data-act="stage" data-id="' + esc((endless && endless.id) || 'endless') + '">' +
          ico('play', 'ico') + 'Survive</button>' +
        '<button class="btn btn-wood btn-small btn-lb" type="button" data-act="leaderboard" title="View global leaderboards">' +
          ico('trophy', 'ico') + 'Leaderboard</button>' +
      '</span></span></span>' +
      '</div>';
    // Garden Sandbox launch card
    var sbCfg = prog().SANDBOX || {};
    var sbName = sbCfg.name || 'Garden Sandbox';
    var sbDesc = sbCfg.desc || 'Test any sprout loadout with unlimited dew, on-demand enemy spawns, and targeting controls.';
    html += '<div class="sp-card sb-card">' +
      '<span class="sp-top"><span class="sp-badge b-sandbox">&#129514; Sandbox</span><span class="sp-lv">Free Play</span></span>' +
      '<span class="sp-name">&#129514; ' + esc(sbName) + '</span>' +
      '<span class="sp-desc">' + esc(sbDesc) + '</span>' +
      '<span class="sb-foot">' +
        '<button class="btn btn-small btn-sandbox" type="button" data-act="sandbox">' + ico('play', 'ico') + 'Play Sandbox</button>' +
      '</span>' +
      '</div>';
    html += '</div>';
    return html;
  };

  /** Challenges page: one large card per world, with its map, rules, difficulty choice and reward. */
  // Expeditions: how a goal was missed (game.loseReason)
  var LOST_WHY = {
    nightfall: ['Night has fallen!', 'The crystals did not shine in time', 'More shooters in a crystal\u2019s lane wake it sooner. Keep Gloomlings off its tile.'],
    guardian: ['The Guardian Bloom is gone!', 'The Gloomlings ate it', 'Its scent lures them in from the lanes beside it. Guard those lanes too.'],
    rifts: ['The garden tore apart!', 'Five rifts stayed open too long', 'An Ember Gourd next to a rift closes it at once.'],
    sunset: ['The sun has set!', 'The cart was not full', 'Golden crops count double. Pop Gloomlings before they reach the beds.']
  };

  Hud.prototype._htmlChallenges = function (list, CAT) {
    var self = this, forms = {}, won = list.filter(function (s) { return s.cleared; }).length;
    (mcall('forms') || []).forEach(function (f) { forms[f.id] = f; });
    return secHead(esc(CAT.name), esc(CAT.desc), won + ' / ' + list.length + ' cleared') + '<div class="ch-grid">' + list.map(function (s) {
      var f = forms[s.form], open = s.unlocked, levels = mcall('difficulties', s.id) || [];
      var pick = (self.levelPick || {})[s.id] || 'standard', cur = levels.filter(function (l) { return l.id === pick; })[0] || {};
      var state = !open ? '<span class="ch-state st-lock">' + ico('lock') + 'Locked</span>'
        : s.stars >= 3 ? '<span class="ch-state st-perfect">' + ico('star') + 'Perfect</span>'
        : s.cleared ? '<span class="ch-state st-done">' + ico('check') + 'Cleared</span>' : '<span class="ch-state st-new">New</span>';
      var conds = open ? '' : '<ul class="ch-need">' +
        '<li class="' + (s.requiresDone ? 'ok' : '') + '">' + ico(s.requiresDone ? 'check' : 'lock') + 'Clear ' + esc(stageRef(s.requiresNumber, s.requiresName)) + '</li>' +
        (s.need ? '<li class="' + (s.need.have >= s.need.goal ? 'ok' : '') + '">' + ico(s.need.have >= s.need.goal ? 'check' : 'lock') + esc(s.need.text) + ' (' + s.need.have + ' / ' + s.need.goal + ')</li>' : '') + '</ul>';
      var chips = open ? '<div class="ch-levels" role="group" aria-label="Difficulty">' + levels.map(function (l) {
        return '<button type="button" class="ch-lv l-' + l.id + (l.id === pick ? ' is-on' : '') + '" data-act="level" data-id="' + s.id + ':' + l.id + '" aria-pressed="' + (l.id === pick) + '"' +
          (l.open ? '' : ' disabled') + ' title="' + esc(l.open ? l.desc : 'Clear this stage on Standard first') + '">' + (l.done ? ico('check') : l.open ? '' : ico('lock')) + esc(l.name) + '</button>';
      }).join('') + '</div><div class="ch-hint">' + esc(cur.desc || '') + '</div>' : '';
      var reward = f ? '<div class="ch-reward' + (f.rank ? ' is-got' : '') + '"><span class="def-ico">' + imgTag(f.art, '', 'def', f.name) + '</span><span class="ch-rt"><b>' + esc(f.name) + '</b><span>' +
        esc(f.rank === 0 ? 'Clear to grow this form of ' + defName(f.sprout) : f.rank === 1 ? 'Grown. 3 stars perfect it' : 'Perfected') + '</span></span>' + firstCoins(Math.round(s.coins * (cur.coins || 1) / 5) * 5) + '</div>' : '';
      return '<article class="ch-card t-' + esc(s.type) + (open ? '' : ' is-locked') + (s.cleared ? ' is-cleared' : '') + '">' +
        '<div class="ch-banner">' + stageMap(s.id) + '<span class="sp-badge">' + esc(s.badge) + '</span>' + state + '<span class="ch-foes">' + (s.boss ? foeIco(s.boss) : '') + '</span></div>' +
        '<div class="ch-body"><div class="ch-title"><b>' + esc(s.name) + '</b>' + starsHtml(s.stars, 'sp-stars') + '</div>' +
        '<div class="ch-line">' + ratingHtml(s.rating) + '<span>' + ico('flag') + esc(s.win) + '</span></div>' +
        (s.lose ? '<div class="ch-line ch-lose"><span>' + ico('warn') + esc(s.lose) + '</span></div>' : '') +
        '<p>' + esc(s.desc) + '</p>' + (s.lends ? '<div class="ch-lend">' + defIco(s.lends, 'sm') + '<span>Lends you ' + esc(defName(s.lends)) + ' for this stage</span></div>' : '') + conds + reward + chips +
        '<button type="button" class="btn btn-small ch-play' + (s.cleared ? ' btn-dew' : '') + '" data-act="stage" data-id="' + esc(s.id) + '"' + (open ? '' : ' disabled') + '>' +
        ico(!open ? 'lock' : s.cleared ? 'replay' : 'play', 'ico') + (!open ? 'Locked' : s.cleared ? 'Replay' : 'Play') +
        (s.cleared && s.best && s.best.time != null ? '<span class="best-t">Best ' + esc(fmtTime(s.best.time)) + '</span>' : '') + '</button></div></article>';
    }).join('') + '</div>';
  };

  /** Garden Collection: totals, every evolved form with what it takes, and the Gloomlings met so far. */
  Hud.prototype._htmlCollection = function () {
    var view = this.collView || 'album', totals = mcall('collection') || [], forms = mcall('forms') || [], d = BB.Save.data;
    var tabs = '<div class="cat-tabs coll-tabs" role="tablist" aria-label="Collection pages">' + [['album', 'Album'], ['mastery', 'Mastery'], ['museum', 'Museum'], ['codex', 'Boss Codex'], ['feats', 'Achievements']].map(function (k) {
      return '<button class="cat-tab c-' + k[0] + (k[0] === view ? ' is-on' : '') + '" type="button" role="tab" data-act="coll" data-id="' + k[0] + '" aria-selected="' + (k[0] === view) + '">' + k[1] + '</button>';
    }).join('') + '</div>';
    if (view === 'mastery') return tabs + this._htmlMastery();
    if (view === 'museum') return tabs + this._htmlMuseum();
    if (view === 'codex') return tabs + this._htmlCodex();
    if (view === 'feats') return tabs + this._htmlAchievements();
    var html = tabs + secHead('Garden Collection', 'Everything your garden has grown and met.') + '<div class="gc-totals">' + totals.map(function (t) {
      var full = t.have >= t.goal;
      return '<div class="gc-total' + (full ? ' is-full' : '') + '"><b>' + fmtInt(t.have) + '<small> / ' + fmtInt(t.goal) + '</small></b><span>' + esc(t.name) + '</span><i class="gc-bar"><i style="width:' + pct(t.have, t.goal) + '%"></i></i></div>';
    }).join('') + '</div>';
    html += secHead('Evolved forms', 'A form changes how a sprout fights. Wear it, or keep the original.') + '<div class="gc-forms">' + forms.map(function (f) {
      var have = d.unlockedSprouts.indexOf(f.sprout) >= 0;
      return '<div class="gc-form r' + f.rank + (f.worn ? ' is-worn' : '') + '"><div class="gc-evo"><span class="def-ico">' + imgTag('def-' + f.sprout, '', 'def', defName(f.sprout)) + '</span><span class="gc-arrow" aria-hidden="true">&#9654;</span>' +
        '<span class="def-ico gc-art">' + imgTag(f.art, '', 'def', f.name) + '</span></div>' +
        '<div class="gc-t"><b>' + esc(f.name) + (f.rank > 1 ? '<em>' + ico('star') + 'Perfected</em>' : '') + '</b><span class="gc-from">Form of ' + esc(defName(f.sprout)) + '</span>' +
        '<span class="gc-eff">' + esc(f.label) + '</span>' +
        (f.nextLabel ? '<span class="gc-next">Perfected: ' + esc(f.nextLabel) + '</span>' : '') +
        (f.need ? '<span class="gc-need">' + ico(f.rank ? 'star' : 'lock') + esc(f.need) + '</span>' : '') +
        (f.rank ? '<button type="button" class="btn btn-small ' + (f.worn ? 'btn-wood' : 'btn-dew') + '" data-act="wear" data-id="' + f.sprout + ':' + (f.worn ? '' : f.id) + '"' + (have ? '' : ' disabled') + '>' +
          (!have ? 'Grow ' + esc(defName(f.sprout)) + ' first' : f.worn ? 'Wear the original' : 'Wear this form') + '</button>' : '') + '</div></div>';
    }).join('') + '</div>';
    return html;
  };

  /** Garden Mastery: every sprout with its level, and the looks of the one picked. */
  Hud.prototype._htmlMastery = function () {
    var list = mcall('mastery') || [];
    if (!list.length) return '';
    var self = this, cur = list.filter(function (s) { return s.id === self.mastId; })[0] ||
      list.slice().sort(function (a, b) { return b.xp - a.xp; })[0]; // opens on the sprout played most
    function wornOf(s, kind) { var x = s.levels.filter(function (l) { return l.worn && l.kind === kind; })[0]; return x ? x.id : ''; }
    function dots(n) { var o = ''; for (var i = 0; i < 5; i++) o += '<i' + (i < n ? ' class="on"' : '') + '></i>'; return '<span class="ms-dots" aria-hidden="true">' + o + '</span>'; }
    var html = secHead('Garden Mastery', 'Sprouts learn in every match you plant them in. Mastery changes how they look, never how they fight.');
    html += '<div class="ms-wrap"><div class="ms-grid">' + list.map(function (s) {
      return '<button type="button" class="ms-tile lv' + s.level + (s.id === cur.id ? ' is-on' : '') + (s.open ? '' : ' is-locked') + '" data-act="mastery" data-id="' + s.id + '" aria-pressed="' + (s.id === cur.id) + '">' +
        lookIco(s.id, wornOf(s, 'skin'), wornOf(s, 'fx')) + '<b>' + esc(s.name) + '</b>' + dots(s.level) + '<span class="ms-lv">' + (s.open ? 'Level ' + s.level : 'Not grown yet') + '</span></button>';
    }).join('') + '</div>';
    var M = prog().MASTERY || {}, skin = wornOf(cur, 'skin'), fx = wornOf(cur, 'fx');
    html += '<div class="ms-detail"><div class="ms-hero">' + lookIco(cur.id, skin, fx, 'xl', cur.name) + '<div><h4>' + esc(cur.name) + '</h4>' + dots(cur.level) +
      '<div class="ms-xp"><i style="width:' + (cur.goal ? pct(cur.xp - cur.from, cur.goal - cur.from) : 100) + '%"></i></div>' +
      '<span class="ms-xpt">' + (cur.goal ? fmtInt(cur.xp) + ' / ' + fmtInt(cur.goal) + ' experience to level ' + (cur.level + 1) : 'Fully mastered') + '</span>' +
      '<span class="ms-how">Each planting teaches ' + num(M.perPlant, 0) + ' (up to ' + num(M.plantCap, 0) + ' plantings a match). A win adds ' + num(M.win, 0) + '.</span></div></div>';
    html += '<div class="ms-levels">' + cur.levels.map(function (l) {
      return '<div class="ms-row' + (l.have ? ' is-got' : '') + (l.worn ? ' is-worn' : '') + '">' + lookIco(cur.id, l.kind === 'skin' ? l.id : '', l.kind === 'fx' ? l.id : '') +
        '<div class="ms-rt"><b>' + l.level + '. ' + esc(l.name) + '</b><span>' + esc(l.desc) + '</span></div>' +
        (l.have ? '<button type="button" class="btn btn-small ' + (l.worn ? 'btn-wood' : 'btn-dew') + '" data-act="look" data-id="' + cur.id + ':' + l.kind + ':' + (l.worn ? '' : l.id) + '">' + (l.worn ? 'Take off' : 'Wear') + '</button>'
          : '<span class="ms-need">' + ico('lock') + fmtInt(l.xp) + ' exp<em>' + coinIco('sm') + '+' + fmtInt(l.coins) + '</em></span>') + '</div>';
    }).join('') + '</div></div></div>';
    return html;
  };

  /** Garden Museum: relics from Expeditions and an exhibit for every Gloomling. */
  Hud.prototype._htmlMuseum = function () {
    var mu = mcall('museum') || { relics: [], foes: [] }, got = mu.relics.filter(function (r) { return r.have; }).length;
    var html = secHead('Relics', 'Clear an Expedition for the first time to bring its relic home.', got + ' / ' + mu.relics.length) + '<div class="mu-relics">' + mu.relics.map(function (r) {
      return '<div class="mu-relic' + (r.have ? '' : ' is-locked') + '"><span class="mu-case">' + imgTag(r.id, '', 'hide', r.have ? r.name : '') + '</span><b>' + (r.have ? esc(r.name) : '???') + '</b>' +
        '<span>' + (r.have ? esc(r.lore) : 'Clear ' + esc(r.stageName)) + '</span></div>';
    }).join('') + '</div>';
    var total = mu.foes.reduce(function (n, f) { return n + f.popped; }, 0), T = (prog().MUSEUM || {}).tiers || [];
    html += secHead('Exhibits', 'Pop more of a Gloomling to improve its portrait: ' + T.map(function (t) { return t.name + ' at ' + t.pops; }).join(', ') + '.', fmtInt(total) + ' popped');
    return html + '<div class="gc-foes mu-foes">' + mu.foes.map(function (f) {
      return '<div class="gc-foe t' + f.tier + (f.met ? '' : ' is-new') + (f.boss ? ' is-boss' : '') + '"' + (f.met ? ' title="' + esc(ENEMY_BLURBS[f.id] || '') + '"' : '') + '>' +
        '<span class="mu-frame">' + (f.met ? foeIco(f.id) : '<span class="gc-q" aria-hidden="true">?</span>') + '</span><span class="mu-n">' + (f.met ? esc(f.name) : 'Not met') + '</span>' +
        (f.met ? '<span class="mu-c">' + (f.next ? fmtInt(f.popped) + ' / ' + fmtInt(f.next) : fmtInt(f.popped) + ' popped') + '</span>' + (f.tier ? '<em>' + esc(f.tierName) + '</em>' : '') : '') + '</div>';
    }).join('') + '</div>';
  };

  /** Boss Codex: story, abilities, advice and your record against every boss. */
  Hud.prototype._htmlCodex = function () {
    var list = mcall('bossCodex') || [], E = cfg().ENEMIES || {}, beat = list.filter(function (b) { return b.beaten; }).length;
    return secHead('Boss Codex', 'A page fills in when you first meet the boss.', beat + ' / ' + list.length + ' beaten') + '<div class="bc-list">' + list.map(function (b) {
      var e = E[b.type] || {}, where = b.stages.slice(0, 3).join(', ') + (b.stages.length > 3 ? ' and ' + (b.stages.length - 3) + ' more' : '');
      return '<article class="bc' + (b.beaten ? ' is-beaten' : '') + (b.met ? '' : ' is-locked') + '"><div class="bc-art">' + foeIco(b.type) + (b.beaten ? '<span class="bc-stamp">Beaten</span>' : '') + '</div><div class="bc-t">' +
        '<h4>' + (b.met ? esc(b.name) + '<small>' + esc(b.title) + '</small>' : 'Unknown boss') + '</h4>' +
        (b.met ? '<p class="bc-lore">' + esc(b.lore) + '</p><ul>' + b.abilities.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul><p class="bc-tip">' + ico('sprout') + '<span>' + esc(b.tip) + '</span></p>' : '') +
        '<div class="bc-facts">' + (b.met ? '<span>Health ' + fmtInt(e.hp) + '</span>' + (e.armor ? '<span>Crown ' + fmtInt(e.armor.hp) + '</span>' : '') +
          (b.times ? '<span>Beaten ' + fmtInt(b.times) + '\u00d7</span>' : '') + (b.best ? '<span>Fastest fight ' + esc(fmtTime(b.best)) + '</span>' : '') : '') +
          '<span>Found in ' + esc(where) + '</span></div></div></article>';
    }).join('') + '</div>';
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
      html += '<div class="' + cls + '" data-key="upg:' + esc(id) + '" data-act="upgInfo" data-id="' + esc(id) + '" title="See before and after">' +
        '<div class="upg-art">' + defIco(id, 'xl') + '<span class="pips" title="Tier ' + tier + ' of ' + max + '">' + pips + '</span></div>' +
        '<div class="upg-main">' +
          '<div class="upg-top"><span class="upg-name">' + esc(info.name || defName(id)) + '</span><span class="upg-tier">Tier ' + tier + '/' + max + '</span>' +
            '<button class="upg-more" data-act="upgInfo" data-id="' + esc(id) + '" aria-label="' + esc((info.name || defName(id)) + ': compare stats') + '">i</button></div>' +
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
    html += this._htmlContracts();
    html += secHead('Milestones', 'One-time rewards for big achievements.');
    html += '<div class="task-grid">' + miles.map(card).join('') + '</div>';
    html += this._htmlAchievements();
    return html;
  };

  Hud.prototype._htmlContracts = function () {
    var list = mcall('contracts') || [];
    if (!Array.isArray(list) || !list.length) return '';
    var doneCount = 0;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].done) doneCount++;
    var self = this;
    var cards = list.map(function (c) {
      if (!c) return '';
      var state = c.claimed ? ' is-claimed' : c.done ? ' is-ready' : '';
      var act = c.claimed
        ? '<span class="claimed">' + ico('check') + 'Claimed</span>'
        : c.done
          ? '<button class="btn btn-small btn-claim" type="button" data-act="claimContract" data-id="' + esc(c.id) + '">Claim</button>'
          : '<span class="ct-status">Active</span>';
      return '<div class="ct-card' + state + self._fx('ct:' + c.id) + '" data-key="ct:' + esc(c.id) + '">' +
        '<div class="ct-top">' +
          '<span class="ct-tag">' + esc(c.tag || 'Contract') + '</span>' +
          '<span class="ct-title">' + esc(c.title || c.id) + '</span>' +
          '<span class="reward">' + coinIco('sm') + fmtInt(c.reward) + '</span>' +
        '</div>' +
        '<div class="ct-desc">' + esc(c.desc || '') + '</div>' +
        '<div class="ct-foot">' + act + '</div>' +
      '</div>';
    }).join('');
    return secHead('&#9889; Challenge Contracts', 'One-time tactical challenges completed on stage victory.', doneCount + ' / ' + list.length) +
      '<div class="ct-list">' + cards + '</div>';
  };

  Hud.prototype._htmlGarden = function () {
    var g = mcall('garden') || { plots: [], crops: [] };
    var plots = Array.isArray(g.plots) ? g.plots : [], crops = g.crops || [];
    this._gardenSig = gardenSig(plots);
    var coins = num(mcall('coins'), 0), cost = g.nextPlotCost, potBuy = '<span>Pots ' + plots.length + '/' + num(g.maxPlots, plots.length) + '</span>';
    if (cost != null) {
      potBuy += '<button class="btn btn-small btn-buy" data-act="buyPlot"' + (coins < cost ? ' disabled title="Need ' + fmtInt(cost - coins) + ' more coins"' : '') +
        '>Buy a pot<span class="cost">' + coinIco('sm') + fmtInt(cost) + '</span></button>';
    }
    var ready = 0, thirsty = 0, i;
    for (i = 0; i < plots.length; i++) { if (plots[i].state === 'READY') ready++; else if (plots[i].state === 'THIRSTY') thirsty++; }
    var html = secHead('Coin Garden', 'Win or buy seeds, plant and water them, then sell the full-grown crop.',
      (ready ? '<span class="ready-n">' + ready + ' ready to sell!</span>' : (thirsty ? '<span class="ready-n is-water">' + thirsty + ' need water</span>' : '')) + potBuy);
    html += '<div class="plots">';
    for (i = 0; i < plots.length; i++) html += plots[i].state === 'EMPTY' ? this._htmlSeeds(i, crops) : this._htmlPlot(i, plots[i]);
    html += '</div>';
    html += '<div class="garden-note">' + coinIco('sm') + '<span>Gloomlings drop up to 2 free seed packets per stage. Crops grow while you play; a thirsty crop waits for water and never dies.</span></div>';
    return html;
  };

  /** Empty plot: choose a seed. */
  Hud.prototype._htmlSeeds = function (i, crops) {
    var html = '<div class="plot s-empty' + this._fx('plot:' + i) + '"><span class="plot-title">Choose a seed</span><div class="seeds">';
    crops.forEach(function (c) {
      var name = defName(c.id), have = c.free ? 'Free' : (c.seeds ? '\u00d7' + fmtInt(c.seeds) : 'Buy ' + coinIco('sm') + fmtInt(c.seedCost)), can = c.canPlant || c.canBuy;
      html += '<button class="seed" data-act="seed" data-id="' + i + ':' + esc(c.id) + '"' + (can ? '' : ' disabled title="Not enough coins. Gloomlings also drop these seed packets in battle"') +
        ' aria-label="' + esc('Plot ' + (i + 1) + ': plant ' + name + ', ' + (c.free ? 'free' : c.seeds ? c.seeds + ' seeds left' : 'buy the seed for ' + c.seedCost + ' coins') + ', grows in ' +
          fmtTime(c.growSeconds) + ', sells for ' + c.sell + ' coins') + '">' + defIco(c.id) +
        '<span class="seed-info"><b>' + esc(name) + '</b><span>' + ico('clock') + fmtTime(c.growSeconds) + '</span></span>' +
        '<span class="seed-deal"><span class="seed-cost">' + have + '</span><span class="seed-sell">Sells ' + coinIco('sm') + fmtInt(c.sell) + '</span></span></button>';
    });
    return html + '</div></div>';
  };

  /** Planted plot: growing, thirsty or ready to sell. */
  Hud.prototype._htmlPlot = function (i, p) {
    var s = p.state, name = esc(defName(p.crop)), title, sub, act;
    if (s === 'READY') {
      title = name + ' is full-grown!';
      sub = '<span class="plot-coins">Worth ' + coinIco('sm') + fmtInt(p.sell) + '</span>';
      act = '<span class="plot-act a-harvest">' + coinIco('sm') + 'Sell for ' + fmtInt(p.sell) + '</span>';
    } else if (s === 'THIRSTY') {
      title = name + ' is thirsty';
      sub = '<span class="plot-hint">Water it to keep it growing</span>';
      act = '<span class="plot-act a-water">' + imgTag('pickup-dew', 'drop', 'hide') + 'Water</span>';
    } else {
      title = name + ' \u00b7 stage ' + (p.stage + 1) + ' of ' + p.stages;
      sub = '<span class="plot-time" data-plot-time="' + i + '">' + fmtTime(Math.ceil(num(p.remaining, 0))) + ' left</span>';
      act = '<span class="plot-act a-wait">' + ico('clock') + (p.stage < p.stages - 1 ? 'Until next water' : 'Until full-grown') + '</span>';
    }
    // a seedling first, then the crop itself, bigger at every stage
    var size = s === 'READY' ? 4 : p.stage + 1;
    var art = size === 1 ? imgTag('plot-sprout', '', 'plot')
      : imgTag('plot-empty', '', 'plot') + imgTag('def-' + p.crop, 'crop g' + size, 'hide');
    return '<button class="plot s-' + s.toLowerCase() + this._fx('plot:' + i) + '" data-act="plot" data-id="' + i + '"' +
      (s === 'GROWING' ? ' aria-disabled="true"' : '') + ' title="Plot ' + (i + 1) + ': ' + title + '">' +
      '<span class="plot-art">' + art + (s === 'THIRSTY' ? imgTag('pickup-dew', 'need', 'hide') : '') + (s === 'READY' ? '<span class="sparkle"></span>' : '') + '</span>' +
      '<span class="plot-title">' + title + '</span>' +
      '<span class="plot-sub">' + sub + '</span>' +
      '<span class="plot-bar"><i data-plot-bar="' + i + '" style="width:' + pct(num(p.progress, 0), 1) + '%"></i></span>' +
      act + '</button>';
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

  function bestComboOf(lr, g) {
    var v = (lr && lr.maxCombo) || (g && g.stats && g.stats.maxCombo) || 0;
    return Math.max(0, Math.floor(num(v, 0)));
  }

  function comboStatHtml(maxCombo) {
    if (!(maxCombo >= 3)) return '';
    return '<div class="stat stat-combo" style="grid-column:1/-1"><div class="k">Best combo</div><div class="v">\uD83D\uDD25 ' + esc(maxCombo + 'x') + '</div></div>';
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

  function seedCopyBtn(seed) {
    var s = seed != null && seed !== '' && seed !== 0 ? String(seed) : '';
    if (!s) return '';
    return '<button class="btn btn-wood btn-small btn-seed" data-act="copySeed" data-id="' + esc(s) + '" title="Copy run seed">Seed #' + esc(s) + '</button>';
  }

  Hud.prototype._copySeed = function (seed, el) {
    var text = String(seed == null ? '' : seed);
    if (!text) return;
    var copied = false;
    try {
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        var p = navigator.clipboard.writeText(text);
        if (p && typeof p.catch === 'function') p.catch(function () {});
        copied = true;
      }
    } catch (e) { copied = false; }
    if (!copied) {
      try {
        var doc = window.document;
        if (doc && doc.createElement && doc.body) {
          var ta = doc.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          ta.style.pointerEvents = 'none';
          doc.body.appendChild(ta);
          ta.select();
          try { doc.execCommand('copy'); } catch (e2) { /* ignore */ }
          doc.body.removeChild(ta);
        }
      } catch (e3) { /* ignore */ }
    }
    try {
      if (BB.Audio && typeof BB.Audio.play === 'function') BB.Audio.play('seedCopy');
      else sfx('select');
    } catch (e4) { sfx('select'); }
    if (el && el.nodeType === 1) {
      if (!el._bbOrigText) el._bbOrigText = el.textContent;
      el.textContent = 'Copied!';
      if (el._bbCopyTimer) clearTimeout(el._bbCopyTimer);
      el._bbCopyTimer = setTimeout(function () {
        el._bbCopyTimer = null;
        if (el && el._bbOrigText) el.textContent = el._bbOrigText;
      }, 1400);
    }
  };

  Hud.prototype._fillWon = function () {
    var scr = this.screens.WON;
    if (!scr) return;
    var g = this.game || {};
    var s = g.stats || {};
    var time = num(s.time, num(g.time, 0));
    var lr = this._result();
    var maxCombo = bestComboOf(lr, g);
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
        body.innerHTML = '<div class="panel-inner"><div class="stats">' + this._statsBlock() + comboStatHtml(maxCombo) + '</div>' +
          '<div class="best">' + (best && typeof best.time === 'number'
            ? 'Best clear time: <strong>' + esc(fmtTime(best.time)) + '</strong>' + (this.wonWasNew ? '<span class="badge">New best!</span>' : '')
            : '') + '</div></div>';
      }
      var classicBtns = ['<button class="btn btn-big" data-act="restart" data-primary="1">&#8635;&nbsp; Play again <kbd class="kbd-hint">R</kbd></button>'];
      var classicSeed = seedCopyBtn(g && g.seed);
      if (classicSeed) classicBtns.push(classicSeed);
      if (hasMenu) classicBtns.push('<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>');
      this._fillButtons(scr, classicBtns);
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
          '<span class="rs-hint">' + (lr.stars >= 3 ? 'Perfect garden!' : lr.stars === 2 && lr.difficulty === 'gentle' ? 'Play on Standard for the third star' : lr.stars === 2 ? 'Lose no sprout for the third star' : 'Keep every house guard for a second star') +
          '</span></div>');
      }
    }
    if (subEl) subEl.textContent = boss ? 'The ' + enemyName(boss) + ' has been defeated!' :
      (lr.mode === 'special' ? (r && r.difficulty ? (r.category === 'expedition' ? 'Goal reached on ' : 'A Challenge conquered on ') + (BB.Stages.difficultyOf(BB.Stages.get(lr.stageId), lr.difficulty) || {}).name + '.' : 'A special stage conquered.') : (lr.stageName || label) + ' is safe. Every Gloomling was sent packing.');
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
    var tool = lr.newTool && (cfg().TOOLS || {})[lr.newTool];
    if (tool) right += '<div class="new-sprout new-relic"><div class="ns-burst">' + imgTag('tool-' + lr.newTool, 'ns-relic', 'hide', tool.name) + '</div><div class="ns-text"><div class="ns-k">' + ico('star') + 'New Star Tool!</div>' +
      '<div class="ns-name">' + esc(tool.name) + '</div><div class="ns-blurb">' + esc(tool.blurb) + '</div><div class="ns-hint">One charge in every stage but the Daily. Button on the left, or press ' + tool.key + '.</div></div></div>';
    (lr.newForms || []).forEach(function (nf) {
      var f = (mcall('forms') || []).filter(function (x) { return x.id === nf.id; })[0];
      if (!f) return;
      right += '<div class="new-sprout new-form"><div class="ns-burst"><span class="def-ico xxl">' + imgTag(f.art, '', 'def', f.name) + '</span></div>' +
        '<div class="ns-text"><div class="ns-k">' + ico('star') + (f.rank > 1 ? 'Form perfected!' : 'New form grown!') + '</div><div class="ns-name">' + esc(f.name) + '</div>' +
        '<div class="ns-blurb">' + esc(f.label) + '</div><div class="ns-hint">' + (f.worn ? defName(f.sprout) + ' wears it now. Change it in Collection.' : 'Wear it in Collection.') + '</div></div></div>';
    });
    var nu = Array.isArray(lr.newlyUnlockedStages) ? lr.newlyUnlockedStages : [];
    if (nu.length) {
      right += '<div class="new-stages"><span class="k">' + ico('flag') + 'Now open</span>' + nu.slice(0, 5).map(function (id) {
        return '<span class="ns-chip">' + esc(this._stageLabel(id)) + '</span>';
      }, this).join('') + (nu.length > 5 ? '<span class="ns-chip">+' + (nu.length - 5) + ' more</span>' : '') + '</div>';
    }
    if (lr.relic) right += '<div class="new-sprout new-relic"><div class="ns-burst">' + imgTag(lr.relic.id, 'ns-relic', 'hide', lr.relic.name) + '</div><div class="ns-text"><div class="ns-k">' + ico('star') + 'Relic found!</div>' +
      '<div class="ns-name">' + esc(lr.relic.name) + '</div><div class="ns-blurb">' + esc(lr.relic.lore) + '</div></div></div>';
    (lr.bossesBeaten || []).forEach(function (id) {
      right += '<div class="boss-first">' + foeIco(id) + '<span><b>' + esc(enemyName(id)) + ' beaten for the first time</b>New page in the Boss Codex</span></div>';
    });
    right += contractsWonBox(lr);
    var boxes = (lr.newSprout ? 1 : 0) + (lr.newForms || []).length + (nu.length ? 1 : 0) + (lr.relic ? 1 : 0) + (tool ? 1 : 0) + (lr.bossesBeaten || []).length, left = '';
    if (boxes > 1) left = masteryBox(lr, 3); // a big night: keep both columns about as tall
    else right += masteryBox(lr, boxes ? 3 : 5);
    if (!right) {
      right = '<div class="tip-card">' + ico('upgrade') + '<div><b>Spend your coins</b><span>Visit Upgrades in the menu to make your sprouts stronger for the next stage.</span></div></div>';
    }
    if (body) {
      body.innerHTML = '<div class="result-grid">' +
        '<div class="rg-col"><div class="stats stats-3">' + statHtml('Time', fmtTime(num(lr.time, time))) + statHtml('Popped', num(s.kills, 0)) +
          statHtml('Planted', num(s.planted, 0)) + comboStatHtml(maxCombo) + '</div>' + coinsBox(lr) + mutatorTagsBox(lr) + seedsBox(lr) + left + '</div>' +
        '<div class="rg-col">' + right + '</div></div>';
      wireImgs(body);
    }
    var btns = [];
    var nextOk = !lr.daily && !!(lr.nextStageId && lr.nextStageId !== lr.stageId && meta() && mcall('isStageUnlocked', lr.nextStageId) !== false);
    if (nextOk) btns.push('<button class="btn btn-big btn-next" data-act="next" data-primary="1"><span class="pl-main">&#9654;&nbsp; Continue</span>' +
      '<span class="pl-sub">' + esc(this._stageLabel(lr.nextStageId)) + '</span></button>');
    btns.push('<button class="btn btn-wood" data-act="replay"' + (nextOk ? '' : ' data-primary="1"') + '>' + ico('replay', 'ico') + 'Replay <kbd class="kbd-hint">R</kbd></button>');
    var wonSeed = seedCopyBtn((lr && lr.seed) || (g && g.seed));
    if (wonSeed) btns.push(wonSeed);
    if (hasMenu) btns.push('<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>');
    this._fillButtons(scr, btns);
    if (lr.newSprout || tool || nu.length || (lr.newForms || []).length) {
      var self = this, runId = lr.runId;
      setTimeout(function () { var cur = self._result(); if (self.shownScreen === 'WON' && cur && cur.runId === runId) sfx('unlock'); }, 1100);
    }
  };

  /** What each sprout learned in this match, the biggest news first ('' when nothing). */
  function masteryBox(lr, most) {
    var list = (lr && lr.mastery) || [], all = mcall('mastery') || [];
    if (!list.length) return '';
    return '<div class="mb"><span class="k">' + ico('sprout') + 'Garden Mastery</span>' + list.slice(0, most).map(function (x) {
      var s = all.filter(function (y) { return y.id === x.id; })[0];
      if (!s) return '';
      var up = x.level > x.was, span = Math.max(1, (s.goal || x.xp) - s.from), full = !s.goal;
      var old = full ? 100 : up ? 0 : pct(x.from - s.from, span), now = full ? 100 : pct(x.xp - s.from, span);
      return '<div class="mb-row' + (up ? ' is-up' : '') + '">' + defIco(x.id) + '<div class="mb-t"><b>' + esc(s.name) + '<small>Level ' + x.level + '</small></b>' +
        (up ? '<span class="mb-new">Unlocked: ' + esc(x.names.join(', ')) + '</span>' : '<span class="mb-bar"><i class="new" style="width:' + now + '%"></i><i style="width:' + old + '%"></i></span>') +
        '</div><span class="mb-x">+' + fmtInt(x.gain) + '</span></div>';
    }).join('') + (list.length > most ? '<span class="mb-more">and ' + (list.length - most) + ' more</span>' : '') + '</div>';
  }
  /** The same in one line, for lost and Endless runs. */
  function masteryLine(lr) {
    var list = (lr && lr.mastery) || [];
    if (!list.length) return '';
    return '<div class="mb mb-line"><span class="k">' + ico('sprout') + 'Your sprouts still learned</span>' + list.slice(0, 6).map(function (x) {
      return '<span class="mb-c' + (x.level > x.was ? ' is-up' : '') + '" title="' + esc(defName(x.id)) + '">' + defIco(x.id) + (x.level > x.was ? 'Level ' + x.level : '+' + fmtInt(x.gain)) + '</span>';
    }).join('') + '</div>';
  }

  /** Newly completed Challenge Contracts callout on the Victory screen ('' when none). */
  function contractsWonBox(lr) {
    if (!lr || !Array.isArray(lr.completedContracts) || !lr.completedContracts.length) return '';
    var rows = lr.completedContracts.map(function (c) {
      if (!c) return '';
      return '<div class="ct-win-row">' +
        '<span class="ct-win-title">&#9889; Contract Completed: <b>' + esc(c.title || c.id) + '</b></span>' +
        '<span class="ct-win-rew">(+' + fmtInt(num(c.reward, 0)) + ' coins in Tasks)</span>' +
      '</div>';
    }).join('');
    return rows ? '<div class="ct-win-banner">' + rows + '</div>' : '';
  }

  /** Active mutators summary chips on Victory / Defeat screens ('' when none were active). */
  function mutatorTagsBox(lr) {
    if (!lr || !Array.isArray(lr.mutators) || !lr.mutators.length) return '';
    var defs = mcall('mutators') || (prog().MUTATORS || []);
    var byId = {};
    for (var i = 0; i < defs.length; i++) if (defs[i] && defs[i].id) byId[defs[i].id] = defs[i];
    var bonusPct = Math.round(num(lr.mutatorBonus, 0) * 100);
    var chips = lr.mutators.map(function (id) {
      var m = byId[id];
      return '<span class="mt-chip">' + esc((m && m.name) || id) + '</span>';
    }).join('');
    return '<div class="mut-tags"><span class="k">&#9889; Mutators' + (bonusPct > 0 ? ' (+' + bonusPct + '%)' : '') + '</span>' + chips + '</div>';
  }

  /** Seed packets won in this match ('' when none dropped). */
  function seedsBox(lr) {
    var ids = Object.keys((lr && lr.seeds) || {});
    if (!ids.length) return '';
    return '<div class="seeds-won"><span class="k">' + ico('sprout') + 'Seed packets</span>' + ids.map(function (id) {
      return '<span class="sw">' + defIco(id) + esc(defName(id)) + ' \u00d7' + fmtInt(lr.seeds[id]) + '</span>';
    }).join('') + '<span class="sw-hint">Plant them in the Coin Garden</span></div>';
  }

  Hud.prototype._fillLost = function () {
    var scr = this.screens.LOST;
    if (!scr) return;
    if (BB.Meta && BB.Meta.takeAchievements) BB.Meta.takeAchievements();
    var g = this.game || {};
    var lr = this._result();
    var maxCombo = bestComboOf(lr, g);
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
            (maxCombo >= 3 ? '<div class="eh-stat stat-combo" style="grid-column:1/-1"><span class="k">\uD83D\uDD25 Best combo</span><b>' + esc(maxCombo + 'x') + '</b></div>' : '') +
            (lr && lr.newBest ? '<span class="badge eh-best">New best!</span>' : '') +
          '</div>' + (lr ? coinsBox(lr) + mutatorTagsBox(lr) + seedsBox(lr) + masteryLine(lr) : '') + '</div>' +
          '<div class="rg-col"><div class="best-table"><div class="k">' + ico('star') + 'Top runs</div>' +
            (rows ? '<ol>' + rows + '</ol>' : '<div class="cb-none">No runs recorded yet.</div>') + '</div></div></div>';
        wireImgs(body);
      }
      var endBtns = ['<button class="btn btn-big" data-act="replay" data-primary="1">&#8635;&nbsp; Play again <kbd class="kbd-hint">R</kbd></button>',
        '<button class="btn btn-dew" data-act="share">' + ico('share', 'ico') + 'Share card</button>'];
      var endSeed = seedCopyBtn((lr && lr.seed) || (g && g.seed));
      if (endSeed) endBtns.push(endSeed);
      if (hasMenu) endBtns.push('<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>');
      this._fillButtons(scr, endBtns);
      return;
    }
    if (card) card.className = 'panel result' + (lr ? ' result-lost' : '');
    var why = LOST_WHY[g.loseReason];
    if (titleEl) titleEl.textContent = why ? why[0] : 'The Gloomlings got in!';
    var row = typeof g.lostRow === 'number' ? g.lostRow : -1;
    var rows5 = '', n = num(cfg().ROWS, 5);
    var r = rulesOf(g);
    for (var k = 0; k < n; k++) {
      var closed = r && Array.isArray(r.lanesOpen) && r.lanesOpen[k] === false;
      rows5 += '<div class="lane' + (k === row ? ' fell' : '') + (closed ? ' closed' : '') + '"><b>' + (k + 1) + '</b><span></span></div>';
    }
    var laneTxt = why ? why[1] : row >= 0 ? 'Lane ' + (row + 1) + ' was breached twice' : 'A lane was breached twice';
    var stageTxt = lr ? this._stageLabel(lr.stageId) : (this._chipText(g) || '');
    var inner = '<div class="lost-head"><div class="lost-lane">' + esc(laneTxt) + '</div>' + (stageTxt ? '<div class="lost-stage">' + esc(stageTxt) + '</div>' : '') + '</div>' +
      '<div class="panel-inner lost-grid' + (why ? ' no-lanes' : '') + '">' + (why ? '' : '<div class="lanes" aria-label="Lanes">' + rows5 + '</div>') + '<div class="stats">' + this._statsBlock() + comboStatHtml(maxCombo) + '</div></div>';
    inner += masteryLine(lr);
    if (lr && num(lr.coinsEarned, 0) > 0) inner += coinsBox(lr, 'Coins kept');
    else if (lr) inner += '<div class="lost-tip">' + ico('upgrade') + '<span>Tip: ' + esc(why ? why[2] : 'upgrades and a different sprout mix can turn this stage around.') + '</span></div>';
    inner += mutatorTagsBox(lr) + seedsBox(lr);
    if (body) { body.innerHTML = inner; wireImgs(body); }
    var lostBtns = ['<button class="btn btn-big" data-act="replay" data-primary="1">&#8635;&nbsp; Try again <kbd class="kbd-hint">R</kbd></button>'];
    var lostSeed = seedCopyBtn((lr && lr.seed) || (g && g.seed));
    if (lostSeed) lostBtns.push(lostSeed);
    if (hasMenu) lostBtns.push('<button class="btn btn-wood" data-act="menu">' + ico('home', 'ico') + 'Menu</button>');
    this._fillButtons(scr, lostBtns);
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
    var back = this.overlay && this.overlay.querySelector('.ov-screen.is-active ' +
      (was === 'upgrade' ? '.upg-more[data-id="' + this.upgId + '"]' : '[data-act="' + was + '"]'));
    if (back && back.focus) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return !!was;
  };

  Hud.prototype._renderModal = function () {
    var card = this.overlay && this.overlay.querySelector('[data-part="modalCard"]');
    if (!card || !this.modal) return;
    card.className = 'panel modal-card modal-' + this.modal;
    if (this.modal === 'almanac') card.innerHTML = this._htmlAlmanac();
    else if (this.modal === 'upgrade') card.innerHTML = this._htmlUpgradeInfo(this.upgId);
    else if (this.modal === 'leaderboard') {
      card.innerHTML = this._htmlLeaderboard();
      this._loadLeaderboard();
    } else card.innerHTML = this._htmlSettings();
    wireImgs(card);
  };

  Hud.prototype._htmlLeaderboard = function () {
    var tab = this.lbTab === 'daily' ? 'daily' : 'endless';
    var day = mcall('today') || new Date().toISOString().slice(0, 10);
    return '<h2 id="modal-title">' + ico('trophy', 'h-ico') + 'Leaderboards</h2>' +
      '<div class="lb-tabs" role="tablist">' +
        '<button class="lb-tab' + (tab === 'endless' ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (tab === 'endless') + '" data-act="lbTab" data-id="endless">' + ico('infinity') + ' Endless</button>' +
        '<button class="lb-tab' + (tab === 'daily' ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (tab === 'daily') + '" data-act="lbTab" data-id="daily">' + ico('sun') + ' Today\u2019s Daily (' + esc(day) + ')</button>' +
      '</div>' +
      '<div class="panel-inner lb-body" data-part="lbBody"><div class="lb-empty">Loading scores\u2026</div></div>' +
      '<div class="btn-row"><button class="btn" data-act="closeModal" data-focus-first="1">Close</button></div>';
  };

  Hud.prototype._loadLeaderboard = function () {
    var self = this;
    var tab = this.lbTab === 'daily' ? 'daily' : 'endless';
    var day = mcall('today') || new Date().toISOString().slice(0, 10);
    var board = tab === 'daily' ? 'daily:' + day : 'endless';
    var req = (this._lbReq = (this._lbReq || 0) + 1);
    var setBody = function (html) {
      if (self.modal !== 'leaderboard' || self._lbReq !== req) return;
      var el = self.overlay && self.overlay.querySelector('[data-part="lbBody"]');
      if (el) el.innerHTML = html;
    };
    if (!BB.Cloud || typeof BB.Cloud.fetchLeaderboard !== 'function') {
      setBody('<div class="lb-empty">Leaderboards are unavailable offline.</div>');
      return;
    }
    var readyP = (typeof BB.Cloud.init === 'function' && !(BB.Cloud.isAvailable && BB.Cloud.isAvailable()))
      ? BB.Cloud.init().catch(function () { return false; })
      : Promise.resolve(true);
    readyP.then(function (ok) {
      if (!ok || !(BB.Cloud && BB.Cloud.isAvailable && BB.Cloud.isAvailable())) {
        setBody('<div class="lb-empty">Leaderboards are unavailable offline. Connect to the internet to view global scores.</div>');
        return;
      }
      return BB.Cloud.fetchLeaderboard(board, 10).then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) {
          setBody('<div class="lb-empty">No scores recorded yet for ' + (tab === 'daily' ? 'today\u2019s Daily Challenge' : 'Endless Survival') + '. Sign in with Google and complete a run to claim #1!</div>');
          return;
        }
        var me = BB.Cloud.getUser ? BB.Cloud.getUser() : null;
        var bodyRows = rows.map(function (r, idx) {
          var isMe = !!(me && r && r.user_id && r.user_id === me.id);
          var rk = idx + 1;
          var name = (r && r.display_name) || 'Player';
          var statCells = tab === 'daily'
            ? '<td class="lb-num">' + esc(fmtTime(num(r.time_sec, 0))) + '</td>' +
              '<td class="lb-num">' + (r.meta && r.meta.stars ? starsHtml(r.meta.stars) : 'Cleared') + '</td>'
            : '<td class="lb-num"><b>' + fmtInt(num(r.score, 0)) + '</b> waves</td>' +
              '<td class="lb-num">' + esc(fmtTime(num(r.time_sec, 0))) + '</td>';
          return '<tr class="' + (isMe ? 'is-me' : '') + (rk <= 3 ? ' rk-' + rk : '') + '">' +
            '<td class="lb-rk">' + rk + '</td>' +
            '<td class="lb-player">' + esc(name) + (isMe ? ' <span class="lb-you">You</span>' : '') + '</td>' +
            statCells + '</tr>';
        }).join('');
        var headCols = tab === 'daily'
          ? '<th>#</th><th>Player</th><th class="lb-num">Clear time</th><th class="lb-num">Result</th>'
          : '<th>#</th><th>Player</th><th class="lb-num">Waves</th><th class="lb-num">Time</th>';
        setBody('<table class="lb-table"><thead><tr>' + headCols + '</tr></thead><tbody>' + bodyRows + '</tbody></table>');
      });
    }).catch(function () {
      setBody('<div class="lb-empty">Could not load leaderboard scores right now.</div>');
    });
  };

  /** Upgrade details: every stat now and after the next tier (at max tier: base against now), plus the three tiers. */
  Hud.prototype._htmlUpgradeInfo = function (id) {
    var info = mcall('upgradeInfo', id);
    var tier = info.tier, isMax = tier >= info.maxTier, coins = num(mcall('coins'), 0);
    var a = sproutStats(id, isMax ? 0 : tier), b = sproutStats(id, isMax ? tier : tier + 1);
    var nameOf = function (t) { return t ? 'Tier ' + t : 'Base'; };
    var rows = a.map(function (r, i) {
      var n = b[i], same = r.text === n.text;
      var good = r.low ? n.v < r.v : n.v > r.v;
      var pc = !same && r.v && r.text.indexOf('%') < 0 ? Math.round((n.v / r.v - 1) * 100) : 0;
      return '<tr class="' + (same ? 'is-same' : good ? 'is-up' : 'is-down') + '"><th scope="row">' + esc(r.label) + '</th><td>' + esc(r.text) + '</td>' +
        '<td class="arr" aria-hidden="true">' + (same ? '' : '\u2192') + '</td><td class="aft">' + (same ? '<span class="nc">no change</span>' : esc(n.text)) +
        (pc ? '<span class="pc">' + (pc > 0 ? '+' : '\u2212') + Math.abs(pc) + '%</span>' : '') + '</td></tr>';
    }).join('');
    var tiers = info.labels.map(function (l, i) {
      var st = i < tier ? 'done' : i === tier && !info.locked ? 'next' : '';
      return '<li class="' + st + '"><b>' + (st === 'done' ? ico('check') : '') + 'Tier ' + (i + 1) + '</b><span>' + esc(l) + '</span>' +
        '<span class="tc">' + (st === 'done' ? 'Owned' : coinIco('sm') + fmtInt(info.costs[i])) + '</span></li>';
    }).join('');
    var buy;
    if (info.locked) buy = '<span class="ud-note">' + ico('lock') + 'Unlocks after ' + esc(info.unlockStageName || 'a campaign stage') + '</span>';
    else if (isMax) buy = '<span class="ud-note">' + ico('star') + 'Max tier reached</span>';
    else buy = (info.canBuy ? '' : '<span class="ud-note">Need ' + fmtInt(info.nextCost - coins) + ' more coins</span>') +
      '<button class="btn btn-small btn-buy" data-act="buy" data-id="' + esc(id) + '"' + (info.canBuy ? ' data-focus-first="1"' : ' disabled') + '>' + ico('upgrade', 'ico') +
      'Upgrade to Tier ' + (tier + 1) + '<span class="cost">' + coinIco('sm') + fmtInt(info.nextCost) + '</span></button>';
    return '<h2>' + defIco(id, 'lg') + esc(info.name) + '<span class="ud-tier">Tier ' + tier + ' / ' + info.maxTier + '</span></h2>' +
      '<div class="ud-grid"><div class="panel-inner"><table class="ud-table"><thead><tr><th scope="col">Stat</th><th scope="col">' + (isMax ? 'Base' : 'Now (' + nameOf(tier) + ')') +
      '</th><th></th><th scope="col">' + (isMax ? 'Now (' : 'After (') + nameOf(isMax ? tier : tier + 1) + ')</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="panel-inner"><h3>All tiers</h3><ol class="ud-tiers">' + tiers + '</ol></div></div>' +
      '<div class="btn-row">' + buy + '<button class="btn btn-small btn-wood" data-act="closeModal"' + (info.canBuy ? '' : ' data-focus-first="1"') + '>Close</button></div>';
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
          toggle('autoCollectDew', 'Auto-collect dew', 'Automatically gather landed dew drops during a match') +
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
    var seen = mcall('seenEnemies') || {};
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
    var gloom = Object.keys(foes).filter(function (id) { return !BB.Stages || BB.Stages.enemyOn(id); }).map(function (id) {
      var e = foes[id] || {}, open = !!seen[id];
      var facts = ['HP ' + fmtInt(e.hp)];
      if (e.armor) facts.push((e.armor.kind === 'shield' ? 'Shield ' : e.armor.kind === 'crown' ? 'Crown ' : 'Armor ') + fmtInt(e.armor.hp));
      facts.push('Speed ' + Math.round(e.speed));
      facts.push(e.waterWalk ? 'Crosses water' : e.flyWhileArmored ? 'Flies over water' : 'Land only');
      if (e.boss) facts.push('Boss');
      return '<div class="al-item' + (open ? '' : ' is-locked') + (e.boss ? ' is-boss' : '') + '">' + foeIco(id, 'lg') +
        '<div class="al-text"><div class="al-name">' + (open ? esc(e.name || id) : '???') + '</div>' +
          '<div class="al-blurb">' + (open ? esc(ENEMY_BLURBS[id] || '') : 'Not met yet.') + '</div>' +
          (open ? '<div class="al-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
        '</div></div>';
    }).join('');
    var syns = mcall('synergies') || (P.SYNERGIES || []);
    var synHtml = '';
    if (Array.isArray(syns) && syns.length) {
      synHtml = '<div class="panel-inner al-syn-sec"><h3>\u2728 Garden Synergies</h3><div class="al-syn-list">' +
        syns.map(function (sy) {
          if (!sy) return '';
          return '<div class="al-syn-card">' +
            '<div class="al-syn-name">' + esc(sy.name || sy.id || '') + '</div>' +
            '<div class="al-syn-pair">' + esc(sy.pair || '') + '</div>' +
            '<div class="al-syn-desc">' + esc(sy.desc || '') + '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    }
    var runs = mcall('runHistory') || [];
    var self = this;
    var rhBody = '';
    if (!Array.isArray(runs) || !runs.length) {
      rhBody = '<div class="rh-empty">Finish a match to record your Garden Chronicle and replay seeds.</div>';
    } else {
      rhBody = '<div class="rh-list">' + runs.map(function (r) {
        if (!r || typeof r !== 'object') return '';
        var won = !!r.won;
        var name = r.stageName || self._stageLabel(r.stageId) || 'Match';
        var timeStr = fmtTime(num(r.time, 0));
        var statStr = r.mode === 'endless'
          ? fmtInt(num(r.waves, 0)) + ' waves'
          : fmtInt(num(r.kills, 0)) + ' pops';
        var starsN = Math.max(0, Math.min(3, num(r.stars, 0)));
        var starsStr = starsN > 0 ? '<span class="rh-stars" aria-label="' + starsN + ' stars">' + new Array(starsN + 1).join('\u2605') + '</span>' : '';
        var mutN = Array.isArray(r.mutators) ? r.mutators.length : 0;
        var synN = Array.isArray(r.synergies) ? r.synergies.length : 0;
        var chips = (mutN > 0 ? '<span class="rh-chip is-mut" title="' + mutN + ' mutator' + (mutN === 1 ? '' : 's') + '">\u26a1' + mutN + '</span>' : '') +
          (synN > 0 ? '<span class="rh-chip is-syn" title="' + synN + ' synerg' + (synN === 1 ? 'y' : 'ies') + '">\u2728' + synN + '</span>' : '');
        var seedStr = String(r.seed != null ? r.seed : 0);
        var runId = String(r.runId || '');
        return '<div class="rh-row">' +
          '<span class="rh-badge ' + (won ? 'is-win' : 'is-loss') + '">' + (won ? 'WIN' : 'LOSS') + '</span>' +
          '<div class="rh-meta">' +
            '<span class="rh-stage">' + esc(name) + '</span>' +
            '<span class="rh-stat">' + esc(timeStr) + '</span>' +
            '<span class="rh-stat">' + esc(statStr) + '</span>' +
            starsStr +
            chips +
            '<span class="rh-seed">#' + esc(seedStr) + '</span>' +
          '</div>' +
          '<div class="rh-actions">' +
            (runId ? '<button class="btn btn-small rh-btn" data-act="replayRun" data-id="' + esc(runId) + '">Replay Seed</button>' : '') +
            '<button class="btn btn-wood btn-small rh-btn" data-act="copySeed" data-id="' + esc(seedStr) + '">Copy Seed</button>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
    var rhHtml = '<div class="panel-inner rh-sec"><h3>\ud83d\udcdc Recent Runs (Garden Chronicle)</h3>' + rhBody + '</div>';
    return '<h2 id="modal-title">' + ico('book', 'h-ico') + 'Almanac</h2>' +
      '<p class="sub">Base stats before upgrades and stage scaling. Gloomlings grow tougher on later stages.</p>' +
      '<div class="al-grid"><div class="panel-inner"><h3>Sprouts</h3><div class="al-list">' + sprouts + '</div></div>' +
      '<div class="panel-inner"><h3>Gloomlings</h3><div class="al-list">' + gloom + '</div></div></div>' +
      synHtml +
      rhHtml +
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
})();
