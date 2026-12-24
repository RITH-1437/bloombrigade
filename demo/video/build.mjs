/* Assembles the recorded frames into the finished videos in demo/.
 *   node demo/video/build.mjs [ad|trailer]        (after capture.mjs; same WORK, CHROMIUM_PATH and GAME_URL)
 * Titles use the game's own wood, parchment and gold. Sound effects are the game's own, played by its audio code into an
 * offline mix at the exact frames they happened. Music is assets/sounds/music/match.ogg (CC0). Loudness: -14 LUFS, -1.5 dBTP.
 */
import { chromium } from 'playwright';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUTS, FPS, frames } from './shots.mjs';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url)), demo = path.dirname(here);
const WORK = process.env.WORK || path.join(os.tmpdir(), 'bloom-video');
const URL = process.env.GAME_URL || 'https://bloom-brigade.vercel.app/';
const MUSIC = path.join(demo, '..', 'assets', 'sounds', 'music', 'match.ogg');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

/* ---- titles: one transparent PNG per shot */
const rich = (t) => t.replace(/\*(.+?)\*/g, '<b>$1</b>');
function titleHtml(cut, s) {
  const tall = cut.h > cut.w;
  const place = s.style === 'cta' ? (tall ? 'top:850px' : 'top:560px') : s.style === 'hook' ? (tall ? 'top:330px' : 'top:700px') : s.dom && tall ? 'top:1040px' : tall ? 'top:262px' : 'bottom:64px';
  // Tall: text stays inside x 60..900 and y 250..1260, clear of the apps' own buttons and captions.
  const box = tall ? 'left:60px;width:' + 900 + 'px' : 'left:0;width:1920px';
  const cta = s.style === 'cta' ? '<div class="url">bloom-brigade.vercel.app</div><div class="note">' + (tall ? 'On a phone? Turn it sideways to play' : 'No download. Desktop, tablet and phone') + '</div>' : '';
  return `<style>*{margin:0;box-sizing:border-box}body{width:${cut.w}px;height:${cut.h}px;background:transparent;font-family:"SF Pro Rounded","Arial Rounded MT Bold","Nunito","Segoe UI","Trebuchet MS",sans-serif;font-weight:900}
  .w{position:absolute;${box};${place};text-align:center}
  .t{display:inline-block;color:#fff4d6;line-height:1.08;text-wrap:balance;font-size:${tall ? 74 : 62}px}.t b{color:#ffd85a;font-weight:900}
  .plank .t,.cta .p{padding:${tall ? '20px 44px 26px' : '14px 46px 20px'};border:6px solid #4a2810;border-radius:28px;background:linear-gradient(180deg,#b9763a,#a5662f 45%,#7d4a20);box-shadow:inset 0 4px 0 #dba264,0 10px 0 rgba(40,20,6,.55),0 18px 34px rgba(0,0,0,.35);text-shadow:0 4px 0 #4a2810}
  .hook .t{font-size:${tall ? 128 : 112}px;-webkit-text-stroke:${tall ? 26 : 22}px #3b2412;paint-order:stroke fill;text-shadow:0 12px 0 rgba(40,20,6,.6)}
  .cta .p{display:inline-block;width:${tall ? 880 : 1180}px;padding:${tall ? '34px 30px 40px' : '26px 40px 32px'}}.cta .t{font-size:${tall ? 84 : 76}px;text-shadow:0 5px 0 #4a2810}
  .url{margin:22px auto 0;display:inline-block;white-space:nowrap;padding:14px 34px 18px;border-radius:22px;border:5px solid #2a6a1d;background:linear-gradient(180deg,#8fdc5c,#4ea533);color:#fff;font-size:${tall ? 56 : 62}px;text-shadow:0 3px 0 #2a6a1d}
  .note{margin-top:20px;font-size:${tall ? 40 : 38}px;color:#fff4d6;font-weight:700;text-shadow:0 3px 0 #4a2810}</style>
  <div class="w ${s.style || 'plank'}">${s.style === 'cta' ? '<div class="p">' : ''}<div class="t">${rich(s.text)}</div>${cta}${s.style === 'cta' ? '</div>' : ''}</div>`;
}
async function titles(name, cut, list) {
  const page = await browser.newPage({ viewport: { width: cut.w, height: cut.h } });
  for (const s of list) if (s.text) { await page.setContent(titleHtml(cut, s)); await page.screenshot({ path: path.join(WORK, name, s.id + '.png'), omitBackground: true }); }
  await page.close();
}

/* ---- sound effects: the game's audio code, rendered offline */
const GAP = { shoot: 0.14, hit: 0.16, collect: 0.2, plant: 0.1, enemyDie: 0.08, bite: 0.25, prismFork: 0.2 };
const EXTRA = { upgrades: [[0.3, 'purchase'], [0.62, 'purchase']], win: [[0, 'win']], garden: [[0, 'select']], worlds: [[0, 'select']], fresh: [[0, 'unlock']] };
function events(name, list) {
  const out = [], last = {};
  for (const s of list) {
    const file = path.join(WORK, name, s.id, 'events.json'), n = s.end - s.from;
    const ev = s.dom ? (EXTRA[s.dom] || []).map(([k, e]) => [Math.round(n * k), e, 0]) : JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [f, e, x] of ev) {
      if (s.speed > 1 && e !== 'plant' && e !== 'collect') continue; // time-lapse: keep the planting, drop the chatter
      const t = (s.from + f) / FPS;
      if (last[e] != null && t - last[e] < (GAP[e] || 0.05) * (s.speed > 1 ? 1.6 : 1)) continue;
      last[e] = t; out.push([t, e, x]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
}
async function sfx(name, list, total) {
  const page = await browser.newPage();
  await page.addInitScript((secs) => {
    class Ctx extends OfflineAudioContext { constructor() { super(2, Math.ceil(secs * 48000), 48000); window.__ctx = this; } get state() { return 'running'; } }
    window.AudioContext = Ctx;
  }, total);
  await page.goto(URL);
  await page.waitForFunction(() => window.BB && BB.app && BB.app.hud && BB.Audio);
  await page.evaluate(() => { BB.Audio.setMusicVolume(0); BB.Audio.init(); });
  await page.waitForTimeout(2500); // sample files load and decode
  const b64 = await page.evaluate(async (ev) => {
    const ctx = window.__ctx, by = new Map();
    for (const [t, e, x] of ev) { const k = Math.round(t * 375) / 375; if (!by.has(k)) by.set(k, []); by.get(k).push([e, x]); }
    const fire = (l) => l.forEach(([e, x]) => BB.Audio.play(e, { x, def: { x }, enemy: { x } }));
    for (const [t, l] of by) if (t <= 0) fire(l); else ctx.suspend(t).then(() => { fire(l); OfflineAudioContext.prototype.resume.call(ctx); });
    const buf = await ctx.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1);
    const f = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
    const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  }, events(name, list));
  const raw = path.join(WORK, name, 'sfx.f32'); fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
  await page.close(); return raw;
}

/* ---- picture and master */
async function build(name) {
  const cut = CUTS[name], list = frames(cut), total = list.at(-1).end / FPS;
  const [raw] = await Promise.all([sfx(name, list, total), titles(name, cut, list)]);
  const mix = `[0:a]atrim=0:${total},volume=0.75[m];[1:a]volume=1.25[s];[m][s]amix=inputs=2:normalize=0,alimiter=limit=0.9,afade=t=out:st=${total - 0.9}:d=0.9`;
  const ain = ['-i', MUSIC, '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', raw];
  const LN = 'loudnorm=I=-14:TP=-1.5:LRA=11';
  const wav = path.join(WORK, name, 'mix.wav');
  const audio = (async () => {
    const m = await run('ffmpeg', ['-hide_banner', '-nostats', ...ain, '-filter_complex', mix + `,${LN}:print_format=json`, '-f', 'null', '-']);
    const j = JSON.parse(m.stderr.slice(m.stderr.lastIndexOf('{'), m.stderr.lastIndexOf('}') + 1));
    await run('ffmpeg', ['-v', 'error', '-y', ...ain, '-filter_complex', mix + `,${LN}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset},aresample=48000`, wav]);
  })();
  const files = new Array(list.length), todo = list.map((s, i) => [s, i]);
  const encode = async (s) => { // each shot on its own; joined without re-encoding
    const out = path.join(WORK, name, s.id + '.mp4'), n = s.end - s.from;
    const a = ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(WORK, name, s.id, '%04d.jpg')];
    let f = '[0:v]scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[v]';
    if (s.text) {
      a.push('-loop', '1', '-framerate', String(FPS), '-i', path.join(WORK, name, s.id + '.png'));
      f = `[1:v]format=rgba,fade=t=in:st=0:d=0.13:alpha=1[t];[0:v]scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[b];[b][t]overlay=x=0:y='if(lt(t,0.23),70*pow(1-t/0.23,3),0)':eval=frame:shortest=1:format=auto,format=yuv420p[v]`;
    }
    await run('ffmpeg', [...a, '-filter_complex', f, '-map', '[v]', '-frames:v', String(n), '-r', String(FPS), '-threads', '3', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-profile:v', 'high', '-g', '30',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', out]);
    return `file '${out}'`;
  };
  await audio;
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = todo.shift());) files[j[1]] = await encode(j[0]); })); // three at a time
  const txt = path.join(WORK, name, 'list.txt'); fs.writeFileSync(txt, files.join('\n'));
  const out = path.join(demo, cut.file);
  await run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', txt, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-t', String(total), out]);
  console.log(name, total.toFixed(2) + 's', (fs.statSync(out).size / 1e6).toFixed(1) + ' MB ->', path.relative(process.cwd(), out));
}
await Promise.all((process.argv[2] ? [process.argv[2]] : Object.keys(CUTS).filter((k) => !CUTS[k].clips)).map(build));
await browser.close();
