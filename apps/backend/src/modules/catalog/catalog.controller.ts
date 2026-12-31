import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import type { DueServiceDto, Page, ServiceDemand, ServiceDto } from '@bulk/shared';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { CurrentMember, type MemberContext } from '../auth/auth-context';
import { CatalogQueryDto } from './catalog.dto';
import { CatalogService } from './catalog.service';
import { ServiceDueService } from './service-due.service';

/**
 * Resident-facing catalog (FEAT-002). `GET /catalog` returns the services
 * available to the CALLER'S society. Tenant scope comes only from the verified
 * auth context (`ctx.societyId`), never from the request (ADR-0003).
 */
@Controller('catalog')
@UseGuards(AccessTokenGuard)
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly due: ServiceDueService,
  ) {}

  @Get()
  list(@CurrentMember() ctx: MemberContext, @Query() query: CatalogQueryDto): Promise<Page<ServiceDto>> {
    // The query can narrow the list; it can never name a society (ADR-0003).
    return this.catalog.listForSociety(ctx.societyId, query, ctx.residentId);
  }

  /** FEAT-054: the caller's own services that are due again. Not paged: one row per service at most. */
  @Get('due')
  listDue(@CurrentMember() ctx: MemberContext): Promise<DueServiceDto[]> {
    return this.due.listFor(ctx.residentId, ctx.societyId);
  }

  /** FEAT-054: "Already done". Counts the months from today; answers with what is still due. */
  @Post(':serviceId/done')
  @HttpCode(HttpStatus.OK)
  markDone(@CurrentMember() ctx: MemberContext, @Param('serviceId') serviceId: string): Promise<DueServiceDto[]> {
    return this.due.markDone(ctx.residentId, ctx.societyId, serviceId);
  }

  /** FEAT-022: ask for a round of this service in the caller's society. */
  @Post(':serviceId/ask')
  @HttpCode(HttpStatus.OK)
  ask(@CurrentMember() ctx: MemberContext, @Param('serviceId') serviceId: string): Promise<ServiceDemand> {
    return this.catalog.ask(ctx.residentId, ctx.societyId, serviceId);
  }

  /** FEAT-022: withdraw that ask. */
  @Delete(':serviceId/ask')
  withdraw(@CurrentMember() ctx: MemberContext, @Param('serviceId') serviceId: string): Promise<ServiceDemand> {
    return this.catalog.withdraw(ctx.residentId, ctx.societyId, serviceId);
  }
}
