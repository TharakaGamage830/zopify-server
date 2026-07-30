import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { CmsService } from './cms.service';
import { CreateCmsPageDto } from './dto/create-cms.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/cms')
export class CmsController {
  constructor(private readonly cmsService: CmsService) {}

  @Get()
  async findAll(
    @Query('all') all?: string,
    @Query('type') type?: string,
  ) {
    return this.cmsService.findAll(all !== 'true', type);
  }

  @Get(':slug')
  async findBySlug(@Param('slug') slug: string) {
    return this.cmsService.findBySlug(slug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin, UserRole.staff)
  @Post()
  async create(@Body() dto: CreateCmsPageDto) {
    return this.cmsService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin, UserRole.staff)
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: Partial<CreateCmsPageDto>) {
    return this.cmsService.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin, UserRole.staff)
  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.cmsService.delete(id);
  }
}
