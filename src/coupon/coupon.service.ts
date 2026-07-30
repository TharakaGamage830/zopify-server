import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCouponDto, CreateOfferDto } from './dto/create-coupon.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class CouponService {
  constructor(private prisma: PrismaService) {}

  // ─── Coupons ─────────────────────────────────────────────────────────────
  async findAllCoupons() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createCoupon(dto: CreateCouponDto) {
    const uppercaseCode = dto.code.toUpperCase().trim();
    const existing = await this.prisma.coupon.findUnique({ where: { code: uppercaseCode } });
    if (existing) throw new BadRequestException('Coupon code already exists');

    return this.prisma.coupon.create({
      data: {
        code: uppercaseCode,
        type: dto.type || 'percentage',
        value: new Prisma.Decimal(dto.value),
        minOrderValue: dto.minOrderValue ? new Prisma.Decimal(dto.minOrderValue) : null,
        maxDiscount: dto.maxDiscount ? new Prisma.Decimal(dto.maxDiscount) : null,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        usageLimit: dto.usageLimit || null,
        targeting: dto.targeting || 'all',
        isActive: dto.isActive ?? true,
        description: dto.description,
      },
    });
  }

  async updateCoupon(id: string, dto: Partial<CreateCouponDto>) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });
    if (!coupon) throw new NotFoundException('Coupon not found');

    const code = dto.code ? dto.code.toUpperCase().trim() : undefined;
    if (code && code !== coupon.code) {
      const existing = await this.prisma.coupon.findUnique({ where: { code } });
      if (existing) throw new BadRequestException('Coupon code already exists');
    }

    return this.prisma.coupon.update({
      where: { id },
      data: {
        code,
        type: dto.type,
        value: dto.value !== undefined ? new Prisma.Decimal(dto.value) : undefined,
        minOrderValue: dto.minOrderValue !== undefined ? (dto.minOrderValue ? new Prisma.Decimal(dto.minOrderValue) : null) : undefined,
        maxDiscount: dto.maxDiscount !== undefined ? (dto.maxDiscount ? new Prisma.Decimal(dto.maxDiscount) : null) : undefined,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        usageLimit: dto.usageLimit,
        targeting: dto.targeting,
        isActive: dto.isActive,
        description: dto.description,
      },
    });
  }

  async deleteCoupon(id: string) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });
    if (!coupon) throw new NotFoundException('Coupon not found');

    await this.prisma.coupon.delete({ where: { id } });
    return { success: true, message: 'Coupon deleted' };
  }

  /**
   * Validate coupon code against subtotal and user rules (ported from Spa Ceylon orderController.js)
   */
  async validateCoupon(code: string, subtotal: number, userId?: string) {
    const uppercaseCode = code.toUpperCase().trim();
    const coupon = await this.prisma.coupon.findUnique({ where: { code: uppercaseCode } });

    if (!coupon || !coupon.isActive) {
      throw new BadRequestException('Invalid or inactive coupon code');
    }

    const now = new Date();
    if (coupon.startDate && now < coupon.startDate) {
      throw new BadRequestException('Coupon is not yet active');
    }
    if (coupon.endDate && now > coupon.endDate) {
      throw new BadRequestException('Coupon has expired');
    }
    if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
      throw new BadRequestException('Coupon usage limit reached');
    }
    if (coupon.minOrderValue !== null && subtotal < Number(coupon.minOrderValue)) {
      throw new BadRequestException(`Minimum order value of ${coupon.minOrderValue} required for this coupon`);
    }

    if (userId) {
      const existingOrder = await this.prisma.order.findFirst({
        where: { userId, couponId: coupon.id, status: { not: 'cancelled' } },
      });
      if (existingOrder) {
        throw new BadRequestException('You have already used this coupon code');
      }

      if (coupon.targeting === 'new_users') {
        const orderCount = await this.prisma.order.count({
          where: { userId, status: { not: 'cancelled' } },
        });
        if (orderCount > 0) {
          throw new BadRequestException('This coupon is valid for new customers only');
        }
      }
    }

    let discount = 0;
    const value = Number(coupon.value);

    if (coupon.type === 'percentage') {
      discount = subtotal * (value / 100);
      if (coupon.maxDiscount !== null && discount > Number(coupon.maxDiscount)) {
        discount = Number(coupon.maxDiscount);
      }
    } else if (coupon.type === 'fixed') {
      discount = value;
    }

    if (discount > subtotal) {
      discount = subtotal;
    }

    discount = Number(discount.toFixed(2));

    return {
      valid: true,
      couponId: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value,
      discount,
    };
  }

  // ─── Offers ───────────────────────────────────────────────────────────────
  async findAllOffers() {
    return this.prisma.offer.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createOffer(dto: CreateOfferDto) {
    return this.prisma.offer.create({
      data: {
        name: dto.name,
        type: dto.type || 'percentage',
        value: new Prisma.Decimal(dto.value),
        minOrderValue: dto.minOrderValue ? new Prisma.Decimal(dto.minOrderValue) : null,
        maxDiscount: dto.maxDiscount ? new Prisma.Decimal(dto.maxDiscount) : null,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        productIds: dto.productIds ? JSON.stringify(dto.productIds) : '[]',
        isActive: dto.isActive ?? true,
        description: dto.description,
      },
    });
  }

  async deleteOffer(id: string) {
    const offer = await this.prisma.offer.findUnique({ where: { id } });
    if (!offer) throw new NotFoundException('Offer not found');

    await this.prisma.offer.delete({ where: { id } });
    return { success: true, message: 'Offer deleted' };
  }
}
