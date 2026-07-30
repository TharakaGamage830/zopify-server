import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { VariantService } from './variant.service';
import { CreateVariantDto, CreateOptionGroupDto } from './dto/create-variant.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1')
export class VariantController {
  constructor(private readonly variantService: VariantService) {}

  @Get('products/:productId/variants')
  async getProductVariants(@Param('productId') productId: string) {
    return this.variantService.findProductVariants(productId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Post('products/:productId/variants')
  async createVariant(@Param('productId') productId: string, @Body() dto: CreateVariantDto) {
    return this.variantService.createVariant(productId, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Patch('variants/:id')
  async updateVariant(@Param('id') id: string, @Body() dto: Partial<CreateVariantDto>) {
    return this.variantService.updateVariant(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Delete('variants/:id')
  async deleteVariant(@Param('id') id: string) {
    return this.variantService.deleteVariant(id);
  }

  @Get('products/:productId/option-groups')
  async getOptionGroups(@Param('productId') productId: string) {
    return this.variantService.getOptionGroups(productId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Post('products/:productId/option-groups')
  async createOptionGroup(@Param('productId') productId: string, @Body() dto: CreateOptionGroupDto) {
    return this.variantService.createOptionGroup(productId, dto);
  }
}
