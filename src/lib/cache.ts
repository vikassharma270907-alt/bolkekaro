import { createHash } from "crypto";

const MAX_ENTRIES = 100;
const store = new Map<string, unknown>();

export function makeCacheKey(scope: string, apiKey: string, payload: unknown): string {
  const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
  const hash = createHash("sha256")
    .update(scope)
    .update("::")
    .update(apiKeyHash)
    .update("::")
    .update(JSON.stringify(payload))
    .digest("hex");
  return `${scope}:${hash}`;
}

export function getCached<T>(key: string): T | undefined {
  if (!store.has(key)) return undefined;
  const value = store.get(key) as T;
  // Refresh LRU recency
  store.delete(key);
  store.set(key, value);
  return value;
}

export function setCached<T>(key: string, value: T): void {
  if (store.has(key)) {
    store.delete(key);
  } else if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, value);
}
