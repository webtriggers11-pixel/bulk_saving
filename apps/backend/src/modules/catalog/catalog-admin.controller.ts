import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AdminDueService, AdminServiceDto, Page, ServiceOfferingDto } from '@bulk/shared';
import { Role } from '@bulk/shared';
import { PageQueryDto } from '../../common/pagination';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CatalogAdminService } from './catalog-admin.service';
import { AdminServicesQueryDto, CreateServiceDto, UpdateServiceDto, UpsertOfferingDto } from './catalog.dto';
import { ServiceDueService } from './service-due.service';

/**
 * Super-admin catalog management API (FEAT-002). Every route is SUPER_ADMIN-only
 * via the reused FEAT-001 access-token + roles guards; a resident token gets 403.
 * The management UI is FEAT-005 — v1 ships the API + seed only.
 */
@Controller('admin')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class CatalogAdminController {
  constructor(
    private readonly admin: CatalogAdminService,
    private readonly due: ServiceDueService,
  ) {}

  @Post('services')
  createService(@Body() dto: CreateServiceDto): Promise<AdminServiceDto> {
    return this.admin.createService(dto);
  }

  @Get('services')
  listServices(@Query() query: AdminServicesQueryDto): Promise<Page<AdminServiceDto>> {
    return this.admin.listServices(query);
  }

  /** FEAT-054: how many residents are due, per society and service. Counts only, no names. */
  @Get('services/due')
  dueServices(@Query() query: PageQueryDto): Promise<Page<AdminDueService>> {
    return this.due.countsForAdmin(query);
  }

  @Patch('services/:id')
  updateService(
    @Param('id') id: string,
    @Body() dto: UpdateServiceDto,
  ): Promise<AdminServiceDto> {
    return this.admin.updateService(id, dto);
  }

  @Put('societies/:societyId/offerings/:serviceId')
  upsertOffering(
    @Param('societyId') societyId: string,
    @Param('serviceId') serviceId: string,
    @Body() dto: UpsertOfferingDto,
  ): Promise<ServiceOfferingDto> {
    return this.admin.upsertOffering(societyId, serviceId, dto);
  }
}
