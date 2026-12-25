/* ============================================================
   Quest of Knowledge — "Storybook Quest" DOM UI controller.
   Renders the locked mockups as a full-screen DOM overlay driven
   by live game state; routes taps to the existing Phaser scene
   methods (which run the real logic). Keyboard is handled natively
   by the Phaser scenes, so this overlay is dual-input by polling
   scene state every frame and re-rendering when it changes.

   ADDITIVE: only shows while a recognized scene is active; the live
   game is untouched on any screen not yet implemented here.
   ============================================================ */
/* ============================================================
   SAVE SLOTS, AUTO SAVE AND DEFEAT  (owner-locked 2026-11-04)
   ------------------------------------------------------------
   Design page: https://claude.ai/artifact/F4XsasiKzd81SYHnW6MzBM. Owner picks:
     1. FIVE save slots per device, chosen on the title screen. Each slot keeps BOTH its newest
        auto save and its last manual save, and the player picks which one to load.
     2. Auto save at checkpoints only: arriving on any map or dungeon floor (towns in and out),
        right before every boss fight, after a boss win, after a level up or finished quest, when
        the app is backgrounded, and before returning to the title. Never during a battle.
     3. Manual save from the menu, and only inside a town.
     4. Dungeon crystals no longer save. They still heal and warp (their save calls become auto
        saves, so floor-warp flags still persist).
     5. Defeat: wake up in the last town visited with full HP, keep everything, lose half the gold.
     6. Boss defeat adds "Try the boss again": the fight restarts with HP and items EXACTLY as they
        were when it began (option 5B), no gold lost.

   HOW SLOTS WORK WITHOUT TOUCHING THE FROZEN BUNDLE. The bundle's save class reads and writes two
   fixed keys, `edu-rpg-save` and `edu-rpg-autosave`, through closure constants this layer cannot
   reach. So those two keys stay the bundle's WORKING COPY of the active slot:
     - Storage.prototype.setItem/removeItem are wrapped so every write to a working key is mirrored
       into `qok-slot-<n>-save` / `qok-slot-<n>-auto` for the active slot `qok-active-slot`.
     - Choosing a slot on the title copies that slot back into the working keys (mirroring is
       suspended while we do, so a swap can never leak into another slot).
     - Loading the AUTO save goes through the bundle's own Continue path: the auto record is laid
       into `edu-rpg-save` for the one synchronous loadGame() call and the manual record is put
       straight back afterwards.
   The existing single save migrates into slot 1 on first boot of this build (`qok-slots-v1`).
   ============================================================ */
/* TESTERS-ONLY "JUMP TO" MENU (Settings > "Testers: Jump to…", see TESTERS JUMP below). The public
   release flips the ONE line below to false: the row, the list and the fetch of
   acts-hifi/jump-points.json all disappear. localStorage['qok-testers'] = '1' turns it on anyway
   (cloud probes). */
window.__QOK_TESTERS__ = true;   // TESTERS-ONLY: set to false for the public App Store release
/* FIRST LAUNCH FOLLOWS THE DEVICE LANGUAGE (explorer Q01, lead's decision, day 4). The frozen bundle
   reads localStorage['edu-rpg-locale'] once, when its module is evaluated, and falls back to "ja";
   so a first launch on an English phone opened on the Japanese title. This file is a classic script
   in the body and the bundle is a deferred module, so this runs first: with NO stored language and
   NO save of any kind on the device, the key is written from navigator.language (Japanese when it
   starts with "ja", English otherwise) and the bundle then reads it as if the player had chosen.
   A stored choice is never touched, and a device that already holds a save but no language key
   (it has been playing on the bundle's default) keeps that default. The title's own language
   toggle is unchanged. localStorage['qok-first-lang'] = '0' gives the old behaviour. */
(function () {
  try {
    var ls = window.localStorage;
    if (!ls || ls.getItem('qok-first-lang') === '0' || ls.getItem('edu-rpg-locale') != null) return;
    for (var i = 0; i < ls.length; i++) { var k = ls.key(i) || ''; if (k === 'edu-rpg-save' || k === 'edu-rpg-autosave' || /^qok-slot-\d+-(save|auto)$/.test(k)) return; }
    var nav = window.navigator || {}, lang = String((nav.languages && nav.languages[0]) || nav.language || '').toLowerCase();
    ls.setItem('edu-rpg-locale', lang.indexOf('ja') === 0 ? 'ja' : 'en');
    window.__QOK_FIRST_LANG__ = lang;
  } catch (e) {}
})();
/* ONE SWITCH FOR THE DAY 4 LOOKS THAT HAD NONE (U2-2, day 4 review). localStorage['qok-d4-ui'] = '0'
   gives the look and behaviour of the tree before day 4 for: the floating numbers and their anchor,
   the four-button answer sizes, the command bar and the battle HUD sizes, the fall without rotation,
   the Guard label under qok-keypad=0, the field quest banner as a DOM toast, the grade row as
   information, the joystick word buttons, the quit dialog colours, Create Your Hero, the price pills,
   the field tab bar font, the 48 px targets (the town pill keeps its own qok-town-pill48), the Volume
   icon and dimming, the "Lv 50" chip and the new-gear dots. It is read ONCE, here, before the first
   paint: the class `qok-d4off` on <html> gates the CSS (rules that start with
   `:where(html:not(.qok-d4off))` in ui-overhaul.css) and window.__QOK_D4_UI__ gates the JS branches
   (d4On()), so the two cannot disagree; a change takes effect on the next launch. The ten day 4
   switches that already existed are untouched and work with it on or off. */
window.__QOK_D4_UI__ = true;
(function () {
  try { if (window.localStorage.getItem('qok-d4-ui') === '0') { window.__QOK_D4_UI__ = false; document.documentElement.classList.add('qok-d4off'); } } catch (e) {}
})();
(function () {
  'use strict';
  var CANON_SAVE = 'edu-rpg-save', CANON_AUTO = 'edu-rpg-autosave';
  var ACTIVE = 'qok-active-slot', MARK = 'qok-slots-v1', SLOTS = 5;
  // Every map whose bundle type is "town" (Xt[*].type), plus Cinderwatch, which the Acts 2-5 world
  // build turns into a real town. A map not listed here is not a town for saving or for waking up.
  var TOWNS = { greenhollow: 1, millbrook: 1, portSapphire: 1, ironkeep: 1, frostwatch: 1,
    hauntedVillage: 1, oasisHaven: 1, ruinsCamp: 1, embersRest: 1, lastBastion: 1, havensEdge: 1,
    stormreachVillage: 1, frostfallVillage: 1, sunkenTempleVillage: 1, twilightVillage: 1, cinderwatch: 1 };

  var LS = null;
  try { LS = window.localStorage; } catch (e) {}
  if (!LS) return;
  var proto = Object.getPrototypeOf(LS);
  var rawSet = proto.setItem, rawGet = proto.getItem, rawRemove = proto.removeItem;
  function get(k) { try { return rawGet.call(LS, k); } catch (e) { return null; } }
  function set(k, v) { try { rawSet.call(LS, k, v); return true; } catch (e) { return false; } }
  function del(k) { try { rawRemove.call(LS, k); } catch (e) {} }
  function slotKey(n, kind) { return 'qok-slot-' + n + '-' + kind; }   // kind: save | auto | town
  function activeSlot() { var n = parseInt(get(ACTIVE), 10); return n >= 1 && n <= SLOTS ? n : 0; }
  var suspend = 0;

  proto.setItem = function (k, v) {
    var r = rawSet.apply(this, arguments);
    if (this === LS && !suspend && (k === CANON_SAVE || k === CANON_AUTO)) {
      var n = activeSlot();
      if (n) set(slotKey(n, k === CANON_SAVE ? 'save' : 'auto'), String(v));
    }
    return r;
  };
  proto.removeItem = function (k) {
    var r = rawRemove.apply(this, arguments);
    if (this === LS && !suspend && (k === CANON_SAVE || k === CANON_AUTO)) {
      var n = activeSlot();
      if (n) del(slotKey(n, k === CANON_SAVE ? 'save' : 'auto'));
    }
    return r;
  };

  // ---- one-time migration of the pre-slot save into slot 1 ----
  if (!get(MARK)) {
    var s0 = get(CANON_SAVE), a0 = get(CANON_AUTO);
    if (s0 || a0) {
      if (s0) set(slotKey(1, 'save'), s0);
      if (a0) set(slotKey(1, 'auto'), a0);
      set(ACTIVE, '1');
    }
    set(MARK, '1');
  }

  function parse(raw) { if (!raw) return null; try { var d = JSON.parse(raw); return d && d.player ? d : null; } catch (e) { return null; } }
  function swapWorking(saveRaw, autoRaw) {
    suspend++;
    try {
      if (saveRaw) set(CANON_SAVE, saveRaw); else del(CANON_SAVE);
      if (autoRaw) set(CANON_AUTO, autoRaw); else del(CANON_AUTO);
    } finally { suspend--; }
  }
  function activate(n) {
    set(ACTIVE, String(n));
    swapWorking(get(slotKey(n, 'save')), get(slotKey(n, 'auto')));
  }
  function slotInfo(n) {
    var s = parse(get(slotKey(n, 'save'))), a = parse(get(slotKey(n, 'auto')));
    var newest = s && a ? ((a.timestamp || 0) >= (s.timestamp || 0) ? a : s) : (s || a);
    var c = null; try { c = JSON.parse(get(slotKey(n, 'clear')) || 'null'); } catch (e) { c = null; }
    return { n: n, save: s, auto: a, newest: newest, empty: !s && !a, clear: (c && c.ng) ? c : null };
  }
  function deleteSlot(n) {
    ['save', 'auto', 'town', 'clear'].forEach(function (k) { del(slotKey(n, k)); });
    if (activeSlot() === n) { del(ACTIVE); swapWorking(null, null); del('edu-rpg-resume'); }   // the crash net's copy (index.html SNAP) is this adventure too: Delete means gone
  }

  // ---- game bridges ----
  function G() { return window.__PHASER_GAME__; }
  function GS() { return window.__GAME_STATE__; }
  function Z(k, p) { var q = window.__QOK; return q && q.Z ? q.Z(k, p) : k; }
  function isJa() { var q = window.__QOK; try { return !!(q && q.loc && q.loc() === 'ja'); } catch (e) { return false; } }
  function kanaLegacy() { try { return window.localStorage.getItem('qok-kana-mode') === '1'; } catch (e) { return false; } }
  function kanji() { if (isJa() && !kanaLegacy()) return true; var t = GS(); if (t && t.player && t.player.state) return !!t.player.state.kanjiMode; var h = window.__QOK_KANJI_HINT__; try { return !!(h && h()); } catch (e) { return false; } }   // no player yet: the title's slot hint (census m7)
  // Kana by default (house style for ages 6-8); the kanji spelling when the player chose kanji mode.
  function J(kana, kj) { return kanji() ? kj : kana; }
  function T3(en, kana, kj) { return isJa() ? (kanji() && kj ? kj : kana) : en; }
  function act(k) { var g = G(); try { return !!(g && g.scene && g.scene.isActive(k)); } catch (e) { return false; } }
  function scene(k) { var g = G(); try { return g && g.scene && g.scene.getScene(k); } catch (e) { return null; } }
  function alive() { var t = GS(); return !!(t && t.player && t.player.state && t.player.state.hp > 0); }
  function coverActive() { var c = window.__QOK_COVER__; try { return !c || !c.phase || c.phase() === 'active'; } catch (e) { return true; } }
  function curMapId() {
    var wm = scene('WorldMapScene'), t = GS();
    return (wm && wm.currentMapId) || (t && t.player && t.player.state && t.player.state.position && t.player.state.position.mapId) || '';
  }
  function inTown() { return !!TOWNS[curMapId()]; }
  // Acts 2-5 hosted towns (acts-runtime.js): Cinderwatch runs on engine map embersRest, and only the
  // record's story flags say which town it was. `flags` is the record's own storyFlags.
  function hosted() { var h = window.__QOK_ACTS_HOSTED__; return h && typeof h.name === 'function' ? h : null; }
  function placeName(pos, flags) {
    if (!pos || !pos.mapId) return '';
    var h = hosted(), n = null;
    if (h) { try { n = h.name(pos.mapId, flags || null); } catch (e) { n = null; } }
    if (!n) n = Z('map.' + pos.mapId);
    if (!n || n.charAt(0) === '[') n = pos.mapId;
    if (!TOWNS[pos.mapId] && pos.mapId !== 'overworld' && pos.floor && pos.floor > 1) n += ' ' + (/^(stormNest|stormreachSpire|demonCastle)$/.test(pos.mapId) ? '' : 'B') + pos.floor + 'F';   // towers count up, as the HUD does
    return n;
  }
  function clone(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; } }
  function record() {
    // The same shape the bundle's own save writes (version 4), built from the live state.
    var t = GS(); if (!t || !t.player) return null;
    try { if (window.__QOK_AUTOMAP__) window.__QOK_AUTOMAP__.flush(); } catch (e) {}   // explored map into player.state first (AUTOMAP)
    var pt = (t.playtime || 0) + (Date.now() - (t.startTime || Date.now())) / 1000;
    var qs = null; try { qs = t.quizManager && t.quizManager.getStats ? t.quizManager.getStats() : null; } catch (e) {}
    return { version: 4, timestamp: Date.now(), player: clone(t.player.state), playtime: pt, quizStats: clone(qs) };
  }

  // ---- "Saved" indicator ----
  var badge = null, badgeT = 0;
  function flashSaved() {
    try {
      if (!badge) {
        badge = document.createElement('div');
        badge.id = 'qok-saved-badge';
        // Below the compass (68px dial at top+7, right 10), never on it or on the HP bar (census m18).
        badge.style.cssText = 'position:fixed;z-index:80;pointer-events:none;top:calc(env(safe-area-inset-top,0px) + 84px);' +
          'right:calc(env(safe-area-inset-right,0px) + 12px);padding:4px 11px 4px 9px;border-radius:14px;' +
          'background:rgba(21,22,28,.82);color:#e8e2d4;font:700 12px "Zen Maru Gothic",system-ui,sans-serif;' +
          'border:1px solid rgba(201,169,97,.40);opacity:0;transition:opacity .25s;';
        document.body.appendChild(badge);
      }
      badge.innerHTML = '<span style="color:#6f9e7e">●</span> ' + T3('Saved', 'セーブ', 'セーブ');
      badge.style.opacity = '1';
      clearTimeout(badgeT);
      badgeT = setTimeout(function () { if (badge) badge.style.opacity = '0'; }, 1800);
    } catch (e) {}
  }

  // ---- auto save ----
  function autoSaveNow(force) {
    var t = GS(), wm = scene('WorldMapScene');
    if (!t || !t.player || !alive() || !wm || !wm.hero) return false;
    if (act('BattleScene') || act('GameOverScene') || act('TitleScene')) return false;
    if (!force && (!act('WorldMapScene') || !coverActive())) return false;
    try { if (wm.updatePosition) wm.updatePosition(); } catch (e) {}
    try { t.autoSave(); } catch (e) { return false; }
    var pos = t.player.state.position;
    if (pos && TOWNS[pos.mapId] && activeSlot() && townArrival) {
      var hv = null, h = hosted(); try { hv = h && h.of(pos.mapId, t.player.state.storyFlags); } catch (e) { hv = null; }
      var tr = { mapId: pos.mapId, x: pos.x, y: pos.y }; if (hv) tr.hosted = hv;
      set(slotKey(activeSlot(), 'town'), JSON.stringify(tr));
    }
    if (!force) flashSaved();
    return true;
  }
  var townArrival = false;

  // ---- watcher: map/floor arrival, level, quests, battle edges ----
  var lastKey = null, pendingAt = 0, pendingReason = null, lastLevel = -1, lastQuests = -1, wasBattle = false;
  var bossFight = null;      // set by the startBattle hook; survives into GameOverScene for the retry
  function watch() {
    var t = GS(), wm = scene('WorldMapScene');
    hookScene(wm); hookState(t);
    var battle = act('BattleScene');
    if (wasBattle && !battle) {
      if (alive() && !act('GameOverScene')) {
        if (bossFight) { pendingReason = 'boss-won'; pendingAt = Date.now() + 900; }
        bossFight = null;
      }
    }
    wasBattle = battle;
    if (!t || !t.player || !t.player.state || !wm || !act('WorldMapScene')) return;
    var st = t.player.state;
    var key = wm.currentMapId + '|' + (wm.currentFloor || 1);
    if (key !== lastKey) {
      lastKey = key; pendingReason = 'map'; pendingAt = Date.now() + 900;
      townArrival = !!TOWNS[wm.currentMapId];
    }
    var q = (st.completedQuests || []).length;
    if (lastLevel >= 0 && (st.level > lastLevel || q > lastQuests) && !pendingReason) { pendingReason = 'progress'; pendingAt = Date.now() + 600; }
    lastLevel = st.level; lastQuests = q;
    if (pendingReason && Date.now() >= pendingAt && coverActive()) {
      var cam = wm.cameras && wm.cameras.main;
      var fading = !!(cam && ((cam.fadeEffect && cam.fadeEffect.isRunning)));
      if (!fading) {
        var isArrival = pendingReason === 'map';
        if (!isArrival) townArrival = false;
        if (autoSaveNow(false)) pendingReason = null;
        townArrival = false;
      }
    }
  }
  function resetWatch() { lastKey = null; pendingReason = null; lastLevel = -1; lastQuests = -1; }

  // GameState hooks: saveGame outside a town becomes an auto save (crystals and any other in-dungeon
  // save point), so the manual record only ever holds a town.
  function hookState(t) {
    if (!t || t.__qokSlots) return;
    if (typeof t.saveGame !== 'function') return;
    var origSave = t.saveGame;
    t.saveGame = function () {
      if (inTown()) return origSave.apply(t, arguments);
      return t.autoSave();
    };
    t.__qokSlots = true;
  }

  // WorldMapScene hooks: capture every boss fight's starting record, and reword crystal messages.
  var CRYSTAL_KEYS = ['dungeon.crystalSave', 'dungeon.crystalSaveEntrance', 'npc.savePoint'];
  function crystalText() {
    return T3('The crystal restores your strength! HP fully restored!',
      'クリスタルの ちからで HPが かんぜんに かいふくした！',
      'クリスタルの 力で HPが 完全に 回復した！');
  }
  function rewordCrystal(txt) {
    if (inTown() || typeof txt !== 'string') return txt;
    for (var i = 0; i < CRYSTAL_KEYS.length; i++) if (txt === Z(CRYSTAL_KEYS[i])) return crystalText();
    return txt;
  }
  function hookScene(wm) {
    if (!wm || wm.__qokSlots) return;
    if (typeof wm.startBattle !== 'function' || typeof wm.showMessage !== 'function') return;
    var origStart = wm.startBattle;
    wm.startBattle = function (monster, isBoss) {
      try {
        if (alive() && monster && (isBoss || monster.aiPattern === 'boss')) {
          try { if (wm.updatePosition) wm.updatePosition(); } catch (e) {}
          bossFight = { monster: monster, bossId: wm.pendingBossId, zone: wm.currentEncounterZone, record: record() };
          try { GS().autoSave(); flashSaved(); } catch (e) {}       // "right before a boss fight"
        }
      } catch (e) {}
      return origStart.apply(this, arguments);
    };
    var origMsg = wm.showMessage;
    wm.showMessage = function (txt) {
      var args = Array.prototype.slice.call(arguments);
      try { args[0] = rewordCrystal(txt); } catch (e) {}
      return origMsg.apply(this, args);
    };
    if (typeof wm.showMidFloorCrystalMenu === 'function') {
      var origMid = wm.showMidFloorCrystalMenu;
      wm.showMidFloorCrystalMenu = function () {
        var r = origMid.apply(this, arguments);
        try {
          var old = Z('dungeon.crystalSave');
          (wm.children && wm.children.list || []).forEach(function (o) { if (o && o.type === 'Text' && o.text === old) o.setText(crystalText()); });
        } catch (e) {}
        return r;
      };
    }
    wm.__qokSlots = true;
  }

  // ---- defeat ----
  function lastTown() {
    var n = activeSlot(), t = parse(null);
    try { t = JSON.parse(get(slotKey(n, 'town')) || 'null'); } catch (e) { t = null; }
    if (t && TOWNS[t.mapId]) return t;
    var recs = [parse(get(CANON_AUTO)), parse(get(CANON_SAVE))];
    for (var i = 0; i < recs.length; i++) {
      var p = recs[i] && recs[i].player && recs[i].player.position;
      if (p && TOWNS[p.mapId]) {
        var h = hosted(), hv = null; try { hv = h && h.of(p.mapId, recs[i].player.storyFlags); } catch (e) { hv = null; }
        return hv ? { mapId: p.mapId, x: p.x, y: p.y, hosted: hv } : { mapId: p.mapId, x: p.x, y: p.y };
      }
    }
    return null;
  }
  function townFlags(town) {
    var f = {}; if (town && town.hosted) f['acts.town.' + town.hosted] = true; return f;
  }
  // NO TOWN ON RECORD (explorer D04, day 4): a save migrated from before the slots, lost in a dungeon
  // before its first town arrival under this build (or a tester jump), had nothing for lastTown() to
  // find, and the fallback below reloaded the dungeon auto save: no half-gold loss, HP from the
  // record. The locked rule has no such exception, so the first town stands in: Greenhollow, at its
  // arrival cell by the gate (startCell of act1-hifi/town/greenhollow-town.json).
  var FIRST_TOWN = { mapId: 'greenhollow', x: 32.19, y: 55.5 };
  function defeatTownRecord() { return lastTown() || (TOWNS[FIRST_TOWN.mapId] ? { mapId: FIRST_TOWN.mapId, x: FIRST_TOWN.x, y: FIRST_TOWN.y } : null); }
  function defeatInfo() {
    var t = GS(), st = t && t.player && t.player.state;
    var town = defeatTownRecord();
    return {
      boss: !!(bossFight && bossFight.record),
      town: town, townName: town ? placeName(town, townFlags(town)) : '',
      goldLost: st ? Math.floor((st.gold || 0) / 2) : 0
    };
  }
  function beginLoad(why) { try { if (window.__QOK_COVER__ && window.__QOK_COVER__.beginWorldLoad) window.__QOK_COVER__.beginWorldLoad(why); } catch (e) {} }
  /* ONE DEFEAT PAYS ONCE (U2-9, day 4 review). returnToTown() halves the gold and then only QUEUES the
     scene change, so a second call in the same defeat (a double tap, or a tap that lands after the
     scene has been left but before the screen is repainted) halved it again and restarted the world.
     Two guards: the scene must still be the live defeat screen (not shut down, asleep or never started),
     and one call per run of it: the mark is cleared when that run shuts down, and it also expires by
     itself after RETURN_GUARD_MS so a lost event can never lock the button. */
  var returnMark = 0, RETURN_GUARD_MS = 5000;
  function returnToTown() {
    var go = scene('GameOverScene'), t = GS();
    if (!go || !t || !t.player) return false;
    var status = 5; try { status = go.sys.settings.status; } catch (e0) { status = 5; }
    if (typeof status === 'number' && (status < 2 || status > 6)) return false;   // Phaser: 2 START .. 6 PAUSED are the live states
    var now = Date.now();
    if (returnMark && now - returnMark < RETURN_GUARD_MS) return false;
    returnMark = now;
    try { go.events.once('shutdown', function () { returnMark = 0; }); } catch (e1) {}
    var town = defeatTownRecord(), st = t.player.state;
    try { go.input.keyboard && go.input.keyboard.removeAllListeners(); } catch (e) {}
    if (!town) {
      // Unreachable now that defeatTownRecord() falls back to the first town; kept as the last
      // resort it always was: the newest record of this slot, which is what the old "Try Again" did.
      beginLoad('gameover-fallback');
      var ok = false; try { ok = t.loadAutoSave() || t.loadGame(); } catch (e) {}
      go.scene.start(ok ? 'WorldMapScene' : 'TitleScene');
      return true;
    }
    st.gold = (st.gold || 0) - Math.floor((st.gold || 0) / 2);
    try { t.player.fullHeal(); } catch (e) { st.hp = st.maxHp; }
    st.poisonedUntil = 0;
    st.position = { mapId: town.mapId, x: town.x, y: town.y, floor: 1 };
    var hh = hosted(); if (hh && hh.enter) { try { hh.enter(town.hosted || null, st); } catch (e) {} }
    bossFight = null; resetWatch();
    beginLoad('gameover-town');
    go.scene.start('WorldMapScene');
    return true;
  }
  function retryBoss() {
    var go = scene('GameOverScene'), t = GS(), bf = bossFight;
    if (!go || !t || !bf || !bf.record) return false;
    if (returnMark && Date.now() - returnMark < RETURN_GUARD_MS) return false;   // this defeat was already answered (town or retry)
    try { go.input.keyboard && go.input.keyboard.removeAllListeners(); } catch (e) {}
    // Load the fight's starting record through the bundle's own loader, via the auto key, then put
    // the real auto save back. Nothing is written to the slot.
    var ok = false, prev = get(CANON_AUTO);
    suspend++;
    try {
      set(CANON_AUTO, JSON.stringify(bf.record));
      ok = !!t.loadAutoSave();
    } catch (e) { ok = false; }
    finally { if (prev == null) del(CANON_AUTO); else set(CANON_AUTO, prev); suspend--; }
    if (!ok) return false;
    returnMark = Date.now(); try { go.events.once('shutdown', function () { returnMark = 0; }); } catch (e2) {}   // one answer per defeat: "boss again" then "Return to town" in one frame must not also halve the gold
    resetWatch();
    beginLoad('gameover-boss-retry');
    go.scene.start('WorldMapScene');
    var mapId = bf.record.player.position && bf.record.player.position.mapId, t0 = Date.now(), readyAt = 0;
    (function waitThenFight() {
      var wm = scene('WorldMapScene');
      if (Date.now() - t0 > 20000) return;
      if (wm && act('WorldMapScene') && wm.hero && wm.currentMapId === mapId && coverActive()) {
        if (!readyAt) readyAt = Date.now() + 500;
        if (Date.now() >= readyAt) {
          try {
            wm.pendingBossId = bf.bossId; wm.currentEncounterZone = bf.zone;
            wm.startBattle(bf.monster, true);
          } catch (e) {}
          return;
        }
      }
      setTimeout(waitThenFight, 100);
    })();
    return true;
  }
  function toTitle() {
    var go = scene('GameOverScene'); if (!go) return false;
    try { go.input.keyboard && go.input.keyboard.removeAllListeners(); } catch (e) {}
    bossFight = null;
    go.scene.start('TitleScene');
    return true;
  }

  // ---- manual save (menu, towns only) ----
  function manualSave() {
    var t = GS(), wm = scene('WorldMapScene');
    if (!t || !alive() || !inTown()) return false;
    try { if (wm && wm.updatePosition) wm.updatePosition(); } catch (e) {}
    try { t.saveGame(); } catch (e) { return false; }
    return true;
  }

  // ---- title-screen actions ----
  function titleScene() { return scene('TitleScene'); }
  function rebuildTitleMenu(ts) {
    try { ts.mode = 'title'; if (typeof ts.draw === 'function') ts.draw(); else if (typeof ts.drawTitleScreen === 'function') ts.drawTitleScreen(); } catch (e) {}
  }
  function pickTitleAction(ts, action) {
    var items = ts.menuItems || [];
    var idx = items.findIndex(function (m) { return m.getData && m.getData('action') === action; });
    if (idx < 0) return false;
    ts.selectedIndex = idx;
    try { if (ts.updateSelection) ts.updateSelection(); } catch (e) {}
    ts.confirm();
    return true;
  }
  function continueSlot(n, kind) {
    var ts = titleScene(); if (!ts) return false;
    var info = slotInfo(n);
    var useRaw = kind === 'auto' ? get(slotKey(n, 'auto')) : get(slotKey(n, 'save'));
    if (!useRaw) return false;
    activate(n);
    resetWatch(); bossFight = null;
    // Lay the chosen record into the key Continue reads, run the bundle's Continue, restore.
    suspend++;
    try { set(CANON_SAVE, useRaw); } finally { suspend--; }
    rebuildTitleMenu(ts);
    beginLoad('title-continue');
    var ok = false;
    try { ok = pickTitleAction(ts, 'continue'); }
    finally { swapWorking(get(slotKey(n, 'save')), get(slotKey(n, 'auto'))); }
    return ok;
  }
  function newInSlot(n) {
    var ts = titleScene(); if (!ts) return false;
    if (!slotInfo(n).empty) return false;     // the UI only offers New on an empty slot
    set(ACTIVE, String(n));
    swapWorking(null, null);
    del(slotKey(n, 'town'));
    resetWatch(); bossFight = null;
    rebuildTitleMenu(ts);
    return pickTitleAction(ts, 'new');
  }
  // TESTERS JUMP: Continue into a prepared record (Settings > "Testers: Jump to…"). No slot is
  // active afterwards, so the jump's own auto saves stay in the two working keys and never reach
  // slots 1-5; choosing a slot on the title swaps that slot back in, as it always does.
  function testerContinue(raw) {
    var ts = titleScene(); if (!ts || !parse(raw)) return false;
    del(ACTIVE);
    resetWatch(); bossFight = null;
    swapWorking(raw, null);
    rebuildTitleMenu(ts);
    beginLoad('tester-jump');
    return pickTitleAction(ts, 'continue');
  }

  // ---- New Game+ ----
  // The bundle keeps what New Game+ carries over (items, gear, gold, name, look) only in memory,
  // and only if the player picks it on the ending screen. recordClear() stores the same data on the
  // slot when the ending is reached, so a cleared slot can start New Game+ later from the title.
  function recordClear() {
    var t = GS(), n = activeSlot(), st = t && t.player && t.player.state;
    if (!st || !n) return false;
    var prev = slotInfo(n).clear;
    return set(slotKey(n, 'clear'), JSON.stringify({ t: Date.now(), count: ((prev && prev.count) || 0) + 1, ng: {
      inventory: (st.inventory || []).map(function (x) { return { itemId: x.itemId, quantity: x.quantity }; }),
      equipment: clone(st.equipment) || {}, gold: st.gold || 0, heroName: st.name, heroColor: st.heroColor, grade: st.quizDifficulty } }));
  }
  // New Game+ starts the grade wheel on the grade she cleared the game with, not on 1st Grade.
  function ngGrade(g) {
    var ts = titleScene(), i = ts && ts.difficultyOptions ? ts.difficultyOptions.indexOf(String(g)) : -1;
    if (i >= 0) ts.difficultyIndex = i;
  }
  function ngPlusSlot(n) {
    var ts = titleScene(), t = GS(), info = slotInfo(n);
    if (!ts || !t || !info.clear) return false;
    activate(n);
    resetWatch(); bossFight = null;
    t.ngPlusData = clone(info.clear.ng);
    ngGrade(info.clear.ng.grade);
    try { if (ts.removeNameInput) ts.removeNameInput(); } catch (e) {}
    ts.scene.start('TitleScene', { ngPlus: true });
    return true;
  }

  // ---- install ----
  function tick() { try { watch(); } catch (e) {} }
  setInterval(tick, 250);
  function onHide() { if (document.hidden || document.visibilityState === 'hidden') { try { autoSaveNow(true); } catch (e) {} } }
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', function () { try { autoSaveNow(true); } catch (e) {} });

  window.__QOK_SAVES__ = {
    SLOTS: SLOTS, TOWNS: TOWNS,
    slots: function () { var a = []; for (var i = 1; i <= SLOTS; i++) a.push(slotInfo(i)); return a; },
    slotInfo: slotInfo, activeSlot: activeSlot, deleteSlot: deleteSlot,
    continueSlot: continueSlot, newInSlot: newInSlot, recordClear: recordClear, ngPlusSlot: ngPlusSlot, ngGrade: ngGrade, testerContinue: testerContinue,
    placeName: placeName, inTown: inTown, manualSave: manualSave,
    autoSaveNow: autoSaveNow, flashSaved: flashSaved,
    defeatInfo: defeatInfo, returnToTown: returnToTown, retryBoss: retryBoss, toTitle: toTitle,
    crystalText: crystalText,
    _debug: function () { return { active: activeSlot(), bossFight: !!bossFight, lastKey: lastKey, pending: pendingReason }; }
  };
})();

(function () {
  'use strict';

  // ---- bridges (never throw) ----
  function G()   { return window.__PHASER_GAME__; }
  function QOK() { return window.__QOK; }
  function GS()  { return window.__GAME_STATE__; }
  function Z(k, p) { var q = QOK(); return (q && q.Z) ? q.Z(k, p) : k; }
  function find(id) { var q = QOK(); return (q && q.find) ? q.find(id) : null; }
  function pstate() { var s = GS(); return (s && s.player && s.player.state) ? s.player.state : null; }
  function player()  { var s = GS(); return (s && s.player) ? s.player : null; }
  // true global locale (vi()) — matches what Z() renders; falls back to player state.
  function locale() { var q = QOK(); if (q && q.loc) { try { return q.loc(); } catch (e) {} } var s = pstate(); return (s && s.locale) || 'en'; }
  function isJa()   { return locale() === 'ja'; }
  function kanji() { if (isJa() && !kanaLegacy()) return true; var s = pstate(); return s ? !!s.kanjiMode : titleKanji(); }
  /* KANJI MODE ON THE TITLE, BEFORE ANY GAME IS LOADED (census m7, 2026-11-23). On a cold launch
     there is no player yet, so kanji() read false and a kanji-mode player's slot screens came up in
     kana (さいごの セーブ, きょう, つよくてニューゲーム). Kanji mode lives in each save, so the slot
     screens follow the save they show: the opened slot, else the active slot. Title mode only (the
     create screen keeps its own toggle, which drives the bundle's flag). Cached briefly because the
     title re-renders every frame and this parses a save. */
  var _tkAt = 0, _tkKey = '', _tkVal = false;
  function titleKanji() {
    var ts = getScene('TitleScene'), SV = window.__QOK_SAVES__;
    if (!SV || !ts || !sceneActive('TitleScene') || ts.mode !== 'title') return false;
    var n = (titleView === 'slot' || titleView === 'del') && titleSlotN ? titleSlotN : SV.activeSlot();
    var key = titleView + '|' + n, now = Date.now();
    if (key === _tkKey && now - _tkAt < 400) return _tkVal;
    var v = false;
    try { var info = n ? SV.slotInfo(n) : null; v = !!(info && info.newest && info.newest.player && info.newest.player.kanjiMode); } catch (e) { v = false; }
    _tkKey = key; _tkAt = now; _tkVal = v; return v;
  }
  window.__QOK_KANJI_HINT__ = function () { return (isJa() && !kanaLegacy()) || titleKanji(); };   // the save-slot helpers at the top of this file read it too
  /* ---- JAPANESE IS ALWAYS KANJI; FURIGANA IS THE CHOICE (owner 2026-12-10: "lets have a choice where players can
     choose to have furigana or not and remove the hiragana only option") ----
     The old もじ row (かんたん = kana only / 難しい = kanji) is gone: Japanese text is the kanji text, always, and the row
     is now ふりがな on/off (on by default, kept per save as player.state.furigana; the last choice made is the default
     for a new game). ensureKanji() keeps the bundle's own kanji flag and the save's kanjiMode on in Japanese, so an
     old kana save opens in kanji with furigana. Legacy: localStorage qok-kana-mode=1 brings the kana option back
     (the harness's ja-kana runs use it; players have no way to set it). */
  function kanaLegacy() { try { return window.localStorage.getItem('qok-kana-mode') === '1'; } catch (e) { return false; } }
  function furiPref() {
    var s = pstate(); if (s && typeof s.furigana === 'boolean') return s.furigana;
    try { return window.localStorage.getItem('qok-furi-default') !== '0'; } catch (e) { return true; }
  }
  function setFuri(v) {
    var s = pstate(); if (s) s.furigana = !!v;
    try { window.localStorage.setItem('qok-furi-default', v ? '1' : '0'); } catch (e) {}
    lastSig = null;
  }
  window.__QOK_FURI_PREF__ = furiPref;
  var _menuToggle = null;
  function ensureKanji() {
    var ms = getScene('MenuScene'), proto = ms && Object.getPrototypeOf(ms);
    // the bundle's settings step for the kanji row becomes the furigana switch (keyboard Enter and taps alike)
    if (proto && proto.handleSettingToggle && !proto.__qokFuri) {
      _menuToggle = proto.handleSettingToggle; proto.__qokFuri = true;
      proto.handleSettingToggle = function () {
        if (privacyOn(this)) { privacyAt = null; lastSig = null; return; }   // Enter closes the policy; it must not step the row hidden behind it
        if (this.settingsList && this.settingsList[this.listIndex] === 'kanji' && !kanaLegacy()) { setFuri(!furiPref()); try { this.drawMenu(); } catch (e) {} return; }
        return _menuToggle.apply(this, arguments);
      };
    }
    if (!isJa() || kanaLegacy()) return;
    var s = pstate(); if (s && !s.kanjiMode) s.kanjiMode = true;
    var Q = window.__QOK;
    if (_menuToggle && Q && Q.Z && Q.Z('menu.settings') === 'せってい') {
      // the bundle's kanji flag is off (every launch starts it off): its own kanji step turns it on; with no hero yet
      // that step stops after the flag, on the missing player, which is all that is wanted here
      try { _menuToggle.call({ settingsList: ['kanji'], listIndex: 0, drawMenu: function () {} }, 1); } catch (e) {}
      lastSig = null;
    }
  }
  function J(kana, kj) { return kanji() ? kj : kana; }
  function T3(en, kana, kj) { return isJa() ? (kanji() && kj ? kj : kana) : en; }

  function sceneActive(key) { var g = G(); try { return !!(g && g.scene && g.scene.isActive(key)); } catch (e) { return false; } }
  function getScene(key)    { var g = G(); try { return g && g.scene && g.scene.getScene(key); } catch (e) { return null; } }

  // ---- icon defs (injected once) ----
  var DEFS =
    '<svg id="qok-defs" width="0" height="0" style="position:absolute" aria-hidden="true">' +
    '<symbol id="qok-sword" viewBox="0 0 24 24"><g fill="currentColor" transform="rotate(42 12 12)">' +
      '<path d="M12 0.6 13.5 4.6 13.5 13.4 10.5 13.4 10.5 4.6Z"/><rect x="6.9" y="13.1" width="10.2" height="2.7" rx="1.2"/>' +
      '<rect x="10.85" y="15.8" width="2.3" height="5" rx="0.7"/><circle cx="12" cy="21.7" r="2"/></g></symbol>' +
    '<symbol id="qok-run" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M15.4 8.4 11.7 12.7"/><path d="M15.6 9 19.7 10.7"/><path d="M13.7 9.1 10 7.5"/><path d="M11.7 12.7 15.7 14.5 14.2 19"/><path d="M11.7 12.7 8 13.9 5.3 17.8"/></g>' +
      '<circle cx="17" cy="4.5" r="2.3" fill="currentColor"/><g fill="currentColor"><rect x="1.2" y="4.4" width="4.8" height="1.8" rx="0.9" opacity="0.9"/><rect x="0.6" y="8.1" width="5.8" height="1.8" rx="0.9" opacity="0.72"/><rect x="2" y="11.8" width="4.4" height="1.8" rx="0.9" opacity="0.55"/></g></symbol>' +
    '<symbol id="qok-potion" viewBox="0 0 24 24"><path fill="currentColor" d="M9 2h6v2l-1 1v3.2l3.6 6.3A3 3 0 0114 19H10a3 3 0 01-3.6-4.5L10 8.2V5L9 4z"/><rect x="8" y="14" width="8" height="4" fill="#ffffff55"/></symbol>' +
    '<symbol id="qok-shield" viewBox="0 0 24 24"><path d="M12 2.4l8.2 2.7v6.3c0 5.7-3.5 9-8.2 10.9C7.3 20.4 3.8 17.1 3.8 11.4V5.1z" fill="#bf8a4a"/><path d="M12 2.4l8.2 2.7v6.3c0 5.7-3.5 9-8.2 10.9z" fill="#a8763c"/><path d="M12 4.6l6.1 2v5.1c0 4.4-2.7 6.9-6.1 8.4-3.4-1.5-6.1-4-6.1-8.4V6.6z" fill="#6fb6ea"/><path d="M12 4.6l6.1 2v5.1c0 4.4-2.7 6.9-6.1 8.4z" fill="#4f97d0"/><circle cx="12" cy="11" r="2.5" fill="#e0b757"/><circle cx="12" cy="11" r="2.5" fill="none" stroke="#9a7a36" stroke-width=".7"/><path d="M12 2.4l8.2 2.7v6.3c0 5.7-3.5 9-8.2 10.9C7.3 20.4 3.8 17.1 3.8 11.4V5.1z" fill="none" stroke="#6e4f23" stroke-width="1.1"/></symbol>' +
    // qok-shieldw is GONE. It hardcoded fill="#fff", so it was the one glyph in here that could
    // not be tinted at all -- it only ever looked right because it sat on a saturated blue block
    // that made white the only sane colour. Its sole consumer was BATTLE_ACT's Defend, which now
    // takes its glyph from the battle-icons mask, and a symbol that cannot follow currentColor is
    // a trap to leave lying around for the next screen that has no coloured block behind it.
    '<symbol id="qok-armorf" viewBox="0 0 24 24"><ellipse cx="5.4" cy="8.4" rx="3.2" ry="2.7" fill="#8d9bad"/><ellipse cx="18.6" cy="8.4" rx="3.2" ry="2.7" fill="#8d9bad"/><ellipse cx="5.4" cy="7.7" rx="3.1" ry="2" fill="#c2cedd"/><ellipse cx="18.6" cy="7.7" rx="3.1" ry="2" fill="#c2cedd"/><path d="M8 6c1.3 1.6 2.5 2.2 4 2.2s2.7-.6 4-2.2l.6 6.4c0 1.4-.5 2.6-1.1 3.2H8.5c-.6-.6-1.1-1.8-1.1-3.2z" fill="#aab8c9"/><path d="M12 8.2v7.6" stroke="#73828f" stroke-width="1"/><path d="M8.4 9.6c2.4 1.4 4.8 1.4 7.2 0" stroke="#828f9f" stroke-width=".8" fill="none"/><path d="M9.1 9.2c-.45 1.5-.45 3.1 0 4.7" stroke="#cdd8e6" stroke-width="1" fill="none" opacity=".5"/><path d="M14.9 9.2c.45 1.5.45 3.1 0 4.7" stroke="#cdd8e6" stroke-width="1" fill="none" opacity=".5"/><rect x="8" y="16" width="8" height="1.5" rx=".6" fill="#9aaabd"/><rect x="8.5" y="17.9" width="7" height="1.5" rx=".6" fill="#9aaabd"/><rect x="9" y="19.8" width="6" height="1.5" rx=".6" fill="#9aaabd"/><path d="M8 6c1.3 1.6 2.5 2.2 4 2.2s2.7-.6 4-2.2" fill="none" stroke="#e0b757" stroke-width="1.3"/></symbol>' +
    '<symbol id="qok-swordf" viewBox="0 0 24 24"><g transform="translate(12 12) rotate(42) scale(1.12) translate(-12 -12)"><path d="M12 1.4l1.7 3.8v8.6h-3.4V5.2z" fill="#cfd8e3"/><path d="M12 1.4l1.7 3.8v8.6H12z" fill="#a9b6c5"/><rect x="11.6" y="5.4" width="0.8" height="8.2" fill="#eef4fa"/><path d="M12 1.4l.9 2.6h-1.8z" fill="#f2f7fc"/><path d="M6.8 13.6h10.4l-1.1 2.4H7.9z" fill="#e0b757"/><path d="M6.8 13.6h10.4l-.5 1.1H7.3z" fill="#f2d684"/><circle cx="7.1" cy="14.3" r="1.05" fill="#c79a3f"/><circle cx="16.9" cy="14.3" r="1.05" fill="#c79a3f"/><rect x="10.7" y="16" width="2.6" height="4.6" rx=".6" fill="#7a4a28"/><rect x="10.7" y="16.9" width="2.6" height=".7" fill="#5a3620"/><rect x="10.7" y="18.3" width="2.6" height=".7" fill="#5a3620"/><rect x="10.7" y="19.7" width="2.6" height=".7" fill="#5a3620"/><circle cx="12" cy="21.4" r="1.7" fill="#e0b757"/><circle cx="12" cy="21.4" r="1.7" fill="none" stroke="#c79a3f" stroke-width=".5"/><circle cx="11.4" cy="20.9" r=".55" fill="#f2d684"/></g></symbol>' +
    '<symbol id="qok-helmf" viewBox="0 0 24 24"><path d="M5 11.2a7 7 0 0114 0v4.6a2.1 2.1 0 01-2.1 2.1H7.1A2.1 2.1 0 015 15.8z" fill="#aab8c9"/><path d="M12 4.2a7 7 0 017 7v4.6a2.1 2.1 0 01-2.1 2.1H12z" fill="#9aaabd"/><ellipse cx="9" cy="10" rx="2" ry="2.6" fill="#cdd8e6" opacity=".5"/><rect x="5.4" y="12" width="13.2" height="1.8" fill="#6b7888"/><rect x="11.1" y="11.6" width="1.8" height="6.4" rx=".4" fill="#39414f"/><rect x="7.6" y="14.6" width="2.2" height="1.1" rx=".4" fill="#39414f"/><rect x="14.2" y="14.6" width="2.2" height="1.1" rx=".4" fill="#39414f"/><path d="M12 2.2l1.8 3.4h-3.6z" fill="#e3594f"/><path d="M5 11.2a7 7 0 0114 0" fill="none" stroke="#e0b757" stroke-width="1.1"/></symbol>' +
    '<symbol id="qok-ringf" viewBox="0 0 24 24"><circle cx="12" cy="15.2" r="5.6" fill="none" stroke="#e0b757" stroke-width="2.6"/><circle cx="12" cy="15.2" r="5.6" fill="none" stroke="#b8902f" stroke-width="1" opacity=".55"/><path d="M8.4 8.6L12 2.8l3.6 5.8-3.6 2.1z" fill="#5aa9e6" stroke="#2f6ea0" stroke-width=".6"/><path d="M12 2.8l3.6 5.8-3.6 2.1z" fill="#3f86c4"/><path d="M10.4 4.8l1.4 2-1 1z" fill="#cfeaff" opacity=".85"/></symbol>' +
    '<symbol id="qok-person" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6" fill="none" stroke="currentColor" stroke-width="2"/></symbol>' +
    '<symbol id="qok-bag" viewBox="0 0 24 24"><path d="M5 8h14l-1 11H6L5 8z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 8V6a3 3 0 016 0v2" fill="none" stroke="currentColor" stroke-width="2"/></symbol>' +
    '<symbol id="qok-gear" viewBox="0 0 24 24"><path d="M19.4 13a7.5 7.5 0 000-2l2.1-1.6-2-3.5-2.5 1a7.5 7.5 0 00-1.7-1l-.4-2.6h-4l-.4 2.6a7.5 7.5 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 000 2l-2.1 1.6 2 3.5 2.5-1a7.5 7.5 0 001.7 1l.4 2.6h4l.4-2.6a7.5 7.5 0 001.7-1l2.5 1 2-3.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/></symbol>' +
    '<symbol id="qok-heart" viewBox="0 0 24 24"><path d="M12 21s-7-4.5-7-10a4 4 0 018-1 4 4 0 018 1c0 5.5-7 10-7 10z" fill="#5fcc63" stroke="#2f9c5b" stroke-width="1.5"/></symbol>' +
    '<symbol id="qok-bomb" viewBox="0 0 24 24"><circle cx="11" cy="14" r="6" fill="#5a626f" stroke="#2e333c" stroke-width="1.5"/><path d="M15 8c1-2 3-2 4-1" fill="none" stroke="#7a6541" stroke-width="1.6"/><circle cx="19.5" cy="6" r="1.6" fill="#ffb13a"/></symbol>' +
    '<symbol id="qok-leaf" viewBox="0 0 24 24"><path d="M12 21c0-6 3-10 8-12-1 7-4 11-8 12z" fill="#5fcc63" stroke="#2f9c5b" stroke-width="1.2"/><path d="M12 21c0-5-2-8-6-10 1 6 3 9 6 10z" fill="#7ad07e" stroke="#2f9c5b" stroke-width="1.1"/></symbol>' +
    '<symbol id="qok-flask" viewBox="0 0 24 24"><path d="M10 3h4v4.2l3.3 6.2A3.2 3.2 0 0114.5 18h-5A3.2 3.2 0 016.7 13.4L10 7.2z" fill="currentColor" stroke="#00000040" stroke-width="1"/><rect x="9" y="2" width="6" height="2.4" rx="1" fill="#caa45a"/><ellipse cx="12" cy="15" rx="3.4" ry="2.4" fill="#ffffff44"/></symbol>' +
    '<symbol id="qok-flasko" viewBox="0 0 24 24"><path d="M9 3h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.5 3.5v4.8l-4.6 8.1A2.2 2.2 0 007.8 19.7h8.4a2.2 2.2 0 001.9-3.3l-4.6-8.1V3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="M8.4 13.5h7.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></symbol>' +
    '<symbol id="qok-crystal" viewBox="0 0 24 24"><path d="M12 2l5.5 6L12 22 6.5 8z" fill="currentColor" stroke="#ffffff66" stroke-width="1"/><path d="M6.5 8h11M12 2v20" stroke="#ffffff55" stroke-width="0.9"/></symbol>' +
    '<symbol id="qok-armor" viewBox="0 0 24 24"><path d="M5 6l3.5-2L12 6l3.5-2L19 6v4c0 5.5-3.2 9.2-7 11-3.8-1.8-7-5.5-7-11z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6v15" stroke="currentColor" stroke-width="1.5"/></symbol>' +
    '<symbol id="qok-helm" viewBox="0 0 24 24"><path d="M5 11a7 7 0 0114 0v5a2 2 0 01-2 2H7a2 2 0 01-2-2z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 13.5h14M11 11.5v6.5" stroke="currentColor" stroke-width="1.6"/></symbol>' +
    '<symbol id="qok-ring" viewBox="0 0 24 24"><circle cx="12" cy="15" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 8.5l3-4.5 3 4.5z" fill="#ffd23a" stroke="currentColor" stroke-width="1.1"/></symbol>' +
    '<symbol id="qok-bow" viewBox="0 0 24 24"><path d="M5 3a14 14 0 010 18" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 3v18" stroke="currentColor" stroke-width="1" opacity=".7"/><path d="M4 12h16M16 9l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.6"/></symbol>' +
    '<symbol id="qok-dagger" viewBox="0 0 24 24"><path d="M12 2l2 12h-4z" fill="currentColor"/><rect x="7.5" y="14" width="9" height="2.2" rx="1" fill="currentColor"/><rect x="11" y="16" width="2" height="6" rx="0.8" fill="currentColor"/></symbol>' +
    // stat icons (ATK / DEF / SPD) — flat single-color glyphs
    '<symbol id="qok-atk" viewBox="0 0 24 24"><g fill="#e3594f"><path d="M12 2l1.7 4.2v7.6h-3.4V6.2z"/><rect x="6.8" y="13.8" width="10.4" height="2.6" rx="1.1"/><rect x="10.7" y="16.4" width="2.6" height="4.6" rx=".7"/><circle cx="12" cy="21.4" r="1.7"/></g></symbol>' +
    '<symbol id="qok-def" viewBox="0 0 24 24"><path fill="#5aa9e6" d="M12 2.4l8.2 2.7v6.3c0 5.7-3.5 9-8.2 10.9C7.3 20.4 3.8 17.1 3.8 11.4V5.1z"/><path fill="#bfe0ff" opacity=".55" d="M12 5.4l5 1.7v4.3c0 4-2.4 6.3-5 7.6z"/></symbol>' +
    '<symbol id="qok-spd" viewBox="0 0 24 24"><path fill="#e0b757" d="M13.4 2L4.8 13.2H10l-1.8 8.8L19 10.4h-5.2z"/></symbol>' +
    '<symbol id="qok-check" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.4"/></symbol>' +
    '<symbol id="qok-arrow" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4"/></symbol>' +
    '<symbol id="qok-book" viewBox="0 0 24 24"><path d="M4 4.5h11a3 3 0 0 1 3 3v12H7a3 3 0 0 1-3-3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 4.5v15M10 9h5M10 12h5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></symbol>' +
    // settings-row category icons
    '<symbol id="qok-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>' +
    '<symbol id="qok-speaker" viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol>' +
    '<symbol id="qok-speakeroff" viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol>' +
    '<symbol id="qok-volbars" viewBox="0 0 24 24"><g fill="currentColor"><rect x="3.5" y="14" width="3.6" height="6" rx="1"/><rect x="10.2" y="9.5" width="3.6" height="10.5" rx="1"/><rect x="16.9" y="4.5" width="3.6" height="15.5" rx="1"/></g></symbol>' +
    '<symbol id="qok-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 12h17M12 3c3.2 2.5 3.2 15.5 0 18M12 3c-3.2 2.5-3.2 15.5 0 18" fill="none" stroke="currentColor" stroke-width="1.5"/></symbol>' +
    '<symbol id="qok-gauge" viewBox="0 0 24 24"><path d="M3.5 17a8.5 8.5 0 0117 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 17l5-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.8" fill="currentColor"/></symbol>' +
    '<symbol id="qok-dpad" viewBox="0 0 24 24"><path d="M9.5 3.5h5V9H20v5h-5.5v5.5h-5V14H4V9h5.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol>' +
    '<symbol id="qok-lock" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.2 10.5V7.6a3.8 3.8 0 017.6 0v2.9M12 14.4v2.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol>' +
    '<symbol id="qok-text" viewBox="0 0 24 24"><path d="M5 6.5h14M12 6.5V19M8.5 19h7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></symbol>' +
    '</svg>';
  function use(id, cls, col) { return '<svg class="' + (cls || 'ic') + '"' + (col ? ' style="color:' + col + '"' : '') + '><use href="#qok-' + id + '"/></svg>'; }
  // Tab glyphs come from ui-icons/tab-icons.png -- one 512x128 sheet, four cells, in the order
  // status / items / equip / settings. It is an ALPHA MASK, not a picture: the cell is stamped
  // out of currentColor, so the active tab is gold and the rest muted with no second asset and
  // no per-theme re-export. data-ti carries the cell index; the CSS does the positioning.
  function tabIcon(i) { return '<i class="ic tabic" data-ti="' + i + '"></i>'; }
  // The sheets are referenced ONLY from CSS `mask-image`, so nothing fetches them until the first
  // .tabic element is laid out -- and until that fetch decodes, the tab renders as a bare label
  // with no glyph. Owner 2026-08-07 photographed exactly that: "Status / Items / Equip / Settings"
  // as text, on a world that had not drawn yet. Warming them here starts the fetch at script parse
  // instead, and iconsReady() lets the shell's loading cover wait for them rather than uncovering
  // onto a half-drawn tab bar. A failed load resolves ready too: the cover must never outlive the
  // asset it is waiting for.
  var iconSheets = 0, ICON_SHEETS = ['ui-icons/tab-icons.png', 'ui-icons/battle-icons.png'];
  ICON_SHEETS.forEach(function (src) {
    var im = new Image();
    im.onload = im.onerror = function () { iconSheets++; };
    im.src = src;
  });
  function iconsReady() { return iconSheets >= ICON_SHEETS.length; }
  // Battle command glyphs, same mechanism and same generated family: ui-icons/battle-icons.png,
  // one 512x128 sheet, four cells, in the order attack / defend / item / flee.
  //
  // They are masks rather than <symbol>s on purpose. The Gilded Rail selector the owner picked
  // drops the coloured button blocks, so a command's colour has to live ENTIRELY in its glyph --
  // Attack reads red and Defend reads blue off the tint alone. Baked-colour art cannot do that,
  // and neither could qok-shieldw, which is why it is gone. `col` is optional: with no argument
  // the glyph inherits whatever colour its button already sets.
  function battleIcon(i, col) {
    return '<i class="ic battleic" data-bi="' + i + '"' +
      (col ? ' style="color:' + col + '"' : '') + '></i>';
  }

  // ---- hero sprite ----
  // real in-game hero armor colors (only 4 exist: gray/blue/pink/black)
  /* A SPINNER, NOT A STAND-IN HERO. Owner, build 38: "when the characters load on the character
     build screen, a generic pixel player shows up, but i'd rather see a loading spinner than this."
     ~~heroSvg()~~ drew a crude 16x16 blocky knight in both places art can be pending -- the title
     avatar (waiting on the Phaser texture) and the create-screen previews (waiting on the PNG).
     It read as a THIRD character in a game that has spent months getting down to two, and it is the
     first thing a new player sees. A spinner says "loading" and cannot be mistaken for content.
     Retired at the source rather than left beside its replacement: it had no other caller. */
  function heroSpinner(size) {
    var s = Math.max(18, Math.round(size * 0.42));
    return '<span class="qok-spin" style="width:' + s + 'px;height:' + s + 'px;" role="img" aria-label="loading"></span>';
  }

  // ---- monster sprite: legacy PNGs (no real alpha) get their solid-black bg chroma-keyed
  // to transparent; PNGs with real alpha are trusted as-is (cached) ----
  var monCache = {}; // sprite -> dataURL | 'pending' | '' (failed)
  var monHdCache = {}; // sprite -> URL | 'pending' | 'failed'; never stores high-resolution data URLs
  function loadHdMonster(sprite) {
    if (!sprite || monHdCache[sprite]) return;
    monHdCache[sprite] = 'pending';
    var img = new Image();
    img.onload = function () { monHdCache[sprite] = 'assets/monsters-hd/' + sprite + '.webp'; lastSig = null; };
    img.onerror = function () { monHdCache[sprite] = 'failed'; };
    img.src = 'assets/monsters-hd/' + sprite + '.webp';
  }
  function isMonsterHd(sprite) { var v = monHdCache[sprite]; return !!(v && v !== 'pending' && v !== 'failed'); }
  function getMonsterSrc(sprite) {
    if (!sprite) return null;
    var hd = monHdCache[sprite];
    if (hd && hd !== 'pending' && hd !== 'failed') return hd;
    loadHdMonster(sprite); // lazy: only the active battle enemy requests an HD asset
    var v = monCache[sprite];
    if (v && v !== 'pending') return v;
    if (v === 'pending') return null;
    monCache[sprite] = 'pending';
    var img = new Image();
    img.onload = function () {
      try {
        var w = img.width, h = img.height;
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
        var d = ctx.getImageData(0, 0, w, h), px = d.data;
        var hasRealAlpha = false;
        for (var ai = 3; ai < px.length; ai += 4) { if (px[ai] !== 255) { hasRealAlpha = true; break; } }
        if (!hasRealAlpha) {
          var isBg = function (i) { return px[i] < 30 && px[i + 1] < 30 && px[i + 2] < 30; };
          var seen = new Uint8Array(w * h), stack = [];
          var push = function (x, y) { if (x < 0 || y < 0 || x >= w || y >= h) return; var p = y * w + x; if (seen[p]) return; seen[p] = 1; var i = p * 4; if (isBg(i)) { px[i + 3] = 0; stack.push(p); } };
          for (var x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
          for (var y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
          while (stack.length) { var p = stack.pop(); var px0 = p % w, py0 = (p - px0) / w; push(px0 + 1, py0); push(px0 - 1, py0); push(px0, py0 + 1); push(px0, py0 - 1); }
          ctx.putImageData(d, 0, 0);
        }
        // Trim the transparent BOTTOM padding so the sprite's feet sit on the scene's ground line.
        // object-position:bottom anchors the IMAGE edge, not the monster's feet — without this the
        // monster floats by however much empty space the sprite has below it (~24% for the slime),
        // and the ground shadow detaches. Bottom-only keeps width/size unchanged. Per-sprite.
        var vb = h;
        for (var yy = h - 1; yy >= 0; yy--) { var hit = false; for (var xx = 0; xx < w; xx++) { if (px[(yy * w + xx) * 4 + 3] > 16) { hit = true; break; } } if (hit) { vb = yy + 1; break; } }
        if (vb > 0 && vb < h) { var cv2 = document.createElement('canvas'); cv2.width = w; cv2.height = vb; cv2.getContext('2d').drawImage(cv, 0, 0); cv = cv2; }
        monCache[sprite] = cv.toDataURL('image/png');
      } catch (e) { monCache[sprite] = 'assets/monsters/' + sprite + '.png'; }
      lastSig = null; // force re-render with the transparent sprite
    };
    img.onerror = function () { monCache[sprite] = ''; lastSig = null; };
    img.src = 'assets/monsters/' + sprite + '.png';
    return null;
  }

  // ---- real hero sprite: snapshot frame 0 of the Phaser 'hero-walk' texture (per color) ----
  var heroCache = {}; // color -> dataURL | 'none'
  function getHeroSrc(color, ensure) {
    var key = 'hero|' + (color || '');
    var v = heroCache[key];
    if (v) return v === 'none' ? null : v;
    var g = G();
    if (!g || !g.textures) return null;
    try { if (ensure) ensure(); } catch (e) {}
    var tex = g.textures.get('hero-walk');
    var img = tex ? (tex.getSourceImage ? tex.getSourceImage() : (tex.source && tex.source[0] && tex.source[0].image)) : null;
    if (!img || !img.width) return null; // not ready yet — retry next tick
    try {
      var fw = Math.floor(img.width / 12), fh = img.height; // 12-frame strip; frame 0 = front pose
      var cv = document.createElement('canvas'); cv.width = fw; cv.height = fh;
      var ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, fw, fh, 0, 0, fw, fh);
      var url = cv.toDataURL('image/png');
      heroCache[key] = url; return url;
    } catch (e) { heroCache[key] = 'none'; return null; } // renderer can't read it — fall back to SVG
  }
  function heroImg(size, color, ensure) {
    var src = getHeroSrc(color, ensure);
    if (src) return '<img class="heroimg" width="' + size + '" height="' + size + '" src="' + src + '" alt="" />';
    return heroSpinner(size); // loading, not a stand-in hero -- see heroSpinner
  }
  // The snapshot above is taken ONCE per colour key and never invalidated, but `hero-walk` is not
  // stable: the bundle rebuilds the procedural knight into that key on every Continue / New Game,
  // and hero-override.js then swaps the locked g3 sheet back in. Whoever snapshots first wins for
  // the whole session, so a snapshot taken during that window pins the OLD hero into every menu,
  // intro and battle avatar. hero-override.js calls this after each successful swap; clearing
  // lastSig too is what makes the already-rendered screen repaint rather than wait for its next
  // state change. (This retires the stage-2 TODO at hero-override.js:70.)
  window.__qokHeroArtChanged = function () { heroCache = {}; lastSig = null; };

  // ---- A/B variant preview: read frame 0 of the STATIC variant sheet (no Phaser texture) ----
  var variantCache = {}; // variant -> dataURL | 'pending' | ''
  function variantSrc(variant) {
    var v = variantCache[variant];
    if (v && v !== 'pending') return v;
    if (v === 'pending') return null;
    variantCache[variant] = 'pending';
    var img = new Image();
    img.onload = function () {
      try {
        // 12-frame strip; frame 0 = down-idle. Derived from the sheet rather than hardcoded, which
        // is why this survived the 48px -> 64px move: the g3 strips are 768x64, the retired ones
        // were 576x48, and both divide to a square cell.
        var fw = Math.floor(img.width / 12), fh = img.height;
        var cv = document.createElement('canvas'); cv.width = fw; cv.height = fh;
        var ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, fw, fh, 0, 0, fw, fh);
        variantCache[variant] = cv.toDataURL('image/png');
      } catch (e) { variantCache[variant] = ''; }
      lastSig = null; // force a re-render once the PNG is ready
    };
    img.onerror = function () { variantCache[variant] = ''; lastSig = null; };
    img.src = 'assets/hero/hero-' + variant + '-walk.png';
    return null;
  }
  function variantImg(size, variant) {
    var src = variantSrc(variant);
    if (src) return '<img class="heroimg" width="' + size + '" height="' + size + '" src="' + src + '" alt="" style="image-rendering:pixelated;" />';
    return heroSpinner(size); // loading, not a stand-in hero -- see heroSpinner
  }

  // The NPC sprite-snapshot helpers (getNpcSrc / shopAvatar) lived here and are GONE with the shop
  // avatar that was their only caller. They snapshotted a texture out of the frozen bundle, which
  // is what made them a liability: the bundle's NPC art cannot be updated, so anything drawn from
  // it silently drifts behind the town's own sprites. If a portrait is ever wanted again, take it
  // from `public/act1-hifi/town/npc/`, which is the art the player is actually looking at.

  // ---- item icon: unique high-density art with the legacy SVGs as fallback ----
  var ITEM_ART = Object.create(null);
  ('herb potion hiPotion elixir smokeBomb escapeCrystal woodenSword bronzeSword ironSword steelSword mithrilSword flameSword crystalBlade holyBlade excalibur coralBlade galeBow frostbrand banditDagger magmaBlade clothArmor bronzeArmor leatherArmor chainMail mithrilArmor plateArmor dragonscaleArmor holyArmor aegisOfDawn sandstormCloak moltenGreaves woodenShield ironShield steelShield mithrilShield galeShield toadShield leatherCap ironHelm steelHelm mithrilHelm crownOfWisdom crystalPendant dragonheartAmulet ancientAmulet dungeonKey redCrystalShard blueCrystalShard greenCrystalShard windbreakerStone ironOre stolenBook starMapFragment flameCloak lightCrystal shadowCrystal crystalOfKnowledge holyAmulet').split(' ').forEach(function (id) { ITEM_ART[id] = 1; });
  var ITEM_ICON = {
    herb:          ['leaf', null],
    potion:        ['flask', '#e3594f'],
    hiPotion:      ['flask', '#5aa9e6'],
    elixir:        ['flask', '#e0b757'],
    smokeBomb:     ['bomb', null],
    escapeCrystal: ['crystal', '#4cc0b0'],
    // weapon sub-types
    galeBow:       ['bow', '#8893a6'],
    banditDagger:  ['dagger', '#8893a6']
  };
  function itemIcon(it) {
    if (!it) return use('flask', 'ic', '#8c6bd8');
    var artId = it.id || '';
    if (artId.indexOf('dungeonKey_') === 0) artId = 'dungeonKey';
    if (artId.indexOf('windbreakerStone_') === 0) artId = 'windbreakerStone';
    if (ITEM_ART[artId]) return '<img class="item-art" src="assets/item-icons/' + artId + '.webp" alt="" loading="lazy" decoding="async" draggable="false" />';
    var o = ITEM_ICON[it.id];
    if (o) return use(o[0], 'ic', o[1] || undefined);
    if (it.type === 'weapon') return use('swordf', 'ic');
    if (it.type === 'armor') return use('armorf', 'ic');
    if (it.type === 'shield') return use('shield', 'ic');
    if (it.type === 'helmet') return use('helmf', 'ic');
    if (it.type === 'accessory') return use('ringf', 'ic');
    if (it.effect && it.effect.type === 'heal') return use('flask', 'ic', '#5fcc63');
    if (it.effect && it.effect.type === 'escape') return use('bomb', 'ic');
    if (it.type === 'key') return use('crystal', 'ic', '#c79a3f');
    return use('flask', 'ic', '#8c6bd8');
  }
  // category icon by equip slot/type (reuses the locked artwork to signify each category)
  var CAT_SYM = { weapon: 'swordf', armor: 'armorf', shield: 'shield', helmet: 'helmf', accessory: 'ringf' };
  function statLabel(k) { var v = Z('menu.' + k); return (!v || v.charAt(0) === '[' || v === 'menu.' + k) ? String(k).toUpperCase() : v; }
  function catIcon(type, size) { var s = size || 16; return '<svg width="' + s + '" height="' + s + '" style="flex:none;"><use href="#qok-' + (CAT_SYM[type] || 'shield') + '"/></svg>'; }
  function esc(s) { return ('' + (s == null ? '' : s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // ---- dom plumbing ----
  var root = null, stage = null, fx = null, attached = false, lastSig = null, curScreen = null;
  var draggingVolume = false;
  var nameErrShown = false;   // create screen: Start was tapped with an empty name
  function ensure() {
    if (stage) return true;
    root = document.getElementById('qok-ui');
    if (!root) return false;
    root.insertAdjacentHTML('afterbegin', DEFS);
    stage = document.createElement('div');
    stage.id = 'qok-stage';
    stage.style.cssText = 'display:flex;flex:1;min-height:0;width:100%;';
    root.appendChild(stage);
    fx = document.createElement('div'); // transient battle-FX layer; sibling of stage so paint() never wipes an in-flight animation
    fx.id = 'qok-fx';
    root.appendChild(fx);
    if (!attached) {
      // Pointer-based routing that ALSO shields the live Phaser scene input underneath the overlay.
      // (WKWebView delivers pointerdown to the still-live Phaser scene FIRST and frequently synthesizes
      //  NO click at all, so the old click-only router mis-fired: taps hit stale Phaser handlers — e.g.
      //  a create-screen variant tap toggled the language, and the name field could not focus.)
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'].forEach(function (tp) {
        document.addEventListener(tp, pointerGuard, true); // capture: run before Phaser's window/document listeners
      });
      // The name field is the ONE tap we let through natively (so iOS focuses it + opens the keyboard);
      // this bubble-phase shield then stops it reaching Phaser's window/document input.
      ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click'].forEach(function (tp) {
        root.addEventListener(tp, inputShield);
      });
      // pointercancel is NOT routed through pointerGuard (it must not swallow anything); it only
      // releases the rail press, so a gesture the browser takes away cannot leave a cell pressed.
      document.addEventListener('pointercancel', function () { railPress(null, false); }, true);
      document.addEventListener('keydown', railKbWatch, true);  // last-input-device: keys raise the rail cursor
      document.addEventListener('keydown', nameKeyGuard, true); // Return in the name field must MEAN something
      document.addEventListener('keydown', titleKeyGuard, true); // Enter on New Game with a save asks first
      document.addEventListener('keydown', endKeyGuard, true);   // closing scene: Enter / Space / Z / right turn the page, Esc skips; kept off the scene's hidden menu
      document.addEventListener('keydown', kpKeyGuard, true);    // battle keypad: digits/Backspace/Esc/Enter, and keep Enter off the hidden choices
      root.addEventListener('input', onInput, true);
      root.addEventListener('change', onInput, true);
      attached = true;
    }
    return true;
  }
  function activate(name, isBattle) {
    if (!root.classList.contains('active')) root.classList.add('active');
    root.classList.toggle('battle', !!isBattle);
    root.classList.toggle('ja', isJa());   // language hook for CSS (UJ-11: heading tracking)
    if (!isBattle) clearBattleBg();
    try { document.body.classList.add('qok-overlay'); } catch (e) {} // hide the Phaser canvas under us (no old-UI flash)
    if (curScreen !== name) {
      if (curScreen === 'equip') equipVisitLeave();   // the "New" pills last exactly one visit
      curScreen = name; lastSig = null;
    }
  }
  /* THE MAP SLID DOWN INTO PLACE EVERY TIME A MENU CLOSED, and the camera is why.
     `qok-overlay` hides the Phaser canvas while a DOM screen is up; the canvas is relaid out, the
     Scale Manager resizes, and the camera's clamp against the map bounds moves with it. MEASURED in
     sunkenCellar on a phone viewport: scrollY 742 with the dungeon up, 680 the moment the menu
     opened. WorldMapScene follows the hero with a LERP (startFollow(..., 0.09, 0.09)), so on the
     way back it crawls 699 -> 737 -> 741 -> 742 over about 320 ms, which reads exactly as the owner
     described it: "when returning to the dungeon map, the dungeon map seems like it snaps from
     above the screen" (build 67).

     The scene itself already knows the answer -- updateCamera() ends with `centerOn` and calls it
     "Snap camera to hero immediately on map load (avoid initial lerp drift)". It is simply never
     called on the way back from an overlay. Snapping on the frame AFTER the class is removed, so
     the canvas has been resized before the camera is centred; a second pass one frame later covers
     a resize that lands late. Nothing else is touched, so a scene that is not the field is
     unaffected -- there is no hero to centre on and the guard drops out. */
  function snapFieldCamera() {
    try {
      var g = window.__PHASER_GAME__;
      if (!g || !g.scene.isActive('WorldMapScene')) return;
      var w = g.scene.getScene('WorldMapScene');
      if (!w || !w.hero || !w.cameras || !w.cameras.main) return;
      w.cameras.main.centerOn(w.hero.x, w.hero.y);
    } catch (e) {}
  }
  function deactivate() {
    // deactivate() is not an event: tick() calls it on EVERY pass while no DOM screen is up (the
    // `!QOK() || !GS()` guard and the no-screen fall-through both land here), i.e. every frame of
    // ordinary walking. The camera snap below was added for the menu -> dungeon return (build 70)
    // and, called from here unconditionally, ran centerOn() on every tick of the field -- against
    // dq-tiles.js's a1mCam, which lerps a float scroll and writes it rounded. Traced on build 70,
    // per frame: a1mCam writes 12041, the snap writes the exact 12046.41, a1mCam resyncs and
    // writes 12047, then 12052, then (no snap that frame) 12054 ... The rendered camera stepped
    // 6, 5, 2, 7, 4, 2, 7, 4, 2 world px while the hero moved a steady 4.33 -- a 15 Hz stutter at a
    // healthy 60 fps, which is exactly "extremely laggy and jittery" (owner, build 70) on a build
    // whose frame times were fine. The snap is now taken ONLY when an overlay was actually up, the
    // one case the build-67 complaint ("the dungeon map seems like it snaps from above the screen")
    // was about; a plain tick with nothing to close leaves the camera to its one driver.
    var wasUp = false;
    try { wasUp = !!((root && root.classList.contains('active')) || document.body.classList.contains('qok-overlay')); } catch (e) {}
    if (root && root.classList.contains('active')) { root.classList.remove('active', 'battle'); stage.innerHTML = ''; }
    clearBattleBg();
    npClose(true);
    try { document.body.classList.remove('qok-overlay'); } catch (e) {} // show the canvas again (field/dungeon, or a non-overlaid Phaser scene)
    curScreen = null; lastSig = null;
    if (!wasUp) return;
    try {
      requestAnimationFrame(function () { snapFieldCamera(); requestAnimationFrame(snapFieldCamera); });
    } catch (e) { snapFieldCamera(); }
  }
  // THE PANEL IS REBUILT WHOLESALE ON EVERY SIGNATURE CHANGE, and `.body` is the scroller, so any
  // repaint used to throw the player back to the top of a list. In the shop that is constant: the
  // signature carries gold and the selected row, so buying anything, or even moving the selection,
  // scrolled the list home under the player's thumb (OWNER, build 68: "the shop screen snaps back
  // top when scrolling down but it shouldnt"). Carry scrollTop across a repaint of the SAME screen,
  // and only that screen -- arriving somewhere new should always start at the top.
  var _painted = { screen: null, top: 0 };
  function paint(html, sig) {
    if (sig === lastSig) return;
    lastSig = sig;
    var prev = stage.querySelector('.body');
    var keep = (prev && _painted.screen === curScreen) ? prev.scrollTop : 0;
    stage.innerHTML = '<div class="screen"><div class="col">' + html + '</div></div>';
    _painted = { screen: curScreen, top: keep };
    if (keep) { var now = stage.querySelector('.body'); if (now) now.scrollTop = keep; }
  }

  // ============================================================
  //  MENU
  // ============================================================
  // tab bar: items = outline flask (flasko) to match the other line-style tab icons; settings = cog gear
  // Retained as documentation of what each tab MEANS. The bars draw from the generated mask
  // sheet via tabIcon(index) now; these SVG symbol names are no longer looked up for them.
  var TAB_ICON = { status: 'person', items: 'flasko', equip: 'sword', settings: 'gear' };
  var TAB_KEY  = { status: 'menu.status', items: 'menu.items', equip: 'menu.equip', settings: 'menu.settings' };
  /* ---- NEW EQUIPMENT: a green dot on the tab, a "New" pill on the item ----------------------
     OWNER, build 67: "when the player obtains a weapon or gear that is stronger than what they
     have, the relevant bottom tab needs to get a green dot ... and the equipment menu screen needs
     to show 'New' on a new eqiupment that they have not seen yet (seeing it clears it)."

     "Stronger than what they have" is NOT a new judgement -- equipBody already computes exactly it,
     per slot, to draw its up/down delta arrow. Both use the same comparison so the dot can never
     disagree with the arrow the player sees when they open the screen. Upgrade dots are based on
     currently owned positive-quantity inventory, independent of the seen set; only the New pills
     use seen state.

     SEEN IS SNAPSHOTTED ON ENTRY, not cleared on render. The panel repaints on every signature
     change, so clearing as each pill drew would have blanked the pills while the player was still
     reading them. Opening the Equip screen marks everything currently new as seen; the availability
     dot remains until no stronger positive-quantity item is owned. The pills for THIS visit come
     from a snapshot taken at entry, so they survive until the screen is left. */
  var SEEN_EQUIP_KEY = 'edu-rpg-seen-equipment';
  var _seenEquip = null, _newEquipVisit = null;
  function seenEquip() {
    if (_seenEquip) return _seenEquip;
    _seenEquip = {};
    try {
      var raw = JSON.parse(localStorage.getItem(SEEN_EQUIP_KEY) || '[]');
      for (var i = 0; i < raw.length; i++) _seenEquip[raw[i]] = 1;
    } catch (e) {}
    return _seenEquip;
  }
  function markEquipSeen(ids) {
    var m = seenEquip(), changed = false;
    for (var i = 0; i < ids.length; i++) if (!m[ids[i]]) { m[ids[i]] = 1; changed = true; }
    if (!changed) return;
    try { localStorage.setItem(SEEN_EQUIP_KEY, JSON.stringify(Object.keys(m))); } catch (e) {}
  }
  // Owned equipment that beats what is in its slot right now. Same arithmetic as equipBody's arrow.
  // Upgrade dots are availability signals, so they deliberately do not consult seenEquip().
  function equipUpgradeIds() {
    var st = pstate(); if (!st || !st.inventory) return [];
    var out = [];
    for (var i = 0; i < st.inventory.length; i++) {
      var entry = st.inventory[i];
      if (!entry || !(Number(entry.quantity) > 0)) continue;
      var it = find(entry.itemId);
      if (!it || SLOTS.indexOf(it.type) < 0) continue;
      var curId = st.equipment[it.type], cur = curId ? find(curId) : null;
      if (curId && it.id === curId) continue;
      var atkV = it.stats ? it.stats.atk : undefined, defV = it.stats ? it.stats.def : undefined;
      var nv = atkV !== undefined ? atkV : (defV !== undefined ? defV : 0);
      var ov = atkV !== undefined ? ((cur && cur.stats && cur.stats.atk) || 0)
                                  : (defV !== undefined ? ((cur && cur.stats && cur.stats.def) || 0) : 0);
      if (nv - ov > 0) out.push(it.id);
    }
    return out;
  }
  function equipUpgradeTypes() {
    var ids = equipUpgradeIds(), types = {};
    for (var i = 0; i < ids.length; i++) {
      var it = find(ids[i]); if (it && it.type) types[it.type] = 1;
    }
    return types;
  }
  function hasEquipUpgrade() { return equipUpgradeIds().length > 0; }
  function newEquipIds() {
    var m = seenEquip(), up = equipUpgradeIds(), out = [];
    for (var i = 0; i < up.length; i++) if (!m[up[i]]) out.push(up[i]);
    return out;
  }
  function hasNewEquip() { return newEquipIds().length > 0; }
  // Called when the Equip screen is entered / left, so the pills last exactly one visit.
  function equipVisitEnter() {
    if (_newEquipVisit) return;
    _newEquipVisit = {};
    var ids = newEquipIds();
    for (var i = 0; i < ids.length; i++) _newEquipVisit[ids[i]] = 1;
    markEquipSeen(ids);
  }
  function equipVisitLeave() { _newEquipVisit = null; }
  function isNewThisVisit(id) { return !!(_newEquipVisit && _newEquipVisit[id]); }

  var SLOTS = ['weapon', 'armor', 'shield', 'helmet', 'accessory'];
  var SLOT_KEY = { weapon: 'equip.slot.weapon', armor: 'equip.slot.armor', shield: 'equip.slot.shield', helmet: 'equip.slot.helmet', accessory: 'equip.slot.accessory' };

  function topbar(p, st) {
    var maxHp = Math.max(1, p.totalMaxHp || st.maxHp || 1);
    var hpRatio = Math.max(0, Math.min(1, st.hp / maxHp));
    var hpTone = st.poisonedUntil && st.poisonedUntil > Date.now() ? ' poison' : (hpRatio <= .2 ? ' danger' : (hpRatio <= .5 ? ' warn' : ''));
    return '<div class="topbar">' +
      '<div class="av">' + heroImg(28, st.heroColor) + '</div>' +
      '<div class="who"><div class="nm">' + esc(st.name) + '</div>' +
        '<div class="who-meta"><span class="lv">' + esc(Z('menu.level')) + ' ' + st.level + '</span><span class="top-hp-num">' + esc(Z('menu.hp')) + ' ' + st.hp + '/' + maxHp + '</span></div>' +
        '<div class="top-hp" role="meter" aria-label="' + esc(Z('menu.hp')) + '" aria-valuemin="0" aria-valuemax="' + maxHp + '" aria-valuenow="' + st.hp + '"><i class="' + hpTone + '" style="width:' + Math.round(hpRatio * 100) + '%"></i></div></div>' +
      '<div class="headtools">' + menuSaveBtn() + '<div class="coins">◎ ' + st.gold + '</div>' +
      '<button class="xbtn" data-act="close" aria-label="Close">✕</button></div></div>';
  }
  // Save from the menu, towns only (owner-locked 2026-11-04). Outside a town the button stays
  // visible but dimmed, and a tap explains where saving works.
  function menuSaveBtn() {
    var SV = window.__QOK_SAVES__; if (!SV) return '';
    var ok = SV.inTown();
    return '<button class="savebtn' + (ok ? '' : ' off') + '" data-act="menuSave">' + esc(Z('menu.save')) + '</button>';
  }
  function tabbar(cur) {
    var h = '<div class="tabbar">';
    for (var i = 0; i < 4; i++) {
      var t = ['status', 'items', 'equip', 'settings'][i];
      var dot = (t === 'equip' && hasEquipUpgrade()) ? '<i class="newdot"></i>' : '';
      h += '<button class="tab' + (cur === t ? ' on' : '') + '" data-act="tab" data-i="' + i + '">' + tabIcon(i) + esc(Z(TAB_KEY[t])) + dot + '</button>';
    }
    return h + '</div>';
  }

  function statusBody(p, st) {
    var max = p.totalMaxHp, hpR = Math.max(0, Math.min(1, max ? st.hp / max : 1));
    var poisoned = !!(st.poisonedUntil && st.poisonedUntil > Date.now());
    var hpFill = poisoned ? 'background:linear-gradient(180deg,#c779e0,#a23bbf);' : '';
    var hpCol = poisoned ? '#a23bbf' : 'var(--ink-soft)';
    var stats = QOK().state ? QOK().state() : null;
    var qs = (player() && GS().quizManager) ? GS().quizManager.getStats() : { totalAsked: 0, totalCorrect: 0 };
    var acc = qs.totalAsked > 0 ? Math.round(qs.totalCorrect / qs.totalAsked * 100) : 0;
    var expN = st.expToNext || 1, expR = Math.max(0, Math.min(1, st.exp / expN));
    function statIcon(k) { return '<svg width="18" height="18" style="flex:none;"><use href="#qok-' + k + '"/></svg>'; }
    function statRow(icon, lbl, val) {
      return '<div class="row" style="justify-content:space-between;padding:2px 2px;"><span class="row" style="gap:8px;font-weight:800;color:var(--ink-soft);font-size:14px;">' + statIcon(icon) + esc(lbl) + '</span><span style="font-weight:900;color:var(--ink);font-size:16px;">' + val + '</span></div>';
    }
    var eq = '';
    for (var i = 0; i < SLOTS.length; i++) {
      var id = st.equipment[SLOTS[i]];
      var nm = id ? Z(find(id).nameKey) : '—';
      eq += '<div class="row" style="justify-content:space-between;"><span class="row" style="gap:7px;color:var(--ink-soft);font-weight:700;font-size:12px;">' + catIcon(SLOTS[i], 17) + esc(Z(SLOT_KEY[SLOTS[i]])) + '</span><span style="font-weight:800;font-size:12px;color:var(--ink);">' + esc(nm) + '</span></div>';
    }
    return '<div class="body"><div class="zc pad stack g10 grid2">' +
      '<div class="eyebrow">' + esc(Z('menu.status')) + '</div>' +
      '<div class="panel" style="padding:16px;display:flex;flex-direction:column;gap:12px;">' +
        '<div class="row" style="gap:14px;">' +
          '<div style="width:74px;height:74px;border-radius:16px;flex:none;display:grid;place-items:center;background:radial-gradient(closest-side,#262832,#1a1b22);box-shadow:inset 0 0 0 1px rgba(201,169,97,.40);">' + heroImg(48, st.heroColor) + '</div>' +
          '<div style="flex:1;"><div style="font-weight:900;font-size:20px;color:var(--ink);">' + esc(st.name) + '</div>' +
          '<div class="row" style="gap:6px;margin:2px 0 7px;"><span style="font-weight:800;color:var(--ink-soft);font-size:13px;">' + esc(Z('menu.level')) + ' ' + st.level + '</span>' + (poisoned ? '<span style="font-weight:800;font-size:10px;color:#fff;background:#a23bbf;border-radius:99px;padding:2px 8px;">☠ ' + esc(Z('status.poisoned') !== '[status.poisoned]' ? Z('status.poisoned') : (isJa() ? 'どく' : 'Poisoned')) + '</span>' : '') + '</div>' +
          '<div class="row"><div class="hp"><i style="width:' + (hpR * 100) + '%;' + hpFill + '"></i></div></div>' +
          '<div style="text-align:right;font-weight:800;font-size:12px;color:' + hpCol + ';margin-top:3px;">' + esc(Z('menu.hp')) + ' ' + st.hp + '/' + max + '</div></div>' +
        '</div>' +
        '<div style="border-top:1px solid #00000018;padding-top:8px;">' +
          statRow('atk', Z('menu.atk'), p.totalAtk) + statRow('def', Z('menu.def'), p.totalDef) + statRow('spd', Z('menu.spd'), st.spd) +
        '</div>' +
        '<div><div class="row" style="justify-content:space-between;"><span style="font-weight:800;color:var(--ink-soft);font-size:13px;">' + esc(Z('menu.exp')) + '</span><span style="font-weight:800;font-size:12px;color:var(--ink-soft);">' + st.exp + '/' + expN + '</span></div>' +
          '<div class="hp" style="margin-top:4px;"><i style="width:' + (expR * 100) + '%;background:linear-gradient(180deg,#f0c969,var(--gold2));"></i></div></div>' +
      '</div>' +
      '<div class="panel" style="padding:14px;display:flex;flex-direction:column;gap:6px;">' +
        '<div class="eyebrow" style="color:var(--ink-soft);padding-left:0;">' + esc(Z('menu.equip')) + '</div>' + eq +
        '<div class="row" style="justify-content:space-between;border-top:1px solid #00000018;padding-top:7px;margin-top:auto;"><span style="color:var(--ink-soft);font-weight:700;font-size:12px;">' + esc(Z('menu.accuracy')) + '</span><span style="font-weight:800;font-size:13px;color:var(--ink);">' + (qs.totalAsked ? qs.totalCorrect + '/' + qs.totalAsked + ' (' + acc + '%)' : '—') + '</span></div>' +
      '</div>' +
    '</div></div>';
  }

  function itemsBody(ms, st) {
    var list = ms.getConsumableItems();
    var h = '<div class="body"><div class="zc pad stack g10 grid2"><div class="eyebrow">' + esc(Z('menu.items')) + '</div>';
    if (!list.length) h += '<div class="card" style="opacity:.7;justify-content:center;cursor:default;"><div class="t" style="flex:none;"><div class="n">—</div></div></div>';
    for (var i = 0; i < list.length; i++) {
      var it = find(list[i].itemId);
      var sel = (ms.listIndex === i);
      h += '<div class="card' + (sel ? ' sel' : '') + '" data-act="item" data-i="' + i + '">' +
        '<div class="ic">' + itemIcon(it) + '</div>' +
        '<div class="t"><div class="n">' + esc(Z(it.nameKey)) + '</div><div class="d">' + esc(Z(it.descriptionKey)) + '</div></div>' +
        '<div class="qty">×' + list[i].quantity + '</div></div>';
    }
    return h + '</div></div>';
  }

  function equipBody(ms, p, st) {
    equipVisitEnter();                       // clears the dot; the pills come from the snapshot
    var filter = ms.equipTypeFilter || 'weapon';
    var h = '<div class="body"><div class="zc pad stack g10 grid2"><div class="eyebrow">' + esc(Z('menu.equip')) + '</div>';
    // equipped slots panel
    // UE-06 (day 4): the five slot rows were 29 px tall with a 33 px pitch. `.eqslot` makes each a
    // 48 px target (ui-overhaul.css); the panel gives up its row gap and most of its padding for it.
    var d4eq = d4On();   // qok-d4-ui=0: the rows as they were (29 px, 13 px text)
    h += d4eq ? '<div class="panel span2" style="padding:5px 6px;display:flex;flex-direction:column;gap:0;">' : '<div class="panel span2" style="padding:11px 13px;display:flex;flex-direction:column;gap:4px;">';
    for (var s = 0; s < SLOTS.length; s++) {
      var slot = SLOTS[s], id = st.equipment[slot];
      var sel = (ms.equipMode === 'equipped' && s === ms.equipSlotIndex);
      var nm = id ? Z(find(id).nameKey) : '—';
      var dat = id ? find(id) : null;
      var statStr = '';
      if (dat && dat.stats) {
        if (dat.stats.atk) statStr += ' +' + dat.stats.atk + T3(' ', '', '') + Z('menu.atk');
        if (dat.stats.def) statStr += ' +' + dat.stats.def + T3(' ', '', '') + Z('menu.def');
      }
      if (!d4eq) {
        h += '<div class="row" data-act="equipSlot" data-i="' + s + '" style="justify-content:space-between;padding:5px 6px;border-radius:8px;cursor:pointer;' + (sel ? 'background:var(--gold-glow);outline:2px solid var(--gold);' : '') + '">' +
          '<span class="row" style="gap:7px;font-weight:800;font-size:13px;color:' + (sel ? 'var(--ink)' : 'var(--ink-soft)') + ';">' + catIcon(slot, 18) + esc(Z(SLOT_KEY[slot])) + '</span>' +
          '<span style="font-weight:800;font-size:13px;color:' + (id ? 'var(--ink)' : 'var(--ink-soft)') + ';">' + esc(nm) + '<span style="color:#1f8a44;font-weight:800;">' + esc(statStr) + '</span></span></div>';
        continue;
      }
      h += '<div class="row eqslot" data-act="equipSlot" data-i="' + s + '" style="' + (sel ? 'background:var(--gold-glow);outline:2px solid var(--gold);outline-offset:-2px;' : '') + '">' +
        '<span class="row" style="gap:9px;font-weight:800;font-size:15px;color:' + (sel ? 'var(--ink)' : 'var(--ink-soft)') + ';">' + catIcon(slot, 22) + esc(Z(SLOT_KEY[slot])) + '</span>' +
        '<span style="font-weight:800;font-size:14px;text-align:right;min-width:0;color:' + (id ? 'var(--ink)' : 'var(--ink-soft)') + ';">' + esc(nm) + '<span style="color:var(--emerald);font-weight:800;">' + esc(statStr) + '</span></span></div>';
    }
    h += '</div>';
    // owned header + type filter
    h += '<div class="row span2" style="gap:6px;"><b class="ownedhd" style="font-size:11px;color:var(--gold);font-weight:800;flex:1;">' + esc(Z('equip.owned')) + '</b></div>';
    h += '<div class="seg segcat span2">';
    var upgradeTypes = equipUpgradeTypes();
    for (var f = 0; f < SLOTS.length; f++) {
      var filterType = SLOTS[f], filterDot = upgradeTypes[filterType] ? '<i class="newdot filterdot"></i>' : '';
      h += '<b class="' + (filterType === filter ? 'on' : '') + '" data-act="equipFilter" data-type="' + filterType + '">' + catIcon(filterType, 20) + '<span>' + esc(Z(SLOT_KEY[filterType])) + '</span>' + filterDot + '</b>';
    }
    h += '</div>';
    // inventory list
    var inv = ms.getEquipInventoryItems();
    if (!inv.length) {
      h += '<div class="card" style="opacity:.7;justify-content:center;cursor:default;"><div class="t" style="flex:none;"><div class="n">—</div></div></div>';
    } else {
      for (var k = 0; k < inv.length; k++) {
        var idt = find(inv[k].itemId);
        var isel = (ms.equipMode === 'inventory' && k === ms.equipInventoryIndex);
        var curEqId = st.equipment[idt.type], curEq = curEqId ? find(curEqId) : null;
        var atkV = idt.stats ? idt.stats.atk : undefined, defV = idt.stats ? idt.stats.def : undefined;
        var newVal = atkV !== undefined ? atkV : (defV !== undefined ? defV : 0);
        var oldVal = atkV !== undefined ? (curEq && curEq.stats && curEq.stats.atk || 0) : (defV !== undefined ? (curEq && curEq.stats && curEq.stats.def || 0) : 0);
        var d = newVal - oldVal;
        var dHtml = d > 0 ? '<div class="delta-up">▲ +' + d + '</div>' : (d < 0 ? '<div class="delta-dn">▼ ' + d + '</div>' : '');
        var ss = (atkV !== undefined ? '+' + atkV + T3(' ', '', '') + Z('menu.atk') : '') + (defV !== undefined ? ' +' + defV + T3(' ', '', '') + Z('menu.def') : '');
        // NOT Z('equip.new'): that key is in no locale table and not in the frozen bundle, so the
        // shipped translate would answer "[equip.new]" and print it -- the same defect the villager
        // names had. A local literal has no key to miss.
        // UJ-09 (day 4): Japanese showed the Latin "NEW", which a kana-mode reader may not read.
        var newPill = isNewThisVisit(idt.id) ? '<span class="newpill">' + T3('New', 'あたらしい', '新しい') + '</span>' : '';
        h += '<div class="card' + (isel ? ' sel' : '') + '" data-act="equipInv" data-i="' + k + '">' +
          '<div class="ic">' + itemIcon(idt) + '</div>' +
          '<div class="t"><div class="n">' + esc(Z(idt.nameKey)) + newPill + '</div><div class="d">' + esc(ss) + '</div></div>' + dHtml + '</div>';
      }
    }
    return h + '</div></div>';
  }

  // UE-17 (day 4): Sound and Volume shared the speaker. Sound keeps it (crossed out when off);
  // Volume is the rising bars, and its row dims while Sound is off because it does nothing then.
  var SETTING_ICON = { difficulty: 'gauge', language: 'globe', kanji: 'text', timer: 'clock', sound: 'speaker', volume: 'volbars', controlOrientation: 'dpad' };
  // Owner-reported gap (TestFlight build 29): Settings had no way back to the title screen.
  // ms.settingsList is a bundle getter (difficulty/language/kanji/timer/sound/volume/controlOrientation
  // only) and cannot be edited, so the "return to title" row is DOM-only, appended after the grid,
  // and its own two-step confirm is local module state (settingsQuitConfirm) rather than bundle state.
  // Confirmed against the bundle (tt.saveGame() call sites): the game saves ONLY at save points and at
  // certain dungeon boss/crystal-entrance triggers (tt.autoSave() fires only on first boss-encounter
  // flags) -- there is no continuous autosave -- so "progress since your last save point" is the
  // accurate loss, not a blanket "your data will not be saved".
  var settingsQuitConfirm = false;
  function settingsQuitConfirmBody() {
    var heading = isJa() ? J('タイトルへ もどりますか？', 'タイトルへ 戻りますか？') : 'Return to Title?';
    // Returning to the title auto saves first (save slots, 2026-11-04), so nothing is lost.
    var warn = isJa()
      ? (kanji() ? '冒険は オートセーブされます。' : 'ぼうけんは オートセーブされます。')
      : 'Your adventure will be auto saved.';
    return '<div class="body"><div class="zc pad stack g10" style="padding-top:14px;">' +
      '<div class="scene-h">' + esc(heading) + '</div>' +
      '<div class="panel" style="padding:16px;text-align:center;font-weight:700;color:var(--ink-soft);font-size:14px;line-height:1.5;">' + esc(warn) + '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px;">' +
        // UE-21 (day 4), one colour rule on every dialog: gold = the action asked for, green = confirm
        // and spend (Buy, Heal), outline = cancel. Back was green here, as if it spent something.
        // qok-d4-ui=0: the colours before day 4 (Back green, Title Screen outlined).
        '<button class="btn ' + (d4On() ? 'btn-slate' : 'btn-em') + '" data-act="quitCancel">' + esc(Z('settings.back')) + '</button>' +
        '<button class="btn ' + (d4On() ? 'btn-gold' : 'btn-slate') + '" data-act="quitConfirm">' + esc(Z('gameover.title_screen')) + '</button>' +
      '</div>' +
    '</div></div>';
  }
  // ---- TESTERS JUMP (testers only; window.__QOK_TESTERS__ at the top of this file) ----
  // Settings > "Testers: Jump to…" > act > place > point. A point is a hero record from the honest
  // grade-3 player at that spot of the story (acts-hifi/jump-points.json, written by
  // scripts/auto/jump/build.cjs). Picking one auto saves the current adventure, goes to the title and
  // Continues into the record (__QOK_SAVES__.testerContinue): the player's own slots are not written.
  var jumpView = null, jumpData = null, jumpLoad = 0;      // jumpLoad: 0 never, 1 loading, 2 ready, 3 failed
  function testersOn() {
    if (window.__QOK_TESTERS__ === true) return true;
    try { return window.localStorage.getItem('qok-testers') === '1'; } catch (e) { return false; }
  }
  function jumpFetch() {
    if (jumpLoad === 1 || jumpLoad === 2 || !testersOn()) return;
    jumpLoad = 1;
    try {      // XHR as acts-runtime.js loads its manifest (the same file:// / capacitor:// paths)
      var x = new XMLHttpRequest();
      x.open('GET', 'acts-hifi/jump-points.json', true);
      x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (e) {} if (d && d.acts && d.records) { jumpData = d; jumpLoad = 2; } else jumpLoad = 3; lastSig = null; };
      x.onerror = function () { jumpLoad = 3; lastSig = null; };
      x.send();
    } catch (e) { jumpLoad = 3; }
  }
  function jumpActName(a) { return T3('Act ' + a.act, 'だい' + a.act + 'しょう', '第' + a.act + '章'); }
  function jumpPlaceName(pl) {
    var SV = window.__QOK_SAVES__, f = {}, n = '';
    if (pl.hosted) f['acts.town.' + pl.hosted] = true;
    try { n = SV ? SV.placeName({ mapId: pl.map, floor: 1 }, f) : ''; } catch (e) { n = ''; }
    return n || pl.id;
  }
  function jumpPointLabel(pl, pt) {
    var n = jumpPlaceName(pl);
    if (pt.kind === 'gate') return n;
    if (pt.kind === 'entrance') return n + ' ' + T3('Entrance', 'いりぐち', '入口');
    if (pt.kind === 'boss') return n + ' ' + T3('Boss door', 'ボスの まえ', 'ボスの 前');
    return pt.single ? n : n + ' ' + (pt.tower ? '' : 'B') + pt.floor + 'F';
  }
  function jumpRow(act, i, label, val) {
    return '<div class="setrow" data-act="' + act + '" data-i="' + i + '"><span class="lab">' + esc(label) + '</span><span class="val">' + esc(val || '›') + '</span></div>';
  }
  function jumpBody() {
    var v = jumpView, h = '<div class="body"><div class="zc pad stack g8"><div class="eyebrow">' + esc(T3('Testers', 'テスター', 'テスター')) + '</div>', i;
    var acts = jumpData && jumpData.acts || [], a = v.act != null ? acts[v.act] : null, pl = a && v.place != null ? a.places[v.place] : null;
    if (jumpLoad !== 2) {
      h += '<div class="scene-h">' + esc(T3('Jump to', 'ジャンプさき', 'ジャンプ先')) + '</div>' +
        '<div class="scene-s">' + esc(jumpLoad === 3 ? T3('Could not load the list.', 'リストを よみこめません。', 'リストを 読み込めません。') : '…') + '</div>';
    } else if (v.lvl === 'points' && pl) {
      h += '<div class="scene-h">' + esc(jumpPlaceName(pl)) + '</div>';
      for (i = 0; i < pl.points.length; i++) h += jumpRow('jumpPoint', i, jumpPointLabel(pl, pl.points[i]));
    } else if (v.lvl === 'places' && a) {
      h += '<div class="scene-h">' + esc(jumpActName(a)) + '</div>';
      for (i = 0; i < a.places.length; i++) h += jumpRow('jumpPlace', i, jumpPlaceName(a.places[i]), a.places[i].kind === 'town' ? T3('Gate', 'もん', '門') : '›');
    } else {
      h += '<div class="scene-h">' + esc(T3('Jump to', 'ジャンプさき', 'ジャンプ先')) + '</div>' +
        '<div class="scene-s">' + esc(T3('Your own saves stay as they are.', 'じぶんの セーブは そのまま です。', '自分の セーブは そのまま です。')) + '</div>';
      for (i = 0; i < acts.length; i++) h += jumpRow('jumpAct', i, jumpActName(acts[i]));
    }
    return h + '<button class="btn btn-slate" data-act="jumpBack" style="width:100%;font-weight:800;margin-top:8px;">' + esc(T3('Back', 'もどる', '戻る')) + '</button></div></div>';
  }
  function jumpSig() { return jumpView ? (jumpView.lvl + ':' + jumpView.act + ':' + jumpView.place + ':' + jumpLoad) : '-'; }
  function jumpGo(pt) {
    var SV = window.__QOK_SAVES__, ms = getScene('MenuScene'), st = pstate();
    if (!SV || !SV.testerContinue || !ms || !jumpData || !pt) return;
    var p = JSON.parse(JSON.stringify(jumpData.records[pt.r])), k;
    if (st) {        // the tester's own name, look, language and sound come along; the rest is the record's
      p.name = st.name || p.name; p.heroColor = st.heroColor || p.heroColor; p.locale = st.locale || p.locale;
      p.kanjiMode = !!st.kanjiMode; p.soundEnabled = st.soundEnabled !== false; if (typeof st.masterVolume === 'number') p.masterVolume = st.masterVolume;
    }
    p.position = { mapId: pt.pos.mapId, x: pt.pos.x, y: pt.pos.y, floor: pt.pos.floor || 1 };
    for (k in (pt.flags || {})) p.storyFlags[k] = pt.flags[k];
    var raw = JSON.stringify({ version: 4, timestamp: Date.now(), player: p, playtime: 0, quizStats: {} });
    jumpView = null; settingsQuitConfirm = false; titleView = 'landing';
    try { SV.autoSaveNow(true); } catch (e) {}
    window.__QOK_JUMP_LAST__ = { id: pt.id, pos: p.position, at: Date.now() };
    ms.scene.stop('WorldMapScene');
    ms.scene.start('TitleScene');
    var t0 = Date.now();
    (function wait() {
      if (Date.now() - t0 > 30000) return;
      var ts = getScene('TitleScene'), c = window.__QOK_COVER__, boot = false;
      try { boot = !!(c && c.phase && c.phase() === 'boot'); } catch (e) {}
      if (ts && sceneActive('TitleScene') && ts.menuItems && ts.menuItems.length && !boot) { SV.testerContinue(raw); return; }
      setTimeout(wait, 100);
    })();
  }
  function routeJump(act, i) {
    var v = jumpView, acts = jumpData && jumpData.acts || [];
    if (act === 'jumpOpen') { jumpView = { lvl: 'acts' }; jumpFetch(); return true; }
    if (!v) return false;
    if (act === 'jumpBack') { jumpView = v.lvl === 'points' ? { lvl: 'places', act: v.act } : v.lvl === 'places' ? { lvl: 'acts' } : null; return true; }
    if (act === 'jumpAct' && acts[i]) { jumpView = { lvl: 'places', act: i }; return true; }
    var a = acts[v.act];
    if (act === 'jumpPlace' && a && a.places[i]) {
      var pl = a.places[i];
      if (pl.kind === 'town') jumpGo(pl.points[0]); else jumpView = { lvl: 'points', act: v.act, place: i };
      return true;
    }
    if (act === 'jumpPoint' && a && a.places[v.place] && a.places[v.place].points[i]) { jumpGo(a.places[v.place].points[i]); return true; }
    return false;
  }

  // ---- PRIVACY (App Store guideline 5.1.1(i): the policy must be easy to open inside the app) ----
  // Settings > Privacy opens this short policy in the menu's own frame: text in the build, no links, no
  // network. Every line states what the code does, so a change that stores or sends something new must
  // change the words here, on the hosted page and in App Store Connect together. The view belongs to one
  // opening of the menu (privacyAt), so it is never still open the next time the menu is.
  var privacyAt = null;
  function privacyOn(ms) {
    try { return privacyAt !== null && !!ms && ms.currentTab === 'settings' && ms.sys.settings.startTime === privacyAt; } catch (e) { return false; }
  }
  function privacyLines() {
    return [
      [T3('Saved on this device only', 'この たんまつ だけに ほぞん します', 'この端末だけに保存します'),
        T3('Your adventures, the hero’s name, settings and quiz results stay on this device. We can’t see them.',
          'ぼうけんの きろく、ゆうしゃの なまえ、せってい、クイズの けっかは、この たんまつの なかに のこります。わたしたちが みることは できません。',
          '冒険の記録、勇者の名前、設定、クイズの結果は、この端末の中に残ります。私たちが見ることはできません。')],
      [T3('Nothing is sent to us', 'わたしたちに おくられる ものは ありません', '私たちに送られるものはありません'),
        T3('The game works without the internet. It has no ads, purchases, accounts, chat or tracking.',
          'ゲームは インターネットなしで あそべます。こうこく、かきん、アカウント、チャット、こうどうの ついせきは ありません。',
          'ゲームはインターネットなしで遊べます。広告、課金、アカウント、チャット、行動の追跡はありません。')],
      [T3('No camera, microphone or location', 'カメラ、マイク、いちじょうほうは つかいません', 'カメラ、マイク、位置情報は使いません'),
        T3('The game never asks for them, or for your photos or contacts.',
          'しゃしんや れんらくさきも つかいません。',
          '写真や連絡先も使いません。')],
      [T3('Deleting your data', 'データの けしかた', 'データの消し方'),
        T3('To delete one adventure, choose it on the title screen and tap Delete. Deleting the app deletes everything on this device. If your device is backed up, your own backup may keep a copy.',
          'ぼうけんを ひとつ けすには、タイトルがめんで えらんで「けす」を おします。アプリを さくじょすると、この たんまつの データは すべて きえます。たんまつの バックアップを とっている ばあいは、そこに のこることが あります。',
          '冒険を一つ消すには、タイトル画面で選んで「消す」を押します。アプリを削除すると、この端末のデータはすべて消えます。端末のバックアップを取っている場合は、そこに残ることがあります。')]
    ];
  }
  function privacyBody() {
    var L = privacyLines(), h = '<div class="priv"><div class="body"><div class="zc pad stack g10">' +
      '<div class="scene-h">' + esc(T3('Privacy', 'プライバシー', 'プライバシー')) + '</div>' +
      '<div class="panel priv-lead">' + use('lock') + '<b>' + esc(T3('This game does not collect any information about you or your child.',
        'この ゲームは、おこさまや ほごしゃの かたの じょうほうを、いっさい あつめません。',
        'このゲームは、お子さまや保護者の方の情報を、一切集めません。')) + '</b></div>';
    for (var i = 0; i < L.length; i++) h += '<div class="priv-sec"><h3>' + esc(L[i][0]) + '</h3><p>' + esc(L[i][1]) + '</p></div>';
    return h + '</div></div><div class="zc pad priv-foot"><button class="btn btn-gold" data-act="privClose">' + esc(T3('Close', 'とじる', '閉じる')) + '</button></div></div>';
  }

  function settingsBody(ms, st) {
    if (privacyOn(ms)) return privacyBody();
    if (jumpView && testersOn()) return jumpBody();
    if (settingsQuitConfirm) return settingsQuitConfirmBody();
    var listArr = ms.settingsList;
    var h = '<div class="body"><div class="zc pad stack g8 grid2"><div class="eyebrow">' + esc(Z('menu.settings')) + '</div>';
    for (var i = 0; i < listArr.length; i++) {
      var key = listArr[i], sel = (ms.listIndex === i), ctrl = '', lab = '';
      // D01 (explorer, day 4): the grade is fixed after New Game (bundle, by design), so this row is
      // information: no chevron, no tap action, no pressed state (class "info", and no data-act below).
      if (key === 'difficulty') { lab = Z('settings.difficulty'); ctrl = '<span class="val">' + esc(Z('grade.' + st.quizDifficulty)) + '</span>'; }
      else if (key === 'language') {
        lab = Z('settings.language');
        ctrl = '<div class="toggle" style="pointer-events:none;"><span class="' + (!isJa() ? 'on' : '') + '">English</span><span class="' + (isJa() ? 'on' : '') + '">日本語</span></div>';
      } else if (key === 'kanji') {
        if (kanaLegacy()) { lab = st.kanjiMode ? '文字' : 'もじ'; ctrl = '<span class="val">' + (st.kanjiMode ? '難しい' : 'かんたん') + '</span>'; }
        else { lab = 'ふりがな'; ctrl = '<div class="switch ' + (furiPref() ? 'on' : '') + '" style="pointer-events:none;"></div>'; }
      } else if (key === 'timer') {
        lab = Z('settings.timer'); ctrl = '<div class="switch ' + (st.timerEnabled ? 'on' : '') + '" style="pointer-events:none;"></div>';
      } else if (key === 'sound') {
        lab = Z('settings.sound'); ctrl = '<div class="switch ' + (st.soundEnabled ? 'on' : '') + '" style="pointer-events:none;"></div>';
      } else if (key === 'volume') {
        lab = Z('settings.volume'); var v = Math.round((st.masterVolume || 0) * 100);
        ctrl = '<input id="qok-volume" data-native="1" type="range" min="0" max="100" step="1" value="' + v + '" aria-label="' + esc(lab) + '"><span id="qok-volume-value" class="val" style="min-width:42px;text-align:right;">' + v + '%</span>';
      } else if (key === 'controlOrientation') {
        lab = isJa() ? (st.kanjiMode ? '操作ボタン' : 'そうさボタン') : 'Controls';
        var ori = (window.localStorage && localStorage.getItem('eduControlOrientation')) || 'right';
        // UE-17 (day 4): three bare glyphs (◀ ● ▶) said nothing about the joystick's side, and a tap
        // anywhere only stepped to the next one. Each position is a word and its own button now
        // (routeMenu 'ctrlSide'); a tap on the rest of the row still steps, as the keyboard does.
        ctrl = '<div class="seg ctrlseg">' +
          '<b class="' + (ori === 'left' ? 'on' : '') + '" data-act="ctrlSide" data-side="left">' + esc(T3('Left', 'ひだり', '左')) + '</b>' +
          '<b class="' + (ori === 'center' ? 'on' : '') + '" data-act="ctrlSide" data-side="center">' + esc(T3('Middle', 'まんなか', '真ん中')) + '</b>' +
          '<b class="' + (ori === 'right' ? 'on' : '') + '" data-act="ctrlSide" data-side="right">' + esc(T3('Right', 'みぎ', '右')) + '</b></div>';
      }
      var d4s = d4On();
      if (!d4s) {   // qok-d4-ui=0: the rows before day 4 (grade row with its chevron and its tap, the glyph segment, one speaker icon, no dimming)
        if (key === 'difficulty') ctrl = '<span class="val">' + esc(Z('grade.' + st.quizDifficulty)) + ' ›</span>';
        else if (key === 'controlOrientation') ctrl = '<div class="seg" style="pointer-events:none;flex:1;max-width:230px;"><b class="' + (ori === 'left' ? 'on' : '') + '">◀</b><b class="' + (ori === 'center' ? 'on' : '') + '">●</b><b class="' + (ori === 'right' ? 'on' : '') + '">▶</b></div>';
      }
      var sp = (key === 'volume' || key === 'controlOrientation') ? ' span2' : '';
      var icon = (d4s && key === 'sound' && !st.soundEnabled) ? 'speakeroff' : ((!d4s && key === 'volume') ? 'speaker' : (SETTING_ICON[key] || 'gear'));
      var dim = (d4s && key === 'volume' && !st.soundEnabled) ? ' dim' : '';
      var info = d4s && key === 'difficulty';
      h += '<div class="setrow' + (sel ? ' sel' : '') + sp + dim + (info ? ' info"' : '" data-act="setting" data-i="' + i + '"') + '><span class="lab">' + use(icon) + esc(lab) + '</span>' + ctrl + '</div>';
    }
    h += '<div class="setrow span2" data-act="privOpen"><span class="lab">' + use('lock') + esc(T3('Privacy', 'プライバシー', 'プライバシー')) + '</span><span class="val">›</span></div>';
    if (testersOn()) h += '<div class="setrow span2" data-act="jumpOpen"><span class="lab">' + use('arrow') + esc(T3('Testers: Jump to…', 'テスター：ジャンプ…', 'テスター：ジャンプ…')) + '</span><span class="val">›</span></div>';
    return h + '</div>' +
      '<div class="zc pad" style="padding-top:0;">' +
        // The "Performance readout" switch that used to sit here is gone (owner, 2026-11-04: the
        // debug box appeared on his phone after an accidental tap). index.html no longer honours the
        // flag at all, so the box cannot come back from an old setting either.
        '<button class="btn btn-slate" data-act="quitAsk" style="width:100%;font-weight:800;margin-top:8px;">' + esc(Z('gameover.title_screen')) + '</button>' +
      '</div>' +
    '</div>';
  }

  // ---- item-use toast ----
  // MenuScene.useItem() DOES work (applies the effect + decrements), but its feedback
  // (showItemMessage: "X used / healed Y", "already full", "can't use here") is a Phaser
  // popup hidden under the overlay -> at full HP nothing seems to happen. Surface it as a
  // DOM toast so the user sees the result.
  var _itemSeq = 0, _itemShown = 0, _itemMsg = '';
  function patchItemMsg(ms) {
    if (!ms || ms.__qokItemPatched || typeof ms.showItemMessage !== 'function') return;
    ms.__qokItemPatched = true;
    var orig = ms.showItemMessage.bind(ms);
    ms.showItemMessage = function (txt) { try { _itemMsg = String(txt == null ? '' : txt); _itemSeq++; } catch (e) {} return orig(txt); };
  }
  function showToast(text, host) {
    if (!(host || fx) || !text) return;
    var t = document.createElement('div'); t.className = 'qok-toast'; t.textContent = text;
    (host || fx).appendChild(t);
    setTimeout(function () { try { t.remove(); } catch (e) {} }, 1900);
    return t;
  }
  // Frozen quest notifications live on the suppressed Phaser scene while a painted town
  // is active. Mirror its exact live text once, using the existing toast presentation.
  var townQuestSource = null, townQuestToast = null;
  function runTownQuestToast() {
    var wm = getScene('WorldMapScene');
    // UJ-04 (day 4): the same toast serves the FIELD. There the bundle's banner is canvas text at
    // the top of the view, so the DOM HUD drew over it: the HP chip and minimap hid its first
    // characters and the compass its end. While the DOM HUD is up the canvas banner is hidden and
    // its words are shown the way a town already shows them.
    var fieldHud = d4On() && !!(fieldRoot && fieldRoot.classList.contains('active'));   // qok-d4-ui=0: the canvas banner stays, towns only get the toast
    var active = (fieldHud || document.body.classList.contains('act1-hifi-active')) && sceneActive('WorldMapScene');
    var source = wm && wm.questNotifText;
    if (fieldHud && source && source.scene) {
      try { source.setVisible(false); if (wm.questNotifBg && wm.questNotifBg.setVisible) wm.questNotifBg.setVisible(false); } catch (eq) {}
    }
    if (!active || !source || !source.scene || !source.text) {
      if (townQuestToast) townQuestToast.remove();
      townQuestToast = null;
      if (!source || !source.scene) townQuestSource = null;
      return;
    }
    if (source === townQuestSource) return;
    if (townQuestToast) townQuestToast.remove();
    townQuestSource = source;
    townQuestToast = showToast(String(source.text), document.body);
    if (townQuestToast) {
      townQuestToast.id = 'qok-town-quest-toast';
      // This toast lives outside #qok-ui; preserve its current theme rather than
      // depending on custom properties scoped to that hidden overlay ancestor.
      var theme = getComputedStyle(root);
      ['--ink', '--font', '--gold-line'].forEach(function (name) {
        townQuestToast.style.setProperty(name, theme.getPropertyValue(name));
      });
    }
  }
  /* THE TOWN'S TALK PILL IS A 48 px TARGET (day 4, design review UE-06). "Talk to Elder Rowan" /
     "Shop" / "Save" is the only way to act in a town on a phone and it measured 38 px tall. The
     pill belongs to the town page (act1-hifi/town.html, a same-origin frame), which this layer
     does not edit: one small style element is added to the frame's document instead, once per
     frame load. It keeps the pill's bottom edge where the town put it (clear of the stick), so it
     grows upward. localStorage['qok-town-pill48']='0' leaves the town's own size.
     The dungeon's twin of this pill (#a1mInteract) gets the same size in ui-overhaul.css. */
  var townPillDoc = null;
  function syncTownPill() {
    if (!document.body.classList.contains('act1-hifi-active')) return;
    var f = document.querySelector('#act1-hifi-preserved-root iframe'), doc = null;
    try { doc = f && f.contentDocument; } catch (e) { doc = null; }
    if (!doc || doc === townPillDoc || !doc.head || !doc.getElementById('prompt')) return;
    townPillDoc = doc;
    try { if (localStorage.getItem('qok-town-pill48') === '0') return; } catch (e2) {}
    if (doc.getElementById('qok-town-pill48')) return;
    var s = doc.createElement('style'); s.id = 'qok-town-pill48';
    s.textContent = '#prompt{min-height:48px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding-top:0;padding-bottom:0;font-size:16px;}';
    doc.head.appendChild(s);
  }
  function runItemToast(ms) {
    patchItemMsg(ms);
    if (_itemSeq === _itemShown) return;
    _itemShown = _itemSeq;
    if (_itemMsg) showToast(_itemMsg);
  }
  function renderMenu() {
    var ms = getScene('MenuScene'), p = player(), st = pstate();
    if (!ms || !p || !st) return;
    // a field tab was tapped → open the menu directly on that tab
    if (pendingTab != null && ms.tabs && ms.tabs[pendingTab]) { jumpView = null; ms.tabIndex = pendingTab; ms.currentTab = ms.tabs[pendingTab]; ms.listIndex = 0; pendingTab = null; }
    var tab = ms.currentTab || 'status';
    var body;
    if (tab === 'items') body = itemsBody(ms, st);
    else if (tab === 'equip') body = equipBody(ms, p, st);
    else if (tab === 'settings') body = settingsBody(ms, st);
    else body = statusBody(p, st);

    // signature — include everything the render depends on
    var invSig = st.inventory.map(function (x) { return x.itemId + ':' + x.quantity; }).join(',');
    var eqSig = SLOTS.map(function (s) { return st.equipment[s] || '-'; }).join(',');
    var upgradeSig = equipUpgradeIds().join(',');
    var qs = GS().quizManager ? GS().quizManager.getStats() : { totalAsked: 0, totalCorrect: 0 };
    var sig = 'menu|' + tab + '|' + ms.listIndex + '|' + ms.equipMode + '|' + ms.equipSlotIndex + '|' + ms.equipInventoryIndex + '|' + (ms.equipTypeFilter || '') +
      '|' + st.hp + '/' + p.totalMaxHp + '|atk' + p.totalAtk + '|def' + p.totalDef + '|spd' + st.spd + '|g' + st.gold + '|lv' + st.level + '|xp' + st.exp +
      '|' + invSig + '|' + eqSig + '|up' + upgradeSig + '|' + locale() + '|t' + st.timerEnabled + '|s' + st.soundEnabled + '|v' + (draggingVolume ? 'drag' : st.masterVolume) + '|k' + st.kanjiMode + '|f' + furiPref() + '|d' + st.quizDifficulty +
      '|q' + qs.totalCorrect + '/' + qs.totalAsked + '|o' + ((window.localStorage && localStorage.getItem('eduControlOrientation')) || 'right') +
      '|psn' + (st.poisonedUntil && st.poisonedUntil > Date.now() ? 1 : 0) + '|qc' + (settingsQuitConfirm ? 1 : 0) + '|pv' + (privacyOn(ms) ? 1 : 0) + '|jv' + jumpSig();

    activate('menu', false);
    paint(topbar(p, st) + body + tabbar(tab), sig);
    runItemToast(ms); // surface item-use feedback (hidden Phaser popup) as a DOM toast
  }

  // ============================================================
  //  SHOP
  // ============================================================
  function shopSellList() {
    var st = pstate();
    return st.inventory.filter(function (x) { var d = find(x.itemId); return d && !d.unsellable && d.type !== 'key'; });
  }
  function renderShop() {
    var ss = getScene('ShopScene'), st = pstate(), q = QOK();
    if (!ss || !st || !q) return;
    var shops = q.shops || {};
    var shop = shops[ss.shopId] || { items: [] };
    var mode = ss.mode || 'menu';
    var EQ = ['weapon', 'armor', 'shield', 'helmet', 'accessory'];

    var shopTitle = Z('map.' + ss.shopId);
    if (!shopTitle || shopTitle.charAt(0) === '[') shopTitle = '';
    // NO AVATAR. It rendered the bundle's `shopkeeper` TEXTURE, which is the pre-2026-08-24
    // shopkeeper -- the old artwork, still sitting in the frozen bundle and now three redraws
    // behind the NPC the player is standing in front of. OWNER, build 64: "The shop keeper icon is
    // not needed on the shop menu. This is the old shopkeeper artwork." Dropping it is also the
    // only fix that cannot go stale again: there is no second copy of the art to keep in step.
    // `.topbar` is a flexbox and `.who` is the flex:1 child, so the title simply moves left.
    var h = '<div class="topbar">' +
      '<div class="who" style="min-width:0;">' +
        // UE-04 / UJ-12 (day 4): the title's line box was shorter than its glyphs (tails of "g" cut
        // flat) and the greeting sat 0 px under it at 10 px; both are set in ui-overhaul.css now.
        (shopTitle ? '<div class="nm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(shopTitle) + '</div>' : '') +
        // 22 Dec 2026: "Bought Chain Mail!" was the list's last row, under the sticky Done button in every full shop: nobody saw it.
        // What just happened stands in the greeting's place, always on screen.
        (ss.message ? '<div class="lv shop-greet" role="status" style="color:var(--gold);font-weight:700;">' + esc(ss.message) + '</div>' : '<div class="lv shop-greet">' + esc(Z('shop.welcome')) + '</div>') +
      '</div>' +
      '<div class="coins">◎ ' + st.gold + '</div>' +
      '<button class="xbtn" data-act="shopLeave" aria-label="Close">✕</button></div>';

    h += '<div class="body"><div class="zc pad stack g8 grid2">';
    // mode seg (treat the shop's initial 'menu' state as the default Buy view)
    h += '<div class="seg shopseg span2" style="margin-bottom:2px;">' +
      '<b class="' + (mode !== 'sell' ? 'on' : '') + '" data-act="shopMode" data-mode="buy">' + esc(Z('shop.buy')) + '</b>' +
      '<b class="' + (mode === 'sell' ? 'on' : '') + '" data-act="shopMode" data-mode="sell">' + esc(Z('shop.sell')) + '</b>' +
      '<b data-act="shopLeave">' + esc(Z('shop.leave')) + '</b></div>';

    if (mode === 'sell') {
      var sl = shopSellList();
      if (!sl.length) h += '<div class="card" style="opacity:.7;justify-content:center;cursor:default;"><div class="t" style="flex:none;"><div class="n">' + esc(Z('shop.noItemsToSell')) + '</div></div></div>';
      for (var s = 0; s < sl.length; s++) {
        var sit = find(sl[s].itemId), ssel = (ss.listIndex === s);
        h += '<div class="card' + (ssel ? ' sel' : '') + '" data-act="shopSell" data-i="' + s + '">' +
          '<div class="ic">' + itemIcon(sit) + '</div>' +
          '<div class="t"><div class="n">' + esc(Z(sit.nameKey)) + ' ×' + sl[s].quantity + '</div><div class="d">' + esc(Z(sit.descriptionKey)) + '</div></div>' +
          (d4On() ? '<div class="pill price">' : '<div class="pill" style="background:#e0b75726;color:#8a6a26;">') + sit.sellPrice + ' G</div></div>';   // qok-d4-ui=0: the old wash
      }
    } else {
      // buy (default)
      for (var i = 0; i < shop.items.length; i++) {
        var it = find(shop.items[i]); if (!it) continue;
        var sel = (mode === 'buy' && ss.listIndex === i);
        var isEq = EQ.indexOf(it.type) >= 0;
        var ownedInv = (player() && player().getItemCount) ? player().getItemCount(shop.items[i]) : 0;
        var ownedEq = (isEq && st.equipment[it.type] === shop.items[i]) ? 1 : 0;
        var owned = ownedInv + ownedEq;
        var blocked = isEq && owned > 0;
        var afford = st.gold >= it.buyPrice;
        var statStr = '';
        if (it.stats) { for (var k in it.stats) statStr += '+' + it.stats[k] + T3(' ', '', '') + statLabel(k) + ' '; }   // census m7: was k.toUpperCase(), English ATK/DEF in Japanese
        var cnt = '';
        if (!isEq && owned > 0) cnt = '<div class="cnt">' + Z('shop.ownedEquip') + ' ×' + owned + '</div>';
        // UE-14 / UJ-12 (day 4): the price was dim gold on a 15% gold wash (#8a6a26 on charcoal, about
        // 3:1), the lowest-contrast text on the screen. `.pill.price` is the Items tab's solid count pill.
        var price = blocked ? '<div class="pill" style="background:#ffffff0f;color:var(--ink-soft);">' + esc(Z('shop.ownedEquip')) + '</div>' : '<div class="pill price' + (afford ? '' : ' no') + '">' + it.buyPrice + ' G</div>';
        if (!d4On()) price = blocked ? '<div class="pill" style="background:#00000014;color:var(--ink-soft);">' + esc(Z('shop.ownedEquip')) + '</div>' : '<div class="pill" style="background:#e0b75726;color:' + (afford ? '#8a6a26' : '#bb3a32') + ';">' + it.buyPrice + ' G</div>';   // qok-d4-ui=0: the pills before day 4
        h += '<div class="card' + (sel ? ' sel' : '') + '" data-act="shopBuy" data-i="' + i + '" style="' + (blocked ? 'opacity:.72;' : '') + '">' +
          '<div class="ic">' + itemIcon(it) + '</div>' +
          '<div class="t"><div class="n">' + esc(Z(it.nameKey)) + '</div>' + cnt + '<div class="d">' + esc(statStr || Z(it.descriptionKey)) + '</div></div>' + price + '</div>';
      }
    }
    h += '<button class="btn btn-gold mt6 span2" data-act="shopLeave" style="position:sticky;bottom:10px;z-index:3;flex:none;box-shadow:0 0 0 12px #13151c;">' + use('check') + esc(Z('shop.done')) + '</button>';
    h += '</div></div>';
    h += shopConfirmHtml(st, EQ);

    var slSig = mode === 'sell' ? shopSellList().map(function (x) { return x.itemId + ':' + x.quantity; }).join(',') : '';
    var sig = 'shop|' + ss.shopId + '|' + mode + '|' + ss.listIndex + '|g' + st.gold + '|' + locale() + '|m' + (ss.message || '') + '|' + slSig + '|eq' + EQ.map(function (e) { return st.equipment[e] || '-'; }).join(',')
      + '|c' + (shopConfirm ? shopConfirm.id + 'x' + shopConfirm.qty : '-');
    activate('shop', false);
    paint(h, sig);
  }

  /* ---- BUYING ASKS FIRST ------------------------------------------------------------------
     OWNER, build 68: "buying an item also needs to make a confirmation button popup (option to buy
     or cancel and the price). the quantity needs to be selected for expendable items (not
     equipment) and total cost also need to be displayed (needs a blocker for exceeding current
     wallet amount)."

     The MODAL is DOM; the PURCHASE is not. Confirming runs the shipped `ShopScene.buyItem()` once
     per unit, so the gold arithmetic, the inventory-full refusal, the "cannot afford" message and
     the buy sound all stay the shipped ones. Reimplementing the transaction here would fork the
     economy, which is the thing every other service in this overlay is careful not to do.

     THE WALLET BLOCKER IS STRUCTURAL, not a warning: the stepper's own maximum is
     floor(gold / price), so a total the player cannot afford is not reachable. The total still
     turns red if it ever exceeds the purse -- gold can drop underneath an open dialog -- and the
     Buy button goes with it.

     Quantity is offered for CONSUMABLES ONLY. Equipment is capped at 1 because the shop already
     refuses to sell a second copy of gear you own (`blocked` in the list above). */
  var shopConfirm = null;   // { id, index, qty }
  var titleConfirm = false; // New Game over an existing save: the overwrite confirm is up
  function shopConfirmMax(item, st) {
    if (!item || !item.buyPrice) return 1;
    return Math.max(1, Math.min(99, Math.floor(st.gold / item.buyPrice)));
  }
  function shopSellMax(id) { var r = shopSellList().find(function (x) { return x.itemId === id; }); return r ? Math.max(1, r.quantity) : 1; }
  function shopConfirmHtml(st, EQ) {
    if (!shopConfirm) return '';
    var it = find(shopConfirm.id); if (!it) return '';
    var sell = !!shopConfirm.sell, each = sell ? it.sellPrice : it.buyPrice;
    var isEq = sell ? shopSellMax(it.id) < 2 : EQ.indexOf(it.type) >= 0;   // selling: the stepper only shows for a stack
    var qty = isEq ? 1 : Math.max(1, shopConfirm.qty);
    var total = each * qty;
    var over = !sell && total > st.gold;
    var max = isEq ? 1 : sell ? shopSellMax(it.id) : shopConfirmMax(it, st);
    var ja = isJa();
    var qtyBlock = isEq ? '' :
      '<div class="qtyrow">' +
        '<button class="qtybtn" data-act="shopQty" data-d="-1"' + (qty <= 1 ? ' disabled' : '') + '>−</button>' +
        '<div class="qtyval">' + qty + '</div>' +
        '<button class="qtybtn" data-act="shopQty" data-d="1"' + (qty >= max ? ' disabled' : '') + '>+</button>' +
      '</div>';
    return '<div class="shopconf" data-act="shopCancel"><div class="card2" data-act="shopNoop">' +
      '<div class="scene-h">' + esc(Z(it.nameKey)) + '</div>' +
      '<div class="d" style="text-align:center;margin-top:2px;">' + esc(each + ' G' + (isEq ? '' : ' ' + (ja ? 'ずつ' : 'each'))) + '</div>' +
      qtyBlock +
      '<div class="totrow"><span>' + esc(ja ? J('ごうけい', '合計') : 'Total') + '</span>' +
        '<span class="tot' + (over ? ' over' : '') + '">' + total + ' G</span></div>' +
      '<div class="totrow" style="font-size:12px;opacity:.8;"><span>' + esc(ja ? J('しょじきん', '所持金') : 'Wallet') + '</span>' +
        '<span>' + st.gold + ' G</span></div>' +
      '<div class="btnrow">' +
        '<button class="btn btn-em" data-act="' + (sell ? 'shopConfirmSell' : 'shopConfirmBuy') + '"' + (over ? ' disabled' : '') + '>' + use('check', 'ic') + esc(Z(sell ? 'shop.sell' : 'shop.buy')) + '</button>' +
        '<button class="btn btn-slate" data-act="shopCancel">' + esc(ja ? 'やめる' : 'Cancel') + '</button>' +
      '</div></div></div>';
  }

  // ============================================================
  //  HEALER (field overlay in WorldMapScene)
  // ============================================================
  function renderHealer() {
    var wm = getScene('WorldMapScene'), p = player(), st = pstate();
    if (!wm || !p || !st) return;
    var price = wm.healerOverlayPrice || 0;
    var max = p.totalMaxHp, heal = max - st.hp, hpR = Math.max(0, Math.min(1, max ? st.hp / max : 1));
    var h = '<div class="stack heal-wrap" style="flex:1;justify-content:center;padding:0 20px;gap:18px;">' +
      '<div style="display:grid;place-items:center;gap:12px;">' +
        '<div style="width:104px;height:104px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(closest-side,#222a26,#1a1b22);box-shadow:0 0 0 1px rgba(111,158,126,.55),0 0 34px rgba(111,158,126,.22);">' +
          '<svg width="58" height="58" viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-4.5-7-10a4 4 0 018-1 4 4 0 018 1c0 5.5-7 10-7 10z" fill="#5fcc63" stroke="#2f9c5b" stroke-width="1.4"/><path d="M8.3 4.7v5.4M5.6 7.4h5.4" stroke="#15532d" stroke-width="3.8" stroke-linecap="round"/><path d="M8.3 4.7v5.4M5.6 7.4h5.4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>' +
        '</div>' +
        '<div class="scene-h">' + esc(Z('npc.healer.popupTitle')) + '</div>' +
      '</div>' +
      '<div class="panel" style="padding:16px;">' +
        '<div class="row" style="justify-content:space-between;font-size:14px;font-weight:800;color:var(--ink-soft);margin-bottom:8px;"><span>' + esc(Z('menu.hp')) + '</span><span>' + st.hp + ' → <b style="color:#1f8a44;">' + max + '</b></span></div>' +
        '<div class="hp" style="height:14px;"><i style="width:' + (hpR * 100) + '%;"></i></div>' +
        '<div style="text-align:center;margin-top:14px;font-size:15px;font-weight:800;color:var(--ink);">' + esc(T3('Price', 'ねだん', '値段')) + ': <span style="color:' + (d4On() ? 'var(--gold)' : '#8a6a26') + ';">' + price + ' G</span></div>' +   // UJ-12: was #8a6a26, dim on charcoal
      '</div>' +
      '<div style="display:grid;grid-template-columns:1.4fr 1fr;gap:10px;">' +
        '<button class="btn btn-em' + (wm.healerOverlayIndex === 0 ? ' sel' : '') + '" data-act="healConfirm">' + use('check', 'ic') + esc(Z('npc.healer.healOption')) + '</button>' +
        '<button class="btn btn-slate' + (wm.healerOverlayIndex === 1 ? ' sel' : '') + '" data-act="healCancel">' + esc(Z('npc.healer.leaveOption')) + '</button>' +
      '</div>' +
    '</div>';
    var sig = 'healer|' + price + '|' + st.hp + '/' + max + '|' + wm.healerOverlayIndex + '|' + locale();
    activate('healer', false);
    paint(h, sig);
  }

  /* ---- THE GRADE PICKER, DRIVEN BY POINTER EVENTS, NOT BY NATIVE SCROLL --------------------
     Owner on build 53, the fifth failure: "grade wheel did not work btw. can you just replicate
     what apple does with the timer setting wheel?"

     WHY EVERY SCROLL-BASED VERSION FAILED, INCLUDING 53. Builds 44-53 all put the commit inside a
     `scroll` (or `scrollend`) listener on an `overflow-y:auto` element. Measured in the harness:
     a listener attached to `#qok-gwheel` receives ZERO scroll events while `scrollTop`
     demonstrably changes. That was written off as a harness artefact for four builds. It is not:
     it is the same class of behaviour the owner's device shows, and it makes the whole family of
     fixes unobservable and unfixable. If the event never arrives, it does not matter how correct
     the code inside it is -- the selection is never committed, so the next repaint restores
     `ts.difficultyIndex`, i.e. the row the player started from. That IS "it snaps back".

     SO THE NATIVE SCROLLER IS GONE. This is a UIPickerView, built the way UIPickerView is built:
     the list is a transformed element, and WE own the physics from `pointerdown` to the final
     snap. Nothing here depends on an event the engine may decline to deliver -- `pointermove` is
     the event that drives a drag on every engine, and if it did not fire, the highlight would not
     follow the finger, which the owner's own video shows it doing.

       1. DRAG. offset tracks the finger 1:1, with a rubber-band beyond the first and last row.
       2. RELEASE. Velocity from the last few move samples is projected forward (Apple projects,
          then snaps -- it does not decelerate to an arbitrary resting point), the projection is
          rounded to a row, and the list eases to it. Landing is therefore always ON a row.
       3. COMMIT CONTINUOUSLY. `ts.difficultyIndex` is written on every frame of the drag and the
          settle, not once at the end. At any instant the model equals what is under the band, so
          a rebuild landing mid-gesture can only ever restore what the player is already looking
          at. This is kept from the previous build; it was the one correct idea in it.
       4. A tap on a row still selects it (`data-act="introGrade"`), and a drag suppresses the
          click that would otherwise follow it.

     Row height is MEASURED, never assumed, so ui-overhaul.css is free to move. */
  var GW_FRICTION = 140;      // ms of projected travel per unit of release velocity
  var GW_MIN_MS = 170, GW_MAX_MS = 520;

  function syncGradeWheel(ts, rebuilt) {
    var el = document.getElementById('qok-gwheel');
    if (!el || !ts) return;
    var list = el.querySelector('.gwheel-list');
    var opts = el.querySelectorAll('.gopt');
    if (!list || !opts.length) return;
    var n = opts.length;
    var ROW = opts[0].offsetHeight || 34;
    var MAX = (n - 1) * ROW;
    var want = Math.max(0, Math.min(n - 1, ts.difficultyIndex || 0));

    // Paint one offset: the transform, the per-row depth falloff, and the selected row.
    function render(o) {
      el.__gwO = o;
      list.style.transform = 'translate3d(0,' + (-o).toFixed(2) + 'px,0)';
      var sel = Math.max(0, Math.min(n - 1, Math.round(o / ROW)));
      for (var k = 0; k < n; k++) {
        // Apple's wheel fades and shrinks rows by their distance from the band. Doing it from the
        // live offset rather than from the settled index is what makes it track the finger.
        var d = Math.abs(k - o / ROW);
        var f = Math.max(0, 1 - d * 0.42);
        opts[k].style.opacity = (0.28 + 0.72 * f).toFixed(3);
        opts[k].style.transform = 'scale(' + (0.84 + 0.16 * f).toFixed(3) + ')';
        if (k === sel) opts[k].classList.add('sel'); else opts[k].classList.remove('sel');
      }
      if (el.__gwDi !== sel) {
        el.__gwDi = sel;
        try { ts.difficultyIndex = sel; } catch (e) {}   // the bundle reads this on Start
      }
    }

    // Beyond the ends the list still moves, but a third as far -- the resistance that tells a
    // finger it has reached the end without stopping dead.
    function band(o) {
      if (o < 0) return o / 3;
      if (o > MAX) return MAX + (o - MAX) / 3;
      return o;
    }

    function stopAnim() {
      if (el.__gwRaf) { cancelAnimationFrame(el.__gwRaf); el.__gwRaf = 0; }
    }

    function settle(from, to, ms) {
      stopAnim();
      var t0 = 0;
      function frame(t) {
        if (!t0) t0 = t;
        var u = Math.min(1, (t - t0) / ms);
        var e = 1 - Math.pow(1 - u, 3);                  // easeOutCubic
        render(from + (to - from) * e);
        if (u < 1) el.__gwRaf = requestAnimationFrame(frame);
        else { el.__gwRaf = 0; render(to); }
      }
      el.__gwRaf = requestAnimationFrame(frame);
    }

    function snapTo(i, animate) {
      i = Math.max(0, Math.min(n - 1, i));
      if (animate) settle(el.__gwO || 0, i * ROW, 220); else { stopAnim(); render(i * ROW); }
    }

    if (!el.__gwWired) {
      el.__gwWired = true;
      el.__gwO = 0;
      var drag = null;

      function down(y, ev) {
        stopAnim();
        drag = { y0: y, o0: el.__gwO || 0, moved: 0, samples: [[y, ev.timeStamp || Date.now()]] };
        el.__gwHold = true;
      }
      function move(y, ev) {
        if (!drag) return;
        var dy = y - drag.y0;
        drag.moved = Math.max(drag.moved, Math.abs(dy));
        drag.samples.push([y, ev.timeStamp || Date.now()]);
        if (drag.samples.length > 5) drag.samples.shift();
        render(band(drag.o0 - dy));
      }
      function up() {
        if (!drag) return;
        var d = drag; drag = null; el.__gwHold = false;
        var o = el.__gwO || 0;
        if (o < 0 || o > MAX) { snapTo(Math.round(o / ROW), true); return; }
        // Velocity in px/ms over the tail of the gesture; negative dy means the list moved up.
        var v = 0, s = d.samples;
        if (s.length > 1) {
          var dt = s[s.length - 1][1] - s[0][1];
          if (dt > 0) v = -(s[s.length - 1][0] - s[0][0]) / dt;
        }
        var target;
        if (d.moved <= 6) {
          // A TAP, not a flick. pointerGuard no longer routes these (the picker is passed through
          // to own its gesture), so the row under the finger is resolved here. Apple's picker does
          // the same thing: tapping a visible row scrolls it to the band rather than doing nothing.
          var r = el.getBoundingClientRect();
          target = (Math.floor((o + (d.y0 - r.top)) / ROW) - 1) * ROW;
        } else {
          target = Math.round((o + v * GW_FRICTION) / ROW) * ROW;
        }
        target = Math.max(0, Math.min(MAX, target));
        var ms = Math.max(GW_MIN_MS, Math.min(GW_MAX_MS, Math.abs(target - o) * 1.7));
        // A drag must not also fire the row's click handler underneath it.
        if (d.moved > 6) {
          el.__gwSwallow = true;
          setTimeout(function () { el.__gwSwallow = false; }, 350);
        }
        settle(o, target, ms);
      }

      // Pointer events where they exist, touch as the fallback. Both are delivered during a drag
      // on every engine this game ships on; `scroll` demonstrably is not.
      if (window.PointerEvent) {
        el.addEventListener('pointerdown', function (e) {
          down(e.clientY, e);
          try { el.setPointerCapture(e.pointerId); } catch (err) {}
        });
        el.addEventListener('pointermove', function (e) {
          if (drag) { e.preventDefault(); move(e.clientY, e); }
        });
        ['pointerup', 'pointercancel'].forEach(function (t) {
          el.addEventListener(t, function () { up(); });
        });
      } else {
        el.addEventListener('touchstart', function (e) {
          if (e.touches.length === 1) down(e.touches[0].clientY, e);
        }, { passive: true });
        el.addEventListener('touchmove', function (e) {
          if (drag && e.touches.length === 1) { e.preventDefault(); move(e.touches[0].clientY, e); }
        }, { passive: false });
        ['touchend', 'touchcancel'].forEach(function (t) {
          el.addEventListener(t, function () { up(); });
        });
      }

      // Desktop trackpad / mouse wheel.
      el.addEventListener('wheel', function (e) {
        e.preventDefault();
        stopAnim();
        var o = Math.max(0, Math.min(MAX, (el.__gwO || 0) + e.deltaY));
        render(o);
        if (el.__gwWT) clearTimeout(el.__gwWT);
        el.__gwWT = setTimeout(function () { snapTo(Math.round((el.__gwO || 0) / ROW), true); }, 110);
      }, { passive: false });

      // Swallow the click a drag would otherwise deliver to whichever row ended under the finger.
      el.addEventListener('click', function (e) {
        if (el.__gwSwallow) { e.stopPropagation(); e.preventDefault(); }
      }, true);
    }

    if (rebuilt) {
      snapTo(want, false);
    } else if (!el.__gwHold && !el.__gwRaf && el.__gwDi !== want) {
      // An external change -- a load, a reset, or a deliberate tap on a row. Never a correction
      // of the player's own drag: __gwHold and __gwRaf both exclude that.
      snapTo(want, true);
    }
  }

  // ============================================================
  //  INTRO / HERO SETUP (TitleScene create mode)
  // ============================================================
  function renderIntro() {
    var ts = getScene('TitleScene');
    if (!ts) return;
    // THE PICKER WAS DECORATIVE, AND ITS PREVIEWS WERE A DIFFERENT GAME'S ART.
    // Owner on build 36: "we also need to fix the intro screen because it still has a bunch of old
    // assets and needs to be made up to date." Two separate faults sat behind that one sentence:
    //   1. `openface`/`feminine` are the retired 48px sheets. The title screen next door draws the
    //      current 64px g3 heroine off the LIVE Phaser texture, so the two pre-game screens were
    //      showing different protagonists to the same player.
    //   2. Worse, the choice did nothing. hero-override.js gates every variant lookup on its own
    //      VARIANTS table, which held only `g3`, so both options fell through to the heroine. The
    //      control offered a choice the runtime could not honour.
    // Owner's call, asked rather than inferred: keep the picker and make it real -- "have codex
    // generate the male character in the same style as the female and use that". So the two options
    // are now the shipped heroine and her authored male counterpart, and BOTH sides of the swap are
    // live: this list, and the identical table in hero-override.js. Keep them in step.
    var VARIANTS = ['g3', 'male'];
    var variant = 'g3';
    try { var _lv = localStorage.getItem('edu-rpg-hero-variant'); if (VARIANTS.indexOf(_lv) >= 0) variant = _lv; } catch (e) {}
    var grades = ts.difficultyOptions || ['k', '1', '2', '3', '4', '5', '6'];
    var di = ts.difficultyIndex || 0;
    var ja = isJa();

    var variantOpts = '';
    for (var vo = 0; vo < VARIANTS.length; vo++) {
      var vv = VARIANTS[vo];
      // UE-16 (day 4): the choices were 48 px sprites whose unselected frame (bright cream, 2 px)
      // read as strongly as the selected gold one. Twice the size; the look is `.variant-opt` in
      // ui-overhaul.css: thin grey when not chosen, gold frame, wash and tick when chosen.
      if (!d4On()) {   // qok-d4-ui=0: the 48 px choices with their inline frame, as before day 4
        variantOpts += '<button class="variant-opt' + (vv === variant ? ' sel' : '') + '" data-act="introVariant" data-variant="' + vv + '" style="flex:1;min-width:0;display:flex;align-items:center;justify-content:center;background:' + (vv === variant ? 'rgba(201,168,76,.22)' : 'transparent') + ';border:2px solid ' + (vv === variant ? '#c9a84c' : '#d8c9a0') + ';border-radius:12px;padding:8px;cursor:pointer;">' + variantImg(48, vv) + '</button>';
        continue;
      }
      variantOpts += '<button class="variant-opt' + (vv === variant ? ' sel' : '') + '" data-act="introVariant" data-variant="' + vv + '" aria-pressed="' + (vv === variant) + '">' + variantImg(88, vv) + '</button>';
    }
    /* DIFFICULTY WHEEL, not chips. Owner, build 38: "the quiz difficulty selector needs to be a
       scrolling wheel list rather than a tappable list (show the full text rather than generic
       numbers and letters and the full text below). this way everything should fit in one screen."
       Full grade name on every row, so the separate caption under the row can go -- that caption is
       the vertical space this buys back. Rows keep `data-act="introGrade"` so a deliberate tap still
       works; the wheel is for browsing, not a replacement for picking. */
    var chips = '<div class="gwheel-list">' + '<div class="gwheel-pad"></div>';
    for (var g = 0; g < grades.length; g++) {
      chips += '<div class="gopt' + (g === di ? ' sel' : '') + '" data-act="introGrade" data-i="' + g +
               '">' + esc(Z('grade.' + grades[g])) + '</div>';
    }
    chips += '<div class="gwheel-pad"></div></div>';
    var langCtrl = '<div class="toggle" data-act="introLang"><span class="' + (!ja ? 'on' : '') + '">English</span><span class="' + (ja ? 'on' : '') + '">日本語</span></div>';
    var kanjiRow = ja ? (kanaLegacy() ? ('<div class="panel" style="padding:9px 13px;display:flex;justify-content:space-between;align-items:center;gap:10px;"><span style="font-weight:800;color:var(--ink-soft);font-size:13px;">' + J('もじ', '文字') + '</span><div class="toggle" data-act="introKanji"><span class="' + (!pstate() || !pstate().kanjiMode ? 'on' : '') + '">かんたん</span><span class="' + (pstate() && pstate().kanjiMode ? 'on' : '') + '">むずかしい</span></div></div>')
      : ('<div class="panel" style="padding:9px 13px;display:flex;justify-content:space-between;align-items:center;gap:10px;"><span style="font-weight:800;color:var(--ink-soft);font-size:13px;">ふりがな</span><div class="toggle" data-act="introFuri"><span class="' + (furiPref() ? 'on' : '') + '">あり</span><span class="' + (!furiPref() ? 'on' : '') + '">なし</span></div></div>')) : '';

    var h = '<div class="body"><div class="zc stack pad g8 grid2 newhero" style="padding-top:10px;padding-bottom:12px;">' +
      // UE-06 / UE-16 (day 4): Back was a 70 x 34 navy chip that matched no other Back button. It is
      // the standard outlined button at 48 px; and the New Game+ path says so under the heading.
      '<div class="span2" style="display:flex;justify-content:flex-start;">' + (d4On() ? '<button class="btn btn-slate backbtn" data-act="introBack">' : '<button data-act="introBack" style="background:#2a2c4d;border:1.5px solid #9a7a36;color:#f3ead2;font-weight:800;font-size:14px;cursor:pointer;padding:6px 14px;border-radius:10px;display:inline-flex;align-items:center;gap:5px;">') + '‹ ' + esc(Z('settings.back')) + '</button></div>' +   // qok-d4-ui=0: the old navy chip
      '<div class="span2 nh-title" style="text-align:center;"><div class="scene-h">✦ ' + esc(Z('create.title')) + ' ✦</div>' +
        (ts.ngPlus && d4On() ? '<span class="ngtag">★ ' + esc(T3('New Game+', 'つよくてニューゲーム', '強くてニューゲーム')) + '</span>' : '') + '</div>' +
      '<div class="span2" style="display:grid;place-items:center;margin:0;">' +
        '<div class="intro-hero">' + variantImg(88, variant) + '</div>' +
      '</div>' +
      /* THE ERROR SITS ON THE FIELD IT IS ABOUT. It used to be a line under the Start button at the
         very bottom of the create screen -- the far end of a scrolling column from the empty input
         it describes, and on a phone frequently off-screen entirely. Owner: "we need an error
         message telling the player that they need to enter the name when they are blocked from
         continuing. i want the screen to snap up as well." Both halves are one fix: put the message
         where the problem is, and bring that place into view. */
      '<div class="panel" id="qok-name-panel" style="padding:' + (d4On() ? '0' : '9px') + ' 13px;">' +
        '<div style="display:flex;align-items:center;gap:10px;">' +
          '<div style="font-weight:800;color:var(--ink-soft);font-size:13px;">' + esc(Z('create.name')) + '</div>' +
          '<input id="qok-name" data-act="name" type="text" maxlength="8" placeholder="' + esc(Z('create.namePlaceholder')) + '" style="flex:1;min-width:0;border:none;background:transparent;font-weight:900;font-size:18px;color:var(--ink);outline:none;" />' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M14 4l6 6-9 9-4 1 1-4 9-9-3-3z" stroke="#9a7a36" stroke-width="2"/></svg>' +
        '</div>' +
        '<div id="qok-name-err" class="name-err' + (nameErrShown ? ' on' : '') + '">' +
          (nameErrShown ? esc(Z('create.nameRequired')) : '') + '</div>' +
      '</div>' +
      '<div class="panel" style="padding:9px 13px;"><div style="font-weight:800;color:var(--ink-soft);font-size:12px;margin-bottom:6px;">' + (ja ? J('みため', '見た目') : 'Look') + '</div><div style="display:flex;gap:10px;">' + variantOpts + '</div></div>' +
      '<div class="panel" style="padding:9px 13px;"><div style="font-weight:800;color:var(--ink-soft);font-size:12px;margin-bottom:6px;">' + esc(Z('settings.difficulty')) + '</div><div class="gwheel-wrap"><div class="gwheel-band"></div><div class="gwheel" id="qok-gwheel">' + chips + '</div></div></div>' +
      '<div class="panel" style="padding:9px 13px;display:flex;justify-content:space-between;align-items:center;gap:10px;"><span style="font-weight:800;color:var(--ink-soft);font-size:13px;">' + esc(Z('settings.language')) + '</span>' + langCtrl + '</div>' +
      kanjiRow +
      '<button class="btn btn-gold span2" data-act="introStart" style="margin-top:8px;font-size:17px;position:sticky;bottom:10px;z-index:3;flex:none;box-shadow:0 0 0 12px #13151c;">' + use('arrow', 'ic') + esc(Z('create.startGame')) + '</button>' +
    '</div></div>';

    /* heroName excluded from sig so typing doesn't rebuild the input (keeps focus), and `di` is
       excluded for the SAME REASON now that the difficulty is a scroll wheel: a rebuild resets
       scrollTop, so leaving di in the signature would mean the wheel snapped back to the top under
       the player's own finger the instant their scroll changed the selection. The selection is
       therefore applied imperatively below instead of by re-rendering. */
    /* `!!` IS LOad-BEARING. pstate() is null until the player state exists -- which on the CREATE
       screen is most of the time -- so the raw expression interpolated as "null", then as "false"
       the moment state appeared. That flipped the signature, rebuilt the screen mid-interaction and
       reset the wheel to the saved difficulty. Normalised, the term is only ever "true"/"false". */
    var sig = 'intro|' + variant + '|' + ja + '|' + !!(pstate() && pstate().kanjiMode) + '|f' + furiPref() + '|g' + grades.length + '|ng' + (ts.ngPlus ? 1 : 0) +
              '|e' + (nameErrShown ? 1 : 0);
    activate('intro', false);
    var rebuilt = (sig !== lastSig);
    paint(h, sig);
    if (rebuilt) { var inp = document.getElementById('qok-name'); if (inp) inp.value = (ts.heroName || ''); }
    syncGradeWheel(ts, rebuilt);
    /* NOTHING IS PRESELECTED ON ARRIVAL. Owner, build 38: "the screen starts out by the name field
       selected but this is not optimal. i don't want anything preselected."
       The overlay never focused anything -- measured, there are TWO inputs on this screen: our
       `#qok-name` and an anonymous one TitleScene creates and focuses itself, and it is the bundle's
       that holds focus (and on a phone raises the keyboard over half the screen). The bundle cannot
       be edited, so the focus is dropped here instead. Deliberately NOT removed: the element may
       still be load-bearing for the bundle's own create path. Our own input is left alone, so a
       player who taps the field keeps focus and can type. */
    var act = document.activeElement;
    if (act && act.tagName === 'INPUT' && act.id !== 'qok-name' && typeof act.blur === 'function') act.blur();
  }

  // ============================================================
  //  BATTLE HUD (hybrid: Phaser keeps the monster sprite/effects;
  //  DOM overlays the enemy card, bottom HUD, message, quiz)
  // ============================================================
  // `bi` is the cell index into ui-icons/battle-icons.png, not a symbol id -- see battleIcon().
  // `cls` is gone with the saturated blocks: "Gilded Rail" fills nothing, so each command's colour
  // survives ONLY as its glyph tint, which is what `col` now carries.
  //
  // `col` is emitted as the --tint custom property on the CELL, not as an inline colour on the
  // <i>. That indirection is load-bearing: the selected cell sits on the gold plate and has to
  // invert its glyph to charcoal, and an inline style on the glyph would outrank the .on rule that
  // does it. Same one value per row either way; only its delivery moved.
  // The sword is RED and stays red: --ruby #a8564e, the palette's own red, paired with Defend's
  // --sky #6f8fa8 so the two read as one set rather than two inventions. Owner, 2026-08-08:
  // "make sure the sword icon is red". It was already this value in code, but nobody had ever SEEN
  // it -- Attack carried the plate in every capture we hold, and a plated glyph inverts to
  // charcoal. Removing the resting selection is what put the red on screen for the first time.
  // Measured against the opaque --bg3 bar: 3.53:1, which clears the 3:1 floor for a graphical
  // object, and is the dimmest of the four tints (sky 5.30, emerald 5.90, ink-soft 6.77).
  // Do NOT "fix" that by tinting the PLATED sword red: #a8564e on #c9a961 measures 2.27:1,
  // against 8.02:1 for the charcoal that ships. The plate is now a keyboard cursor, so a touch
  // player never sees the sword as anything but red.
  var BATTLE_ACT = [
    { key: 'battle.attack', bi: 0, col: 'var(--ruby)' },
    { key: 'battle.defend', bi: 1, col: 'var(--sky)' },
    { key: 'battle.item', bi: 2, col: 'var(--emerald)' },
    { key: 'battle.flee', bi: 3, col: 'var(--ink-soft)' }
  ];
  function battlePlayerBar(p, st) {
    var max = p.totalMaxHp, r = Math.max(0, Math.min(1, max ? st.hp / max : 0));
    return '<div class="pbar"><div class="av" style="width:36px;height:36px;">' + heroImg(22, st.heroColor) + '</div>' +
      '<div style="flex:1;min-width:0;"><div class="bpname" style="font-weight:800;color:var(--ink);font-size:' + (d4On() ? 15 : 12) + 'px;margin-bottom:5px;">' + esc(st.name) + ' · ' + esc(Z('menu.level')) + ' ' + st.level + '</div>' +
      '<div class="hp dark"><i style="width:' + (r * 100) + '%;"></i></div></div>' +
      '<div class="bhp" style="' + (d4On() ? 'font-size:15px;font-weight:800;color:#f0cd78;' : 'font-size:11px;font-weight:800;color:var(--gold);') + '">' + st.hp + '/' + max + '</div></div>';   // B14: was 12 / 11 px, small for readers aged 6 to 8
  }
  // ---- battle damage FX ----
  // The Phaser BattleScene plays hit-flash / crit / camera-shake on the CANVAS (and on
  // the Phaser monster sprite), but the opaque overlay hides the canvas during battle and
  // the enemy is a DOM <img>, so none of it shows. We monkeypatch handleCombatResult to
  // capture each resolved hit, then re-bridge the visuals in the DOM. (Audio SFX still
  // fire from Phaser unaffected.)
  var _hitSeq = 0, _hitShown = 0, _lastHit = null;
  // Owner report: "no satisfying defeat animation when an enemy is beaten". The Phaser-side
  // showVictory() tween (frozen bundle) animates `this.monsterSprite` on the CANVAS, which is
  // exactly the layer the comment above says is hidden behind this opaque DOM overlay during
  // battle -- so that tween has never been visible on device, on any screen, ever. Same class of
  // bug as the hit/crit FX above, same fix: catch the moment on handleCombatResult and play it in
  // the DOM against the real `.bmon` element instead of touching the frozen bundle.
  var _defeatSeq = 0, _defeatShown = 0;
  var _resolveBaseline = null; // messageText captured at answer-time; resolve feedback shows only until it changes
  /* ---- NUMBER KEYPAD ANSWERS (owner, 2026-11-24; mockup https://claude.ai/artifact/WuEy19D5wsAHKaKW9sqrKD) ----
     The four answer buttons are replaced by a number pad. Enter IS the action: it reads Attack on the
     player's quiz and Defend on the enemy's (dodge) quiz; the battle engine and balance are unchanged.
     The typed value is mapped back onto the frozen bundle's answer list (the matching choice, or a
     wrong one) and goes through the same quizAns route, so stats, crits and the wrong-answer cap are
     exactly as before. Locked with it: ± only for grade 6 (the only grade with negative answers), no
     decimal key, 1.5x quiz time, a miss shows the typed answer and the right one before resolving,
     a notepad overlay to work sums out, and the menu's brace action relabelled Guard.
     Switch: localStorage['qok-keypad'] = '0' restores the four buttons. */
  function kpOn() { try { return window.localStorage.getItem('qok-keypad') !== '0'; } catch (e) { return true; } }
  // Critical-hit class (day 4, quiz bank v2): a harder question gets a longer timer and a longer critical window, by its kind
  // (grade, act, plan row; the table is in the balance block of battle-recovery.js). 1 = today's fixed values; qok-crit-class=0 gives 1 always.
  // Two factors (day 4 B2): critMul() for the critical-hit window (the table clamps it to 1..2), timerMul() for the quiz timer
  // (1..3; qok-timer-cap=2 puts it under the window's cap again). Neither is ever under 1: a class can only give a child more time.
  function classMul(timer) {
    try {
      var cc = window.__QOK_CRITCLASS__, sc = window.__PHASER_GAME__ && window.__PHASER_GAME__.scene.getScene('BattleScene');
      var m = cc && sc && sc.quizQuestion ? (timer && cc.timerMult ? cc.timerMult(sc.quizQuestion) : cc.mult(sc.quizQuestion)) : 1;
      return typeof m === 'number' && m >= 1 ? Math.min(timer ? 6 : 2, m) : 1;   // the timer's own caps are in the table (class 3, times the grade's factor)
    } catch (e) { return 1; }
  }
  function critMul() { return classMul(false); }
  function timerMul() { return classMul(true); }
  var _kp = { q: null, v: '', miss: null, busy: false, typed: null };
  var KP_MISS_MS = 900;
  function kpRight(q) { var a = (q && q.answers) || []; for (var i = 0; i < a.length; i++) if (a[i].isCorrect) return String(a[i].text && a[i].text.en); return ''; }
  function kpSigned(q) { return !!q && (q.gradeLevel === '6' || kpRight(q).charAt(0) === '-'); }
  function kpSync(bs) {
    if (bs.quizQuestion !== _kp.q) { _kp = { q: bs.quizQuestion, v: '', miss: null, busy: false, typed: null }; npClose(true); }
  }
  function kpIcon(name) {
    var P = {
      del: '<path d="M9 5h11v14H9l-6-7z"/><path d="M12 9l5 6M17 9l-5 6"/>',
      note: '<rect x="4" y="3" width="13" height="18" rx="2"/><path d="M8 8h5M8 12h3"/><path d="M14 17l6-6 1.5 1.5-6 6H14z"/>',
      pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>',
      eraser: '<path d="M8 20h12"/><path d="M4 15l9-9 6 6-7 7H8z"/><path d="M9 10l6 6"/>',
      wipe: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
      close: '<path d="M6 6l12 12M18 6L6 18"/>'
    };
    return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + P[name] + '</svg>';
  }
  /* Pick-one questions (owner 2026-12-09, mockup https://claude.ai/artifact/Hz5MRbdLFyP4wcVTBBxvj7): "Which is bigger:
     15 or 19?" asks for a choice, not a sum, so its two numbers are big buttons in place of the keypad. Tapping one IS
     the answer (Attack or Defend, as Enter on the keypad); a miss shows the tapped one red and the right one green for
     the keypad's miss time. Same quizAns route, timer and critical window as the keypad. The bank tags them q.pick. */
  function kpPick(q) {
    var p = q && q.pick;
    return (p && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number' && p[0] !== p[1]) ? p : null;
  }
  function kpPickHtml(bs, p) {
    var atk = !!bs.quizForPlayer, right = kpRight(bs.quizQuestion), h = '<div class="kpad pick' + (_kp.miss ? ' miss' : '') + '">';
    p.forEach(function (n) {
      var cls = '';
      if (_kp.miss) cls = String(n) === String(right) ? ' good' : (String(n) === String(_kp.miss.typed) ? ' bad' : '');
      h += '<button class="kpk pk' + cls + '" data-act="kpKey" data-k="pick' + n + '"' + (_kp.busy ? ' disabled' : '') + '>' + n + '</button>';
    });
    var hint = _kp.miss ? T3('The answer was ' + right, 'こたえは ' + right, '答えは ' + right)
      : (atk ? T3('Tap the answer to attack', 'こたえを タッチして こうげき', '答えを タッチして 攻撃') : T3('Tap the answer to defend', 'こたえを タッチして ぼうぎょ', '答えを タッチして 防御'));
    return h + '<div class="pkhint ' + (atk ? 'atk' : 'def') + '">' + battleIcon(atk ? 0 : 1) + '<span>' + esc(hint) + '</span></div></div>';
  }
  function kpHtml(bs) {
    var q = bs.quizQuestion, atk = !!bs.quizForPlayer;
    var pk = kpPick(q);
    if (pk) return kpPickHtml(bs, pk);
    var disp = _kp.miss
      ? '<span class="kpbad">' + esc(_kp.miss.typed) + '</span><span class="kparrow">→</span><span class="kpgood">' + esc(_kp.miss.right) + '</span>'
      : (_kp.v ? esc(_kp.v) : '<span class="kpph">' + esc(T3('Type your answer', 'こたえを いれてね', '答えを 入れてね')) + '</span>');
    var k = function (d, lab, cls, aria) { return '<button class="kpk' + (cls ? ' ' + cls : '') + '" data-act="kpKey" data-k="' + d + '"' + (aria ? ' aria-label="' + esc(aria) + '"' : '') + '>' + lab + '</button>'; };
    var h = '<div class="kpad' + (_kp.miss ? ' miss' : '') + '"><div class="kpdisp" id="qok-kpdisp">' + disp + '</div>';
    var side = [k('del', kpIcon('del'), 'fn', T3('Delete', 'けす', '消す')), k('clr', 'C', 'fn', T3('Clear', 'ぜんぶ けす', '全部 消す')), k('note', kpIcon('note'), 'fn' + (npIsOpen() ? ' on' : ''), T3('Notepad', 'メモ', 'メモ'))];
    [[7, 8, 9], [4, 5, 6], [1, 2, 3]].forEach(function (r, i) { h += k(r[0], r[0]) + k(r[1], r[1]) + k(r[2], r[2]) + side[i]; });
    var go = atk ? { lab: Z('battle.attack'), bi: 0, cls: 'atk' } : { lab: Z('battle.defend'), bi: 1, cls: 'def' };
    h += (kpSigned(q) ? k('pm', '±', '', T3('Plus or minus', 'プラス マイナス', 'プラス マイナス')) : '<span></span>') + k(0, 0) +
      '<button class="kpk go ' + go.cls + '" data-act="kpKey" data-k="go"' + ((!_kp.v || _kp.v === '-' || _kp.busy) ? ' disabled' : '') + '>' + battleIcon(go.bi) + '<span>' + esc(go.lab) + '</span></button>';
    return h + '</div>';
  }
  function kpPress(bs, key) {
    if (!bs || !bs.quizQuestion || (bs.phase !== 'playerQuiz' && bs.phase !== 'enemyQuiz') || _kp.busy) return;
    kpSync(bs);
    var v = _kp.v, digits = v.replace('-', '');
    if (/^[0-9]$/.test(key)) { if (digits.length < 4) v = (v === '0' ? '' : v === '-0' ? '-' : v) + key; }
    else if (key === 'del') v = v.slice(0, -1);
    else if (key === 'clr') v = '';
    else if (key === 'pm') { if (kpSigned(bs.quizQuestion)) v = v.charAt(0) === '-' ? v.slice(1) : '-' + v; }
    else if (key === 'note') { npToggle(); return; }
    else if (key === 'go') { kpSubmit(bs); return; }
    else if (key.indexOf('pick') === 0) { var pk = kpPick(bs.quizQuestion), n = key.slice(4); if (pk && (String(pk[0]) === n || String(pk[1]) === n)) { _kp.v = n; kpSubmit(bs); } return; }
    _kp.v = v;
  }
  function kpSubmit(bs) {
    var q = bs.quizQuestion, v = _kp.v;
    if (!v || v === '-' || _kp.busy) return;
    var right = kpRight(q), ok = Number(v) === Number(right), ans = q.answers || [], idx = -1;
    for (var i = 0; i < ans.length; i++) if (String(ans[i].text && ans[i].text.en) === String(Number(v))) { idx = i; break; }
    if (ok) { for (var j = 0; j < ans.length; j++) if (ans[j].isCorrect) { idx = j; break; } }
    if (idx < 0 || (!ok && ans[idx] && ans[idx].isCorrect)) { for (var w = 0; w < ans.length; w++) if (!ans[w].isCorrect) { idx = w; break; } }
    if (idx < 0) return;
    _kp.typed = v;
    var fire = function () {
      if (bs.quizQuestion !== q || (bs.phase !== 'playerQuiz' && bs.phase !== 'enemyQuiz')) return;
      npClose(false);
      routeBattle('quizAns', idx);
      lastSig = null; try { tick(); } catch (e) {}
    };
    if (ok) { fire(); return; }
    // A miss: freeze the clock, show what they typed against the right answer, then resolve.
    _kp.busy = true; _kp.miss = { typed: v, right: right };
    try { if (bs.stopQuizTimer) bs.stopQuizTimer(); } catch (e) {}
    setTimeout(fire, KP_MISS_MS);
  }
  function kpKeyGuard(e) {
    if (!e || curScreen !== 'battle' || !kpOn()) return;
    var bs = getScene('BattleScene');
    if (!bs || !bs.quizQuestion || (bs.phase !== 'playerQuiz' && bs.phase !== 'enemyQuiz')) return;
    var key = e.key, m = null;
    if (/^[0-9]$/.test(key)) m = key;
    else if (key === 'Backspace' || key === 'Delete') m = 'del';
    else if (key === 'Escape') m = 'clr';
    else if (key === '-' || key === '_') m = 'pm';
    else if (key === 'Enter') m = 'go';
    else if (key === ' ' || key === 'z' || key === 'Z' || key === 'ArrowUp' || key === 'ArrowDown') m = '';
    if (m === null) return;
    // The frozen scene confirms its (now hidden) highlighted choice on Enter/Space/Z: never let it.
    e.stopPropagation(); e.preventDefault();
    if (m) { kpPress(bs, m); lastSig = null; try { tick(); } catch (err) {} }
  }
  /* ---- notepad: a scratch slate over the monster. It lives OUTSIDE #qok-stage (paint() rebuilds the
     stage every repaint) and is passed through pointerGuard like the grade wheel, so its own pointer
     listeners draw; inputShield still keeps the strokes away from the Phaser scene. ---- */
  var _np = null, _npEraser = false;
  function npIsOpen() { return !!(_np && _np.el.style.display !== 'none'); }
  function npBuild() {
    if (_np || !root) return _np;
    var el = document.createElement('div');
    el.id = 'qok-notepad'; el.style.display = 'none';
    el.innerHTML = '<canvas></canvas><div class="npq"></div><div class="nptools">' +
      '<button type="button" data-np="pen" class="on" aria-label="Pen">' + kpIcon('pen') + '</button>' +
      '<button type="button" data-np="eraser" aria-label="Eraser">' + kpIcon('eraser') + '</button>' +
      '<button type="button" data-np="wipe" aria-label="Wipe">' + kpIcon('wipe') + '</button>' +
      '<button type="button" data-np="close" class="npx" aria-label="Close">' + kpIcon('close') + '</button></div>';
    root.appendChild(el);
    var cv = el.querySelector('canvas'), cx = cv.getContext('2d'), drawing = false, last = null;
    var pt = function (e) { var r = cv.getBoundingClientRect(), k = cv.width / (r.width || 1); return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
    cv.addEventListener('pointerdown', function (e) { drawing = true; last = pt(e); try { cv.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      var p2 = pt(e), k = cv.width / (cv.getBoundingClientRect().width || 1);
      cx.globalCompositeOperation = _npEraser ? 'destination-out' : 'source-over';
      cx.strokeStyle = '#f1ecdc'; cx.lineWidth = (_npEraser ? 22 : 3.5) * k; cx.lineCap = 'round'; cx.lineJoin = 'round';
      cx.beginPath(); cx.moveTo(last[0], last[1]); cx.lineTo(p2[0], p2[1]); cx.stroke(); last = p2;
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { cv.addEventListener(t, function () { drawing = false; }); });
    var setTool = function (er) { _npEraser = er; el.querySelector('[data-np="pen"]').classList.toggle('on', !er); el.querySelector('[data-np="eraser"]').classList.toggle('on', er); };
    el.querySelector('.nptools').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-np]'); if (!b) return;
      var a = b.getAttribute('data-np');
      if (a === 'pen') setTool(false); else if (a === 'eraser') setTool(true);
      else if (a === 'wipe') cx.clearRect(0, 0, cv.width, cv.height);
      else if (a === 'close') { npClose(false); lastSig = null; try { tick(); } catch (er) {} }
    });
    _np = { el: el, cv: cv, cx: cx, setTool: setTool };
    return _np;
  }
  function npPlace() {
    if (!npIsOpen()) return;
    var ec = stage && stage.querySelector('.enemy-card'), qc = stage && stage.querySelector('.qcard');
    var top = ec ? ec.getBoundingClientRect().bottom + 6 : 60;
    var bottom = qc ? qc.getBoundingClientRect().top - 8 : window.innerHeight * 0.5;
    var w = Math.min(window.innerWidth - 20, 560), left = (window.innerWidth - w) / 2, h = Math.max(160, bottom - top);
    var s = _np.el.style; s.left = left + 'px'; s.top = top + 'px'; s.width = w + 'px'; s.height = h + 'px';
    var dpr = window.devicePixelRatio || 1, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (_np.cv.width !== cw || _np.cv.height !== ch) { _np.cv.width = cw; _np.cv.height = ch; }
  }
  function npToggle() {
    if (npIsOpen()) { npClose(false); return; }
    if (!npBuild()) return;
    var bs = getScene('BattleScene'), q = bs && bs.quizQuestion, loc = locale();
    _np.el.querySelector('.npq').textContent = (q && q.questionText && (q.questionText[loc] || q.questionText.en)) || '';
    _np.el.style.display = 'block'; _np.setTool(false); npPlace();
  }
  function npClose(wipe) {
    if (!_np) return;
    _np.el.style.display = 'none';
    if (wipe) _np.cx.clearRect(0, 0, _np.cv.width, _np.cv.height);
  }
  window.__QOK_KEYPAD__ = { on: kpOn, state: function () { return { v: _kp.v, miss: _kp.miss, busy: _kp.busy, notepad: npIsOpen() }; } };
  function qokResolveWrongAnswer(engine, translate) {
    // Mirror the delivered wrong-answer branch before applying the narrow finish cap.
    var player = engine.player, monster = engine.monster;
    var swordWraithReflection = monster && monster.id === 'swordWraith' &&
      player && typeof player.hasItem === 'function' && !player.hasItem('holyAmulet');
    var weakDamage = Math.max(1, Math.floor(engine.calculateDamage(player.totalAtk, monster.baseDef) * 0.25));

    if (swordWraithReflection) {
      var reflectedDamage = Math.floor(weakDamage * 0.9);
      var attemptedMonsterDamage = Math.max(1, weakDamage - reflectedDamage);
      var reflectedApplied = Math.max(0, Math.min(attemptedMonsterDamage, engine.monsterHp - 1));
      // The frozen branch mutates monster HP before applying reflected player damage;
      // retain that ordering even when the reflected hit also defeats the player.
      engine.monsterHp -= reflectedApplied;
      player.state.hp = Math.max(0, player.state.hp - reflectedDamage);
      if (player.state.hp <= 0) {
        engine.state = 'defeat';
        return {
          state: 'defeat',
          message: translate('battle.defeated', { name: player.state.name }),
          damage: reflectedDamage
        };
      }
      engine.state = 'enemyTurn';
      return {
        state: 'playerResolve',
        message: translate('dungeon.sunkenTempleDungeon.damageReflect') + ' ' + translate('battle.partialHit', { damage: reflectedApplied }),
        damage: reflectedApplied,
        partial: true
      };
    }

    var appliedDamage = Math.max(0, Math.min(weakDamage, engine.monsterHp - 1));
    engine.monsterHp -= appliedDamage;
    engine.state = 'enemyTurn';
    return {
      state: 'playerResolve',
      message: translate('battle.partialHit', { damage: appliedDamage }),
      damage: appliedDamage,
      partial: true
    };
  }

  function patchBattle(bs) {
    if (!bs) return;
    // Typing takes longer than tapping one of four answers: keypad quizzes get 1.5x the time.
    var qm = GS() && GS().quizManager;
    if (qm && !qm.__qokKpTimer && typeof qm.getTimerSeconds === 'function') {
      var origTimer = qm.getTimerSeconds;
      qm.__qokKpTimer = true;
      qm.getTimerSeconds = function () { var sec = origTimer.apply(this, arguments), m = timerMul(); if (m !== 1) sec = Math.max(sec, Math.round(sec * m)); /* timer class first (never under the frozen value: m >= 1), then the keypad's 1.5x of that rounded time, so keypad time = round(1.5 x the four-button time) as check k6 expects. The bundle's speed bonus and sure defence are the first half of this timer, so they grow with it. */ return kpOn() ? Math.round(sec * 1.5) : sec; };
    }
    // Quiz Timer off (play test, 23 Dec 2026): the bundle has no bar to read then and passed every answer on as the slowest
    // possible, so the switch meant to help a slow child took away her critical hits, speed bonus and sure defence. With the
    // timer off a right answer now always counts as in time, and a quick one can still be a critical hit.
    if (!bs.__qokNoTimer && typeof bs.showQuiz === 'function' && typeof bs.confirmQuizAnswer === 'function') {
      bs.__qokNoTimer = true;
      var showQ = bs.showQuiz, confirmQ = bs.confirmQuizAnswer;
      bs.showQuiz = function () { this.__qokQuizAt = Date.now(); this.__qokQuizSec = null; return showQ.apply(this, arguments); };
      bs.confirmQuizAnswer = function () {
        if (this.phase === 'playerQuiz' || this.phase === 'enemyQuiz') this.__qokQuizSec = Math.max(0, (Date.now() - this.__qokQuizAt) / 1000);
        return confirmQ.apply(this, arguments);
      };
      if (typeof bs.confirmItemSelection === 'function') {
        // A healing item at full HP was used up for "Recovered 0 HP!": say so and keep it, as the menu already does.
        var useB = bs.confirmItemSelection;
        bs.confirmItemSelection = function () {
          try {
            var pick = this.itemMenuItems[this.itemMenuIndex], it = pick && find(pick.getData('itemId')), pl = GS().player;
            if (it && it.effect && it.effect.type === 'heal' && pl.state.hp >= pl.totalMaxHp) { showToast(Z('item.alreadyFull')); return; }
          } catch (e) {}
          return useB.apply(this, arguments);
        };
      }
    }
    if (npIsOpen() && !((bs.phase === 'playerQuiz' || bs.phase === 'enemyQuiz') && bs.quizQuestion === _kp.q)) npClose(true);
    if (!bs.__qokHitPatched) {
      var orig = bs.handleCombatResult;
      if (typeof orig === 'function') {
        bs.__qokHitPatched = true;
        bs.handleCombatResult = function (x) {
          try {
            // record real damage hits only; victory/defeat/fled get their own screens
            if (x && typeof x.damage === 'number' && x.state !== 'victory' && x.state !== 'defeat' && x.state !== 'fled') {
              _lastHit = { who: this.quizForPlayer ? 'enemy' : 'player', dmg: x.damage | 0, crit: !!x.critical, seq: ++_hitSeq };
            } else if (x && x.state === 'victory') {
              _defeatSeq++;
              btVictoryStart(this, x);   // rewards and level for the grand victory beats (UE-01)
            }
          } catch (e) {}
          return orig.apply(this, arguments);
        };
      }
    }

    // A wrong answer is a weak hit, but it must leave the monster alive so the player
    // still has to answer a later question correctly. This is deliberately attached to
    // each live engine instance: BattleScene creates a new engine for every encounter.
    // Correct answers delegate to the frozen method, preserving its critical/fast paths,
    // boss reflection, rewards, and victory transition exactly.
    var engine = bs.engine;
    if (!engine || engine.__qokWrongFinishPatched || typeof engine.resolvePlayerAttack !== 'function') return;
    var originalResolvePlayerAttack = engine.resolvePlayerAttack;
    engine.__qokWrongFinishPatched = true;
    var timerOff = function () { var st = pstate(); return !!st && st.timerEnabled === false; };
    var originalResolveEnemyAttack = engine.resolveEnemyAttack;
    if (typeof originalResolveEnemyAttack === 'function') engine.resolveEnemyAttack = function (correct, timeRatio) {
      return originalResolveEnemyAttack.call(this, correct, correct && timerOff() ? 1 : timeRatio);
    };
    engine.resolvePlayerAttack = function (correct, timeRatio, elapsed3s) {
      if (correct && timerOff()) { timeRatio = 1; if (typeof bs.__qokQuizSec === 'number') elapsed3s = bs.__qokQuizSec; }
      if (correct || !(this.monsterHp > 0)) {
        // Keypad: the frozen 3 s critical-hit window grows with the 1.5x quiz time (4.5 s). Typing an
        // answer costs about a second, so at 3 s a child who knows the answer could hardly ever land one.
        if (correct && typeof elapsed3s === 'number') { var cm = critMul(); if (kpOn()) return originalResolvePlayerAttack.call(this, correct, timeRatio, elapsed3s / (1.5 * cm)); if (cm !== 1) return originalResolvePlayerAttack.call(this, correct, timeRatio, elapsed3s / cm); }
        return originalResolvePlayerAttack.apply(this, arguments);
      }
      return qokResolveWrongAnswer(this, Z);
    };
  }

  function spawnFx(hit) {
    if (!fx || !root) return;
    var crit = hit.crit, dmg = hit.dmg, toEnemy = (hit.who === 'enemy'), miss = !(dmg > 0);
    var el = root.querySelector(toEnemy ? '.bmon' : '.pbar'), rect = el ? btRect(el) : null;   // btRect: .pbar is under the HUD's tablet zoom (U2-5)
    if (toEnemy && el) {
      var hc = crit ? 'qok-crithit' : 'qok-hit';
      el.classList.remove('qok-hit', 'qok-crithit'); void el.offsetWidth; el.classList.add(hc);
      setTimeout(function () { try { el.classList.remove(hc); } catch (e) {} }, 600);
    } else if (!toEnemy) {
      stage.classList.remove('qok-shake'); void stage.offsetWidth; stage.classList.add('qok-shake');
      setTimeout(function () { try { stage.classList.remove('qok-shake'); } catch (e) {} }, 460);
      var hf = document.createElement('div'); hf.className = 'qok-hurtflash'; fx.appendChild(hf);
      setTimeout(function () { try { hf.remove(); } catch (e) {} }, 480);
    }
    if (crit) {
      var cflash = document.createElement('div'); cflash.className = 'qok-critflash'; fx.appendChild(cflash);
      setTimeout(function () { try { cflash.remove(); } catch (e) {} }, 440);
    }
    var at = btFxAnchor(toEnemy, rect), cx = at[0], cy = at[1];   // UE-15: above the sprite / beside the HP figure, not on them
    var d = document.createElement('div');
    d.className = 'dmgnum ' + (miss ? 'miss' : (crit ? 'crit' : (toEnemy ? 'enemyhit' : 'playerhit')));
    var missTxt = Z('battle.miss'); if (missTxt === 'battle.miss') missTxt = 'Miss';
    d.textContent = miss ? missTxt : ('-' + dmg);
    d.style.left = cx + 'px'; d.style.top = cy + 'px';
    fx.appendChild(d);
    setTimeout(function () { try { d.remove(); } catch (e) {} }, 950);
    if (crit) {
      var critTxt = Z('battle.critical'); if (critTxt === 'battle.critical') critTxt = 'Critical!';
      var cl = document.createElement('div'); cl.className = 'critlabel'; cl.textContent = critTxt;
      cl.style.left = cx + 'px'; cl.style.top = (cy - (d4On() ? 52 : 40)) + 'px';
      fx.appendChild(cl);
      setTimeout(function () { try { cl.remove(); } catch (e) {} }, 1100);
    }
  }
  // Killing blow: a short, non-blocking collapse on the real `.bmon` element -- reuses the same
  // shake keyframe the hurt-flash already plays (see qok-shake in ui-overhaul.css) and one new
  // keyframe (qok-enemydefeat) built from the same punch-then-settle language as qok-enemycrit,
  // so it reads as part of the same effects family rather than a new style. 620ms total, well
  // under the reward.celebration (900ms) token in design/GAME-FEEL.md, and it never blocks input:
  // the victory message and battleAdvance tap target paint in the same frame as always, this is
  // purely decorative on top. `animation-fill-mode: forwards` (in the CSS rule) holds the faded,
  // shrunk end state so the sprite does not pop back to full size on the next identical-sig
  // repaint while the victory text is still on screen.
  function spawnDefeatFx() {
    if (!root) return;
    var el = root.querySelector('.bmon');
    if (el) { el.classList.remove('qok-defeated'); void el.offsetWidth; el.classList.add('qok-defeated'); }
    _btDefeat = { eng: (getScene('BattleScene') || {}).engine || null, at: Date.now() };   // so a repaint during the victory beats does not bring the sprite back
    var fitBox = el && el.closest ? el.closest('.bfit') : null; if (fitBox) fitBox.classList.add('down');   // the ground shadow goes with it
    if (stage) {
      stage.classList.remove('qok-shake'); void stage.offsetWidth; stage.classList.add('qok-shake');
      setTimeout(function () { try { stage.classList.remove('qok-shake'); } catch (e) {} }, 460);
    }
  }
  function runBattleFx(bs) {
    patchBattle(bs);
    if (_defeatSeq !== _defeatShown) {
      _defeatShown = _defeatSeq;
      try { spawnDefeatFx(); } catch (e) {}
    }
    if (!_lastHit || _lastHit.seq === _hitShown) return;
    _hitShown = _lastHit.seq;
    try { spawnFx(_lastHit); } catch (e) {}
  }
  // ---- battle background (generated biome/boss art behind the battle) ----
  var MAP_BG = {
    sunkenCellar: 'tomb_ruins', whisperingWoodsCave: 'forest', coastalReef: 'obsidian', mistyGrotto: 'cave_misty', crystalCave: 'obsidian',
    ironMine: 'obsidian', stormNest: 'storm_peak', hauntedForest: 'haunted_wood', frozenLake: 'frozen', shadowCave: 'obsidian',
    oasisDepths: 'desert', desertTomb: 'tomb_ruins', banditHideout: 'canyon', scorchedRuins: 'desert',
    emberMines: 'magma', magmaTunnels: 'magma', obsidianCavern: 'obsidian', volcanicForge: 'magma',
    demonBarracks: 'demon_castle', voidRift: 'void', demonCastle: 'demon_castle',
    stormreachIsles: 'storm_peak', frostfallPeaks: 'frozen', sunkenTempleIsle: 'tomb_ruins', twilightRealm: 'void',
    // B2 (day 4): the portal DUNGEONS have their own map ids, so every regular fight in them fell back to the meadow.
    stormreachSpire: 'storm_peak', frostfallCavern: 'frozen', sunkenTempleDungeon: 'tomb_ruins', twilightDungeon: 'void'
  };
  // Dec 2026: five indoor dungeons fought on a beach, a mountain road or in a wood (on a phone only the middle of
  // cave_misty shows, which is trees). They now stand in one of the game's own indoor pictures; where its colour
  // belongs to another place, that picture takes the dungeon's own colour (a CSS blend, no new art),
  // with a soft pool of light behind the enemy so a dark one (Shadow, Cave Spider) still reads.
  var MAP_TINT = { sunkenCellar: 'rgba(96,122,140,.62)', coastalReef: 'rgba(20,150,150,.80)', ironMine: 'rgba(150,104,62,.85)', crystalCave: 'rgba(104,140,205,.62)', shadowCave: 'rgba(112,100,150,.30)' };
  function battleTint(key) {
    try { var id = (pstate() && pstate().position || {}).mapId; return (id && MAP_BG[id] === key && MAP_TINT[id]) || ''; } catch (e) { return ''; }
  }
  // B3 (day 4): an overworld fight takes its backdrop from the ENCOUNTER ZONE the fight was rolled in
  // (BattleScene.currentZone), not from the hero's latitude. Acts 3 and 4 share the zone id
  // scorched-wastes: the acts index gives rows below 88 to Act 4 (ash and lava), the rest to Act 3 (sand).
  // Act 5's open ground is dead thorn wood under a dusk sky, not a castle hall. Latitude stays as the
  // fallback for a zone this table does not know. Switch: localStorage qok-zone-bg=0 (latitude only).
  var ZONE_BG = { 'greenhollow-plains': 'grass_plains', 'whispering-woods': 'forest', 'crystal-coast': 'coast', 'iron-mountains': 'mountains', 'demons-threshold': 'haunted_wood' };
  function zoneBg(zone, y) {
    if (!zone || !btOn('qok-zone-bg')) return null;
    if (zone === 'scorched-wastes') return (y || 0) < 88 ? 'magma' : 'desert';
    return ZONE_BG[zone] || null;
  }
  var BOSS_BG = { stormSentinel: 'boss_storm_sentinel', frostMonarch: 'boss_frost_monarch', swordWraith: 'boss_sword_wraith', celestialGuardian: 'boss_celestial_guardian', demonKing: 'boss_demon_king' };
  // Per-bg enemy-feet Y (% of the scene height). Most platforms sit at the default 64%, but a few
  // boss daises are drawn higher in the frame, so the enemy must rise to land ON them. Tuned visually.
  var FEET_Y = { boss_storm_sentinel: 58, boss_demon_king: 60, boss_frost_monarch: 60, boss_sword_wraith: 60, boss_celestial_guardian: 61 };   // last three: B11 (day 4), they stood on the front rim
  // Every boss (not just the 5 arena bosses) renders larger than a regular monster. A monster is a
  // boss if aiPattern==='boss' OR its id is in the engine's mid/late/final-boss tier lists (getEnemyTier).
  var BOSS_IDS = { demonKing:1, flameTitan:1, swordWraith:1, celestialGuardian:1, stormSentinel:1, frostMonarch:1,
    giantToad:1, serpent:1, giantCrab:1, kraken:1, dragon:1, sandGolem:1, iceWyrm:1, lavaWyrm:1, stormHarpy:1, banditLord:1, lich:1 };
  function isBossMonster(m) { return !!(m && (m.aiPattern === 'boss' || BOSS_IDS[m.id])); }
  function overworldBg(y) { y = y || 0; if (y < 100) return 'demon_castle'; if (y < 170) return 'magma'; if (y < 260) return 'mountains'; if (y < 320) return 'forest'; return 'grass_plains'; }
  function battleBgKey(bs) {
    try {
      var m = bs && bs.monster;
      if (m && m.id && BOSS_BG[m.id]) return BOSS_BG[m.id]; // 5 legendary/final bosses get their own arena
      var pos = (pstate() && pstate().position) || {};
      if (pos.mapId && pos.mapId !== 'overworld') return MAP_BG[pos.mapId] || 'cave_misty';   // an unknown dungeon is a cave, never the sunny meadow
      return zoneBg(bs && bs.currentZone, pos.y) || overworldBg(pos.y); // overworld: by encounter zone, latitude band as the fallback
    } catch (e) { return 'grass_plains'; }
  }
  var _curBg = null, _curTint = '';
  function setBattleBg(bs) {
    if (!root) return;
    var key = battleBgKey(bs);
    var tint = battleTint(key);
    if (key === _curBg && tint === _curTint) return;
    _curBg = key; _curTint = tint;
    // Full-bleed bg on #qok-ui (border-box → covers the safe-area padding too, so the scene
    // continues behind the HUD — no black panel). position:center bottom keeps the FOREGROUND
    // anchored low; the monster is pinned to the HUD-top (.bstage flex:1, bottom-aligned), which
    // lands on that foreground. Scrim darkens the bottom for HUD legibility, lifts in the middle
    // so the monster reads clearly. Set here so it survives paint().
    root.style.backgroundImage = "linear-gradient(180deg, rgba(8,9,20,.30) 0%, rgba(8,9,20,.08) 34%, rgba(8,9,20,.10) 58%, rgba(8,9,20,.38) 100%), " + (tint ? "radial-gradient(62% 26% at 50% 53%, rgba(214,226,240,.30), rgba(214,226,240,0) 100%), linear-gradient(" + tint + "," + tint + "), " : "") + "url('assets/backgrounds/bg-" + key + ".webp')";
    root.style.backgroundBlendMode = tint ? 'normal, normal, color, normal' : '';
    root.style.setProperty('--qok-feety', (FEET_Y[key] || 64) + '%'); // raise the enemy onto bgs whose platform sits higher
  }
  function clearBattleBg() { if (root && _curBg !== null) { root.style.backgroundImage = ''; _curBg = null; } }
  // ---- Gilded Rail command selector ----
  var _lastBattlePhase = null;
  // The four rail cells are narrow, so a long label has to SHRINK, never wrap. Measured once per
  // built strip (paint() replaces the element, which clears the flag). `.fitting` gives every label
  // the SELECTED letter-spacing for the measurement, so moving the cursor onto a label that only
  // just fits cannot push it back out of its cell.
  function fitRailLabels(rail) {
    if (rail.__qokFitted) return;
    rail.__qokFitted = true;
    var labs = rail.querySelectorAll('.railcmd .lab');
    rail.classList.add('fitting');
    for (var i = 0; i < labs.length; i++) {
      var el = labs[i], size = d4On() ? 15 : 12.5;   // B14 / UE-18: was 12.5 (and is again under qok-d4-ui=0)
      el.style.fontSize = '';
      for (var g = 0; g < 10 && el.scrollWidth > el.clientWidth; g++) {
        size -= 0.5;
        el.style.fontSize = size + 'px';
      }
    }
    rail.classList.remove('fitting');
  }
  // LAST INPUT DEVICE WINS. The gold plate is a KEYBOARD/GAMEPAD cursor, not a resting choice:
  // owner-approved 2026-08-08 (variant A of design/mockups/battle-commands/index.html). Before
  // this the plate sat on Attack from the moment the menu opened, so every turn looked half-taken
  // before the player had touched anything, and a tap only teleported the plate — the button the
  // finger actually landed on said nothing back. Arrow/confirm keys raise the flag, the next
  // pointerdown anywhere in the overlay drops it.
  //
  // The flag is applied HERE rather than folded into renderBattle's `dyn` signature on purpose.
  // Putting it in `dyn` would rebuild the whole strip on every cursor change, which is exactly
  // what the comment at the `dyn = 'menu'` assignment forbids: a rebuilt plate is already at its
  // destination and cannot interpolate to it, killing the locked 120ms travel.
  var railKb = false;
  function setRailKb(on) {
    on = !!on;
    if (railKb === on) return;
    railKb = on;
    // THE SAME SIGNAL, EXTENDED TO EVERY LIST SCREEN. `.sel` is a CURSOR on Items, Equip, Settings,
    // Shop, the healer prompt and the battle quiz, so on a touch device index 0 sat gold-outlined
    // from the moment the screen opened and something always looked chosen when nothing was -- worst
    // on the quiz, where the first answer read as pre-selected before the player had touched it.
    // Owner ruled 2026-08-11: "Remove it on touch, same as the rail", the rail being his own
    // 2026-08-08 lock. Toggled on the ROOT and BEFORE the battle-only return below, because these
    // screens are not the battle.
    //
    // Only the CURSOR rules are gated in the stylesheet. `.swatch.sel` (hero colour), `.gchip.sel`
    // (grade) and the intro variant keep their own rules untouched, because those mark a real CHOICE
    // the player has made and must stay visible whatever the input device.
    if (root) root.classList.toggle('kbnav', railKb);
    if (curScreen !== 'battle') return;
    var bs = getScene('BattleScene');
    if (bs && bs.phase === 'playerMenu') paintRailSelection(bs.menuIndex); // repaint NOW, not on the next 50ms poll
  }
  // Move the plate WITHOUT rebuilding the strip, so the transition interpolates instead of
  // restarting. Writing the same transform back would also restart it, hence the compare.
  function paintRailSelection(i) {
    if (!stage) return;
    var rail = stage.querySelector('.rail');
    if (!rail) return;
    var plate = rail.querySelector('.railplate');
    if (plate) {
      // Kept in position even while hidden, so the cursor reappears where the scene's menuIndex
      // actually is instead of sliding in from wherever it was last seen.
      var want = 'translateX(' + (i * 100) + '%)';
      if (plate.style.transform !== want) plate.style.transform = want;
    }
    rail.classList.toggle('kb', railKb);   // .kb is what reveals the plate; see ui-overhaul.css
    var cells = rail.querySelectorAll('.railcmd');
    for (var k = 0; k < cells.length; k++) cells[k].classList.toggle('on', railKb && k === i);
    fitRailLabels(rail);
  }

  // ============================================================
  //  BATTLE STAGE, day 4 design review
  //  (battles B7 B9 B14, ui-en UE-01 UE-12 UE-13 UE-15, ui-ja UJ-03 UJ-05 UJ-06).
  //  Switches, all localStorage, '0' = the look before this block:
  //    qok-enemy-fit      enemy sized from its painted box + ground shadow (0: sized from the canvas, sticker glow)
  //    qok-victory-grand  victory / level up / boss win as celebration beats (0: the plain four-line box)
  //    qok-quiz-tag       a short Attack / Defend tag above the question (0: the two-line story header)
  //    qok-zone-bg        overworld backdrop by encounter zone (0: by latitude only), see zoneBg()
  //  Check: scripts/auto/checks/battle-stage.cjs.
  // ============================================================
  function btOn(k) { try { return window.localStorage.getItem(k) !== '0'; } catch (e) { return true; } }
  // The day 4 looks that have no switch of their own: one switch, qok-d4-ui=0, read once at the top of this file (U2-2).
  function d4On() { return window.__QOK_D4_UI__ !== false; }
  // Painted bounds of every HD sprite: [canvasW, canvasH, left, top, right, bottom] in source pixels.
  // GENERATED by scripts/auto/battle/monster_bounds.py (--check fails when a sprite changes); never
  // measured at run time. All 75 files are 1024 px wide but the figure fills 487 to 923 px of that,
  // so sizing from the canvas made a narrow boss smaller than its dungeon's bat (B7).
  var MON_BOX = {
    ancientSphinx:[1024,894,171,144,895,892], ashenGuardian:[1024,917,100,128,924,915], bandit:[1024,909,156,130,759,906],
    banditArcher:[1024,940,179,109,858,938], banditLord:[1024,940,68,106,970,938], bat:[1024,579,85,138,935,577],
    blizzardBear:[1024,918,122,107,892,916], bruiser:[1024,912,152,143,837,910], bug:[1024,783,169,229,855,781],
    celestialGuardian:[1024,918,119,123,903,916], chimera:[1024,844,65,170,937,842], cloudWraith:[1024,913,155,143,859,911],
    coralTitan:[1024,863,84,142,934,861], crab:[1024,811,129,225,890,809], crystalHydra:[1024,1073,115,118,901,1045],
    darkKnight:[1024,1064,111,85,848,1036], darkSorcerer:[1024,922,158,120,828,920], demon:[1024,867,112,172,907,864],
    demonKing:[1024,921,48,113,971,918], dragon:[1024,894,67,140,954,891], fireElemental:[1024,934,116,106,887,931],
    flameBat:[1024,752,65,301,961,750], flameTitan:[1024,909,65,94,949,906], frostMonarch:[1024,915,191,72,836,913],
    frostStalker:[1024,853,108,182,916,851], frostWolf:[1024,895,119,147,904,893], frozenSkeleton:[1024,903,129,125,784,901],
    giantCrab:[1024,908,71,122,949,906], giantToad:[1024,820,106,217,918,818], glacialGolem:[1024,885,108,133,900,883],
    golem:[1024,860,101,162,916,858], harpy:[1024,902,134,136,885,900], iceSprite:[1024,926,232,107,775,924], iceWyrm:[1024,880,154,117,881,877],
    jellyfish:[1024,899,226,147,791,897], knifeSneak:[1024,901,195,119,856,899], knight:[1024,896,109,91,826,894], kraken:[1024,859,98,168,910,857],
    lavaGolem:[1024,866,83,171,936,863], lavaWyrm:[1024,883,170,141,855,881], lich:[1024,928,151,111,872,926], lizard:[1024,875,175,141,841,872],
    magmaBeetleKing:[1024,858,96,184,922,856], magmaSlime:[1024,765,103,316,911,762], merfolk:[1024,874,189,148,782,872],
    mimic:[1024,891,166,172,848,889], mosswarden:[1024,876,121,163,888,874], mummy:[1024,879,225,153,796,877], mushroom:[1024,827,174,192,851,824],
    nullDevourer:[1024,902,110,126,907,900], oreColossus:[1024,883,100,164,915,881], phantomStag:[1024,964,140,66,894,962],
    piranha:[1024,847,164,126,886,845], rabbit:[1024,875,269,142,767,872], sandGolem:[1024,898,70,136,946,895],
    sandSerpentQueen:[1024,929,186,113,842,926], sandWraith:[1024,924,116,110,894,921], seaStar:[1024,844,112,144,910,841],
    serpent:[1024,854,199,135,813,851], shadow:[1024,962,126,101,889,960], shadowWisp:[1024,891,273,151,760,889], skeleton:[1024,892,132,145,803,890],
    slime:[1024,781,163,195,874,753], spider:[1024,849,156,203,868,846], stormHarpy:[1024,927,95,93,930,925], stormRaptor:[1024,896,96,139,926,894],
    stormSentinel:[1024,949,109,68,906,947], swordWraith:[1024,915,159,121,859,912], templeGuard:[1024,923,168,87,850,921],
    thornvineLurker:[1024,872,104,152,909,870], voidShade:[1024,954,167,116,873,952], warGeneralMalachar:[1024,922,78,98,925,920],
    wolf:[1024,852,250,178,835,850], wraith:[1024,923,176,132,842,921], wyvern:[1024,919,84,140,924,917]
  };
  // Sizes are in units of one regular enemy's height band: [height, width] the painted box must fit in.
  // Small creatures stand at 75%, a boss at 1.4x, in every layout (the unit shrinks when the stage is short).
  var BT_BAND = { reg: [1, 1.18], small: [0.75, 0.885], boss: [1.4, 1.72] }, BT_UNIT = 200, BT_FLY_LIFT = 18;
  var MON_SMALL = { rabbit: 1, bug: 1, slime: 1, bat: 1, mushroom: 1, magmaSlime: 1, flameBat: 1, iceSprite: 1, shadowWisp: 1, seaStar: 1, piranha: 1, jellyfish: 1 };
  // Repainted from cut-off busts to full figures (Dec 2026): how much taller the whole figure is than the bust
  // the bands above were set for, so the head and body keep the size they had. Never past the room there is.
  // The knight would need 1.3; at that he stands as tall as his own General (1.4), so he stops where a boss is still 1.25 x him.
  var MON_FULL = { darkKnight: 1.11, crystalHydra: 1.36 };
  // Creatures with no feet on the ground: lifted a little, with a smaller, fainter shadow under them (B9).
  var MON_FLY = { bat: 1, flameBat: 1, cloudWraith: 1, fireElemental: 1, iceSprite: 1, jellyfish: 1, sandWraith: 1, shadow: 1, shadowWisp: 1, voidShade: 1, wraith: 1, piranha: 1, wyvern: 1 };
  function btPct(v) { return (Math.round(v * 100000) / 1000) + '%'; }
  var _btDefeat = null;   // { eng, at }: when the killing-blow collapse started on this fight's sprite
  function btDownAttr(bs) {
    var d = _btDefeat, none = { cls: '', style: '', gone: false };
    if (!d || !bs || !bs.engine || d.eng !== bs.engine || bs.engine.state !== 'victory') return none;
    var ms = Date.now() - d.at;
    if (ms >= 620) return { cls: '', style: ' style="visibility:hidden;"', gone: true };
    return { cls: ' qok-defeated', style: ' style="animation-delay:-' + ms + 'ms;"', gone: false, delay: ms };   // repainted mid-collapse: carry on from where it was
  }
  function btMonHtml(sprite, src, boss, down) {
    var id = String(sprite || '').replace(/^monster-/, ''), b = MON_BOX[id];
    if (!b || !src || !isMonsterHd(sprite)) return '';   // the 128 px stand-in shown while the HD file loads keeps the old sizing
    var pw = b[4] - b[2], ph = b[5] - b[3], k = boss ? 'boss' : (MON_SMALL[id] ? 'small' : 'reg'), fly = !!MON_FLY[id];
    var anim = down.gone ? '' : (down.cls ? 'animation-delay:-' + down.delay + 'ms;' : '');
    return '<div class="bfit ' + k + (fly ? ' fly' : '') + (down.gone ? ' gone' : '') + (down.cls ? ' down' : '') + '" data-k="' + k + '" data-pw="' + pw + '" data-ph="' + ph + '" data-full="' + (MON_FULL[id] || 1) + '" data-lift="' + (fly ? BT_FLY_LIFT : 0) + '" style="aspect-ratio:' + pw + '/' + ph + ';">' +
      '<i class="bshadow"></i><div class="bfloat"' + (fly ? ' style="transform:translateY(-' + BT_FLY_LIFT + 'px);"' : '') + '>' +
      '<img class="bmon hd' + down.cls + '" src="' + src + '" alt="" style="width:' + btPct(b[0] / pw) + ';left:' + btPct(-b[2] / pw) + ';top:' + btPct(-b[3] / ph) + ';' + anim + '" /></div></div>';
  }
  /* RECTS UNDER CSS ZOOM (U2-5, day 4 review). On tablets the name bar (.enemy-card) and the HUD
     (.hudwrap) carry CSS `zoom` (ui-overhaul.css, the two tablet media blocks). Engines disagree on
     getBoundingClientRect() there: one answers in viewport px, another in the element's own zoomed
     px (the whole rect divided by its effective zoom), so "the bottom of the name bar" was a
     different number in WebKit and in Chromium and the enemy was fitted against the wrong line.
     btRect() always answers in viewport px. It does not guess the engine: for each effective zoom it
     measures once what this engine reports for a hidden 100 px box under that zoom, and divides by
     that factor (1, or 1/zoom). With no zoom on the element or its ancestors it is the plain rect. */
  var _btZoomK = {};
  function btEffZoom(el) {
    var z = 1;
    try { for (var n = el; n && n.nodeType === 1; n = n.parentElement) { var v = parseFloat(window.getComputedStyle(n).zoom); if (v > 0) z *= v; } } catch (e) { z = 1; }
    return z;
  }
  function btRectK(z) {
    if (!(z > 0) || Math.abs(z - 1) < 0.001) return 1;
    var key = z.toFixed(4);
    if (_btZoomK[key] == null) {
      var k = 1, got = false;
      try {
        var p = document.createElement('div');
        p.style.cssText = 'position:fixed;left:0;top:0;width:100px;height:100px;margin:0;padding:0;border:0;visibility:hidden;pointer-events:none;zoom:' + z + ';';
        document.body.appendChild(p);
        var h = p.getBoundingClientRect().height; document.body.removeChild(p);
        if (h > 0) { k = h / (100 * z); got = true; }
      } catch (e) { k = 1; got = false; }
      if (!got) return 1;                                   // nothing measured (not laid out yet): do not cache a guess for the session
      _btZoomK[key] = (k > 0.05 && k < 20) ? k : 1;
    }
    return _btZoomK[key];
  }
  function btRect(el) {
    var r = el.getBoundingClientRect(), k = btRectK(btEffZoom(el));
    if (k === 1) return r;
    return { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k, width: r.width / k, height: r.height / k };
  }
  // The painted box in CSS px: as large as its band allows between the name bar and the feet line,
  // so it can never reach the name bar, and the HUD below starts under the feet line.
  function btFitEnemy() {
    if (!stage) return;
    var box = stage.querySelector('.bfit'), st = stage.querySelector('.bstage');
    if (!box || !st) return;
    var card = stage.querySelector('.enemy-card'), sr = btRect(st), cr = card ? btRect(card) : null;   // btRect: the name bar carries CSS zoom on tablets (U2-5)
    var band = BT_BAND[box.getAttribute('data-k')] || BT_BAND.reg, pw = +box.getAttribute('data-pw') || 1, ph = +box.getAttribute('data-ph') || 1;
    var availH = sr.bottom - (cr ? cr.bottom : sr.top) - 10 - (+box.getAttribute('data-lift') || 0), availW = sr.width - 28;
    var unit = Math.min(BT_UNIT * Math.max(1, Math.min(1.7, sr.width / 390)), availH / BT_BAND.boss[0], availW / BT_BAND.boss[1]);
    var s = Math.max(0, Math.min(unit * band[0] * (+box.getAttribute('data-full') || 1) / ph, unit * band[1] / pw, availH / ph, availW / pw));
    box.style.width = Math.round(pw * s) + 'px'; box.style.height = Math.round(ph * s) + 'px';
  }
  // Japanese battle text. The strings put spaces between phrases but run their sentences together
  // ("...あらわれた！こたえて こうげきだ！", "...攻撃！ 答えの 力で ダメージが 減った！ 1の ダメージ！"), so the box
  // broke inside a sentence and parted a number from its noun. Here every sentence is its own line,
  // every phrase is unbreakable, and "1の ダメージ" is one phrase. Wording is untouched.
  function btSentences(text) {
    var out = [];
    String(text == null ? '' : text).replace(/(\d+の) (?=ダメージ)/g, '$1 ').split('\n').forEach(function (line) {
      line.replace(/([！？。]+)\s*/g, '$1\n').replace(/([!?]+) +/g, '$1\n').split('\n').forEach(function (s) { s = s.replace(/^\s+|\s+$/g, ''); if (s) out.push(s); });
    });
    return out;
  }
  function btPhraseSpans(sentence) {
    return sentence.split(/ +/).map(function (w) { return '<span class="mw">' + esc(w) + '</span>'; }).join(' ');
  }
  function btMsgLines(mt) {
    // English too: "Shadow Wolf attacks! 12 damage!" broke between the number and "damage!". The single space
    // between the line spans keeps textContent equal to the game's own string.
    if (!mt || !btOn('qok-msg-lines')) return null;
    return btSentences(mt).map(function (s) { return '<span class="ml">' + btPhraseSpans(s) + '</span>'; }).join(' ');
  }
  // A phrase with no spaces in it ("魔王マラカールは毒の霧を放った！") cannot wrap: shrink the text until it fits
  // inside the padding instead of running edge to edge or splitting inside a word (UJ-03).
  function btFitText() {
    if (!stage) return;
    var els = stage.querySelectorAll('.msg.mls, .qprompt.mls');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], cs = window.getComputedStyle(el), size = parseFloat(cs.fontSize) || 22;
      var avail = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0), words = el.querySelectorAll('.mw');
      // 1. a message sentence that is only a little too long for its line gives up to 3 px of size rather than
      //    leave its last phrase alone on a second line ("...ダメージが / 減った！"); longer ones wrap balanced at a phrase space
      var lines = (el.classList.contains('msg') && isJa()) ? el.querySelectorAll('.ml') : [], size0 = size;   // English wraps balanced at full size
      var wrapped = function () {
        for (var l = 0; l < lines.length; l++) { var ws = lines[l].querySelectorAll('.mw'); if (ws.length > 1 && ws[ws.length - 1].offsetTop > ws[0].offsetTop + 4) return true; }
        return false;
      };
      while (size > size0 - 3 && wrapped()) { size -= 1; el.style.fontSize = size + 'px'; }
      if (wrapped()) { size = size0; el.style.fontSize = ''; }   // not enough: back to full size, wrapped
      // 2. a phrase wider than the box itself: shrink until it is inside the padding (never below 15 px)
      for (var h = 0; h < 12 && size > 15; h++) {
        var widest = 0; for (var w = 0; w < words.length; w++) widest = Math.max(widest, words[w].offsetWidth);
        if (widest <= avail) break;
        size -= 1; el.style.fontSize = size + 'px';
      }
    }
  }
  // Once per repaint. The marker lives on the painted node, not on the signature: paint() also rebuilds
  // the stage for the SAME signature (lastSig is cleared when the HD sprite arrives), and a new node is unfitted.
  function btAfterPaint(force) {
    var node = stage && stage.firstChild;
    if (!node || (node.__btFitted && !force)) return;
    node.__btFitted = true;
    try { btFitEnemy(); btFitText(); } catch (e) {}
  }
  try { window.addEventListener('resize', function () { if (curScreen === 'battle') btAfterPaint(true); }); } catch (e) {}
  // ---- quiz header (UE-12, UJ-05) ----
  // The two-line story sentence above every question becomes a short mode tag: the command's own
  // icon and word, the same pair the keypad's Enter key carries. The question is the largest text.
  function btQuizHead(bs, key) {
    if (!btOn('qok-quiz-tag')) {
      var text = Z(key);
      if (!isJa()) return '<div class="qprompt">' + esc(text) + '</div>';
      // switch off, Japanese: break between the two sentences first, never inside the second one
      return '<div class="qprompt mls">' + btSentences(text).map(function (s) { return '<span class="ml">' + btPhraseSpans(s) + '</span>'; }).join(' ') + '</div>';
    }
    var atk = !!bs.quizForPlayer;
    return '<div class="qtag ' + (atk ? 'atk' : 'def') + '">' + battleIcon(atk ? 0 : 1) + '<span>' + esc(Z(atk ? 'battle.attack' : 'battle.defend')) + '</span></div>';
  }
  function btUnits(s) { var n = 0; s = String(s == null ? '' : s); for (var i = 0; i < s.length; i++) n += s.charCodeAt(i) > 0x2e7f ? 2 : 1; return n; }
  // Question size by length: the bank is proven to fit two lines at 24 px (checks/quiz-content.cjs FIT),
  // so only a question short enough to stay on its lines is drawn larger.
  function btQSize(text) { if (!btOn('qok-quiz-tag')) return ''; var u = btUnits(text); return u <= 14 ? ' q1' : (u <= 18 ? ' q2' : ' q3'); }
  // Answer size in the four-button quiz (UE-13): digits at least as large as the question; a long word answer steps down to fit its button.
  function btASize(text) { if (!d4On()) return ''; var u = btUnits(text); return u <= 5 ? ' a1' : (u <= 8 ? ' a2' : (u <= 11 ? ' a3' : '')); }
  // ---- floating numbers (UE-15) ----
  // A hit on the enemy starts just ABOVE the painted sprite (never on it, never under the name bar);
  // a hit on the player starts above the HP figure at the right end of the player bar.
  function btFxAnchor(toEnemy, rect) {
    var W = window.innerWidth, H = window.innerHeight;
    // qok-d4-ui=0: the anchor before day 4 (on the sprite, on the player bar)
    if (!d4On()) return [rect ? rect.left + rect.width / 2 : W / 2, rect ? rect.top + rect.height * (toEnemy ? 0.42 : 0.3) : H * (toEnemy ? 0.36 : 0.7)];
    try {
      if (toEnemy) {
        var f = root.querySelector('.bfit'), r = f ? btRect(f) : rect, card = root.querySelector('.enemy-card');
        if (!r) return [W / 2, H * 0.3];
        var lift = f ? (+f.getAttribute('data-lift') || 0) : 0, floor = card ? btRect(card).bottom + 62 : 110;   // btRect: viewport px under the tablet zoom, in every engine (U2-5)
        return [r.left + r.width / 2, Math.max(floor, r.top - lift - (f ? 20 : -14))];
      }
      var hp = root.querySelector('.pbar .bhp'), pb = root.querySelector('.pbar');
      if (hp && pb) { var a = btRect(hp); return [Math.min(W - 44, a.left + a.width / 2), btRect(pb).top - 18]; }
    } catch (e) {}
    return rect ? [rect.left + rect.width / 2, rect.top] : [W / 2, H * (toEnemy ? 0.36 : 0.7)];
  }
  // ---- grand victory (UE-01) ----
  // The frozen scene shows ONE message for a win ("Victory! / Gained 2 EXP! / Gained 1 G! / Mika reached
  // Level 5!") and closes it by itself after at most 3 s, or on a tap. That window is kept exactly: the
  // same message is drawn as beats in the vocabulary of the ending card the owner approved (stars, gold
  // headline, rays, result tiles). Beat 1: Victory + EXP and gold tiles while the enemy falls. Beat 2,
  // only on a level up: the hero in a sunburst under "Level N!". A boss win is the larger version ("You beat
  // <boss>!" as the kicker, big rays, confetti; the name alone over "Victory!" read as if the boss had won). Apart from that no new sentence is added and nothing waits longer than before:
  // the scene's own timer still ends it, and a tap during beat 1 of a level up turns to beat 2 instead of waiting.
  var _btVic = null, BT_BEAT_MS = 1100;
  function btVictoryStart(bs, x) {
    try { _btVic = { eng: bs.engine, exp: x.expGain | 0, gold: x.goldGain | 0, level: x.levelUp ? (x.levelUp.newLevel | 0) : 0, boss: isBossMonster(bs.monster), t0: 0, beat: 0 }; } catch (e) { _btVic = null; }
  }
  function btVicLive(bs) { var v = _btVic; return (v && bs && bs.engine && v.eng === bs.engine && bs.engine.state === 'victory' && btOn('qok-victory-grand')) ? v : null; }
  function btVicTap(bs) {
    var v = btVicLive(bs);
    if (!v || !v.t0 || !v.level || v.beat) return false;
    v.beat = 1; return true;
  }
  function btVicView(bs, mt, ename, st) {
    var v = btVicLive(bs), head = Z('battle.victory');
    if (!v || !mt || mt.indexOf(head) !== 0) return null;
    if (!v.t0) v.t0 = Date.now();
    if (v.level && !v.beat && Date.now() - v.t0 >= BT_BEAT_MS) v.beat = 1;
    var lvl = !!(v.level && v.beat), i;
    // Anything the scene appended after its four own lines (quest objectives complete, the crystal line) is kept, small, under the tiles.
    var notes = mt.split('\n').slice(1 + (v.exp ? 1 : 0) + (v.gold ? 1 : 0) + (v.level ? 1 : 0));
    var title = lvl ? T3('Level ' + v.level + '!', 'レベル' + v.level + '！', 'レベル' + v.level + '！') : head;
    // headline width in em: the whole line, or for a boss its longest phrase (a boss headline may take two lines)
    var em = 0, parts = v.boss ? title.split(' ') : [title];
    for (i = 0; i < parts.length; i++) em = Math.max(em, btUnits(parts[i]) * 0.56);
    var fx = '';
    if (v.boss || lvl) {
      var cols = ['#f0cd78', '#fff6d8', '#c9a961', '#6fd3c0', '#e8788a', '#a99cf0'];
      if (v.boss) for (i = 0; i < 22; i++) {
        var cw = 5 + (i % 3) * 2;
        fx += '<span style="left:' + ((i * 37 + 11) % 100) + '%;width:' + cw + 'px;height:' + Math.round(cw * 1.6) + 'px;background:' + cols[i % cols.length] +
          ';animation-duration:' + (4 + (i * 7 % 5)) + 's;animation-delay:' + (-((i * 13) % 40) / 10) + 's;"></span>';
      }
      for (i = 0; i < 7; i++) fx += '<em style="left:' + ((i * 23 + 8) % 92) + '%;top:' + ((i * 31 + 6) % 70) + '%;font-size:' + (10 + (i % 3) * 6) + 'px;animation-delay:' + (-(i * 0.37)).toFixed(2) + 's;">✦</em>';
      fx = '<div class="bvfx">' + fx + '</div>';
    }
    var stageHtml = '<div class="bvic' + (v.boss ? ' boss' : '') + (lvl ? ' lvl' : ' win') + '"><i class="bvscrim"></i>' + fx +
      '<div class="bvtop">' + (lvl ? '' : '<i class="bvrays"></i>') + '<div class="bvstars"><b>★</b><b>★</b><b>★</b></div>' +
      ((v.boss && !lvl) ? '<div class="bvkick"><i></i><span>' + esc(T3('You beat ' + ename + '!', ename + 'を たおした！', ename + 'を 倒した！')) + '</span><i></i></div>' : '') +
      '<div class="bvhead" style="--em:' + em.toFixed(2) + ';">' + esc(title) + '</div></div>' +
      (lvl ? '<div class="bvhero">' + heroImg(104, st.heroColor) + '</div>' : '') + '</div>';
    function tile(val, lab) { return '<div class="bvtile"><b>+' + val + '</b><span>' + esc(lab) + '</span></div>'; }
    var hudHtml = '<div class="bvres' + (lvl ? ' still' : '') + '" data-act="battleAdvance"><div class="bvtiles">' + (v.exp ? tile(v.exp, Z('menu.exp')) : '') + (v.gold ? tile(v.gold, Z('menu.gold')) : '') + '</div>';
    for (i = 0; i < notes.length; i++) if (notes[i]) hudHtml += '<div class="bvnote">' + esc(notes[i]) + '</div>';
    return { stage: stageHtml, hud: hudHtml + '</div>', dyn: 'vic|' + (lvl ? 'L' : 'W') + '|' + mt + '|' + (lvl && getHeroSrc(st.heroColor) ? 1 : 0) };
  }
  window.__QOK_BATTLE_STAGE__ = { box: MON_BOX, band: BT_BAND, small: MON_SMALL, fly: MON_FLY, rect: btRect, zoomReset: function () { _btZoomK = {}; }, refit: function () { btAfterPaint(true); }, bgKey: function () { return _curBg; }, victory: function () { return _btVic ? { exp: _btVic.exp, gold: _btVic.gold, level: _btVic.level, boss: _btVic.boss, beat: _btVic.beat } : null; } };

  // The bundle's item menu lists the first FOUR consumables in the order she got them. With a Smoke Bomb
  // and an Escape Crystal in front, Hi-Potion and Elixir never showed in a fight; and an Escape Crystal does
  // nothing in a fight but was used up and cost the turn. The menu lists what works in a fight, weakest first.
  var BT_ITEMS = ['herb', 'potion', 'hiPotion', 'elixir', 'smokeBomb'];
  function btItemMenu(bs) {
    if (bs.__qokItemMenu || !bs.showItemMenu) return;
    bs.__qokItemMenu = true;
    var orig = bs.showItemMenu;
    bs.showItemMenu = function () {
      orig.apply(this, arguments);
      var self = this, p = player();
      if (!p || !p.getItemCount) return;
      this.itemMenuItems.forEach(function (o) { o.destroy(); });
      this.itemMenuItems = BT_ITEMS.filter(function (id) { return p.getItemCount(id) > 0; }).concat('__cancel__').map(function (id) {
        return self.add.text(0, 0, '').setVisible(false).setData('itemId', id).setData('isMenu', true);
      });
    };
  }

  function renderBattle() {
    var bs = getScene('BattleScene'), p = player(), st = pstate();
    if (!bs || !p || !st) return;
    btItemMenu(bs);
    var phase = bs.phase, loc = locale();
    var isQuiz = (phase === 'playerQuiz' || phase === 'enemyQuiz') && bs.quizQuestion;

    // ---- enemy card + monster + bottom HUD (fully opaque; enemy stays visible in EVERY phase, incl. quiz) ----
    var ehp = bs.engine ? bs.engine.monsterHp : 0, emax = (bs.monster && bs.monster.baseHp) || 1;
    var eR = Math.max(0, Math.min(1, emax ? ehp / emax : 0));
    var ename = bs.monster ? Z(bs.monster.nameKey) : '';
    var sprite = (bs.monster && bs.monster.spriteKey) ? bs.monster.spriteKey : '';
    var bossCls = isBossMonster(bs.monster) ? ' boss' : ''; // bosses render larger than regular monsters
    var enemyCard = '<div class="enemy-card"><div style="flex:1;"><div style="font-weight:800;color:var(--ink);font-size:' + (d4On() ? 16 : 14) + 'px;">' + esc(ename) + '</div>' +
      '<div class="hp dark mt6"><i style="width:' + (eR * 100) + '%;background:var(--ruby);"></i></div></div></div>';
    var msrc = getMonsterSrc(sprite);
    var hdCls = isMonsterHd(sprite) ? ' hd' : '';
    var downAttr = btDownAttr(bs);   // a sprite already beaten stays beaten across the victory repaints
    var fitOn = btOn('qok-enemy-fit');
    if (root) root.classList.toggle('btfit', fitOn);
    var monImg = (fitOn && btMonHtml(sprite, msrc, !!bossCls, downAttr)) ||
      (msrc ? '<img class="bmon' + bossCls + hdCls + downAttr.cls + '"' + downAttr.style + ' src="' + msrc + '" alt="" />' : (sprite ? '<div class="bmon' + bossCls + '" style="display:flex;"></div>' : ''));

    var content = '', dyn = '', showPlayerBar = true, stageExtra = '';
    if (isQuiz && kpOn()) {
      var kq = bs.quizQuestion;
      kpSync(bs);
      var kqtext = (kq.questionText && (kq.questionText[loc] || kq.questionText.en)) || '';
      var ktimer = st.timerEnabled ? quizTimerHtml(bs) : '';
      var kPromptKey = bs.quizForPlayer ? 'quiz.answerToAttack' : 'quiz.answerToDefend';
      content = '<div class="qcard panel kp">' + ktimer +
        btQuizHead(bs, kPromptKey) +
        '<div class="qq' + btQSize(kqtext) + '">' + esc(kqtext) + '</div>' + kpHtml(bs) + '</div>';
      dyn = 'kp|' + btOn('qok-quiz-tag') + kPromptKey + '|' + kqtext + '|' + _kp.v + '|' + (_kp.miss ? 'm' : '') + '|' + (_kp.busy ? 'b' : '') + '|' + (npIsOpen() ? 'n' : '');
      showPlayerBar = false;
    } else if (isQuiz) {
      var q = bs.quizQuestion;
      var qtext = (q.questionText && (q.questionText[loc] || q.questionText.en)) || '';
      var ans = q.answers || [];
      var timer = st.timerEnabled ? quizTimerHtml(bs) : '';
      var ah = '';
      for (var a = 0; a < ans.length; a++) {
        var at = (ans[a].text && (ans[a].text[loc] || ans[a].text.en)) || '';
        ah += '<button class="qbtn' + btASize(at) + (a === bs.quizSelectedIndex ? ' sel' : '') + '" data-act="quizAns" data-i="' + a + '">' + esc(at) + '</button>';
      }
      var quizPromptKey = bs.quizForPlayer ? 'quiz.answerToAttack' : 'quiz.answerToDefend';
      content = '<div class="qcard panel">' + timer +
        btQuizHead(bs, quizPromptKey) +
        '<div class="qq' + btQSize(qtext) + '">' + esc(qtext) + '</div><div class="qans">' + ah + '</div></div>';
      dyn = 'quiz|' + btOn('qok-quiz-tag') + quizPromptKey + '|' + qtext + '|' + bs.quizSelectedIndex + '|' + ans.length;
      showPlayerBar = false; // the quiz card is tall; drop the player bar to keep the enemy on screen
    } else if (phase === 'itemSelect') {
      var ir = '<div class="itemrow">';
      var items = bs.itemMenuItems || [];
      for (var k = 0; k < items.length; k++) {
        var iid = items[k].getData && items[k].getData('itemId');
        if (!iid) continue;
        if (iid === '__cancel__') {
          ir += '<button class="btn btn-slate' + (k === bs.itemMenuIndex ? ' sel' : '') + '" data-act="battleItem" data-i="' + k + '">' + esc(Z('settings.back')) + '</button>';
        } else {
          var it = find(iid), cnt = (player().getItemCount ? player().getItemCount(iid) : 0);
          ir += '<button class="btn btn-gold' + (k === bs.itemMenuIndex ? ' sel' : '') + '" data-act="battleItem" data-i="' + k + '" style="justify-content:space-between;">' +
            '<span class="row" style="gap:8px;">' + itemIcon(it) + esc(Z(it.nameKey)) + '</span><span>×' + cnt + '</span></button>';
        }
      }
      content = ir + '</div>';
      dyn = (bs.itemMenuItems || []).map(function (m) { return (m.getData && m.getData('itemId')) || ''; }).join(',') + '|' + bs.itemMenuIndex;
    } else if (phase === 'playerMenu') {
      // Built with NO cursor: `.kb` and `.on` are added by paintRailSelection() below, which runs
      // in this same synchronous frame. Emitting `on` here and stripping it a moment later would
      // put a resting selection on screen for one paint, which is the thing being removed.
      var ag = '<div class="rail"><div class="railplate" style="transform:translateX(' + (bs.menuIndex * 100) + '%);"></div>';
      for (var m = 0; m < BATTLE_ACT.length; m++) {
        var act = BATTLE_ACT[m], lab = esc((act.key === 'battle.defend' && (d4On() || kpOn())) ? T3('Guard', 'みがまえる', '身構える') : Z(act.key));   // qok-d4-ui=0: Guard only with the keypad, as before day 4
        ag += '<button class="railcmd" style="--tint:' + act.col + ';"' +
          ' data-act="battleMenu" data-i="' + m + '" aria-label="' + lab + '">' +
          battleIcon(act.bi) + '<span class="lab">' + lab + '</span></button>';
      }
      content = ag + '</div>';
      // menuIndex is DELIBERATELY absent from the signature. Repainting on every cursor move would
      // rebuild the plate already at its destination instead of interpolating to it -- which is
      // precisely what makes a menu feel dead. paintRailSelection() moves it in place instead.
      dyn = 'menu';
    } else if (phase === 'message') {
      // After answering, confirmQuizAnswer sets phase=message for the ~1s "Correct/Incorrect"
      // resolve window BEFORE the result applies; the Phaser messageText is still the PREVIOUS
      // (stale) message and the real feedback is hidden behind our overlay. Show the answer
      // feedback ONLY while messageText is still the stale baseline; the moment it changes to the
      // real result (damage / "Victory! +EXP! Level up!" / etc.) show THAT — otherwise the resolve
      // feedback would mask the victory/level-up message on a winning blow (quizContainer lingers).
      var mt = (bs.messageText && bs.messageText.text) || '';
      if (bs.quizContainer && bs.quizQuestion && bs.quizQuestion.answers && mt === _resolveBaseline) {
        var _a = bs.quizQuestion.answers[bs.quizSelectedIndex];
        var _ok = !!(_a && _a.isCorrect);
        var _kpLine = '';
        if (kpOn() && _kp.q === bs.quizQuestion && _kp.typed != null) {
          _kpLine = _ok ? '<div class="kpres"><span class="kpgood">' + esc(_kp.typed) + '</span></div>'
            : '<div class="kpres"><span class="kpbad">' + esc(_kp.typed) + '</span><span class="kparrow">→</span><span class="kpgood">' + esc(kpRight(bs.quizQuestion)) + '</span></div>';
        }
        content = '<div class="msg" style="text-align:center;font-weight:900;' + (_kpLine ? 'flex-direction:column;' : '') + 'color:' + (_ok ? '#5fd089' : '#ef6a60') + ';">' + _kpLine + esc(Z(_ok ? 'quiz.correct' : 'quiz.incorrect')) + '</div>';
        dyn = 'resolve' + _ok + '|' + _kpLine;
      } else {
        var vicView = btVicView(bs, mt, ename, st);   // UE-01: the victory message as celebration beats (null: any other message, or qok-victory-grand=0)
        var jaLines = vicView ? null : btMsgLines(mt); // UJ-03/UJ-06: Japanese, one sentence per line, phrases never split
        if (vicView) { content = vicView.hud; stageExtra = vicView.stage; dyn = vicView.dyn; }
        else if (jaLines) { content = '<div class="msg mls" data-act="battleAdvance" style="cursor:pointer;text-align:center;">' + jaLines + '</div>'; dyn = 'msgj' + mt; }
        else {
        content = '<div class="msg" data-act="battleAdvance" style="cursor:pointer;text-align:center;white-space:pre-line;">' + esc(mt) + '</div>';
        dyn = 'msg' + mt;
        }
      }
    } else {
      // intro / transitional — show only bars
      content = '';
      dyn = 'x' + phase;
    }

    // The Phaser BattleScene advances messages on a "tap anywhere" (s.input pointerdown),
    // but the opaque DOM overlay swallows those taps — so in the message phase we lay a
    // full-area tap target over everything so any tap advances (restores tap-to-continue).
    var tapAdvance = (phase === 'message') ? '<div data-act="battleAdvance" aria-label="Continue" style="position:absolute;inset:0;z-index:40;cursor:pointer;"></div>' : '';
    // The entry animation rides on the hudwrap, but only when the PHASE changed: the screen is also
    // repainted on every HP tick, and animating those would strobe the panel.
    var swap = (phase !== _lastBattlePhase) ? ' swapin' : '';
    _lastBattlePhase = phase;
    var hud = tapAdvance + '<div class="bstage">' + enemyCard + monImg + stageExtra + '</div><div class="hudwrap' + swap + '">' + content + (showPlayerBar ? battlePlayerBar(p, st) : '') + '</div>';
    var sig = 'battle|' + phase + '|' + sprite + '|e' + ehp + '/' + emax + '|h' + st.hp + '/' + p.totalMaxHp + '|' + loc + '|' + (fitOn ? 'f' : '') + '|' + dyn;
    activate('battle', true);
    setBattleBg(bs); // biome/boss background behind the battle (cover-fit, full-bleed)
    paint(hud, sig);
    btAfterPaint();   // size the enemy from its painted box and fit Japanese message lines (only when the screen was repainted)
    if (phase === 'playerMenu') paintRailSelection(bs.menuIndex);
    if (isQuiz) { updateQuizTimer(bs); npPlace(); }
    runBattleFx(bs); // spawn damage number / hit-flash / crit / shake (after paint, into the FX layer)
  }
  // The quiz timer bar. Every keypad press repaints the quiz card, so the bar is born at the time left
  // NOW (owner 2026-12-09: "the timer moves around when the player types"): it was born full and slid
  // back down on each keystroke. check keypad.cjs k16.
  function quizTimerRatio(bs) {
    try { if (bs && bs.quizTimerBar && bs.quizTimerBarFullWidth) return Math.max(0, Math.min(1, bs.quizTimerBar.displayWidth / bs.quizTimerBarFullWidth)); } catch (e) {}
    return 1;
  }
  function quizTimerFill(r) { return r > 0.5 ? 'linear-gradient(90deg,#5fd089,#2f9c5b)' : (r > 0.25 ? 'linear-gradient(90deg,#f0c969,#c79a3f)' : 'linear-gradient(90deg,#ef6a60,#bb3a32)'); }
  function quizTimerHtml(bs) {
    var r = quizTimerRatio(bs);
    return '<div class="qtimer" id="qok-qtimer"><i style="width:' + (r * 100) + '%;background:' + quizTimerFill(r) + ';"></i></div>';
  }
  function updateQuizTimer(bs) {
    try {
      var el = document.querySelector('#qok-qtimer i');
      if (el && bs.quizTimerBar && bs.quizTimerBarFullWidth) {
        var r = quizTimerRatio(bs);
        el.style.width = (r * 100) + '%';
        el.style.background = quizTimerFill(r);
      }
    } catch (e) {}
  }

  // ============================================================
  //  TITLE / LANDING SCREEN (TitleScene mode==='title')
  // ============================================================
  // PAINTED TITLE (owner's pick, 23 Dec 2026: "Starry night"). titleArt: 0 still loading (the night's own blue), 1 shown, -1 off or
  // failed (the hero in her box, as before). Switch: localStorage qok-title-art=0.
  var titleArt = 0, TITLE_ART = 'acts-hifi/title/title-stars.webp';
  (function () {
    var on = true; try { on = localStorage.getItem('qok-title-art') !== '0'; } catch (e) {}
    if (!on) { titleArt = -1; return; }
    var im = new Image(); im.onload = function () { titleArt = 1; }; im.onerror = function () { titleArt = -1; }; im.src = TITLE_ART;
  })();
  function renderTitle() {
    var ts = getScene('TitleScene');
    if (!ts) return;
    var SV = window.__QOK_SAVES__;
    if (SV && titleView !== 'landing') return renderTitleSlots(ts, SV);
    var hasSave = false; try { hasSave = !!(window.localStorage && localStorage.getItem('edu-rpg-save')); } catch (e) {}
    var ja = isJa();
    var heroColor = (ts.colorOptions && ts.colorOptions[ts.colorIndex || 0]) || 'gray';
    // spread vertically: title group at top, big hero in the middle, action buttons in the bottom thumb zone
    var h = '<div class="t-screen' + (titleArt < 0 ? '' : ' art' + (titleArt ? ' on' : '')) + '">' + (titleArt < 0 ? '' : '<div class="t-art" aria-hidden="true"></div>') +
        '<div class="t-head">' +
          (ja ? '<div class="title-kicker">✦ &nbsp;Quest of Knowledge&nbsp; ✦</div>' : '') +   // the English name over the Japanese one; in English it said the same title twice (AUDIT 22 Dec)
          '<div class="title-name">' + esc(Z('title.gameName')) + '</div>' +
          '<div class="scene-s">' + esc(Z('title.subtitle')) + '</div>' +
        '</div>' +
        (titleArt < 0 ? '<div class="t-hero">' + heroImg(160, heroColor) + '</div>' : '') +
        '<div class="t-actions">' +
          (SV ? '<button class="btn btn-gold" data-act="titleSlots" style="width:100%;font-size:18px;">' + use('arrow', 'ic') + esc(ja ? J('はじめる', '始める') : 'Start') + '</button>' :
          '<button class="btn btn-gold" data-act="titleNew" style="width:100%;font-size:18px;">' + use('arrow', 'ic') + esc(Z('title.newGame')) + '</button>' +
          (hasSave ? '<button class="btn btn-slate" data-act="titleContinue" style="width:100%;font-size:17px;">' + use('arrow', 'ic') + esc(Z('title.continue')) + '</button>' : '')) +
          '<div class="toggle" data-act="titleLang" style="margin-top:4px;"><span class="' + (!ja ? 'on' : '') + '">English</span><span class="' + (ja ? 'on' : '') + '">日本語</span></div>' +
        '</div>' +
      '</div>';
    // NEW GAME OVER AN EXISTING SAVE ASKS FIRST. src/scenes/TitleScene.ts has an overwrite confirm;
    // the FROZEN bundle predates it (no "title.overwrite*" key exists in dist/assets/index-*.js), so
    // "New Game" with a save on the device went straight to character creation and the next save
    // silently replaced the old adventure (found by the 2026-09-02 playthrough census). The confirm
    // lives here, in the overlay that owns the title screen, and reuses the shop confirm's own
    // markup and classes. Local literals, not Z(): the keys are in no locale table (see the
    // equip.new note above), and the Japanese follows the overlay's kana-first house style.
    if (titleConfirm && hasSave) {
      var kj = kanji();   // was pstate().kanjiMode: no player on the title, so a kanji-mode save got this dialog in kana (census m7 rule: follow the save)
      var tTitle = ja ? (kj ? '最初から 始める？' : 'さいしょから はじめる？') : 'Start over?';
      var tBody = ja ? (kj ? 'セーブした 冒険は 消えます。' :'セーブした ぼうけんは きえます。') : 'Your saved adventure will be replaced.';
      var tGo = ja ? (kj ? '始める' : 'はじめる') : 'Start over';
      var tNo = ja ? 'やめる' : 'Cancel';
      h += '<div class="shopconf" data-act="titleNewCancel"><div class="card2" data-act="titleNoop">' +
        '<div class="scene-h">' + esc(tTitle) + '</div>' +
        '<div class="d" style="text-align:center;margin-top:6px;">' + esc(tBody) + '</div>' +
        '<div class="btnrow">' +
          '<button class="btn btn-em" data-act="titleNewConfirm">' + use('check', 'ic') + esc(tGo) + '</button>' +
          '<button class="btn btn-slate" data-act="titleNewCancel">' + esc(tNo) + '</button>' +
        '</div></div></div>';
    }
    var sig = 'title|' + ja + '|k' + kanji() + '|' + hasSave + '|' + heroColor + '|' + (ts.ngPlus ? 1 : 0) + '|c' + (titleConfirm ? 1 : 0) + '|a' + titleArt;
    activate('title', false);
    paint(h, sig);
  }

  // ============================================================
  //  SAVE SLOTS on the title (owner-locked 2026-11-04; see __QOK_SAVES__ at the top of this file)
  //  landing -> 'slots' (five cards) -> 'slot' (load auto / load last save / delete) -> 'del'
  // ============================================================
  var titleView = 'landing', titleSlotN = 0;
  function fmtWhen(ts) {
    if (!ts) return '';
    var d = new Date(ts), now = new Date(), ja = isJa();
    var hm = d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2);
    var same = d.toDateString() === now.toDateString();
    if (same) return (ja ? J('きょう ', '今日 ') : 'today ') + hm;
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
  }
  function fmtPlay(sec) {
    var m = Math.floor((sec || 0) / 60), h = Math.floor(m / 60); m = m % 60;
    return h + ':' + ('0' + m).slice(-2);
  }
  function slotCard(SV, info, sel) {
    var ja = isJa();
    if (info.empty) {
      return '<button class="slotcard empty" data-act="slotPick" data-i="' + info.n + '"><span class="sn">' + (ja ? (kanji() ? '記録 ' : 'きろく ') : 'Slot ') + info.n + '</span>' +
        '<span class="se">＋ ' + esc(ja ? (kanji() ? '新しい 冒険' : 'あたらしい ぼうけん') : 'New adventure') + '</span></button>';
    }
    var r = info.newest, p = r.player || {};
    return '<button class="slotcard' + (sel ? ' sel' : '') + '" data-act="slotPick" data-i="' + info.n + '">' +
      '<span class="sn">' + (ja ? (kanji() ? '記録 ' : 'きろく ') : 'Slot ') + info.n + (info.clear ? '<em class="sclear">★ ' + (ja ? 'クリア' : 'Cleared') + '</em>' : '') + '</span>' +
      '<span class="sr1"><b>' + esc(p.name || '?') + '</b><i>' + esc(Z('menu.level')) + ' ' + (p.level || 1) + '</i></span>' +
      '<span class="sr2">' + esc(SV.placeName(p.position, p.storyFlags)) + '</span>' +
      '<span class="sr2">' + (ja ? 'プレイ ' : 'Play ') + fmtPlay(r.playtime) + ' · ' + esc(fmtWhen(r.timestamp)) + '</span></button>';
  }
  function renderTitleSlots(ts, SV) {
    var ja = isJa(), h;
    if (titleView === 'slots') {
      var list = SV.slots();
      h = '<div class="t-screen slots"><div class="scene-h">' + esc(ja ? J('ぼうけんを えらぶ', '冒険を 選ぶ') : 'Choose your adventure') + '</div><div class="slotlist">';
      for (var i = 0; i < list.length; i++) h += slotCard(SV, list[i], list[i].n === SV.activeSlot());
      h += '</div><button class="btn btn-slate" data-act="slotBack" style="width:100%;max-width:380px;">' + esc(ja ? J('もどる', '戻る') : 'Back') + '</button></div>';
    } else {
      var info = SV.slotInfo(titleSlotN);
      if (info.empty) { titleView = 'slots'; return renderTitleSlots(ts, SV); }
      var p = info.newest.player || {};
      h = '<div class="t-screen slots"><div class="scene-h">' + esc(p.name || '') + ' · ' + esc(Z('menu.level')) + ' ' + (p.level || 1) + '</div>' +
        '<div class="slotlist">';
      if (info.auto) h += '<button class="slotcard sel" data-act="slotLoad" data-i="0"><span class="sn">' + esc(ja ? J('つづける（オートセーブ）', '続ける（オートセーブ）') : 'Continue from auto save') + '</span>' +
        '<span class="sr1"><b>' + esc(SV.placeName(info.auto.player.position, info.auto.player.storyFlags)) + '</b></span><span class="sr2">' + esc(fmtWhen(info.auto.timestamp)) + ' · ' + esc(Z('menu.level')) + ' ' + (info.auto.player.level || 1) + '</span></button>';
      if (info.save) h += '<button class="slotcard" data-act="slotLoad" data-i="1"><span class="sn">' + esc(ja ? J('つづける（さいごの セーブ）', '続ける（最後の セーブ）') : 'Continue from last save') + '</span>' +
        '<span class="sr1"><b>' + esc(SV.placeName(info.save.player.position, info.save.player.storyFlags)) + '</b></span><span class="sr2">' + esc(fmtWhen(info.save.timestamp)) + ' · ' + esc(Z('menu.level')) + ' ' + (info.save.player.level || 1) + '</span></button>';
      h += '</div>';
      if (info.clear) h += '<button class="btn btn-gold slotng" data-act="slotNgPlus">★ ' + esc(T3('New Game+', 'つよくてニューゲーム', '強くてニューゲーム')) + '</button>' +
        '<div class="slotnote">' + esc(ja ? J('アイテム・そうび・ゴールドを もって さいしょから', 'アイテム・装備・ゴールドを 持って 最初から') : 'Start over and keep your items, gear and gold') + '</div>';
      h += '<div class="slotbtns"><button class="btn btn-slate" data-act="slotDelAsk">' + esc(ja ? J('けす', '消す') : 'Delete') + '</button>' +
        '<button class="btn btn-slate" data-act="slotBack">' + esc(ja ? J('もどる', '戻る') : 'Back') + '</button></div></div>';
      if (titleView === 'del') {
        h += '<div class="shopconf" data-act="slotDelCancel"><div class="card2" data-act="titleNoop">' +
          '<div class="scene-h">' + esc(ja ? (p.name + J('の ぼうけんを けしますか？', 'の 冒険を 消しますか？')) : ('Delete ' + p.name + '’s adventure?')) + '</div>' +
          '<div class="d" style="text-align:center;margin-top:6px;">' + esc(ja ? J('もとに もどせません。', '元に 戻せません。') : 'This cannot be undone.') + '</div>' +
          '<div class="btnrow"><button class="btn btn-ruby" data-act="slotDelConfirm">' + esc(ja ? J('けす', '消す') : 'Delete') + '</button>' +
          '<button class="btn btn-slate" data-act="slotDelCancel">' + esc(ja ? 'やめる' : 'Cancel') + '</button></div></div></div>';
      }
    }
    var sig = 'title-slots|' + titleView + '|' + titleSlotN + '|' + ja + '|k' + kanji() + '|' + h.length + '|' + SV.activeSlot();
    activate('title', false);
    paint(h, sig);
  }

  // ============================================================
  //  TAP ROUTER
  // ============================================================
  // ---- pointer-based tap router (replaces the old click-only onTap) ----
  var downEl = null, downAct = null, downScreen = null, gestureRouted = false;
  /* WHY A TAP IS MEASURED BY FINGER MOVEMENT AND NOT BY ELEMENT IDENTITY. Owner, build 43: "on the
     hero build screen, the text field acts funny and the player needs to tap check twice to commit
     the name."

     The router used to require `actEl === downEl` -- the same element hit-tested under the finger on
     BOTH pointerdown and pointerup. That silently fails whenever the page reflows mid-press, and
     tapping Start while the name field holds focus does exactly that: the first tap blurs the input,
     iOS collapses the keyboard, the visual viewport grows and the whole intro panel is re-laid out
     BETWEEN down and up. The button is no longer under the finger at pointerup, the identity test
     fails, and fireTap never runs -- so the first tap only ever dismissed the keyboard. The second
     tap, with the layout already settled, worked. Hence "tap check twice".

     Re-hit-testing against downEl's fresh rect does NOT fix it either, because the element genuinely
     MOVES. What actually distinguishes a tap from a drag is how far the FINGER travelled, which no
     reflow can perturb. So: remember where the press started, and treat a press that ends within
     TAP_SLOP of it as a tap on the element that was pressed. Dragging off a button still cancels,
     which is the affordance the identity test was there to provide. */
  var TAP_SLOP = 12;               // css px of finger travel still counted as a tap, not a drag
  var downX = 0, downY = 0;
  function pointOf(e) {
    if (e.changedTouches && e.changedTouches.length) return e.changedTouches[0];
    if (e.touches && e.touches.length) return e.touches[0];
    return e;
  }
  function isNameTarget(t) {
    if (!t) return false;
    var n = document.getElementById('qok-name');
    return !!(n && (t === n || (t.closest && t.closest('#qok-name'))));
  }
  function isNativeTarget(t) { return isNameTarget(t) || !!(t && t.closest && t.closest('[data-native]')); }
  // Press feedback for the battle command rail, as a class on the same pointerdown that arms the
  // tap, cleared on the up/cancel that ends it. This is what the mockup specifies, and it mirrors
  // pointerGuard rather than depending on :active surviving a capture-phase stopPropagation in
  // WKWebView.
  //
  // There is deliberately NO release animation. fireTap() sets lastSig=null and calls tick()
  // synchronously on pointerup, which rewrites stage.innerHTML — and every one of the four
  // commands changes the battle phase, so the node that was pressed is always gone by the time a
  // release could play. The press-in, held for as long as the finger is down, IS the response.
  //
  // Only the CELL is marked. The rail used to be marked too, so the plate could acknowledge a
  // press of the selected command; that state is now unreachable, because pointerGuard drops the
  // keyboard cursor before this runs and the plate is already hidden. Variant A is a one-effect
  // design anyway: pressing Flee must never also recolour a plate parked on Attack.
  function railPress(el, on) {
    if (!root) return;
    var prev = root.querySelectorAll('.railcmd.press');
    for (var i = 0; i < prev.length; i++) prev[i].classList.remove('press');
    if (!on || !el) return;
    var cell = el.classList && el.classList.contains('railcmd') ? el : null;
    if (!cell) return;
    cell.classList.add('press');
  }
  // Any menu key the shipped BattleScene binds (LEFT/RIGHT/UP/DOWN move menuIndex; ENTER/SPACE/Z
  // confirm) means the player is on a keyboard or gamepad, so the cursor belongs on screen. Purely
  // an observer: capture-phase, no stopPropagation, no preventDefault — Phaser's own window-level
  // handlers still receive every one of these.
  var RAIL_KB_KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Enter: 1, ' ': 1, z: 1, Z: 1 };
  function railKbWatch(e) { if (e && RAIL_KB_KEYS[e.key]) setRailKb(true); }
  // Capture-phase on document: swallow every overlay tap so the underlying Phaser scene input never
  // sees it, and route DOM buttons on pointer/touch UP (reliable on iOS — a click often never fires).
  // stopPropagation (not preventDefault) blocks Phaser without killing scroll of the overlay body.
  function pointerGuard(e) {
    if (!root || !root.classList.contains('active')) return; // overlay down: leave the game's own taps alone (d-pad etc.)
    var t = e.target;
    if (!t || !root.contains(t)) return;                     // not our event
    if (isNativeTarget(t)) {                                 // text/range controls keep native focus + drag behavior
      if (t.id === 'qok-volume' && (e.type === 'pointerdown' || e.type === 'touchstart')) draggingVolume = true;
      return;
    }
    /* THE GRADE PICKER OWNS ITS OWN GESTURE, AND THIS LINE IS WHY IT NEVER DID.
       This guard runs on `document` in the CAPTURE phase and stopPropagation()s every pointer and
       touch event inside the overlay, so the event is killed BEFORE it can reach the element it
       landed on. That is the measured "a listener on #qok-gwheel receives ZERO scroll events" --
       not a harness artefact, not a WebKit quirk, and not anything to do with scroll-snap: the
       wheel's own listeners were never being called at all, on any engine. Five builds were spent
       rewriting code inside handlers that could not run.
       The wheel is therefore passed through exactly as a text field is. It is still shielded from
       the live Phaser scene underneath by inputShield() on the bubble phase, and it routes its own
       taps (see syncGradeWheel), so nothing this guard was protecting is given up. */
    if (t.closest && t.closest('#qok-gwheel')) return;
    if (t.closest && t.closest('#qok-notepad')) return;     // the notepad draws with its own listeners (see npBuild)
    e.stopPropagation();                                     // keep the tap away from the live Phaser scene
    var actEl = t.closest ? t.closest('[data-act]') : null;
    var ty = e.type;
    if (ty === 'pointerdown' || ty === 'touchstart') {
      downEl = actEl; downAct = actEl ? actEl.getAttribute('data-act') : null; downScreen = curScreen; gestureRouted = false;
      var p0 = pointOf(e); downX = p0.clientX || 0; downY = p0.clientY || 0;
      setRailKb(false);      // touch wins: drop the keyboard cursor BEFORE the press paints...
      railPress(actEl, true); // ...so the only thing that lights up is the button under the finger
    } else if (ty === 'mousedown') {
      // The COMPANION of pointerdown, not the end of the press. Chrome fires pointerdown then
      // mousedown for one finger/click, so clearing here cancelled the press feedback instantly --
      // measured as a cell that stayed 87.5px wide for the whole hold.
    } else {
      // every other event ends the press, so mouseup, click and a half-finished gesture cannot
      // leave a cell stuck at scale(.955)
      railPress(null, false);
      if ((ty === 'pointerup' || ty === 'touchend') && !gestureRouted && downAct && downEl) {
        var p1 = pointOf(e);
        var moved = Math.abs((p1.clientX || 0) - downX) + Math.abs((p1.clientY || 0) - downY);
        // Either the finger never left the button (no reflow), or it barely moved at all (reflow
        // shifted the button out from under it, but this was still a tap on what was pressed).
        // Title can repaint between DOWN and UP (for example a save/language
        // signature change). Continue the same stationary action on its new
        // live node; the new branch cannot route a detached or changed target.
        var titleReplaced = downScreen === 'title' && curScreen === 'title' &&
          !downEl.isConnected && moved <= TAP_SLOP && actEl && actEl.isConnected &&
          actEl.getAttribute('data-act') === downAct;
        if ((downScreen !== 'title' || curScreen === 'title') &&
            (actEl === downEl || (moved <= TAP_SLOP && downEl.isConnected) || titleReplaced)) {
          gestureRouted = true; fireTap(titleReplaced ? actEl : downEl, downAct);
        }
      }
    }
    // mousedown/mouseup/click are swallowed above (no route) — routing already happened on UP.
  }
  // Bubble-phase on #qok-ui: the name field is the only tap we let reach here (pointerGuard passes it
  // through so it can focus). Stop it bubbling to Phaser's window/document listeners. NEVER preventDefault
  // here — that would block focus + the iOS keyboard.
  function inputShield(e) {
    if (root && root.classList.contains('active')) {
      e.stopPropagation();
      if (e.target && e.target.id === 'qok-volume' && (e.type === 'pointerup' || e.type === 'touchend' || e.type === 'mouseup')) {
        draggingVolume = false; lastSig = null; setTimeout(function () { try { tick(); } catch (er) {} }, 0);
      }
    }
  }
  function fireTap(el, act) {
    var iAttr = el.getAttribute('data-i');
    var i = (iAttr == null) ? null : parseInt(iAttr, 10);
    try { route(act, i, el); } catch (err) { /* never break the game */ }
    lastSig = null;              // reflect new state...
    try { tick(); } catch (e) {} // ...and re-render NOW (don't wait up to 50ms for the next poll) so taps feel instant
  }

  function route(act, i, el) {
    if (curScreen === 'menu') return routeMenu(act, i, el);
    if (curScreen === 'shop') return routeShop(act, i, el);
    if (curScreen === 'healer') return routeHealer(act, i, el);
    if (curScreen === 'intro') return routeIntro(act, i, el);
    if (curScreen === 'battle') return routeBattle(act, i, el);
    if (curScreen === 'title') return routeTitle(act, i, el);
    if (curScreen === 'gameover') return routeGameOver(act, i, el);
    if (curScreen === 'victory') return routeVictory(act);
  }

  function routeGameOver(act, i) {
    var go = getScene('GameOverScene'); if (!go) return;
    var SV = window.__QOK_SAVES__;
    if (SV && act === 'defeatBoss') { if (!SV.retryBoss()) SV.returnToTown(); return; }
    if (SV && act === 'defeatTown') { SV.returnToTown(); return; }
    if (SV && act === 'defeatTitle') { SV.toTitle(); return; }
    if (act !== 'gameOverOpt') return;
    go.menuIndex = i;
    if (go.updateMenuHighlight) { try { go.updateMenuHighlight(); } catch (e) {} }
    if ((i === 0 || i === 1) && window.__QOK_COVER__ && window.__QOK_COVER__.beginWorldLoad) {
      window.__QOK_COVER__.beginWorldLoad(i === 0 ? 'gameover-retry' : 'gameover-restart-save');
    }
    // the scene confirms on a keydown-ENTER (inline handler reads menuTexts[menuIndex].action)
    ['keydown', 'keyup'].forEach(function (type) {
      var ev = new KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      try { Object.defineProperty(ev, 'keyCode', { get: function () { return 13; } }); Object.defineProperty(ev, 'which', { get: function () { return 13; } }); } catch (e) {}
      window.dispatchEvent(ev);
    });
  }

  /* EVERY LANDING-SCREEN BUTTON DIED AFTER ONE TRIP INTO CHARACTER CREATE AND BACK.
     Owner, build 38: "after tapping the back button on the character build screen and returning to
     the initial landing screen all buttons stop working."

     Measured, not guessed (.eduharness/repro-back-button.js prints the scene state at each step):

       fresh landing      menuItems=1  actions=["new"]   -> findIndex hits, confirm() runs
       character create   menuItems=1  actions=[null]
       back on landing    menuItems=1  actions=[null]    <- nothing rebuilt the title menu at all
       tap New Game       findIndex -> -1, the `if` below is skipped, nothing happens, no error

     ~~"drawTitle() rebuilt the items WITHOUT re-attaching their action data."~~ Wrong, and this is
     the correction that found the real bug: the scene has NO `drawTitle`. `typeof ts.drawTitle` is
     `undefined`. Its actual method is **`drawTitleScreen`**, and the Back handler's call sat inside
     a `try/catch` that swallowed the TypeError, so the title menu was never rebuilt and the action
     data stayed null forever. A misspelled method name, invisible because the catch was empty.
     Fixed at the source in routeIntro's `introBack` branch.

     Two things are kept here as defence, because the failure mode was silence rather than an error:
     the positional fallback below (derived from the title's own composition -- renderTitle emits
     New Game first, Continue second, and Continue exists only when a save does, the same
     `edu-rpg-save` test it renders from), and hoisting the body out of `if (idx >= 0)` so a future
     miss cannot no-op quietly again. Note `ts.confirm()` is itself data-driven off the same
     `getData('action')`, so the index alone was never enough -- the menu genuinely has to be
     rebuilt, which is why the method-name fix is the load-bearing half. */
  function routeTitle(act, i, el) {
    var ts = getScene('TitleScene'); if (!ts) return;
    if (act === 'titleLang') { ts.toggleLanguage(); return; }
    if (act === 'titleNoop') return;                                   // a tap on the confirm card itself
    if (act === 'titleNewCancel') { titleConfirm = false; lastSig = null; return; }
    var SV = window.__QOK_SAVES__;
    if (SV) {
      if (act === 'titleSlots') { titleView = 'slots'; lastSig = null; return; }
      if (act === 'slotBack') { titleView = titleView === 'slots' ? 'landing' : 'slots'; lastSig = null; return; }
      if (act === 'slotPick') {
        var info = SV.slotInfo(i);
        if (info.empty) { titleView = 'landing'; lastSig = null; SV.newInSlot(i); return; }
        titleSlotN = i; titleView = 'slot'; lastSig = null; return;
      }
      if (act === 'slotLoad') { var nn = titleSlotN; titleView = 'landing'; lastSig = null; SV.continueSlot(nn, i === 0 ? 'auto' : 'save'); return; }
      if (act === 'slotNgPlus') { var ng = titleSlotN; titleView = 'landing'; lastSig = null; SV.ngPlusSlot(ng); return; }
      if (act === 'slotDelAsk') { titleView = 'del'; lastSig = null; return; }
      if (act === 'slotDelCancel') { titleView = 'slot'; lastSig = null; return; }
      if (act === 'slotDelConfirm') { SV.deleteSlot(titleSlotN); titleView = 'slots'; lastSig = null; return; }
    }
    var action = act === 'titleNew' ? 'new' : act === 'titleContinue' ? 'continue' : act === 'titleNewConfirm' ? 'new' : null;
    if (!action) return;
    if (act === 'titleNew') {
      // See renderTitle(): with a save on the device, New Game asks before it erases anything.
      var saved = false;
      try { saved = !!(window.localStorage && localStorage.getItem('edu-rpg-save')); } catch (e) {}
      if (saved) { titleConfirm = true; lastSig = null; return; }
    }
    titleConfirm = false;
    var items = ts.menuItems || [];
    var idx = items.findIndex(function (m) { return m.getData && m.getData('action') === action; });
    if (idx < 0) {
      var hasSave = false;
      try { hasSave = !!(window.localStorage && localStorage.getItem('edu-rpg-save')); } catch (e) {}
      var order = hasSave ? ['new', 'continue'] : ['new'];
      var pos = order.indexOf(action);
      if (pos >= 0 && pos < items.length) idx = pos;
    }
    if (idx < 0) return;                    // genuinely absent (e.g. Continue with no save)
    ts.selectedIndex = idx;
    if (ts.updateSelection) ts.updateSelection();
    if (action === 'continue' && window.__QOK_COVER__ && window.__QOK_COVER__.beginWorldLoad) {
      window.__QOK_COVER__.beginWorldLoad('title-continue');
    }
    ts.confirm();
  }

  function routeBattle(act, i, el) {
    var bs = getScene('BattleScene'); if (!bs) return;
    if (act === 'battleMenu') {
      bs.menuIndex = i; if (bs.updateMenuSelection) bs.updateMenuSelection(); bs.confirmMenuAction();
    } else if (act === 'battleItem') {
      bs.itemMenuIndex = i; if (bs.updateItemSelection) bs.updateItemSelection(); bs.confirmItemSelection();
    } else if (act === 'quizAns') {
      // capture the stale message NOW; the resolve feedback shows only until messageText changes
      // to the result (damage / "Victory! +EXP! Level up!" / etc.), which then displays instead.
      _resolveBaseline = (bs.messageText && bs.messageText.text) || '';
      bs.quizSelectedIndex = i; if (bs.updateQuizSelection) bs.updateQuizSelection(); bs.confirmQuizAnswer();
    } else if (act === 'kpKey') {
      kpPress(bs, el ? el.getAttribute('data-k') : '');
    } else if (act === 'battleAdvance') {
      if (btVicTap(bs)) { lastSig = null; return; }   // grand victory with a level up: the first tap turns to the level-up beat
      bs.advanceMessage();
    }
  }

  function routeShop(act, i, el) {
    var ss = getScene('ShopScene'); if (!ss) return;
    if (act === 'shopMode') {
      var mode = el.getAttribute('data-mode');
      ss.menuIndex = (mode === 'buy') ? 0 : 1; ss.mode = mode; ss.listIndex = 0; ss.message = '';
    } else if (act === 'shopBuy') {
      // Open the confirm instead of buying on the spot. `blocked` gear (already owned) still goes
      // straight through to the shipped refusal so the message the player gets is unchanged.
      var q = QOK(), sh = (q && q.shops || {})[ss.shopId] || { items: [] };
      var bid = sh.items[i], bit = bid ? find(bid) : null;
      ss.mode = 'buy'; ss.listIndex = i; ss.message = '';
      if (!bit) return;
      shopConfirm = { id: bid, index: i, qty: 1 };
    } else if (act === 'shopQty') {
      if (!shopConfirm) return;
      var qit = find(shopConfirm.id), qst = pstate();
      var step = parseInt(el.getAttribute('data-d'), 10) || 0;
      var qmax = shopConfirm.sell ? shopSellMax(shopConfirm.id) : shopConfirmMax(qit, qst);
      shopConfirm.qty = Math.max(1, Math.min(qmax, shopConfirm.qty + step));
    } else if (act === 'shopConfirmBuy') {
      if (!shopConfirm) return;
      var cit = find(shopConfirm.id), cst = pstate();
      var n = Math.max(1, Math.min(shopConfirm.qty, shopConfirmMax(cit, cst)));
      ss.mode = 'buy'; ss.listIndex = shopConfirm.index;
      // one shipped purchase per unit: it re-checks gold and inventory space every time, so a
      // stack that stops being affordable or does not fit stops itself, with its own message.
      for (var b = 0; b < n; b++) ss.buyItem();
      // Owner, 23 Dec 2026: children bought better gear and never put it on.
      if (cit && SLOTS.indexOf(cit.type) >= 0 && equipUpgradeIds().indexOf(cit.id) >= 0) ss.message = (ss.message || '') + ' ' + T3('To wear it, open Menu, then ' + Z('menu.equip') + '.', 'メニューの「' + Z('menu.equip') + '」で みに つけよう！', 'メニューの「' + Z('menu.equip') + '」で 身に つけよう！');
      shopConfirm = null;
    } else if (act === 'shopCancel') {
      shopConfirm = null;
    } else if (act === 'shopNoop') {
      return;                                  // taps inside the card must not reach the backdrop
    } else if (act === 'shopSell') {
      // Play test, 23 Dec 2026: six quick taps sold four herbs. Selling asks first, like buying.
      var srow = shopSellList()[i]; if (!srow) return;
      ss.mode = 'sell'; ss.listIndex = i; ss.message = '';
      shopConfirm = { id: srow.itemId, index: i, qty: 1, sell: true };
    } else if (act === 'shopConfirmSell') {
      if (!shopConfirm || !shopConfirm.sell) return;
      var want = shopConfirm; shopConfirm = null;
      for (var sn = 0; sn < want.qty; sn++) {   // one shipped sale per unit; the row is found again each time, so a sold-out stack stops
        var at = shopSellList().findIndex(function (x) { return x.itemId === want.id; });
        if (at < 0) break;
        ss.mode = 'sell'; ss.listIndex = at; ss.sellItem();
      }
    } else if (act === 'shopLeave') {
      ss.leave();
    }
  }

  function routeHealer(act, i, el) {
    var wm = getScene('WorldMapScene'); if (!wm) return;
    if (act === 'healConfirm') { wm.healerOverlayIndex = 0; wm.confirmHealerOption(); }
    else if (act === 'healCancel') { wm.healerOverlayIndex = 1; wm.confirmHealerOption(); }
  }

  function routeIntro(act, i, el) {
    var ts = getScene('TitleScene'); if (!ts) return;
    if (act === 'introVariant') { try { localStorage.setItem('edu-rpg-hero-variant', el.getAttribute('data-variant')); } catch (e) {} }
    else if (act === 'introGrade') { ts.difficultyIndex = i; }
    else if (act === 'introLang') { ts.createRow = 'language'; ts.toggleLanguage(); }
    else if (act === 'introKanji') { ts.createRow = 'kanji'; ts.toggleKanji(); }
    else if (act === 'introFuri') { setFuri(!furiPref()); }
    else if (act === 'introBack') {
      // return to the title screen (overlay auto-switches to renderTitle when mode==='title')
      ts.mode = 'title';
      if (ts.ngPlus) { ts.ngPlus = false; try { GS().ngPlusData = null; } catch (e0) {} }   // backing out cancels New Game+
      try { if (ts.removeNameInput) ts.removeNameInput(); } catch (e) {}
      // ~~ts.drawTitle()~~ DOES NOT EXIST -- the scene's method is drawTitleScreen, and the guard
      // `if (ts.drawTitle)` meant this line had been quietly doing nothing since it was written.
      // That is the whole of the owner's "all buttons stop working" (routeTitle's header carries
      // the measurement): without a rebuild, every title menu item keeps a null `action`, and both
      // routeTitle's lookup AND the scene's own confirm() dispatch on exactly that value.
      // Known, bounded side effect: drawTitleScreen APPENDS rather than replaces, so each round
      // trip leaves one stale Text behind. They are invisible -- the DOM overlay covers the canvas
      // -- and lookups match on `action`, which only the live item carries. Calling the scene's own
      // method beats reimplementing its state transition here.
      try { if (ts.drawTitleScreen) ts.drawTitleScreen(); } catch (e) {}
    }
    else if (act === 'introStart') {
      /* The bundle's confirmCreate() returns early on an empty name and writes the message into a
         PHASER text object -- which this overlay covers completely, so nothing ever reached the
         player. The old mirror here gated on `ts.errorText`, a bundle internal, and dropped the
         text at the bottom of the column. Gate on the name itself: the condition the player failed
         is the condition we can see, and it cannot go stale against the bundle. */
      var blank = !((ts.heroName || '').trim());
      ts.createRow = 'start'; ts.confirmCreate();
      /* THE MESSAGE IS STATE, NOT A DOM WRITE. Writing it straight into the element looked correct
         and produced nothing on screen: fireTap() clears lastSig and calls tick() immediately after
         route() returns, so renderIntro rebuilds the whole create screen -- and the freshly written
         message, and the shake class, are thrown away microseconds after being set. Holding it as a
         flag in the signature means the rebuild RENDERS the message instead of destroying it. */
      nameErrShown = blank;
      if (blank) { setTimeout(nameErrorEffects, 0); return; }
    }
  }

  /* "i want the screen to snap up as well." The create screen is one scrolling column with Start
     at its bottom, so a player refused for an empty name is usually not looking at the name field
     at all. scrollIntoView on the PANEL rather than the input brings the label, the field and the
     new message up together; the focus is deferred past the scroll so the keyboard does not fight
     it for the position. The shake is what makes the refusal register as a refusal instead of as a
     button that did nothing. */
  function nameErrorEffects() {
    var panel = document.getElementById('qok-name-panel');
    var inp = document.getElementById('qok-name');
    if (panel) {
      panel.classList.remove('name-shake');
      void panel.offsetWidth;                        // restart the animation on a repeated tap
      panel.classList.add('name-shake');
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      catch (e) { try { panel.scrollIntoView(); } catch (e2) {} }
    }
    if (inp) setTimeout(function () { try { inp.focus(); } catch (e) {} }, 220);
  }

  /* RETURN IN THE NAME FIELD, WHICH USED TO DO NOTHING AT ALL.
     Owner, build 54: "the double enter required ... is an issue again." Build 43's report was the
     same complaint in different words ("the player needs to tap check twice to commit the name"),
     and the fix then -- measuring a tap by finger travel instead of element identity -- was correct
     and still holds: MEASURED, a press on Start survives a full rebuild of the panel landing between
     touchstart and touchend (scripts/verify_name_double_enter.cjs, 'rebuild' sequence).

     What was never fixed is RETURN. Measured on the real build: pressing Return with the name typed
     leaves focus on the field, fires no focus event, does not commit, and silently advances the
     frozen TitleScene's own row cursor from `name` to `color` -- its window-level key handler eats
     the key and treats it as "next row". So on a phone the player types the name, presses the
     keyboard's return key, sees NOTHING happen and the keyboard still up, and then has to press
     again. That is the second press, and it is the whole bug: not a router failure, a dead key.

     Return therefore commits here and never reaches the bundle:
       * stopPropagation + preventDefault, so the frozen handler cannot move the row cursor to
         `color` behind the player's back.
       * blur, which is what actually drops the iOS keyboard. That matters beyond tidiness -- the
         collapsing keyboard is the reflow that ate the FIRST tap in build 43, so releasing the
         field on Return also removes the reflow from the next press entirely.
     It deliberately does NOT start the game. Return means "I have finished this field", and hero
     variant, difficulty and language all still sit below it unset; committing the whole screen on a
     stray Return would skip choices the player never made. */
  /* The frozen TitleScene confirms on its own keydown (Enter / Space / Z), which bypassed the
     New-Game confirm card: a hardware keyboard could erase a save with one key. While the DOM
     title is up and the bundle's selection sits on New Game with a save present, those keys now
     open the card instead; while the card is up, Enter accepts and Escape cancels. Everything else
     (arrow keys moving the bundle's selection, Enter on Continue) passes through untouched. */
  function titleKeyGuard(e) {
    if (!e || curScreen !== 'title') return;
    var key = e.key, code = e.keyCode;
    var isConfirm = key === 'Enter' || key === ' ' || key === 'z' || key === 'Z' || code === 13 || code === 32 || code === 90;
    var isCancel = key === 'Escape' || code === 27;
    if (!isConfirm && !isCancel) return;
    if (titleConfirm) {
      e.stopPropagation(); e.preventDefault();
      if (isCancel) { titleConfirm = false; lastSig = null; try { tick(); } catch (err) {} return; }
      routeTitle('titleNewConfirm', 0, null);
      return;
    }
    if (!isConfirm) return;
    var ts = getScene('TitleScene'); if (!ts || ts.mode !== 'title') return;
    var items = ts.menuItems || [], sel = items[ts.selectedIndex || 0];
    var action = sel && sel.getData ? sel.getData('action') : null;
    var saved = false;
    try { saved = !!(window.localStorage && localStorage.getItem('edu-rpg-save')); } catch (err2) {}
    if (action !== 'new' || !saved) return;
    e.stopPropagation(); e.preventDefault();
    titleConfirm = true; lastSig = null;
    try { tick(); } catch (err3) {}
  }

  function nameKeyGuard(e) {
    if (!e || (e.key !== 'Enter' && e.keyCode !== 13)) return;
    var el = e.target;
    if (!el || el.id !== 'qok-name') return;
    e.stopPropagation();
    e.preventDefault();
    var ts = getScene('TitleScene');
    if (ts) { try { ts.heroName = (el.value || '').slice(0, 8); } catch (err) {} }
    try { el.blur(); } catch (err2) {}
    lastSig = null;
    try { tick(); } catch (err3) {}
  }

  function onInput(e) {
    var el = e.target;
    if (!el) return;
    if (el.id === 'qok-name') {
      var ts = getScene('TitleScene');
      if (ts) { try { ts.heroName = (el.value || '').slice(0, 8); } catch (err) {} }
      // The refusal is answered the moment they start typing; leaving it up would nag.
      if (nameErrShown && (el.value || '').trim()) { nameErrShown = false; lastSig = null; }
      return;
    }
    if (el.id === 'qok-volume') {
      var st = pstate(), v = Math.max(0, Math.min(100, parseInt(el.value, 10) || 0));
      if (st) st.masterVolume = v / 100;
      try { if (QOK() && typeof QOK().setVolume === 'function') QOK().setVolume(v / 100); } catch (err2) {}
      var value = document.getElementById('qok-volume-value'); if (value) value.textContent = v + '%';
      if (e.type === 'change') { draggingVolume = false; lastSig = null; try { tick(); } catch (err3) {} }
    }
  }

  function routeMenu(act, i, el) {
    var ms = getScene('MenuScene');
    if (!ms) return;
    if (act !== 'tab' && act !== 'close' && act.indexOf('jump') === 0) { if (testersOn()) routeJump(act, i); return; }
    if (act === 'tab' || act === 'close') { jumpView = null; privacyAt = null; }
    if (act === 'privOpen') {
      privacyAt = ms.sys.settings.startTime;
      var pb = stage && stage.querySelector('.body'); if (pb) pb.scrollTop = 0;   // paint() carries the scroll across; the policy starts at its top
      return;
    }
    if (act === 'privClose') { privacyAt = null; return; }
    if (act === 'tab') {
      ms.tabIndex = i; ms.currentTab = ms.tabs[i]; ms.listIndex = 0;
      ms.equipMode = 'equipped'; ms.equipSlotIndex = 0; ms.equipInventoryIndex = 0; ms.equipTypeFilter = 'weapon'; ms.equipScrollOffset = 0;
      settingsQuitConfirm = false; // leaving (or re-entering) any tab abandons an open quit-confirm
    } else if (act === 'item') {
      ms.listIndex = i; ms.useItem();
    } else if (act === 'equipSlot') {
      ms.equipMode = 'equipped'; ms.equipSlotIndex = i; ms.handleEquipAction();
    } else if (act === 'equipInv') {
      ms.equipMode = 'inventory'; ms.equipInventoryIndex = i; ms.handleEquipAction();
    } else if (act === 'equipFilter') {
      ms.equipTypeFilter = el.getAttribute('data-type'); ms.equipInventoryIndex = 0; ms.equipScrollOffset = 0; ms.equipMode = 'equipped';
    } else if (act === 'setting') {
      ms.listIndex = i; ms.handleSettingToggle(1);
    } else if (act === 'ctrlSide') {
      // The joystick side by name (UE-17). Same two writes as the bundle's own step for this row:
      // the saved value and the shell's applyOrientation, both inside __setControlOrientation.
      var side = el ? el.getAttribute('data-side') : '';
      if (side === 'left' || side === 'center' || side === 'right') {
        if (window.__setControlOrientation) window.__setControlOrientation(side);
        else { try { localStorage.setItem('eduControlOrientation', side); } catch (e2) {} }
      }
    } else if (act === 'quitAsk') {
      settingsQuitConfirm = true;
    } else if (act === 'menuSave') {
      var SV = window.__QOK_SAVES__, kj = !!(pstate() && pstate().kanjiMode), ja = isJa();
      var town = !!(SV && SV.inTown());
      if (town && SV.manualSave()) {
        showToast(ja ? 'セーブしました！' : 'Saved!');
      } else if (town) {
        showToast(T3('Could not save. The device may be full.', 'セーブできません でした。たんまつの あきが ないかも しれません。', 'セーブできませんでした。端末の空きがないかもしれません。'));
      } else {
        showToast(ja ? (kj ? '町の 中で セーブできます。' : 'まちの なかで セーブできます。') : 'You can save in a town.');
      }
    } else if (act === 'quitCancel') {
      settingsQuitConfirm = false;
    } else if (act === 'quitConfirm') {
      // Mirrors GameOverScene's own "title" action (this.scene.start("TitleScene")): MenuScene is
      // launched as an overlay on a PAUSED WorldMapScene (WorldMapScene pauses itself before
      // scene.launch("MenuScene")), so stop the paused WorldMapScene explicitly first -- otherwise
      // it would sit paused-but-alive forever instead of being torn down like a real return-to-title.
      settingsQuitConfirm = false;
      try { if (window.__QOK_SAVES__) window.__QOK_SAVES__.autoSaveNow(true); } catch (e) {}
      ms.scene.stop('WorldMapScene');
      ms.scene.start('TitleScene');
    } else if (act === 'close') {
      settingsQuitConfirm = false;
      ms.scene.stop(); ms.scene.resume('WorldMapScene');
    }
  }

  // ============================================================
  //  FIELD HUD — device-resolution DOM over the low-resolution Phaser world canvas
  // ============================================================
  // Scale.RESIZE deliberately keeps the world canvas in CSS pixels. That is ideal for nearest-neighbor
  // terrain, but it rasterizes HUD text/graphics at roughly 1/3 resolution on a DPR-3 phone. Recreate the
  // field-only HP, minimap, compass and dialogue in DOM/canvas so those elements stay sharp without
  // changing Phaser's renderer or its fragile touch-coordinate mapping.
  var fieldRoot = null, fieldHpText = null, fieldHpFill = null, fieldFloor = null;
  var fieldMap = null, fieldMapCanvas = null, fieldMapIcon = null, fieldMapCollapsed = false, fieldMapDrawAt = 0;
  var fieldCompass = null, fieldCompassArrow = null, fieldDialog = null, fieldDialogSpeaker = null, fieldDialogText = null;
  var fieldQuest = null, fieldQuestToggle = null, fieldQuestContent = null, fieldQuestSig = null;
  var fieldQuestOpen = {}, questCompletion = null, questCompletionReturnFocus = null, questCompletionKeyboard = null;
  var questCompletionState = null, lastQuestCompletionSig = null;
  function questUiCopy() {
    var st = pstate() || {}, ja = isJa();
    if (!ja) return { complete:'Quest Complete', received:'Rewards received', continue:'Continue adventure', expand:'Expand quests', collapse:'Collapse quests', loading:'Reading quest progress…', unavailable:'Quest details unavailable', empty:Z('menu.noQuests') };
    return st.kanjiMode
      ? { complete:'クエスト 完了', received:'報酬を 受け取った', continue:'冒険を 続ける', expand:'クエストを 開く', collapse:'クエストを 閉じる', loading:'クエストを 読み込んでいます…', unavailable:'クエストを 表示できません', empty:Z('menu.noQuests') }
      : { complete:'クエスト かんりょう', received:'ほうしゅうを うけとった', continue:'ぼうけんを つづける', expand:'クエストを ひらく', collapse:'クエストを とじる', loading:'クエストを よみこんでいます…', unavailable:'クエストを ひょうじできません', empty:Z('menu.noQuests') };
  }
  function questRewardRows(rewards) {
    var rows = [], r = rewards || {};
    if (r.exp) rows.push({ label:Z('menu.exp'), value:'+' + r.exp });
    if (r.gold) rows.push({ label:Z('menu.gold'), value:'+' + r.gold });
    if (r.items) for (var i = 0; i < r.items.length; i++) {
      var reward = r.items[i], item = find(reward.itemId);
      if (item) rows.push({ label:Z(item.nameKey), value:'×' + reward.quantity });
    }
    return rows;
  }
  function dismissQuestCompletion() {
    if (!questCompletion || questCompletion.hidden) return;
    questCompletion.hidden = true;
    try { document.body.classList.remove('qok-quest-complete'); } catch (e) {}
    if (questCompletionKeyboard) {
      try { if (typeof questCompletionKeyboard.keyboard.resetKeys === 'function') questCompletionKeyboard.keyboard.resetKeys(); } catch (ek) {}
      try { questCompletionKeyboard.keyboard.enabled = questCompletionKeyboard.enabled; } catch (ek2) {}
      questCompletionKeyboard = null;
    }
    var target = questCompletionReturnFocus; questCompletionReturnFocus = null;
    try { if (target && target.isConnected && !target.disabled) target.focus(); else if (fieldQuestToggle) fieldQuestToggle.focus(); } catch (e2) {}
  }
  function ensureQuestCompletion() {
    if (questCompletion) return questCompletion;
    var d = document.createElement('div'); d.id = 'qok-quest-completion'; d.hidden = true;
    d.innerHTML = '<section class="qqc-card" role="dialog" aria-modal="true" aria-labelledby="qqc-heading">' +
      '<svg class="qqc-emblem" viewBox="0 0 64 64" aria-hidden="true"><path d="m32 4 8 18 20 2-15 14 4 21-17-11-17 11 4-21L4 24l20-2Z"/><path d="m22 32 7 7 14-16"/></svg>' +
      '<h2 id="qqc-heading"></h2><p class="qqc-title"></p><p class="qqc-say" hidden></p><div class="qqc-rewards"></div><p class="qqc-received"></p><button type="button" class="qqc-dismiss"></button></section>';
    (document.body || document.documentElement).appendChild(d);
    var dismiss = d.querySelector('.qqc-dismiss');
    ['pointerdown','pointerup','touchstart','touchend','click'].forEach(function (type) {
      d.addEventListener(type, function (e) { e.stopPropagation(); if (type !== 'click') e.preventDefault(); });
    });
    dismiss.addEventListener('click', dismissQuestCompletion);
    // Keep the shield mounted through the release event. Hiding synchronously on pointerup can let
    // WebKit retarget its compatibility click to the town iframe or world controls underneath.
    dismiss.addEventListener('pointerup', function (e) { e.preventDefault(); e.stopPropagation(); setTimeout(dismissQuestCompletion, 0); });
    dismiss.addEventListener('touchend', function (e) { e.preventDefault(); e.stopPropagation(); setTimeout(dismissQuestCompletion, 0); });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); dismissQuestCompletion(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); dismissQuestCompletion(); }
      else { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Tab') dismiss.focus(); }
    }, true);
    questCompletion = d; return d;
  }
  // KID6 (22 Dec 2026): the person's thanks for the quest being handed in. The card opens at once and the thanks dialogue is bypassed
  // (patchFieldScene), so no player ever read these lines; they stand on the card now. Set only while the hand-in runs.
  var questThanks = null;
  function questThanksOf(wm, npc) {
    try { var f = window.__QOK_ACTS_THANKS__, t = f && f(npc); return t ? { who: wm.getNpcDisplayName ? wm.getNpcDisplayName(npc.id) || '' : '', text: t } : null; } catch (e) { return null; }
  }
  function showQuestCompletion(title, rewards) {
    var st = pstate() || {}, completed = st.completedQuests || [];
    if (st !== questCompletionState) { questCompletionState = st; lastQuestCompletionSig = null; }
    var sig = completed.join(',') + '|' + title + '|' + JSON.stringify(rewards || {});
    if (sig === lastQuestCompletionSig) return;
    lastQuestCompletionSig = sig;
    var d = ensureQuestCompletion(), copy = questUiCopy(), rows = questRewardRows(rewards);
    d.querySelector('#qqc-heading').textContent = copy.complete;
    d.querySelector('.qqc-title').textContent = title;
    var say = d.querySelector('.qqc-say'); say.hidden = !questThanks; say.innerHTML = questThanks ? (questThanks.who ? '<b>' + esc(questThanks.who) + '</b>' : '') + esc(questThanks.text) : '';
    d.querySelector('.qqc-received').textContent = copy.received;
    d.querySelector('.qqc-dismiss').textContent = copy.continue;
    d.querySelector('.qqc-rewards').innerHTML = rows.map(function (row) {
      return '<span><small>' + esc(row.label) + '</small><strong>' + esc(row.value) + '</strong></span>';
    }).join('');
    questCompletionReturnFocus = document.activeElement; d.hidden = false;
    var wm = getScene('WorldMapScene'), keyboard = wm && wm.input && wm.input.keyboard;
    if (keyboard && !questCompletionKeyboard) {
      questCompletionKeyboard = { keyboard:keyboard, enabled:keyboard.enabled !== false };
      try { if (typeof keyboard.resetKeys === 'function') keyboard.resetKeys(); } catch (ek) {}
      try { keyboard.enabled = false; } catch (ek2) {}
    }
    try { document.body.classList.add('qok-quest-complete'); } catch (e) {}
    try { d.querySelector('.qqc-dismiss').focus(); } catch (e2) {}
  }
  function hideNativeFieldHud(wm) {
    if (!wm || !fieldRoot || !fieldRoot.classList.contains('active')) return;
    [wm.hudHpPanel, wm.hpText, wm.hpBarBg, wm.hpBarFg, wm.hudFloorPanel, wm.floorText, wm.compassContainer,
      wm.minimapGfx, wm.minimapPlayerDot, wm._minimapBtn, wm._minimapBtnLabel, wm.messageBox, wm.messageSpeaker, wm.messageText].concat(wm._questTrackerObjs || []).forEach(function (o) {
      try { if (o && o.setVisible) o.setVisible(false); } catch (e) {}
    });
    try { if (wm._minimapHit && wm._minimapHit.disableInteractive) wm._minimapHit.disableInteractive(); } catch (e2) {}
  }
  function nativeHudKey(wm) {
    var st = pstate() || {}, quests = st.activeQuests || [], progress = st.questProgress || {};
    return wm.currentMapId + '|' + wm.currentFloor + '|' + quests.join(',') + '|' + JSON.stringify(progress);
  }
  function questReadyForNpc(npc) {
    var gs = GS(), qm = gs && gs.questManager, st = pstate();
    if (!npc || !qm || !st || typeof qm.getActiveQuests !== 'function' || typeof qm.isQuestReady !== 'function') return false;
    try {
      var quests = qm.getActiveQuests(st) || [];
      for (var i = 0; i < quests.length; i++) if (quests[i].turnInNpcId === npc.id && qm.isQuestReady(quests[i].id, st)) return true;
    } catch (e) {}
    return false;
  }
  function patchFieldScene(wm) {
    if (!wm || wm.__qokFieldHudPatched) return; wm.__qokFieldHudPatched = true;
    wm.__qokNativeHudKey = nativeHudKey(wm);
    if (typeof wm.updateHUD === 'function') {
      var updateHUD = wm.updateHUD;
      wm.updateHUD = function () {
        if (fieldRoot && fieldRoot.classList.contains('active')) {
          var key = nativeHudKey(this);
          if (key === this.__qokNativeHudKey) { hideNativeFieldHud(this); return; }
          this.__qokNativeHudKey = key; this.__qokRefreshingNativeHud = true;
          try { return updateHUD.apply(this, arguments); }
          finally { this.__qokRefreshingNativeHud = false; hideNativeFieldHud(this); }
        }
        return updateHUD.apply(this, arguments);
      };
    }
    ['renderMinimap', 'updateCompass'].forEach(function (name) {
      if (typeof wm[name] !== 'function') return;
      var original = wm[name];
      wm[name] = function () {
        if (fieldRoot && fieldRoot.classList.contains('active') && !this.__qokRefreshingNativeHud) { hideNativeFieldHud(this); return; }
        var r = original.apply(this, arguments); hideNativeFieldHud(this); return r;
      };
    });
    if (typeof wm.showQuestCompleteNotification === 'function') {
      wm.__qokQuestCompleteOriginal = wm.showQuestCompleteNotification;
      wm.showQuestCompleteNotification = function (title, rewards) { showQuestCompletion(String(title == null ? '' : title), rewards || {}); };
    }
    // The frozen ready-turn-in path first presents `${npc}.questComplete` through the ordinary
    // dialogue box, then its callback grants the reward and calls showQuestCompleteNotification.
    // Bypass only that ready callback-bearing sequence. Offers, reminders and ordinary NPC speech
    // continue through the untouched showDialogSequence implementation.
    if (typeof wm.handleNpcInteraction === 'function') {
      var handleNpcInteraction = wm.handleNpcInteraction;
      wm.handleNpcInteraction = function (npc) {
        var scene = this, showDialogSequence = scene.showDialogSequence, intercepted = false;
        if (typeof showDialogSequence !== 'function') return handleNpcInteraction.apply(scene, arguments);
        scene.showDialogSequence = function (lines, callback) {
          if (!intercepted && typeof callback === 'function' && questReadyForNpc(npc)) {
            intercepted = true; questThanks = questThanksOf(scene, npc);
            try { callback(); } finally { questThanks = null; }
            return;
          }
          return showDialogSequence.apply(scene, arguments);
        };
        try { return handleNpcInteraction.apply(scene, arguments); }
        finally { scene.showDialogSequence = showDialogSequence; }
      };
    }
  }
  // A finished quest said only "Quest objectives complete!". The compass does not lead back to the person (owner, 3 Dec),
  // so the list says who is waiting and where. A name or town missing from the tables = the old line.
  function questReportLine(quest) {
    var who = Z('npc.' + quest.turnInNpcId + '.name'), town = Z('map.' + quest.turnInMapId);
    if (!quest.turnInNpcId || !quest.turnInMapId || !who || !town || who.charAt(0) === '[' || town.charAt(0) === '[') return '';
    if (!isJa()) return 'Done! Go and tell ' + (/^(Soldier|Veteran|Archaeologist|Forgemaster)$/.test(who) ? 'the ' : '') + who + ' in ' + town + '.';
    return (pstate() || {}).kanjiMode ? 'できた！ ' + town + 'の ' + who + 'に 話そう。' : 'できた！ ' + town + 'の ' + who + 'に はなそう。';
  }
  function questProgressMarkup(quest, qm, st) {
    var progress = qm.getObjectiveProgress(quest.id, st) || [], next = null;
    for (var i = 0; i < progress.length; i++) if (progress[i].current < progress[i].target) { next = progress[i]; break; }
    if (!next) return '<p class="qfq-objective qfq-ready">' + esc(questReportLine(quest) || Z('quest.objectivesComplete')) + '</p>';
    var count = next.target > 1 ? '<span>' + Math.min(next.current, next.target) + ' / ' + next.target + '</span>' : '';
    return '<p class="qfq-objective">' + esc(Z(next.objective.descriptionKey)) + '</p>' + (count ? '<p class="qfq-progress">' + count + '</p>' : '');
  }
  function questTapWithinSlop(down, e) {
    if (!down) return false;
    var p = pointOf(e);
    return Math.abs((p.clientX || 0) - down.x) + Math.abs((p.clientY || 0) - down.y) <= TAP_SLOP;
  }
  function questDisclosureState(wm) {
    var collapsed = !!wm.questTrackerCollapsed || !!wm.showingMessage, copy = questUiCopy();
    return { collapsed:collapsed, expanded:!collapsed, label:collapsed ? copy.expand : copy.collapse };
  }
  /* AN EMPTY QUEST PANEL FOLDS TO ITS ICON (census M15, 2026-11-23). "No active quests" sat open
     over the top-left of every field screen, beside the HP bar and minimap. With no active quest
     the panel now starts collapsed; the moment a quest becomes active it opens; after that the
     player's own tap on the header wins (wm.__qokQuestManual) until the next new quest arrives.
     A quest set that only shrinks never re-opens it. localStorage['qok-quests-autocollapse']='0'
     restores the old always-as-left behaviour. */
  /* THE QUESTS PANEL STARTS FOLDED (day 4, design review UE-03; owner rules P9 "HUD collapsed by
     default" and P4 sparse screens). M15 still left it open whenever a quest was active, which is
     nearly always: with the HP chip and the minimap it filled the left 40% of the view and covered
     half of the Demon King on his own carpet. Now:
       - on arrival it is folded to its icon, whatever the quest list holds;
       - a tap on the icon opens it and a tap on the header folds it, and that choice holds;
       - when a quest is added, or one ends and others remain, a FOLDED panel opens by itself for
         QUEST_PEEK_MS and folds again. The clock only runs while the panel can be seen (not under a
         dialogue box or the Quest Complete card). A panel the player opened is left alone.
     Switches: localStorage['qok-quests-fold']='0' is the M15 behaviour described above;
     localStorage['qok-quests-autocollapse']='0' still switches every automatic change off. */
  var QUEST_PEEK_MS = 4000;
  function questFoldOn() { try { return localStorage.getItem('qok-quests-fold') !== '0'; } catch (e) { return true; } }
  function questAutoCollapse(wm, quests) {
    if (!wm) return;
    try { if (localStorage.getItem('qok-quests-autocollapse') === '0') return; } catch (e) {}
    var fold = questFoldOn(), now = Date.now(), st = pstate();
    var ids = quests.map(function (q) { return q.id; }), key = ids.join(',');
    if (fold && wm.__qokQuestFoldFor !== st) {
      // a new adventure in this scene (first sight, or another save loaded): folded, and the list
      // it starts with is not news
      wm.__qokQuestFoldFor = st; wm.__qokQuestIds = key;
      wm.questTrackerCollapsed = true; wm.__qokQuestManual = false; wm.__qokQuestPeekUntil = 0;
    }
    if (wm.__qokQuestIds !== key) {
      var prev = wm.__qokQuestIds == null ? null : (wm.__qokQuestIds ? wm.__qokQuestIds.split(',') : []);
      wm.__qokQuestIds = key;
      var added = prev !== null && ids.some(function (id) { return prev.indexOf(id) < 0; });
      if (!fold) {
        if (added) { wm.questTrackerCollapsed = false; wm.__qokQuestManual = false; }
        else if (!ids.length && !wm.__qokQuestManual) wm.questTrackerCollapsed = true;
      } else {
        var ended = prev !== null && ids.length > 0 && prev.some(function (id) { return ids.indexOf(id) < 0; });
        if (added || ended) {
          // the new quest, and only it, shows its objective (the list is repainted on the next tick)
          // U2-3: only when the panel is folded. With the panel open the player may have opened a quest's
          // details; rewriting every entry's state there closed them under the reader's eyes.
          // Second read (day 4): a peek the game opened by itself is not the player's choice, so news during a peek is
          // treated like news on a folded panel; on a panel the player opened, the new quest opens and nothing else moves.
          if (added) {
            if (wm.questTrackerCollapsed || wm.__qokQuestPeekUntil) ids.forEach(function (id) { fieldQuestOpen[id] = prev.indexOf(id) < 0; });
            else ids.forEach(function (id) { if (prev.indexOf(id) < 0) fieldQuestOpen[id] = true; });
            fieldQuestSig = null;
          }
          if (wm.questTrackerCollapsed) { wm.questTrackerCollapsed = false; wm.__qokQuestManual = false; wm.__qokQuestPeekUntil = now + QUEST_PEEK_MS; }
          else if (wm.__qokQuestPeekUntil) wm.__qokQuestPeekUntil = now + QUEST_PEEK_MS;   // more news during a peek: start the clock again
        }
      }
    }
    if (fold && wm.__qokQuestPeekUntil) {
      if (wm.showingMessage || (questCompletion && !questCompletion.hidden)) wm.__qokQuestPeekUntil = now + QUEST_PEEK_MS;
      else if (now >= wm.__qokQuestPeekUntil) { wm.__qokQuestPeekUntil = 0; if (!wm.__qokQuestManual) wm.questTrackerCollapsed = true; }
    }
  }
  // NO OPEN QUEST (owner, 23 Dec 2026). "No active quests" left a child with nowhere to go right after the elder sent her to
  // Millbrook. The list now names the place the compass points at, and the elder before she has talked to him.
  function questNextLine() {
    var st = pstate(), id = null, name;
    try {
      if (st && st.storyFlags && !st.storyFlags['elder.gaveMap'] && getScene('WorldMapScene').currentMapId === 'greenhollow') {
        name = Z('npc.elder.name'); return T3('Talk to Elder Rowan', name + 'と はなそう', name + 'と 話そう');
      }
      id = window.__QOK_NEXT_PLACE__ && window.__QOK_NEXT_PLACE__();
    } catch (e) {}
    if (!id) return questUiCopy().empty;
    name = Z('map.' + id); if (!name || name === 'map.' + id || name.charAt(0) === '[') return questUiCopy().empty;
    return T3('Next: go to ' + name, 'つぎは ' + name + 'へ いこう', '次は ' + name + 'へ 行こう');
  }
  function renderFieldQuests(wm) {
    if (!fieldQuest || !fieldQuestContent) return;
    var gs = GS(), st = pstate(), qm = gs && gs.questManager, quests = [], state = 'ready';
    if (!qm || !st || typeof qm.getActiveQuests !== 'function' || typeof qm.getObjectiveProgress !== 'function') state = 'loading';
    else { try { quests = qm.getActiveQuests(st) || []; } catch (e) { state = 'error'; } }
    var sig = state + '|' + locale() + '|' + !!(st && st.kanjiMode) + '|' + (st && JSON.stringify(st.questProgress || {})) + '|' + quests.map(function (q) { return q.id; }).join(',');
    var viaPlace = state === 'ready' && quests.length && window.__QOK_NEXT_DETOUR__ && window.__QOK_NEXT_DETOUR__();   // the needle leads somewhere else first
    var nextLine = state === 'ready' && (!quests.length || viaPlace) ? questNextLine() : ''; sig += '|' + nextLine;
    if (sig !== fieldQuestSig) {
      var focusedEntry = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.qfq-entry') : null;
      var focusedId = focusedEntry && focusedEntry.getAttribute('data-quest-id');
      fieldQuestSig = sig;
      if (state !== 'ready') fieldQuestContent.innerHTML = '<p class="qfq-state">' + esc(state === 'loading' ? questUiCopy().loading : questUiCopy().unavailable) + '</p>';
      else if (!quests.length) fieldQuestContent.innerHTML = '<p class="qfq-state">' + esc(nextLine) + '</p>';
      else fieldQuestContent.innerHTML = (nextLine ? '<p class="qfq-state qfq-via">' + esc(nextLine) + '</p>' : '') + quests.map(function (quest, i) {
        var open = fieldQuestOpen[quest.id]; if (open == null) open = i === 0;
        return '<section class="qfq-entry' + (open ? ' open' : '') + '" data-quest-id="' + esc(quest.id) + '">' +
          '<button type="button" class="qfq-title" aria-expanded="' + open + '"><span>' + esc(Z(quest.titleKey)) + '</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m4 3 3 3-3 3"/></svg></button>' +
          '<div class="qfq-detail"' + (open ? '' : ' hidden') + '>' + questProgressMarkup(quest, qm, st) + '</div></section>';
      }).join('');
      if (focusedId) {
        var entries = fieldQuestContent.querySelectorAll('.qfq-entry');
        for (var ei = 0; ei < entries.length; ei++) if (entries[ei].getAttribute('data-quest-id') === focusedId) {
          var focusButton = entries[ei].querySelector('.qfq-title'); if (focusButton) focusButton.focus(); break;
        }
      }
    }
    if (state === 'ready') questAutoCollapse(wm, quests);
    // Dialogue temporarily compacts the visible tracker without changing the player's logical
    // questTrackerCollapsed choice. When the message closes, the prior selection returns.
    var disclosure = questDisclosureState(wm);
    fieldQuest.classList.toggle('collapsed', disclosure.collapsed);
    fieldQuestToggle.setAttribute('aria-expanded', String(disclosure.expanded));
    fieldQuestToggle.setAttribute('aria-label', disclosure.label);
    fieldQuestContent.hidden = disclosure.collapsed;
  }
  function ensureFieldHud() {
    if (fieldRoot) return fieldRoot;
    var d = document.createElement('div'); d.id = 'qok-field-hud';
    d.innerHTML = '<div class="qfhp"><div id="qfhp-text"></div><div class="qfhp-bar"><i id="qfhp-fill"></i></div></div>' +
      '<div id="qfh-floor"></div>' +
      // COLLAPSED MAP BUTTON. Owner, 2026-08-17: "the collapsed map icon needs to be a map icon on
      // the overworld. currently it is not." It was the glyph U+25A7 (▧) -- a hatched square, which
      // is what a shaded box looks like, not a map. A folded map is the icon every player already
      // reads as one, and drawing it as an SVG rather than a character also puts it in the same
      // hairline gold language as the compass beside it instead of leaving it at the mercy of
      // whichever font the device substitutes for a rare Unicode glyph.
      '<button id="qfh-map" aria-label="Map"><canvas id="qfh-map-canvas"></canvas>' +
        '<span id="qfh-map-icon">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M2.6 6.1 9 3.8l6 2.3 6.4-2.3v14.1L15 20.2l-6-2.3-6.4 2.3z"/>' +
            '<path d="M9 3.8v14.1M15 6.1v14.1"/>' +
          '</svg>' +
        '</span></button>' +
      // COMPASS. Was a CSS border-triangle inside a bordered div: a solid gold wedge whose
      // rotation centre was the 0x0 border box rather than the needle's own middle, so it swung
      // off-axis and sat high in the dial. It is one SVG now -- ring, ticks, cardinals and needle
      // in a single coordinate system, rotating about an exact centre -- and drawn in the same
      // hairline language as the rest of the HUD instead of one heavy filled shape.
      // North half filled, south half hollow: the classic reading, and the only way a needle this
      // small says which end is the pointer.
      '<div id="qfh-compass">' +
        '<svg viewBox="0 0 68 68" aria-hidden="true">' +
          '<circle class="qfc-ring" cx="34" cy="34" r="31.5"/>' +
          '<g class="qfc-tick">' +
            '<path d="M34 3v3.5M34 65v-3.5M3 34h3.5M65 34h-3.5"/>' +
          '</g>' +
          '<g class="qfc-tick qfc-tick-min">' +
            '<path d="M12.1 12.1l1.4 1.4M55.9 12.1l-1.4 1.4M55.9 55.9l-1.4-1.4M12.1 55.9l1.4-1.4"/>' +
          '</g>' +
          '<text class="qfc-c qfc-n" x="34" y="17.6">N</text>' +
          '<text class="qfc-c" x="34" y="57.4">S</text>' +
          '<text class="qfc-c" x="54" y="37.5">E</text>' +
          '<text class="qfc-c" x="14" y="37.5">W</text>' +
          '<g id="qfh-compass-arrow">' +
            '<path class="qfc-nd" d="M34 17L37.4 34h-6.8z"/>' +
            '<path class="qfc-sd" d="M34 51L30.6 34h6.8z"/>' +
          '</g>' +
          '<circle class="qfc-pivot" cx="34" cy="34" r="2.2"/>' +
        '</svg>' +
      '</div>' +
      '<section id="qfh-quest"><button type="button" id="qfh-quest-toggle" aria-controls="qfh-quest-content"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#qok-book"/></svg><span></span><svg class="qfq-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 7 3-3 3 3"/></svg></button><div id="qfh-quest-content"></div></section>' +
      '<div id="qfh-dialog"><b id="qfh-dialog-speaker"></b><span id="qfh-dialog-text"></span></div>';
    (document.body || document.documentElement).appendChild(d);
    fieldRoot = d; fieldHpText = d.querySelector('#qfhp-text'); fieldHpFill = d.querySelector('#qfhp-fill');
    fieldFloor = d.querySelector('#qfh-floor'); fieldMap = d.querySelector('#qfh-map'); fieldMapCanvas = d.querySelector('#qfh-map-canvas'); fieldMapIcon = d.querySelector('#qfh-map-icon');
    fieldCompass = d.querySelector('#qfh-compass'); fieldCompassArrow = d.querySelector('#qfh-compass-arrow');
    fieldDialog = d.querySelector('#qfh-dialog'); fieldDialogSpeaker = d.querySelector('#qfh-dialog-speaker'); fieldDialogText = d.querySelector('#qfh-dialog-text');
    fieldQuest = d.querySelector('#qfh-quest'); fieldQuestToggle = d.querySelector('#qfh-quest-toggle'); fieldQuestContent = d.querySelector('#qfh-quest-content');
    fieldQuestToggle.querySelector('span').textContent = Z('quest.tracker.title');
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click'].forEach(function (type) { fieldQuest.addEventListener(type, function (e) { e.stopPropagation(); }); });
    fieldQuestToggle.addEventListener('pointerdown', function (e) { var p = pointOf(e); fieldQuestToggle.__qokDown = { x:p.clientX || 0, y:p.clientY || 0 }; });
    function toggleQuestPanel(e) {
      if (e.type === 'click' && e.detail !== 0 && fieldQuestToggle.__qokPointerAt && Date.now() - fieldQuestToggle.__qokPointerAt < 500) return;
      if (e.type === 'pointerup') {
        fieldQuestToggle.__qokPointerAt = Date.now();
        if (!questTapWithinSlop(fieldQuestToggle.__qokDown, e)) return;
      }
      var wm = getScene('WorldMapScene'); if (!wm) return;
      wm.questTrackerCollapsed = !wm.questTrackerCollapsed; wm.__qokQuestManual = true; wm.__qokQuestPeekUntil = 0; wm.questDotActive = false; renderFieldQuests(wm);
    }
    fieldQuestToggle.addEventListener('pointerup', toggleQuestPanel);
    fieldQuestToggle.addEventListener('click', toggleQuestPanel);
    fieldQuestContent.addEventListener('pointerdown', function (e) {
      var button = e.target && e.target.closest ? e.target.closest('.qfq-title') : null, p = pointOf(e);
      fieldQuestContent.__qokDownButton = button; fieldQuestContent.__qokDown = { x:p.clientX || 0, y:p.clientY || 0 };
    });
    function toggleQuestEntry(e) {
      var button = e.target && e.target.closest ? e.target.closest('.qfq-title') : null; if (!button) return;
      if (e.type === 'click' && e.detail !== 0 && button.__qokPointerAt && Date.now() - button.__qokPointerAt < 500) return;
      if (e.type === 'pointerup') {
        button.__qokPointerAt = Date.now();
        if (button !== fieldQuestContent.__qokDownButton || !questTapWithinSlop(fieldQuestContent.__qokDown, e)) return;
      }
      var entry = button.closest('.qfq-entry'), id = entry && entry.getAttribute('data-quest-id'); if (!id) return;
      // reading a quest during the four-second peek keeps the panel open: it is the player's now
      var wmq = getScene('WorldMapScene'); if (wmq && wmq.__qokQuestPeekUntil) { wmq.__qokQuestPeekUntil = 0; wmq.__qokQuestManual = true; }
      var open = !entry.classList.contains('open'); fieldQuestOpen[id] = open; entry.classList.toggle('open', open);
      button.setAttribute('aria-expanded', String(open)); var detail = entry.querySelector('.qfq-detail'); if (detail) detail.hidden = !open;
    }
    fieldQuestContent.addEventListener('pointerup', toggleQuestEntry);
    fieldQuestContent.addEventListener('click', toggleQuestEntry);
    ['keydown', 'keyup'].forEach(function (type) { fieldQuest.addEventListener(type, function (e) { e.stopImmediatePropagation(); }); });
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click'].forEach(function (type) { fieldMap.addEventListener(type, function (e) { e.preventDefault(); e.stopPropagation(); }); });
    fieldMap.addEventListener('pointerup', function () {
      if (!AM_OFF) { amMapTap(getScene('WorldMapScene')); return; }   // AUTOMAP: icon -> corner -> full screen
      var wm = getScene('WorldMapScene'); fieldMapCollapsed = !fieldMapCollapsed;
      if (wm) { wm.minimapCollapsed = fieldMapCollapsed; wm.lastMinimapUpdate = 0; try { wm.renderMinimap(); } catch (e) {} }
      fieldMapDrawAt = 0; updateFieldHud();
    });
    return d;
  }
  // ---- town minimap: REMOVED 2026-08-07 ---------------------------------------------
  // A town used to draw its own minimap here, rasterised from the walkable polygon the
  // act1-hifi adapter publishes on window.__ACT1_TOWN_VIEW__, and the compass was repurposed
  // in a town to point at the way out. Owner 2026-08-07: "there should be no compass or
  // minimap in dungeons or towns", so updateFieldHud() now gates both on the map type and
  // townView()/townMask()/drawTownMap() became reachable from nothing. Deleted rather than
  // left in place: code that looks live but never runs is the same class of confusion as the
  // residual widgets this change exists to remove. A separate audit also found the town map
  // was very low contrast, so nothing of value went with it.
  // __ACT1_TOWN_VIEW__ is still PUBLISHED by act1-hifi/adapter.js; it simply has no reader
  // here any more.
  // 34,34 is the centre of the compass SVG's 68-unit viewBox. Setting the attribute rather
  // than a CSS transform keeps the rotation origin explicit and identical in every engine.
  function setCompassBearing(deg) {
    if (!fieldCompassArrow) return;
    fieldCompassArrow.style.display = '';
    fieldCompassArrow.setAttribute('transform', 'rotate(' + deg.toFixed(1) + ' 34 34)');
  }
  // ---- overworld minimap: one baked image, pins on top -------------------------------------
  // The 320x400 overworld terrain is PRE-BAKED by scripts/bake_overworld_minimap.py into
  // ui-map/overworld-relief.png at 6 px/cell, so a draw is one window blit plus a pin per
  // visible landmark instead of the 6,402 fillRect calls the lattice below issues.
  //
  // Owner pick, 2026-08-07, variant B "Relief" of design/mockups/overworld-minimap-semantic.html:
  // flat land, NO road network, nothing competing with the coastline, the blocking masses and
  // the pins. "Tells you where you are, not where to go."
  //
  // The bake preserves the class at every cell CENTRE exactly, so the map cannot disagree with
  // collision; that is asserted in the bake and the build fails if a single centre is wrong.
  // Brightness encodes walkability -- every walkable class is lighter than every blocker and
  // water is darkest -- so "can I get there" is answered before colour is read.
  var MM_SPAN = 80, MM_BAKE = 6, MM_W = 320, MM_H = 400;
  var mmImg = null, mmImgState = 0;                 // 0 idle, 1 loading, 2 ready, 3 failed
  function mmImage() {
    if (mmImgState === 2) return mmImg;
    if (mmImgState === 0) {
      mmImgState = 1;
      var i = new Image();
      i.onload = function () { mmImg = i; mmImgState = 2; fieldMapDrawAt = 0; };
      i.onerror = function () { mmImgState = 3; };   // fall back to the lattice, never blank
      i.src = 'ui-map/overworld-relief.png';
    }
    return null;
  }
  // Start the decode at PARSE time. The load used to begin on the first drawFieldMap() call, i.e.
  // at the exact moment the map was first needed -- so the first draw ALWAYS missed it and fell
  // through to the lattice below, and the player saw the old minimap swap to the baked one. The
  // relief is 130 KB and this script runs long before the overworld exists, so by the time the HUD
  // is first shown the image is already decoded and the fallback is never reached.
  try { mmImage(); } catch (e) {}
  // ACTS 2-5 (acts-hifi/acts-runtime.js): outside Act 1 that runtime owns the geography, so it
  // hands over its own bake of this relief (same palette, same 6 px per cell, Act 1's rectangle
  // copied pixel for pixel) and its own pin table. Swapped only once the new image has decoded.
  // Nothing calls this when that runtime is switched off.
  /* THE TOWN'S TALK PILL IN THE PLAYER'S LANGUAGE (census M12, 2026-11-23). act1-hifi/town.html
     owns no translations; it built "Talk to Elder Rowan" / "Shop" / "Save" in English in every
     language. It now asks here for the words (the NPC's name arrives already localised from the
     frame's string table) and keeps its English only if this layer is missing. */
  window.__QOK_TOWN_LABEL__ = function (kind, name, nameKey) {
    try {
      if (kind === 'shop') return T3('Shop', 'おみせ', 'お店');
      if (kind === 'save') return T3('Save', 'セーブ', 'セーブ');
      // English keeps the town's own full name ("Elder Rowan"); Japanese uses the locale table's.
      if (isJa() && nameKey) { var jn = Z(nameKey); if (jn && jn !== nameKey && jn.charAt(0) !== '[') name = jn; }
      return T3('Talk to ' + name, name + 'と はなす', name + 'と 話す');
    } catch (e) { return null; }
  };
  window.__QOK_MINIMAP__ = { set: function (src, marks) {
    var i = new Image();
    i.onload = function () { mmImg = i; mmImgState = 2; if (marks && marks.length) MM_MARKS = marks; fieldMapDrawAt = 0; };
    i.src = src;
  } };
  // Landmark positions come from the GRID'S OWN landmark tiles, not from
  // semantic-maps/landmark-roster.json -- that roster puts every Act 1 landmark on plain grass
  // (Greenhollow is 85.7 cells out, Whispering Woods 80.1, Millbrook 65.4, Port Sapphire 56.8).
  // The table below is GENERATED: scripts/bake_overworld_minimap.py rewrites it in place from
  // the same grid it bakes, so the pins cannot drift away from the terrain under them.
  var MM_KINDS = ['town', 'castle', 'dungeon', 'portal', 'hauntedPortal', 'signpost', 'stormNest', 'gateCave', 'specialCave'];
  /* BEGIN GENERATED overworld-minimap-marks */
  var MM_MARKS = [[1,85,30], [3,130,40], [2,185,48], [2,202,48], [3,40,50], [2,80,60], [2,120,70], [0,195,80], [2,242,81], [5,194,82], [2,242,93], [0,70,100], [5,81,102], [5,101,102], [2,148,110], [2,172,110], [5,272,118], [2,208,120], [0,270,120], [5,219,122], [3,50,130], [2,298,130], [3,120,140], [8,250,140], [0,100,150], [0,220,150], [2,225,160], [2,260,198], [2,101,231], [2,260,234], [0,252,242], [4,238,248], [4,242,248], [0,69,255], [0,222,262], [2,30,274], [7,149,278], [6,280,295], [7,172,305], [0,200,320], [5,201,322], [5,223,322], [2,185,335], [0,39,344], [0,133,349], [2,96,359], [2,144,372]];
  /* END GENERATED overworld-minimap-marks */
  // Every landmark is a FIXED-SIZE pin on its own dark seat, never a terrain colour. Fixed size
  // is what stops the signpost, special-cave and desert-signpost tiles from being two-pixel
  // specks, and the seat is what stops a pin's legibility depending on what is underneath it.
  var MM_PIN = {
    town:          { fill: '#c9a961', shape: 'diamond', r: 3.6 },
    castle:        { fill: '#c9a961', shape: 'diamond', r: 5.2 },
    dungeon:       { fill: '#a8564e', shape: 'dot',     r: 3.0 },
    specialCave:   { fill: '#a8564e', shape: 'dot',     r: 3.2, ring: '#c9a961' },
    stormNest:     { fill: '#a8564e', shape: 'diamond', r: 3.4 },
    gateCave:      { fill: '#8377a8', shape: 'dot',     r: 3.4, ring: '#c9a961' },
    portal:        { fill: '#8377a8', shape: 'ring',    r: 3.2 },
    hauntedPortal: { fill: '#4a3f63', shape: 'dot',     r: 3.2, ring: '#a8564e' },
    signpost:      { fill: '#a49e91', shape: 'tick',    r: 1.8 }
  };
  // Drawn smallest-first so a town never disappears under a signpost sharing its cell.
  var MM_ORDER = ['signpost', 'portal', 'hauntedPortal', 'dungeon', 'specialCave', 'stormNest', 'gateCave', 'town', 'castle'];
  function mmPin(ctx, p, x, y) {
    ctx.fillStyle = 'rgba(10,11,15,.72)';
    ctx.beginPath(); ctx.arc(x, y, p.r + 1.7, 0, 6.2832); ctx.fill();
    ctx.fillStyle = p.fill; ctx.strokeStyle = p.ring || 'rgba(10,11,15,.9)'; ctx.lineWidth = 1.2;
    if (p.shape === 'diamond') {
      ctx.beginPath(); ctx.moveTo(x, y - p.r); ctx.lineTo(x + p.r, y); ctx.lineTo(x, y + p.r);
      ctx.lineTo(x - p.r, y); ctx.closePath(); ctx.fill(); if (p.ring) ctx.stroke();
    } else if (p.shape === 'ring') {
      ctx.lineWidth = 1.9; ctx.strokeStyle = p.fill;
      ctx.beginPath(); ctx.arc(x, y, p.r - .6, 0, 6.2832); ctx.stroke();
    } else if (p.shape === 'tick') {
      ctx.fillRect(x - p.r, y - p.r, p.r * 2, p.r * 2);
    } else {
      ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.2832); ctx.fill(); if (p.ring) ctx.stroke();
    }
  }
  // The hero is a RETICLE, a bright core inside its own ring, because it is the one mark that
  // must never be mistaken for a landmark. The flat #e8e2d4 square this replaces vanished
  // completely when the camera sat between the two haunted portals at (240,248).
  function mmHero(ctx, x, y) {
    ctx.strokeStyle = 'rgba(10,11,15,.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 5.4, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(x, y, 5.4, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = 'rgba(10,11,15,.85)';
    ctx.beginPath(); ctx.arc(x, y, 3.0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath(); ctx.arc(x, y, 2.0, 0, 6.2832); ctx.fill();
  }
  // The canvas is a fixed 146 CSS px (ui-overhaul.css:364), so measuring it on every draw was a
  // forced layout for a constant. Cached, and invalidated only by the events that can change it.
  var fieldMapCssPx = 0;
  function fieldMapCss() {
    if (!fieldMapCssPx) {
      var w = Math.round(fieldMapCanvas.getBoundingClientRect().width);
      if (w > 0) fieldMapCssPx = w; else return 150;   // collapsed/detached: do not cache a 0
    }
    return fieldMapCssPx;
  }
  try {
    window.addEventListener('resize', function () { fieldMapCssPx = 0; });
    window.addEventListener('orientationchange', function () { fieldMapCssPx = 0; });
  } catch (e) {}
  var MM_LATTICE = { 0:'#338033',1:'#aa9966',2:'#1a3366',3:'#225522',4:'#666666',5:'#887744',6:'#ffcc00',7:'#cc3333',8:'#9933cc',9:'#33cc66',10:'#226622',11:'#887744',12:'#cc3333',13:'#99bbdd',14:'#1a4d1a',15:'#4488cc',16:'#88aacc',17:'#d8e8f8',18:'#dfc86c',19:'#d4a840',20:'#887744' };
  function drawFieldMap(wm) {
    if (!fieldMapCanvas || !wm || !wm.mapData || !wm.mapData.length) return;
    var now = Date.now(); if (now - fieldMapDrawAt < 220) return; fieldMapDrawAt = now;
    var amE = AM_OFF ? null : amEntryFor(wm);   // AUTOMAP: the explored set of this map (null = switched off / no map)
    var css = Math.max(1, fieldMapCss());
    var dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1)), pxw = Math.round(css * dpr);
    if (fieldMapCanvas.width !== pxw || fieldMapCanvas.height !== pxw) { fieldMapCanvas.width = pxw; fieldMapCanvas.height = pxw; }
    var ctx = fieldMapCanvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (amE && amE.dng) { amDrawDngCorner(ctx, css, amE, wm); return; }
    var map = wm.mapData, H = map.length, W = (map[0] || []).length, span = MM_SPAN, half = span >> 1;
    var sx = Math.max(0, Math.min(Math.max(0, W - span), wm.heroTileX - half));
    var sy = Math.max(0, Math.min(Math.max(0, H - span), wm.heroTileY - half));
    var sc = css / span;
    // The bake IS the overworld. The four portal lands are 40x40 maps generated per portal and
    // have no baked image, so they keep the lattice -- 1,600 rects that also fit the window whole.
    var wantsBake = wm.currentMapId === 'overworld' && W === MM_W && H === MM_H;
    var baked = wantsBake ? mmImage() : null;
    ctx.imageSmoothingEnabled = !!baked;
    ctx.clearRect(0, 0, css, css); ctx.fillStyle = '#101116'; ctx.fillRect(0, 0, css, css);
    // Relief still decoding. The lattice is not a lower-fidelity version of the bake, it is a
    // DIFFERENT MAP -- flat saturated tile colours against the bake's relief -- so falling through
    // to it here is what the owner saw as "the old minimap briefly shows up before swapping to the
    // new one". An empty seat for a frame reads as a panel that has not drawn yet; the wrong map
    // reads as a bug. Only while genuinely loading: mmImgState 3 is a failed load, and there the
    // lattice is the right answer because nothing else is ever coming.
    if (wantsBake && !baked && mmImgState !== 3) {
      ctx.strokeStyle = 'rgba(201,169,97,.28)'; ctx.lineWidth = 1; ctx.strokeRect(.5, .5, css - 1, css - 1);
      return;
    }
    if (baked) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(baked, sx * MM_BAKE, sy * MM_BAKE, span * MM_BAKE, span * MM_BAKE, 0, 0, css, css);
      if (amE) amFogBlit(ctx, amE, sx, sy, span, span, 0, 0, css, css);
      for (var k = 0; k < MM_ORDER.length; k++) {
        var kind = MM_ORDER[k], p = MM_PIN[kind], ki = MM_KINDS.indexOf(kind);
        for (var m = 0; m < MM_MARKS.length; m++) {
          var mk = MM_MARKS[m]; if (mk[0] !== ki) continue;
          if (mk[1] < sx - 1 || mk[1] > sx + span + 1 || mk[2] < sy - 1 || mk[2] > sy + span + 1) continue;
          if (amE && !amSeen(amE, mk[1], mk[2])) continue;   // AUTOMAP: no pin in the dark
          mmPin(ctx, p, (mk[1] - sx + .5) * sc, (mk[2] - sy + .5) * sc);
        }
      }
    } else if (window.__QOK_ISLES__ && window.__QOK_ISLES__.mini(wm.currentMapId)) {
      // PAINTED ISLE (acts-runtime.js "painted portal isles"): its own map picture, the fog over it, and the three places as pins.
      var im = window.__QOK_ISLES__.mini(wm.currentMapId), iq = im.width / W, iw = Math.min(span, W), ih = Math.min(span, H);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, sx * iq, sy * iq, iw * iq, ih * iq, 0, 0, iw * sc, ih * sc);
      if (amE) amFogBlit(ctx, amE, sx, sy, span, span, 0, 0, css, css);
      amIslePins(ctx, map, amE, sx, sy, iw, ih, 0, 0, sc);
    } else {
      var col = MM_LATTICE;
      for (var y = sy; y < Math.min(H, sy + span); y++) for (var x = sx; x < Math.min(W, sx + span); x++) {
        var tile = map[y] && map[y][x] != null ? map[y][x] : 2; ctx.fillStyle = col[tile] || '#111111';
        var special = tile === 6 || tile === 7 || tile === 9 || tile === 10 || tile === 12 || tile === 15 || tile === 16;
        var castle = tile === 8, n = castle ? 3 : (special ? 2 : 1), off = castle ? 1 : (special ? .5 : 0);
        ctx.fillRect((x - sx - off) * sc, (y - sy - off) * sc, Math.ceil(sc * n), Math.ceil(sc * n));
      }
      if (amE) amFogBlit(ctx, amE, sx, sy, span, span, 0, 0, css, css);
    }
    ctx.strokeStyle = 'rgba(201,169,97,.28)'; ctx.lineWidth = 1; ctx.strokeRect(.5, .5, css - 1, css - 1);
    mmHero(ctx, (wm.heroTileX - sx) * sc, (wm.heroTileY - sy) * sc);
    if (amE && baked) amPinsOverHero(ctx, amE, 0, 0, sc, sx, sy, (wm.heroTileX - sx) * sc, (wm.heroTileY - sy) * sc);
  }
  // ============================================================
  //  AUTOMAP — the self-filling map (fog of war). Owner-locked 2026-12-03, brief A1;
  //  approved mockup: work/automap/site/index.html.
  // ============================================================
  // Every map starts dark and the hero lights what is around her as she moves:
  //   * overworld (320x400) and the four 40x40 portal lands: a circle of AM_OW_R cells;
  //   * dungeons: a flood from her cell through walkable cells only (8-neighbour), at most AM_DG_R
  //     steps and inside a circle of AM_DG_R, plus every cell next to a lit floor cell, so the walls
  //     show. Light never crosses a wall. Towns have no map.
  // The play-screen map has three states, cycled by tapping the one map button (no new bottom-bar
  // button): icon (wm.minimapCollapsed, as before) -> corner (the 146 px map) -> full (a full-screen
  // map over the game; its X returns to icon). Dungeons get the corner map too, drawn as a parchment
  // schematic of what was seen.
  // NEVER A SECRET. Only walkable-vs-wall from the map grid, plus the marker tiles (chests, stairs,
  // way up/out, crystal, boss), is ever drawn. The mechanic modules (acts-dungeons/modules) keep
  // trip wires, spikes, cracked walls and glyph orders in their own state and never write them into
  // mapData; authored floors are '#'/floor plus their asset tiles (dq-tiles a1dTiles). The one
  // secret the GRID encodes is the engine's hidden passage (tile 17, walkable, painted as wall until
  // its storyFlag hidden.<map>.f<floor>.<x>.<y> is set) and the hidden room behind it
  // (findHiddenRoomTiles): both count as WALL here until found, exactly as the player sees them.
  // SAVED INSIDE EACH SAVE: player.state.qokMap = { v:1, m:{ <key>:{ w, h, e, c?, l? } } }. The bundle's
  // Rs spreads a saved player over its defaults and us.save() spreads player.state, so the field
  // rides through manual save, auto save, the five slots and the boss-retry record. Keys: 'overworld',
  // a portal land's map id, '<mapId>:<floor>' for a dungeon floor (the Haunted Forest's nine rooms are
  // one 60x45 grid, so one key holds them all). e = explored bitset, c = what each explored dungeon
  // cell showed (so a floor you left can still be drawn), l = its floor tag ('B2F'); both RLE + base64.
  // Live bitsets are kept per player.state OBJECT: a load or a new game builds a new state and the
  // maps are re-read from its qokMap (none = dark: no migration, New Game+ included). A defeat
  // sends her to town on the SAME state, so the map in memory carries on.
  // Off switch: localStorage['qok-automap']==='0' leaves every line of today's map behaviour alone.
  var AM_OFF = false; try { AM_OFF = window.localStorage.getItem('qok-automap') === '0'; } catch (eAmOff) {}
  var AM_OW_R = 11, AM_DG_R = 7, AM_FOG = [11, 13, 18], AM_DG_SPAN = 26;
  var AM_SHEET = { bg: '#16130e', floor: '#d9c79c', wall: '#5a4630', ink: '#2b2116', frame: '#211b13' };
  // canMove()'s dungeon branch: 1 wall, 4 chest, 5 lava, 7 boss, 14 crystal, 15 locked door, 18 sign,
  // 23/28 blockers. Read-only copy, because canMove itself spends a dungeon key on a locked door.
  var AM_BLOCK = { 1: 1, 4: 1, 5: 1, 7: 1, 14: 1, 15: 1, 18: 1, 23: 1, 28: 1 };
  // cell classes: 0 unseen, 1 floor, 2 wall, 3 chest, 4 opened chest, 5 stairs down, 6 way up/out,
  // 7 crystal, 8 boss. 1, 4, 5 and 6 can be walked on (light flows through them).
  var AM_WALK = [0, 1, 0, 0, 1, 1, 1, 0, 0];
  var amState = null, amMaps = {}, amEnc = {}, amLastCell = '', amFlushAt = 0, amGridRef = null, amGridAt = 0, amClsAt = 0;
  var amHid = null;                 // { ref, sig, cells:{index:1} } hidden passages + rooms of the live grid
  var amFull = false, amView = null, amFullEl = null, amFullCv = null, amFullTitle = null, amFullX = null, amFullFloors = null;
  var amFullSig = '', amFullKey = null, amFloorText = '';
  function amKind(wm) {
    if (!wm || !wm.currentMapId) return null;
    var id = wm.currentMapId, D = window.__QOK_DNG2__, SV = window.__QOK_SAVES__;
    try { if (D && D.authored && D.authored(id)) return 'dng'; } catch (e) {}
    if (wm.cullingEnabled || id === 'overworld') return 'open';
    if (SV && SV.TOWNS) return SV.TOWNS[id] ? 'town' : 'dng';
    // no save layer (no localStorage): the scene's own tile textures say town, as dq-tiles sceneKind does
    try { var tg = wm.tileGrid, k = null; for (var y = 0; y < tg.length && !k; y++) for (var x = 0; x < (tg[y] || []).length; x++) { var s = tg[y][x]; if (s && s.texture && s.texture.key) { k = s.texture.key; break; } }
      return /^town/.test(k || '') ? 'town' : 'dng'; } catch (e2) { return null; }
  }
  function amKeyOf(wm, kind) { return kind === 'open' ? String(wm.currentMapId) : wm.currentMapId + ':' + (wm.currentFloor || 1); }
  // ---- encoding: alternating run lengths (bitset) / value,run pairs (classes), LEB128, base64 ----
  function amB64(b) { var s = '', i; for (i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.slice(i, i + 8192)); return btoa(s); }
  function amUnB64(t) { var s = atob(t || ''), b = new Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function amVar(o, v) { while (v >= 128) { o.push((v & 127) | 128); v = Math.floor(v / 128); } o.push(v); }
  function amReader(b) { var p = 0; return { more: function () { return p < b.length; }, next: function () { var v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128 && p < b.length); return v; } }; }
  function amEncBits(ex) { var o = [], cur = 0, run = 0; for (var i = 0; i < ex.length; i++) { var b = ex[i] ? 1 : 0; if (b === cur) run++; else { amVar(o, run); cur = b; run = 1; } } amVar(o, run); return amB64(o); }
  function amDecBits(t, n) { var ex = new Uint8Array(n), r = amReader(amUnB64(t)), p = 0, v = 0; while (r.more() && p < n) { var k = r.next(); if (v) ex.fill(1, p, Math.min(n, p + k)); p += k; v ^= 1; } return ex; }
  function amEncCls(ex, cls) { var o = [], cur = -1, run = 0; for (var i = 0; i < ex.length; i++) { if (!ex[i]) continue; var c = cls[i]; if (c === cur) run++; else { if (run) { amVar(o, cur); amVar(o, run); } cur = c; run = 1; } } if (run) { amVar(o, cur); amVar(o, run); } return amB64(o); }
  function amDecCls(t, ex) { var cls = new Uint8Array(ex.length), r = amReader(amUnB64(t)), i = 0; while (r.more()) { var c = r.next(), k = r.next(); while (k > 0 && i < ex.length) { if (ex[i]) { cls[i] = c; k--; } i++; } } return cls; }
  // ---- the live maps of the current player.state ----
  function amBind(st) {
    if (amState === st) return;
    amState = st; amMaps = {}; amEnc = {}; amLastCell = ''; amHid = null; amCloseFull(false);
    var q = st && st.qokMap;
    if (q && q.v === 1 && q.m && typeof q.m === 'object') for (var k in q.m) { var r = q.m[k]; if (r && r.w > 0 && r.h > 0 && typeof r.e === 'string') amEnc[k] = r; }
  }
  function amDecode(key) {
    var r = amEnc[key]; if (!r) return null;
    try { var n = r.w * r.h, ex = amDecBits(r.e, n), e = { w: r.w, h: r.h, ex: ex, dng: typeof r.c === 'string', cls: null, l: r.l || '', dirty: false, fog: null, fd: null };
      if (e.dng) e.cls = amDecCls(r.c, ex); return e; } catch (e2) { return null; }
  }
  // The map for key, sized w x h: from memory, else from the save, else a new dark one. A stored grid
  // of another size is dropped (the brief's guard against a floor whose shape changed).
  function amGet(key, w, h, dng) {
    var e = amMaps[key];
    if (e && (e.w !== w || e.h !== h)) e = null;
    if (!e) { e = amDecode(key); if (e && (e.w !== w || e.h !== h || e.dng !== !!dng)) e = null; }
    if (!e) { e = { w: w, h: h, ex: new Uint8Array(w * h), dng: !!dng, cls: dng ? new Uint8Array(w * h) : null, l: '', dirty: false, fog: null, fd: null }; delete amEnc[key]; }
    amMaps[key] = e; return e;
  }
  function amPeek(key) { return amMaps[key] || (amEnc[key] ? (amMaps[key] = amDecode(key)) : null); }
  function amEntryFor(wm) {
    var k = amKind(wm); if (k !== 'open' && k !== 'dng') return null;
    var map = wm.mapData; if (!map || !map.length) return null;
    return amGet(amKeyOf(wm, k), (map[0] || []).length, map.length, k === 'dng');
  }
  function amSeen(e, x, y) { return x >= 0 && y >= 0 && x < e.w && y < e.h && !!e.ex[y * e.w + x]; }
  // ---- open air: a circle, and a 1 px per cell fog canvas kept up to date a few cells at a time ----
  function amFogCanvas(e) {
    if (e.fog) return e.fog;
    var c = document.createElement('canvas'); c.width = e.w; c.height = e.h;
    var x = c.getContext('2d'), im = x.createImageData(e.w, e.h), d = im.data;
    for (var i = 0, n = e.w * e.h; i < n; i++) { d[i * 4] = AM_FOG[0]; d[i * 4 + 1] = AM_FOG[1]; d[i * 4 + 2] = AM_FOG[2]; d[i * 4 + 3] = e.ex[i] ? 0 : 255; }
    x.putImageData(im, 0, 0); e.fog = c; e.fd = im; return c;
  }
  function amRevealOpen(e, cx, cy) {
    var r = AM_OW_R, rr = r * r + r, x0 = Math.max(0, cx - r), x1 = Math.min(e.w - 1, cx + r), y0 = Math.max(0, cy - r), y1 = Math.min(e.h - 1, cy + r), any = false;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > rr) continue;
      var i = y * e.w + x; if (e.ex[i]) continue; e.ex[i] = 1; any = true;
      if (e.fd) e.fd.data[i * 4 + 3] = 0;
    }
    if (!any) return false;
    e.dirty = true;
    if (e.fog && x1 >= x0 && y1 >= y0) e.fog.getContext('2d').putImageData(e.fd, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    return true;
  }
  // A painted isle's village (6), dungeon (7) and portal (9) as the overworld's own pins, once she has seen them.
  function amIslePins(ctx, map, e, sx, sy, w, h, X, Y, sc) {
    var kinds = { 6: 'town', 7: 'dungeon', 9: 'portal' };
    for (var y = sy; y < sy + h; y++) for (var x = sx; x < sx + w; x++) { var k = map[y] && kinds[map[y][x]]; if (!k || !MM_PIN[k]) continue;
      if (e && !amSeen(e, x, y)) continue; mmPin(ctx, MM_PIN[k], X + (x - sx + .5) * sc, Y + (y - sy + .5) * sc); }
  }
  // Soft edge: the 1 px per cell fog is scaled up with smoothing, so its border is a one-cell ramp.
  function amFogBlit(ctx, e, sx, sy, sw, sh, dx, dy, dw, dh) {
    var f = amFogCanvas(e), on = ctx.imageSmoothingEnabled;
    // a source window larger than the map (a 40x40 portal land in an 80-cell window) is clipped to it
    var cw = Math.min(sw, e.w - sx), ch = Math.min(sh, e.h - sy); if (cw <= 0 || ch <= 0) return;
    ctx.imageSmoothingEnabled = true; ctx.drawImage(f, sx, sy, cw, ch, dx, dy, dw * cw / sw, dh * ch / sh); ctx.imageSmoothingEnabled = on;
  }
  // Standing at a landmark puts her reticle over its pin (Greenhollow's gate is one cell from its pin,
  // under 3 px on the corner map), and the reticle is drawn last, so the pin vanished exactly where the
  // player is. A pin her reticle covers is drawn again on top of it: the town sits inside her ring.
  function amPinsOverHero(ctx, e, ox, oy, sc, sx, sy, hx, hy) {
    for (var o = 0; o < MM_ORDER.length; o++) {
      var kind = MM_ORDER[o], p = MM_PIN[kind], ki = MM_KINDS.indexOf(kind);
      for (var m = 0; m < MM_MARKS.length; m++) {
        var mk = MM_MARKS[m]; if (mk[0] !== ki || !amSeen(e, mk[1], mk[2])) continue;
        var px = ox + (mk[1] - sx + .5) * sc, py = oy + (mk[2] - sy + .5) * sc;
        if ((px - hx) * (px - hx) + (py - hy) * (py - hy) <= (5.4 + p.r + 1.7) * (5.4 + p.r + 1.7)) mmPin(ctx, p, px, py);
      }
    }
  }
  // ---- dungeons: what a cell shows, hidden passages, and the flood ----
  function amHidden(wm) {
    var map = wm.mapData, st = amState, flags = (st && st.storyFlags) || {}, H = map.length, W = (map[0] || []).length;
    if (!amHid || amHid.ref !== map) {
      var list = []; for (var y = 0; y < H; y++) { var row = map[y]; if (row) for (var x = 0; x < W; x++) if (row[x] === 17) list.push(x, y); }
      amHid = { ref: map, list: list, sig: null, cells: {} };
    }
    if (!amHid.list.length) return amHid.cells;
    var pre = 'hidden.' + wm.currentMapId + '.f' + (wm.currentFloor || 1) + '.', sig = '';
    for (var i = 0; i < amHid.list.length; i += 2) sig += flags[pre + amHid.list[i] + '.' + amHid.list[i + 1]] ? '1' : '0';
    if (sig !== amHid.sig) {
      var cells = {};
      for (var j = 0; j < amHid.list.length; j += 2) {
        if (sig.charAt(j / 2) === '1') continue;
        var hx = amHid.list[j], hy = amHid.list[j + 1]; cells[hy * W + hx] = 1;
        var room = []; try { room = typeof wm.findHiddenRoomTiles === 'function' ? wm.findHiddenRoomTiles(hx, hy) || [] : []; } catch (e) { room = []; }
        for (var k = 0; k < room.length; k++) cells[room[k].ry * W + room[k].rx] = 1;
      }
      amHid.sig = sig; amHid.cells = cells;
    }
    return amHid.cells;
  }
  function amClass(map, x, y, W, hid) {
    var row = map[y], t = row ? row[x] : undefined;
    if (t === undefined || t === null) return 0;
    if (hid[y * W + x]) return 2;
    if (t === 4) return 3; if (t === 8) return 4; if (t === 9) return 5;
    if (t === 6 || t === 10 || t === 11 || t === 12) return 6;
    if (t === 14) return 7; if (t === 7) return 8;
    return AM_BLOCK[t] ? 2 : 1;
  }
  function amRevealDng(e, wm, hx, hy) {
    var map = wm.mapData, W = e.w, H = e.h, hid = amHidden(wm), r = AM_DG_R, rr = r * r + 1;
    var walk = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && AM_WALK[amClass(map, x, y, W, hid)] === 1; };
    // her cell is read from the sprite centre, which can sit inside the wall above her while her soles
    // are on the floor below it: flood from the floor under her, never from inside a wall.
    if (!walk(hx, hy)) { if (walk(hx, hy + 1)) hy++; else return false; }
    var dist = {}, q = [hx, hy], h = 0, any = false; dist[hy * W + hx] = 0;
    while (h < q.length) {
      var x = q[h++], y = q[h++], d = dist[y * W + x];
      for (var yy = y - 1; yy <= y + 1; yy++) for (var xx = x - 1; xx <= x + 1; xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        var i = yy * W + xx;
        if (!e.ex[i]) { e.ex[i] = 1; any = true; }
        e.cls[i] = amClass(map, xx, yy, W, hid);
        if (d + 1 <= r && dist[i] === undefined && (xx - hx) * (xx - hx) + (yy - hy) * (yy - hy) <= rr && AM_WALK[e.cls[i]] === 1) { dist[i] = d + 1; q.push(xx, yy); }
      }
    }
    if (any) e.dirty = true;
    return any;
  }
  // Re-read what every explored cell of the live floor shows now (a chest opened, a boss beaten, a
  // passage found). Once a second, so no per-frame work proportional to the map.
  function amRefreshCls(e, wm) {
    var map = wm.mapData, W = e.w, hid = amHidden(wm), ch = false;
    for (var i = 0, n = e.w * e.h; i < n; i++) { if (!e.ex[i]) continue; var c = amClass(map, i % W, (i / W) | 0, W, hid); if (c !== e.cls[i]) { e.cls[i] = c; ch = true; } }
    if (ch) { e.dirty = true; fieldMapDrawAt = 0; amFullSig = ''; }
  }
  function amFloorTag(t) { var m = /(B?\d+F)\s*$/.exec(String(t || '')); return m ? m[1] : ''; }
  function amFlush() {
    var gs = window.__GAME_STATE__, st = gs && gs.player && gs.player.state; if (!st) return;
    amBind(st);
    var any = false;
    for (var k in amMaps) { var e = amMaps[k]; if (!e || !e.dirty) continue;
      var r = { w: e.w, h: e.h, e: amEncBits(e.ex) }; if (e.dng) { r.c = amEncCls(e.ex, e.cls); if (e.l) r.l = e.l; }
      amEnc[k] = r; e.dirty = false; any = true; }
    if (!any) return;
    var m = {}; for (var j in amEnc) m[j] = amEnc[j];
    st.qokMap = { v: 1, m: m };
  }
  // Flush right before every save. The instance methods are what every caller uses (tt.saveGame(),
  // tt.autoSave(), the save layer's own hook and autoSaveNow); whichever wrapper lands last, the
  // flush runs first. record() (boss retry, slot copies) flushes through __QOK_AUTOMAP__.flush.
  function amWrapSaves(gs) {
    ['saveGame', 'autoSave'].forEach(function (n) {
      var f = gs[n]; if (typeof f !== 'function' || f.__qokAm) return;
      var w = function () { try { amFlush(); } catch (e) {} return f.apply(this, arguments); };
      w.__qokAm = true; gs[n] = w;
    });
  }
  function amTick(wm) {
    if (AM_OFF) return;
    var gs = window.__GAME_STATE__, st = gs && gs.player && gs.player.state; if (!st) return;
    amBind(st); amWrapSaves(gs);
    var now = Date.now();
    if (wm && sceneActive('WorldMapScene') && wm.hero && wm.mapData && wm.mapData.length && !wm.__a1dEntryWaiting) {
      var kind = amKind(wm), map = wm.mapData;
      if (kind === 'open' || kind === 'dng') {
        // a map swap (dq-tiles replaces mapData inside loadMap) must settle before anything is lit
        if (map !== amGridRef) { amGridRef = map; amGridAt = now; amLastCell = ''; }
        else if (now - amGridAt >= 150) {
          var key = amKeyOf(wm, kind), W = (map[0] || []).length, H = map.length, x = wm.heroTileX | 0, y = wm.heroTileY | 0;
          var e = amGet(key, W, H, kind === 'dng'), cell = key + '|' + x + ',' + y;
          var ft = kind === 'dng' && wm.floorText && wm.floorText.active !== false ? amFloorTag(wm.floorText.text) : '';
          if (ft && ft !== e.l) { e.l = ft; e.dirty = true; }
          if (cell !== amLastCell && x >= 0 && y >= 0 && x < W && y < H) {
            amLastCell = cell;
            if (kind === 'open' ? amRevealOpen(e, x, y) : amRevealDng(e, wm, x, y)) { fieldMapDrawAt = 0; amFullSig = ''; }
          }
          if (kind === 'dng' && now - amClsAt >= 1000) { amClsAt = now; amRefreshCls(e, wm); }
        }
      }
    }
    if (now - amFlushAt >= 1000) { amFlushAt = now; amFlush(); }
  }
  // ---- drawing the dungeon schematic ----
  // cells [cx0, cx0+cw) x [cy0, cy0+ch) of e, cell (x,y) at X0 + (x - cx0) * sc
  function amSheet(ctx, e, X0, Y0, sc, cx0, cy0, cw, ch) {
    var W = e.w, H = e.h, ex = e.ex, cls = e.cls, xa = Math.max(0, Math.floor(cx0)), ya = Math.max(0, Math.floor(cy0));
    var xb = Math.min(W, Math.ceil(cx0 + cw)), yb = Math.min(H, Math.ceil(cy0 + ch)), x, y, i, c;
    var px = function (v) { return X0 + (v - cx0) * sc; }, py = function (v) { return Y0 + (v - cy0) * sc; };
    for (y = ya; y < yb; y++) { var y0 = Math.floor(py(y)), y1 = Math.floor(py(y + 1));   // whole pixels: no seams between cells
      for (x = xa; x < xb; x++) { i = y * W + x; if (!ex[i]) continue; c = cls[i]; var x0 = Math.floor(px(x));
        ctx.fillStyle = c === 2 ? AM_SHEET.wall : AM_SHEET.floor; ctx.fillRect(x0, y0, Math.floor(px(x + 1)) - x0, y1 - y0); } }
    ctx.strokeStyle = AM_SHEET.ink; ctx.lineWidth = Math.max(1, sc * .18); ctx.beginPath();
    for (y = ya; y < yb; y++) for (x = xa; x < xb; x++) { i = y * W + x; if (!ex[i] || cls[i] === 2 || !cls[i]) continue;
      if (x > 0 && cls[i - 1] === 2) { ctx.moveTo(px(x), py(y)); ctx.lineTo(px(x), py(y + 1)); }
      if (x < W - 1 && cls[i + 1] === 2) { ctx.moveTo(px(x + 1), py(y)); ctx.lineTo(px(x + 1), py(y + 1)); }
      if (y > 0 && cls[i - W] === 2) { ctx.moveTo(px(x), py(y)); ctx.lineTo(px(x + 1), py(y)); }
      if (y < H - 1 && cls[i + W] === 2) { ctx.moveTo(px(x), py(y + 1)); ctx.lineTo(px(x + 1), py(y + 1)); } }
    ctx.stroke();
    var m = Math.max(3.5, Math.min(9, sc * .9));
    for (y = ya; y < yb; y++) for (x = xa; x < xb; x++) { i = y * W + x; c = cls[i]; if (!ex[i] || c < 3) continue;
      var cx = px(x + .5), cy = py(y + .5);
      ctx.lineWidth = 1.2; ctx.strokeStyle = AM_SHEET.ink;
      if (c === 3 || c === 4) { ctx.fillStyle = c === 4 ? '#8d877b' : '#c9a961'; ctx.fillRect(cx - m * .7, cy - m * .5, m * 1.4, m); ctx.strokeRect(cx - m * .7, cy - m * .5, m * 1.4, m); }
      else if (c === 5 || c === 6) { var dn = c === 5 ? 1 : -1; ctx.fillStyle = c === 5 ? '#a8564e' : '#3d6f8f'; ctx.beginPath();
        ctx.moveTo(cx - m, cy - m * .6 * dn); ctx.lineTo(cx + m, cy - m * .6 * dn); ctx.lineTo(cx, cy + m * .8 * dn); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (c === 7) { ctx.fillStyle = '#7fb7e0'; ctx.beginPath(); ctx.moveTo(cx, cy - m); ctx.lineTo(cx + m * .6, cy); ctx.lineTo(cx, cy + m); ctx.lineTo(cx - m * .6, cy); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (c === 8) { ctx.fillStyle = '#8a2f2f'; ctx.beginPath(); ctx.arc(cx, cy, m, 0, 6.2832); ctx.fill(); ctx.stroke(); } }
  }
  function amDrawDngCorner(ctx, css, e, wm) {
    var span = AM_DG_SPAN, sc = css / span, cx0 = wm.heroTileX + .5 - span / 2, cy0 = wm.heroTileY + .5 - span / 2;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, css, css); ctx.fillStyle = AM_SHEET.bg; ctx.fillRect(0, 0, css, css);
    amSheet(ctx, e, 0, 0, sc, cx0, cy0, span, span);
    ctx.strokeStyle = 'rgba(201,169,97,.28)'; ctx.lineWidth = 1; ctx.strokeRect(.5, .5, css - 1, css - 1);
    mmHero(ctx, (wm.heroTileX + .5 - cx0) * sc, (wm.heroTileY + .5 - cy0) * sc);
  }
  // ---- the full-screen map ----
  function amEnsureFull() {
    if (amFullEl) return amFullEl;
    var d = document.createElement('div'); d.id = 'qok-amfull'; d.hidden = true;
    d.innerHTML = '<canvas id="qok-amfull-cv"></canvas><div id="qok-amfull-title"></div>' +
      '<button type="button" id="qok-amfull-x"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div id="qok-amfull-floors"></div>';
    (document.body || document.documentElement).appendChild(d);
    amFullEl = d; amFullCv = d.querySelector('#qok-amfull-cv'); amFullTitle = d.querySelector('#qok-amfull-title');
    amFullX = d.querySelector('#qok-amfull-x'); amFullFloors = d.querySelector('#qok-amfull-floors');
    // nothing under the sheet may react: every pointer, touch and click stops here (preventDefault on
    // the touch end also stops the compatibility mouse events from reaching the game canvas)
    ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'wheel'].forEach(function (t) {
      d.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); }, { passive: false });
    });
    amFullX.addEventListener('pointerup', function () { amCloseFull(true); });
    amFullX.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') amCloseFull(true); });
    amFullFloors.addEventListener('pointerup', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-key]') : null; if (!b || b.disabled) return;
      amView = b.getAttribute('data-key'); amFullSig = '';
    });
    window.addEventListener('resize', function () { amFullSig = ''; });
    return d;
  }
  // Movement is shut while the sheet is up: keys are eaten in the capture phase at window (the
  // stick's synthesised arrow keys are dispatched there too), Phaser's held keys are released on
  // open and close, and the analog stick vector dq-tiles' movers read reads zero.
  var amStickVal = null, amStickHooked = false, AM_STILL = { x: 0, y: 0, m: 0 };
  function amHookInput() {
    if (amStickHooked) return; amStickHooked = true;
    try {
      amStickVal = window.__DQ_STICK__;
      Object.defineProperty(window, '__DQ_STICK__', { configurable: true, enumerable: true,
        get: function () { return amFull ? AM_STILL : amStickVal; }, set: function (v) { amStickVal = v; } });
    } catch (e) {}
    ['keydown', 'keyup', 'keypress'].forEach(function (t) {
      window.addEventListener(t, function (e) {
        if (!amFull) return;
        if (t === 'keydown' && e.key === 'Escape') amCloseFull(true);
        if (e.target === amFullX && (e.key === 'Enter' || e.key === ' ')) return;
        e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault();
      }, true);
    });
  }
  function amReleaseKeys() {
    var wm = getScene('WorldMapScene');
    try { if (wm && wm.input && wm.input.keyboard && wm.input.keyboard.resetKeys) wm.input.keyboard.resetKeys(); } catch (e) {}
  }
  function amOpenFull(wm) {
    var k = amKind(wm); if (k !== 'open' && k !== 'dng') return;
    amHookInput(); amEnsureFull();
    amFull = true; amFullKey = amKeyOf(wm, k); amView = amFullKey; amFullSig = '';
    amReleaseKeys(); amFullEl.hidden = false; document.body.classList.add('qok-amfull-open');
    amDrawFull(wm);
  }
  // collapse: the X (and Escape) fold the map back to its icon; a forced close (menu, battle, a map
  // change) leaves the corner map where it was.
  function amCloseFull(collapse) {
    if (!amFull) return;
    amFull = false; amView = null; amFullKey = null;
    if (amFullEl) amFullEl.hidden = true;
    try { document.body.classList.remove('qok-amfull-open'); } catch (e) {}
    amReleaseKeys();
    if (collapse) {
      var wm = getScene('WorldMapScene');
      if (wm) { wm.minimapCollapsed = true; wm.lastMinimapUpdate = 0; }
      fieldMapCollapsed = true; fieldMapDrawAt = 0;
      try { updateFieldHud(); } catch (e2) {}
    }
  }
  function amMapTap(wm) {
    if (!wm) return;
    if (wm.minimapCollapsed) { wm.minimapCollapsed = false; fieldMapCollapsed = false; wm.lastMinimapUpdate = 0; fieldMapDrawAt = 0; updateFieldHud(); return; }
    amOpenFull(wm);
  }
  function amSyncFull(wm, mapShown, floorText) {
    amFloorText = floorText || '';
    if (!amFull) return;
    var k = amKind(wm);
    if (!mapShown || (k !== 'open' && k !== 'dng') || amKeyOf(wm, k) !== amFullKey) { amCloseFull(false); return; }
    amDrawFull(wm);
  }
  function amFloorsOf(mapId) {
    var pre = mapId + ':', seen = {}, out = [], k;
    for (k in amMaps) if (k.indexOf(pre) === 0) seen[k] = 1;
    for (k in amEnc) if (k.indexOf(pre) === 0) seen[k] = 1;
    for (k in seen) { var e = amPeek(k); if (!e) continue; var n = 0; for (var i = 0; i < e.ex.length && !n; i++) n = e.ex[i];
      if (n || k === amFullKey) out.push({ key: k, floor: parseInt(k.slice(pre.length), 10) || 1, tag: e.l }); }
    out.sort(function (a, b) { return a.floor - b.floor; });
    return out;
  }
  // PLACE NAMES (owner, 23 Dec 2026): every place she has seen carries its name on the full-screen world map, and the next stop a gold
  // label. Greedy: the next stop first, then towns, then caves; a name with no free room beside its pin is left out.
  var amNamesDrawn = [];
  // When a name found no room, the round is run again with that place chosen earlier (at most three rounds, the fullest one is drawn).
  function amNames(ctx, e, X, Y, sc, vw, y0, y1, hx, hy) {
    amNamesDrawn = []; if (!window.__QOK_PLACE_AT__) return;
    var next = null, list = [], pins = [[hx - 8, hy - 8, 16, 16]], i, k, round, best = null; try { next = window.__QOK_NEXT_PLACE__ && window.__QOK_NEXT_PLACE__(); } catch (err) {}
    for (i = 0; i < MM_MARKS.length; i++) {
      var mk = MM_MARKS[i], id = MM_KINDS[mk[0]] !== 'signpost' && amSeen(e, mk[1], mk[2]) ? window.__QOK_PLACE_AT__(mk[1], mk[2]) : null; if (!id) continue;
      var nm = Z('map.' + id); if (!nm || nm === 'map.' + id || nm.charAt(0) === '[') continue;
      var px = X + (mk[1] + .5) * sc, py = Y + (mk[2] + .5) * sc, town = mk[0] < 2;
      pins.push([px - 5, py - 5, 10, 10]); list.push({ id: id, t: String(nm).replace(/\s+/g, isJa() ? '' : ' '), x: px, y: py, town: town, rank: id === next ? 0 : town ? 1 : 2 });
    }
    ctx.save(); ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (round = 0; round < 3; round++) {
     list.sort(function (a, b) { return (a.rank && Math.max(.5, a.rank - (a.up || 0))) - (b.rank && Math.max(.5, b.rank - (b.up || 0))); });
     var taken = pins.slice(), seen = {}, out = [];
     for (i = 0; i < list.length; i++) {
      var L = list[i]; if (seen[L.id]) continue;                          // a cave with two mouths is named once
      var px2 = L.rank === 0 ? 12.5 : L.town ? 11.5 : 10.5; ctx.font = '700 ' + px2 + 'px "Zen Maru Gothic",system-ui,sans-serif';
      var w = Math.ceil(ctx.measureText(L.t).width) + (L.rank === 0 ? 12 : 2), h = L.rank === 0 ? 18 : 13, g = 7, cx = Math.max(4, Math.min(vw - 4 - w, L.x - w / 2));
      var at = [[L.x + g, L.y - h / 2], [L.x - g - w, L.y - h / 2], [cx, L.y + g], [cx, L.y - g - h], [L.x + 3, L.y + 5], [L.x + 3, L.y - 5 - h], [L.x - w - 3, L.y + 5], [L.x - w - 3, L.y - 5 - h], [L.x + g, L.y + 1], [L.x + g, L.y - h - 1], [L.x - g - w, L.y + 1], [L.x - g - w, L.y - h - 1], [cx, L.y + g + 5], [cx, L.y - g - h - 5]];
      for (k = 0; k < at.length; k++) {
        var B = [at[k][0], at[k][1], w, h]; if (B[0] < 4 || B[0] + w > vw - 4 || B[1] < y0 || B[1] + h > y1) continue;
        if (taken.some(function (q) { return q[0] < B[0] + B[2] + 1 && q[0] + q[2] + 1 > B[0] && q[1] < B[1] + B[3] && q[1] + q[3] > B[1]; })) continue;
        taken.push(B); seen[L.id] = 1; out.push({ id: L.id, text: L.t, next: L.rank === 0, town: L.town, font: ctx.font, box: B });
        break;
      }
     }
     if (!best || out.length > best.length) best = out;
     var left = list.filter(function (q) { return !seen[q.id]; }); if (!left.length) break;
     left.forEach(function (q) { q.up = (q.up || 0) + 1.5; });                // before the towns, after the next stop
    }
    best.forEach(function (n) {
      var B = n.box, h = B[3]; ctx.font = n.font;
      if (n.next) { ctx.fillStyle = '#c9a961'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(B[0], B[1], B[2], h, 9); else ctx.rect(B[0], B[1], B[2], h); ctx.fill(); ctx.fillStyle = '#15161c'; ctx.fillText(n.text, B[0] + 6, B[1] + h / 2 + .5); }
      else { ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(10,11,15,.88)'; ctx.strokeText(n.text, B[0] + 1, B[1] + h / 2); ctx.fillStyle = n.town ? '#f4ead0' : '#d9d5ca'; ctx.fillText(n.text, B[0] + 1, B[1] + h / 2); }
    });
    amNamesDrawn = best;
    ctx.restore();
  }
  function amDrawFull(wm) {
    if (!amFullEl || !amFull) return;
    var k = amKind(wm), dng = k === 'dng', view = amView || amFullKey, e = dng ? amPeek(view) : amEntryFor(wm);
    var vw = Math.max(1, window.innerWidth || 390), vh = Math.max(1, window.innerHeight || 844), dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    var mapReady = dng || wm.currentMapId !== 'overworld' || mmImgState === 2 || mmImgState === 3;
    var sig = [view, vw, vh, dpr, isJa(), kanji(), amFloorText, mapReady ? 1 : 0, dng ? '' : wm.heroTileX + ',' + wm.heroTileY].join('|');
    if (sig === amFullSig) return; amFullSig = sig;
    // title + floors
    var title = T3('World map', 'せかいちず', '世界地図');
    // a portal land is titled with its own name (the bundle's map.<id> string, which Z() gives in the
    // player's English, kana or kanji); the overworld, or a land without a name, keeps "World map"
    if (!dng && wm.currentMapId !== 'overworld') { var lk = 'map.' + wm.currentMapId, ln = Z(lk); if (ln && ln !== lk && ln.charAt(0) !== '[') title = ln; }
    var floors = dng ? amFloorsOf(wm.currentMapId) : [];
    if (dng) {
      title = amFloorText || title;
      if (view !== amFullKey && e && e.l) { var cur = amFloorTag(amFloorText); title = cur ? amFloorText.replace(new RegExp(cur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$'), e.l) : amFloorText + ' ' + e.l; }
    }
    amFullTitle.textContent = title;
    amFullX.setAttribute('aria-label', T3('Close map', 'ちずを とじる', '地図を 閉じる'));
    var fh = '';
    if (floors.length > 1) for (var f = 0; f < floors.length; f++) { var F = floors[f];
      fh += '<button type="button" data-key="' + F.key + '"' + (F.key === view ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + (F.tag || (F.floor + 'F')) + '</button>'; }
    amFullFloors.innerHTML = fh; amFullFloors.style.display = fh ? 'flex' : 'none';
    // canvas
    var cv = amFullCv, top = 64, bot = fh ? 76 : 20, aw = vw - 20, ah = Math.max(40, vh - top - bot);
    if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); }
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, vw, vh);
    if (!e) return;
    var W = e.w, H = e.h, sc = Math.min(aw / W, ah / H), X = Math.round((vw - W * sc) / 2), Y = Math.round(top + (ah - H * sc) / 2);
    if (dng) {
      ctx.fillStyle = AM_SHEET.frame; ctx.fillRect(X - 6, Y - 6, W * sc + 12, H * sc + 12);
      ctx.fillStyle = AM_SHEET.bg; ctx.fillRect(X, Y, W * sc, H * sc);
      amSheet(ctx, e, X, Y, sc, 0, 0, W, H);
      if (view === amFullKey) mmHero(ctx, X + (wm.heroTileX + .5) * sc, Y + (wm.heroTileY + .5) * sc);
      return;
    }
    ctx.fillStyle = '#0b0d12'; ctx.fillRect(X, Y, W * sc, H * sc);
    var baked = wm.currentMapId === 'overworld' && W === MM_W && H === MM_H ? mmImage() : null;
    var isleIm = view === amFullKey && window.__QOK_ISLES__ ? window.__QOK_ISLES__.mini(wm.currentMapId) : null;   // PAINTED ISLE: its own map picture
    if (baked) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(baked, X, Y, W * sc, H * sc); }
    else if (isleIm) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(isleIm, X, Y, W * sc, H * sc); }
    else if (wm.currentMapId !== 'overworld' || mmImgState === 3) {
      var map = wm.mapData;
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { if (!e.ex[y * W + x]) continue; var t = map[y] && map[y][x] != null ? map[y][x] : 2; ctx.fillStyle = MM_LATTICE[t] || '#111111';
        var lx = Math.floor(X + x * sc), ly = Math.floor(Y + y * sc); ctx.fillRect(lx, ly, Math.floor(X + (x + 1) * sc) - lx, Math.floor(Y + (y + 1) * sc) - ly); }
    }
    amFogBlit(ctx, e, 0, 0, W, H, X, Y, W * sc, H * sc);
    if (isleIm) amIslePins(ctx, wm.mapData, e, 0, 0, W, H, X, Y, sc);
    if (baked) for (var o = 0; o < MM_ORDER.length; o++) {
      var kind = MM_ORDER[o], p = MM_PIN[kind], ki = MM_KINDS.indexOf(kind);
      for (var mI = 0; mI < MM_MARKS.length; mI++) { var mk = MM_MARKS[mI]; if (mk[0] !== ki || !amSeen(e, mk[1], mk[2])) continue; mmPin(ctx, p, X + (mk[1] + .5) * sc, Y + (mk[2] + .5) * sc); }
    }
    ctx.strokeStyle = 'rgba(201,169,97,.35)'; ctx.lineWidth = 1; ctx.strokeRect(X - .5, Y - .5, W * sc + 1, H * sc + 1);
    mmHero(ctx, X + (wm.heroTileX + .5) * sc, Y + (wm.heroTileY + .5) * sc);
    if (baked) { var hX = X + (wm.heroTileX + .5) * sc, hY = Y + (wm.heroTileY + .5) * sc;
      amPinsOverHero(ctx, e, X, Y, sc, 0, 0, hX, hY); amNames(ctx, e, X, Y, sc, vw, top - 6, Y + H * sc + 14, hX, hY); }
  }
  // Verification surface (scripts/auto/checks/automap.cjs) and the save layer's flush hook.
  window.__QOK_AUTOMAP__ = {
    names: function () { return amNamesDrawn; },
    off: function () { return AM_OFF; },
    flush: function () { if (!AM_OFF) amFlush(); },
    mode: function () { var wm = getScene('WorldMapScene'); return amFull ? 'full' : (wm && wm.minimapCollapsed ? 'icon' : 'corner'); },
    kind: function () { return amKind(getScene('WorldMapScene')); },
    key: function () { var wm = getScene('WorldMapScene'), k = amKind(wm); return (k === 'open' || k === 'dng') ? amKeyOf(wm, k) : null; },
    keys: function () { var o = {}, k; for (k in amEnc) o[k] = 1; for (k in amMaps) o[k] = 1; return Object.keys(o); },
    // explored cell indices (y * w + x) of key, and for a dungeon what each showed
    cells: function (key) { var e = amPeek(key); if (!e) return null; var a = [], c = []; for (var i = 0; i < e.ex.length; i++) if (e.ex[i]) { a.push(i); if (e.cls) c.push(e.cls[i]); } return { w: e.w, h: e.h, cells: a, cls: e.cls ? c : null, tag: e.l }; },
    floors: function () { if (!amFullFloors) return []; return Array.prototype.map.call(amFullFloors.querySelectorAll('button'), function (b) { return { key: b.getAttribute('data-key'), text: b.textContent, on: b.classList.contains('on') }; }); }
  };
  function updateFieldHud() {
    var d = ensureFieldHud(), wm = getScene('WorldMapScene');
    try { amTick(wm); } catch (eAm) {}   // AUTOMAP: reveal + flush, whether or not this touch HUD is showing
    patchFieldScene(wm);
    if (questCompletion && !questCompletion.hidden && (!wm || !sceneActive('WorldMapScene') || pstate() !== questCompletionState)) dismissQuestCompletion();
    var touchHud = !!((window.matchMedia && window.matchMedia('(pointer:coarse), (hover:none)').matches) || (window.Capacitor && (!window.Capacitor.isNativePlatform || window.Capacitor.isNativePlatform())));
    var active = !!(touchHud && wm && sceneActive('WorldMapScene') && !sceneActive('MenuScene') && !sceneActive('ShopScene') && !sceneActive('BattleScene') && !sceneActive('GameOverScene'));
    d.classList.toggle('active', active); if (!active) { amCloseFull(false); try { document.body.classList.remove('qok-dialogue'); } catch (e) {} return; }
    hideNativeFieldHud(wm);
    try { if (wm.compassContainer && wm.compassContainer.setPosition) wm.compassContainer.setPosition(-9999, -9999); } catch (ec) {}
    var p = player(), st = pstate();
    if (p && st) {
      var max = Math.max(1, p.totalMaxHp || st.maxHp || 1), ratio = Math.max(0, Math.min(1, st.hp / max));
      // "Lv 50", as the menu top bar and the save slots write it (UE-21, day 4: the chip said "Lv50").
      fieldHpText.textContent = Z('menu.level') + (d4On() ? ' ' : '') + st.level + '  ' + Z('menu.hp') + ' ' + st.hp + '/' + max;
      fieldHpFill.style.width = Math.round(ratio * 100) + '%'; fieldHpFill.className = ratio <= .2 ? 'danger' : (ratio <= .5 ? 'warn' : '');
    }
    // MINIMAP AND COMPASS ARE OVERWORLD-ONLY. Owner 2026-08-07: "there should be no compass or
    // minimap in dungeons or towns".
    //
    // `cullingEnabled` is the SCENE'S OWN already-computed `type === "overworld" || type ===
    // "portal-overworld"` (it decides whether tiles are culled to the camera), set in loadMap and
    // initialised false in the constructor. Reading it keeps one definition of "open-air map"
    // instead of a second list here that could drift from the bundle's. The four portal lands
    // count AS overworld: they are 40x40 open realms you traverse and enter dungeons from, and the
    // engine already groups them with the overworld for passability, culling, tile interaction and
    // chest rules. The compass is separately off there because the bundle only sets compassEnabled
    // for `type === "overworld"` -- its quest target is in true-overworld tiles and means nothing
    // in a portal land -- and that stays exactly as it was.
    //
    // WHAT THIS REPLACES, AND WHY IT WAS A RESIDUE BUG. The old test also accepted `wm.minimapGfx
    // || wm.minimapPlayerDot || wm._minimapBtn`. The bundle's renderMinimap() destroys all three
    // when the map is not open-air -- but patchFieldScene() above wraps renderMinimap to return
    // early whenever this DOM HUD is active, so that cleanup NEVER RUNS. The objects survive from
    // the overworld into the next dungeon and kept the map switched on there. The map type cannot
    // go stale that way.
    var hasMap = !!wm.cullingEnabled;
    // AUTOMAP (brief A1, 2026-12-03): with the self-filling map on, dungeons get the corner map too
    // (this deliberately overrides the 2026-08-07 rule above; the floor label stays, the map sits
    // under it). amKind() also says 'dng' for an authored dungeon entered from a portal isle, whose
    // scene still carries the isle's cullingEnabled. Towns stay mapless. Off switch: exactly as before.
    var amK = AM_OFF ? null : amKind(wm), amDng = amK === 'dng';
    if (!AM_OFF) hasMap = amK === 'open' || amDng;
    // floorText exists only for `type === "dungeon" || type === "town"` (the bundle builds it in
    // updateHUD as the map name plus `B2F` where there are floors), so this is the label that
    // takes the map's place rather than an empty gap: #qfh-floor and #qfh-map are both absolutely
    // positioned into the same slot under the HP panel (ui-overhaul.css:435-436).
    var floorText = (!hasMap || amDng) && wm.floorText && wm.floorText.active !== false && wm.floorText.text ? String(wm.floorText.text) : '';
    fieldFloor.textContent = floorText; fieldFloor.style.display = floorText ? 'block' : 'none';
    fieldMap.style.display = hasMap ? 'block' : 'none';
    var floorH = floorText ? Math.max(34, Math.ceil(fieldFloor.getBoundingClientRect().height)) + 6 : 0;
    fieldMap.style.top = amDng && floorH ? 'calc(env(safe-area-inset-top,0px) + ' + (53 + floorH) + 'px)' : '';
    if (hasMap) {
      fieldMapCollapsed = !!wm.minimapCollapsed; fieldMap.classList.toggle('collapsed', fieldMapCollapsed); fieldMapIcon.style.display = fieldMapCollapsed ? 'block' : 'none';
      if (!fieldMapCollapsed) drawFieldMap(wm);
    }
    if (!AM_OFF) amSyncFull(wm, hasMap && !fieldMapCollapsed, floorText);
    var questTop = hasMap ? (fieldMapCollapsed ? (d4On() ? 110 : 100) : 216) : 53;   // 110 = the folded map icon is 50 px now (a 48 px button in its frame, UE-06)
    if (floorText) questTop += floorH;   // the floor label (and, with AUTOMAP, the dungeon map pushed down under it)
    fieldQuest.style.setProperty('--qfh-quest-top', 'calc(env(safe-area-inset-top,0px) + ' + questTop + 'px)');
    fieldQuestToggle.querySelector('span').textContent = Z('quest.tracker.title'); renderFieldQuests(wm);
    var compassOn = !!wm.compassEnabled;
    fieldCompass.style.display = compassOn ? 'block' : 'none';
    if (compassOn) {
      // UJ-10 (day 4): in Japanese the dial carries one word, north, in the player's script, where
      // it carried the Latin N, E, S, W (the elder tells the child the needle "points north").
      // Text track (REPORT-T2): kanji mode names all four (北 南 東 西, the three others dim as S, E, W
      // were); kana mode names north alone, as the elder does: みなみ and ひがし do not fit the dial.
      var dial = isJa() ? (kanji() ? '北南東西' : 'きた') : 'NSEW';
      if (fieldCompass.__qokDial !== dial) {
        fieldCompass.__qokDial = dial;
        fieldCompass.classList.toggle('ja', dial !== 'NSEW'); fieldCompass.classList.toggle('kana', dial === 'きた');
        var dialText = fieldCompass.querySelectorAll('text.qfc-c'), dialSet = dial === 'きた' ? ['きた', '', '', ''] : dial.split('');
        for (var di = 0; di < dialText.length && di < 4; di++) dialText[di].textContent = dialSet[di];   // markup order: N S E W
      }
      var target = null; try { target = wm.getCompassTarget && wm.getCompassTarget(); } catch (e2) {}
      if (target) { setCompassBearing(Math.atan2(target.oy - wm.heroTileY, target.ox - wm.heroTileX) * 180 / Math.PI + 90); }
      else fieldCompassArrow.style.display = 'none';
    }
    var showing = !!wm.showingMessage; fieldDialog.style.display = showing ? 'flex' : 'none';
    if (showing) {
      // A DESTROYED Phaser text still answers `.text`, and that is how the healer ended up
      // narrating a signpost. WorldMapScene.showMessage() only CREATES `messageSpeaker` when it is
      // given a speaker, and hideMessage() destroys it without clearing the reference -- so after
      // any NPC has spoken, every later speaker-less message (a quest gate, a signpost, a blocked
      // path) still found the last NPC's name hanging off a dead object and printed it.
      // OWNER, build 68: "the message is implying the healer is speaking (previous npc that the
      // player talked to?)". `.scene` is the liveness test this file already uses elsewhere for
      // exactly this -- it is undefined once destroy() has run.
      var sp = wm.messageSpeaker;
      var speaker = (sp && sp.scene && sp.text) ? String(sp.text) : '';
      fieldDialogSpeaker.textContent = speaker; fieldDialogSpeaker.style.display = speaker ? 'block' : 'none';
      fieldDialogText.textContent = wm.messageText && wm.messageText.text ? String(wm.messageText.text) : '';
    }
    try { document.body.classList.toggle('qok-dialogue', showing); } catch (e3) {}
  }

  // ============================================================
  //  MAIN LOOP
  // ============================================================
  // ---- field/dungeon bottom tabs (replace the floating menu button): open the menu to the tapped tab ----
  var pendingFieldOpen = null;
  var pendingTab = null, _fieldNavEl = null, _fieldNavSig = '';
  function fireEsc() {
    ['keydown', 'keyup'].forEach(function (type) {
      var ev = new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      try { Object.defineProperty(ev, 'keyCode', { get: function () { return 27; } }); Object.defineProperty(ev, 'which', { get: function () { return 27; } }); } catch (e) {}
      window.dispatchEvent(ev);
    });
  }
  // Escape is ignored by the shipped world while its last movement tween finishes.
  // Keep this visible tab request briefly, tied to this exact field visit, and send
  // only once when the original handler can accept it. Never replay Escape into a menu.
  function cancelFieldOpen() { pendingFieldOpen = null; pendingTab = null; }
  function flushFieldOpen() {
    var req = pendingFieldOpen;
    if (!req) return;
    if (sceneActive('MenuScene')) { pendingFieldOpen = null; return; }
    var wm = getScene('WorldMapScene');
    if (Date.now() >= req.expires || !wm || wm !== req.world ||
        wm.currentMapId !== req.map || wm.currentFloor !== req.floor ||
        !sceneActive('WorldMapScene') || sceneActive('ShopScene') ||
        sceneActive('BattleScene') || sceneActive('TitleScene') || sceneActive('GameOverScene') ||
        wm.showingMessage || wm.questOverlayOpen || wm.midCrystalOverlayOpen ||
        wm.warpOverlayOpen || wm.healerOverlayOpen || wm.itemOverlayOpen) {
      cancelFieldOpen(); return;
    }
    var keyboard = wm.input && wm.input.keyboard;
    if (req.sent || wm.isMoving || !keyboard || keyboard.enabled === false ||
        (keyboard.manager && keyboard.manager.enabled === false)) return;
    req.sent = true;
    fireEsc();
  }
  function requestFieldTab(index) {
    if (index < 0 || index > 3 || index !== Math.floor(index)) return;
    pendingTab = index;
    if (sceneActive('MenuScene')) { pendingFieldOpen = null; return; }
    var wm = getScene('WorldMapScene');
    // Repeated taps update the requested tab without queuing another Escape.
    if (!pendingFieldOpen) pendingFieldOpen = {
      world: wm, map: wm && wm.currentMapId, floor: wm && wm.currentFloor,
      expires: Date.now() + 1500, sent: false
    };
    flushFieldOpen();
  }
  function syncFieldNav() {
    var el = _fieldNavEl || (_fieldNavEl = document.getElementById('fieldTabs'));
    if (!el) return;
    // The dot has to be part of the signature or the bar would never redraw to show it: this
    // function is a no-op whenever the signature matches, and locale alone almost never changes.
    var newEq = hasEquipUpgrade();
    // The LABELS are the signature, not locale/kanji flags: the bar is first drawn on the title,
    // before the save's kanji mode reaches the bundle, and a flag-keyed signature then froze it in
    // kana for the whole session (census m7: 道具/装備/設定 vs どうぐ/そうび/せってい between shots).
    var sig = 'fn|' + Z(TAB_KEY.status) + '|' + Z(TAB_KEY.items) + '|' + Z(TAB_KEY.equip) + '|' + Z(TAB_KEY.settings) + '|' + (newEq ? 'new' : '-');
    if (sig !== _fieldNavSig) {
      _fieldNavSig = sig;
      var tabs = ['status', 'items', 'equip', 'settings'], h = '';
      for (var i = 0; i < 4; i++) {
        var t = tabs[i];
        var dot = (t === 'equip' && newEq) ? '<i class="newdot"></i>' : '';
        h += '<button class="ft" data-fi="' + i + '">' + tabIcon(i) + '<span>' + esc(Z(TAB_KEY[t])) + '</span>' + dot + '</button>';
      }
      el.innerHTML = h;
    }
    if (!el.__bound) {
      el.__bound = true;
      el.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-fi]') : null;
        if (!b) return;
        requestFieldTab(parseInt(b.getAttribute('data-fi'), 10));
      });
    }
  }

  // Measure the REAL safe-area insets with fixed probes (env() reads correctly on a
  // position:fixed probe but resolves unreliably on the toggled #qok-ui overlay in
  // WKWebView) and apply them to #qok-ui as explicit px padding so every overlay
  // (battle/menu/shop/title) clears the Dynamic Island / status bar.
  var _saSig = '', _saProbeL = null, _saProbeR = null, _saDirty = false;
  function measureSafeArea() {
    if (!root) return;
    // Reading offsetHeight forces a synchronous reflow; doing it every 50ms made the whole
    // overlay janky. Measure during the first ~1s (to let env() settle) and thereafter only
    // when a resize/rotation marks it dirty.
    if (__ticks > 20 && !_saDirty) return;
    if (!_saProbeL) {
      // TOP probe: definite 1px width so offsetHeight reliably reports env(top)
      _saProbeL = document.createElement('div');
      _saProbeL.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;';
      // LEFT probe: definite 1px height, width=env(left); RIGHT probe likewise
      _saProbeR = document.createElement('div');
      _saProbeR.style.cssText = 'position:fixed;top:0;left:0;height:1px;width:env(safe-area-inset-left,0px);visibility:hidden;pointer-events:none;';
      _saProbeL._rr = document.createElement('div');
      _saProbeL._rr.style.cssText = 'position:fixed;top:0;right:0;height:1px;width:env(safe-area-inset-right,0px);visibility:hidden;pointer-events:none;';
      // BOTTOM probe: the town overlay runs in a same-origin IFRAME, where env(safe-area-inset-*)
      // is not the root scroller's and reads 0. The town pad has to clear the home indicator AND
      // the field tab bar, so the measured value is published below and the adapter forwards it in.
      _saProbeL._bb = document.createElement('div');
      _saProbeL._bb.style.cssText = 'position:fixed;bottom:0;left:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none;';
      document.body.appendChild(_saProbeL); document.body.appendChild(_saProbeR);
      document.body.appendChild(_saProbeL._rr); document.body.appendChild(_saProbeL._bb);
    }
    var t = _saProbeL.offsetHeight, l = _saProbeR.offsetWidth, r = _saProbeL._rr.offsetWidth;
    var bt = _saProbeL._bb.offsetHeight;
    var sig = t + '|' + l + '|' + r + '|' + bt;
    if (sig !== _saSig) {
      _saSig = sig;
      root.style.paddingTop = t + 'px';
      root.style.paddingLeft = l + 'px';
      root.style.paddingRight = r + 'px';
      // Seam: read by act1-hifi/adapter.js, which cannot measure this for the town iframe itself.
      window.__QOK_SAFE__ = { top: t, left: l, right: r, bottom: bt };
    }
    if (__ticks > 20) _saDirty = false;
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', function () { _saDirty = true; });
    window.addEventListener('orientationchange', function () { _saDirty = true; });
  }

  // ============================================================
  //  GAME OVER (GameOverScene) — Storybook overlay
  // ============================================================
  /* A GENTLE DEFEAT (day 4, design review UE-07; owner rule P14 "defeat is gentle"). The head of
     this screen was a skull and crossbones over a dull red title, on a screen whose buttons already
     say that nothing much is lost. It is now the hero, breathing, with a small heart, in a warm
     glow, and the title in warm cream. No new art: the hero is the live sprite every menu uses and
     the heart is drawn here. Buttons, their order and their words are untouched.
     localStorage['qok-defeat-gentle']='0' restores the skull, the red and the 12.5 px notes. */
  function defeatGentle() { try { return localStorage.getItem('qok-defeat-gentle') !== '0'; } catch (e) { return true; } }
  function defeatHead() {
    var title = '<div class="go-title">' + esc(Z('gameover.title')) + '</div>';
    if (!defeatGentle()) return '<div class="go-head"><div class="go-skull">☠</div>' + title + '</div>';
    var st = pstate() || {};
    return '<div class="go-head"><div class="go-rest">' + heroImg(92, st.heroColor) +
      '<svg class="go-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2a4.1 4.1 0 017.5-2.3 4.1 4.1 0 017.5 2.3c0 5.6-7.5 10.2-7.5 10.2z" fill="#f08a80" stroke="#fff3e6" stroke-width="1.4" stroke-linejoin="round"/></svg>' +
      '</div>' + title + '</div>';
  }
  function defeatHeadSig() { var st = pstate() || {}; return (defeatGentle() ? 'g' : 's') + (getHeroSrc(st.heroColor) ? 1 : 0); }
  function renderGameOver() {
    var go = getScene('GameOverScene'); if (!go) return;
    var SV = window.__QOK_SAVES__;
    if (SV) return renderDefeat(go, SV);
    var OPTS = [
      { a: 'retry', k: 'gameover.retry', cls: 'btn-gold' },
      { a: 'restart_save', k: 'gameover.restart_save', cls: 'btn-slate' },
      { a: 'title', k: 'gameover.title_screen', cls: 'btn-slate' }
    ];
    // the scene disables "restart from save point" when there's no save
    var saveDisabled = !!(go.menuTexts && go.menuTexts[1] && go.menuTexts[1].getData && go.menuTexts[1].getData('disabled'));
    var h = '<div class="go-screen' + (defeatGentle() ? ' gentle' : '') + '">' + defeatHead() + '<div class="go-actions">';
    for (var i = 0; i < OPTS.length; i++) {
      var dis = (OPTS[i].a === 'restart_save' && saveDisabled);
      h += '<button class="btn ' + OPTS[i].cls + (dis ? ' go-dis' : '') + '"' +
        (dis ? '' : ' data-act="gameOverOpt" data-i="' + i + '"') +
        ' style="width:100%;font-size:18px;">' + esc(Z(OPTS[i].k)) + '</button>';
    }
    h += '</div></div>';
    var sig = 'gameover|' + saveDisabled + '|' + locale() + '|' + defeatHeadSig();
    activate('gameover', false);
    paint(h, sig);
  }

  /* ENDING (VictoryScene). The bundle draws it as 8-9 px canvas text with the hero sprite on top
     of "Thank you for playing!" (round 1 census, M2). Owner on the first mockup: "better but the
     screen is way too cluttered" -- so this is deliberately sparse: title, hero, one line, one
     small results line, two buttons. The scene's own confirmChoice() still does the work. */
  /* CLOSING STORY AND CREDITS (owner 2026-12-22). VictoryScene opens on six short pages, then the credits, then the
     result card below with New Game+ and Title Screen. Only a layer over the scene: the clear is recorded before page 1
     (renderVictory), the scene's own music keeps playing, and nothing here touches the save. A tap anywhere (or Enter)
     turns the page, Skip goes straight to the result card. Every picture is one the game already ships: the towns'
     painted plates, battle backdrops, townspeople sheets and the crystal icons. Off: localStorage qok-ending-story=0.
     A page: plate (picture), wide (a town plate, much larger than the screen) or not (a backdrop), focus [x, y] in % of
     the picture, cast [[sheet | 'hero' | 'crystal', x, y]] with the feet at x, y in % of the picture. */
  var ending = null, END_MIN_MS = 450, END_PAGES = 6;   // pages before the credits
  var END_TOWN = 'act1-hifi/town/', END_BG = 'assets/backgrounds/bg-';
  function endPages() {
    var n = (pstate() || {}).name || T3('hero', 'ゆうしゃ', '勇者'), elder = Z('npc.elder.name');
    return [
      { plate: END_BG + 'boss_demon_king.webp', focus: [50, 50], cast: [['crystal', 50, 48], ['hero', 50, 63]],
        text: T3('The five shards become one. The Crystal of Math Knowledge shines again!',
          '5つの かけらが ひとつに なった。さんすうのクリスタルが また かがやきだした！',
          '5つの かけらが 一つに なった。算数のクリスタルが また 輝きだした！') },
      { plate: END_TOWN + 'millbrook-screen.png', wide: 1, focus: [50, 42], cast: [['millbrook-sage', 47, 41], ['millbrook-miller', 53.5, 39.5], ['millbrook-herbalist', 56, 45]],
        text: T3('Words and numbers come back to every book. Everyone can learn again!',
          'まっしろだった ほんに もじと すうじが もどった。みんな また まなべるように なった！',
          '真っ白だった 本に 文字と 数字が 戻った。みんな また 学べるように なった！') },
      { plate: END_BG + 'grass_plains.webp', focus: [50, 52], cast: [['millbrook-sage', 40, 55], ['ironkeep-gordo', 50, 53.5], ['portSapphire-drake', 60, 55], ['greenhollow-kiki', 40, 65], ['hero', 50, 66.5], ['oasisHaven-luna', 60, 65]],
        text: T3('Everyone you helped is here to cheer. "Thank you, ' + n + '!"',
          'たすけた みんなが あつまって てを ふっている。「ありがとう、' + n + '！」',
          '助けた みんなが 集まって 手を 振っている。「ありがとう、' + n + '！」') },
      { plate: END_TOWN + 'greenhollow-screen.png', wide: 1, focus: [50, 62], cast: [['hero', 50, 65]],
        text: T3('Your long journey is over. Welcome home to Greenhollow!',
          'ながい たびが おわった。グリーンホロウむらに かえってきた！',
          '長い 旅が 終わった。グリーンホロウ村に 帰ってきた！') },
      { plate: END_TOWN + 'greenhollow-screen.png', wide: 1, focus: [49.5, 36], cast: [['greenhollow-elder', 49.5, 33.5], ['greenhollow-villager1', 43.5, 35], ['greenhollow-kiki', 55.5, 35], ['hero', 49.5, 39.5]], who: elder,
        text: T3('You did it, ' + n + '! Your grandmother would be so proud of you.',
          'よく やったのう、' + n + '！おばあさんも きっと ほこりに おもっておるぞ。',
          'よく やったのう、' + n + '！おばあさんも きっと 誇りに 思っておるぞ。') },
      { plate: END_TOWN + 'greenhollow-screen.png', wide: 1, focus: [49.5, 36], cast: [['greenhollow-elder', 49.5, 33.5], ['greenhollow-villager1', 43.5, 35], ['greenhollow-kiki', 55.5, 35], ['hero', 49.5, 39.5]], who: elder,
        text: T3('You never stopped learning. That is how you saved the world!',
          'おまえは まなぶことを やめなかった。だから せかいを すくえたのじゃ！',
          'お前は 学ぶことを やめなかった。だから 世界を 救えたのじゃ！') }
    ];
  }
  // Notices the licences ask for: the game bundle's own parts, the iOS shell and the font. Names as their licence files give them.
  var END_MADE = [['Phaser', '© Richard Davey, Phaser Studio Inc.', 'MIT'], ['Tone.js', '© Yotam Mann', 'MIT'], ['Capacitor', '© Drifty Co.', 'MIT'], ['Zen Maru Gothic', '© The Zen Maru Gothic Project Authors', 'OFL 1.1']];
  var END_MIT = ['Phaser: Copyright (c) 2024 Richard Davey, Phaser Studio Inc.', 'Tone.js: Copyright (c) 2014-2020 Yotam Mann', 'Capacitor: Copyright (c) 2017-present Drifty Co.',
    'standardized-audio-context, automation-events: Copyright (c) Christoph Guttandin', 'eventemitter3: Copyright (c) 2014 Arnout Kazemier', 'matter-js: Copyright (c) Liam Brummitt and contributors', 'rbush: Copyright (c) 2016 Vladimir Agafonkin'];
  var END_MIT_TEXT = ['Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
    'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.'];
  var END_ISC = ['earcut: Copyright (c) Mapbox', 'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.',
    'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.'];
  function endOfl() {   // the font's licence ships beside the font: shown from that file
    if (ending.ofl !== undefined) return ending.ofl;
    ending.ofl = '';
    var e = ending, x = new XMLHttpRequest();
    x.onload = function () { if ((x.status === 200 || x.status === 0) && /SIL OPEN FONT LICENSE/i.test(x.responseText || '')) { e.ofl = x.responseText; lastSig = null; } };
    try { x.open('GET', 'fonts/OFL.txt', true); x.send(); } catch (er) {}
    return '';
  }
  function endLive(vs) {
    if (!btOn('qok-ending-story')) return false;
    var at = vs.sys.settings.startTime;
    if (!ending || ending.scene !== vs || ending.started !== at) ending = { scene: vs, started: at, page: 0, t: Date.now(), done: false, lic: false, imgs: {} };
    return !ending.done;
  }
  function endLoad(src) {   // held so the next page's picture is decoded before it is shown
    if (!src || ending.imgs[src]) return;
    var im = new Image(); im.src = src; ending.imgs[src] = im;
  }
  function endCast(c, color) {
    var st = 'left:' + c[1] + '%;top:' + c[2] + '%;';
    if (c[0] === 'hero') return '<div class="end-who" style="' + st + '">' + heroImg(64, color) + '</div>';
    if (c[0] === 'crystal') {
      var sh = ''; for (var i = 0; i < 5; i++) sh += '<i style="--a:' + (i * 72) + 'deg;"><img src="assets/item-icons/shadowCrystal.webp" alt=""></i>';
      return '<div class="end-crystal" style="' + st + '">' + sh + '<img class="big" src="assets/item-icons/crystalOfKnowledge.webp" alt=""></div>';
    }
    return '<div class="end-who" style="' + st + '"><span class="end-npc" style="background-image:url(' + END_TOWN + 'npc/' + c[0] + '-4x3-64.png);"></span></div>';
  }
  function renderEnding() {
    var pages = endPages(), i = ending.page, color = (pstate() || {}).heroColor || 'gray', h, sig = 'ending|' + locale() + '|' + kanji() + '|' + i;
    if (i < pages.length) {
      var p = pages[i], cast = '', dots = '', k;
      endLoad(p.plate); if (pages[i + 1]) endLoad(pages[i + 1].plate);
      for (k = 0; k < p.cast.length; k++) cast += endCast(p.cast[k], color);
      for (k = 0; k < pages.length; k++) dots += '<i' + (k === i ? ' class="on"' : '') + '></i>';
      h = '<div class="end" data-act="endNext"><div class="end-view' + (p.wide ? ' wide' : '') + '">' +
          '<div class="end-plate" style="--fx:' + p.focus[0] + '%;--fy:' + p.focus[1] + '%;background-image:url(' + p.plate + ');">' + cast + '</div></div>' +
        '<button class="btn btn-slate end-skip" data-act="endSkip">' + esc(T3('Skip', 'とばす', 'とばす')) + '</button>' +
        '<div class="end-box">' + (p.who ? '<div class="end-name">' + esc(p.who) + '</div>' : '') +
          '<div class="end-text">' + esc(p.text) + '</div><div class="end-foot"><span class="end-dots">' + dots + '</span><b class="end-more">▼</b></div></div></div>';
      sig += '|' + (pstate() || {}).name + '|' + (getHeroSrc(color) ? 1 : 0);
    } else if (ending.lic) {
      var ofl = endOfl();
      h = '<div class="end lic"><div class="end-licbody" data-nofuri>' +
        '<h3>MIT License</h3>' + END_MIT.map(function (x) { return '<p class="c">' + esc(x) + '</p>'; }).join('') + END_MIT_TEXT.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') +
        '<h3>ISC License</h3>' + END_ISC.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') +
        '<h3>Zen Maru Gothic</h3>' + (ofl ? '<p class="pre">' + esc(ofl) + '</p>' : '<p>Copyright 2021 The Zen Maru Gothic Project Authors (https://github.com/googlefonts/zen-marugothic). SIL Open Font License, Version 1.1.</p>') +
        '</div><div class="end-acts"><button class="btn btn-gold" data-act="endLicBack">' + esc(T3('Back', 'もどる', '戻る')) + '</button></div></div>';
      sig += '|lic|' + (ofl ? 1 : 0);
    } else {
      h = '<div class="end cred"><div class="end-credbody"><div class="title-kicker">' + esc(T3('The End', 'おしまい', 'おしまい')) + '</div>' +
        '<div class="title-name">' + esc(Z('title.gameName')) + '</div>' +
        '<div class="end-by">' + esc(T3('A ChalkMap game', 'ChalkMapの ゲーム', 'ChalkMapの ゲーム')) + '</div>' +
        '<div class="end-hero">' + heroImg(96, color) + '</div>' +
        '<div class="end-thanks">' + esc(Z('victory.thanks')) + '</div>' +
        '<div class="end-made"><h3>' + esc(T3('Made with', 'つかっている もの', '使っている もの')) + '</h3>' +
          END_MADE.map(function (m) { return '<p><b>' + esc(m[0]) + '</b> <span>' + esc(m[1]) + '</span> <em>' + esc(m[2]) + '</em></p>'; }).join('') + '</div></div>' +
        '<div class="end-acts"><button class="btn btn-gold" data-act="endNext">' + esc(T3('Next', 'つぎへ', '次へ')) + '</button>' +
          '<button class="btn btn-slate" data-act="endLic">' + esc(T3('Licenses', 'ライセンス', 'ライセンス')) + '</button></div></div>';
      sig += '|cred|' + (getHeroSrc(color) ? 1 : 0);
    }
    activate('victory', false);
    paint(h, sig);
  }
  function routeEnding(act) {
    var now = Date.now();
    if (act === 'endSkip') { ending.done = true; ending.imgs = {}; }
    else if (act === 'endLic' || act === 'endLicBack') { ending.lic = act === 'endLic'; }
    else if (act === 'endNext') {
      if (now - ending.t < END_MIN_MS) return;   // the tap that ended the battle, or a double tap, never turns two pages
      if (ending.page >= END_PAGES) { ending.done = true; ending.imgs = {}; } else ending.page++;
    } else return;
    ending.t = now;
  }
  function endKeyGuard(e) {
    if (curScreen !== 'victory' || !ending || ending.done || !sceneActive('VictoryScene')) return;
    var k = e.key;
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (k === 'Escape') routeEnding(ending.lic ? 'endLicBack' : 'endSkip');
    else if (k === 'Enter' || k === ' ' || k === 'z' || k === 'Z' || k === 'ArrowRight') { e.preventDefault(); routeEnding(ending.lic ? 'endLicBack' : 'endNext'); }
    else return;
    lastSig = null; try { tick(); } catch (er) {}
  }
  var victoryStats = null;
  function renderVictory() {
    var vs = getScene('VictoryScene'); if (!vs) return;
    if (!victoryStats || victoryStats.scene !== vs || victoryStats.started !== vs.sys.settings.startTime) {
      var t = GS() || {}, st = pstate() || {}, secs = 0, pct = null;
      try { secs = Math.floor((t.playtime || 0) + (Date.now() - (t.startTime || Date.now())) / 1000); } catch (e) {}
      try { var q = t.quizManager.getStats(); if (q.totalAsked > 0) pct = Math.round(q.totalCorrect / q.totalAsked * 100); } catch (e2) {}
      var hh = Math.floor(secs / 3600), mm = Math.floor(secs % 3600 / 60), ss = secs % 60;
      function p2(n) { return (n < 10 ? '0' : '') + n; }
      victoryStats = { scene: vs, started: vs.sys.settings.startTime, time: hh > 0 ? (hh + ':' + p2(mm) + ':' + p2(ss)) : (mm + ':' + p2(ss)),
        pct: pct, grade: st.quizDifficulty, color: st.heroColor || 'gray' };
      try { if (window.__QOK_SAVES__) window.__QOK_SAVES__.recordClear(); } catch (e3) {}
    }
    if (endLive(vs)) { renderEnding(); return; }
    var v = victoryStats;
    function tile(lab, val) { return '<div class="vic-stat"><b>' + esc(val) + '</b><span>' + esc(lab) + '</span></div>'; }
    var line = tile(T3('Time', 'じかん', '時間'), v.time) +
      tile(T3('Correct', 'せいかい', '正解'), v.pct === null ? '–' : (v.pct + '%')) +
      (v.grade ? tile(T3('Grade', 'がくねん', '学年'), String(Z('grade.' + v.grade)).replace(/\s*Grade$/, '').replace(/ねんせい$/, 'ねん')) : '');
    // Celebration dressing: deterministic confetti so the paint key stays stable between ticks.
    var fx = '', cols = ['#f0cd78', '#fff6d8', '#c9a961', '#6fd3c0', '#e8788a', '#a99cf0'];
    for (var ci = 0; ci < 34; ci++) {
      var cx = (ci * 37 + 11) % 100, cd = 5 + (ci * 7 % 6), cdl = -((ci * 13) % 90) / 10, cw = 5 + (ci % 3) * 2;
      fx += '<span style="left:' + cx + '%;width:' + cw + 'px;height:' + Math.round(cw * 1.6) + 'px;background:' + cols[ci % cols.length] +
        ';animation-duration:' + cd + 's;animation-delay:' + cdl + 's;"></span>';
    }
    for (var ti = 0; ti < 9; ti++) {
      fx += '<em style="left:' + ((ti * 23 + 8) % 92) + '%;top:' + ((ti * 31 + 6) % 78) + '%;font-size:' + (10 + (ti % 3) * 6) +
        'px;animation-delay:' + (-(ti * 0.37)).toFixed(2) + 's;">✦</em>';
    }
    var h = '<div class="t-screen vic"><div class="vic-fx">' + fx + '</div>' +
      '<div class="t-head"><div class="vic-stars"><b>★</b><b>★</b><b>★</b></div>' +
        '<div class="title-kicker"><i></i>' + esc(T3('Quest complete', 'クエスト クリア', 'クエスト 達成')) + '<i></i></div>' +
        '<div class="title-name">' + esc(Z('victory.title')) + '</div></div>' +
      '<div class="vic-mid"><div class="vic-stage">' + heroImg(160, v.color) + '</div>' +
        '<div class="vic-msg">' + esc(T3('You restored the Crystal of Math Knowledge!', 'さんすうの クリスタルを|とりもどした！', '算数の クリスタルを|取り戻した！')).replace('|', '<br>') + '</div>' +
        '<div class="vic-line">' + line + '</div></div>' +
      '<div class="t-actions">' +
        '<button class="btn btn-gold" data-act="victoryNgPlus" style="width:100%;font-size:18px;">' + esc(Z('victory.ngplus')) + '</button>' +
        '<button class="btn btn-slate" data-act="victoryTitle" style="width:100%;font-size:17px;">' + esc(Z('victory.titleScreen')) + '</button>' +
      '</div></div>';
    activate('victory', false);
    paint(h, 'victory|' + locale() + '|' + kanji() + '|' + v.time + '|' + v.pct + '|' + v.grade + '|' + (getHeroSrc(v.color) ? 1 : 0));
  }
  function routeVictory(act) {
    var vs = getScene('VictoryScene'); if (!vs || !sceneActive('VictoryScene')) return;
    if (endLive(vs)) { routeEnding(act); return; }
    if (act !== 'victoryNgPlus' && act !== 'victoryTitle') return;
    if (act === 'victoryNgPlus' && pstate() && window.__QOK_SAVES__) window.__QOK_SAVES__.ngGrade(pstate().quizDifficulty);
    vs.menuIndex = (act === 'victoryNgPlus') ? 0 : 1;
    try { vs.confirmChoice(); } catch (e) { if (window.console) console.error('[ui] victory ' + e); }
  }

  /* DEFEAT (owner-locked 2026-11-04). Replaces the bundle's Try Again / Restart from Save Point:
     every defeat offers "Return to <last town>" (full HP, keep everything, lose half the gold);
     a BOSS defeat also offers "Try the boss again" first, which restarts that fight with HP and
     items exactly as they were when it began and costs nothing. */
  function renderDefeat(go, SV) {
    var d = SV.defeatInfo(), ja = isJa(), kj = !!(pstate() && pstate().kanjiMode);
    function t3(en, kana, kanji) { return ja ? (kj ? kanji : kana) : en; }
    var town = d.townName || t3('town', 'まち', '町');
    var h = '<div class="go-screen' + (defeatGentle() ? ' gentle' : '') + '">' + defeatHead() + '<div class="go-actions">';
    if (d.boss) {
      h += '<button class="btn btn-gold" data-act="defeatBoss" style="width:100%;font-size:18px;">' + esc(t3('Try the boss again', 'もういちど ボスに いどむ', 'もう一度 ボスに 挑む')) + '</button>' +
        '<div class="go-note">' + esc(t3('The fight starts over as it began. No gold is lost.', 'たたかいの はじめから。ゴールドは へらない。', '戦いの 始めから。ゴールドは 減らない。')) + '</div>';
    }
    h += '<button class="btn ' + (d.boss ? 'btn-slate' : 'btn-gold') + '" data-act="defeatTown" style="width:100%;font-size:18px;">' +
      esc(ja ? (town + (kj ? 'に 戻る' : 'に もどる')) : ('Return to ' + town)) + '</button>' +
      '<div class="go-note">' + esc(t3('Full HP. You keep everything except half your gold (' + d.goldLost + ' G).',
        'HPは まんたんに なる。ゴールドが はんぶんに なる（' + d.goldLost + ' G）。ほかは そのまま。',
        'HPは 全快。ゴールドが 半分に なる（' + d.goldLost + ' G）。ほかは そのまま。')) + '</div>' +
      '<button class="btn btn-slate" data-act="defeatTitle" style="width:100%;font-size:18px;">' + esc(Z('gameover.title_screen')) + '</button>';
    h += '</div></div>';
    activate('gameover', false);
    paint(h, 'defeat|' + d.boss + '|' + town + '|' + d.goldLost + '|' + locale() + '|' + kj + '|' + defeatHeadSig());
  }

  // Overworld dialogue (WorldMapScene.showMessage) advances on a scene tap, but the DOM d-pad +
  // field-tabs overlap the message box and swallow those taps — so a player tapping the dialogue got
  // "stuck at the opening dialogue". Bridge a full-screen tap-to-advance whenever a WorldMap message is
  // showing. advanceDialog() has its own 300ms debounce, so a stray pointerup+touchend pair can't skip a page.
  var _msgCatcher = null;
  function ensureMsgCatcher() {
    if (_msgCatcher) return _msgCatcher;
    var d = document.createElement('div');
    d.id = 'qok-msg-advance';
    d.style.cssText = 'position:fixed;inset:0;z-index:150;display:none;background:transparent;';
    function adv(e) {
      e.preventDefault(); e.stopPropagation();
      var wm = getScene('WorldMapScene');
      if (wm && wm.showingMessage && typeof wm.advanceDialog === 'function') {
        try { wm.advanceDialog(); } catch (er) {}
        lastSig = null; try { tick(); } catch (er2) {}
      }
    }
    d.addEventListener('pointerup', adv);
    d.addEventListener('touchend', adv);
    (document.body || document.documentElement).appendChild(d);
    _msgCatcher = d;
    return d;
  }
  function syncMsgCatcher() {
    var wm = getScene('WorldMapScene');
    var showing = !!(wm && wm.showingMessage && sceneActive('WorldMapScene') && root && !root.classList.contains('active') && (!questCompletion || questCompletion.hidden));
    ensureMsgCatcher().style.display = showing ? 'block' : 'none';
  }

  // Re-render the overlay the instant a Phaser scene transitions (create/wake/sleep/etc.) so
  // it activates/deactivates in sync with the scene — the canvas-hide flips before the old
  // Phaser UI can paint, killing the flash. (Without this we'd wait up to one 50ms poll.)
  function hookScenes() {
    var g = (typeof window !== 'undefined') && window.__PHASER_GAME__;
    if (!g || !g.scene || !g.scene.scenes) return;
    g.scene.scenes.forEach(function (s) {
      if (!s || s.__qokHook) return; s.__qokHook = true;
      ['create', 'wake', 'sleep', 'shutdown', 'start', 'resume', 'pause'].forEach(function (ev) {
        try { s.events.on(ev, function () { try { tick(); } catch (e) {} }); } catch (e) {}
      });
    });
  }
  function update() {
    if (!ensure()) return;
    measureSafeArea();
    if (!QOK() || !GS()) { deactivate(); return; }
    ensureKanji();
    hookScenes();
    syncFieldNav();
    flushFieldOpen();
    syncMsgCatcher();
    updateFieldHud();
    runTownQuestToast();
    try { syncTownPill(); } catch (eTp) {}
    // healer is a field overlay inside WorldMapScene — check before generic world
    var wm = getScene('WorldMapScene');
    if (wm && sceneActive('WorldMapScene') && wm.healerOverlayOpen) { renderHealer(); return; }
    if (sceneActive('MenuScene')) { renderMenu(); return; }
    if (sceneActive('ShopScene')) { renderShop(); return; }
    if (sceneActive('BattleScene')) { renderBattle(); return; }
    if (sceneActive('GameOverScene')) { renderGameOver(); return; }
    if (sceneActive('VictoryScene')) { renderVictory(); return; }
    if (ending) ending = null;
    var ts = getScene('TitleScene');
    if (ts && sceneActive('TitleScene')) {
      // The New-Game confirm card belongs to the title screen only: whatever moved the scene on
      // (the card's own Start over, or the bundle's keyboard confirm) must not leave it armed to
      // reappear, unasked, on the next visit to the title.
      if (ts.mode !== 'title') titleConfirm = false;
      if (ts.mode === 'create') { renderIntro(); return; }
      if (ts.mode === 'title') { renderTitle(); return; }
    }
    titleConfirm = false;
    deactivate();
  }
  // Poll on a timer, NOT requestAnimationFrame: rAF is throttled/paused when the
  // page isn't compositing (headless, or a full-DOM screen that hides the canvas),
  // which would freeze state-driven re-renders. A timer fires reliably and 50ms is
  // far more than responsive enough for menu/state reflection.
  var __ticks = 0, __lastErr = null;
  function tick() {
    __ticks++;
    try { update(); } catch (e) { __lastErr = String(e && e.stack || e); }
  }
  // `mapArtReady` / `iconsReady` are read by the shell's loading cover (index.html #boot-cover) so
  // it can wait for the BAKED relief and the icon masks rather than uncovering onto the lattice
  // and a glyphless tab bar. mmImgState 3 is a failed load and counts as ready: the cover must not
  // outlive an asset that is never coming.
  window.__QOKUI = { ticks: function () { return __ticks; }, err: function () { return __lastErr; }, sig: function () { return lastSig; }, screen: function () { return curScreen; },
    mapArtReady: function () { return mmImgState === 2 || mmImgState === 3; }, iconsReady: iconsReady };
  function startLoop() { tick(); setInterval(tick, 50); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startLoop);
  else startLoop();
})();
/* ---- FURIGANA (owner 2026-12-09: "furigana for all kanji"; 2026-12-10: Japanese is always kanji and the Settings row
   ふりがな turns these on or off, see JAPANESE IS ALWAYS KANJI above;
   mockup https://claude.ai/artifact/Hz5MRbdLFyP4wcVTBBxvj7) ----
   Every kanji run in the DOM UI gets its reading in a <ruby> above it while the game is in Japanese with the
   kanji text setting on. One MutationObserver annotates text as the overlay paints it, so every screen (battle,
   menus, talk, signs, quests, map, toasts) is covered without touching each renderer. Readings: FURI_DATA, built
   by scripts/furigana/build_furigana.cjs from the game's own kana twin of each line (kuromoji where a line has
   none, hand readings over both). Lookup: prev|run|next, run|next, prev|run, run, then the longest known
   pieces of the run. Text inside [data-nofuri], inputs, scripts and the notepad is left alone.
   Switch: localStorage qok-furigana=0 turns it off (for comparisons; players have no switch).
   Check: scripts/auto/checks/furigana.cjs. */
(function () {
  /* FURI-DATA-BEGIN (generated: do not edit by hand) */
  var FURI_DATA = {"w":{"装備":"そうび","外":"はず","固定":"こてい","知識":"ちしき","冒険":"ぼうけん","学":"まな","初":"はじ","続":"つづ","設定":"せってい","勇者":"ゆうしゃ","名前":"なまえ","入":"い","色":"いろ","出":"だ","灰色":"はいいろ","青":"あお","黒":"くろ","問題":"もんだい","難":"むずか","言葉":"ことば","戻":"もど","音":"おと","音量":"おんりょう","時間無制限":"じかんむせいげん","変更":"へんこう","幼稚園":"ようちえん","年生":"ねんせい","攻撃":"こうげき","防御":"ぼうぎょ","道具":"どうぐ","逃":"に","現":"あらわ","身":"み","守":"まも","素早":"すばや","答":"こた","防":"ふせ","力":"ちから","減":"へ","戦":"たたか","勝":"か","経験値":"けいけんち","手":"て","上":"あ","倒":"たお","使":"つか","回復":"かいふく","毒":"どく","霧":"きり","放":"はな","張":"は","消":"き","溜":"た","激怒":"げきど","攻撃力":"こうげきりょく","正解":"せいかい","欠片":"かけら","閉":"と","速":"はや","次":"つぎ","正解率":"せいかいりつ","進行中":"しんこうちゅう","完了":"かんりょう","新":"あたら","報酬":"ほうしゅう","目標達成":"もくひょうたっせい","受":"う","後":"あと","武器":"ぶき","鎧":"よろい","盾":"たて","兜":"かぶと","持":"も","物":"もの","移動":"いどう","話":"はな","満":"み","何":"なん","求":"もと","買":"か","売":"う","金":"かね","足":"た","来":"き","若":"わか","村":"むら","長老":"ちょうろう","暗":"くら","時代":"じだい","魔王":"まおう","世界":"せかい","盗":"ぬす","本":"ほん","真":"ま","白":"しろ","学者":"がくしゃ","覚":"おぼ","闇":"やみ","覆":"おお","前":"まえ","知恵":"ちえ","取":"と","強":"つよ","国":"くに","旅":"たび","手下":"てした","東":"ひがし","洞窟":"どうくつ","向":"む","店":"みせ","準備":"じゅんび","運命":"うんめい","昔々":"むかしむかし","算数":"さんすう","砕":"くだ","包":"つつ","今":"いま","一人":"ひとり","光":"ひかり","蘇":"よみがえ","気":"き","水晶":"すいしょう","道":"みち","開":"ひら","薬草":"やくそう","古":"いにしえ","風車":"ふうしゃ","回":"まわ","畑":"はたけ","行":"い","港":"みなと","寄":"よ","育":"そだ","野生":"やせい","見":"み","必要":"ひつよう","北":"きた","棲":"す","結界":"けっかい","封":"ふう","恐":"おそ","南":"みなみ","地下室":"ちかしつ","大事":"だいじ","釣":"つ","竿":"ざお","忘":"わす","大":"おお","西":"にし","封印":"ふういん","解":"と","最初":"さいしょ","山道":"さんどう","激":"はげ","風":"かぜ","吹":"ふ","荒":"あ","誰":"だれ","通":"とお","嵐":"あらし","原因":"げんいん","止":"と","鉄":"てつ","鉱山":"こうざん","町":"まち","南西":"なんせい","巣":"す","操":"あやつ","氷":"こおり","湖":"みずうみ","危":"あぶ","南東":"みなみひがし","化":"ば","森":"もり","鬱蒼":"うっそう","霜":"しも","滑":"すべ","門番":"もんばん","抜":"ぬ","側":"がわ","先":"さき","影":"かげ","登山家":"とざんか","夜":"よる","幻":"まぼろし","鹿":"しか","村人":"むらびと","我":"われ","住":"す","勇気":"ゆうき","者":"しゃ","魔物":"まもの","近":"ちか","方":"かた","安全":"あんぜん","広":"ひろ","捻":"ねじ","木":"き","証拠":"しょうこ","砂漠":"さばく","墓":"はか","番人":"ばんにん","火山地帯":"かざんちたい","山賊":"さんぞく","親分":"おやぶん","崖":"がけ","噂":"うわさ","遺跡":"いせき","秘密":"ひみつ","何ヶ月":"なんかげつ","発掘中":"はっくつちゅう","焼":"や","一緒":"いっしょ","探検":"たんけん","勇敢":"ゆうかん","人":"ひと","欲":"ほ","深":"ふか","不思議":"ふしぎ","感":"かん","遺物":"いぶつ","調":"しら","待":"ま","早":"はや","君":"きみ","歴史":"れきし","残":"のこ","文明":"ぶんめい","全部":"ぜんぶ","変":"か","本当":"ほんとう","高地":"こうち","回廊":"かいろう","進":"すす","火山":"かざん","鍛冶場":"かじば","着":"つ","炎":"ほのお","巨人":"きょじん","領土":"りょうど","塞":"ふさ","隠":"かく","下":"した","昔":"むかし","掘":"ほ","溶岩":"ようがん","追":"お","熱":"あつ","火":"ひ","吐":"は","暁":"あけぼの","聖域":"せいいき","眠":"ねむ","天空":"てんくう","祠":"ほこら","城":"しろ","迷路":"めいろ","挑":"いど","大地":"だいち","端":"はし","伝説":"でんせつ","宝":"たから","探":"さが","塔":"とう","頂上":"ちょうじょう","山脈":"さんみゃく","治":"おさ","叡智":"えいち","冠":"かんむり","神殿":"しんでん","剣":"けん","簡単":"かんたん","譲":"ゆず","狭間":"はざま","先生":"せんせい","船長":"せんちょう","粉挽":"こなひ","薬草師":"やくそうし","水兵":"すいへい","漁師":"りょうし","賢者":"けんじゃ","兵士":"へいし","鍛冶屋":"かじや","避難民":"ひなんみん","考古学者":"こうこがくしゃ","探検家":"たんけんか","傭兵":"ようへい","鍛冶":"かじ","親方":"おやかた","溶岩坑夫":"ようがんこうふ","歴戦":"れきせん","勇士":"ゆうし","巫女":"みこ","騎士":"きし","予言者":"よげんしゃ","回復師":"かいふくし","商人":"しょうにん","空":"そら","怪我":"けが","元気":"げんき","全回復":"ぜんかいふく","要":"い","記録":"きろく","宝箱":"たからばこ","落":"お","入口":"いりぐち","飲":"の","込":"こ","潜":"もぐ","中":"なか","飛":"と","濃":"こ","重":"おも","足音":"あしおと","地面":"じめん","揺":"ゆ","巨大":"きょだい","鳴":"な","声":"こえ","退":"しりぞ","晴":"は","始":"はじ","崩":"くず","壁":"かべ","海":"うみ","水":"みず","潮":"しお","腐":"くさ","匂":"にお","漂":"ただよ","割":"わ","貝殻":"かいがら","散":"ち","濁":"にご","沈":"しず","静":"しず","冷":"つめ","奥":"おく","海蛇":"うみへび","動":"うご","水面":"すいめん","姿":"すがた","温":"あたた","雷":"かみなり","登":"のぼ","体":"からだ","稲妻":"いなずま","部屋":"へや","貫":"つらぬ","羽":"はね","舞":"ま","鋭":"するど","叫":"さけ","響":"ひび","爪":"つめ","降":"お","翼":"つばさ","優":"やさ","波動":"はどう","突":"つ","刺":"さ","足元":"あしもと","凍":"こお","蛇":"へび","破":"やぶ","咆哮":"ほうこう","再":"ふたた","山":"やま","赤":"あか","目覚":"めざ","一番奥":"いちばんおく","燃":"も","爪跡":"つめあと","洞窟全体":"どうくつぜんたい","目":"め","離":"はな","頭":"あたま","流":"なが","周":"まわ","砂":"すな","魔法":"まほう","震":"ふる","天井":"てんじょう","石":"いし","組":"く","立":"た","拳":"こぶし","瓦礫":"がれき","松明":"たいまつ","笑":"わら","傷":"きず","男":"おとこ","唸":"うな","俺":"おれ","参":"まい","好":"す","床":"ゆか","踏":"ふ","廊下":"ろうか","切":"き","罠":"わな","解除":"かいじょ","暑":"あつ","耐":"た","細":"ほそ","溝":"みぞ","噴":"ふ","巻":"ま","輝":"かがや","睨":"にら","溶":"と","少":"すこ","熱波":"ねっぱ","押":"お","岩":"いわ","波":"なみ","送":"おく","決意":"けつい","四":"よっ","門":"もん","最後":"さいご","王座":"おうざ","座":"すわ","孫":"まご","間":"あいだ","気配":"けはい","同":"おな","大虫":"おおむし","闇狼":"やみおおかみ","用心棒":"ようじんぼう","短剣使":"たんけんづか","茨":"いばら","主":"ぬし","洞窟蜘蛛":"どうくつぐも","妖精":"ようせい","魔導士":"まどうし","暗黒騎士":"あんこくきし","骸骨":"がいこつ","人魚":"にんぎょ","氷狼":"こおりおおかみ","精霊":"せいれい","影人":"かげびと","悪魔":"あくま","亡霊":"ぼうれい","守護者":"しゅごしゃ","山賊弓士":"さんぞくゆみし","海月":"くらげ","海星":"ひとで","飛竜":"ひりゅう","大王烏賊":"だいおういか","猛禽":"もうきん","雲":"くも","追跡者":"ついせきしゃ","氷河":"ひょうが","守衛":"しゅえい","古代":"こだい","虚空":"こくう","君主":"くんしゅ","苔":"こけ","珊瑚":"さんご","鉱石":"こうせき","巨像":"きょぞう","砂蛇":"すなへび","女王":"じょおう","灰":"はい","甲虫王":"かぶとおう","魔軍将":"まぐんしょう","虚無":"きょむ","捕食者":"ほしょくしゃ","脱出":"だっしゅつ","煙玉":"けむりだま","木製":"もくせい","銅":"どう","丈夫":"じょうぶ","鋼":"はがね","見事":"みごと","鍛":"きた","作":"つく","聖":"せい","悪":"あく","打":"う","払":"はら","聖剣":"せいけん","布":"ぬの","服":"ふく","防具":"ぼうぐ","皮":"かわ","鎖帷子":"くさりかたびら","鎖":"くさり","軽":"かる","硬":"かた","竜鱗":"りゅうりん","鱗":"うろこ","神聖":"しんせい","加護":"かご","強化":"きょうか","帽子":"ぼうし","鉄兜":"てつかぶと","裂":"さ","跳":"は","返":"かえ","深海":"しんかい","疾風":"しっぷう","弓":"ゆみ","矢":"や","永遠":"えいえん","竜心":"りゅうしん","心臓":"しんぞう","砂嵐":"すなあらし","織":"お","元素":"げんそ","奪":"うば","当":"あ","無敵":"むてき","一度":"いちど","再開":"さいかい","誇":"ほこ","思":"おも","遊":"あそ","時間":"じかん","難易度":"なんいど","走":"はし","暴風":"ぼうふう","怒":"いか","穏":"おだ","強烈":"きょうれつ","従":"したが","歩":"あゆ","計":"はか","結晶":"けっしょう","気温":"きおん","一気":"いっき","冬":"ふゆ","去":"さ","古代神殿":"こだいしんでん","文字":"もじ","千年":"せんねん","示":"しめ","辞儀":"じぎ","聖物":"せいぶつ","蠢":"うごめ","出口":"でぐち","境目":"さかいめ","渦":"うず","星":"ほし","裁":"さば","微笑":"ほほえ","昇":"のぼ","差":"さ","扉":"とびら","限":"かぎ","学問":"がくもん","研究":"けんきゅう","呪":"のろ","困":"こま","一番":"いちばん","革表紙":"かわひょうし","奴":"やつ","研究室":"けんきゅうしつ","二度":"にど","心":"こころ","遠":"とお","暖":"あたた","冒険者":"ぼうけんしゃ","卵":"たまご","修行":"しゅぎょう","実":"じつ","食料":"しょくりょう","匹":"ひき","認":"みと","褒美":"ほうび","今回":"こんかい","約束":"やくそく","調子":"ちょうし","乗":"の","助":"たす","番":"ばん","大陸":"たいりく","渡":"わた","船":"ふね","直":"なお","連":"つ","荷物":"にもつ","半分":"はんぶん","岩場":"いわば","自分":"じぶん","引":"ひ","生活":"せいかつ","礼":"れい","仕事":"しごと","誓":"ちか","一":"ひと","忠告":"ちゅうこく","貿易路":"ぼうえきろ","占":"し","四大陸一":"よんたいりくいち","任":"まか","材料":"ざいりょう","鉄鉱山":"てつこうざん","獣":"けもの","弟子":"でし","危険":"きけん","鉄鉱石":"てっこうせき","最高":"さいこう","出来":"でき","振":"ふ","私":"わたし","星読":"ほしよ","教":"おし","最近":"さいきん","理由":"りゆう","地図":"ちず","奥深":"おくふか","道筋":"みちすじ","読":"よ","対抗":"たいこう","予言":"よげん","未完成":"みかんせい","歌":"うた","喜":"よろこ","贈":"おく","夜空":"よぞら","語":"かた","星明":"ほしあ","天体地図":"てんたいちず","一部":"いちぶ","極熱":"ごくねつ","純粋":"じゅんすい","脅威":"きょうい","報告":"ほうこく","挑戦状":"ちょうせんじょう","全部倒":"ぜんぶたお","匹倒":"ひきたお","通路":"つうろ","頼":"たの","集":"あつ","峠":"とうげ","補給路":"ほきゅうろ","焦":"こ","鍛冶師":"かじし","粉":"こ","黒曜石":"こくようせき","魔族":"まぞく","殲滅":"せんめつ","兵舎":"へいしゃ","敵":"てき","数":"すう","体倒":"たいたお","救":"すく","復活":"ふっかつ","照":"て","常":"つね","指":"さ","家":"いえ","聞":"き","圧力":"あつりょく","一歩":"いっぽ","間違":"まちが","生還者":"せいかんしゃ","自動":"じどう","鉄壁":"てっぺき","階段":"かいだん","自由":"じゆう","別":"べつ","完全":"かんぜん","階":"かい","鍵":"かぎ","発見":"はっけん","風除":"かぜよ","鎮":"しず","阻":"はば","谷道":"たにみち","触":"ふ","順番":"じゅんばん","望":"のぞ","調和":"ちょうわ","明":"あか","全":"すべ","共鳴":"きょうめい","柱":"はしら","正":"ただ","緑":"みどり","黄色":"きいろ","紫":"むらさき","高":"たか","石碑":"せきひ","方法":"ほうほう","運":"はこ","方向":"ほうこう","選":"えら","息":"いき","暗闇":"くらやみ","襲":"おそ","油断":"ゆだん","島":"しま","試練":"しれん","他":"ほか","起":"お","床一面":"ゆかいちめん","看板":"かんばん","書":"か","繋":"つな","偽":"にせ","盗賊":"とうぞく","仲間意識":"なかまいしき","稀":"まれ","覚悟":"かくご","歪":"ゆが","場所":"ばしょ","左":"ひだり","右":"みぎ","信":"しん","呻":"うめ","急":"いそ","囁":"ささや","耳":"みみ","傾":"かたむ","根":"ね","蔓":"つる","絡":"から","合":"あ","樹皮":"じゅひ","茸":"きのこ","胞子":"ほうし","撒":"ま","土":"つち","還":"かえ","溜息":"ためいき","生":"い","浅瀬":"あさせ","聳":"そび","叩":"たた","坑道":"こうどう","幽霊":"ゆうれい","蹄":"ひづめ","青白":"あおじろ","角":"つの","突進":"とっしん","金色":"きんいろ","煌":"きら","宝石":"ほうせき","模様":"もよう","描":"えが","燻":"くすぶ","戦士":"せんし","漏":"も","甲虫":"かぶとむし","顎":"あご","万華鏡":"まんげきょう","映":"うつ","三":"みっ","首":"くび","三重":"さんじゅう","威圧的":"いあつてき","魔軍":"まぐん","知":"し","現実":"げんじつ","空気":"くうき","形":"かたち","存在":"そんざい","呑":"の","無":"む","口":"くち","目以上":"めいじょう","滅":"ほろ","反射":"はんしゃ","感覚":"かんかく","命":"いのち","曲":"ま","元":"もと","軍隊":"ぐんたい","浅":"あさ","目的":"もくてき","意志":"いし","平和":"へいわ","収":"おさ","月":"つき","枝":"えだ","宝物":"たからもの","浮":"う","跪":"ひざまず","火花":"ひばな","探索":"たんさく","貴重":"きちょう","鉱物":"こうぶつ","千":"せん","虹色":"にじいろ","膝":"ひざ","馬鹿":"ばか","軍":"ぐん","地域":"ちいき","弱":"よわ","特異点":"とくいてん","内包":"ないほう","安定":"あんてい","亀裂":"きれつ","堅":"かた","凄":"すご","頑張":"がんば","順風満帆":"じゅんぷうまんぱん","俺様":"おれさま","愚":"おろ","小僧":"こぞう","尽":"つ","記憶":"きおく","考":"かんが","大空":"おおぞら","拒":"こば","千人":"せんにん","魂":"たましい","時":"とき","遅":"おそ","黄金":"おうごん","廃墟":"はいきょ","場":"ば","王":"おう","死":"し","与":"あた","軍団":"ぐんだん","率":"ひき","終":"お","勝利":"しょうり","要塞":"ようさい","館":"やかた","安":"やす","砦":"とりで","安息":"あんそく","淵":"ふち","海岸":"かいがん","珊瑚礁":"さんごしょう","深淵":"しんえん","諸島":"しょとう","古代神殿村":"こだいしんでんむら","手伝":"てつだ","残念":"ざんねん","画面":"がめん","針":"はり","北東":"ほくとう","見張":"みは","安心":"あんしん","北西":"ほくせい","大丈夫":"だいじょうぶ","働":"はたら","今度":"こんど","鏡":"かがみ","替":"か","大切":"たいせつ","似合":"にあ","休":"やす","託":"たく","穴":"あな","杭":"くい","石板":"せきばん","板":"いた","並":"なら","違":"ちが","鳥":"とり","二度目":"にどめ","届":"とど","怖":"こわ","拾":"ひろ","食":"た","塊":"かたまり","橋":"はし","鐘":"かね","窓":"まど","足場":"あしば","帰":"かえ","負":"ま","小":"ちい","端末":"たんまつ","保存":"ほぞん","結果":"けっか","広告":"こうこく","課金":"かきん","行動":"こうどう","追跡":"ついせき","位置情報":"いちじょうほう","写真":"しゃしん","連絡先":"れんらくさき","削除":"さくじょ","場合":"ばあい","子":"こ","保護者":"ほごしゃ","情報":"じょうほう","一切集":"いっさいあつ","値段":"ねだん","全部消":"ぜんぶけ","身構":"みがま","世界地図":"せかいちず","数字":"すうじ","長":"なが","学年":"がくねん","達成":"たっせい","分":"ふん","何分":"なんぷん","何倍":"なんばい","秒":"びょう","何秒":"なんびょう","百":"ひゃく","位":"くらい","十":"じゅう","辺":"ぺん","正方形":"せいほうけい","面積":"めんせき","最大公約数":"さいだいこうやくすう","最小公倍数":"さいしょうこうばいすう","平均":"へいきん","底辺":"ていへん","三角形":"さんかくけい","時速何":"じそくなん","時速":"じそく","何時間":"なんじかん","分速":"ふんそく","分速何":"ふんそくなん","増":"ふ","日本語":"にほんご","横":"よこ","彫":"ほ","太陽":"たいよう","葦":"あし","壺":"つぼ","仕掛":"しか","弾":"はじ","跡":"あと","付":"つ","薄":"うす","転":"ころ","炉":"ろ","型":"かた","岸":"きし","途中":"とちゅう","固":"かた","捕":"つか","枠":"わく","水門":"すいもん","堀":"ほり","水路":"すいろ","目標":"もくひょう","革":"かわ","全体":"ぜんたい","以上":"いじょう","表示":"ひょうじ","第":"だい","章":"しょう","操作":"そうさ","合計":"ごうけい","所持金":"しょじきん","今日":"きょう","北南東西":"きたみなみひがしにし","全快":"ぜんかい","圧":"あつ","感圧":"かんあつ"},"c":{"出|る":"で","に|出":"で","満|タ":"まん","何|を":"なに","！|何":"なに","何|も":"なに","出|か":"で","ら|出":"で","出|て":"で","古|い":"ふる","話|だ":"はなし","い|話":"はなし","何|か":"なに","。|何":"なに","上|を":"うえ","の|上":"うえ","入|っ":"はい","方|が":"ほう","た|方":"ほう","入|る":"はい","治|し":"なお","空|っ":"から","は|空":"から","…|何":"なに","潜|ん":"ひそ","に|潜":"ひそ","で|何":"なに","光|っ":"ひか","ら|光":"ひか","上|で":"うえ","上|か":"うえ","凍|え":"こご","が|凍":"こご","冷|め":"さ","し|冷":"さ","熱|が":"ねつ","い|熱":"ねつ","冷|え":"ひ","が|冷":"ひ","く|熱":"ねつ","間|に":"ま","う|剣":"つるぎ","足|の":"あし","た|足":"あし","の|主|に":"あるじ","下|が":"さ","に|下":"さ","温|も":"ぬく","の|温":"ぬく","消|し":"け","、|消":"け","足|を":"あし","に|足":"あし","光|り":"ひか","金|の":"きん","て|何":"なに","歩|く":"ある","を|歩":"ある","光|る":"ひか","で|入":"はい","数|を":"かず","の|数":"かず","上|の":"うえ","外|に":"そと","…|外":"そと","古代|の":"いにしえ","た|者":"もの","後|ろ":"うし","…|後":"うし","く|光":"ひか","出|た":"で","み|出":"で","捻|じ":"ね","が|捻":"ね","新|た":"あら","が|新":"あら","で|古":"ふる","ど|冷":"さ","者|！":"もの","我|が":"わ","は|我":"わ","を|出":"で","の|金":"きん","方|へ":"ほう","0|体":"たい","体|も":"たい","外|の":"そと","。|外":"そと","覚|ま":"さ","を|覚":"さ","な|何":"なに","の|消":"け","消|す":"け","つ|消":"け","「|消":"け","||取":"と","||取|り":"と","何|k":"なん","き|声":"ごえ","び|声":"ごえ","い|声":"ごえ","1|分":"ぷん","3|分":"ぷん","4|分":"ぷん","6|分":"ぷん","8|分":"ぷん","0|分":"ぷん","分|の":"ぶん","分|か":"わ","分|け":"わ","分|速":"ふん"}};
  /* FURI-DATA-END */
  var KJ = /[一-鿿々〆ヶ]/, RUN = /[一-鿿々〆ヶ]+/g;
  var SKIP = { RUBY: 1, RT: 1, RP: 1, SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, CANVAS: 1, SVG: 1, svg: 1, NOSCRIPT: 1 };
  function on() {
    try {
      if (window.localStorage.getItem('qok-furigana') === '0') return false;   // developer switch only (no Settings row, by the owner's choice)
      var q = window.__QOK, loc = q && q.loc ? q.loc() : 'en';
      if (loc !== 'ja' || window.localStorage.getItem('qok-kana-mode') === '1') return false;
      var p = window.__QOK_FURI_PREF__; return p ? !!p() : true;   // the player's ふりがな setting (owner 2026-12-10)
    } catch (e) { return false; }
  }
  function ctx(ch) { return ch === ' ' ? ' ' : ch; }
  function read(run, prev, next) {
    var c = FURI_DATA.c, w = FURI_DATA.w;
    return c[prev + '|' + run + '|' + next] || c[run + '|' + next] || c[prev + '|' + run] || w[run] || null;
  }
  // [[text, reading|null], ...] for one kanji run: whole run first, else the longest known pieces
  function pieces(run, prev, next) {
    var r = read(run, prev, next);
    if (r) return [[run, r]];
    var out = [], i = 0;
    while (i < run.length) {
      var j = run.length, got = null;
      for (; j > i; j--) { got = read(run.slice(i, j), i ? run.charAt(i - 1) : prev, j < run.length ? run.charAt(j) : next); if (got) break; }
      if (got) { out.push([run.slice(i, j), got]); i = j; } else { out.push([run.charAt(i), null]); i++; }
    }
    return out;
  }
  var cache = {}, cacheN = 0, missing = {};
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function html(text) {
    if (cache[text] !== undefined) return cache[text];
    var out = '', last = 0, m;
    RUN.lastIndex = 0;
    while ((m = RUN.exec(text))) {
      out += esc(text.slice(last, m.index));
      var prev = ctx(text.charAt(m.index - 1)), next = ctx(text.charAt(m.index + m[0].length));
      pieces(m[0], prev, next).forEach(function (p) {
        // the reading is CSS-generated (rt::before), so textContent, widths read by code and the checks see only the kanji
        if (p[1]) out += '<ruby class="qf">' + esc(p[0]) + '<rt data-r="' + p[1] + '"></rt></ruby>';
        else { out += esc(p[0]); missing[p[0]] = (missing[p[0]] || 0) + 1; }
      });
      last = m.index + m[0].length;
    }
    out += esc(text.slice(last));
    if (++cacheN > 4000) { cache = {}; cacheN = 0; }
    return (cache[text] = out);
  }
  function skip(node) {
    for (var e = node.parentNode; e && e.nodeType === 1; e = e.parentNode) {
      // .qfw: already annotated (a kanji with no known reading stays plain text in it: never take it again,
      // which looped forever on a line holding one)
      if (SKIP[e.nodeName] || (e.classList && e.classList.contains('qfw')) || e.id === 'qok-notepad' || e.isContentEditable || (e.hasAttribute && e.hasAttribute('data-nofuri'))) return true;
    }
    return false;
  }
  function annotate(node) {
    if (!node || node.nodeType !== 3 || !KJ.test(node.nodeValue) || !node.parentNode || skip(node)) return;
    // one span in the text's place: in a flex or grid box (buttons, pills) loose ruby and text pieces would each
    // become an item of their own and be pushed apart by the box's gap
    var sp = document.createElement('span');
    sp.className = 'qfw'; sp.innerHTML = html(node.nodeValue);
    node.parentNode.replaceChild(sp, node);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { annotate(root); return; }
    if (root.nodeType !== 1 || SKIP[root.nodeName]) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), list = [], n;
    while ((n = tw.nextNode())) if (KJ.test(n.nodeValue)) list.push(n);
    for (var i = 0; i < list.length; i++) annotate(list[i]);
  }
  var live = false;
  // turned off (the ふりがな switch): put the plain text back everywhere at once
  function unwrapAll() {
    var list = document.querySelectorAll('span.qfw');
    for (var i = 0; i < list.length; i++) { var sp = list[i]; if (sp.parentNode) sp.parentNode.replaceChild(document.createTextNode(sp.textContent), sp); }
  }
  // Deferred by one microtask: the words layer (acts-runtime.js) rewrites some overlay text nodes from its own
  // observer, which is called after this one; it must see the plain text node first. Still before the frame paints.
  var mo = new MutationObserver(function (muts) { Promise.resolve().then(function () { handle(muts); }); });
  function handle(muts) {
    if (!on()) { if (live) unwrapAll(); live = false; return; }
    if (!live) { live = true; walk(document.body); return; }   // just switched on: everything already on screen
    for (var i = 0; i < muts.length; i++) {
      var mu = muts[i];
      if (mu.type === 'characterData') annotate(mu.target);
      else for (var j = 0; j < mu.addedNodes.length; j++) walk(mu.addedNodes[j]);
    }
  }
  function start() {
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    // the setting can flip with nothing repainted yet: look again now and then
    setInterval(function () { if (on() && !live) { live = true; walk(document.body); } else if (!on()) { if (live) unwrapAll(); live = false; } }, 200);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  window.__QOK_FURI__ = { on: on, html: html, read: read, missing: function () { return missing; }, size: function () { return Object.keys(FURI_DATA.w).length; } };
})();
