import 'server-only';

const attempts = new Map<string, { count: number; resetAt: number }>();
let nextCleanup = 0;

export function allowAuthAttempt(key: string, limit = 10, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  if (now >= nextCleanup) {
    nextCleanup = now + 60_000;
    for (const [attemptKey, attempt] of attempts) {
      if (attempt.resetAt <= now) attempts.delete(attemptKey);
    }
  }
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

export function requestIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}
