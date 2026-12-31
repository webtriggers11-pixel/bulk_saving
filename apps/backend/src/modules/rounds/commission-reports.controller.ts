import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import type { AdminCommissionReportDto, AdminCommissionRow, Page } from '@bulk/shared';
import { Role } from '@bulk/shared';
import { PageQueryDto } from '../../common/pagination';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CommissionReportsService } from './commission-reports.service';
import { CommissionGroupParamDto } from './rounds.dto';

/**
 * `GET /admin/reports/commission` (FEAT-056, ADR-0066): what delivered jobs have earned us, what
 * vendors have settled and what is outstanding. SUPER_ADMIN-only; a resident token gets 403.
 */
@Controller('admin/reports/commission')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class CommissionReportsController {
  constructor(private readonly reports: CommissionReportsService) {}

  @Get()
  report(): Promise<AdminCommissionReportDto> {
    return this.reports.report();
  }

  /** The same per vendor or per society, by name, a page at a time. */
  @Get('by/:group')
  byGroup(@Param() params: CommissionGroupParamDto, @Query() query: PageQueryDto): Promise<Page<AdminCommissionRow>> {
    return this.reports.byGroup(params.group, query);
  }
}
