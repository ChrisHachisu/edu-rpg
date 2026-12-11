'use strict';
// Record a mechanic probe as a phone-size video WITH the game's own sound, for the review kit.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5601/ \
//     node scripts/auto/clips/record.cjs <probe.cjs> <outDir>
// Writes <outDir>/raw.webm (video), audio.webm (game audio tapped from its AudioContext),
// marks.json (each probe screenshot tag with its time, for cutting) and offset.json.
// Screenshots go to <outDir>/shots, never to the shared project folder.
const fs = require('fs'), path = require('path');
const [probe, OUT, ...rest] = process.argv.slice(2);   // rest: the probe's own arguments (pt.cjs <segment> <in> <out>)
if (!probe || !OUT) { console.error('usage: record.cjs <probe.cjs> <outDir>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
process.env.PROBE_SHOTS = path.join(OUT, 'shots');
process.env.PROBE_OUT = process.env.PROBE_OUT || path.join(OUT, 'out');
process.env.D2_PLANS = process.env.D2_PLANS || path.resolve(__dirname, '../feel/data/plans');
const L = require('../../acts/probe/lib.cjs');
const marks = []; let t0 = null;
const mark = tag => { marks.push({ tag, t: (Date.now() - t0) / 1000 }); fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify(marks, null, 1)); };

// Sound on in every seeded save (probes seed it off).
const save0 = L.save;
// CLIP_RECORD=<n>: the hero is the jump menu's record n (a real child's level, stats and gear at
// that place, from the honest-player runs), not the probes' level 50 / 9999 HP hero.
const JUMP = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../public/acts-hifi/jump-points.json'), 'utf8'));
L.save = (o) => { const s = save0(o); s.player.soundEnabled = true; s.player.masterVolume = Number(process.env.CLIP_VOL || 0.8);
  if (process.env.CLIP_RECORD) { const r = JUMP.records[+process.env.CLIP_RECORD];
    for (const k of ['name', 'heroColor', 'level', 'exp', 'expToNext', 'hp', 'maxHp', 'atk', 'def', 'spd', 'equipment', 'quizDifficulty']) s.player[k] = JSON.parse(JSON.stringify(r[k]));
    for (const it of r.inventory) if (!s.player.inventory.some(i => i.itemId === it.itemId)) s.player.inventory.push({ ...it }); }
  return s; };

// Tap every connection into ctx.destination into a MediaStreamDestination and record it.
const TAP = () => {
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  const conn = AudioNode.prototype.connect;
  window.__CLIP__ = { recs: [] };
  const tapFor = ctx => {
    if (ctx.__tap) return ctx.__tap;
    const d = ctx.createMediaStreamDestination(); ctx.__tap = d;
    const r = new MediaRecorder(d.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 }); const chunks = [];
    const id = Date.now() + '-' + Math.random().toString(36).slice(2, 7), start = Date.now();
    r.ondataavailable = async e => { if (!e.data || !e.data.size) return; const buf = new Uint8Array(await e.data.arrayBuffer()); let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      try { window.__clipChunk(id, start, btoa(s)); } catch (err) {} };
    r.start(500); window.__CLIP__.recs.push({ r, chunks, start });
    return d;
  };
  AudioNode.prototype.connect = function (dst, ...a) {
    const out = conn.call(this, dst, ...a);
    try { if (dst && dst instanceof AudioDestinationNode) conn.call(this, tapFor(dst.context)); } catch (e) {}
    return out;
  };
  window.__CLIP__.stop = () => Promise.all(window.__CLIP__.recs.map(o => new Promise(res => { o.r.onstop = () => setTimeout(res, 300); o.r.stop(); })));
};

L.launch = async ({ dpr = 1 } = {}) => {
  const browser = await L.chromium.launch({ headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true,
    recordVideo: { dir: OUT, size: { width: 390, height: 844 } } });
  t0 = Date.now();
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; });
  const parts = {};
  await ctx.exposeBinding('__clipChunk', (src, id, start, b64) => { (parts[id] = parts[id] || { start, bufs: [] }).bufs.push(Buffer.from(b64, 'base64')); });
  await ctx.addInitScript(TAP);
  ctx.setDefaultTimeout(60000);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push({ t: 'pageerror', m: e.message }));
  const close0 = browser.close.bind(browser);
  browser.close = async () => {
    try {
      await page.evaluate(() => window.__CLIP__ ? window.__CLIP__.stop() : null); await page.waitForTimeout(800);
      const list = Object.values(parts).map((p, i) => { const f = `audio${i}.webm`; fs.writeFileSync(path.join(OUT, f), Buffer.concat(p.bufs)); return { file: f, offset: (p.start - t0) / 1000 }; });
      fs.writeFileSync(path.join(OUT, 'audio.json'), JSON.stringify(list, null, 1));
    } catch (e) { console.log('audio fetch failed', e.message); }
    const v = page.video(); await ctx.close(); if (v) fs.renameSync(await v.path(), path.join(OUT, 'raw.webm'));
    return close0();
  };
  return { browser, ctx, page, errors, requests: [], storage: {} };
};

// Each probe screenshot becomes a time mark.
for (const lib of ['_a-lib.cjs', '_b-lib.cjs']) {
  try { const M = require('../../acts/probe/mech/' + lib); const R = M.Run || M.default;
    if (R && R.prototype.shot) { const s0 = R.prototype.shot; R.prototype.shot = function (tag) { mark(tag); return s0.call(this, tag); }; } } catch (e) {}
}
// CLIP_BUFF_RECORD=<n>: the playthrough's buff() gives the jump record's real stats (full HP) instead of 9999.
if (process.env.CLIP_BUFF_RECORD) { try { const S = require('../../acts/probe/playthrough/ptlib.cjs').Session, r = JUMP.records[+process.env.CLIP_BUFF_RECORD];
  S.prototype.buff = async function () { await this.ev(r => { const s = window.__GAME_STATE__.player.state; Object.assign(s, { level: r.level, maxHp: r.maxHp, hp: r.maxHp, atk: r.atk, def: r.def, spd: r.spd }); }, r); }; } catch (e) {} }
try { const S = require('../../acts/probe/playthrough/ptlib.cjs').Session; const s0 = S.prototype.shot; S.prototype.shot = function (tag) { mark(tag); return s0.call(this, tag); }; } catch (e) {}
process.argv = [process.argv[0], path.resolve(probe), ...rest];
require(path.resolve(probe));
