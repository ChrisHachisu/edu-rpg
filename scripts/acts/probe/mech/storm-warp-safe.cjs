'use strict';
// Stormreach Spire: she stands still beside a floor's warp crystal, where a warp sets her down, for 45 s: no strike may hurt her.
// (22 Dec 2026: on floor 1 every strike hit her there.)  Control: 4 cells away on the open terrace the strikes must hit her.
//   KID_GRADE=1 NODE_OPTIONS="-r ./scripts/acts/probe/kid_stats.cjs" PROBE_URL=... node scripts/acts/probe/mech/storm-warp-safe.cjs [floors=1,3,5,6]   (STAND_S=45)
const { L, manifest } = require('./_a-lib.cjs'), M = manifest(), id = 'stormreachSpire';
(async () => { let fail = 0; const o = await L.launch(), page = o.page;
  for (const f of (process.argv[2] || '1,3,5,6').split(',').map(Number)) { const c = M.floors[`${id}-f${f}`].assets.find(a => a.kind === 'save');
    for (const [tag, dx, dy] of [['beside the crystal', 0, 1], ...(f === 1 ? [['control, open terrace', 4, 3]] : [])]) {
      await L.bootSave(page, L.save({ mapId: id, x: c.x + dx, y: c.y + dy, floor: f, flags: { ...L.allFlags(), 'boss.stormSentinel.defeated': false }, inventory: [] }));   // the storm of 6F ends with the Sentinel (22 Dec)
      await L.noEncounters(page); await page.evaluate(() => { const p = window.__GAME_STATE__.player; window.__hp0 = p.state.hp; });
      let n = 0, moved = false; const t0 = Date.now(); let at = null;
      while (Date.now() - t0 < (+process.env.STAND_S || 45) * 1000) { await page.waitForTimeout(1000);
        const s = await page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'), st = window.__QOK_DNG2__.ctx().state; if (w.showingMessage) for (const t of ['keydown', 'keyup']) { const e = new KeyboardEvent(t, { key: 'z', code: 'KeyZ', bubbles: true }); Object.defineProperty(e, 'keyCode', { get: () => 90 }); window.dispatchEvent(e); }
          const p = window.__GAME_STATE__.player.state, hp = p.hp; p.hp = window.__hp0; return { f: w.currentFloor || 1, n: st.struck || 0, hp, at: [w.heroTileX, w.heroTileY], seq: st.seq }; }); n = Math.max(n, s.n); if (!at) at = s.at; moved = s; }
      const ok = tag[0] === 'c' ? n > 0 : n === 0; if (!ok) fail++; if (tag[0] !== 'c') await page.screenshot({ path: `${process.env.PROBE_OUT || '/tmp'}/storm-warp-f${f}.jpg`, type: 'jpeg', quality: 60 });
      console.log(`[${ok ? 'PASS' : 'FAIL'}] f${f} ${tag} (${c.x + dx},${c.y + dy}): struck ${n} times in ${+process.env.STAND_S || 45} s, ${moved.seq} turns, ended at ${moved.at}`); } }
  await o.browser.close(); console.log(`storm-warp-safe: ${fail} FAIL`); process.exit(fail ? 1 : 0);
})();
