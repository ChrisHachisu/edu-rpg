import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, TILE_SIZE, ZOOM, COLORS, FONT_FAMILY, UI_OFFSET_X, UI_OFFSET_Y, UI_SCALE, TILE_SAVE_CRYSTAL, TILE_LOCKED_DOOR, TILE_HIDDEN_WALL, TILE_ENTRANCE_PLAQUE, TILE_WIND_BARRIER, TILE_RED_BARRIER, TILE_CRYSTAL_PILLAR, TILE_SHADOW_PORTAL, TILE_SPIKE_TRAP, TILE_SPIKE_TRIGGERED, TILE_TRIPWIRE } from '../utils/constants';
import { t } from '../i18n/i18n';
import { gameState } from '../GameState';
import { generateOverworldMap, generateTownMap, generateDungeonMap, generatePortalLandMap, DungeonMapResult, overworldSigns } from '../utils/MapGenerator';
import { mapDefs } from '../data/maps';
import { monsters } from '../data/monsters';
import { items } from '../data/items';
import { audioManager, BgmTrack } from '../systems/audio/AudioManager';
import { questDefs } from '../data/quests';
import { encounterZones } from '../data/encounterTables';

const S = UI_SCALE;

// ── Compass waypoint chain for K/G1 players ──
// Each entry: { mapId, overworldX, overworldY, type, doneFlag }
// doneFlag: story flag that marks this waypoint as completed
// For towns: compass.visited.<mapId>  (set on entry)
// For dungeons: boss.<bossId>.defeated (set on boss defeat)
// ── Game Progression Path ──
// Act 1 (LM1 SW): Greenhollow → Millbrook → Port Sapphire → Darkfang Grotto → Crystal Cave (gate to LM2)
// Act 2 (LM2 SE): Ironkeep → Iron Mine → Frostwatch → Storm Nest → Frozen Lake → Haunted Forest → Shadow Cave (gate to LM3)
// Act 3 (LM3 NE): Oasis Haven → Ruins Camp → Oasis Depths → Desert Tomb → Scorched Ruins → Ember's Rest
// Act 4 (LM3 NE): Ember Mines → Magma Tunnels → Obsidian Cavern → Volcanic Forge (gate to LM4)
// Act 5 (LM4 NW): Last Bastion → Haven's Edge → Demon Barracks → Void Rift → Portal Lands → Demon Castle
const COMPASS_CHAIN: { mapId: string; ox: number; oy: number; type: 'town' | 'dungeon'; doneFlag: string; questGate?: string }[] = [
  // ── Act 1 (LM1 — SW) ──
  { mapId: 'millbrook',            ox: 100, oy: 320, type: 'town',    doneFlag: 'compass.visited.millbrook' },
  { mapId: 'portSapphire',         ox: 130, oy: 290, type: 'town',    doneFlag: 'compass.visited.portSapphire' },
  { mapId: 'mistyGrotto',          ox: 120, oy: 260, type: 'dungeon', doneFlag: 'boss.giantToad.defeated' },
  { mapId: 'crystalCave',          ox: 148, oy: 295, type: 'dungeon', doneFlag: 'boss.serpent.defeated' },
  // ── Act 2 (LM2 — SE) ──
  { mapId: 'ironkeep',             ox: 200, oy: 320, type: 'town',    doneFlag: 'compass.visited.ironkeep' },
  { mapId: 'ironMine',             ox: 185, oy: 335, type: 'dungeon', doneFlag: 'boss.oreColossus.defeated', questGate: 'gordosOre' },
  { mapId: 'stormNest',            ox: 280, oy: 295, type: 'dungeon', doneFlag: 'boss.stormHarpy.defeated' },
  { mapId: 'frostwatch',           ox: 222, oy: 262, type: 'town',    doneFlag: 'compass.visited.frostwatch' },
  { mapId: 'frozenLake',           ox: 200, oy: 265, type: 'dungeon', doneFlag: 'boss.iceWyrm.defeated', questGate: 'frozenSupplies' },
  { mapId: 'hauntedForest',        ox: 238, oy: 248, type: 'dungeon', doneFlag: 'boss.phantomStag.defeated' },
  { mapId: 'hauntedVillage',       ox: 252, oy: 242, type: 'town',    doneFlag: 'compass.visited.hauntedVillage' },
  { mapId: 'shadowCave',           ox: 260, oy: 234, type: 'dungeon', doneFlag: 'boss.dragon.defeated' },
  // ── Act 3 (LM3 — NE) ──
  { mapId: 'oasisHaven',           ox: 220, oy: 150, type: 'town',    doneFlag: 'compass.visited.oasisHaven' },
  { mapId: 'ruinsCamp',            ox: 270, oy: 120, type: 'town',    doneFlag: 'compass.visited.ruinsCamp' },
  { mapId: 'oasisDepths',          ox: 225, oy: 160, type: 'dungeon', doneFlag: 'boss.sandSerpentQueen.defeated', questGate: 'lunasMap' },
  { mapId: 'desertTomb',           ox: 250, oy: 140, type: 'dungeon', doneFlag: 'boss.sandGolem.defeated' },
  { mapId: 'scorchedRuins',        ox: 278, oy: 95,  type: 'dungeon', doneFlag: 'boss.ashenGuardian.defeated', questGate: 'ancientRelic' },
  // ── Act 4 (LM3 — NE, volcanic region) ──
  { mapId: 'embersRest',           ox: 195, oy: 80,  type: 'town',    doneFlag: 'compass.visited.embersRest' },
  { mapId: 'emberMines',           ox: 202, oy: 48,  type: 'dungeon', doneFlag: 'boss.magmaBeetleKing.defeated', questGate: 'flameCloak' },
  { mapId: 'obsidianCavern',       ox: 185, oy: 48,  type: 'dungeon', doneFlag: 'boss.crystalHydra.defeated', questGate: 'lunasProphecy' },
  { mapId: 'volcanicForge',        ox: 172, oy: 110, type: 'dungeon', doneFlag: 'boss.flameTitan.defeated' },
  // ── Act 5 (LM4 — NW) ──
  { mapId: 'lastBastion',          ox: 100, oy: 150, type: 'town',    doneFlag: 'compass.visited.lastBastion' },
  { mapId: 'havensEdge',           ox: 70,  oy: 100, type: 'town',    doneFlag: 'compass.visited.havensEdge' },
  { mapId: 'demonBarracks',        ox: 80,  oy: 60,  type: 'dungeon', doneFlag: 'boss.warGeneralMalachar.defeated', questGate: 'demonBarracksQuest' },
  { mapId: 'voidRift',             ox: 120, oy: 70,  type: 'dungeon', doneFlag: 'boss.nullDevourer.defeated', questGate: 'kikisResolve' },
  // Portal Lands (optional — quest-gated by portalRelics)
  { mapId: 'stormreachIsles',      ox: 40,  oy: 50,  type: 'dungeon', doneFlag: 'boss.stormSentinel.defeated', questGate: 'portalRelics' },
  { mapId: 'frostfallPeaks',       ox: 130, oy: 40,  type: 'dungeon', doneFlag: 'boss.frostMonarch.defeated', questGate: 'portalRelics' },
  { mapId: 'sunkenTempleIsle',     ox: 50,  oy: 130, type: 'dungeon', doneFlag: 'boss.swordWraith.defeated', questGate: 'portalRelics' },
  { mapId: 'twilightRealm',        ox: 120, oy: 140, type: 'dungeon', doneFlag: 'boss.celestialGuardian.defeated', questGate: 'portalRelics' },
  { mapId: 'demonCastle',          ox: 85,  oy: 30,  type: 'dungeon', doneFlag: 'boss.demonKing.defeated' },
];

interface FieldItemEntry {
  itemId: string;
  nameKey: string;
  quantity: number;
  healValue: number;
}

export class WorldMapScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Sprite;
  private mapData: number[][] = [];
  private forestMazeCorrectExitY = -1; // forest-maze: Y of correct east-edge exit
  private forestMazeFireflies: Phaser.GameObjects.Sprite[] = [];
  private keyChestPositions: Set<string> = new Set(); // "x,y" of chests containing dungeon keys
  private tileLayer!: Phaser.GameObjects.Container;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private isMoving = false;
  private transitionCooldown = 0; // frames to skip transitions after arriving
  private heroTileX = 0;
  private heroTileY = 0;
  private currentMapId = 'overworld';
  private messageText?: Phaser.GameObjects.Text;
  private messageSpeaker?: Phaser.GameObjects.Text;
  private messageBox?: Phaser.GameObjects.Rectangle;
  private showingMessage = false;
  private hpText?: Phaser.GameObjects.Text;
  private guideText?: Phaser.GameObjects.Text;
  private stepCount = 0;
  private npcSprites: Phaser.GameObjects.Sprite[] = [];
  private heroDir = 0; // 0=down, 1=left, 2=right, 3=up
  private dialogQueue: string[] = [];
  private dialogCallback?: () => void;
  private dialogSpeaker?: string;
  private pendingBossId?: string;
  private currentEncounterZone?: string;
  private currentFloor = 1;
  private floorText?: Phaser.GameObjects.Text;
  private coordText?: Phaser.GameObjects.Text;
  /** Actual map dimensions (may differ from def for grade-scaled dungeons) */
  private effectiveWidth = 0;
  private effectiveHeight = 0;

  // Viewport culling for large maps (overworld / portal-overworld)
  private tileGrid: Phaser.GameObjects.Image[][] = [];
  private cullingEnabled = false;
  private lastCullCamX = -Infinity;
  private lastCullCamY = -Infinity;
  private static readonly CULL_BUFFER = 3; // extra tiles beyond viewport edge

  // Minimap (overworld / portal-overworld only)
  private minimapGfx?: Phaser.GameObjects.Graphics;
  private minimapPlayerDot?: Phaser.GameObjects.Graphics;
  private lastMinimapUpdate = 0;
  private minimapMeta = { mmX: 0, mmY: 0, scale: 0, startTX: 0, startTY: 0, size: 0 };

  // Compass (K/G1 only)
  private compassContainer?: Phaser.GameObjects.Container;
  private compassArrow?: Phaser.GameObjects.Graphics;
  private compassEnabled = false;

  // Field item overlay
  private itemOverlayOpen = false;
  private itemOverlayItems: FieldItemEntry[] = [];
  private itemOverlayIndex = 0;
  private itemOverlayBox?: Phaser.GameObjects.Rectangle;
  private itemOverlayTitle?: Phaser.GameObjects.Text;
  private itemOverlayTexts: Phaser.GameObjects.Text[] = [];
  private itemOverlayCursor?: Phaser.GameObjects.Text;

  // Warp crystal overlay
  private warpOverlayOpen = false;
  private warpOverlayBox?: Phaser.GameObjects.Rectangle;
  private warpOverlayTexts: Phaser.GameObjects.Text[] = [];
  private warpOverlayIndex = 0;
  private warpOverlayCursor?: Phaser.GameObjects.Text;
  private warpFloors: number[] = []; // available floor numbers to warp to

  // ── Dungeon Mechanic State ──
  // Fog of war
  private fogEnabled = false;
  private fogRadius = 3;
  private fogTorchBonus = 0; // extra radius from torch pickups on current floor (each torch adds 2)
  private fogTorchCount = 0; // number of torches picked up on current floor

  // Lava course
  private lavaPhase = false; // false=blocking, true=passable
  private lavaTimer = 0;
  private static readonly LAVA_TOGGLE_MS = 4000;

  // Mirror rooms — track which rooms are mirror rooms
  private mirrorRoomBounds: { x: number; y: number; w: number; h: number }[] = [];
  private mirrorActive = false;
  private mirrorIcon?: Phaser.GameObjects.Text;

  // Crystal Resonance Pillars (colored-keys mechanic)
  private crystalPillars: { x: number; y: number; colorIdx: number }[] = [];
  private crystalSequence: number[] = [];  // correct activation order (indices into crystalPillars)
  private crystalActivated: number[] = [];  // player's current activation order
  private crystalSequenceColors: string[] = []; // color names in activation order (for plaque)
  private crystalColors = [0xff2222, 0x2288ff, 0x22ff44, 0xffdd00, 0xff44ff]; // red, blue, green, gold, purple
  private crystalColorNames = ['red', 'blue', 'green', 'gold', 'purple'];

  // Darkness pulse
  private darknessPulseEnabled = false;
  private darknessPulsePhase: 'light' | 'dark' = 'light';
  private darknessPulseTimer = 0;
  private darknessPulsePatrols: { sprite: Phaser.GameObjects.Container; waypoints: { x: number; y: number }[]; waypointIdx: number; forward: boolean; defeated: boolean; moveTimer: number; tileX: number; tileY: number; isStepMoving: boolean }[] = [];
  private darknessPulseOverlay?: Phaser.GameObjects.Rectangle;
  private static readonly DARKNESS_LIGHT_MS = 2000;  // 2s light phase (0.5s fade-in + 1s full + 0.5s fade-out)
  private static readonly DARKNESS_DARK_MS = 12000;  // 12s dark phase
  private static readonly DARKNESS_FADE_IN_MS = 500;   // 0.5s dark→light fade
  private static readonly DARKNESS_FADE_OUT_MS = 500;  // 0.5s light→dark warning fade

  // Wind-tower
  private windTowerEnabled = false;
  private windTowerPhase: 'calm' | 'gust' = 'calm';
  private windTowerTimer = 0;
  private windTowerDir: { dx: number; dy: number } = { dx: 0, dy: -1 };
  private windTowerPushing = false; // true while wind push tween is active
  private static readonly WIND_CALM_MS = 4000;
  private static readonly WIND_GUST_MS = 2000;

  // Bandit hideout boss sprite (B5F — bandit lord stands on his tile instead of generic monster icon)
  private banditLordMapSprite?: Phaser.GameObjects.Image;

  // Maze-hunter
  private mazeHunterEnabled = false;
  private mazeHunterBossSprite?: Phaser.GameObjects.Container;
  private mazeHunterBossTileX = 0;
  private mazeHunterBossTileY = 0;
  private mazeHunterChaseMode = false;
  private mazeHunterMoveTimer = 0;
  private mazeHunterStepCount = 0;
  private mazeHunterActive = false;
  private mazeHunterDefeated = false;
  private mazeHunterEntranceX = 0;
  private mazeHunterEntranceY = 0;
  private mazeHunterIsMoving = false;
  private goldenChestPos?: { x: number; y: number };
  private _pendingMazeHunterBattle = false;

  // Shadow portals
  private shadowPortalEnabled = false;
  private portalPairs: { a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
  private portalCooldown = false; // prevent immediate re-teleport after stepping on portal

  // Mimic chests
  private mimicChestPositions = new Set<string>();
  private hiddenRoomChestPositions = new Set<string>(); // chests in hidden rooms — never mimics
  private pendingMimicReward = false;

  // Traps & poison DoT
  private poisonTickTimer = 0;   // ms accumulator for 1-second poison ticks
  private tripwireGlowTimer = 0; // scene-time ms of last tripwire glow
  private lastPoisonTickWallTime = 0; // wall-clock ms of last poison damage tick
  private _pendingPatrolWaypoints?: { x: number; y: number }[][];
  private _pendingPatrolSprite?: Phaser.GameObjects.Container;

  // Mid-floor crystal overlay
  private midCrystalOverlayOpen = false;
  private midCrystalOverlayBox?: Phaser.GameObjects.Rectangle;
  private midCrystalOverlayTexts: Phaser.GameObjects.Text[] = [];
  private midCrystalOverlayIndex = 0;
  private midCrystalOverlayCursor?: Phaser.GameObjects.Text;

  // Healer confirmation overlay
  private healerOverlayOpen = false;
  private healerOverlayBox?: Phaser.GameObjects.Rectangle;
  private healerOverlayTexts: Phaser.GameObjects.Text[] = [];
  private healerOverlayIndex = 0;
  private healerOverlayCursor?: Phaser.GameObjects.Text;
  private healerOverlayPrice = 0;

  // Quest accept/decline overlay
  private questOverlayOpen = false;
  private questOverlayBox?: Phaser.GameObjects.Rectangle;
  private questOverlayTexts: Phaser.GameObjects.Text[] = [];
  private questOverlayIndex = 0;
  private questOverlayCursor?: Phaser.GameObjects.Text;
  private questOverlayQuestId?: string;

  // Quest notification
  private questNotifText?: Phaser.GameObjects.Text;
  private questNotifBg?: Phaser.GameObjects.Rectangle;
  private questNotifTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super('WorldMapScene');
  }

  create(): void {
    this.cameras.main.setZoom(ZOOM);
    this.cameras.main.setScroll(-GAME_WIDTH * (ZOOM - 1) / 2, -GAME_HEIGHT * (ZOOM - 1) / 2);
    this.isMoving = false;
    this.showingMessage = false;
    this.npcSprites = [];

    const pos = gameState.player.state.position;
    this.currentMapId = pos.mapId;
    this.heroTileX = pos.x;
    this.heroTileY = pos.y;
    this.currentFloor = pos.floor ?? 1;

    this.loadMap(this.currentMapId);
    this.setupInput();

    // Refresh HUD when returning from battle/menu — reset held keys to prevent queued movement
    this.events.on('resume', () => {
      this.updateHUD();
      // Apply poison catch-up ticks accumulated while scene was paused
      this.applyPoisonCatchUp();
      // Reset cursor key states so held keys don't cause immediate movement
      this.cursors.left.reset();
      this.cursors.right.reset();
      this.cursors.up.reset();
      this.cursors.down.reset();

      // Escape Crystal: play teleport animation and warp to overworld
      const escapeData = (gameState as any).__pendingEscape as { toX: number; toY: number } | undefined;
      if (escapeData) {
        const { toX, toY } = escapeData;
        const escapeTargetMap = ((gameState as any).__pendingEscapeTarget as string) || 'overworld';
        delete (gameState as any).__pendingEscape;
        delete (gameState as any).__pendingEscapeTarget;
        this.isMoving = true;
        audioManager.playSfx('crystal_obtain');
        // Sparkle effect around hero
        const hx = this.hero.x, hy = this.hero.y;
        const colors = [0x44aaff, 0xaaddff, 0x88ccff, 0xffffff];
        for (let i = 0; i < 10; i++) {
          const angle = (i / 10) * Math.PI * 2;
          const dist = 6 + Math.random() * 10;
          const sparkle = this.add.circle(
            hx + Math.cos(angle) * dist,
            hy + Math.sin(angle) * dist,
            2 + Math.random() * 2,
            colors[i % colors.length]
          ).setDepth(50).setAlpha(1);
          this.tweens.add({
            targets: sparkle,
            y: sparkle.y - 15 - Math.random() * 15,
            alpha: 0,
            scaleX: 0.2,
            scaleY: 0.2,
            duration: 800 + Math.random() * 400,
            delay: i * 60,
            onComplete: () => sparkle.destroy(),
          });
        }
        // Fade to white then warp
        this.cameras.main.fadeOut(800, 255, 255, 255);
        this.cameras.main.once('camerafadeoutcomplete', () => {
          gameState.player.state.position = { mapId: escapeTargetMap, x: toX, y: toY };
          this.heroTileX = toX;
          this.heroTileY = toY;
          this.currentFloor = 1;
          this.loadMap(escapeTargetMap);
          this.cameras.main.fadeIn(600, 255, 255, 255);
          this.cameras.main.once('camerafadeincomplete', () => {
            this.isMoving = false;
          });
        });
        return;
      }

      // Also block movement briefly in case reset doesn't catch edge cases
      this.isMoving = true;
      this.time.delayedCall(300, () => {
        this.isMoving = false;
      });
    });
    this.createHUD();

    // Intro dialog — plays once when starting in greenhollow for the first time
    // Player faces north toward the elder NPC
    if (!gameState.player.state.storyFlags['intro.done'] && this.currentMapId === 'greenhollow') {
      this.heroDir = 3; // face up (toward elder)
      this.hero.setFrame(3 * 3); // frame 9 = facing up
      const introMessages = [
        t('intro.elder1'),
        t('intro.elder2'),
        t('intro.elder3'),
        t('intro.elder4'),
        t('intro.elder5'),
      ];
      this.showDialogSequence(introMessages, () => {
        gameState.player.state.storyFlags['intro.done'] = true;
      });
    }
  }

  private loadMap(mapId: string): void {
    // Clear any lingering messages from previous map
    this.hideMessage();
    this.showingMessage = false;
    this.dialogQueue = [];

    this.currentMapId = mapId;
    const def = mapDefs[mapId];

    // Update quest progress for visiting this map
    gameState.questManager.updateProgress(gameState.player.state, 'visit', mapId, 1);

    // Mark town as visited for compass system (also fires on save load / warp)
    if (def.type === 'town') {
      this.markTownVisited(mapId);
    }

    // Generate map data
    if (mapId === 'overworld') {
      this.mapData = generateOverworldMap(def.width, def.height);
      // Clear wind tiles at mountain pass if Storm Harpy defeated
      if (gameState.player.state.storyFlags['boss.stormHarpy.defeated']) {
        for (let wy = 0; wy < this.mapData.length; wy++) {
          for (let wx = 0; wx < this.mapData[wy].length; wx++) {
            if (this.mapData[wy][wx] === 13) {
              this.mapData[wy][wx] = 1; // replace wind with path
            }
          }
        }
      }
    } else if (def.type === 'portal-overworld') {
      const portalSeed = Array.from(mapId).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
      this.mapData = generatePortalLandMap(def.width, def.height, Math.abs(portalSeed));
    } else if (def.type === 'town') {
      this.mapData = generateTownMap(def.width, def.height, mapId.charCodeAt(0) * 137);
    } else if (def.type === 'dungeon') {
      const totalFloors = def.floors ?? 1;
      const isSingleFloorGate = def.connections.length > 1 && totalFloors === 1;
      const isMultiFloorGate = def.connections.length > 1 && totalFloors > 1;
      const isGateFinalFloor = isMultiFloorGate && this.currentFloor === totalFloors;
      const scaledW = WorldMapScene.gradeScaledSize(def.width);
      const scaledH = WorldMapScene.gradeScaledSize(def.height);
      const dungeonResult = generateDungeonMap(
        scaledW, scaledH,
        mapId.charCodeAt(0) * 251,
        this.currentFloor, totalFloors,
        isSingleFloorGate,
        isGateFinalFloor,
        def.castle ?? false,
        def.mechanic,
        mapId,
      );
      this.mapData = dungeonResult.map;
      this.keyChestPositions = new Set(dungeonResult.keyChests.map(kc => `${kc.x},${kc.y}`));
      this.forestMazeCorrectExitY = dungeonResult.correctExitY ?? -1;

      // Crystal Resonance Pillars (colored-keys mechanic)
      if (def.mechanic === 'colored-keys') {
        const pillarsSolved = !!gameState.player.state.storyFlags[`pillars.${mapId}.f${this.currentFloor}.solved`];
        // Always load pillar data (needed for rendering tints even when solved)
        this.crystalPillars = dungeonResult.pillarPositions ?? [];
        this.crystalSequence = dungeonResult.pillarSequence ?? [];
        this.crystalSequenceColors = dungeonResult.pillarSequenceColors ?? [];
        this.crystalActivated = [];
        if (pillarsSolved) {
          // Already solved — open crystal walls but KEEP pillars (they stay lit)
          for (let py = 0; py < this.mapData.length; py++) {
            for (let px = 0; px < this.mapData[py].length; px++) {
              if (this.mapData[py][px] === TILE_RED_BARRIER) {
                this.mapData[py][px] = 0; // crystal wall opened
              }
            }
          }
        }
      } else {
        this.crystalPillars = [];
        this.crystalSequence = [];
        this.crystalActivated = [];
        this.crystalSequenceColors = [];
      }

      // Forest-maze: remove any stray save crystals (tile 14) — not used in this mechanic
      if (def.mechanic === 'forest-maze') {
        for (let y = 0; y < this.mapData.length; y++) {
          for (let x = 0; x < this.mapData[y].length; x++) {
            if (this.mapData[y][x] === TILE_SAVE_CRYSTAL) this.mapData[y][x] = 0;
          }
        }
      }

      // Forest-maze: make the correct east exit opening tile a grass/mossy tile (tile 2)
      // This is the last tile the player steps on before exiting — the visual hint.
      if (def.mechanic === 'forest-maze' && this.forestMazeCorrectExitY >= 0) {
        const exitMapW = this.mapData[0]?.length ?? 100;
        const ey = this.forestMazeCorrectExitY;
        if (this.mapData[ey]?.[exitMapW - 1] === 0) {
          this.mapData[ey][exitMapW - 1] = 2; // mossy tile at the edge opening
        }
      }

      // Darkness-pulse: store patrol waypoints for scene setup
      if (def.mechanic === 'darkness-pulse' && dungeonResult.patrolWaypoints) {
        this._pendingPatrolWaypoints = dungeonResult.patrolWaypoints;
      } else {
        this._pendingPatrolWaypoints = undefined;
      }

      // Wind-tower: store wind direction from dungeon result
      if (def.mechanic === 'wind-tower' && dungeonResult.windCorridorDir) {
        this.windTowerDir = dungeonResult.windCorridorDir;
      }

      // Maze-hunter: store golden chest position and entrance
      if (def.mechanic === 'maze-hunter') {
        this.goldenChestPos = dungeonResult.goldenChestPos;
        // Find entrance tile (stairs-up, tile 6) for boss spawn point
        for (let y = 0; y < this.mapData.length; y++) {
          for (let x = 0; x < this.mapData[y].length; x++) {
            if (this.mapData[y][x] === 6) {
              this.mazeHunterEntranceX = x;
              this.mazeHunterEntranceY = y;
            }
          }
        }
      } else {
        this.goldenChestPos = undefined;
      }

      // Shadow-portal: load portal pairs
      if (def.mechanic === 'shadow-portal' && dungeonResult.portalPairs) {
        this.shadowPortalEnabled = true;
        this.portalPairs = dungeonResult.portalPairs;
        this.portalCooldown = false;
      } else {
        this.shadowPortalEnabled = false;
        this.portalPairs = [];
      }

      // Mimic chests
      if (dungeonResult.mimicChests && dungeonResult.mimicChests.length > 0) {
        this.mimicChestPositions = new Set(dungeonResult.mimicChests);
        // Remove already-defeated mimics
        for (const pos of [...this.mimicChestPositions]) {
          const mimicKey = `mimic.${mapId}.f${this.currentFloor}.${pos}`;
          if (gameState.player.state.storyFlags[mimicKey]) {
            this.mimicChestPositions.delete(pos);
          }
        }
      } else {
        this.mimicChestPositions = new Set();
      }

      // Hidden room chests (always real treasure — never mimics)
      this.hiddenRoomChestPositions = new Set(dungeonResult.hiddenRoomChests ?? []);

      // Mark already-opened chests and remove defeated boss tiles
      const isFinalFloor = this.currentFloor === totalFloors;
      for (let y = 0; y < this.mapData.length; y++) {
        for (let x = 0; x < this.mapData[y].length; x++) {
          if (this.mapData[y][x] === 4) {
            const chestKey = `chest.${mapId}.f${this.currentFloor}.${x}.${y}`;
            if (gameState.player.state.storyFlags[chestKey]) {
              this.mapData[y][x] = 8; // opened
            }
          }
          if (this.mapData[y][x] === 7 && def.bossId && isFinalFloor) {
            if (gameState.player.state.storyFlags[`boss.${def.bossId}.defeated`]) {
              if (def.mechanic === 'forest-maze') {
                this.mapData[y][x] = 0; // forest-maze: boss disappears, floor opens path to south exit
              } else {
                const isGate = def.connections.length > 1;
                this.mapData[y][x] = isGate ? 12 : 10; // gate=stairs(12), non-gate=portal(10)
              }
            }
          }
        }
      }
      // Restore previously opened doors (15), wind barriers (19), and crystal walls (20)
      for (let y = 0; y < this.mapData.length; y++) {
        for (let x = 0; x < this.mapData[y].length; x++) {
          const dt = this.mapData[y][x];
          if (dt === 15 || dt === 19 || dt === 20) {
            const doorKey = `door.${mapId}.f${this.currentFloor}.${x}.${y}`;
            if (gameState.player.state.storyFlags[doorKey]) {
              this.mapData[y][x] = 0;
            }
          }
        }
      }
      // Boss warp portal: place on floor 1 near entrance if boss encountered but not defeated
      if (this.currentFloor === 1 && def.bossId && totalFloors > 1
          && gameState.player.state.storyFlags[`boss.${def.bossId}.encountered`]
          && !gameState.player.state.storyFlags[`boss.${def.bossId}.defeated`]) {
        const mapW = this.mapData[0]?.length ?? scaledW;
        const mapH = this.mapData.length;
        const entrX = Math.floor(mapW / 2);
        if (def.castle) {
          // Castle: entrance at bottom, portal beside entrance
          const portalY = mapH - 2;
          const portalX = entrX + 2;
          if (portalX < mapW - 1 && this.mapData[portalY]?.[portalX] === 0) {
            this.mapData[portalY][portalX] = 11;
          }
        } else {
          // Standard dungeon: entrance at top, portal beside entrance
          const portalY = 1;
          const portalX = entrX + 2;
          if (portalX < mapW - 1 && this.mapData[portalY]?.[portalX] === 0) {
            this.mapData[portalY][portalX] = 11;
          }
        }
      }
      // Reset pending boss state on map load
      this.pendingBossId = undefined;

      // Hide entrance crystal on floor 1 if no warp flags exist yet
      if (this.currentFloor === 1) {
        // Check explicit entrance crystal visibility flag first (set by mid-floor crystal activation),
        // then fall back to scanning warp flags as a secondary check
        const crystalVisible = gameState.player.state.storyFlags[`entrance.crystal.${mapId}.visible`];
        const warpPrefix = `warp.${mapId}.`;
        const hasAnyWarp = crystalVisible || Object.keys(gameState.player.state.storyFlags).some(
          flag => flag.startsWith(warpPrefix) && gameState.player.state.storyFlags[flag]
        );
        if (!hasAnyWarp) {
          // Replace crystal tiles with floor so they are invisible
          for (let y = 0; y < this.mapData.length; y++) {
            for (let x = 0; x < this.mapData[y].length; x++) {
              if (this.mapData[y][x] === TILE_SAVE_CRYSTAL) {
                this.mapData[y][x] = 0;
              }
            }
          }
        } else {
          console.log(`[Crystal] Entrance crystal VISIBLE for ${mapId} — crystalVisible=${!!crystalVisible}, warpPrefix scan=${!crystalVisible}`);
        }
      }
    }

    // Track effective map dimensions (may differ from def for grade-scaled dungeons)
    this.effectiveWidth = this.mapData[0]?.length ?? def.width;
    this.effectiveHeight = this.mapData.length ?? def.height;

    this.renderMap();

    // Tint crystal pillars with their assigned colors
    if (this.crystalPillars.length > 0) {
      const def0 = mapDefs[this.currentMapId];
      const isSolved = !!gameState.player.state.storyFlags[`pillars.${this.currentMapId}.f${this.currentFloor}.solved`];
      for (let pi = 0; pi < this.crystalPillars.length; pi++) {
        const p = this.crystalPillars[pi];
        if (!this.tileGrid[p.y]?.[p.x]) continue;
        const fullColor = this.crystalColors[p.colorIdx];
        // Check per-pillar activation flag (persistence)
        const pillarFlag = `pillar.${this.currentMapId}.f${this.currentFloor}.${pi}`;
        const pillarAlreadyActivated = !!gameState.player.state.storyFlags[pillarFlag];
        if (isSolved || pillarAlreadyActivated) {
          // Super bright: push color toward white (+100 per channel)
          const r = Math.min(255, ((fullColor >> 16) & 0xff) + 100);
          const g = Math.min(255, ((fullColor >> 8) & 0xff) + 100);
          const b = Math.min(255, (fullColor & 0xff) + 100);
          this.tileGrid[p.y][p.x].setTint((r << 16) | (g << 8) | b);
          // Track as already activated so bump handler skips it
          if (!this.crystalActivated.includes(pi)) {
            this.crystalActivated.push(pi);
          }
        } else {
          // Unsolved: dim version (0.5 multiplier for visible but muted)
          const r = Math.floor(((fullColor >> 16) & 0xff) * 0.5);
          const g = Math.floor(((fullColor >> 8) & 0xff) * 0.5);
          const b = Math.floor((fullColor & 0xff) * 0.5);
          this.tileGrid[p.y][p.x].setTint((r << 16) | (g << 8) | b);
        }
      }
    }

    this.renderNPCs(def);
    this.createHero();
    this.updateCamera();

    // ── Initialize dungeon mechanics ──
    this.initMechanics(def);

    // ── Bandit Hideout B5F: render boss as a bandit sprite instead of generic monster tile ──
    this.banditLordMapSprite?.destroy();
    this.banditLordMapSprite = undefined;
    if (this.currentMapId === 'banditHideout' && def.bossId === 'banditLord'
        && this.currentFloor === (def.floors ?? 1)
        && !gameState.player.state.storyFlags['boss.banditLord.defeated']) {
      outer_bl: for (let by = 0; by < this.mapData.length; by++) {
        for (let bx = 0; bx < (this.mapData[by]?.length ?? 0); bx++) {
          if (this.mapData[by][bx] === 7) {
            // Override floor tile to show as plain floor (sprite draws on top)
            if (this.tileGrid[by]?.[bx]) this.tileGrid[by][bx].setTexture('dng-0');
            const spriteX = bx * TILE_SIZE + TILE_SIZE / 2;
            const spriteY = by * TILE_SIZE + TILE_SIZE / 2;
            this.banditLordMapSprite = this.add.image(spriteX, spriteY, 'monster-banditLord')
              .setScale(TILE_SIZE / 128 * 1.4) // ~0.525 — fits nicely in 1.5 tiles
              .setDepth(45); // above floor tiles, below player (depth 50)
            break outer_bl;
          }
        }
      }
    }

    // Play appropriate BGM based on map type
    const bgm: BgmTrack = def.type === 'town' ? 'town'
      : def.type === 'dungeon' ? 'dungeon'
      : 'overworld';
    audioManager.playBgm(bgm);
  }

  private renderMap(): void {
    // Clear previous
    if (this.tileLayer) this.tileLayer.destroy();
    this.tileLayer = this.add.container(0, 0);
    this.npcSprites.forEach(s => s.destroy());
    this.npcSprites = [];
    this.forestMazeFireflies.forEach(s => s.destroy());
    this.forestMazeFireflies = [];
    this.tileGrid = [];

    const def = mapDefs[this.currentMapId];
    const prefix = (def.type === 'overworld' || def.type === 'portal-overworld') ? 'ow'
      : def.type === 'town' ? 'town'
      : def.tileTheme === 'forest' ? 'forest'
      : def.tileTheme === 'tower' ? 'tower'
      : def.tileTheme === 'crystal' ? 'crystal' : def.tileTheme === 'ice' ? 'ice'
      : def.tileTheme === 'shadow' ? 'shadow' : def.tileTheme === 'tomb' ? 'tomb'
      : def.castle ? 'castle' : 'dng';

    // Enable viewport culling only for large maps (overworld / portal-overworld)
    this.cullingEnabled = def.type === 'overworld' || def.type === 'portal-overworld';

    for (let y = 0; y < this.mapData.length; y++) {
      this.tileGrid[y] = [];
      for (let x = 0; x < this.mapData[y].length; x++) {
        const tileIndex = this.mapData[y][x];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const tileKey = `${prefix}-${tileIndex}`;
        const tile = this.add.image(px, py, tileKey).setOrigin(0).setScale(1);
        if (this.cullingEnabled) tile.setVisible(false);
        this.tileLayer.add(tile);
        this.tileGrid[y][x] = tile;
      }
    }

    // Reset culling tracker so first updateVisibleTiles() always runs
    this.lastCullCamX = -Infinity;
    this.lastCullCamY = -Infinity;

    // ── Hide tiles behind undiscovered hidden walls ──
    // Tiles that are on the "secret" side of a hidden wall start invisible.
    // They become visible when the player walks through the hidden wall.
    const mapDef = mapDefs[this.currentMapId];
    if (mapDef.type === 'dungeon') {
      this.applyHiddenWallVisibility();
    }
  }

  /** Disguise tiles behind undiscovered hidden walls as wall tiles (not alpha=0 which shows black). */
  private applyHiddenWallVisibility(): void {
    const h = this.mapData.length;
    const w = this.mapData[0]?.length ?? 0;
    const def = mapDefs[this.currentMapId];
    const pfx = def.tileTheme === 'forest' ? 'forest' : def.tileTheme === 'tower' ? 'tower' : def.tileTheme === 'crystal' ? 'crystal' : def.tileTheme === 'ice' ? 'ice' : def.tileTheme === 'shadow' ? 'shadow' : def.tileTheme === 'tomb' ? 'tomb' : def.castle ? 'castle' : 'dng';

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (this.mapData[y][x] !== TILE_HIDDEN_WALL) continue;
        const hiddenKey = `hidden.${this.currentMapId}.f${this.currentFloor}.${x}.${y}`;
        if (gameState.player.state.storyFlags[hiddenKey]) continue; // already discovered

        // BFS flood-fill to find all tiles in the hidden room behind this wall
        const roomTiles = this.findHiddenRoomTiles(x, y);
        for (const { rx, ry } of roomTiles) {
          if (this.tileGrid[ry]?.[rx]) {
            this.tileGrid[ry][rx].setTexture(`${pfx}-1`);
            this.tileGrid[ry][rx].setAlpha(1);
          }
        }
      }
    }
  }

  /** BFS flood-fill from a hidden wall to find all tiles in the hidden room behind it. */
  private findHiddenRoomTiles(wallX: number, wallY: number): { rx: number; ry: number }[] {
    const h = this.mapData.length;
    const w = this.mapData[0]?.length ?? 0;
    const result: { rx: number; ry: number }[] = [];

    // Find the "secret" side direction: look for treasure/room tiles, not the corridor floor
    let secretDx = 0, secretDy = 0;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = wallX + dx, ny = wallY + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const tile = this.mapData[ny][nx];
      if (tile === 4 || tile === 8 || tile === 9) {
        secretDx = dx; secretDy = dy; break;
      }
    }
    // Fallback: look for floor tiles that lead deeper (not just the corridor)
    if (secretDx === 0 && secretDy === 0) {
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = wallX + dx, ny = wallY + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        if (this.mapData[ny][nx] === 0) {
          const nx2 = nx + dx, ny2 = ny + dy;
          if (nx2 >= 0 && nx2 < w && ny2 >= 0 && ny2 < h && this.mapData[ny2][nx2] !== 1) {
            secretDx = dx; secretDy = dy; break;
          }
        }
      }
    }
    if (secretDx === 0 && secretDy === 0) return result;

    // BFS from the first tile on the secret side
    const startX = wallX + secretDx, startY = wallY + secretDy;
    const visited = new Set<string>();
    const queue: [number, number][] = [[startX, startY]];
    visited.add(`${startX},${startY}`);

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!;
      const tile = this.mapData[cy][cx];
      if (tile === 1) continue; // wall = boundary
      if (cx === wallX && cy === wallY) continue; // don't cross back through hidden wall
      result.push({ rx: cx, ry: cy });
      for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx2 = cx + ddx, ny2 = cy + ddy;
        if (nx2 < 0 || nx2 >= w || ny2 < 0 || ny2 >= h) continue;
        const key = `${nx2},${ny2}`;
        if (visited.has(key)) continue;
        visited.add(key);
        queue.push([nx2, ny2]);
      }
    }
    return result;
  }

  /** Reveal all tiles in the hidden room after the player walks through a hidden wall. */
  private revealHiddenWallTiles(wallX: number, wallY: number): void {
    const def = mapDefs[this.currentMapId];
    const pfx = def.tileTheme === 'forest' ? 'forest' : def.tileTheme === 'tower' ? 'tower' : def.tileTheme === 'crystal' ? 'crystal' : def.tileTheme === 'ice' ? 'ice' : def.tileTheme === 'shadow' ? 'shadow' : def.tileTheme === 'tomb' ? 'tomb' : def.castle ? 'castle' : 'dng';
    const roomTiles = this.findHiddenRoomTiles(wallX, wallY);
    for (const { rx, ry } of roomTiles) {
      if (this.tileGrid[ry]?.[rx]) {
        const realTile = this.mapData[ry][rx];
        this.tileGrid[ry][rx].setTexture(`${pfx}-${realTile}`);
        this.tileGrid[ry][rx].setAlpha(1);
      }
    }
  }

  /** Show only tiles within the camera viewport (+ buffer). Skips work if camera hasn't moved. */
  private updateVisibleTiles(): void {
    if (!this.cullingEnabled || this.tileGrid.length === 0) return;

    const cam = this.cameras.main.worldView;
    // Skip if camera hasn't moved enough (less than half a tile)
    const threshold = TILE_SIZE * 0.5;
    if (Math.abs(cam.x - this.lastCullCamX) < threshold &&
        Math.abs(cam.y - this.lastCullCamY) < threshold) {
      return;
    }
    this.lastCullCamX = cam.x;
    this.lastCullCamY = cam.y;

    const buf = WorldMapScene.CULL_BUFFER;
    const minTileX = Math.max(0, Math.floor(cam.x / TILE_SIZE) - buf);
    const maxTileX = Math.min((this.tileGrid[0]?.length ?? 0) - 1, Math.ceil((cam.x + cam.width) / TILE_SIZE) + buf);
    const minTileY = Math.max(0, Math.floor(cam.y / TILE_SIZE) - buf);
    const maxTileY = Math.min(this.tileGrid.length - 1, Math.ceil((cam.y + cam.height) / TILE_SIZE) + buf);

    for (let y = 0; y < this.tileGrid.length; y++) {
      const row = this.tileGrid[y];
      const inY = y >= minTileY && y <= maxTileY;
      for (let x = 0; x < row.length; x++) {
        row[x].setVisible(inY && x >= minTileX && x <= maxTileX);
      }
    }
  }

  private static readonly FEMALE_NPCS = new Set([
    'villager1', 'wisewoman', 'blacksmith',
    'archaeologist', 'priestess',
    'herbalist', 'refugee', 'prophetess',
    'healer',
    // Town gender balance — ensure at least 1 female per town
    'frostGuard', 'frostVillager',             // frostwatch
    'hauntedGuard',                            // hauntedVillage
    'lavaMiner',                               // embersRest
    'frostSage',                               // frostfallVillage
    'templeScholar',                           // sunkenTempleVillage
    'shadowWatcher',                           // twilightVillage
    'skyKeeper',                               // stormreachVillage
  ]);

  /** Map NPC ids to unique sprite keys (falls back to gender-based generic) */
  private static readonly NPC_SPRITE_MAP: Record<string, string> = {
    sage: 'npc-sage',
    kiki: 'npc-kiki',
    drake: 'npc-drake',
    gordo: 'npc-gordo',
    luna: 'npc-luna',
    elder: 'npc-elder',
    frostElder: 'npc-elder',
    hauntedElder: 'npc-elder',
    oasisElder: 'npc-elder',
    archaeologist: 'npc-archaeologist',
    mercenary: 'npc-knight',
    forgemaster: 'npc-gordo',   // another blacksmith type
    veteran: 'npc-knight',
    grizzledKnight: 'npc-knight',
    frostGuard: 'npc-guard-f',
    hauntedGuard: 'npc-guard-f',
  };

  /** Map NPC ids to i18n name keys for dialogue speaker labels */
  private static readonly NPC_NAME_KEYS: Record<string, string> = {
    sage: 'npc.sage.name',
    kiki: 'npc.kiki.name',
    drake: 'npc.drake.name',
    gordo: 'npc.gordo.name',
    luna: 'npc.luna.name',
    elder: 'npc.elder.name',
    villager1: 'npc.villager.name',
    villager2: 'npc.villager.name',
    miller: 'npc.miller.name',
    herbalist: 'npc.herbalist.name',
    sailor: 'npc.sailor.name',
    fisherman: 'npc.fisherman.name',
    wisewoman: 'npc.wisewoman.name',
    soldier: 'npc.soldier.name',
    blacksmith: 'npc.blacksmith.name',
    oasisElder: 'npc.elder.name',
    refugee: 'npc.refugee.name',
    archaeologist: 'npc.archaeologist.name',
    explorer: 'npc.explorer.name',
    mercenary: 'npc.mercenary.name',
    forgemaster: 'npc.forgemaster.name',
    lavaMiner: 'npc.lavaMiner.name',
    veteran: 'npc.veteran.name',
    priestess: 'npc.priestess.name',
    grizzledKnight: 'npc.grizzledKnight.name',
    prophetess: 'npc.prophetess.name',
    skyKeeper: 'npc.skyKeeper.name',
    frostSage: 'npc.frostSage.name',
    templeScholar: 'npc.templeScholar.name',
    frostElder: 'npc.frostElder.name',
    frostGuard: 'npc.frostGuard.name',
    mountaineer: 'npc.mountaineer.name',
    frostVillager: 'npc.frostVillager.name',
    hauntedElder: 'npc.hauntedElder.name',
    hauntedGuard: 'npc.hauntedGuard.name',
    hauntedVillager: 'npc.hauntedVillager.name',
  };

  private static readonly HEALER_PRICES: Record<string, number> = {
    greenhollow: 0, millbrook: 5, portSapphire: 8,
    ironkeep: 12, frostwatch: 15, oasisHaven: 18, ruinsCamp: 18,
    embersRest: 25, lastBastion: 35, havensEdge: 35,
    stormreachVillage: 40, frostfallVillage: 40,
    sunkenTempleVillage: 40, twilightVillage: 40,
  };


  /** Scale dungeon floor dimensions by grade: K/1/2 = 60%, 3/4 = 80%, 5/6 = 100% */
  private static gradeScaledSize(size: number): number {
    // All ages get the same dungeon size — no grade-based scaling
    return size;
  }

  private renderNPCs(def: typeof mapDefs[string]): void {
    for (const npc of def.npcs) {
      if (npc.id === 'healer') continue; // healer rendered separately inside clinic
      const spriteKey = WorldMapScene.NPC_SPRITE_MAP[npc.id]
        ?? (WorldMapScene.FEMALE_NPCS.has(npc.id) ? 'npc-f' : 'npc');
      const sprite = this.add.sprite(
        npc.x * TILE_SIZE + TILE_SIZE / 2,
        npc.y * TILE_SIZE + TILE_SIZE / 2,
        spriteKey
      ).setOrigin(0.5).setScale(1);
      this.npcSprites.push(sprite);
    }

    // Shopkeeper (inside shop behind counter, Dragon Quest style)
    if (def.shopId) {
      const sx = def.width - 4; // center tile of 3-wide shop starting at width-5
      const sy = 12; // wall row (behind counter tile)
      const sprite = this.add.sprite(
        sx * TILE_SIZE + TILE_SIZE / 2,
        sy * TILE_SIZE + TILE_SIZE / 2 - 4, // nudge up so head pokes above counter
        'shopkeeper'
      ).setOrigin(0.5).setScale(1).setDepth(5);
      this.npcSprites.push(sprite);
    }

    // Healer (inside clinic behind counter, same pattern as shopkeeper)
    if (def.type === 'town') {
      const hx = def.width - 13; // center tile of 3-wide clinic starting at width-14
      const hy = 12; // inside clinic behind counter
      const sprite = this.add.sprite(
        hx * TILE_SIZE + TILE_SIZE / 2,
        hy * TILE_SIZE + TILE_SIZE / 2,
        'npc-healer'
      ).setOrigin(0.5).setScale(1).setDepth(5);
      this.npcSprites.push(sprite);
      // Counter is now built into the npc-healer sprite — no separate overlay needed
    }

    // Save point
    if (def.savePoint) {
      const sp = this.add.sprite(
        def.savePoint.x * TILE_SIZE + TILE_SIZE / 2,
        def.savePoint.y * TILE_SIZE + TILE_SIZE / 2,
        'save-point'
      ).setOrigin(0.5).setScale(1);
      this.npcSprites.push(sp); // track for cleanup on map change
    }
  }

  private createHero(): void {
    if (this.hero) this.hero.destroy();
    this.hero = this.add.sprite(
      this.heroTileX * TILE_SIZE + TILE_SIZE / 2,
      this.heroTileY * TILE_SIZE + TILE_SIZE / 2,
      'hero-walk', 0
    ).setOrigin(0.5).setDepth(10).setScale(1);
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys();

    // Menu key
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.questOverlayOpen) {
        this.hideQuestOverlay();
        return;
      }
      if (this.midCrystalOverlayOpen) {
        this.hideMidFloorCrystalMenu();
        return;
      }
      if (this.warpOverlayOpen) {
        this.hideWarpMenu();
        return;
      }
      if (this.healerOverlayOpen) {
        this.hideHealerOverlay();
        return;
      }
      if (this.itemOverlayOpen) {
        this.hideFieldItemMenu();
        return;
      }
      if (!this.showingMessage && !this.isMoving) {
        this.scene.launch('MenuScene');
        this.scene.pause();
      }
    });

    // Interact key
    this.input.keyboard?.on('keydown-Z', () => {
      if (this.questOverlayOpen) {
        this.confirmQuestOption();
        return;
      }
      if (this.midCrystalOverlayOpen) {
        this.confirmMidFloorCrystalOption();
        return;
      }
      if (this.warpOverlayOpen) {
        this.confirmWarpOption();
        return;
      }
      if (this.healerOverlayOpen) {
        this.confirmHealerOption();
        return;
      }
      if (this.itemOverlayOpen) {
        this.useFieldItem();
        return;
      }
      if (this.showingMessage) {
        this.advanceDialog();
        return;
      }
      this.interact();
    });
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (this.questOverlayOpen) {
        this.confirmQuestOption();
        return;
      }
      if (this.midCrystalOverlayOpen) {
        this.confirmMidFloorCrystalOption();
        return;
      }
      if (this.warpOverlayOpen) {
        this.confirmWarpOption();
        return;
      }
      if (this.healerOverlayOpen) {
        this.confirmHealerOption();
        return;
      }
      if (this.itemOverlayOpen) {
        this.useFieldItem();
        return;
      }
      if (this.showingMessage) {
        this.advanceDialog();
        return;
      }
      this.interact();
    });

    // Close overlay
    this.input.keyboard?.on('keydown-X', () => {
      if (this.questOverlayOpen) {
        this.hideQuestOverlay();
        return;
      }
      if (this.midCrystalOverlayOpen) {
        this.hideMidFloorCrystalMenu();
        return;
      }
      if (this.warpOverlayOpen) {
        this.hideWarpMenu();
        return;
      }
      if (this.healerOverlayOpen) {
        this.hideHealerOverlay();
        return;
      }
      if (this.itemOverlayOpen) {
        this.hideFieldItemMenu();
      }
    });

    // Navigate overlay
    this.input.keyboard?.on('keydown-UP', () => {
      if (this.questOverlayOpen) {
        this.questOverlayIndex = Math.max(0, this.questOverlayIndex - 1);
        this.updateQuestOverlaySelection();
        return;
      }
      if (this.midCrystalOverlayOpen) {
        this.midCrystalOverlayIndex = Math.max(0, this.midCrystalOverlayIndex - 1);
        this.updateMidFloorCrystalSelection();
        return;
      }
      if (this.warpOverlayOpen) {
        this.warpOverlayIndex = Math.max(0, this.warpOverlayIndex - 1);
        this.updateWarpSelection();
        return;
      }
      if (this.healerOverlayOpen) {
        this.healerOverlayIndex = Math.max(0, this.healerOverlayIndex - 1);
        this.updateHealerSelection();
        return;
      }
      if (this.itemOverlayOpen && this.itemOverlayItems.length > 0) {
        this.itemOverlayIndex = Math.max(0, this.itemOverlayIndex - 1);
        this.updateFieldItemSelection();
      }
    });
    this.input.keyboard?.on('keydown-DOWN', () => {
      if (this.questOverlayOpen) {
        this.questOverlayIndex = Math.min(1, this.questOverlayIndex + 1);
        this.updateQuestOverlaySelection();
        return;
      }
      if (this.midCrystalOverlayOpen) {
        this.midCrystalOverlayIndex = Math.min(1, this.midCrystalOverlayIndex + 1);
        this.updateMidFloorCrystalSelection();
        return;
      }
      if (this.warpOverlayOpen) {
        this.warpOverlayIndex = Math.min(this.warpFloors.length, this.warpOverlayIndex + 1);
        this.updateWarpSelection();
        return;
      }
      if (this.healerOverlayOpen) {
        this.healerOverlayIndex = Math.min(1, this.healerOverlayIndex + 1);
        this.updateHealerSelection();
        return;
      }
      if (this.itemOverlayOpen && this.itemOverlayItems.length > 0) {
        this.itemOverlayIndex = Math.min(this.itemOverlayItems.length - 1, this.itemOverlayIndex + 1);
        this.updateFieldItemSelection();
      }
    });

    // Field item shortcut
    this.input.keyboard?.on('keydown-I', () => {
      if (!this.showingMessage && !this.isMoving && !this.itemOverlayOpen && !this.healerOverlayOpen && !this.questOverlayOpen) {
        this.showFieldItemMenu();
      }
    });
  }

  update(): void {
    this.updateCompass();
    this.updateVisibleTiles();
    this.renderMinimap(); // Terrain redraws (throttled internally to 300ms)
    this.updateMinimapPlayerDot();
    this.updateLavaCourse();
    this.updateDarknessPulse();
    this.updateWindTower();
    this.updateMazeHunter();
    this.updatePoisonDot();
    this.updateTripwireGlow();
    // Dev mode: show player coordinates
    if (gameState.devMode) {
      const tile = this.mapData[this.heroTileY]?.[this.heroTileX] ?? '?';
      const coordStr = `(${this.heroTileX}, ${this.heroTileY}) tile:${tile}`;
      if (!this.coordText) {
        this.coordText = this.add.text(
          UI_OFFSET_X + Math.round(8 * S), UI_OFFSET_Y + GAME_HEIGHT - Math.round(16 * S),
          coordStr,
          { fontSize: `${Math.round(8 * S)}px`, color: '#00ff00', fontFamily: FONT_FAMILY, backgroundColor: '#000000aa', padding: { x: 4, y: 2 } }
        ).setDepth(200).setScrollFactor(0);
      } else {
        this.coordText.setText(coordStr);
      }
    }
    if (this.isMoving || this.showingMessage || this.itemOverlayOpen || this.healerOverlayOpen || this.warpOverlayOpen || this.midCrystalOverlayOpen || this.questOverlayOpen) return;

    let dx = 0, dy = 0;
    let dir = 0;

    if (this.cursors.left.isDown) { dx = -1; dir = 1; }
    else if (this.cursors.right.isDown) { dx = 1; dir = 2; }
    else if (this.cursors.up.isDown) { dy = -1; dir = 3; }
    else if (this.cursors.down.isDown) { dy = 1; dir = 0; }
    else return;

    // Mirror rooms: invert movement directions
    if (this.mirrorActive) {
      dx = -dx;
      dy = -dy;
      // Also invert the visual direction
      if (dir === 0) dir = 3;
      else if (dir === 3) dir = 0;
      else if (dir === 1) dir = 2;
      else if (dir === 2) dir = 1;
    }

    this.heroDir = dir;
    const newX = this.heroTileX + dx;
    const newY = this.heroTileY + dy;

    // Update hero frame for direction
    this.hero.setFrame(dir * 3);

    // Check for map transitions BEFORE canMove — this allows impassable
    // marker tiles (overworld towns/dungeons) to trigger on bump, not step.
    const transition = this.checkTransition(newX, newY);
    if (transition) {
      this.performTransition(transition);
      return;
    }

    // ── Forest-maze edge transitions ──
    // Player must walk ONTO the edge opening tile first, then press direction again
    // to trigger the transition (going out of bounds).
    const fmDef = mapDefs[this.currentMapId];
    if (fmDef.mechanic === 'forest-maze') {
      const mapW = this.mapData[0]?.length ?? 0;
      const mapH = this.mapData.length;

      // East edge: player at (mapW-1, y) presses right → newX = mapW (out of bounds)
      if (newX >= mapW && dx > 0) {
        if (this.heroTileY === this.forestMazeCorrectExitY) {
          // Correct exit → next floor
          if (this.currentFloor < (fmDef.floors ?? 1)) {
            this.currentFloor++;
            gameState.encounterManager.reset();
            this.loadMap(this.currentMapId);
            // Spawn at west edge center of new floor
            const newMapH = this.mapData.length;
            this.heroTileX = 1;
            this.heroTileY = Math.floor(newMapH / 2);
            this.hero.x = this.heroTileX * TILE_SIZE + TILE_SIZE / 2;
            this.hero.y = this.heroTileY * TILE_SIZE + TILE_SIZE / 2;
            this.updatePosition();
            this.updateCamera();
            if (this.fogEnabled) this.updateFogVisibility();
            this.showMessage(t('dungeon.hauntedForest.floorTransition'));
          }
        } else {
          // Wrong exit → teleport back to entrance
          const isF1 = this.currentFloor === 1;
          this.heroTileX = isF1 ? Math.floor(mapW / 2) : 1;
          this.heroTileY = isF1 ? mapH - 2 : Math.floor(mapH / 2);
          this.hero.x = this.heroTileX * TILE_SIZE + TILE_SIZE / 2;
          this.hero.y = this.heroTileY * TILE_SIZE + TILE_SIZE / 2;
          this.updatePosition();
          this.updateCamera();
          if (this.fogEnabled) this.updateFogVisibility();
          audioManager.playSfx('menu_cancel');
          this.showMessage(t('dungeon.hauntedForest.lost'));
        }
        return;
      }

      // West edge: go back to previous floor (F2+)
      if (newX < 0 && this.currentFloor > 1) {
        this.currentFloor--;
        gameState.encounterManager.reset();
        this.loadMap(this.currentMapId);
        this.showMessage(t('dungeon.hauntedForest.floorBack'));
        return;
      }

      // South edge on F1: exit to overworld
      if (newY >= mapH && this.currentFloor === 1) {
        const conn = fmDef.connections[0];
        if (conn) {
          this.currentMapId = conn.targetMap;
          this.currentFloor = 1;
          this.loadMap(conn.targetMap);
          this.heroTileX = conn.toX;
          this.heroTileY = conn.toY;
          this.hero.x = this.heroTileX * TILE_SIZE + TILE_SIZE / 2;
          this.hero.y = this.heroTileY * TILE_SIZE + TILE_SIZE / 2;
          this.updatePosition();
          this.updateCamera();
        }
        return;
      }

      // South edge on final floor after boss defeated: exit to overworld (east side)
      if (newY >= mapH && this.currentFloor === (fmDef.floors ?? 1)) {
        const bossFlag = `boss.${fmDef.bossId}.defeated`;
        if (gameState.player.state.storyFlags[bossFlag]) {
          // Use second connection (east exit) if available, else first
          const conn = fmDef.connections.length > 1 ? fmDef.connections[1] : fmDef.connections[0];
          if (conn) {
            this.currentMapId = conn.targetMap;
            this.currentFloor = 1;
            this.loadMap(conn.targetMap);
            this.heroTileX = conn.toX;
            this.heroTileY = conn.toY;
            this.hero.x = this.heroTileX * TILE_SIZE + TILE_SIZE / 2;
            this.hero.y = this.heroTileY * TILE_SIZE + TILE_SIZE / 2;
            this.updatePosition();
            this.updateCamera();
          }
          return;
        }
      }
    }

    // Overworld signs (tile 11 = grass sign, tile 20 = sand sign) — show directional message on bump
    const def0 = mapDefs[this.currentMapId];
    if (def0.type === 'overworld') {
      const signTile = this.mapData[newY]?.[newX];
      if (signTile === 11 || signTile === 20) {
        const sign = overworldSigns.find(s => s.x === newX && s.y === newY);
        if (sign) {
          // Resolve sign text from branches using i18n map names
          if (sign.branches) {
            const lines = sign.branches.map(b => {
              const names = b.mapIds.map(id => t(`map.${id}`)).join(', ');
              return `${b.arrow} ${names}`;
            });
            this.showMessage(lines.join('\n'));
          } else {
            this.showMessage(t(sign.textKey));
          }
        }
        return;
      }
    }

    if (!this.canMove(newX, newY)) {
      // Bump-to-interact: trigger interaction with whatever is on the target tile
      const bumpDef = mapDefs[this.currentMapId];

      // NPC interaction
      for (const npc of bumpDef.npcs) {
        if (npc.x === newX && npc.y === newY) {
          if (npc.id === 'healer') {
            this.handleHealer();
          } else if (npc.id === 'shopkeeper') {
            const shopDef = mapDefs[this.currentMapId];
            this.scene.launch('ShopScene', { shopId: shopDef.shopId });
            this.scene.pause();
          } else {
            this.handleNpcInteraction(npc);
          }
          return;
        }
      }
      // Shopkeeper (not in npcs array, placed via shopId)
      if (bumpDef.shopId) {
        const shopX = bumpDef.width - 4;
        const shopY = 12;
        // Only trigger when bumping the shopkeeper directly
        if (newX === shopX && newY === shopY) {
          this.scene.launch('ShopScene', { shopId: bumpDef.shopId });
          this.scene.pause();
          return;
        }
      }
      // Healer (not always in npcs array)
      if (bumpDef.type === 'town') {
        const healerX = bumpDef.width - 13;
        const healerY = 12;
        if (newX === healerX && newY === healerY) {
          this.handleHealer();
          return;
        }
      }

      // Tile-based interaction (boss, plaque, sign — NOT crystals, those need Enter key)
      const bumpTile = this.mapData[newY]?.[newX];
      if (bumpTile === TILE_ENTRANCE_PLAQUE) {
        this.interact(); // Delegate to existing plaque interaction
        return;
      }
      if (bumpTile === 7) {
        // Boss tile — trigger boss encounter
        this.interact();
        return;
      }
      if (bumpTile === 4) {
        // Treasure chest — open on bump
        this.tryOpenTreasure(newX, newY);
        return;
      }
      if (bumpTile === 11 || bumpTile === 20) {
        // Sign — read on bump (11 = grass sign, 20 = sand sign)
        this.interact();
        return;
      }
      // Overworld wind barrier (tile 13) — silent push-back
      if (bumpTile === 13 && (bumpDef.type === 'overworld' || bumpDef.type === 'portal-overworld')) {
        const pushX = this.heroTileX - dx;
        const pushY = this.heroTileY - dy;
        if (pushX >= 0 && pushX < this.mapData[0].length && pushY >= 0 && pushY < this.mapData.length) {
          const pushTile = this.mapData[pushY][pushX];
          if (pushTile !== 2 && pushTile !== 4) {
            this.isMoving = true;
            this.heroTileX = pushX;
            this.heroTileY = pushY;
            this.tweens.add({
              targets: this.hero,
              x: pushX * TILE_SIZE + TILE_SIZE / 2,
              y: pushY * TILE_SIZE + TILE_SIZE / 2,
              duration: 200,
              ease: 'Back.easeOut',
              onComplete: () => { this.isMoving = false; },
            });
          }
        }
        return;
      }
      // Wind barrier — push player back with tween + message
      if (bumpTile === TILE_WIND_BARRIER) {
        const stoneId = `windbreakerStone_${this.currentMapId}`;
        const hasStone = gameState.player.state.inventory.some(s => s.itemId === stoneId && s.quantity > 0);
        if (!hasStone) {
          // Push-back animation: slide hero 1 tile in opposite direction
          const pushX = this.heroTileX - dx;
          const pushY = this.heroTileY - dy;
          // Only push if destination is valid floor
          if (pushX >= 0 && pushX < this.mapData[0].length && pushY >= 0 && pushY < this.mapData.length
            && this.mapData[pushY][pushX] !== 1 && this.mapData[pushY][pushX] !== 5) {
            this.isMoving = true;
            this.heroTileX = pushX;
            this.heroTileY = pushY;
            this.tweens.add({
              targets: this.hero,
              x: pushX * TILE_SIZE + TILE_SIZE / 2,
              y: pushY * TILE_SIZE + TILE_SIZE / 2,
              duration: 200,
              ease: 'Back.easeOut',
              onComplete: () => {
                this.hero.x = Math.round(this.hero.x);
                this.hero.y = Math.round(this.hero.y);
                this.isMoving = false;
                this.updatePosition();
                this.showMessage(t('dungeon.windPushBack'));
              },
            });
          } else {
            this.showMessage(t('dungeon.windPushBack'));
          }
          return;
        }
        // If player has stone, canMove() already handled the consumption
        return;
      }
      // Crystal wall — bump message
      if (bumpTile === TILE_RED_BARRIER && bumpDef.mechanic === 'colored-keys') {
        this.showMessage(t('dungeon.crystalWallBlocked'));
        return;
      }
      // Crystal resonance pillar — bump to activate
      if (bumpTile === TILE_CRYSTAL_PILLAR && bumpDef.mechanic === 'colored-keys') {
        const pillarIdx = this.crystalPillars.findIndex(p => p.x === newX && p.y === newY);
        // Already-activated pillars don't respond to bumps
        if (pillarIdx >= 0 && this.crystalActivated.includes(pillarIdx)) {
          return;
        }
        if (pillarIdx >= 0) {
          // Check if this is the NEXT pillar in the sequence
          const nextIdx = this.crystalActivated.length;
          const expectedPillar = this.crystalSequence[nextIdx];

          if (pillarIdx === expectedPillar) {
            // CORRECT — activate this pillar
            this.crystalActivated.push(pillarIdx);

            // Save per-pillar activation flag immediately
            gameState.player.state.storyFlags[`pillar.${this.currentMapId}.f${this.currentFloor}.${pillarIdx}`] = true;

            // Visual: brighten pillar to super bright (push color toward white)
            if (this.tileGrid[newY]?.[newX]) {
              const c = this.crystalColors[this.crystalPillars[pillarIdx].colorIdx];
              const r = Math.min(255, ((c >> 16) & 0xff) + 100);
              const g = Math.min(255, ((c >> 8) & 0xff) + 100);
              const b = Math.min(255, (c & 0xff) + 100);
              this.tileGrid[newY][newX].setTint((r << 16) | (g << 8) | b);
            }

            // Flash effect (color-matched burst)
            const pillarColor = this.crystalColors[this.crystalPillars[pillarIdx].colorIdx];
            const fx = newX * TILE_SIZE + TILE_SIZE / 2;
            const fy = newY * TILE_SIZE + TILE_SIZE / 2;
            const flash = this.add.rectangle(fx, fy, TILE_SIZE * 2, TILE_SIZE * 2, pillarColor, 0.4).setDepth(95);
            this.tweens.add({ targets: flash, alpha: 0, duration: 300, onComplete: () => flash.destroy() });

            // Check if all pillars activated
            if (this.crystalActivated.length === this.crystalPillars.length) {
              // SUCCESS — shatter crystal wall
              this.time.delayedCall(600, () => {
                this.hideMessage();
                const rpfx = bumpDef.tileTheme === 'forest' ? 'forest' : bumpDef.tileTheme === 'tower' ? 'tower' : bumpDef.tileTheme === 'crystal' ? 'crystal' : bumpDef.tileTheme === 'ice' ? 'ice' : bumpDef.tileTheme === 'shadow' ? 'shadow' : bumpDef.castle ? 'castle' : 'dng';
                for (let sy = 0; sy < this.mapData.length; sy++) {
                  for (let sx = 0; sx < this.mapData[sy].length; sx++) {
                    if (this.mapData[sy][sx] === TILE_RED_BARRIER) {
                      this.mapData[sy][sx] = 0;
                      if (this.tileGrid[sy]?.[sx]) this.tileGrid[sy][sx].setTexture(`${rpfx}-0`);
                      gameState.player.state.storyFlags[`door.${this.currentMapId}.f${this.currentFloor}.${sx}.${sy}`] = true;
                    }
                  }
                }
                // White flash effect for wall shatter
                const cam = this.cameras.main;
                cam.flash(400, 255, 255, 255);
                gameState.player.state.storyFlags[`pillars.${this.currentMapId}.f${this.currentFloor}.solved`] = true;
                this.showMessage(t('dungeon.crystalResonanceSuccess'));
              });
            } else {
              // Show activation message with color name
              const colorName = this.crystalColorNames[this.crystalPillars[pillarIdx].colorIdx];
              this.showMessage(t('dungeon.crystalPillarActivated', { color: t(`crystal.color.${colorName}`) }));
            }
          } else {
            // WRONG pillar — dark flash on wrong pillar, reset all
            const fx = newX * TILE_SIZE + TILE_SIZE / 2;
            const fy = newY * TILE_SIZE + TILE_SIZE / 2;
            const flash = this.add.rectangle(fx, fy, TILE_SIZE * 2, TILE_SIZE * 2, 0x222222, 0.6).setDepth(95);
            this.tweens.add({ targets: flash, alpha: 0, duration: 400, onComplete: () => flash.destroy() });

            // Reset all previously activated pillars to dim and clear flags
            for (let ri = 0; ri < this.crystalPillars.length; ri++) {
              const p = this.crystalPillars[ri];
              if (this.tileGrid[p.y]?.[p.x]) {
                const fullColor = this.crystalColors[p.colorIdx];
                const r = Math.floor(((fullColor >> 16) & 0xff) * 0.5);
                const g = Math.floor(((fullColor >> 8) & 0xff) * 0.5);
                const b = Math.floor((fullColor & 0xff) * 0.5);
                const dimColor = (r << 16) | (g << 8) | b;
                this.tileGrid[p.y][p.x].setTint(dimColor);
              }
              // Clear per-pillar activation flag
              delete gameState.player.state.storyFlags[`pillar.${this.currentMapId}.f${this.currentFloor}.${ri}`];
            }
            this.crystalActivated = [];
            this.showMessage(t('dungeon.crystalPillarWrong'));
          }
        }
        return;
      }
      return;
    }

    this.isMoving = true;
    this.heroTileX = newX;
    this.heroTileY = newY;

    // Walking animation
    const walkFrame = dir * 3 + 1;
    this.hero.setFrame(walkFrame);

    this.tweens.add({
      targets: this.hero,
      x: newX * TILE_SIZE + TILE_SIZE / 2,
      y: newY * TILE_SIZE + TILE_SIZE / 2,
      duration: 150,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.hero.setFrame(dir * 3);
        // Snap to exact pixel to prevent float drift
        this.hero.x = Math.round(this.hero.x);
        this.hero.y = Math.round(this.hero.y);
        this.isMoving = false;
        this.onStep();
        this.updatePosition();

        // ── Dungeon mechanic effects after each step ──
        if (this.fogEnabled) this.updateFogVisibility();
        this.handleTorchPickup();
        this.handleIceSlide(dx, dy);
        this.handleQuicksandPull();
        this.handleLavaDamage();
        this.updateMirrorState();
      },
    });
  }

  private canMove(x: number, y: number): boolean {
    if (y < 0 || y >= this.mapData.length || x < 0 || x >= this.mapData[0].length) return false;
    const tile = this.mapData[y][x];
    const def = mapDefs[this.currentMapId];

    // Tile collision
    let passable = false;
    if (def.type === 'overworld' || def.type === 'portal-overworld') {
      // Marker tiles (6-10, 12, 15, 16, 19), signs (11, 20), dense forest (14) are impassable — transitions/messages trigger on bump
      passable = tile !== 2 && tile !== 4 && tile !== 6 && tile !== 7 && tile !== 8 && tile !== 9 && tile !== 10 && tile !== 11 && tile !== 12 && tile !== 14 && tile !== 15 && tile !== 16 && tile !== 19 && tile !== 20;
      // Wind barrier (13): impassable unless Storm Harpy defeated
      if (tile === 13) {
        passable = !!gameState.player.state.storyFlags['boss.stormHarpy.defeated'];
      }
    } else if (def.type === 'town') {
      // Town: walls, roofs, water, buildings, shop parts, and save crystal are impassable
      passable = tile !== 1 && tile !== 2 && tile !== 4 && tile !== 6 && tile !== 8
        && tile !== 9 && tile !== 10 && tile !== 11 && tile !== 12
        && tile !== 13 && tile !== 14 && tile !== 15;
    } else {
      // Dungeon: walls, lava, treasure chests, boss tiles, and entrance plaques are impassable
      // Hidden walls (17) are walkable, locked doors (15) block unless key held
      // Mechanic tiles: ice (25), pit (26), quicksand (27), torch (24), shadow-portal (29) are walkable
      // Entrance plaque (18) is on a wall — interact by facing it and pressing Z
      // Save crystal (14) on floor 1 is solid — interact by facing it and pressing Z
      // Tiles 6 (stairs up) and 9 (stairs down) are WALKABLE — transition fires on step
      passable = tile !== 1 && tile !== 5 && tile !== 4 && tile !== 7 && tile !== TILE_ENTRANCE_PLAQUE && tile !== TILE_CRYSTAL_PILLAR && tile !== 28;
      // Save crystal is ALWAYS solid (blocking) — interact by facing it and pressing Z
      if (tile === TILE_SAVE_CRYSTAL) passable = false;
      // Lava-course mechanic: lava (5) is passable during the passable phase
      if (tile === 5 && def.mechanic === 'lava-course' && this.lavaPhase) {
        passable = true;
      }
      // Hidden wall (17) overrides wall impassability — it looks like a wall but is walkable
      if (tile === TILE_HIDDEN_WALL) passable = true;
      // Locked door (15) blocks unless player has a key for this dungeon
      if (tile === TILE_LOCKED_DOOR) {
        const dungeonKeyId = `dungeonKey_${this.currentMapId}`;
        const hasKey = gameState.player.state.inventory.some(s => s.itemId === dungeonKeyId && s.quantity > 0);
        if (hasKey) {
          // Consume one key and unlock ALL connected door tiles (2-wide door)
          gameState.player.removeItem(dungeonKeyId, 1);
          const pfx = mapDefs[this.currentMapId].tileTheme === 'forest' ? 'forest' : mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower' : mapDefs[this.currentMapId].tileTheme === 'crystal' ? 'crystal' : mapDefs[this.currentMapId].tileTheme === 'ice' ? 'ice' : mapDefs[this.currentMapId].tileTheme === 'shadow' ? 'shadow' : mapDefs[this.currentMapId].castle ? 'castle' : 'dng';
          const w = this.mapData[0].length;
          // Unlock this tile + any adjacent tile 15s (the door pair)
          const doorTiles = [[x, y]];
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const nx = x + dx, ny = y + dy;
            if (ny >= 0 && ny < this.mapData.length && nx >= 0 && nx < w && this.mapData[ny][nx] === TILE_LOCKED_DOOR) {
              doorTiles.push([nx, ny]);
            }
          }
          for (const [dx2, dy2] of doorTiles) {
            this.mapData[dy2][dx2] = 0;
            if (this.tileGrid[dy2]?.[dx2]) {
              this.tileGrid[dy2][dx2].setTexture(`${pfx}-0`);
            }
            // Persist opened door in storyFlags so it stays open on re-entry
            gameState.player.state.storyFlags[`door.${this.currentMapId}.f${this.currentFloor}.${dx2}.${dy2}`] = true;
          }
          this.showMessage(t('dungeon.doorUnlocked'));
          passable = true;
        } else {
          this.showMessage(t('dungeon.doorNeedKey'));
          passable = false;
        }
      }
      // Wind barrier (19) blocks unless player has a windbreaker stone
      if (tile === TILE_WIND_BARRIER) {
        const stoneId = `windbreakerStone_${this.currentMapId}`;
        const hasStone = gameState.player.state.inventory.some(s => s.itemId === stoneId && s.quantity > 0);
        if (hasStone) {
          // Consume stone and calm the wind
          gameState.player.removeItem(stoneId, 1);
          const pfx = mapDefs[this.currentMapId].tileTheme === 'forest' ? 'forest' : mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower' : mapDefs[this.currentMapId].tileTheme === 'crystal' ? 'crystal' : mapDefs[this.currentMapId].tileTheme === 'ice' ? 'ice' : mapDefs[this.currentMapId].tileTheme === 'shadow' ? 'shadow' : mapDefs[this.currentMapId].castle ? 'castle' : 'dng';
          const w = this.mapData[0].length;
          // Remove this barrier + any adjacent wind barrier tiles
          const barrierTiles = [[x, y]];
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const nx = x + dx, ny = y + dy;
            if (ny >= 0 && ny < this.mapData.length && nx >= 0 && nx < w && this.mapData[ny][nx] === TILE_WIND_BARRIER) {
              barrierTiles.push([nx, ny]);
            }
          }
          for (const [bx, by] of barrierTiles) {
            this.mapData[by][bx] = 0;
            if (this.tileGrid[by]?.[bx]) {
              this.tileGrid[by][bx].setTexture(`${pfx}-0`);
            }
            // Persist calmed barrier in storyFlags so it stays open on re-entry
            gameState.player.state.storyFlags[`door.${this.currentMapId}.f${this.currentFloor}.${bx}.${by}`] = true;
          }
          // Brief wind-calming visual effect (blue flash)
          const flashX = x * TILE_SIZE + TILE_SIZE / 2;
          const flashY = y * TILE_SIZE + TILE_SIZE / 2;
          const flash = this.add.rectangle(flashX, flashY, TILE_SIZE * 3, TILE_SIZE * 3, 0x6699ff, 0.5).setDepth(95);
          this.tweens.add({
            targets: flash,
            alpha: 0,
            scaleX: 2,
            scaleY: 2,
            duration: 500,
            ease: 'Power2',
            onComplete: () => flash.destroy(),
          });
          this.showMessage(t('dungeon.windCalmed'));
          passable = true;
        } else {
          // Push back — handled in the bump section; just block here
          passable = false;
        }
      }
      // Crystal wall (tile 20) — always impassable (opened only by solving pillar sequence)
      if (tile === TILE_RED_BARRIER) {
        passable = false;
      }
    }
    if (!passable) return false;

    // NPC collision
    for (const npc of def.npcs) {
      if (npc.x === x && npc.y === y) return false;
    }

    return true;
  }

  private checkTransition(x: number, y: number): { targetMap: string; toX: number; toY: number; toFloor?: number } | null {
    // Skip transitions for a few steps after arriving (prevent re-entry loops)
    if (this.transitionCooldown > 0) { this.transitionCooldown--; return null; }
    const def = mapDefs[this.currentMapId];
    const h = this.mapData.length;
    const w = this.mapData[0]?.length ?? 0;

    // ── TOWN: exit by walking off the map edge ──
    if (def.type === 'town') {
      if (x < 0 || x >= w || y < 0 || y >= h) {
        const conn = def.connections[0];
        if (conn) return { targetMap: conn.targetMap, toX: conn.toX, toY: conn.toY };
      }
    }

    // ── TOWER floor 1: exit by walking off the south edge ──
    if (def.tileTheme === 'tower' && this.currentFloor === 1 && y >= h) {
      const conn = def.connections[0];
      if (conn) return { targetMap: conn.targetMap, toX: conn.toX, toY: conn.toY };
    }

    // Out of bounds = no transition for other map types
    const tile = this.mapData[y]?.[x];
    if (tile === undefined) return null;

    // ── OVERWORLD: step on any marker tile → find nearest connection ──
    if (def.type === 'overworld') {
      if (tile === 6 || tile === 7 || tile === 8 || tile === 9 || tile === 10 || tile === 12 || tile === 15 || tile === 16 || tile === 19) {
        let bestConn = def.connections[0];
        let bestDist = Infinity;
        for (const conn of def.connections) {
          const d = Math.abs(conn.fromX - x) + Math.abs(conn.fromY - y);
          if (d < bestDist) { bestDist = d; bestConn = conn; }
        }
        if (bestConn && bestDist <= 3) {
          return { targetMap: bestConn.targetMap, toX: bestConn.toX, toY: bestConn.toY, toFloor: bestConn.toFloor };
        }
      }
    }

    // Portal-overworld: tile 6=village, tile 7=dungeon, tile 9=exit portal
    if (def.type === 'portal-overworld') {
      const tile = this.mapData[y]?.[x];
      if (tile === 6 || tile === 7) {
        // Find the village or dungeon map that connects back to this portal land
        const targets = Object.values(mapDefs).filter(m =>
          m.connections.some(c => c.targetMap === this.currentMapId)
          && ((tile === 6 && m.type === 'town') || (tile === 7 && m.type === 'dungeon'))
        );
        if (targets.length > 0) {
          const target = targets[0];
          const conn2 = target.connections.find(c => c.targetMap === this.currentMapId);
          return { targetMap: target.id, toX: conn2?.fromX ?? 8, toY: conn2?.fromY ?? 14 };
        }
      }
      if (tile === 9) {
        const conn = def.connections[0];
        if (conn) return { targetMap: conn.targetMap, toX: conn.toX, toY: conn.toY };
      }
    }

    // Town exit is ONLY via map edge (see edge check above). Tile 7 is decorative only.

    // ── DUNGEON: simple tile-based transitions ──
    if (def.type === 'dungeon') {
      // Tile 6 = stairs up / exit
      if (tile === 6) {
        if (this.currentFloor > 1) {
          return { targetMap: '__floor_up__', toX: 0, toY: 0 };
        } else {
          // Floor 1: exit to overworld
          const conn = def.connections[0];
          if (conn) return { targetMap: conn.targetMap, toX: conn.toX, toY: conn.toY };
        }
      }
      // Tile 9 = stairs down
      if (tile === 9) return { targetMap: '__floor_down__', toX: 0, toY: 0 };
      // Tile 10/12 = boss-exit portal/stairs
      if (tile === 10 || tile === 12) {
        const isGate = def.connections.length > 1;
        const conn = isGate ? def.connections[def.connections.length - 1] : def.connections[0];
        if (conn) return { targetMap: conn.targetMap, toX: conn.toX, toY: conn.toY };
      }
      // Tile 11 = boss warp portal
      if (tile === 11) {
        return { targetMap: '__boss_warp__', toX: 0, toY: 0, toFloor: def.floors ?? 1 };
      }
    }

    return null;
  }

  private performTransition(target: { targetMap: string; toX: number; toY: number; toFloor?: number }): void {
    // Block Crystal Cave entry until Giant Toad defeated (crystal required)
    if (target.targetMap === 'crystalCave' && !gameState.player.state.storyFlags['boss.giantToad.defeated']) {
      this.isMoving = false;
      this.showMessage(t('dungeon.crystalCave.locked'));
      return;
    }

    // Block Shadow Cave entry until Storm Harpy defeated (Shadow Crystal required)
    // Bypass if dragon already defeated (save compatibility)
    if (target.targetMap === 'shadowCave'
        && !gameState.player.state.storyFlags['boss.stormHarpy.defeated']
        && !gameState.player.state.storyFlags['boss.dragon.defeated']) {
      this.isMoving = false;
      this.showMessage(t('dungeon.shadowCave.locked'));
      return;
    }

    // Block Volcanic Forge entry until Sand Golem defeated (Desert Tomb seal)
    if (target.targetMap === 'volcanicForge'
        && !gameState.player.state.storyFlags['boss.sandGolem.defeated']
        && !gameState.player.state.storyFlags['boss.flameTitan.defeated']) {
      this.isMoving = false;
      this.showMessage(t('dungeon.volcanicForge.locked'));
      return;
    }

    // Block Magma Tunnels entry until Sand Golem defeated
    if (target.targetMap === 'magmaTunnels'
        && !gameState.player.state.storyFlags['boss.sandGolem.defeated']
        && !gameState.player.state.storyFlags['boss.lavaWyrm.defeated']) {
      this.isMoving = false;
      this.showMessage(t('dungeon.magmaTunnels.locked'));
      return;
    }

    // Hard gate: Demon Castle requires all 4 legendary relics
    if (target.targetMap === 'demonCastle') {
      const eq = gameState.player.state.equipment;
      const inv = gameState.player.state.inventory;
      const needed: Record<string, string> = {
        weapon: 'excalibur', armor: 'aegisOfDawn', shield: 'galeShield', helmet: 'crownOfWisdom',
      };
      const hasItem = (id: string) => eq[Object.keys(needed).find(s => needed[s] === id)! as keyof typeof eq] === id || inv.some(s => s.itemId === id);
      const missing = Object.values(needed)
        .filter(id => !hasItem(id))
        .map(id => t(items[id].nameKey));
      if (missing.length > 0) {
        this.isMoving = false;
        this.showMessage(t('demonCastle.sealed', { missing: missing.join(', ') }));
        return;
      }
    }

    // Block gate dungeon north entrance until boss defeated (skip for boss warp portals)
    if (target.targetMap !== '__boss_warp__' && target.toFloor && target.toFloor > 1) {
      const targetDef = mapDefs[target.targetMap];
      if (targetDef?.bossId && !gameState.player.state.storyFlags[`boss.${targetDef.bossId}.defeated`]) {
        this.isMoving = false;
        this.showMessage(t('dungeon.gateBlocked'));
        return;
      }
    }

    // ── Quest-gated dungeon access ──
    // Some dungeons require a quest to be active or completed before entry.
    // Map from dungeon mapId to the quest that gates it plus a hint NPC/location.
    const questGatedDungeons: Record<string, { questId: string; hintKey: string }> = {
      whisperingWoodsCave: { questId: 'owlsLesson', hintKey: 'npc.sage.greeting' },
      coastalReef: { questId: 'drakeCargo', hintKey: 'npc.drake.greeting' },
      oasisDepths: { questId: 'lunasMap', hintKey: 'npc.luna.greeting' },
      scorchedRuins: { questId: 'ancientRelic', hintKey: 'npc.archaeologist' },
      emberMines: { questId: 'flameCloak', hintKey: 'npc.forgemaster' },
      obsidianCavern: { questId: 'lunasProphecy', hintKey: 'npc.luna.greeting' },
    };
    const qGate = questGatedDungeons[target.targetMap];
    if (qGate) {
      const ps = gameState.player.state;
      const isActiveOrDone = ps.activeQuests.includes(qGate.questId) || ps.completedQuests.includes(qGate.questId);
      if (!isActiveOrDone) {
        this.isMoving = false;
        // Use dungeon-specific blocked message if available, fall back to generic
        const specificKey = `quest.dungeonBlocked.${target.targetMap}`;
        const specificMsg = t(specificKey);
        this.showMessage(specificMsg !== `[${specificKey}]` ? specificMsg : t('quest.dungeonBlocked'));
        return;
      }
    }

    // Block movement during transition to prevent re-entry
    this.isMoving = true;

    // Smooth black screen transition: instantly show solid black, do heavy work,
    // then fade out. Using instant black avoids the freeze-during-tween problem
    // since synchronous map loading blocks the renderer.
    const cam = this.cameras.main;
    const blackRect = this.add.rectangle(
      cam.width / 2, cam.height / 2, cam.width + 400, cam.height + 400,
      0x000000, 1
    ).setDepth(999).setScrollFactor(0, 0).setOrigin(0.5, 0.5);

    // Wait 50ms (3 frames at 60fps) so Phaser renders the black screen,
    // THEN do the heavy map loading. Using delayedCall keeps us in Phaser's loop.
    this.time.delayedCall(50, () => {
      try {
      const def = mapDefs[this.currentMapId];

      if (target.targetMap === '__boss_warp__') {
        // Boss warp portal — teleport directly to boss floor
        this.currentFloor = target.toFloor ?? (def.floors ?? 1);
        gameState.encounterManager.reset();
        this.loadMap(this.currentMapId);
        // Scan for boss tile (7) and spawn nearby
        let foundBoss = false;
        for (let sy = 0; sy < this.mapData.length && !foundBoss; sy++) {
          for (let sx = 0; sx < this.mapData[sy].length; sx++) {
            if (this.mapData[sy][sx] === 7) {
              this.heroTileX = sx;
              this.heroTileY = Math.min(this.mapData.length - 2, sy + 2);
              foundBoss = true;
              break;
            }
          }
        }
        if (!foundBoss) {
          // Fallback: entrance position
          this.heroTileX = Math.floor(this.effectiveWidth / 2);
          this.heroTileY = (def.castle || def.tileTheme === 'tower') ? this.effectiveHeight - 2 : 1;
        }
        this.updatePosition();
        this.createHero();
        this.updateCamera();
      } else if (target.targetMap === '__floor_down__') {
        // Go to next floor (deeper into dungeon)
        const maxFloor = def.floors ?? 1;
        if (this.currentFloor >= maxFloor) { blackRect.destroy(); this.isMoving = false; return; }
        this.currentFloor++;
        gameState.encounterManager.reset();
        this.loadMap(this.currentMapId);
        // Scan for entrance tile (stairs-up, tile 6) and spawn adjacent
        const enterFromBottom = def.castle || def.tileTheme === 'tower';
        const entrance = this.findDungeonEntrance(enterFromBottom ? this.effectiveHeight : 0);
        if (entrance) {
          this.heroTileX = entrance.x;
          this.heroTileY = entrance.y;
        } else {
          this.heroTileX = Math.floor(this.effectiveWidth / 2);
          this.heroTileY = enterFromBottom ? this.effectiveHeight - 2 : 1;
        }
        this.updatePosition();
        this.createHero();
        this.updateCamera();
        // Re-apply fog visibility around new spawn position
        if (this.fogEnabled) this.updateFogVisibility();
        // Forest-themed dungeons: show immersive transition message
        if (def.tileTheme === 'forest') {
          this.showMessage(t('dungeon.hauntedForest.floorTransition'));
        }
        // Wind-mechanic dungeons (Storm Nest): no floor transition message (tower interior)
      } else if (target.targetMap === '__floor_up__') {
        // Go to previous floor (toward entrance)
        if (this.currentFloor <= 1) { blackRect.destroy(); this.isMoving = false; return; } // Safety: don't go below floor 1
        this.currentFloor--;
        gameState.encounterManager.reset();
        this.loadMap(this.currentMapId);
        // After regenerating the map, scan for stairs-down (tile 9) to spawn near
        if (def.castle || def.tileTheme === 'tower') {
          // Castle/Tower: previous floor reached by going down, appear near stairs-down (tile 9)
          let foundCastleStairs = false;
          for (let sy = 0; sy < this.mapData.length && !foundCastleStairs; sy++) {
            for (let sx = 0; sx < this.mapData[sy].length; sx++) {
              if (this.mapData[sy][sx] === 9) {
                this.heroTileX = sx;
                this.heroTileY = Math.min(this.effectiveHeight - 2, sy + 1);
                foundCastleStairs = true;
                break;
              }
            }
          }
          if (!foundCastleStairs) {
            this.heroTileX = Math.floor(this.effectiveWidth / 2);
            this.heroTileY = 2;
          }
        } else {
          // Standard: scan mapData for stairs-down tile and spawn adjacent
          let foundStairs = false;
          for (let sy = 0; sy < this.mapData.length && !foundStairs; sy++) {
            for (let sx = 0; sx < this.mapData[sy].length; sx++) {
              if (this.mapData[sy][sx] === 9) {
                this.heroTileX = sx;
                this.heroTileY = Math.max(1, sy - 1);
                foundStairs = true;
                break;
              }
            }
          }
          if (!foundStairs) {
            // Fallback: center bottom
            this.heroTileX = Math.floor(this.effectiveWidth / 2);
            this.heroTileY = this.effectiveHeight - 3;
          }
        }
        this.updatePosition();
        // Re-create hero at corrected position (loadMap created it at old position)
        this.createHero();
        this.updateCamera();
        // Re-apply fog visibility around new spawn position
        if (this.fogEnabled) this.updateFogVisibility();
      } else {
        // Normal map transition — clamp target floor to grade cap (for gate re-entry)
        const targetDef = mapDefs[target.targetMap];

        // Track dungeon entry point for escape crystal (return to where player came from)
        if (targetDef?.type === 'dungeon') {
          (gameState as any).__dungeonEntryMap = this.currentMapId;
          (gameState as any).__dungeonEntryX = this.heroTileX;
          (gameState as any).__dungeonEntryY = this.heroTileY;
        }

        // Mark town as visited for compass system
        if (targetDef?.type === 'town') {
          this.markTownVisited(target.targetMap);
        }

        const maxFloor = targetDef ? (targetDef.floors ?? 1) : 999;
        this.currentFloor = Math.min(target.toFloor ?? 1, maxFloor);
        this.heroTileX = target.toX;
        this.heroTileY = target.toY;
        this.updatePosition();
        gameState.encounterManager.reset();
        this.loadMap(target.targetMap);

        // For dungeons: connection toX/toY are based on full-size dimensions.
        // Grade scaling shrinks the map, moving the entrance tile.
        // Scan for the actual entrance and snap the player to it.
        if (targetDef?.type === 'dungeon') {
          console.log('[DEBUG] Entering dungeon:', target.targetMap, 'mapData size:', this.mapData.length, 'x', this.mapData[0]?.length);
          // Count tile 6 occurrences
          let tile6count = 0;
          for (let y = 0; y < this.mapData.length; y++) for (let x = 0; x < this.mapData[y].length; x++) if (this.mapData[y][x] === 6) tile6count++;
          console.log('[DEBUG] Tile 6 count:', tile6count, 'currentMapId:', this.currentMapId);
          const spawn = this.findDungeonEntrance(target.toY);
          console.log('[DEBUG] findDungeonEntrance result:', spawn);
          if (spawn) {
            this.heroTileX = spawn.x;
            this.heroTileY = spawn.y;
          } else {
            // Fallback: scan entire map for tile 6
            let found6 = false;
            for (let sy = 0; sy < this.mapData.length && !found6; sy++) {
              for (let sx = 0; sx < this.mapData[sy].length; sx++) {
                if (this.mapData[sy][sx] === 6) {
                  this.heroTileX = sx;
                  this.heroTileY = Math.min(this.mapData.length - 1, sy + 1);
                  found6 = true;
                  break;
                }
              }
            }
            if (!found6) {
              if (targetDef?.mechanic === 'forest-maze') {
                // Forest-maze F1: spawn at south entrance opening
                this.heroTileX = Math.floor((this.mapData[0]?.length ?? 25) / 2);
                this.heroTileY = (this.mapData.length ?? 25) - 2;
              } else if (targetDef?.tileTheme === 'tower' || targetDef?.castle) {
                this.heroTileX = Math.floor(this.effectiveWidth / 2);
                this.heroTileY = this.effectiveHeight - 3;
              } else {
                this.heroTileX = Math.floor(this.effectiveWidth / 2);
                this.heroTileY = Math.floor(this.effectiveHeight / 2);
              }
            }
          }
          this.updatePosition();
          this.createHero();
          this.updateCamera();
          if (this.fogEnabled) this.updateFogVisibility();
        }
      }
      this.isMoving = false;
      this.transitionCooldown = 1; // skip 1 step to prevent immediate re-trigger
      // Fade OUT the black rect over 400ms
      if (blackRect && blackRect.scene) {
        blackRect.setDepth(999).setScrollFactor(0, 0);
        this.tweens.add({
          targets: blackRect,
          alpha: 0,
          duration: 400,
          onComplete: () => { blackRect.destroy(); },
        });
      }
      } catch (err) {
        console.error('[Transition Error]', err);
        this.isMoving = false;
        if (blackRect && blackRect.scene) blackRect.destroy();
      }
    }); // end delayedCall
  }

  /** Scan dungeon map for the entrance tile closest to the requested entry side.
   *  Looks for stairs-up (6), boss-exit portal (10), or boss-exit stairs (12). */
  private findDungeonEntrance(requestedY: number): { x: number; y: number } | null {
    const h = this.mapData.length;
    const w = this.mapData[0]?.length ?? 0;
    // Determine if entering from top or bottom based on requested Y
    const enterFromBottom = requestedY > h / 2;

    // Collect all entrance/exit tiles: 6=stairs-up, 10=boss-exit-portal, 12=boss-exit-stairs
    const stairs: { x: number; y: number }[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = this.mapData[y][x];
        if (t === 6 || t === 10 || t === 12) stairs.push({ x, y });
      }
    }
    if (stairs.length === 0) return null;

    // Pick the one closest to the expected side
    let best = stairs[0];
    if (enterFromBottom) {
      // Bottom entrance: pick stairs with highest y
      for (const s of stairs) { if (s.y > best.y) best = s; }
      // Spawn 1 tile ABOVE the stairs (toward center) to avoid standing on exit tile
      return { x: best.x, y: Math.max(0, best.y - 1) };
    } else {
      // Top entrance: pick stairs with lowest y
      for (const s of stairs) { if (s.y < best.y) best = s; }
      // Spawn 1 tile BELOW (south of) the stairs to prevent immediate re-exit
      return { x: best.x, y: Math.min(h - 1, best.y + 1) };
    }
  }

  private onStep(): void {
    this.stepCount++;
    const def = mapDefs[this.currentMapId];

    // ── Dungeon tile step interactions ──
    if (def.type === 'dungeon') {
      const tile = this.mapData[this.heroTileY]?.[this.heroTileX];

      // (Floor key tile 16 removed — keys are now found inside treasure chests)

      // Save crystal is now always solid — interaction handled via Z key in interact()
      // (player cannot walk onto it, so no step-based interaction needed)

      // Hidden wall (tile 17): discover and reveal secret tiles
      if (tile === TILE_HIDDEN_WALL) {
        const hiddenKey = `hidden.${this.currentMapId}.f${this.currentFloor}.${this.heroTileX}.${this.heroTileY}`;
        if (!gameState.player.state.storyFlags[hiddenKey]) {
          gameState.player.state.storyFlags[hiddenKey] = true;
          audioManager.playSfx('treasure_open');
          this.showMessage(t('dungeon.hiddenWall'));
          this.revealHiddenWallTiles(this.heroTileX, this.heroTileY);
        }
      }

      // Shadow portal (tile 29): teleport to linked portal
      if (tile === TILE_SHADOW_PORTAL && this.shadowPortalEnabled && !this.portalCooldown) {
        const heroPos = `${this.heroTileX},${this.heroTileY}`;
        for (const pair of this.portalPairs) {
          const aKey = `${pair.a.x},${pair.a.y}`;
          const bKey = `${pair.b.x},${pair.b.y}`;
          let target: { x: number; y: number } | null = null;
          if (heroPos === aKey) target = pair.b;
          else if (heroPos === bKey) target = pair.a;
          if (target) {
            this.portalCooldown = true;
            this.isMoving = true;
            // Fade to black
            this.cameras.main.fadeOut(300, 0, 0, 0);
            this.cameras.main.once('camerafadeoutcomplete', () => {
              // Teleport hero
              this.heroTileX = target!.x;
              this.heroTileY = target!.y;
              this.hero.x = this.heroTileX * TILE_SIZE + TILE_SIZE / 2;
              this.hero.y = this.heroTileY * TILE_SIZE + TILE_SIZE / 2;
              this.updatePosition();
              this.updateCamera();
              if (this.fogEnabled) this.updateFogVisibility();
              // Fade back in
              this.cameras.main.fadeIn(300, 0, 0, 0);
              audioManager.playSfx('crystal_obtain');
              this.showMessage(t('dungeon.twilightDungeon.portal'));
              this.isMoving = false;
              // Clear cooldown after a short delay to prevent re-teleport
              this.time.delayedCall(500, () => {
                this.portalCooldown = false;
              });
            });
            break;
          }
        }
      }
      // Clear portal cooldown when stepping OFF a portal tile
      if (tile !== TILE_SHADOW_PORTAL && this.portalCooldown) {
        this.portalCooldown = false;
      }

      // Spike trap (tile 30 untriggered, 32 triggered): deals heavy damage — 20% maxHP (min 30)
      // Act 3 players arrive with ~150-220 HP; this deals ~30-44 damage — very punishing
      if (tile === TILE_SPIKE_TRAP || tile === TILE_SPIKE_TRIGGERED) {
        const spikeDmg = Math.max(30, Math.floor(gameState.player.totalMaxHp * 0.20));
        gameState.player.state.hp = Math.max(1, gameState.player.state.hp - spikeDmg);
        this.updateHUD();
        this.cameras.main.shake(150, 0.01);
        // On first trigger: change tile to triggered version (spikes visibly out)
        if (tile === TILE_SPIKE_TRAP) {
          this.mapData[this.heroTileY][this.heroTileX] = TILE_SPIKE_TRIGGERED;
          const spkPfx = mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower'
            : mapDefs[this.currentMapId].castle ? 'castle' : 'dng';
          if (this.tileGrid[this.heroTileY]?.[this.heroTileX]) {
            this.tileGrid[this.heroTileY][this.heroTileX].setTexture(`${spkPfx}-32`);
          }
        }
        const spikeFlash = this.add.rectangle(
          UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
          GAME_WIDTH * 2, GAME_HEIGHT * 2, 0xff2222
        ).setDepth(200).setScrollFactor(0).setAlpha(0.4);
        this.tweens.add({ targets: spikeFlash, alpha: 0, duration: 400, onComplete: () => spikeFlash.destroy() });
        this.showMessage(t('dungeon.banditHideout.spikeTrap'));
      }

      // Tripwire (tile 31): wall-to-wall invisible wire — triggers poison on contact
      if (tile === TILE_TRIPWIRE) {
        const twPfx = mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower'
          : mapDefs[this.currentMapId].castle ? 'castle' : 'dng';
        // Find full span of wire in this row (may span multiple tiles wall-to-wall)
        const wireY = this.heroTileY;
        let wireXMin = this.heroTileX, wireXMax = this.heroTileX;
        while (wireXMin > 0 && this.mapData[wireY]?.[wireXMin - 1] === TILE_TRIPWIRE) wireXMin--;
        while (wireXMax < (this.mapData[0]?.length ?? 0) - 1 && this.mapData[wireY]?.[wireXMax + 1] === TILE_TRIPWIRE) wireXMax++;
        // Remove all tripwire tiles in the span
        for (let wx = wireXMin; wx <= wireXMax; wx++) {
          this.mapData[wireY][wx] = 0;
          if (this.tileGrid[wireY]?.[wx]) this.tileGrid[wireY][wx].setTexture(`${twPfx}-0`).clearTint();
        }
        // Brief white wire snap — thin world-space line at wire Y position across its full span
        const wirePixelW = (wireXMax - wireXMin + 1) * TILE_SIZE;
        const wireCenterX = (wireXMin + (wireXMax - wireXMin) / 2) * TILE_SIZE + TILE_SIZE / 2;
        const wireCenterY = wireY * TILE_SIZE + TILE_SIZE / 2;
        const wireVis = this.add.rectangle(wireCenterX, wireCenterY, wirePixelW, 3, 0xffffff)
          .setDepth(200).setAlpha(1);
        this.tweens.add({ targets: wireVis, alpha: 0, duration: 600, onComplete: () => wireVis.destroy() });
        // Apply poison DoT for 20 seconds
        gameState.player.state.poisonedUntil = Date.now() + 20000;
        this.lastPoisonTickWallTime = Date.now();
        // Camera shake + green gas flash waves
        this.cameras.main.shake(200, 0.015);
        const gasColors = [0x44aa22, 0x66cc44, 0x22aa44];
        for (let gi = 0; gi < 3; gi++) {
          const gasFlash = this.add.rectangle(
            UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
            GAME_WIDTH * 2, GAME_HEIGHT * 2, gasColors[gi]
          ).setDepth(200).setScrollFactor(0).setAlpha(0);
          this.tweens.add({
            targets: gasFlash, alpha: 0.3, duration: 150, delay: gi * 220,
            yoyo: true, onComplete: () => gasFlash.destroy(),
          });
        }
        this.showMessage(t('dungeon.banditHideout.tripwire'));
      }
    }

    // Maze-hunter: increment step count
    if (this.mazeHunterEnabled && !this.mazeHunterDefeated) {
      this.mazeHunterStepCount++;
      // Check if boss is on same tile as player (collision after player steps)
      if (this.mazeHunterActive && this.mazeHunterBossTileX === this.heroTileX && this.mazeHunterBossTileY === this.heroTileY) {
        this.triggerMazeHunterBattle();
        return;
      }
    }

    // Darkness pulse patrol collision → forced battle with shadow wisp
    if (this.checkDarknessPatrolCollision()) {
      this.isMoving = true; // block movement immediately
      this.showMessage(t('dungeon.shadowCave.patrolCaught'));
      this.time.delayedCall(500, () => {
        this.startBattle(monsters.shadowWisp);
      });
      return;
    }

    // No encounters in towns or dev mode
    if (def.type === 'town' || gameState.devMode) return;

    // Determine zone
    let zone: string | null;
    if (this.currentMapId === 'overworld') {
      zone = gameState.getOverworldZone(this.heroTileX, this.heroTileY);
    } else {
      zone = def.encounterZone ?? null;
    }

    if (!zone) return;

    this.currentEncounterZone = zone;

    // Set dungeon flag so EncounterManager applies reduced rates in dungeons
    gameState.encounterManager.isDungeon = (def.type === 'dungeon');

    // Random encounter
    const monster = gameState.encounterManager.onStep(zone);
    if (monster) {
      this.startBattle(monster);
    }
  }

  private startBattle(monster: typeof monsters[string], isBoss = false): void {
    this.isMoving = true; // Block input during transition
    // Clear any lingering messages before battle transition
    this.hideMessage();
    this.showingMessage = false;
    this.dialogQueue = [];
    this.dialogCallback = undefined;

    if (isBoss) {
      // Dramatic boss transition: screen shake + red flashes + fade to black
      this.cameras.main.shake(300, 0.02);
      const flash1 = this.add.rectangle(
        UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
        GAME_WIDTH * 2, GAME_HEIGHT * 2, 0xffaa00
      ).setDepth(200).setScrollFactor(0).setAlpha(0);

      // Three red flashes
      this.tweens.add({
        targets: flash1, alpha: 0.7, duration: 80, yoyo: true,
        onComplete: () => {
          this.tweens.add({
            targets: flash1, alpha: 0.8, duration: 80, yoyo: true,
            onComplete: () => {
              this.tweens.add({
                targets: flash1, alpha: 1, duration: 80, yoyo: true,
                onComplete: () => {
                  // Fade to black
                  this.cameras.main.fadeOut(400, 0, 0, 0);
                  this.cameras.main.once('camerafadeoutcomplete', () => {
                    flash1.destroy();
                    this.scene.launch('BattleScene', { monster, zone: this.currentEncounterZone });
                    this.scene.pause();
                    this.isMoving = false;
                  });
                },
              });
            },
          });
        },
      });
    } else {
      // Regular encounter: white flash + quick fade
      const flash = this.add.rectangle(
        UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
        GAME_WIDTH * 2, GAME_HEIGHT * 2, 0xffffff
      ).setDepth(200).setScrollFactor(0).setAlpha(0);

      this.tweens.add({
        targets: flash, alpha: 1, duration: 100, yoyo: true,
        onComplete: () => {
          this.cameras.main.fadeOut(200, 0, 0, 0);
          this.cameras.main.once('camerafadeoutcomplete', () => {
            flash.destroy();
            this.scene.launch('BattleScene', { monster, zone: this.currentEncounterZone });
            this.scene.pause();
            this.isMoving = false;
          });
        },
      });
    }
  }

  private interact(): void {
    if (this.isMoving || this.showingMessage) return;
    const def = mapDefs[this.currentMapId];

    // Calculate the tile the player is facing
    let facedX = this.heroTileX;
    let facedY = this.heroTileY;
    if (this.heroDir === 0) facedY += 1;      // down
    else if (this.heroDir === 1) facedX -= 1;  // left
    else if (this.heroDir === 2) facedX += 1;  // right
    else if (this.heroDir === 3) facedY -= 1;  // up

    // Check if facing the save point
    if (def.savePoint && def.savePoint.x === facedX && def.savePoint.y === facedY) {
      gameState.saveGame();
      audioManager.playSfx('save');
      this.showMessage(t('npc.savePoint'));
      gameState.player.fullHeal();
      this.updateHUD();
      return;
    }

    // Check if facing an NPC
    for (const npc of def.npcs) {
      if (npc.x === facedX && npc.y === facedY) {
        if (npc.id === 'healer') {
          this.handleHealer();
          return;
        }
        this.handleNpcInteraction(npc);
        return;
      }
    }

    // Check if facing a tripwire — player can cut/disarm it before walking through
    if (def.type === 'dungeon' && this.currentMapId === 'banditHideout') {
      const facedTile = (facedY >= 0 && facedY < this.mapData.length && facedX >= 0 && facedX < (this.mapData[0]?.length ?? 0))
        ? this.mapData[facedY]?.[facedX] : -1;
      if (facedTile === TILE_TRIPWIRE) {
        const twPfx = 'dng';
        const wireY = facedY;
        let wireXMin = facedX, wireXMax = facedX;
        while (wireXMin > 0 && this.mapData[wireY]?.[wireXMin - 1] === TILE_TRIPWIRE) wireXMin--;
        while (wireXMax < (this.mapData[0]?.length ?? 0) - 1 && this.mapData[wireY]?.[wireXMax + 1] === TILE_TRIPWIRE) wireXMax++;
        for (let wx = wireXMin; wx <= wireXMax; wx++) {
          this.mapData[wireY][wx] = 0;
          if (this.tileGrid[wireY]?.[wx]) this.tileGrid[wireY][wx].setTexture(`${twPfx}-0`).clearTint();
        }
        // Brief white snap flash (screen-space, thin horizontal bar)
        const wireFlash = this.add.rectangle(
          UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
          GAME_WIDTH * 2, 4, 0xffffff
        ).setDepth(200).setScrollFactor(0).setAlpha(0.9);
        this.tweens.add({ targets: wireFlash, alpha: 0, duration: 400, onComplete: () => wireFlash.destroy() });
        this.showMessage(t('dungeon.banditHideout.tripwireCut'));
        return;
      }
    }

    // Check if facing an entrance plaque (tile 18)
    if (this.tryReadPlaque(facedX, facedY)) return;

    // Check if facing a save crystal (solid tile, interact by facing + Z)
    if (def.type === 'dungeon'
        && facedY >= 0 && facedY < this.mapData.length
        && facedX >= 0 && facedX < this.mapData[0].length
        && this.mapData[facedY][facedX] === TILE_SAVE_CRYSTAL) {

      if (this.currentFloor === 1) {
        // Floor 1 entrance crystal: save + warp menu to deeper floors
        const totalFloors = def.floors ?? 1;
        const availableFloors: number[] = [];
        for (let f = 2; f <= totalFloors; f++) {
          if (gameState.player.state.storyFlags[`warp.${this.currentMapId}.f${f}`]) {
            availableFloors.push(f);
          }
        }
        if (def.bossId && gameState.player.state.storyFlags[`warp.${this.currentMapId}.boss`]) {
          availableFloors.push(-1);
        }
        if (availableFloors.length > 0) {
          this.showWarpMenu(availableFloors, totalFloors);
        } else {
          gameState.saveGame();
          audioManager.playSfx('save');
          gameState.player.fullHeal();
          this.updateHUD();
          this.showMessage(t('dungeon.crystalSaveEntrance'));
        }
      } else {
        // Mid-floor crystal: save + set warp flag + offer warp to entrance
        const warpFlag = `warp.${this.currentMapId}.f${this.currentFloor}`;
        if (!gameState.player.state.storyFlags[warpFlag]) {
          gameState.player.state.storyFlags[warpFlag] = true;
        }
        // Also set explicit entrance crystal visibility flag so floor 1 crystal
        // is guaranteed to appear when the map is regenerated
        gameState.player.state.storyFlags[`entrance.crystal.${this.currentMapId}.visible`] = true;
        gameState.saveGame();
        audioManager.playSfx('save');
        gameState.player.fullHeal();
        this.updateHUD();
        // Show choice popup: "Progress saved! Warp to entrance?"
        this.showMidFloorCrystalMenu();
      }
      return;
    }

    // Check if facing a boss tile
    if (this.tryBossInteract(facedX, facedY)) return;

    // Check if facing a treasure chest
    if (this.tryOpenTreasure(facedX, facedY)) return;

    // Fallback: check save point within ±1 range (for when standing on it or beside it)
    if (def.savePoint) {
      if (Math.abs(def.savePoint.x - this.heroTileX) <= 1 && Math.abs(def.savePoint.y - this.heroTileY) <= 1) {
        gameState.saveGame();
        audioManager.playSfx('save');
        this.showMessage(t('npc.savePoint'));
        gameState.player.fullHeal();
        this.updateHUD();
        return;
      }
    }

    // (NPC interaction requires facing + adjacent — no fallback range check)

    // Fallback: check treasure chests in all adjacent tiles
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const [dx, dy] of dirs) {
      if (this.tryOpenTreasure(this.heroTileX + dx, this.heroTileY + dy)) return;
    }

    // Check shop (interact only when directly in front of the shopkeeper)
    if (def.shopId) {
      const sx = def.width - 4; // shopkeeper X
      const sy = 12; // shopkeeper Y (behind counter)
      // Player must be at shopkeeper X, one tile south (facing north toward shopkeeper)
      if (this.heroTileX === sx && this.heroTileY === sy + 1 && this.heroDir === 3) {
        this.scene.launch('ShopScene', { shopId: def.shopId });
        this.scene.pause();
        return;
      }
    }
  }

  private handleHealer(): void {
    const p = gameState.player;
    const healerName = t('npc.healer.name');
    const speaker = healerName !== '[npc.healer.name]' ? healerName : undefined;

    // Already full HP
    if (p.state.hp >= p.totalMaxHp) {
      this.showMessage(t('npc.healer.fullHp'), speaker);
      return;
    }

    const price = WorldMapScene.HEALER_PRICES[this.currentMapId] ?? 100;

    // Free healing (Greenhollow)
    if (price === 0) {
      p.fullHeal();
      audioManager.playSfx('save');
      this.showMessage(t('npc.healer.healFree'), speaker);
      this.updateHUD();
      return;
    }

    // Not enough gold
    if (p.state.gold < price) {
      this.showMessage(t('npc.healer.noGold', { price }), speaker);
      return;
    }

    // Show healer confirmation overlay (shop-style popup)
    this.showHealerOverlay(price);
  }

  private showHealerOverlay(price: number): void {
    this.healerOverlayOpen = true;
    this.healerOverlayIndex = 0;
    this.healerOverlayPrice = price;
    this.healerOverlayTexts = [];

    const p = gameState.player;
    const hpMissing = p.totalMaxHp - p.state.hp;

    const boxW = Math.round(260 * S);
    const boxH = Math.round(110 * S);
    const boxX = UI_OFFSET_X + GAME_WIDTH / 2;
    const boxY = UI_OFFSET_Y + GAME_HEIGHT / 2;

    this.healerOverlayBox = this.add.rectangle(boxX, boxY, boxW, boxH, COLORS.MENU_BG, 0.95)
      .setStrokeStyle(2, COLORS.MENU_BORDER)
      .setDepth(200)
      .setScrollFactor(0);

    // Greeting/question
    const greeting = this.add.text(boxX, boxY - boxH / 2 + Math.round(16 * S), t('npc.healer.popupTitle'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
      wordWrap: { width: boxW - Math.round(24 * S) },
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
    this.healerOverlayTexts.push(greeting);

    // HP info
    const hpInfo = this.add.text(boxX, boxY - boxH / 2 + Math.round(36 * S), `HP ${p.state.hp}/${p.totalMaxHp}  (+${hpMissing})`, {
      fontSize: `${Math.round(10 * S)}px`, color: '#88cc88', fontFamily: FONT_FAMILY,
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
    this.healerOverlayTexts.push(hpInfo);

    // Option 1: Heal (cost)
    const healLabel = `${t('npc.healer.healOption')}  (${price} G)`;
    const opt1 = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY + Math.round(4 * S), healLabel, {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.healerOverlayTexts.push(opt1);

    // Option 2: Leave
    const opt2 = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY + Math.round(28 * S), t('npc.healer.leaveOption'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.healerOverlayTexts.push(opt2);

    // Cursor
    this.healerOverlayCursor = this.add.text(boxX - boxW / 2 + Math.round(22 * S), boxY + Math.round(4 * S), '>', {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
  }

  private hideHealerOverlay(): void {
    this.healerOverlayOpen = false;
    this.healerOverlayBox?.destroy();
    this.healerOverlayTexts.forEach(t => t.destroy());
    this.healerOverlayTexts = [];
    this.healerOverlayCursor?.destroy();
  }

  private updateHealerSelection(): void {
    // Option texts are at indices 2 and 3 in healerOverlayTexts
    const opt1 = this.healerOverlayTexts[2];
    const opt2 = this.healerOverlayTexts[3];
    if (opt1) opt1.setColor(this.healerOverlayIndex === 0 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    if (opt2) opt2.setColor(this.healerOverlayIndex === 1 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    if (this.healerOverlayCursor) {
      const target = this.healerOverlayIndex === 0 ? opt1 : opt2;
      if (target) this.healerOverlayCursor.y = target.y;
    }
  }

  private confirmHealerOption(): void {
    if (this.healerOverlayIndex === 0) {
      // Heal
      const p = gameState.player;
      p.state.gold -= this.healerOverlayPrice;
      p.fullHeal();
      audioManager.playSfx('save');
      this.hideHealerOverlay();
      const hn = t('npc.healer.name');
      this.showMessage(t('npc.healer.healed', { price: this.healerOverlayPrice }), hn !== '[npc.healer.name]' ? hn : undefined);
      this.updateHUD();
    } else {
      // Leave
      this.hideHealerOverlay();
    }
  }

  // ── Warp Crystal Menu ──

  private showWarpMenu(availableFloors: number[], totalFloors: number): void {
    this.warpOverlayOpen = true;
    this.warpOverlayIndex = 0;
    this.warpFloors = availableFloors;
    this.warpOverlayTexts = [];

    const optionCount = availableFloors.length + 1; // +1 for Cancel
    const boxW = Math.round(260 * S);
    const boxH = Math.round((40 + optionCount * 24) * S);
    const boxX = UI_OFFSET_X + GAME_WIDTH / 2;
    const boxY = UI_OFFSET_Y + GAME_HEIGHT / 2;

    this.warpOverlayBox = this.add.rectangle(boxX, boxY, boxW, boxH, COLORS.MENU_BG, 0.95)
      .setStrokeStyle(2, COLORS.MENU_BORDER)
      .setDepth(200)
      .setScrollFactor(0);

    // Title
    const title = this.add.text(boxX, boxY - boxH / 2 + Math.round(16 * S), t('dungeon.warpTitle'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
      wordWrap: { width: boxW - Math.round(24 * S) },
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
    this.warpOverlayTexts.push(title);

    // Floor options
    let yOff = Math.round(36 * S);
    for (let i = 0; i < availableFloors.length; i++) {
      const f = availableFloors[i];
      const label = f === -1
        ? t('dungeon.warpBossFloor')
        : t('dungeon.warpFloor', { floor: f });
      const opt = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY - boxH / 2 + yOff, label, {
        fontSize: `${Math.round(11 * S)}px`, color: i === 0 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
      }).setDepth(201).setScrollFactor(0);
      this.warpOverlayTexts.push(opt);
      yOff += Math.round(24 * S);
    }

    // Cancel option
    const cancel = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY - boxH / 2 + yOff, t('dungeon.warpCancel'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.warpOverlayTexts.push(cancel);

    // Cursor
    this.warpOverlayCursor = this.add.text(boxX - boxW / 2 + Math.round(22 * S), boxY - boxH / 2 + Math.round(36 * S), '>', {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
  }

  private hideWarpMenu(): void {
    this.warpOverlayOpen = false;
    this.warpOverlayBox?.destroy();
    this.warpOverlayTexts.forEach(txt => txt.destroy());
    this.warpOverlayTexts = [];
    this.warpOverlayCursor?.destroy();
    this.warpFloors = [];
  }

  private updateWarpSelection(): void {
    // Option texts start at index 1 (index 0 is title)
    for (let i = 1; i < this.warpOverlayTexts.length; i++) {
      const isSelected = i - 1 === this.warpOverlayIndex;
      this.warpOverlayTexts[i].setColor(isSelected ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    }
    const target = this.warpOverlayTexts[this.warpOverlayIndex + 1];
    if (this.warpOverlayCursor && target) {
      this.warpOverlayCursor.y = target.y;
    }
  }

  private confirmWarpOption(): void {
    if (this.warpOverlayIndex >= this.warpFloors.length) {
      // Cancel
      this.hideWarpMenu();
      return;
    }

    const selectedFloor = this.warpFloors[this.warpOverlayIndex];
    const def = mapDefs[this.currentMapId];
    this.hideWarpMenu();

    // Teleport to the selected floor
    this.isMoving = true;
    this.cameras.main.fadeOut(200, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (selectedFloor === -1) {
        // Boss floor
        this.currentFloor = def.floors ?? 1;
      } else {
        this.currentFloor = selectedFloor;
      }
      gameState.encounterManager.reset();
      this.loadMap(this.currentMapId);

      // Find the save crystal (tile 14) on the target floor and spawn near it
      let foundCrystal = false;
      for (let sy = 0; sy < this.mapData.length && !foundCrystal; sy++) {
        for (let sx = 0; sx < this.mapData[sy].length; sx++) {
          if (this.mapData[sy][sx] === TILE_SAVE_CRYSTAL) {
            this.heroTileX = sx;
            this.heroTileY = Math.min(this.mapData.length - 2, sy + 1);
            foundCrystal = true;
            break;
          }
        }
      }
      if (!foundCrystal) {
        // Fallback: entrance position
        this.heroTileX = Math.floor(this.effectiveWidth / 2);
        this.heroTileY = (def.castle || def.tileTheme === 'tower') ? this.effectiveHeight - 2 : 1;
      }

      this.updatePosition();
      this.createHero();
      this.updateCamera();
      this.isMoving = false;
      this.cameras.main.fadeIn(200, 0, 0, 0);
    });
  }

  // ── Mid-floor Crystal Menu ──

  private showMidFloorCrystalMenu(): void {
    this.midCrystalOverlayOpen = true;
    this.midCrystalOverlayIndex = 0;
    this.midCrystalOverlayTexts = [];

    const boxW = Math.round(260 * S);
    const boxH = Math.round(100 * S);
    const boxX = UI_OFFSET_X + GAME_WIDTH / 2;
    const boxY = UI_OFFSET_Y + GAME_HEIGHT / 2;

    this.midCrystalOverlayBox = this.add.rectangle(boxX, boxY, boxW, boxH, COLORS.MENU_BG, 0.95)
      .setStrokeStyle(2, COLORS.MENU_BORDER)
      .setDepth(200)
      .setScrollFactor(0);

    // Title
    const title = this.add.text(boxX, boxY - boxH / 2 + Math.round(16 * S), t('dungeon.crystalSave'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
      wordWrap: { width: boxW - Math.round(24 * S) },
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
    this.midCrystalOverlayTexts.push(title);

    // Option 1: Warp to entrance (Yes)
    const opt1 = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY + Math.round(4 * S), t('dungeon.warpToEntrance'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.midCrystalOverlayTexts.push(opt1);

    // Option 2: Cancel
    const opt2 = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY + Math.round(28 * S), t('dungeon.warpCancel'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.midCrystalOverlayTexts.push(opt2);

    // Cursor
    this.midCrystalOverlayCursor = this.add.text(boxX - boxW / 2 + Math.round(22 * S), boxY + Math.round(4 * S), '>', {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
  }

  private hideMidFloorCrystalMenu(): void {
    this.midCrystalOverlayOpen = false;
    this.midCrystalOverlayBox?.destroy();
    this.midCrystalOverlayTexts.forEach(txt => txt.destroy());
    this.midCrystalOverlayTexts = [];
    this.midCrystalOverlayCursor?.destroy();
  }

  private updateMidFloorCrystalSelection(): void {
    const opt1 = this.midCrystalOverlayTexts[1];
    const opt2 = this.midCrystalOverlayTexts[2];
    if (opt1) opt1.setColor(this.midCrystalOverlayIndex === 0 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    if (opt2) opt2.setColor(this.midCrystalOverlayIndex === 1 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    if (this.midCrystalOverlayCursor) {
      const target = this.midCrystalOverlayIndex === 0 ? opt1 : opt2;
      if (target) this.midCrystalOverlayCursor.y = target.y;
    }
  }

  private confirmMidFloorCrystalOption(): void {
    if (this.midCrystalOverlayIndex === 1) {
      // Cancel — just close
      this.hideMidFloorCrystalMenu();
      return;
    }
    // Warp to floor 1 entrance
    const def = mapDefs[this.currentMapId];
    this.hideMidFloorCrystalMenu();
    this.isMoving = true;
    this.cameras.main.fadeOut(200, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.currentFloor = 1;
      gameState.encounterManager.reset();
      this.loadMap(this.currentMapId);
      // Spawn at entrance
      const enterBottom = def.castle || def.tileTheme === 'tower';
      const entrance = this.findDungeonEntrance(enterBottom ? this.effectiveHeight : 0);
      if (entrance) {
        this.heroTileX = entrance.x;
        this.heroTileY = entrance.y;
      } else {
        this.heroTileX = Math.floor(this.effectiveWidth / 2);
        this.heroTileY = enterBottom ? this.effectiveHeight - 2 : 1;
      }
      this.updatePosition();
      this.createHero();
      this.updateCamera();
      this.isMoving = false;
      this.cameras.main.fadeIn(200, 0, 0, 0);
    });
  }

  // ── Entrance Plaque ──

  private tryReadPlaque(x: number, y: number): boolean {
    if (y < 0 || y >= this.mapData.length || x < 0 || x >= this.mapData[0].length) return false;
    if (this.mapData[y][x] !== TILE_ENTRANCE_PLAQUE) return false;

    const def = mapDefs[this.currentMapId];
    if (def.type !== 'dungeon') return false;

    // Crystal Cave: show sequence hint or cryptic message
    if (def.mechanic === 'colored-keys') {
      const solved = !!gameState.player.state.storyFlags[`pillars.${this.currentMapId}.f${this.currentFloor}.solved`];
      if (solved) {
        this.showMessage(t('dungeon.crystalPlaqueSolved'));
      } else if (this.currentFloor === 1) {
        // Floor 1: cryptic hint only
        this.showMessage(t('dungeon.crystalPlaqueCryptic'));
      } else {
        // Floor 2+: show ONLY the color sequence
        const seq = this.crystalSequenceColors.map(c => t(`crystal.color.${c}`));
        this.showMessage(seq.join(' → '));
      }
      return true;
    }

    // Look up plaque text by dungeon id
    const plaqueKey = `dungeon.${this.currentMapId}.plaque`;
    const plaqueText = t(plaqueKey);
    if (plaqueText && plaqueText !== plaqueKey) {
      this.showMessage(plaqueText);
    } else {
      this.showMessage(t('dungeon.plaqueDefault'));
    }
    return true;
  }

  private tryBossInteract(x: number, y: number): boolean {
    if (y < 0 || y >= this.mapData.length || x < 0 || x >= this.mapData[0].length) return false;
    if (this.mapData[y][x] !== 7) return false;

    const def = mapDefs[this.currentMapId];
    if (def.type !== 'dungeon' || !def.bossId) return false;
    if (gameState.player.state.storyFlags[`boss.${def.bossId}.defeated`]) return false;

    const boss = monsters[def.bossId];
    if (!boss) return false;

    this.pendingBossId = def.bossId;
    this.currentEncounterZone = def.encounterZone;
    audioManager.playSfx('boss_intro');

    // Mark boss as encountered and auto-save so portal is available on retry
    const encFlag = `boss.${def.bossId}.encountered`;
    if (!gameState.player.state.storyFlags[encFlag]) {
      gameState.player.state.storyFlags[encFlag] = true;
      gameState.autoSave();
    }

    // Build pre-battle dialog from i18n keys
    const dialogMessages = [
      t(`dungeon.${this.currentMapId}.boss.dialog1`),
      t(`dungeon.${this.currentMapId}.boss.dialog2`),
      t(`dungeon.${this.currentMapId}.boss.dialog3`),
    ];

    // Add boss taunt if available (narrative flavor before battle)
    const tauntKey = `boss.taunt.${def.bossId}`;
    const taunt = t(tauntKey);
    if (taunt !== `[${tauntKey}]`) {
      dialogMessages.push(taunt);
    }

    this.showDialogSequence(dialogMessages, () => {
      this.startBattle(boss, true);
    });

    return true;
  }

  private tryOpenTreasure(x: number, y: number): boolean {
    if (y < 0 || y >= this.mapData.length || x < 0 || x >= this.mapData[0].length) return false;
    if (this.mapData[y][x] !== 4) return false;
    // Tile 4 is treasure in dungeons, but mountain on overworld — only allow in dungeons
    const mapType = mapDefs[this.currentMapId].type;
    if (mapType === 'overworld' || mapType === 'portal-overworld') return false;

    const def = mapDefs[this.currentMapId];
    const chestKey = def.type === 'dungeon'
      ? `chest.${this.currentMapId}.f${this.currentFloor}.${x}.${y}`
      : `chest.${this.currentMapId}.${x}.${y}`;
    if (gameState.player.state.storyFlags[chestKey]) {
      this.showMessage(t('treasure.empty'));
      return true;
    }

    // Mark as opened
    gameState.player.state.storyFlags[chestKey] = true;
    audioManager.playSfx('treasure_open');

    // Change tile to opened (cracked floor)
    this.mapData[y][x] = 8; // opened treasure tile
    // Update just the single tile sprite — no full re-render to avoid camera snap
    const tileIdx = y * this.mapData[0].length + x;
    const tileObj = this.tileLayer.getAt(tileIdx) as Phaser.GameObjects.Image;
    const prefix = mapDefs[this.currentMapId].tileTheme === 'forest' ? 'forest' : mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower' : mapDefs[this.currentMapId].tileTheme === 'crystal' ? 'crystal' : mapDefs[this.currentMapId].tileTheme === 'ice' ? 'ice' : mapDefs[this.currentMapId].tileTheme === 'shadow' ? 'shadow' : mapDefs[this.currentMapId].castle ? 'castle' : 'dng';
    tileObj.setTexture(`${prefix}-8`);
    // Face the hero toward the chest
    const dx = x - this.heroTileX, dy = y - this.heroTileY;
    if (Math.abs(dx) > Math.abs(dy)) {
      this.heroDir = dx > 0 ? 2 : 1; // right or left
    } else {
      this.heroDir = dy > 0 ? 0 : 3; // down or up
    }
    this.hero.setFrame(this.heroDir * 3);

    // Check if this chest is a mimic (Act 3+)
    const posKey = `${x},${y}`;
    if (this.mimicChestPositions.has(posKey)) {
      this.mimicChestPositions.delete(posKey);
      // Save mimic defeat flag
      const mimicKey = `mimic.${this.currentMapId}.f${this.currentFloor}.${posKey}`;
      gameState.player.state.storyFlags[mimicKey] = true;
      this.pendingMimicReward = true;
      this.showMessage(t('treasure.mimic'));
      this.time.delayedCall(800, () => {
        this.startBattle(monsters.mimic);
      });
      return true;
    }

    // Check if this is the golden chest (maze-hunter F6: holy amulet)
    if (this.goldenChestPos && x === this.goldenChestPos.x && y === this.goldenChestPos.y) {
      this.goldenChestPos = undefined;
      gameState.player.addItem('holyAmulet', 1);
      audioManager.playSfx('crystal_obtain');
      // Golden sparkle animation
      const chestScreenX = x * TILE_SIZE + TILE_SIZE / 2;
      const chestScreenY = y * TILE_SIZE + TILE_SIZE / 2;
      const sparkleColors = [0xffd700, 0xffec8b, 0xf0e68c, 0xffe066, 0xffc800];
      for (let i = 0; i < 10; i++) {
        const color = sparkleColors[i % sparkleColors.length];
        const angle = (i / 10) * Math.PI * 2;
        const dist2 = 4 + Math.random() * 8;
        const sparkle = this.add.circle(
          chestScreenX + Math.cos(angle) * dist2,
          chestScreenY + Math.sin(angle) * dist2,
          2 + Math.random() * 3, color
        ).setDepth(50).setAlpha(1);
        this.tweens.add({
          targets: sparkle,
          y: sparkle.y - 20 - Math.random() * 20,
          x: sparkle.x + (Math.random() - 0.5) * 16,
          alpha: 0, scaleX: 0.2, scaleY: 0.2,
          duration: 1200 + Math.random() * 600,
          delay: i * 60,
          ease: 'Sine.easeOut',
          onComplete: () => sparkle.destroy(),
        });
      }
      this.showMessage(t('dungeon.sunkenTempleDungeon.amuletFound'));
      this.updateHUD();
      return true;
    }

    // Check if this chest contains a dungeon key (or windbreaker stone / crystal shard)
    if (def.type === 'dungeon' && this.keyChestPositions.has(posKey)) {
      // Determine what key item to give based on dungeon mechanic
      const isWindMechanic = def.mechanic === 'wind';
      const isColoredKeys = def.mechanic === 'colored-keys';
      let keyItemId: string;
      let keyMessage: string;

      if (isColoredKeys) {
        // Crystal Cave: pillar puzzle opens the way — key chests give normal treasure instead
        // (fall through to normal treasure reward below)
        this.keyChestPositions.delete(posKey);
        const goldReward = this.getTreasureReward();
        gameState.player.state.gold += goldReward.gold;
        let msg = t('treasure.found');
        if (goldReward.itemId) {
          gameState.player.addItem(goldReward.itemId, 1);
          const item = items[goldReward.itemId];
          msg = item ? t('treasure.foundItem', { item: t(item.nameKey) }) : msg;
        }
        this.showMessage(msg);
        this.updateHUD();
        return true;
      } else if (isWindMechanic) {
        keyItemId = `windbreakerStone_${this.currentMapId}`;
        keyMessage = t('dungeon.windStoneFound');
      } else {
        keyItemId = `dungeonKey_${this.currentMapId}`;
        keyMessage = t('dungeon.keyFound');
      }

      gameState.player.addItem(keyItemId, 1);
      this.keyChestPositions.delete(posKey);

      // ── Key/stone obtained animation: floating item with sparkle effect ──
      const chestScreenX = x * TILE_SIZE + TILE_SIZE / 2;
      const chestScreenY = y * TILE_SIZE + TILE_SIZE / 2;

      let floatingItem: Phaser.GameObjects.GameObject;
      let glowColor: number;
      if (isWindMechanic) {
        // Windbreaker stone: green circle
        glowColor = 0x22ff44;
        floatingItem = this.add.circle(chestScreenX, chestScreenY, 6, 0x22ff44)
          .setDepth(95);
      } else {
        // Dungeon key: key sprite
        glowColor = 0xffdd44;
        const keyTexture = this.textures.exists('dng-16') ? 'dng-16' : `${prefix}-0`;
        floatingItem = this.add.image(chestScreenX, chestScreenY, keyTexture)
          .setDepth(95)
          .setScale(1);
      }

      const glow = this.add.rectangle(chestScreenX, chestScreenY, TILE_SIZE + 4, TILE_SIZE + 4, glowColor, 0.4)
        .setDepth(94);

      this.tweens.add({
        targets: glow,
        alpha: { from: 0.4, to: 0.1 },
        scaleX: { from: 1, to: 1.8 },
        scaleY: { from: 1, to: 1.8 },
        duration: 600,
        ease: 'Power2',
      });

      this.tweens.add({
        targets: floatingItem,
        y: chestScreenY - 40,
        scaleX: 1.5,
        scaleY: 1.5,
        alpha: { from: 1, to: 0.8 },
        duration: 600,
        ease: 'Power2',
        onComplete: () => {
          floatingItem.destroy();
          glow.destroy();
          this.showMessage(keyMessage);
        }
      });

      this.updateHUD();
      return true;
    }

    // Determine reward based on dungeon difficulty
    const goldReward = this.getTreasureReward();
    gameState.player.state.gold += goldReward.gold;

    let msg = t('treasure.found');
    if (goldReward.itemId) {
      gameState.player.addItem(goldReward.itemId, 1);
      // Update quest progress for item collection
      gameState.questManager.updateProgress(gameState.player.state, 'collect', goldReward.itemId, 1);
      msg += '\n' + t('treasure.item', { item: t(items[goldReward.itemId].nameKey) });
    }
    if (goldReward.gold > 0) {
      msg += '\n' + t('treasure.gold', { gold: goldReward.gold });
    }

    this.showMessage(msg);
    this.updateHUD();
    return true;
  }

  private getTreasureReward(): { gold: number; itemId?: string } {
    const mapId = this.currentMapId;
    const rand = Math.random();

    // Determine act from dungeon mapId
    const ACT1 = ['sunkenCellar', 'whisperingWoodsCave', 'coastalReef', 'mistyGrotto'];
    const ACT2 = ['ironMine', 'stormNest', 'hauntedForest', 'frozenLake', 'crystalCave', 'shadowCave'];
    const ACT3 = ['oasisDepths', 'desertTomb', 'banditHideout', 'scorchedRuins'];
    const ACT4 = ['emberMines', 'magmaTunnels', 'obsidianCavern', 'volcanicForge'];
    // Act 5+: demonBarracks, voidRift, demonCastle, portal dungeons, anything else

    let act: number;
    if (ACT1.includes(mapId)) act = 1;
    else if (ACT2.includes(mapId)) act = 2;
    else if (ACT3.includes(mapId)) act = 3;
    else if (ACT4.includes(mapId)) act = 4;
    else act = 5;

    switch (act) {
      case 1: {
        // Mostly gold, sometimes herb, rarely potion
        const gold = 8 + Math.floor(Math.random() * 15);
        if (rand < 0.65) return { gold };           // 65% gold only
        if (rand < 0.90) return { gold, itemId: 'herb' };  // 25% herb
        return { gold, itemId: 'potion' };           // 10% potion
      }
      case 2: {
        // Mostly gold, sometimes herb/potion, rarely hi-potion
        const gold = 20 + Math.floor(Math.random() * 25);
        if (rand < 0.60) return { gold };           // 60% gold only
        if (rand < 0.80) return { gold, itemId: 'herb' };  // 20% herb
        if (rand < 0.95) return { gold, itemId: 'potion' }; // 15% potion
        return { gold, itemId: 'hiPotion' };         // 5% hi-potion (rare)
      }
      case 3: {
        // Mostly gold, sometimes potion, rarely hi-potion/smoke bomb/escape crystal
        const gold = 35 + Math.floor(Math.random() * 40);
        if (rand < 0.55) return { gold };           // 55% gold only
        if (rand < 0.78) return { gold, itemId: 'potion' }; // 23% potion
        if (rand < 0.92) return { gold, itemId: 'hiPotion' }; // 14% hi-potion
        if (rand < 0.97) return { gold, itemId: 'smokeBomb' }; // 5% smoke bomb
        return { gold, itemId: 'escapeCrystal' };    // 3% escape crystal (rare)
      }
      case 4: {
        // Mostly gold, sometimes potion/hi-potion, rarely elixir/escape crystal
        const gold = 60 + Math.floor(Math.random() * 60);
        if (rand < 0.50) return { gold };           // 50% gold only
        if (rand < 0.73) return { gold, itemId: 'potion' }; // 23% potion
        if (rand < 0.88) return { gold, itemId: 'hiPotion' }; // 15% hi-potion
        if (rand < 0.95) return { gold, itemId: 'elixir' };  // 7% elixir
        return { gold, itemId: 'escapeCrystal' };    // 5% escape crystal (rare)
      }
      default: {
        // Act 5+: mostly gold, sometimes hi-potion, rarely elixir/escape crystal
        const gold = 80 + Math.floor(Math.random() * 100);
        if (rand < 0.45) return { gold };            // 45% gold only
        if (rand < 0.68) return { gold, itemId: 'potion' }; // 23% potion
        if (rand < 0.85) return { gold, itemId: 'hiPotion' }; // 17% hi-potion
        if (rand < 0.95) return { gold, itemId: 'elixir' };  // 10% elixir
        return { gold, itemId: 'escapeCrystal' };    // 5% escape crystal
      }
    }
  }

  private showMessage(text: string, speakerName?: string): void {
    this.showingMessage = true;

    const boxW = GAME_WIDTH - Math.round(16 * S);
    const padX = Math.round(12 * S);
    const padY = Math.round(10 * S);
    const wrapWidth = boxW - padX * 2;
    const fontSize = Math.round(11 * S);
    const speakerHeight = speakerName ? Math.round(16 * S) : 0;

    // Create text first to measure its height for dynamic box sizing
    this.messageText = this.add.text(
      0, 0, text,
      { fontSize: `${fontSize}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY, wordWrap: { width: wrapWidth } }
    ).setDepth(101).setScrollFactor(0);

    const textH = this.messageText.height;
    const boxH = Math.max(Math.round(48 * S), textH + padY * 2 + speakerHeight);
    const boxCenterY = UI_OFFSET_Y + GAME_HEIGHT - Math.round(8 * S) - boxH / 2;

    this.messageBox = this.add.rectangle(
      UI_OFFSET_X + GAME_WIDTH / 2, boxCenterY,
      boxW, boxH,
      COLORS.MENU_BG, 0.9
    ).setDepth(100).setStrokeStyle(1, COLORS.MENU_BORDER).setScrollFactor(0);

    // Position text inside the box
    const textX = UI_OFFSET_X + GAME_WIDTH / 2 - boxW / 2 + padX;
    const textY = boxCenterY - boxH / 2 + padY + speakerHeight;
    this.messageText.setPosition(textX, textY);

    // Speaker name label (classic RPG style — yellow name above dialogue text)
    if (speakerName) {
      this.messageSpeaker = this.add.text(
        textX, boxCenterY - boxH / 2 + Math.round(4 * S),
        speakerName,
        { fontSize: `${Math.round(10 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY }
      ).setDepth(101).setScrollFactor(0);
    }
  }

  private hideMessage(): void {
    this.showingMessage = false;
    this.messageBox?.destroy();
    this.messageSpeaker?.destroy();
    this.messageText?.destroy();
  }

  private showDialogSequence(messages: string[], onComplete?: () => void, speakerName?: string): void {
    this.dialogQueue = messages.slice(1); // store remaining messages
    this.dialogCallback = onComplete;
    this.dialogSpeaker = speakerName;
    this.showMessage(messages[0], speakerName); // show first message
  }

  private advanceDialog(): void {
    this.hideMessage();
    if (this.dialogQueue.length > 0) {
      const next = this.dialogQueue.shift()!;
      this.showMessage(next, this.dialogSpeaker);
    } else if (this.dialogCallback) {
      const cb = this.dialogCallback;
      this.dialogCallback = undefined;
      cb();
    }
  }

  private createHUD(): void {
    this.updateHUD();
  }

  private updateHUD(): void {
    this.hpText?.destroy();
    this.guideText?.destroy();
    this.floorText?.destroy();
    this.compassContainer?.destroy();
    this.compassContainer = undefined;
    this.compassArrow = undefined;
    this.minimapGfx?.destroy();
    this.minimapGfx = undefined;
    this.minimapPlayerDot?.destroy();
    this.minimapPlayerDot = undefined;

    const p = gameState.player;
    this.hpText = this.add.text(
      UI_OFFSET_X + Math.round(8 * S), UI_OFFSET_Y + Math.round(8 * S),
      `${t('menu.level')}${p.state.level}  ${t('menu.hp')} ${p.state.hp}/${p.totalMaxHp}`,
      { fontSize: `${Math.round(10 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY, backgroundColor: '#1a1a3ecc', padding: { x: Math.round(4 * S), y: Math.round(2 * S) } }
    ).setDepth(100).setScrollFactor(0);

    // Dungeon/town name indicator
    const def = mapDefs[this.currentMapId];
    if (def.type === 'dungeon' || def.type === 'town') {
      const totalFloors = def.floors ?? 1;
      let label = t(def.nameKey);
      if (totalFloors > 1 && def.tileTheme !== 'forest') {
        const isGate = def.connections.length > 1;
        const midpoint = Math.ceil(totalFloors / 2);
        const displayFloor = (isGate && this.currentFloor > midpoint)
          ? totalFloors - this.currentFloor + 1
          : this.currentFloor;
        // Wind mechanic (Storm Nest): "Nest Level 1, 2..." (ascending a cliff)
        // Castle: "1F, 2F, 3F..." (ascending); Standard: "B1F, B2F..." (basement)
        if (def.mechanic === 'wind') {
          label += ` — ${displayFloor}F`;
        } else {
          label += def.castle ? ` — ${displayFloor}F` : ` — B${displayFloor}F`;
        }
      }
      this.floorText = this.add.text(
        UI_OFFSET_X + Math.round(8 * S), UI_OFFSET_Y + Math.round(24 * S),
        label,
        { fontSize: `${Math.round(10 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY, backgroundColor: '#1a1a3ecc', padding: { x: Math.round(4 * S), y: Math.round(2 * S) } }
      ).setDepth(100).setScrollFactor(0);
    }

    // Floating key guide (bottom-right corner)
    const guide = `↑↓←→: ${t('guide.move')}  Z: ${t('guide.talk')}  I: ${t('guide.item')}  ESC: ${t('guide.menu')}`;
    this.guideText = this.add.text(
      UI_OFFSET_X + GAME_WIDTH - Math.round(8 * S), UI_OFFSET_Y + GAME_HEIGHT - Math.round(8 * S),
      guide,
      { fontSize: `${Math.round(8 * S)}px`, color: '#aaaaaa', fontFamily: FONT_FAMILY, backgroundColor: '#1a1a3e99', padding: { x: Math.round(4 * S), y: Math.round(2 * S) } }
    ).setOrigin(1, 1).setDepth(100).setScrollFactor(0).setAlpha(0.7);

    // Compass (K/G1 overworld only)
    this.createCompass();

    // Minimap (overworld / portal-overworld only)
    this.renderMinimap();
  }

  private renderMinimap(): void {
    const def = mapDefs[this.currentMapId];
    const isOverworld = def.type === 'overworld' || def.type === 'portal-overworld';
    if (!isOverworld) {
      this.minimapGfx?.destroy();
      this.minimapGfx = undefined;
      this.minimapPlayerDot?.destroy();
      this.minimapPlayerDot = undefined;
      return;
    }

    // Throttle terrain redraw: only every 300ms (terrain doesn't change)
    const now = this.time.now;
    if (this.minimapGfx && now - this.lastMinimapUpdate < 300) return;
    this.lastMinimapUpdate = now;

    if (!this.minimapGfx) {
      this.minimapGfx = this.add.graphics().setDepth(100).setScrollFactor(0);
    }
    if (!this.minimapPlayerDot) {
      this.minimapPlayerDot = this.add.graphics().setDepth(101).setScrollFactor(0);
    }
    const gfx = this.minimapGfx;
    gfx.clear();

    const mapH = this.mapData.length;
    const mapW = this.mapData[0]?.length ?? 0;
    if (mapW === 0 || mapH === 0) return;

    const viewTiles = 80; // show 80×80 tile area
    const minimapSize = Math.round(100 * S);
    const scale = minimapSize / viewTiles;
    const mmX = UI_OFFSET_X + Math.round(8 * S);
    const mmY = UI_OFFSET_Y + Math.round(40 * S);

    // Store minimap metadata for per-frame player dot updates
    // Clamp view so it never goes outside map bounds on any edge
    const halfView = Math.floor(viewTiles / 2);
    const startTX = Math.max(0, Math.min(mapW - viewTiles, this.heroTileX - halfView));
    const startTY = Math.max(0, Math.min(mapH - viewTiles, this.heroTileY - halfView));
    this.minimapMeta = { mmX, mmY, scale, startTX, startTY, size: minimapSize };

    // Dark opaque background
    gfx.fillStyle(0x111122, 0.9);
    gfx.fillRect(mmX - 2, mmY - 2, minimapSize + 4, minimapSize + 4);

    // Calculate tile range
    const endTX = Math.min(mapW, startTX + viewTiles);
    const endTY = Math.min(mapH, startTY + viewTiles);

    // Color lookup for overworld tiles
    const tileColors: Record<number, number> = {
      0: 0x338833,  // grass
      1: 0xaa9966,  // path
      2: 0x1a3366,  // water
      3: 0x225522,  // tree
      4: 0x666666,  // mountain
      5: 0x886633,  // bridge
      6: 0xffcc00,  // town
      7: 0xcc3333,  // dungeon
      8: 0x9933cc,  // castle
      9: 0x33cccc,  // portal
      10: 0x226622, // forest dungeon
      11: 0x886633, // sign (grass)
      18: 0xe0bb5c, // sand
      19: 0xd4a040, // pyramid dungeon
      20: 0x886633, // sign (sand variant — same map colour as grass sign)
      12: 0xcc3333, // tower dungeon (red like other dungeons)
      13: 0x99bbdd, // wind barrier (light blue-grey)
      14: 0x1a4e1a, // dense forest (dark green)
      15: 0x4488cc, // crystal cave (crystal blue)
      16: 0x88aacc, // frozen cave (icy blue)
      17: 0xd8e4ee, // snow ground (white-blue)
    };

    // Draw tiles
    for (let ty = startTY; ty < endTY; ty++) {
      for (let tx = startTX; tx < endTX; tx++) {
        let tile = this.mapData[ty]?.[tx] ?? 2;
        // Bandit hideout is hidden (incognito) — render its entrance as surrounding terrain on minimap
        if (tile === 7 && tx === 298 && ty === 133) tile = 18; // sand, not dungeon marker
        const color = tileColors[tile] ?? 0x111111;
        const px = mmX + (tx - startTX) * scale;
        const py = mmY + (ty - startTY) * scale;

        // Special tiles drawn larger
        if (tile === 6 || tile === 7 || tile === 9 || tile === 10 || tile === 12 || tile === 15 || tile === 16) {
          gfx.fillStyle(color, 1);
          gfx.fillRect(px - scale * 0.5, py - scale * 0.5, scale * 2, scale * 2);
        } else if (tile === 8) {
          gfx.fillStyle(color, 1);
          gfx.fillRect(px - scale, py - scale, scale * 3, scale * 3);
        } else {
          gfx.fillStyle(color, 1);
          gfx.fillRect(px, py, Math.ceil(scale), Math.ceil(scale));
        }
      }
    }

    // Bright gold border (2px)
    gfx.lineStyle(2, 0xaa9966, 1);
    gfx.strokeRect(mmX - 2, mmY - 2, minimapSize + 4, minimapSize + 4);

    // Update player dot immediately after terrain redraw
    this.updateMinimapPlayerDot();
  }

  /** Redraws only the player dot on the minimap — called every frame (no throttle). */
  private updateMinimapPlayerDot(): void {
    if (!this.minimapPlayerDot) return;
    const { mmX, mmY, scale } = this.minimapMeta;
    if (scale === 0) return;

    // Recalculate view center based on current hero position (always centered)
    const mapH = this.mapData.length;
    const mapW = this.mapData[0]?.length ?? 0;
    const viewTiles = 80;
    const halfView = Math.floor(viewTiles / 2);
    const newStartTX = Math.max(0, Math.min(mapW - viewTiles, this.heroTileX - halfView));
    const newStartTY = Math.max(0, Math.min(mapH - viewTiles, this.heroTileY - halfView));

    // If view shifted, force terrain redraw on next renderMinimap call
    if (newStartTX !== this.minimapMeta.startTX || newStartTY !== this.minimapMeta.startTY) {
      this.minimapMeta.startTX = newStartTX;
      this.minimapMeta.startTY = newStartTY;
      this.lastMinimapUpdate = 0; // force terrain redraw
    }

    const dot = this.minimapPlayerDot;
    dot.clear();

    const mmSize = this.minimapMeta.size ?? 100;
    const rawPX = mmX + (this.heroTileX - newStartTX) * scale;
    const rawPY = mmY + (this.heroTileY - newStartTY) * scale;
    const playerPX = Math.max(mmX, Math.min(mmX + mmSize - 2, rawPX));
    const playerPY = Math.max(mmY, Math.min(mmY + mmSize - 2, rawPY));

    dot.fillStyle(0xffff00, 1);
    dot.fillRect(playerPX - 1, playerPY - 1, 3, 3);
  }

  private updateCamera(): void {
    const mapW = this.mapData[0]?.length ?? 16;
    const mapH = this.mapData.length;
    this.cameras.main.setBounds(0, 0, mapW * TILE_SIZE, mapH * TILE_SIZE);
    this.cameras.main.startFollow(this.hero, true, 0.09, 0.09);
    // Snap camera to hero immediately on map load (avoid initial lerp drift)
    this.cameras.main.centerOn(this.hero.x, this.hero.y);
    this.updateHUD();
    // Show tiles around initial camera position immediately
    this.updateVisibleTiles();
  }

  private updatePosition(): void {
    gameState.player.state.position = {
      mapId: this.currentMapId,
      x: this.heroTileX,
      y: this.heroTileY,
      floor: this.currentFloor,
    };
  }

  // Called when returning from battle
  wake(): void {
    // Block movement immediately — prevents auto-step from held keys after battle
    this.isMoving = true;
    // Reset cursor keys to cancel any held direction from before battle
    if (this.cursors) {
      this.cursors.left.reset();
      this.cursors.right.reset();
      this.cursors.up.reset();
      this.cursors.down.reset();
    }
    // Clear any lingering messages from before the battle
    this.hideMessage();
    this.showingMessage = false;
    this.dialogQueue = [];
    this.dialogCallback = undefined;

    // Snap camera to hero before fade-in — prevents lerp "zoom" drift when movement resumes
    this.cameras.main.centerOn(this.hero.x, this.hero.y);

    // Check boss defeat BEFORE fade-in so we know whether to block movement
    const bossJustDefeated = this.pendingBossId &&
      gameState.player.state.storyFlags[`boss.${this.pendingBossId}.defeated`];

    // Fade back in from battle transition
    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.cameras.main.once('camerafadeincomplete', () => {
      // Only unblock movement if NOT a boss defeat (boss defeat dialog controls isMoving)
      if (gameState.player.isAlive && !bossJustDefeated) {
        this.isMoving = false;
      }
    });
    this.updateHUD();
    if (!gameState.player.isAlive) {
      this.pendingMimicReward = false;
      this.scene.start('GameOverScene');
      return;
    }

    // Resume map BGM after battle
    const def = mapDefs[this.currentMapId];
    const bgm: BgmTrack = def.type === 'town' ? 'town'
      : def.type === 'dungeon' ? 'dungeon'
      : 'overworld';
    audioManager.playBgm(bgm);

    // Boss defeat handling
    if (bossJustDefeated) {
      const bossId = this.pendingBossId!;
      this.pendingBossId = undefined;

      // Demon King goes to VictoryScene (handled by BattleScene), so no effect needed here
      if (bossId === 'demonKing') return;

      // Find boss tile position in map
      let bossTileX = -1, bossTileY = -1;
      for (let y = 0; y < this.mapData.length; y++) {
        for (let x = 0; x < this.mapData[y].length; x++) {
          if (this.mapData[y][x] === 7) {
            bossTileX = x;
            bossTileY = y;
            break;
          }
        }
        if (bossTileX >= 0) break;
      }

      if (bossTileX >= 0) {
        // Sparkle dissolve effect
        const cx = bossTileX * TILE_SIZE + TILE_SIZE / 2;
        const cy = bossTileY * TILE_SIZE + TILE_SIZE / 2;
        const sparkleColors = [0xffd700, 0xffffff, 0x87ceeb, 0xffec8b, 0xadd8e6, 0xf0e68c];

        for (let i = 0; i < 12; i++) {
          const color = sparkleColors[i % sparkleColors.length];
          const angle = (i / 12) * Math.PI * 2;
          const dist = 4 + Math.random() * 8;
          const sparkle = this.add.circle(
            cx + Math.cos(angle) * dist,
            cy + Math.sin(angle) * dist,
            2 + Math.random() * 3,
            color
          ).setDepth(50).setAlpha(1);

          this.tweens.add({
            targets: sparkle,
            y: sparkle.y - 20 - Math.random() * 20,
            x: sparkle.x + (Math.random() - 0.5) * 16,
            alpha: 0,
            scaleX: 0.2,
            scaleY: 0.2,
            duration: 1200 + Math.random() * 600,
            delay: i * 80,
            ease: 'Sine.easeOut',
            onComplete: () => sparkle.destroy(),
          });
        }

        // Remove boss tile — forest-maze: just floor (0), gate dungeons: stairs (12), others: portal (10)
        const isGateDungeon = def.connections.length > 1;
        this.time.delayedCall(800, () => {
          const newTile = def.mechanic === 'forest-maze' ? 0 : isGateDungeon ? 12 : 10;
          this.mapData[bossTileY][bossTileX] = newTile;
          // Update single tile in-place (same pattern as treasure chest) — avoids camera snap
          const mapWidth = this.mapData[0].length;
          const tileIdx = bossTileY * mapWidth + bossTileX;
          const tileObj = this.tileLayer.getAt(tileIdx) as Phaser.GameObjects.Image;
          const prefix = def.tileTheme === 'forest' ? 'forest' : def.tileTheme === 'tower' ? 'tower' : def.tileTheme === 'crystal' ? 'crystal' : def.tileTheme === 'ice' ? 'ice' : def.tileTheme === 'shadow' ? 'shadow' : def.tileTheme === 'tomb' ? 'tomb' : def.castle ? 'castle' : 'dng';
          tileObj.setTexture(`${prefix}-${newTile}`);
        });

        // Auto-equip items on boss defeat + crystal obtain SFX
        audioManager.playSfx('crystal_obtain');
        if (bossId === 'swordWraith') {
          gameState.player.addItem('excalibur', 1);
          gameState.player.equip('excalibur');
          // Maze-hunter: remove boss sprite and unseal exit
          if (this.mazeHunterEnabled) {
            this.mazeHunterDefeated = true;
            this.mazeHunterActive = false;
            if (this.mazeHunterBossSprite) {
              this.tweens.add({ targets: this.mazeHunterBossSprite, alpha: 0, duration: 500, onComplete: () => { this.mazeHunterBossSprite?.destroy(); this.mazeHunterBossSprite = undefined; } });
            }
            // Unseal exit: find wall tile between boss and portal and replace with floor
            this.unsealMazeHunterExit();
          }
        }
        if (bossId === 'celestialGuardian') {
          gameState.player.addItem('aegisOfDawn', 1);
          gameState.player.equip('aegisOfDawn');
        }
        if (bossId === 'stormSentinel') {
          gameState.player.addItem('galeShield', 1);
          gameState.player.equip('galeShield');
        }
        if (bossId === 'frostMonarch') {
          gameState.player.addItem('crownOfWisdom', 1);
          gameState.player.equip('crownOfWisdom');
        }
        if (bossId === 'stormHarpy') {
          gameState.player.addItem('shadowCrystal', 1);
          this.showCrystalShardAnimation(bossTileX, bossTileY, 0xff2222); // red shard
        }
        // V2 dungeon reward items
        if (bossId === 'giantToad') {
          gameState.player.addItem('toadShield', 1);
        }
        if (bossId === 'giantCrab') {
          gameState.player.addItem('coralBlade', 1);
        }
        if (bossId === 'serpent') {
          gameState.player.addItem('crystalPendant', 1);
          gameState.player.addItem('shadowCrystal', 1);
          this.showCrystalShardAnimation(bossTileX, bossTileY, 0x2288ff); // blue shard
        }
        if (bossId === 'iceWyrm') {
          gameState.player.addItem('frostbrand', 1);
        }
        if (bossId === 'dragon') {
          gameState.player.addItem('dragonheartAmulet', 1);
          gameState.player.addItem('shadowCrystal', 1);
          this.showCrystalShardAnimation(bossTileX, bossTileY, 0x22ff44); // green shard
        }
        if (bossId === 'sandGolem') {
          gameState.player.addItem('sandstormCloak', 1);
          gameState.player.addItem('shadowCrystal', 1);
          this.showCrystalShardAnimation(bossTileX, bossTileY, 0xff2222); // red shard
        }
        if (bossId === 'banditLord') {
          gameState.player.addItem('banditDagger', 1);
        }
        if (bossId === 'lavaWyrm') {
          gameState.player.addItem('magmaBlade', 1);
        }
        if (bossId === 'flameTitan') {
          gameState.player.addItem('moltenGreaves', 1);
          gameState.player.addItem('shadowCrystal', 1);
          this.showCrystalShardAnimation(bossTileX, bossTileY, 0x2288ff); // blue shard
        }

        // Show defeat dialog promptly (200ms — just enough for sparkle to register)
        // isMoving stays true until dialog sequence completes
        this.time.delayedCall(200, () => {
          const defeatMsg = t(`dungeon.${this.currentMapId}.boss.defeat`);
          const victoryMsg = t(`dungeon.${this.currentMapId}.victory`);
          const onDone = () => { this.isMoving = false; this.updateHUD(); };

          // Legendary item obtainment dialog
          if (bossId === 'swordWraith') {
            this.showDialogSequence([defeatMsg, t('legendary.excalibur.obtained'), victoryMsg], onDone);
          } else if (bossId === 'celestialGuardian') {
            this.showDialogSequence([defeatMsg, t('legendary.aegis.obtained'), victoryMsg], onDone);
          } else if (bossId === 'stormSentinel') {
            this.showDialogSequence([defeatMsg, t('legendary.galeShield.obtained'), victoryMsg], onDone);
          } else if (bossId === 'frostMonarch') {
            this.showDialogSequence([defeatMsg, t('legendary.crownOfWisdom.obtained'), victoryMsg], onDone);
          } else if (bossId === 'stormHarpy' || bossId === 'serpent' || bossId === 'dragon' || bossId === 'sandGolem' || bossId === 'flameTitan') {
            this.showDialogSequence([defeatMsg, victoryMsg], onDone);
          } else {
            this.showDialogSequence([defeatMsg, victoryMsg], onDone);
          }
        });
      }
      return; // Boss defeat handled — don't apply regular cooldown
    }

    // Maze-hunter: handle non-final-floor battle result
    if (this._pendingMazeHunterBattle) {
      this._pendingMazeHunterBattle = false;
      if (gameState.player.isAlive && this.mazeHunterBossSprite) {
        // Player survived — remove boss sprite on this floor (will respawn next floor)
        this.mazeHunterActive = false;
        this.tweens.add({ targets: this.mazeHunterBossSprite, alpha: 0, duration: 500, onComplete: () => { this.mazeHunterBossSprite?.destroy(); this.mazeHunterBossSprite = undefined; } });
      }
      this.time.delayedCall(200, () => { this.isMoving = false; });
      return;
    }

    // Fade out the patrol sprite after battle ends
    if (this._pendingPatrolSprite) {
      const sprite = this._pendingPatrolSprite;
      this._pendingPatrolSprite = undefined;
      this.tweens.add({ targets: sprite, alpha: 0, duration: 500 });
    }

    // Mimic reward: give enhanced treasure after defeating the mimic
    if (this.pendingMimicReward && gameState.player.isAlive) {
      this.pendingMimicReward = false;
      // Mimic drops nothing — no reward, no message
    }

    // Regular battle — brief cooldown then unblock movement
    this.time.delayedCall(200, () => { this.isMoving = false; });
  }

  // ── Field Item Overlay ──────────────────────────────

  private showFieldItemMenu(): void {
    this.itemOverlayOpen = true;
    this.itemOverlayIndex = 0;
    this.itemOverlayTexts = [];

    // Gather consumable heal items from inventory
    this.itemOverlayItems = [];
    for (const slot of gameState.player.state.inventory) {
      const def = items[slot.itemId];
      if (def && def.type === 'consumable' && def.effect?.type === 'heal') {
        this.itemOverlayItems.push({
          itemId: slot.itemId,
          nameKey: def.nameKey,
          quantity: slot.quantity,
          healValue: def.effect.value,
        });
      }
    }

    // Draw overlay box
    const boxW = Math.round(200 * S);
    const itemCount = Math.max(this.itemOverlayItems.length, 1);
    const boxH = Math.round(36 * S) + itemCount * Math.round(24 * S);
    const boxX = UI_OFFSET_X + GAME_WIDTH / 2;
    const boxY = UI_OFFSET_Y + GAME_HEIGHT / 2;

    this.itemOverlayBox = this.add.rectangle(boxX, boxY, boxW, boxH, COLORS.MENU_BG, 0.95)
      .setStrokeStyle(2, COLORS.MENU_BORDER)
      .setDepth(200)
      .setScrollFactor(0);

    // Title
    this.itemOverlayTitle = this.add.text(boxX, boxY - boxH / 2 + Math.round(14 * S), t('field.itemTitle'), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);

    if (this.itemOverlayItems.length === 0) {
      const noItems = this.add.text(boxX, boxY, t('field.noItems'), {
        fontSize: `${Math.round(10 * S)}px`, color: COLORS.TEXT_GRAY, fontFamily: FONT_FAMILY,
      }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
      this.itemOverlayTexts.push(noItems);
      return;
    }

    // Draw items
    const startY = boxY - boxH / 2 + Math.round(36 * S);
    for (let i = 0; i < this.itemOverlayItems.length; i++) {
      const entry = this.itemOverlayItems[i];
      const label = `${t(entry.nameKey)} x${entry.quantity}  +${entry.healValue}HP`;
      const txt = this.add.text(boxX - boxW / 2 + Math.round(24 * S), startY + i * Math.round(24 * S), label, {
        fontSize: `${Math.round(10 * S)}px`,
        color: i === 0 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE,
        fontFamily: FONT_FAMILY,
      }).setDepth(201).setScrollFactor(0);
      this.itemOverlayTexts.push(txt);
    }

    // Cursor
    this.itemOverlayCursor = this.add.text(
      boxX - boxW / 2 + Math.round(12 * S), startY, '>', {
        fontSize: `${Math.round(10 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
      }
    ).setDepth(201).setScrollFactor(0);
  }

  private hideFieldItemMenu(): void {
    this.itemOverlayOpen = false;
    this.itemOverlayBox?.destroy();
    this.itemOverlayTitle?.destroy();
    this.itemOverlayTexts.forEach(t => t.destroy());
    this.itemOverlayTexts = [];
    this.itemOverlayCursor?.destroy();
    this.itemOverlayItems = [];
  }

  private updateFieldItemSelection(): void {
    // Update text colors
    this.itemOverlayTexts.forEach((txt, i) => {
      txt.setColor(i === this.itemOverlayIndex ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    });
    // Move cursor
    if (this.itemOverlayCursor && this.itemOverlayTexts[this.itemOverlayIndex]) {
      this.itemOverlayCursor.y = this.itemOverlayTexts[this.itemOverlayIndex].y;
    }
  }

  private useFieldItem(): void {
    if (this.itemOverlayItems.length === 0) {
      this.hideFieldItemMenu();
      return;
    }

    const entry = this.itemOverlayItems[this.itemOverlayIndex];
    if (!entry) return;

    const p = gameState.player;

    // Check if HP is already full
    if (p.state.hp >= p.totalMaxHp) {
      this.hideFieldItemMenu();
      this.showMessage(t('field.hpFull'));
      return;
    }

    // Use the item
    audioManager.playSfx('heal');
    const healed = Math.min(entry.healValue, p.totalMaxHp - p.state.hp);
    p.state.hp = Math.min(p.state.hp + entry.healValue, p.totalMaxHp);

    // Remove from inventory
    const invSlot = p.state.inventory.find(s => s.itemId === entry.itemId);
    if (invSlot) {
      invSlot.quantity--;
      if (invSlot.quantity <= 0) {
        p.state.inventory = p.state.inventory.filter(s => s.quantity > 0);
      }
    }

    // Close menu and show message immediately (same pattern as HP-full which works)
    this.hideFieldItemMenu();
    this.showMessage(t('field.itemUsed', { item: t(entry.nameKey), value: healed }));

    // Green heal flash
    const flash = this.add.rectangle(
      UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
      GAME_WIDTH * 2, GAME_HEIGHT * 2, 0x22cc44
    ).setDepth(99).setScrollFactor(0).setAlpha(0);
    this.tweens.add({
      targets: flash, alpha: 0.3, duration: 120, yoyo: true,
      onComplete: () => flash.destroy(),
    });

    // Update HUD after message is shown (delayed to avoid interference)
    this.time.delayedCall(50, () => this.updateHUD());
  }

  // ── Compass system ──
  // K/G1: compass with directional arrow pointing to next waypoint
  // G2+: compass with N/S/E/W labels only (no arrow)

  private isCompassArrowEligible(): boolean {
    const grade = gameState.player.state.quizDifficulty;
    return grade === 'k' || grade === '1';
  }

  /**
   * Resolve an overworld coordinate for a quest objective's target.
   * - visit: target is a mapId — find its overworld connection
   * - talk: target is an NPC id — find the town containing that NPC
   * - defeat: target is a monster/boss id — find a dungeon with that bossId
   * - collect: target is an item id — infer from other quest objectives or turnInMapId
   * Returns null if no overworld position can be determined.
   */
  private getOverworldCoordsForTarget(
    type: string,
    targetId: string,
    questDef?: { turnInMapId?: string; objectives: { type: string; targetId: string }[] },
  ): { ox: number; oy: number } | null {
    const ow = mapDefs['overworld'];
    if (!ow) return null;

    // Helper: find overworld connection for a given mapId
    const findMapCoords = (mapId: string): { ox: number; oy: number } | null => {
      const conn = ow.connections.find(c => c.targetMap === mapId);
      return conn ? { ox: conn.fromX, oy: conn.fromY } : null;
    };

    // Helper: find which town contains an NPC
    const findNpcTown = (npcId: string): string | null => {
      for (const def of Object.values(mapDefs)) {
        if (def.type === 'town' && def.npcs.some(n => n.id === npcId)) {
          return def.id;
        }
      }
      return null;
    };

    if (type === 'visit') {
      // targetId is a mapId — find its overworld entrance
      return findMapCoords(targetId);
    }

    if (type === 'talk') {
      // targetId is an NPC id — find the town where they live
      const townId = findNpcTown(targetId);
      if (townId) return findMapCoords(townId);
      return null;
    }

    if (type === 'defeat') {
      // targetId is a monster/boss id — find first dungeon with matching bossId
      for (const def of Object.values(mapDefs)) {
        if (def.type === 'dungeon' && def.bossId === targetId) {
          return findMapCoords(def.id);
        }
      }
      // Non-boss monster: look up which dungeon's encounter zone has this monster
      for (const mdef of Object.values(mapDefs)) {
        if (mdef.type !== 'dungeon' || !mdef.encounterZone) continue;
        const zone = encounterZones[mdef.encounterZone];
        if (zone?.monsters?.some(m => m.monsterId === targetId)) {
          const coords = findMapCoords(mdef.id);
          if (coords) return coords;
        }
      }
      // Infer from other quest objectives (visit objectives)
      if (questDef) {
        for (const obj of questDef.objectives) {
          if (obj.type === 'visit') {
            const coords = findMapCoords(obj.targetId);
            if (coords) return coords;
          }
        }
        if (questDef.turnInMapId) return findMapCoords(questDef.turnInMapId);
      }
      return null;
    }

    if (type === 'collect') {
      // Collect objectives don't have a direct map — infer from quest context
      if (questDef) {
        // Check for visit objectives in the same quest
        for (const obj of questDef.objectives) {
          if (obj.type === 'visit') {
            const coords = findMapCoords(obj.targetId);
            if (coords) return coords;
          }
        }
        // Fall back to nearby dungeon — check for defeat objectives
        for (const obj of questDef.objectives) {
          if (obj.type === 'defeat') {
            const coords = this.getOverworldCoordsForTarget('defeat', obj.targetId, questDef);
            if (coords) return coords;
          }
        }
        if (questDef.turnInMapId) return findMapCoords(questDef.turnInMapId);
      }
      return null;
    }

    return null;
  }

  private getCompassTarget(): { ox: number; oy: number } | null {
    const state = gameState.player.state;
    const qm = gameState.questManager;

    // ── Priority 1: Active quest with incomplete objectives ──
    // Point to the FIRST incomplete objective's target location.
    for (const questId of state.activeQuests) {
      const def = questDefs[questId];
      if (!def) continue;

      // If quest is ready for turn-in, point to the turn-in NPC's town
      if (qm.isQuestReady(questId, state)) {
        if (def.turnInMapId) {
          const coords = this.getOverworldCoordsForTarget('visit', def.turnInMapId);
          if (coords) return coords;
        }
        continue;
      }

      // Find the first incomplete objective
      const progress = state.questProgress[questId] ?? {};
      for (const obj of def.objectives) {
        const target = obj.count ?? 1;
        const current = progress[obj.targetId] ?? 0;
        if (current < target) {
          const coords = this.getOverworldCoordsForTarget(obj.type, obj.targetId, def);
          if (coords) return coords;
          // Couldn't resolve — for defeat objectives, fall back to turnInMapId
          if (obj.type === 'defeat' && def.turnInMapId) {
            const fallback = this.getOverworldCoordsForTarget('visit', def.turnInMapId);
            if (fallback) return fallback;
          }
          break;
        }
      }
    }

    // ── Priority 2: No active quest — fall back to linear COMPASS_CHAIN ──
    const flags = state.storyFlags;
    // Find the index of the LATEST completed waypoint in the chain.
    // This ensures that if a player skips a town but beats a later boss,
    // the compass advances past the skipped waypoint.
    let latestDoneIdx = -1;
    for (let i = 0; i < COMPASS_CHAIN.length; i++) {
      if (flags[COMPASS_CHAIN[i].doneFlag]) {
        latestDoneIdx = i;
      }
    }
    // Return the first incomplete waypoint AFTER the latest completed one
    for (let i = latestDoneIdx + 1; i < COMPASS_CHAIN.length; i++) {
      if (!flags[COMPASS_CHAIN[i].doneFlag]) {
        // Skip quest-gated dungeons unless the gating quest is active or completed
        const gate = COMPASS_CHAIN[i].questGate;
        if (gate && !state.activeQuests.includes(gate) && !state.completedQuests.includes(gate)) continue;
        return { ox: COMPASS_CHAIN[i].ox, oy: COMPASS_CHAIN[i].oy };
      }
    }
    return null; // All waypoints completed
  }

  private createCompass(): void {
    // Only show on overworld
    const def = mapDefs[this.currentMapId];
    if (def.type !== 'overworld') {
      this.compassEnabled = false;
      return;
    }
    this.compassEnabled = true;

    // Destroy previous
    this.compassContainer?.destroy();

    const cx = UI_OFFSET_X + GAME_WIDTH - Math.round(40 * S);
    const cy = UI_OFFSET_Y + Math.round(40 * S);

    this.compassContainer = this.add.container(cx, cy).setDepth(101).setScrollFactor(0);

    // Background circle
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1a3e, 0.8);
    bg.fillCircle(0, 0, Math.round(22 * S));
    bg.lineStyle(2, 0xddaa33, 1);
    bg.strokeCircle(0, 0, Math.round(22 * S));
    this.compassContainer.add(bg);

    // Cardinal letters
    const cardStyle = { fontSize: `${Math.round(6 * S)}px`, color: '#aaaaaa', fontFamily: FONT_FAMILY };
    const n = this.add.text(0, Math.round(-15 * S), 'N', { fontSize: `${Math.round(7 * S)}px`, color: '#ffcc33', fontFamily: FONT_FAMILY }).setOrigin(0.5);
    const s = this.add.text(0, Math.round(17 * S), 'S', cardStyle).setOrigin(0.5);
    const e = this.add.text(Math.round(17 * S), 0, 'E', cardStyle).setOrigin(0.5);
    const w = this.add.text(Math.round(-17 * S), 0, 'W', cardStyle).setOrigin(0.5);
    this.compassContainer.add([n, s, e, w]);

    // Small north triangle indicator above N
    const northTriangle = this.add.graphics();
    northTriangle.fillStyle(0xffcc33, 1);
    northTriangle.fillTriangle(0, Math.round(-22 * S), Math.round(-4 * S), Math.round(-18 * S), Math.round(4 * S), Math.round(-18 * S));
    this.compassContainer.add(northTriangle);

    // Arrow (drawn as triangle, rotated toward target) — K/G1 only
    if (this.isCompassArrowEligible()) {
      this.compassArrow = this.add.graphics();
      this.compassContainer.add(this.compassArrow);
    }

    this.updateCompass();
  }

  private updateCompass(): void {
    if (!this.compassEnabled || !this.compassContainer) return;

    const def = mapDefs[this.currentMapId];
    if (def.type !== 'overworld') {
      this.compassContainer.setVisible(false);
      return;
    }
    this.compassContainer.setVisible(true);

    // Mark town as visited when player is inside (for next update cycle)
    // This is checked on overworld, so we set it when transitioning TO a town

    // G2+ always shows compass (N/S/E/W only), no arrow needed
    if (!this.compassArrow) return;

    const target = this.getCompassTarget();
    if (!target) {
      // All done — hide arrow but keep compass visible
      this.compassArrow.clear();
      return;
    }

    // Calculate angle from hero to target
    const dx = target.ox - this.heroTileX;
    const dy = target.oy - this.heroTileY;
    const angle = Math.atan2(dy, dx);

    // Draw arrow triangle pointing in that direction
    this.compassArrow.clear();

    // Arrow: large triangle pointing right (angle=0), then rotated
    const arrowLen = 14;
    const arrowWidth = 7;

    // Tip of arrow
    const tipX = Math.cos(angle) * arrowLen;
    const tipY = Math.sin(angle) * arrowLen;
    // Two base points (perpendicular to direction)
    const perpX = Math.cos(angle + Math.PI / 2) * arrowWidth;
    const perpY = Math.sin(angle + Math.PI / 2) * arrowWidth;
    const baseX = Math.cos(angle) * -4;
    const baseY = Math.sin(angle) * -4;

    // Main arrow (gold/yellow)
    this.compassArrow.fillStyle(0xffcc33, 1);
    this.compassArrow.beginPath();
    this.compassArrow.moveTo(tipX, tipY);
    this.compassArrow.lineTo(baseX + perpX, baseY + perpY);
    this.compassArrow.lineTo(baseX - perpX, baseY - perpY);
    this.compassArrow.closePath();
    this.compassArrow.fillPath();

    // Arrow border
    this.compassArrow.lineStyle(1, 0xaa8822, 1);
    this.compassArrow.beginPath();
    this.compassArrow.moveTo(tipX, tipY);
    this.compassArrow.lineTo(baseX + perpX, baseY + perpY);
    this.compassArrow.lineTo(baseX - perpX, baseY - perpY);
    this.compassArrow.closePath();
    this.compassArrow.strokePath();

    // Small red dot at center
    this.compassArrow.fillStyle(0xcc3333, 1);
    this.compassArrow.fillCircle(0, 0, 2);

    // Proximity pulse: if close to target (within 10 tiles), pulse alpha
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 10) {
      const pulse = 0.6 + 0.4 * Math.sin(this.time.now / 100);
      this.compassContainer.setAlpha(pulse);
    } else {
      this.compassContainer.setAlpha(1);
    }
  }

  private markTownVisited(mapId: string): void {
    const flag = `compass.visited.${mapId}`;
    if (!gameState.player.state.storyFlags[flag]) {
      gameState.player.state.storyFlags[flag] = true;
    }
  }

  /** Floating crystal shard animation — colored rectangle that floats up with glow */
  private showCrystalShardAnimation(tileX: number, tileY: number, color: number): void {
    const screenX = tileX * TILE_SIZE + TILE_SIZE / 2;
    const screenY = tileY * TILE_SIZE + TILE_SIZE / 2;

    // Glow effect behind shard
    const glow = this.add.rectangle(screenX, screenY, TILE_SIZE + 4, TILE_SIZE + 4, color, 0.4)
      .setDepth(94);
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.4, to: 0.1 },
      scaleX: { from: 1, to: 1.8 },
      scaleY: { from: 1, to: 1.8 },
      duration: 600,
      ease: 'Power2',
    });

    // Colored rectangle representing the crystal shard
    const shard = this.add.rectangle(screenX, screenY, 8, 12, color)
      .setDepth(95);
    this.tweens.add({
      targets: shard,
      y: screenY - 40,
      scaleX: 1.5,
      scaleY: 1.5,
      alpha: { from: 1, to: 0.8 },
      duration: 600,
      ease: 'Power2',
      onComplete: () => {
        shard.destroy();
        glow.destroy();
      },
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  //   QUEST SYSTEM
  // ═══════════════════════════════════════════════════════════════════

  /** Get story-progression dialogue variant for an NPC (falls back to default) */
  private getProgressiveDialogue(npc: { id: string; dialogueKey: string }): string {
    const flags = gameState.player.state.storyFlags;
    // Check progression from latest to earliest
    const suffixes: { flag: string; suffix: string }[] = [
      { flag: 'boss.demonKing.defeated', suffix: '.act5done' },
      { flag: 'boss.dragon.defeated', suffix: '.act3' },
      { flag: 'boss.serpent.defeated', suffix: '.act2' },
    ];
    for (const { flag, suffix } of suffixes) {
      if (flags[flag]) {
        const key = npc.dialogueKey + suffix;
        const translated = t(key);
        // t() returns [key] if not found — only use if translation exists
        if (translated !== `[${key}]`) return translated;
      }
    }
    return t(npc.dialogueKey);
  }

  /** Get the translated display name for an NPC (for dialogue speaker label) */
  private getNpcDisplayName(npcId: string): string | undefined {
    const nameKey = WorldMapScene.NPC_NAME_KEYS[npcId];
    if (!nameKey) return undefined;
    const translated = t(nameKey);
    // t() returns [key] if translation missing — treat as no name
    return translated !== `[${nameKey}]` ? translated : undefined;
  }

  private handleNpcInteraction(npc: { id: string; dialogueKey: string; x: number; y: number }): void {
    const qm = gameState.questManager;
    const state = gameState.player.state;
    const speakerName = this.getNpcDisplayName(npc.id);
    const npcBase = `${npc.dialogueKey}`.replace('.greeting', '');
    console.log('[NPC]', npc.id, 'active:', [...state.activeQuests], 'completed:', [...state.completedQuests]);

    // ── Priority 1: Turn-in ready (quest complete, give rewards) ──
    const activeQuests = qm.getActiveQuests(state);
    const completable = activeQuests.filter(
      q => q.turnInNpcId === npc.id && qm.isQuestReady(q.id, state),
    );
    if (completable.length > 0) {
      const quest = completable[0];
      const completeKey = `${npcBase}.questComplete`;
      const completeLine = t(completeKey);
      const hasCompleteLine = completeLine !== `[${completeKey}]`;
      const dialogMessages: string[] = hasCompleteLine
        ? [completeLine]
        : [t('quest.complete', { title: t(quest.titleKey) })];
      this.showDialogSequence(dialogMessages, () => {
        const rewards = qm.completeQuest(quest.id, state);
        this.applyQuestRewards(rewards);
        this.updateHUD();
        this.showQuestCompleteNotification(t(quest.titleKey), rewards);
      }, speakerName);
      return;
    }

    // ── Priority 2a: Active quest 'talk' objective not yet met ──
    const talkQuests = activeQuests.filter(q => {
      const progress = state.questProgress[q.id] ?? {};
      return q.objectives.some(o =>
        o.type === 'talk' && o.targetId === npc.id && (progress[o.targetId] ?? 0) < (o.count ?? 1)
      );
    });
    if (talkQuests.length > 0) {
      const readyQuests = qm.updateProgress(state, 'talk', npc.id, 1);
      if (readyQuests.length > 0) {
        this.showMessage(t('quest.objectivesComplete'), speakerName);
      } else {
        this.showMessage(this.getProgressiveDialogue(npc), speakerName);
      }
      return;
    }

    // ── Priority 2b: Active quest reminder (quest in progress, given by this NPC) ──
    const givenQuests = activeQuests.filter(
      q => (q.giverNpcId ?? q.turnInNpcId) === npc.id,
    );
    if (givenQuests.length > 0) {
      const reminderKey = `${npcBase}.questReminder`;
      const reminder = t(reminderKey);
      if (reminder !== `[${reminderKey}]`) {
        this.showMessage(reminder, speakerName);
      } else {
        this.showMessage(t(givenQuests[0].descriptionKey), speakerName);
      }
      return;
    }

    // ── Priority 3: Post-quest dialogue (quest completed, no new quest) ──
    // Check BEFORE new quest offers so NPCs never re-show their greeting after completion.
    const hasCompletedQuestForNpc = state.completedQuests.some(qId => {
      const def = questDefs[qId];
      return def && (def.giverNpcId ?? def.turnInNpcId) === npc.id;
    });
    if (hasCompletedQuestForNpc) {
      // If there's a new quest available, show it WITHOUT the introduction greeting
      const available = qm.getAvailableQuests(state, npc.id);
      if (available.length > 0) {
        const quest = available[0];
        const questOfferKey = `${npcBase}.questOffer`;
        const questOffer = t(questOfferKey);
        const hasOffer = questOffer !== `[${questOfferKey}]`;
        const messages: string[] = [];
        // Skip greeting — NPC already knows the player from completed quests
        if (hasOffer) messages.push(questOffer);
        if (messages.length === 0) messages.push(t(quest.descriptionKey));
        this.showDialogSequence(messages, () => {
          qm.startQuest(quest.id, state);
          qm.updateProgress(state, 'talk', npc.id, 1);
          this.showQuestNotification(t('quest.newQuest', { title: t(quest.titleKey) }));
        }, speakerName);
        return;
      }

      // No new quest — show post-quest dialogue
      const postQuestKey = `${npcBase}.postQuest`;
      const postQuest = t(postQuestKey);
      if (postQuest !== `[${postQuestKey}]`) {
        this.showMessage(postQuest, speakerName);
      } else {
        // Generic fallback — never fall through to greeting/quest offer for a completed NPC
        this.showMessage(t('npc.postQuestGeneric') || '...', speakerName);
      }
      return;
    }

    // ── Priority 4: New quest offer (first meeting — show greeting + quest) ──
    const available = qm.getAvailableQuests(state, npc.id);
    if (available.length > 0) {
      const quest = available[0];
      const greetingKey = `${npcBase}.greeting`;
      const greeting = t(greetingKey);
      const hasGreeting = greeting !== `[${greetingKey}]`;
      const questOfferKey = `${npcBase}.questOffer`;
      const questOffer = t(questOfferKey);
      const hasOffer = questOffer !== `[${questOfferKey}]`;
      const messages: string[] = [];
      if (hasGreeting) messages.push(greeting);
      if (hasOffer) messages.push(questOffer);
      if (messages.length === 0) messages.push(t(quest.descriptionKey));
      this.showDialogSequence(messages, () => {
        qm.startQuest(quest.id, state);
        qm.updateProgress(state, 'talk', npc.id, 1);
        this.showQuestNotification(t('quest.newQuest', { title: t(quest.titleKey) }));
      }, speakerName);
      return;
    }

    // ── Priority 5: Default greeting (never met / no quest involvement) ──
    this.showMessage(this.getProgressiveDialogue(npc), speakerName);
  }

  private applyQuestRewards(rewards: import('../utils/types').QuestReward): void {
    if (rewards.exp) gameState.player.addExp(rewards.exp);
    if (rewards.gold) gameState.player.state.gold += rewards.gold;
    if (rewards.items) {
      for (const item of rewards.items) {
        gameState.player.addItem(item.itemId, item.quantity);
      }
    }
  }

  // ── Quest Notification Popup ──

  private showQuestNotification(text: string): void {
    // Clear any existing notification
    this.questNotifText?.destroy();
    this.questNotifBg?.destroy();
    this.questNotifTimer?.destroy();

    const boxW = Math.round(300 * S);
    const boxH = Math.round(28 * S);
    const boxX = UI_OFFSET_X + GAME_WIDTH / 2;
    const boxY = UI_OFFSET_Y + Math.round(40 * S);

    this.questNotifBg = this.add.rectangle(boxX, boxY, boxW, boxH, 0x1a1a3e, 0.9)
      .setStrokeStyle(1, COLORS.MENU_BORDER)
      .setDepth(100)
      .setScrollFactor(0);

    this.questNotifText = this.add.text(boxX, boxY, text, {
      fontSize: `${Math.round(10 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5).setDepth(101).setScrollFactor(0);

    this.questNotifTimer = this.time.delayedCall(2000, () => {
      this.questNotifText?.destroy();
      this.questNotifBg?.destroy();
    });
  }

  private showQuestCompleteNotification(
    title: string,
    rewards: import('../utils/types').QuestReward,
  ): void {
    let rewardStr = '';
    if (rewards.exp) rewardStr += `+${rewards.exp} EXP `;
    if (rewards.gold) rewardStr += `+${rewards.gold} G `;
    if (rewards.items) {
      for (const ri of rewards.items) {
        const itemDef = items[ri.itemId];
        if (itemDef) rewardStr += `${t(itemDef.nameKey)} x${ri.quantity} `;
      }
    }

    const msg = t('quest.complete', { title });
    const fullMsg = rewardStr ? `${msg}\n${rewardStr.trim()}` : msg;
    this.showDialogSequence([fullMsg]);
    this.showQuestNotification(t('quest.complete', { title }));
  }

  // ── Quest Offer Overlay (Accept / Decline) ──

  private showQuestOfferOverlay(questId: string): void {
    this.questOverlayOpen = true;
    this.questOverlayIndex = 0;
    this.questOverlayQuestId = questId;
    this.questOverlayTexts = [];

    const boxW = Math.round(220 * S);
    const boxH = Math.round(80 * S);
    const boxX = UI_OFFSET_X + GAME_WIDTH / 2;
    const boxY = UI_OFFSET_Y + GAME_HEIGHT / 2;

    this.questOverlayBox = this.add.rectangle(boxX, boxY, boxW, boxH, COLORS.MENU_BG, 0.95)
      .setStrokeStyle(2, COLORS.MENU_BORDER)
      .setDepth(200)
      .setScrollFactor(0);

    const title = this.add.text(boxX, boxY - boxH / 2 + Math.round(16 * S), t('quest.offerTitle'), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
    this.questOverlayTexts.push(title);

    const opt1 = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY + Math.round(4 * S), t('quest.accept'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.questOverlayTexts.push(opt1);

    const opt2 = this.add.text(boxX - boxW / 2 + Math.round(36 * S), boxY + Math.round(28 * S), t('quest.decline'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
    this.questOverlayTexts.push(opt2);

    this.questOverlayCursor = this.add.text(boxX - boxW / 2 + Math.round(22 * S), boxY + Math.round(4 * S), '>', {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setDepth(201).setScrollFactor(0);
  }

  private hideQuestOverlay(): void {
    this.questOverlayOpen = false;
    this.questOverlayBox?.destroy();
    this.questOverlayTexts.forEach(t => t.destroy());
    this.questOverlayTexts = [];
    this.questOverlayCursor?.destroy();
  }

  private updateQuestOverlaySelection(): void {
    const opt1 = this.questOverlayTexts[1];
    const opt2 = this.questOverlayTexts[2];
    if (opt1) opt1.setColor(this.questOverlayIndex === 0 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    if (opt2) opt2.setColor(this.questOverlayIndex === 1 ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    if (this.questOverlayCursor) {
      const target = this.questOverlayIndex === 0 ? opt1 : opt2;
      if (target) this.questOverlayCursor.y = target.y;
    }
  }

  private confirmQuestOption(): void {
    const questId = this.questOverlayQuestId;
    this.hideQuestOverlay();
    if (!questId) return;

    if (this.questOverlayIndex === 0) {
      // Accept quest
      const qm = gameState.questManager;
      const state = gameState.player.state;
      qm.startQuest(questId, state);
      const def = questDefs[questId];
      const title = def ? t(def.titleKey) : questId;
      this.showQuestNotification(t('quest.newQuest', { title }));
    }
    // Decline: do nothing
  }

  // ═══════════════════════════════════════════════════════════════════
  //   DUNGEON MECHANICS
  // ═══════════════════════════════════════════════════════════════════

  private initMechanics(def: typeof mapDefs[string]): void {
    // Reset all mechanic state
    this.fogEnabled = false;
    this.fogTorchBonus = 0;
    this.fogTorchCount = 0;
    this.lavaPhase = false;
    this.lavaTimer = 0;
    this.mirrorRoomBounds = [];
    this.mirrorActive = false;
    this.mirrorIcon?.destroy();
    this.mirrorIcon = undefined;
    // Darkness pulse reset
    this.darknessPulseEnabled = false;
    this.darknessPulsePhase = 'light';
    this.darknessPulseTimer = 0;
    for (const p of this.darknessPulsePatrols) p.sprite.destroy();
    this.darknessPulsePatrols = [];
    this.darknessPulseOverlay?.destroy();
    this.darknessPulseOverlay = undefined;
    // Wind-tower reset
    this.windTowerEnabled = false;
    this.windTowerPhase = 'calm';
    this.windTowerTimer = 0;
    this.windTowerPushing = false;
    // Maze-hunter reset
    this.mazeHunterEnabled = false;
    this.mazeHunterActive = false;
    this.mazeHunterChaseMode = false;
    this.mazeHunterStepCount = 0;
    this.mazeHunterDefeated = false;
    this.mazeHunterIsMoving = false;
    this.mazeHunterBossSprite?.destroy();
    this.mazeHunterBossSprite = undefined;
    this.banditLordMapSprite?.destroy();
    this.banditLordMapSprite = undefined;
    // Trap state
    this.tripwireGlowTimer = 0;

    const mech = def.mechanic;
    if (!mech) return;

    if (mech === 'fog') {
      this.fogEnabled = true;
      // First floor of fog dungeons starts completely dark (fogRadius=0).
      // Player can only see torch glow until picking up the first torch.
      const isFirstFloorFogDungeon = this.currentFloor === 1;
      if (isFirstFloorFogDungeon) {
        this.fogRadius = 0; // completely dark until first torch pickup
      } else {
        this.fogRadius = 3;
      }
      // Restore cumulative torch count from story flags (each torch adds +2 to visibility radius)
      const torchPrefix = `torch.${this.currentMapId}.f${this.currentFloor}.`;
      const savedCount = Object.keys(gameState.player.state.storyFlags).filter(
        k => k.startsWith(torchPrefix) && gameState.player.state.storyFlags[k]
      ).length;
      this.fogTorchCount = savedCount;
      this.fogTorchBonus = savedCount * 2;
      // First torch pickup on first floor also grants the normal baseline visibility
      if (isFirstFloorFogDungeon && savedCount > 0) {
        this.fogRadius = 3; // restore baseline once player has picked up at least one torch
      }
      this.updateFogVisibility();
    }

    if (mech === 'lava-course') {
      this.lavaPhase = false;
      this.lavaTimer = this.time.now;
    }

    if (mech === 'mirror') {
      this.mirrorRoomBounds = this.detectMirrorRooms();
      this.updateMirrorState();
    }

    if (mech === 'darkness-pulse') {
      this.darknessPulseEnabled = true;
      this.darknessPulsePhase = 'light';
      this.darknessPulseTimer = this.time.now;
      // Use fog system for dark phase visibility
      this.fogEnabled = true;
      this.fogRadius = 1; // dark-phase base radius — very tight visibility
      // Restore torch bonus from flags
      const torchPrefix = `torch.${this.currentMapId}.f${this.currentFloor}.`;
      const savedCount = Object.keys(gameState.player.state.storyFlags).filter(
        k => k.startsWith(torchPrefix) && gameState.player.state.storyFlags[k]
      ).length;
      this.fogTorchCount = savedCount;
      this.fogTorchBonus = savedCount * 2;
      // Light phase visibility is handled by updateFogVisibility() — skip fog during light
      // Create dark overlay for transition effect
      this.darknessPulseOverlay = this.add.rectangle(
        this.cameras.main.scrollX + this.cameras.main.width / 2,
        this.cameras.main.scrollY + this.cameras.main.height / 2,
        this.cameras.main.width * 2, this.cameras.main.height * 2,
        0x000000
      ).setAlpha(0).setDepth(45).setScrollFactor(0);
      // Create patrol sprites from stored waypoints
      if (this._pendingPatrolWaypoints) {
        for (const wps of this._pendingPatrolWaypoints) {
          // Check if this patrol was already defeated
          const patrolKey = `patrol.${this.currentMapId}.f${this.currentFloor}.${wps[0].x}.${wps[0].y}`;
          if (gameState.player.state.storyFlags[patrolKey]) continue;
          const px = wps[0].x * TILE_SIZE + TILE_SIZE / 2;
          const py = wps[0].y * TILE_SIZE + TILE_SIZE / 2;
          // Blue flame sprite: layered shapes for a ghostly wisp effect
          const flameContainer = this.add.container(px, py).setDepth(40).setAlpha(0);
          // Outer glow (larger, dimmer)
          const outerGlow = this.add.circle(0, 0, TILE_SIZE * 0.5, 0x2244aa, 0.3);
          // Core flame body (teardrop-ish: circle + triangle)
          const flameBody = this.add.circle(0, 1, TILE_SIZE * 0.3, 0x44aaff, 0.8);
          // Flame tip (smaller, brighter, offset upward)
          const flameTip = this.add.circle(0, -TILE_SIZE * 0.25, TILE_SIZE * 0.15, 0xaaddff, 0.9);
          // Inner bright core
          const flameCore = this.add.circle(0, 0, TILE_SIZE * 0.12, 0xeeffff, 0.9);
          flameContainer.add([outerGlow, flameBody, flameTip, flameCore]);
          // Bobbing animation on inner elements (not container — container y is used for tile movement)
          this.tweens.add({
            targets: [flameBody, flameTip, flameCore, outerGlow],
            y: '-=2',
            duration: 800 + Math.floor(Math.random() * 400),
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
          // Pulsing glow
          this.tweens.add({
            targets: outerGlow,
            scaleX: 1.3,
            scaleY: 1.3,
            alpha: 0.15,
            duration: 1000 + Math.floor(Math.random() * 300),
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
          const sprite = flameContainer;
          this.darknessPulsePatrols.push({
            sprite,
            waypoints: wps,
            waypointIdx: 0,
            forward: true,
            defeated: false,
            moveTimer: this.time.now,
            tileX: wps[0].x,
            tileY: wps[0].y,
            isStepMoving: false,
          });
        }
        this._pendingPatrolWaypoints = undefined;
      }
    }

    if (mech === 'wind-tower') {
      this.windTowerEnabled = true;
      this.windTowerPhase = 'calm';
      this.windTowerTimer = this.time.now;
      this.windTowerPushing = false;
    }

    if (mech === 'maze-hunter') {
      this.mazeHunterEnabled = true;
      this.mazeHunterActive = false;
      this.mazeHunterStepCount = 0;
      this.mazeHunterChaseMode = false;
      this.mazeHunterMoveTimer = this.time.now;
      // Check if boss already defeated
      if (gameState.player.state.storyFlags['boss.swordWraith.defeated']) {
        this.mazeHunterDefeated = true;
      } else {
        this.mazeHunterDefeated = false;
      }
    }

    // Bandit Hideout: reset tripwire glow timer so first glow fires 20s after floor entry
    if (this.currentMapId === 'banditHideout') {
      this.tripwireGlowTimer = this.time.now;
    }
  }

  private updateFogVisibility(): void {
    if (!this.fogEnabled || this.tileGrid.length === 0) return;
    // Darkness-pulse light phase: all tiles fully visible, skip fog calculation
    if (this.darknessPulseEnabled && this.darknessPulsePhase === 'light') {
      for (let y = 0; y < this.tileGrid.length; y++) {
        for (let x = 0; x < (this.tileGrid[y]?.length ?? 0); x++) {
          this.tileGrid[y][x].setAlpha(1);
        }
      }
      return;
    }
    const radius = this.fogRadius + this.fogTorchBonus;
    const hx = this.heroTileX;
    const hy = this.heroTileY;
    const mapH = this.tileGrid.length;
    const mapW = this.tileGrid[0]?.length ?? 0;

    // Start with base fog alpha for all tiles (pitch-black for darkness-pulse, dim for regular fog)
    const baseAlpha = this.darknessPulseEnabled ? 0 : 0.05;
    const alphaGrid: number[][] = Array.from({ length: mapH }, () => new Array(mapW).fill(baseAlpha));

    // Player light source (minimum 1 tile of full visibility even with radius 0)
    const effectiveRadius = Math.max(1, radius);
    // Darkness-pulse: tighter glow falloff for more dramatic darkness
    const glowMid = this.darknessPulseEnabled ? 0.3 : 0.5;
    const glowOuter = this.darknessPulseEnabled ? 0.1 : 0.2;
    for (let y = 0; y < mapH; y++) {
      for (let x = 0; x < mapW; x++) {
        const dist = Math.abs(x - hx) + Math.abs(y - hy);
        if (dist <= effectiveRadius) {
          alphaGrid[y][x] = 1;
        } else if (dist <= effectiveRadius + 1) {
          alphaGrid[y][x] = Math.max(alphaGrid[y][x], glowMid);
        } else if (dist <= effectiveRadius + 2) {
          alphaGrid[y][x] = Math.max(alphaGrid[y][x], glowOuter);
        }
      }
    }

    // Torch items on the ground (tile 24) emit ambient light
    for (let ty = 0; ty < mapH; ty++) {
      for (let tx = 0; tx < mapW; tx++) {
        if (this.mapData[ty]?.[tx] !== 24) continue;
        // Torch tile itself is fully visible
        alphaGrid[ty][tx] = Math.max(alphaGrid[ty][tx], 1.0);
        // Progressive glow for tiles 1-3 away
        const torchGlow = [0.8, 0.5, 0.3];
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const ny = ty + dy, nx = tx + dx;
            if (ny < 0 || ny >= mapH || nx < 0 || nx >= mapW) continue;
            const dist = Math.abs(dx) + Math.abs(dy);
            if (dist >= 1 && dist <= 3) {
              alphaGrid[ny][nx] = Math.max(alphaGrid[ny][nx], torchGlow[dist - 1]);
            }
          }
        }
      }
    }

    // Apply alpha values to tile grid
    for (let y = 0; y < mapH; y++) {
      const row = this.tileGrid[y];
      for (let x = 0; x < row.length; x++) {
        row[x].setAlpha(alphaGrid[y][x]);
      }
    }
  }

  private handleIceSlide(dx: number, dy: number): void {
    const def = mapDefs[this.currentMapId];
    if (def.mechanic !== 'ice') return;
    if (this.mapData[this.heroTileY]?.[this.heroTileX] !== 25) return;

    let slideX = this.heroTileX;
    let slideY = this.heroTileY;
    let slideCount = 0;

    while (slideCount < 20) {
      const nextX = slideX + dx;
      const nextY = slideY + dy;
      if (nextY < 0 || nextY >= this.mapData.length || nextX < 0 || nextX >= this.mapData[0].length) break;
      const nextTile = this.mapData[nextY][nextX];
      if (nextTile === 1 || nextTile === 5 || nextTile === 4 || nextTile === 7 || nextTile === 28) break;
      slideX = nextX;
      slideY = nextY;
      slideCount++;
      if (nextTile !== 25) break;
    }

    if (slideCount === 0) return;

    this.isMoving = true;
    this.heroTileX = slideX;
    this.heroTileY = slideY;

    this.tweens.add({
      targets: this.hero,
      x: slideX * TILE_SIZE + TILE_SIZE / 2,
      y: slideY * TILE_SIZE + TILE_SIZE / 2,
      duration: 80 * slideCount,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        // Keep tile culling up to date during slide so new tiles render smoothly
        this.updateVisibleTiles();
      },
      onComplete: () => {
        this.hero.x = Math.round(this.hero.x);
        this.hero.y = Math.round(this.hero.y);
        this.isMoving = false;
        this.updatePosition();
        // Camera already follows hero via startFollow lerp — only update HUD and tiles
        this.updateVisibleTiles();
        this.updateHUD();
        if (this.fogEnabled) this.updateFogVisibility();
      },
    });
  }

  private handleQuicksandPull(): void {
    const def = mapDefs[this.currentMapId];
    if (def.mechanic !== 'sand-trap') return;
    if (this.mapData[this.heroTileY]?.[this.heroTileX] !== 27) return;
    if (Math.random() >= 0.3) return;

    let nearestPitX = -1, nearestPitY = -1, nearestDist = Infinity;
    for (let y = 0; y < this.mapData.length; y++) {
      for (let x = 0; x < this.mapData[y].length; x++) {
        if (this.mapData[y][x] === 26) {
          const d = Math.abs(x - this.heroTileX) + Math.abs(y - this.heroTileY);
          if (d < nearestDist) { nearestDist = d; nearestPitX = x; nearestPitY = y; }
        }
      }
    }
    if (nearestPitX < 0) return;

    let pullDx = 0, pullDy = 0;
    if (Math.abs(nearestPitX - this.heroTileX) >= Math.abs(nearestPitY - this.heroTileY)) {
      pullDx = nearestPitX > this.heroTileX ? 1 : -1;
    } else {
      pullDy = nearestPitY > this.heroTileY ? 1 : -1;
    }

    const newX = this.heroTileX + pullDx;
    const newY = this.heroTileY + pullDy;
    if (newY < 0 || newY >= this.mapData.length || newX < 0 || newX >= this.mapData[0].length) return;
    if (this.mapData[newY][newX] === 1) return;

    this.isMoving = true;
    this.heroTileX = newX;
    this.heroTileY = newY;

    this.tweens.add({
      targets: this.hero,
      x: newX * TILE_SIZE + TILE_SIZE / 2,
      y: newY * TILE_SIZE + TILE_SIZE / 2,
      duration: 200,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.hero.x = Math.round(this.hero.x);
        this.hero.y = Math.round(this.hero.y);
        this.isMoving = false;
        this.updatePosition();
        if (this.fogEnabled) this.updateFogVisibility();
        if (this.mapData[this.heroTileY]?.[this.heroTileX] === 26) {
          this.handlePitFall();
        }
      },
    });
  }

  private handlePitFall(): void {
    this.showMessage(t('mechanic.pitFall') || 'You fell into a pit!');

    const roll = Math.random();
    if (roll < 0.3) {
      const zone = mapDefs[this.currentMapId].encounterZone;
      if (zone) {
        const monster = gameState.encounterManager.forceEncounter(zone);
        if (monster) {
          this.time.delayedCall(1000, () => { this.startBattle(monster); });
          return;
        }
      }
    } else if (roll < 0.9) {
      const gold = 20 + Math.floor(Math.random() * 40);
      gameState.player.state.gold += gold;
      this.showMessage((t('mechanic.pitTreasure') || 'You found treasure in the pit!') + ` +${gold}G`);
      this.updateHUD();
    }

    this.time.delayedCall(1500, () => {
      const def = mapDefs[this.currentMapId];
      const entrance = this.findDungeonEntrance((def.castle || def.tileTheme === 'tower') ? this.effectiveHeight : 0);
      if (entrance) { this.heroTileX = entrance.x; this.heroTileY = entrance.y; }
      this.hero.setPosition(
        this.heroTileX * TILE_SIZE + TILE_SIZE / 2,
        this.heroTileY * TILE_SIZE + TILE_SIZE / 2,
      );
      this.updatePosition();
      this.updateCamera();
      if (this.fogEnabled) this.updateFogVisibility();
    });
  }

  private updateDarknessPulse(): void {
    if (!this.darknessPulseEnabled) return;
    const now = this.time.now;
    const elapsed = now - this.darknessPulseTimer;
    const LIGHT_MS = WorldMapScene.DARKNESS_LIGHT_MS;
    const DARK_MS = WorldMapScene.DARKNESS_DARK_MS;
    const FADE_IN = WorldMapScene.DARKNESS_FADE_IN_MS;
    const FADE_OUT = WorldMapScene.DARKNESS_FADE_OUT_MS;
    const currentPhaseMs = this.darknessPulsePhase === 'light' ? LIGHT_MS : DARK_MS;

    // Phase toggle
    if (elapsed >= currentPhaseMs) {
      const wasLight = this.darknessPulsePhase === 'light';
      this.darknessPulsePhase = wasLight ? 'dark' : 'light';
      this.darknessPulseTimer = now;
      return;
    }

    // Update overlay position to follow camera
    if (this.darknessPulseOverlay) {
      this.darknessPulseOverlay.setPosition(
        this.cameras.main.scrollX + this.cameras.main.width / 2,
        this.cameras.main.scrollY + this.cameras.main.height / 2
      );
    }

    if (this.darknessPulsePhase === 'light') {
      // ── LIGHT PHASE ──
      // Compute common fog values for transitions
      const radius = this.fogRadius + this.fogTorchBonus;
      const hx = this.heroTileX, hy = this.heroTileY;
      const effectiveRadius = Math.max(1, radius);

      // Determine blend factor: 0 = fully dark, 1 = fully lit
      let blend = 1;
      if (elapsed < FADE_IN) {
        // Fade-in: dark → light
        blend = elapsed / FADE_IN;
      } else if (elapsed > currentPhaseMs - FADE_OUT) {
        // Fade-out warning: light → dark
        blend = 1 - (elapsed - (currentPhaseMs - FADE_OUT)) / FADE_OUT;
      }

      // Apply blended alpha to all tiles
      for (let y = 0; y < this.tileGrid.length; y++) {
        for (let x = 0; x < (this.tileGrid[y]?.length ?? 0); x++) {
          const dist = Math.abs(x - hx) + Math.abs(y - hy);
          let darkAlpha = 0;
          if (dist <= effectiveRadius) darkAlpha = 1;
          else if (dist <= effectiveRadius + 1) darkAlpha = 0.3;
          else if (dist <= effectiveRadius + 2) darkAlpha = 0.1;
          // Lerp between darkAlpha and 1.0
          this.tileGrid[y][x].setAlpha(darkAlpha + (1 - darkAlpha) * blend);
        }
      }
      // Patrol visibility: fade out during light, fade in during warning
      const patrolAlpha = blend < 1 ? 0.8 * (1 - blend) : 0;
      for (const p of this.darknessPulsePatrols) {
        if (!p.defeated) p.sprite.setAlpha(patrolAlpha);
      }
      // Overlay
      this.darknessPulseOverlay?.setAlpha(blend < 1 && elapsed > FADE_IN ? (1 - blend) * 0.3 : 0);
    } else {
      // ── DARK PHASE ──
      // Apply fog visibility (pitch-black edges)
      this.updateFogVisibility();
      // Show patrols
      for (const p of this.darknessPulsePatrols) {
        if (!p.defeated) p.sprite.setAlpha(0.8);
      }
      this.darknessPulseOverlay?.setAlpha(0);

      // Move patrols — one tile at a time toward target waypoint
      for (const p of this.darknessPulsePatrols) {
        if (p.defeated || p.waypoints.length < 2 || p.isStepMoving) continue;
        if (now - p.moveTimer < 300) continue; // 300ms pause between steps
        // Check if we've reached the current target waypoint
        const target = p.waypoints[p.waypointIdx];
        if (p.tileX === target.x && p.tileY === target.y) {
          // At waypoint — advance to next
          if (p.forward) {
            p.waypointIdx++;
            if (p.waypointIdx >= p.waypoints.length - 1) p.forward = false;
          } else {
            p.waypointIdx--;
            if (p.waypointIdx <= 0) p.forward = true;
          }
          continue;
        }
        // Step one tile toward the target waypoint
        const wp = p.waypoints[p.waypointIdx];
        let dx = 0, dy = 0;
        if (p.tileX !== wp.x) dx = wp.x > p.tileX ? 1 : -1;
        else if (p.tileY !== wp.y) dy = wp.y > p.tileY ? 1 : -1;
        const newTX = p.tileX + dx;
        const newTY = p.tileY + dy;
        p.tileX = newTX;
        p.tileY = newTY;
        p.isStepMoving = true;
        p.moveTimer = now;
        // Check if patrol stepped onto the player
        if (newTX === this.heroTileX && newTY === this.heroTileY && !p.defeated) {
          p.defeated = true;
          this._pendingPatrolSprite = p.sprite;
          const patrolKey = `patrol.${this.currentMapId}.f${this.currentFloor}.${p.waypoints[0].x}.${p.waypoints[0].y}`;
          gameState.player.state.storyFlags[patrolKey] = true;
          this.isMoving = true;
          this.showMessage(t('dungeon.shadowCave.patrolCaught'));
          this.time.delayedCall(500, () => {
            this.startBattle(monsters.shadowWisp);
          });
        }
        this.tweens.add({
          targets: p.sprite,
          x: newTX * TILE_SIZE + TILE_SIZE / 2,
          y: newTY * TILE_SIZE + TILE_SIZE / 2,
          duration: 300,
          ease: 'Linear',
          onComplete: () => { p.isStepMoving = false; },
        });
      }
    }
  }

  private checkDarknessPatrolCollision(): boolean {
    if (!this.darknessPulseEnabled || this.darknessPulsePhase !== 'dark') return false;
    const hx = this.heroTileX, hy = this.heroTileY;
    for (const p of this.darknessPulsePatrols) {
      if (p.defeated) continue;
      const dist = Math.abs(p.tileX - hx) + Math.abs(p.tileY - hy);
      if (dist === 0) { // player must step onto the patrol's tile
        // Caught by patrol — mark defeated but keep visible until after battle
        p.defeated = true;
        this._pendingPatrolSprite = p.sprite; // hide after battle in wake()
        // Save defeat flag
        const patrolKey = `patrol.${this.currentMapId}.f${this.currentFloor}.${p.waypoints[0].x}.${p.waypoints[0].y}`;
        gameState.player.state.storyFlags[patrolKey] = true;
        return true;
      }
    }
    return false;
  }

  private updateLavaCourse(): void {
    const def = mapDefs[this.currentMapId];
    if (def.mechanic !== 'lava-course') return;

    const now = this.time.now;
    const elapsed = now - this.lavaTimer;
    if (elapsed >= WorldMapScene.LAVA_TOGGLE_MS) {
      this.lavaPhase = !this.lavaPhase;
      this.lavaTimer = now;
    }

    const cyclePct = elapsed / WorldMapScene.LAVA_TOGGLE_MS;
    const pulseAlpha = this.lavaPhase
      ? 0.4 + 0.2 * Math.sin(cyclePct * Math.PI * 2)
      : 0.8 + 0.2 * Math.sin(cyclePct * Math.PI * 2);

    for (let y = 0; y < this.tileGrid.length; y++) {
      for (let x = 0; x < this.tileGrid[y].length; x++) {
        if (this.mapData[y]?.[x] === 5) {
          if (!this.fogEnabled) {
            this.tileGrid[y][x].setAlpha(pulseAlpha);
          }
        }
      }
    }
  }

  /** Apply accumulated poison ticks after returning from a paused state (menu/battle). */
  private applyPoisonCatchUp(): void {
    const p = gameState.player.state;
    if (!p.poisonedUntil || this.lastPoisonTickWallTime === 0) return;
    const now = Date.now();
    const expired = now > p.poisonedUntil;
    const effectiveNow = expired ? p.poisonedUntil : now;
    const ticks = Math.floor((effectiveNow - this.lastPoisonTickWallTime) / 1000);
    if (ticks <= 0) return;
    this.lastPoisonTickWallTime += ticks * 1000;
    const damage = Math.max(1, Math.floor(gameState.player.totalMaxHp * 0.02)) * ticks;
    gameState.player.state.hp = Math.max(1, gameState.player.state.hp - damage);
    this.updateHUD();
    if (expired) p.poisonedUntil = undefined;
    // Brief purple flash to indicate catch-up damage
    const catchFlash = this.add.rectangle(
      UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
      GAME_WIDTH * 2, GAME_HEIGHT * 2, 0x882288
    ).setDepth(200).setScrollFactor(0).setAlpha(0.3);
    this.tweens.add({ targets: catchFlash, alpha: 0, duration: 600, onComplete: () => catchFlash.destroy() });
  }

  /** Tick poison DoT once per real-time second while scene is running. */
  private updatePoisonDot(): void {
    const p = gameState.player.state;
    if (!p.poisonedUntil) return;
    const now = Date.now();
    if (now > p.poisonedUntil) {
      p.poisonedUntil = undefined;
      this.lastPoisonTickWallTime = 0;
      return;
    }
    if (this.lastPoisonTickWallTime === 0) {
      this.lastPoisonTickWallTime = now;
      return;
    }
    if (now - this.lastPoisonTickWallTime < 1000) return;
    this.lastPoisonTickWallTime += 1000;
    // Deal 2% maxHP per tick (min 1)
    const damage = Math.max(1, Math.floor(gameState.player.totalMaxHp * 0.02));
    gameState.player.state.hp = Math.max(1, gameState.player.state.hp - damage);
    this.updateHUD();
    // Camera shake + purple overlay flash
    this.cameras.main.shake(180, 0.005);
    const poisonFlash = this.add.rectangle(
      UI_OFFSET_X + GAME_WIDTH / 2, UI_OFFSET_Y + GAME_HEIGHT / 2,
      GAME_WIDTH * 2, GAME_HEIGHT * 2, 0x882288
    ).setDepth(200).setScrollFactor(0).setAlpha(0.3);
    this.tweens.add({ targets: poisonFlash, alpha: 0, duration: 500, onComplete: () => poisonFlash.destroy() });
  }

  /** Tripwire glow disabled — tripwires are now fully invisible (wall-to-wall, undetectable by sight).
   *  Players discover them by interacting (Z) with floor tiles in suspicious corridors,
   *  or by walking through them (triggering poison + white snap flash). */
  private updateTripwireGlow(): void { /* intentionally empty */ }

  private handleLavaDamage(): void {
    const def = mapDefs[this.currentMapId];
    if (def.mechanic !== 'lava-course') return;
    if (this.mapData[this.heroTileY]?.[this.heroTileX] !== 5) return;
    if (this.lavaPhase) return; // passable phase

    const p = gameState.player;
    const dmg = Math.max(1, Math.floor(p.totalMaxHp * 0.1));
    p.state.hp = Math.max(1, p.state.hp - dmg);
    this.updateHUD();

    const pushDx = this.heroDir === 1 ? 1 : this.heroDir === 2 ? -1 : 0;
    const pushDy = this.heroDir === 0 ? -1 : this.heroDir === 3 ? 1 : 0;
    const pushX = this.heroTileX + pushDx;
    const pushY = this.heroTileY + pushDy;

    if (pushY >= 0 && pushY < this.mapData.length && pushX >= 0 && pushX < this.mapData[0].length) {
      const pushTile = this.mapData[pushY][pushX];
      if (pushTile !== 1 && pushTile !== 5) {
        this.heroTileX = pushX;
        this.heroTileY = pushY;
        this.hero.setPosition(pushX * TILE_SIZE + TILE_SIZE / 2, pushY * TILE_SIZE + TILE_SIZE / 2);
        this.updatePosition();
        this.updateCamera();
      }
    }

    this.cameras.main.flash(200, 255, 50, 50);
    this.showMessage(t('mechanic.lavaDamage') || `The lava burns! -${dmg} HP`);
  }

  private updateWindTower(): void {
    if (!this.windTowerEnabled) return;

    const now = this.time.now;
    const elapsed = now - this.windTowerTimer;

    if (this.windTowerPhase === 'calm') {
      if (elapsed >= WorldMapScene.WIND_CALM_MS) {
        this.windTowerPhase = 'gust';
        this.windTowerTimer = now;
        // Show gust warning message
        this.showMessage(t('dungeon.stormreachSpire.windGust'));
        // Try to push player if on wind tile
        this.handleWindPush();
      }
    } else {
      // Gust phase: pulse wind tiles visually
      const gustPct = elapsed / WorldMapScene.WIND_GUST_MS;
      const pulseAlpha = 0.6 + 0.3 * Math.sin(gustPct * Math.PI * 4);
      for (let y = 0; y < this.tileGrid.length; y++) {
        for (let x = 0; x < this.tileGrid[y]?.length; x++) {
          if (this.mapData[y]?.[x] === 25 && !this.fogEnabled) {
            this.tileGrid[y][x]?.setAlpha(pulseAlpha);
          }
        }
      }

      if (elapsed >= WorldMapScene.WIND_GUST_MS) {
        this.windTowerPhase = 'calm';
        this.windTowerTimer = now;
        // Reset tile alphas
        for (let y = 0; y < this.tileGrid.length; y++) {
          for (let x = 0; x < this.tileGrid[y]?.length; x++) {
            if (this.mapData[y]?.[x] === 25 && !this.fogEnabled) {
              this.tileGrid[y][x]?.setAlpha(1);
            }
          }
        }
      }
    }
  }

  private handleWindPush(): void {
    if (this.windTowerPushing || this.isMoving) return;
    // Only push if player is standing on a wind corridor tile (25)
    if (this.mapData[this.heroTileY]?.[this.heroTileX] !== 25) return;

    const { dx, dy } = this.windTowerDir;
    let pushX = this.heroTileX;
    let pushY = this.heroTileY;
    let pushCount = 0;
    const maxPush = 3; // push up to 3 tiles

    while (pushCount < maxPush) {
      const nextX = pushX + dx;
      const nextY = pushY + dy;
      // Bounds check
      if (nextY < 0 || nextY >= this.mapData.length || nextX < 0 || nextX >= this.mapData[0].length) break;
      const nextTile = this.mapData[nextY][nextX];
      // Stop at walls, bosses, lava, chests, and other impassable tiles
      if (nextTile === 1 || nextTile === 5 || nextTile === 4 || nextTile === 7 || nextTile === 28 || nextTile === TILE_SAVE_CRYSTAL || nextTile === TILE_ENTRANCE_PLAQUE || nextTile === TILE_CRYSTAL_PILLAR) break;
      pushX = nextX;
      pushY = nextY;
      pushCount++;
    }

    if (pushCount === 0) return;

    this.windTowerPushing = true;
    this.isMoving = true;
    this.heroTileX = pushX;
    this.heroTileY = pushY;

    this.tweens.add({
      targets: this.hero,
      x: pushX * TILE_SIZE + TILE_SIZE / 2,
      y: pushY * TILE_SIZE + TILE_SIZE / 2,
      duration: 100 * pushCount,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        this.updateVisibleTiles();
      },
      onComplete: () => {
        this.hero.x = Math.round(this.hero.x);
        this.hero.y = Math.round(this.hero.y);
        this.isMoving = false;
        this.windTowerPushing = false;
        this.updatePosition();
        this.updateVisibleTiles();
        this.updateHUD();
        if (this.fogEnabled) this.updateFogVisibility();
      },
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  //   MAZE-HUNTER: Boss AI that hunts the player through the maze
  // ═══════════════════════════════════════════════════════════════════

  private updateMazeHunter(): void {
    if (!this.mazeHunterEnabled || this.mazeHunterDefeated) return;

    const now = this.time.now;

    // Spawn boss after enough steps
    if (!this.mazeHunterActive) {
      const spawnThreshold = this.currentFloor >= 5 ? 0 : 5;
      if (this.mazeHunterStepCount >= spawnThreshold) {
        this.spawnMazeHunterBoss();
      }
      return;
    }

    if (!this.mazeHunterBossSprite || this.mazeHunterIsMoving) return;

    // Line-of-sight check for chase mode
    const wasChasing = this.mazeHunterChaseMode;
    this.mazeHunterChaseMode = this.checkMazeHunterLOS();
    if (this.mazeHunterChaseMode && !wasChasing) {
      this.showMessage(t('dungeon.sunkenTempleDungeon.hunterChase'));
    }

    // Movement speed based on floor and chase mode
    let moveIntervalMs: number;
    if (this.mazeHunterChaseMode) {
      moveIntervalMs = 400;
    } else if (this.currentFloor >= 6) {
      moveIntervalMs = 400;
    } else if (this.currentFloor >= 5) {
      moveIntervalMs = 600;
    } else {
      moveIntervalMs = 800;
    }

    if (now - this.mazeHunterMoveTimer < moveIntervalMs) return;
    this.mazeHunterMoveTimer = now;

    // BFS from boss to player
    const nextStep = this.bfsMazeHunterStep();
    if (!nextStep) return;

    // Check collision before moving
    if (nextStep.x === this.heroTileX && nextStep.y === this.heroTileY) {
      this.triggerMazeHunterBattle();
      return;
    }

    // Move boss sprite with tween
    this.mazeHunterIsMoving = true;
    this.mazeHunterBossTileX = nextStep.x;
    this.mazeHunterBossTileY = nextStep.y;

    this.tweens.add({
      targets: this.mazeHunterBossSprite,
      x: nextStep.x * TILE_SIZE + TILE_SIZE / 2,
      y: nextStep.y * TILE_SIZE + TILE_SIZE / 2,
      duration: 300,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.mazeHunterIsMoving = false;
        // Check collision again after arrival
        if (this.mazeHunterBossTileX === this.heroTileX && this.mazeHunterBossTileY === this.heroTileY) {
          this.triggerMazeHunterBattle();
        }
      },
    });
  }

  private spawnMazeHunterBoss(): void {
    this.mazeHunterActive = true;
    this.mazeHunterBossTileX = this.mazeHunterEntranceX;
    this.mazeHunterBossTileY = this.mazeHunterEntranceY;

    const px = this.mazeHunterBossTileX * TILE_SIZE + TILE_SIZE / 2;
    const py = this.mazeHunterBossTileY * TILE_SIZE + TILE_SIZE / 2;

    // Create dark knight sprite: purple/red tinted container
    const container = this.add.container(px, py).setDepth(40).setAlpha(0);
    // Outer menacing glow
    const outerGlow = this.add.circle(0, 0, TILE_SIZE * 0.55, 0x440066, 0.3);
    // Body
    const body = this.add.circle(0, 1, TILE_SIZE * 0.35, 0x6622aa, 0.85);
    // Inner red core
    const core = this.add.circle(0, -2, TILE_SIZE * 0.15, 0xff2244, 0.9);
    // "Eyes" — two small bright dots
    const eyeL = this.add.circle(-4, -3, 2, 0xff4466, 1);
    const eyeR = this.add.circle(4, -3, 2, 0xff4466, 1);
    container.add([outerGlow, body, core, eyeL, eyeR]);

    // Bobbing animation
    this.tweens.add({
      targets: [body, core, eyeL, eyeR],
      y: '-=2',
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    // Pulsing outer glow
    this.tweens.add({
      targets: outerGlow,
      scaleX: 1.3,
      scaleY: 1.3,
      alpha: 0.15,
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Fade in
    this.tweens.add({
      targets: container,
      alpha: 1,
      duration: 1000,
      ease: 'Power2',
    });

    this.mazeHunterBossSprite = container;
    this.mazeHunterMoveTimer = this.time.now;

    this.showMessage(t('dungeon.sunkenTempleDungeon.hunterSpawn'));
  }

  private checkMazeHunterLOS(): boolean {
    const bx = this.mazeHunterBossTileX;
    const by = this.mazeHunterBossTileY;
    const hx = this.heroTileX;
    const hy = this.heroTileY;

    // Same row check
    if (by === hy) {
      const minX = Math.min(bx, hx);
      const maxX = Math.max(bx, hx);
      let clear = true;
      for (let x = minX + 1; x < maxX; x++) {
        const tile = this.mapData[by]?.[x];
        if (tile === 1 || tile === undefined) { clear = false; break; }
      }
      if (clear) return true;
    }

    // Same column check
    if (bx === hx) {
      const minY = Math.min(by, hy);
      const maxY = Math.max(by, hy);
      let clear = true;
      for (let y = minY + 1; y < maxY; y++) {
        const tile = this.mapData[y]?.[bx];
        if (tile === 1 || tile === undefined) { clear = false; break; }
      }
      if (clear) return true;
    }

    return false;
  }

  private bfsMazeHunterStep(): { x: number; y: number } | null {
    const bx = this.mazeHunterBossTileX;
    const by = this.mazeHunterBossTileY;
    const hx = this.heroTileX;
    const hy = this.heroTileY;

    if (bx === hx && by === hy) return null;

    const h = this.mapData.length;
    const w = this.mapData[0]?.length ?? 0;
    const dist: number[][] = Array.from({ length: h }, () => new Array(w).fill(-1));
    const queue: [number, number][] = [[bx, by]];
    dist[by][bx] = 0;
    const dirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const walkable = new Set([0, 2, 4, 6, 9, 10, 24, 8]);

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!;
      if (cx === hx && cy === hy) break;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        if (dist[ny][nx] >= 0) continue;
        const tile = this.mapData[ny][nx];
        if (!walkable.has(tile)) continue;
        dist[ny][nx] = dist[cy][cx] + 1;
        queue.push([nx, ny]);
      }
    }

    // Trace back from player to boss to find first step
    if (dist[hy][hx] < 0) return null; // no path
    let cx = hx, cy = hy;
    while (true) {
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        if (dist[ny][nx] === dist[cy][cx] - 1) {
          if (dist[ny][nx] === 0) {
            // We've traced back to the boss position; (cx, cy) is the first step
            return { x: cx, y: cy };
          }
          cx = nx;
          cy = ny;
          break;
        }
      }
      // Safety: break if stuck
      if (dist[cy][cx] <= 0) break;
    }
    return null;
  }

  private triggerMazeHunterBattle(): void {
    if (!this.mazeHunterBossSprite || this.mazeHunterDefeated) return;
    this.isMoving = true;

    const boss = monsters.swordWraith;
    if (!boss) return;

    const def = mapDefs[this.currentMapId];
    const isFinal = this.currentFloor === (def.floors ?? 1);

    this.currentEncounterZone = def.encounterZone;
    audioManager.playSfx('boss_intro');

    if (isFinal) {
      // Final floor: proper boss battle with full defeat sequence
      this.pendingBossId = 'swordWraith';
      const dialogMessages = [
        t(`dungeon.${this.currentMapId}.boss.dialog1`),
        t(`dungeon.${this.currentMapId}.boss.dialog2`),
        t(`dungeon.${this.currentMapId}.boss.dialog3`),
      ];
      this.showDialogSequence(dialogMessages, () => {
        this.startBattle(boss, true);
      });
    } else {
      // Non-final floors: regular battle encounter (boss resets on floor transition)
      // If player wins, boss just disappears until next floor
      this._pendingMazeHunterBattle = true;
      this.showMessage(t(`dungeon.${this.currentMapId}.boss.dialog1`));
      this.time.delayedCall(500, () => {
        this.startBattle(boss, false);
      });
    }
  }

  private unsealMazeHunterExit(): void {
    // Find the exit portal (tile 10) and replace the wall tile in front of it with floor
    const mapH = this.mapData.length;
    const mapW = this.mapData[0]?.length ?? 0;
    for (let y = 0; y < mapH; y++) {
      for (let x = 0; x < mapW; x++) {
        if (this.mapData[y][x] === 10) {
          // Check tile below portal (since boss was below the sealed wall)
          const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
          for (const [dx, dy] of dirs) {
            const wx = x + dx, wy = y + dy;
            if (wx >= 0 && wx < mapW && wy >= 0 && wy < mapH && this.mapData[wy][wx] === 1) {
              this.mapData[wy][wx] = 0;
              // Update tile sprite
              const tileIdx = wy * mapW + wx;
              const tileObj = this.tileLayer.getAt(tileIdx) as Phaser.GameObjects.Image;
              const prefix = mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower' : 'dng';
              tileObj.setTexture(`${prefix}-0`);
            }
          }
          break;
        }
      }
    }
    this.showMessage(t('dungeon.sunkenTempleDungeon.exitUnsealed'));
  }

  private detectMirrorRooms(): { x: number; y: number; w: number; h: number }[] {
    const bounds: { x: number; y: number; w: number; h: number }[] = [];
    const visited = new Set<string>();

    for (let y = 1; y < this.mapData.length - 1; y++) {
      for (let x = 1; x < this.mapData[0].length - 1; x++) {
        const key = `${x},${y}`;
        if (visited.has(key)) continue;
        const t = this.mapData[y][x];
        if (t === 1 || t === 5) continue;

        const queue: [number, number][] = [[x, y]];
        visited.add(key);
        let minX = x, maxX = x, minY = y, maxY = y;
        let count = 0;

        while (queue.length > 0 && count < 500) {
          const [cx, cy] = queue.shift()!;
          count++;
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const nx = cx + dx, ny = cy + dy;
            const nk = `${nx},${ny}`;
            if (nx < 0 || nx >= this.mapData[0].length || ny < 0 || ny >= this.mapData.length) continue;
            if (visited.has(nk)) continue;
            const nt = this.mapData[ny][nx];
            if (nt === 1 || nt === 5) continue;
            visited.add(nk);
            queue.push([nx, ny]);
            minX = Math.min(minX, nx);
            maxX = Math.max(maxX, nx);
            minY = Math.min(minY, ny);
            maxY = Math.max(maxY, ny);
          }
        }

        const w = maxX - minX + 1;
        const h = maxY - minY + 1;
        if (w >= 4 && h >= 4 && count >= 12) {
          bounds.push({ x: minX, y: minY, w, h });
        }
      }
    }

    return bounds.filter((_, i) => i % 2 === 1);
  }

  private updateMirrorState(): void {
    const def = mapDefs[this.currentMapId];
    if (def.mechanic !== 'mirror') {
      if (this.mirrorActive) {
        this.mirrorActive = false;
        this.mirrorIcon?.destroy();
        this.mirrorIcon = undefined;
      }
      return;
    }

    const wasActive = this.mirrorActive;
    this.mirrorActive = false;

    for (const room of this.mirrorRoomBounds) {
      if (this.heroTileX >= room.x && this.heroTileX < room.x + room.w &&
          this.heroTileY >= room.y && this.heroTileY < room.y + room.h) {
        this.mirrorActive = true;
        break;
      }
    }

    if (this.mirrorActive !== wasActive) {
      // Tint/untint mirror rooms
      for (const room of this.mirrorRoomBounds) {
        for (let ry = room.y; ry < room.y + room.h; ry++) {
          for (let rx = room.x; rx < room.x + room.w; rx++) {
            if (ry >= 0 && ry < this.tileGrid.length && rx >= 0 && rx < (this.tileGrid[0]?.length ?? 0)) {
              if (this.mirrorActive && this.heroTileX >= room.x && this.heroTileX < room.x + room.w &&
                  this.heroTileY >= room.y && this.heroTileY < room.y + room.h) {
                this.tileGrid[ry][rx].setTint(0xdd88dd);
              } else {
                this.tileGrid[ry][rx].clearTint();
              }
            }
          }
        }
      }

      if (this.mirrorActive && !this.mirrorIcon) {
        this.mirrorIcon = this.add.text(
          UI_OFFSET_X + GAME_WIDTH - Math.round(60 * S), UI_OFFSET_Y + Math.round(8 * S),
          '↕↔',
          { fontSize: `${Math.round(14 * S)}px`, color: '#dd88dd', fontFamily: FONT_FAMILY, backgroundColor: '#1a1a3ecc', padding: { x: Math.round(4 * S), y: Math.round(2 * S) } }
        ).setDepth(100).setScrollFactor(0);
      } else if (!this.mirrorActive && this.mirrorIcon) {
        this.mirrorIcon.destroy();
        this.mirrorIcon = undefined;
        for (const room of this.mirrorRoomBounds) {
          for (let ry = room.y; ry < room.y + room.h; ry++) {
            for (let rx = room.x; rx < room.x + room.w; rx++) {
              if (ry >= 0 && ry < this.tileGrid.length && rx >= 0 && rx < (this.tileGrid[0]?.length ?? 0)) {
                this.tileGrid[ry][rx].clearTint();
              }
            }
          }
        }
      }
    }
  }

  private handleTorchPickup(): void {
    if (!this.fogEnabled) return;
    if (this.mapData[this.heroTileY]?.[this.heroTileX] !== 24) return;

    this.mapData[this.heroTileY][this.heroTileX] = 0;
    const prefix = mapDefs[this.currentMapId].tileTheme === 'forest' ? 'forest' : mapDefs[this.currentMapId].tileTheme === 'tower' ? 'tower' : mapDefs[this.currentMapId].tileTheme === 'crystal' ? 'crystal' : mapDefs[this.currentMapId].tileTheme === 'ice' ? 'ice' : mapDefs[this.currentMapId].tileTheme === 'shadow' ? 'shadow' : mapDefs[this.currentMapId].castle ? 'castle' : 'dng';
    if (this.tileGrid[this.heroTileY]?.[this.heroTileX]) {
      this.tileGrid[this.heroTileY][this.heroTileX].setTexture(`${prefix}-0`);
    }

    // Each torch pickup progressively increases visibility: base + (torchCount * 2)
    this.fogTorchCount++;
    this.fogTorchBonus = this.fogTorchCount * 2;
    // First torch pickup on first floor of fog dungeons restores baseline visibility
    if (this.currentFloor === 1 && this.fogTorchCount === 1 && this.fogRadius === 0) {
      this.fogRadius = 3;
    }
    // Store each torch pickup as a numbered flag for persistence
    const torchFlag = `torch.${this.currentMapId}.f${this.currentFloor}.${this.fogTorchCount}`;
    gameState.player.state.storyFlags[torchFlag] = true;

    this.showMessage(t('mechanic.torchPickup') || 'Found a torch! The darkness recedes...');
    this.updateFogVisibility();
  }

  shutdown(): void {
    this.input.keyboard?.removeAllListeners();
    this.mirrorIcon?.destroy();
    this.mirrorIcon = undefined;
  }
}
