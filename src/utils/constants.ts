// Game dimensions — 48px tiles at 24×24 logical with SPRITE_SCALE=2
export const GAME_WIDTH = 768;
export const GAME_HEIGHT = 672;
export const TILE_SIZE = 48;
// UI scale factor — all hardcoded pixel values from the 512×448 era multiply by this
export const UI_SCALE = GAME_WIDTH / 512; // 1.5
// Pixel-perfect zoom: pick the largest integer multiplier whose canvas fits
// inside the viewport at native physical pixels (no fractional CSS scaling).
const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
const maxN = typeof window !== 'undefined'
  ? Math.floor(Math.min(
      (window.innerWidth * dpr) / GAME_WIDTH,
      (window.innerHeight * dpr) / GAME_HEIGHT,
    ))
  : 2;
export const ZOOM = Math.max(1, maxN);
// CSS dimensions for the canvas — exactly ZOOM * GAME / dpr so physical pixels = canvas pixels (1:1)
export const CANVAS_CSS_WIDTH = (ZOOM * GAME_WIDTH) / dpr;
export const CANVAS_CSS_HEIGHT = (ZOOM * GAME_HEIGHT) / dpr;
// Offset for scrollFactor(0) UI elements — aligns raw canvas pixels to the visible game area
export const UI_OFFSET_X = GAME_WIDTH * (ZOOM - 1) / 2;
export const UI_OFFSET_Y = GAME_HEIGHT * (ZOOM - 1) / 2;

// Map dimensions in tiles
export const MAP_WIDTH_TILES = 40;
export const MAP_HEIGHT_TILES = 40;

// Combat
export const BASE_ENCOUNTER_RATE = 0.06;
export const MIN_STEPS_BETWEEN_ENCOUNTERS = 8;
export const MAX_ENCOUNTER_RATE = 0.5;
export const ENCOUNTER_RATE_GROWTH = 0.08;
export const DAMAGE_VARIANCE_MIN = 0.85;
export const DAMAGE_VARIANCE_MAX = 1.15;
export const DEFEND_DAMAGE_MULTIPLIER = 0.5;
export const FLEE_BASE_CHANCE = 0.5;

// UI
export const TEXT_SPEED = 30; // ms per character for typewriter effect
export const QUIZ_ANSWER_COUNT = 4;
export const QUIZ_FEEDBACK_DURATION = 1000; // ms

// Progression
export const MAX_LEVEL = 30;
export const MAX_INVENTORY_SIZE = 20;
export const GOLD_SELL_RATIO = 0.5;

// Font
export const FONT_FAMILY = "'Helvetica Neue', 'Hiragino Kaku Gothic ProN', 'Meiryo', sans-serif";

// Overworld tile types (Act 2+)
export const TILE_OVERWORLD_WIND = 13;
export const TILE_DENSE_FOREST = 14;

// Dungeon tile types (new structural tiles)
export const TILE_SAVE_CRYSTAL = 14;
export const TILE_LOCKED_DOOR = 15;
export const TILE_FLOOR_KEY = 16;
export const TILE_HIDDEN_WALL = 17;
export const TILE_ENTRANCE_PLAQUE = 18;
export const TILE_WIND_BARRIER = 19;
export const TILE_RED_BARRIER = 20;
export const TILE_BLUE_BARRIER = 21;
export const TILE_GREEN_BARRIER = 22;
export const TILE_CRYSTAL_PILLAR = 23;
export const TILE_SHADOW_PORTAL = 29;
export const TILE_SPIKE_TRAP = 30;      // Spike trap — passable, damages player on step
export const TILE_SPIKE_TRIGGERED = 32; // Spike trap already fired — passable, no damage
export const TILE_TRIPWIRE = 31;        // Tripwire  — passable, triggers poison gas on step

// Colors
export const COLORS = {
  WHITE: 0xffffff,
  BLACK: 0x000000,
  DARK_BLUE: 0x1a1a2e,
  MENU_BG: 0x1a1a3e,
  MENU_BORDER: 0xe0e0ff,
  HP_GREEN: 0x00cc44,
  HP_RED: 0xcc2222,
  GOLD: 0xffcc00,
  CORRECT_GREEN: 0x22cc44,
  INCORRECT_RED: 0xcc2244,
  TEXT_WHITE: '#ffffff',
  TEXT_GRAY: '#aaaaaa',
  TEXT_YELLOW: '#ffcc00',
} as const;
