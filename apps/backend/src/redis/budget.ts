import type { RedisService } from './redis.service';

/**
 * Take one from a budget, atomically: refuse at the cap, else INCR (TTL on the first hit).
 * Reserving BEFORE the work means parallel requests cannot all slip past the cap between a
 * read and an increment (the ADR-0027 V2 lesson).
 *   KEYS[1] budget key · ARGV[1] max · ARGV[2] window s
 */
const RESERVE_LUA = `
if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) then
  return -1
end
local n = redis.call('INCR', KEYS[1])
-- First hit, or a key that somehow lost its TTL (V2 P3-2): never a budget that cannot expire.
if n == 1 or redis.call('TTL', KEYS[1]) == -1 then
  redis.call('EXPIRE', KEYS[1], ARGV[2])
end
return n`;

/** False once `max` have been taken in the current window. */
export async function reserveBudget(redis: RedisService, key: string, max: number, windowSeconds: number): Promise<boolean> {
  const taken = (await redis.eval(RESERVE_LUA, 1, key, String(max), String(windowSeconds))) as number;
  return taken >= 0;
}
