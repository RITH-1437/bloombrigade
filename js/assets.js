/* Bloom Brigade — asset loader (Lane C).
 * Loads every original SVG sprite from assets/<key>.svg into an Image.
 * BB.Assets.load() resolves even if some files fail; BB.Assets.get(key) returns a loaded Image or null.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var KEYS = [
    'def-dewbloom', 'def-pipPod', 'def-stonecap', 'def-stonecap-1', 'def-stonecap-2',
    'def-emberGourd', 'def-frostThistle', 'def-twinPod',
    'en-gloomling', 'en-hopper', 'en-banner',
    'armor-cap', 'armor-pot',
    'proj-seed', 'proj-frost', 'pickup-dew', 'sweeper', 'icon-shovel', 'favicon',
    // progression / boss update
    'en-monarch', 'armor-crown', 'coin', 'tile-blocked', 'lane-closed',
    'plot-empty', 'plot-sprout', 'plot-ready',
    'icon-lock', 'icon-task', 'icon-upgrade', 'icon-endless', 'icon-boss',
    // Misty Marsh update
    'def-lumenBulb', 'def-brambleMat', 'en-splitter', 'en-dropling', 'armor-shield',
    // Water Pool update
    'def-lilyRaft', 'def-reedLancer', 'en-paddler', 'en-skimmer', 'armor-shell',
    // Stage types update
    'en-puffer', 'en-grump', 'en-brute', 'armor-puff', 'armor-paper',
    'en-trotter', 'armor-hobby',
    // Rooftop update
    'def-planterPot',
    // Challenge stages and evolved forms
    'en-toxling', 'en-swampQueen', 'armor-bloom', 'en-frostling', 'armor-ice', 'en-rimeKing', 'armor-icecrown', 'en-shade', 'en-kiter', 'armor-kite',
    'def-hearthLamp', 'def-pipPod-venom', 'def-frostThistle-rime', 'def-dewbloom-moon', 'def-twinPod-gale', 'def-emberGourd-harvest',
    'def-stonecap-crown', 'def-stonecap-crown-1', 'def-stonecap-crown-2', 'def-lumenBulb-beacon', 'def-brambleMat-iron',
    // Crystal Canopy (campaign area 3)
    'def-prismLily', 'def-healingMoss', 'def-solarVine', 'def-mirrorFern', 'def-crystalThorn', 'def-prismLily-aurora',
    'def-healingMoss-heart', 'def-mirrorFern-rift', 'def-solarVine-harvest', 'def-crystalThorn-clock', 'en-crystalling', 'en-burrower',
    'en-mirrorling', 'en-leechling', 'en-crystalMonarch', 'armor-crystal', 'armor-mirror', 'armor-crystalcrown',
    'proj-prism', 'proj-shard',
    // Ember Hollow (campaign area 4)
    'def-kettlePoppy', 'def-basaltBud', 'def-gustDandelion', 'def-phoenixBloom', 'en-cinderling', 'en-magmaling', 'en-kindler', 'en-bellows',
    'en-kilnKing', 'armor-magma', 'armor-kilncrown', 'proj-coal', 'proj-flame',
    // Gloom Citadel (campaign area 5)
    // Starlight Orbit (campaign area 6) and the Star Tools
    'def-satelliteDaisy', 'def-novaBud', 'en-astro', 'en-blinker', 'en-saucer', 'en-magpie', 'en-starDevourer', 'armor-bubble', 'armor-dome', 'armor-starcrown',
    'pickup-star', 'tool-comet', 'tool-can', 'tool-watch',
    'def-sunLance', 'def-rustNettle', 'en-knight', 'en-hexer', 'en-phantom', 'en-gravecaller', 'en-gloomEmperor', 'armor-plate', 'armor-gloomcrown', 'proj-rust',
    // Expeditions
    'xp-crystal', 'xp-guardian', 'xp-guardian-open', 'xp-crop', 'xp-crop-ripe',
    'relic-crystal', 'relic-guardian', 'relic-rift', 'relic-harvest', 'relic-time'
  ];

  var images = {};   // key -> Image (only when loaded OK)
  var failed = {};   // key -> true
  var loadPromise = null;

  function loadOne(key) {
    return new Promise(function (resolve) {
      if (typeof Image === 'undefined') { failed[key] = true; resolve(); return; }
      var img = new Image();
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        if (ok && img.naturalWidth > 0) images[key] = img;
        else failed[key] = true;
        resolve();
      }
      img.onload = function () {
        // decode() makes the first drawImage of an SVG reliable in Chromium; ignore failures.
        if (img.decode) img.decode().then(function () { finish(true); }, function () { finish(true); });
        else finish(true);
      };
      img.onerror = function () { finish(false); };
      // Safety: never hang the boot on a stuck request.
      setTimeout(function () { finish(img.complete && img.naturalWidth > 0); }, 8000);
      img.src = 'assets/' + key + '.svg';
    });
  }

  function ensureFavicon() {
    try {
      if (typeof document === 'undefined' || !document.head) return;
      if (document.querySelector('link[rel~="icon"]')) return;
      var link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      link.href = 'assets/favicon.svg';
      document.head.appendChild(link);
    } catch (e) { /* ignore */ }
  }

  BB.Assets = {
    KEYS: KEYS,
    load: function () {
      if (loadPromise) return loadPromise;
      ensureFavicon();
      loadPromise = Promise.all(KEYS.map(loadOne)).then(function () {
        return { loaded: Object.keys(images).length, failed: Object.keys(failed) };
      });
      return loadPromise;
    },
    get: function (key) {
      return images[key] || null;
    },
    isLoaded: function (key) { return !!images[key]; }
  };
})();
