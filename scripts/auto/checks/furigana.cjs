'use strict';
// Furigana over every kanji (owner 2026-12-09; locked: always on in kanji mode, no Settings switch;
// mockup https://claude.ai/artifact/Hz5MRbdLFyP4wcVTBBxvj7). Guards:
//   f1  kanji mode: every kanji the overlay shows on the screen under test sits in a <ruby> with a reading
//   f2  the readings that depend on their neighbours come out right in real quiz questions
//       (28は 7の 何倍？ なんばい, 3分の1時間 ぶん / じかん / なんぷん, 1時間 15分 ふん, 2時間 30分 ぷん)
//   f3  readings are drawn by CSS: textContent of the screen is the plain kanji text (code and checks read it)
//   f4  nothing overflows sideways with the readings on, and nothing is clipped at the top of a box
//   f5  kana mode and English show no ruby at all
// Not covered (said in the report): the compass dial's 北 南 東 西 (SVG letters too small to carry readings).
//
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5502/ node scripts/auto/checks/furigana.cjs [group ...]
// groups: battle menu town kana (kana = the ふりがな setting and old kana saves). UI_SHOTS=<dir> writes JPEG screenshots.
const U = require('./_uilib.cjs');
const { L, rec, tap, shot, hOverflow } = U;
const GROUP = U.runGroups(__filename, ['battle', 'menu', 'town', 'kana'], 'furigana');
const ROOTS = '#qok-ui, #qok-field-hud, #qok-quest-completion, #fieldTabs';

// kanji in visible text nodes that are not the base of a ruby, and the ruby count
const bare = page => page.evaluate(roots => {
  const KJ = /[一-鿿々〆ヶ]/g, out = []; let ruby = 0, plain = '';
  for (const r of document.querySelectorAll(roots)) {
    ruby += r.querySelectorAll('ruby.qf').length;
    const tw = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())) {
      const p = n.parentElement; if (!p || !p.getClientRects().length || p.closest('#qok-notepad, [data-nofuri], svg')) continue;
      if (getComputedStyle(p).visibility === 'hidden') continue;
      const ks = n.nodeValue.match(KJ); if (!ks) continue;
      if (!p.closest('ruby.qf')) out.push(n.nodeValue.trim().slice(0, 30));
    }
    plain += r.textContent;
  }
  // kanji the game still draws on its canvas (Phaser text the overlay does not cover): ruby cannot reach those
  const canvas = [], K1 = /[\u4e00-\u9fff]/;
  try { for (const sc of window.__PHASER_GAME__.scene.getScenes(true)) (function look(list) { for (const o of list) { if (o.list) look(o.list); if (o.type === 'Text' && o.visible && o.alpha > 0 && K1.test(o.text)) canvas.push(sc.sys.settings.key + ': ' + o.text.slice(0, 24)); } })(sc.children.list); } catch (e) {}
  return { bare: out, ruby, canvas, plainHasReadings: [...document.querySelectorAll('ruby.qf rt')].some(e => e.textContent.length > 0) };
}, ROOTS);
// rubies whose reading box sticks out above the nearest clipping box
const clipped = page => page.evaluate(() => {
  const out = [];
  for (const rb of document.querySelectorAll('ruby.qf')) {
    const rt = rb.querySelector('rt'); if (!rt || !rb.getClientRects().length) continue;
    const top = rt.getBoundingClientRect().top;
    for (let e = rb.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflow !== 'visible' || cs.overflowY !== 'visible') { if (top < e.getBoundingClientRect().top - 1) out.push(rb.textContent + ' in ' + (e.className || e.tagName)); break; }
    }
  }
  return out;
});
async function judge(page, name) {
  await page.waitForTimeout(700);
  const b = await bare(page), ov = await hOverflow(page, '#qok-ui'), cl = await clipped(page);
  await shot(page, 'furigana-' + name);
  rec(`f1 ${name}: every kanji on screen has its reading`, b.ruby > 0 && b.bare.length === 0, { ruby: b.ruby, bare: b.bare.slice(0, 8) });
  if (b.canvas.length) console.log(`[INFO] ${name}: kanji in Phaser text objects (behind the overlay when it is up; no furigana possible on the canvas): ${JSON.stringify(b.canvas.slice(0, 6))}`);
  rec(`f3 ${name}: readings are CSS, the text itself is plain kanji`, !b.plainHasReadings, {});
  rec(`f4 ${name}: nothing overflows sideways or is clipped at the top`, ov.length === 0 && cl.length === 0, { overflow: ov.slice(0, 5), clipped: cl.slice(0, 5) });
}
async function encounter(page, maxMs = 45000) {
  await page.evaluate(() => { try { delete window.__GAME_STATE__.encounterManager.onStep; } catch (e) {} });
  const t0 = Date.now(); let dir = 1;
  while (Date.now() - t0 < maxMs) { if (await U.active(page, 'BattleScene')) return true; await L.stick(page, dir, 0, 900); dir = -dir; }
  return U.active(page, 'BattleScene');
}
const phase = page => page.evaluate(() => { const b = window.__PHASER_GAME__.scene.getScene('BattleScene'); return window.__PHASER_GAME__.scene.isActive('BattleScene') ? b.phase : null; });
async function toPhase(page, want, ms = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const p = await phase(page); if (!p || want.includes(p)) return p;
    if (p === 'playerMenu') { await tap(page, '[data-act="battleMenu"][data-i="0"]', 2000); await page.waitForTimeout(400); continue; }
    if (p === 'message') { if (!(await tap(page, '[data-act="battleAdvance"]', 800))) await page.mouse.click(195, 600).catch(() => {}); await page.waitForTimeout(350); continue; }
    await page.waitForTimeout(250);
  }
  return phase(page);
}
// the next quiz asks this kanji line (with its kana twin, as the bank builds it)
const force = (page, kj, kana, right) => page.evaluate(([kj, kana, right]) => {
  const qm = window.__GAME_STATE__.quizManager, orig = qm.getQuestion;
  qm.getQuestion = function () { qm.getQuestion = orig; return { questionText: { en: '?', ja: kj }, category: 'units', gradeLevel: '3', difficultyTier: 'easy', qz2: { act: 1, row: 0, kana, kanji: kj },
    answers: [right, right + 1, right + 2, right + 3].map(n => ({ text: { en: String(n), ja: String(n) }, isCorrect: n === right })) }; };
}, [kj, kana, right]);
const readings = page => page.evaluate(() => [...document.querySelectorAll('#qok-ui .qq ruby.qf')].map(r => r.firstChild.nodeValue + '=' + r.querySelector('rt').getAttribute('data-r')).join(' '));

async function battle(page) {
  await U.boot(page, { locale: 'ja', kanji: true, mapId: 'overworld', x: 72, y: 270, mutate: s => { Object.assign(s.player, { level: 5, atk: 1, def: 0, hp: 9999, maxHp: 9999, quizDifficulty: '3', timerEnabled: true }); } });
  if (!(await encounter(page))) { rec('battle: a random encounter starts', false); return; }
  await page.waitForTimeout(1200);
  await toPhase(page, ['playerMenu']);
  await judge(page, 'battle-menu');
  const cases = [
    ['28は 7の 何倍？', '28は 7の なんばい？', 4, ['何倍=なんばい']],
    ['3分の1時間は 何分？', '3ぶんの1じかんは なんぷん？', 20, ['分=ぶん', '時間=じかん', '何分=なんぷん']],
    ['1時間 15分は 何分？', '1じかん 15ふんは なんぷん？', 75, ['時間=じかん', '分=ふん']],
    ['2時間 30分は 何分？', '2じかん 30ぷんは なんぷん？', 150, ['分=ぷん']],
  ];
  for (const [kj, kana, right, want] of cases) {
    await force(page, kj, kana, right);
    const p = await toPhase(page, ['playerQuiz', 'enemyQuiz']);
    if (p !== 'playerQuiz' && p !== 'enemyQuiz') { rec(`f2 ${kj}`, false, { phase: p }); return; }
    await page.waitForTimeout(500);
    const got = await readings(page);
    rec(`f2 ${kj} reads ${want.join(', ')}`, want.every(w => got.split(' ').includes(w)), { got });
    if (kj === cases[0][0]) await judge(page, 'battle-quiz');
    for (const sel of await U.quizTaps(page, 0)) await tap(page, sel, 2000);
    await page.waitForTimeout(900);
  }
}
async function menu(page) {
  await U.boot(page, { locale: 'ja', kanji: true, all: false, mapId: 'overworld', x: 69, y: 258, inventory: [{ itemId: 'herb', quantity: 5 }, { itemId: 'ironSword', quantity: 1 }, { itemId: 'smokeBomb', quantity: 2 }] });
  await page.waitForTimeout(1200);
  await judge(page, 'field');
  for (let i = 0; i < 4; i++) {
    await tap(page, `#fieldTabs [data-fi="${i}"]`); await page.waitForTimeout(1200);
    if (!(await U.active(page, 'MenuScene'))) { await tap(page, `#fieldTabs [data-fi="${i}"]`); await page.waitForTimeout(1200); }
    await tap(page, `[data-act="tab"][data-i="${i}"]`, 1500);
    await judge(page, 'menu-tab' + i);
  }
}
async function town(page) {
  // the elder's talk box: the longest kanji text a child meets early
  await U.boot(page, { locale: 'ja', kanji: true });
  const said = await page.evaluate(() => { try { const s = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); s.showMessage(window.__QOK.Z('npc.prophetess')); return true; } catch (e) { return String(e); } });
  if (said !== true) { rec('town: a long message shows', false, said); return; }
  await judge(page, 'message');
}
async function kana(page) {
  // f6 (owner 2026-12-10): the kana-only option is gone. An old kana save opens in kanji with furigana; the Settings row
  // ふりがな turns the readings off and on again; the text stays kanji either way. English never has any.
  await U.boot(page, { locale: 'ja', kanji: false, all: false, mapId: 'overworld', x: 69, y: 258 }, { extra: { 'qok-kana-mode': '0' } });
  await page.waitForTimeout(1500);
  const look = () => page.evaluate(() => ({ ruby: document.querySelectorAll('ruby.qf').length, km: window.__GAME_STATE__.player.state.kanjiMode, z: window.__QOK.Z('menu.settings'),
    tabs: [...document.querySelectorAll('#fieldTabs .ft')].map(e => e.textContent.trim()), furi: window.__GAME_STATE__.player.state.furigana }));
  const a = await look();
  rec('f6 an old kana save opens in kanji, with furigana', a.km === true && a.z === '設定' && a.ruby > 0 && a.tabs.join() .includes('道具'), a);
  await tap(page, '#fieldTabs [data-fi="3"]'); await page.waitForTimeout(1200);
  await tap(page, '[data-act="tab"][data-i="3"]', 1500); await page.waitForTimeout(600);
  const rowI = await page.evaluate(() => window.__PHASER_GAME__.scene.getScene('MenuScene').settingsList.indexOf('kanji'));
  const label = await page.evaluate(i => { const r = document.querySelector(`[data-act="setting"][data-i="${i}"]`); return r ? r.textContent.trim() : null; }, rowI);
  await shot(page, 'furigana-settings-on');
  await tap(page, `[data-act="setting"][data-i="${rowI}"]`, 2000); await page.waitForTimeout(700);
  const b = await look();
  await shot(page, 'furigana-settings-off');
  rec('f6 Settings shows a ふりがな row (no かんたん / 難しい), and tapping it turns the readings off; the text stays kanji', /ふりがな/.test(label || '') && !/かんたん|難しい/.test(label || '') && b.ruby === 0 && b.furi === false && b.z === '設定', { label, ruby: b.ruby, furi: b.furi });
  await tap(page, `[data-act="setting"][data-i="${rowI}"]`, 2000); await page.waitForTimeout(700);
  const c = await look();
  rec('f6 tapping it again brings them back', c.ruby > 0 && c.furi === true, { ruby: c.ruby, furi: c.furi });
  // the choice is kept in the save
  await tap(page, `[data-act="setting"][data-i="${rowI}"]`, 2000); await page.waitForTimeout(400);
  const saved = await page.evaluate(() => { try { window.__GAME_STATE__.saveGame && window.__GAME_STATE__.saveGame(); } catch (e) {} let best = null; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; if (!/^(edu-rpg-(save|autosave)|qok-slot-\d+-(save|auto))$/.test(k)) continue; try { const sv = JSON.parse(localStorage.getItem(k)); if (sv && sv.player && (!best || sv.timestamp > best.timestamp)) best = sv; } catch (e) {} } return best ? best.player.furigana : 'no save'; });
  rec('f6 the choice is kept in the save', saved === false, { saved });
  await U.boot(page, U.LANGS.en);
  await page.waitForTimeout(1200);
  const n = await page.evaluate(() => document.querySelectorAll('ruby.qf').length);
  rec('f5 en: no furigana', n === 0, { ruby: n });
}
(async () => {
  const o = await L.launch({ dpr: 2 }); const page = o.page;
  try {
    if (GROUP === 'battle') await battle(page);
    else if (GROUP === 'menu') await menu(page);
    else if (GROUP === 'town') await town(page);
    else if (GROUP === 'kana') await kana(page);
    else rec('group ' + GROUP, false, 'unknown');
    if (GROUP !== 'kana') { const miss = await page.evaluate(() => window.__QOK_FURI__.missing()); rec(`f1 ${GROUP}: no kanji met on these screens lacks a reading`, Object.keys(miss).length === 0, miss); }
  } catch (e) { rec(`${GROUP}: ran to the end`, false, String(e && e.stack || e).slice(0, 400)); }
  await o.browser.close();
  U.finish('furigana ' + GROUP);
})();
