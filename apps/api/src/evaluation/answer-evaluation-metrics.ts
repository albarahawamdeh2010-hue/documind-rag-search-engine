export type AnswerQualityMetrics = {
  tokenPrecision: number;
  tokenRecall: number;
  tokenF1: number;
  citationPrecision: number;
  citationRecall: number;
  citationF1: number;
  citationHits: number;
  citedCount: number;
  relevantCitationCount: number;
};

function tokenize(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function f1(precision: number, recall: number): number {
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

export function evaluateAnswerQuality(
  answer: string,
  referenceAnswer: string,
  citedChunkIds: string[],
  relevantChunkIds: string[],
): AnswerQualityMetrics {
  if (relevantChunkIds.length === 0) {
    throw new Error("At least one relevant citation ID is required.");
  }

  const predictedTokens = tokenize(answer);
  const referenceTokens = tokenize(referenceAnswer);
  const referenceCounts = new Map<string, number>();
  for (const token of referenceTokens) {
    referenceCounts.set(token, (referenceCounts.get(token) ?? 0) + 1);
  }
  let tokenHits = 0;
  for (const token of predictedTokens) {
    const remaining = referenceCounts.get(token) ?? 0;
    if (remaining > 0) {
      tokenHits += 1;
      referenceCounts.set(token, remaining - 1);
    }
  }

  const tokenPrecision = predictedTokens.length === 0
    ? (referenceTokens.length === 0 ? 1 : 0)
    : tokenHits / predictedTokens.length;
  const tokenRecall = referenceTokens.length === 0
    ? (predictedTokens.length === 0 ? 1 : 0)
    : tokenHits / referenceTokens.length;

  const cited = new Set(citedChunkIds);
  const relevant = new Set(relevantChunkIds);
  const citationHits = [...cited].filter((id) => relevant.has(id)).length;
  const citationPrecision = cited.size === 0 ? 0 : citationHits / cited.size;
  const citationRecall = citationHits / relevant.size;

  return {
    tokenPrecision,
    tokenRecall,
    tokenF1: f1(tokenPrecision, tokenRecall),
    citationPrecision,
    citationRecall,
    citationF1: f1(citationPrecision, citationRecall),
    citationHits,
    citedCount: cited.size,
    relevantCitationCount: relevant.size,
  };
}
