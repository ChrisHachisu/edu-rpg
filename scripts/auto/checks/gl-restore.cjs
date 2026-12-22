'use strict';
// Black overworld after a GPU context restore (owner, 2026-12-10: "went into a dungeon, cleared it,
// and when the player came out the overworld was completely black. After walking a bit she entered a
// patch that was painted, but the black section remained black").
//
// The cause: the Act 1 ground chunks are ImageBitmaps decoded once and kept. After a lost and
// restored WebGL context the resident chunks were re-uploaded from those same sources; when the
// sources no longer give pixels every resident chunk draws nothing (black, because build 92 hides
// the sea backing under covered ground) while a chunk decoded later paints normally. The fix
// (dq-tiles.js a1aArmGpuWatch, a1aSrcDead) re-fetches the window from scratch on restore.
//
// Cases (each from a seeded save at the Sunken Cellar mouth, Continue for real):
//   dungeon  walk into the Sunken Cellar, close every resident chunk bitmap, lose and restore the
//            context there, walk out: the ground under her must be painted, not black
//   field    the same on the overworld itself
//   refetch  a plain lose/restore (sources intact) re-asks for the window's base chunks
//
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5601/ node scripts/auto/checks/gl-restore.cjs [dungeon] [field] [refetch]
// Output: [PASS]/[FAIL] lines and a summary; exit 1 on any FAIL. GLR_OUT (default <tmp>/qok-glr): screenshots.
const path = require('path'), os = require('os'), fs = require('fs');
const OUT = process.env.GLR_OUT || path.join(os.tmpdir(), 'qok-glr');
fs.mkdirSync(OUT, { recursive: true });
process.env.PROBE_OUT = process.env.PROBE_OUT || OUT;
const L = require('../../acts/probe/lib.cjs');
let pass = 0, fail = 0;
const ok = (c, name, d) => { if (c) pass++; else fail++; console.log(`[${c ? 'PASS' : 'FAIL'}] ${name}${d ? ' -- ' + d : ''}`); };
const want = process.argv.slice(2), on = g => !want.length || want.includes(g);

// mean brightness of the play area around her (HUD and joystick left out): black ground is ~17
const ground = page => page.evaluate(() => new Promise(res => {
  const c = window.__PHASER_GAME__.canvas, g = window.__PHASER_GAME__;
  g.renderer.snapshotArea(Math.round(c.width * 0.45), Math.round(c.height * 0.25), Math.round(c.width * 0.5), Math.round(c.height * 0.3), img => {
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const x = cv.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, cv.width, cv.height).data; let s = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { s += (d[i] + d[i + 1] + d[i + 2]) / 3; n++; }
    res(Math.round(s / Math.max(1, n)));
  });
}));
const killAndRestore = (page, close) => page.evaluate(async close => {
  const g = window.__PHASER_GAME__; let n = 0;
  if (close) Object.keys(g.textures.list).forEach(k => { if (!/^a1a_/.test(k)) return; const s = g.textures.list[k].source[0];
    if (s && s.image && typeof s.image.close === 'function') { s.image.close(); n++; } });
  const ext = g.renderer.gl.getExtension('WEBGL_lose_context'); ext.loseContext();
  await new Promise(r => setTimeout(r, 1200)); ext.restoreContext(); await new Promise(r => setTimeout(r, 1200));
  return n;
}, close);
const boot = async () => { const S = await L.launch(); await L.bootSave(S.page, L.save({ mapId: 'overworld', x: 30, y: 279 }), { settle: 4000 }); return S; };
const walk = async (page, dy, until) => { for (let i = 0; i < 14; i++) { await L.stick(page, 0, dy, 550); if (until((await L.pos(page)).map)) return true; } return false; };

(async () => {
  if (on('dungeon')) {
    const S = await boot(), page = S.page;
    try {
      const b0 = await ground(page);
      const inn = await walk(page, -1, m => m !== 'overworld'); await page.waitForTimeout(2500);
      // since 5eac02ba the overworld's chunks leave the GPU on the way in: with none held there is no picture to kill
      const held = await page.evaluate(() => { const t = window.__PHASER_GAME__.textures.list; return Object.keys(t).filter(k => /^a1a_/.test(k) && t[k].source[0] && t[k].source[0].image && typeof t[k].source[0].image.close === 'function').length; });
      const n = await killAndRestore(page, true); await page.waitForTimeout(800);
      const out = await walk(page, 1, m => m === 'overworld'); await page.waitForTimeout(4000);
      const b1 = await ground(page); await L.shot(page, 'dungeon-out');
      ok(inn && out && n === held && b0 > 60 && b1 > 60, 'dungeon: after a context restore in the Sunken Cellar the overworld she walks out to is painted', JSON.stringify({ inn, out, held, closed: n, before: b0, after: b1 }));
    } finally { await S.browser.close(); }
  }
  if (on('field')) {
    const S = await boot(), page = S.page;
    try {
      const n = await killAndRestore(page, true); await page.waitForTimeout(4000);
      const b1 = await ground(page); await L.shot(page, 'field-after');
      ok(n > 0 && b1 > 60, 'field: after a context restore on the overworld the ground is painted again', JSON.stringify({ closed: n, after: b1 }));
    } finally { await S.browser.close(); }
  }
  if (on('refetch')) {
    const S = await boot(), page = S.page;
    try {
      const base = () => S.requests.filter(u => /act1-hifi\/.*base/.test(u)).length, n0 = base();
      await killAndRestore(page, false); await page.waitForTimeout(5000);
      const n1 = base() - n0, b1 = await ground(page);
      ok(n1 > 0 && b1 > 60, 'refetch: a restore asks for the window\'s base chunks again and the ground is painted', JSON.stringify({ refetched: n1, after: b1 }));
    } finally { await S.browser.close(); }
  }
  console.log(`gl-restore: ${pass + fail} checks, ${fail} FAIL -- ${fail || !pass ? 'FAIL' : 'PASS'} against ${process.env.PROBE_URL || ''}`);
  process.exit(fail || !pass ? 1 : 0);
})().catch(e => { console.log('[FAIL] crashed -- ' + (e && e.stack || e)); process.exit(1); });
