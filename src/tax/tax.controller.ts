import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { TaxService } from './tax.service';
import { CreateTaxRuleDto } from './dto/create-tax.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/taxes')
export class TaxController {
  constructor(private readonly taxService: TaxService) {}

  @Get()
  async findAll() {
    return this.taxService.findAll();
  }

  @Get('calculate')
  async calculate(
    @Query('amount') amount: string,
    @Query('country') country?: string,
    @Query('region') region?: string,
  ) {
    const numAmount = parseFloat(amount || '0');
    return this.taxService.calculateTax(numAmount, country, region);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.taxService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Post()
  async create(@Body() dto: CreateTaxRuleDto) {
    return this.taxService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: Partial<CreateTaxRuleDto>) {
    return this.taxService.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.taxService.remove(id);
  }
}
