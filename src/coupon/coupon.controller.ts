import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { CouponService } from './coupon.service';
import { CreateCouponDto, CreateOfferDto } from './dto/create-coupon.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1')
export class CouponController {
  constructor(private readonly couponService: CouponService) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Post('coupons/validate')
  async validateCoupon(
    @Body() body: { code: string; subtotal: number },
    @GetUser('id') userId?: string,
  ) {
    return this.couponService.validateCoupon(body.code, body.subtotal, userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Get('coupons')
  async findAllCoupons() {
    return this.couponService.findAllCoupons();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Post('coupons')
  async createCoupon(@Body() dto: CreateCouponDto) {
    return this.couponService.createCoupon(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Patch('coupons/:id')
  async updateCoupon(@Param('id') id: string, @Body() dto: Partial<CreateCouponDto>) {
    return this.couponService.updateCoupon(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Delete('coupons/:id')
  async deleteCoupon(@Param('id') id: string) {
    return this.couponService.deleteCoupon(id);
  }

  @Get('offers')
  async findAllOffers() {
    return this.couponService.findAllOffers();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Post('offers')
  async createOffer(@Body() dto: CreateOfferDto) {
    return this.couponService.createOffer(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.order_manager, UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @Delete('offers/:id')
  async deleteOffer(@Param('id') id: string) {
    return this.couponService.deleteOffer(id);
  }
}
