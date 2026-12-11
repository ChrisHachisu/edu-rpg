'use strict';
// How much the furigana observer costs while a talk box is up in a town (kanji mode): page responsiveness and
// main-thread time over 5 s. NODE_PATH=/opt/node-tools/node_modules PROBE_URL=<url> node scripts/furigana/probe_cost.cjs
const U = require('../auto/checks/_uilib.cjs');
(async () => {
  const o = await U.L.launch({ dpr: 2 }); const page = o.page;
  for (const off of [true, false]) {
    await U.boot(page, { locale: 'ja', kanji: true, mapId: 'millbrook', x: 32, y: 40 });
    if (off) await page.evaluate(() => localStorage.setItem('qok-furigana', '0')); else await page.evaluate(() => localStorage.removeItem('qok-furigana'));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__PHASER_GAME__.scene.getScene('WorldMapScene').handleNpcInteraction({ id: 'sage', dialogueKey: 'npc.sage.greeting', nameKey: 'npc.sage.name' }));
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => new Promise(res => { let frames = 0, t0 = performance.now(), worst = 0, last = t0;
      (function f() { const n = performance.now(); worst = Math.max(worst, n - last); last = n; frames++; if (n - t0 < 5000) requestAnimationFrame(f); else res({ fps: frames / 5, worstMs: Math.round(worst), ruby: document.querySelectorAll('ruby.qf').length, ticks: window.__QOKUI.ticks() }); })(); }));
    const t = Date.now(); await page.evaluate(() => 1); const ping = Date.now() - t;
    console.log((off ? 'furigana OFF ' : 'furigana ON  ') + JSON.stringify({ ...r, pingMs: ping }));
  }
  await o.browser.close();
})();
