'use strict';
// A1D2 save migration (A1FIX 22 Dec, dq-tiles.js a1d2Migrate): an old save's Act 1 chest / torch flags are keyed by the
// OLD floors' cells; on the new floors they are mapped once per dungeon so opened treasure stays opened.
// Seeded v4 saves, Continue from the title (the real load path), then:
//   A  Coastal Reef f1, 3 of the old f1's 5 chests opened, coral titan alive: 3 new f1 chests opened (nearest the way in
//      first), none on f2/f3; the opened ones are drawn open (tile 8) and say "empty"; the rest stay closed (tile 4);
//      a second ask changes nothing (marker a1d2.migrated.coastalReef).
//   B  Misty Grotto f2, Giant Toad beaten, old f1 chests + torches flagged: every chest and torch of all 5 new floors
//      opened/picked, old torch cells that are not new torches gone.
//   C  a fresh save on Coastal Reef f1 (no old flags): marker set, nothing opened.
//   D  kill switch qok-a1d2=0: no migration, old flags untouched.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5621/ PROBE_OUT=<dir> node scripts/acts/probe/a1d2_save_migrate.cjs
const fs = require('fs'), path = require('path');
const L = require('./lib.cjs');
const ROOT = path.resolve(__dirname, '../../..');
const MAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-dungeons/manifest.json'), 'utf8')).floors;
const rows = []; let fail = 0;
const rec = (name, ok, note) => { if (!ok) fail++; rows.push({ name, ok, note });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note !== undefined ? ' -- ' + JSON.stringify(note).slice(0, 500) : ''}`); };
const chestsOf = k => MAN[k].assets.filter(a => a.kind === 'chest');
const torchesOf = k => (MAN[k].mech || []).concat(MAN[k].assets).filter(a => a.kind === 'torch');
const flagsNow = page => page.evaluate(() => ({ ...window.__GAME_STATE__.player.state.storyFlags }));
fs.mkdirSync(L.OUT, { recursive: true });

(async () => {
  const { browser, page, errors } = await L.launch();
  try {
    // ---- A ----
    const oldA = { 'chest.coastalReef.f1.37.14': true, 'chest.coastalReef.f1.29.24': true, 'chest.coastalReef.f1.28.36': true };
    const la = MAN['coastalReef-f1'].land.mouth;
    await L.bootSave(page, L.save({ mapId: 'coastalReef', floor: 1, x: la.x, y: la.y, flags: oldA }));
    let F = await flagsNow(page);
    const f1 = chestsOf('coastalReef-f1').filter(c => F[`chest.coastalReef.f1.${c.x}.${c.y}`]);
    const near = chestsOf('coastalReef-f1').map(c => ({ c, d: Math.abs(c.x - la.x) + Math.abs(c.y - la.y) })).sort((a, b) => a.d - b.d).slice(0, 3).map(o => o.c);
    const f23 = ['coastalReef-f2', 'coastalReef-f3'].flatMap(k => chestsOf(k).filter(c => F[`chest.coastalReef.f${MAN[k].floor || k.slice(-1)}.${c.x}.${c.y}`]));
    rec('A: old save, 3 old f1 chests opened -> 3 new f1 chests opened, the 3 nearest the way in; f2/f3 untouched',
      F['a1d2.migrated.coastalReef'] === true && f1.length === 3 && near.every(c => f1.includes(c)) && f23.length === 0,
      { opened: f1.map(c => [c.x, c.y]), nearest: near.map(c => [c.x, c.y]), f23: f23.length });
    const tiles = await page.evaluate(cs => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return cs.map(c => w.mapData[c.y][c.x]); }, chestsOf('coastalReef-f1'));
    const want = chestsOf('coastalReef-f1').map(c => (f1.includes(c) ? 8 : 4));
    rec('A: opened chests are drawn open (tile 8), the others closed (tile 4)', JSON.stringify(tiles) === JSON.stringify(want), { tiles, want });
    const msg = await page.evaluate(c => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); const g0 = window.__GAME_STATE__.player.state.gold;
      const r = w.tryOpenTreasure(c.x, c.y); const t = w.messageText && w.messageText.text; return { r, gold: window.__GAME_STATE__.player.state.gold - g0, t: t || null }; }, f1[0]);
    rec('A: an opened (migrated) chest gives nothing again (the engine treats its open tile as no chest)', msg.gold === 0 && (msg.r === false || /empty/i.test(msg.t || '')), msg);
    await page.screenshot({ path: path.join(L.OUT, 'A-reef-f1-migrated.png') });
    await page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); try { w.hideMessage && w.hideMessage(); } catch (e) {} });
    const again = await page.evaluate(() => window.__QOK_A1D2_MIGRATE__('coastalReef'));
    rec('A: once only (a second ask is a no-op)', again === null, again);
    // ---- B ----
    const oldB = { 'boss.giantToad.defeated': true, 'chest.mistyGrotto.f1.36.7': true, 'chest.mistyGrotto.f1.10.21': true,
      'a1mech.torch.mistyGrotto.f1.39.26': true, 'a1mech.torch.mistyGrotto.f1.28.13': true, 'a1mech.torch.mistyGrotto.f1.10.4': true };
    const lb = MAN['mistyGrotto-f2'].land.fromPrev;
    await L.bootSave(page, L.save({ mapId: 'mistyGrotto', floor: 2, x: lb.x, y: lb.y, flags: oldB }));
    F = await flagsNow(page);
    const miss = [], tmiss = [];
    for (let n = 1; n <= 5; n++) { const k = `mistyGrotto-f${n}`;
      for (const c of chestsOf(k)) if (!F[`chest.mistyGrotto.f${n}.${c.x}.${c.y}`]) miss.push([n, c.x, c.y]);
      for (const t of torchesOf(k)) if (!F[`a1mech.torch.mistyGrotto.f${n}.${t.x}.${t.y}`]) tmiss.push([n, t.x, t.y]); }
    const stale = ['a1mech.torch.mistyGrotto.f1.39.26', 'a1mech.torch.mistyGrotto.f1.28.13', 'a1mech.torch.mistyGrotto.f1.10.4'].filter(k => F[k]);
    rec('B: Toad beaten -> every chest and torch of the 5 new floors opened/picked; old torch cells gone',
      F['a1d2.migrated.mistyGrotto'] === true && !miss.length && !tmiss.length && !stale.length, { miss, tmiss, stale });
    await page.screenshot({ path: path.join(L.OUT, 'B-misty-f2-migrated.png') });
    // ---- C ----
    await L.bootSave(page, L.save({ mapId: 'coastalReef', floor: 1, x: la.x, y: la.y }));
    F = await flagsNow(page);
    const anyC = Object.keys(F).filter(k => /^chest\.coastalReef\./.test(k) && F[k]);
    rec('C: fresh save -> marker set, nothing opened', F['a1d2.migrated.coastalReef'] === true && anyC.length === 0, { anyC });
    // ---- D ----
    await L.bootSave(page, L.save({ mapId: 'coastalReef', floor: 1, x: 34, y: 30, flags: oldA }), { extra: { 'qok-a1d2': '0' } });
    F = await flagsNow(page);
    rec('D: kill switch qok-a1d2=0 -> no migration, old flags as they were',
      !F['a1d2.migrated.coastalReef'] && Object.keys(oldA).every(k => F[k]) && Object.keys(F).filter(k => /^chest\.coastalReef\./.test(k)).length === 3, {});
  } catch (e) { rec('probe ran to the end', false, e.stack || String(e)); }
  const pe = errors.filter(e => e.t === 'pageerror');
  rec('no page errors', pe.length === 0, pe.slice(0, 3));
  fs.writeFileSync(path.join(L.OUT, 'a1d2_save_migrate.json'), JSON.stringify(rows, null, 1));
  await browser.close();
  console.log(`A1D2-MIGRATE ${rows.length - fail}/${rows.length}${fail ? ' FAIL' : ''}`);
  process.exit(fail ? 1 : 0);
})();
