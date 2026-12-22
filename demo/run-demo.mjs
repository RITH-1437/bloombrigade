/**
 * Bloom Brigade — Automated Stage 1 Demo Playthrough
 * Run: node demo/run-demo.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

global.window = global;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
[
  'js/config.js',
  'js/progression.js',
  'js/util.js',
  'js/save.js',
  'js/stages.js',
  'js/meta.js',
  'js/entities/projectiles.js',
  'js/entities/defenders.js',
  'js/entities/enemies.js',
  'js/game.js'
].forEach((f) => {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
});

const BB = global.BB;
const STEP = BB.CFG.SIM_STEP;

BB.Save.reset();
BB.Meta.init();
const g = new BB.Game();
BB.Meta.attach(g);

g.on('waveStart', (ev) => {
  console.log(`[t=${g.time.toFixed(1)}s] Wave ${ev.index + 1} started${ev.final ? ' (FINAL WAVE)' : ''}`);
});
g.on('plant', (ev) => {
  console.log(`[t=${g.time.toFixed(1)}s] Planted ${ev.id} at row ${ev.row}, col ${ev.col} (dew=${g.dew})`);
});

g.start({ stageId: 'c1', seed: 1437 });
console.log(`=== Bloom Brigade Demo Playthrough: ${g.rules.stageName} ===`);

const maxTicks = Math.round(300 / STEP);
for (let i = 0; i < maxTicks && g.state === 'PLAYING'; i++) {
  g.update(STEP);

  // Auto-collect all available dew drops
  for (const p of g.pickups) {
    if (!p.dead && (p.state === 'FALLING' || p.state === 'RESTING')) {
      g.tryCollectAt(p.x, p.y);
    }
  }

  // Simple bot: build 3 Dewblooms in col 0, then defend threatened lanes with Pip Pods in col 1
  let blooms = 0;
  for (let r = 0; r < BB.CFG.ROWS; r++) if (g.grid[r][0]) blooms++;

  for (const e of g.enemies) {
    if (e.dead || e.state === 'DYING') continue;
    if (!g.grid[e.row][1] && g.canPlace(e.row, 1, 'pipPod').ok) {
      g.tryPlace(e.row, 1, 'pipPod');
    }
  }
  if (blooms < 3 && g.canPlace(blooms, 0, 'dewbloom').ok) {
    g.tryPlace(blooms, 0, 'dewbloom');
  }
}

console.log(`=== Result: ${g.state} in ${g.time.toFixed(1)}s | Kills: ${g.stats.kills} | Planted: ${g.stats.planted} | Coins earned: ${BB.Meta.coins()} ===`);
if (g.state !== 'WON') process.exit(1);
