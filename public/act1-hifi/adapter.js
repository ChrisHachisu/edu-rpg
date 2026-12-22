const REVISION = 1;
const MANIFEST_SHA256 = 'cb3865ba5f51d27dc025594df6a487dc97728f76dbecb98bebf172e75dd4def8';
const RUNTIME_URL = new URL('./runtime.html', import.meta.url);
// Towns are a second hi-fi surface behind the same overlay. The gate below was
// `activeMapId === 'overworld'` only; a town screen is a different runtime, not a different
// corridor, so it gets its own entry path rather than another branch inside enterAct1().
const TOWN_URL = new URL('./town.html', import.meta.url);
// OWNER DECISION 2026-08-02: this overlay is TOWNS ONLY. It used to take over the OVERWORLD as
// well, via `runtime.html` -- but that file is a desktop design MOCKUP: it wraps the canvas in
// `<div id="phone">` with a hardcoded "9:41" status bar, a fake Dynamic Island, a duplicate HUD
// and a duplicate bottom nav, and its own canvas calls itself a "phone motion mockup". Inside the
// real iOS app that renders a phone inside a phone. It also streams `chunks/`, which is the
// SCRAPPED dark painterly overworld, not the settled `act1-material-map.png`. The overworld
// therefore goes back to the shipped tile runtime until a real hi-fi overworld exists.
// TOWN_IDS gates which maps this overlay takes over. It has been portSapphire alone since the
// overlay shipped, which is why the two villages' art, collision and manifests could rot
// unexercised -- both carried a shopId of None and millbrook's save point sat on a cottage
// roof, and nothing caught either because no player could reach them. OPENED 2026-08-22, on
// the owner's ask for a play test, now all three have a finished plate, collision derived
// from that plate, and every actor verified standable and reachable from startCell.
// ACTS 2-5: acts-hifi/acts-runtime.js (a classic script, so it runs before this module) shares its
// Set here and fills it from its index, so the nine later towns join once their plates are listed.
// With that runtime switched off (its kill switch) the global is undefined and this is a fresh Set.
const TOWN_IDS = window.__QOK_ACTS_TOWN_IDS__ || new Set();
['portSapphire', 'millbrook', 'greenhollow'].forEach(id => TOWN_IDS.add(id));
const MANIFEST_URL = new URL('./manifest.json', import.meta.url);
const SEARCH = new URLSearchParams(location.search);
const VERIFY = SEARCH.has('act1Verification');
const HOLD_TRANSITIONS = SEARCH.has('act1HoldTransitions');
const FORWARDED_QUERY = new Map([
  ['act1Demo', 'demo'],
  ['act1PathDebug', 'pathDebug'],
  ['act1StartProbe', 'startProbe'],
  ['act1EdgeDemo', 'edgeDemo'],
]);
const MOVE_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'a', 'A', 'd', 'D', 'w', 'W', 's', 'S',
]);
// FACING CONTINUITY between the overworld and a town. WorldMapScene.heroDir is a number -- 0 down,
// 1 left, 2 right, 3 up, the same order dq-tiles.js's dungeon-arrival rescue uses (public/dq-tiles.js
// ~3197) -- and town.html speaks the direction WORDS its own `state.facing` already uses. These two
// tables are the one place that mapping lives; both enterTown() (entering) and the act1-town-exit
// handler (leaving) go through them so the two directions can never drift apart.
const HERO_DIR_TO_FACING = ['down', 'left', 'right', 'up'];
const FACING_TO_HERO_DIR = { down: 0, left: 1, right: 2, up: 3 };

const style = document.createElement('style');
style.textContent = `
  #act1-hifi-preserved-root { position: fixed; inset: 0; z-index: 70; overflow: hidden; background: #02060a; }
  #act1-hifi-preserved-root[hidden] { display: none; }
  #act1-hifi-preserved-root iframe { width: 100%; height: 100%; border: 0; display: block; background: #02060a; opacity: 0; }
  #act1-hifi-preserved-root[data-ready="true"] iframe { opacity: 1; }
  /* The field HUD stays up over the town and draws town-correct content from
     __ACT1_TOWN_VIEW__ -- see publishTownView() below. */
  /* Owner 2026-08-04: the town overlay is FULL-BLEED at the top -- the art runs under the status
     bar and the field HUD stays hidden -- but the BOTTOM TAB BAR has to stay reachable over it.
     The bar is #fieldTabs, a child of #touch-controls, so hiding that container (which this rule
     used to do wholesale) took the bar with it. Keep the container displayed and hide only the
     analog stick: the town runtime draws its own. The container is pointer-events:none and the
     bar is pointer-events:auto, so only the bar itself takes taps; the rest reaches the town. */
  body.act1-hifi-active #touch-controls {
    display: block !important; position: fixed; inset: 0; z-index: 100; pointer-events: none; }
  /* The town runtime draws its own analog pad, so the parent's stays hidden -- but the two must
     agree on WHERE it sits. postTownChrome() forwards the orientation setting and the measured
     safe-area insets into the frame; see town.html's #pad rules. */
  body.act1-hifi-active #dpad { display: none !important; }
  /* Dialogue still takes the controls away -- the tab bar and the pad would sit on top of the
     message -- but the HUD now behaves exactly as it does on the overworld and in a dungeon,
     where it stays up while an NPC talks. The rules that used to blank it piece by piece are
     gone; one of them (#qfh-hp) never matched anything anyway, because the HP block is a
     class, .qfhp -- this whole block is a template literal, so it cannot quote them. */
  body.act1-hifi-active.qok-dialogue #touch-controls { display: none !important; }
  /* THE OVERWORLD FADE-IN, the other half of "the illusion of leaving the map" (owner, build 70,
     his fourth report of this defect). town.html fades to black and holds the act1-town-exit
     postMessage until that fade completes -- see its EXIT_FADE_MS -- so by the time this handler
     ever runs, the screen is already solid black; this element IS that black, carried across the
     handoff so there is no gap for a raw, unfaded overworld frame to flash through. 300ms
     ease-in-out is the screen.transition token in design/GAME-FEEL.md, the same one the town side
     uses, so the two fades read as one continuous transition rather than two different effects
     stitched together -- no backticks in this comment: this whole block is a JS template literal
     (see the class/.qfhp note just above), and a backtick here would close the string early exactly
     the way this one did on the first pass, breaking the module with a syntax error two lines later.
     z-index 75: above the town root (70, see above) so it can cover the last frame of the
     town overlay while releaseRoot() and loadMap() run, below #touch-controls and #fieldTabs
     (100/90) so it never blocks the controls once it is transparent, and pointer-events:none
     throughout -- exactly like #exitFade in town.html, this is decoration, never a tappable surface. */
  #act1-overworld-fade { position: fixed; inset: 0; z-index: 95; background: #02060a; opacity: 0;
    pointer-events: none; transition: opacity 300ms ease-in-out; }
`;
document.head.append(style);

const root = document.createElement('div');
root.id = 'act1-hifi-preserved-root';
root.hidden = true;
root.dataset.ready = 'false';
const frame = document.createElement('iframe');
frame.title = 'Playable Act 1 overworld';
frame.allow = 'gamepad';
root.append(frame);
document.body.append(root);

const overworldFade = document.createElement('div');
overworldFade.id = 'act1-overworld-fade';
overworldFade.setAttribute('aria-live','polite');
overworldFade.style.cssText='display:flex;align-items:center;justify-content:center;color:#d5d1c7;font:inherit';
document.body.append(overworldFade);
// Snapped to fully opaque with NO transition, before releaseRoot() ever runs -- see the
// act1-town-exit handler. town.html already faded to black on its side before it ever sent the
// postMessage this handler answers, so the screen is solid black the instant this fires; holding
// that black here (rather than starting a fresh fade from whatever this frame happens to show)
// is what keeps a raw, unfaded overworld frame from flashing through while releaseRoot() and
// loadMap() do their work.
function holdOverworldFade() {
  overworldFade.style.transition = 'none';
  overworldFade.style.opacity = '1';
  // Force the browser to paint the opaque frame before any later transition is set, or the two
  // style writes coalesce into one and there is nothing left to fade FROM.
  void overworldFade.offsetHeight;
}
// Fades the held black back out once the overworld is actually ready to be seen -- 300ms
// ease-in-out, the screen.transition token in design/GAME-FEEL.md, matching town.html's own fade
// so the two halves of the handoff read as one continuous transition.
function releaseOverworldFade() {
  overworldFade.style.transition = 'opacity 300ms ease-in-out';
  requestAnimationFrame(() => { overworldFade.style.opacity = '0'; });
}
// The town's own #exitFade lives INSIDE the iframe (z-index 70), so during its 300 ms the parent's
// field HUD, minimap and tab bar (80/90) stayed lit over a darkening town, and the minimap popped
// from town to overworld mid-fade. The town now announces the crossing (act1-town-exit-start) and
// this fades the parent's veil -- z-index 95, above the HUD and tabs, below the stick (100) and
// the DOM screens (200) -- in step with it, so one black covers everything the player is looking
// at. A watchdog releases it if the exit itself never arrives (nothing known can drop it, but a
// stuck veil is a black screen, so the failure mode is bounded rather than trusted).
let exitStartWatchdog = 0;
function beginOverworldFade() {
  overworldFade.style.transition = 'opacity 300ms ease-in-out';
  overworldFade.style.opacity = '1';
  clearTimeout(exitStartWatchdog);
  exitStartWatchdog = setTimeout(() => { if (townEntry && !pendingTownExit) releaseOverworldFade(); }, 3000);
}

let manifest = null;
let entry = null;
let entryPromise = null;
let generation = 0;
let lastError = null;
let suppressedScene = null;
let townEntry = null;
const lifetimeStats = { semanticCommits: 0, parentTransitions: 0 };

function gameState() {
  return window.__GAME_STATE__ || null;
}

function phaserGame() {
  return window.__PHASER_GAME__ || gameState()?.game || null;
}

function worldScene() {
  const game = phaserGame();
  return game?.scene?.getScene?.('WorldMapScene') || null;
}

function playerState() {
  return gameState()?.player?.state || null;
}

// A town iframe is the live owner of its local position. The frozen engine's transition
// callback writes the town arrival coordinates into player.state.position before it changes
// currentMapId, so calling the native save directly would serialize (for example) Millbrook's
// local [8,14] as an overworld location. Keep this conversion at the overlay boundary: the
// frozen save format still owns persistence, and a world save whose mapId is actually
// `overworld` is never reinterpreted as a town.
function townSavePosition(entry) {
  const town = entry?.runtime?.town;
  const point = entry?.runtime?.position?.();
  const cellPx = Number(town?.worldPxPerCell);
  const cells = Number(town?.cells);
  if (!town || town.id !== (entry.artId || entry.mapId) || !(cellPx > 0) || !(cells > 0)
      || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  if (point.x < 0 || point.y < 0 || point.x > cells * cellPx || point.y > cells * cellPx) return null;
  if (typeof entry.runtime.isInsideWalkable === 'function' && !entry.runtime.isInsideWalkable(point)) return null;
  return { mapId: entry.mapId, x: point.x / cellPx, y: point.y / cellPx, floor: 1 };
}

function townResumeAt(saved, mapId, firstEntry) {
  if (firstEntry || saved?.position?.mapId !== mapId) return '';
  // ACTS 2-5: a walk-in through one of that runtime's doors leaves the bundle's interior cell
  // (8,14) in the save, which is not a resume point. Only that runtime ever sets the marker.
  if (window.__QOK_ACTS_WALKIN__ === mapId) { window.__QOK_ACTS_WALKIN__ = null; return ''; }
  const x = Number(saved.position.x), y = Number(saved.position.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return '';
  return `&at=${encodeURIComponent(`${x},${y}`)}`;
}

function activeMapId(scene) {
  return scene?.currentMapId || playerState()?.position?.mapId || null;
}
// ACTS 2-5: which town PLATE an engine map id shows. Identity for every bundle town. A town the
// frozen bundle has no map for (Cinderwatch) is hosted on another town's engine map by
// acts-hifi/acts-runtime.js, which then answers here with the plate's own id. Without that
// runtime the hook is undefined and this is the identity.
function townArtId(mapId) {
  return window.__QOK_ACTS_TOWN_ART__?.(mapId) || mapId;
}

// Exact shell-cover contract. null means the scene is not one of this adapter's towns; false means
// it is one, but the matching iframe surface has not replaced and suppressed the legacy scene yet.
function townSurfaceReady(scene) {
  const mapId = activeMapId(scene);
  if (!TOWN_IDS.has(mapId)) return null;
  return Boolean(townEntry?.ready
    && townEntry.scene === scene
    && townEntry.mapId === mapId
    && townEntry.runtime
    && frame.contentWindow?.__ACT1_TOWN__ === townEntry.runtime
    && root.dataset.ready === 'true'
    && !root.hidden
    && suppressedScene === scene);
}

// For the shell cover's own deadline: true while this town's surface is still being brought up
// (an attempt is running, or one failed and is about to be tried again) and no failure has been
// shown. Every wait in enterTown() is bounded, so this ends in `ready` or in `lastError`.
function townSurfaceLoading(scene) {
  const mapId = activeMapId(scene);
  if (!TOWN_IDS.has(mapId)) return null;
  return !lastError && townSurfaceReady(scene) !== true;
}

function retryTownSurface(scene) {
  const mapId = activeMapId(scene);
  if (!TOWN_IDS.has(mapId)) return false;
  generation += 1;
  lastError = null;
  townEntry = null;
  root.dataset.ready = 'false';
  // Resolve a hung iframe navigation so its token-stale enterTown() can finish; the normal tick
  // starts one fresh attempt after entryPromise clears.
  frame.src = 'about:blank';
  return true;
}

function worldSceneActive() {
  return Boolean(phaserGame()?.scene?.isActive?.('WorldMapScene'));
}

// PAUSED IS NOT GONE, AND CONFUSING THE TWO COST THE PLAYER HER POSITION.
// Every shipped UI that sits on top of the world -- the shop and the menu both -- does
// `launch(<other scene>)` then `this.scene.pause()`, and a paused Phaser scene reports
// `isActive() === false`. tick()'s guard used to be `worldSceneActive()` alone, so opening a shop
// or a menu inside a hi-fi town dropped straight through to `releaseRoot()`: `frame.src` went to
// about:blank and the whole town runtime was destroyed. Closing the UI then re-entered from
// scratch and town.html spawned her on `startCell`, the arrival cell by the gate -- OWNER, build
// 64: "after opening a menu screen or shop screen the user snaps to near the entrance of the town
// but they need to be in the same position as they were and in the same location."
//
// The town's position lives in the iframe and nowhere else, so keeping the iframe ALIVE is the
// whole fix: suspended, hidden, not reloaded. Never widen this to "any scene is active" -- the
// point is that WorldMapScene itself is still the player's scene, merely stopped for a moment.
function worldScenePaused() {
  return Boolean(phaserGame()?.scene?.isPaused?.('WorldMapScene'));
}
function worldSceneLive() {
  return worldSceneActive() || worldScenePaused();
}

function prepareRoot() {
  root.hidden = false;
  document.body.classList.add('act1-hifi-active');
}

function suppressLegacyWorldRender(scene) {
  if (suppressedScene && suppressedScene !== scene) {
    suppressedScene.sys?.setVisible?.(true);
    suppressedScene.scene?.setVisible?.(true);
  }
  scene?.sys?.setVisible?.(false);
  scene?.scene?.setVisible?.(false);
  suppressedScene = scene;
}

function releaseRoot() {
  generation += 1;
  suppressedScene?.sys?.setVisible?.(true);
  suppressedScene?.scene?.setVisible?.(true);
  suppressedScene = null;
  entry = null;
  entryPromise = null;
  townEntry = null;
  lastError = null;
  townSuspended = false;
  pendingTownExit = null;
  townEntryFailures = 0;
  window.__ACT1_TOWN_VIEW__ = null;
  root.hidden = true;
  root.dataset.ready = 'false';
  document.body.classList.remove('act1-hifi-active');
  frame.src = 'about:blank';
  frame.blur();
  window.focus();
  if (document.activeElement === frame) {
    const previousTabIndex = document.body.getAttribute('tabindex');
    document.body.tabIndex = -1;
    document.body.focus({ preventScroll: true });
    if (previousTabIndex === null) document.body.removeAttribute('tabindex');
    else document.body.setAttribute('tabindex', previousTabIndex);
  }
}

/* ---- the healer charges in Greenhollow too ----------------------------------------------------
   OWNER, build 67: "healer needs to ask for a fee when the player needs healing and the player
   needs to be able to choose whether to pay and heal or cancel (menu popup). the fact that this is
   gone is a regression."

   Nothing is broken and nothing needs writing: `handleHealer()` already prices the heal, already
   refuses politely when the player is short, and already opens a confirm popup with Heal / Leave --
   `npc.healer.popupTitle` ("Shall I heal you?"), `.offer`, `.healOption`, `.leaveOption` are all in
   the frozen bundle, in every locale. The ONE reason none of it ever runs in the starting town is
   `HEALER_PRICES.greenhollow === 0`, and a price of zero takes the early-return branch that heals
   silently for free.

   So the fix is the price, not the flow, and the price is reachable: TypeScript's `private static`
   is a compile-time fiction, so the table is a plain static on the scene's constructor at runtime.
   Setting it here means the shipped confirm path runs exactly as it does in every other town --
   same prompt, same gold arithmetic, same save format -- rather than this file growing a second
   heal implementation, which is the fork every other service in this adapter is careful to avoid.

   3 G, below millbrook's 5 and Port Sapphire's 8, so the starting town stays the cheapest. */
const GREENHOLLOW_HEAL_PRICE = 3;
function patchHealerPrice(scene) {
  const table = scene?.constructor?.HEALER_PRICES;
  if (table && table.greenhollow === 0) table.greenhollow = GREENHOLLOW_HEAL_PRICE;
}

// The frozen transition writes destination x/y while currentMapId still names the source map,
// then loadMap() changes currentMapId without calling updatePosition(). Repair only that exact
// successful cross-map edge: the scene's loaded map and hero tile are the authority, while
// same-map floor loads, initial create/Continue, town-exit's already-correct position, and failed
// or partial loads remain untouched. The recovery shell's normal idle snapshot then persists the
// repaired live position even when the player does not take another step.
function syncPositionAfterSuccessfulMapLoad(scene, mapId, previousMapId) {
  if (typeof previousMapId !== 'string' || !previousMapId || previousMapId === mapId
      || typeof mapId !== 'string' || scene?.currentMapId !== mapId) return false;
  const state = playerState();
  const position = state?.position;
  const map = scene?.mapData;
  const x = scene?.heroTileX;
  const y = scene?.heroTileY;
  const floor = scene?.currentFloor ?? 1;
  if (!position || position.mapId !== previousMapId || !Array.isArray(map) || !map.length
      || !Number.isInteger(x) || !Number.isInteger(y) || y < 0 || y >= map.length
      || !Array.isArray(map[y]) || x < 0 || x >= map[y].length
      || !Number.isFinite(floor)) return false;
  try {
    if (typeof scene.updatePosition === 'function') scene.updatePosition();
    else state.position = { ...position, mapId, x, y, floor };
    return state.position?.mapId === mapId
      && state.position.x === x && state.position.y === y
      && (state.position.floor ?? 1) === floor;
  } catch (error) {
    console.warn('[act1-hifi] post-load position sync failed', error);
    return false;
  }
}

function callMapLoadWithPositionSync(scene, mapId, args, originalLoadMap) {
  const previousMapId = scene.currentMapId;
  const result = originalLoadMap.call(scene, mapId, ...args);
  const completed = value => {
    syncPositionAfterSuccessfulMapLoad(scene, mapId, previousMapId);
    installTownLoadingHold(scene);
    return value;
  };
  const failed = error => {
    installTownLoadingHold(scene);
    throw error;
  };
  if (result && typeof result.then === 'function') return result.then(completed, failed);
  return completed(result);
}

// Hold only the legacy update while its replacement town surface loads. Phaser's
// Systems.step still emits plugin/timer events; pausing the scene would stop those too.
// Phaser captures scene.update in sys.sceneUpdate at create(), so patch that live entrypoint.
// dq-tiles.js wraps the same entrypoint and brands it __a1m; retain that brand to avoid a
// wrapper-install loop. Check every tick because Phaser replaces the function on restart.
function installTownLoadingHold(scene) {
  const sys = scene?.sys;
  if (!sys || typeof sys.sceneUpdate !== 'function' || sys.sceneUpdate.__act1TownLoadingHold) return;
  const original = sys.sceneUpdate;
  function townLoadingUpdate(time, delta) {
    const mapId = activeMapId(this);
    const townReady = townEntry?.ready && townEntry.scene === this && townEntry.mapId === mapId;
    if (TOWN_IDS.has(mapId) && !townReady) return;
    return original.call(this, time, delta);
  }
  townLoadingUpdate.__act1TownLoadingHold = true;
  if (original.__a1m) townLoadingUpdate.__a1m = original.__a1m;
  sys.sceneUpdate = townLoadingUpdate;
}

// Full frozen strings for exactly intro.elder5 and npc.elder.greeting in EN/kana/kanji.
// Story audit 22 Dec 2026: the first words of the game must name the place the compass points at. That is Millbrook
// (Professor Sage's quest); the Misty Grotto, which these lines named first, is the last boss dungeon but one of Act 1.
const ELDER_DIRECTION_TEXT = new Map([
  [
    "Head east to the Darkfang Grotto first. Buy supplies at the shop before you leave. The fate of all knowledge rests with you!",
    "Go south to Millbrook first, and talk to Professor Sage. Buy supplies at the shop before you leave. The fate of all knowledge rests with you!"
  ],
  [
    "まずは ひがしの きりのどうくつへ むかえ。おみせで じゅんびしてから でかけるのじゃぞ。ちしきの うんめいは おまえに かかっておる！",
    "まずは みなみの ミルブルックへ いって、セージせんせいに はなすのじゃ。おみせで じゅんびしてから でかけるのじゃぞ。ちしきの うんめいは おまえに かかっておる！"
  ],
  [
    "まずは 東の 霧の洞窟へ 向かえ。お店で 準備してから 出かけるのじゃぞ。知識の 運命は お前に かかっておる！",
    "まずは 南の ミルブルックへ 行って、セージ先生に 話すのじゃ。お店で 準備してから 出かけるのじゃぞ。知識の 運命は お前に かかっておる！"
  ],
  [
    "Be safe, hero. Head east toward the Darkfang Grotto. Defeat its guardian to prove your worth and open the path to the Crystal Cave!",
    "Be safe, hero. First talk to Professor Sage in Millbrook, to the south. When you are strong enough, beat the Giant Toad in the Misty Grotto. That opens the path to the Crystal Cave!"
  ],
  [
    "きをつけるのじゃ ゆうしゃよ。ひがしの きりのどうくつへ むかうのじゃ。ボスを たおせば すいしょうのどうくつへの みちが ひらくぞ！",
    "きをつけるのじゃ ゆうしゃよ。まずは みなみの ミルブルックで セージせんせいに はなすのじゃ。つよく なったら きりのどうくつの おおガエルを たおせ。 すいしょうのどうくつへの みちが ひらくぞ！"
  ],
  [
    "気をつけるのじゃ 勇者よ。東の 霧の洞窟へ 向かうのじゃ。ボスを 倒せば 水晶の洞窟への 道が 開くぞ！",
    "気をつけるのじゃ 勇者よ。まずは 南の ミルブルックで セージ先生に 話すのじゃ。強く なったら 霧の洞窟の 大ガエルを 倒せ。 水晶の洞窟への 道が 開くぞ！"
  ]
]);
function patchElderDirection(scene) {
  if (!scene || typeof scene.showMessage !== 'function' || scene.showMessage.__act1ElderDirection) return;
  const original = scene.showMessage;
  function elderDirectionMessage(...args) {
    if (ELDER_DIRECTION_TEXT.has(args[0])) args[0] = ELDER_DIRECTION_TEXT.get(args[0]);
    return original.apply(this, args);
  }
  elderDirectionMessage.__act1ElderDirection = true;
  scene.showMessage = elderDirectionMessage;
}

function patchScene(scene) {
  patchElderDirection(scene);
  installTownLoadingHold(scene);
  patchHealerPrice(scene);
  if (!scene || scene.__act1HifiPreservedPatch) return;
  const originalUpdate = scene.update;
  const originalLoadMap = scene.loadMap;
  // Leave scene.update itself intact; installTownLoadingHold guards Phaser's captured callback.
  scene.update = originalUpdate;
  scene.loadMap = function preservedAct1LoadMap(mapId, ...args) {
    if (TOWN_IDS.has(mapId)) prepareRoot();
    return callMapLoadWithPositionSync(this, mapId, args, originalLoadMap);
  };
  scene.__act1HifiPreservedPatch = { revision: REVISION, originalUpdate, originalLoadMap };
}

function nearestRoute(cell, preferredId) {
  const corridors = manifest.pathConstraints.corridors;
  const candidates = corridors.flatMap(corridor => corridor.semanticCells.map((candidate, index) => ({
    corridor,
    index,
    distance: Math.hypot(candidate.x - cell.x, candidate.y - cell.y),
    preferred: corridor.id === preferredId ? 0 : 1,
  })));
  candidates.sort((a, b) => a.distance - b.distance || a.preferred - b.preferred);
  const requested = SEARCH.get('act1Route');
  if (requested) {
    const corridor = corridors.find(candidate => candidate.id === requested);
    if (!corridor) throw new Error(`unknown Act 1 route: ${requested}`);
    const index = corridor.semanticCells.reduce((best, candidate, candidateIndex) => (
      Math.hypot(candidate.x - cell.x, candidate.y - cell.y)
        < Math.hypot(corridor.semanticCells[best].x - cell.x, corridor.semanticCells[best].y - cell.y)
        ? candidateIndex : best
    ), 0);
    return { corridor, index };
  }
  return candidates[0];
}

function routePointAtIndex(route, semanticIndex, semanticCount) {
  const total = route.waypoints.slice(1).reduce((sum, point, index) => (
    sum + Math.hypot(point.x - route.waypoints[index].x, point.y - route.waypoints[index].y)
  ), 0);
  const wanted = total * semanticIndex / Math.max(1, semanticCount - 1);
  let traversed = 0;
  for (let index = 1; index < route.waypoints.length; index += 1) {
    const from = route.waypoints[index - 1];
    const to = route.waypoints[index];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (traversed + length >= wanted || index === route.waypoints.length - 1) {
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, (wanted - traversed) / length));
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    }
    traversed += length;
  }
  return { ...route.waypoints.at(-1) };
}

function runtimeQuery(routeId) {
  const query = new URLSearchParams({ route: routeId });
  if (playerState()?.storyFlags?.['boss.giantToad.defeated']) query.set('crystalGate', 'open');
  for (const [outer, inner] of FORWARDED_QUERY) {
    if (SEARCH.has(outer)) query.set(inner, SEARCH.get(outer) || '1');
  }
  return query;
}

function waitForRuntime(token) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const poll = () => {
      if (token !== generation) return reject(new Error('superseded Act 1 runtime load'));
      const runtime = frame.contentWindow?.__ACT1_HIFI_G1__;
      if (runtime?.assetsReady && frame.contentDocument?.body?.dataset.ready === 'true') return resolve(runtime);
      if (performance.now() - started > 30_000) return reject(new Error('Act 1 runtime load timed out'));
      requestAnimationFrame(poll);
    };
    poll();
  });
}

async function alignRuntime(runtime, corridor, semanticIndex) {
  const route = runtime.activeNavigationRoute;
  const point = routePointAtIndex(route, semanticIndex, corridor.semanticCells.length);
  runtime.state.position = point;
  runtime.state.semanticIndex = semanticIndex;
  runtime.state.cell = { ...corridor.semanticCells[semanticIndex] };
  runtime.state.minSemanticIndex = semanticIndex;
  runtime.state.maxSemanticIndex = semanticIndex;
  const stage = frame.contentDocument.querySelector('#stage');
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  runtime.camera.x = point.x - width / (2 * runtime.camera.zoom);
  runtime.camera.y = point.y - height / (2 * runtime.camera.zoom) + 40;
  await runtime.ensureVisibleAssets({
    left: runtime.camera.x,
    top: runtime.camera.y,
    right: runtime.camera.x + width / runtime.camera.zoom,
    bottom: runtime.camera.y + height / runtime.camera.zoom,
  }, true);
  runtime.streamStats.visibleAssetMisses = 0;
  runtime.streamStats.visibleDetailMisses = 0;
  runtime.streamStats.visibleDetailMissRegionIds = {};
  runtime.streamStats.frameSamples = 0;
  runtime.streamStats.maxFrameMs = 0;
  runtime.streamStats.overBudgetFrames = 0;
  runtime.streamStats.maxFrameWorkMs = 0;
  runtime.streamStats.overBudgetFrameWork = 0;
}

function localizeRuntime() {
  const doc = frame.contentDocument;
  const Z = window.__QOK?.Z || (key => key);
  const labels = ['menu.status', 'menu.items', 'menu.equip', 'menu.settings'];
  [...doc.querySelectorAll('.nav-item')].forEach((item, index) => {
    const label = Z(labels[index]);
    const text = [...item.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
    if (text) text.nodeValue = label;
    item.setAttribute('role', 'button');
    item.tabIndex = 0;
    item.style.cursor = 'pointer';
    const open = () => document.querySelector(`#fieldTabs [data-fi="${index}"]`)?.click();
    item.addEventListener('click', open);
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') open();
    });
  });
}

async function enterAct1(scene) {
  const token = ++generation;
  prepareRoot();
  suppressLegacyWorldRender(scene);
  root.dataset.ready = 'false';
  manifest ||= await fetch(MANIFEST_URL).then(response => {
    if (!response.ok) throw new Error(`Act 1 manifest ${response.status}`);
    return response.json();
  });
  if (manifest.revision !== 11) throw new Error(`unexpected Act 1 manifest revision ${manifest.revision}`);
  const state = playerState();
  if (!state) throw new Error('Act 1 player state is not ready');
  const position = state.position || { x: 60, y: 340 };
  const selected = nearestRoute(position, state.act1HifiRouteId);
  const query = runtimeQuery(selected.corridor.id);
  const loaded = new Promise((resolve, reject) => {
    frame.onload = resolve;
    frame.onerror = () => reject(new Error('Act 1 runtime iframe failed to load'));
  });
  frame.src = `${RUNTIME_URL.href}?${query}`;
  await loaded;
  const runtime = await waitForRuntime(token);
  if (token !== generation || activeMapId(scene) !== 'overworld') return;
  await alignRuntime(runtime, selected.corridor, selected.index);
  localizeRuntime();
  entry = {
    scene,
    runtime,
    ready: true,
    routeId: runtime.activeCorridor.id,
    semanticIndex: runtime.state.semanticIndex,
    commits: runtime.state.commits,
    routeSwitches: runtime.state.routeSwitches,
    semanticCommits: 0,
    parentTransitions: 0,
  };
  state.act1HifiRouteId = entry.routeId;
  lastError = null;
  root.dataset.ready = 'true';
  frame.contentWindow.focus();
}

// The town frame deliberately owns no translations and no map transitions. It posts intent and
// this side, which can see `window.__QOK` and the live Phaser scene, performs it.
addEventListener('message', event => {
  const data = event.data;
  if (!data || event.source !== frame.contentWindow || !townEntry) return;
  if (data.type === 'act1-town-strings-request') {
    // Answer the whole table in one message so the town never has to paint English first. Missing
    // keys come back from the shipped i18n as the key itself (or as `[key]`); the town treats
    // either as "no translation" and keeps its bundled English rather than showing a raw dotted key.
    const translate = window.__QOK?.Z;
    if (typeof translate !== 'function') return;
    const strings = {};
    for (const k of data.keys || []) {
      try {
        const v = translate(k);
        strings[k] = untranslated(k, v) ? (bundlePredates(k) ?? v) : v;
      } catch (e) {}
    }
    frame.contentWindow.postMessage({ type: 'act1-town-strings', strings }, '*');
    return;
  }
  if (data.type === 'act1-town-interact') {
    const scene = townEntry.scene;
    const town = townEntry.runtime?.town;
    const npc = town?.npcs?.find(candidate => candidate.id === data.npc);
    if (!townEntry.ready || townEntry.artId !== data.town || town?.id !== data.town
        || activeMapId(scene) !== townEntry.mapId || !npc) return;
    if (typeof scene.handleNpcInteraction === 'function') {
      // The frozen engine owns quest offers/progress/rewards and progressive dialogue.
      // Acknowledge ownership even when busy, so the frame never leaves a second box pending.
      frame.contentWindow.postMessage({ type: 'act1-town-parent-dialogue', npc: npc.id }, '*');
      const now = performance.now();
      if (shippedUiBusy(scene) || worldScenePaused() || scene.questOverlayOpen
          || scene.itemOverlayOpen || scene.warpOverlayOpen || scene.midCrystalOverlayOpen
          || now < (townEntry.npcNextAt || 0)) return;
      townEntry.npcNextAt = now + 300;
      scene.handleNpcInteraction(npc);
      if (scene.showingMessage) {
        townEntry.npcDialogueFocus = true;
        window.focus?.(); // Existing Phaser Enter listener owns progressive dialogue.
      }
      postTownChrome(true);
      return;
    }
    // `__QOK.Z` is the shipped i18n function, so the player reads dialogue in the locale they
    // chose. The frame's bundled English is only what shows for the frame it takes to reply.
    const translate = window.__QOK?.Z;
    if (typeof translate !== 'function') return;
    // THIS is the reply the box actually renders, and it is why the bulk-strings fix alone did not
    // show up: town.html's `act1-town-text` branch takes `data.name` as given, so a raw
    // `[npc.villager2.name]` from here lands straight on screen no matter how careful the cache is.
    // Both paths go through the same untranslated() test now.
    const localise = key => {
      if (!key) return undefined;
      const v = translate(key);
      return untranslated(key, v) ? (bundlePredates(key) ?? undefined) : v;
    };
    frame.contentWindow.postMessage({
      type: 'act1-town-text', npc: data.npc,
      name: localise(data.nameKey),                       // undefined -> the town uses its own name
      text: localise(data.dialogueKey),
    }, '*');
    return;
  }
  if (data.type === 'act1-town-service') {
    // The iframe can only act on the live town entry that owns this message. In particular,
    // never let a stale frame save a different town's position after a transition or reload.
    // The Phaser scene remains the single owner of shop, healer and save state. The shipped
    // ui-overhaul mirrors those live screens in DOM above the hi-fi frame, so prices, inventory
    // and save format stay unified without revealing the suppressed legacy town. tick() puts the
    // town back when the shipped UI is finished.
    const scene = townEntry.scene;
    const translate = window.__QOK?.Z;
    const state = window.__QOK?.state?.();
    if (!townEntry.ready || townEntry.artId !== data.town
        || townEntry.runtime?.town?.id !== data.town || activeMapId(scene) !== townEntry.mapId
        || !['shop', 'healer', 'save'].includes(data.kind)) return;
    suspendTownOverlay();
    try {
      if (data.kind === 'shop') {
        phaserGame()?.scene?.getScene?.('WorldMapScene');
        scene.scene.launch('ShopScene', { shopId: data.shopId });
        scene.scene.pause();
      } else if (data.kind === 'healer') {
        scene.handleHealer();
      } else if (data.kind === 'save') {
        const position = townSavePosition(townEntry);
        if (!position || !state?.player?.state || typeof state.saveGame !== 'function') {
          restoreTownOverlay();
          return;
        }
        // Set only the position envelope. The native save still serializes the complete live
        // player object, including quests, inventory, equipment and settings.
        state.player.state.position = position;
        state?.saveGame?.();
        state?.player?.fullHeal?.();
        // The native save keeps the existing service semantics (it serializes HP before the
        // service's full-heal), while the crash-recovery checkpoint represents the live state
        // after that heal. The iframe supplied `position` was already checked against its full
        // foot-disc walkable authority above; pass that exact town-local point to QOK so its
        // periodic engine snapshot cannot replace it with the frozen world's stale 8,14 tile.
        const recovery = window.__QOK_RECOVERY__;
        if (typeof recovery?.syncSnapshot === 'function') {
          const synced = recovery.syncSnapshot('town-save', {
            validated: true,
            townId: position.mapId,
            position,
          });
          if (!synced) console.warn('[act1-hifi-town] recovery town snapshot was not accepted');
        }
        if (typeof translate === 'function') scene.showMessage?.(translate('npc.savePoint'));
        scene.updateHUD?.();
      }
    } catch (error) {
      lastError = error.stack || error.message;
      console.error('[act1-hifi-town] service', data.kind, error);
      restoreTownOverlay();
    }
    return;
  }
  if (data.type === 'act1-town-exit-start') { beginOverworldFade(); return; }
  if (data.type === 'act1-town-exit') {
    // A menu or the shop can be opened from the parent's tab bar during the town's 300 ms fade
    // hold; the town is then SUSPENDED (WorldMapScene paused under MenuScene/ShopScene) but still
    // alive, and tearing it down under a paused scene is untested ground. Park the exit and let
    // restoreTownOverlay() -- the one place a suspended town comes back -- run it.
    if (townSuspended) { pendingTownExit = data; return; }
    handleTownExit(data);
  }
});

// Keep existing scene updates alive while decoded base images replace safe relief.
const EXIT_ART_TIMEOUT_MS=5000;
function waitForVisibleBase(scene,target){
  const started=performance.now();
  const status=window.__ACT1_EXIT_ART__={status:'WAITING',target,started,coverage:null};
  return new Promise(resolve=>{
    let done=false,consecutive=0,raf=0,timer=0;
    const finish=(state,reason)=>{if(done)return;done=true;cancelAnimationFrame(raf);clearTimeout(timer);
      status.status=state;status.reason=reason;status.elapsedMs=performance.now()-started;
      overworldFade.textContent='';resolve(status);};
    timer=setTimeout(()=>finish('DEGRADED','visible-base-timeout'),EXIT_ART_TIMEOUT_MS);
    const tick=()=>{
      if(scene.currentMapId!==target){finish('CANCELLED','map-changed');return;}
      try{
        status.coverage=window.__A1_VISIBLE_BASE_COVERAGE__?.(scene)||{ready:false,reason:'coverage-api-unavailable'};
        consecutive=status.coverage.ready?consecutive+1:0;
        if(consecutive>=2){finish('READY','two-ready-frames');return;}
        if(performance.now()-started>=800){
          const state=playerState();overworldFade.textContent=state?.locale==='ja'?(state.kanjiMode?'読み込み中…':'よみこみちゅう…'):'Loading…';
        }
        raf=requestAnimationFrame(tick);
      }catch(error){finish('DEGRADED','coverage-error');status.error=String(error);}
    };
    raf=requestAnimationFrame(tick);
  });
}
function holdTownExitInput(scene){
  const keyboard=scene.input?.keyboard,enabled=keyboard?.enabled;
  const pointer=overworldFade.style.pointerEvents,zIndex=overworldFade.style.zIndex;
  let stopped=false,raf=0;
  overworldFade.style.pointerEvents='auto';overworldFade.style.zIndex='250';
  const clear=()=>{
    if(keyboard){keyboard.enabled=false;keyboard.resetKeys?.();}
    const stick=window.__DQ_STICK__;if(stick){stick.x=0;stick.y=0;stick.m=0;}
  };
  const tick=()=>{if(stopped)return;clear();raf=requestAnimationFrame(tick);};tick();
  return ()=>{if(stopped)return;stopped=true;cancelAnimationFrame(raf);clear();
    if(keyboard)keyboard.enabled=enabled;
    overworldFade.style.pointerEvents=pointer;overworldFade.style.zIndex=zIndex;overworldFade.textContent='';};
}
function finishTownExit(scene,target,loaded,restoreInput){
  const release=()=>{try{releaseOverworldFade();}finally{setTimeout(restoreInput,300);}};
  if(!loaded){window.__ACT1_EXIT_ART__={status:'DEGRADED',reason:'loadMap-error'};release();return;}
  try{waitForVisibleBase(scene,target).then(release,()=>{window.__ACT1_EXIT_ART__={status:'DEGRADED',reason:'wait-error'};release();});}
  catch(error){window.__ACT1_EXIT_ART__={status:'DEGRADED',reason:'wait-error',error:String(error)};release();}
}
let pendingTownExit = null;
function handleTownExit(data) {
  // Same sequence the shipped town edge-exit uses: set the id, floor and hero tile, then load.
  const scene = townEntry.scene;
  const target = data.targetMapId || 'overworld';
  clearTimeout(exitStartWatchdog);
  // Hold the screen black BEFORE releaseRoot() tears the town frame down -- see holdOverworldFade()
  // for why this has to happen first rather than as part of the fade-out below.
  holdOverworldFade();
  const restoreInput=holdTownExitInput(scene);
  let loaded=false;
  // Everything between the hold and the release runs under `finally`: a throw anywhere in here
  // (loadMap is wrapped three deep, releaseRoot juggles focus) used to leave the veil at opacity 1
  // for the rest of the session -- a black field with a live HUD, and no way back but a relaunch.
  try {
    releaseRoot();
    scene.currentMapId = target;
    scene.currentFloor = 1;
    if (Number.isFinite(data.toX)) scene.heroTileX = data.toX;
    if (Number.isFinite(data.toY)) scene.heroTileY = data.toY;
    const state = playerState();
    if (state?.position) {
      state.position.mapId = target;
      if (Number.isFinite(data.toX)) state.position.x = data.toX;
      if (Number.isFinite(data.toY)) state.position.y = data.toY;
    }
    scene.loadMap(target);
    // FACING CONTINUITY, leaving. `state.facing` at the moment she crossed the mouth already says
    // which way that was (town.html's exit-crossing block posts it) -- map it back onto the
    // overworld's heroDir so she keeps walking the direction she was already going, instead of
    // facing whichever way she faced BEFORE she ever entered the town (usually up, back into the
    // door she just walked out of -- the bug this fixes). Applied AFTER loadMap(), the same order
    // dq-tiles.js's dungeon-arrival rescue uses for its own post-load facing (a1dApply,
    // public/dq-tiles.js ~3200): loadMap() repositions `scene.hero`, it does not replace it, so this
    // repaints the SAME sprite loadMap just placed. heroDir alone is state, not a picture -- the
    // bundle only redraws the hero's frame on a move -- so setFrame(heroDir*3) has to be called
    // here too, or she stands at the mouth facing whichever way her last overworld step left her.
    const facingDir = FACING_TO_HERO_DIR[data.facing];
    if (facingDir !== undefined) {
      const paintFacing = () => {
        try {
          scene.heroDir = facingDir;
          if (scene.hero && typeof scene.hero.setFrame === 'function') scene.hero.setFrame(facingDir * 3);
        } catch (error) { /* display-only: never let this break the transition itself */ }
      };
      paintFacing();
      // Belt-and-braces: the overworld does not rebuild the hero synchronously inside loadMap() the
      // way the dungeon rescue's caller does, so reapply once on the next frame in case anything
      // else (a scene event loadMap fires synchronously) repaints the hero after this line runs.
      requestAnimationFrame(paintFacing);
    }
    lifetimeStats.parentTransitions += 1;
    loaded=true;
  } finally {
    // Timeout is explicitly DEGRADED, never a QA pass; release remains bounded after errors.
    finishTownExit(scene,target,loaded,restoreInput);
  }
}

/* ---- the two keys the frozen bundle predates -------------------------------------------------
   `npc.villager1.name` and `npc.villager2.name` exist in src/i18n/locales/{en,ja,jaKanji}.ts and
   are NOT in dist/assets/index-*.js: the bundle was frozen before they were added, and it cannot be
   rebuilt. The shipped translate therefore answers `[npc.villager2.name]`, which the town used to
   print verbatim onto a villager's dialogue box (OWNER, build 66: "Villager names show system
   text"). town.html now rejects a bracketed answer and falls back to the name authored in its own
   JSON, which fixes English on its own -- but that fallback is English-only, and a Japanese player
   would have read a Japanese line under the name "Villager".

   So the 24 keys the bundle DOES carry are still answered by the shipped i18n, unchanged, and only
   these two are filled in here, with the same three strings the locale files already hold. This is
   a BRIDGE, not a second home for translations: when the bundle is next rebuilt these keys resolve
   on their own and `bundlePredates` returns null for them without any code change, because it is
   only ever consulted when the shipped translate has already said it does not know the key. */
const BUNDLE_PREDATES = {
  'npc.villager1.name': { en: 'Villager', ja: 'むらびと', jaKanji: '村人' },
  'npc.villager2.name': { en: 'Villager', ja: 'むらびと', jaKanji: '村人' },
};
function untranslated(key, value) {
  return !value || value === key
    || (typeof value === 'string' && value.charAt(0) === '[' && value.charAt(value.length - 1) === ']');
}
function bundlePredates(key) {
  const row = BUNDLE_PREDATES[key];
  // ACTS 2-5: texts of a hosted town (acts-hifi manifest `strings`, EN / kana / kanji).
  if (!row) return window.__QOK_ACTS_TEXT__?.(key) ?? null;
  const st = playerState();
  if (st?.locale !== 'ja') return row.en;
  return st?.kanjiMode ? row.jaKanji : row.ja;
}

/* ---- parent chrome -> town frame -------------------------------------------------------------
   Two things the town frame cannot work out for itself:

   1. The control-orientation setting (left / center / right) lives on the parent's <body> as a
      ctrl-* class, written by index.html from localStorage.
   2. The real safe-area insets. `env(safe-area-inset-*)` inside a same-origin iframe is not the
      root scroller's and reads 0, so the town pad's own `calc(18px + env(...))` was measuring
      nothing. ui-overhaul.js already probes the true values and publishes __QOK_SAFE__.

   Without both, the pad sat bottom-left 18px up while the overworld and dungeon stick sat
   bottom-right above the tab bar -- and the parent's #fieldTabs bar (z-index 90) covers this
   iframe (z-index 70), so the pad's lower half was not reachable at all. Observed on device
   2026-08-06. */
const CTRL_CLASSES = ['ctrl-left', 'ctrl-center', 'ctrl-right'];
let lastChromeSig = '';

function currentChrome() {
  const cls = CTRL_CLASSES.find(c => document.body.classList.contains(c)) || 'ctrl-right';
  const safe = window.__QOK_SAFE__ || {};
  return {
    type: 'act1-town-chrome',
    ctrl: cls.slice(5),
    // The town hides its own pad for its own dialogue box, but it cannot see the SHIPPED message
    // box drawn over it. Forward that, so one text box on screen means one set of controls hidden
    // whichever surface drew it. postTownChrome() only posts on a real change, so this rides the
    // existing signature and costs nothing per frame.
    dialogue: Boolean(worldScene()?.showingMessage),
    inputBlocked: townSuspended || worldScenePaused() || shippedUiBusy(worldScene()),
    safeBottom: Number(safe.bottom) || 0,
    safeLeft: Number(safe.left) || 0,
    safeRight: Number(safe.right) || 0,
  };
}

/* Called every frame while the town is up. It compares a signature and only posts on a real
   change, which also covers the ordering problem: ui-overhaul.js measures the insets over the
   first ~1s, so they are usually still 0 at the moment the frame reports ready. */
function postTownChrome(force) {
  const win = frame.contentWindow;
  if (!win || root.hidden) return;
  const chrome = currentChrome();
  if (townEntry?.npcDialogueFocus && !chrome.dialogue && !townSuspended && worldSceneActive()) {
    townEntry.npcDialogueFocus = false;
    win.focus?.(); // Only return focus after a dialogue whose keyboard ownership we took.
  }
  const sig = JSON.stringify(chrome);
  if (!force && sig === lastChromeSig) return;
  lastChromeSig = sig;
  win.postMessage(chrome, '*');
}

/* ---- town -> field HUD seam -------------------------------------------------------------------
   The parent's field HUD used to be hidden outright while a town was up, so Port Sapphire showed
   no HP bar, no minimap and no compass where the overworld and every dungeon show all three
   (owner, on device 2026-08-06).

   It could not simply be un-hidden. ui-overhaul.js draws its minimap from `wm.mapData` and
   `wm.heroTileX/Y`, and during town play BOTH are wrong: the Phaser map for portSapphire is a
   16x16 stub, and the hero tile is only written back on exit, so the dot would sit wherever the
   player entered -- frequently outside the 16 rows entirely. The hi-fi town is a different world
   (65 cells at 16 world px, collision from a polygon authority, no tile grid at all).

   So the town publishes its own view instead. `walkable` is passed BY REFERENCE -- it is ~490 kB
   and the consumer only rasterises it once per town id. */
let townSuspended = false;

function publishTownView() {
  const runtime = townEntry?.runtime;
  if (!runtime || townSuspended) { window.__ACT1_TOWN_VIEW__ = null; return; }
  const town = runtime.town;
  const cellPx = town.worldPxPerCell;
  const pos = runtime.position();
  window.__ACT1_TOWN_VIEW__ = {
    id: town.id,
    nameKey: town.nameKey,
    cells: town.cells,
    world: town.cells * cellPx,
    walkable: runtime.walkable,
    hero: { x: pos.x, y: pos.y },
    facing: runtime.state?.facing || 'down',
    // Cells, in the same space as `hero` once multiplied by cellPx.
    exit: town.exit?.cell || null,
    shop: town.shopCounter || null,
    save: town.savePoint || null,
    npcs: (town.npcs || []).map(n => n.cell),
    cellPx,
  };
}

function suspendTownOverlay() {
  townSuspended = true;
  // The shipped DOM UI already renders the live shop/healer screens at z-index 200, and the
  // field HUD renders save confirmation. Keep the hi-fi town frame as the backdrop while those
  // screens are open. Hiding it and revealing the suppressed Phaser WorldMapScene briefly showed
  // the retired procedural town animation behind the healer dialog. `postTownChrome(true)` blocks
  // the iframe's own prompt/input; the legacy scene stays suppressed until restoreTownOverlay().
  postTownChrome(true);
  window.__ACT1_TOWN_VIEW__ = null;
}

function restoreTownOverlay() {
  townSuspended = false;
  if (!townEntry) return;
  if (pendingTownExit) {
    // The exit crossed while a menu or the shop was up (see the act1-town-exit branch): the town
    // never needs to come back, it is being left. Run the parked exit now that the scene is live.
    const parked = pendingTownExit; pendingTownExit = null;
    handleTownExit(parked);
    return;
  }
  prepareRoot();
  suppressLegacyWorldRender(townEntry.scene);
  root.dataset.ready = 'true';
  postTownChrome(true);
  frame.contentWindow?.focus?.();
}

function shippedUiBusy(scene) {
  return Boolean(phaserGame()?.scene?.isActive?.('ShopScene'))
    || Boolean(scene?.showingMessage)
    || Boolean(scene?.healerOverlayOpen);
}

// Only the actual GameState.newGame() call grants this in-memory opening intent. Missing town
// flags also occur in older Continue saves, so they cannot identify New Game. The hook is installed
// from tick before a player can reach the title actions; New Game+ still delegates through
// newGame(), preserving its existing first-entry behavior. The intent stays live across an iframe
// failure/retry and is consumed only after the Greenhollow surface is ready.
let freshGreenhollowOpeningPending = false;
function installNewGameOpeningHook() {
  const gameState = window.__GAME_STATE__;
  if (!gameState || typeof gameState.newGame !== 'function' || gameState.newGame.__act1OpeningIntent) return;
  const original = gameState.newGame;
  function markActualNewGame(...args) {
    const result = original.apply(this, args);
    freshGreenhollowOpeningPending = true;
    return result;
  }
  markActualNewGame.__act1OpeningIntent = true;
  gameState.newGame = markActualNewGame;
}
// A successful Continue is not a new playthrough. Some legacy saves have no `intro.done`, so
// the frozen WorldMapScene would replay its New-Game Elder narration when such a save starts in
// Greenhollow. Wrap the title's actual Continue confirmation and, only around its loadGame call,
// mark that one story flag after the CURRENT loader returns true. The recovery overlay temporarily
// wraps loadGame too and overlays its fresher player snapshot before returning; wrapping the
// current function here means the marker lands after that overlay but before confirmTitle starts
// WorldMapScene. A bare loadGame hook would run too early and could be overwritten by the snapshot.
function installContinueIntroMigrationHook() {
  const scene = phaserGame()?.scene?.getScene?.('TitleScene');
  if (!scene || typeof scene.confirmTitle !== 'function'
      || scene.confirmTitle.__act1ContinueIntroMigration) return;
  const originalConfirmTitle = scene.confirmTitle;
  function confirmTitleWithContinueMigration(...args) {
    const action = this?.mode === 'title'
      ? this.menuItems?.[this.selectedIndex]?.getData?.('action') : null;
    if (action !== 'continue') return originalConfirmTitle.apply(this, args);

    const state = gameState();
    const originalLoadGame = state?.loadGame;
    if (!state || typeof originalLoadGame !== 'function') {
      return originalConfirmTitle.apply(this, args);
    }
    function markSuccessfulContinue(...loadArgs) {
      const loaded = originalLoadGame.apply(this, loadArgs);
      if (loaded) {
        // A later Continue replaces the active playthrough, even if a prior New Game's town
        // iframe failed before its one-shot opening was consumed.
        freshGreenhollowOpeningPending = false;
        const flags = state.player?.state?.storyFlags;
        if (flags && typeof flags === 'object') flags['intro.done'] = true;
      }
      return loaded;
    }
    markSuccessfulContinue.__act1ContinueIntroMigration = true;
    state.loadGame = markSuccessfulContinue;
    try {
      return originalConfirmTitle.apply(this, args);
    } finally {
      // Recovery restores its own one-shot wrapper before returning. Do not replace that
      // intentional restoration; restore only when our wrapper still owns the slot.
      if (state.loadGame === markSuccessfulContinue) state.loadGame = originalLoadGame;
    }
  }
  confirmTitleWithContinueMigration.__act1ContinueIntroMigration = true;
  scene.confirmTitle = confirmTitleWithContinueMigration;
}
const townOpenedFlag = mapId => `act1.townOpened.${mapId}`;
function isFirstTownEntry(mapId) {
  return mapId === 'greenhollow' && freshGreenhollowOpeningPending;
}
function markTownOpened(mapId) {
  const flags = playerState()?.storyFlags;
  if (flags) flags[townOpenedFlag(mapId)] = true;
}

// A failed iframe navigation does not reliably emit `error` in WebKit. Bound it independently of
// the shell cover so an ordinary walk-in (where the save-load cover is normally hidden) still
// reaches the visible Retry state. Generation polling also settles a superseded navigation; the
// identity checks in finish() keep its cleanup from removing a newer attempt's handlers.
const TOWN_NAV_TIMEOUT_MS = 12_000;
// SLOW IS NOT FAILED (build 97, a simulator on a Mac at load average 300-430). One missed 12 s
// navigation, or a town runtime that needed more than its 5 s to come up, went straight to "The area
// could not finish loading." A failed attempt is now tried again by itself, each time with twice
// the budget (12 s, 24 s, 48 s; 5 s, 10 s, 20 s), and only the third failure in a row is shown. The
// count is kept through the player's own Retry, so a device that is slow today is not put back on
// the short budget, and it is cleared when a town opens or she leaves.
const TOWN_ENTRY_ATTEMPTS = 3;
let townEntryFailures = 0;
function townEntryScale() { return 2 ** Math.min(townEntryFailures, 3); }
function waitForTownNavigation(token, timeoutMs = TOWN_NAV_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (complete, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (frame.onload === loaded) frame.onload = null;
      if (frame.onerror === failed) frame.onerror = null;
      complete(value);
    };
    const loaded = () => finish(resolve);
    const failed = () => finish(reject, new Error('town runtime iframe failed to load'));
    const checkOwner = () => {
      if (settled) return;
      if (token !== generation) {
        finish(reject, new Error('superseded town runtime load'));
        return;
      }
      requestAnimationFrame(checkOwner);
    };
    const timer = setTimeout(() => {
      finish(reject, new Error('town runtime iframe load timed out'));
    }, timeoutMs);
    frame.onload = loaded;
    frame.onerror = failed;
    requestAnimationFrame(checkOwner);
  });
}

async function enterTown(scene, mapId) {
  const token = ++generation;
  const state = playerState();
  prepareRoot();
  suppressLegacyWorldRender(scene);
  root.dataset.ready = 'false';
  const first = isFirstTownEntry(mapId);
  // FACING CONTINUITY, entering. `scene.heroDir` is still the overworld's -- read it before the
  // frame's src ever changes -- so a player who just walked north through the door arrives facing
  // the way she walked, not hard-coded 'down' as this used to be. `firstEntryFacing` still wins on
  // the opening (town.html's own precedence), so this is a no-op there.
  const facingWord = HERO_DIR_TO_FACING[scene.heroDir] || 'down';
  const resumeAt = townResumeAt(state, mapId, first);
  const scale = townEntryScale();
  const loaded = waitForTownNavigation(token, TOWN_NAV_TIMEOUT_MS * scale);
  const artId = townArtId(mapId);
  frame.src = `${TOWN_URL.href}?town=${encodeURIComponent(artId)}${first ? '&first=1' : ''}${resumeAt}`
    + `&facing=${facingWord}`;
  await loaded;
  // The town runtime has no corridor to align to and no semantic route to commit, so there is
  // nothing to wait for beyond its own readiness flag.
  const win = frame.contentWindow;
  for (let attempt = 0; attempt < 200 * scale; attempt += 1) {
    if (token !== generation) return;
    if (win.__ACT1_TOWN__) break;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  if (token !== generation || activeMapId(scene) !== mapId) return;
  if (!win.__ACT1_TOWN__) throw new Error(`town runtime ${mapId} did not become ready`);
  townEntry = { scene, mapId, artId, runtime: win.__ACT1_TOWN__, ready: true };
  townEntryFailures = 0;
  if (first) {
    markTownOpened(mapId);             // only now: the opening was actually rendered
    freshGreenhollowOpeningPending = false;
  }
  lastError = null;
  root.dataset.ready = 'true';
  lastChromeSig = '';
  postTownChrome(true);
  frame.contentWindow.focus();
}

function releaseInput(runtime) {
  runtime.touch.x = 0;
  runtime.touch.y = 0;
  for (const key of MOVE_KEYS) {
    frame.contentWindow.dispatchEvent(new KeyboardEvent('keyup', { key }));
  }
}

function syncHud(runtime) {
  const state = playerState();
  const Z = window.__QOK?.Z || (key => key);
  const status = frame.contentDocument.querySelector('#status');
  const locationLabel = frame.contentDocument.querySelector('#location');
  if (status && state) status.firstChild.nodeValue = `${Z('menu.level')} ${state.level ?? 1}  ${Z('menu.hp')} ${state.hp ?? 0}/${state.maxHp ?? state.hp ?? 0}`;
  if (locationLabel) locationLabel.textContent = window.__QOK?.locationName?.('overworld') || 'Act 1';
}

function syncSemanticState(current) {
  const { runtime, scene } = current;
  const corridor = runtime.activeCorridor;
  const index = runtime.state.semanticIndex;
  const commitChanged = runtime.state.commits !== current.commits;
  const routeChanged = corridor.id !== current.routeId;
  const indexChanged = index !== current.semanticIndex;
  if (!commitChanged && !routeChanged && !indexChanged) return;

  const cell = corridor.semanticCells[index];
  const atEndpoint = index === 0 || index === corridor.semanticCells.length - 1;
  if (!atEndpoint && Number(scene.transitionCooldown || 0) > 0) scene.transitionCooldown = 0;
  if (commitChanged && atEndpoint && !HOLD_TRANSITIONS && Number(scene.transitionCooldown || 0) <= 0) {
    const transition = scene.checkTransition(cell.x, cell.y);
    if (transition) {
      current.parentTransitions += 1;
      lifetimeStats.parentTransitions += 1;
      current.commits = runtime.state.commits;
      current.semanticIndex = index;
      current.routeId = corridor.id;
      playerState().act1HifiRouteId = corridor.id;
      scene.performTransition(transition);
      return;
    }
  }

  scene.heroTileX = cell.x;
  scene.heroTileY = cell.y;
  playerState().act1HifiRouteId = corridor.id;
  if (commitChanged) {
    current.semanticCommits += 1;
    lifetimeStats.semanticCommits += 1;
    if (!VERIFY) scene.onStep();
  }
  scene.updatePosition();
  scene.updateMinimap?.();
  current.commits = runtime.state.commits;
  current.semanticIndex = index;
  current.routeId = corridor.id;
  current.routeSwitches = runtime.state.routeSwitches;
}

function snapshot() {
  const runtime = entry?.runtime;
  const resources = frame.contentWindow?.performance?.getEntriesByType?.('resource') || [];
  return {
    revision: REVISION,
    manifestRevision: manifest?.revision ?? null,
    manifestSha256: MANIFEST_SHA256,
    ready: Boolean(entry?.ready),
    error: lastError,
    parentMapId: entry ? activeMapId(entry.scene) : activeMapId(worldScene()),
    parentCell: entry ? { x: entry.scene.heroTileX, y: entry.scene.heroTileY } : null,
    routeId: runtime?.activeCorridor?.id || null,
    semanticIndex: runtime?.state?.semanticIndex ?? null,
    semanticCell: runtime?.state?.cell ? { ...runtime.state.cell } : null,
    position: runtime?.state?.position ? { ...runtime.state.position } : null,
    semanticCommits: lifetimeStats.semanticCommits,
    parentTransitions: lifetimeStats.parentTransitions,
    phoneFrame: frame.contentDocument?.body?.dataset.phoneFrame || null,
    worldViewWidth: Number(frame.contentDocument?.body?.dataset.worldViewWidth || 0),
    walkPoseMs: Number(frame.contentDocument?.body?.dataset.walkPoseMs || 0),
    heroRuntimeDirections: Number(frame.contentDocument?.body?.dataset.heroRuntimeDirections || 0),
    stream: runtime ? { ...runtime.streamStats } : null,
    streamConfig: runtime ? { ...runtime.streamConfig } : null,
    resources: {
      count: resources.length,
      transferBytes: resources.reduce((sum, resource) => sum + (resource.transferSize || 0), 0),
      decodedBytes: resources.reduce((sum, resource) => sum + (resource.decodedBodySize || 0), 0),
    },
  };
}

window.__ACT1_PRESERVED_CUTOVER__ = {
  revision: REVISION,
  manifestSha256: MANIFEST_SHA256,
  get ready() { return Boolean(entry?.ready); },
  get frame() { return frame; },
  townSurfaceReady,
  townSurfaceLoading,
  retryTownSurface,
  flushSemanticState() {
    if (entry?.ready) syncSemanticState(entry);
    return snapshot();
  },
  snapshot,
};

for (const type of ['keydown', 'keyup']) {
  window.addEventListener(type, event => {
    if (!entry?.ready || !worldSceneActive() || entry.scene.showingMessage
      || !MOVE_KEYS.has(event.key) || activeMapId(entry.scene) !== 'overworld') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    frame.contentWindow.dispatchEvent(new KeyboardEvent(type, { key: event.key }));
  }, true);
}

async function tick() {
  installNewGameOpeningHook();
  installContinueIntroMigrationHook();
  const scene = worldScene();
  patchScene(scene);
  if (scene && TOWN_IDS.has(activeMapId(scene)) && worldSceneLive()) {
    const mapId = activeMapId(scene);
    // A PAUSED world scene means a shipped UI is on top of it. Step aside for it exactly as the
    // act1-town-service path does -- including for the ones that never send us a message, which is
    // how the MENU gets here: WorldMapScene.launch('MenuScene') + pause() happens entirely inside
    // the shipped scene and the overlay is never told.
    if (worldScenePaused() && !townSuspended) suspendTownOverlay();
    if (townSuspended) {
      postTownChrome(false);
      // Hand control back the moment the shipped shop / menu / heal / save UI is done with it, and
      // not one frame earlier: `active` is the only state in which the player can move again.
      if (worldSceneActive() && !shippedUiBusy(scene)) restoreTownOverlay();
      requestAnimationFrame(tick);
      return;
    }
    prepareRoot();
    suppressLegacyWorldRender(scene);
    if (townEntry) { postTownChrome(false); publishTownView(); }
    if (!townEntry && !entryPromise && !lastError) {
      const pending = enterTown(scene, mapId);
      const attemptGeneration = generation;
      let tracked;
      tracked = pending.catch(error => {
        // releaseRoot(), Retry, or another town visit owns the frame now. A stale failure must not
        // poison that visit or summon a cover over its current scene.
        if (generation !== attemptGeneration || worldScene() !== scene || activeMapId(scene) !== mapId) return;
        townEntryFailures += 1;
        if (townEntryFailures < TOWN_ENTRY_ATTEMPTS) {
          // Try again with twice the budget (see TOWN_ENTRY_ATTEMPTS). Blank the frame so a hung
          // navigation settles; tick starts the next attempt once this promise has cleared.
          console.warn('[act1-hifi-town] entry attempt failed, trying again', error?.message);
          generation += 1;
          root.dataset.ready = 'false';
          frame.src = 'about:blank';
          return;
        }
        lastError = error.stack || error.message;
        window.__QOK_COVER__?.showError?.('town-entry');
        console.error('[act1-hifi-town]', error);
      }).finally(() => {
        // releaseRoot() may have cleared the slot and a newer visit may already own it.
        if (entryPromise === tracked) entryPromise = null;
      });
      entryPromise = tracked;
    }
  } else if (entry || entryPromise || townEntry || !root.hidden) {
    releaseRoot();
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
