import { Injectable } from '@nestjs/common';

/**
 * The current time, injected where the hour of day decides what happens (FEAT-052: quiet hours
 * and reminder slots), so a spec can set it. Plain timestamps and BullMQ delays that do not
 * depend on the hour keep using the real clock.
 */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
