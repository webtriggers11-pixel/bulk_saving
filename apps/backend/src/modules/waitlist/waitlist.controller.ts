import { Body, Controller, HttpCode, HttpException, HttpStatus, Ip, Post } from '@nestjs/common';
import type { WaitlistJoined } from '@bulk/shared';
import { ErrorCode } from '../../common/error-codes';
import { JoinWaitlistDto } from './waitlist.dto';
import { WaitlistService } from './waitlist.service';

/**
 * `POST /waitlist` (FEAT-057, ADR-0067): the website's form. Public, so it answers the same for a
 * new number and a known one, and nothing here reads the list back.
 */
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async join(@Body() dto: JoinWaitlistDto, @Ip() clientIp: string): Promise<WaitlistJoined> {
    if (!(await this.waitlist.join(dto, clientIp))) {
      throw new HttpException(
        { code: ErrorCode.WAITLIST_RATE_LIMITED, message: 'Too many sign-ups from this connection. Try again in an hour.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return { joined: true };
  }
}
