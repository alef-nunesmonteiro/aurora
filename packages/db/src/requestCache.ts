import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Lookups remembered for the length of one request, so the access checks a
 * request repeats (the member, their role, the board membership) hit the
 * database once. Any write clears it, so nothing read after a change is stale.
 */
const store = new AsyncLocalStorage<Map<string, Promise<unknown>>>();

export const runWithRequestCache = <T>(fn: () => T): T =>
  store.run(new Map(), fn);

export function requestCached<T>(
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  const cache = store.getStore();
  if (!cache) return load();

  const hit = cache.get(key) as Promise<T> | undefined;
  if (hit) return hit;

  const loading = load();
  cache.set(key, loading);
  loading.catch(() => cache.delete(key));
  return loading;
}

export const forgetRequestCache = () => store.getStore()?.clear();

// Anything that isn't a plain select (a write, a CTE, a transaction) clears it.
const READ = /^\s*select\b/i;

/** Drizzle logger that clears the request's lookups whenever a query writes. */
export const requestCacheLogger = {
  logQuery(query: string) {
    if (!READ.test(query)) forgetRequestCache();
  },
};
