import { Controller, Delete, Get, Param, Query, UseGuards } from '@nestjs/common';
import type { AdminWaitlistEntryDto, AdminWaitlistSociety, AdminWaitlistSummaryDto, Page } from '@bulk/shared';
import { Role } from '@bulk/shared';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AdminWaitlistQueryDto, WaitlistSocietiesQueryDto } from './waitlist.dto';
import { WaitlistService } from './waitlist.service';

/** The waitlist, for the super-admin only (FEAT-057): it holds names and phone numbers. */
@Controller('admin/waitlist')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class WaitlistAdminController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  list(@Query() query: AdminWaitlistQueryDto): Promise<Page<AdminWaitlistEntryDto>> {
    return this.waitlist.list(query);
  }

  @Get('societies')
  societies(@Query() query: WaitlistSocietiesQueryDto): Promise<Page<AdminWaitlistSociety>> {
    return this.waitlist.societies(query);
  }

  @Get('summary')
  summary(): Promise<AdminWaitlistSummaryDto> {
    return this.waitlist.summary();
  }

  @Delete(':id')
  remove(@Param('id') id: string): Promise<{ deleted: true }> {
    return this.waitlist.remove(id);
  }
}
