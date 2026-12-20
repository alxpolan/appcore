import { fetchWebKeywordPopularities } from "./apple-ads-web-graphql";

const BATCH_WINDOW_MS = 3000;

interface PopularityWaiter {
  term: string;
  resolve: (popularity: number | null) => void;
  reject: (err: Error) => void;
}

interface PopularityBatch {
  country: string;
  waiters: PopularityWaiter[];
}

const openBatches = new Map<string, PopularityBatch>();
let batchChain: Promise<unknown> = Promise.resolve();

async function runBatch(batch: PopularityBatch): Promise<void> {
  const terms = [...new Set(batch.waiters.map((w) => w.term))];

  try {
    const results = await fetchWebKeywordPopularities(terms, [batch.country.toUpperCase()]);
    const popularityByTerm = new Map(results.map((r) => [r.term.toLowerCase(), r.popularity]));

    for (const waiter of batch.waiters) {
      const popularity = popularityByTerm.get(waiter.term.toLowerCase());

      waiter.resolve(popularity === undefined ? null : popularity);
    }
  } catch (err) {
    for (const waiter of batch.waiters) waiter.reject(err as Error);
  }
}

function openBatch(key: string, country: string): PopularityBatch {
  const batch: PopularityBatch = { country, waiters: [] };

  openBatches.set(key, batch);
  setTimeout(() => {
    openBatches.delete(key);
    batchChain = batchChain.then(() => runBatch(batch));
  }, BATCH_WINDOW_MS);

  return batch;
}

export function fetchBatchedKeywordPopularity(term: string, country: string): Promise<number | null> {
  const key = country.toLowerCase();
  const batch = openBatches.get(key) ?? openBatch(key, country);

  return new Promise((resolve, reject) => {
    batch.waiters.push({ term, resolve, reject });
  });
}
