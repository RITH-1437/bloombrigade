/* Bloom Brigade service worker: makes the game installable and playable offline.
 * - Code and pages (html/js/css/manifest): network first, so a deploy shows up on the next load; the cache is the offline fallback.
 * - Art (assets/*.svg): cache first; bump VERSION when art changes so the old cache is dropped.
 * tests/features.test.js checks that SHELL lists every script in index.html and every sprite in js/assets.js.
 */
var VERSION = 'bb-v15';
var SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/config.js',
  'js/progression.js',
  'js/util.js',
  'js/save.js',
  'js/stages.js',
  'js/challenges.js',
  'js/orbit.js',
  'js/expeditions.js',
  'js/meta.js',
  'js/cloud.js',
  'js/assets.js',
  'js/audio.js',
  'js/entities/projectiles.js',
  'js/entities/defenders.js',
  'js/entities/enemies.js',
  'js/game.js',
  'js/render.js',
  'js/render-lawn.js',
  'js/render-actors.js',
  'js/render-challenge.js',
  'js/render-orbit.js',
  'js/render-expedition.js',
  'js/hud-menu.js',
  'js/looks.js',
  'js/winter.js',
  'js/hud.js',
  'js/main.js',
  'assets/app-icon.svg',
  'assets/def-dewbloom.svg', 'assets/def-pipPod.svg', 'assets/def-stonecap.svg', 'assets/def-stonecap-1.svg',
  'assets/def-stonecap-2.svg', 'assets/def-emberGourd.svg', 'assets/def-frostThistle.svg', 'assets/def-twinPod.svg',
  'assets/def-lumenBulb.svg', 'assets/def-brambleMat.svg', 'assets/def-lilyRaft.svg', 'assets/def-reedLancer.svg', 'assets/def-planterPot.svg',
  'assets/en-gloomling.svg', 'assets/en-hopper.svg', 'assets/en-banner.svg', 'assets/en-monarch.svg',
  'assets/en-splitter.svg', 'assets/en-dropling.svg', 'assets/en-paddler.svg', 'assets/en-skimmer.svg', 'assets/armor-shell.svg',
  'assets/en-puffer.svg', 'assets/en-grump.svg', 'assets/en-brute.svg', 'assets/armor-puff.svg', 'assets/armor-paper.svg',
  'assets/en-trotter.svg', 'assets/armor-hobby.svg',
  'assets/en-toxling.svg', 'assets/en-swampQueen.svg', 'assets/armor-bloom.svg', 'assets/en-frostling.svg', 'assets/armor-ice.svg',
  'assets/en-rimeKing.svg', 'assets/armor-icecrown.svg', 'assets/en-shade.svg', 'assets/en-kiter.svg', 'assets/armor-kite.svg',
  'assets/def-hearthLamp.svg', 'assets/def-pipPod-venom.svg', 'assets/def-frostThistle-rime.svg', 'assets/def-dewbloom-moon.svg',
  'assets/def-twinPod-gale.svg', 'assets/def-emberGourd-harvest.svg', 'assets/def-stonecap-crown.svg', 'assets/def-stonecap-crown-1.svg',
  'assets/def-stonecap-crown-2.svg', 'assets/def-lumenBulb-beacon.svg', 'assets/def-brambleMat-iron.svg',
  'assets/def-prismLily.svg', 'assets/def-healingMoss.svg', 'assets/def-solarVine.svg', 'assets/def-mirrorFern.svg',
  'assets/def-crystalThorn.svg', 'assets/def-prismLily-aurora.svg', 'assets/def-healingMoss-heart.svg', 'assets/def-mirrorFern-rift.svg',
  'assets/def-solarVine-harvest.svg', 'assets/def-crystalThorn-clock.svg', 'assets/en-crystalling.svg', 'assets/en-burrower.svg',
  'assets/en-mirrorling.svg', 'assets/en-leechling.svg', 'assets/en-crystalMonarch.svg', 'assets/armor-crystal.svg',
  'assets/armor-mirror.svg', 'assets/armor-crystalcrown.svg', 'assets/proj-prism.svg', 'assets/proj-shard.svg',
  'assets/def-kettlePoppy.svg', 'assets/def-basaltBud.svg', 'assets/def-gustDandelion.svg', 'assets/def-phoenixBloom.svg',
  'assets/en-cinderling.svg', 'assets/en-magmaling.svg', 'assets/en-kindler.svg', 'assets/en-bellows.svg', 'assets/en-kilnKing.svg',
  'assets/def-satelliteDaisy.svg', 'assets/def-novaBud.svg', 'assets/en-astro.svg', 'assets/en-blinker.svg', 'assets/en-saucer.svg', 'assets/en-magpie.svg', 'assets/en-starDevourer.svg',
  'assets/armor-bubble.svg', 'assets/armor-dome.svg', 'assets/armor-starcrown.svg', 'assets/pickup-star.svg', 'assets/tool-comet.svg', 'assets/tool-can.svg', 'assets/tool-watch.svg',
  'assets/def-sunLance.svg', 'assets/def-rustNettle.svg', 'assets/en-knight.svg', 'assets/en-hexer.svg', 'assets/en-phantom.svg',
  'assets/en-gravecaller.svg', 'assets/en-gloomEmperor.svg', 'assets/armor-plate.svg', 'assets/armor-gloomcrown.svg', 'assets/proj-rust.svg',
  'assets/armor-magma.svg', 'assets/armor-kilncrown.svg', 'assets/proj-coal.svg', 'assets/proj-flame.svg',
  'assets/xp-crystal.svg', 'assets/xp-guardian.svg', 'assets/xp-guardian-open.svg', 'assets/xp-crop.svg', 'assets/xp-crop-ripe.svg',
  'assets/relic-crystal.svg', 'assets/relic-guardian.svg', 'assets/relic-rift.svg', 'assets/relic-harvest.svg', 'assets/relic-time.svg',
  'assets/armor-cap.svg', 'assets/armor-pot.svg', 'assets/armor-crown.svg', 'assets/armor-shield.svg',
  'assets/proj-seed.svg', 'assets/proj-frost.svg', 'assets/pickup-dew.svg', 'assets/sweeper.svg', 'assets/icon-shovel.svg',
  'assets/favicon.svg', 'assets/coin.svg', 'assets/tile-blocked.svg', 'assets/lane-closed.svg',
  'assets/plot-empty.svg', 'assets/plot-sprout.svg', 'assets/plot-ready.svg',
  'assets/icon-lock.svg', 'assets/icon-task.svg', 'assets/icon-upgrade.svg', 'assets/icon-endless.svg', 'assets/icon-boss.svg',
  'assets/sounds/music/match.ogg', 'assets/sounds/music/menu.mp3',
  'assets/sounds/sfx/coin.wav', 'assets/sounds/sfx/collect.wav', 'assets/sounds/sfx/denied.wav',
  'assets/sounds/sfx/hit.wav', 'assets/sounds/sfx/lose.wav', 'assets/sounds/sfx/plant.wav',
  'assets/sounds/sfx/select.wav', 'assets/sounds/sfx/shovel.wav', 'assets/sounds/sfx/win.wav'
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(VERSION)
      // one missing file must not block the install: cache what we can
      .then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () { /* skip */ }); })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys()
      .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

function isStaticAsset(url) { return /\/assets\/.+\.(?:svg|wav|ogg|mp3)$/.test(url.pathname); }

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isStaticAsset(url)) {
    ev.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    }));
    return;
  }

  ev.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined);
    });
  }));
});
