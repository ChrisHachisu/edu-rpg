'use strict';
// The story's two ends (owner 2026-12-22): the closing scene and credits after the Demon King, and the lines that lead to it.
//   real <lang>   a save before the Demon King (ENDING_SAVE=<story run save>, or a seeded one): the walk into the throne, his lines
//                 (grandmother), the fight won on the quiz, "You beat ...!", six pages turned with a finger, credits, licences,
//                 the result card, New Game+. The clear is on the slot before page 1; the autosave is not touched by the pages.
//   skip          Skip and Escape lead to the result card, a double tap turns one page, Enter never reaches the hidden menu
//   sizes         every page at iPhone SE, 15, Pro Max, SE landscape, iPad mini, iPad 13 in both ways: box on screen, whole text shown
//   gorath        the Demon Barracks fight: War General Gorath in the lines, on the enemy card and on the win card; no Malachar
//   elder         a new game's opening boxes: the grandmother is named, and they are not longer than before
//   NODE_PATH=... PROBE_URL=... UI_SHOTS=<dir> node scripts/auto/checks/ending.cjs [group ...]
const fs = require('fs'), U = require('./_uilib.cjs');
const { L, rec, tap, breaks, shot } = U;
const GROUP = U.runGroups(__filename, ['real-en', 'real-ja', 'skip', 'sizes', 'gorath-en', 'gorath-ja', 'elder'], 'ending');
const ui = p => p.evaluate(() => { const q = s => document.querySelector('#qok-ui ' + s), tx = s => { const e = q(s); return e ? e.textContent : null; };
  return { story: tx('.end-text'), who: tx('.end-name'), dot: [...document.querySelectorAll('#qok-ui .end-dots i')].findIndex(e => e.className === 'on') + 1, cred: !!q('.end.cred'), lic: !!q('.end.lic'), card: !!q('.t-screen.vic'), text: (document.getElementById('qok-ui') || {}).innerText || '' }; });
const NAME = { en: 'Mika', 'ja-kanji': 'ミカ' };
const auto = p => p.evaluate(() => JSON.stringify(Object.keys(localStorage).filter(k => /save/.test(k)).map(k => [k, localStorage.getItem(k)])));
async function pictures(page) { return page.evaluate(async () => { const u = [...document.querySelectorAll('#qok-ui .end-plate, #qok-ui .end-npc')].map(e => (getComputedStyle(e).backgroundImage.match(/url\("(.*)"\)/) || [])[1]).concat([...document.querySelectorAll('#qok-ui .end img')].map(i => i.src));
  const r = []; for (const s of u) { const i = new Image(); i.src = s; try { await i.decode(); } catch (e) { r.push(s); } } return { n: u.length, bad: r }; }); }
// Walk up into the boss, read every box, win on the quiz. Returns { lines, card, win }.
async function bossFight(page) {
  const lines = [], t0 = Date.now(); let win = null, enemy = null;
  await page.evaluate(() => { window.__L = []; const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); setInterval(() => { const e = document.getElementById('qfh-dialog-text'); if (w.showingMessage && e && e.textContent && window.__L[window.__L.length - 1] !== e.textContent) window.__L.push(e.textContent); }, 60); });
  while (Date.now() - t0 < 150000) {
    const s = await page.evaluate(() => { const g = window.__PHASER_GAME__, b = g.scene.getScene('BattleScene'), w = g.scene.getScene('WorldMapScene'), q = x => document.querySelector('#qok-ui ' + x);
      return { on: g.scene.isActive('BattleScene'), vic: g.scene.isActive('VictoryScene'), msg: !!(w && w.showingMessage), phase: b && b.phase, foe: (q('.enemy-card') || {}).textContent, kick: (q('.bvkick span') || {}).textContent, head: (q('.bvhead') || {}).textContent, enc: Object.keys(window.__GAME_STATE__.player.state.storyFlags).length, txt: (q('.msg') || {}).textContent }; });
    if (s.txt && lines[lines.length - 1] !== s.txt) lines.push(s.txt);
    if (s.on && s.foe) enemy = s.foe;
    if (s.kick && !win) { win = { kick: s.kick, head: s.head }; await page.waitForTimeout(350); win.fit = await page.evaluate(() => { const r = document.querySelector('#qok-ui .bvkick span').getBoundingClientRect(); return r.left >= 4 && r.right <= innerWidth - 4; }); win.shot = await page.screenshot({ type: 'jpeg', quality: 82 }); }
    if (s.vic) break;
    if (win && !s.on) break;
    if (!s.on) { await page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: -1, m: 1 }; }); if (s.msg) { await page.waitForTimeout(500); if (process.env.UI_SHOTS && !s.shot) await shot(page, `line-${GROUP}-${lines.length}-${(Date.now() - t0) / 1000 | 0}s`); await page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }); await page.keyboard.press('z'); } await page.waitForTimeout(150); continue; }
    if (s.phase === 'playerMenu') { await tap(page, '[data-act="battleMenu"][data-i="0"]', 1500); await page.waitForTimeout(400); continue; }
    if (await U.quizUp(page)) { const idx = await page.evaluate(() => { const b = window.__PHASER_GAME__.scene.getScene('BattleScene'); return ((b.quizQuestion && b.quizQuestion.answers) || []).findIndex(x => x.isCorrect); }); for (const sel of await U.quizTaps(page, idx)) await tap(page, sel, 1500); await page.waitForTimeout(400); continue; }
    if (s.phase === 'message' && !win) await tap(page, '.msg[data-act="battleAdvance"]', 300);   // never the win card: a tap there would end it unseen
    await page.waitForTimeout(200);
  }
  await page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; });
  return { lines: (await page.evaluate(() => window.__L)).concat(lines), enemy, win };
}
async function real(page, lang) {
  const LG = U.LANGS[lang], src = process.env.ENDING_SAVE; let s;
  if (src) { s = JSON.parse(fs.readFileSync(src, 'utf8')); const f = s.player.storyFlags; delete f['boss.demonKing.defeated']; delete f['boss.demonKing.encountered']; f['boss.serpent.defeated'] = true;
    s.player.position = { mapId: 'demonCastle', x: 50, y: 10, floor: 9 }; s.player.locale = LG.locale; s.player.kanjiMode = LG.kanji; s.player.name = NAME[lang]; }
  else s = U.seed({ ...LG, mapId: 'demonCastle', floor: 9, x: 50, y: 10 });
  await L.bootSave(page, s, { extra: { 'qok-slots-v1': '1', 'qok-active-slot': '1', 'edu-rpg-locale': LG.locale } });
  const r = await bossFight(page), all = r.lines.join('\n'), en = lang === 'en';
  rec(`${lang}: the Demon King says her grandmother sealed him once`, all.includes(en ? 'Your grandmother sealed me away once. It will not happen again!' : 'お前の おばあちゃんには 一度 封印された…だが 二度目は ないぞ！'), r.lines);
  if (r.win && r.win.shot && process.env.UI_SHOTS) { fs.mkdirSync(process.env.UI_SHOTS, { recursive: true }); fs.writeFileSync(`${process.env.UI_SHOTS}/${lang}-0-win.jpg`, r.win.shot); }
  rec(`${lang}: the win card says who won`, !!r.win && r.win.fit && r.win.kick === (en ? 'You beat Demon King Malachar!' : '魔王マラカールを 倒した！'), r.win && { kick: r.win.kick, head: r.win.head, fit: r.win.fit });
  await page.waitForSelector('#qok-ui .end-text', { timeout: 15000 }).catch(() => {});
  const clear0 = await page.evaluate(() => localStorage.getItem('qok-slot-1-clear')), save0 = await auto(page), mus = await page.evaluate(() => { const a = window.__QOK.audio; return a && (a.composer && a.composer.currentBgm || a.currentBgm) || null; });
  rec(`${lang}: the clear is on the slot before page 1 is turned`, !!clear0 && !!JSON.parse(clear0).ng, clear0 && clear0.slice(0, 80));
  for (let i = 1; i <= 6; i++) {
    await page.waitForTimeout(i === 1 ? 2600 : 1300); const p = await ui(page), b = await breaks(page, '#qok-ui .end-text'), pic = await pictures(page);
    await shot(page, `${lang}-${i}-story`);
    rec(`${lang}: page ${i} of 6`, p.dot === i && !!p.story && p.story.length <= 80 && !/\[|undefined|\{/.test(p.story) && pic.n >= 2 && !pic.bad.length && !b.some(x => x.breaks.some(y => !y.good)), { who: p.who, text: p.story, pictures: pic.n, bad: pic.bad });
    await page.touchscreen.tap(195, 300 + i * 20);
  }
  await page.waitForTimeout(900); let c = await ui(page); await shot(page, `${lang}-7-credits`);
  rec(`${lang}: the credits: title, A ChalkMap game, the four notices, no placeholder`, c.cred && c.text.includes(en ? 'Quest of Knowledge' : '知識の冒険') && /ChalkMap/.test(c.text) && ['Phaser', 'Tone.js', 'Capacitor', 'Zen Maru Gothic'].every(x => c.text.includes(x)) && !/TODO|TBD|\[|undefined|\{/.test(c.text), c.text.replace(/\s+/g, ' '));
  await tap(page, '[data-act="endLic"]'); await page.waitForTimeout(900); const li = await ui(page); await shot(page, `${lang}-8-licences`);
  rec(`${lang}: the licence texts open and the page scrolls`, li.lic && /Permission is hereby granted/.test(li.text) && /SIL OPEN FONT LICENSE/i.test(li.text) && await page.evaluate(() => { const e = document.querySelector('.end-licbody'); return e.scrollHeight > e.clientHeight; }), li.text.length);
  await tap(page, '[data-act="endLicBack"]'); await page.waitForTimeout(600); const back = await ui(page);
  rec(`${lang}: the pages did not touch the save`, back.cred && await auto(page) === save0 && await page.evaluate(() => localStorage.getItem('qok-slot-1-clear')) === clear0, { mus });
  await tap(page, 'button[data-act="endNext"]'); await page.waitForTimeout(1200); c = await ui(page); await shot(page, `${lang}-9-result`);
  rec(`${lang}: then the result card with its two buttons`, c.card && !c.cred && await page.evaluate(() => !!document.querySelector('[data-act="victoryNgPlus"]') && !!document.querySelector('[data-act="victoryTitle"]')));
  await tap(page, '[data-act="victoryNgPlus"]'); await page.waitForTimeout(1800);
  const ng = await page.evaluate(() => { const t = window.__PHASER_GAME__.scene.getScene('TitleScene'); return { mode: t.mode, ng: !!t.ngPlus, data: !!(window.__GAME_STATE__.ngPlusData), gold: (window.__GAME_STATE__.ngPlusData || {}).gold, start: !!document.querySelector('[data-act="introStart"]'), grade: t.difficultyOptions[t.difficultyIndex] }; });
  rec(`${lang}: New Game+ opens with her bag and gold`, ng.mode === 'create' && ng.ng && ng.data && ng.start && ng.gold > 0, ng);
  await shot(page, `${lang}-10-newgameplus`);
  rec(`${lang}: New Game+ offers the grade she cleared the game with, not 1st Grade`, ng.grade === s.player.quizDifficulty, { grade: ng.grade, played: s.player.quizDifficulty });
}
const startEnd = async page => { await page.evaluate(() => { const g = window.__PHASER_GAME__; g.scene.stop('TitleScene'); g.scene.stop('WorldMapScene'); g.scene.stop('VictoryScene'); g.scene.start('VictoryScene'); }); await page.waitForSelector('#qok-ui .end-text', { timeout: 15000 }); };
async function skip(page) {
  await U.boot(page, { locale: 'en', mapId: 'overworld', x: 69, y: 256 });
  await startEnd(page); await page.waitForTimeout(700);
  await page.touchscreen.tap(195, 300); await page.touchscreen.tap(195, 300); await page.waitForTimeout(200); let u = await ui(page);
  rec('a double tap turns one page', u.dot === 2, u.dot);
  await page.waitForTimeout(500); await page.keyboard.press('Enter'); await page.waitForTimeout(400); u = await ui(page);
  rec('Enter turns the page and does not start New Game+ behind it', u.dot === 3 && await U.active(page, 'VictoryScene'), u.dot);
  await tap(page, '[data-act="endSkip"]'); await page.waitForTimeout(500); u = await ui(page); rec('Skip leads to the result card', u.card && !u.story);
  await tap(page, '[data-act="victoryTitle"]'); await page.waitForTimeout(1200); rec('Title Screen leaves the ending', await U.active(page, 'TitleScene') && !(await ui(page)).card);
  await startEnd(page); u = await ui(page); rec('a second ending starts at page 1 again', u.dot === 1, u.dot);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); rec('Escape skips too', (await ui(page)).card);
}
async function sizes(page) {
  const SZ = [['se', 375, 667], ['se-land', 667, 375], ['iphone15', 393, 852], ['promax', 440, 956], ['ipadmini', 744, 1133], ['ipad13', 1032, 1376], ['ipad13-land', 1376, 1032]];
  for (const lang of ['en', 'ja-kanji']) {
    await U.boot(page, { ...U.LANGS[lang], mapId: 'overworld', x: 69, y: 256 });
    for (const [id, w, h] of SZ) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); await startEnd(page); const bad = [];
      for (let i = 1; i <= 7; i++) {
        await page.waitForTimeout(i === 1 ? 2400 : 700);
        const r = await page.evaluate(() => { const o = [], W = innerWidth, H = innerHeight, q = s => document.querySelector('#qok-ui ' + s), box = q('.end-box'), cred = q('.end-credbody');
          const inn = (e, n) => { const r = e.getBoundingClientRect(); if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) o.push(n + ' off screen'); return r; };
          const er = q('.end').getBoundingClientRect(); if (er.left > 0 || er.top > 0 || er.right < W || er.bottom < H) o.push('the scene does not fill the screen');
          if (box) { const b = inn(box, 'box'), t = q('.end-text'); inn(q('.end-skip'), 'skip'); if (t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().bottom > b.bottom) o.push('text cut');
            const pl = q('.end-plate').getBoundingClientRect(); if (pl.left > 0 || pl.top > 0 || pl.right < W || pl.bottom < H) o.push('picture edge shows');
            for (const e of document.querySelectorAll('#qok-ui .end-who, #qok-ui .end-crystal')) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > W || r.top < 0) o.push('person cut'); if (r.top + r.height * 0.5 > b.top) o.push('person behind the box'); } }
          else if (cred) { for (const e of document.querySelectorAll('#qok-ui .end-acts .btn')) inn(e, 'button'); if (cred.scrollHeight > cred.clientHeight + 1) o.push('scrolls ' + (cred.scrollHeight - cred.clientHeight)); } else o.push('nothing shown');
          return o; });
        const hard = r.filter(x => !(i === 7 && /^scrolls/.test(x))); if (r.length) bad.push(`p${i}: ${r.join(', ')}`); if (hard.length) bad.hard = 1;
        await shot(page, `size-${id}-${lang}-${i}`);
        if (i < 7) await page.touchscreen.tap(w / 2 | 0, h * 0.3 | 0);
      }
      rec(`${id} ${w}x${h} ${lang}: six pages and the credits fit (credits may scroll)`, !bad.hard, bad);
    }
  }
}
async function gorath(page, lang) {
  const en = lang === 'en', P = JSON.parse(fs.readFileSync(U.ROOT + '/public/acts-dungeons/manifest.json', 'utf8'));
  let a = null; (function f(o) { if (!o || typeof o !== 'object' || a) return; if (Array.isArray(o.assets) && o.assets.some(x => x.id === 'warGeneralMalachar')) { a = o.assets.find(x => x.id === 'warGeneralMalachar'); return; } for (const k in o) f(o[k]); })(P);
  await U.boot(page, { ...U.LANGS[lang], mapId: 'demonBarracks', floor: 6, x: a.x, y: a.y + 3 });
  const r = await bossFight(page), t = r.lines.concat([r.enemy, r.win && r.win.kick]).join('\n');
  if (r.win && process.env.UI_SHOTS) { fs.mkdirSync(process.env.UI_SHOTS, { recursive: true }); fs.writeFileSync(`${process.env.UI_SHOTS}/gorath-${lang}-win.jpg`, r.win.shot); }
  await page.waitForTimeout(2500); for (let i = 0; i < 4; i++) { await page.waitForTimeout(700); await page.keyboard.press('z'); }
  const all = t + '\n' + (await page.evaluate(() => window.__L)).join('\n');
  rec(`${lang}: the War General is Gorath everywhere, and no one there is called Malachar`, (all.match(en ? /War General Gorath/g : /魔軍将ゴラス/g) || []).length >= 3 && !/Malachar|マラカール/.test(all), { enemy: r.enemy, kick: r.win && r.win.kick, lines: all.split('\n') });
}
async function elder(page) {
  await page.goto(L.URL_, { waitUntil: 'domcontentloaded' });
  for (const lang of ['en', 'ja-kanji']) {
    const t = await page.evaluate(() => 0); await U.boot(page, { ...U.LANGS[lang], mapId: 'greenhollow', x: 10, y: 10 });
    const r = await page.evaluate(() => { const z = window.__QOK.Z, b = z.__base; return [1, 2, 3, 4, 5].map(i => [z('intro.elder' + i), b('intro.elder' + i)]); });
    const now = r[0][0].length + r[1][0].length, was = r[0][1].length + r[1][1].length;
    rec(`${lang}: the Elder's first two boxes name the grandmother and are no longer than before`, (lang === 'en' ? /your grandmother sealed the Demon King/ : /お前の おばあさんが 魔王を 封印した/).test(r[0][0]) && now <= was, { now, was, box1: r[0][0], box2: r[1][0] });
    for (const i of [0, 1]) { await page.evaluate(x => window.__PHASER_GAME__.scene.getScene('WorldMapScene').showMessage(x, window.__QOK.Z('npc.elder.name')), r[i][0]); await page.waitForTimeout(900); await shot(page, `elder-${lang}-${i + 1}`); for (let k = 0; k < 5; k++) { await page.keyboard.press('z'); await page.waitForTimeout(350); } }
    const v = await page.evaluate(() => window.__QOK_ACTS_TEXT__('geo.npc.veteran')); rec(`${lang}: the Veteran says whose grandmother`, (lang === 'en' ? /^Your grandmother/ : /お前の おばあさん/).test(v || ''), v);
  }
}
(async () => {
  const o = await L.launch({ dpr: 2 }), page = o.page;
  try {
    if (GROUP === 'real-en') await real(page, 'en'); else if (GROUP === 'real-ja') await real(page, 'ja-kanji'); else if (GROUP === 'skip') await skip(page);
    else if (GROUP === 'sizes') await sizes(page); else if (GROUP === 'gorath-en') await gorath(page, 'en'); else if (GROUP === 'gorath-ja') await gorath(page, 'ja-kanji'); else if (GROUP === 'elder') await elder(page); else rec('group ' + GROUP, false, 'unknown');
    rec(`${GROUP}: no page errors or failed requests`, !o.errors.length, o.errors.slice(0, 5));
  } catch (e) { rec(`${GROUP}: ran to the end`, false, String(e && e.stack || e).slice(0, 500)); await shot(page, 'crash-' + GROUP); }
  await o.browser.close(); U.finish('ending ' + GROUP);
})();
