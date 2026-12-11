import prisma from '../lib/prisma';

export type PriorityLevel = 'LOW' | 'STANDARD' | 'HIGH' | 'CRITICAL';

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  LOW: 0,
  STANDARD: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export interface KeywordEvaluationResult {
  finalPriority: PriorityLevel;
  matchedKeyword: string | null;
}

/**
 * Evaluates title + description against active PriorityKeyword rules.
 * Upgrade-only: returns the higher of (aiPriority, highest matched keyword priority).
 */
export async function evaluateKeywordPriority(
  text: string,
  aiPriority: PriorityLevel
): Promise<KeywordEvaluationResult> {
  const normalized = text.toLowerCase();
  const rules = await prisma.priorityKeyword.findMany({
    where: { isActive: true },
    select: { keyword: true, priority: true },
  });

  let bestRule: { keyword: string; priority: PriorityLevel } | null = null;

  for (const rule of rules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (!kw) continue;
    if (normalized.includes(kw)) {
      const rulePriority = rule.priority as PriorityLevel;
      if (!bestRule || PRIORITY_RANK[rulePriority] > PRIORITY_RANK[bestRule.priority]) {
        bestRule = { keyword: rule.keyword, priority: rulePriority };
      }
    }
  }

  if (bestRule && PRIORITY_RANK[bestRule.priority] > PRIORITY_RANK[aiPriority]) {
    return {
      finalPriority: bestRule.priority,
      matchedKeyword: bestRule.keyword,
    };
  }

  return {
    finalPriority: aiPriority,
    matchedKeyword: bestRule?.keyword ?? null,
  };
}
