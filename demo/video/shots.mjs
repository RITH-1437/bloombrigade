/* Shot lists for both cuts. Lengths are in beats of assets/sounds/music/match.ogg (about 145 BPM), so every cut lands on the beat.
 *   stage/seed/at  which match, which seed, and the in-game second the shot opens on (bot.js replays it identically)
 *   speed          in-game seconds per second of video (1 = real time; planting montages are time-lapse)
 *   cam            [x, y, w, h] in the game's 1280x720 space; `to` = where the camera ends. No cam = the whole frame
 *   view 'tall'    the game's own 9:16 layout (sky above the lawn, soil below); its cam space is 1280x2276, lawn centred
 *   dom            a menu or result screen instead of the lawn ('fresh' = what a new player sees)
 */
export const BPM = 145, FPS = 30;
export const CUTS = {
  ad: { w: 1080, h: 1920, file: 'bloom-brigade-ad-9x16.mp4', shots: [
    { id: 'hook', beats: 4, stage: 'c6', seed: 11, at: 133.55, cam: [790, 0, 405, 720], to: [815, 60, 365, 649], text: 'This garden *bites back*', style: 'hook' },
    { id: 'plant', beats: 5, stage: 'c5', seed: 8, at: 20, speed: 28, view: 'tall', cam: [150, 352, 900, 1600], text: 'Plant sprouts. Hold *5 lanes*' },
    { id: 'swarm', beats: 6, stage: 'c5', seed: 8, at: 101.9, cam: [700, 0, 405, 720], to: [800, 0, 405, 720], text: 'Stop the *Gloomling* swarm' },
    { id: 'super', beats: 5, stage: 'c6', seed: 1, at: 104.0, cam: [375, 0, 405, 720], to: [420, 0, 405, 720], text: 'Unleash *Super Bloom*' },
    { id: 'upgrade', beats: 4, dom: 'upgrades', view: 'tall', text: '*Upgrade* every sprout' },
    { id: 'boss', beats: 5, stage: 'c6', seed: 11, at: 122.0, view: 'tall', cam: [310, 446, 800, 1422], to: [330, 480, 760, 1351], text: 'Then the *boss* shows up' },
    { id: 'clear', beats: 2, dom: 'win', stage: 'c6', seed: 11, view: 'tall', text: '' },
    { id: 'cta', beats: 6, dom: 'fresh', view: 'tall', text: 'Play *free* in your browser', style: 'cta' },
  ] },
  trailer: { w: 1920, h: 1080, file: 'bloom-brigade-launch-trailer-16x9.mp4', shots: [
    { id: 'fog', beats: 5, stage: 'c8', seed: 11, at: 80.6, cam: [490, 130, 620, 349], to: [420, 118, 690, 388], text: 'Something’s in the *fog*', style: 'hook' },
    { id: 'title', beats: 6, dom: 'menu', cam: [0, 0, 1280, 720], to: [36, 70, 720, 405], text: '' },
    { id: 'plant', beats: 8, stage: 'c5', seed: 8, at: 14, speed: 20, text: 'Plant sprouts. Gather *dew*' },
    { id: 'lanes', beats: 8, stage: 'c5', seed: 8, at: 101.0, cam: [0, 0, 1280, 720], to: [140, 60, 1100, 619], text: 'Hold all *five lanes*' },
    { id: 'super', beats: 6, stage: 'c6', seed: 1, at: 104.0, text: 'Unleash *Super Bloom*' },
    { id: 'blast', beats: 6, stage: 'c6', seed: 11, at: 133.55, cam: [300, 60, 980, 551], to: [420, 100, 860, 484], text: 'Blast the *whole swarm*' },
    { id: 'worlds', beats: 5, dom: 'worlds', cam: [56, 236, 700, 394], to: [524, 236, 700, 394], text: '*3 worlds.* 18 stages' },
    { id: 'crystal', beats: 5, stage: 'c14', seed: 1, at: 111.2, text: 'New lawns. *New tricks*' },
    { id: 'upgrade', beats: 5, dom: 'upgrades', cam: [50, 220, 860, 484], to: [70, 226, 800, 450], text: '*Upgrade* every sprout' },
    { id: 'garden', beats: 4, dom: 'garden', cam: [40, 190, 940, 529], to: [80, 210, 860, 484], text: 'Grow *coins*' },
    { id: 'boss', beats: 8, stage: 'c6', seed: 11, at: 122.0, text: 'Face the *Mire Monarch*' },
    { id: 'boss2', beats: 5, stage: 'c18', seed: 16, at: 145.8, text: 'Then *the next one*' },
    { id: 'clear', beats: 4, dom: 'win', stage: 'c6', seed: 11, text: '' },
    { id: 'cta', beats: 8, dom: 'fresh', text: 'Play *free* in your browser', style: 'cta' },
  ] },
  /* Source clips for the animated promo (promo.js): the whole frame at 60 fps, no titles, no camera. Length in seconds. */
  promo: { w: 2560, h: 1440, fps: 60, clips: true, shots: [
    { id: 'hook', secs: 2.7, stage: 'c6', seed: 11, at: 133.5 },
    { id: 'plant', secs: 3.8, stage: 'c5', seed: 8, at: 14, speed: 18 },
    { id: 'lanes', secs: 4.2, stage: 'c5', seed: 8, at: 101.0 },
    { id: 'super', secs: 3.4, stage: 'c6', seed: 1, at: 104.0 },
    { id: 'final', secs: 2.4, stage: 'c6', seed: 1, at: 135.8 },
    { id: 'fog', secs: 2.8, stage: 'c8', seed: 11, at: 80.9 },
    { id: 'crystal', secs: 2.8, stage: 'c14', seed: 1, at: 111.3 },
    { id: 'boss', secs: 2.8, stage: 'c6', seed: 11, at: 122.0 },
    { id: 'boss2', secs: 2.8, stage: 'c18', seed: 16, at: 145.8 },
    { id: 'upgrade', secs: 1.9, dom: 'upgrades' },
    { id: 'garden', secs: 0.02, dom: 'garden' },
    { id: 'win', secs: 0.02, dom: 'win', stage: 'c6', seed: 11 },
  ] },
};
/** Frame ranges: [first, end) of every shot in a cut. */
export function frames(cut) {
  let b = 0;
  if (cut.clips) return cut.shots.map((s) => ({ ...s, from: 0, end: Math.max(1, Math.round(s.secs * cut.fps)) }));
  const at = (x) => Math.round((x * 60 / BPM) * FPS);
  return cut.shots.map((s) => { const r = { ...s, from: at(b), end: at(b + s.beats) }; b += s.beats; return r; });
}
