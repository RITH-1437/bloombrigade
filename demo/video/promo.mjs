/* Renders the animated promo (promo.js) to demo/bloom-brigade-promo-16x9.mp4, 1920x1080 at 60 fps.
 *   node demo/video/capture.mjs promo         first: records the footage
 *   node demo/video/promo.mjs                 the whole film
 *   node demo/video/promo.mjs still 3.2 12    single frames at these beats, into WORK/stills
 *   node demo/video/promo.mjs sound           only the sound mix, then joins it to the frames already rendered
 * Same WORK, CHROMIUM_PATH, GAME_URL and PAGES settings as capture.mjs.
 */
import { chromium } from 'playwright';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUTS, BPM } from './shots.mjs';

const run = promisify(execFile), FPS = 60;
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..');
const WORK = process.env.WORK || path.join(os.tmpdir(), 'bloom-video');
const URL = process.env.GAME_URL || 'https://bloom-brigade.vercel.app/';
const PAGES = +process.env.PAGES || 5;
const src = path.join(WORK, 'promo'), out = path.join(WORK, 'promo-frames');
const COUNTS = Object.fromEntries(CUTS.promo.shots.map((s) => [s.id, fs.readdirSync(path.join(src, s.id)).filter((f) => f.endsWith('.jpg')).length]));
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function stage() { // a page that can see the footage and the game's sprites, and nothing else
  const page = await browser.newPage();
  page.on('pageerror', (e) => { console.log('page error:', e.message); process.exitCode = 1; });
  await page.route('http://promo.test/**', (r) => {
    const p = new globalThis.URL(r.request().url()).pathname;
    const file = p.startsWith('/work/') ? path.join(src, p.slice(6)) : p.startsWith('/assets/') ? path.join(root, p) : null;
    if (!file) return r.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' });
    return fs.existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404 });
  });
  await page.goto('http://promo.test/');
  await page.evaluate((c) => { window.COUNTS = c; }, COUNTS);
  await page.addScriptTag({ path: path.join(here, 'promo.js') });
  return page;
}

async function picture(total) {
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const chunk = 60, jobs = Array.from({ length: Math.ceil(total / chunk) }, (_, i) => i * chunk); let done = 0;
  await Promise.all(Array.from({ length: PAGES }, async () => {
    const page = await stage();
    for (let a; (a = jobs.shift()) !== undefined;) {
      for (let n = a; n < Math.min(total, a + chunk); n++) fs.writeFileSync(path.join(out, String(n).padStart(5, '0') + '.jpg'), Buffer.from(await page.evaluate(([n, f]) => render(n, f), [n, FPS]), 'base64'));
      console.log('frames', done += Math.min(total, a + chunk) - a, '/', total);
    }
    await page.close();
  }));
}

/** Music, the game's own sounds and a few synthesised whooshes and hits, mixed offline on the live page. */
async function sound(plan, seconds) {
  const page = await browser.newPage();
  await page.addInitScript((secs) => {
    class Ctx extends OfflineAudioContext { constructor() { super(2, Math.ceil(secs * 48000), 48000); window.__ctx = this; } get state() { return 'running'; } }
    window.AudioContext = Ctx;
  }, seconds);
  await page.goto(URL);
  await page.waitForFunction(() => window.BB && BB.app && BB.app.hud && BB.Audio);
  await page.evaluate(() => { BB.Audio.setMusicVolume(0); BB.Audio.init(); });
  await page.waitForTimeout(2500);
  const beat = 60 / BPM, KEEP = { shoot: 0.13, hit: 0.15, collect: 0.2, plant: 0.1, enemyDie: 0.08, prismFork: 0.2, armorPop: 0.1 }, last = {};
  const game = [], synth = [];
  for (const [t, name, amt] of plan.cues) (['whoosh', 'hit', 'rise'].includes(name) && amt != null ? synth : game).push([t * beat, name, amt == null ? 640 : amt]);
  const nextCut = (b) => Math.min(...plan.clips.map((c) => c[1]).concat(plan.stops).filter((x) => x > b));
  for (const [id, at, from] of plan.clips) for (const [f, e, x] of JSON.parse(fs.readFileSync(path.join(src, id, 'events.json'), 'utf8'))) {
    const t = at * beat + f / 60 - from; if (t < at * beat || t > nextCut(at) * beat || (id === 'hook' && f / 60 > 1.45)) continue; // slow motion after the blast: no live sounds
    if (['bossArrive', 'flagWarn', 'weatherWarn', 'superReady'].includes(e)) continue;
    game.push([t, e, x]);
  }
  game.sort((a, b) => a[0] - b[0]);
  const events = game.filter(([t, e]) => { if (last[e] != null && t - last[e] < (KEEP[e] || 0.05)) return false; last[e] = t; return true; });
  const b64 = await page.evaluate(async ({ events, synth, muffle, beat, seconds }) => {
    const ctx = window.__ctx, buf = await ctx.decodeAudioData(await (await fetch('assets/sounds/music/match.ogg')).arrayBuffer());
    const m = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); m.buffer = buf; lp.type = 'lowpass'; lp.Q.value = 0.9;
    muffle.forEach(([b, f], i) => (i ? lp.frequency.exponentialRampToValueAtTime(f, b * beat) : lp.frequency.setValueAtTime(f, 0)));
    g.gain.setValueAtTime(0.7, 0); g.gain.setValueAtTime(0.7, seconds - 1.1); g.gain.linearRampToValueAtTime(0, seconds - 0.05); m.connect(lp); lp.connect(g); g.connect(ctx.destination); m.start(0);
    const nb = ctx.createBuffer(1, 96000, 48000), d = nb.getChannelData(0); let s = 7; for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    const noise = (t, len, type, f0, f1, vol, shape, q = 1) => { const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain(), p = ctx.createStereoPanner(); n.buffer = nb; n.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); v.gain.setValueAtTime(0.0001, t);
      if (shape === 'swell') { v.gain.exponentialRampToValueAtTime(vol, t + len * 0.55); v.gain.exponentialRampToValueAtTime(0.0001, t + len); p.pan.setValueAtTime(-0.7, t); p.pan.linearRampToValueAtTime(0.7, t + len); } else if (shape === 'rise') { v.gain.exponentialRampToValueAtTime(vol, t + len * 0.97); v.gain.linearRampToValueAtTime(0, t + len); } else { v.gain.linearRampToValueAtTime(vol, t + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, t + len); }
      n.connect(f); f.connect(v); v.connect(p); p.connect(ctx.destination); n.start(t); n.stop(t + len + 0.02); };
    for (let [t, name, a] of synth) { t = Math.max(0, t);
      if (name === 'whoosh') noise(t, a * beat, 'bandpass', 380, 3200, 0.42, 'swell', 0.8);
      else if (name === 'rise') noise(t, a * beat, 'bandpass', 300, 5200, 0.22, 'rise', 1.4);
      else { const o = ctx.createOscillator(), v = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.32); v.gain.setValueAtTime(0.62 * a, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.55); o.connect(v); v.connect(ctx.destination); o.start(t); o.stop(t + 0.6); noise(t, 0.22, 'lowpass', 2400, 200, 0.3 * a, 'hit'); }
    }
    const by = new Map(); for (const [t, e, x] of events) { const k = Math.round(t * 375) / 375; if (!by.has(k)) by.set(k, []); by.get(k).push([e, x]); }
    const played = {}, fire = (l) => l.forEach(([e, x]) => { const ok = BB.Audio.play(e, { x, def: { x }, enemy: { x } }); played[e] = (played[e] || 0) + (ok ? 1 : 0); });
    for (const [t, l] of by) if (t <= 0) fire(l); else if (t < seconds - 0.05) ctx.suspend(t).then(() => { fire(l); OfflineAudioContext.prototype.resume.call(ctx); });
    const r = await ctx.startRendering(), L = r.getChannelData(0), R = r.getChannelData(1), f = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
    window.__played = played; const u = new Uint8Array(f.buffer); let o = ''; for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(o);
  }, { events, synth, muffle: plan.muffle, beat, seconds });
  console.log('sounds', JSON.stringify(await page.evaluate(() => window.__played)));
  const raw = path.join(WORK, 'promo.f32'), wav = path.join(WORK, 'promo.wav'); fs.writeFileSync(raw, Buffer.from(b64, 'base64')); await page.close();
  const ain = ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', raw], pre = 'alimiter=limit=0.92:attack=2:release=60', LN = 'loudnorm=I=-14:TP=-1.5:LRA=11';
  const m = await run('ffmpeg', ['-hide_banner', '-nostats', ...ain, '-af', `${pre},${LN}:print_format=json`, '-f', 'null', '-']), j = JSON.parse(m.stderr.slice(m.stderr.lastIndexOf('{'), m.stderr.lastIndexOf('}') + 1));
  await run('ffmpeg', ['-v', 'error', '-y', ...ain, '-af', `${pre},${LN}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset},aresample=48000`, wav]);
  return wav;
}

const [mode, ...rest] = process.argv.slice(2), first = await stage(), plan = await first.evaluate(() => window.PLAN);
const total = Math.round(plan.beats * 60 / BPM * FPS), seconds = total / FPS;
if (mode === 'still') {
  const dir = path.join(WORK, 'stills'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const pages = [first, ...await Promise.all([1, 2, 3].map(stage))], list = rest.map((b, i) => [i, +b]);
  await Promise.all(pages.map(async (p) => { for (let j; (j = list.shift());) fs.writeFileSync(path.join(dir, String(j[0]).padStart(3, '0') + '.jpg'), Buffer.from(await p.evaluate(([n, f]) => render(n, f), [Math.round(j[1] * 60 / BPM * FPS), FPS]), 'base64')); }));
} else {
  await first.close();
  const [wav] = await Promise.all([sound(plan, seconds), mode === 'sound' ? null : picture(total)]);
  const film = path.join(here, '..', 'bloom-brigade-promo-16x9.mp4');
  await run('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(out, '%05d.jpg'), '-i', wav, '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-maxrate', '20M', '-bufsize', '30M', '-profile:v', 'high', '-g', '60',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-t', String(seconds), film]);
  console.log('promo', seconds.toFixed(2) + 's', (fs.statSync(film).size / 1e6).toFixed(1) + ' MB ->', path.relative(process.cwd(), film));
}
await browser.close();
