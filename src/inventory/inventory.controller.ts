import { Controller, Get, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  async getInventory(
    @Query('lowStockOnly') lowStockOnly?: string,
    @Query('threshold') threshold?: string,
  ) {
    const limit = threshold ? parseInt(threshold, 10) : 5;
    return this.inventoryService.findAllStock(lowStockOnly === 'true', limit);
  }

  @Patch('products/:id')
  async updateProductStock(
    @Param('id') id: string,
    @Body() body: { quantity: number; mode?: 'set' | 'increment' | 'decrement' },
  ) {
    return this.inventoryService.updateStock(id, body.quantity, body.mode);
  }

  @Patch('variants/:id')
  async updateVariantStock(
    @Param('id') id: string,
    @Body() body: { quantity: number; mode?: 'set' | 'increment' | 'decrement' },
  ) {
    return this.inventoryService.updateVariantStock(id, body.quantity, body.mode);
  }
}
