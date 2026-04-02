import { QuizQuestion, GradeLevel, DifficultyTier } from '../../utils/types';
import { generateMathQuestion } from './generators/MathQuizGenerator';

// Base timer in seconds per grade level
// Designed so that speed bonus (50% of time) is achievable but challenging:
// K: 30s base → 15s for speed bonus (counting problems)
// G1: 25s → 12.5s (single-digit add/sub)
// G2: 22s → 11s (double-digit add, simple mult)
// G3: 18s → 9s (multi-digit, mult facts)
// G4: 16s → 8s (long mult, division, fractions intro)
// G5: 16s → 8s (fractions, decimals, percentages)
// G6: 14s → 7s (algebra, complex fractions, order of operations)
const BASE_TIMER: Record<GradeLevel, number> = {
  'k': 30,
  '1': 25,
  '2': 22,
  '3': 18,
  '4': 16,
  '5': 16,
  '6': 14,
};

// Enemy strength multiplier for timer
// Higher = more time, lower = less time (pressure)
// Boss timers are generous — challenge comes from math, not time pressure
export type EnemyTier = 'weak' | 'normal' | 'strong' | 'boss' | 'midBoss' | 'lateBoss' | 'finalBoss';
const ENEMY_TIMER_MULT: Record<EnemyTier, number> = {
  weak: 1.5,
  normal: 1.0,
  strong: 0.85,
  midBoss: 0.9,
  boss: 0.85,
  lateBoss: 0.8,
  finalBoss: 0.75,
};

// Grade levels in order for mercy system
const GRADE_ORDER: GradeLevel[] = ['k', '1', '2', '3', '4', '5', '6'];

// Map encounter zones to difficulty tiers
const ZONE_TIER_MAP: Record<string, DifficultyTier> = {
  'greenhollow-plains': 'easy',
  'whispering-woods': 'easy',
  'crystal-coast': 'easy',
  'misty-grotto': 'easy',
  'crystal-cave': 'easy',
  'sunken-cellar': 'easy',
  'storm-nest': 'easy',
  'coral-tunnels': 'medium',
  'iron-mountains': 'medium',
  'shadow-cave': 'medium',
  'frostpeak-cavern': 'medium',
  'frozen-lake': 'medium',
  'desert-tomb': 'medium',
  'bandit-hideout': 'medium',
  'scorched-wastes': 'hard',
  'sunken-ruins': 'hard',
  'magma-tunnels': 'hard',
  'volcanic-forge': 'hard',
  'demons-threshold': 'hard',
  'demon-castle': 'hard',
  'stormreach-isles': 'hard',
  'frostfall-peaks': 'hard',
  'sunken-temple': 'hard',
  'twilight-realm': 'hard',
};

// Bosses get one tier above their act's base
const BOSS_TIER_UPGRADE: Record<DifficultyTier, DifficultyTier> = {
  'easy': 'medium',
  'medium': 'hard',
  'hard': 'hard',
};

// Map zones to acts for curriculum progression
function getActFromZone(zone: string): number {
  const ACT_1_ZONES = ['greenhollow-plains', 'whispering-woods', 'crystal-coast', 'misty-grotto', 'crystal-cave', 'sunken-cellar', 'whispering-woods-cave', 'coastal-reef'];
  const ACT_2_ZONES = ['coral-tunnels', 'iron-mountains', 'shadow-cave', 'storm-nest', 'frozen-lake', 'frostpeak-cavern', 'iron-mine', 'haunted-forest'];
  const ACT_3_ZONES = ['scorched-wastes', 'desert-tomb', 'bandit-hideout', 'oasis-depths', 'scorched-ruins'];
  const ACT_4_ZONES = ['magma-tunnels', 'sunken-ruins', 'volcanic-forge', 'ember-mines', 'obsidian-cavern'];
  const ACT_5_ZONES = ['demons-threshold', 'demon-castle', 'stormreach-isles', 'frostfall-peaks', 'sunken-temple', 'twilight-realm', 'demon-barracks', 'void-rift'];

  if (ACT_1_ZONES.includes(zone)) return 1;
  if (ACT_2_ZONES.includes(zone)) return 2;
  if (ACT_3_ZONES.includes(zone)) return 3;
  if (ACT_4_ZONES.includes(zone)) return 4;
  if (ACT_5_ZONES.includes(zone)) return 5;
  return 5; // Default to act 5 (all mixed) for unknown zones
}

export class QuizManager {
  private difficulty: GradeLevel = '1';
  private consecutiveWrong = 0;
  private consecutiveCorrect = 0;
  private stats = {
    totalAsked: 0,
    totalCorrect: 0,
    byCategory: {} as Record<string, { asked: number; correct: number }>,
  };

  setDifficulty(grade: GradeLevel): void {
    this.difficulty = grade;
  }

  getDifficulty(): GradeLevel {
    return this.difficulty;
  }

  getQuestion(zone?: string, isBoss?: boolean): QuizQuestion {
    // Mercy system: after 2 consecutive wrong, drop question difficulty by 1 grade
    const effectiveGrade = this.getEffectiveGrade();

    // Determine tier from zone
    let tier: DifficultyTier = 'medium';
    if (zone) {
      tier = ZONE_TIER_MAP[zone] ?? 'medium';
      if (isBoss) {
        tier = BOSS_TIER_UPGRADE[tier];
      }
    }

    // Determine act from zone for curriculum progression
    let act = 5; // Default: all categories mixed
    if (zone) {
      act = getActFromZone(zone);
      // Boss battles use SAME act concepts but at harder tier (bigger numbers, more pressure)
      // This tests fluency, not new concepts — kids should feel fast and smart
    }

    return generateMathQuestion(effectiveGrade, tier, act);
  }

  /** Get the timer duration in seconds for a quiz, factoring in all variables */
  getTimerSeconds(enemyTier: EnemyTier): number {
    const base = BASE_TIMER[this.difficulty];
    const enemyMult = ENEMY_TIMER_MULT[enemyTier];
    // Streak bonus: +1s per 3 correct in a row, max +3s
    const streakBonus = Math.min(3, Math.floor(this.consecutiveCorrect / 3));
    // Minimum 5s for any quiz (safety floor for boss fights)
    return Math.max(5, Math.round(base * enemyMult + streakBonus));
  }

  recordAnswer(category: string, correct: boolean): void {
    this.stats.totalAsked++;
    if (correct) {
      this.stats.totalCorrect++;
      this.consecutiveCorrect++;
      this.consecutiveWrong = 0;
    } else {
      this.consecutiveWrong++;
      this.consecutiveCorrect = 0;
    }
    if (!this.stats.byCategory[category]) {
      this.stats.byCategory[category] = { asked: 0, correct: 0 };
    }
    this.stats.byCategory[category].asked++;
    if (correct) this.stats.byCategory[category].correct++;
  }

  getStats() {
    return { ...this.stats };
  }

  loadStats(stats: typeof this.stats): void {
    this.stats = { ...stats };
  }

  /** Mercy: drop grade by 1 after 2 consecutive wrong answers */
  private getEffectiveGrade(): GradeLevel {
    if (this.consecutiveWrong < 2) return this.difficulty;
    const idx = GRADE_ORDER.indexOf(this.difficulty);
    const mercyIdx = Math.max(0, idx - 1);
    return GRADE_ORDER[mercyIdx];
  }
}
