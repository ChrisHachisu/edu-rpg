'use strict';
// Owner's picks of 23 Dec 2026 (second round): the kinder wrong-answer line, the hint to wear bought gear, "Continue from ..." on the
// save rows, and the needle stopping at Ruins Camp and the Bandit Hideout on the way to the Desert Tomb.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5505/ node scripts/auto/checks/small-helps.cjs [--shots dir]
const fs = require('fs'), path = require('path'), L = require('../../acts/probe/lib.cjs');
const i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const rec = (name, ok, note) => { ok ? pass++ : fail++; console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note !== undefined ? ' -- ' + JSON.stringify(note).slice(0, 300) : ''}`); };
const DOWN = {}; for (const b of ['mosswarden', 'serpent', 'stormHarpy', 'dragon', 'sandSerpentQueen']) DOWN[`boss.${b}.defeated`] = true;
const save = o => ({ version: 4, timestamp: Date.now(), playtime: 0, quizStats: {}, player: { name: 'Mika', heroColor: 'gray', locale: 'en', level: 15, exp: 60, expToNext: 9999, hp: 90, maxHp: 90, atk: 12, def: 8, spd: 8,
  equipment: { weapon: null, armor: null, shield: null, helmet: null, accessory: null }, inventory: [{ itemId: 'potion', quantity: 3 }, { itemId: 'windbreakerStone', quantity: 1 }, { itemId: 'shadowCrystal', quantity: 1 }], gold: 5000,
  activeQuests: ['desertGate'], completedQuests: ['stormPass', 'shadowGate', 'lunasMap'], questProgress: {}, timerEnabled: true, quizDifficulty: '1', soundEnabled: false, masterVolume: 0, kanjiMode: false,
  position: { mapId: 'overworld', x: 69, y: 262, floor: 1 }, ...o, storyFlags: { 'intro.done': true, 'acts.geo2': true, 'elder.gaveMap': true, 'compass.visited.oasisHaven': true, ...DOWN, ...(o.storyFlags || {}) } } });
(async () => {
  const o = await L.launch(), page = o.page;
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const hit = async q => { const b = await page.locator(q).first().boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(600); };
  try {
    const steps = [['Luna has her map', {}, 'ruinsCamp', 'Next: go to Ruins Camp'], ['Ruins Camp seen', { 'compass.visited.ruinsCamp': true }, 'banditHideout', 'Next: go to Bandit Hideout'],
      ['Bandit Lord beaten', { 'compass.visited.ruinsCamp': true, 'boss.banditLord.defeated': true }, 'desertTomb', null], ['Sand Golem beaten without them', { 'boss.sandGolem.defeated': true }, 'embersRest', null]];
    for (const [name, storyFlags, to, line] of steps) {
      await L.bootSave(page, save({ storyFlags }), { settle: 500 });
      const r = await page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); w.questTrackerCollapsed = false; w.__qokQuestManual = true;
        return new Promise(f => setTimeout(() => f({ to: window.__QOK_NEXT_PLACE__(), line: (document.querySelector('#qok-field-hud .qfq-via') || {}).textContent || null }), 900)); });
      rec(`needle and quest list, ${name}`, r.to === to && r.line === line, r);
    }
    for (const [lang, st, wrong, buy, rows] of [['English', {}, /^Not quite/, /Equip\.$/, /^Continue from auto save.*Continue from last save/], ['Japanese', { locale: 'ja', kanjiMode: true }, /できるよ！$/, /身に つけよう！$/, /^続ける（オートセーブ）.*続ける（最後の セーブ）/]]) {
      await L.bootSave(page, save(st), { settle: 500 });
      rec(`${lang}: the wrong-answer line`, wrong.test(await page.evaluate(() => window.__QOK.Z('quiz.incorrect'))));
      await page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); w.scene.launch('ShopScene', { shopId: 'millbrook' }); w.scene.pause(); }); await page.waitForTimeout(1200);
      const greet = () => page.evaluate(() => { const g = document.querySelector('#qok-ui .shop-greet'), c = g.cloneNode(true); return { t: c.textContent, cut: g.scrollHeight > g.clientHeight + 1 || g.scrollWidth > g.clientWidth + 1 }; });
      await hit('#qok-ui [data-act="shopBuy"][data-i="3"]'); await hit('[data-act="shopConfirmBuy"]'); let g = await greet(); await shot('shop-' + lang);
      rec(`${lang}: a bought sword says how to wear it, uncut`, buy.test(g.t) && !g.cut, g);
      await hit('#qok-ui [data-act="shopBuy"][data-i="1"]'); await hit('[data-act="shopConfirmBuy"]'); g = await greet(); rec(`${lang}: a bought potion does not`, !buy.test(g.t), g);
      await page.evaluate(() => { const s = localStorage.getItem('edu-rpg-save'); localStorage.setItem('qok-slot-1-save', s); localStorage.setItem('qok-slot-1-auto', s); }); await page.reload({ waitUntil: 'load' }); await L.toTitle(page); await page.waitForTimeout(500);
      await hit('[data-act="titleSlots"]'); await hit('.slotcard:not(.empty)'); await shot('slot-' + lang);
      const t = await page.evaluate(() => [...document.querySelectorAll('[data-act="slotLoad"] .sn')].map(e => e.textContent).join(' ')); rec(`${lang}: both save rows say Continue`, rows.test(t), t);
    }
  } catch (e) { rec('ran to the end', false, String(e && e.stack || e)); }
  console.log(`small-helps: ${pass + fail} checks, ${fail} FAIL`); try { await o.browser.close(); } catch (e) {} process.exit(fail ? 1 : 0);
})();
