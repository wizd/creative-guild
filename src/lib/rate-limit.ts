/** Fixed-window counter kept in memory. The app runs as a single process, so that is enough. */
export function createLimiter(max: number, windowMs: number) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return (key: string, now = Date.now()) => {
    if (windows.size > 5000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
    const current = windows.get(key);
    if (!current || current.resetAt <= now) {
      windows.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    current.count++;
    return current.count <= max;
  };
}
