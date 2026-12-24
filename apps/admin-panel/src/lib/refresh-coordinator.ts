export type SessionTokens = { accessToken: string; refreshToken: string };

/**
 * Refresh tokens rotate: a token can be exchanged exactly once. When a page fires several API calls
 * at the same time and the access token has just expired, every call tries to refresh with the same
 * token, all but one fail, and the failing ones used to clear the cookies (a random logout).
 *
 * This coordinator makes concurrent callers share one refresh, and lets calls that arrive a moment
 * later reuse its result. It is per server instance (in memory) and entries expire after REUSE_WINDOW_MS.
 */
const REUSE_WINDOW_MS = 20_000;

type Entry = { promise: Promise<SessionTokens | null>; settledAt?: number };

export function createRefreshCoordinator(now: () => number = Date.now) {
  const entries = new Map<string, Entry>();

  function prune() {
    const t = now();
    for (const [key, entry] of entries) {
      if (entry.settledAt !== undefined && t - entry.settledAt > REUSE_WINDOW_MS) entries.delete(key);
    }
  }

  return {
    async refresh(oldRefreshToken: string, doRefresh: () => Promise<SessionTokens | null>): Promise<SessionTokens | null> {
      prune();
      const existing = entries.get(oldRefreshToken);
      if (existing) return existing.promise;

      const entry: Entry = { promise: Promise.resolve(null) };
      entry.promise = doRefresh()
        .catch(() => null)
        .then((result) => {
          if (result) entry.settledAt = now();
          else entries.delete(oldRefreshToken); // never cache failures
          return result;
        });
      entries.set(oldRefreshToken, entry);
      return entry.promise;
    },
    size: () => entries.size,
  };
}

export const refreshCoordinator = createRefreshCoordinator();
