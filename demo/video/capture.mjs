/* Records every shot from the live build, frame by frame, plus a log of the game's own sound events.
 *   node demo/video/capture.mjs [ad|trailer|promo] [shotId ...]
 * WORK = output folder for frames (default: <tmp>/bloom-video). CHROMIUM_PATH = an existing Chromium. GAME_URL = another build.
 * The page's clock is ours: each frame advances requestAnimationFrame, performance.now and CSS animations by exactly one frame,
 * so a slow computer still gives smooth video. Saved progress is seeded in a throwaway browser profile; matches are really played.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUTS, FPS, frames } from './shots.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const WORK = process.env.WORK || path.join(os.tmpdir(), 'bloom-video');
const URL = process.env.GAME_URL || 'https://bloom-brigade.vercel.app/';
const PAGES = +process.env.PAGES || 4; // shots recorded side by side
const [only, ...ids] = process.argv.slice(2);
const TIERS = ['dewbloom', 'dewbloom', 'dewbloom', 'pipPod', 'pipPod', 'twinPod', 'twinPod', 'twinPod', 'emberGourd', 'emberGourd', 'stonecap', 'stonecap'];

function clock() {
  const raf = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance), date = Date.now;
  let frozen = false, t = 0, d0 = 0, q = [], id = 0;
  performance.now = () => (frozen ? t : now());
  Date.now = () => (frozen ? Math.round(d0 + t) : date());
  window.requestAnimationFrame = (f) => { const k = ++id; q.push([k, f]); if (!frozen) raf(run); return k; };
  window.cancelAnimationFrame = (k) => { q = q.filter((x) => x[0] !== k); };
  function run() { if (!frozen) flush(); }
  function flush() { const l = q; q = []; l.forEach((x) => x[1](performance.now())); }
  const seen = new WeakMap();
  window.__freeze = () => { t = now(); d0 = date() - t; frozen = true; };
  window.__tick = (ms) => {
    t += ms; flush();
    document.getAnimations().forEach((a) => {
      if (!seen.has(a)) { a.pause(); seen.set(a, +a.currentTime || 0); }
      else { const v = seen.get(a) + ms; seen.set(a, v); a.currentTime = v; }
    });
  };
}

const jobs = [];
for (const [name, cut] of Object.entries(CUTS)) if (!only || only === name) for (const s of frames(cut)) if (!ids.length || ids.includes(s.id)) jobs.push({ name, cut, s });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function shoot({ name, cut, s }) {
  const fps = cut.fps || FPS;
  const tall = s.view === 'tall';
  const size = tall ? (s.dom === 'win' ? [540, 960, 2] : s.dom === 'upgrades' ? [360, 640, 3] : s.dom ? [432, 768, 2.5] : [540, 960, 3]) : cut.clips ? [1920, 1080, cut.w / 1920] : (s.dom ? [1920, 1080, 1] : [1920, 1080, cut.h > cut.w ? 2 : 1.5]);
  const dir = path.join(WORK, name, s.id);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: size[2] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000); // several pages start at once
  page.on('pageerror', (e) => console.log(name, s.id, 'page error:', e.message));
  await page.addInitScript(clock);
  await page.goto(URL);
  await page.addScriptTag({ path: path.join(here, 'bot.js') });
  await page.waitForFunction(() => window.BB && BB.app && BB.app.hud && BB.Meta);
  const n = s.stage ? +s.stage.slice(1) - 1 : (s.dom === 'fresh' ? 0 : 18);
  await page.evaluate(([n, tiers]) => { if (n) seedSave(BB, n, tiers); }, [n, s.dom && s.dom !== 'win' ? [] : (n >= 4 ? TIERS : [])]);
  if (s.dom && s.dom !== 'win') {
    await page.evaluate((id) => { if (id) BB.Save.data.coins = 1450; BB.Save.data.settings.muted = true; BB.app.game.toMenu(); const b = document.querySelector('[data-act="tab"][data-id="' + id + '"]'); if (b) b.click(); },
      { menu: 'stages', worlds: 'stages', upgrades: 'upgrades', garden: 'garden' }[s.dom]);
    if (n) await page.waitForTimeout(9000); // achievement notes from the seeded progress fade out
  }
  await page.evaluate(() => __freeze());
  if (s.stage) {
    const st = await page.evaluate((s) => {
      const g = BB.app.game; makeBot(BB, g, {});
      window.__ev = []; window.__f = -1;
      BB.app.setSpeed(1);
      g.toMenu(); g.start({ stageId: s.stage, seed: s.seed });
      const until = s.dom === 'win' ? 1e9 : s.at;
      while (g.state === 'PLAYING' && g.time < until) BB.app.step(1);
      ['plant', 'collect', 'shoot', 'hit', 'armorPop', 'enemyDie', 'explode', 'sweeper', 'flagWarn', 'waveStart', 'superReady', 'superBloom', 'bite', 'leap', 'bossPhase', 'bossSummon',
        'bossSlam', 'bossDefeated', 'splash', 'prismFork', 'weatherWarn', 'win'].forEach((e) => g.on(e, (d) => { if (__f >= 0) __ev.push([__f, e === 'waveStart' && d && d.boss ? 'bossArrive' : e, d && d.x || 0]); }));
      return [g.state, g.time];
    }, s);
    console.log(name, s.id, 'match', st[0], 'at', st[1].toFixed(1));
    if (s.dom === 'win') { for (let i = 0; i < 75; i++) await page.evaluate(() => __tick(1000 / 30)); await page.waitForTimeout(300); }
  }
  const N = s.end - s.from;
  for (let i = 0; i < N; i++) {
    const k = N > 1 ? i / (N - 1) : 0, file = path.join(dir, String(i).padStart(4, '0') + '.jpg');
    const cam = s.cam ? s.cam.map((v, j) => v + ((s.to || s.cam)[j] - v) * k * k * (3 - 2 * k)) : null; // eased camera
    if (s.dom) {
      if (s.dom === 'upgrades' && (i === Math.round(N * 0.3) || i === Math.round(N * 0.62))) {
        await page.evaluate((j) => { const b = [...document.querySelectorAll('[data-part="tabBody"] button')].filter((x) => /Tier/.test(x.textContent) && !x.disabled); if (b[j]) b[j].click(); }, i > N / 2 ? 2 : 1);
      }
      await page.evaluate(([ms, cam]) => {
        __tick(ms);
        if (!cam) return;
        const u = innerWidth / 1280, z = 1280 / cam[2], b = document.body.style; // move the page itself, so text stays sharp
        b.transformOrigin = '0 0'; b.transform = `translate(${-cam[0] * u * z}px, ${-cam[1] * u * z}px) scale(${z})`;
      }, [1000 / fps, cam]);
      await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
    } else {
      const data = await page.evaluate(async ([i, ms, speed, cam, w, h]) => {
        window.__f = i;
        const extra = Math.max(0, Math.round((speed - 1) * ms * 0.06)); // the loop itself runs the first 1/60 s steps
        if (extra) BB.app.step(extra);
        __tick(ms);
        const c = document.getElementById('game');
        const o = window.__o || (window.__o = Object.assign(document.createElement('canvas'), { width: w, height: h }));
        const x = o.getContext('2d'); x.imageSmoothingQuality = 'high';
        const z = c.width / 1280;
        if (cam) x.drawImage(c, cam[0] * z, cam[1] * z, cam[2] * z, cam[3] * z, 0, 0, w, h); else x.drawImage(c, 0, 0, w, h);
        return o.toDataURL('image/jpeg', 0.94).slice(23);
      }, [i, 1000 / fps, s.speed || 1, cam, cut.w, cut.h]);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    }
  }
  const ev = await page.evaluate(() => window.__ev || []);
  fs.writeFileSync(path.join(dir, 'events.json'), JSON.stringify(s.dom ? [] : ev));
  console.log(name, s.id, N, 'frames', ev.length, 'events');
  await ctx.close();
}
const t0 = Date.now();
await Promise.all(Array.from({ length: PAGES }, async () => { for (let j; (j = jobs.shift());) await shoot(j).catch((e) => { process.exitCode = 1; console.log(j.name, j.s.id, 'FAILED', e.message.slice(0, 300)); }); }));
await browser.close();
console.log('done in', Math.round((Date.now() - t0) / 1000), 's ->', WORK);
