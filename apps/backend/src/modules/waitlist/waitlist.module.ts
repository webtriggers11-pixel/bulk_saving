import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WaitlistAdminController } from './waitlist-admin.controller';
import { WaitlistController } from './waitlist.controller';
import { WaitlistService } from './waitlist.service';

@Module({
  imports: [AuthModule],
  controllers: [WaitlistController, WaitlistAdminController],
  providers: [WaitlistService],
})
export class WaitlistModule {}
