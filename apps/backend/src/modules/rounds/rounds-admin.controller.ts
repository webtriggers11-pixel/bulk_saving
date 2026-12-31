import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import type {
  AdminRoundDetailDto,
  AdminRoundParticipantDto,
  AdminRoundSummaryDto,
  AdminServiceAsk,
  Page,
  RoundDto,
} from '@bulk/shared';
import { Role } from '@bulk/shared';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { CurrentAuth, type AuthContext } from '../auth/auth-context';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  AdminRoundsQueryDto,
  AssignRoundDto,
  CancelRoundDto,
  CreateRoundDto,
  ReopenRoundDto,
  RoundAskQueryDto,
  SetPaymentDto,
  UpdateCommissionDto,
  UpdateRoundDto,
} from './rounds.dto';
import { RoundsAdminService } from './rounds-admin.service';
import { PageQueryDto } from '../../common/pagination';

/**
 * Super-admin round management (FEAT-003). SUPER_ADMIN-only via the reused
 * FEAT-001 access-token + roles guards; a resident token gets 403. Opening a
 * round takes an explicit `societyId` in the body (an admin acts across
 * societies) — this is the authorised cross-tenant path, distinct from the
 * resident routes which derive scope from the JWT.
 *
 * FEAT-005 adds the cross-society list/detail reads and the assign / deliver /
 * payment actions. Every action POST (open, close, cancel, assign, deliver) keeps
 * Nest's default 201 for consistency; GET and the payment PUT return 200.
 */
@Controller('admin/rounds')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class RoundsAdminController {
  constructor(private readonly admin: RoundsAdminService) {}

  @Post()
  create(@Body() dto: CreateRoundDto, @CurrentAuth() ctx: AuthContext): Promise<RoundDto> {
    return this.admin.createRound(dto, ctx.residentId);
  }

  @Get()
  list(@Query() query: AdminRoundsQueryDto): Promise<Page<AdminRoundSummaryDto>> {
    return this.admin.listRounds(query);
  }

  /** FEAT-050 AC4: who asked for one service in one society, for the New round page. Before `:id`, or it would match that. */
  @Get('asks')
  ask(@Query() query: RoundAskQueryDto): Promise<AdminServiceAsk | null> {
    return this.admin.getAsk(query.societyId, query.serviceId);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<AdminRoundDetailDto> {
    return this.admin.getRoundDetail(id);
  }

  /** FEAT-044: the round's participants, joined first, a page at a time. */
  @Get(':id/participants')
  participants(@Param('id') id: string, @Query() query: PageQueryDto): Promise<Page<AdminRoundParticipantDto>> {
    return this.admin.listParticipants(id, query);
  }

  /** FEAT-038 (ADR-0047): edit an OPEN round's deadline and/or tiers. */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateRoundDto): Promise<AdminRoundDetailDto> {
    return this.admin.updateRound(id, dto);
  }

  @Post(':id/close')
  close(@Param('id') id: string, @CurrentAuth() ctx: AuthContext): Promise<RoundDto> {
    return this.admin.close(id, ctx.residentId);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Body() dto: CancelRoundDto, @CurrentAuth() ctx: AuthContext): Promise<RoundDto> {
    return this.admin.cancel(id, ctx.residentId, dto.reason);
  }

  /** FEAT-039 (ADR-0048): a CANCELLED round, open again until a new deadline. */
  @Post(':id/reopen')
  reopen(@Param('id') id: string, @Body() dto: ReopenRoundDto, @CurrentAuth() ctx: AuthContext): Promise<AdminRoundDetailDto> {
    return this.admin.reopen(id, dto.deadline, ctx.residentId);
  }

  @Post(':id/assign')
  assign(@Param('id') id: string, @Body() dto: AssignRoundDto): Promise<AdminRoundDetailDto> {
    return this.admin.assign(id, dto.vendorId, dto.finalPrice, dto.commissionBps);
  }

  @Post(':id/deliver')
  deliver(@Param('id') id: string): Promise<AdminRoundDetailDto> {
    return this.admin.deliver(id);
  }

  /** FEAT-056 (ADR-0066): the job's commission rate, the amount the vendor has settled, or both. */
  @Patch(':id/commission')
  setCommission(@Param('id') id: string, @Body() dto: UpdateCommissionDto): Promise<AdminRoundDetailDto> {
    return this.admin.setCommission(id, dto);
  }

  @Put(':roundId/participants/:participantId/payment')
  setPayment(
    @Param('roundId') roundId: string,
    @Param('participantId') participantId: string,
    @Body() dto: SetPaymentDto,
  ): Promise<AdminRoundParticipantDto> {
    return this.admin.setPayment(roundId, participantId, dto.collected);
  }
}
