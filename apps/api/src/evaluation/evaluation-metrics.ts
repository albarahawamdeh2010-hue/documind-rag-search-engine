export type RetrievalMetrics = {
  precisionAtK: number;
  recallAtK: number;
  reciprocalRank: number;
  ndcgAtK: number;
  relevantRetrieved: number;
  relevantTotal: number;
};

export function evaluateRanking(
  retrievedIds: string[],
  relevantIds: string[],
  k: number,
): RetrievalMetrics {
  if (!Number.isInteger(k) || k < 1) {
    throw new Error("k must be a positive integer.");
  }
  if (relevantIds.length === 0) {
    throw new Error("Each evaluation case must contain at least one relevant chunk ID.");
  }

  const relevant = new Set(relevantIds);
  const topK = retrievedIds.slice(0, k);
  const hits = topK.filter((id) => relevant.has(id)).length;
  const firstRelevantRank = topK.findIndex((id) => relevant.has(id));
  const dcg = topK.reduce(
    (sum, id, index) => sum + (relevant.has(id) ? 1 / Math.log2(index + 2) : 0),
    0,
  );
  const idealHits = Math.min(relevant.size, k);
  const idealDcg = Array.from(
    { length: idealHits },
    (_, index) => 1 / Math.log2(index + 2),
  ).reduce((sum, value) => sum + value, 0);

  return {
    precisionAtK: hits / k,
    recallAtK: hits / relevant.size,
    reciprocalRank: firstRelevantRank === -1 ? 0 : 1 / (firstRelevantRank + 1),
    ndcgAtK: idealDcg === 0 ? 0 : dcg / idealDcg,
    relevantRetrieved: hits,
    relevantTotal: relevant.size,
  };
}

export function averageMetrics(metrics: RetrievalMetrics[]) {
  if (metrics.length === 0) {
    throw new Error("At least one evaluation result is required.");
  }
  const average = (key: keyof Pick<
    RetrievalMetrics,
    "precisionAtK" | "recallAtK" | "reciprocalRank" | "ndcgAtK"
  >) => metrics.reduce((sum, item) => sum + item[key], 0) / metrics.length;

  return {
    precisionAtK: average("precisionAtK"),
    recallAtK: average("recallAtK"),
    mrr: average("reciprocalRank"),
    ndcgAtK: average("ndcgAtK"),
    caseCount: metrics.length,
  };
}
