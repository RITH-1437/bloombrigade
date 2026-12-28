/* Entry so `node --test tests/` works on Node >= 21 (where a directory argument resolves as a module path).
 * `node --test` with no arguments also finds tests/*.test.js directly. */
'use strict';
require('./sim.test.js');
require('./meta.test.js');
require('./features.test.js');
require('./playtest.test.js');
require('./super.test.js');
require('./weather.test.js');
require('./bosses.test.js');
require('./mutators.test.js');
require('./loop2.test.js');
require('./contracts.test.js');
require('./synergies.test.js');
require('./chronicle.test.js');
require('./ascension.test.js');
require('./sandbox.test.js');
require('./combo.test.js');
require('./water.test.js');
require('./roof.test.js');
require('./mutators.test.js');
require('./mutators.test.js');
require('./stagetypes.test.js');
require('./categories.test.js');
require('./challenges.test.js');
require('./ember.test.js');
require('./citadel.test.js');
require('./orbit.test.js');
require('./endless-balance.test.js');
