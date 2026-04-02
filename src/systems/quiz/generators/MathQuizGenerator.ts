import { QuizQuestion, GradeLevel, DifficultyTier } from '../../../utils/types';

function rand(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeAnswers(correct: number, gradeLevel: GradeLevel): QuizQuestion['answers'] {
  const answers = new Set<number>();
  answers.add(correct);

  const range = gradeLevel === 'k' ? 5 : 10;
  let attempts = 0;
  while (answers.size < 4 && attempts < 50) {
    const offset = rand(1, range) * (Math.random() > 0.5 ? 1 : -1);
    const wrong = correct + offset;
    if (wrong >= 0 || gradeLevel === '6') {
      answers.add(wrong);
    }
    attempts++;
  }
  let fill = 1;
  while (answers.size < 4) {
    answers.add(correct + fill * 10);
    fill++;
  }

  return shuffle([...answers].map(n => ({
    text: { en: String(n), ja: String(n) },
    isCorrect: n === correct,
  })));
}

// Helper to build a QuizQuestion object
function q(
  en: string, ja: string, correct: number, grade: GradeLevel,
  tier: DifficultyTier, category: string,
): QuizQuestion {
  return {
    questionText: { en, ja },
    answers: makeAnswers(correct, grade),
    category,
    gradeLevel: grade,
    difficultyTier: tier,
  };
}

// ═══════════════════════════════════════════════════
// ACT CURRICULUM — Maps (grade, act) to allowed question categories
// Each act focuses on 1-2 concepts; Act 5 mixes everything.
// ═══════════════════════════════════════════════════

const ACT_CURRICULUM: Record<string, Record<number, string[]>> = {
  // Kindergarten
  'k': {
    1: ['counting'],              // Count dots 1-5
    2: ['counting'],              // Count dots 1-10
    3: ['addition'],              // Addition within 5
    4: ['addition'],              // Addition within 5 (harder tier)
    5: ['counting', 'addition'],  // Mix
  },
  // Grade 1
  '1': {
    1: ['addition'],              // Addition within 5
    2: ['addition'],              // Addition within 10
    3: ['subtraction'],           // Subtraction within 10
    4: ['addition', 'subtraction'],  // Mixed add/sub within 12
    5: ['addition', 'subtraction'],  // All mixed
  },
  // Grade 2
  '2': {
    1: ['addition'],              // Addition within 10
    2: ['addition', 'subtraction'],  // Add/sub within 15
    3: ['subtraction'],           // Subtraction focus within 20
    4: ['addition', 'subtraction'],  // Mixed within 20
    5: ['addition', 'subtraction'],  // All mixed harder
  },
  // Grade 3
  '3': {
    1: ['addition', 'subtraction'],  // Add/sub within 20
    2: ['addition', 'subtraction'],  // Add/sub within 30
    3: ['multiplication'],           // Multiplication (x2, x5)
    4: ['multiplication'],           // Multiplication (2-5 tables)
    5: ['addition', 'subtraction', 'multiplication'],  // All mixed
  },
  // Grade 4
  '4': {
    1: ['multiplication'],        // Multiplication (2-5 tables)
    2: ['multiplication'],        // Multiplication (2-9 tables)
    3: ['division'],              // Division (simple)
    4: ['division', 'fractions'], // Division + fractions
    5: ['multiplication', 'division', 'fractions'],  // All mixed
  },
  // Grade 5 — Focus: mental math fluency with larger numbers + simple percentages
  '5': {
    1: ['multiplication'],        // Mult facts (2-digit × 1-digit, snap recall)
    2: ['division'],              // Division facts (snap recall)
    3: ['multiplication', 'division'],  // Mixed mult/div fluency
    4: ['percentages'],           // Simple percentages (10%, 25%, 50% of round numbers)
    5: ['multiplication', 'division', 'percentages'],  // All mixed
  },
  // Grade 6 — Focus: faster mental math, harder mult/div, simple percentages & fractions
  '6': {
    1: ['multiplication', 'division'],  // Harder mult/div facts (speed drill)
    2: ['percentages'],           // Percentages of various numbers
    3: ['fractions'],             // Simple fractions (½, ¼, ⅓ of numbers)
    4: ['multiplication', 'division', 'percentages', 'fractions'],  // Mixed fluency
    5: ['multiplication', 'division', 'percentages', 'fractions'],  // All mixed (speed challenge)
  },
};

// ═══════════════════════════════════════════════════
// CATEGORY-SPECIFIC GENERATORS PER GRADE/TIER
// Each function produces exactly one category of question.
// ═══════════════════════════════════════════════════

type CategoryGenerator = (tier: DifficultyTier) => QuizQuestion;

// --- KINDERGARTEN ---

function kCounting(tier: DifficultyTier): QuizQuestion {
  const max = tier === 'easy' ? 5 : 10;
  const count = rand(1, max);
  const dots = '●'.repeat(count);
  return q(`How many dots? ${dots}`, `いくつ？ ${dots}`, count, 'k', tier, 'counting');
}

function kAddition(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    // Addition within 3
    const a = rand(1, 2);
    const b = rand(1, 2);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, 'k', tier, 'addition');
  }
  // medium/hard: Addition within 5
  const a = rand(1, 3);
  const b = rand(1, 5 - a);
  return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, 'k', tier, 'addition');
}

// --- GRADE 1 ---

function g1Addition(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const a = rand(1, 4);
    const b = rand(1, 5 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '1', tier, 'addition');
  } else if (tier === 'medium') {
    const a = rand(1, 7);
    const b = rand(1, 10 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '1', tier, 'addition');
  } else {
    const a = rand(2, 8);
    const b = rand(1, 12 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '1', tier, 'addition');
  }
}

function g1Subtraction(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    // Subtraction within 5
    const a = rand(2, 5);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '1', tier, 'subtraction');
  } else if (tier === 'medium') {
    const a = rand(3, 10);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '1', tier, 'subtraction');
  } else {
    const a = rand(4, 12);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '1', tier, 'subtraction');
  }
}

// --- GRADE 2 ---

function g2Addition(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const a = rand(1, 7);
    const b = rand(1, 10 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '2', tier, 'addition');
  } else if (tier === 'medium') {
    const a = rand(2, 10);
    const b = rand(1, 15 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '2', tier, 'addition');
  } else {
    const a = rand(3, 15);
    const b = rand(1, 20 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '2', tier, 'addition');
  }
}

function g2Subtraction(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const a = rand(3, 10);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '2', tier, 'subtraction');
  } else if (tier === 'medium') {
    const a = rand(5, 15);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '2', tier, 'subtraction');
  } else {
    const a = rand(5, 20);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '2', tier, 'subtraction');
  }
}

// --- GRADE 3 ---

function g3Addition(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const a = rand(3, 15);
    const b = rand(1, 20 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '3', tier, 'addition');
  } else if (tier === 'medium') {
    const a = rand(5, 20);
    const b = rand(3, 30 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '3', tier, 'addition');
  } else {
    const a = rand(10, 35);
    const b = rand(5, 50 - a);
    return q(`${a} + ${b} = ?`, `${a} + ${b} = ?`, a + b, '3', tier, 'addition');
  }
}

function g3Subtraction(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const a = rand(5, 20);
    const b = rand(1, a - 1);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '3', tier, 'subtraction');
  } else if (tier === 'medium') {
    const a = rand(8, 30);
    const b = rand(2, a - 2);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '3', tier, 'subtraction');
  } else {
    const a = rand(15, 50);
    const b = rand(3, a - 3);
    return q(`${a} - ${b} = ?`, `${a} - ${b} = ?`, a - b, '3', tier, 'subtraction');
  }
}

function g3Multiplication(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy' || tier === 'medium') {
    // x2, x5 up to x5
    const a = Math.random() > 0.5 ? 2 : 5;
    const b = rand(1, 5);
    return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '3', tier, 'multiplication');
  } else {
    // 2-5 tables
    const a = rand(2, 5);
    const b = rand(2, 5);
    return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '3', tier, 'multiplication');
  }
}

// --- GRADE 4 ---

function g4Multiplication(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const a = rand(2, 5);
    const b = rand(2, 5);
    return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '4', tier, 'multiplication');
  } else if (tier === 'medium') {
    const a = rand(2, 9);
    const b = rand(2, 9);
    return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '4', tier, 'multiplication');
  } else {
    const a = rand(3, 12);
    const b = rand(2, 9);
    return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '4', tier, 'multiplication');
  }
}

function g4Division(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const b = rand(2, 5);
    const answer = rand(2, 5);
    const a = b * answer;
    return q(`${a} ÷ ${b} = ?`, `${a} ÷ ${b} = ?`, answer, '4', tier, 'division');
  } else {
    const b = rand(2, 9);
    const answer = rand(2, 9);
    const a = b * answer;
    return q(`${a} ÷ ${b} = ?`, `${a} ÷ ${b} = ?`, answer, '4', tier, 'division');
  }
}

function g4Fractions(tier: DifficultyTier): QuizQuestion {
  const den = rand(2, 4);
  const whole = den * rand(2, 6);
  const answer = whole / den;
  return q(
    `What is 1/${den} of ${whole}?`,
    `${whole}の 1/${den}は？`,
    answer, '4', tier, 'fractions',
  );
}

// --- GRADE 5 ---

function g5Multiplication(tier: DifficultyTier): QuizQuestion {
  if (tier === 'easy') {
    const type = rand(0, 1);
    if (type === 0) {
      const a = rand(2, 9);
      const b = rand(2, 9);
      return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '5', tier, 'multiplication');
    } else {
      const a = rand(12, 20);
      const b = rand(2, 5);
      return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '5', tier, 'multiplication');
    }
  } else {
    const a = rand(12, 25);
    const b = rand(3, 8);
    return q(`${a} × ${b} = ?`, `${a} × ${b} = ?`, a * b, '5', tier, 'multiplication');
  }
}

function g5Division(tier: DifficultyTier): QuizQuestion {
  const b = rand(3, 9);
  const answer = rand(5, 15);
  const a = b * answer;
  return q(`${a} ÷ ${b} = ?`, `${a} ÷ ${b} = ?`, answer, '5', tier, 'division');
}

function g5Percentages(tier: DifficultyTier): QuizQuestion {
  const pct = [10, 25, 50][rand(0, 2)];
  const whole = pct === 25 ? rand(2, 8) * 4 : rand(2, 10) * (100 / pct);
  const answer = (whole * pct) / 100;
  return q(
    `What is ${pct}% of ${whole}?`,
    `${whole}の${pct}%は？`,
    answer, '5', tier, 'percentages',
  );
}

function g5OrderOfOperations(tier: DifficultyTier): QuizQuestion {
  const a = rand(1, 8);
  const b = rand(2, 4);
  const c = rand(2, 4);
  const answer = a + b * c;
  return q(
    `${a} + ${b} × ${c} = ?`,
    `${a} + ${b} × ${c} = ?`,
    answer, '5', tier, 'order_of_operations',
  );
}

// --- GRADE 6 ---

function g6Percentages(tier: DifficultyTier): QuizQuestion {
  const pct = [10, 20, 25, 50][rand(0, 3)];
  const whole = pct === 25 ? rand(2, 8) * 4 : rand(2, 10) * (100 / pct);
  const answer = (whole * pct) / 100;
  return q(
    `What is ${pct}% of ${whole}?`,
    `${whole}の${pct}%は？`,
    answer, '6', tier, 'percentages',
  );
}

function g6OrderOfOperations(tier: DifficultyTier): QuizQuestion {
  const a = rand(1, 10);
  const b = rand(2, 5);
  const c = rand(2, 5);
  const answer = a + b * c;
  return q(
    `${a} + ${b} × ${c} = ?`,
    `${a} + ${b} × ${c} = ?`,
    answer, '6', tier, 'order_of_operations',
  );
}

function g6Ratios(tier: DifficultyTier): QuizQuestion {
  const maxA = tier === 'hard' ? 6 : 5;
  const maxB = tier === 'hard' ? 6 : 5;
  const maxMult = tier === 'hard' ? 5 : 4;
  const a = rand(2, maxA);
  const b = rand(2, maxB);
  const c = a * rand(2, maxMult);
  const answer = (c / a) * b;
  return q(
    `${a} : ${b} = ${c} : ?`,
    `${a} : ${b} = ${c} : ?`,
    answer, '6', tier, 'ratios',
  );
}

function g6NegativeNumbers(tier: DifficultyTier): QuizQuestion {
  const range = tier === 'hard' ? 10 : 5;
  const a = rand(-range, range);
  const b = rand(-range, range);
  const answer = a + b;
  const aStr = a < 0 ? `(${a})` : String(a);
  const bStr = b < 0 ? `(${b})` : String(b);
  return q(
    `${aStr} + ${bStr} = ?`,
    `${aStr} + ${bStr} = ?`,
    answer, '6', tier, 'negative_numbers',
  );
}

function g6Algebra(tier: DifficultyTier): QuizQuestion {
  if (tier === 'hard') {
    // Multi-step: a * x = b
    const x = rand(2, 10);
    const a = rand(2, 6);
    const b = a * x;
    return q(
      `${a} × x = ${b}. What is x?`,
      `${a} × x = ${b}。xは？`,
      x, '6', tier, 'algebra',
    );
  } else {
    // 1-step: x + a = b
    const x = rand(1, 10);
    const a = rand(1, 10);
    const b = x + a;
    return q(
      `x + ${a} = ${b}. What is x?`,
      `x + ${a} = ${b}。xは？`,
      x, '6', tier, 'algebra',
    );
  }
}

// ═══════════════════════════════════════════════════
// CATEGORY GENERATOR REGISTRY
// Maps (grade, category) → generator function
// ═══════════════════════════════════════════════════

const categoryGenerators: Record<string, Record<string, CategoryGenerator>> = {
  'k': {
    counting: kCounting,
    addition: kAddition,
  },
  '1': {
    addition: g1Addition,
    subtraction: g1Subtraction,
  },
  '2': {
    addition: g2Addition,
    subtraction: g2Subtraction,
  },
  '3': {
    addition: g3Addition,
    subtraction: g3Subtraction,
    multiplication: g3Multiplication,
  },
  '4': {
    multiplication: g4Multiplication,
    division: g4Division,
    fractions: g4Fractions,
  },
  '5': {
    multiplication: g5Multiplication,
    division: g5Division,
    percentages: g5Percentages,
    order_of_operations: g5OrderOfOperations,
  },
  '6': {
    percentages: g6Percentages,
    order_of_operations: g6OrderOfOperations,
    ratios: g6Ratios,
    negative_numbers: g6NegativeNumbers,
    algebra: g6Algebra,
  },
};

// ═══════════════════════════════════════════════════
// DISPATCH
// ═══════════════════════════════════════════════════

export function generateMathQuestion(
  gradeLevel: GradeLevel,
  tier: DifficultyTier = 'medium',
  act: number = 5,
): QuizQuestion {
  const gradeKey = String(gradeLevel);
  const clampedAct = Math.max(1, Math.min(5, act));

  // Look up allowed categories for this grade/act
  const curriculum = ACT_CURRICULUM[gradeKey];
  const allowedCategories = curriculum?.[clampedAct] ?? curriculum?.[5];

  // Get grade's category generators
  const gradeGens = categoryGenerators[gradeKey];
  if (!gradeGens || !allowedCategories) {
    // Fallback: pick any category this grade supports
    const fallbackGens = gradeGens ?? categoryGenerators['1'];
    const keys = Object.keys(fallbackGens);
    const cat = keys[rand(0, keys.length - 1)];
    return fallbackGens[cat](tier);
  }

  // Filter to categories that actually have generators for this grade
  const available = allowedCategories.filter(cat => gradeGens[cat]);
  if (available.length === 0) {
    // Fallback: use all categories available for this grade
    const keys = Object.keys(gradeGens);
    const cat = keys[rand(0, keys.length - 1)];
    return gradeGens[cat](tier);
  }

  // Pick a random allowed category and generate
  const chosenCategory = available[rand(0, available.length - 1)];
  return gradeGens[chosenCategory](tier);
}
