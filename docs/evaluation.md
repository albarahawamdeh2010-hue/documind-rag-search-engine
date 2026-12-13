# Retrieval evaluation

DocuMind includes a labelled retrieval benchmark endpoint so retrieval quality can be measured against human-labelled relevant chunks.

## Building a gold set

1. Upload a representative set of public or synthetic documents.
2. Use `GET /api/documents` to identify document IDs.
3. Use `GET /api/documents/:id/chunks` to inspect the source passages, page numbers, and offsets.
4. For each benchmark question, manually identify every chunk that contains evidence needed to answer it.
5. Store the query and relevant chunk IDs in a version-controlled benchmark file. Keep the labels independent from the system's search results.

A benchmark case has this shape:

```json
{
  "query": "What approval is required before a production release?",
  "relevantChunkIds": [
    "replace-with-a-labelled-chunk-uuid"
  ]
}
```

## Running the benchmark

Send a POST request to `/api/evaluations/retrieval`:

```json
{
  "k": 5,
  "cases": [
    {
      "query": "What approval is required before a production release?",
      "relevantChunkIds": ["replace-with-a-labelled-chunk-uuid"]
    }
  ]
}
```

The endpoint accepts 1–100 cases and k values from 1–20. It returns per-query results and macro-averaged metrics.

## Metrics

- **Precision@k:** relevant retrieved chunks divided by k.
- **Recall@k:** relevant retrieved chunks divided by the total number of labelled relevant chunks.
- **MRR:** mean reciprocal rank of the first relevant retrieved chunk.
- **nDCG@k:** discounted gain of the retrieved ranking normalized by the ideal ranking, using binary relevance.

## Interpreting results

Use the same gold set and k when comparing retrieval configurations. Keep a holdout set for final comparisons to reduce tuning against the benchmark. Report query count, dataset version, retrieval mode, embedding model, and k alongside metric values.

These are retrieval metrics only. They do not establish that a generated answer is factually correct, fully supported, or appropriately cited. Citation IDs are validated against retrieved passages, but answer faithfulness still requires separate human review or a separately validated answer-evaluation protocol.

## Answer and citation evaluation

The `POST /api/evaluations/answers` endpoint compares labelled answer text and source citations:

```json
{
  "cases": [
    {
      "answer": "The policy starts in January.",
      "referenceAnswer": "The policy begins in January.",
      "citedChunkIds": ["retrieved-chunk-uuid"],
      "relevantChunkIds": ["gold-chunk-uuid"]
    }
  ]
}
```

It reports token-overlap precision, recall, and F1, plus citation precision, recall, and F1. These are transparent, deterministic proxies that are useful for regression checks. Token overlap is sensitive to wording, and matching a relevant chunk ID does not prove that the answer's claims are supported by that passage. They must not be described as a complete semantic-faithfulness score.
