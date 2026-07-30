import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { RefundService } from './refund.service';
import { CreateRefundRequestDto, UpdateRefundStatusDto } from './dto/create-refund.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/refunds')
@UseGuards(JwtAuthGuard)
export class RefundController {
  constructor(private readonly refundService: RefundService) {}

  @Post()
  async createRefundRequest(
    @GetUser('id') userId: string,
    @Body() dto: CreateRefundRequestDto,
  ) {
    return this.refundService.createRefundRequest(userId, dto);
  }

  @Get()
  async getRefundRequests(
    @GetUser('id') userId: string,
    @GetUser('role') role: string,
  ) {
    const isAdmin = ['admin', 'staff', 'super_admin', 'order_manager', 'support_agent'].includes(role);
    return this.refundService.getRefundRequests(userId, isAdmin);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.support_agent, UserRole.order_manager, UserRole.admin, UserRole.staff)
  @Patch(':id')
  async updateRefundStatus(
    @Param('id') id: string,
    @Body() dto: UpdateRefundStatusDto,
  ) {
    return this.refundService.updateRefundStatus(id, dto);
  }
}
