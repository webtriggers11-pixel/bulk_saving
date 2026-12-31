import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsModule } from './notifications.module';

/**
 * The in-app notification routes (FEAT-052). Apart from {@link NotificationsModule} because they
 * need AuthModule, and AuthModule imports NotificationsModule (it sends the OTP).
 */
@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [NotificationsController],
})
export class NotificationsApiModule {}
