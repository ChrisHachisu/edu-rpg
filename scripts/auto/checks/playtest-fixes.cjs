'use strict';
// Fixes from the build 105 play test (23 Dec 2026): Escape Crystal doors, Quiz Timer off, selling asks first, healing items at
// full HP, and the message when the device is full.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5505/ node scripts/auto/checks/playtest-fixes.cjs [crystal|siblings|timer|shop|small ...]
const D = require('../explore/d4lib.cjs'), { L, recSave, tap, dig } = D;
let pass = 0, fail = 0, page;
const rec = (name, ok, note) => { ok ? pass++ : fail++; console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note !== undefined ? ' -- ' + JSON.stringify(note).slice(0, 400) : ''}`); };
const wait = ms => page.waitForTimeout(ms);
async function boot(save, more = {}) { await D.freshLS(page, D.slotLS({ 1: { auto: save }, ...more }, 1, {})); await D.waitTitleSlots(page); const r = await D.loadSlotUI(page, 1, 0); if (!r.ok) throw new Error('boot ' + JSON.stringify(r)); await L.noEncounters(page); }
const give = (id, n) => s => { s.player.inventory = s.player.inventory.filter(x => x.itemId !== id); s.player.inventory.push({ itemId: id, quantity: n }); };
const count = id => page.evaluate(id => window.__GAME_STATE__.player.getItemCount(id), id);
const field = m => recSave('ironkeep:gate', s => { s.player.position = { mapId: 'overworld', x: 172, y: 335, floor: 1 }; m && m(s); });
async function useCrystal() {
  await tap(page, '#fieldTabs [data-fi="1"]'); await wait(1000);
  const i = await page.$$eval('[data-act="item"]', e => { const x = e.find(x => /Escape/i.test(x.innerText)); return x ? x.getAttribute('data-i') : null; });
  await tap(page, `[data-act="item"][data-i="${i}"]`); await wait(4500); return dig(page);
}
const T = {};
// a fresh page inside the dungeon (= the app was closed and opened again), then the crystal: she stands at that dungeon's own door and can walk
T.crystal = async () => {
  for (const id of ['mistyGrotto', 'whisperingWoodsCave', 'coastalReef', 'crystalCave', 'sunkenCellar', 'ironMine', 'demonCastle']) {
    const cellar = id === 'sunkenCellar';   // no jump record: a Misty Grotto save moved to its arrival cell
    const door = cellar ? { mapId: 'overworld', x: 30, y: 275 } : D.PTS[id + ':entrance'].pos;
    await boot(recSave(cellar ? 'mistyGrotto:f2' : id + ':f2', s => { give('escapeCrystal', 2)(s); if (cellar) s.player.position = { mapId: 'sunkenCellar', x: 50, y: 1, floor: 1 }; }));
    const d = await useCrystal(), dist = d.map === door.mapId ? Math.abs(d.cell[0] - door.x) + Math.abs(d.cell[1] - door.y) : 999, m = await D.canMove(page);
    rec(`crystal after a restart in ${id}: at its own door, free to walk`, dist <= 4 && m.ok, { landed: [d.map, d.cell], door: [door.x, door.y], dist, move: m.ok });
  }
};
// the first adventure's door must be forgotten when the second is loaded
T.siblings = async () => {
  await boot(recSave('demonCastle:f3'), { 2: { auto: recSave('ironMine:f2', give('escapeCrystal', 2)) } });
  await page.evaluate(() => { const g = window.__GAME_STATE__; g.__dungeonEntryMap = 'overworld'; g.__dungeonEntryX = 85; g.__dungeonEntryY = 32; });   // as after walking into the Demon Castle
  await tap(page, '#fieldTabs [data-fi="3"]'); await wait(1200); await tap(page, '[data-act="quitAsk"]'); await wait(700); await tap(page, '[data-act="quitConfirm"]'); await wait(3500);
  const r = await D.loadSlotUI(page, 2, 0); await L.noEncounters(page);
  const d = await useCrystal(), door = D.PTS['ironMine:entrance'].pos;
  rec("two adventures: the second child's crystal leads to her own dungeon's door", r.ok && Math.abs(d.cell[0] - door.x) + Math.abs(d.cell[1] - door.y) <= 4, { at: d.cell, door: [door.x, door.y] });
};
T.timer = async () => {
  for (const on of [true, false]) {
    await boot(field(s => { s.player.timerEnabled = on; s.player.quizDifficulty = '1'; s.player.hp = s.player.maxHp; }));
    await D.startFight(page, 'bandit'); await D.untilPhase(page, ['playerMenu'], 20000); await wait(400);
    const r = await page.evaluate(on => {
      const bs = window.__PHASER_GAME__.scene.getScene('BattleScene'), e = bs.engine, P = e.player, rnd = Math.random; Math.random = () => 0.5;
      const q = bs.quizQuestion; bs.quizQuestion = null; const out = {};
      const hit = (ok, ratio, sec) => { e.monsterHp = 99999; e.state = 'playerQuiz'; bs.__qokQuizSec = sec; const h = P.state.hp, x = e.resolvePlayerAttack(ok, on ? ratio : 0, on ? sec : undefined); P.state.hp = h; return { d: x.damage, crit: !!x.critical }; };
      const guard = (ok, ratio) => { P.state.hp = 9999; e.state = 'enemyQuiz'; const x = e.resolveEnemyAttack(ok, on ? ratio : 0); return x.damage; };
      const h0 = P.state.hp;
      out.quick = hit(true, 0.95, 2); out.inTime = hit(true, 0.6, 12); out.slow = hit(true, 0.1, 60); out.wrong = hit(false, 0.9, 2);
      out.gQuick = guard(true, 0.9); out.gSlow = guard(true, 0.1); out.gWrong = guard(false, 0.9);
      P.state.hp = h0; bs.quizQuestion = q; Math.random = rnd; return out;
    }, on);
    if (on) { T.ref = r; rec('timer on: quick = critical, first half = speed bonus, late = plain hit', r.quick.crit && !r.inTime.crit && r.inTime.d > r.slow.d, r); }
    else {
      rec('timer off: a quick right answer is still a critical hit', r.quick.crit && r.quick.d === T.ref.quick.d, r);
      rec('timer off: a slow right answer gets the speed bonus and the sure guard', r.slow.d === T.ref.inTime.d && r.gSlow === T.ref.gQuick, { off: r, on: T.ref });
      rec('timer off: wrong answers are as weak as before', r.wrong.d === T.ref.wrong.d && r.gWrong === T.ref.gWrong);
      await tap(page, '[data-act="battleMenu"][data-i="0"]'); await D.untilPhase(page, ['playerQuiz'], 15000); await wait(1500);
      const s = await page.evaluate(() => { const b = window.__PHASER_GAME__.scene.getScene('BattleScene'); b.quizSelectedIndex = b.quizQuestion.answers.findIndex(a => a.isCorrect); b.confirmQuizAnswer(); return b.__qokQuizSec; });
      rec('timer off: the real clock of a real question is read', s > 1 && s < 20, s);
    }
  }
};
T.shop = async () => {
  for (const loc of ['en', 'ja']) {
    await boot(field(s => { s.player.locale = loc; s.player.kanjiMode = loc === 'ja'; s.player.inventory = [{ itemId: 'herb', quantity: 4 }, { itemId: 'potion', quantity: 1 }]; s.player.gold = 100; }));
    await page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); w.scene.launch('ShopScene', { shopId: 'millbrook' }); w.scene.pause(); }); await wait(1200);
    await tap(page, '[data-act="shopMode"][data-mode="sell"]'); await wait(600);
    for (let i = 0; i < 6; i++) await tap(page, '[data-act="shopSell"][data-i="0"]', 300).catch(() => {});
    await wait(500);
    const g0 = await dig(page), txt = await page.evaluate(() => (document.querySelector('.shopconf') || {}).innerText || '');
    rec(`${loc}: six quick taps sell nothing, the question is up`, await count('herb') === 4 && !!txt, txt.replace(/\s+/g, ' '));
    if (process.env.PT_SHOTS) await page.screenshot({ path: process.env.PT_SHOTS + '/sell-' + loc + '.jpg', type: 'jpeg', quality: 80 });
    await tap(page, '[data-act="shopQty"][data-d="1"]'); await wait(300); await tap(page, '[data-act="shopConfirmSell"]'); await wait(500);
    const price = await page.evaluate(() => window.__QOK.find('herb').sellPrice), gold = await page.evaluate(() => window.__GAME_STATE__.player.state.gold);
    rec(`${loc}: two herbs chosen, two herbs sold`, await count('herb') === 2 && gold === 100 + 2 * price, { gold, price });
    await tap(page, '[data-act="shopSell"][data-i="1"]'); await wait(400);
    const one = await page.evaluate(() => !!document.querySelector('.shopconf') && !document.querySelector('.shopconf .qtyrow')); await tap(page, '.shopconf [data-act="shopCancel"].btn'); await wait(400);
    rec(`${loc}: a single potion has no stepper, Cancel keeps it`, one && await count('potion') === 1);
  }
};
T.small = async () => {
  await boot(field(s => { s.player.inventory = [{ itemId: 'herb', quantity: 3 }]; s.player.hp = s.player.maxHp; }));
  await page.evaluate(() => window.__GAME_STATE__.player.fullHeal());
  await D.startFight(page, 'bandit'); await D.untilPhase(page, ['playerMenu'], 20000);
  await tap(page, '[data-act="battleMenu"][data-i="2"]'); await wait(800); await tap(page, '[data-act="battleItem"][data-i="0"]'); await wait(300);
  const t = await page.evaluate(() => [...document.querySelectorAll('.qok-toast')].map(e => e.textContent).join('|'));
  if (process.env.PT_SHOTS) await page.screenshot({ path: process.env.PT_SHOTS + '/heal-full.jpg', type: 'jpeg', quality: 80 });
  rec('a herb at full HP in a fight is kept and says why', await count('herb') === 3 && /full/i.test(t), t);
  await page.evaluate(() => { window.__GAME_STATE__.player.state.hp = 20; }); await tap(page, '[data-act="battleItem"][data-i="0"]'); await wait(900);
  rec('the same herb still heals when she is hurt', await count('herb') === 2);
  await boot(recSave('ironkeep:gate')); const inTown = await page.evaluate(() => window.__QOK_SAVES__.inTown());
  if (!inTown) { await boot(recSave('ironkeep:town', undefined)).catch(() => {}); }
  await page.evaluate(() => { const S = window.__QOK_SAVES__; S.inTown = () => true; S.manualSave = () => false; });   // a write that fails
  await tap(page, '#fieldTabs [data-fi="3"]'); await wait(1200); await tap(page, '[data-act="menuSave"]'); await wait(400);
  const m = await page.evaluate(() => [...document.querySelectorAll('.qok-toast')].map(e => e.textContent).join('|'));
  rec('a save that fails in town says it was not saved', /Could not save/.test(m), m);
};
(async () => {
  const S = await L.launch(); page = S.page; const want = process.argv.slice(2).filter(a => T[a]);
  for (const k of want.length ? want : ['crystal', 'siblings', 'timer', 'shop', 'small']) try { await T[k](); } catch (e) { rec(k + ' ran to the end', false, String(e && e.stack || e)); }
  console.log(`playtest-fixes: ${pass + fail} checks, ${fail} FAIL`); try { await S.browser.close(); } catch (e) {} process.exit(fail ? 1 : 0);
})();
