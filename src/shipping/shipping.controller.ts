import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ShippingService, CreateShippingZoneDto } from './shipping.service.js';
import { ShippingEstimateDto } from './dto/shipping-estimate.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/shipping')
export class ShippingController {
  constructor(private readonly shippingService: ShippingService) {}

  @Post('estimate')
  async getEstimate(@Body() request: ShippingEstimateDto) {
    return this.shippingService.calculateShipping(request);
  }

  @Get('zones')
  async getZones() {
    return this.shippingService.findAllZones();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Post('zones')
  async createZone(@Body() dto: CreateShippingZoneDto) {
    return this.shippingService.createZone(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Patch('zones/:id')
  async updateZone(@Param('id') id: string, @Body() dto: Partial<CreateShippingZoneDto>) {
    return this.shippingService.updateZone(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Delete('zones/:id')
  async deleteZone(@Param('id') id: string) {
    return this.shippingService.deleteZone(id);
  }
}
