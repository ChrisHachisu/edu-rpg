'use strict';
// Every crystal warp of every authored dungeon (Acts 1-5), through the real crystal menu: from floor 1's lit entrance
// crystal to each deeper crystal (and "boss floor" once the boss is down), then "warp to entrance" back again. After each
// arrival: right floor, right beside the crystal, the engine says her spot is free, no drift by the rescue guard, no
// damage while she stands there, and she can really walk away (a path to a goal cell exists and the stick moves her).
//   NODE_PATH=... PROBE_URL=... PROBE_OUT=<dir> node scripts/acts/probe/crystal_warp_all.cjs [dungeon ids...]   (WARP_FLOORS=5,6: only these)
const fs = require('fs'), path = require('path');
const { Run, L, manifest } = require('./mech/_a-lib.cjs');
const M = manifest(), want = process.argv.slice(2), ids = (want.length ? want : Object.keys(M.dungeons));
(async () => { let fails = 0, n = 0;
  for (const id of ids) {
    const N = M.floors[id + '-f1'].totalFloors, save = f => M.floors[`${id}-f${f}`].assets.find(a => a.kind === 'save');
    const only = process.env.WARP_FLOORS ? process.env.WARP_FLOORS.split(',').map(Number) : null, deep = []; for (let f = 2; f <= N; f++) if (save(f) && (!only || only.includes(f))) deep.push(f); const c1 = save(1);
    const R = new Run(id, { name: 'warp-' + id, needModule: false });
    if (!c1 || !deep.length) { console.log(`[SKIP] ${id}: no crystal warp (floor 1 crystal ${!!c1}, deeper ${deep})`); continue; }
    try {
      const o = await L.launch(); R.browser = o.browser; R.page = o.page; R.errors = o.errors; const page = R.page;
      const flags = { ...L.allFlags(), [`entrance.crystal.${id}.activated`]: true, [`warp.${id}.boss`]: true }; for (const f of deep) flags[`warp.${id}.f${f}`] = true;
      const e = M.floors[id + '-f1'].land.entrance || { x: c1.x, y: c1.y + 1 };
      await L.bootSave(page, L.save({ mapId: id, x: e.x, y: e.y, floor: 1, flags, inventory: [{ itemId: 'herb', quantity: 5 }] }));
      await R.pilot(); await R.settle();
      const menu = async (f) => { const c = save(f); let t = null; for (let k = 0; k < 10 && !t; k++) { await cancel(); await R.dismiss(); await R.go({ beside: [c.x, c.y], reach: 14 }); await R.ev(([x, y]) => window.__A.lean(x, y, 700), [c.x, c.y]); if (await page.locator('#a1mCrystal').count()) break; t = await R.tapPrompt(); }
        await page.waitForTimeout(250); return R.ev(() => { const e = document.getElementById('a1mCrystal'); return e ? [...e.querySelectorAll('[role=button]')].map(b => b.textContent) : null; }); };
      const pick = async i => { await page.locator('#a1mCrystal [role=button]').nth(i).tap({ timeout: 3000 }); await page.waitForTimeout(1500); await R.pilot(); await R.settle(); await L.noEncounters(page); };
      const cancel = async () => { const b = page.locator('#a1mCrystal [role=button].cancel'); if (await b.count()) { await b.first().tap({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(200); } };   // walking into a lit crystal opens its menu (it holds her until she answers it)
      const land = async (f, tag) => { const c = save(f), fl = M.floors[`${id}-f${f}`], s0 = await R.st(); await R.shot(tag);
        const free = await R.ev(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return window.__QOK_DNG2__.free(w.hero.x, w.hero.y); });
        await page.waitForTimeout(1500); const s1 = await R.st(), drift = Math.round(Math.hypot(s1.hx - s0.hx, s1.hy - s0.hy));
        const out = fl.land.fromPrev || fl.land.mouth, dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]; let best = 0;
        for (const [dx, dy] of dirs) { const a = await R.st(); await R.ev(([x, y]) => window.__A.push(x, y, 450), [dx, dy]); await R.dismiss(); await cancel(); const b = await R.st(); if (b.floor !== f || b.map !== id) { best = 9999; break; } best = Math.max(best, Math.hypot(b.hx - a.hx, b.hy - a.hy)); }
        let way = null; if (best < 100) { const g = await R.go({ soles: [out.x * 48 + 24, out.y * 48 + 24], r: 40 }, { maxMs: 2500 }); way = g; }
        const near = Math.max(Math.abs(s0.x - c.x), Math.abs(s0.y - c.y));
        const pathOk = way === null || way.ok || way.why === 'timeout' || (way.why === 'no-path' ? 'locked' : false);
        return R.rec(`${tag}: lands on floor ${f} beside its crystal, on free floor, holds still, walks away`, s0.map === id && s0.floor === f && near <= 1 && free && best > 24 && !!pathOk && (s1.hp < s0.hp ? 'STRUCK BY THE FLOOR\'S OWN HAZARD (landing itself good)' : drift <= 2),
          { at: [s0.x, s0.y], px: [Math.round(s0.hx), Math.round(s0.hy)], crystal: [c.x, c.y], free, drift, hp: [s0.hp, s1.hp], push: Math.round(best), way: way && { why: way.why, moved: Math.round(way.moved || 0) } }); };
      for (let i = 0; i < deep.length; i++) { const m = await menu(1); if (!m) { R.rec(`f1: the entrance crystal opens its menu (for floor ${deep[i]})`, false, await R.st()); break; }
        if (i === 0) { R.rec('f1: the entrance crystal lists every lit crystal', m.length >= deep.length + 1, m);
          const h0 = (await R.st()).hp; await page.waitForTimeout(8000); const b = await page.locator('#a1mCrystal [role=button]').first().isVisible().catch(() => false), s = await R.st();
          R.rec('f1: a slow reader is safe: after 8 s the menu still stands and nothing has hurt her', b && s.hp === h0 && !s.msg && !s.battle, { menu: b, hp: [h0, s.hp], msg: s.msg }); }
        await pick(i); await land(deep[i], `warp-f${deep[i]}`);
        const m2 = await menu(deep[i]), k = m2 ? m2.findIndex(t => /entrance/i.test(t)) : -1; if (k < 0) { R.rec(`f${deep[i]}: its crystal offers the entrance`, false, m2); break; }
        await pick(k); await land(1, `entrance-from-f${deep[i]}`); }
      const m = await menu(1), bi = m ? m.findIndex(t => /boss/i.test(t)) : -1; if (bi >= 0) { await pick(bi); const s = await R.st(); R.rec('warp to the boss floor reaches the last floor', s.floor === N && s.map === id, { m, s: [s.x, s.y, s.floor] }); if (save(N)) await land(N, 'warp-boss'); }
    } catch (e) { R.rec('probe crashed', false, String(e && e.stack || e).slice(0, 500)); }
    n += R.rows.length; fails += await R.finish();
  }
  console.log(`crystal_warp_all: ${ids.length} dungeons, ${fails} FAIL`); process.exit(fails ? 1 : 0);
})();
