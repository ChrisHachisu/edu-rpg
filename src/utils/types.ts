export type Locale = 'en' | 'ja';

export type GradeLevel = 'k' | '1' | '2' | '3' | '4' | '5' | '6';

export type DifficultyTier = 'easy' | 'medium' | 'hard';

export type ItemType = 'consumable' | 'weapon' | 'armor' | 'shield' | 'helmet' | 'accessory' | 'key';

export type EquipSlot = 'weapon' | 'armor' | 'shield' | 'helmet' | 'accessory';

export type AIPattern = 'basic' | 'aggressive' | 'defensive' | 'boss';

export type BossAbilityType = 'rage' | 'regen' | 'poison' | 'charge';

export interface BossAbility {
  type: BossAbilityType;
  /** rage: ATK multiplier when HP < threshold. Default 1.5 */
  atkMultiplier?: number;
  /** rage/regen: HP threshold ratio (0-1). Default 0.5 for rage */
  hpThreshold?: number;
  /** regen: fraction of maxHP healed per turn. Default 0.08 */
  healFraction?: number;
  /** poison: fraction of player maxHP dealt per turn. Default 0.05 */
  poisonFraction?: number;
  /** charge: every N turns, deal multiplied damage. Default every 3 */
  chargeInterval?: number;
  /** charge: ATK multiplier on charge turn. Default 2.0 */
  chargeMultiplier?: number;
}

export type CombatActionType = 'attack' | 'defend' | 'item' | 'flee';

export interface LocalizedText {
  en: string;
  ja: string;
}

export interface Stats {
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
}

export interface EquipmentSlots {
  weapon: string | null;
  armor: string | null;
  shield: string | null;
  helmet: string | null;
  accessory: string | null;
}

export interface InventorySlot {
  itemId: string;
  quantity: number;
}

export interface Position {
  mapId: string;
  x: number;
  y: number;
  floor?: number; // 1-based floor index within multi-floor dungeons
}

export type HeroColorScheme = 'gray' | 'blue' | 'pink' | 'black';

export interface PlayerState {
  name: string;
  heroColor: HeroColorScheme;
  level: number;
  exp: number;
  expToNext: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  equipment: EquipmentSlots;
  inventory: InventorySlot[];
  gold: number;
  position: Position;
  storyFlags: Record<string, boolean>;
  timerEnabled: boolean;
  quizDifficulty: GradeLevel;
  locale: Locale;
  soundEnabled: boolean;
  masterVolume: number; // 0.0 - 1.0
  kanjiMode: boolean; // true = むずかしい (kanji), false = かんたん (hiragana only)
  activeQuests: string[];
  completedQuests: string[];
  questProgress: Record<string, Record<string, number>>; // questId -> targetId -> count
  poisonedUntil?: number; // Unix timestamp (ms) when poison DoT expires
}

export interface MonsterTemplate {
  id: string;
  nameKey: string;
  spriteKey: string;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  baseSpd: number;
  expReward: number;
  goldReward: number;
  drops: { itemId: string; chance: number }[];
  aiPattern: AIPattern;
  color: number; // Tint color for procedural sprite
  bossAbilities?: BossAbility[];
}

export interface ItemDefinition {
  id: string;
  nameKey: string;
  descriptionKey: string;
  type: ItemType;
  stats?: Partial<Stats>;
  effect?: {
    type: 'heal' | 'buff' | 'escape' | 'dungeonEscape';
    value: number;
  };
  buyPrice: number;
  sellPrice: number;
  unsellable?: boolean; // Legendary items: cannot sell, cannot unequip
  dungeonMapId?: string; // For dungeon-specific keys: the mapId this key belongs to
}

export interface QuizQuestion {
  questionText: LocalizedText;
  answers: {
    text: LocalizedText;
    isCorrect: boolean;
  }[];
  category: string;
  gradeLevel: GradeLevel;
  difficultyTier: DifficultyTier;
}

export interface EncounterZone {
  zoneId: string;
  encounterRate: number;
  minStepsBetween: number;
  monsters: {
    monsterId: string;
    weight: number;
  }[];
}

export interface SaveData {
  version: number;
  timestamp: number;
  player: PlayerState;
  playtime: number;
  quizStats: {
    totalAsked: number;
    totalCorrect: number;
    byCategory: Record<string, { asked: number; correct: number }>;
  };
}

export interface ShopData {
  id: string;
  nameKey: string;
  items: string[]; // item IDs
}

export type QuestStatus = 'available' | 'active' | 'completed';

export interface QuestObjective {
  type: 'talk' | 'defeat' | 'collect' | 'visit';
  targetId: string;      // NPC id, monster id, item id, or map id
  count?: number;         // for 'defeat' and 'collect' (default 1)
  descriptionKey: string; // i18n key for objective text
}

export interface QuestReward {
  exp?: number;
  gold?: number;
  items?: { itemId: string; quantity: number }[];
}

export interface QuestDefinition {
  id: string;
  titleKey: string;       // i18n key
  descriptionKey: string; // i18n key
  act: number;
  prerequisites?: string[];  // quest IDs or storyFlags that must be true
  objectives: QuestObjective[];
  rewards: QuestReward;
  giverNpcId?: string;    // NPC who offers/gives the quest (defaults to turnInNpcId)
  turnInNpcId?: string;
  turnInMapId?: string;
}
