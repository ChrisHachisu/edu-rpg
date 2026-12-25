/*
 * Battle recovery override.
 *
 * The shipped bundle autosaves after a boss defeat has reduced HP to zero.
 * Retry then loads that dead record.  This additive hook keeps the last live
 * auto-save as the retry checkpoint and carries forward only encounter/warp
 * flags produced by the failed encounter.  It deliberately does not touch
 * victory flags, manual saves, or scene transitions.
 */
(function installBattleRecovery(global) {
  'use strict';

  var INSTALL_KEY = '__BATTLE_RECOVERY__';
  var AUTO_KEY = 'edu-rpg-autosave';
  var POLL_MS = 50;
  var MAX_POLLS = 200;

  function clone(value) {
    if (value == null) return value;
    try { return JSON.parse(JSON.stringify(value)); } catch (_) { return null; }
  }

  function storage() {
    try { return global.localStorage; } catch (_) { return null; }
  }

  function readRecord(key) {
    var s = storage();
    if (!s) return null;
    try {
      var raw = s.getItem(key);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.player) return null;
      return data;
    } catch (_) { return null; }
  }

  function isLivingRecord(record) {
    var player = record && record.player;
    return !!(player && Number.isFinite(Number(player.hp)) && Number(player.hp) > 0);
  }

  function isLivingRuntime(gameState) {
    var player = gameState && gameState.player;
    var state = player && player.state;
    return !!(state && Number.isFinite(Number(state.hp)) && Number(state.hp) > 0
      && player.isAlive !== false);
  }

  function recoveryFlags(current, checkpoint) {
    var merged = Object.assign({}, checkpoint || {});
    var flags = current || {};
    Object.keys(flags).forEach(function (key) {
      if ((/^boss\.[^.]+\.encountered$/).test(key) || (/^warp\.[^.]+\.boss$/).test(key)) {
        if (flags[key]) merged[key] = true;
      }
    });
    return merged;
  }

  function writeRecord(record, key) {
    var s = storage();
    if (!s || !record) return false;
    try { s.setItem(key, JSON.stringify(record)); return true; } catch (_) { return false; }
  }

  function install(gameState) {
    // The frozen GameState exists on the title screen before loadGame/newGame
    // creates a player. Its methods can be wrapped safely at that point.
    if (!gameState || gameState[INSTALL_KEY]) return false;
    var originalAutoSave = typeof gameState.autoSave === 'function' ? gameState.autoSave : null;
    var originalLoadAutoSave = typeof gameState.loadAutoSave === 'function' ? gameState.loadAutoSave : null;
    var originalLoadGame = typeof gameState.loadGame === 'function' ? gameState.loadGame : null;
    if (!originalAutoSave || !originalLoadAutoSave) return false;

    var autoKey = AUTO_KEY;
    var recoveryFallbackPending = false;
    var diagnostics = { installed: true, liveCheckpoint: !!isLivingRecord(readRecord(autoKey)), lastAction: null };

    gameState.autoSave = function battleRecoveryAutoSave() {
      if (isLivingRuntime(gameState)) {
        var result = originalAutoSave.apply(gameState, arguments);
        var saved = readRecord(autoKey);
        diagnostics.lastAction = 'live-delegated';
        diagnostics.liveCheckpoint = !!isLivingRecord(saved);
        return result;
      }

      // Read the current persisted checkpoint each time.  An in-memory copy
      // could belong to a prior load/new-game session.
      var checkpoint = readRecord(autoKey);
      if (!isLivingRecord(checkpoint)) {
        // Preserve the raw storage and expose a marker.  No HP is made up and
        // the dead original autoSave is never allowed to overwrite a record.
        diagnostics.lastAction = 'dead-no-checkpoint';
        diagnostics.recoveryFailure = 'no-living-checkpoint';
        return undefined;
      }

      var merged = clone(checkpoint);
      var currentState = gameState.player && gameState.player.state;
      merged.player.storyFlags = recoveryFlags(currentState && currentState.storyFlags, merged.player.storyFlags);
      merged.timestamp = Date.now();
      // Retain checkpoint player data, playtime, quiz stats, inventory, and position.
      // Only the encounter/warp flags above are copied from the dead runtime.
      if (!writeRecord(merged, autoKey)) {
        diagnostics.lastAction = 'dead-write-failed';
        diagnostics.recoveryFailure = 'storage-write-failed';
        return undefined;
      }
      recoveryFallbackPending = false;
      diagnostics.lastAction = 'dead-preserved-live';
      diagnostics.liveCheckpoint = true;
      return undefined;
    };

    gameState.loadAutoSave = function battleRecoveryLoadAutoSave() {
      var raw = readRecord(autoKey);
      if (!raw || !isLivingRecord(raw)) {
        // Let GameOverScene's existing retry branch try the manual save next.
        // Raw saves remain untouched; this only prevents a dead or missing
        // record from being treated as a successful recovery.
        recoveryFallbackPending = true;
        diagnostics.lastAction = raw ? 'dead-autosave-rejected' : 'autosave-missing';
        diagnostics.recoveryFailure = raw ? 'dead-autosave' : 'autosave-missing';
        return false;
      }
      var result = originalLoadAutoSave.apply(gameState, arguments);
      if (!result || !isLivingRuntime(gameState)) {
        recoveryFallbackPending = true;
        diagnostics.lastAction = 'autosave-load-failed';
        diagnostics.recoveryFailure = 'invalid-autosave';
        return false;
      }
      recoveryFallbackPending = false;
      return result;
    };

    if (originalLoadGame) {
      gameState.loadGame = function battleRecoveryLoadGame() {
        var result = originalLoadGame.apply(gameState, arguments);
        if (recoveryFallbackPending && result && !isLivingRuntime(gameState)) {
          diagnostics.lastAction = 'dead-manual-save-rejected';
          diagnostics.recoveryFailure = 'no-living-fallback';
          return false;
        }
        if (result && isLivingRuntime(gameState)) recoveryFallbackPending = false;
        return result;
      };
    }

    gameState[INSTALL_KEY] = diagnostics;
    global.__BATTLE_RECOVERY__ = diagnostics;
    return true;
  }

  function poll() {
    var gameState = global.__GAME_STATE__;
    if (gameState && (gameState[INSTALL_KEY] || install(gameState))) return;
    if (poll.count++ < MAX_POLLS) global.setTimeout(poll, POLL_MS);
  }
  // The frozen module is deferred by the static shell, so it finishes before
  // DOMContentLoaded even when downloading it takes longer than the fast poll.
  // This one-shot retry also handles an override loaded after that event.
  function onDocumentReady() {
    var gameState = global.__GAME_STATE__;
    if (gameState && !gameState[INSTALL_KEY]) install(gameState);
  }
  if (global.document) {
    if (global.document.readyState !== 'complete')
      global.document.addEventListener('DOMContentLoaded', onDocumentReady, { once: true });
  }
  onDocumentReady();
  poll.count = 0;
  poll();
})(typeof window !== 'undefined' ? window : globalThis);

/*
 * Sword Wraith hunter fights must not count as the boss kill (2026-11-10).
 *
 * BattleScene.showVictory sets `boss.<id>.defeated` for every monster with the
 * boss AI pattern.  The Sunken Temple's Sword Wraith also hunts the player on
 * the floors BEFORE the last one (triggerMazeHunterBattle, non-final branch),
 * and winning one of those set `boss.swordWraith.defeated`.  The next floor
 * read that flag, never spawned the Wraith again, the final fight never ran,
 * Excalibur was never granted and the Demon Castle seal could never open: a
 * permanent soft-lock found by the round 1 playthrough census.
 *
 * Only the final-floor fight sets WorldMapScene.pendingBossId, and that is the
 * fight whose return grants Excalibur, so that is the test: a Sword Wraith win
 * without it is a hunter win and leaves the story flag as it was.
 */
(function installHunterVictoryFix(global) {
  'use strict';
  var tries = 0;
  function install() {
    var g = global.__PHASER_GAME__, b = null;
    try { b = g && g.scene && g.scene.getScene('BattleScene'); } catch (_) { b = null; }
    var proto = b && Object.getPrototypeOf(b);
    if (!proto || typeof proto.showVictory !== 'function') {
      if (++tries < 400) global.setTimeout(install, 50);
      return;
    }
    if (proto.showVictory.__hunterFix) return;
    var orig = proto.showVictory;
    var patched = function () {
      var id = this.monster && this.monster.id, flags = null, key = 'boss.' + id + '.defeated', had = true, hunter = false;
      try {
        flags = global.__GAME_STATE__.player.state.storyFlags;
        had = !!flags[key];
        var w = global.__PHASER_GAME__.scene.getScene('WorldMapScene');
        hunter = id === 'swordWraith' && !!w && w.pendingBossId !== 'swordWraith';
      } catch (_) { hunter = false; }
      var result = orig.apply(this, arguments);
      if (hunter && !had && flags) { try { delete flags[key]; } catch (_) {} }
      return result;
    };
    patched.__hunterFix = true;
    proto.showVictory = patched;
    /*
     * And the final-floor fight could never START.  The hunter's update calls
     * triggerMazeHunterBattle on every tick it is next to the hero, and the
     * final-floor branch answers with showDialogSequence each time -- which
     * resets the three-line dialog to line one and restamps msgShownAt, so
     * advanceDialog's 300 ms guard refuses every tap.  Measured 2026-11-10 on
     * floor 6: dialogQueue stuck at 2 under taps, clicks and every confirm key.
     * One trigger per encounter: ignore re-triggers while its own message or
     * dialog is still up, or while a hunter battle is already pending.
     */
    try {
      var w0 = global.__PHASER_GAME__.scene.getScene('WorldMapScene'), wp = w0 && Object.getPrototypeOf(w0);
      if (wp && typeof wp.triggerMazeHunterBattle === 'function' && !wp.triggerMazeHunterBattle.__hunterFix) {
        var trig = wp.triggerMazeHunterBattle;
        var guarded = function () {
          if (this.showingMessage || this._pendingMazeHunterBattle || this.dialogCallback) return;
          return trig.apply(this, arguments);
        };
        guarded.__hunterFix = true;
        wp.triggerMazeHunterBattle = guarded;
      }
    } catch (_) {}
  }
  if (global.setTimeout) install();
})(typeof window !== 'undefined' ? window : globalThis);

/*
 * Holy Amulet for a save that already emptied its chest (2026-11-23).
 *
 * The Sword Wraith turns 90% of every blow back on a hero without the Holy
 * Amulet, and the amulet comes from one golden chest in the Sunken Temple.
 * On the authored floor that chest gave ordinary loot until dq-tiles.js named
 * it to the engine (goldenChestPos).  A save that opened it before then holds
 * the chest's "opened" flag and no amulet, and the chest says "empty" for good.
 *
 * Repair, on the floor itself: the golden chest is recorded as opened, the
 * Wraith still stands and she carries no amulet -> the amulet goes into her
 * bag with the engine's own line for finding it.  The engine clears
 * goldenChestPos when it hands the amulet over itself, so a chest opened after
 * the fix never gets here.
 */
(function installAmuletRepair(global) {
  'use strict';
  function tick() {
    try {
      var g = global.__PHASER_GAME__, gs = global.__GAME_STATE__, pl = gs && gs.player, st = pl && pl.state;
      var w = g && g.scene && g.scene.getScene('WorldMapScene');
      if (!w || !st || !st.storyFlags || w.currentMapId !== 'sunkenTempleDungeon' || !g.scene.isActive('WorldMapScene')) return;
      var c = w.goldenChestPos;
      if (!c || w.showingMessage || st.storyFlags['boss.swordWraith.defeated'] || pl.hasItem('holyAmulet')) return;
      if (!st.storyFlags['chest.sunkenTempleDungeon.f' + (w.currentFloor || 1) + '.' + c.x + '.' + c.y]) return;
      if (!pl.addItem('holyAmulet', 1)) return;
      global.__AMULET_REPAIR__ = (global.__AMULET_REPAIR__ || 0) + 1;
      var z = global.__QOK && global.__QOK.Z, t = z ? z('dungeon.sunkenTempleDungeon.amuletFound') : null;
      if (t && t.charAt(0) !== '[' && typeof w.showMessage === 'function') w.showMessage(t);
    } catch (_) {}
  }
  if (global.setInterval) global.setInterval(tick, 500);
})(typeof window !== 'undefined' ? window : globalThis);

// ==== QOK balance + bag (autoloop 2026-11-23) ====
/*
 * Two things, measured by scripts/auto/honest (report: autoloop/honest/REPORT.md, REPORT-after.md)
 * and guarded by scripts/auto/checks/bag.cjs and scripts/auto/checks/balance.cjs.
 *
 * 1. BAG (a bug fix, always on).  Player.addItem refused a 21st stack and every giver ignored the
 *    refusal: boss rewards, quest rewards and chest items vanished, the Flame Cloak with them
 *    (Magma Tunnels then never opens).  Now:
 *      - key items and gear no shop sells (boss and quest rewards) never take one of the 20 slots
 *        and are never refused; a quest reward is never refused either;
 *      - a chest whose item will not fit stays shut and says the bag is full (the shop's own line);
 *      - taking gear off with a full bag is refused with the same line instead of deleting it;
 *      - putting gear on can never delete the piece it replaces (legendary auto-equip included);
 *      - a save that already lost a story item to this gets it back on load.
 *
 * 2. BALANCE (tuning, one table, switchable).  Every value below is "shipped -> tuned" in the comment.
 *    localStorage['qok-balance'] picks the table (day 4 B2: every earlier table stays in the file and can be chosen):
 *      (not set)  the current table, 2026-12-23a, when quiz bank v2 is live; table 2026-11-27a when the old
 *                 bank is live (qok-quiz2=0): 27b, 27c and 27d were tuned for the longer answers of bank v2
 *      '1223a'    the current table whatever the bank
      '27d'      the table of builds 101 to 105, quiz timers of grades 5 and 6 included (3 Dec 2026, packet 1 c6: the Demon King beaten on the
 *                 first try by about 1 child in 2 at every grade)
 *      '27c'      the table of 28 Nov 2026 (Demon King won about 2 tries in 3)
 *      '27b'      the table of the afternoon of 2026-11-27 (bank v2, Demon King of grades K and 1 with the harder hits)
 *      '27a'      the table of the morning of 2026-11-27 (the last one tuned on the old bank)
 *      '0'        the shipped numbers, zones included
 *    localStorage['qok-dk-k1'] = 'hard' (with qok-balance=27c only) gives the Demon King of grades K and 1 the harder
 *    hits of table 27b back (rage 1.7, charge 1.6); the default keeps the hits of 27a (rage 1.6, charge 1.5).
 *    Zones are the same in every table except '0'.
 *    Fields: hp/atk/def = the boss's base numbers (before the grade scale the engine applies:
 *    x0.85 grades K-2, x1.3 grades 5-6); regen/poison = fraction per turn; rage/charge = attack
 *    multipliers; rageAt = the boss's HP share under which rage starts (both rage steps);
 *    chargeEvery = turns between charges; grade[g].scale = extra factor on
 *    hp/atk/def for that grade setting only.  Chest gold (chestGold) is the same in every table except '0'.
 */
(function installBalanceAndBag(global) {
  'use strict';
  var CAP = 20;
  var BALANCE = {
    version: '2026-12-23a',
    // 23 Dec 2026 (owner's pick after the build 105 play test, "ease grades 3 to 6"): the gate child is now the AVERAGE-pace child of
    // childmodel.cjs, who needs 17 to 20 s for a written sum. In grades 5 and 6 she was stopped by the Storm Harpy in Act 2.
    //   time[grade]  every quiz timer of that grade, times this (on top of the question's own class)
    //   ease[grade]  hp / atk factors for every boss without a row of its own for that grade (the engine's x1.3 comes after)
    time: { '5': 1.5, '6': 1.5 },
    ease: { '5': { hp: 0.88, atk: 0.87 }, '6': { hp: 0.88, atk: 0.87 } },
    bosses: {
      // regen 0.07 -> 0.03; grades 5-6: hp/atk/def x0.77 (cancels the x1.3 grade scale for the first boss only);
      // 2026-11-27 grade 5: x0.65 (the grades K-2 fight: 78/17/10; x0.77 won 61% for the grade 5 child, x0.65 won 92-100% from every hero seen)
      mosswarden:         { regen: 0.03, grade: { '5': { scale: 0.65 }, '6': { scale: 0.65 } } },   // 23 Dec 2026: grade 6 0.77 -> 0.65
      magmaBeetleKing:    { charge: 1.5 },    // charge 1.8 -> 1.5
      flameTitan:         { charge: 1.35 },   // charge 1.8 -> 1.35
      warGeneralMalachar: { charge: 1.3 },    // charge 2 -> 1.3
      nullDevourer:       { rage: 1.5 },      // rage 1.8 -> 1.5
      stormSentinel:      { charge: 1.4 },    // charge 2 -> 1.4
      frostMonarch:       { regen: 0.03, grade: { '5': { ease: { hp: 0.65, atk: 0.87 } }, '6': { ease: { hp: 0.65, atk: 0.87 } } } },   // 23 Dec 2026: never lost at grades 5 and 6, only long (13 to 15 rounds)
         // regen 0.06 -> 0.03
      swordWraith:        { charge: 1.5 },    // charge 2 -> 1.5
      celestialGuardian:  { regen: 0.03, grade: { '5': { regen: 0.02, ease: { hp: 0.65, atk: 0.87 } }, '6': { ease: { hp: 0.65, atk: 0.87 } } } },   // 23 Dec 2026: ease as the Frost Monarch; 2026-11-27b: the grade 5 child's median fight sat on the 12-round limit (12; 11 with 0.02)    // regen 0.06 -> 0.03
      // hp 1875 -> 1500 (1400 grades 5-6); regen 0.03 -> 0.01;
      // rage 1.6 -> 1.5 (1.6 kept grades K-2, 1.3 grades 5-6); charge 2 -> 1.6 (1.5 grades K-2, 1.45 grades 5-6);
      // poison 0.05 -> 0.02 (a turn spent defending or healing no longer costs a twentieth of her HP);
      // 2026-11-24 with the lower poison: charge grades K-2 1.6 -> 1.5, grades 5-6 1.35 -> 1.45
      // 2026-11-27 (grades K and 2 were never measured before): kindergarten hp 1300 (a median fight of 420 s ran past the 390 s limit,
      // 64% won; now 69% in 364 s); grade 2 rage 1.7 and charge 1.6 (87% won, above the 55-80% band; now about 70%)
      // 2026-11-27b (quiz bank v2: a child spends 10-40% longer on every answer, so the same fight ran 410-550 s against the 390 s limit):
      // fewer boss HP, and the rage and charge of grades K, 1 and 2 raised so the win rate stays inside 55-80%. hp grades K 1300 -> 900,
      // 1 1500 -> 1050, 2 1500 -> 1300, 3 and 4 1500 -> 1400, 5 1400 -> 1250; rage K and 1 1.6 -> 1.7, 2 1.7 -> 1.75, charge K and 1 1.5 -> 1.6.
      // 2026-11-27c (day 4 B2, review of 27b): grades K and 1 keep the lower HP of 27b but get the hits of 27a back (rage 1.6, charge 1.5).
      // 27b had RAISED them to bring the win rate down, which took the worst single hit from 68% to 83% of a kindergartner's max HP.
      // The harder variant stays selectable: qok-dk-k1=hard (DK_K1_HARD below).
      // Grade 5 rage 1.35 -> 1.3 (the value of 27a): 27b raised it together with the HP cut and no run ever compared the two at hp 1250.
      // Out of sample (seed 5551xx, three heroes, 90 tries each) the morning's child won 62% at 1.35 and 60% at 1.3: no difference that
      // can be seen, both inside 55-80%, and the worst hit drops from 80% to 76% of her max HP.
      // 28 Nov (review of B2): grade 2 rage 1.75 -> 1.7 (the value of 27a). At 1.75 the worst single hit was 86% of an under-levelled
      // hero's max HP. At 1.75 the morning's child won 70% at grade 2 (band 55-80%); the softer hit should lift that a little, measured in the next full check.
      // 2026-11-27d (3 Dec 2026, owner's ruling packet 1 c6 = c: "a real final boss, half the children need a second try"):
      // the Demon King is beaten on the first try by about 1 child in 2 at every grade (gate band 40-60%, effort child).
      // 27c -> 27d, by grade (hp / rage / charge / rageAt / chargeEvery; rageAt and chargeEvery were the bundle's 0.3 and 4):
      //   K 900/1.6/1.5 -> 780/1.65/1.5/0.62/3   1 1050/1.6/1.5 -> 900/1.65/1.5/0.6/3   2 1300/1.7/1.6 -> 1100/1.75/1.6/0.65/3
      //   3 1400/1.5/1.6 -> 1200/1.5/1.6/0.45/3   4 1400/1.5/1.6 -> 1300/1.55/1.6/0.65/3   5 1250/1.3/1.45 -> 1100/1.3/1.45/0.6/3
      //   6 1400/1.3/1.45 -> 1250/1.3/1.45/0.6/3
      // Less HP keeps the fight short (won fights of the effort child about 290-360 s, limit 390 s; 27c ran 340-386 s); rage starts
      // earlier (under 45-65 % of its HP instead of 30 %) and the charge comes every third turn instead of every fourth, so the fight
      // is dangerous for longer without a bigger single hit (worst hit 71-78 % of the typical hero's max HP, limit 85 %; 27c 68-78 %).
      // Tuning runs (seed 771204, effort child, three heroes, 102 tries a grade): /mnt/project-files/edu-rpg/autoloop/p1/REPORT-P1A.md.
      // 22 Dec 2026, grade 1 only: rage 1.65 -> 1.7, rageAt 0.6 -> 0.7. The 27d row sat at the top edge of the owner's 40-60 % band
      // (64 % of 402 tries on today's tree, 58 % of 402 on the tree of 3 Dec, one draw at 69 %); the row is now tuned to about 50 %.
      demonKing:          { hp: 1500, regen: 0.01, poison: 0.02, rage: 1.5, charge: 1.6, rageAt: 0.6, chargeEvery: 3, grade: {
        'k': { hp: 780, rage: 1.65, charge: 1.5, rageAt: 0.62 }, '1': { hp: 900, rage: 1.7, charge: 1.5, rageAt: 0.7 }, '2': { hp: 1100, rage: 1.75, charge: 1.6, rageAt: 0.65 },
        // 23 Dec 2026, grades 3 to 6: softer hits (atk 96 -> 92 / 95 / 91 / 91) and less HP, so the average-pace child of childmodel.cjs beats him
        // on about one try in two (27d: 13 %, 8 %, 0 and 0 of 40); the quick child, who was the gate before, now wins more often.
        '3': { hp: 1050, atk: 92, rageAt: 0.45 }, '4': { hp: 950, atk: 95, rageAt: 0.45 },
        '5': { hp: 660, atk: 91, rage: 1.3, charge: 1.45, rageAt: 0.45 }, '6': { hp: 720, atk: 91, rage: 1.3, charge: 1.45, rageAt: 0.45 } } }
    },
    // Ten dungeons roll a neighbour's monster table although the zone table holds one written for them.
    dungeonZones: {
      whisperingWoodsCave: { from: 'whispering-woods', to: 'whispering-woods-cave' },
      coastalReef:         { from: 'crystal-coast',    to: 'coastal-reef' },
      ironMine:            { from: 'iron-mountains',   to: 'iron-mine' },
      hauntedForest:       { from: 'whispering-woods', to: 'haunted-forest' },
      oasisDepths:         { from: 'scorched-wastes',  to: 'oasis-depths' },
      scorchedRuins:       { from: 'scorched-wastes',  to: 'scorched-ruins' },
      emberMines:          { from: 'magma-tunnels',    to: 'ember-mines' },
      obsidianCavern:      { from: 'volcanic-forge',   to: 'obsidian-cavern' },
      demonBarracks:       { from: 'demons-threshold', to: 'demon-barracks' },
      voidRift:            { from: 'demons-threshold', to: 'void-rift' }
    },
    // The bundle's "Greenhollow Plains" rectangle (x < 70, y > 330) is where Greenhollow stood on the
    // old map.  The town now stands at (69,255), inside "Whispering Woods": wolves at her door.
    // The plains now also cover the town and the road south to Millbrook.
    starterPlains: { from: 'whispering-woods', to: 'greenhollow-plains', xMax: 85, yMin: 240, yMax: 330 },
    // Owner's ruling, 3 Dec 2026 (packet 1, c5 = c, "move chest gold earlier"): about 300 of the Crystal Cave's chest gold
    // moves into the Whispering Woods Cave and Misty Grotto chests, same total. Gold added to what the bundle rolls when a
    // chest opens (getTreasureReward: Math.random at open time, nothing of the floors' seeded generation is touched):
    // Crystal Cave 20-44 -> 8-32 a chest (26 chests: -312), Whispering Woods Cave 8-22 -> 27-41 (8 chests: +152),
    // Misty Grotto 8-22 -> 28-42 (8 chests: +160). A player who opens every chest of the three gets the same gold as before.
    chestGold: { crystalCave: -12, whisperingWoodsCave: 19, mistyGrotto: 20 }
  };

  // Earlier tables, kept whole for the bosses that differ from the current one (a boss not named here has the current row).
  var OLDER = {
    '2026-11-27d': {
      frostMonarch:       { regen: 0.03 },
      mosswarden:         { regen: 0.03, grade: { '5': { scale: 0.65 }, '6': { scale: 0.77 } } },
      celestialGuardian:  { regen: 0.03, grade: { '5': { regen: 0.02 } } },
      demonKing:          { hp: 1500, regen: 0.01, poison: 0.02, rage: 1.5, charge: 1.6, rageAt: 0.6, chargeEvery: 3, grade: {
        'k': { hp: 780, rage: 1.65, charge: 1.5, rageAt: 0.62 }, '1': { hp: 900, rage: 1.7, charge: 1.5, rageAt: 0.7 }, '2': { hp: 1100, rage: 1.75, charge: 1.6, rageAt: 0.65 },
        '3': { hp: 1200, rageAt: 0.45 }, '4': { hp: 1300, rage: 1.55, rageAt: 0.65 },
        '5': { hp: 1100, rage: 1.3, charge: 1.45 }, '6': { hp: 1250, rage: 1.3, charge: 1.45 } } }
    },
    '2026-11-27c': {
      demonKing:          { hp: 1500, regen: 0.01, poison: 0.02, rage: 1.5, charge: 1.6, grade: {
        'k': { hp: 900, rage: 1.6, charge: 1.5 }, '1': { hp: 1050, rage: 1.6, charge: 1.5 }, '2': { hp: 1300, rage: 1.7, charge: 1.6 },
        '3': { hp: 1400 }, '4': { hp: 1400 },
        '5': { hp: 1250, rage: 1.3, charge: 1.45 }, '6': { hp: 1400, rage: 1.3, charge: 1.45 } } }
    },
    '2026-11-27a': {
      celestialGuardian:  { regen: 0.03 },
      demonKing:          { hp: 1500, regen: 0.01, poison: 0.02, rage: 1.5, charge: 1.6, grade: {
        'k': { hp: 1300, rage: 1.6, charge: 1.5 }, '1': { rage: 1.6, charge: 1.5 }, '2': { rage: 1.7, charge: 1.6 },
        '5': { hp: 1400, rage: 1.3, charge: 1.45 }, '6': { hp: 1400, rage: 1.3, charge: 1.45 } } }
    },
    '2026-11-27b': {
      demonKing:          { hp: 1500, regen: 0.01, poison: 0.02, rage: 1.5, charge: 1.6, grade: {
        'k': { hp: 900, rage: 1.7, charge: 1.6 }, '1': { hp: 1050, rage: 1.7, charge: 1.6 }, '2': { hp: 1300, rage: 1.75, charge: 1.6 },
        '3': { hp: 1400 }, '4': { hp: 1400 },
        '5': { hp: 1250, rage: 1.35, charge: 1.45 }, '6': { hp: 1400, rage: 1.3, charge: 1.45 } } }
    }
  };
  var DK_K1_HARD = { 'k': { hp: 900, rage: 1.7, charge: 1.6 }, '1': { hp: 1050, rage: 1.7, charge: 1.6 } };   // qok-dk-k1=hard: the 27b rows, on table 27c
  var NAMES = { '1223a': '2026-12-23a', '27a': '2026-11-27a', '27b': '2026-11-27b', '27c': '2026-11-27c', '27d': '2026-11-27d' };
  function ls(k) { try { return global.localStorage.getItem(k); } catch (_) { return null; } }
  function oldBank() { try { var q = global.__QOK_QUIZ2__; return q && typeof q.on === 'function' ? !q.on() : ls('qok-quiz2') === '0'; } catch (_) { return false; } }
  // which table is live: '0' (shipped numbers) or a version name
  function which() { var v = ls('qok-balance'); if (v === '0') return '0'; if (NAMES[v]) return NAMES[v]; return oldBank() ? NAMES['27a'] : BALANCE.version; }
  function on() { return which() !== '0'; }
  function dkHard() { return ls('qok-dk-k1') === 'hard'; }
  function current() { return which() === BALANCE.version; }
  function easeOf(m, grade) { return current() && m && m.aiPattern === 'boss' && BALANCE.ease[String(grade)] || null; }
  function timeOf(grade) { return current() && BALANCE.time[String(grade)] || 1; }
  function bossRow(id) { var w = which(), o = OLDER[w]; return w === '0' ? null : (o && o[id]) || BALANCE.bosses[id] || null; }
  function GS() { return global.__GAME_STATE__; }
  function scene(k) { try { return global.__PHASER_GAME__.scene.getScene(k); } catch (_) { return null; } }
  function active(k) { try { return global.__PHASER_GAME__.scene.isActive(k); } catch (_) { return false; } }
  function Z(k, p) { var q = global.__QOK; try { return q && q.Z ? q.Z(k, p) : k; } catch (_) { return k; } }
  function DB() { var q = global.__QOK; return (q && q.db) || {}; }

  // ---------------------------------------------------------------- balance
  function tuned(m, grade) {
    var t = m && bossRow(m.id), e = easeOf(m, grade);
    if (!t && !e) return m;
    t = t || {};
    var g = (t.grade && t.grade[String(grade)]) || {}, c = Object.assign({}, m);
    if (m.id === 'demonKing' && which() === NAMES['27c'] && dkHard() && DK_K1_HARD[String(grade)]) g = DK_K1_HARD[String(grade)];
    function pick(k) { return g[k] != null ? g[k] : t[k]; }
    if (pick('hp') != null) c.baseHp = pick('hp');
    if (pick('atk') != null) c.baseAtk = pick('atk');
    if (pick('def') != null) c.baseDef = pick('def');
    if (e && g.ease) e = g.ease;
    if (e && g.scale == null && g.hp == null) {
      c.baseHp = Math.max(1, Math.round(c.baseHp * e.hp));
      c.baseAtk = Math.max(1, Math.round(c.baseAtk * e.atk));
    }
    if (g.scale != null) {
      c.baseHp = Math.max(1, Math.round(c.baseHp * g.scale));
      c.baseAtk = Math.max(1, Math.round(c.baseAtk * g.scale));
      c.baseDef = Math.max(0, Math.round(c.baseDef * g.scale));
    }
    if (m.bossAbilities) c.bossAbilities = m.bossAbilities.map(function (a) {
      var b = Object.assign({}, a);
      if (a.type === 'regen' && pick('regen') != null) b.healFraction = pick('regen');
      if (a.type === 'poison' && pick('poison') != null) b.poisonFraction = pick('poison');
      if (a.type === 'rage') {
        if (pick('rage') != null) b.atkMultiplier = pick('rage');
        if (pick('rageAt') != null) b.hpThreshold = pick('rageAt');
      }
      if (a.type === 'charge') {
        if (pick('charge') != null) b.chargeMultiplier = pick('charge');
        if (pick('chargeEvery') != null) b.chargeInterval = pick('chargeEvery');
      }
      return b;
    });
    return c;
  }
  // Fewer random fights (owner, 23 Dec 2026, every grade): about half as many while walking, and each gives twice the XP and
  // gold, so she reaches every door at the level and with the purse she had before.  Gear drops keep their odds per step walked;
  // (0.45, not 0.5: the longer gap lets the roll climb further, measured 1.8 x at 0.5.)  Potions keep their odds per fight, because half the fights also cost half the HP.  Bosses and the fights a dungeon's own
  // mechanic starts are untouched.  localStorage['qok-fewer-fights'] = '0' is the old rate.
  var FIGHTS = { rate: 0.45, reward: 2 }, walking = false;
  function fewer() { return on() && ls('qok-fewer-fights') !== '0'; }
  function worthMore(m) {
    var c = Object.assign({}, m), db = DB();
    c.expReward = Math.round((m.expReward || 0) * FIGHTS.reward); c.goldReward = Math.round((m.goldReward || 0) * FIGHTS.reward);
    if (m.drops) c.drops = m.drops.map(function (d) {
      var it = db[d.itemId]; if (!it || it.type === 'consumable') return d;
      return Object.assign({}, d, { chance: Math.min(1, d.chance * FIGHTS.reward) });
    });
    return c;
  }
  function wantedIn(table) {
    try {
      var gs = GS(), st = gs.player.state, want = null;
      (gs.questManager.getActiveQuests(st) || []).forEach(function (q) {
        q.objectives.forEach(function (o) {
          if (o.type !== 'defeat' || !(o.count > 1) || (((st.questProgress || {})[q.id] || {})[o.targetId] || 0) >= o.count) return;
          if (table.monsters.some(function (x) { return x.monsterId === o.targetId; })) (want = want || {})[o.targetId] = true;
        });
      });
      return want;
    } catch (_) { return null; }
  }
  function zoneFor(mapId, zone) {
    var f = on() && BALANCE.dungeonZones[mapId];
    return f && zone === f.from ? f.to : zone;
  }
  function starterZone(x, y, zone) {
    var s = BALANCE.starterPlains;
    return on() && zone === s.from && x < s.xMax && y > s.yMin && y <= s.yMax ? s.to : zone;
  }

  // ---------------------------------------------------------------- bag
  var force = 0;
  function isProtected(id) { var d = DB()[id]; return !d || d.type === 'key' || !d.buyPrice; }
  function ordinaryStacks(inv) { var n = 0; for (var i = 0; i < inv.length; i++) if (!isProtected(inv[i].itemId)) n++; return n; }
  function stackOf(inv, id) { for (var i = 0; i < inv.length; i++) if (inv[i].itemId === id) return inv[i]; return null; }
  function canAdd(id) {
    var p = GS() && GS().player, inv = p && p.state && p.state.inventory;
    if (!inv) return false;
    return !!stackOf(inv, id) || isProtected(id) || ordinaryStacks(inv) < CAP;
  }
  function sayFull() {
    var text = Z('shop.inventoryFull');
    try {
      var ms = scene('MenuScene');
      if (ms && active('MenuScene') && typeof ms.showItemMessage === 'function') { ms.showItemMessage(text); return; }
      var w = scene('WorldMapScene');
      if (w && typeof w.showMessage === 'function') w.showMessage(text);
    } catch (_) {}
  }

  function patchPlayer(p) {
    var pp = p && Object.getPrototypeOf(p);
    if (!pp || pp.__qokBag || typeof pp.addItem !== 'function') return !!(pp && pp.__qokBag);
    var oEquip = pp.equip, oUnequip = pp.unequip;
    pp.addItem = function (id, n) {
      var inv = this.state.inventory, e = stackOf(inv, id);
      if (e) { e.quantity += n; return true; }
      if (!force && !isProtected(id) && ordinaryStacks(inv) >= CAP) return false;
      inv.push({ itemId: id, quantity: n });
      return true;
    };
    pp.equip = function () { force++; try { return oEquip.apply(this, arguments); } finally { force--; } };
    pp.unequip = function (slot) {
      var id = this.state.equipment && this.state.equipment[slot], d = id && DB()[id];
      if (id && !(d && d.unsellable) && !canAdd(id)) { sayFull(); return null; }
      return oUnequip.apply(this, arguments);
    };
    pp.__qokBag = true;
    return true;
  }

  function chestFlagSet(w, x, y) {
    var f = GS().player.state.storyFlags || {}, m = w.currentMapId;
    return !!(f['chest.' + m + '.f' + w.currentFloor + '.' + x + '.' + y] || f['chest.' + m + '.' + x + '.' + y]);
  }
  function patchWorld(w) {
    var wp = w && Object.getPrototypeOf(w);
    if (!wp || wp.__qokBag || typeof wp.tryOpenTreasure !== 'function') return !!(wp && wp.__qokBag);
    var oOpen = wp.tryOpenTreasure, oLoot = wp.getTreasureReward, oQuest = wp.applyQuestRewards;
    // chest gold moved between Act 1 dungeons (BALANCE.chestGold; the shipped amounts with qok-balance=0)
    function shiftGold(w, r) {
      var d = on() && BALANCE.chestGold[w && w.currentMapId];
      if (!d || !r || typeof r.gold !== 'number') return r;
      var c = Object.assign({}, r); c.gold = Math.max(0, r.gold + d); return c;
    }
    wp.getTreasureReward = function () {
      if (this.__qokChestLoot) { var r = this.__qokChestLoot; this.__qokChestLoot = null; return r; }
      return shiftGold(this, oLoot.apply(this, arguments));
    };
    wp.tryOpenTreasure = function (x, y) {
      var plain = false;
      try {
        var md = this.mapData, k = x + ',' + y;
        plain = !!md && y >= 0 && y < md.length && x >= 0 && x < md[0].length && md[y][x] === 4
          && this.currentMapId !== 'overworld' && !chestFlagSet(this, x, y)
          && !(this.mimicChestPositions && this.mimicChestPositions.has(k))
          && !(this.keyChestPositions && this.keyChestPositions.has(k))
          && !(this.goldenChestPos && this.goldenChestPos.x === x && this.goldenChestPos.y === y);
        if (plain) {
          // roll the chest once, before it opens: loot that will not fit leaves it shut
          var loot = shiftGold(this, oLoot.call(this));
          if (loot && loot.itemId && !canAdd(loot.itemId)) { this.showMessage(Z('shop.inventoryFull')); return true; }
          this.__qokChestLoot = loot;
        }
      } catch (_) { plain = false; this.__qokChestLoot = null; }
      // special chests (key, golden, mimic) hand out what the story needs: never refused
      if (!plain) force++;
      try { return oOpen.apply(this, arguments); } finally { if (!plain) force--; this.__qokChestLoot = null; }
    };
    if (typeof oQuest === 'function') wp.applyQuestRewards = function () {
      force++; try { return oQuest.apply(this, arguments); } finally { force--; }
    };
    wp.__qokBag = true;
    return true;
  }

  // A save that lost a story item to the full bag: the boss is beaten (it will not fight again),
  // the gate it opens is still shut and the item is nowhere.  Checked once after each load.
  var repairPending = true, repairSay = [];
  function repairSave(p) {
    var st = p.state, f = st.storyFlags || {}, got = [];
    function owns(id, slot) { return p.hasItem(id) || (slot && st.equipment && st.equipment[slot] === id); }
    function give(id, n) { force++; try { if (p.addItem(id, n || 1)) got.push(id); } finally { force--; } }
    if (f['boss.sandGolem.defeated'] && !f['boss.lavaWyrm.defeated'] && !owns('flameCloak')) give('flameCloak');
    if (f['boss.stormHarpy.defeated'] && !f['canyon.windCleared'] && !owns('windbreakerStone')) give('windbreakerStone');
    var legend = { swordWraith: ['excalibur', 'weapon'], celestialGuardian: ['aegisOfDawn', 'armor'], stormSentinel: ['galeShield', 'shield'], frostMonarch: ['crownOfWisdom', 'helmet'] };
    Object.keys(legend).forEach(function (b) { if (f['boss.' + b + '.defeated'] && !owns(legend[b][0], legend[b][1])) give(legend[b][0]); });
    if (!f['boss.demonKing.defeated'] && !owns('crystalOfKnowledge')) {
      var shards = ['serpent', 'stormHarpy', 'dragon', 'sandGolem', 'flameTitan'].filter(function (b) { return f['boss.' + b + '.defeated']; }).length;
      var have = p.getItemCount('shadowCrystal');
      if (shards > have) give('shadowCrystal', shards - have);
    }
    return got;
  }
  function wrapLoads(gs) {
    if (gs.__qokBagLoads) return;
    ['loadGame', 'loadAutoSave', 'newGame'].forEach(function (k) {
      var o = gs[k];
      if (typeof o !== 'function') return;
      gs[k] = function () { var r = o.apply(this, arguments); repairPending = true; return r; };
    });
    gs.__qokBagLoads = true;
  }

  // ---------------------------------------------------------------- install
  var done = { player: false, world: false, battle: false, zone: false, steps: false };
  function tick() {
    try {
      var gs = GS();
      if (!gs) return;
      wrapLoads(gs);
      if (!done.player && gs.player) done.player = patchPlayer(gs.player);
      var w = scene('WorldMapScene'), b = scene('BattleScene');
      if (!done.world && w) done.world = patchWorld(w);
      if (!done.battle && b) {
        var bp = Object.getPrototypeOf(b);
        if (bp && typeof bp.init === 'function') {
          if (!bp.init.__qokBalance) {
            var oInit = bp.init;
            bp.init = function (data) {
              try {
                if (data && data.monster) {
                  var m = tuned(data.monster, GS().player.state.quizDifficulty);
                  if (m !== data.monster) data = Object.assign({}, data, { monster: m });
                }
              } catch (_) {}
              return oInit.call(this, data);
            };
            bp.init.__qokBalance = true;
          }
          done.battle = true;
        }
      }
      if (!done.steps && gs.encounterManager) {
        var ep = Object.getPrototypeOf(gs.encounterManager);
        if (ep && typeof ep.onStep === 'function') {
          if (!ep.onStep.__qokBalance) {
            var oStep = ep.onStep, oRoll = ep.rollEncounter;
            ep.onStep = function (zone) {
              try { var s = scene('WorldMapScene'); if (s && s.currentMapId) zone = zoneFor(s.currentMapId, zone); } catch (_) {}
              if (!fewer()) return oStep.call(this, zone);
              var rate = this.encounterRateMultiplier, m;
              this.encounterRateMultiplier = rate * FIGHTS.rate; walking = true;
              try { m = oStep.call(this, zone); } finally { this.encounterRateMultiplier = rate; walking = false; }
              return m ? worthMore(m) : m;
            };
            // Half the fights would make "defeat 5 crabs" twice the walk: while such a quest is open, a roll that misses
            // the wanted monster is rolled once more.
            if (typeof oRoll === 'function') ep.rollEncounter = function (table) {
              var m = oRoll.call(this, table), want = walking && m && wantedIn(table);
              return want && !want[m.id] ? oRoll.call(this, table) : m;
            };
            ep.onStep.__qokBalance = true;
          }
          done.steps = true;
        }
      }
      if (!done.zone && typeof gs.getOverworldZone === 'function') {
        var oZone = gs.getOverworldZone;
        gs.getOverworldZone = function (x, y) { return starterZone(x, y, oZone.apply(this, arguments)); };
        done.zone = true;
      }
      if (gs.player && gs.player.state && w && active('WorldMapScene') && !active('BattleScene')) {
        if (repairPending && done.player) { repairPending = false; repairSay = repairSay.concat(repairSave(gs.player)); }
        if (repairSay.length && !w.showingMessage && !w.dialogCallback && typeof w.showMessage === 'function') {
          var id = repairSay.shift(), d = DB()[id];
          if (d && d.nameKey) w.showMessage(Z('treasure.foundItem', { item: Z(d.nameKey) }));
        }
      }
    } catch (e) { api.lastError = String(e && e.message || e); }
  }
  var api = global.__QOK_BALANCE__ = { on: on, which: which, older: OLDER, dkHard: dkHard, table: BALANCE, tuned: tuned, timeOf: timeOf, fights: FIGHTS, fewer: fewer, zoneFor: zoneFor, starterZone: starterZone, canAdd: canAdd, isProtected: isProtected, cap: CAP, installed: done, lastError: null };
  function loop() {
    tick();
    global.setTimeout(loop, done.player && done.world && done.battle && done.zone && done.steps ? 500 : 50);
  }
  if (global.setTimeout) loop();
})(typeof window !== 'undefined' ? window : globalThis);
/*
 * CRITICAL-HIT CLASS (day 4, quiz bank v2).  Bank v2 questions take a child longer (model: 3.2 to 7.1 s a question, the old bank
 * 2.5 to 4.6 s), but the quiz timer and the keypad's 4.5 s critical-hit window were sized for the old bank.  Each plan row (kind of
 * question) of the new bank gets a class factor m = (its mean solve time by the effort model) / (the old bank's mean for that
 * grade), never under 1; the timer and the critical window are multiplied by it (ui-overhaul.js critMul() and timerMul()).
 * The table is generated: node scripts/auto/honest/mkcritclass.cjs (from effort-ref.json, which effortref.cjs measures).
 * The effort model is a judgement table, not stopwatch data: no number here was measured on a child.
 *
 * Day 4 B2 (review of the first version):
 *   - two clamps, both applied HERE whatever the table holds: mult() = the critical-hit window factor, within [1, 2];
 *     timerMult() = the quiz timer factor, within [1, 3].  A longer timer never punishes a child, so the timer may grow further
 *     than the window that hands out the 1.5x critical.  The speed bonus (1.2x for a right answer in the first half of the timer)
 *     and the sure defence (0.6x damage for a right answer in the first half) are shares of the timer in the bundle, so they grow
 *     with timerMult(): also the safe side (scripts/auto/checks/keypad.cjs k14 pins the seconds).
 *   - a factor can only lengthen: with the class on, no question at any grade has a shorter timer or window than with it off.
 * Switches: localStorage['qok-crit-class'] = '0' gives 1 everywhere (the fixed values of builds up to 99), and so does
 * qok-quiz2=0 (the old bank carries no row, so it is never scaled).  localStorage['qok-timer-cap'] = '2' puts the timer back
 * under the same cap as the window (the first version of 2026-11-27).
 */
(function installCritClass(global) {
  'use strict';
  var VERSION = '2026-11-27b', CRIT_CAP = 2, TIMER_CAP = 3;
  // ---- generated table: CLASS[grade][act - 1][row] = factor; NEG[grade] = the grade 6 look-ahead at negatives ----
  var CLASS = {
    '1': [[1,1,1.35,1],[1,1.2,2,1.35,1.2,1],[1.45,2.2,2.05,1.3,1.8],[1.55,1.45,2.65,1.85],[2.65,1.85,1.55,1.45,1.2,1,1.55]],
    '2': [[1.3,1.45,1.25,1.35,1.4],[1.75,1.95,1.25,1.35,1.3,1.45],[1,1.75,1.95,2.75],[1.2,1,2.25,2.75,1.6],[1.05,1.45,2.25,2.75,1.35,1.35,1.25,1.6]],
    '3': [[1,1,1.65,1.8,1.6,1.7],[1.05,1.35,1,2.15,1.7],[1.75,1.15,1.1,1.6,1.1,2.2],[1.85,2.6,1.25,1.75,1.25,1.25,1.45,2.1],[1.85,2,2.05,1.75,1.75,1.15,1.55,2.15,2.6]],
    '4': [[1.7,2.35,1.55,1.1,1.5,1.8],[1.65,1.55,1.1,2.2,1.35,1.7],[1.85,2.05,2.75,1.35,2.2],[2.1,2.85,1.95,1.85,2.7],[2.55,2,2.25,2.05,1.55,1.1,2,2.75]],
    '5': [[1,1.6,1.3,1.5,1.2],[1.2,1.85,1.2,1.2,1.4],[1,1.5,2.1,1.25,1.2,1.9],[1.25,1.3,2.1,1.65,1.5,2.05],[1.5,1.45,1.55,2.5,1.5,1.2,2.05]],
    '6': [[1.2,1,1.25],[1.4,1.5,1.1,1.1,1,1.25],[1,1.3,1.5,1.65,1.5],[1.5,1.35,1.5,1.3,1.6,1.5],[1.5,1.5,1.4,1.5,1.3,1.35,1.65,2.5]],
    k: [[1,1.1,1,1.2],[1.3,1.1,1,1],[1.15,1.45,1.1,1.15,1.55],[1.4,1.25,1.1,1.3,1.75],[1.45,1.5,1.95,1.1,1.3]]
  };   // @@CLASS@@
  var NEG = {6:1.55};     // @@NEG@@
  function on() { try { return global.localStorage.getItem('qok-crit-class') !== '0'; } catch (_) { return true; } }
  function timerCap() { try { return global.localStorage.getItem('qok-timer-cap') === '2' ? CRIT_CAP : TIMER_CAP; } catch (_) { return TIMER_CAP; } }
  // the table's factor for this question, as written (1 when the class is off, the bank is the old one or the row is unknown)
  function raw(q) {
    try {
      if (!on() || !q || !q.qz2 || typeof q.qz2.act !== 'number') return 1;
      var g = String(q.gradeLevel), r = q.qz2.row, t;
      if (r === -1) return NEG[g] || 1;
      t = CLASS[g] && CLASS[g][q.qz2.act - 1];
      return t && typeof r === 'number' && r >= 0 && t[r] > 0 ? t[r] : 1;
    } catch (_) { return 1; }
  }
  // the clamp does not trust the table: anything that is not a number from 1 up gives 1, anything over the cap gives the cap
  function clamp(v, cap) { return typeof v === 'number' && v >= 1 ? Math.min(cap, v) : 1; }
  function mult(q) { return clamp(raw(q), CRIT_CAP); }           // critical-hit window
  // 23 Dec 2026: and the grade's own factor (BALANCE.time, grades 5 and 6), outside the class cap.
  function gradeTime() { try { return on() && global.__QOK_BALANCE__.timeOf(global.__GAME_STATE__.quizManager.difficulty) || 1; } catch (_) { return 1; } }
  function timerMult(q) { return clamp(raw(q), timerCap()) * gradeTime(); }    // quiz timer (and with it the speed-bonus and sure-defence halves)
  global.__QOK_CRITCLASS__ = { on: on, mult: mult, timerMult: timerMult, raw: raw, table: CLASS, neg: NEG, version: VERSION, critCap: CRIT_CAP, timerCap: timerCap };
})(typeof window !== 'undefined' ? window : globalThis);
// ==== end QOK balance + bag (autoloop 2026-11-23) ====

/*
 * Escape Crystal (23 Dec 2026, build 105 play test).  The bundle remembers the door she came in by in memory only
 * (__dungeonEntryMap/X/Y on the game state).  Two bugs came from that:
 *   - it survived a change of adventure, so a second child's crystal landed at the first child's dungeon: every load and every
 *     new game now forgets it;
 *   - after a restart it is empty and the bundle falls back to its own connection table, which for the Act 1 dungeons still
 *     holds the OLD map (Misty Grotto: solid forest, she could never move again).  Act 1 doors now come from the world map's own
 *     landmark table; the other dungeons' fallback is already their real door.
 */
(function installEscapeCrystalDoor(global) {
  'use strict';
  var KEYS = ['__dungeonEntryMap', '__dungeonEntryX', '__dungeonEntryY'];
  function forget(gs) { KEYS.forEach(function (k) { delete gs[k]; }); }
  function wrapLoads(gs) {
    ['loadGame', 'loadAutoSave', 'newGame', 'newGamePlus'].forEach(function (k) {
      var o = gs[k]; if (typeof o !== 'function') return;
      gs[k] = function () { forget(gs); return o.apply(this, arguments); };
    });
    gs.__qokEscapeLoads = true;
  }
  function act1Door(mapId) {
    var wm = global.__ACT1_WORLD_MAP__, l = (wm && wm.landmarks) || [];
    for (var i = 0; i < l.length; i++) if (l[i].mapId === mapId) return l[i].exit;
    return null;
  }
  function patchMenu(ms) {
    var mp = Object.getPrototypeOf(ms), use = mp && mp.useItem;
    if (typeof use !== 'function') return false;
    mp.useItem = function () {
      try {
        var gs = global.__GAME_STATE__, door = act1Door(gs.player.state.position.mapId);
        if (door && (!gs.__dungeonEntryMap || gs.__dungeonEntryX === undefined || gs.__dungeonEntryY === undefined)) {
          gs.__dungeonEntryMap = 'overworld'; gs.__dungeonEntryX = door.x; gs.__dungeonEntryY = door.y;
        }
      } catch (_) {}
      return use.apply(this, arguments);
    };
    return true;
  }
  var menu = false;
  (function loop() {
    try {
      var gs = global.__GAME_STATE__; if (gs && !gs.__qokEscapeLoads) wrapLoads(gs);
      if (!menu) { var ms = global.__PHASER_GAME__.scene.getScene('MenuScene'); menu = !!ms && patchMenu(ms); }
      if (menu && gs) return;
    } catch (_) {}
    if (global.setTimeout) global.setTimeout(loop, 50);
  })();
})(typeof window !== 'undefined' ? window : globalThis);
