import type { MarkReadBody, NotificationPreferencesDto } from '@bulk/shared';
import { IsBoolean, IsISO8601, Matches } from 'class-validator';

export class MarkReadDto implements MarkReadBody {
  // Exactly the form `createdAt` is sent in. ISO 8601 alone also allows week dates, which `Date` cannot read.
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, { message: 'upTo must be the createdAt of a message' })
  upTo!: string;
}

export class UpdateNotificationPreferencesDto implements NotificationPreferencesDto {
  @IsBoolean()
  roundReminders!: boolean;
}
