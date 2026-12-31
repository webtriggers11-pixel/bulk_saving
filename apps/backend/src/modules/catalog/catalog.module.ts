import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CatalogAdminController } from './catalog-admin.controller';
import { CatalogAdminService } from './catalog-admin.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { ServiceDueService } from './service-due.service';

/**
 * Catalog domain (FEAT-002, ADR-0009): the resident-facing `GET /catalog` read
 * and the super-admin master-service + per-society-offering management API.
 * FEAT-054 (ADR-0064) adds which services are due again. Imports AuthModule for the shared
 * access-token + roles guards, and NotificationsModule for its `Clock`.
 */
@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [CatalogController, CatalogAdminController],
  providers: [CatalogService, CatalogAdminService, ServiceDueService],
  exports: [CatalogService, CatalogAdminService, ServiceDueService],
})
export class CatalogModule {}
