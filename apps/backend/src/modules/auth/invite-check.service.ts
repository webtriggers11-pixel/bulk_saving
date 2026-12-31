import { Injectable } from '@nestjs/common';
import { reserveBudget } from '../../redis/budget';
import { RedisService } from '../../redis/redis.service';
import { SocietiesService } from '../societies/societies.service';
import { ipBucket } from './otp.service';

/** Wrong invite codes one client may try per window before the check refuses (ADR-0052). */
export const INVITE_CHECK_FAIL_MAX = 20;
export const INVITE_CHECK_WINDOW_SECONDS = 60 * 60;

export type InviteCheckResult = 'VALID' | 'INVALID' | 'RATE_LIMITED';

/** Give a reservation back (the code was right). Never resurrects an expired key without a TTL. */
const REFUND_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then
  redis.call('DECR', KEYS[1])
end
return 1`;

/**
 * The invite step's pre-check (FEAT-045, ADR-0052). Only WRONG codes are counted, per client
 * IP bucket (ADR-0027), so a society's residents on one shared wifi are never blocked by
 * each other's correct codes. Once the budget is spent the check answers RATE_LIMITED
 * before looking the code up, so a correct guess cannot be found past the cap.
 */
@Injectable()
export class InviteCheckService {
  constructor(
    private readonly redis: RedisService,
    private readonly societies: SocietiesService,
  ) {}

  static failKey(clientIp: string | undefined): string {
    return `invite-check:fail:${ipBucket(clientIp)}`;
  }

  async check(inviteCode: string, clientIp: string | undefined): Promise<InviteCheckResult> {
    const key = InviteCheckService.failKey(clientIp);
    if (!(await reserveBudget(this.redis, key, INVITE_CHECK_FAIL_MAX, INVITE_CHECK_WINDOW_SECONDS))) {
      return 'RATE_LIMITED';
    }
    // An inactive society's code admits nobody, so it is "invalid" here too (ADR-0045 §4).
    if (await this.societies.findByInviteCode(inviteCode)) {
      await this.redis.eval(REFUND_LUA, 1, key);
      return 'VALID';
    }
    return 'INVALID';
  }
}
