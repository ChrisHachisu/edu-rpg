'use strict';
// Owner's three picks of 23 Dec 2026: about half as many random fights, each worth twice the XP and gold (battle-recovery.js FIGHTS);
// the quest list names the next place while no quest is open; a message carries the "tap to go on" mark.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5505/ node scripts/auto/checks/fewer-fights.cjs [--shots dir]
const fs = require('fs'), path = require('path'), L = require('../../acts/probe/lib.cjs');
const i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const rec = (name, ok, note) => { ok ? pass++ : fail++; console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${note ? ' -- ' + JSON.stringify(note).slice(0, 400) : ''}`); };
const P = o => ({ name: 'Mika', heroColor: 'gray', level: 3, exp: 60, expToNext: 200, hp: 50, maxHp: 50, atk: 12, def: 8, spd: 8, equipment: { weapon: null, armor: null, shield: null, helmet: null, accessory: null },
  inventory: [{ itemId: 'potion', quantity: 3 }], gold: 50, storyFlags: { 'intro.done': true, 'acts.geo2': true }, activeQuests: [], completedQuests: [], questProgress: {}, timerEnabled: true, quizDifficulty: '1', locale: 'en',
  soundEnabled: false, masterVolume: 0, kanjiMode: false, position: { mapId: 'overworld', x: 69, y: 262, floor: 1 }, ...o });
const save = o => ({ version: 4, timestamp: Date.now(), player: P(o), playtime: 0, quizStats: {} });

// steps per fight over n steps, and the XP and gold of 300 rolled monsters, with the switch on and off
const rates = page => page.evaluate(() => {
  const em = window.__GAME_STATE__.encounterManager, S = window.__GAME_STATE__.player.state, out = {}; delete em.onStep;
  for (const g of ['k', '1', '3', '6']) for (const [zone, dng] of [['greenhollow-plains', false], ['whispering-woods', false], ['misty-grotto', true]]) for (const sw of ['0', '1']) {
    localStorage.setItem('qok-fewer-fights', sw); em.encounterRateMultiplier = window.__GAME_STATE__.getEncounterMultiplier(g); em.isDungeon = dng; em.reset();
    let n = 0, xp = 0, gold = 0; const N = 60000; for (let k = 0; k < N; k++) { const m = em.onStep(zone); if (m) { n++; xp += m.expReward; gold += m.goldReward; } }
    (out[g + ' ' + zone] = out[g + ' ' + zone] || {})[sw] = { per: N / Math.max(1, n), xp: xp / N, gold: gold / N };
  }
  localStorage.removeItem('qok-fewer-fights'); return out;
});
const crabs = page => page.evaluate(() => {      // share of crabs among fights with and without the open quest
  const em = window.__GAME_STATE__.encounterManager, S = window.__GAME_STATE__.player.state, share = () => { let c = 0, n = 0; em.reset(); for (let k = 0; k < 60000; k++) { const m = em.onStep('crystal-coast'); if (m) { n++; if (m.id === 'crab') c++; } } return c / n; };
  em.encounterRateMultiplier = 1; em.isDungeon = false; const a = share(); S.activeQuests = ['kikisChallenge']; S.questProgress = { kikisChallenge: { crab: 1 } }; const b = share(); S.activeQuests = []; S.questProgress = {}; return { a, b };
});
const field = async (page, shot, say) => {
  await page.evaluate(say => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); w.questTrackerCollapsed = false; w.__qokQuestManual = true; if (say) w.showMessage(say); }, say || null); await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, shot + '.png') });
  return page.evaluate(() => { const q = document.querySelector('#qok-field-hud .qfq-state'), d = document.querySelector('#qfh-dialog'), a = d && getComputedStyle(d, '::after'); return { hint: q && q.textContent, dialog: !!d && d.style.display === 'flex', mark: !!a && a.content !== 'none' && a.borderTopWidth }; });
};
(async () => {
  const o = await L.launch(), page = o.page;
  try {
    await L.bootSave(page, save({}), { settle: 1500 });
    const r = await rates(page);
    for (const k in r) { const a = r[k]['0'], b = r[k]['1'];
      rec(`${k}: about half the fights`, b.per / a.per > 1.7 && b.per / a.per < 2.4, { before: +a.per.toFixed(1), now: +b.per.toFixed(1) });
      rec(`${k}: the same XP and gold per step`, Math.abs(b.xp / a.xp - 1) < 0.2 && Math.abs(b.gold / a.gold - 1) < 0.2, { xp: +(b.xp / a.xp).toFixed(2), gold: +(b.gold / a.gold).toFixed(2) }); }
    const c = await crabs(page); rec('the crab quest finds its crabs more often', c.a > 0 && c.b > c.a * 1.3, c);
    const places = [['new game, before the elder', { position: { mapId: 'greenhollow', x: 32, y: 40, floor: 1 } }, /^Talk to Elder Rowan$/],
      ['after the elder', { storyFlags: { 'intro.done': true, 'acts.geo2': true, 'elder.gaveMap': true } }, /^Next: go to Millbrook$/],
      ['Millbrook seen', { storyFlags: { 'intro.done': true, 'acts.geo2': true, 'elder.gaveMap': true, 'compass.visited.millbrook': true } }, /^Next: go to Port Sapphire$/],
      ['after the elder, Japanese', { locale: 'ja', kanjiMode: true, storyFlags: { 'intro.done': true, 'acts.geo2': true, 'elder.gaveMap': true } }, /ミルブルックへ/]];
    for (const [name, pl, re] of places) { await L.bootSave(page, save(pl), { settle: 1500 }); const f = await field(page, name.replace(/\W+/g, '-')); rec(`quest list, ${name}`, re.test(f.hint || ''), f); }
    const m = await field(page, 'mark', 'Have you found my book in the Whispering Woods Cave yet? I cannot continue my research without it!'); rec('a message carries the tap mark', m.dialog && !!m.mark, m);
  } catch (e) { rec('ran to the end', false, String(e && e.stack || e)); }
  console.log(`fewer-fights: ${pass + fail} checks, ${fail} FAIL`); try { await o.browser.close(); } catch (e) {} process.exit(fail ? 1 : 0);
})();
