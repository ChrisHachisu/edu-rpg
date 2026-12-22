'use strict';
// Act 1 bosses on the new floors (A1D2) with a CHILD's hero, not the probes' level-50 robot (A1FIX 22 Dec).
//   Giant Toad (Misty Grotto B5F) and Sea Serpent (Crystal Cave B5F): a seeded save on the boss floor's landing, quiz
//   grade 1, the hero built the game's own way (level 1 start, Player.addExp up to the level, bronze sword + cloth
//   armour from the first shops, 3 herbs), the boss fight started by walking into it, answered like a child (every
//   4th answer wrong: 75 %), won; then the way out and the gates that hang on these bosses:
//     toad:    leaving by the boss cell returns her to the Misty mouth on the overworld; Crystal Cave's Act 1 mouth
//              (boss.giantToad.defeated) then lets her in to the new f1. With the Toad alive it keeps her out.
//     serpent: B5F's north mouth (mouth2, sealedUntil bossDefeated) is rock while the serpent lives and leads to the
//              Act 2 side of the overworld after; the Act 2-side mouth (toFloor 5) lands on B5F at land.mouth2.
//   Levels (assumption, see the report): Toad at Lv 5, Serpent at Lv 7 (pass bar); A1BOSS_LOW=1 also tries Lv 4 / Lv 6.
//   NODE_PATH=/opt/node-tools/node_modules PROBE_URL=http://127.0.0.1:5621/ PROBE_OUT=<dir> PROBE_SHOTS=<dir> \
//     node scripts/acts/probe/a1_boss_child.cjs [toad|serpent]
const fs = require('fs'), path = require('path');
const { Run, L, CELL, manifest, ROOT } = require('./mech/_a-lib.cjs');
const MAN = manifest();
const acts = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/acts-hifi/manifest.json'), 'utf8'));
const WR = [0, 0, 17, 50, 100, 170, 270, 410, 580, 800, 1060, 1400];       // the bundle's exp table (Wr) up to Lv 11
const ONLY = process.argv[2] || null;
function a1LM(id) { const g = { window: {}, document: {} }; new Function('window', 'document', fs.readFileSync(path.join(ROOT, 'public/act1-world-map.js'), 'utf8'))(g.window, g.document);
  const l = g.window.__ACT1_WORLD_MAP__.landmarks.find(a => a.mapId === id); return { mapId: id, at: [l.at.x, l.at.y], exit: [l.exit.x, l.exit.y] }; }
const PRE = { 'boss.mosswarden.defeated': true, 'boss.coralTitan.defeated': true };

class ChildRun extends Run {
  async boot(mapId, floor, at, flags, level) {
    const o = this.page ? null : await L.launch(); if (o) { this.browser = o.browser; this.page = o.page; this.errors = o.errors; }
    const sv = L.save({ mapId, floor, x: at[0], y: at[1], flags: { ...PRE, ...flags }, inventory: [{ itemId: 'herb', quantity: 3 }], completedQuests: ['owlsLesson', 'drakeCargo'] });
    Object.assign(sv.player, { level: 1, exp: 0, expToNext: WR[2], hp: 40, maxHp: 40, atk: 15, def: 5, spd: 6, gold: 120, quizDifficulty: '1', timerEnabled: false,
      equipment: { weapon: 'bronzeSword', armor: 'clothArmor', shield: null, helmet: null, accessory: null } });
    await L.bootSave(this.page, sv);
    const st = await this.page.evaluate(([x]) => { const P = window.__GAME_STATE__.player; P.addExp(x); P.state.hp = P.totalMaxHp;
      const s = P.state; return { level: s.level, hp: s.hp, maxHp: P.totalMaxHp, atk: P.totalAtk, def: P.totalDef, spd: s.spd, grade: s.quizDifficulty }; }, [WR[level]]);
    await this.pilot(); await this.settle(); await L.noEncounters(this.page);
    return st;
  }
  // as Run.fight, with a child's answers: every 4th one wrong
  async fight(maxMs = 240000) {
    const page = this.page, t0 = Date.now(); let q = 0, wrong = 0, monster = null, minHp = 1e9;
    const ok = await page.waitForFunction(() => window.__PHASER_GAME__.scene.isActive('BattleScene'), { timeout: 20000 }).then(() => true).catch(() => false);
    if (!ok) return { entered: false };
    const tap = async (sel, timeout = 4000) => { const loc = page.locator(sel).first(); const dl = Date.now() + timeout; let box = null;
      while (Date.now() < dl) { box = await loc.boundingBox().catch(() => null); if (box && box.width >= 4) break; box = null; await page.waitForTimeout(150); } if (!box) return false; await loc.tap({ timeout: 4000 }).catch(() => {}); return true; };
    while (Date.now() - t0 < maxMs) {
      const s = await page.evaluate(() => { const g = window.__PHASER_GAME__, b = g.scene.getScene('BattleScene'); return { active: g.scene.isActive('BattleScene'), phase: b && b.phase, mon: b && b.monster && (b.monster.id || b.monster.nameKey), over: g.scene.isActive('GameOverScene'), hp: window.__GAME_STATE__.player.state.hp }; });
      minHp = Math.min(minHp, s.hp);
      if (!s.active) { await page.waitForTimeout(900); const over = await page.evaluate(() => window.__PHASER_GAME__.scene.isActive('GameOverScene'));
        return { entered: true, won: !s.over && !over, questions: q, wrong, monster, minHp, secs: Math.round((Date.now() - t0) / 1000) }; }
      monster = monster || s.mon;
      if (s.phase === 'playerMenu') { await tap('[data-act="battleMenu"][data-i="0"]'); await page.waitForTimeout(500); }
      else if (/quiz/i.test(String(s.phase)) || (await page.evaluate(() => { const e = document.querySelector('#qok-ui .kpad, [data-act="quizAns"]'); return !!(e && e.offsetParent !== null); }))) {
        const a = await page.evaluate(() => { const b = window.__PHASER_GAME__.scene.getScene('BattleScene'); const x = (b.quizQuestion && b.quizQuestion.answers) || []; return { ok: x.findIndex(v => !!v.isCorrect), n: x.length }; });
        if (a.ok < 0) { await page.waitForTimeout(500); continue; }
        q++; let idx = a.ok; if (q % 4 === 0 && a.n > 1) { idx = (a.ok + 1) % a.n; wrong++; }
        for (const qs of await L.quizTaps(page, idx)) await tap(qs); await page.waitForTimeout(800); }
      else if (s.phase === 'message') { const t = await tap('[data-act="battleAdvance"]', 1500); if (!t) await page.mouse.click(195, 600).catch(() => {}); await page.waitForTimeout(450); }
      else { await page.waitForTimeout(300); await tap('[data-act="battleAdvance"]', 400); }
    }
    return { entered: true, won: false, timeout: true, questions: q, wrong, monster, minHp };
  }
  bossAsset(key) { return MAN.floors[key].assets.find(a => a.kind === 'boss'); }
}

async function toad(R, level, full) {
  const key = 'mistyGrotto-f5', fl = MAN.floors[key], b = R.bossAsset(key), land = fl.land.fromPrev;
  const st = await R.boot('mistyGrotto', 5, [land.x, land.y], {}, level);
  R.rec(`toad Lv${level}: child hero seeded on Misty B5F (grade 1)`, st.level === level && st.grade === '1', st);
  const won = await R.boss(b, 5);
  R.rec(`toad Lv${level}: the fight stats`, won, R.lastFight);
  if (!won || !full) return won;
  const LM = a1LM('mistyGrotto'); R.id = 'mistyGrotto';
  await R.exitByBossCell(b, LM, 'toad: leaving by the boss cell returns her to the Misty Grotto mouth on the overworld');
  // the Crystal Cave gate now opens: walk into its Act 1 mouth
  const CC = a1LM('crystalCave');
  const sv = JSON.parse(await R.page.evaluate(() => { window.__GAME_STATE__.saveGame(); return localStorage.getItem('edu-rpg-autosave') || localStorage.getItem('edu-rpg-save'); }));
  sv.player.position = { mapId: 'overworld', x: CC.exit[0], y: CC.exit[1], floor: 1 };
  await L.bootSave(R.page, sv); await R.pilot();
  const r = await L.walkCells(R.page, [[CC.at[0], CC.at[1]]], { maxMs: 25000 }); await R.page.waitForTimeout(1500); await R.pilot(); await R.settle();
  const p = await L.pos(R.page); await R.shot('toad-dead-crystal-cave-f1');
  R.rec('toad beaten: Crystal Cave\'s Act 1 mouth lets her in to the new f1', p.map === 'crystalCave' && p.floor === 1, { walk: r.why, p: [p.map, p.floor, p.x, p.y] });
  return won;
}
async function toadAliveGate(R) {
  const CC = a1LM('crystalCave');
  const sv = L.save({ mapId: 'overworld', x: CC.exit[0], y: CC.exit[1], flags: PRE });
  await L.bootSave(R.page, sv); await R.pilot();
  const r = await L.walkCells(R.page, [[CC.at[0], CC.at[1]]], { maxMs: 12000 }); await R.page.waitForTimeout(1500);
  const p = await L.pos(R.page), m = await R.page.evaluate(() => { const w = window.__PHASER_GAME__.scene.getScene('WorldMapScene'); return w.messageText && w.messageText.text || (window.__A && window.__A.msgs().slice(-1)[0]) || null; });
  await R.shot('toad-alive-crystal-cave-sealed');
  R.rec('toad alive: Crystal Cave\'s Act 1 mouth keeps her out (a message, still on the overworld)', p.map === 'overworld' && (p.msg || !!m), { walk: r.why, p: [p.map, p.x, p.y, p.msg], m });
}
async function serpent(R, level, full) {
  const key = 'crystalCave-f5', fl = MAN.floors[key], b = R.bossAsset(key), land = fl.land.fromPrev;
  const flags = { 'boss.giantToad.defeated': true, 'boss.giantCrab.defeated': true, 'a1crystal.crystalCave.f5.solved': true, 'a1crystal.crystalCave.f5.read': true };
  const st = await R.boot('crystalCave', 5, [land.x, land.y], flags, level);
  R.rec(`serpent Lv${level}: child hero seeded on Crystal Cave B5F (grade 1)`, st.level === level && st.grade === '1', st);
  const m2 = fl.assets.find(a => a.kind === 'mouth2' && !a.extra);
  if (full) {
    // walk at it for real: the sealed mouth is rock (a2dSealBlocks), so she never leaves the floor
    const before = await L.pos(R.page), g0 = await R.go({ centre: [m2.x, m2.y] }, { hold: 1500, maxMs: 25000 }); await R.page.waitForTimeout(1500);
    const p0 = await L.pos(R.page), seal = await R.page.evaluate(([x, y]) => { const H = window.__A1MECH_HOST__, w = window.__PHASER_GAME__.scene.getScene('WorldMapScene');
      return H ? !H.free(w, x * 48 + 24, y * 48 + 24 - H.footDy(w)) : null; }, [m2.x, m2.y]);
    await R.shot('serpent-alive-north-mouth-sealed');
    R.rec('serpent alive: the north mouth is sealed (she walks at it and stays on B5F; its cell refuses her)', p0.map === 'crystalCave' && p0.floor === 5 && seal === true, { mouth2: [m2.x, m2.y], walk: g0.why, at: [p0.map, p0.floor, p0.x, p0.y], cellRefused: seal });
    if (p0.map !== 'crystalCave') return false;
  }
  const won = await R.boss(b, 5);
  R.rec(`serpent Lv${level}: the fight stats`, won, R.lastFight);
  if (!won || !full) return won;
  await R.ev(() => window.__A.dismiss(20)); await R.page.waitForTimeout(1500);
  const g = await R.go({ centre: [m2.x, m2.y] }, { hold: 1200, maxMs: 90000 }); await R.page.waitForTimeout(2500);
  const p = await L.pos(R.page); await R.shot('serpent-dead-north-mouth');
  const A2 = acts.landmarks.find(l => l.mapId === 'crystalCave' && l.toFloor === 5);
  R.rec('serpent beaten: the north mouth leads to the Act 2 side of the overworld', p.map === 'overworld' && Math.abs(p.x - A2.exit[0]) <= 2 && Math.abs(p.y - A2.exit[1]) <= 2, { walk: g.why, p: [p.map, p.x, p.y], want: A2.exit });
  // and back in from the Act 2 side
  await R.pilot(); await R.ev(() => window.__A.dismiss(20)); await R.page.waitForTimeout(1200);   // stick released (a mouth arms on a fresh push)
  let r = await L.walkCells(R.page, [[A2.at[0], A2.at[1]]], { maxMs: 25000 }); await R.page.waitForTimeout(800);
  if ((await L.pos(R.page)).map === 'overworld') {                    // push north into it, let go the moment the floor changes
    await R.page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: -1, m: 1 }; });
    await R.page.waitForFunction(() => window.__PHASER_GAME__.scene.getScene('WorldMapScene').currentMapId !== 'overworld', null, { timeout: 4000, polling: 'raf' }).catch(() => {});
    await R.page.evaluate(() => { window.__DQ_STICK__ = { x: 0, y: 0, m: 0 }; }); r = { why: r.why + '+push N' }; }
  await R.page.waitForTimeout(1500); await R.pilot(); await R.settle();
  const q = await L.pos(R.page), want = fl.land.mouth2;
  R.rec('the Act 2-side mouth (toFloor 5) lands on B5F at land.mouth2', q.map === 'crystalCave' && q.floor === 5 && q.x === want.x && q.y === want.y, { walk: r.why, q: [q.map, q.floor, q.x, q.y], want });
  return won;
}

(async () => {
  const R = new ChildRun('a1boss', { bossId: 'giantToad', name: 'a1_boss_child', grade: 1 });
  const f0 = R.fight.bind(R); R.fight = async (...a) => { const r = await f0(...a); R.lastFight = r; return r; };
  try {
    if (!ONLY || ONLY === 'toad') {
      R.bossId = 'giantToad'; R.id = 'mistyGrotto';
      await R.boot('overworld', 1, a1LM('crystalCave').exit, {}, 5); await toadAliveGate(R);
      await toad(R, 5, true);
      if (process.env.A1BOSS_LOW === '1') { R.id = 'mistyGrotto'; await toad(R, 4, false); }
    }
    if (!ONLY || ONLY === 'serpent') {
      R.bossId = 'serpent'; R.id = 'crystalCave';
      await serpent(R, 7, true);
      if (process.env.A1BOSS_LOW === '1') { R.id = 'crystalCave'; await serpent(R, 6, false); }
    }
  } catch (e) { R.rec('probe ran to the end', false, e.stack || String(e)); }
  const fail = await R.finish();
  process.exit(fail ? 1 : 0);
})();
