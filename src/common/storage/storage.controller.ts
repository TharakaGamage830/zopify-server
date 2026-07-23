import { Controller, Get, Delete, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { OrphanCleanupService } from './orphan-cleanup.service.js';

@Controller('api/v1/admin/storage')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class StorageController {
  constructor(private readonly orphanCleanup: OrphanCleanupService) {}

  @Get('orphans/scan')
  scanOrphans() {
    return this.orphanCleanup.scanOrphans();
  }

  @Delete('orphans')
  deleteOrphans(@Body() body: { keys?: string[] }) {
    return this.orphanCleanup.deleteOrphans(body?.keys);
  }
}
