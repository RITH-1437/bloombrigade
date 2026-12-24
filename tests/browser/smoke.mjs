/* Bloom Brigade: browser smoke test (Playwright + Chromium).
 *
 *   npm install && npx playwright install --with-deps chromium
 *   npm run test:browser                     (or: node tests/browser/smoke.mjs)
 *   CHROMIUM_PATH=/path/to/chrome node tests/browser/smoke.mjs   to use an existing Chromium build
 *
 * Loads index.html from disk at desktop, laptop and phone sizes and fails on any page error or console error.
 * At each size it plays Stage 1 with a simple bot until it wins, opens Settings and the Almanac, and checks that
 * the 8-card seed bar, fog, the speed toggle and the Daily Challenge start. Screenshots go to tests/browser/out/.
 * Not part of `node --test tests/` (that suite stays dependency-free); CI runs it as its own job.
 */
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });
const url = pathToFileURL(path.join(root, 'index.html')).href;

const VIEWPORTS = [[1920, 1080], [1366, 768], [390, 844]];
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  await Promise.all(VIEWPORTS.map(async ([w, h]) => { // each page has its own storage, so the sizes run side by side
    const tag = `${w}x${h}`;
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(url);
    await page.waitForFunction(() => window.BB && BB.app && BB.app.hud && BB.Meta, null, { timeout: 10000 });

    // A fresh save says "New game".
    const playSub = await page.textContent('[data-part="playSub"]').catch(() => '');
    check(/New game/.test(playSub || ''), `${tag}: fresh save play label is "${playSub}"`);

    // Stage 1 with a bot: dewblooms in column 0, pip pods in columns 1-2, always collect dew.
    const bot = await page.evaluate(() => {
      const g = BB.app.game;
      g.start({ stageId: 'c1' });
      let t = 0;
      while (g.state === 'PLAYING' && t < 60 * 400) {
        for (const p of g.pickups) if (p.state === 'RESTING' || p.state === 'FALLING') g.tryCollectAt(p.x, p.y);
        for (let r = 0; r < 5; r++) {
          if (!g.grid[r][0]) g.tryPlace(r, 0, 'dewbloom');
          if (!g.grid[r][1]) g.tryPlace(r, 1, 'pipPod');
          if (!g.grid[r][2]) g.tryPlace(r, 2, 'pipPod');
        }
        BB.app.step(30); t += 30;
      }
      return { state: g.state, time: Math.round(g.time), stars: (BB.Meta.lastResult || {}).stars };
    });
    check(bot.state === 'WON', `${tag}: Stage 1 bot ended ${bot.state} after ${bot.time}s`);
    check(bot.stars >= 1, `${tag}: a win earns at least one star`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `won-${tag}.png`) });

    // Menu dialogs (desktop sizes; the phone shows the rotate guard).
    if (w > h) {
      await page.evaluate(() => BB.app.game.toMenu());
      await page.click('[data-part="hub"] [data-act="settings"]');
      check(await page.isVisible('[data-part="modal"]'), `${tag}: settings dialog opens`);
      await page.keyboard.press('Escape');
      check(!(await page.isVisible('[data-part="modal"]')), `${tag}: Escape closes the dialog`);
      await page.click('[data-part="hub"] [data-act="almanac"]');
      check((await page.locator('.al-item').count()) >= 10, `${tag}: almanac lists sprouts and Gloomlings`);
      await page.keyboard.press('Escape');

      // Mutator bar in Stages tab: toggle adds .is-on, updates playSub, clearMut resets.
      check(await page.locator('.mut-bar').isVisible(), `${tag}: mutator bar visible in Stages tab`);
      const mutToggles = page.locator('[data-act="toggleMut"]');
      check((await mutToggles.count()) >= 1, `${tag}: mutator toggles exist in Stages tab`);
      const subBefore = await page.textContent('[data-part="playSub"]');
      await mutToggles.first().click();
      check((await page.locator('[data-act="toggleMut"].is-on').count()) === 1, `${tag}: toggling mutator adds .is-on`);
      const subAfter = await page.textContent('[data-part="playSub"]');
      check(subAfter !== subBefore && /\+\d+%/.test(subAfter || ''), `${tag}: toggling mutator updates playSub ("${subAfter}")`);
      await page.click('[data-act="clearMut"]');
      check((await page.locator('[data-act="toggleMut"].is-on').count()) === 0, `${tag}: clearMut resets active mutators`);
    }

    // Misty Marsh stage: 8 cards, fog, speed toggle.
    const marsh = await page.evaluate(() => {
      for (let i = 1; i <= 7; i++) {
        BB.Meta.applyReport({ runId: 'smoke-' + i, mode: 'campaign', stageId: 'c' + i, level: i, won: true, time: 90,
          wavesSurvived: 5, sweepersUsed: 0, sproutsLost: 0, bossKills: {} });
      }
      const g = BB.app.game;
      g.toMenu(); g.start({ stageId: 'c8' });
      BB.app.step(60 * 20);
      const s0 = BB.app.getSpeed();
      BB.app.toggleSpeed(); const s1 = BB.app.getSpeed();
      BB.app.toggleSpeed(); const s2 = BB.app.getSpeed();
      BB.app.toggleSpeed(); const s3 = BB.app.getSpeed();
      return { cards: g.rules.cardOrder.length, fog: !!g.rules.fog, fogged: g.isFogged(2, 8), speed: [s0, s1, s2, s3], renderErr: String(BB.app.renderer.lastError || '') };
    });
    check(marsh.cards === 8, `${tag}: Stage 8 seed bar has ${marsh.cards} cards`);
    check(marsh.fog && marsh.fogged, `${tag}: Stage 8 has fog over the far columns`);
    check(marsh.speed[0] === 1 && marsh.speed[1] === 2 && marsh.speed[2] === 3 && marsh.speed[3] === 1,
      `${tag}: speed toggles 1x -> 2x -> 3x -> 1x (got ${marsh.speed.join(' -> ')})`);
    check(!marsh.renderErr, `${tag}: renderer error ${marsh.renderErr}`);
    await page.screenshot({ path: path.join(out, `marsh-${tag}.png`) });

    // Daily Challenge starts with its modifier.
    const daily = await page.evaluate(() => {
      const g = BB.app.game; g.toMenu();
      const o = BB.Meta.dailyStartOptions();
      if (!o) return null;
      g.start(o); BB.app.step(60 * 5);
      return { state: g.state, daily: g.rules.daily };
    });
    check(daily && daily.state === 'PLAYING' && daily.daily, `${tag}: Daily Challenge starts`);

    // Every Expedition runs for a minute and draws without errors.
    const goals = await page.evaluate(() => BB.PROG.SPECIALS.filter((s) => BB.Stages.categoryOf(s) === 'expedition').map((s) => {
      const g = BB.app.game; g.toMenu(); g.start({ stageId: s.id, seed: 3 });
      let label = '';
      for (let i = 0; i < 12 && g.state === 'PLAYING'; i++) { BB.app.step(60 * 5); label = BB.Expeditions.status(g).label; }
      return { id: s.id, kind: g.ex && g.ex.kind, label, renderErr: String(BB.app.renderer.lastError || '') };
    }));
    check(goals.length === 5, `${tag}: five Expeditions`);
    for (const o of goals) check(o.kind && o.label && !o.renderErr, `${tag}: ${o.id} ${JSON.stringify(o)}`);

    check(errors.length === 0, `${tag}: ${errors.length} page/console errors:\n  ` + errors.join('\n  '));
    console.log(`${tag}: bot ${bot.state} in ${bot.time}s, marsh cards ${marsh.cards}, errors ${errors.length}`);
    await page.close();
  }));
} finally {
  await browser.close();
}

if (failures.length) {
  console.error('\nBrowser smoke FAILED:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Browser smoke passed.');
